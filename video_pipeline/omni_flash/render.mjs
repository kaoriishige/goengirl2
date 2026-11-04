import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
export function findFfmpeg(){const configured=process.env.FFMPEG_PATH;if(configured)return configured;const bundled='C:/Users/user/AppData/Local/Programs/Python/Python313/Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v7.1.exe';return fs.existsSync(bundled)?bundled:'ffmpeg';}
export function renderer(directory,ffmpeg=findFfmpeg()){
 const run=args=>execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-y',...args],{cwd:directory,stdio:['ignore','pipe','pipe'],timeout:300000});
 const text=(name,value)=>{fs.writeFileSync(path.join(directory,name),String(value).replace(/(.{16})/gu,'$1\n'));return `drawtext=fontfile=font.ttf:textfile=${name}:expansion=none:fontsize=36:fontcolor=white:borderw=3:bordercolor=black:x=(w-tw)/2`;};
 const normalize='scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,setsar=1';
 return {
  preflight(){run(['-version']);},
  composite(background,character,output){run(['-i',background,'-i',character,'-filter_complex',`[0:v]${normalize}[bg];[1:v]scale=280:-1[char];[bg][char]overlay=W-w-20:H-h-80`,'-frames:v','1','-update','1',output]);},
  silent(raw,output){
   let info='';try{execFileSync(ffmpeg,['-hide_banner','-i',raw],{cwd:directory,encoding:'utf8',stdio:['ignore','pipe','pipe']});}catch(error){info=String(error.stderr||'');}
   const match=info.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);const duration=match?Number(match[1])*3600+Number(match[2])*60+Number(match[3]):0;
   if(duration<9.5)throw Error('生成映像が10秒に達していません。課金済み素材を保持して停止します。');
   run(['-i',raw,'-map','0:v:0','-an','-vf',normalize+',fps=24,tpad=stop_mode=clone:stop_duration=10','-t','10','-c:v','libx264','-preset','fast','-crf','20','-pix_fmt','yuv420p',output]);},
  scene(video,audio,title,narration,index,output){const filters=[text('title-'+index+'.txt',title)+':y=50',text('subtitle-'+index+'.txt',narration)+':y=h-th-90'];run(['-i',video,'-i',audio,'-map','0:v:0','-map','1:a:0','-vf',filters.join(','),'-af','apad','-t','10','-c:v','libx264','-preset','fast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-ar','48000','-ac','2',output]);},
  hook(image,hook,output){run(['-loop','1','-framerate','24','-i',image,'-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-vf',normalize+','+text('hook.txt',hook)+':y=(h-th)/2','-t','2','-c:v','libx264','-preset','fast','-pix_fmt','yuv420p','-c:a','aac',output]);},
  final(parts,bgm,output){fs.writeFileSync(path.join(directory,'concat.txt'),parts.map(p=>"file '"+p+"'").join('\n'));run(['-f','concat','-safe','0','-i','concat.txt','-stream_loop','-1','-i',bgm,'-filter_complex','[1:a]volume=0.08[music];[0:a][music]amix=inputs=2:duration=first:normalize=0[a]','-map','0:v:0','-map','[a]','-c:v','copy','-c:a','aac','-movflags','+faststart',output]);},
  thumbnail(video,output){run(['-i',video,'-frames:v','1','-update','1',output]);}
 };
}
