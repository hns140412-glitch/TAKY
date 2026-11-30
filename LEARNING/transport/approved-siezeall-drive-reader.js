'use strict';
// SIEZEALL Drive bytes -> existing Central Learning content host.
// Read-only. The caller pins the CURRENT approved catalog file ID outside
// the browser. No Drive token, raw file ID or Drive URL is accepted from users.
const {createHash}=require('node:crypto');
const VERSION='TAKY_APPROVED_SIEZEALL_DRIVE_READER_V1';
const SHA=/^[a-f0-9]{64}$/i;
const REF=/^gdrive:siezeall:([a-zA-Z0-9_-]{10,128})$/;
const MAX_CATALOG=256*1024;
const MAX_BLOB=4*1024*1024;
const fail=x=>{throw Error(x);};
const bufFrom=x=>{
  if(Buffer.isBuffer(x))return x;
  if(x instanceof ArrayBuffer)return Buffer.from(x);
  if(ArrayBuffer.isView(x))return Buffer.from(x.buffer,x.byteOffset,x.byteLength);
  if(typeof x==='string')return Buffer.from(x,'utf8');
  return null;
};
function create({drive,catalogFileId,catalogParentId,blobParentIds=[]}={}){
  if(!drive?.files||typeof drive.files.get!=='function')
    fail('GOOGLE_DRIVE_READ_CLIENT_REQUIRED');
  if(typeof catalogFileId!=='string'||!REF.test('gdrive:siezeall:'+catalogFileId))
    fail('PINNED_CATALOG_FILE_ID_REQUIRED');
  if(typeof catalogParentId!=='string'||!REF.test('gdrive:siezeall:'+catalogParentId))
    fail('EXISTING_DISTRIBUTION_PARENT_REQUIRED');
  if(!Array.isArray(blobParentIds)||blobParentIds.some(x=>
      typeof x!=='string'||!REF.test('gdrive:siezeall:'+x)))
    fail('EXPLICIT_BLOB_PARENT_ALLOWLIST_REQUIRED');
  const blobParents=new Set([catalogParentId,...blobParentIds]);
  async function metadata(id,parents,maxBytes,allowedMime){
    const r=await drive.files.get({fileId:id,fields:'id,mimeType,parents,size,trashed',supportsAllDrives:true});
    const f=r?.data;
    if(!f||f.id!==id||f.trashed===true||
      !Array.isArray(f.parents)||!f.parents.some(p=>parents.has(p))||
      !allowedMime.includes(f.mimeType)||
      !Number.isSafeInteger(Number(f.size))||
      Number(f.size)<1||Number(f.size)>maxBytes)fail('DRIVE_METADATA_REJECTED');
    return Number(f.size);
  }
  async function readBytes(id,max){
    const r=await drive.files.get({fileId:id,alt:'media',supportsAllDrives:true},{responseType:'arraybuffer'});
    const b=bufFrom(r?.data);
    if(!b||!b.length||b.length>max)fail('DRIVE_BYTES_UNAVAILABLE');
    return b;
  }
  return Object.freeze({version:VERSION,async readCatalog(){
    const n=await metadata(catalogFileId,new Set([catalogParentId]),MAX_CATALOG,['application/json']);
    const b=await readBytes(catalogFileId,MAX_CATALOG);
    if(b.length!==n)fail('DRIVE_CATALOG_LENGTH_CHANGED');
    let doc;
    try{doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));}
    catch{fail('DRIVE_CATALOG_JSON_INVALID');}
    if(!doc||doc.schema!=='TAKY_ASSET_DISTRIBUTION_MANIFEST_V2'||
      doc.distribution_authority!=='SIEZEALL_DRIVE_APPROVED_PACKAGE'||
      doc.approval?.state!=='USER_APPROVED'||!doc.signature)
      fail('DRIVE_CATALOG_NOT_APPROVED');
    return doc;
  },async readBlob({entry}={}){
    const id=String(entry?.distribution_ref||'').match(REF)?.[1];
    if(!id||!SHA.test(String(entry?.distribution_sha256||''))||
      !Number.isSafeInteger(entry?.bytes)||entry.bytes<1||entry.bytes>MAX_BLOB)
      fail('APPROVED_DISTRIBUTION_REF_INVALID');
    const mime=entry.entry_id?'application/json':entry.mime_type;
    if(!['application/json','image/png','image/jpeg','image/webp'].includes(mime))
      fail('BLOB_MIME_UNSUPPORTED');
    const n=await metadata(id,blobParents,MAX_BLOB,[mime]);
    if(n!==entry.bytes)fail('BLOB_METADATA_LENGTH_MISMATCH');
    const b=await readBytes(id,MAX_BLOB);
    if(b.length!==entry.bytes||createHash('sha256').update(b).digest('hex')!==entry.distribution_sha256.toLowerCase())
      fail('BLOB_HASH_VERIFICATION_FAILED');
    return b;
  }});
}
module.exports=Object.freeze({VERSION,create});
