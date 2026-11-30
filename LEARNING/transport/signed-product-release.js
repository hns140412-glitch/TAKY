'use strict';
// Host-only trust configuration. This adapter never publishes or mutates a stage.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const Authority=require('../intake/independent-signed-forming-authority');
const Stage=require('../projection/approved-learning-stage');
const {previewBoundApproved}=require('../projection/forming-approved-input');
const Router=require('../projection/mining-learning-pattern-router');
const Selector=require('../pedagogy/grade-aware-term-selector');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const fields=['release_id','host_id','stage_id','stage_manifest_sha256','registry_sha256','artifact_id','artifact_revision','approved_source_ids','approved_source_refs','target_consumer','owner_namespace','ruleset_revision','not_before','expires_at','family_id','member_id','school_stage','subject'];
function message(proof){
 const body={};for(const k of fields){
  const v=proof?.[k];
  if(k==='approved_source_ids'||k==='approved_source_refs'){
   if(!Array.isArray(v)||!v.length||v.length>1000||new Set(v).size!==v.length||v.some(x=>typeof x!=='string'||!x||x.length>2048))throw Error('RELEASE_SOURCE_SCOPE_INVALID');
  }else if(typeof v!=='string'||!v||v!==v.trim()||v.length>2048)throw Error('RELEASE_FIELD_REQUIRED:'+k);
  body[k]=v;
 }
 return Buffer.from('TAKY:PRODUCT_RELEASE:ED25519:V1\n'+canonical(body));
}
function create(config={}){
 const {publicKeyPem,expectedSpkiSha256,formingPublicKeyPem,formingExpectedSpkiSha256,
 host_id,release_id,owner_namespace,resolveRelease,isRevoked,now=()=>Date.now()}=config;
 const key=Authority.pinPublicKey(publicKeyPem,expectedSpkiSha256);
 Authority.pinPublicKey(formingPublicKeyPem,formingExpectedSpkiSha256);
 if(expectedSpkiSha256===formingExpectedSpkiSha256)throw Error('DISTINCT_RELEASE_KEY_REQUIRED');
 if(!host_id||!release_id||owner_namespace!=='LEARNING_OS'||typeof resolveRelease!=='function'||typeof isRevoked!=='function')throw Error('HOST_RELEASE_TRUST_REQUIRED');
 return Object.freeze({async apply(runtime,scope){
  const bundle=structuredClone(await resolveRelease());
  const {proof,prepared,approvalRecordPath,authorityRoot,evidenceRoot}=bundle||{};
  const deny=()=>{throw Error('PRODUCT_RELEASE_INVALID');};
  if(!proof||!crypto.verify(null,message(proof),key,Buffer.from(proof.signature_ed25519||'','base64')))deny();
  const t=now(),start=Date.parse(proof.not_before),end=Date.parse(proof.expires_at);
  if(!Number.isFinite(t)||!Number.isFinite(start)||!Number.isFinite(end)||start>=end||t<start||t>=end||(await isRevoked(proof.release_id))!==false)deny();
  for(const [k,v] of Object.entries({host_id,release_id,owner_namespace,target_consumer:'HIDE_SEEK',...scope}))if(proof[k]!==v)deny();
  const staged=Stage.loadStaged(proof.stage_id);
  const bytes=fs.readFileSync(path.join(Stage.STAGING_ROOT,proof.stage_id,'manifest.json'));
  const m=staged.manifest;
  if(canonical(JSON.parse(bytes))!==canonical(m)||sha(fs.readFileSync(path.join(Stage.STAGING_ROOT,proof.stage_id,'registry.json')))!==m.registry_sha256)deny();
  if(sha(bytes)!==proof.stage_manifest_sha256||m.registry_sha256!==proof.registry_sha256||m.artifact_id!==proof.artifact_id||m.artifact_revision!==proof.artifact_revision||m.ruleset_revision!==proof.ruleset_revision||canonical(m.source_ids)!==canonical(proof.approved_source_ids)||canonical(staged.registry.sources.map(s=>s.source_ref))!==canonical(proof.approved_source_refs))deny();
  const approval=fs.readFileSync(approvalRecordPath);
  if(sha(approval)!==m.approval_record_sha256)deny();
  const ownerReceipt=JSON.parse(approval);
  if(ownerReceipt.owner_namespace!==proof.owner_namespace||ownerReceipt.target_consumer!==proof.target_consumer||ownerReceipt.artifact_id!==proof.artifact_id||ownerReceipt.artifact_revision!==proof.artifact_revision)deny();
  const fresh=previewBoundApproved(prepared,approvalRecordPath,{authorityRoot,evidenceRoot,
   independentAuthorityCheck:({receipt})=>Authority.checkPinnedApproval(receipt,{publicKeyPem:formingPublicKeyPem,expectedSpkiSha256:formingExpectedSpkiSha256})});
  if(!fresh.ok)deny();
  // Projection generation time is observational, never semantic authority.
  const semantic=r=>{const x=structuredClone(r);delete x.generated_at;return canonical(x);};
  if(semantic(fresh.registry)!==semantic(staged.registry))deny();
  if(now()>=end)deny();
  // Explicit release scope is separate from the unchanged non-operational stage.
  const registry=structuredClone(staged.registry);
  registry.projection_scope={mode:'SIGNED_PRODUCT_RELEASE',operational:true};
  for(const r of runtime.term_recommendations){
   if(!r.source_ref||!r.term_card)deny();
   const term=Selector.normalizeTerm({...r.term_card,source_ref:r.source_ref,unit_tags:r.term_card.unitContext});
   const plan=Router.derive(term,{evidence_summary:r.evidence_summary},registry);
   r.learning_pattern_plan=plan;r.term_card.miningLearningPattern=plan;
   r.reasons=r.reasons.filter(x=>x!=='MINING_PATTERN_CONCEPT_GAP');
   if(plan.recovery.concept_gap)r.reasons.push('MINING_PATTERN_CONCEPT_GAP');
  }
  runtime.cards=runtime.term_recommendations.map(r=>r.term_card);
  return {release_id:proof.release_id,approved_source_ids:[...proof.approved_source_ids],stage_manifest_sha256:proof.stage_manifest_sha256};
 }});
}
module.exports=Object.freeze({create,message});
