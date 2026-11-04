import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {createFalClient} from '@fal-ai/client';
export const PROMPT=`Animate the two original characters in the provided image.

Preserve their exact facial features, eyes, hairstyles, body proportions, outfits, scarf designs, colors, and accessories.

The female character smiles and gently waves one hand. The companion character makes a small natural nod.

Keep the original store background unchanged.

The camera must remain stationary.

Use smooth, natural, subtle motion.

Do not add any new characters, objects, text, or logos.

No dialogue, no music, no sound effects.

The video should look professional and suitable for a Japanese business promotional short.`;
export const MODELS={
 seedance:{name:'Seedance 1.5 Pro',endpoint:'fal-ai/bytedance/seedance/v1.5/pro/image-to-video',file:'seedance_1_5_pro.mp4',settings:{resolution:'720p',duration:'5',aspect_ratio:'9:16',generate_audio:false,camera_fixed:true},durations:[4,5,6,7,8,9,10,11,12]},
 wan:{name:'Wan 2.6 Flash',endpoint:'wan/v2.6/image-to-video/flash',file:'wan_2_6_flash.mp4',settings:{resolution:'720p',duration:'5',generate_audio:false,enable_prompt_expansion:false,multi_shots:false},durations:[5,10,15]},
 kling:{name:'Kling 2.5 Turbo Standard',endpoint:'fal-ai/kling-video/v2.5-turbo/standard/image-to-video',file:'kling_2_5_turbo.mp4',settings:{duration:'5'},durations:[5,10]}
};
export const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export const dateJST=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Tokyo'});
export function inputFor(key,imageUrl,schema,profile={}){
 const model=MODELS[key];if(!model)throw Error('不明なモデルです');const overrides=profile.modelSettings?.[key]||{};for(const name of Object.keys(overrides))if(!['generate_audio','camera_fixed'].includes(name))throw Error('カスタム条件では音声とカメラ設定のみ変更できます');const prompt=profile.prompt||PROMPT;if(typeof prompt!=='string'||!prompt.trim()||prompt.length>1500)throw Error('プロンプトは1〜1500文字です');const input={prompt,image_url:imageUrl,...model.settings,...overrides};
 for(const [name,value]of Object.entries(input)){const p=schema.properties[name];if(!p)throw Error('公式仕様にないパラメータ: '+name);if(p.type&&typeof value!==p.type)throw Error('入力型が不正: '+name);if(p.enum&&!p.enum.includes(value))throw Error('許可されない値: '+name);}
 for(const key of schema.required||[])if(input[key]===undefined)throw Error('必須入力が不足: '+key);return input;
}
export function schemas(){return Object.fromEntries(Object.keys(MODELS).map(key=>[key,JSON.parse(fs.readFileSync(new URL('./schemas/'+key+'.json',import.meta.url),'utf8')).input]));}
export async function verifySchemas(fetcher=fetch){const saved=schemas();for(const [key,m]of Object.entries(MODELS)){const r=await fetcher('https://fal.ai/api/openapi/queue/openapi.json?endpoint_id='+encodeURIComponent(m.endpoint),{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('公式スキーマを確認できません');const j=await r.json();const live=Object.entries(j.components?.schemas||{}).find(([name])=>/Input$/.test(name))?.[1];if(!live)throw Error('公式入力仕様がありません');inputFor(key,'https://example.invalid/input.png',live);saved[key]=live;}return saved;}
export async function livePricing(fetcher=fetch){
 const result={};for(const [key,m]of Object.entries(MODELS)){
  const source='https://fal.ai/models/'+m.endpoint;const r=await fetcher(source,{signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('公式料金を確認できません');const text=(await r.text()).replace(/<[^>]*>/g,' ').replace(/\*/g,'').replace(/\s+/g,' ');let rate,audioRate,formula;
  if(key==='seedance'){const match=text.match(/Without audio, the price is \$([0-9]+(?:\.[0-9]+)?) per million tokens/);if(match){rate=Number(match[1])*720*1280*24/1024/1e6;const audio=text.match(/video tokens with audio costs \$([0-9]+(?:\.[0-9]+)?)/);if(audio)audioRate=Number(audio[1])*720*1280*24/1024/1e6;formula='720×1280×24fps×秒数÷1024×無音USD/100万token';}}
  if(key==='wan'){const match=text.match(/request will cost \$([0-9]+(?:\.[0-9]+)?) per second for 720p/);if(match){rate=Number(match[1])/2;audioRate=Number(match[1]);formula='720p音声あり基本単価×1/2（無音。公式Inputのgenerate_audio説明）';}}
  if(key==='kling'){const match=text.match(/For 5s video your request will cost \$([0-9]+(?:\.[0-9]+)?)/);if(match){rate=Number(match[1])/5;formula='公式5秒料金÷5';}}
  if(!Number.isFinite(rate)||rate<=0)throw Error(m.name+'の料金を解析できません。推測して有料実行しません');
  result[key]={usdPerSecond:rate,audioUsdPerSecond:audioRate??null,estimatedUsd:Number((rate*5).toFixed(6)),reservedUsd:Number((rate*5*1.5).toFixed(6)),source,checkedAt:dateJST(),formula,kind:'推定料金',reserveExplanation:'公式表示の推定額に50%の予算余裕。実請求額や提供元のハード上限ではない'};
 }return result;
}
export function simulation(pricing){return Object.entries(pricing).flatMap(([key,price])=>[4,5].flatMap(scenes=>[0,.1,.2,.3].map(regeneration=>{
 const secondsPerScene=MODELS[key].durations.find(d=>d>=40/scenes);const billedSeconds=secondsPerScene*scenes;const perVideo=price.usdPerSecond*billedSeconds*(1+regeneration);
 return {model:key,scenes,requestedSeconds:40,billedSeconds,regenerationRate:regeneration,monthlyVideos:4000,monthlyStores:1000,usdPerVideo:perVideo,usdPerStore:perVideo*4,monthlyUsd:perVideo*4000,source:price.source,checkedAt:price.checkedAt,kind:'推定料金',assumptions:'再生成率は元の生成秒数に対する追加量。税・為替・音声・編集・保管・転送費を含まない'};
 })));}
export function createAdapter(key,{credentials,fetcher=fetch}={}){
 // queue.submit in SDK 1.10.1 overrides config.retry; guard its transport too.
 let submitArmed=false,submitSent=false;
 const client=createFalClient({credentials,retry:{maxRetries:0},fetch:async(url,init)=>{
  const target=new URL(typeof url==='string'?url:url.url||String(url));const method=(init?.method||'GET').toUpperCase();
  if(target.hostname==='queue.fal.run'&&method==='POST'&&!target.pathname.includes('/requests/')){
   if(!submitArmed||submitSent)return Response.json({detail:'Automatic paid retry blocked'},{status:400});submitSent=true;
  }
  return fetcher(url,{...init,signal:init?.signal||AbortSignal.timeout(60000)});
 }});
 const endpoint=MODELS[key].endpoint;
 return {upload:file=>client.storage.upload(file),async submit(input,signal){submitArmed=true;submitSent=false;try{return await client.queue.submit(endpoint,{input,abortSignal:signal});}finally{submitArmed=false;}},status:(id,signal)=>client.queue.status(endpoint,{requestId:id,logs:false,abortSignal:signal}),result:(id,signal)=>client.queue.result(endpoint,{requestId:id,abortSignal:signal}),cancel:id=>client.queue.cancel(endpoint,{requestId:id})};
}
export function checkBudget(keys,pricing,budget,reserved=0){if(!Number.isFinite(budget)||budget<=0)throw Error('--budget-usdに正の予算上限が必要です');const amount=keys.reduce((sum,key)=>sum+pricing[key].reservedUsd,0);if(reserved+amount>budget+1e-9)throw Error('推定額＋予算余裕が予算上限を超えるため実行しません');return amount;}

export function profilePricing(pricing,profile={}){const result=structuredClone(pricing);for(const [key,overrides]of Object.entries(profile.modelSettings||{})){if(!MODELS[key])throw Error('不明なプロファイルモデル');if(overrides.generate_audio===true){const price=result[key];if(!Number.isFinite(price?.audioUsdPerSecond)||price.audioUsdPerSecond<=0)throw Error('音声ありの公式料金を確認できないため実行しません');price.usdPerSecond=price.audioUsdPerSecond;price.estimatedUsd=Number((price.usdPerSecond*5).toFixed(6));price.reservedUsd=Number((price.estimatedUsd*1.5).toFixed(6));price.generateAudio=true;price.formula='公式の音声あり単価 × 5秒';}}return result;}
