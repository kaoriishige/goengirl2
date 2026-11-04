import {planProduction} from '../plan.mjs';
import {makeRecord} from './sources.mjs';
import {sha,update,reserveBudget} from './store.mjs';
export function automaticRecord(source,{mode='40s'}={}){
 const count=mode==='40s'?4:1;
 if(!source.consented)throw Error('画像・URLの利用許諾が未確認です');
 if(source.photos.length<count)throw Error('40秒の自動制作には店舗写真が4枚必要です');
 if(mode==='40s'&&source.features.length<2)throw Error('40秒の自動制作には紹介できる特徴が2項目必要です');
 const input={mode,spotId:source.id,photoIds:source.photos.slice(0,count).map(p=>p.id),characterIds:['karino-milk'],hook:source.name+'をご案内',caption:source.name+'をご紹介。'+source.features.slice(0,2).join('。')};
 const record=makeRecord(source,input);const fingerprint=sha(JSON.stringify({source:source.id,record,template:'minimax-autopilot-v1'}));record.edition='auto-'+fingerprint.slice(0,16);return {record,photoIds:input.photoIds,id:sha('minimax-autopilot-v1:'+fingerprint).slice(0,24),plan:planProduction(record)};
}
export async function runAutomaticCycle({store,sources,dispatch,pricing,enabled=false,paidEnabled=false,monthlyCap=0,jobBudgetUsd=3,mode='40s',maxJobs=1,dryRun=true,now=new Date()}={}){
 if(!dryRun)return {status:'stopped',reason:'工程ごとの承認モードです。台本と動画制作開始の承認を管理画面で行ってください',dispatched:0,items:[]};
 if(!Number.isInteger(maxJobs)||maxJobs<1||maxJobs>3)throw Error('1回の自動制作上限は1〜3件です');
 if(!['5s','40s'].includes(mode))throw Error('自動制作尺が不正です');
 if(!dryRun&&(!enabled||!paidEnabled||!Number.isFinite(monthlyCap)||monthlyCap<=0))return {status:'stopped',reason:'自動制作と有料生成の有効化・月間予算設定が必要です',dispatched:0,items:[]};
 if(!dryRun&&(!Number.isFinite(jobBudgetUsd)||jobBudgetUsd<=0||jobBudgetUsd>20))throw Error('1本の予算が不正です');
 const result={status:dryRun?'preview_only':'processed',automaticEnabled:false,workflowMode:'stage-review',paidEnabled,dispatched:0,attempted:0,items:[]};const candidates=await sources.list(),known=new Map((await store.list()).filter(x=>x?.data?.record).map(x=>[x.data.id,x.data]));let price;
 for(const candidate of candidates){
  let item={storeId:candidate.id,name:candidate.name};
  try{
   const source=candidate;const built=automaticRecord(source,{mode});const old=known.get(built.id);item={...item,id:built.id,model:'MiniMax H3 Max Turbo',resolution:'768p',sceneSeconds:built.plan.totalSceneSeconds};
   if(old){result.items.push({...item,status:'existing',jobStatus:old.status});continue;}
   price||=(await pricing('minimax')).minimax;const estimatedUsd=Number((price.usdPerSecond*built.plan.totalSceneSeconds).toFixed(6)),quoteReservedUsd=Number((estimatedUsd*1.5).toFixed(6));item={...item,estimatedUsd,quoteReservedUsd};
   if(dryRun){result.items.push({...item,status:'ready',caption:built.record.caption,hashtags:built.plan.hashtags});continue;}
   if(result.attempted>=maxJobs){result.items.push({...item,status:'next_cycle'});continue;}
   if(jobBudgetUsd+1e-9<quoteReservedUsd){result.items.push({...item,status:'held',reason:'1本の予算が見積料金＋余裕額を下回ります'});continue;}
   const checked=automaticRecord(await sources.get(source.id),{mode});if(checked.id!==built.id){result.items.push({...item,status:'held',reason:'店舗の素材・許諾が変わりました'});continue;}
   const createdAt=now.toISOString(),job={id:built.id,record:built.record,storeId:source.id,sourcePhotoIds:built.photoIds,status:'draft',createdAt,updatedAt:createdAt,createdBy:'automatic-production',intentHash:sha(JSON.stringify(built.record)),estimatedUsd,quoteReservedUsd,budgetUsd:jobBudgetUsd,approvals:{},audit:[],automatic:true};
   try{await store.put(built.id,job);}catch(error){if(error.status===409){result.items.push({...item,status:'existing'});continue;}throw error;}
   try{
    await reserveBudget(store,built.id,now.toLocaleDateString('sv-SE',{timeZone:'Asia/Tokyo'}).slice(0,7),jobBudgetUsd,monthlyCap);
    const latest=automaticRecord(await sources.get(source.id),{mode});if(latest.id!==built.id)throw Error('店舗の素材・許諾が変わりました');
    await update(store,built.id,current=>{if(current.status!=='draft')throw Error('既に別処理で起動されています');current.status='dispatching';current.action='generate';return current;});
    result.attempted++;let operation;try{operation=await dispatch(built.id,'generate');}catch(error){await update(store,built.id,current=>{if(current.status==='dispatching')current.status='dispatch_unknown';current.error='起動結果を確認できないため自動再送せず停止しました';return current;});result.items.push({...item,status:'dispatch_unknown'});continue;}
    await update(store,built.id,current=>{current.operation=operation;return current;});result.dispatched++;result.items.push({...item,status:'dispatched'});
   }catch(error){await update(store,built.id,current=>{if(current.status==='draft'){current.status='needs_attention';current.error=String(error.message).slice(0,300);}return current;});result.items.push({...item,status:'held',reason:String(error.message).slice(0,300)});}
  }catch(error){result.items.push({...item,status:'held',reason:String(error.message).slice(0,300)});}
 }
 return result;
}
