(function (window) {
  'use strict';
  const cache = new Map();
  function source(asset) {
    const values = typeof asset === 'string' ? [asset] : asset && typeof asset === 'object' ? ['dataUrl','url','data_url','src','image','imageUrl','image_url','downloadURL','downloadUrl'].map(key=>asset[key]) : [];
    for (const value of values) {
      if (typeof value !== 'string') continue;
      const candidate=value.trim();
      if (/^data:image\/(?:png|jpeg|jpg|webp|gif|avif|bmp|svg\+xml)[;,]/i.test(candidate) || /^https?:\/\//i.test(candidate) || /^blob:/i.test(candidate) || /^(?:\/assets\/|\.\.\/assets\/|\.\/assets\/)/.test(candidate)) return candidate;
    }
    return '';
  }
  function filename(asset) { return asset && typeof asset==='object' ? String(asset.original_name||asset.fileName||asset.name||'') : ''; }
  function collect(record) {
    const input=[];
    function add(obj) {
      if (!obj || typeof obj!=='object') return;
      for(const field of ['assets','photos','images']) if(Array.isArray(obj[field])) input.push(...obj[field]);
    }
    add(record);add(record?.info);
    if(Array.isArray(record?.video_plans)) record.video_plans.forEach(add);
    if(record?.spot_id) add(cache.get(String(record.spot_id)));
    const result=[];
    for(const raw of input) {
      if(!raw || (typeof raw!=='object' && typeof raw!=='string')) continue;
      const item=typeof raw==='string'?{dataUrl:raw}:{...raw};
      const src=source(item);if(src)item.dataUrl=src;
      const name=filename(item);
      const index=result.findIndex(old=>(item.asset_id&&old.asset_id===item.asset_id)||(src&&source(old)===src)||(name&&filename(old)===name&&(!src||!source(old))));
      if(index<0) result.push(item);
      else { const previous=result[index]; result[index]={...previous,...item}; const preferred=src||source(previous); if(preferred)result[index].dataUrl=preferred; }
    }
    return result;
  }
  window.GoenSpotPhotos={source,collect,remember(id,record){if(id)cache.set(String(id),record);}};
})(window);
