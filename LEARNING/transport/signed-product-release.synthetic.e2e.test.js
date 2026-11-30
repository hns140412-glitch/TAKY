'use strict';
// No user records, no CURRENT or app writes. Real local filesystem CAS store.
// Trusted proof source here is a TEST-ONLY mock; must not be deployed.
const assert=require('node:assert/strict');
const fs=require('node:fs').promises,os=require('node:os'),path=require('node:path');
const {LocalJsonStrongStore}=require('./local-json-strong-store');
const Evidence=require('./central-learning-http-endpoint');
const Term=require('./term-recommendation-http-endpoint');
const Durable=require('./durable-evidence-store-adapter');
const crypto=require('node:crypto');
const sync=require('node:fs');
const Authority=require('../intake/independent-signed-forming-authority');
const Pipeline=require('../intake/index-forming-learning-consumption');
const Stage=require('../projection/approved-learning-stage');
const Release=require('./signed-product-release');
const ruleVersion=require('../data/learning-reference-pattern-projection-rules-v1.json').version;
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function verifiedCandidate(rawPath,rawSha){
 const id='REF-081';
 const candidate={source_id:id,source_ref:'INDEX:'+id,
  source_family:'EDUCATION_REFERENCE',source_type:'DOCUMENT',
  authority_class:'REFERENCE_ONLY',detail_anchor:'RAW:LINE:1',
  index_version:'TEST_ONLY_INDEX_OWNER',review_evidence_refs:['TEST_ONLY_OWNER_ATTESTATION'],
  provenance:['FIXTURE_INDEX:'+id,'RAW_SHA256:'+rawSha],
  relations:[{type:'CONCEPT_RELATION',target:'WEATHER_FRONT',anchor:'LINE:1'}]};
 const input={query_context:{consumer_app:'HIDE_SEEK',function_id:'TEST_FORMING_SOURCE',
  requested_behavior:'SCOPED_TERM_REVIEW'},candidates:[candidate]};
 const verifier=()=>{assert.equal(sha(sync.readFileSync(rawPath)),rawSha);return ({issuer:'INDEXING_OWNER',reviewed:true,decision:'INDEXED',
  domain_use_authorized:true,source_id:candidate.source_id,source_ref:candidate.source_ref,
  source_family:candidate.source_family,source_type:candidate.source_type,
  authority_class:candidate.authority_class,detail_anchor:candidate.detail_anchor,
  index_version:candidate.index_version,review_evidence_refs:candidate.review_evidence_refs,
  provenance:candidate.provenance,relations:candidate.relations});};
 const prepared=Pipeline.prepare(input,verifier,{owner_namespace:'LEARNING_OS',
  forming_kind:'CONTENT_FORMING',target_consumer:'HIDE_SEEK',ruleset_revision:ruleVersion});
 assert.equal(prepared.ok,true);
 return prepared;
}
function prepareFixture(){
 const tmp=sync.mkdtempSync(path.join(os.tmpdir(),'taky-signature-test-'));
 const authorityRoot=path.join(tmp,'approvals');
 const evidenceRoot=path.join(tmp,'evidence');
 sync.mkdirSync(authorityRoot);sync.mkdirSync(evidenceRoot);
 const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
 const keyPath=path.join(tmp,'owner-trust-public.pem');
 sync.writeFileSync(keyPath,publicKey.export({type:'spki',format:'pem'}));
 const expectedSpkiSha256=sha(publicKey.export({type:'spki',format:'der'}));
 const opts=Authority.fromTrustedHostSettings({publicKeyPath:keyPath,expectedSpkiSha256});
 assert.equal(opts.configured,true);

 const proof=Buffer.from('SYNTHETIC RAW MINING: weather concepts; NOT PRODUCTION');
 sync.writeFileSync(path.join(tmp,'raw-source.txt'),proof);
 const rawSha=sha(proof);
 assert.equal(sha(sync.readFileSync(path.join(tmp,'raw-source.txt'))),rawSha);
 sync.writeFileSync(path.join(evidenceRoot,'scope-evidence.txt'),proof);
 const prepared=verifiedCandidate(path.join(tmp,'raw-source.txt'),rawSha);
 const receipt={issuer:'FORMING_APPROVAL_AUTHORITY',decision:'APPROVED',
  artifact_id:prepared.formed.artifact_id,artifact_revision:prepared.formed.artifact_revision,
  owner_namespace:'LEARNING_OS',target_consumer:'HIDE_SEEK',
  approved_by:'TEST_ONLY_ED25519_KEY',approved_at:'2026-10-14T21:00:00Z',
  evidence_ref:'scope-evidence.txt',evidence_sha256:sha(proof)};
 receipt.approval_signature_ed25519=crypto.sign(null,Authority.message(receipt),privateKey).toString('base64');
 const approvalRecordPath=path.join(authorityRoot,'approved-test.json');
 sync.writeFileSync(approvalRecordPath,JSON.stringify(receipt));
 return {tmp,authorityRoot,evidenceRoot,privateKey,keyPath,expectedSpkiSha256,
  opts:{authorityRoot,evidenceRoot,independentAuthorityCheck:opts.independentAuthorityCheck},
  prepared,receipt,approvalRecordPath};
}


