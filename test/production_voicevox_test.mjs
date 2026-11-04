import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {planProduction,silentInput,ROOT} from '../video_pipeline/production/plan.mjs';
import {synthesizeLine,localVoiceUrl} from '../video_pipeline/production/voice.mjs';
import {schemas} from '../video_pipeline/fal_compare/models.mjs';
const record=JSON.parse(fs.readFileSync('scratch/production_demo/hotel_voicevox.json','utf8'));const plan=planProduction({...record,contact_email:'private@example.invalid',private_info:{note:'secret'}});assert.ok(!JSON.stringify(plan).includes('private@example'));assert.equal(plan.characters.length,2);assert.equal(plan.totalSceneSeconds,5);
for(const model of ['seedance','wan','kling']){const input=silentInput(model,'https://v3.fal.media/image.png',plan.scenes[0],schemas()[model]);assert.equal(input.duration,'5');if(model!=='kling')assert.equal(input.generate_audio,false);else assert.equal('generate_audio' in input,false);assert.match(input.prompt,/Camera locked/);}
assert.throws(()=>planProduction({...record,characters:[{id:'unknown'}]}));assert.throws(()=>planProduction({...record,photos:[]}));assert.throws(()=>localVoiceUrl('https://evil.example'));
const auto=planProduction({...record,photos:Array(4).fill(record.photos[0]),scenes:undefined,features:['確認済み特徴A','確認済み特徴B']});assert.equal(auto.scenes.length,4);assert.equal(auto.totalSceneSeconds,40);
const dir=path.resolve('scratch/production_test');fs.mkdirSync(dir,{recursive:true});const config={background:record.photos[0],characters:plan.characters,output:path.join(dir,'composite.png')};fs.writeFileSync(path.join(dir,'input.json'),JSON.stringify(config));
const python='C:/Users/user/AppData/Local/Programs/Python/Python313/python.exe';execFileSync(python,['video_pipeline/production/composite.py',path.join(dir,'input.json')]);const metadata=JSON.parse(fs.readFileSync(config.output+'.json','utf8'));assert.equal(metadata.backgroundRedrawn,false);assert.ok(metadata.placements[0].x<metadata.placements[1].x);assert.ok(metadata.placements.every(p=>p.x>=8&&p.y>=8&&p.x+p.width<=712&&p.y+p.height<=1272));
execFileSync(python,['-c',`from PIL import Image,ImageOps,ImageChops; a=ImageOps.fit(Image.open(r'${record.photos[0]}').convert('RGB'),(720,1280),method=Image.Resampling.LANCZOS); b=Image.open(r'${config.output}'); assert ImageChops.difference(a.crop((0,0,720,450)),b.crop((0,0,720,450))).getbbox() is None`]);
const wav=Buffer.alloc(44+9600);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(48000,24);wav.writeUInt32LE(96000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(9600,40);
let calls=0;const voice=await synthesizeLine({text:'テスト',character:plan.characters[1],catalog:[{name:'ずんだもん',styles:[{id:3,name:'ノーマル'}]}],base:'http://127.0.0.1:50021',fetcher:async(url,options)=>{calls++;if(String(url).includes('audio_query'))return Response.json({});const query=JSON.parse(options.body);assert.equal(query.outputSamplingRate,48000);assert.equal(query.outputStereo,false);return new Response(wav);}});assert.equal(calls,2);assert.equal(voice.engine,'VOICEVOX');assert.equal(voice.credit,'VOICEVOX:ずんだもん');assert.ok(Math.abs(voice.durationSeconds-.1)<.001);
await assert.rejects(synthesizeLine({text:'テスト',character:plan.characters[1],catalog:[],base:'http://127.0.0.1:50021'}));

console.log('PASS: automatic composition, untouched background pixels, two fixed character placements, missing-source refusal, silent provider settings, VOICEVOX speaker/style and output format, no foreign TTS fallback, 40s planning, private-field exclusion');
