import {createHash} from "node:crypto";
export const userKey=uid=>"user/"+createHash("sha256").update(uid).digest("hex");
export class BlobRepository {
 constructor(store){this.store=store;}
 async get(key){return (await this.store.getWithMetadata(key,{type:"json",consistency:"strong"}))?.data||null;}
 async atomic(key,mutate){
  for(let n=0;n<30;n++){
   const current=await this.store.getWithMetadata(key,{type:"json",consistency:"strong"});
   if(current&&!current.etag)throw Error("Storage version unavailable");
   const value=structuredClone(current?.data||{}),result=await mutate(value);
   const written=await this.store.setJSON(key,value,current?{onlyIfMatch:current.etag}:{onlyIfNew:true});
   if(written.modified)return result;
   await new Promise(r=>setTimeout(r,10+Math.random()*30));
  }
  throw Object.assign(Error("処理が混み合っています。もう一度お試しください。"),{status:503});
 }
}
export class MemoryRepository {
 constructor(){this.docs=new Map();this.tail=Promise.resolve();}
 async get(key){return structuredClone(this.docs.get(key)||null);}
 async atomic(key,fn){const old=this.tail;let release;this.tail=new Promise(r=>release=r);await old;try{const v=await this.get(key)||{},result=await fn(v);this.docs.set(key,structuredClone(v));return result;}finally{release();}}
}