const fixture=prepareFixture();
const stageId='release-bot-'+crypto.randomBytes(8).toString('hex');
assert.equal(Stage.stageApproved({prepared:fixture.prepared,approvalRecordPath:fixture.approvalRecordPath,authorityOptions:fixture.opts,stageId}).ok,true);
const staged=Stage.loadStaged(stageId);
const stageDir=path.join(Stage.STAGING_ROOT,stageId);
const releaseKey=crypto.generateKeyPairSync('ed25519');
let proof={release_id:'SYNTHETIC_HOST:RELEASE_1',host_id:'SYNTHETIC_HOST',stage_id:stageId,
 stage_manifest_sha256:sha(sync.readFileSync(path.join(stageDir,'manifest.json'))),registry_sha256:staged.manifest.registry_sha256,
 artifact_id:staged.manifest.artifact_id,artifact_revision:staged.manifest.artifact_revision,
 approved_source_ids:staged.manifest.source_ids,approved_source_refs:staged.registry.sources.map(s=>s.source_ref),
 target_consumer:'HIDE_SEEK',owner_namespace:'LEARNING_OS',ruleset_revision:ruleVersion,
 not_before:'2020-01-01T00:00:00Z',expires_at:'2099-01-01T00:00:00Z',
 family_id:'LOCAL_FIXTURE_FAMILY',member_id:'CHILD_A',school_stage:'E5',subject:'SCIENCE'};
const sign=()=>{proof.signature_ed25519=crypto.sign(null,Release.message(proof),releaseKey.privateKey).toString('base64');};sign();
let revoked=false;
const trust={publicKeyPem:releaseKey.publicKey.export({type:'spki',format:'pem'}),expectedSpkiSha256:sha(releaseKey.publicKey.export({type:'spki',format:'der'})),
 formingPublicKeyPem:sync.readFileSync(fixture.keyPath,'utf8'),formingExpectedSpkiSha256:fixture.expectedSpkiSha256,
 host_id:'SYNTHETIC_HOST',release_id:proof.release_id,owner_namespace:'LEARNING_OS',
 isRevoked:()=>revoked,resolveRelease:()=>({proof,prepared:fixture.prepared,approvalRecordPath:fixture.approvalRecordPath,authorityRoot:fixture.authorityRoot,evidenceRoot:fixture.evidenceRoot})};
assert.throws(()=>Release.create({...trust,expectedSpkiSha256:undefined}));
assert.throws(()=>Release.create({...trust,publicKeyPem:trust.formingPublicKeyPem,expectedSpkiSha256:trust.formingExpectedSpkiSha256}));
const TOKEN='test-local-bearer-token-123456';
const principal={authenticated:true,principal_id:'PARENT',
 families:[{family_id:'LOCAL_FIXTURE_FAMILY',self_member_id:'PARENT',
            authorized_member_ids:['CHILD_A']}]};
const auth=async token=>{if(token!==TOKEN)throw Error('BAD_TOKEN');return principal;};
const headers={'authorization':'Bearer '+TOKEN,'content-type':'application/json'};
const term={id:'science-e5-front',term:'한랭전선',subject:'SCIENCE',
 meaning:'찬 공기와 따뜻한 공기의 경계가 형성하는 전선',gradeBand:'5-6',
 source_ref:'CURR:SCIENCE:5-6:FRONT',
 grade_alignment:{state:'VERIFIED',source_ref:'CURR:SCIENCE:5-6:FRONT'},
 components:[{text:'寒',meaning:'차다'}],hanja:'寒冷前線',
 concept:{relations:['대기의 이동']},unit_tags:['날씨']};
