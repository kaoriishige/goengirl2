import fs from 'node:fs';
export function imageMetadata(bytes){
 if(bytes.length>=24&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return {type:'image/png',extension:'.png',width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)};
 if(bytes.length>12&&bytes[0]===255&&bytes[1]===216){let offset=2;while(offset+4<=bytes.length){if(bytes[offset++]!==255)continue;const marker=bytes[offset++];if(marker===0xd9||marker===0xda)break;if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;const length=bytes.readUInt16BE(offset);if(length<2||offset+length>bytes.length)break;if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&length>=7)return {type:'image/jpeg',extension:'.jpg',width:bytes.readUInt16BE(offset+5),height:bytes.readUInt16BE(offset+3)};offset+=length;}}
 if(bytes.length>=30&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'){
  const format=bytes.toString('ascii',12,16);let width,height;
  if(format==='VP8X'){width=bytes.readUIntLE(24,3)+1;height=bytes.readUIntLE(27,3)+1;}
  if(format==='VP8 '&&bytes[23]===0x9d&&bytes[24]===1&&bytes[25]===0x2a){width=bytes.readUInt16LE(26)&0x3fff;height=bytes.readUInt16LE(28)&0x3fff;}
  if(format==='VP8L'&&bytes[20]===0x2f){const bits=bytes.readUInt32LE(21);width=(bits&0x3fff)+1;height=((bits>>>14)&0x3fff)+1;}
  if(width&&height)return {type:'image/webp',extension:'.webp',width,height};
 }
 throw Error('PNG/JPG/WEBPの有効な画像ファイルを指定してください');
}
export function validateImage(bytes){
 if(!bytes.length||bytes.length>10*1024*1024)throw Error('画像は10MB以内で指定してください');const metadata=imageMetadata(bytes);
 if(metadata.width<300||metadata.height<300||metadata.width>7680||metadata.height>7680)throw Error('画像の縦横は300〜7680pxにしてください');
 if(Math.abs(metadata.width/metadata.height-9/16)>.006)throw Error('比較条件を揃えるため合成済み9:16の縦画像を指定してください（このツールでは加工しません）');return metadata;
}
function boxes(bytes,start=0,end=bytes.length){const out=[];for(let offset=start;offset+8<=end;){let size=bytes.readUInt32BE(offset),header=8;const type=bytes.toString('ascii',offset+4,offset+8);if(size===1){if(offset+16>end)break;size=Number(bytes.readBigUInt64BE(offset+8));header=16;}if(size===0)size=end-offset;if(!Number.isSafeInteger(size)||size<header||offset+size>end)break;out.push({type,start:offset+header,end:offset+size});offset+=size;}return out;}
export function mp4Metadata(bytes){
 const root=boxes(bytes);if(!root.some(x=>x.type==='ftyp'))throw Error('生成結果がMP4形式ではありません');const moov=root.find(x=>x.type==='moov');if(!moov)throw Error('MP4のmoovメタデータがありません');const children=boxes(bytes,moov.start,moov.end),mvhd=children.find(x=>x.type==='mvhd');let duration=null,width=null,height=null,audioTracks=0;
 if(mvhd){const o=mvhd.start,version=bytes[o],timeOffset=o+(version===1?20:12);if(timeOffset+(version===1?12:8)<=mvhd.end){const scale=bytes.readUInt32BE(timeOffset),time=version===1?Number(bytes.readBigUInt64BE(timeOffset+4)):bytes.readUInt32BE(timeOffset+4);if(scale)duration=time/scale;}}
 for(const trak of children.filter(x=>x.type==='trak')){const t=boxes(bytes,trak.start,trak.end),tkhd=t.find(x=>x.type==='tkhd'),mdia=t.find(x=>x.type==='mdia');let kind='';if(mdia){const h=boxes(bytes,mdia.start,mdia.end).find(x=>x.type==='hdlr');if(h&&h.start+12<=h.end)kind=bytes.toString('ascii',h.start+8,h.start+12);}if(kind==='soun')audioTracks++;if(tkhd&&kind==='vide'&&tkhd.end-tkhd.start>=8){width=bytes.readUInt32BE(tkhd.end-8)/65536;height=bytes.readUInt32BE(tkhd.end-4)/65536;}}
 return {durationSeconds:duration,width,height,audioTracks,sizeBytes:bytes.length,sizeMB:bytes.length/1e6,portrait9x16:width&&height?Math.abs(width/height-9/16)<.01:null,atLeast720p:width&&height?Math.min(width,height)>=720:null};
}
export async function downloadVideo(url,destination,{fetcher=fetch,signal}={}){
 let target=new URL(url),response;for(let n=0;n<4;n++){
  if(target.protocol!=='https:'||!(target.hostname.endsWith('.fal.media')||target.hostname==='fal.media'||target.hostname.endsWith('.fal.ai')))throw Error('動画取得先がfalのHTTPSホストではありません');
  response=await fetcher(target,{redirect:'manual',signal:signal||AbortSignal.timeout(120000)});if(![301,302,303,307,308].includes(response.status))break;const next=response.headers.get('location');if(!next)throw Error('動画の転送先が不明です');target=new URL(next,target);
 }
 if(!response.ok||!response.body)throw Error('動画ダウンロード HTTP '+response.status);const chunks=[];let total=0;for await(const chunk of response.body){total+=chunk.length;if(total>200*1024*1024)throw Error('動画が200MBを超えています');chunks.push(chunk);}const data=Buffer.concat(chunks),metadata=mp4Metadata(data);fs.writeFileSync(destination+'.part',data);fs.renameSync(destination+'.part',destination);return metadata;
}
