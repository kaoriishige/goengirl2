import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {ROOT,readJson,atomic} from './plan.mjs';
import {editor} from './voice_editor.mjs';
import {findFfmpeg} from '../omni_flash/render.mjs';
import {mp4Metadata} from '../fal_compare/media.mjs';
const source=path.join(ROOT,'deliverables/production/253f76e2e8f3b61cabd6dc51'),state=readJson(path.join(source,'state.json'));
const directory=path.join(ROOT,'deliverables/production/hotel-small-moo-lipsync-v2');if(fs.existsSync(path.join(directory,'review.mp4')))throw Error('Revision already exists; do not overwrite the review');fs.mkdirSync(directory,{recursive:true});
const characters=state.plan.characters.map(c=>({...c,...(c.id==='moo-chan'?{heightRatio:.23}:{} )}));
const lines=structuredClone(state.scenes[1].lines);for(const l of lines){fs.copyFileSync(path.join(source,l.file),path.join(directory,l.file));l.file=path.join(directory,l.file);}
const config={background:state.plan.photos[0],directory,characters,lines,duration:5,ffmpeg:findFfmpeg()};atomic(path.join(directory,'animation.json'),config);
const python=process.env.PYTHON_PATH||'C:/Users/user/AppData/Local/Programs/Python/Python313/python.exe';const output=execFileSync(python,[path.join(ROOT,'video_pipeline/production/talking_sprites.py'),path.join(directory,'animation.json')],{encoding:'utf8',timeout:180000});console.log(output.trim());
fs.copyFileSync(path.join(source,'font.ttf'),path.join(directory,'font.ttf'));const edit=editor(directory);edit.narration(lines,'narration-1.wav');edit.scene({raw:'talking-raw.mp4',audio:'narration-1.wav',title:state.plan.name,lines,duration:5,index:1,output:'scene-1.mp4'});
edit.hook({image:'frame-0.png',text:state.plan.hook,seconds:2});edit.finish({parts:['hook.mp4','scene-1.mp4'],bgm:state.plan.bgm});edit.thumbnail('review.mp4');
const rig=readJson(path.join(directory,'mouth-timeline.json')),metadata=mp4Metadata(fs.readFileSync(path.join(directory,'review.mp4')));assert.equal(metadata.width,720);assert.equal(metadata.height,1280);assert.equal(metadata.audioTracks,1);assert.ok(metadata.durationSeconds>7&&metadata.durationSeconds<7.2);
for(const id of ['karino-milk','moo-chan']){const own=lines.find(l=>l.characterId===id);assert.ok(rig.timeline.some(f=>f.mouths[id]>0));assert.ok(rig.timeline.every(f=>f.seconds>=own.startSeconds&&f.seconds<own.endSeconds||f.mouths[id]===0),'The idle actor must never talk');}
const old=readJson(path.join(source,'composite-1.png.json')).placements.find(c=>c.id==='moo-chan'),moo=rig.placements.find(c=>c.id==='moo-chan');assert.ok(moo.height<old.height*.75);
atomic(path.join(directory,'verification.json'),{metadata,method:rig.method,cowOldHeight:old.height,cowNewHeight:moo.height,paidApiCalls:0,originalReviewUnchanged:true,onlyCurrentSpeakerMovesMouth:true,status:'awaiting_review'});
fs.writeFileSync(path.join(directory,'README.txt'),'2D口パク比較版。元動画を上書きせず、同じVOICEVOX音声を再利用。口は音声振幅に連動する2Dアニメーションです。生成AIの新規映像・音素連動のニューラルリップシンクではありません。モーちゃんを縮小。追加有料API呼び出し0。承認前のテストです。');
console.log('PASS: both mouths move only during their own narration, reduced cow, original voice audio reused, 7s 720x1280 video, zero paid API calls');console.log(path.join(directory,'review.mp4'));
