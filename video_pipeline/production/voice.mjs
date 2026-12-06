import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {wavDuration} from '../omni_flash/core.mjs';
import {synthesizeElevenLabsLine,getElevenLabsApiKey,loadVoiceRegistry} from './elevenlabs.mjs';
import {synthesizeMinimaxVoiceLine,getFalApiKey,resolveMinimaxVoiceConfig} from './minimax_voice.mjs';
export const ROOT=path.resolve(import.meta.dirname,'../..');
export function localVoiceUrl(value=process.env.VOICEVOX_API_URL||'http://127.0.0.1:50021'){
 const url=new URL(value);if(url.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname))throw Error('VOICEVOX Engineは同じPCのループバックアドレスを指定してください');return url;
}
export async function ensureVoicevox({base=localVoiceUrl(),enginePath=process.env.VOICEVOX_ENGINE_EXE,fetcher=fetch}={}){
 const version=async()=>{const r=await fetcher(new URL('/version',base),{signal:AbortSignal.timeout(2000)});if(!r.ok)throw Error('VOICEVOX HTTP '+r.status);return r.json();};
 try{return {base:base.href,version:await version()};}catch(_){}
 if(!enginePath||!fs.existsSync(enginePath))throw Error('VOICEVOX Engineが起動していません。VOICEVOX_ENGINE_EXEまたは起動済みのVOICEVOX_API_URLを設定してください');
 const child=spawn(path.resolve(enginePath),['--host','127.0.0.1','--port',base.port||'50021'],{cwd:path.dirname(path.resolve(enginePath)),detached:true,windowsHide:true,stdio:'ignore'});child.on('error',()=>{});child.unref();
 for(let n=0;n<90;n++){await new Promise(r=>setTimeout(r,1000));try{return {base:base.href,version:await version(),startedPid:child.pid};}catch(_){}}
 throw Error('VOICEVOX Engineの起動を確認できません');
}
export async function speakerCatalog(base,fetcher=fetch){const r=await fetcher(new URL('/speakers',base),{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('VOICEVOXの話者一覧を取得できません');return r.json();}
export async function synthesizeLine({text,character,catalog,base,fetcher=fetch}){
 const voice=character.voice,person=catalog.find(p=>p.styles?.some(style=>style.id===voice.speakerId)),style=person?.styles.find(s=>s.id===voice.speakerId);
 if(!person||!style)throw Error(character.name+'のVOICEVOX話者IDが見つかりません');
 const url=new URL('/audio_query',base);url.searchParams.set('text',text);url.searchParams.set('speaker',voice.speakerId);
 const q=await fetcher(url,{method:'POST',signal:AbortSignal.timeout(60000)});if(!q.ok)throw Error('VOICEVOX audio_query HTTP '+q.status);const query=await q.json();
 Object.assign(query,{speedScale:voice.speedScale||1,pitchScale:voice.pitchScale||0,outputSamplingRate:48000,outputStereo:false});
 const r=await fetcher(new URL('/synthesis?speaker='+voice.speakerId,base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(query),signal:AbortSignal.timeout(180000)});if(!r.ok)throw Error('VOICEVOX synthesis HTTP '+r.status);
 const data=Buffer.from(await r.arrayBuffer());if(data.toString('ascii',0,4)!=='RIFF'||data.toString('ascii',8,12)!=='WAVE')throw Error('VOICEVOX音声がWAVではありません');
 return {data,durationSeconds:wavDuration(data),speakerId:voice.speakerId,speakerName:person.name,styleName:style.name,credit:'VOICEVOX:'+person.name,engine:'VOICEVOX',phonemeQuery:query};
}
export async function createAudioEngine({audioEngine='voicevox',enginePath,apiKey,fetcher=fetch,directory}={}){
 const mode=String(audioEngine||'voicevox').toLowerCase();
 if(mode==='minimax'){
  const falKey=getFalApiKey(apiKey);
  const registry=loadVoiceRegistry();
  let fallbackVoicevox=null;
  return {
   engineName:'MINIMAX_2_8_HD',
   info:{engine:'MINIMAX_2_8_HD',version:'fal-ai/minimax/speech-2.8-hd',activeCharacters:Object.keys(registry.voices||{}).filter(id=>Boolean(resolveMinimaxVoiceConfig(id,registry)))},
   base:null,
   async synthesize({text,character,sceneIndex,lineIndex}){
    const voiceCharId=character.voiceCharacterId||(String(character.id||'').startsWith('custom-')?'karino-milk':character.id);
    const cfg=resolveMinimaxVoiceConfig(voiceCharId,registry);
    if(cfg){
     const mp3File=directory&&sceneIndex!==undefined&&lineIndex!==undefined?path.join(directory,`line-${sceneIndex}-${lineIndex}.mp3`):undefined;
     return synthesizeMinimaxVoiceLine({text,character,characterId:voiceCharId,outputMp3Path:mp3File,apiKey:falKey,fetcher,registry});
    }
    // 未定キャラクター（狩野みるく以外）が共演に含まれた場合はVOICEVOXへ安全フォールバック
    if(!fallbackVoicevox){
     const eng=await ensureVoicevox({enginePath,fetcher});
     const cat=await speakerCatalog(eng.base,fetcher);
     fallbackVoicevox={base:eng.base,catalog:cat};
    }
    return synthesizeLine({text,character,catalog:fallbackVoicevox.catalog,base:fallbackVoicevox.base,fetcher});
   }
  };
 }
 if(mode==='elevenlabs'){
  const key=getElevenLabsApiKey(apiKey);
  const registry=loadVoiceRegistry();
  return {
   engineName:'ELEVENLABS',
   info:{engine:'ELEVENLABS',version:'v1/text-to-speech',modelId:'eleven_multilingual_v2'},
   base:null,
   async synthesize({text,character,sceneIndex,lineIndex}){
    const mp3File=directory&&sceneIndex!==undefined&&lineIndex!==undefined?path.join(directory,`line-${sceneIndex}-${lineIndex}.mp3`):undefined;
    const charRecord=registry.voices?.[character.id];
    const voiceId=character.elevenlabsVoiceId||charRecord?.elevenlabsVoiceId;
    return synthesizeElevenLabsLine({text,character,characterId:character.id,voiceId,outputMp3Path:mp3File,apiKey:key,fetcher});
   }
  };
 }
 const engine=await ensureVoicevox({enginePath,fetcher});
 const catalog=await speakerCatalog(engine.base,fetcher);
 return {
  engineName:'VOICEVOX',
  info:engine,
  base:engine.base,
  async synthesize({text,character}){
   return synthesizeLine({text,character,catalog,base:engine.base,fetcher});
  }
 };
}
