// Local isolated regression for Apps Script read-only on-demand and offline fallback.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'TAKY_USAGE_MOBILE_SERVER.gs'),'utf8');
const key='a'.repeat(64),baseUrl='https://testbridge.trycloudflare.com';
const cached={schema:'TAKY_USAGE_MOBILE_PROJECTION_V1',exportedAt:new Date(Date.now()-3600000).toISOString(),
  bridge:{baseUrl,accessKey:key},providers:[{name:'Claude Code',fresh:false}]};
const fresh={schema:cached.schema,exportedAt:new Date().toISOString(),providers:[{name:'Claude Code',fresh:true}]};
let fetchCount=0;
const context={DriveApp:{getFileById:()=>({getBlob:()=>({getDataAsString:()=>JSON.stringify(cached)})})},
  UrlFetchApp:{fetch(url,options){
    fetchCount++;
    assert.equal(url,baseUrl+'/api/usage/mobile');
    assert.equal(options.headers['X-TAKY-Usage-Key'],key);
    assert.equal(options.followRedirects,false);
    return{getResponseCode:()=>200,getContentText:()=>JSON.stringify({ok:true,data:fresh,refreshed:true})};
  }}};
vm.runInNewContext(source,context);
const online=context.loadUsage();
assert.equal(online.source,'LIVE_PC');
assert.equal(online.synchronized,true);
assert.equal(online.liveRefresh,true);
assert.equal(fetchCount,1);
assert.equal(Object.hasOwn(online.data,'bridge'),false);
context.UrlFetchApp.fetch=()=>{throw new Error('PC_OFFLINE')};
const offline=context.loadUsage();
assert.equal(offline.source,'CACHED_DRIVE');
assert.equal(offline.pcReachable,false);
assert.equal(offline.synchronized,false);
assert.equal(Object.hasOwn(offline.data,'bridge'),false);
console.log('APP_SCRIPT_ONDEMAND_AND_OFFLINE_PASS');

// ORBIT mailbox (2026-11-15): ask -> inbox file, answer <- outbox file, IDs never reach the browser.
{
  const files={usage:JSON.stringify({...cached,orbitMailbox:{inboxId:'I'.repeat(25),outboxId:'O'.repeat(25)}}),
    ['I'.repeat(25)]:JSON.stringify({schema:'TAKY_ORBIT_INBOX_V1',questions:[{id:'MQ-20261115-000000-aaaa',q:'old',expiresAt:'2000-01-01T00:00:00Z'}]}),
    ['O'.repeat(25)]:JSON.stringify({schema:'TAKY_ORBIT_OUTBOX_V1',pollerAt:'2026-11-15T07:00:00Z',answers:[{id:'MQ-20261115-073000-abcd',state:'DONE',lines:['답']}]})};
  let locks=0;
  const ctx={DriveApp:{getFileById:id=>{const k=id==='1nfyzMSmTqZiTUe5rneaBUDcFqlmhUkw9'?'usage':id;
      return{getBlob:()=>({getDataAsString:()=>files[k]}),setContent:t=>{files[k]=t}}}},
    UrlFetchApp:{fetch(){throw new Error('PC_OFFLINE')}},
    LockService:{getScriptLock:()=>({waitLock(){locks++},releaseLock(){locks--}})},
    Utilities:{getUuid:()=>'1a2b3c4d-0000-4000-8000-000000000000',formatDate:()=>'20261115-073500'}};
  vm.runInNewContext(source,ctx);
  const J=o=>JSON.parse(JSON.stringify(o));
  const usage=ctx.loadUsage();
  assert.equal(Object.hasOwn(usage.data,'orbitMailbox'),false,'mailbox IDs stay server-side');
  const asked=ctx.orbitAsk('  지금   막힌 거 뭐야? ',true);
  assert.deepEqual(J(asked),{ok:true,id:'MQ-20261115-073500-1a2b'});
  const inbox=JSON.parse(files['I'.repeat(25)]);
  assert.equal(inbox.questions.length,1,'expired question pruned');
  assert.equal(inbox.questions[0].q,'지금 막힌 거 뭐야?');
  assert.equal(inbox.questions[0].deep,true);
  assert.equal(locks,0,'lock released');
  assert.deepEqual(J(ctx.orbitAsk('   ')),{ok:false,error:'EMPTY_QUESTION'});
  assert.equal(ctx.orbitAsk('x'.repeat(500)).ok,true);
  assert.equal(JSON.parse(files['I'.repeat(25)]).questions.at(-1).q.length,200,'question capped at 200');
  assert.deepEqual(J(ctx.orbitAnswer('MQ-20261115-073000-abcd')),{ok:true,answer:{id:'MQ-20261115-073000-abcd',state:'DONE',lines:['답']}});
  assert.equal(ctx.orbitAnswer('MQ-20261115-073500-1a2b').waiting,true);
  assert.equal(ctx.orbitAnswer('../../x').error,'BAD_ID');
  files.usage=JSON.stringify(cached);
  assert.equal(ctx.orbitAsk('q').error,'ORBIT_MAILBOX_NOT_CONFIGURED');
  console.log('APP_SCRIPT_ORBIT_MAILBOX_PASS');
}

