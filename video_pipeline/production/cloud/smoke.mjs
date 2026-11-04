import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {ensureVoicevox,speakerCatalog,synthesizeLine} from '../voice.mjs';
import {editor} from '../voice_editor.mjs';
import {mp4Metadata} from '../../fal_compare/media.mjs';
const dir='/tmp/goen-cloud-smoke';fs.mkdirSync(dir,{recursive:true});fs.copyFileSync(process.env.VIDEO_FONT_FILE,dir+'/font.ttf');
const engine=await ensureVoicevox();const catalog=await speakerCatalog(new URL(engine.base));const lines=[];
for(const [i,speakerId,text]of [[0,2,'みるくです！'],[1,3,'もーちゃんだよ！']]){const r=await synthesizeLine({base:new URL(engine.base),catalog,character:{name:'検証',voice:{speakerId,speedScale:1}},text});const file=dir+'/line-'+i+'.wav';fs.writeFileSync(file,r.data);lines.push({file,durationSeconds:r.durationSeconds,text,characterName:'検証'});}
const edit=editor(dir);edit.preflight();edit.narration(lines,'narration.wav');execFileSync(process.env.FFMPEG_PATH,['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','color=c=blue:s=720x1280:r=24','-t','5','-c:v','libx264','-pix_fmt','yuv420p',dir+'/raw.mp4']);edit.scene({raw:'raw.mp4',audio:'narration.wav',title:'クラウド動作確認',lines,duration:5,index:1,output:'scene.mp4'});const m=mp4Metadata(fs.readFileSync(dir+'/scene.mp4'));if(m.width!==720||m.height!==1280||m.audioTracks!==1)throw Error('Cloud editor output mismatch');
console.log(JSON.stringify({passed:true,engineVersion:engine.version,voices:[2,3],width:m.width,height:m.height,duration:m.durationSeconds,audioTracks:m.audioTracks,paidApiCalls:0}));
