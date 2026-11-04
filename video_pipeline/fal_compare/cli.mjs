import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {pathToFileURL} from 'node:url';
import {MODELS,createAdapter,livePricing,verifySchemas,checkBudget,profilePricing} from './models.mjs';
import {prepare,execute,OUTPUT_ROOT,readJson} from './runner.mjs';
export function serve(root=OUTPUT_ROOT,port=9324){
 fs.mkdirSync(root,{recursive:true});const server=http.createServer((request,response)=>{
  if(!['GET','HEAD'].includes(request.method)){response.writeHead(405);response.end();return;}
  const url=new URL(request.url,'http://127.0.0.1');let pathname;try{pathname=decodeURIComponent(url.pathname);}catch(_){response.writeHead(400);response.end();return;}
  if(pathname==='/'){const names=fs.readdirSync(root).filter(name=>/^[A-Za-z0-9_-]+$/.test(name)&&fs.existsSync(path.join(root,name,'comparison.html'))).sort().reverse();response.setHeader('Content-Type','text/html; charset=utf-8');response.end('<!doctype html><meta charset="utf-8"><h1>fal.ai 比較テスト</h1><p>この画面は閲覧専用です。有料生成はCLIで明示実行します。</p>'+names.map(name=>'<p><a href="/'+name+'/comparison.html">'+name+'</a></p>').join(''));return;}
  if(!/^\/[A-Za-z0-9_-]+\/(?:comparison\.(?:html|json)|test_report\.md|input\.(?:png|jpg|webp)|seedance_1_5_pro\.mp4|wan_2_6_flash\.mp4|kling_2_5_turbo\.mp4)$/.test(pathname)){response.writeHead(404);response.end();return;}
  const file=path.join(root,pathname.slice(1));if(!fs.existsSync(file)){response.writeHead(404);response.end();return;}
  const size=fs.statSync(file).size,type={'.html':'text/html; charset=utf-8','.json':'application/json','.mp4':'video/mp4','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.md':'text/plain; charset=utf-8'}[path.extname(file)];
  const headers={'Content-Type':type,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','Accept-Ranges':'bytes','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self'; media-src 'self'; connect-src 'none'; frame-ancestors 'none'"};let start=0,end=size-1,status=200;
  if(request.headers.range){const match=request.headers.range.match(/^bytes=(\d+)-(\d*)$/);if(!match||Number(match[1])>=size){response.writeHead(416,{'Content-Range':'bytes */'+size});response.end();return;}start=Number(match[1]);end=match[2]?Math.min(Number(match[2]),size-1):size-1;if(end<start){response.writeHead(416);response.end();return;}status=206;headers['Content-Range']=`bytes ${start}-${end}/${size}`;}
  headers['Content-Length']=end-start+1;response.writeHead(status,headers);if(request.method==='HEAD'){response.end();return;}fs.createReadStream(file,{start,end}).pipe(response);
 });server.listen(port,'127.0.0.1',()=>console.log('比較画面（閲覧専用）: http://localhost:'+server.address().port));return server;
}
export async function main(args=process.argv.slice(2)){
 const get=flag=>{const i=args.indexOf(flag);return i<0?undefined:args[i+1];};
 if(args.includes('--help')){console.log('node video_pipeline/fal_compare/cli.mjs --image 合成済み.png --model all --budget-usd 1 [--execute]\n既定はドライラン。--serveで比較画面。--refresh-pricesは料金の読み取り確認のみ。--resume TEST_IDで再取得。--stop TEST_IDで停止要求。--new-attemptは同条件の再課金を明示許可。');return;}
 const root=path.resolve(import.meta.dirname,'../..');if(fs.existsSync(path.join(root,'.env')))process.loadEnvFile(path.join(root,'.env'));
 if(args.includes('--serve'))return serve(OUTPUT_ROOT,Number(get('--port')||9324));
 if(get('--stop')){const id=get('--stop');if(!/^[A-Za-z0-9_-]+$/.test(id)||!fs.existsSync(path.join(OUTPUT_ROOT,id,'state.json')))throw Error('テストIDが不正です');fs.writeFileSync(path.join(OUTPUT_ROOT,id,'STOP'),'Stop requested');console.log('停止要求を記録しました。すでに処理中の生成は課金される場合があります');return;}
 if(args.includes('--refresh-prices')){const pricing=await livePricing();fs.writeFileSync(new URL('./pricing.snapshot.json',import.meta.url),JSON.stringify(pricing,null,2));console.log(JSON.stringify(pricing,null,2));return;}
 const resume=get('--resume');let job;const profile=get('--profile')?readJson(path.resolve(get('--profile'))):{};
 const budget=Number(get('--budget-usd')||1),key=process.env.FAL_KEY||process.env.FAL_API_KEY;
 if(args.includes('--execute')&&!get('--budget-usd'))throw Error('有料実行には--budget-usdを明示してください');
 if(resume){if(!/^[A-Za-z0-9_-]+$/.test(resume))throw Error('テストIDが不正です');job=readJson(path.join(OUTPUT_ROOT,resume,'state.json'));if(get('--budget-usd'))job.budgetUsd=budget;}
 else {const selected=get('--model')||'all',keys=selected==='all'?Object.keys(MODELS):selected.split(',');job=prepare({imagePath:get('--image'),keys,budget,pricing:readJson(new URL('./pricing.snapshot.json',import.meta.url)),profile});}
 console.log('テストID: '+job.id);for(const row of job.models)console.log(`${row.name}: 推定 $${row.estimatedUsd.toFixed(4)} / 予算予約 $${row.reservedUsd.toFixed(4)} / 実請求額は未取得`);console.log('比較HTML: '+path.join(job.directory,'comparison.html'));
 if(!args.includes('--execute')){console.log('ドライラン完了：アップロード・生成APIは呼んでいません');return job;}
 if(!key)throw Error('FAL_KEYが未設定です（キーの値を画面やGitに入れないでください）');
 const pricing=profilePricing(await livePricing(),job),liveSchemas=await verifySchemas();for(const row of job.models)console.log(`実行直前の公式料金確認: ${row.name} 推定 $${pricing[row.key].estimatedUsd.toFixed(4)} / 予約 $${pricing[row.key].reservedUsd.toFixed(4)} (${pricing[row.key].checkedAt})`);
 const controller=new AbortController(),stop=()=>controller.abort();process.once('SIGINT',stop);process.once('SIGTERM',stop);
 try{await execute(job,{execute:true,pricing,liveSchemas,secret:key,newAttempt:args.includes('--new-attempt'),signal:controller.signal,adapters:Object.fromEntries(job.models.map(row=>[row.key,createAdapter(row.key,{credentials:key})])),onProgress:p=>console.log(`${p.model}: ${p.status} / ${p.elapsedSeconds.toFixed(0)}秒経過${p.queuePosition!==undefined?' / 待ち順 '+p.queuePosition:''}`)});}finally{process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);}
 console.log('保存完了: '+job.directory);if(job.models.some(r=>['failed','uncertain','cancel_requested','duplicate_blocked'].includes(r.status)))process.exitCode=1;return job;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)main().catch(error=>{console.error(error.message);process.exitCode=1;});
