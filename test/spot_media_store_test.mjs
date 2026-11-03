import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import '../js/spot_media_store.js';
const api=globalThis.SpotMediaStore;
function fixture(overrides={}) {
  const docs=new Map(),objects=new Map();let transactionFailure=false,uploadFailure=false,puts=0;
  const snap=id=>({exists:docs.has(id),data:()=>structuredClone(docs.get(id))});
  const db={collection:()=>({doc:id=>({id,get:async()=>snap(id)})}),async runTransaction(fn){const writes=[];await fn({get:async ref=>snap(ref.id),set:(ref,data)=>writes.push([ref.id,structuredClone(data)])});if(transactionFailure)throw new Error('Simulated Firestore failure');for(const [id,value] of writes)docs.set(id,value);}};
  const storage={ref:path=>({async getMetadata(){if(!objects.has(path))throw Object.assign(new Error('missing'),{code:'storage/object-not-found'});return objects.get(path).metadata;},async put(blob,metadata){if(uploadFailure)throw Object.assign(new Error('upload denied'),{code:'storage/unauthorized'});puts++;objects.set(path,{bytes:new Uint8Array(await blob.arrayBuffer()),metadata:{...metadata,size:blob.size}});},async getDownloadURL(){return overrides.downloadURL?overrides.downloadURL(path):'memory://'+path;}})};
  const realFetch=globalThis.fetch;
  const fetcher=async (url,init)=>{if(String(url).startsWith('memory://')&&init?.cache==='no-store')throw new TypeError('Load failed (Safari cache-control preflight)');return String(url).startsWith('memory://')?new Response(objects.get(String(url).slice(9)).bytes):realFetch(url);};
  const store=api.create({db,storage,fetch:fetcher,crypto:webcrypto,retryDelay:0,...overrides});
  return {store,docs,objects,get puts(){return puts;},denyUpload(){uploadFailure=true;},denyTransaction(){transactionFailure=true;}};
}
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
{
 const f=fixture();const original=new Blob([new Uint8Array(1200000).fill(117)],{type:'image/png'});const staged=api.stageOriginal(original);
 const input={spot_id:'TEST',name:'original preserved',assets:[{asset_id:'A',original_name:'original.png',dataUrl:png,_upload_id:staged}],scene_slots:{main:{asset_id:'A',dataUrl:png,_upload_id:staged}},video_plans:[{video_index:1,images:[{fileName:'original.png'}]}]};
 const saved=await f.store.save(input);assert.equal(saved.assets[0].size,1200000);assert.equal(f.puts,1);assert.equal(saved.assets[0].storage_verified,true);assert.equal(saved.video_plans[0].images[0].dataUrl,saved.assets[0].url);
 assert.ok(!JSON.stringify(saved).includes('data:image'));assert.ok(!JSON.stringify(saved).includes('_upload_id'));assert.ok(JSON.stringify(saved).length<10000);
 const expected=Buffer.from(await webcrypto.subtle.digest('SHA-256',await original.arrayBuffer())).toString('hex');assert.equal(saved.assets[0].sha256,expected);
 assert.ok(!f.docs.has('master'),'saving stores does not grow a singleton master list');
 assert.equal(f.docs.get('TEST').assets[0].url,saved.assets[0].url);
 console.log('PASS: original bytes larger than old document limit, duplicate reuse, nested aliases, readback digest and compact record');
}
{
 const f=fixture();f.denyUpload();await assert.rejects(f.store.save({spot_id:'FAIL',assets:[{asset_id:'A',dataUrl:png}]}));assert.equal(f.docs.size,0);console.log('PASS: denied upload never commits metadata or reports persistence success');
}
{
 const f=fixture();f.denyTransaction();await assert.rejects(f.store.save({spot_id:'FAIL',assets:[{asset_id:'A',dataUrl:png}]}));assert.equal(f.docs.size,0);assert.equal(f.objects.size,1);console.log('PASS: database failure rejects; uploaded content remains reusable for retry');
}
{
 const f=fixture();f.docs.set('master',{deleted_ids:['DELETED']});await assert.rejects(f.store.save({spot_id:'DELETED',assets:[]}),error=>error.code==='media/deleted');assert.ok(!f.docs.has('DELETED'));console.log('PASS: deleted stores cannot be resurrected');
}
{
 const f=fixture();await f.store.save({spot_id:'KEEP',assets:[{asset_id:'A',dataUrl:png}],video_plans:[{images:[{asset_id:'A',dataUrl:png}]}]});
 const fresh=await f.store.save({spot_id:'KEEP',assets:[{asset_id:'B',dataUrl:png}]});assert.equal(fresh.assets.length,2);
 const removed=await f.store.save({spot_id:'KEEP',assets:[]},{removeAssets:['A']});assert.equal(removed.assets.length,1);assert.equal(removed.assets[0].asset_id,'B');assert.equal(removed.video_plans[0].images.length,0);console.log('PASS: adding photos preserves prior photos; explicit removal cannot reappear through video-plan aliases');
}

