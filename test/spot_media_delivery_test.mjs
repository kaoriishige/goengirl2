import assert from 'node:assert/strict';
import {createHandler} from '../netlify/edge-functions/spot-media.mjs';
const path='spots/TEST/assets/'+ 'a'.repeat(64)+'.png',token='11111111-2222-4333-8444-555555555555';
const reference=new URL('https://goengirl.com/api/spot-media');reference.searchParams.set('path',path);reference.searchParams.set('token',token);
const data=new Uint8Array([137,80,78,71,1,2,3]);let calls=0;
const handler=createHandler(async(url,options)=>{calls++;const u=new URL(url);assert.equal(u.origin,'https://firebasestorage.googleapis.com');assert.equal(decodeURIComponent(u.pathname),'/v0/b/goengirl-95ce6.firebasestorage.app/o/'+path);assert.equal(u.searchParams.get('token'),token);assert.equal(u.searchParams.get('alt'),'media');assert.equal(options.redirect,'error');assert.equal(options.headers,undefined);return new Response(data,{headers:{'Content-Type':'image/png','Content-Length':String(data.length)}});});
const response=await handler(new Request(reference,{headers:{Cookie:'private=must-not-be-forwarded'}}));assert.equal(response.status,200);assert.deepEqual(new Uint8Array(await response.arrayBuffer()),data);assert.match(response.headers.get('Content-Security-Policy'),/sandbox/);assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff');
for(const bad of ['https://evil.example/image.png','spots/../secrets','characters/image.png','spots/TEST/assets/invalid.png']){const u=new URL(reference);u.searchParams.set('path',bad);assert.equal((await handler(new Request(u))).status,400);}
const extra=new URL(reference);extra.searchParams.set('url','https://evil.example');assert.equal((await handler(new Request(extra))).status,400);
const missing=new URL(reference);missing.searchParams.delete('token');assert.equal((await handler(new Request(missing))).status,400);
assert.equal((await handler(new Request(reference,{method:'POST'}))).status,405);assert.equal(calls,1);
for(const status of [403,404,500])assert.equal((await createHandler(async()=>new Response('',{status}))(new Request(reference))).status,status===404?404:502);
assert.equal((await createHandler(async()=>{throw new TypeError('network');})(new Request(reference))).status,502);
assert.equal((await createHandler(async()=>new Response('html',{headers:{'Content-Type':'text/html'}}))(new Request(reference))).status,415);
assert.equal((await createHandler(async()=>new Response(data,{headers:{'Content-Type':'image/png','Content-Length':String(11*1024*1024)}}))(new Request(reference))).status,413);
assert.equal((await createHandler(async()=>new Response(new Uint8Array(10*1024*1024+1),{headers:{'Content-Type':'image/png'}}))(new Request(reference))).status,413);
console.log('PASS: same-origin image delivery preserves exact bytes, fixed bucket/path/token, no forwarded credentials, no redirects, type/size limits, upstream failures, and SVG sandbox');
