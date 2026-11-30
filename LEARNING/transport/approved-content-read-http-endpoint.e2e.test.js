'use strict';
// Run in MAIN: node LEARNING/transport/approved-content-read-http-endpoint.e2e.test.js
// Real loopback HTTP + EXISTING Central Learning host + Ready & Set consumer.
// Mocked: approved Drive read backend and Google token verification. No Drive
// writes, no model calls, no live credentials or production deployment.
const assert=require('node:assert/strict');
const fs=require('node:fs').promises;
const path=require('node:path');
const os=require('node:os');
const http=require('node:http');
const crypto=require('node:crypto');
const {pathToFileURL}=require('node:url');
const {spawnSync}=require('node:child_process');
const Host=require('./central-learning-production-host.js');
const DriveReader=require('./approved-siezeall-drive-reader.js');
const {LocalJsonStrongStore}=require('./local-json-strong-store.js');
const TOKEN='valid-parent-google-id-token-0001';
const ORIGIN='https://ready.example.test';
const CLIENT='TAKY_CONTENT_TEST_CLIENT';
const now=Date.UTC(2026,10,23,14,0,0);
const nowSec=now/1000;
const toSHA=b=>crypto.createHash('sha256').update(b).digest('hex');
const sort=x=>Array.isArray(x)?x.map(sort):x&&typeof x==='object'
 ?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sort(x[k])])):x;
const signer=crypto.generateKeyPairSync('ed25519');
const pub=new Uint8Array(signer.publicKey.export({type:'spki',format:'der'}).subarray(-32));
const tinyPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9by+4k4AAAAASUVORK5CYII=','base64');
const book={kind:'TAKY_STORYBOOK_V1',title:'교과서 속 한글 이야기',
  pages:[
    {heading:'문자의 필요',body:'사람들은 생각을 글로 남겨요.',image_asset_id:'PAGE_ONE'},
    {heading:'훈민정음',body:'한글은 소리를 적기 위한 문자예요.',image_asset_id:'PAGE_TWO'}
  ]};