{
 const f=fixture();f.docs.set('LEGACY',{spot_id:'LEGACY',name:'existing metadata',private_info:{note:'retained'},assets:[{asset_id:'OLD',original_name:'old.png',dataUrl:png}],photos:[{asset_id:'OLD',dataUrl:png}],scene_slots:{main:{asset_id:'OLD',dataUrl:png}}});
 const saved=await f.store.save({spot_id:'LEGACY',assets:[]});assert.equal(saved.private_info.note,'retained');assert.equal(saved.assets.length,1);assert.ok(!JSON.stringify(saved).includes('data:image'));assert.ok(saved.assets[0].storage_path);console.log('PASS: legacy inline images migrate without dropping private metadata or alias photos');
}

{
 const descriptor=Object.getOwnPropertyDescriptor(AbortSignal,'timeout');
 try {
  Object.defineProperty(AbortSignal,'timeout',{value:undefined,configurable:true});
  const f=fixture();const saved=await f.store.save({spot_id:'IOS_COMPAT',assets:[{asset_id:'IOS_PHOTO',dataUrl:png}]});
  assert.equal(saved.assets[0].storage_verified,true);assert.equal(f.docs.get('IOS_COMPAT').assets[0].url,saved.assets[0].url);
  console.log('PASS: image upload, readback and database save succeed without AbortSignal.timeout (older iPhone)');
 } finally {Object.defineProperty(AbortSignal,'timeout',descriptor);}
}

{
 let f,xhrCalls=0;
 class SafariXHR {
  open(method,url){assert.equal(method,'GET');this.url=url;}
  send(){xhrCalls++;this.status=200;this.response=Uint8Array.from(f.objects.get(this.url.slice(9)).bytes).buffer;queueMicrotask(()=>this.onload());}
 }
 f=fixture({fetch:async()=>{throw new TypeError('Load failed');},XMLHttpRequest:SafariXHR});
 const saved=await f.store.save({spot_id:'SAFARI_XHR',assets:[{asset_id:'A',dataUrl:png}]});
 assert.equal(saved.assets[0].storage_verified,true);assert.equal(xhrCalls,1);
 console.log('PASS: Safari fetch failure uses XHR readback, validates bytes, and commits the record; Base64 needs no fetch');
}
{
 let f;
 class CorruptXHR {open(){}send(){this.status=200;this.response=new Uint8Array([1,2,3]).buffer;queueMicrotask(()=>this.onload());}}
 f=fixture({fetch:async()=>{throw new TypeError('Load failed');},XMLHttpRequest:CorruptXHR});
 await assert.rejects(f.store.save({spot_id:'CORRUPT_XHR',assets:[{asset_id:'A',dataUrl:png}]}),e=>e.code==='media/integrity');
 assert.equal(f.docs.size,0);console.log('PASS: XHR fallback never accepts corrupted image bytes');
}
{
 const f=fixture({fetch:async()=>{throw new TypeError('Load failed');}});
 await assert.rejects(f.store.save({spot_id:'STAGE_ERROR',assets:[{asset_id:'A',dataUrl:png}]}),e=>e.message.includes('保存画像の再取得')&&e.message.includes('media/network'));
 assert.equal(f.docs.size,0);console.log('PASS: network error identifies failing stage without reporting success');
}

{
 const originalLocation=globalThis.location;globalThis.location={origin:'https://goengirl.com'};let f,reads=0;
 try {
  f=fixture({downloadURL:path=>'https://firebasestorage.googleapis.com/v0/b/goengirl-95ce6.firebasestorage.app/o/'+encodeURIComponent(path)+'?alt=media&token=11111111-2222-4333-8444-555555555555',fetch:async raw=>{
   const url=new URL(raw);assert.equal(url.origin,'https://goengirl.com','cross-origin requests are unavailable');assert.equal(url.pathname,'/api/spot-media');reads++;return new Response(f.objects.get(url.searchParams.get('path')).bytes);
  }});
  const saved=await f.store.save({spot_id:'SAME_ORIGIN',assets:[{asset_id:'A',dataUrl:png}]});assert.equal(reads,1);assert.equal(saved.assets[0].storage_verified,true);assert.ok(saved.assets[0].url.startsWith('https://goengirl.com/api/spot-media?'));assert.equal(f.docs.get('SAME_ORIGIN').assets[0].url,saved.assets[0].url);
  console.log('PASS: production Firebase image uses same-origin delivery for readback and persisted display URL, even when cross-origin image GET is blocked');
 }finally{if(originalLocation===undefined)delete globalThis.location;else globalThis.location=originalLocation;}
}
