import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomBytes,webcrypto} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {initializeApp,deleteApp} from 'firebase/app';
import {initializeFirestore,connectFirestoreEmulator,doc,getDocFromServer,getDocsFromServer,query,collection,where,runTransaction} from 'firebase/firestore';
import {getStorage,connectStorageEmulator,ref,getMetadata,uploadBytes,getDownloadURL} from 'firebase/storage';
import '../js/spot_media_store.js';
const project='demo-goengirl-media';
assert.ok(project.startsWith('demo-'));
const run=webcrypto.randomUUID(),started=Date.now();let uploads=0;
function client(name) {
 const app=initializeApp({projectId:project,apiKey:'demo-key',storageBucket:project+'.appspot.com'},name);
 const firestore=initializeFirestore(app,{experimentalForceLongPolling:true});connectFirestoreEmulator(firestore,'127.0.0.1',18080);
 const storage=getStorage(app);connectStorageEmulator(storage,'127.0.0.1',19199);
 const wrap=snapshot=>({exists:snapshot.exists(),data:()=>snapshot.data()});
 const db={collection:name=>({doc:id=>({native:doc(firestore,name,id),get:async()=>wrap(await getDocFromServer(doc(firestore,name,id)))})}),runTransaction:fn=>runTransaction(firestore,tx=>fn({get:async handle=>wrap(await tx.get(handle.native)),set:(handle,value,options)=>options?tx.set(handle.native,value,options):tx.set(handle.native,value)}))};
 const adapter={ref:path=>{const target=ref(storage,path);return {getMetadata:()=>getMetadata(target),getDownloadURL:()=>getDownloadURL(target),put:async(blob,metadata)=>{uploads++;return uploadBytes(target,new Uint8Array(await blob.arrayBuffer()),metadata);}}}};
 return {app,firestore,db,storage:adapter,store:globalThis.SpotMediaStore.create({db,storage:adapter,crypto:webcrypto,retryDelay:30})};
}
function crc(bytes){let value=0xffffffff;for(const byte of bytes){value^=byte;for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1)?0xedb88320:0);}return (value^0xffffffff)>>>0;}
function chunk(type,data){const kind=Buffer.from(type),length=Buffer.alloc(4),checksum=Buffer.alloc(4);length.writeUInt32BE(data.length);checksum.writeUInt32BE(crc(Buffer.concat([kind,data])));return Buffer.concat([length,kind,data,checksum]);}
function png(width=64,height=64){const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=2;const pixels=Buffer.alloc(height*(width*3+1));for(let y=0;y<height;y++){const offset=y*(width*3+1);pixels[offset]=0;randomBytes(width*3).copy(pixels,offset+1);}return new Blob([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))],{type:'image/png'});}
async function digest(bytes){return Buffer.from(await webcrypto.subtle.digest('SHA-256',bytes)).toString('hex');}
const sourceSha256=await digest(fs.readFileSync(new URL('../js/spot_media_store.js',import.meta.url)));
const first=client('media-write-'+run),second=client('media-read-'+run);
const expected=new Map();let completed=0;
async function storeOne(i){const spotId='SCALE_'+String(i).padStart(4,'0');const assets=[];
 for(let n=0;n<3;n++){const blob=png();assets.push({asset_id:'PHOTO_'+n,original_name:'photo-'+n+'.png',caption:'店舗写真 '+n,_upload_id:globalThis.SpotMediaStore.stageOriginal(blob)});}
 const saved=await first.store.save({spot_id:spotId,name:'保存検証店舗 '+i,address:'検証用住所 '+i,media_test_run:run,assets,video_plans:[{video_index:1,images:assets.map(a=>({fileName:a.original_name}))}]});
 assert.equal(saved.assets.length,3);assert.ok(JSON.stringify(saved).length<20000);assert.ok(!JSON.stringify(saved).includes('data:image'));expected.set(spotId,saved.assets.map(a=>({asset_id:a.asset_id,sha256:a.sha256,size:a.size,url:a.url})));
 if(++completed%100===0)console.log('Saved '+completed+'/1000 stores; '+completed*3+' original images verified');
}
try {
 let cursor=0;await Promise.all(Array.from({length:12},async()=>{while(cursor<1000){const i=cursor++;await storeOne(i);}}));
 const snapshots=await getDocsFromServer(query(collection(second.firestore,'shared_network_spots'),where('media_test_run','==',run)));
 assert.equal(snapshots.size,1000);
 let read=0;const docs=snapshots.docs;let next=0;
 await Promise.all(Array.from({length:16},async()=>{while(next<docs.length){const data=docs[next++].data();assert.equal(data.assets.length,3);for(const asset of data.assets){const url=new URL(asset.url);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'19199');const response=await fetch(asset.url);assert.equal(response.status,200);const bytes=await response.arrayBuffer();assert.equal(bytes.byteLength,asset.size);assert.equal(await digest(bytes),asset.sha256);read++;}}}));
 console.log('PASS: independent client read all 1,000 stores and '+read+' images with matching SHA-256');
 const large=Array.from({length:8},(_,i)=>({asset_id:'LARGE_'+i,original_name:'large-'+i+'.png',_upload_id:globalThis.SpotMediaStore.stageOriginal(png(512,256))}));
 const big=await first.store.save({spot_id:'LARGE_STORE',assets:large});assert.ok(big.assets.reduce((sum,a)=>sum+a.size,0)>1048576);assert.ok(JSON.stringify(big).length<20000);
 console.log('PASS: one store with image originals exceeding the Firestore document limit remains compact');
 const putsBefore=uploads;await first.store.save({spot_id:'LARGE_STORE',assets:big.assets});assert.equal(uploads,putsBefore);
 console.log('PASS: retrying an already saved record does not upload the same images again');
 let failOnce=true;const flaky=globalThis.SpotMediaStore.create({db:first.db,storage:first.storage,crypto:webcrypto,retryDelay:20,fetch:async(...args)=>{if(String(args[0]).includes(':19199/')&&failOnce){failOnce=false;throw new Error('Simulated connection loss during readback');}return fetch(...args);}});
 const retry=await flaky.save({spot_id:'RETRY_STORE',assets:[{asset_id:'R',_upload_id:globalThis.SpotMediaStore.stageOriginal(png())}]});assert.equal(retry.assets[0].storage_verified,true);
 console.log('PASS: interrupted image readback retries before reporting success');
 const rejected=globalThis.SpotMediaStore.create({db:{collection:()=>{throw new Error('Simulated database unavailable');}},storage:first.storage,crypto:webcrypto});
 await assert.rejects(rejected.save({spot_id:'FAILED_STORE',assets:[]}));assert.equal((await getDocFromServer(doc(second.firestore,'shared_network_spots','FAILED_STORE'))).exists(),false);
 console.log('PASS: failed save leaves no false-success store document');
 await Promise.all([first.store.save({spot_id:'CONCURRENT',assets:[{asset_id:'FIRST',original_name:'first.png',_upload_id:globalThis.SpotMediaStore.stageOriginal(png())}]}),second.store.save({spot_id:'CONCURRENT',assets:[{asset_id:'SECOND',original_name:'second.png',_upload_id:globalThis.SpotMediaStore.stageOriginal(png())}]})]);
 assert.equal((await getDocFromServer(doc(second.firestore,'shared_network_spots','CONCURRENT'))).data().assets.length,2);
 console.log('PASS: two independent clients add images concurrently without losing either image');
 const report={sourceSha256,project,environment:'localhost emulators only',stores:1000,originalImages:3000,independentClientVerifiedImages:read,largeStoreImages:8,readbackRetryPassed:true,noFalseSuccessPassed:true,elapsedSeconds:Math.round((Date.now()-started)/1000)};
 fs.mkdirSync('outputs',{recursive:true});fs.writeFileSync('outputs/spot-media-emulator-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
} finally {await Promise.all([deleteApp(first.app),deleteApp(second.app)]);}