const bytes={
  STORY_CONTENT:Buffer.from(JSON.stringify(book)),
  PAGE_ONE:tinyPng,PAGE_TWO:tinyPng
};
const parts={
  content_entries:[{
    entry_id:'STORY_CONTENT',source_ref:'gdrive:hns:approved-source',
    distribution_ref:'gdrive:siezeall:TEST_FILE_CONTENT_001',
    source_sha256:toSHA(bytes.STORY_CONTENT),
    distribution_sha256:toSHA(bytes.STORY_CONTENT),
    bytes:bytes.STORY_CONTENT.length,mime_type:'application/json',
    release_scope:'PUBLIC_RELEASE_SAFE'
  }],
  assets:['PAGE_ONE','PAGE_TWO'].map((id,i)=>({
    slot_id:'STORYBOOK_IMAGE_'+(i+1),asset_id:id,master_ref:'gdrive:hns:source',
    master_revision:'fixture-rev-1',distribution_ref:'gdrive:siezeall:'+(i?'TEST_FILE_IMAGE_002':'TEST_FILE_IMAGE_001'),
    source_sha256:toSHA(bytes[id]),distribution_sha256:toSHA(bytes[id]),
    bytes:bytes[id].length,mime_type:'image/png',release_scope:'PUBLIC_RELEASE_SAFE',
    consumer_apps:['READY_SET'],status:'APPROVED_FOR_DISTRIBUTION'
  }))
};
const manifest={
  schema:'TAKY_ASSET_DISTRIBUTION_MANIFEST_V2',kind:'LEARNING_CONTENT',
  package_id:'STORY_FALL_TEST',package_version:'1.0.1',
  generated_at:new Date(now).toISOString(),effective_manifest_version:1,
  source_authority:'HNS_DRIVE_APPROVED_ASSET_MASTER',
  distribution_authority:'SIEZEALL_DRIVE_APPROVED_PACKAGE',
  consumer_apps:['READY_SET'],runtime_contract_min:1,runtime_contract_max:1,
  required_slots:['STORYBOOK_IMAGE_1','STORYBOOK_IMAGE_2'],
  revoked_package_ids:[],approval:{state:'USER_APPROVED',evidence_ref:'fixture:local-only'},
  ...parts
};
function sign(doc){
  const raw=Buffer.from(JSON.stringify(sort(Object.fromEntries(Object.entries(doc).filter(([k])=>k!=='signature')))));
  return {...doc,signature:{alg:'Ed25519',kid:'test-publisher',
    value:crypto.sign(null,raw,signer.privateKey).toString('base64')}};
}
let activeDoc=sign(manifest), reads=0;
// Cross-check against the EXISTING production V2 Python gate, not only the
// self-consistent JavaScript fixture. Never use the fixture as user approval.
const gatePython=[
  'import json,sys,base64',
  'sys.path.insert(0,sys.argv[1])',
  'from no_deploy_release_gate import inspect_manifest',
  'x=json.load(sys.stdin)',
  'issues=inspect_manifest(x["doc"],public_keys={"test-publisher":base64.b64decode(x["pub"])})',
  'print(json.dumps(issues))',
  'sys.exit(0 if not issues else 11)'
].join('\n');
const gateRoot=path.resolve(__dirname,'..','..','ENFORCEMENT');
function checkPythonGate(doc){
  const r=spawnSync('python',['-B','-c',gatePython,gateRoot],{
    encoding:'utf8',timeout:15000,
    input:JSON.stringify({doc,pub:Buffer.from(pub).toString('base64')})
  });
  if(r.error)throw r.error;
  return {code:r.status,errors:JSON.parse(r.stdout.trim()||'[]'),stderr:r.stderr};
}
const gatePass=checkPythonGate(activeDoc);
assert.equal(gatePass.code,0,JSON.stringify(gatePass));
assert.deepEqual(gatePass.errors,[]);
const unsignedSlots={...manifest};
delete unsignedSlots.required_slots;
const gateReject=checkPythonGate(sign(unsignedSlots));
assert.equal(gateReject.code,11,JSON.stringify(gateReject));
assert.ok(gateReject.errors.includes('REQUIRED_SLOTS_INVALID'));
console.log('TAKY_V2_PYTHON_JS_CANONICAL_INTEROPERABILITY_PASS (local fixture only)');
const existingFolder='111nmMqJvFfwKYoxaKBGmJWWMoqvCck0s';
const packageFolder='TEST_PARENT_PACKAGE_001';
const files={
  TEST_FILE_CATALOG_001:{parent:existingFolder,mime:'application/json',bytes:()=>Buffer.from(JSON.stringify(activeDoc))},
  TEST_FILE_CONTENT_001:{parent:packageFolder,mime:'application/json',bytes:()=>bytes.STORY_CONTENT},
  TEST_FILE_IMAGE_001:{parent:packageFolder,mime:'image/png',bytes:()=>bytes.PAGE_ONE},
  TEST_FILE_IMAGE_002:{parent:packageFolder,mime:'image/png',bytes:()=>bytes.PAGE_TWO}
};
const fakeDrive={files:{async get({fileId,alt}){
  const f=files[fileId];
  if(!f)throw Error('NO_SUCH_FILE');
  reads++;
  if(alt==='media')return {data:f.bytes()};
  return {data:{id:fileId,mimeType:f.mime,parents:[f.parent],
    size:String(f.bytes().length),trashed:false}};
}}};
const reader=DriveReader.create({drive:fakeDrive,
  catalogFileId:'TEST_FILE_CATALOG_001',
  catalogParentId:existingFolder,blobParentIds:[packageFolder]});
