import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createHash} from 'node:crypto';
const root=path.resolve(import.meta.dirname,'../../.tools/voicevox-0.26.0');fs.mkdirSync(root,{recursive:true});
const file=path.join(root,'voicevox_engine-windows-cpu-0.26.0.7z.001');const expected='8684e1aa6b856c9fb51720552b4f2d5068e094bc3d0b104467dee20b76f99992';
if(fs.existsSync(path.join(root,'engine/.extracted'))&&fs.existsSync(path.join(root,'engine/windows-cpu/run.exe'))){console.log('Verified VOICEVOX installation already prepared: '+root);process.exit(0);}
const disk=fs.statfsSync(root);const required=fs.existsSync(file)?800*1024*1024:2.7*1024*1024*1024;if(disk.bavail*disk.bsize<required)throw Error('Not enough free space for official VOICEVOX setup. Need about 2.7 GiB before download.');
if(!fs.existsSync(file)){
 const r=await fetch('https://github.com/VOICEVOX/voicevox_engine/releases/download/0.26.0/voicevox_engine-windows-cpu-0.26.0.7z.001');if(!r.ok||!r.body)throw Error('Official VOICEVOX download failed: '+r.status);
 let total=0,next=100*1024*1024;const stream=Readable.fromWeb(r.body);stream.on('data',chunk=>{total+=chunk.length;if(total>=next){console.log('Official VOICEVOX download: '+Math.round(total/1024/1024)+' MiB');next+=100*1024*1024;}});
 await pipeline(stream,fs.createWriteStream(file+'.part'));fs.renameSync(file+'.part',file);
}
const checksum=createHash('sha256');for await(const chunk of fs.createReadStream(file))checksum.update(chunk);if(checksum.digest('hex')!==expected)throw Error('VOICEVOX archive checksum mismatch. Do not execute.');console.log('Official VOICEVOX 0.26.0 archive SHA-256 verified: '+file);

const engine=path.join(root,'engine');if(!fs.existsSync(path.join(engine,'.extracted'))){
 const seven=process.env.SEVEN_ZIP_PATH||'C:/Program Files/7-Zip/7z.exe';if(!fs.existsSync(seven))throw Error('7-Zip executable is required to unpack official engine');
 const listing=execFileSync(seven,['l','-slt','-sccUTF-8',file],{encoding:'utf8'});let entries=false;for(const line of listing.split(/\r?\n/)){if(line==='----------'){entries=true;continue;}if(!entries||!line.startsWith('Path = '))continue;const name=line.slice(7);if(name===file)continue;if(name.split(/[\\/]/).includes('..')||/^[A-Za-z]:|^[/\\]/.test(name))throw Error('Unsafe path in official archive');}
 fs.mkdirSync(engine,{recursive:true});execFileSync(seven,['x',file,'-o'+engine,'-y','-bso0','-bsp0','-xr!*.vvm'],{stdio:['ignore','pipe','pipe'],timeout:300000});execFileSync(seven,['x',file,'windows-cpu/model/0.vvm','-o'+engine,'-y','-bso0','-bsp0'],{stdio:['ignore','pipe','pipe'],timeout:300000});fs.writeFileSync(path.join(engine,'.extracted'),expected);console.log('Official engine + model 0 (speaker 2/3) extracted: '+engine);if(!process.argv.includes('--keep-archive')){fs.unlinkSync(file);console.log('Removed verified installer archive created by this setup to recover disk space');}
}