const recReq=member=>({
 path:Term.ENDPOINT,method:'POST',headers,
 body:JSON.stringify({family_id:'LOCAL_FIXTURE_FAMILY',member_id:member,
                      subject:'SCIENCE',unit_context:['날씨'],limit:2})});
// The REAL Hide & Seek TERM_DECODER uses "term:"+catalogId in its event.
const packet=(id,target='term:science-e5-front')=>({
 packet_id:'hide-seek:'+id,source_app:'hide-seek',
 context:{family_id:'LOCAL_FIXTURE_FAMILY',member_id:'CHILD_A',
          subject:'science',concept_skill_target:'vocabulary',
          learning_target_id:target},
 event:{source:'hide-seek',event_id:id,occurred_at:id.includes('correct')?'2026-10-15T00:00:00.000Z':id.includes('reset')?'2026-10-16T00:00:00.000Z':'2026-10-14T00:00:00.000Z',
  event_type:'RETRIEVAL_RESULT',payload:{
    subject:'science',concept_skill_target:'vocabulary',interaction_mode:'RECALL',assisted:false,
    learning_target_id:target,instrument_version:'HIDE_CODE_RED_V1',
    // Client-owned declaration must be ignored:
    verification_candidate:{verifier_type:'RETRIEVAL_EXACT_MATCH',
      verifier_version:'FORGED',basis:'DETERMINISTIC_LOCAL_MATCH',
      outcome:1,reference_id:'client:forged'}
  }}
});
const request=body=>({method:'POST',path:Evidence.ENDPOINT,headers,body:JSON.stringify(body)});
const parsed=res=>JSON.parse(res.body);
// Pure selector replay/shuffle checks use synthetic receipt-backed rows only.
const Selector=require('../pedagogy/grade-aware-term-selector');
const rows=[['a','WRONG'],['b','WRONG'],['c','CORRECT'],['d','CORRECT']].map(([event_id,result_type],i)=>({
 event_id,result_type,term_id:'synthetic',interaction_mode:'CORE',assisted:false,
 verification_receipt_id:'synthetic-receipt:'+event_id,observed_at:`2026-11-01T00:00:0${i}Z`
}));
const summary=Selector.evidenceSummary(rows,'synthetic');
assert.equal(summary.active_wrong,0);assert.equal(summary.wrong,2);
assert.deepEqual(Selector.evidenceSummary([...rows].reverse(),'synthetic'),summary);
assert.deepEqual(Selector.evidenceSummary([...rows,...rows],'synthetic'),summary);
assert.equal(Selector.evidenceSummary(rows.slice(0,3).concat(rows[2]),'synthetic').active_wrong,2);
assert.equal(Selector.evidenceSummary(rows.map(r=>({...r,verification_receipt_id:''})),'synthetic').active_wrong,2);
assert.equal(Selector.evidenceSummary(rows.map(r=>({...r,assisted:true})),'synthetic').active_wrong,2);
assert.equal(Selector.evidenceSummary(rows.map(r=>({...r,interaction_mode:'LINK'})),'synthetic').active_wrong,2);
// Assisted historical attempts must not trap a child in perpetual recovery
// after two newer independent, unassisted, verified retrieval successes.
const formerlyAssisted=rows.map((r,i)=>({...r,term_id:term.id,assisted:i===0}));
const ranked=events=>Selector.select({
 learner_profile:{school_stage:'E5'},subject:'SCIENCE',
 candidate_terms:[term],term_evidence:events
}).recommendations[0];
assert.equal(ranked(formerlyAssisted).priority,'REINFORCE');
assert.equal(ranked(formerlyAssisted).evidence_summary.assisted,1);
assert.equal(ranked(formerlyAssisted).evidence_summary.active_assisted,0);
const laterHelp={...formerlyAssisted.at(-1),event_id:'new-assisted',
 observed_at:'2026-11-01T00:00:05Z',assisted:true};
