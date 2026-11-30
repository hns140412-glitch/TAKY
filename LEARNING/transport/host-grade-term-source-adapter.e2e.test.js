'use strict';
// An actual authenticated local HTTP composition test using the current
// central Host, existing family member profile, and pinned Hide & Seek pack.
// All profiles, answers and keys are synthetic; no real family account.
const assert=require('node:assert/strict');
const fs=require('node:fs'),fsa=require('node:fs/promises');
const path=require('node:path'),os=require('node:os'),http=require('node:http');
const crypto=require('node:crypto');
const {LocalJsonStrongStore}=require('./local-json-strong-store');
const Profile=require('./family-member-profile-http-endpoint');
const Source=require('./host-grade-term-source-adapter');
const Host=require('./central-learning-production-host');
const PACK=path.resolve(__dirname,'../../../Hide & Seek/data/learning-term-recommendation-packs-v1.json');
const PACK_SHA='873d02c5831e51ee03f6ce405ef108781afbdfb83c87db9db5ac53df1c03fc33';
const ID_TOKEN='LOCAL_TEST_ONLY_BEARER_1234567';
const F='TEST_ONLY_FAMILY',M='TEST_ONLY_CHILD';
const t0=Math.floor(Date.now()/1000);
const oauth2Client={verifyIdToken:async({idToken,audience})=>{
  assert.equal(idToken,ID_TOKEN);assert.deepEqual(audience,['TEST_ONLY_CLIENT']);
  return {getPayload:()=>({iss:'https://accounts.google.com',aud:'TEST_ONLY_CLIENT',
    sub:'TEST_ONLY_PARENT',iat:t0-30,exp:t0+300})};
}};
const membership=async()=>[{status:'ACTIVE',family_id:F,self_member_id:'PARENT',
 role:'PARENT',learning_evidence_submit_member_ids:[M,'TEST_SECOND_CHILD'],permissions:[]}];
