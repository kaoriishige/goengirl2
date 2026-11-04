import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {produce} from '../video_pipeline/production/pipeline.mjs';
import {readJson} from '../video_pipeline/production/plan.mjs';
process.env.PRODUCTION_OUTPUT_DIR=fs.mkdtempSync(path.join(os.tmpdir(),'goen-minimax-pipeline-'));
const source='deliverables/production/253f76e2e8f3b61cabd6dc51',actual='deliverables/production/hotel-minimax-h3-max-turbo-768p-20261104',schema=readJson('video_pipeline/production/schemas/minimax.json').input,record={...readJson('scratch/production_demo/hotel_voicevox.json'),model:'minimax',edition:'minimax-automatic-integration-offline-20261104'};
const raw=fs.readFileSync(actual+'/raw-1.mp4'),wav2=fs.readFileSync(source+'/line-1-0.wav'),wav3=fs.readFileSync(source+'/line-1-1.wav');
let submits=0,checkpoints=0,uploadCount=0;globalThis.fetch=async(url,options={})=>{const u=new URL(url);if(['127.0.0.1','localhost'].includes(u.hostname)){
 if(u.pathname==='/version')return Response.json('0.26.0-test');if(u.pathname==='/speakers')return Response.json([{name:'四国めたん',styles:[{id:2,name:'ノーマル'}]},{name:'ずんだもん',styles:[{id:3,name:'ノーマル'}]}]);if(u.pathname==='/audio_query')return Response.json({prePhonemeLength:.1,postPhonemeLength:.1,accent_phrases:[{moras:[{vowel:'a',vowel_length:.2},{vowel:'i',vowel_length:.2},{vowel:'o',vowel_length:.2}]}]});if(u.pathname==='/synthesis')return new Response(u.searchParams.get('speaker')==='2'?wav2:wav3);}
 if(u.hostname==='v3.fal.media'&&u.pathname==='/fixture-image.png'&&options.method==='HEAD')return new Response(null,{headers:{'Content-Type':'image/png'}});
 if(u.hostname==='v3.fal.media'&&u.pathname==='/fixture.mp4')return new Response(raw,{headers:{'Content-Type':'video/mp4','Content-Length':String(raw.length)}});
 throw Error('Unexpected network call forbidden in no-paid test: '+u.hostname+u.pathname);
};
const provider={livePricing:async()=>({minimax:{usdPerSecond:.028,estimatedUsd:.14,reservedUsd:.21,checkedAt:'2026-11-04'}}),verifySchemas:async()=>({minimax:schema}),createAdapter:()=>({upload:async()=>{uploadCount++;return 'https://v3.fal.media/fixture-image.png';},submit:async input=>{submits++;assert.equal(input.resolution,'768P');assert.equal(input.duration,5);assert.match(input.prompt,/0.00-/);return {request_id:'mock-only-no-paid-request'};},status:async()=>({status:'COMPLETED'}),result:async()=>({data:{video:{url:'https://v3.fal.media/fixture.mp4'}}})})};
const result=await produce(record,{execute:true,budgetUsd:.30,provider,onProgress:()=>{},onCheckpoint:async()=>{checkpoints++;}});
assert.equal(result.state.scenes[1].lipSync.status,'rendered_needs_review');assert.equal(result.state.scenes[1].lipSync.frames,120);assert.ok(result.state.scenes[1].lipSync.actors.every(a=>a.untrackedActiveFrames===0));assert.ok(fs.existsSync(path.join(result.directory,'phonemes-1.json')));assert.equal(result.state.status,'awaiting_review');assert.equal(result.state.metadata.width,768);assert.equal(result.state.metadata.height,1366);assert.equal(result.state.metadata.audioTracks,1);assert.equal(submits,1);assert.equal(uploadCount,1);assert.ok(checkpoints>5);
const social=readJson(path.join(result.directory,'social.json'));assert.equal(social.audioEngine,'VOICEVOX');assert.match(social.model,/minimax\/h3-max-turbo/);assert.ok(social.caption.length);assert.ok(social.hashtags.length);
globalThis.fetch=async()=>{throw Error('Completed job must work offline');};const cached=await produce(record,{execute:true,budgetUsd:.30,provider,onProgress:()=>{}});assert.equal(cached.directory,result.directory);assert.equal(submits,1);
console.log('PASS: actual composition -> narration files -> mocked single paid provider -> real 768p FFmpeg -> hook/BGM/subtitles/caption/hashtags -> awaiting_review, checkpoints and offline completed-job reuse; actual paid API calls=0');console.log(result.directory);
