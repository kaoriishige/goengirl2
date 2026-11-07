// GSI address queries run only on explicit submit/municipality selection, never each keystroke.
export function citiesFor(rows,prefecture) {return rows.filter(r=>r.prefecture===prefecture).sort((a,b)=>a.code.localeCompare(b.code));}
export function validAddressResults(rows) {
 if(!Array.isArray(rows))return [];
 const seen=new Set();return rows.filter(f=>{
  const p=f?.geometry?.coordinates,t=f?.properties?.title;
  if(f?.geometry?.type!=="Point"||!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1])||p[0]<122||p[0]>154||p[1]<20||p[1]>46||typeof t!=="string"||!t.trim())return false;
  const key=t+":"+p.join(",");if(seen.has(key))return false;seen.add(key);return true;
 }).slice(0,10);
}
export async function findAddress(query,{signal,fetcher=fetch}={}) {
 const q=query.trim();if(q.length<2||q.length>200)throw Error("住所は2〜200文字で入力してください。");
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 const abort=()=>controller.abort();signal?.addEventListener("abort",abort,{once:true});if(signal?.aborted)controller.abort();
 try {
  const response=await fetcher("https://msearch.gsi.go.jp/address-search/AddressSearch?q="+encodeURIComponent(q),{signal:controller.signal,referrerPolicy:"no-referrer"});
  if(!response.ok)throw Error("住所検索サービスに接続できません。");
  return validAddressResults(await response.json());
 } catch(e) {if(e.name==="AbortError")throw Error(signal?.aborted?"住所検索を中断しました。":"住所検索がタイムアウトしました。再検索してください。");throw e;}
 finally {clearTimeout(timer);signal?.removeEventListener("abort",abort);}
}
