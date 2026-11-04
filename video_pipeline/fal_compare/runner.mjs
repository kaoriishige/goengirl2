import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
import {MODELS,PROMPT,hash,inputFor,schemas,checkBudget,simulation,profilePricing} from './models.mjs';
import {validateImage,downloadVideo} from './media.mjs';
import {writeReport} from './report.mjs';
export const OUTPUT_ROOT=path.resolve(import.meta.dirname,'../../outputs/fal_comparison');
export function readJson(file){return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));}
export function atomic(file,value){fs.writeFileSync(file+'.tmp',JSON.stringify(value,null,2));fs.renameSync(file+'.tmp',file);}
export function prepare({imagePath,keys=Object.keys(MODELS),budget,pricing,profile={},root=OUTPUT_ROOT}){
 if(!imagePath)throw Error('--imageに合成済みの入力画像を指定してください。別の画像は生成しません');if(!keys.length||keys.some(k=>!MODELS[k]))throw Error('モデルはseedance/wan/kling/allから選んでください');
 pricing=profilePricing(pricing,profile);for(const key of keys)inputFor(key,'https://example.invalid/input.png',schemas()[key],profile);const bytes=fs.readFileSync(imagePath),metadata=validateImage(bytes);checkBudget(keys,pricing,budget);
 const id=new Date().toISOString().replace(/[:.]/g,'-')+'_'+randomUUID().slice(0,8),directory=path.join(root,id);fs.mkdirSync(directory,{recursive:true});fs.copyFileSync(imagePath,path.join(directory,'input'+metadata.extension));
 const job={version:1,id,directory,createdAt:new Date().toISOString(),mode:'dry_run',budgetUsd:budget,reservedUsd:0,input:{file:'input'+metadata.extension,sha256:hash(bytes),...metadata},prompt:profile.prompt||PROMPT,profileName:profile.name||null,modelSettings:profile.modelSettings||{},pricing,models:keys.map(key=>({key,name:MODELS[key].name,endpoint:MODELS[key].endpoint,status:'dry_run',parameters:inputFor(key,'[fal upload after explicit execution]',schemas()[key],profile),estimatedUsd:pricing[key].estimatedUsd,reservedUsd:pricing[key].reservedUsd,actualChargeUsd:null,qualityScores:null})),simulation:simulation(pricing)};
 saveJob(job);return job;
}
export function saveJob(job){atomic(path.join(job.directory,'state.json'),job);writeReport(job);}
export function safeError(error,key=''){let message=String(error.message||error);if(key)message=message.split(key).join('[REDACTED]');return {name:error.name||'Error',status:error.status||null,message:message.replace(/https?:\/\/[^\s"<>]+/g,'[URL]').slice(0,600)};}
export async function execute(job,{execute=false,adapters,signal,fetcher=fetch,liveSchemas,pricing,newAttempt=false,pollMs=2000,maxWaitMs=30*60*1000,onProgress=()=>{},secret=''}={}){
 if(execute!==true)throw Error('明示的な--executeがないためAPIを呼びません');if(!liveSchemas||!pricing)throw Error('実行直前の公式料金・入力仕様の確認が必要です');
 pricing=profilePricing(pricing,job);const fingerprintFor=row=>hash(job.input.sha256+row.endpoint+JSON.stringify({...MODELS[row.key].settings,...job.modelSettings?.[row.key]})+(job.prompt||PROMPT));
 const root=path.dirname(job.directory),lock=path.join(root,'generation.lock');let fd;try{fd=fs.openSync(lock,'wx');fs.writeFileSync(fd,JSON.stringify({pid:process.pid,runId:job.id,at:new Date().toISOString()}));}catch(_){throw Error('別の生成処理または停止済みロックがあります。generation.lockを確認してください');}
 const ledgerFile=path.join(root,'ledger.json'),ledger=fs.existsSync(ledgerFile)?readJson(ledgerFile):{};
 let active;
 const stopped=()=>signal?.aborted||fs.existsSync(path.join(job.directory,'STOP'));
 const persist=()=>{saveJob(job);atomic(ledgerFile,ledger);};
 try{
  const selected=job.models.filter(row=>!['completed','reused'].includes(row.status));
  const fresh=selected.filter(row=>!ledger[fingerprintFor(row)]||newAttempt);
  checkBudget(fresh.map(r=>r.key),pricing,job.budgetUsd,job.reservedUsd);job.pricing=pricing;job.simulation=simulation(pricing);job.mode='live';
  if(stopped())throw Error('停止が指定されています。STOPを確認してください');
  // Upload once, only after execution approval and budget/schema checks.
  if(!job.uploadVerified){const first=adapters[job.models[0].key];const bytes=fs.readFileSync(path.join(job.directory,job.input.file));if(hash(bytes)!==job.input.sha256)throw Error('入力画像が変更されています');
   const file=new File([bytes],job.input.file,{type:job.input.type});if(!job.uploadUrl)job.uploadUrl=await first.upload(file);const url=new URL(job.uploadUrl);if(url.protocol!=='https:'||!(url.hostname.endsWith('.fal.media')||url.hostname.endsWith('.fal.ai')))throw Error('アップロードURLを確認できません');
   const verified=await fetcher(url,{method:'HEAD',signal:signal||AbortSignal.timeout(20000)});if(!verified.ok)throw Error('fal画像アップロードの取得確認に失敗しました');job.uploadVerified=true;persist();
  }
  for(const row of selected){
   if(stopped())break;
   const key=row.key,adapter=adapters[key],fingerprint=fingerprintFor(row);row.fingerprint=fingerprint;
   const prior=ledger[fingerprint];
   if(['submitting','uncertain'].includes(row.status)&&!row.requestId&&!newAttempt){row.status='uncertain';row.error={message:'送信結果が不明です。台帳への記録前に停止した可能性があるため再送しません'};persist();continue;}
   if(prior&&!newAttempt&&prior.runId!==job.id&&prior.status==='completed'){
    const previousDirectory=path.join(root,prior.runId),previous=readJson(path.join(previousDirectory,'state.json')).models.find(r=>r.key===key&&r.status==='completed');
    if(previous?.video&&fs.existsSync(path.join(previousDirectory,MODELS[key].file))){fs.copyFileSync(path.join(previousDirectory,MODELS[key].file),path.join(job.directory,MODELS[key].file));Object.assign(row,{status:'reused',video:MODELS[key].file,metadata:previous.metadata,generationSeconds:previous.generationSeconds,requestId:previous.requestId,reusedFrom:prior.runId,qualityScores:null});persist();continue;}
   }
   if(prior&&!newAttempt&&prior.runId!==job.id){row.status='duplicate_blocked';row.error={message:'同じ画像・モデル・条件の過去リクエストがあります。自動再生成しません。',previousRunId:prior.runId};persist();continue;}
   if(prior&&!newAttempt&&prior.runId===job.id&&!row.requestId){row.status='uncertain';row.error={message:'前回送信の結果が不明なため再課金せず停止します'};persist();continue;}
   if(['failed','cancel_requested','uncertain'].includes(row.status)&&!newAttempt&&!row.requestId)continue;
   const input=inputFor(key,job.uploadUrl,liveSchemas[key],job);row.parameters={...input,image_url:'[shared uploaded image]'};row.estimatedUsd=pricing[key].estimatedUsd;row.reservedUsd=pricing[key].reservedUsd;
   active={row,adapter};
   try{
    if(!row.requestId||newAttempt){
     if(job.reservedUsd+row.reservedUsd>job.budgetUsd+1e-9)throw Error('残予算が不足しています');
     job.reservedUsd=Number((job.reservedUsd+row.reservedUsd).toFixed(6));delete row.requestId;delete row.error;row.startedAt=new Date().toISOString();row.status='submitting';row.attempts=(row.attempts||0)+1;
     ledger[fingerprint]={runId:job.id,status:'submitting',reservedUsd:row.reservedUsd};persist();
     const submitted=await adapter.submit(input,signal);if(!submitted.request_id)throw Error('fal request_idが返らず結果不明です');row.requestId=submitted.request_id;ledger[fingerprint].requestId=row.requestId;row.status='queued';persist();
    }
    const started=Date.parse(row.startedAt);
    while(true){
     if(stopped())throw Object.assign(new Error('ユーザーによる停止'),{name:'AbortError'});
     if(Date.now()-started>maxWaitMs)throw Object.assign(new Error('生成待ち時間が上限に達しました'),{name:'AbortError'});
     const status=await adapter.status(row.requestId,signal);row.queueStatus=status.status;row.elapsedSeconds=(Date.now()-started)/1000;onProgress({model:key,status:status.status,elapsedSeconds:row.elapsedSeconds,queuePosition:status.queue_position});persist();
     if(status.status==='COMPLETED')break;if(!['IN_QUEUE','IN_PROGRESS'].includes(status.status))throw Error('予期しないキュー状態: '+status.status);
     await pause(pollMs,undefined,{signal});
    }
    row.generationSeconds=(Date.now()-started)/1000;row.status='downloading';persist();
    const result=await adapter.result(row.requestId,signal);const url=result.data?.video?.url;if(!url)throw Error('falから動画URLが返りませんでした');row.outputUrl=url;persist();
    row.metadata=await downloadVideo(url,path.join(job.directory,MODELS[key].file),{fetcher,signal});row.video=MODELS[key].file;row.status='completed';row.finishedAt=new Date().toISOString();
    row.warnings=[];if(!row.metadata.portrait9x16)row.warnings.push('出力9:16を要確認');if(!row.metadata.atLeast720p)row.warnings.push('出力720p以上を要確認');if(Math.abs((row.metadata.durationSeconds||0)-5)>.3)row.warnings.push('5秒の出力尺を要確認');if(row.metadata.audioTracks>0&&row.parameters.generate_audio!==true)row.warnings.push('音声トラックあり（この比較では加工せず記録）');
    ledger[fingerprint]={...ledger[fingerprint],status:'completed',video:row.video};persist();
   }catch(error){
    row.error=safeError(error,secret);if(stopped()||error.name==='AbortError'){
     row.status='cancel_requested';if(row.requestId){try{await adapter.cancel(row.requestId);row.cancellation='provider_request_accepted_billing_unconfirmed';}catch(_){row.cancellation='unconfirmed';}}else row.cancellation='no_request_id_billing_unconfirmed';
    }else row.status=row.requestId?'failed':'uncertain';
    ledger[fingerprint]={...ledger[fingerprint],status:row.status};persist();if(stopped()||error.name==='AbortError')break;
   }finally{active=null;}
  }
  return job;
 }catch(error){job.error=safeError(error,secret);saveJob(job);throw error;}
 finally{fs.closeSync(fd);fs.unlinkSync(lock);}
}
