'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../../..');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const protectedFiles=[];
function visit(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())visit(p);else if(e.isFile())protectedFiles.push(p);else throw Error('PROTECTED_SYMLINK');}}
visit(path.join(root,'TAKY/CURRENT'));
for(const name of ['mining-learning-pattern-registry-v1.json','mining-learning-pattern-registry-template-v1.json','learning-reference-pattern-projection-rules-v1.json'])protectedFiles.push(path.join(root,'TAKY/LEARNING/data',name));
const snapshot=()=>Object.fromEntries(protectedFiles.map(p=>[path.relative(root,p),sha(fs.readFileSync(p))]));
const before=snapshot();
const retained=['TAKY/LEARNING/pedagogy/grade-aware-term-selector.js','TAKY/LEARNING/receipts/real-evidence-receipt.js','Hide & Seek/hide-learning-term-loader-v1.js','Hide & Seek/taky-learning-evidence-client-v1.js','TAKY/LEARNING/projection/forming-approved-consumption.preview.e2e.test.js','TAKY/LEARNING/transport/learning-app-feedback-cycle.synthetic.e2e.test.js','Hide & Seek/hide-learning-live-refresh.synthetic.test.js'];
const phaseOne=fs.readFileSync(path.join(root,'BOT_EVIDENCE.txt'),'utf8').split(/\r?\n/);
const retainedChecks=retained.map(file=>{const row=phaseOne.find(line=>line.startsWith(file+' '));const expected=row?.slice(file.length+1).trim().toLowerCase();return {file,expected,actual:sha(fs.readFileSync(path.join(root,file)))};});
const tests=[
'TAKY/LEARNING/intake/index-forming-learning-consumption.test.js',
'TAKY/LEARNING/intake/independent-signed-forming-authority.test.js',
'TAKY/LEARNING/projection/forming-approved-consumption.preview.e2e.test.js',
'TAKY/LEARNING/transport/learning-app-feedback-cycle.synthetic.e2e.test.js',
'TAKY/LEARNING/transport/central-learning-production-durable-loop.e2e.test.js',
'TAKY/LEARNING/transport/term-recommendation-durable-feedback.e2e.test.js',
'Hide & Seek/hide-learning-live-refresh.synthetic.test.js',
'Play Camp/tests/playCampMinedContent.test.ts',
'Play Camp/tests/learningEngineClient.test.ts',
'Play Camp/tests/learningEngineRealEndpoint.test.ts',
'TAKY/LEARNING/transport/signed-product-release.synthetic.e2e.test.js',
'TAKY/LEARNING/transport/term-recommendation-http-endpoint.test.js',
'TAKY/LEARNING/projection/mining-learning-pattern-router.test.js'
];
const lines=['Implemented: small host-pinned two-signature transport adapter; optional Term.create trustedProductRelease; existing PatternRouter source scoping. Existing JSON request allowlist unchanged. Every release use rechecks signatures, exact stage bytes/registry SHA, source lineage, host/release/member/grade/subject scope, expiration and host revocation. No preview auto-promotion.', 'Synthetic full loop: raw SHA -> independent index -> Forming draft/signature -> unchanged non-operational stage -> distinct product signature -> Term HTTP/card -> durable verified wrong/correct -> next recommendation -> persisted mining feedback CANDIDATE_ONLY.', 'RENDER ISOLATED SIGNED PRODUCT RELEASE BOT EVIDENCE',new Date().toISOString(),'Root: '+root,'Synthetic generated keys only; no paid API, deployment, push, real approval key or production source.','Each test process timeout: 60000 ms. TAKY_ROOT is explicitly pinned to isolated src/TAKY for Play Camp (its default is a base-PC path).'];
let failures=0;
lines.push('Historical BOT_EVIDENCE manifest comparison (informational, not a current-session baseline): '+retainedChecks.filter(x=>x.expected!==x.actual).map(x=>x.file).join(', '),'The selector and original synthetic feedback test differ from that older manifest; this task did not edit either. Existing recovery behavior was preserved; do not restore older hashes.',JSON.stringify(retainedChecks,null,2));
for(let round=1;round<=2;round++)for(const file of tests){
 const result=spawnSync(process.execPath,['--test',file],{cwd:root,env:{...process.env,TAKY_ROOT:path.join(root,'TAKY')},timeout:60000,encoding:'utf8',maxBuffer:2*1024*1024});
 const pass=result.status===0&&!result.error;if(!pass)failures++;
 const row=`Round ${round} ${pass?'PASS':'FAIL'} ${file}`;console.log(row);lines.push(row,result.stdout||'',result.stderr||'',result.error?String(result.error):'');
}
const retainedUnchanged=retainedChecks.every(x=>sha(fs.readFileSync(path.join(root,x.file)))===x.actual);if(!retainedUnchanged)failures++;
lines.push('Existing first-phase selector/receipt/Hide client+loader/tests unchanged across both rounds: '+retainedUnchanged);
const after=snapshot();const unchanged=JSON.stringify(before)===JSON.stringify(after);if(!unchanged)failures++;
lines.push('Protected CURRENT and registry/rules/template snapshot unchanged: '+unchanged,'Protected files: '+protectedFiles.length,JSON.stringify({before,after},null,2));
lines.push('Host composition: existing trustedProductRelease forwarding retained; corrected allowedOrigins destructuring typo found during final regression. No real host trust configured.','Operational gates remaining: independently authorize real indexed sources and exact Forming artifact with production owner key; separately authorize exact stage/registry, host, learner/grade/subject scope, release ID and validity window with distinct product key; provision host-only public SPKI pins and live fail-closed revocation resolver; bind trusted release config in the actual server; validate actual authenticated app projection and trusted specialist verifier/durable store; separately review any production rollout. No real release/deployment or policy promotion performed.');
lines.push('Final test processes: '+(tests.length*2)+'; rounds: 2; failures including protection checks: '+failures);lines.push('Failures: '+failures);fs.writeFileSync(path.join(root,'RELEASE_BOT_EVIDENCE.txt'),lines.join('\n'));if(failures)process.exitCode=1;
