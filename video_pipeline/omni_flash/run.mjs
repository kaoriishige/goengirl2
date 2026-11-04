import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {API,VIDEO_MODEL,publicStore,validatePlan,generatePlan,generateVideo,downloadVideo,videoRequest,voicevox,wavDuration,digest,atomicJson,approve} from './core.mjs';
import {renderer} from './render.mjs';
const ROOT=path.resolve(import.meta.dirname,'../..');
const load=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
async function imageFile(source,file){
 if(!/^https?:\/\//.test(source)){fs.copyFileSync(path.resolve(source),file);return;}
 const url=new URL(source);
 if(url.protocol!=='https:'||!['goengirl.com','firebasestorage.googleapis.com'].includes(url.hostname))throw Error('画像URLはご縁ガールまたはFirebaseのHTTPSに限定してください');
 if(url.hostname==='firebasestorage.googleapis.com'&&!url.pathname.startsWith('/v0/b/goengirl-95ce6.firebasestorage.app/o/spots%2F'))throw Error('本プロジェクトの店舗画像のみ取得できます');
 const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(60000)});if(!response.ok||!response.headers.get('content-type')?.startsWith('image/'))throw Error('店舗画像を取得できません');
 const data=Buffer.from(await response.arrayBuffer());if(data.length>10*1024*1024)throw Error('写真は10MB以内です');fs.writeFileSync(file,data);
}
function snapshot(file){return digest(fs.readFileSync(file));}
async function execute(args,onLock){
 if(fs.existsSync(path.join(ROOT,'.env')))process.loadEnvFile(path.join(ROOT,'.env'));
 const get=flag=>{const i=args.indexOf(flag);return i>=0?args[i+1]:undefined;};
 if(args.includes('--approve')){
  const dir=path.resolve(get('--job')||''),file=path.join(dir,'state.json');const state=approve(load(file),get('--approve'),get('--reviewer'));
  if(snapshot(path.join(dir,'review.mp4'))!==state.reviewSha256)throw Error('確認動画が変更されています。承認を引き継げません');
  atomicJson(file,state);if(state.status==='approved'){fs.copyFileSync(path.join(dir,'review.mp4'),path.join(dir,'delivery.mp4'));console.log('両者承認済み: '+path.join(dir,'delivery.mp4'));}else console.log('残りの確認者の承認を待っています');return;
 }
 if(!get('--input'))throw Error('使い方: node video_pipeline/omni_flash/run.mjs --input 店舗JSON [--generate] [--plan 台本JSON]');
 const record=load(path.resolve(get('--input'))),store=publicStore(record);
 const registry=load(path.join(ROOT,'video_pipeline/registry/characters.json')).characters;
 const character=registry.find(c=>(c.id===(store.characterId&&store.characterId!=='auto'?store.characterId:'karino-milk')||c.name===store.characterId)&&c.status==='active');if(!character)throw Error('characterIdに公式キャラクターIDを指定してください');
 const characterPath=path.resolve(ROOT,character.images.default);if(!fs.existsSync(characterPath))throw Error('公式キャラクター画像がありません');
 const inputPlan=get('--plan')?validatePlan(load(path.resolve(get('--plan'))),store.images.length):null;
 const revision=digest(JSON.stringify({store,characterSha:snapshot(characterPath),speaker:character.voice,inputPlan,model:VIDEO_MODEL,scriptModel:process.env.GEMINI_SCRIPT_MODEL||'gemini-3.5-flash-lite',imageHashes:store.images.map(x=>/^https?:/.test(x)?x:snapshot(path.resolve(x))),pipeline:1,bgm:(record.bgmPath||process.env.BGM_FILE)?snapshot(path.resolve(record.bgmPath||process.env.BGM_FILE)):null})).slice(0,24);
 const dir=path.join(ROOT,'deliverables/omni_flash',revision);fs.mkdirSync(dir,{recursive:true});
 if(args.includes('--generate')){const lock=path.join(dir,'worker.lock');let descriptor;try{descriptor=fs.openSync(lock,'wx');}catch(_){throw Error('同じジョブを別ワーカーが実行中、または停止したロックが残っています。worker.lockを確認してください');}fs.writeFileSync(descriptor,String(process.pid));onLock(()=>{fs.closeSync(descriptor);fs.unlinkSync(lock);});}
 const stateFile=path.join(dir,'state.json');
 const state=fs.existsSync(stateFile)?load(stateFile):{revision,status:'prepared',model:VIDEO_MODEL,scenes:{},approvals:{}};
 const save=()=>atomicJson(stateFile,state);save();
 const key=process.env.GEMINI_API_KEY||process.env.GOOGLE_API_KEY;
 if(!args.includes('--generate')){atomicJson(path.join(dir,'request.json'),{model:VIDEO_MODEL,store,steps:['台本','4〜5枚選択','公式キャラ画像合成','Omni動画','生成音声除去','VOICEVOX','字幕','2秒フック','BGM','キャプション','ハッシュタグ','両者確認','修正','承認後納品'],note:'--generateでAPIを呼び出します。既定では課金しません。'});console.log('制作ジョブ準備完了（API未実行）: '+dir);return;}
 if(['awaiting_review','approved'].includes(state.status)&&fs.existsSync(path.join(dir,'review.mp4'))){console.log('既存の確認用動画を使用: '+dir);return;}
 if(!key)throw Error('GEMINI_API_KEYをサーバー環境変数に設定してください');
 const bgm=path.resolve(record.bgmPath||process.env.BGM_FILE||'');if(!fs.existsSync(bgm)||!fs.statSync(bgm).isFile())throw Error('使用権を確認したBGMファイルをbgmPathまたはBGM_FILEで指定してください');
 const font=process.env.VIDEO_FONT_FILE||'C:/Windows/Fonts/msgothic.ttc';if(!fs.existsSync(font))throw Error('VIDEO_FONT_FILEに日本語フォントを指定してください');fs.copyFileSync(font,path.join(dir,'font.ttf'));
 const render=renderer(dir);render.preflight();
 // Test the voice engine before any paid video request.
 const base=process.env.VOICEVOX_API_URL||'http://127.0.0.1:50021';const v=await fetch(new URL('/version',base),{signal:AbortSignal.timeout(5000)});if(!v.ok)throw Error('VOICEVOX Engineを起動してください');
 const planFile=path.join(dir,'plan.json');let plan;
 if(fs.existsSync(planFile))plan=validatePlan(load(planFile),store.images.length);else {plan=inputPlan||await generatePlan(store,key);atomicJson(planFile,plan);}
 const parts=[];
 for(let i=0;i<plan.scenes.length;i++){
  const scene=plan.scenes[i],id=i+1,step=state.scenes[id]||={};
  const background=path.join(dir,'photo-'+id),composite='composite-'+id+'.png',raw='raw-'+id+'.mp4',silent='silent-'+id+'.mp4',audio='voice-'+id+'.wav',finished='scene-'+id+'.mp4';
  if(!fs.existsSync(background))await imageFile(store.images[scene.imageIndex],background);
  if(!fs.existsSync(path.join(dir,composite)))render.composite(background,characterPath,composite);
  if(!fs.existsSync(path.join(dir,audio)))fs.writeFileSync(path.join(dir,audio),await voicevox(scene.narration,character.voice.speakerId,base));
  if(wavDuration(fs.readFileSync(path.join(dir,audio)))>9.8)throw Error('シーン'+id+'の音声が10秒を超えます。短い台本で新しいジョブを作ってください');
  if(!fs.existsSync(path.join(dir,raw))){
   if(['submitting','uncertain'].includes(step.status)&&!step.outputRef)throw Error('シーン'+id+'はAPI結果不明です。再課金防止のため自動再送しません');
   step.status='submitting';state.status='generating';save();
   try{const data=step.outputRef?await downloadVideo(step.outputRef,key):await generateVideo(videoRequest(fs.readFileSync(path.join(dir,composite)),fs.readFileSync(characterPath),scene.motion),key,fetch,reference=>{step.outputRef=reference;save();});fs.writeFileSync(path.join(dir,raw+'.tmp'),data);fs.renameSync(path.join(dir,raw+'.tmp'),path.join(dir,raw));step.status='generated';save();}
   catch(e){step.status=step.outputRef?'download_pending':'uncertain';state.status='needs_attention';step.error=e.message;save();throw e;}
  }
  if(!fs.existsSync(path.join(dir,silent)))render.silent(raw,silent);
  if(!fs.existsSync(path.join(dir,finished)))render.scene(silent,audio,scene.title,scene.narration,id,finished);
  parts.push(finished);step.status='composed';save();
 }
 render.hook('composite-1.png',plan.hook,'hook.mp4');
 render.final(['hook.mp4',...parts],bgm,'review.mp4');render.thumbnail('review.mp4','thumbnail.png');
 const credits='VOICEVOX:'+character.voice.styleName;
 const social=plan.caption+'\n\n'+plan.hashtags.join(' ')+'\n\n出演: '+character.name+'\n'+credits+'\nhttps://goengirl.com';
 fs.writeFileSync(path.join(dir,'caption.txt'),social);atomicJson(path.join(dir,'social.json'),{caption:plan.caption,hashtags:plan.hashtags,credits:[credits],character:character.name});
 const escape=text=>String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 fs.writeFileSync(path.join(dir,'review.html'),'<!doctype html><meta charset="utf-8"><title>動画確認</title><h1>'+escape(store.name)+'：確認用</h1><video controls style="max-height:75vh;max-width:100%" src="review.mp4"></video><pre>'+escape(social)+'</pre><p>店舗側・紹介元の承認後に本納品。未承認の自動公開は行いません。</p>');
 const hash=snapshot(path.join(dir,'review.mp4'));if(state.reviewSha256!==hash)state.approvals={};state.reviewSha256=hash;state.status=state.approvals.participant&&state.approvals.referrer?'approved':'awaiting_review';save();
 console.log('確認用パッケージ完成: '+dir+'（外部送信・公開は未実行）');
}
export async function run(args){let release;try{return await execute(args,callback=>{release=callback;});}finally{release?.();}}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)run(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});