function packet(id,term,answer,mode,at){
 return {packet_id:'hide-seek:'+id,source_app:'hide-seek',context:{
  family_id:F,member_id:M,subject:'science',concept_skill_target:'vocabulary',
  learning_target_id:'term:'+term.id
 },event:{source:'hide-seek',event_id:id,occurred_at:at,
  event_type:'RETRIEVAL_ATTEMPT_RESULT',payload:{
    subject:'science',concept_skill_target:'vocabulary',
    learning_target_id:'term:'+term.id,instrument_version:'HIDE_TERM_DECODER_V1',
    interaction_mode:mode,assisted:false,attemptCount:1,
    verification_observation:{response_value:answer},
    verification_candidate:{verifier_type:'RETRIEVAL_EXACT_MATCH',outcome:1,
      reference_id:'CLIENT_FORGED_FAKE_PROOF'}
  }}};
}
(async()=>{
 const dir=await fsa.mkdtemp(path.join(os.tmpdir(),'taky-real-host-grade-e2e-'));
 let server;
 try{
  const store=await new LocalJsonStrongStore(dir).init();
  const source=Source.create({store,catalogPath:PACK,expectedSha256:PACK_SHA});
  await assert.rejects(source.resolveLearnerProfile({family_id:F,member_id:M}),
    /CONFIRMED_PROFILE_NOT_PUBLISHED/);
  const school={member_id:M,profile_version:1,display_name:'TEST ONLY',
   legal_name:'',nickname:'',family_role:'CHILD',birth_date:'',school_stage:'E5',
   share_name_mode:'NAME_NICKNAME',status:'CONFIRMED',updated_at:'2026-11-17T00:00:00.000Z'};
  await store.setJSON(Profile.key(F,M),school,{onlyIfNew:true});
  const profile=await source.resolveLearnerProfile({family_id:F,member_id:M});
  assert.equal(profile.school_stage,'E5');
  const terms=await source.resolveCurriculumTerms({family_id:F,member_id:M,
    subject:'SCIENCE',learner_profile:profile});
  assert.ok(terms.terms.length>=15);
  assert.ok(terms.terms.every(t=>t.grade_alignment.state==='VERIFIED'
    &&t.source_ref===t.grade_alignment.source_ref));
  const target=terms.terms[0];
  assert.match(target.id,/[가-힣]/u);
  assert.ok(target.meaning);
  const fake=packet('forged-answer',target,'not a correct answer','RECALL',
    '2026-11-13T00:00:00.000Z');
  const reviewed=await source.verifySpecialistEvidence({
    packet:fake,identity:{family_id:F,authorized_member_ids:[M]}});
  assert.equal(reviewed.ok,true);
  assert.equal(reviewed.packet.event.payload.verification_candidate.outcome,0);
  assert.ok(reviewed.packet.event.payload.verification_candidate.reference_id.includes(target.id));
  assert.equal((await source.verifySpecialistEvidence({
    packet:packet('unapproved-essay',target,target.term,'WRITING','2026-11-14T00:00:00Z'),
    identity:{family_id:F,authorized_member_ids:[M]}
  })).ok,false);
  const host=Host.create({clientIds:['TEST_ONLY_CLIENT'],oauth2Client,
    lookupMemberships:membership,store,
    verifySpecialistEvidence:source.verifySpecialistEvidence,
    resolveIndexedEvidence:async()=>null,independentIndexOwnerVerifier:()=>null,
    resolveLearnerProfile:source.resolveLearnerProfile,
    resolveCurriculumTerms:source.resolveCurriculumTerms,
    allowedOrigins:['https://fixture.invalid']});
  assert.ok(host.routes.includes('/api/learning/term-recommendations'));
  server=http.createServer((req,res)=>host.handler(req,res));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const post=async(route,body,token=ID_TOKEN)=>{
    const r=await fetch(url+route,{method:'POST',headers:{
      'authorization':'Bearer '+token,'content-type':'application/json'
    },body:JSON.stringify(body)});
    return {code:r.status,data:await r.json()};
  };
  const scope={family_id:F,member_id:M,subject:'SCIENCE',unit_context:[],limit:36};
  const initial=await post('/api/learning/term-recommendations',scope);
  assert.equal(initial.code,200,JSON.stringify(initial.data));
  assert.equal(initial.data.authenticated_server_response,true);
  assert.equal(initial.data.term_recommendations.length,terms.terms.length);
  assert.equal(initial.data.term_recommendations.find(x=>x.term_id===target.id).priority,'DISCOVERY');
  assert.equal((await post('/api/learning/term-recommendations',scope,'NOT_A_VERIFIED_TOKEN_1234')).code,401);
  assert.equal((await post('/api/learning/term-recommendations',{...scope,member_id:'OTHER_CHILD'})).code,403);
  // An authorized member with no confirmed grade cannot inherit a sibling's
  // E5 profile or accept a grade supplied by the browser.
  const noGrade=await post('/api/learning/term-recommendations',
    {...scope,member_id:'TEST_SECOND_CHILD'});
  assert.equal(noGrade.code,503);
  assert.equal(noGrade.data.reason,'LEARNER_PROFILE_UNAVAILABLE');
  const at=['2026-11-13T00:00:00.000Z','2026-11-13T00:00:01.000Z',
    '2026-11-14T00:00:00.000Z','2026-11-14T00:00:01.000Z'];
  for(const [i,answer] of ['wrong1','wrong2',target.term,target.term].entries()){
    const ack=await post('/api/learning/evidence',packet('actual-'+i,target,answer,'RECALL',at[i]));
    assert.equal(ack.code,200,JSON.stringify(ack.data));
    assert.equal(ack.data.acknowledgement_kind,'REAL_EVIDENCE_RECEIPT');
    if(i===1){
      const afterWrong=await post('/api/learning/term-recommendations',scope);
      assert.equal(afterWrong.data.term_recommendations.find(x=>x.term_id===target.id).priority,'RECOVERY');
    }
  }
  const afterRight=await post('/api/learning/term-recommendations',scope);
  const selected=afterRight.data.term_recommendations.find(x=>x.term_id===target.id);
  assert.equal(selected.priority,'REINFORCE');
  assert.equal(selected.evidence_summary.wrong,2);
  assert.equal(selected.evidence_summary.active_wrong,0);
  assert.equal(selected.evidence_summary.correct,2);
  const essay=await post('/api/learning/evidence',
    packet('open-writing',target,target.term,'WRITING','2026-11-15T00:00:00.000Z'));
  assert.equal(essay.code,200);
  assert.equal(essay.data.acknowledgement_kind,'OBSERVATION_INGEST_RECEIPT');
  const afterEssay=await post('/api/learning/term-recommendations',scope);
  assert.equal(afterEssay.data.term_recommendations.find(x=>x.term_id===target.id)
    .evidence_summary.correct,2);
  const reopened=new LocalJsonStrongStore(dir);await reopened.init();
  const restartSource=Source.create({store:reopened,catalogPath:PACK,expectedSha256:PACK_SHA});
  assert.equal((await restartSource.resolveLearnerProfile({family_id:F,member_id:M})).school_stage,'E5');
  const offline=await source.verifySpecialistEvidence({packet:packet(
    'malicious-client-confirmation',target,'wrong','RECALL',at[3]),
    identity:{family_id:F,authorized_member_ids:['OTHER']}});
  assert.equal(offline.ok,false);
  assert.throws(()=>Source.create({store,catalogPath:PACK,expectedSha256:'0'.repeat(64)}),
    /TERM_CATALOG_SHA256_CHANGED_HOLD/);
  console.log('CENTRAL_HOST_REAL_CATALOG_GRADE_SESSION_E2E_PASS',
    JSON.stringify({route_active:true,source_sha256:PACK_SHA,
      profile_from_strong_store:true,subjects:host.routes.length,catalog_term_count:terms.terms.length,
      exact_answer_server_verified:true,wrong:2,correct:2,sequence:['DISCOVERY','RECOVERY','REINFORCE'],
      unauthorized_member_denied:true,oauth_invalid_denied:true,
      forged_client_correct_denied:true,essay_not_autograded:true,
      durable_restart:true,real_identity:false,real_service_deployed:false}));
 }finally{
  if(server)await new Promise(resolve=>server.close(resolve));
  await fsa.rm(dir,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e);process.exitCode=1});
