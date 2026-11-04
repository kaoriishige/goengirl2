import fs from 'node:fs';
import path from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {produce} from './pipeline.mjs';
import {planProduction,readJson,atomic,digest,ROOT} from './plan.mjs';
import {livePricing} from './providers.mjs';
export async function runQueue({directory=path.join(ROOT,'scratch/production_queue'),execute=false,budgetUsd=0,once=false,signal}={}){
 if(!execute)throw Error('キューの有料処理には--executeが必要です');if(!Number.isFinite(budgetUsd)||budgetUsd<=0)throw Error('キュー全体の予算上限USDを指定してください');fs.mkdirSync(directory,{recursive:true});
 const lock=path.join(directory,'.worker.lock');let descriptor;try{descriptor=fs.openSync(lock,'wx');fs.writeFileSync(descriptor,String(process.pid));}catch(_){throw Error('キューワーカーは既に起動中、または停止済みロックがあります');}
 const file=path.join(directory,'.ledger.json'),ledger=fs.existsSync(file)?readJson(file):{reservedUsd:0,jobs:{}};
 try{do{
  for(const name of fs.readdirSync(directory).filter(name=>!name.startsWith('.')&&name.endsWith('.json')).sort()){
   if(signal?.aborted)break;const record=readJson(path.join(directory,name)),hash=digest(JSON.stringify(record)),prior=ledger.jobs[hash];if(prior&&prior.status!=='running')continue;
   const plan=planProduction(record),pricing=await livePricing(plan.model),quote=pricing[plan.model].usdPerSecond*plan.totalSceneSeconds*1.5;
   if(!prior){if(ledger.reservedUsd+quote>budgetUsd+1e-9)throw Error('キュー全体の残予算が不足しています。新しい有料生成を停止します');ledger.reservedUsd+=quote;ledger.jobs[hash]={file:name,status:'running',reservedUsd:quote};atomic(file,ledger);}
   try{const result=await produce(record,{execute:true,budgetUsd:ledger.jobs[hash].reservedUsd,signal});ledger.jobs[hash].status=result.state.status;ledger.jobs[hash].output=result.directory;}
   catch(error){ledger.jobs[hash].status='needs_attention';ledger.jobs[hash].error=error.message;}
   atomic(file,ledger);
  }
  if(once||signal?.aborted)break;await wait(3000,undefined,{signal});
 }while(true);return ledger;}finally{fs.closeSync(descriptor);fs.unlinkSync(lock);}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){const args=process.argv.slice(2),get=flag=>{const index=args.indexOf(flag);return index<0?undefined:args[index+1];};const controller=new AbortController();process.once('SIGINT',()=>controller.abort());runQueue({directory:get('--queue')?path.resolve(get('--queue')):undefined,execute:args.includes('--execute'),budgetUsd:Number(get('--budget-usd')||0),once:args.includes('--once'),signal:controller.signal}).catch(error=>{console.error(error.message);process.exitCode=1;});}
