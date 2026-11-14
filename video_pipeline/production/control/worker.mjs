import {requireStage} from './review.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {produce} from '../pipeline.mjs';
import {ROOT,atomic} from '../plan.mjs';
import {fileAllowed,sha,update} from './store.mjs';
export async function runJob(store,id,{action='prepare',producer=produce}={}){
 const owner=randomUUID(),controller=new AbortController();
 const lease=await update(store,id,job=>{if(!job)throw Error('制作ジョブがありません');requireStage(job,'script');if(action==='generate'){requireStage(job,'production');if(job.budgetUsd!==job.stageApprovals.production.budgetUsd)throw Error('承認済みの制作予算と一致しません');}if(job.lease?.until>Date.now())throw Object.assign(Error('既にワーカーが処理しています'),{status:409});if(['approved','awaiting_review'].includes(job.status))return job;job.lease={owner,until:Date.now()+10*60*1000};job.status='running';return job;});
 let job=lease.data;if(job.lease?.owner!==owner)return job;
 const output=path.resolve(process.env.PRODUCTION_OUTPUT_DIR||path.join(ROOT,'deliverables/production'));
 let chain=Promise.resolve(),lastSaved=new Map();
 const serialize=operation=>{const next=chain.catch(()=>{}).then(operation);chain=next;return next;};
 try{
  if(job.checkpoint?.revision){const dir=path.join(output,job.checkpoint.revision);fs.mkdirSync(dir,{recursive:true});for(const name of await store.files(id)){if(!fileAllowed(name))continue;const r=await store.download(id,name);if(!r.ok)throw Error('保存素材の復元に失敗しました');const bytes=Buffer.from(await r.arrayBuffer());if((job.fileHashes?.[name]||r.headers.get('x-goog-meta-sha256'))&&sha(bytes)!==(job.fileHashes?.[name]||r.headers.get('x-goog-meta-sha256')))throw Error('保存素材のハッシュ不一致');fs.writeFileSync(path.join(dir,name),bytes);}}
  for(const character of job.record.characters.filter(item=>/^custom-[a-f0-9]{24}$/.test(item.id))){
   const response=await store.download(character.id.slice(7),'character.png');
   if(!response.ok)throw Error('キャラクター画像を取得できません');
   const bytes=Buffer.from(await response.arrayBuffer());
   if(sha(bytes)!==character.hash)throw Error('キャラクター画像の内容が一致しません');
   const folder=path.join(tmpdir(),'goen-production-characters');
   fs.mkdirSync(folder,{recursive:true});
   fs.writeFileSync(path.join(folder,character.hash+'.png'),bytes);
  }
  const result=await producer(job.record,{photoReader:async reference=>{if(!job.record.photos.includes(reference))throw Error('制作対象外の写真です');const match=reference.match(/^goen-manual:\/\/([a-f0-9]{24})\/(manual-photo-([a-f0-9]{20})\.jpg)$/);if(!match||job.storeId!=='manual-'+match[1])throw Error('手動写真の保存元が一致しません');const r=await store.download(match[1],match[2]);if(!r.ok)throw Error('手動写真を取得できません');const bytes=Buffer.from(await r.arrayBuffer());if(sha(bytes).slice(0,20)!==match[3])throw Error('手動写真の内容が変更されています');return bytes;},frozenPlan:job.checkpoint?.plan,execute:action==='generate',budgetUsd:job.budgetUsd,signal:controller.signal,onProgress:()=>{},onCheckpoint:({state,directory})=>serialize(async()=>{
   const hashes={};const current=await store.get(id);if(current?.data.cancelRequested)controller.abort();if(current?.data.lease?.owner!==owner)throw Error('制作ロックが別のワーカーへ移りました');
   for(const name of fs.readdirSync(directory).filter(fileAllowed)){
    const file=path.join(directory,name),stat=fs.statSync(file),stamp=stat.mtimeMs+':'+stat.size;if(lastSaved.get(name)===stamp)continue;
    const bytes=fs.readFileSync(file);await store.upload(id,name,bytes);hashes[name]=sha(bytes);lastSaved.set(name,stamp);
   }
   await update(store,id,latest=>{if(latest.lease?.owner!==owner)throw Error('制作ロックが失効しました');latest.fileHashes={...latest.fileHashes,...hashes};latest.checkpoint=structuredClone(state);latest.lease.until=Date.now()+10*60*1000;latest.updatedAt=new Date().toISOString();return latest;});
  })});
  await chain;await update(store,id,current=>{if(current.lease?.owner!==owner)throw Error('制作ロックが失効しました');current.status=result.state.status;current.checkpoint=result.state;current.lease=null;current.updatedAt=new Date().toISOString();return current;});return result.state;
 }catch(error){await chain.catch(()=>{});await update(store,id,current=>{if(current?.lease?.owner!==owner)return current;current.status='needs_attention';current.error=String(error.message).replace(/https?:\/\/\S+/g,'[URL]').slice(0,400);current.lease=null;return current;});throw error;}
}
export function cloudDispatcher(store,{jobName,fetcher=fetch}={}){
 if(!/^projects\/goengirl-95ce6\/locations\/[a-z0-9-]+\/jobs\/[a-z0-9-]+$/.test(jobName||''))throw Error('正しいCloud Run Job名を設定してください');
 return async(id,action)=>{const response=await fetcher('https://run.googleapis.com/v2/'+jobName+':run',{method:'POST',headers:{Authorization:'Bearer '+await store.accessToken(),'Content-Type':'application/json'},body:JSON.stringify({overrides:{containerOverrides:[{name:'worker',env:[{name:'PRODUCTION_JOB_ID',value:id},{name:'PRODUCTION_JOB_ACTION',value:action}]}],taskCount:1,timeout:'1800s'}}),signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('Cloud Run Jobの起動を確認できません: '+response.status);return (await response.json()).name;};
}
