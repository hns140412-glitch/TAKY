// Isolated process-restart tests for the REAL poller loop with fake Drive and
// fake side effects. No Google OAuth, internet, model calls or live inbox writes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const core=fs.readFileSync(path.join(here,'TAKY_ORBIT_MOBILE_CORE.mjs'),'utf8');
const original=fs.readFileSync(path.join(here,'TAKY_ORBIT_MOBILE_POLLER.mjs'),'utf8');
const ID='MC-20261123-195500-abcd';
function replaceBetween(src,begin,end,injected){
  const a=src.indexOf(begin);
  const b=src.indexOf(end,a+begin.length);
  assert.ok(a>=0&&b>a,'Source anchor must exist: '+begin);
  return src.slice(0,a)+injected+'\n'+src.slice(b);
}
let fake=replaceBetween(original,'const claspDir = ','async function askLocal(q) {',`
async function readJson(id) {
  return JSON.parse(fs.readFileSync(path.join(work,id+'.json'),'utf8'));
}
async function writeJson(id,obj) {
  if(process.env.FAULT_POINT==='DURING_DRIVE_WRITE')throw new Error('INJECTED_DRIVE_OUTAGE');
  const p=path.join(work,id+'.json');
  fs.writeFileSync(p+'.tmp',JSON.stringify(obj));
  fs.renameSync(p+'.tmp',p);
}
async function ensureFiles(state) {
  state.inboxId='inbox'; state.outboxId='outbox'; state.processed ||= {};
  saveState(state); return state;
}
`);
fake=replaceBetween(fake,'async function runCommand(c) {','async function tick(state, lastBeat) {',`
async function runCommand(c) {
  const p=path.join(work,'effects.json');
  if(process.env.FAULT_POINT==='BEFORE_EFFECT')process.exit(67);
  const v=fs.existsSync(p)?JSON.parse(fs.readFileSync(p,'utf8')):{count:0};
  fs.writeFileSync(p,JSON.stringify({count:v.count+1}));
  if(process.env.FAULT_POINT==='AFTER_EFFECT')process.exit(68);
  return {state:'DONE',summary:'mock action only'};
}
`);
const afterResult='saveState(state);                         // persist outcome BEFORE Drive send';
assert.ok(fake.includes(afterResult));
fake=fake.replace(afterResult,afterResult+`
    if(process.env.FAULT_POINT==='AFTER_RESULT')process.exit(69);`);
const afterDrive='await writeJson(state.outboxId, mergeResults(mergeOutbox(outbox, answers, new Date().toISOString()), results, new Date().toISOString()));';
assert.ok(fake.includes(afterDrive));
fake=fake.replace(afterDrive,afterDrive+`
    if(process.env.FAULT_POINT==='AFTER_DRIVE')process.exit(70);`);

function fixture() {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'taky-orbit-reboot-'));
  fs.writeFileSync(path.join(dir,'TAKY_ORBIT_MOBILE_CORE.mjs'),core);
  fs.writeFileSync(path.join(dir,'TAKY_ORBIT_MOBILE_POLLER.mjs'),fake);
  const work=path.join(dir,'TAKY','USAGE_BOARD');
  fs.mkdirSync(work,{recursive:true});
  fs.writeFileSync(path.join(work,'inbox.json'),JSON.stringify({
    schema:'TAKY_ORBIT_INBOX_V1',
    questions:[],
    commands:[{id:ID, action:'dispatch', params:{
      to_role:'USER',work_ids:['AGW-20261105-0003'],
      rules:['WAITING_USER'], confirmed:true
    },expiresAt:'2030-01-01T00:00:00Z'}]
  }));
  fs.writeFileSync(path.join(work,'outbox.json'),JSON.stringify({
    schema:'TAKY_ORBIT_OUTBOX_V1',answers:[],
    results:[{id:'MC-20261122-100000-ffff',state:'DONE',summary:'older receipt'}]
  }));
  const execute=(fault='')=>{
    const r=spawnSync(process.execPath,[path.join(dir,'TAKY_ORBIT_MOBILE_POLLER.mjs'),'--once'],{
      env:{...process.env,LOCALAPPDATA:dir,FAULT_POINT:fault},
      encoding:'utf8',timeout:15000
    });
    if(r.error)throw r.error;
    return r;
  };
  const get=(name)=>JSON.parse(fs.readFileSync(path.join(work,name),'utf8'));
  const effects=()=>fs.existsSync(path.join(work,'effects.json'))?get('effects.json').count:0;
  return {dir,work,execute,get,effects,cleanup:()=>fs.rmSync(dir,{recursive:true,force:true})};
}
function runScenario(fault,expectedExit,expectedState) {
  const f=fixture();
  try{
    const first=f.execute(fault);
    assert.equal(first.status,expectedExit,fault+' first: '+first.stderr);
    assert.equal(f.get('orbit_mailbox_state.json').commandJournal[ID].phase,
      expectedState,fault+' persistent checkpoint');
    const effectsBefore=f.effects();
    const next=f.execute();
    assert.equal(next.status,0,fault+' resume: '+next.stderr);
    assert.equal(f.effects(),effectsBefore,fault+' must not double execute');
    const o=f.get('outbox.json');
    const entries=o.results.filter(r=>r.id===ID);
    assert.equal(entries.length,1,'one published id');
    assert.equal(entries[0].state,
      (fault==='BEFORE_EFFECT'||fault==='AFTER_EFFECT')?'NEEDS_RECONCILIATION':'DONE');
    assert.ok(o.results.some(r=>r.summary==='older receipt'),'prior receipt preserved');
    const s=f.get('orbit_mailbox_state.json');
    assert.ok(s.processed[ID],'published receipt recorded as processed');
    assert.equal(Object.keys(s.commandJournal).length,0,'journal drained');
    const replay=f.execute();
    assert.equal(replay.status,0);
    assert.equal(f.effects(),effectsBefore,'third run idempotent');
    console.log('REBOOT_SCENARIO_PASS '+fault+' effects='+effectsBefore);
  }finally{f.cleanup();}
}
runScenario('BEFORE_EFFECT',67,'IN_FLIGHT');
runScenario('AFTER_EFFECT',68,'IN_FLIGHT');
runScenario('AFTER_RESULT',69,'RESULT_READY');
runScenario('AFTER_DRIVE',70,'RESULT_READY');
{
  const f=fixture();
  try{
    const first=f.execute('DURING_DRIVE_WRITE');
    assert.equal(first.status,2,'Drive outage must cause HOLD exit code');
    assert.equal(f.effects(),1);
    assert.equal(f.get('orbit_mailbox_state.json').commandJournal[ID].phase,'RESULT_READY');
    assert.equal(f.get('outbox.json').results.length,1,'Drive outage preserves old outbox');
    assert.equal(f.execute().status,0);
    assert.equal(f.effects(),1,'Drive retry does not re-execute action');
    assert.equal(f.get('outbox.json').results.length,2);
    console.log('DRIVE_OUTAGE_RECOVERY_PASS');
  }finally{f.cleanup();}
}
{
  const f=fixture();
  try{
    fs.writeFileSync(path.join(f.work,'orbit_mailbox_state.json'),'{NOT_JSON');
    const r=f.execute();
    assert.notEqual(r.status,0,'corrupt state must stop before doing work');
    assert.equal(f.effects(),0);
    assert.equal(f.get('outbox.json').results.length,1);
    console.log('CORRUPT_STATE_FAIL_CLOSED_PASS');
  }finally{f.cleanup();}
}
console.log('TAKY_ORBIT_MOBILE_POLLER_REBOOT_E2E_PASS 6 scenarios, 0 real API calls');
