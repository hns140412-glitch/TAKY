// Regression: transfer freshness is not provider freshness; missing windows stay visible.
// Added: control-center tab (PC load, works) and hidden ChatGPT web / Antigravity cards.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, 'TAKY_USAGE_MOBILE_VIEW.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(script, 'embedded viewer script');
class Element {
  constructor(tag) { this.tag=tag; this.className=''; this.textContent=''; this.style={}; this.children=[]; this.attrs={}; this.hidden=false; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children=[...nodes]; }
  setAttribute(k,v) { this.attrs[k]=v; }
}
const text = n => n.textContent + n.children.map(text).join(' ');
const nodes={status:new Element('div'),list:new Element('main'),control:new Element('main'),
  tabUsage:new Element('button'),tabControl:new Element('button')};
let intervals=0, requests=0;
const api = { withSuccessHandler(fn) { this.success=fn; return this; },
  withFailureHandler(fn) { this.failure=fn;return this; }, loadUsage() {requests++} };
const ctx = { document: {getElementById: id => nodes[id],createElement: tag => new Element(tag)},
  google:{script:{run:api}},setInterval:()=>{intervals++}, console };
vm.runInNewContext(script, ctx);
assert.equal(requests,1,'one request on app open');
assert.equal(intervals,0,'no background interval polling');
const claude = {name:'Claude Code',observedAt:'2026-10-19T11:30:00+09:00',
  fresh:false,fiveHour:{usedPercent:null},week:{usedPercent:49,resetAt:'2026-10-21T12:00:00+09:00'}};
ctx.render({ok:true,source:'LIVE_PC',synchronized:true,data:{exportedAt:'2026-10-19T22:07:00+09:00',providers:[claude]}});
assert.match(nodes.status.textContent,/PC 직접 응답/);
assert.match(nodes.status.textContent,/마지막 측정 /);            // 2026-11-17 USER: 지연 표시 대신 마지막 측정 시각
assert.doesNotMatch(nodes.status.textContent,/지연|오래/);
assert.match(text(nodes.list.children[0]),/마지막 측정 /);
assert.doesNotMatch(text(nodes.list.children[0]),/이전 기록/);
const lines=nodes.list.children[0].children.filter(c=>c.className==='line');
assert.equal(lines.length,2,'five-hour and weekly usage always shown');
assert.equal(lines[0].children[1].textContent,'미확인');
assert.equal(lines[1].children[1].textContent,'49.0%');
ctx.render({ok:true,synchronized:false,data:{exportedAt:'2026-10-19T22:07:00+09:00',providers:[{...claude,fresh:true}]}});
assert.match(nodes.status.textContent,/PC 연결 불가/);
assert.match(nodes.status.textContent,/저장된 자료 · 마지막 측정 /);
ctx.render({ok:false});
assert.match(nodes.status.textContent,/실패/);

// Hidden providers: no card, and they never make the status "stale".
ctx.render({ok:true,source:'LIVE_PC',synchronized:true,data:{exportedAt:'2026-10-19T22:07:00+09:00',providers:[
  {...claude,fresh:true},{name:'ChatGPT 웹/앱',fresh:false},{name:'Antigravity',fresh:false}]}});
assert.equal(nodes.list.children.length,1,'ChatGPT web and Antigravity hidden');
assert.match(nodes.status.textContent,/PC 직접 응답 · 마지막 측정 Claude .+ \/ Codex 미측정/);   // 공급자별 시각

// Control tab without data from an old sync: explicit message, not empty.
ctx.show('control');
assert.equal(nodes.list.hidden,true); assert.equal(nodes.control.hidden,false);
assert.match(nodes.status.textContent,/관제판 자료 없음/);
assert.match(text(nodes.control),/아직 포함되지 않았어요/);

// Control tab with PC load and works.
const cc={schema:'YKH_CONTROL_MOBILE_V1',observedAt:'2026-11-06T08:41:24+00:00',state:'OK',
  counts:{VERIFYING:6,WAITING_USER:2,FAILED:0,total:16},
  attention:[{workId:'AGP-20261105-0007',kind:'DECISION',projectId:'PILOT',title:'훅 검증'}],
  works:[{workId:'AGP-1',title:'REV 정합',priority:'P0',state:'BLOCKED',next:'원천 확보'}],
  pcs:[{id:'YKH-RENDER',label:'렌더 PC',state:'OK',cpuPct:96,cpuMax1h:97,memPct:28.8,memAvailGb:22.7,memTotalGb:31.9,
        gpu:[{name:'RTX 2080 Ti',utilPct:0,memUsedGb:0.5,memTotalGb:11}],measuredAt:'2026-11-06T08:41:24+00:00',alertCount:1},
       {id:'YKH-SangMinYang',label:'로컬 PC',state:'LOST',cpuPct:null,memPct:null,gpu:[]}]};
