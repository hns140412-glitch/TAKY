// TAKY UPD-003 independent interoperability acceptance: existing offline Python
// V2 builder -> existing Ready & Set signed-manifest consumer and book validator.
// Temporary synthetic approval, ephemeral signing key, no live publication.
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {webcrypto} from 'node:crypto';
const here=path.dirname(fileURLToPath(import.meta.url));
const candidates=[
 path.resolve(here,'../../ready/ready-remote-learning-content-v1.mjs'),
 path.resolve(here,'../../Ready & Set/ready-remote-learning-content-v1.mjs')
];
const consumerPath=candidates.find(p=>fs.existsSync(p));
assert.ok(consumerPath,'CANONICAL_READY_CONSUMER_NOT_FOUND');
const {verifyManifest,updateReadyStorybooks}=await import(pathToFileURL(consumerPath).href);
const pythonCode=String.raw`
import json,base64,tempfile,pathlib
import approved_storybook_manifest_builder_test as t
with tempfile.TemporaryDirectory(prefix="taky-story-cross-") as temp:
 f=t.Fixture(pathlib.Path(temp),test_only=True)
 receipt=f.build()
 manifest=json.loads(f.out.read_text(encoding="utf8"))
 blobs={manifest["content_entries"][0]["entry_id"]:base64.b64encode(f.book_bytes).decode()}
 for a,k in zip(manifest["assets"],("A","B")):
  blobs[a["asset_id"]]=base64.b64encode(f.images[k]).decode()
 print(json.dumps({"manifest":manifest,"public_key":base64.b64encode(f.pub).decode(),"blobs":blobs}))
`;
const processResult=spawnSync('python',['-B','-c',pythonCode],{
 cwd:here,encoding:'utf8',timeout:20000,maxBuffer:4*1024*1024
});
if(processResult.error)throw processResult.error;
assert.equal(processResult.status,0,processResult.stderr||processResult.stdout);
const payload=JSON.parse(processResult.stdout.trim().split(/\r?\n/).at(-1));
const {manifest}=payload;
const keys={[manifest.signature.kid]:new Uint8Array(Buffer.from(payload.public_key,'base64'))};
await verifyManifest(manifest,keys,webcrypto.subtle);
assert.ok(manifest.content_entries[0].source_ref.startsWith('gdrive:hns:'));
assert.ok(manifest.content_entries[0].distribution_ref.startsWith('gdrive:siezeall:'));
assert.ok(manifest.assets.every(x=>x.master_ref.startsWith('gdrive:hns:')&&
  x.distribution_ref.startsWith('gdrive:siezeall:')));
const blobs=Object.fromEntries(Object.entries(payload.blobs).map(([id,s])=>[id,Buffer.from(s,'base64')]));
const store={
 active:null,staged:null,
 async getActive(){return this.active},
 async stage(next,files){this.staged={next,files};assert.equal(files.size,3)},
 async activate({prior,next}){assert.equal(prior,this.active);assert.equal(this.staged.next,next);this.active=next}
};
const fetcher=async(url,opts)=>{
  assert.equal(opts.headers.Authorization,'Bearer local.test.token');
  const u=new URL(url);
  if(u.pathname==='/catalog')return new Response(JSON.stringify(manifest),{status:200});
  const basename=u.pathname.split('/').pop();
  const id=decodeURIComponent(basename.split('@')[0]);
  return blobs[id]?new Response(blobs[id],{status:200}):new Response('',{status:404});
};
const result=await updateReadyStorybooks({
 baseUrl:'http://127.0.0.1:17866',token:'local.test.token',
 trustedKeys:keys,fetcher,store,isSafeToActivate:()=>true,subtle:webcrypto.subtle
});
assert.equal(result.status,'ACTIVATED');
assert.equal(result.pageCount,2);
assert.equal(store.active.book.kind,'TAKY_STORYBOOK_V1');
assert.equal(store.active.assets.length,2);
assert.equal(store.active.book.pages[0].image_asset_id,store.active.assets[0].id);
assert.ok(store.staged.files.has(store.active.book.pages[1].image_asset_id));
console.log('TAKY_PYTHON_BUILDER_TO_READY_SET_CONSUMER_CROSS_PASS (synthetic signed fixture, no live Drive)');