assert.equal(ranked([...formerlyAssisted,laterHelp]).priority,'RECOVERY');
assert.equal(ranked([...formerlyAssisted,laterHelp]).learning_pattern_plan.recovery.concept_gap,false);
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'taky-learning-durable-feedback-'));
 try{
  let store=await new LocalJsonStrongStore(dir).init();
  const buildTerm=store=>Term.create({verifyBearerToken:auth,durableTermStore:store,trustedProductRelease:trust,
   resolveLearnerProfile:async()=>({school_stage:'E5'}),
   resolveCurriculumTerms:async()=>({source_ref:'CURR:SCIENCE:5-6:FRONT',terms:[term]})});
  let recommendation=buildTerm(store);
  const first=parsed(await recommendation.handle(recReq('CHILD_A')));
  assert.equal(first.ok,true,JSON.stringify(first));
  assert.equal(first.authority,'TAKY_LEARNING_ENGINE_CORE');
  assert.equal(first.trace.product_release.release_id,proof.release_id);
  assert.deepEqual(first.trace.product_release.approved_source_ids,['REF-081']);
  const hideCard=first.cards[0];assert.ok(hideCard.miningLearningPattern);
  assert.equal(hideCard.meaning,term.meaning);assert.equal(hideCard.source,term.source_ref);
  assert.deepEqual(hideCard.miningLearningPattern.source_refs,['INDEX:REF-081']);
  // The real production HTTP host must forward host-only trust.
  const Host=require('./central-learning-production-host');
  const http=require('node:http');
  const audience='SYNTHETIC_RELEASE_HOST_CLIENT';
  const fixedNow=Date.now(),nowSec=Math.floor(fixedNow/1000);
  const oauth2Client={verifyIdToken:async({idToken,audience:audiences})=>{
    assert.equal(idToken,TOKEN);assert.deepEqual(audiences,[audience]);
    return {getPayload:()=>({iss:'https://accounts.google.com',
      aud:audience,sub:'SYNTHETIC_PARENT',iat:nowSec-30,exp:nowSec+300})};
  }};
  const lookupMemberships=async()=>[{
    status:'ACTIVE',family_id:'LOCAL_FIXTURE_FAMILY',
    self_member_id:'PARENT',role:'PARENT',
    learning_evidence_submit_member_ids:['CHILD_A'],permissions:[]
  }];
  const host=Host.create({
    clientIds:[audience],oauth2Client,lookupMemberships,store,
    verifySpecialistEvidence:async()=>({ok:false}),
    resolveIndexedEvidence:async()=>null,independentIndexOwnerVerifier:()=>null,
    resolveLearnerProfile:async()=>({school_stage:'E5'}),
    resolveCurriculumTerms:async()=>({
      source_ref:'CURR:SCIENCE:5-6:FRONT',terms:[term]}),
    trustedProductRelease:trust,
    allowedOrigins:['https://synthetic.example.test'],now:()=>fixedNow
  });
  const server=http.createServer(host.handler);
  await new Promise((ok,err)=>server.once('error',err).listen(0,'127.0.0.1',ok));
  try{
    const base='http://127.0.0.1:'+server.address().port;
    const post=async(body,origin='https://synthetic.example.test')=>{
      const result=await fetch(base+Term.ENDPOINT,{
        method:'POST',headers:{...headers,origin},body:JSON.stringify(body)});
      return {status:result.status,data:await result.json()};
    };
    const scope=JSON.parse(recReq('CHILD_A').body);
    const live=await post(scope);
    assert.equal(live.status,200,JSON.stringify(live.data));
    assert.equal(live.data.authenticated_server_response,true);
    assert.equal(live.data.trace.product_release.release_id,proof.release_id);
    assert.deepEqual(live.data.trace.product_release.approved_source_ids,['REF-081']);
    assert.deepEqual(live.data.cards[0].miningLearningPattern.source_refs,['INDEX:REF-081']);
    assert.equal(live.data.cards[0].meaning,term.meaning);
    assert.equal((await post({...scope,member_id:'CHILD_B'})).status,403);
    assert.equal((await post(scope,'https://untrusted.example.test')).status,403);
    assert.equal((await post({...scope,trustedProductRelease:trust})).status,400);
  }finally{await new Promise(done=>server.close(done));}
  const original=structuredClone(proof);
  const denied=async()=>assert.equal((await recommendation.handle(recReq('CHILD_A'))).status,503);
  proof.signature_ed25519=crypto.sign(null,Release.message(proof),fixture.privateKey).toString('base64');await denied();proof=structuredClone(original);
  proof.signature_ed25519=Buffer.alloc(64).toString('base64');await denied();proof=structuredClone(original);
  for(const [k,v] of Object.entries({host_id:'OTHER',release_id:'REPLAY',owner_namespace:'OTHER',school_stage:'E1',member_id:'OTHER',target_consumer:'OTHER',expires_at:'2021-01-01T00:00:00Z',not_before:'2098-01-01T00:00:00Z',artifact_revision:'CHANGED',ruleset_revision:'CHANGED',approved_source_ids:['UNAPPROVED']})){
   proof[k]=v;sign();await denied();proof=structuredClone(original);
  }
  revoked=true;await denied();revoked=false;
  const approvalBytes=sync.readFileSync(fixture.approvalRecordPath);
  sync.writeFileSync(fixture.approvalRecordPath,JSON.stringify({...fixture.receipt,approved_by:'TAMPER'}));await denied();sync.writeFileSync(fixture.approvalRecordPath,approvalBytes);
  const preparedOriginal=structuredClone(fixture.prepared);fixture.prepared.formed.artifact_revision='CHANGED';await denied();fixture.prepared=preparedOriginal;
  const manifestPath=path.join(stageDir,'manifest.json'),mb=sync.readFileSync(manifestPath);
  sync.appendFileSync(manifestPath,' ');await denied();sync.writeFileSync(manifestPath,mb);
  const rb=sync.readFileSync(path.join(stageDir,'registry.json'));sync.appendFileSync(path.join(stageDir,'registry.json'),' ');await denied();sync.writeFileSync(path.join(stageDir,'registry.json'),rb);

  assert.equal(first.term_recommendations[0].priority,'DISCOVERY');
  assert.equal(first.trace.evidence_count,0);
  const ingest=Evidence.create({store,verifyBearerToken:auth,
   verifySpecialistEvidence:async({packet:p})=>{
    // TEST fixture trusted server evaluator, never browser-provided proof.
    const x=structuredClone(p);
    x.event.payload.verification_candidate={
      basis:'DETERMINISTIC_LOCAL_MATCH',verifier_type:'RETRIEVAL_EXACT_MATCH',
      verifier_version:'TEST_VERIFIER_ONLY',outcome:p.event.event_id.includes('correct')?1:0,
      reference_id:'server-owned:test:science-front'
    };
    return {ok:true,packet:x};
   }});
  // Unverified browser evidence remains observation only and must not affect
  // word difficulty or be replayed as a verified failure.
  const unverified=Evidence.create({store,verifyBearerToken:auth});
  const forged=parsed(await unverified.handle(request(packet('bad-client-proof'))));
  assert.equal(forged.acknowledgement_kind,'OBSERVATION_INGEST_RECEIPT');
  let afterForged=parsed(await recommendation.handle(recReq('CHILD_A')));
  assert.equal(afterForged.trace.evidence_count,0);
  assert.equal(afterForged.term_recommendations[0].priority,'DISCOVERY');
  for(const id of ['server-reviewed-wrong-1','server-reviewed-wrong-2']){
   const ack=parsed(await ingest.handle(request(packet(id))));
   assert.equal(ack.ok,true);
   assert.equal(ack.storage_confirmed,true);
   assert.equal(ack.acknowledgement_kind,'REAL_EVIDENCE_RECEIPT');
  }
  // The data actually persisted; reopen the store rather than reuse responses.
  store=await new LocalJsonStrongStore(dir).init();
  recommendation=buildTerm(store);
  const after=parsed(await recommendation.handle(recReq('CHILD_A')));
  assert.equal(after.ok,true,JSON.stringify(after));
  assert.equal(after.trace.evidence_count,2);
  assert.equal(after.term_recommendations[0].priority,'RECOVERY');
  assert.equal(after.term_recommendations[0].evidence_summary.wrong,2);
  assert.ok(after.term_recommendations[0].reasons.includes('RECOVERY_NEEDED'));
  assert.equal(after.term_recommendations[0].learning_pattern_plan.recovery.route,'TARGETED_CONCEPT_REVIEW');
  for(const id of ['correct-1','correct-2']){
   const ack=parsed(await ingest.handle(request(packet(id))));
   assert.equal(ack.acknowledgement_kind,'REAL_EVIDENCE_RECEIPT');
  }
  let resolved=parsed(await recommendation.handle(recReq('CHILD_A')));
  assert.equal(resolved.term_recommendations[0].priority,'REINFORCE');
  assert.equal(resolved.term_recommendations[0].evidence_summary.wrong,2);
  assert.equal(resolved.term_recommendations[0].evidence_summary.active_wrong,0);
  assert.equal(resolved.term_recommendations[0].learning_pattern_plan.recovery.concept_gap,false);
  assert.ok(resolved.cannot_influence?.includes('MASTERY_CLAIM')||!JSON.stringify(resolved).includes('"priority":"MASTERY"'));
  await ingest.handle(request(packet('correct-2')));
  assert.equal(parsed(await recommendation.handle(recReq('CHILD_A'))).trace.evidence_count,4);
  await ingest.handle(request(packet('reset-wrong')));
  assert.equal(parsed(await recommendation.handle(recReq('CHILD_A'))).term_recommendations[0].priority,'RECOVERY');
  assert.equal((await recommendation.handle(recReq('CHILD_B'))).status,403);
  const key=Durable.stateKey({family_id:'LOCAL_FIXTURE_FAMILY',member_id:'CHILD_A'});
  const saved=await store.getWithMetadata(key,{type:'json',consistency:'strong'});
  assert.equal(saved.consistency,'strong');
  const group=Object.values(saved.data.scope_receipts)[0];
  assert.equal(group.canonical_evidence.length,5);
  const Feedback=require('../lifecycle/outcome-growth-feedback');
  const Growth=require('./durable-growth-strategy-store-adapter');
  const feedback=Feedback.derive({outcome:group.canonical_evidence[0],
   prior_decision:{execution_status:'PEDAGOGICAL_ACTION_AVAILABLE'},
   prior_evidence_gap:{gap_id:'SYNTHETIC_GAP',gap_type:'REFERENCE_EVIDENCE_REQUIRED',scope:{member_id:'CHILD_A',subject:'science',concept_skill_target:'vocabulary'}},
   index_gap_route:{decision:'MINING_REQUEST',index_sufficient:false}});
  assert.equal(feedback.ok,true);
  assert.equal(feedback.mining_strategy_feedback_candidate.promotion_authorized,false);
  assert.equal(feedback.mining_strategy_feedback_candidate.requires_mining_evaluation,true);
  const growth=await Growth.appendFeedback(store,{family_id:'LOCAL_FIXTURE_FAMILY',real_evidence_receipt:group.receipt,outcome_feedback:feedback,prior_gap_id:'SYNTHETIC_GAP',index_gap_decision:'MINING_REQUEST',recorded_at:'2026-11-16T00:00:00Z'});
  assert.equal(growth.ok,true,JSON.stringify(growth));
  assert.equal(growth.entry.promotion_state,'CANDIDATE_ONLY');
  assert.equal(growth.entry.promotion_authority,false);
  assert.equal(Stage.loadStaged(stageId).manifest.operational,false);
  const Receipt=require('../receipts/real-evidence-receipt');
  const legacy=Receipt.issueBatchReceipt(group.canonical_evidence,{digest_version:1});
  assert.equal(Receipt.validateBatchReceipt(legacy.receipt,legacy.canonical_evidence).ok,true);
  const modeTamper=structuredClone(group.canonical_evidence);modeTamper[0].interaction_mode='RECALL_FORGED';
  assert.equal(Receipt.validateBatchReceipt(group.receipt,modeTamper).ok,false);
  // Tamper a server-side record, even with a valid strong-store etag. Reject.
  const changed=structuredClone(saved.data);
  Object.values(changed.scope_receipts)[0].canonical_evidence[0].verified_outcome=1;
  const update=await store.setJSON(key,changed,{onlyIfMatch:saved.etag});
  assert.equal(update.modified,true);
  const refused=parsed(await recommendation.handle(recReq('CHILD_A')));
  assert.equal(refused.ok,false);
  assert.equal(refused.reason,'TERM_EVIDENCE_UNAVAILABLE');
  assert.throws(()=>Term.create({verifyBearerToken:auth,
    resolveLearnerProfile:async()=>({school_stage:'E5'}),
    resolveCurriculumTerms:async()=>({terms:[]}),
    durableTermStore:store,resolveTermEvidence:async()=>[]}),
    /AMBIGUOUS_TERM_EVIDENCE_AUTHORITY/);
 }finally{await fs.rm(dir,{recursive:true,force:true});await fs.rm(stageDir,{recursive:true,force:true});await fs.rm(fixture.tmp,{recursive:true,force:true});}
})().then(()=>console.log('SIGNED_PRODUCT_RELEASE_FULL_LOOP_PASS raw SHA -> index owner -> Forming signature -> non-operational stage -> independent product signature -> Term HTTP -> Hide card -> durable verified wrong/correct -> recommendation change -> persisted mining candidate; NO POLICY PROMOTION; SYNTHETIC ONLY'))
 .catch(e=>{console.error(e);process.exitCode=1});
