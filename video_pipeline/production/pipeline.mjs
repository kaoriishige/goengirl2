import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {ROOT,planProduction,readJson,atomic,digest,silentInput} from './plan.mjs';
import {analyzePhotoAutoLayout} from './auto_layout.mjs';
import {ensureVoicevox,speakerCatalog,synthesizeLine,createAudioEngine} from './voice.mjs';
import {validateLipSync,preparePhonemes,renderLipSync} from './lip_sync.mjs';
import {editor} from './voice_editor.mjs';
import {MODELS,livePricing,verifySchemas,createAdapter} from './providers.mjs';
import {downloadVideo,mp4Metadata} from '../fal_compare/media.mjs';
import {approve} from '../omni_flash/core.mjs';
const escape=text=>String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function fileHash(file){return digest(fs.readFileSync(file));}
function python(){const installed='C:/Users/user/AppData/Local/Programs/Python/Python313/python.exe';return process.env.PYTHON_PATH||(fs.existsSync(installed)?installed:'python');}
async function localPhoto(source,destination,photoReader){
 if(source.startsWith('goen-manual:')){if(!/^goen-manual:\/\/[a-f0-9]{24}\/manual-photo-[a-f0-9]{20}\.jpg$/.test(source)||!photoReader)throw Error('手動写真は認証付き制作ワーカーで取得してください');const bytes=await photoReader(source);fs.writeFileSync(destination,bytes);return;}
 if(!/^https?:/.test(source)){fs.copyFileSync(path.resolve(source),destination);return;}
 const url=new URL(source);if(url.protocol!=='https:'||!['goengirl.com','firebasestorage.googleapis.com'].includes(url.hostname))throw Error('店舗写真の取得先が許可されたホストではありません');
 if(url.hostname==='firebasestorage.googleapis.com'&&!url.pathname.startsWith('/v0/b/goengirl-95ce6.firebasestorage.app/o/spots%2F'))throw Error('本プロジェクトの店舗写真のみ取得します');
 const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(30000)});if(!response.ok||!response.headers.get('content-type')?.startsWith('image/'))throw Error('店舗写真を取得できません');const buffer=Buffer.from(await response.arrayBuffer());if(buffer.length>10*1024*1024)throw Error('店舗写真が10MBを超えています');fs.writeFileSync(destination,buffer);
}
function engineExecutable(){if(process.env.VOICEVOX_ENGINE_EXE)return process.env.VOICEVOX_ENGINE_EXE;const base=path.join(ROOT,'.tools/voicevox-0.26.0/engine');function find(dir,depth=0){if(depth>5||!fs.existsSync(dir))return;for(const entry of fs.readdirSync(dir,{withFileTypes:true})){if(entry.isFile()&&entry.name==='run.exe')return path.join(dir,entry.name);if(entry.isDirectory()){const result=find(path.join(dir,entry.name),depth+1);if(result)return result;}}}return find(base);}
function report(state,plan,directory){
 const credits=[...new Set(Object.values(state.scenes).flatMap(s=>s.lines||[]).map(line=>line.credit).filter(Boolean))];
 const engineLabel=plan.nativeAudio?'SEEDANCE NATIVE AUDIO':(plan.audioEngine==='minimax'?'MINIMAX SPEECH 2.8 HD (AIクローン)':(plan.audioEngine==='elevenlabs'?'ELEVENLABS':'VOICEVOX'));
 const social={caption:plan.caption,hashtags:plan.hashtags,credits,characters:plan.characters.map(c=>c.name),audioEngine:engineLabel,model:MODELS[plan.model].endpoint};atomic(path.join(directory,'social.json'),social);fs.writeFileSync(path.join(directory,'caption.txt'),social.caption+'\n\n'+social.hashtags.join(' ')+'\n\n'+credits.join('\n'));
 fs.writeFileSync(path.join(directory,'review.html'),'<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>ご縁ガール 確認用動画</title><style>body{font:16px system-ui;max-width:900px;margin:30px auto;padding:16px;background:#f7f9fc;color:#213044}video{max-height:75vh;max-width:100%}pre{white-space:pre-wrap}</style><h1>'+escape(plan.name)+'：確認用動画</h1><video controls playsinline src="review.mp4"></video><p>画像自動合成 → '+(plan.nativeAudio?'Seedance 1.5 Pro（音声・口パク同時生成）':'動画生成（生成音声は除去） → '+engineLabel)+' → 字幕・2秒フック・BGM</p><pre>'+escape(social.caption+'\n\n'+social.hashtags.join(' ')+'\n\n'+credits.join('\n'))+'</pre><p>店舗側・紹介元の確認後に本納品。承認前の自動公開は行いません。</p></html>');
 fs.writeFileSync(path.join(directory,'review_message_draft.txt'),plan.name+' ご担当者様\n確認用動画・キャプションをご確認ください。修正希望または承認をご連絡ください。\n（送信は未実行）');
 fs.writeFileSync(path.join(directory,'production_report.md'),'# 自動制作の実行記録\n\n'+['合成: 登録透過素材の自動配置。背景の描き直しなし。','動画生成: '+MODELS[plan.model].endpoint+' / '+(plan.nativeAudio?'720p・Seedance音声＋口パク同時生成':(plan.model==='minimax'?'768p・生成音声は編集時に全除去':'無音指定（対応モデル）')),'音声: '+engineLabel+' '+(state.voicevox?.version||state.voicevox?.modelId||'')+' / '+credits.join('、'),'字幕: 実音声の尺から台詞ごとの表示タイミングを計算。','映像・音声: '+(plan.nativeAudio?'Seedance 1.5 Pro が映像と同時に生成した音声・口パクを使用。':'生成映像の音声は使わず、'+engineLabel+' WAVだけを音声入力に使用。'),'本編: '+plan.totalSceneSeconds+'秒 / 冒頭: 2秒 / 完成予定: '+(plan.totalSceneSeconds+2)+'秒','実測: '+JSON.stringify(state.metadata||{}),'推定生成費: USD '+state.estimatedUsd+' / 予約: USD '+state.reservedUsd+' / 実請求額: 未取得','処理状態: '+state.status,'口パク: '+(plan.nativeAudio?'Seedance 1.5 Pro ネイティブ音声＋口パク同時生成':(plan.lipSync==='voicevox-phoneme'?'VOICEVOX音素時刻・話者別口形・顔追跡。完成動画の目視確認が必要。':'ナレーション方式。音素同期なし。')),'外部送信・本番公開: 未実行'].map(line=>'- '+line).join('\n'));
}
export async function produce(record,{execute=false,budgetUsd=0,signal,frozenPlan,photoReader,onProgress=console.log,onCheckpoint,provider={livePricing,verifySchemas,createAdapter}}={}){
 if(fs.existsSync(path.join(ROOT,'.env')))process.loadEnvFile(path.join(ROOT,'.env'));
 const plan=frozenPlan||planProduction(record),staging=path.resolve(process.env.PRODUCTION_INPUT_CACHE_DIR||path.join(ROOT,'scratch/production_inputs'));fs.mkdirSync(staging,{recursive:true});const photos=[];
 for(let i=0;i<plan.photos.length;i++){const temporary=path.join(staging,randomUUID()+'.image');await localPhoto(plan.photos[i],temporary,photoReader);const sha256=fileHash(temporary),target=path.join(staging,sha256+'.image');if(fs.existsSync(target))fs.unlinkSync(temporary);else fs.renameSync(temporary,target);photos.push({file:target,sha256});}
 const revision=digest(JSON.stringify({plan,photos:photos.map(p=>p.sha256),assets:plan.characters.map(c=>fileHash(c.image)),bgm:fileHash(plan.bgm),pipeline:1})).slice(0,24),directory=path.join(path.resolve(process.env.PRODUCTION_OUTPUT_DIR||path.join(ROOT,'deliverables/production')),revision);fs.mkdirSync(directory,{recursive:true});
 const lock=path.join(directory,'worker.lock');let descriptor;try{descriptor=fs.openSync(lock,'wx');fs.writeFileSync(descriptor,String(process.pid));}catch(_){throw Error('同一制作ジョブが実行中、または停止済みロックがあります');}
 const stateFile=path.join(directory,'state.json'),state=fs.existsSync(stateFile)?readJson(stateFile):{revision,status:'prepared',plan,scenes:{},approvals:{},reservedUsd:0};const save=async()=>{atomic(stateFile,state);if(onCheckpoint)await onCheckpoint({state,plan,directory});};
 let secret='',activeRequest;
 const aborted=()=>{if(signal?.aborted)throw Object.assign(new Error('制作を停止しました'),{name:'AbortError'});};
 try{
  await save();
  if(['awaiting_review','approved'].includes(state.status)&&fs.existsSync(path.join(directory,'review.mp4'))){if(fileHash(path.join(directory,'review.mp4'))!==state.reviewSha256)throw Error('保存済み動画が変更されています');return {directory,state};}
  for(const scene of plan.scenes){
   const output=path.join(directory,'composite-'+scene.index+'.png');
   if(plan.precomposed===true){
    if(!fs.existsSync(output)){
     execFileSync(python(),['-c','import sys;from PIL import Image;im=Image.open(sys.argv[1]).convert("RGB");im.save(sys.argv[2],"PNG")',photos[scene.imageIndex].file,output],{cwd:ROOT,stdio:['ignore','pipe','pipe'],timeout:30000});
    }
    aborted();
    continue;
   }
   let sceneChars=plan.characters;
   if(plan.autoLayout!==false&&!fs.existsSync(output)){
    const layout=await analyzePhotoAutoLayout({photoPath:photos[scene.imageIndex].file,shopName:plan.name,sceneTitle:scene.title,preferredHeightRatio:plan.characters[0]?.heightRatio||0.68});
    if(layout){
     sceneChars=plan.characters.map((c,idx)=>idx===0?{...c,centerX:layout.centerX,heightRatio:layout.heightRatio,bottomRatio:layout.bottomRatio}:c);
     const st=state.scenes[scene.index]||={};
     st.autoLayout=layout;
     if(!scene.motionCustom&&layout.motion)scene.motion=layout.motion;
     onProgress('AI自動レイアウト(シーン'+scene.index+'): '+layout.reason+' (x='+layout.centerX+', h='+layout.heightRatio+')');
    }
   }
   const config={background:photos[scene.imageIndex].file,characters:sceneChars,output};const input=path.join(directory,'composite-'+scene.index+'.json');atomic(input,config);
   if(!fs.existsSync(output)){execFileSync(python(),[path.join(ROOT,'video_pipeline/production/composite.py'),input],{cwd:ROOT,stdio:['ignore','pipe','pipe'],timeout:60000});}aborted();
  }
  if(!execute){state.status='prepared';await save();onProgress('画像自動合成済み。--executeなしのためVOICEVOX・有料映像生成は未実行: '+directory);return {directory,state};}
  if(!Number.isFinite(budgetUsd)||budgetUsd<=0)throw Error('生成費用の予算上限USDを指定してください');const key=process.env.FAL_KEY||process.env.FAL_API_KEY;if(!key)throw Error('FAL_KEYを設定してください');secret=key;
  const edit=editor(directory,undefined,plan.model==='minimax'?{width:768,height:1366}:{});edit.preflight();validateLipSync(plan);const font=process.env.VIDEO_FONT_FILE||'C:/Windows/Fonts/msgothic.ttc';fs.copyFileSync(font,path.join(directory,'font.ttf'));
  const audioAdapter=plan.nativeAudio?null:await createAudioEngine({audioEngine:plan.audioEngine||'voicevox',enginePath:engineExecutable(),directory});state.voicevox=plan.nativeAudio?{engine:'Seedance 1.5 Pro Native Audio',mode:'native_lipsync'}:audioAdapter.info;await save();
  // All narration is synthesized and duration-checked before any paid request.
  for(const scene of plan.scenes){
   const step=state.scenes[scene.index]||={};const lines=[];
   if(plan.nativeAudio){
    const totalChars=Math.max(1,scene.dialogue.reduce((n,d)=>n+[...d.text].length,0));
    let cursor=0;
    for(let i=0;i<scene.dialogue.length;i++){
     const dialogue=scene.dialogue[i],character=plan.characters.find(c=>c.id===dialogue.characterId);
     const dur=scene.duration*([...dialogue.text].length/totalChars);
     lines.push({text:dialogue.text,characterId:character.id,characterName:character.name,startSeconds:cursor,endSeconds:Math.min(scene.duration,cursor+dur),durationSeconds:dur,credit:'Seedance 1.5 Pro Native Audio'});
     cursor+=dur;
    }
    step.lines=lines;step.narrationSeconds=scene.duration;await save();
   }else{
    for(let i=0;i<scene.dialogue.length;i++){
     const dialogue=scene.dialogue[i],character=plan.characters.find(c=>c.id===dialogue.characterId),file='line-'+scene.index+'-'+i+'.wav';let voice;
     if(step.lines?.[i]&&fs.existsSync(path.join(directory,file)))voice=step.lines[i];else{const generated=await audioAdapter.synthesize({text:dialogue.text,character,sceneIndex:scene.index,lineIndex:i});fs.writeFileSync(path.join(directory,file),generated.data);const {data,mp3Data,...metadata}=generated;voice=metadata;}
     lines.push({...voice,file,text:dialogue.text,characterId:character.id,characterName:character.name});aborted();
    }
    step.lines=lines;step.narrationSeconds=edit.narration(lines,'narration-'+scene.index+'.wav');await save();if(step.narrationSeconds>scene.duration-.1)throw Error('シーン'+scene.index+'の'+audioAdapter.engineName+'音声が'+step.narrationSeconds.toFixed(2)+'秒です。'+scene.duration+'秒に収まる台詞へ修正してください。有料映像は未送信です');
    if(plan.lipSync==='voicevox-phoneme'){await preparePhonemes({directory,index:scene.index,lines,plan,base:audioAdapter.base});await save();}
   }
  }
  const pricing=await provider.livePricing(plan.model),schema=(await provider.verifySchemas(plan.model))[plan.model];state.pricing=pricing[plan.model];const perSecond=(plan.nativeAudio&&pricing[plan.model].audioUsdPerSecond)?pricing[plan.model].audioUsdPerSecond:pricing[plan.model].usdPerSecond;state.estimatedUsd=plan.scenes.reduce((sum,s)=>sum+perSecond*s.duration,0);const remaining=plan.scenes.filter(s=>!state.scenes[s.index]?.requestId&&!fs.existsSync(path.join(directory,'raw-'+s.index+'.mp4'))).reduce((sum,s)=>sum+perSecond*s.duration*1.5,0);
  if(state.reservedUsd+remaining>budgetUsd+1e-9)throw Error('予約推定額が予算上限を超えます');state.budgetUsd=budgetUsd;await save();onProgress((plan.nativeAudio?'Seedance音声あり':'無音映像')+'の推定料金 USD '+state.estimatedUsd.toFixed(4)+' / 予算 USD '+budgetUsd);
  const adapter=provider.createAdapter(plan.model,{credentials:key}),parts=[];
  for(const scene of plan.scenes){
   aborted();const step=state.scenes[scene.index],raw='raw-'+scene.index+'.mp4';const rawFile=path.join(directory,raw);
   if(!fs.existsSync(rawFile)){
    if(['submitting','uncertain'].includes(step.status)&&!step.requestId)throw Error('前回生成の結果不明。自動再課金せず停止します');
    if(!step.requestId){
     if(!step.imageUrl){step.imageUrl=await adapter.upload(new File([fs.readFileSync(path.join(directory,'composite-'+scene.index+'.png'))],'scene.png',{type:'image/png'}));await save();}if(!step.imageVerified){const imageUrl=new URL(step.imageUrl);if(imageUrl.protocol!=='https:'||!(imageUrl.hostname.endsWith('.fal.media')||imageUrl.hostname.endsWith('.fal.ai')))throw Error('画像アップロード先が不正です');const check=await fetch(imageUrl,{method:'HEAD',signal:AbortSignal.timeout(20000)});if(!check.ok)throw Error('合成画像のアップロードを確認できません');step.imageVerified=true;await save();}
     step.input=silentInput(plan.model,step.imageUrl,{...scene,speechTiming:step.lines,nativeAudio:plan.nativeAudio},schema);step.status='submitting';step.startedAt=Date.now();state.reservedUsd+=perSecond*scene.duration*1.5;await save();
     try{const submitted=await adapter.submit(step.input,signal);if(!submitted.request_id)throw Error('request_idがありません');step.requestId=submitted.request_id;step.status='queued';await save();}catch(error){step.status='uncertain';await save();throw error;}
    }
    activeRequest={adapter,step};
    while(true){
     if(signal?.aborted){try{await adapter.cancel(step.requestId);}catch(_){}step.status='cancel_requested';await save();aborted();}
     const status=await adapter.status(step.requestId,signal);step.status=status.status;await save();onProgress('シーン'+scene.index+': '+status.status+' / '+Math.round((Date.now()-step.startedAt)/1000)+'秒');if(status.status==='COMPLETED')break;if(Date.now()-step.startedAt>30*60*1000)throw Error('生成待ち時間が上限です。既存request_idを保持して停止します');await pause(2000,undefined,{signal});
    }
    const result=await adapter.result(step.requestId,signal);const url=result.data?.video?.url;if(!url)throw Error('動画URLがありません');step.generationSeconds=(Date.now()-step.startedAt)/1000;step.rawMetadata=await downloadVideo(url,rawFile,{signal});step.status='generated';activeRequest=null;await save();
   }
   const metadata=mp4Metadata(fs.readFileSync(rawFile));if(!metadata.portrait9x16||!metadata.atLeast720p||(plan.model==='minimax'&&metadata.width<768)||metadata.durationSeconds<scene.duration-.2)throw Error('映像の尺・縦横比・解像度が指定条件を満たしていません');
   let editedRaw=raw;if(plan.lipSync==='voicevox-phoneme'){const sync=renderLipSync({directory,index:scene.index,raw,duration:scene.duration,plan});editedRaw=sync.file;step.lipSync=sync.report;await save();}
   const out='scene-'+scene.index+'.mp4';const outDur=(Number.isFinite(scene.trimDuration)&&scene.trimDuration>=2&&scene.trimDuration<=scene.duration)?scene.trimDuration:scene.duration;edit.scene({raw:editedRaw,audio:'narration-'+scene.index+'.wav',title:scene.telop||scene.title,lines:step.lines,duration:outDur,index:scene.index,output:out,nativeAudio:plan.nativeAudio});parts.push(out);step.status='edited';await save();
  }
  if(plan.skipStaticHook===true){edit.finish({parts,bgm:plan.bgm});}else{edit.hook({image:'composite-1.png',text:plan.hook});edit.finish({parts:['hook.mp4',...parts],bgm:plan.bgm});}edit.thumbnail('review.mp4');
  state.metadata=mp4Metadata(fs.readFileSync(path.join(directory,'review.mp4')));state.reviewSha256=fileHash(path.join(directory,'review.mp4'));state.approvals={};state.status='awaiting_review';await save();report(state,plan,directory);await save();onProgress('VOICEVOX方式の確認用動画完成: '+directory);return {directory,state};
 }catch(error){if(signal?.aborted&&activeRequest?.step.requestId){try{await activeRequest.adapter.cancel(activeRequest.step.requestId);}catch(_){}activeRequest.step.status='cancel_requested';}if(secret)error.message=String(error.message).split(secret).join('[REDACTED]');state.error={message:error.message,at:new Date().toISOString()};state.status='needs_attention';await save();throw error;}finally{fs.closeSync(descriptor);fs.unlinkSync(lock);}
}
export function rebuildEdit(directory){
 const stateFile=path.join(directory,'state.json'),state=readJson(stateFile),plan=state.plan,lock=path.join(directory,'worker.lock');const descriptor=fs.openSync(lock,'wx');
 try{const delivered=path.join(directory,'delivery.mp4');if(fs.existsSync(delivered))fs.renameSync(delivered,path.join(directory,'delivery-approved-'+state.reviewSha256.slice(0,12)+'.mp4'));const edit=editor(directory,undefined,plan.model==='minimax'?{width:768,height:1366}:{}),parts=[];for(const scene of plan.scenes){const step=state.scenes[scene.index],raw='raw-'+scene.index+'.mp4',output='scene-'+scene.index+'.mp4';if(!fs.existsSync(path.join(directory,raw)))throw Error('保存済みの映像がありません。編集だけを行うためAPIは呼びません');const synced=plan.lipSync==='voicevox-phoneme'?renderLipSync({directory,index:scene.index,raw,duration:scene.duration,plan}).file:raw;edit.scene({raw:synced,audio:'narration-'+scene.index+'.wav',title:scene.title,lines:step.lines,duration:scene.duration,index:scene.index,output,nativeAudio:plan.nativeAudio});parts.push(output);}edit.hook({image:'composite-1.png',text:plan.hook});edit.finish({parts:['hook.mp4',...parts],bgm:plan.bgm});edit.thumbnail('review.mp4');state.reviewSha256=fileHash(path.join(directory,'review.mp4'));state.metadata=mp4Metadata(fs.readFileSync(path.join(directory,'review.mp4')));state.approvals={};state.status='awaiting_review';atomic(stateFile,state);report(state,plan,directory);return {directory,state};}finally{fs.closeSync(descriptor);fs.unlinkSync(lock);}
}
export async function main(args=process.argv.slice(2)){
 const get=flag=>{const i=args.indexOf(flag);return i<0?undefined:args[i+1];};
 if(args.includes('--render-only')){const result=rebuildEdit(path.resolve(get('--job')||''));console.log('保存済み映像を再編集しました。API呼び出しなし: '+result.directory);return result;}
 if(get('--approve')){const directory=path.resolve(get('--job')||''),file=path.join(directory,'state.json'),state=readJson(file);if(fileHash(path.join(directory,'review.mp4'))!==state.reviewSha256)throw Error('動画が変更されています');approve(state,get('--approve'),get('--reviewer'));atomic(file,state);if(state.status==='approved')fs.copyFileSync(path.join(directory,'review.mp4'),path.join(directory,'delivery.mp4'));console.log(state.status);return;}
 if(!get('--input'))throw Error('--input 店舗制作JSON [--execute --budget-usd 上限]');const controller=new AbortController(),stop=()=>controller.abort();process.once('SIGINT',stop);try{return await produce(readJson(path.resolve(get('--input'))),{execute:args.includes('--execute'),budgetUsd:Number(get('--budget-usd')||0),signal:controller.signal});}finally{process.removeListener('SIGINT',stop);}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)main().catch(error=>{console.error(error.message);process.exitCode=1;});
