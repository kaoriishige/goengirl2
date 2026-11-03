const BUCKET='goengirl-95ce6.firebasestorage.app';
const MAX_BYTES=10*1024*1024;
const PATH=/^spots\/[A-Za-z0-9_-]{1,160}\/assets\/[a-f0-9]{64}\.(?:jpeg|png|webp|gif|avif|bmp|svg|heic|heif)$/;
const TOKEN=/^[A-Za-z0-9_-]{16,200}$/;
function error(status,message){return new Response(message,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}
export function createHandler(fetcher=fetch){return async function(request){
 if(request.method!=='GET')return error(405,'Method not allowed');
 const input=new URL(request.url),path=input.searchParams.get('path'),token=input.searchParams.get('token');
 if(!PATH.test(path||'')||!TOKEN.test(token||'')||[...input.searchParams.keys()].some(key=>!['path','token'].includes(key)))return error(400,'Invalid image reference');
 const upstream=new URL('https://firebasestorage.googleapis.com/v0/b/'+BUCKET+'/o/'+encodeURIComponent(path));
 upstream.searchParams.set('alt','media');upstream.searchParams.set('token',token);
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
 try{
  // Never forward cookies, user headers, or redirects to another destination.
  const response=await fetcher(upstream.href,{signal:controller.signal,redirect:'error'});
  if(!response.ok)return error(response.status===404?404:502,'Image could not be retrieved');
  const type=(response.headers.get('content-type')||'').split(';')[0].toLowerCase();
  if(!/^image\/(?:jpeg|png|webp|gif|avif|bmp|svg\+xml|heic|heif)$/.test(type))return error(415,'Unsupported image type');
  const size=Number(response.headers.get('content-length'));
  if(size>MAX_BYTES)return error(413,'Image too large');
  if(!response.body)return error(502,'Empty image response');
  const reader=response.body.getReader(),chunks=[];let length=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>MAX_BYTES){await reader.cancel();return error(413,'Image too large');}chunks.push(value);}}finally{reader.releaseLock();}
  if(!length)return error(502,'Empty image response');
  return new Response(new Blob(chunks,{type}),{headers:{'Content-Type':type,'Content-Length':String(length),'Cache-Control':'private, max-age=3600','X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'; style-src 'unsafe-inline'",'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'}});
 }catch(_){return error(502,'Image retrieval failed');}finally{clearTimeout(timer);}
};}
export default createHandler();
export const config={path:'/api/spot-media',cache:'off',onError:'fail',rateLimit:{windowLimit:300,windowSize:60,aggregateBy:'ip',action:'rate_limit'}};
