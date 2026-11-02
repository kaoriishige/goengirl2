import assert from 'node:assert/strict';
const stop=setTimeout(()=>{console.error('Browser media test timed out');process.exit(1);},90000);
let tabs;
for(let attempt=0;attempt<20;attempt++){try{tabs=await(await fetch('http://127.0.0.1:9331/json',{signal:AbortSignal.timeout(1000)})).json();break;}catch(_){await new Promise(resolve=>setTimeout(resolve,250));}}
if(!tabs)throw new Error('Isolated test browser not ready');
const page=tabs.find(t=>t.type==='page');if(!page)throw new Error('Isolated browser missing');
const ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise(resolve=>ws.addEventListener('open',resolve,{once:true}));
let serial=0;const pending=new Map(),diagnostics=[];
const send=(method,params={})=>new Promise(resolve=>{const id=++serial;pending.set(id,resolve);ws.send(JSON.stringify({id,method,params}));});
const config=`
const app=firebase.initializeApp({apiKey:'demo-key',projectId:'demo-goengirl-media',storageBucket:'demo-goengirl-media.appspot.com'});
const db=firebase.firestore();db.settings({experimentalForceLongPolling:true});db.useEmulator('127.0.0.1',18080);
const storage=firebase.storage();storage.useEmulator('127.0.0.1',19199);
window.GoenFirebase={db,storage,config:app.options,mode:'emulator',isInitialized:true,init(){return this;},onReady(cb){cb(this);}};
`;
ws.addEventListener('message',event=>{const message=JSON.parse(event.data);if(message.id){pending.get(message.id)?.(message);pending.delete(message.id);return;}
 if(message.method==='Log.entryAdded')diagnostics.push(message.params.entry.text.slice(0,500));
 if(message.method==='Network.loadingFailed')diagnostics.push('loadingFailed: '+message.params.errorText+' '+(message.params.blockedReason||''));
 if(message.method==='Network.responseReceived'&&message.params.response.status>=400)diagnostics.push('HTTP '+message.params.response.status+' '+new URL(message.params.response.url).origin+new URL(message.params.response.url).pathname);
 if(message.method==='Fetch.requestPaused') {
   const {requestId,request}=message.params;
   if(request.url.includes('/js/firebase_config.js'))send('Fetch.fulfillRequest',{requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'text/javascript'}],body:Buffer.from(config).toString('base64')});
   else if(request.url==='http://localhost:9322/spot/') {
     fetch(request.url).then(async response=>{
       const headers=[{name:'Content-Type',value:'text/html; charset=utf-8'},{name:'Content-Security-Policy',value:"default-src 'self'; script-src 'self' 'unsafe-inline' https:; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: blob: https: http://127.0.0.1:19199; media-src 'self' https:; connect-src 'self' https: http://127.0.0.1:18080 http://127.0.0.1:19199; frame-ancestors 'self'"}];
       await send('Fetch.fulfillRequest',{requestId,responseCode:200,responseHeaders:headers,body:Buffer.from(await response.text()).toString('base64')});
     }).catch(error=>{console.error(error.message);process.exit(1)});
   }
   else send('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'});
 }
});
try {
 await send('Page.enable');await send('Log.enable');await send('Network.enable');
 // Chromium's loopback-access permission is granted only to this isolated emulator test origin.
 const localPermission=await send('Browser.setPermission',{permission:{name:'local-network-access'},setting:'granted',origin:'http://localhost:9322'});
 if(localPermission.error)await send('Browser.grantPermissions',{permissions:['localNetworkAccess'],origin:'http://localhost:9322'});
 await send('Browser.setPermission',{permission:{name:'loopback-network'},setting:'granted',origin:'http://localhost:9322'});
 await send('Browser.setPermission',{permission:{name:'local-network'},setting:'granted',origin:'http://localhost:9322'});
 await send('Fetch.enable',{patterns:[{urlPattern:'http://localhost:9322/spot/',resourceType:'Document'},{urlPattern:'*firebase_config.js*'},{urlPattern:'*firestore.googleapis.com*'},{urlPattern:'*firebasestorage.googleapis.com*'},{urlPattern:'*.run.app/*'},{urlPattern:'http://localhost:8090/*'}]});
 await send('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.clear();window.__mediaTestAlerts=[];window.alert=message=>window.__mediaTestAlerts.push(String(message));window.confirm=()=>true;'});
 await send('Page.navigate',{url:'http://localhost:9322/spot/'});await new Promise(resolve=>setTimeout(resolve,6000));
 const expression=`(async()=>{
 if(window.GoenFirebase?.config.projectId!=='demo-goengirl-media')throw new Error('Refusing non-demo test');
 window.goenApi={};isDemoInvitation=true;
 const name='BROWSER_MEDIA_'+Date.now();
 for(const [id,value] of Object.entries({'reg-name':name,'reg-address':'検証用住所','reg-contact-name':'検証担当','reg-contact-role':'担当','reg-contact-email':'media@example.invalid','reg-official-url':'https://example.invalid'})){const input=document.getElementById(id);if(!input)throw new Error('Missing '+id);input.value=value;}
 const category=document.getElementById('reg-category');category.value=category.options?[...category.options].find(option=>option.value)?.value:'飲食店';
 document.getElementById('reg-url-consent').checked=true;document.getElementById('reg-confirm').checked=true;
 const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;canvas.getContext('2d').fillRect(0,0,32,32);
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));const file=new File([blob],'browser-original.png',{type:'image/png'});
 const transfer=new DataTransfer();transfer.items.add(file);const input=document.querySelector('.invite-image-file[data-video-index="1"][data-slot="1"]')||document.querySelector('.invite-image-file');if(!input)throw new Error('Image input missing');input.files=transfer.files;
 await submitInvitationRegistration({preventDefault(){}});
 const query=await GoenFirebase.db.collection('shared_network_spots').where('name','==',name).get();if(query.size!==1)throw new Error('Registration failed: '+window.__mediaTestAlerts.join(';'));
 const saved=query.docs[0].data(),asset=saved.assets.find(item=>item.original_name==='browser-original.png');if(!asset)throw new Error('Uploaded asset missing');
 const image=new Image();image.src=asset.url;await image.decode();
 localStorage.clear();receivedStoredSpots=[];currentToken=saved.management_token;await verifyToken();
 if(currentSpotData?.spot?.spot_id!==saved.spot_id)throw new Error('Empty-cache management portal failed');
 return {project:GoenFirebase.config.projectId,stores:query.size,photoCount:saved.assets.length,originalSize:file.size,storedSize:asset.size,contentType:asset.content_type,verified:asset.storage_verified,width:image.naturalWidth,height:image.naturalHeight,inlineDataRemaining:JSON.stringify(saved).includes('data:image')};
 })()`;
 const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
 if(result.result?.exceptionDetails){console.log('Browser diagnostics:',JSON.stringify(diagnostics));throw new Error(result.result.exceptionDetails.exception?.description||result.result.exceptionDetails.text); }
 const output=result.result?.result?.value;assert.equal(output.project,'demo-goengirl-media');assert.equal(output.originalSize,output.storedSize);assert.equal(output.contentType,'image/png');assert.equal(output.verified,true);assert.equal(output.width,32);assert.equal(output.height,32);assert.equal(output.inlineDataRemaining,false);
 console.log('PASS: actual registration form + Firebase compat SDK uploads original PNG and renders it after readback');console.log(JSON.stringify(output));
} finally {ws.send(JSON.stringify({id:++serial,method:'Browser.close'}));ws.close();clearTimeout(stop);}
