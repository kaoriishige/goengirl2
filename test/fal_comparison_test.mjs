import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import vm from 'node:vm';
import {MODELS,PROMPT,inputFor,schemas,checkBudget,simulation,livePricing,createAdapter,profilePricing} from '../video_pipeline/fal_compare/models.mjs';
import {validateImage,mp4Metadata,downloadVideo} from '../video_pipeline/fal_compare/media.mjs';
import {prepare,execute,readJson} from '../video_pipeline/fal_compare/runner.mjs';
const prices=readJson(new URL('../video_pipeline/fal_compare/pricing.snapshot.json',import.meta.url));
const root=fs.mkdtempSync(path.join(os.tmpdir(),'goen-fal-compare-'));
function crc(bytes){let value=0xffffffff;for(const byte of bytes){value^=byte;for(let n=0;n<8;n++)value=(value>>>1)^((value&1)?0xedb88320:0);}return (value^0xffffffff)>>>0;}
function chunk(type,data){const bytes=Buffer.alloc(12+data.length);bytes.writeUInt32BE(data.length);bytes.write(type,4);data.copy(bytes,8);bytes.writeUInt32BE(crc(bytes.subarray(4,-4)),bytes.length-4);return bytes;}
const header=Buffer.alloc(13);header.writeUInt32BE(720);header.writeUInt32BE(1280,4);header[8]=8;header[9]=2;
const raster=Buffer.alloc((720*3+1)*1280,220);for(let y=0;y<1280;y++)raster[y*(720*3+1)]=0;
const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',zlib.deflateSync(raster)),chunk('IEND',Buffer.alloc(0))]);
const image=path.join(root,'input.png');fs.writeFileSync(image,png);assert.equal(validateImage(png).width,720);assert.throws(()=>validateImage(Buffer.from('not-image')));
function box(type,data){const out=Buffer.alloc(data.length+8);out.writeUInt32BE(out.length);out.write(type,4);data.copy(out,8);return out;}
const mvhd=Buffer.alloc(24);mvhd.writeUInt32BE(1000,12);mvhd.writeUInt32BE(5000,16);const tkhd=Buffer.alloc(84);tkhd.writeUInt32BE(720*65536,76);tkhd.writeUInt32BE(1280*65536,80);const handler=Buffer.alloc(20);handler.write('vide',8);
const mp4=Buffer.concat([box('ftyp',Buffer.from('isom0000')),box('moov',Buffer.concat([box('mvhd',mvhd),box('trak',Buffer.concat([box('tkhd',tkhd),box('mdia',box('hdlr',handler))]))]))]);
assert.deepEqual(mp4Metadata(mp4),{durationSeconds:5,width:720,height:1280,audioTracks:0,sizeBytes:mp4.length,sizeMB:mp4.length/1e6,portrait9x16:true,atLeast720p:true});
const schema=schemas();
const profile={prompt:'A custom five-second greeting.',modelSettings:{seedance:{generate_audio:true,camera_fixed:false}}};const customized=inputFor('seedance','url',schema.seedance,profile);assert.equal(customized.prompt,profile.prompt);assert.equal(customized.generate_audio,true);assert.equal(customized.camera_fixed,false);assert.equal(inputFor('seedance','url',schema.seedance).generate_audio,false);assert.equal(profilePricing(prices,profile).seedance.estimatedUsd,.2592);assert.throws(()=>inputFor('seedance','url',schema.seedance,{modelSettings:{seedance:{duration:'10'}}}));assert.throws(()=>inputFor('kling','url',schema.kling,{modelSettings:{kling:{generate_audio:true}}}));
for(const key of Object.keys(MODELS)){const input=inputFor(key,'https://v3.fal.media/input.png',schema[key]);assert.equal(input.prompt,PROMPT);assert.equal(input.duration,'5');}
assert.equal('aspect_ratio' in inputFor('wan','url',schema.wan),false);assert.deepEqual(Object.keys(inputFor('kling','url',schema.kling)).sort(),['duration','image_url','prompt']);assert.throws(()=>checkBudget(['seedance','wan','kling'],prices,.01));
const simulationRows=simulation(prices);assert.equal(simulationRows.length,24);assert.equal(simulationRows.find(x=>x.model==='wan'&&x.scenes===5).billedSeconds,50);assert.ok(Math.abs(simulationRows.find(x=>x.model==='kling'&&x.scenes===4&&x.regenerationRate===.2).monthlyUsd-8064)<.001);
const parsedPrices=await livePricing(async url=>new Response(String(url).includes('seedance')?'Without audio, the price is **$1.20** per million tokens.':String(url).includes('wan/')?'Your request will cost $0.05 per second for 720p':'For 5s video your request will cost $0.21.'));assert.equal(parsedPrices.wan.estimatedUsd,.125);
let calls=[];const adapters=()=>Object.fromEntries(Object.keys(MODELS).map(key=>[key,{async upload(){calls.push('upload');return 'https://v3.fal.media/shared.png';},async submit(){calls.push('submit:'+key);return {request_id:'request-'+key};},async status(){return {status:'COMPLETED'};},async result(){calls.push('result:'+key);return {data:{video:{url:'https://v3.fal.media/'+key+'.mp4'}}};},async cancel(){calls.push('cancel:'+key);}}]));
const fetcher=async(url,options)=>options?.method==='HEAD'?new Response(null):new Response(mp4);
const job=prepare({imagePath:image,keys:Object.keys(MODELS),budget:1,pricing:prices,root});assert.equal(calls.length,0);assert.ok(job.models.every(r=>r.status==='dry_run'&&r.qualityScores===null));assert.ok(fs.existsSync(path.join(job.directory,'comparison.html')));
await assert.rejects(execute(job,{execute:false,adapters:adapters()}));assert.equal(calls.length,0);
job.budgetUsd=.01;await assert.rejects(execute(job,{execute:true,adapters:adapters(),pricing:prices,liveSchemas:schema}));assert.equal(calls.length,0);job.budgetUsd=1;
await execute(job,{execute:true,adapters:adapters(),fetcher,pricing:prices,liveSchemas:schema});assert.ok(job.models.every(r=>r.status==='completed'));assert.deepEqual(calls,['upload','submit:seedance','result:seedance','submit:wan','result:wan','submit:kling','result:kling']);
const duplicate=prepare({imagePath:image,budget:1,pricing:prices,root});calls=[];await execute(duplicate,{execute:true,adapters:adapters(),fetcher,pricing:prices,liveSchemas:schema});assert.ok(duplicate.models.every(r=>r.status==='reused'));assert.ok(!calls.some(x=>x.startsWith('submit')));
const crashed=prepare({imagePath:image,keys:['seedance'],budget:1,pricing:prices,root:path.join(root,'crash')});crashed.models[0].status='submitting';crashed.reservedUsd=prices.seedance.reservedUsd;calls=[];await execute(crashed,{execute:true,adapters:adapters(),fetcher,pricing:prices,liveSchemas:schema});assert.equal(crashed.models[0].status,'uncertain');assert.ok(!calls.some(x=>x.startsWith('submit')));
const html=fs.readFileSync(path.join(job.directory,'comparison.html'),'utf8');for(const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(script[1]);assert.ok(!JSON.stringify(readJson(path.join(job.directory,'comparison.json'))).includes('uploadUrl'));
let networkPosts=0;const realSdk=createAdapter('seedance',{credentials:'test-secret',fetcher:async(url,options)=>{if((options?.method||'').toUpperCase()==='POST')networkPosts++;return Response.json({detail:'temporary'},{status:503});}});await assert.rejects(realSdk.submit(inputFor('seedance','https://v3.fal.media/image.png',schema.seedance)));assert.equal(networkPosts,1,'SDK retries must not send paid POST again');
const failRoot=path.join(root,'fail');const failed=prepare({imagePath:image,keys:['seedance'],budget:1,pricing:prices,root:failRoot});const bad=adapters();bad.seedance.submit=async()=>{throw Error('test-secret private failure');};await execute(failed,{execute:true,adapters:bad,fetcher,pricing:prices,liveSchemas:schema,secret:'test-secret'});assert.equal(failed.models[0].status,'uncertain');assert.ok(!JSON.stringify(readJson(path.join(failed.directory,'comparison.json'))).includes('test-secret'));
const stopRoot=path.join(root,'stop'),stopped=prepare({imagePath:image,keys:['wan'],budget:1,pricing:prices,root:stopRoot});const stopAdapters=adapters();stopAdapters.wan.status=async()=>{fs.writeFileSync(path.join(stopped.directory,'STOP'),'stop');return {status:'IN_PROGRESS'};};calls=[];await execute(stopped,{execute:true,adapters:stopAdapters,fetcher,pricing:prices,liveSchemas:schema,pollMs:0});assert.equal(stopped.models[0].status,'cancel_requested');assert.ok(calls.includes('cancel:wan'));assert.ok(stopped.reservedUsd>0);
await assert.rejects(downloadVideo('https://evil.example/video',path.join(root,'bad.mp4'),{fetcher}));
console.log('PASS: image/schema validation, price parsing, 24 cost scenarios, zero-network dry-run, budget refusal, SDK POST retry guard, shared upload, sequential three-model save, duplicate block, cancellation, secret redaction and report JavaScript');
console.log('TEST_ROOT='+root);