ctx.render({ok:true,source:'CACHED_DRIVE',synchronized:true,data:{exportedAt:'2026-11-06T17:41:00+09:00',providers:[],controlCenter:cc}});
const all=text(nodes.control);
assert.match(nodes.status.textContent,/관제판 마지막 측정 /);   // 2026-11-17 USER: 측정 시각 표기
ctx.render({ok:true,source:'LIVE_PC',synchronized:false,data:{exportedAt:'2026-11-06T17:41:00+09:00',providers:[],controlCenter:{...cc,state:'STALE'}}});
assert.match(nodes.status.textContent,/관제판 마지막 측정 /); assert.doesNotMatch(nodes.status.textContent,/연결 불가|지연|오래/);
ctx.render({ok:true,source:'LIVE_PC',synchronized:true,data:{exportedAt:'2026-11-06T17:41:00+09:00',providers:[],controlCenter:cc}});
assert.match(all,/렌더 PC · 정상/); assert.match(all,/96\.0%/); assert.match(all,/1시간 최고 97\.0%/);
assert.match(all,/여유 22\.7GB/); assert.match(all,/RTX 2080 Ti/); assert.match(all,/경보 1건/);
assert.match(all,/로컬 PC · 수신 끊김/); assert.match(all,/미확인/);
assert.match(all,/검증 중 6/); assert.doesNotMatch(all,/실패 0/);
assert.match(all,/확인 필요 1건/); assert.match(all,/\[P0\] REV 정합/); assert.match(all,/막힘/);
const hot=nodes.control.children[0].children.find(c=>c.className==='track').children[0];
assert.equal(hot.className,'fill crit','CPU over 95% is red');

// Tower card (2026-11-14): counts, top red by Work ID/rule/owner, Orbit brief, promotion, relay. First card when present.
const tower={schema:'YKH_TOWER_MOBILE_V1',state:'OK',red:15,amber:25,byRole:{USER:7,CODEX:14},
  topRed:[{workId:'AGW-20261105-0010',rule:'원천을 읽지 못함',owner:'COLLECTOR'}],systemFail:1,systemWarn:4,userDecisions:10,chatgptQueue:36,
  brief:{summary:'막힘 3 · 변화 2 · 대기 3',blocked:3,changed:2,waiting:3},promotion:{waiting:375,recPromote:37,recReject:123},
  relay:{ok:false,model:'haiku',usageWeekPct:94,usage5hPct:56,runnerAlive:true}};
ctx.show('control');
ctx.render({ok:true,source:'CACHED_DRIVE',synchronized:true,data:{exportedAt:'2026-11-14T23:10:00+09:00',providers:[],controlCenter:{...cc,tower}}});
const tw=text(nodes.control.children[0]);
assert.match(tw,/관제탑/); assert.match(tw,/빨강 15/); assert.match(tw,/주황 25/); assert.match(tw,/상황판 실패 1/);
assert.match(tw,/내 결정 대기 10/); assert.match(tw,/AGW-20261105-0010/); assert.match(tw,/원천을 읽지 못함/); assert.match(tw,/담당 COLLECTOR/);
assert.match(tw,/막힘 3 · 변화 2 · 대기 3/); assert.match(tw,/승격 대기 375/); assert.match(tw,/추천 승격 37/);
assert.match(tw,/Claude 중계 멈춤/); assert.match(tw,/주간 사용 94%/); assert.match(tw,/렌더 실행기 응답/);
assert.match(text(nodes.control),/렌더 PC · 정상/,'PC cards still follow the tower card');
ctx.render({ok:true,source:'CACHED_DRIVE',synchronized:true,data:{exportedAt:'2026-11-14T23:10:00+09:00',providers:[],controlCenter:{...cc,tower:{state:'PARTIAL',red:null}}}});
assert.match(text(nodes.control.children[0]),/일부만 수집/); assert.match(text(nodes.control.children[0]),/빨강 미확인/);
ctx.show('usage');
assert.equal(nodes.tabUsage.attrs['aria-selected'],'true');