const oauth2Client={verifyIdToken:async ({idToken,audience})=>{
  if(idToken!==TOKEN)throw Error('unauthorized');
  assert.deepEqual(audience,[CLIENT]);
  return {getPayload:()=>({
    iss:'https://accounts.google.com',aud:CLIENT,
    sub:'TEST_PARENT_SUB',iat:nowSec-10,exp:nowSec+300
  })};
}};
(async()=>{
const storeRoot=await fs.mkdtemp(path.join(os.tmpdir(),'taky-content-host-'));
let server;
try{
  const store=await new LocalJsonStrongStore(storeRoot).init();
  const host=Host.create({
    clientIds:[CLIENT],oauth2Client,
    lookupMemberships:async()=>[{
      status:'ACTIVE',family_id:'TEST_FAMILY',self_member_id:'PARENT',
      role:'PARENT',learning_evidence_submit_member_ids:['CHILD'],permissions:[]
    }],
    store,verifySpecialistEvidence:async()=>({ok:false}),
    resolveIndexedEvidence:async()=>null,independentIndexOwnerVerifier:()=>null,
    allowedOrigins:[ORIGIN],approvedContentReader:reader,now:()=>now
  });
  assert.ok(host.routes.includes('/catalog'));
  assert.ok(host.routes.some(r=>r.startsWith('/blob/')));
  assert.equal(host.approved_content_version,'TAKY_APPROVED_CONTENT_READ_V1');
  server=http.createServer(host.handler);
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const base='http://127.0.0.1:'+server.address().port;
  const {updateReadyStorybooks}=await import(pathToFileURL(path.resolve(__dirname,'../../../Ready & Set/ready-remote-learning-content-v1.mjs')).href);
  const clientStore={
    pointer:null,ready:null,staged:0,activated:0,
    async getActive(){return this.pointer;},
    async stage(next,files){assert.equal(files.size,3);this.ready={next,files};this.staged++;},
    async activate({prior,next}){
      assert.equal(prior,this.pointer);
      assert.equal(this.ready?.next,next);
      this.pointer=next;this.activated++;
    }
  };
  // Unauthenticated requests never access catalog.
  const before=reads;
  const unauth=await fetch(base+'/catalog');assert.equal(unauth.status,401);
  assert.equal(reads,before);
  const badOrigin=await fetch(base+'/catalog',{
    headers:{Origin:'https://untrusted.example.test',Authorization:'Bearer '+TOKEN}
  });
  assert.equal(badOrigin.status,403);assert.equal(reads,before);
  const preflight=await fetch(base+'/catalog',{
    method:'OPTIONS',headers:{Origin:ORIGIN,'Access-Control-Request-Method':'GET'}
  });
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('access-control-allow-origin'),ORIGIN);
  const reqArgs={
    baseUrl:base,token:TOKEN,trustedKeys:{'test-publisher':pub},
    store:clientStore,isSafeToActivate:()=>true,subtle:crypto.webcrypto.subtle
  };
  const outcome=await updateReadyStorybooks(reqArgs);
  assert.equal(outcome.status,'ACTIVATED');
  assert.equal(outcome.pageCount,2);
  assert.equal(clientStore.pointer.book.title,book.title);
  assert.equal(clientStore.activated,1);
  const again=await updateReadyStorybooks(reqArgs);
  assert.equal(again.status,'UNCHANGED');
  assert.equal(clientStore.activated,1);
  // Wrong identity + unauthorized selector must not leak source bytes.
  const fake=await fetch(base+'/blob/WRONG@'+'0'.repeat(64),{
    headers:{Authorization:'Bearer '+TOKEN,Origin:ORIGIN}
  });
  assert.equal(fake.status,404);
  const invalidToken=await fetch(base+'/catalog',{headers:{Authorization:'Bearer '+'wrong'.repeat(5)}});
  assert.equal(invalidToken.status,401);
  const oldPointer=clientStore.pointer;
  activeDoc=sign({...manifest,effective_manifest_version:2});
  const altered=Buffer.from('altered');
  const original=bytes.PAGE_TWO;bytes.PAGE_TWO=altered;
  await assert.rejects(()=>updateReadyStorybooks(reqArgs),x=>
    x?.code==='CONTENT_FETCH_FAILED'||x?.code==='CONTENT_LENGTH_MISMATCH'||x?.code==='CONTENT_HASH_MISMATCH');
  assert.equal(clientStore.pointer,oldPointer);
  bytes.PAGE_TWO=original;
  const updated=await updateReadyStorybooks(reqArgs);
  assert.equal(updated.status,'ACTIVATED');assert.equal(clientStore.activated,2);
  console.log('TAKY_CONTENT_HOST_READY_CONSUMER_HTTP_E2E_PASS:'+
    ' auth+CORS+signed_catalog+3_blobs+safe_activation+unchanged+integrity_reject+upgrade');
  console.log('MOCK_DRIVE_READS_ONLY / MODEL_CALLS=0 / LIVE_PUBLISH=0');
}finally{
  if(server)await new Promise(r=>server.close(r));
  await fs.rm(storeRoot,{recursive:true,force:true});
}
})().catch(e=>{console.error(e);process.exitCode=1});
