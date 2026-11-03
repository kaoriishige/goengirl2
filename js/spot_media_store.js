(function (root) {
  'use strict';
  const originals = new Map();
  const stagedFiles = new WeakMap();
  function fail(code, message) { return Object.assign(new Error(message), { code }); }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function source(a) { if(typeof a==='string')return a;return a&&['dataUrl','url','data_url','src','image','imageUrl','image_url','downloadURL'].map(k=>a[k]).find(v=>typeof v==='string'&&v)||''; }
  function id(a) { return a&&typeof a==='object' ? String(a.asset_id||a.storage_path||a.original_name||a.fileName||source(a)) : String(a||''); }
  function mergeAssets(previous, incoming) {
    const out=(previous||[]).filter(Boolean).map(a=>typeof a==='string'?{dataUrl:a}:{...a});
    for(const raw of incoming||[]) { if(!raw)continue;const item=typeof raw==='string'?{dataUrl:raw}:raw;const index=out.findIndex(a=>id(a)===id(item)||(item.sha256&&a.sha256===item.sha256&&(item.original_name||item.fileName)&&(a.original_name||a.fileName)===(item.original_name||item.fileName)&&a.video_index===item.video_index&&a.slot===item.slot)||((a.original_name||a.fileName)&&(a.original_name||a.fileName)===(item.original_name||item.fileName)&&(!source(a)||!source(item))));
      if(index<0)out.push({...item});else {const old=out[index];out[index]={...old,...item};if(old.sha256&&old.sha256===item.sha256&&old.asset_id)out[index].asset_id=old.asset_id;if(!source(item)&&source(old))out[index].dataUrl=source(old);}
    }
    return out;
  }
  function allAssets(record) {
    let assets=[];for(const key of ['assets','photos','images'])if(Array.isArray(record?.[key]))assets=mergeAssets(assets,record[key]);return assets;
  }
  function create(options={}) {
    const dbFor=()=>options.db||root.GoenFirebase?.db;
    const storageFor=()=>options.storage||root.GoenFirebase?.storage;
    const fetcher=options.fetch||root.fetch?.bind(root);
    const crypt=options.crypto||root.crypto;
    const locks=new Map(),tracked=new Map(),stagedUploads=new Map();
    async function stage(label,operation) {
      try{return await operation();}catch(error){const wrapped=fail(error.code||'media/network',label+'に失敗しました。['+(error.code||'media/network')+'] '+(error.message||'通信エラー'));wrapped.cause=error;throw wrapped;}
    }
    function imageDeliveryUrl(raw) {
      if(root.location?.origin!=='https://goengirl.com')return raw;
      const url=new URL(raw,root.location.origin);
      const prefix='/v0/b/goengirl-95ce6.firebasestorage.app/o/';
      if(url.protocol!=='https:'||url.hostname!=='firebasestorage.googleapis.com'||!url.pathname.startsWith(prefix))return raw;
      const path=decodeURIComponent(url.pathname.slice(prefix.length)),token=url.searchParams.get('token');
      if(!/^spots\/[A-Za-z0-9_-]{1,160}\/assets\/[a-f0-9]{64}\.(jpeg|png|webp|gif|avif|bmp|svg|heic|heif)$/.test(path)||!token)return raw;
      const local=new URL('/api/spot-media',root.location.origin);local.searchParams.set('path',path);local.searchParams.set('token',token);return local.href;
    }
    async function readback(url) {
      const controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),30000);
      try {
        try {
          const response=await fetcher(url,{signal:controller.signal});
          if(!response.ok)throw fail('media/readback','保存画像を読み戻せません。保存は完了していません。');
          return await response.arrayBuffer();
        } catch(error) {
          // A failed fetch may be transport-specific in embedded Safari. XHR still enforces CORS.
          const XHR=options.XMLHttpRequest||root.XMLHttpRequest;
          if(error.code||controller.signal.aborted||!XHR)throw error;
          return await new Promise((resolve,reject)=>{
            const request=new XHR();request.open('GET',url,true);request.responseType='arraybuffer';request.timeout=30000;
            request.onload=()=>request.status>=200&&request.status<300?resolve(request.response):reject(fail('media/readback-http','画像再取得の応答: '+request.status));
            request.onerror=()=>reject(fail('media/readback-network','画像再取得の通信を確認できません。'));
            request.ontimeout=()=>reject(fail('media/readback-timeout','画像再取得がタイムアウトしました。'));
            request.send();
          });
        }
      } finally {clearTimeout(timer);}
    }
    const bytes=value=>new TextEncoder().encode(JSON.stringify(value)).length;
    async function hash(buffer) {return [...new Uint8Array(await crypt.subtle.digest('SHA-256',buffer))].map(v=>v.toString(16).padStart(2,'0')).join('');}
    async function retry(operation) {let last;for(let n=0;n<3;n++){try{return await operation();}catch(error){last=error;if(/unauthorized|invalid|too-large|not-image/.test(error.code||''))break;if(n<2)await new Promise(r=>setTimeout(r,options.retryDelay??300*(n+1)));}}throw last;}
    async function upload(spotId, blob) {
      if(!blob||!/^image\/(jpeg|png|webp|gif|avif|bmp|svg\+xml|heic|heif)$/i.test(blob.type))throw fail('media/not-image','対応する画像ファイルを選択してください。');
      if(!blob.size||blob.size>10*1024*1024)throw fail('media/too-large','画像は1枚10MB以内で選択してください。');
      const buffer=await blob.arrayBuffer(),digest=await hash(buffer);
      const extension=blob.type.split('/')[1].replace('svg+xml','svg');
      const path='spots/'+spotId+'/assets/'+digest+'.'+extension;
      const storage=storageFor();if(!storage)throw fail('media/storage-unavailable','画像保存先に接続できません。保存は完了していません。');
      return retry(async()=>{
        const ref=storage.ref(path);
        let metadata;
        try {metadata=await stage('画像保存先の確認',()=>ref.getMetadata());}catch(error){if(error.code!=='storage/object-not-found')throw error;}
        if(!metadata||Number(metadata.size)!==blob.size||metadata.customMetadata?.sha256!==digest) {
          const task=ref.put(blob,{contentType:blob.type,customMetadata:{sha256:digest,spot_id:spotId}});
          let timer;try {await stage('画像原本の送信',()=>Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>{task.cancel?.();reject(fail('media/upload-timeout','画像の送信がタイムアウトしました。再試行してください。'));},120000);})]));}finally{clearTimeout(timer);}
        }
        metadata=await stage('画像保存結果の確認',()=>ref.getMetadata());
        if(Number(metadata.size)!==blob.size||metadata.customMetadata?.sha256!==digest)throw fail('media/integrity','画像の保存確認に失敗しました。');
        const url=imageDeliveryUrl(await stage('画像URLの取得',()=>ref.getDownloadURL()));
        const downloaded=await stage('保存画像の再取得',()=>readback(url));
        if(downloaded.byteLength!==buffer.byteLength||await hash(downloaded)!==digest)throw fail('media/integrity','保存した画像の内容が一致しません。');
        return {dataUrl:url,url,storage_path:path,sha256:digest,size:blob.size,content_type:blob.type,storage_verified:true};
      });
    }
    async function prepare(record) {
      if(!record?.spot_id||!/^[A-Za-z0-9_-]{1,160}$/.test(record.spot_id))throw fail('media/invalid-spot','店舗IDが不正です。');
      const memo=new Map();
      async function image(value, uploadId) {
        const key=uploadId||value;
        if(memo.has(key))return memo.get(key);
        const operation=(async()=>{
          const cacheKey=record.spot_id+':'+uploadId;
          if(uploadId&&stagedUploads.has(cacheKey)){originals.delete(uploadId);return stagedUploads.get(cacheKey);}
          let blob=uploadId&&originals.get(uploadId);
          if(uploadId&&!blob)throw fail('media/original-unavailable','元画像を再選択してください。保存は完了していません。');
          if(!blob) {
            if(/^data:image\/[^;,]+;base64,/i.test(value)) {
              const separator=value.indexOf(','),mime=value.slice(5,value.indexOf(';'));
              const binary=root.atob(value.slice(separator+1)),bytes=new Uint8Array(binary.length);
              for(let n=0;n<binary.length;n++)bytes[n]=binary.charCodeAt(n);
              blob=new Blob([bytes],{type:mime});
            } else {
              blob=await stage('端末内の元画像の読み込み',async()=>{const response=await fetcher(value);if(!response.ok)throw fail('media/read-error','画像を読み込めません。');return response.blob();});
            }
          }
          const stored=await upload(record.spot_id,blob);
          if(uploadId){stagedUploads.set(cacheKey,stored);originals.delete(uploadId);}
          return stored;
        })();memo.set(key,operation);return operation;
      }
      async function visit(value) {
        if(typeof value==='string'&&/^(data:image\/|blob:)/i.test(value))return (await image(value)).url;
        if(Array.isArray(value)) {const out=[];for(const item of value)out.push(await visit(item));return out;}
        if(!value||typeof value!=='object')return value;
        const input=source(value),staged=value._upload_id;
        let descriptor;
        if(staged||/^(data:image\/|blob:)/i.test(input)) descriptor=await image(input,staged);
        const out={};
        for(const [key,entry] of Object.entries(value)) {
          if(entry===undefined||key==='_upload_id'||key==='has_local_hd')continue;
          if(descriptor&&typeof entry==='string'&&entry===input)out[key]=descriptor.url;
          else out[key]=await visit(entry);
        }
        if(descriptor)Object.assign(out,descriptor);
        return out;
      }
      const prepared=await visit(record);
      prepared.assets=allAssets(prepared);
      for(const plan of prepared.video_plans||[])for(const list of [plan.images,plan.assets])if(Array.isArray(list))for(const item of list){
        if(!item||typeof item!=='object')continue;
        const match=prepared.assets.find(a=>(item.asset_id&&a.asset_id===item.asset_id)||((item.fileName||item.original_name)&&(a.original_name||a.fileName)===(item.fileName||item.original_name)&&(!a.video_index||a.video_index===plan.video_index)));
        if(match&&source(match))Object.assign(item,{dataUrl:source(match),url:source(match),...(match.storage_path?{storage_path:match.storage_path,sha256:match.sha256}: {})});
      }
      if(bytes(prepared)>900000)throw fail('media/document-too-large','店舗情報が保存上限を超えています。画像を除く入力内容を確認してください。');
      return prepared;
    }
    async function saveInner(record, settings) {
      const db=dbFor();if(!db)throw fail('media/database-unavailable','店舗情報の保存先に接続できません。');
      // Check tombstones before uploading, and recheck inside the committing transaction.
      const before = await stage('登録受付のサーバー確認',()=>db.collection('shared_network_spots').doc('master').get({source:'server'}));
      if ((before.exists ? before.data().deleted_ids || [] : []).includes(record?.spot_id)) throw fail('media/deleted','削除済みの店舗は保存できません。');
      if(!record?.spot_id||!/^[A-Za-z0-9_-]{1,160}$/.test(record.spot_id))throw fail('media/invalid-spot','店舗IDが不正です。');
      const collection=db.collection('shared_network_spots');
      const ref=collection.doc(record.spot_id),master=collection.doc('master');
      const previous=await stage('既存店舗情報の取得',()=>ref.get({source:'server'}));
      const previousRecord=previous.exists?previous.data():{};
      const full=await prepare({...previousRecord,...record,assets:mergeAssets(allAssets(previousRecord),allAssets(record))});
      const requestedKeys=new Set(Object.keys(record));
      const mediaFields=new Set(['assets','photos','images','scene_slots','video_plans']);
      const prepared=Object.fromEntries(Object.entries(full).filter(([key])=>requestedKeys.has(key)||mediaFields.has(key)));
      const revision=crypt.randomUUID();
      let committed;
      await stage('店舗情報の保存',()=>db.runTransaction(async tx=>{
        const masterSnap=await tx.get(master),existingSnap=await tx.get(ref);
        if((masterSnap.exists?(masterSnap.data().deleted_ids||[]):[]).includes(prepared.spot_id))throw fail('media/deleted','削除済みの店舗は保存できません。');
        const existing=existingSnap.exists?existingSnap.data():{};
        committed={...existing,...prepared};
        if(existing.media_revision!==previousRecord.media_revision&&existing.media_storage_version===1) {
          for(const key of ['photos','images','scene_slots','video_plans'])if(!requestedKeys.has(key)&&existing[key]!==undefined)committed[key]=existing[key];
        }
        committed.assets=mergeAssets(allAssets(existing),allAssets(prepared)).filter(a=>!(settings.removeAssets||[]).map(String).includes(String(a.asset_id)));
        function linkAliases(value) {
          if(Array.isArray(value)){value.forEach(linkAliases);return;}
          if(!value||typeof value!=='object')return;
          if ((settings.removeAssets || []).map(String).includes(String(value.asset_id))) return;
          const src=source(value);
          const match=src&&committed.assets.find(asset=>(value.asset_id&&asset.asset_id===value.asset_id)||(source(asset)===src&&(!value.fileName||asset.original_name===value.fileName)));
          if(match?.asset_id)value.asset_id=match.asset_id;
          Object.values(value).forEach(linkAliases);
        }
        for(const key of ['photos','images','scene_slots','video_plans'])linkAliases(committed[key]);
        // Intentional removals must also leave old alias arrays, otherwise they reappear on reload.
        if(settings.removeAssets?.length)for(const key of ['photos','images'])if(Array.isArray(committed[key]))committed[key]=committed[key].filter(a=>!(settings.removeAssets||[]).map(String).includes(String(a.asset_id)));
        if (settings.removeAssets?.length) {
          const removed = new Set(settings.removeAssets.map(String));
          const removedItems = allAssets(existing).filter(a => removed.has(String(a.asset_id)));
          const removedSources = new Set(removedItems.map(source).filter(Boolean));
          const removedNames = new Set(removedItems.map(a => a.original_name || a.fileName).filter(Boolean));
          function prune(value) {
            if (Array.isArray(value)) return value.map(prune).filter(item => item !== undefined);
            if (!value || typeof value !== 'object') return value;
            if (removed.has(String(value.asset_id)) || (!value.asset_id && removedSources.has(source(value))) || (!value.asset_id && !source(value) && removedNames.has(value.original_name || value.fileName))) return undefined;
            const out = {}; for (const [key, item] of Object.entries(value)) {const child=prune(item);if(child!==undefined)out[key]=child;} return out;
          }
          committed = prune(committed);
        }
        committed.media_revision=revision;committed.updated_at=new Date().toISOString();
        committed.media_storage_version=1;
        committed.media_missing_count=committed.assets.filter(a=>!source(a)).length;
        if(bytes(committed)>900000)throw fail('media/document-too-large','既存データを含めた店舗情報が保存上限を超えています。');
        tx.set(ref,clone(committed));
        // Collection documents are the index; no shared master list grows with store count.
      }));
      const persisted=await stage('店舗情報の保存結果確認',()=>ref.get({source:'server'}));
      if(!persisted.exists)throw fail('media/record-verification','店舗情報の保存完了を確認できません。再試行してください。');
      const saved=persisted.data();
      if(saved.media_revision!==revision) {
        const mediaKept=committed.assets.every(expected=>(saved.assets||[]).some(actual=>id(actual)===id(expected)&&(!expected.sha256||actual.sha256===expected.sha256)));
        const fieldsKept=Object.keys(prepared).filter(key=>!['assets','photos','images','video_plans','scene_slots','updated_at','media_revision','media_missing_count'].includes(key)).every(key=>JSON.stringify(saved[key])===JSON.stringify(prepared[key]));
        if(!mediaKept||!fieldsKept)throw fail('media/record-verification','保存中に別の更新がありました。最新情報を確認して再試行してください。');
      }tracked.set(saved.spot_id,JSON.stringify(saved));return saved;
    }
    function save(record,settings={}) {
      const key=record?.spot_id;
      const previous=locks.get(key)||Promise.resolve();
      const operation=previous.catch(()=>{}).then(()=>stage('店舗登録',()=>saveInner(record,settings)));
      locks.set(key,operation);operation.finally(()=>{if(locks.get(key)===operation)locks.delete(key);}).catch(()=>{});return operation;
    }
    return {save,prepare,source,mergeAssets,track(record){if(record?.spot_id)tracked.set(record.spot_id,JSON.stringify(record));},async syncChanged(records){for(const record of records||[])if(record?.spot_id&&tracked.get(record.spot_id)!==JSON.stringify(record))await save(record);}};
  }
  const service=create();
  service.create=create;
  service.stageOriginal=function(file){if(!file)throw fail('media/original-unavailable','元画像を選択してください。');const key=stagedFiles.get(file)||root.crypto.randomUUID();stagedFiles.set(file,key);originals.set(key,file);return key;};
  root.SpotMediaStore=service;
})(typeof window!=='undefined'?window:globalThis);
