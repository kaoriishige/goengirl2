import fs from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {MODELS,DEFAULT_MODEL,minimaxInput} from './providers.mjs';
export const ROOT=path.resolve(import.meta.dirname,'../..');
export const digest=value=>createHash('sha256').update(value).digest('hex');
export function readJson(file){return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));}
export function atomic(file,value){fs.writeFileSync(file+'.tmp',JSON.stringify(value,null,2));fs.renameSync(file+'.tmp',file);}
export function planProduction(record){
 if(typeof record.name!=='string'||!record.name.trim())throw Error('店舗名が必要です');
 const model=record.model||DEFAULT_MODEL;if(!MODELS[model])throw Error('不明な動画モデル');
 const registry=readJson(path.join(ROOT,'video_pipeline/registry/characters.json')).characters;
 const requested=record.characters||[{id:'karino-milk'}];if(!Array.isArray(requested)||requested.length<1||requested.length>3)throw Error('出演者は1〜3体です');
 const characters=requested.map((c,index)=>{
  const custom=/^custom-[a-f0-9]{24}$/.test(c.id)&&/^[a-f0-9]{64}$/.test(c.hash||'')&&typeof c.name==='string';
  const known=custom?{name:c.name,voice:registry.find(r=>r.id==='karino-milk').voice}:registry.find(r=>r.id===c.id&&r.status==='active');if(!known)throw Error('登録されていないキャラクター: '+c.id);
  const overrides={'karino-milk':'assets/production_characters/karino_milk_gray_suit_v1.png','moo-chan':'assets/production_characters/moo_chan_d_v1.png'};
  const image=custom?path.join(tmpdir(),'goen-production-characters',c.hash+'.png'):path.resolve(ROOT,c.image||overrides[c.id]||known.images.default);if(!custom&&!fs.existsSync(image))throw Error('指定キャラクター素材がありません: '+c.id);
  return {id:c.id,name:known.name,image,voice:known.voice,heightRatio:c.heightRatio??(index===0?.66:model==='minimax'?.28:.35),centerX:c.centerX??(index===0?(model==='minimax'?.42:.32):(model==='minimax'?.66:.70)),bottomRatio:c.bottomRatio??.96};
 });
 if(new Set(characters.map(c=>c.id)).size!==characters.length)throw Error('同じキャラクターを二重配置しません');
 const photos=record.photos||[];if(!Array.isArray(photos)||!photos.length)throw Error('実際の店舗写真が必要です');
 let scenes=record.scenes;
 if(!scenes){
  const facts=(record.features||[]).filter(x=>typeof x==='string'&&x.trim());if(photos.length<4||facts.length<2)throw Error('自動40秒台本には店舗写真4枚以上と確認済み特徴2項目以上が必要です');
  scenes=[{title:record.name,dialogue:[{characterId:characters[0].id,text:record.name+'をご紹介します。'}]},{title:'お店の魅力',dialogue:[{characterId:characters[0].id,text:facts[0]}]},{title:'もう一つの見どころ',dialogue:[{characterId:characters[0].id,text:facts[1]}]},{title:'素敵なご縁を',dialogue:[{characterId:characters.at(-1).id,text:'みんなも素敵なご縁を見つけてね！'}]}].map((s,i)=>({...s,imageIndex:i,duration:10}));
 }
 if(!Array.isArray(scenes)||scenes.length<1||scenes.length>5)throw Error('シーン数は1〜5です');
 scenes=scenes.map((s,index)=>{
  if(!Number.isInteger(s.imageIndex)||s.imageIndex<0||s.imageIndex>=photos.length||!MODELS[model].durations.includes(s.duration))throw Error('シーンの画像番号または対応する生成秒数が不正です');
  if(!Array.isArray(s.dialogue)||!s.dialogue.length||s.dialogue.some(d=>!characters.some(c=>c.id===d.characterId)||typeof d.text!=='string'||!d.text.trim()||d.text.length>120))throw Error('シーンの話者・台詞が不正です');
  return {index:index+1,title:String(s.title||record.name),...(s.telop?{telop:String(s.telop).slice(0,80)}:{}),...(Number.isFinite(Number(s.trimDuration))&&Number(s.trimDuration)>=2&&Number(s.trimDuration)<=s.duration?{trimDuration:Number(s.trimDuration)}:{}),imageIndex:s.imageIndex,duration:s.duration,dialogue:s.dialogue.map(d=>({characterId:d.characterId,text:d.text})),motion:String(s.motion||(characters.some(c=>c.id.startsWith('custom-'))?'The characters make small natural gestures while keeping their original appearance.':'The female character smiles and gently waves; the cow makes a small natural nod.'))};
 });
 const caption=String(record.caption||record.name+'を、'+characters.map(c=>c.name).join('と')+'がご紹介。'+(record.features||[]).slice(0,3).join('。'));
 const hashtags=[...new Set((record.hashtags||['#ご縁ガール','#'+record.name.replace(/\s+/g,''),'#店舗紹介',...characters.map(c=>'#'+c.name)]).map(t=>'#'+String(t).replace(/[#＃\s]/g,'')))];
 const bgm=path.resolve(ROOT,record.bgmPath||'assets/bgm_default.mp3');if(!fs.existsSync(bgm))throw Error('BGMファイルがありません');
 const audioEngine=record.audioEngine?String(record.audioEngine).toLowerCase():undefined;
 if(audioEngine&&!['voicevox','elevenlabs','minimax'].includes(audioEngine))throw Error('不明な音声エンジン: '+audioEngine);
 const useVoicevoxLipSync=model==='minimax'&&audioEngine!=='elevenlabs'&&audioEngine!=='minimax'&&!characters.some(c=>c.id.startsWith('custom-')||!['karino-milk','moo-chan'].includes(c.id));
 const nativeAudio=model==='seedance'&&record.nativeAudio!==false;
 return {version:1,...(useVoicevoxLipSync?{lipSync:'voicevox-phoneme',lipSyncVersion:2}:{}),...(nativeAudio?{nativeAudio:true}:{}),...(audioEngine?{audioEngine}:{}),...(record.precomposed===true?{precomposed:true,autoLayout:false}:(record.autoLayout===false?{autoLayout:false}:{autoLayout:true})),...(record.skipStaticHook===true?{skipStaticHook:true}:{}),...(record.campaignId?{campaignId:String(record.campaignId)}:{}),...(record.edition?{edition:String(record.edition)}:{}),name:record.name,photos,characters,model,scenes,hook:String(record.hook||record.name+'で見つけるご縁'),hookSeconds:record.skipStaticHook===true?0:2,bgm,caption,hashtags,totalSceneSeconds:scenes.reduce((sum,s)=>sum+s.duration,0)};
}
export function silentInput(model,imageUrl,scene,schema){
 if(model==='minimax')return minimaxInput(imageUrl,scene,schema);
 const spoken=(scene.dialogue||[]).map(d=>d.text).filter(Boolean).join(' ');
 const useNativeAudio=model==='seedance'&&scene.nativeAudio!==false&&Boolean(spoken);
 const prompt=useNativeAudio
  ?`Single continuous ${scene.duration}-second vertical shot. Preserve the exact original character faces, eyes, hairstyles, hats, outfits, lapel pins/badges, necklaces, printed Japanese text and logos without altering, doubling, or redrawing any details. Keep the real background unchanged. Camera locked: no zoom, pan, tilt, or cuts. ${scene.motion} In a cheerful, cute Japanese voice with natural lip-sync, speak clearly in Japanese: "${spoken}". No background music, no subtitles, no extra text.`
  :`Create a single continuous ${scene.duration}-second vertical promotional shot. Preserve the exact original character faces, eyes, hairstyles, outfits, white scarf, body proportions, colors, cow markings and the real hotel background. Keep the female character on the left and the cow on the right in their original positions. Keep both full bodies and shoes inside the frame. Camera locked: no zoom, pan, tilt, cuts or reframing. No independent motion in the background, no moving clouds or cars. Use subtle natural gestures only. Keep mouths neutral; Japanese narration will be added separately. No dialogue, music, audio, text, captions, new objects or logos. ${scene.motion}`;
 const input={prompt,image_url:imageUrl,duration:String(scene.duration)};
 if(schema.properties.resolution)input.resolution='720p';if(schema.properties.aspect_ratio)input.aspect_ratio='9:16';if(schema.properties.generate_audio)input.generate_audio=useNativeAudio;if(schema.properties.camera_fixed)input.camera_fixed=true;if(schema.properties.enable_prompt_expansion)input.enable_prompt_expansion=false;if(schema.properties.multi_shots)input.multi_shots=false;
 if(input.prompt.length>1500)throw Error('動画演出プロンプトが1500文字を超えます');
 for(const [name,value]of Object.entries(input)){const rule=schema.properties[name];if(!rule||(rule.type&&typeof value!==rule.type)||(rule.enum&&!rule.enum.includes(value)))throw Error('正式な入力仕様と不一致: '+name);}
 return input;
}