// ORBIT mobile commands (2026-11-15)
{
  const files={usage:JSON.stringify({...cached,orbitMailbox:{inboxId:'I'.repeat(25),outboxId:'O'.repeat(25)}}),
    ['I'.repeat(25)]:JSON.stringify({schema:'TAKY_ORBIT_INBOX_V1',questions:[{id:'MQ-20261115-073000-abcd',q:'keep',expiresAt:'2999-01-01T00:00:00Z'}]}),
    ['O'.repeat(25)]:JSON.stringify({schema:'TAKY_ORBIT_OUTBOX_V1',answers:[],results:[{id:'MC-20261115-073000-abcd',action:'recheck',state:'DONE',summary:'ok'}]})};
  const ctx={DriveApp:{getFileById:id=>{const k=id==='1nfyzMSmTqZiTUe5rneaBUDcFqlmhUkw9'?'usage':id;
      return{getBlob:()=>({getDataAsString:()=>files[k]}),setContent:t=>{files[k]=t}}}},
    UrlFetchApp:{fetch(){throw new Error('PC_OFFLINE')}},
    LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
    Utilities:{getUuid:()=>'9f8e7d6c-0000-4000-8000-000000000000',formatDate:()=>'20261115-074000'}};
  vm.runInNewContext(source,ctx);
  const J=o=>JSON.parse(JSON.stringify(o));
  assert.deepEqual(J(ctx.orbitCommand('recheck')),{ok:true,id:'MC-20261115-074000-9f8e',risk:'L0'});
  let inbox=JSON.parse(files['I'.repeat(25)]);
  assert.equal(inbox.questions.length,1,'questions kept');
  assert.equal(inbox.commands.length,1);assert.equal(inbox.commands[0].action,'recheck');
  for(const bad of ['run_usage_sync','stop_runner','run_render_mining','approve','__proto__','constructor'])
    assert.equal(ctx.orbitCommand(bad).error,'NOT_ALLOWED_ON_MOBILE',bad);
  // decide (2026-11-19 USER 승인 판단 카드, L1): 형식·확인·보류/반려 이유 검사. 진행 기록 전달만.
  assert.equal(ctx.orbitCommand('decide').error,'BAD_PARAMS');
  assert.equal(ctx.orbitCommand('decide',{work_id:'AGP-20261105-0011',verdict:'HOLD',note:'',confirmed:true}).error,'REASON_REQUIRED');
  assert.equal(ctx.orbitCommand('decide',{work_id:'AGP-20261105-0011',verdict:'APPROVE'}).error,'NOT_CONFIRMED');  const d={to_role:'USER',work_ids:['AGW-20261105-0003'],rules:['WAITING_USER'],confirmed:true};
  assert.equal(ctx.orbitCommand('dispatch',{...d,confirmed:false}).error,'NOT_CONFIRMED');
  assert.equal(ctx.orbitCommand('dispatch',{...d,to_role:'ADMIN'}).error,'BAD_PARAMS');
  assert.equal(ctx.orbitCommand('dispatch',{...d,rules:['x; rm']}).error,'BAD_PARAMS');
  assert.equal(ctx.orbitCommand('dispatch',d).risk,'L1');
  inbox=JSON.parse(files['I'.repeat(25)]);
  assert.deepEqual(inbox.commands[1].params,{to_role:'USER',work_ids:['AGW-20261105-0003'],rules:['WAITING_USER'],confirmed:true});
  assert.deepEqual(J(ctx.orbitCommandResult('MC-20261115-073000-abcd')).result.state,'DONE');
  assert.equal(ctx.orbitCommandResult('MC-20261115-074000-9f8e').waiting,true);
  assert.equal(ctx.orbitCommandResult('MQ-20261115-073000-abcd').error,'BAD_ID');
  // a later question must not drop pending commands
  ctx.orbitAsk('q');
  assert.equal(JSON.parse(files['I'.repeat(25)]).commands.length,2,'orbitAsk keeps commands');
  console.log('APP_SCRIPT_ORBIT_COMMANDS_PASS');
}

// Remote authorization (2026-11-16)
{
  let status='REQUIRED',url='https://script.google.com/macros/d/abc/authorize?x=1';
  const ctx={DriveApp:{getFileById:()=>({getBlob:()=>({getDataAsString:()=>JSON.stringify(cached)})})},UrlFetchApp:{fetch(){throw new Error('x')}},
    ScriptApp:{AuthMode:{FULL:'FULL'},AuthorizationStatus:{REQUIRED:'REQUIRED',NOT_REQUIRED:'NOT_REQUIRED'},
      getAuthorizationInfo:()=>({getAuthorizationStatus:()=>status,getAuthorizationUrl:()=>url})}};
  vm.runInNewContext(source,ctx);
  const J=o=>JSON.parse(JSON.stringify(o));
  assert.deepEqual(J(ctx.orbitAuth()),{ok:true,required:true,url});
  status='NOT_REQUIRED';assert.deepEqual(J(ctx.orbitAuth()),{ok:true,required:false,url:null});
  status='REQUIRED';url='https://evil.example.com/x';assert.equal(ctx.orbitAuth().url,null,'only Google consent URLs');
  console.log('APP_SCRIPT_ORBIT_AUTH_PASS');
}
