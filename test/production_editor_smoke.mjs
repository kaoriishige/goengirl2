import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import * as requireChild from 'node:child_process';
import {execFileSync} from 'node:child_process';
import {editor} from '../video_pipeline/production/voice_editor.mjs';
import {findFfmpeg} from '../video_pipeline/omni_flash/render.mjs';
import {mp4Metadata} from '../video_pipeline/fal_compare/media.mjs';
const root=path.resolve('scratch/production_audio_test');fs.mkdirSync(root,{recursive:true});fs.copyFileSync('C:/Windows/Fonts/msgothic.ttc',path.join(root,'font.ttf'));const ffmpeg=findFfmpeg();const run=args=>execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-y',...args],{cwd:root,stdio:['ignore','pipe','pipe'],timeout:120000});
run(['-f','lavfi','-i','color=c=teal:s=180x320:r=24','-f','lavfi','-i','sine=frequency=1200:duration=5','-t','5','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','native.mp4']);run(['-f','lavfi','-i','anullsrc=r=48000:cl=mono','-t','5','-c:a','pcm_s16le','voicevox-silence.wav']);
editor(root).scene({raw:'native.mp4',audio:'voicevox-silence.wav',title:'音声分離テスト',lines:[],duration:5,index:1,output:'result.mp4'});const result=await new Promise((resolve,reject)=>{const {execFile}=requireChild;execFile(ffmpeg,['-hide_banner','-i','result.mp4','-af','volumedetect','-f','null','-'],{cwd:root,encoding:'utf8',timeout:120000},(error,stdout,stderr)=>error?reject(error):resolve(stderr));});

const max=Number(result.match(/max_volume: (-?[0-9.]+) dB/)[1]);assert.ok(max<-80,'Generator audio must never enter final narration');const metadata=mp4Metadata(fs.readFileSync(path.join(root,'result.mp4')));assert.equal(metadata.width,720);assert.equal(metadata.height,1280);assert.ok(Math.abs(metadata.durationSeconds-5)<.2);console.log('PASS: actual FFmpeg edit discards audible generator tone and maps only the supplied narration WAV; 5s 720x1280 output');
