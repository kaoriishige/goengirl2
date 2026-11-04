import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {ROOT,readJson,atomic} from './plan.mjs';
import {wavDuration} from '../omni_flash/core.mjs';
import {localVoiceUrl} from './voice.mjs';
import {findFfmpeg} from '../omni_flash/render.mjs';
export const MOUTH_RIGS={'karino-milk':{size:[941,1672],mouth:[475,288,54,32],face:[370,188,210,155]},'moo-chan':{size:[1159,1358],mouth:[553,585,290,150],face:[365,295,375,340]}};
export function validateLipSync(plan){if(plan.lipSync!=='voicevox-phoneme')return;const installed='C:/Users/user/AppData/Local/Programs/Python/Python313/python.exe';execFileSync(process.env.PYTHON_PATH||(fs.existsSync(installed)?installed:'python3'),['-c','import cv2, numpy; from PIL import Image'],{stdio:'pipe',timeout:30000});for(const c of plan.characters){const rig=MOUTH_RIGS[c.id],png=fs.readFileSync(c.image);if(!rig||png.readUInt32BE(16)!==rig.size[0]||png.readUInt32BE(20)!==rig.size[1])throw Error(c.name+'の口形データが未登録です。映像生成前に登録してください');}}
export function phonemeTimeline(query,duration,start=0){
 const parts=[],append=(phoneme,length,viseme)=>{if(Number.isFinite(length)&&length>0)parts.push({phoneme,length,viseme});};append('sil',query.prePhonemeLength||0,'sil');
 for(const phrase of query.accent_phrases||[]){for(const mora of [...phrase.moras||[],...(phrase.pause_mora?[phrase.pause_mora]:[])]){const vowel=String(mora.vowel||'').toLowerCase(),shape=['a','i','u','e','o'].includes(vowel)?vowel:'sil';if(mora.consonant)append(mora.consonant,mora.consonant_length,['m','b','p'].includes(mora.consonant)?'sil':shape);append(mora.vowel,mora.vowel_length,shape);}}
 append('sil',query.postPhonemeLength||0,'sil');const length=parts.reduce((n,p)=>n+p.length,0);if(!length||!parts.some(p=>p.viseme!=='sil'))throw Error('VOICEVOXの音素時刻がありません');let cursor=start;return parts.map((p,i)=>{const end=i===parts.length-1?start+duration:cursor+p.length/length*duration;const item={phoneme:p.phoneme,viseme:p.viseme,start:cursor,end};cursor=end;return item;});
}
export async function preparePhonemes({directory,index,lines,plan,base,fetcher=fetch}){
 const file=path.join(directory,'phonemes-'+index+'.json');if(fs.existsSync(file))return readJson(file);const local=localVoiceUrl(base),actors=[];
 for(const line of lines){let query=line.phonemeQuery;if(!query){const url=new URL('/audio_query',local);url.searchParams.set('speaker',line.speakerId);url.searchParams.set('text',line.text);const r=await fetcher(url,{method:'POST',signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error('VOICEVOX音素取得に失敗しました');query=await r.json();}
 const duration=wavDuration(fs.readFileSync(path.join(directory,line.file)));actors.push({characterId:line.characterId,start:line.startSeconds,end:line.startSeconds+duration,segments:phonemeTimeline(query,duration,line.startSeconds)});}
 const result={method:'VOICEVOX phoneme timing / speaker-specific visemes',actors,rigs:plan.characters.map(c=>({id:c.id,image:c.image,...MOUTH_RIGS[c.id]}))};atomic(file,result);return result;
}
export function renderLipSync({directory,index,raw,duration,plan}){
 const output='lipsync-'+index+'.mp4',report='lipsync-'+index+'.json';if(fs.existsSync(path.join(directory,output))&&fs.existsSync(path.join(directory,report))){const verified=readJson(path.join(directory,report));if(verified.status!=='rendered_needs_review')throw Error('口形同期の検査に未合格です');return {file:output,report:verified};}
 const config={raw:path.join(directory,raw),output:path.join(directory,output),report:path.join(directory,report),duration,placement:path.join(directory,'composite-'+index+'.png.json'),phonemes:path.join(directory,'phonemes-'+index+'.json'),ffmpeg:findFfmpeg()};const file=path.join(directory,'lipsync-config-'+index+'.json');atomic(file,config);
 const installed='C:/Users/user/AppData/Local/Programs/Python/Python313/python.exe',python=process.env.PYTHON_PATH||(fs.existsSync(installed)?installed:'python3');try{execFileSync(python,[path.join(ROOT,'video_pipeline/production/phoneme_lipsync.py'),file],{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:300000});}catch(error){throw Error('口形同期を完了できません: '+String(error.stderr||error.message).slice(-450));}return {file:output,report:readJson(path.join(directory,report))};
}