// Orbit tab (2026-11-15): ask -> waiting -> answer; question text and deep flag reach orbitAsk; no action buttons.
{
  Object.assign(nodes,{tabOrbit:new Element('button'),orbit:new Element('main'),jvQ:new Element('input'),jvDeep:new Element('input'),
    jvSend:new Element('button'),jvOut:new Element('div')});
  nodes.jvQ.value='  지금 막힌 거 뭐야? ';nodes.jvDeep.checked=true;
  const timers=[];ctx.setTimeout=(fn)=>{timers.push(fn);return timers.length};
  let asked=null,answers=0;
  api.orbitAsk=function(q,deep){asked=[q,deep];this.success({ok:true,id:'MQ-20261115-073500-1a2b'})};
  api.orbitAnswer=function(id){answers++;this.success(answers<2?{ok:true,waiting:true}:{ok:true,answer:{id,state:'DONE',source:'rule',title:'지금 막힌 것',lines:['관제 빨강 15 · 주황 25'],evidenceCount:2}})};
  ctx.show('orbit');
  assert.equal(nodes.orbit.hidden,false);assert.equal(nodes.control.hidden,true);assert.equal(nodes.tabOrbit.attrs['aria-selected'],'true');
  ctx.orbitSend();
  assert.deepEqual(asked,['지금 막힌 거 뭐야?',true]);
  assert.equal(nodes.jvSend.disabled,true);
  timers.shift()();   // first poll: waiting
  assert.match(text(nodes.jvOut),/답하는 중/);
  timers.shift()();   // second poll: answer
  const out=text(nodes.jvOut);
  assert.match(out,/지금 막힌 것/);assert.match(out,/관제 빨강 15/);assert.match(out,/근거 2건/);
  assert.equal(nodes.jvSend.disabled,false);
  nodes.jvQ.value='   ';asked=null;ctx.orbitSend();assert.equal(asked,null,'empty question not sent');
  ctx.show('usage');assert.equal(nodes.orbit.hidden,true);
}

// Mobile commands (2026-11-15): tower card buttons -> orbitCommand; dispatch only after confirm; result shown.
{
  const find=(n,pred)=>{if(pred(n))return n;for(const c of n.children||[]){const f=find(c,pred);if(f)return f}return null};
  const timers=[];ctx.setTimeout=(fn)=>{timers.push(fn);return timers.length};
  let cmds=[];let results=0;
  api.orbitCommand=function(a,p){cmds.push([a,p]);this.success({ok:true,id:'MC-20261115-074000-9f8e',risk:p?'L1':'L0'})};
  api.orbitCommandResult=function(id){results++;this.success({ok:true,result:{id,state:'DONE',summary:'상황판 다시 점검 완료'}})};
  const tw={schema:'YKH_TOWER_MOBILE_V1',state:'OK',red:1,amber:0,topRed:[{workId:'AGW-20261105-0003',rule:'사용자 판단 대기',owner:'USER',ruleKey:'WAITING_USER'}]};
  ctx.show('control');
  ctx.render({ok:true,source:'CACHED_DRIVE',synchronized:true,data:{exportedAt:'2026-11-15T12:00:00+09:00',providers:[],controlCenter:{...cc,tower:tw}}});
  const card=nodes.control.children[0];
  const recheck=find(card,n=>n.tag==='button'&&n.textContent==='다시 점검');
  const send=find(card,n=>n.tag==='button'&&n.textContent==='담당에게 보내기');
  assert.ok(recheck&&send,'L0 and dispatch buttons rendered');
  assert.equal(find(card,n=>n.tag==='button'&&/예약|실행기|run_/.test(n.textContent)),null,'no L2 buttons on mobile');
  recheck.onclick();
  assert.deepEqual(cmds[0],['recheck',null]);
  timers.shift()();
  assert.match(text(card),/다시 점검: 완료 · 상황판 다시 점검 완료/);
  ctx.confirm=()=>false;send.onclick();assert.equal(cmds.length,1,'cancelled confirm sends nothing');
  ctx.confirm=()=>true;send.onclick();
  assert.deepEqual(JSON.parse(JSON.stringify(cmds[1])),['dispatch',{to_role:'USER',work_ids:['AGW-20261105-0003'],rules:['WAITING_USER'],confirmed:true}]);
  ctx.render({ok:true,source:'CACHED_DRIVE',synchronized:true,data:{exportedAt:'2026-11-15T12:00:00+09:00',providers:[],controlCenter:{...cc,tower:{...tw,topRed:[{workId:'AGW-1',rule:'x',owner:'USER'}]}}}});
  assert.equal(find(nodes.control.children[0],n=>n.tag==='button'&&n.textContent==='담당에게 보내기'),null,'no ruleKey -> no dispatch button');
  ctx.show('usage');
}

// Remote authorization link (2026-11-16)
{
  nodes.jvAuth=new Element('div');
  api.orbitAuth=function(){this.success({ok:true,required:true,url:'https://script.google.com/macros/d/abc/authorize'})};
  ctx.show('orbit');
  const link=nodes.jvAuth.children[0]&&nodes.jvAuth.children[0].children.find(c=>c.tag==='a');
  assert.ok(link,'auth link shown when required');
  assert.equal(link.href,'https://script.google.com/macros/d/abc/authorize');
  assert.match(text(nodes.jvAuth),/권한 승인이 한 번 필요/);
  api.orbitAuth=function(){this.success({ok:true,required:false,url:null})};
  ctx.show('orbit');
  assert.equal(nodes.jvAuth.children.length,0,'no link when already authorized');
  ctx.show('usage');
}
console.log('TAKY_USAGE_MOBILE_VIEW_REGRESSION_PASS stale, missing, transfer-delay, failure, hidden, control-tab, orbit-tab, mobile-commands, remote-auth');
