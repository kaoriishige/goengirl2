import {createHash} from 'node:crypto';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const REVIEW_STAGES=['script','production','video','caption','hashtags'];
export const REVIEW_LABELS={script:'台本',production:'動画制作の開始',video:'完成動画',caption:'キャプション',hashtags:'ハッシュタグ'};
export function stageHash(job,stage){
 const script=hash({model:job.record.model,name:job.record.name,photos:job.sourcePhotoIds,photoUrls:job.record.photos,features:job.record.features,bgm:job.record.bgmPath,characters:job.record.characters,scenes:job.record.scenes,hook:job.record.hook});
 if(stage==='script')return script;if(stage==='production')return hash({script,action:'paid-video-production'});
 const video=job.checkpoint?.reviewSha256;if(!video)return null;
 if(stage==='video')return hash({script,video});if(stage==='caption')return hash({video,caption:job.record.caption});if(stage==='hashtags')return hash({video,caption:job.record.caption,hashtags:job.record.hashtags});return null;
}
export function workflow(job){let previous=true;const stages=REVIEW_STAGES.map(id=>{const contentHash=stageHash(job,id),approval=job.stageApprovals?.[id],approved=!!(previous&&contentHash&&approval?.contentHash===contentHash&&(id!=='production'||Number.isFinite(approval.budgetUsd)&&approval.budgetUsd>0));const available=previous&&!!contentHash;previous=approved;return {id,label:REVIEW_LABELS[id],contentHash,approved,available,approval:approved?approval:null,rejection:job.stageRejections?.[id]||null};});return {mode:'stage-review',stages,complete:stages.every(s=>s.approved),next:stages.find(s=>!s.approved)?.id||'delivery',packageHash:hash({stages:stages.map(s=>({id:s.id,hash:s.contentHash})),budgetUsd:job.stageApprovals?.production?.budgetUsd})};}
export function requireStage(job,id){if(!workflow(job).stages.find(s=>s.id===id)?.approved)throw Object.assign(Error(REVIEW_LABELS[id]+'を確認・承認してから進めてください'),{status:409});}
export function invalidateFrom(job,id){const index=REVIEW_STAGES.indexOf(id);for(const stage of REVIEW_STAGES.slice(index)){if(job.stageApprovals)delete job.stageApprovals[stage];if(job.stageRejections)delete job.stageRejections[stage];}job.approvals={};job.deliveryReady=false;if(job.status==='approved')job.status='awaiting_review';}
export function reviewStage(job,input,reviewer){
 const state=workflow(job),stage=state.stages.find(s=>s.id===input.stage);if(!stage||!stage.available||input.contentHash!==stage.contentHash)throw Object.assign(Error('承認の順序または確認対象の版が一致しません。表示を更新してください'),{status:409});
 if(['dispatching','dispatch_unknown','running'].includes(job.status))throw Object.assign(Error('処理中の承認は変更できません'),{status:409});
 if(input.decision==='reject'){if(typeof input.note!=='string'||!input.note.trim()||input.note.length>1000)throw Error('修正理由を入力してください');invalidateFrom(job,input.stage);job.stageRejections||={};job.stageRejections[input.stage]={note:input.note.trim(),by:reviewer,at:new Date().toISOString()};}
 else{if(input.confirmed!==true)throw Error('内容を確認したチェックが必要です');if(input.stage==='production'&&(!Number.isFinite(input.budgetUsd)||input.budgetUsd<=0||input.budgetUsd>20))throw Error('動画制作の予算上限を確認してください');if(stage.approved&& (input.stage!=='production'||stage.approval.budgetUsd===input.budgetUsd))return job;if(input.stage==='production'&&job.budgetUsd&&job.budgetUsd!==input.budgetUsd)throw Object.assign(Error('開始済み制作の予算は変更できません'),{status:409});invalidateFrom(job,input.stage);job.stageApprovals||={};job.stageApprovals[input.stage]={contentHash:stage.contentHash,by:reviewer,at:new Date().toISOString(),...(input.stage==='production'?{budgetUsd:input.budgetUsd}:{})};}
 job.audit||=[];job.audit.push({action:input.decision==='reject'?'stage-rejected':'stage-approved',stage:input.stage,by:reviewer,at:new Date().toISOString(),contentHash:stage.contentHash});job.updatedAt=new Date().toISOString();return job;
}
