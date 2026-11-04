import {manualSources,createManualSource,addManualPhoto} from './manual.mjs';
import {workflow,requireStage,reviewStage,invalidateFrom} from './review.mjs';
import {generateOpenaiScript} from '../script_openai.mjs';
import {runAutomaticCycle} from './autopilot.mjs';
import {randomBytes,createHmac,timingSafeEqual} from 'node:crypto';
import {verifyAdminToken} from '../../../netlify/edge-functions/admin-access.mjs';
import {planProduction} from '../plan.mjs';
import {sha,update,reserveBudget,mediaAllowed} from './store.mjs';
const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
function tokenOf(request){const auth=request.headers.get('authorization');if(auth?.startsWith('Bearer '))return auth.slice(7);return (request.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Secure-goen_admin='))?.slice('__Secure-goen_admin='.length);}
function view(job){const state=job.checkpoint;return {id:job.id,storeId:job.storeId,photoIds:job.sourcePhotoIds,name:job.record.name,status:job.status,cancelRequested:!!job.cancelRequested,createdAt:job.createdAt,updatedAt:job.updatedAt,error:job.error||state?.error?.message||null,estimatedUsd:job.estimatedUsd,quoteReservedUsd:job.quoteReservedUsd,budgetUsd:job.budgetUsd||null,reviewSha256:state?.reviewSha256||null,deliveryReady:!!job.deliveryReady&&workflow(job).complete,workflow:workflow(job),approvals:job.approvals||{},partnerLink:job.partnerLink||null,record:{...job.record,photos:undefined},scenes:Object.entries(state?.scenes||{}).map(([index,s])=>({index:Number(index),status:s.status,narrationSeconds:s.narrationSeconds})),previewReady:!!state?.reviewSha256,composites:(state?.plan?.scenes||[]).map(s=>s.index)};}
export function createControl({store,sources,dispatch,pricing,paidEnabled=false,monthlyCap=0,automationEnabled=false,scriptEnabled=false,scriptGenerator=generateOpenaiScript,csrfKey,verify=verifyAdminToken,origins=['https://goengirl.com','http://localhost:9322','http://localhost:9326']}={}){
 sources=manualSources(store,sources);
 if(!csrfKey&&store.bucket!=='local')throw Error('本番には共有PRODUCTION_CSRF_KEYが必要です');const secret=csrfKey||randomBytes(32).toString('hex'),requests=new Map(),allowedOrigins=new Set(origins);
 const sign=(token,nonce)=>createHmac('sha256',secret).update(sha(token)+':'+nonce).digest('hex');
 const csrf=token=>{const nonce=Date.now().toString(36)+'_'+randomBytes(12).toString('hex');return nonce+'.'+sign(token,nonce);};
 const checkCsrf=(token,value)=>{if(typeof value!=='string')return false;const [nonce,signature]=value.split('.'),when=parseInt(nonce?.split('_')[0],36);if(!Number.isFinite(when)||when>Date.now()+30000||Date.now()-when>15*60*1000||!signature||signature.length!==64)return false;return timingSafeEqual(Buffer.from(sign(token,nonce)),Buffer.from(signature));};
 return async request=>{
  const url=new URL(request.url),pathname=url.pathname.replace(/^\/admin\/production-api/,'');if(pathname==='/healthz')return json({ok:true});
  let claims,token;try{token=tokenOf(request);claims=await verify(token);}catch(_){return json({error:'管理者のGoogleログインが必要です'},401);}
  const now=Date.now(),recent=(requests.get(claims.sub)||[]).filter(t=>now-t<60000);if(recent.length>=120)return json({error:'しばらく待って操作してください'},429);recent.push(now);requests.set(claims.sub,recent);
  let input;try{
   if(!['GET','HEAD'].includes(request.method)){
    if(!allowedOrigins.has(request.headers.get('origin'))||!checkCsrf(token,request.headers.get('x-csrf-token')))return json({error:'リクエストの送信元・CSRFを確認できません'},403);
    if(request.method!=='POST')return json({error:'Method not allowed'},405);if(!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'JSONが必要です'},415);
    const body=await request.text();if(body.length>(/^\/manual-sources\/[a-f0-9]{24}\/photos$/.test(pathname)?768000:65536))return json({error:'入力が大きすぎます'},413);try{input=JSON.parse(body);}catch(_){return json({error:'JSONが不正です'},400);}
   }
   if(pathname==='/session'&&request.method==='GET'){const p=(await pricing('minimax')).minimax;return json({email:claims.email,csrf:csrf(token),paidEnabled,monthlyCap,model:'MiniMax H3 Max Turbo',resolution:'768p',scriptEnabled,scriptKeyName:'OPENAI_API_KEY',manualInputEnabled:true,workflowMode:'stage-review',automaticPaidEnabled:false,price5s:p.estimatedUsd,price40s:p.usdPerSecond*40,checkedAt:p.checkedAt});}
   if(pathname==='/automation/preview'&&request.method==='GET')return json(await runAutomaticCycle({store,sources:{list:()=>sources.list(token),get:id=>sources.get(id,token)},pricing,enabled:automationEnabled,paidEnabled,monthlyCap,dryRun:true}));
   if(pathname==='/manual-sources'&&request.method==='POST')return json({source:await createManualSource(store,input,claims.sub)},201);
   const manual=pathname.match(/^\/manual-sources\/([a-f0-9]{24})\/(photos|media\/(manual-photo-[a-f0-9]{20}\.jpg))$/);
   if(manual){const [,id,operation,name]=manual;if(operation==='photos'&&request.method==='POST')return json({source:await addManualPhoto(store,id,input)});if(name&&['GET','HEAD'].includes(request.method)){const source=await sources.get('manual-'+id,token);if(!source.photos.some(p=>p.url==='goen-manual://'+id+'/'+name))return json({error:'Not found'},404);const r=await store.download(id,name);if(!r.ok)return new Response(null,{status:r.status});return new Response(request.method==='HEAD'?null:r.body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});}return json({error:'Method not allowed'},405);}
   if(pathname==='/source-links'&&request.method==='GET')return json({links:(await store.list()).filter(x=>x.data?.kind==='source_link').map(x=>x.data)});
   if(pathname==='/source-links'&&request.method==='POST'){
    if(input.confirmed!==true||!['companyId','requestId'].every(k=>/^[A-Za-z0-9_-]{1,160}$/.test(input[k]||''))||typeof input.companyName!=='string'||input.companyName.length>160||typeof input.requestWish!=='string'||input.requestWish.length>1500)throw Error('企業・店舗ID、依頼ID、登録データの照合確認が必要です');
    const source=await sources.get(input.spotId,token),id=sha('source-link:'+input.companyId+':'+input.requestId).slice(0,24);if(!source.consented)throw Error('店舗の許諾を確認してください');const snapshot={companyId:input.companyId,companyName:input.companyName,requestId:input.requestId,requestWish:input.requestWish,spotId:source.id,localImageCount:Number(input.localImageCount||0)};if(!Number.isInteger(snapshot.localImageCount)||snapshot.localImageCount<0||snapshot.localImageCount>30)throw Error('写真数が不正です');
    const linked=await update(store,id,old=>({kind:'source_link',id,...snapshot,sourceName:source.name,confirmedBy:claims.sub,confirmedAt:new Date().toISOString(),provenance:'administrator-confirmed local partner request',previousHash:old?sha(JSON.stringify(old)):null}));return json({link:linked.data});
   }
   if(pathname==='/scripts'&&request.method==='POST'){let source=await sources.get(input.spotId,token);if(input.sourceLinkId){if(!/^[a-f0-9]{24}$/.test(input.sourceLinkId))throw Error('照合IDが不正です');const link=(await store.get(input.sourceLinkId))?.data;if(link?.kind!=='source_link'||link.spotId!==source.id)throw Error('依頼照合が一致しません');source={...source,videoWish:[source.videoWish,link.requestWish].filter(Boolean).join(' / ') };}return json(await scriptGenerator(source,{photoIds:input.photoIds,characterIds:input.characterIds,enabled:scriptEnabled}));}
   if(pathname==='/stores'&&request.method==='GET')return json({stores:await sources.list(token)});
   if(pathname==='/jobs'&&request.method==='GET')return json({jobs:(await store.list()).filter(x=>x.data?.record).map(x=>view(x.data)).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))});
   if(pathname==='/jobs'&&request.method==='POST'){
    if(!/^[A-Za-z0-9_-]{16,80}$/.test(input.intentId||''))throw Error('操作IDが不正です');const id=sha(claims.sub+':'+input.intentId).slice(0,24),intentHash=sha(JSON.stringify(input));const old=await store.get(id);if(old){if(old.data.intentHash!==intentHash)return json({error:'同じ操作IDで別の入力が送られました'},409);return json({job:view(old.data)});}
    const source=await sources.get(input.spotId,token);let link=null;
    if(input.sourceLinkId){if(!/^[a-f0-9]{24}$/.test(input.sourceLinkId))throw Error('照合IDが不正です');link=(await store.get(input.sourceLinkId))?.data;if(link?.kind!=='source_link'||link.spotId!==source.id)throw Error('店舗依頼と登録店舗の照合が一致しません');}
    const record=makeRecordChecked(source,input),plan=planProduction(record),p=(await pricing(plan.model))[plan.model];
    const job={id,intentHash,record,partnerLink:link?{id:link.id,companyId:link.companyId,companyName:link.companyName,requestId:link.requestId,requestWish:link.requestWish}:null,storeId:source.id,sourcePhotoIds:input.photoIds,status:'draft',createdAt:new Date().toISOString(),createdBy:claims.sub,estimatedUsd:p.usdPerSecond*plan.totalSceneSeconds,quoteReservedUsd:p.usdPerSecond*plan.totalSceneSeconds*1.5,approvals:{},audit:[]};
    try{await store.put(id,job);}catch(e){if(e.status!==409)throw e;const current=await store.get(id);if(current.data.intentHash!==intentHash)throw e;return json({job:view(current.data)});}return json({job:view(job)},201);
   }
   const match=pathname.match(/^\/jobs\/([a-f0-9]{24})(?:\/(prepare|generate|cancel|approve|stage-review|social|media\/([^/]+)))?$/);if(!match)return json({error:'Not found'},404);const [,id,action,name]=match;let entry=await store.get(id);if(!entry)return json({error:'制作ジョブがありません'},404);
   if(!action&&request.method==='GET')return json({job:view(entry.data)});
   if(action?.startsWith('media/')&&['GET','HEAD'].includes(request.method)){
    if(!mediaAllowed(name))return json({error:'Not found'},404);if(name==='delivery.mp4'&&(!entry.data.deliveryReady||!workflow(entry.data).complete))return json({error:'承認後に本納品できます'},403);
    if(['caption.txt','social.json','review-message.txt'].includes(name)){const job=entry.data,credits=[...new Set(Object.values(job.checkpoint?.scenes||{}).flatMap(s=>s.lines||[]).map(l=>l.credit).filter(Boolean))],social={caption:job.record.caption,hashtags:job.record.hashtags,credits,packageHash:workflow(job).packageHash,stagesApproved:workflow(job).complete};const body=name==='review-message.txt'?job.record.name+' ご担当者様\n添付の確認用動画と投稿文をご確認ください。修正希望または承認をご連絡ください。\n店舗側・紹介元の両者に、この版の確認用動画を添付して手動で送付してください。\n\n'+social.caption+'\n'+social.hashtags.join(' '):name==='social.json'?JSON.stringify(social):social.caption+'\n\n'+social.hashtags.join(' ')+'\n\n'+credits.join('\n');return new Response(request.method==='HEAD'?null:body,{headers:{'Content-Type':name==='social.json'?'application/json; charset=utf-8':'text/plain; charset=utf-8','Cache-Control':'private, no-store'}});}
    const response=await store.download(id,name,request.headers.get('range'));if(!response.ok)return new Response(null,{status:response.status});const headers=new Headers({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','Content-Type':name.endsWith('.mp4')?'video/mp4':name.endsWith('.png')?'image/png':name.endsWith('.json')?'application/json':'text/plain; charset=utf-8'});for(const key of ['content-length','content-range'])if(response.headers.get(key))headers.set(key,response.headers.get(key));return new Response(request.method==='HEAD'?null:response.body,{status:response.status,headers});
   }
   if(request.method!=='POST')return json({error:'Method not allowed'},405);
   if(action==='stage-review'){const updated=await update(store,id,job=>reviewStage(job,input,claims.sub));return json({job:view(updated.data)});}
   if(action==='social'){
    if(typeof input.caption!=='string'||!input.caption.trim()||input.caption.length>2000||!Array.isArray(input.hashtags)||!input.hashtags.length||input.hashtags.length>20||input.hashtags.some(x=>typeof x!=='string'||!/^#[^\s#]{1,60}$/.test(x)))throw Error('キャプションとハッシュタグを確認してください');
    const updated=await update(store,id,job=>{requireStage(job,'video');if(input.packageHash!==workflow(job).packageHash)throw Object.assign(Error('編集対象の版が変わりました'),{status:409});if(input.caption!==job.record.caption){invalidateFrom(job,'caption');job.record.caption=input.caption;}if(JSON.stringify(input.hashtags)!==JSON.stringify(job.record.hashtags)){invalidateFrom(job,'hashtags');job.record.hashtags=input.hashtags;}job.audit||=[];job.audit.push({action:'social-edited',by:claims.sub,at:new Date().toISOString()});return job;});
    return json({job:view(updated.data)});
   }
   if(action==='cancel'){await update(store,id,job=>{if(['awaiting_review','approved'].includes(job.status))throw Object.assign(Error('完成済みの動画です'),{status:409});job.cancelRequested=true;return job;});return json({ok:true});}
   if(action==='approve'){
    if(!['participant','referrer'].includes(input.role)||typeof input.reviewer!=='string'||!input.reviewer.trim()||input.reviewer.length>80||input.received!==true)throw Error('確認者名と承認受領の確認が必要です');
    const updated=await update(store,id,job=>{if(!workflow(job).complete||input.packageHash!==workflow(job).packageHash)throw Object.assign(Error('全工程の承認と現在の納品版の確認が必要です'),{status:409});if(!['awaiting_review','approved'].includes(job.status)||job.checkpoint?.reviewSha256!==input.reviewSha256)throw Object.assign(Error('現在の確認動画と承認対象が一致しません'),{status:409});job.approvals[input.role]={reviewer:input.reviewer.trim(),receivedAt:new Date().toISOString(),recordedBy:claims.sub,reviewSha256:input.reviewSha256,packageHash:input.packageHash};if(job.approvals.participant?.packageHash===workflow(job).packageHash&&job.approvals.referrer?.packageHash===workflow(job).packageHash)job.status='approved';return job;});
    if(updated.data.status==='approved'&&!updated.data.deliveryReady){const response=await store.download(id,'review.mp4');if(!response.ok)throw Error('確認動画の取得に失敗しました');const bytes=Buffer.from(await response.arrayBuffer());if(sha(bytes)!==updated.data.checkpoint.reviewSha256)throw Error('動画の内容が変更されています');await store.upload(id,'delivery.mp4',bytes);await update(store,id,job=>{if(job.checkpoint.reviewSha256!==input.reviewSha256||workflow(job).packageHash!==input.packageHash||!workflow(job).complete)throw Error('納品内容が更新されています');job.deliveryReady=true;return job;});}
    return json({job:view((await store.get(id)).data)});
   }
   if(!['prepare','generate'].includes(action))return json({error:'Not found'},404);
   const source=await sources.get(entry.data.storeId,token);if(!source.consented||entry.data.sourcePhotoIds.some(id=>!source.photos.some(p=>p.id===id)))return json({error:'店舗の許諾・写真が変更されています。制作データを作り直してください'},409);
   if(['awaiting_review','approved'].includes(entry.data.status)||(action==='prepare'&&entry.data.status==='prepared'))return json({job:view(entry.data)});
   if(!['draft','prepared','needs_attention'].includes(entry.data.status))return json({error:'処理中、または起動結果の確認が必要です'},409);
   requireStage(entry.data,'script');
   if(action==='generate'){
    requireStage(entry.data,'production');if(input.budgetUsd!==entry.data.stageApprovals.production.budgetUsd)return json({error:'承認済み予算と制作開始の予算が一致しません'},409);
    if(!paidEnabled||monthlyCap<=0)return json({error:'有料生成はサーバー設定で停止中です'},409);const budget=Number(input.budgetUsd);if(input.confirmPaid!==true||!Number.isFinite(budget)||budget<=0||budget>20)throw Error('予算（0〜20 USD）と有料実行の指定が必要です');
    if(entry.data.budgetUsd&&budget!==entry.data.budgetUsd)throw Error('同じジョブの予算は変更できません');const plan=planProduction(entry.data.record),current=(await pricing(plan.model))[plan.model];if(budget+1e-9<current.usdPerSecond*plan.totalSceneSeconds*1.5)throw Error('推定料金と予算余裕が上限を超えています');await reserveBudget(store,id,new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Tokyo'}).slice(0,7),budget,monthlyCap);entry.data.budgetUsd=budget;
   }
   const dispatching={...entry.data,status:'dispatching',action,cancelRequested:false,updatedAt:new Date().toISOString()};await store.put(id,dispatching,entry.version);
   try{const operation=await dispatch(id,action);await update(store,id,job=>{job.operation=operation;return job;});}catch(_){await update(store,id,job=>{if(job.status==='dispatching')job.status='dispatch_unknown';return job;});return json({error:'起動結果を確認できません。重複起動を防ぐため自動再送しません'},503);}
   return json({job:view((await store.get(id)).data)},202);
  }catch(error){return json({error:String(error.message||'処理に失敗しました').slice(0,400)},error.status||400);}
 };
}
import {makeRecord as makeRecordChecked} from './sources.mjs';
