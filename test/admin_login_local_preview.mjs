// Loopback-only test server. Serves the sanitized build and the actual admin edge gate.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import gate from '../netlify/edge-functions/admin-access.mjs';
const root = path.resolve('dist');
const productionConfig = fs.readFileSync(path.resolve('netlify.toml'), 'utf8');
const productionCsp = productionConfig.match(/Content-Security-Policy\s*=\s*"([^"]+)"/)?.[1];
if (!productionCsp) throw new Error('Production CSP not found');
if (process.env.GOEN_TEST_JWKS_FILE) {
  const keys = JSON.parse(fs.readFileSync(process.env.GOEN_TEST_JWKS_FILE, 'utf8'));
  const nativeFetch = globalThis.fetch;
  globalThis.fetch = (url, options) => String(url) === 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
    ? Promise.resolve(Response.json(keys)) : nativeFetch(url, options);
}
const mime = { '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.json':'application/json','.svg':'image/svg+xml','.mp4':'video/mp4' };
const server = http.createServer(async (req,res) => {
  try {
    const url = new URL(req.url, 'http://localhost:9322');
    url.pathname = decodeURIComponent(url.pathname);
    const body = [];
    for await (const chunk of req) { body.push(chunk); if (body.reduce((sum,item)=>sum+item.length,0)>(/^\/admin\/production-api\/manual-sources\/[a-f0-9]{24}\/photos$/.test(url.pathname)?768000:url.pathname.startsWith('/admin/production-api/')?65536:10000)) {res.writeHead(413);res.end();return;} }
    const request = new Request(url, { method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(body)}:{}) });
    const next = async () => {
      if(url.pathname.startsWith('/admin/production-api/')){
        return fetch(new URL(url.pathname+url.search,'http://127.0.0.1:9326'),{method:request.method,headers:request.headers,...(!['GET','HEAD'].includes(request.method)?{body:Buffer.concat(body)}:{}),signal:AbortSignal.timeout(60000)});
      }
      let file = path.resolve(root,'.'+url.pathname);
      if (!file.startsWith(root+path.sep)) return new Response('Not found',{status:404});
      if (fs.existsSync(file)&&fs.statSync(file).isDirectory()) file=path.join(file,'index.html');
      if (!fs.existsSync(file)||!fs.statSync(file).isFile()) return new Response('Not found',{status:404});
      return new Response(fs.readFileSync(file),{headers:{'Content-Type':mime[path.extname(file)]||'application/octet-stream','X-Frame-Options':'SAMEORIGIN','Content-Security-Policy':productionCsp}});
    };
    const response = url.pathname==='/admin'||url.pathname.startsWith('/admin/') ? await gate(request,{next}) : await next();
    res.statusCode=response.status;
    response.headers.forEach((value,name)=>{if(name!=='set-cookie')res.setHeader(name,value)});
    if(response.headers.getSetCookie().length)res.setHeader('set-cookie',response.headers.getSetCookie());
    res.end(req.method==='HEAD'?undefined:Buffer.from(await response.arrayBuffer()));
  } catch (_) {res.writeHead(500);res.end('Local preview error');}
});
server.listen(9322,'127.0.0.1',()=>console.log('Local-only admin login preview: http://localhost:9322/admin/login.html'));
