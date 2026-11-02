const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = process.argv[2] || path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root,p),'utf8').replace(/\r\n/g,'\n');
function extract(source,name) {
  const pattern = new RegExp('(?:async )?function '+name+'\\(');
  const start = source.search(pattern);
  assert(start >= 0, name);
  const end = source.indexOf('\n}',start);
  assert(end > start,name+' closing brace');
  return source.slice(start,end+2);
}
function database(initial) {
 const docs = new Map(Object.entries(structuredClone(initial))), batches=[];
 let failed = false, listener;
 const snap = id => ({id,exists:docs.has(id),data:()=>structuredClone(docs.get(id))});
 const apply = op => {if(op.type === 'delete')docs.delete(op.ref.id); else docs.set(op.ref.id,op.options?.merge ? {...docs.get(op.ref.id),...structuredClone(op.data)} : structuredClone(op.data));};
 const collection = {doc:id=>({id,get:async()=>snap(id)}),get:async()=>({empty:docs.size===0,forEach:cb=>[...docs.keys()].forEach(id=>cb(snap(id)))}),onSnapshot:cb=>{listener=cb;}};
 const db = {collection:name=>{assert.equal(name,'shared_network_spots');return collection;},runTransaction:async cb=>{if(failed)throw Error('permission-denied');const ops=[];const result=await cb({get:async ref=>snap(ref.id),set:(ref,data,options)=>ops.push({type:'set',ref,data,options})});ops.forEach(apply);return result;},batch:()=>{const ops=[];return {delete:ref=>ops.push({type:'delete',ref}),commit:async()=>{if(failed)throw Error('permission-denied');assert(ops.length<=400);batches.push(ops.length);ops.forEach(apply);}};}};
 return {db,docs,batches,fail:()=>{failed=true;},emit:async()=>listener(await collection.get())};
}
const adminNames=['getDeletedSpotIds','recordDeletedSpotId','isObsoleteDemoSpot','getLocalSpotRegistrations','mergeSpotRecords','deleteNetworkSpotsFromCloud','saveSpotToCloud','saveSpotRegistrationsToCloud','fetchSpotsFromCloud','initCloudRealtimeSync','handleDeleteSpot'];
const source=read('admin/js/goen_network_manager.js');
function admin(initial, quota=false) {
 const databaseMock=database(initial), storage={goen_spot_initialized_v1:'true',goen_spot_registrations_v1:JSON.stringify(Object.values(initial).filter(x=>x.spot_id))};
 const messages=[];
 const context={window:{GoenFirebase:{db:databaseMock.db}},console:{log(){},warn(){},error(){}},setTimeout:()=>1,document:{getElementById:()=>null},confirm:()=>true,alert:m=>messages.push(m),closeGoenModal(){},renderLocalRegisteredSpotsSection(){},localStorage:{getItem:k=>storage[k]??null,setItem:(k,v)=>{if(quota)throw Error('QuotaExceededError');storage[k]=String(v);},removeItem:k=>{delete storage[k];}}};
 context.TextEncoder=TextEncoder;context.AbortSignal=AbortSignal;
 context.window.crypto=require('node:crypto').webcrypto;
 vm.createContext(context);
 vm.runInContext(read('js/spot_media_store.js'),context);
 vm.runInContext('let receivedCloudSpots=[];let allSpotsCache=[];let currentDrillSpotId=null;const cloudDeletedSpotIds=new Set();const GOEN_GLOBAL_SEED_SPOTS=[];let isSavingToCloud=false;let isListeningToCloud=false;'+adminNames.map(n=>extract(source,n)).join('\n'),context);
 context.window.deleteNetworkSpotsFromCloud=context.deleteNetworkSpotsFromCloud;
 return {...databaseMock,context,storage,messages};
}
const spot=(id,name='same name')=>({spot_id:id,name,assets:[{dataUrl:'https://example.test/photo.png',asset_id:'photo'}]});
async function main(){
 for(const quota of [false,true]){
  const first=spot('SPOT_1793071933885'),second=spot('SPOT_1793412183092'),keep=spot('KEEP');
  const e=admin({master:{spots:[first,second,keep],deleted_ids:[]},[first.spot_id]:first,[second.spot_id]:second,KEEP:keep},quota);
  vm.runInContext('receivedCloudSpots=getLocalSpotRegistrations()',e.context);
  await e.context.deleteNetworkSpotsFromCloud([first.spot_id,second.spot_id]);
  assert(!e.docs.has(first.spot_id));assert(!e.docs.has(second.spot_id));assert(e.docs.has('KEEP'));
  const current=e.context.getLocalSpotRegistrations();assert.equal(current.length,1);assert.equal(current[0].spot_id,'KEEP');assert.equal(current[0].assets[0].dataUrl,keep.assets[0].dataUrl);
  await e.context.saveSpotRegistrationsToCloud([first,second,keep,spot('NEW')]);
  assert.deepEqual(e.docs.get('master').spots.map(x=>x.spot_id).sort(),['KEEP']);
  assert(e.docs.has('NEW'),'new stores are persisted individually without growing master');
  await assert.rejects(e.context.saveSpotToCloud(first), /削除済み/);assert(!e.docs.has(first.spot_id),'stale admin cannot recreate a deleted doc');
  console.log('PASS two formerly exempt IDs; same-name survivor/photos; stale admin; quota='+quota);
 }
 const initial={master:{spots:[spot('MASTER_ONLY')],deleted_ids:['PRIOR']}};
 for(let i=0;i<805;i++)initial['SPOT_'+i]=spot('SPOT_'+i);
 const all=admin(initial);await all.context.deleteNetworkSpotsFromCloud();
 assert.equal(all.docs.size,1);assert.equal(all.docs.get('master').spots.length,0);assert(all.docs.get('master').deleted_ids.includes('MASTER_ONLY'));assert(all.docs.get('master').deleted_ids.includes('PRIOR'));assert.deepEqual(all.batches,[400,400,5]);
 assert.equal(all.context.getLocalSpotRegistrations().length,0);
 console.log('PASS all 805 individual documents, master-only record and batched deletes');
 const remote=admin({master:{spots:[],deleted_ids:['GONE']},GONE:spot('GONE')},true);
 await remote.context.fetchSpotsFromCloud();assert.equal(remote.context.getLocalSpotRegistrations().length,0);
 remote.context.initCloudRealtimeSync();await remote.emit();assert.equal(remote.context.getLocalSpotRegistrations().length,0);
 console.log('PASS cross-device tombstones on fetch/realtime, including empty master and full storage');
 const denied=admin({master:{spots:[spot('A')]},A:spot('A')});denied.fail();await denied.context.handleDeleteSpot('A','A');assert(denied.docs.has('A'));assert(denied.messages.some(m=>m.includes('削除を完了できません')));assert(!denied.messages.some(m=>m.includes('完全に削除しました')));
 console.log('PASS denied delete never reports success');
 // Dashboard uses the same deletion implementation, and stale fallback records are filtered.
 const dashboard=admin({master:{spots:[spot('A'),spot('B')]},A:spot('A'),B:spot('B')});
 dashboard.context.document.readyState='loading';dashboard.context.document.addEventListener=()=>{};
 vm.runInContext(read('admin/js/cloud_data_manager.js'),dashboard.context);
 const manager=dashboard.context.window.CloudDataManager;manager.updateViews=()=>{};manager.data.networkSpots=[spot('A'),spot('B')];
 await manager.deleteCloudRecord('spots','A','A');assert(!dashboard.docs.has('A'));assert(dashboard.docs.has('B'));manager.loadLocalSpotsFallback();assert(!manager.data.networkSpots.some(x=>x.spot_id==='A'));
 dashboard.fail();await manager.deleteCloudRecord('spots','B','B');assert(dashboard.docs.has('B'));assert(dashboard.messages.at(-1).includes('削除を完了できません'));
 console.log('PASS dashboard delete, local fallback and error reporting');
 // A cached phone registration cannot remove tombstones or recreate deleted individual docs.
 const portalCode=read('spot/spot.js');const pd=database({master:{spots:[],deleted_ids:['OLD']}});
 const portal={window:{GoenFirebase:{db:pd.db}},console:{log(){},warn(){},error(){}},setTimeout:cb=>{cb();return 1;}};portal.TextEncoder=TextEncoder;portal.AbortSignal=AbortSignal;portal.window.crypto=require('node:crypto').webcrypto;vm.createContext(portal);vm.runInContext(read('js/spot_media_store.js'),portal);
 vm.runInContext('const deletedCloudSpotIds=new Set();'+extract(portalCode,'sanitizeSpotForFirestore')+'\n'+extract(portalCode,'saveStoredSpotToCloud'),portal);
 await assert.rejects(portal.saveStoredSpotToCloud(spot('OLD')));assert(!pd.docs.has('OLD'));assert(pd.docs.get('master').deleted_ids.includes('OLD'));
 await portal.saveStoredSpotToCloud(spot('NEW'));assert(pd.docs.has('NEW'));assert(pd.docs.get('master').deleted_ids.includes('OLD'));assert.equal(pd.docs.get('NEW').assets[0].dataUrl,'https://example.test/photo.png');
 console.log('PASS stale phone rejected; new registration and photos preserved');
 const partnerDb=database({master:{spots:[],deleted_ids:['REMOVED']},REMOVED:spot('REMOVED')});
 const partnerStore={goen_spot_registrations_v1:JSON.stringify([spot('REMOVED')])};
 const partner={window:{GoenFirebase:{db:partnerDb.db}},console:{log(){},warn(){},error(){}},setTimeout:()=>1,document:{getElementById:()=>null},localStorage:{getItem:k=>partnerStore[k]??null,setItem:(k,v)=>{partnerStore[k]=v;}}};vm.createContext(partner);
 vm.runInContext(read('partner/js/partner_spots_list.js'),partner);
 vm.runInContext('renderPartnerSpotsListTab=()=>{};remoteNetworkSpotsCache=[{spot_id:"REMOVED",name:"old cached store"}];initPartnerCloudRealtimeSync()',partner);
 await partnerDb.emit();assert.equal(partner.getAllNetworkSpotsForPartner().length,0);assert(JSON.parse(partnerStore.goen_spot_deleted_ids_v1).includes('REMOVED'));
 console.log('PASS partner portal excludes deleted IDs from stale remote and local caches');

}
main().catch(error=>{console.error(error);process.exitCode=1;});
