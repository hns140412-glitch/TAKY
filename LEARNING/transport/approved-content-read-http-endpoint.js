'use strict';
// Optional read-only route of the EXISTING Central Learning host.
// The injected reader resolves approved SIEZEALL blobs server-side. No
// client-visible Drive file IDs, provider OAuth, Drive write or new listener.
const {createHash}=require('node:crypto');
const VERSION='TAKY_APPROVED_CONTENT_READ_V1';
const CATALOG='/catalog';
const BLOB='/blob/';
const ID=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const SHA=/^[a-f0-9]{64}$/;
const TOKEN=/^Bearer ([A-Za-z0-9._~+/-]{16,4096}=*)$/;
const MAX_CATALOG_BYTES=256*1024;
const MAX_BLOB_BYTES=4*1024*1024;
const clean=x=>typeof x==='string'?x.trim():'';
const validCatalog=x=>x&&typeof x==='object'&&!Array.isArray(x)&&
  x.schema==='TAKY_ASSET_DISTRIBUTION_MANIFEST_V2'&&
  x.kind==='LEARNING_CONTENT'&&x.approval?.state==='USER_APPROVED'&&
  x.source_authority==='HNS_DRIVE_APPROVED_ASSET_MASTER'&&
  x.distribution_authority==='SIEZEALL_DRIVE_APPROVED_PACKAGE'&&
  Array.isArray(x.consumer_apps)&&x.consumer_apps.includes('READY_SET')&&
  Array.isArray(x.content_entries)&&Array.isArray(x.assets)&&
  x.signature?.alg==='Ed25519';
function create({verifyBearerToken,reader,allowedOrigins,appId='READY_SET'}={}){
  if(typeof verifyBearerToken!=='function')throw Error('TRUSTED_BEARER_VERIFIER_REQUIRED');
  if(!reader||typeof reader.readCatalog!=='function'||typeof reader.readBlob!=='function')
    throw Error('APPROVED_DISTRIBUTION_READER_REQUIRED');
  if(appId!=='READY_SET')throw Error('EXPLICIT_CONSUMER_APP_REQUIRED');
  if(!Array.isArray(allowedOrigins)||allowedOrigins.length===0||
     allowedOrigins.some(x=>!/^https:\/\/[^/]+$/.test(x))||
     new Set(allowedOrigins).size!==allowedOrigins.length)
    throw Error('APPROVED_ORIGIN_ALLOWLIST_REQUIRED');
  const origins=new Set(allowedOrigins);
  return Object.freeze({version:VERSION,async handle(req,res){
    const origin=clean(req.headers?.origin);
    const cors=origin&&origins.has(origin)?{
      'Access-Control-Allow-Origin':origin,
      'Access-Control-Allow-Methods':'GET, OPTIONS',
      'Access-Control-Allow-Headers':'Authorization',
      'Access-Control-Max-Age':'300'
    }:{};
    const baseHeaders={
      'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff',
      'Vary':'Origin, Authorization',...cors
    };
    const send=(status,reason)=>{
      res.writeHead(status,{...baseHeaders,'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify({ok:false,reason,version:VERSION}));
    };
    if(origin&&!origins.has(origin))return send(403,'ORIGIN_NOT_ALLOWED');
    let path,url;
    try{
      url=new URL(req.url,'http://127.0.0.1');
      path=url.pathname;
    }catch{return send(400,'REQUEST_PATH_INVALID');}
    if(url.search)return send(400,'QUERY_NOT_ALLOWED');
    let blob=null;
    if(path!==CATALOG){
      const raw=path.startsWith(BLOB)?path.slice(BLOB.length):'';
      const match=/^([A-Za-z0-9][A-Za-z0-9_.:-]{0,127})@([a-f0-9]{64})$/.exec(raw);
      if(!match)return send(404,'CONTENT_ROUTE_NOT_FOUND');
      blob={id:match[1],sha:match[2]};
    }
    if(req.method==='OPTIONS'){
      if(!origin)return send(403,'ORIGIN_REQUIRED');
      res.writeHead(204,baseHeaders);res.end();return;
    }
    if(req.method!=='GET')return send(405,'GET_REQUIRED');
    const m=clean(req.headers?.authorization).match(TOKEN);
    if(!m)return send(401,'VERIFIED_BEARER_REQUIRED');
    let principal;
    try{principal=await verifyBearerToken(m[1]);}catch{return send(401,'BEARER_VERIFICATION_FAILED');}
    if(!principal?.authenticated||!Array.isArray(principal.families)||!principal.families.length)
      return send(403,'ACTIVE_FAMILY_MEMBERSHIP_REQUIRED');
    let catalog;
    try{catalog=await reader.readCatalog({principal,appId});}
    catch{return send(503,'CATALOG_READER_UNAVAILABLE');}
    if(!validCatalog(catalog))return send(503,'APPROVED_CATALOG_UNAVAILABLE');
    if(!blob){
      let serialized;
      try{serialized=JSON.stringify(catalog);}catch{return send(503,'CATALOG_SERIALIZATION_FAILED');}
      if(Buffer.byteLength(serialized,'utf8')>MAX_CATALOG_BYTES)return send(503,'CATALOG_SIZE_LIMIT');
      res.writeHead(200,{...baseHeaders,'Content-Type':'application/json; charset=utf-8'});
      res.end(serialized);return;
    }
    const entry=[...catalog.content_entries,...catalog.assets].find(e=>
      e&&(e.entry_id===blob.id||e.asset_id===blob.id)&&
      clean(e.distribution_sha256).toLowerCase()===blob.sha);
    if(!entry||entry.release_scope!=='PUBLIC_RELEASE_SAFE'||
       !clean(entry.distribution_ref).startsWith('gdrive:siezeall:')||
       (entry.asset_id&&entry.status!=='APPROVED_FOR_DISTRIBUTION'))
      return send(404,'APPROVED_CONTENT_NOT_FOUND');
    if(!Number.isSafeInteger(entry.bytes)||entry.bytes<1||entry.bytes>MAX_BLOB_BYTES)
      return send(503,'CONTENT_SIZE_LIMIT');
    let bytes;
    try{bytes=await reader.readBlob({principal,appId,entry});}
    catch{return send(503,'CONTENT_READER_UNAVAILABLE');}
    if(!Buffer.isBuffer(bytes)||bytes.length!==entry.bytes||
       createHash('sha256').update(bytes).digest('hex')!==blob.sha)
      return send(503,'CONTENT_INTEGRITY_FAILURE');
    const mime=entry.entry_id?'application/json':entry.mime_type;
    if(mime!=='application/json'&&!['image/png','image/jpeg','image/webp'].includes(mime))
      return send(503,'CONTENT_MIME_NOT_ALLOWED');
    res.writeHead(200,{...baseHeaders,'Content-Type':mime,'Content-Length':bytes.length});
    res.end(bytes);
  }});
}
module.exports=Object.freeze({VERSION,CATALOG,BLOB,create});
