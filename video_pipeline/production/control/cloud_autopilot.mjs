import fs from 'node:fs';
import path from 'node:path';
import {ROOT} from '../plan.mjs';
import {environmentStore,cachedPricing} from './server.mjs';
import {firestoreSources} from './sources.mjs';
import {runAutomaticCycle} from './autopilot.mjs';
import {cloudDispatcher,runJob} from './worker.mjs';
if(fs.existsSync(path.join(ROOT,'.env')))process.loadEnvFile(path.join(ROOT,'.env'));
const dryRun=!process.argv.includes('--execute'),store=environmentStore(),cloud=store.bucket!=='local';
// Paid dispatch stays disabled unless ALL three explicit server controls are configured.
const result=await runAutomaticCycle({store,sources:firestoreSources({accessToken:()=>store.accessToken()}),pricing:cachedPricing(),dispatch:async(id,action)=>{if(cloud)return cloudDispatcher(store,{jobName:process.env.PRODUCTION_CLOUD_JOB})(id,action);await runJob(store,id,{action});return 'local:'+id;},enabled:process.env.PRODUCTION_AUTOMATION==='enabled',paidEnabled:process.env.PRODUCTION_PAID_GENERATION==='enabled',monthlyCap:Number(process.env.PRODUCTION_MONTHLY_BUDGET_USD||0),jobBudgetUsd:Number(process.env.PRODUCTION_AUTO_JOB_BUDGET_USD||3),maxJobs:Number(process.env.PRODUCTION_AUTO_MAX_JOBS||1),mode:'40s',dryRun});
console.log(JSON.stringify(result,null,2));
