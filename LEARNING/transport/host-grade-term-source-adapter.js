'use strict';
/**
 * Read-only host bridge from the existing Hide & Seek grade/term projection to
 * TAKY's existing authenticated central Learning Engine.
 * No new learning engine, no curriculum approval, no browser-controlled grades.
 * No operation on CURRENT, no app release, no user data writes.
 */
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const Profile=require('./family-member-profile-http-endpoint');
const VERSION='TAKY_HOST_GRADE_TERM_SOURCE_ADAPTER_V1';
const SCHEMA='TAKY_HIDE_TERM_RECOMMENDATION_PACKS_V1';
const STAGES=new Set(['E1','E2','E3','E4','E5','E6']);
const SUBJECTS=new Set(['KOREAN','MATH','SOCIAL','SCIENCE','ENGLISH','MORAL','ART','MUSIC','PE','PRACTICAL']);
const HEX=/^[a-f0-9]{64}$/;
const clean=x=>typeof x==='string'?x.trim():'';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const termIdOk=x=>typeof x==='string'&&x.length<128&&/^[\p{L}\p{N}][\p{L}\p{N}_:\-]{1,95}$/u.test(x);
const trimAnswer=x=>typeof x==='string'&&x.length<=512?x.normalize('NFKC').trim():'';
function create({store,catalogPath,expectedSha256}={}){
  if(typeof store?.getWithMetadata!=='function')throw Error('STRONG_FAMILY_PROFILE_STORE_REQUIRED');
  if(typeof catalogPath!=='string'||!path.isAbsolute(catalogPath)||!HEX.test(expectedSha256||''))
    throw Error('HOST_PINNED_TERM_CATALOG_REQUIRED');
  const source=path.resolve(catalogPath);
  if(fs.lstatSync(source).isSymbolicLink())throw Error('TERM_CATALOG_SYMLINK_FORBIDDEN');
  function assertCatalogCurrent(){
    const bytes=fs.readFileSync(source);
    if(bytes.length>40*1024*1024||sha(bytes)!==expectedSha256)
      throw Error('TERM_CATALOG_SHA256_CHANGED_HOLD');
    return bytes;
  }
  const pack=JSON.parse(assertCatalogCurrent().toString('utf8').replace(/^\uFEFF/,''));
  if(pack.schema!==SCHEMA||!pack.source_ref||!pack.by_stage||!pack.authority_class)
    throw Error('TERM_CATALOG_SOURCE_PROJECTION_INVALID');

  const subjects=new Map();
  for(const stage of STAGES){
    const stagePack=pack.by_stage[stage];
    if(!stagePack||typeof stagePack!=='object')throw Error('TERM_STAGE_MISSING:'+stage);
    const out=new Map();
    for(const subject of SUBJECTS){
      const body=stagePack[subject];
      if(!body)continue;
      if(body.school_stage!==stage||body.subject!==subject||
        !Array.isArray(body.cards)||!Array.isArray(body.recommendations))
        throw Error('TERM_CATALOG_GRADE_SUBJECT_INCONSISTENT');
      const approved=new Map(body.recommendations.filter(x=>
        x.grade_alignment_tier==='VERIFIED'&&clean(x.source_ref)&&termIdOk(x.term_id)
      ).map(x=>[x.term_id,x]));
      const seen=new Set(),terms=[];
      for(const c of body.cards){
        if(!termIdOk(c.id)||!clean(c.term)||!clean(c.meaning)||c.subject!==subject)continue;
        const r=approved.get(c.id);
        if(!r||r.source_ref!==c.source||seen.has(c.id))continue;
        seen.add(c.id);
        terms.push(Object.freeze({
          id:c.id,term:c.term,meaning:c.meaning,subject,
          gradeBand:c.gradeBand,source_ref:c.source,
          grade_alignment:Object.freeze({state:'VERIFIED',source_ref:c.source}),
          unit_tags:Array.isArray(c.unitContext)?c.unitContext:[],
          components:Array.isArray(c.components)?c.components:[],
          concept:c.concept||{},hanja:c.hanja||null,
          example:c.example||null
        }));
      }
      out.set(subject,Object.freeze(terms));
    }
    subjects.set(stage,out);
  }

  async function resolveLearnerProfile({family_id,member_id}={}){
    if(!clean(family_id)||!clean(member_id))throw Error('EXPLICIT_MEMBER_SCOPE_REQUIRED');
    const v=await store.getWithMetadata(Profile.key(family_id,member_id),{type:'json',consistency:'strong'});
    if(!v||v.consistency!=='strong'||!clean(v.etag))throw Error('CONFIRMED_PROFILE_NOT_PUBLISHED');
    const checked=Profile.normalizeProjection(v.data);
    if(!checked.ok||checked.projection.member_id!==member_id||
      !STAGES.has(checked.projection.school_stage))throw Error('CONFIRMED_ELEMENTARY_STAGE_REQUIRED');
    return Object.freeze({school_stage:checked.projection.school_stage});
  }
  async function resolveCurriculumTerms({family_id,member_id,subject,learner_profile}={}){
    assertCatalogCurrent();
    const grade=clean(learner_profile?.school_stage);
    if(!STAGES.has(grade)||!clean(family_id)||!clean(member_id))
      throw Error('SERVER_VERIFIED_GRADE_REQUIRED');
    const sub=clean(subject).toUpperCase();
    if(!SUBJECTS.has(sub))throw Error('SUBJECT_NOT_IN_PINNED_CATALOG');
    const terms=subjects.get(grade)?.get(sub);
    if(!terms?.length)throw Error('GRADE_SUBJECT_TERMS_NOT_APPROVED_IN_BASELINE_PACK');
    return {source_ref:pack.source_ref,terms};
  }
  // Verify only exact responses to pinned CORE/RECALL choices. LINK, essays,
  // generic task completions, self-report, and browser proof are observations.
  async function verifySpecialistEvidence({packet,identity}={}){
    if(!packet||!identity||packet.source_app!=='hide-seek'||packet.event?.source!=='hide-seek'||
       packet.event?.event_type!=='RETRIEVAL_ATTEMPT_RESULT')
      return {ok:false};
    const p=packet.event.payload||{},scope=packet.context||{};
    if(p.instrument_version!=='HIDE_TERM_DECODER_V1'||
       !['CORE','RECALL'].includes(p.interaction_mode)||p.assisted!==false||
       scope.concept_skill_target!=='vocabulary'||
       clean(scope.member_id)===''||!identity.authorized_member_ids?.includes(scope.member_id)||
       scope.family_id!==identity.family_id)
      return {ok:false};
    const id=clean(scope.learning_target_id).startsWith('term:')?
      clean(scope.learning_target_id).slice(5):'';
    if(!termIdOk(id)||clean(p.learning_target_id)!==clean(scope.learning_target_id))
      return {ok:false};
    const value=p.verification_observation?.response_value;
    const observed=trimAnswer(value);
    if(!observed||typeof value!=='string')return {ok:false};
    let profile,catalog;
    try{
      profile=await resolveLearnerProfile({family_id:scope.family_id,member_id:scope.member_id});
      catalog=await resolveCurriculumTerms({
        family_id:scope.family_id,member_id:scope.member_id,
        subject:scope.subject,learner_profile:profile
      });
    }catch{return {ok:false}}
    const target=catalog.terms.find(x=>x.id===id);
    if(!target)return {ok:false};
    const expected=trimAnswer(p.interaction_mode==='CORE'?target.meaning:target.term);
    if(!expected)return {ok:false};
    // The answer key is recomputed by a trusted server from a hash-pinned,
    // stage-matched source. The browser's CORRECT and proof flags are ignored.
    const verified=structuredClone(packet);
    verified.event.payload.verification_candidate={
      verifier_type:'RETRIEVAL_EXACT_MATCH',
      basis:'DETERMINISTIC_LOCAL_MATCH',
      verifier_version:'HOST_PINNED_PACK_'+expectedSha256.slice(0,16),
      outcome:observed===expected?1:0,
      reference_id:target.source_ref+'#term:'+target.id
    };
    return {ok:true,packet:verified};
  }
  return Object.freeze({version:VERSION,sourceSha256:expectedSha256,
    resolveLearnerProfile,resolveCurriculumTerms,verifySpecialistEvidence});
}
module.exports=Object.freeze({VERSION,create});
