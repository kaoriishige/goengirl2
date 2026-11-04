import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {pathToFileURL} from 'node:url';
import {LocalStore,GoogleStore} from './store.mjs';
import {firestoreSources} from './sources.mjs';
import {createControl} from './api.mjs';
import {runJob,cloudDispatcher} from './worker.mjs';
import {livePricing} from '../providers.mjs';
import {ROOT,readJson} from '../plan.mjs';
export function environmentStore(){const cloud=!!(process.env.K_SERVICE||process.env.CLOUD_RUN_JOB||process.env.GOEN_PRODUCTION_BUCKET);return cloud?new GoogleStore({bucket:process.env.GOEN_PRODUCTION_BUCKET}):new LocalStore(process.env.PRODUCTION_CONTROL_DIR||path.join(ROOT,'scratch/production_control'));}
export function cachedPricing(){const cache=new Map();return async(model='minimax')=>{let cached=cache.get(model);if(!cached||Date.now()-cached.at>300000){cached={at:Date.now(),value:await livePricing(model)};cache.set(model,cached);}return cached.value;};}
export function serverFor(handler){return http.createServer(async(req,res)=>{try{let size=0;const body=[];for await(const bytes of req){size+=bytes.length;if(size>(/^\/admin\/production-api\/manual-sources\/[a-f0-9]{24}\/photos$/.test((req.url||'').split('?')[0])?768000:65536)){res.writeHead(413);res.end();return;}body.push(bytes);}const origin='http://'+(req.headers.host||'localhost');const request=new Request(new URL(req.url,origin),{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(body)}:{})});const response=await handler(request);res.writeHead(response.status,Object.fromEntries(response.headers));if(req.method==='HEAD'){res.end();return;}if(response.body){for await(const chunk of response.body)res.write(chunk);}res.end();}catch(_){res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'制作APIでエラーが発生しました'}));}});}
export async function main(){if(fs.existsSync(path.join(ROOT,'.env')))process.loadEnvFile(path.join(ROOT,'.env'));const store=environmentStore();const sources=firestoreSources({accessToken:()=>store.accessToken()});
 const dispatch=store.bucket==='local'?async(id,action)=>{setImmediate(()=>runJob(store,id,{action}).catch(()=>{}));return 'local:'+id;}:cloudDispatcher(store,{jobName:process.env.PRODUCTION_CLOUD_JOB});
 const handler=createControl({store,sources,dispatch,pricing:cachedPricing(),paidEnabled:process.env.PRODUCTION_PAID_GENERATION==='enabled',monthlyCap:Number(process.env.PRODUCTION_MONTHLY_BUDGET_USD||0),budgetMode:process.env.PRODUCTION_BUDGET_MODE||'monthly',testBudgetUsd:Number(process.env.PRODUCTION_TEST_BUDGET_USD||0),maxJobBudgetUsd:Number(process.env.PRODUCTION_MAX_JOB_BUDGET_USD||3),automationEnabled:process.env.PRODUCTION_AUTOMATION==='enabled',scriptEnabled:process.env.PRODUCTION_SCRIPT_GENERATION==='enabled',csrfKey:process.env.PRODUCTION_CSRF_KEY});const server=serverFor(handler);server.listen(Number(process.env.PRODUCTION_CONTROL_PORT||(process.env.K_SERVICE?process.env.PORT:9326)||9326),process.env.K_SERVICE?'0.0.0.0':'127.0.0.1',()=>console.log('Production control API ready on port '+server.address().port));return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)main().catch(error=>{console.error(error.message);process.exitCode=1;});
