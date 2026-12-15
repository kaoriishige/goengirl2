import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {findFfmpeg} from '../omni_flash/render.mjs';
const DEFAULT_LOGO_PATH=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../assets/goengirl-video-logo.png');
export function editor(directory,ffmpeg=findFfmpeg(),{width=720,height=1280,logoPath=DEFAULT_LOGO_PATH}={}){
 const run=args=>execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-y',...args],{cwd:directory,stdio:['ignore','pipe','pipe'],timeout:300000});
 if(![width,height].every(v=>Number.isInteger(v)&&v>=16&&v<=4096&&v%2===0))throw Error('Invalid output dimensions');
 const normalize=`scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=24`;
 const hasLogo=Boolean(logoPath&&fs.existsSync(logoPath));
 const logoW=Math.max(40,Math.round(width*0.45));
 const logoPadX=Math.round(width*0.025);
 const logoPadY=Math.round(height*0.018);
 const titleY=hasLogo?String(Math.round(height*0.165)):'55';
 const label=(file,text,y,size=30)=>{fs.writeFileSync(path.join(directory,file),String(text).replace(/(.{18})/gu,'$1\n'));return `drawtext=fontfile=font.ttf:textfile=${file}:expansion=none:fontsize=${size}:fontcolor=white:borderw=2:bordercolor=black:x=(w-tw)/2:y=${y}:box=1:boxcolor=black@0.25:boxborderw=8`;};
 return {
  preflight(){run(['-version']);},
  narration(lines,output){
   const args=[],filters=[],inputs=[];let current=0;
   lines.forEach((line,index)=>{args.push('-i',line.file);filters.push(`[${index}:a]aformat=sample_rates=48000:channel_layouts=mono,adelay=${Math.round(current*1000)}:all=1[a${index}]`);inputs.push(`[a${index}]`);line.startSeconds=current;line.endSeconds=current+line.durationSeconds;current=line.endSeconds+.12;});
   filters.push(inputs.join('')+`amix=inputs=${lines.length}:duration=longest:normalize=0[out]`);run([...args,'-filter_complex',filters.join(';'),'-map','[out]','-c:a','pcm_s16le','-ar','48000','-ac','1',output]);return current-.12;
  },
  scene({raw,audio,title,lines,duration,index,output,nativeAudio=false}){
   const filters=[normalize,label('title-'+index+'.txt',title,titleY,32)];
   lines.forEach((line,i)=>filters.push(label(`sub-${index}-${i}.txt`,line.characterName+'：'+line.text,'h-th-65',28)+`:enable='between(t,${line.startSeconds.toFixed(3)},${line.endSeconds.toFixed(3)})'`));
   if(nativeAudio){
    if(hasLogo){
     const fc=`[0:v]${filters.join(',')}[vbase];[1:v]scale=${logoW}:-1[vlogo];[vbase][vlogo]overlay=W-w-${logoPadX}:${logoPadY}:format=auto[vout]`;
     run(['-i',raw,'-i',logoPath,'-filter_complex',fc,'-map','[vout]','-map','0:a:0?','-t',String(duration),'-c:v','libx264','-preset','fast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-ar','48000','-ac','2','-movflags','+faststart',output]);
     return;
    }
    run(['-i',raw,'-map','0:v:0','-map','0:a:0?','-vf',filters.join(','),'-t',String(duration),'-c:v','libx264','-preset','fast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-ar','48000','-ac','2','-movflags','+faststart',output]);
    return;
   }
   // Never map the video generator's audio. The only audio input is the VOICEVOX WAV.
   if(hasLogo){
    const fc=`[0:v]${filters.join(',')}[vbase];[2:v]scale=${logoW}:-1[vlogo];[vbase][vlogo]overlay=W-w-${logoPadX}:${logoPadY}:format=auto[vout]`;
    run(['-i',raw,'-i',audio,'-i',logoPath,'-filter_complex',fc,'-map','[vout]','-map','1:a:0','-af','apad','-t',String(duration),'-c:v','libx264','-preset','fast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-ar','48000','-ac','2','-movflags','+faststart',output]);
    return;
   }
   run(['-i',raw,'-i',audio,'-map','0:v:0','-map','1:a:0','-vf',filters.join(','),'-af','apad','-t',String(duration),'-c:v','libx264','-preset','fast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-ar','48000','-ac','2','-movflags','+faststart',output]);
  },
  hook({image,text,seconds=2,output='hook.mp4'}){
   const baseFilter=normalize+','+label('hook.txt',text,'260',38);
   if(hasLogo){
    const fc=`[0:v]${baseFilter}[vbase];[2:v]scale=${logoW}:-1[vlogo];[vbase][vlogo]overlay=W-w-${logoPadX}:${logoPadY}:format=auto[vout]`;
    run(['-loop','1','-framerate','24','-i',image,'-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-i',logoPath,'-filter_complex',fc,'-map','[vout]','-map','1:a:0','-t',String(seconds),'-c:v','libx264','-preset','fast','-pix_fmt','yuv420p','-c:a','aac','-ar','48000','-ac','2',output]);
    return;
   }
   run(['-loop','1','-framerate','24','-i',image,'-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-vf',baseFilter,'-t',String(seconds),'-c:v','libx264','-preset','fast','-pix_fmt','yuv420p','-c:a','aac','-ar','48000','-ac','2',output]);
  },
  finish({parts,bgm,output='review.mp4'}){fs.writeFileSync(path.join(directory,'parts.txt'),parts.map(file=>"file '"+file+"'").join('\n'));const args=['-f','concat','-safe','0','-i','parts.txt'];if(bgm){args.push('-stream_loop','-1','-i',bgm,'-filter_complex','[1:a]volume=0.055[bgm];[0:a][bgm]amix=inputs=2:duration=first:normalize=0[a]','-map','0:v:0','-map','[a]');}else args.push('-map','0:v:0','-map','0:a:0');run([...args,'-c:v','copy','-c:a','aac','-ar','48000','-ac','2','-movflags','+faststart',output]);},
  thumbnail(video,output='thumbnail.png'){run(['-i',video,'-frames:v','1','-update','1',output]);}
 };
}
