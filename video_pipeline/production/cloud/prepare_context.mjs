import fs from 'node:fs';
import path from 'node:path';
import {ROOT} from '../plan.mjs';
// A fresh allowlisted context: never copy .env, .git, customer records or outputs.
const target=path.join(ROOT,'scratch/cloud_production_context');
if(fs.existsSync(target))throw Error('Context exists; choose a new preparation directory or inspect it first.');
fs.mkdirSync(target,{recursive:true});
for(const file of ['package.json','package-lock.json','video_pipeline/production','video_pipeline/fal_compare','video_pipeline/omni_flash','video_pipeline/registry','netlify/edge-functions/admin-access.mjs','assets/production_characters','assets/bgm_default.mp3','assets/goengirl-video-logo.png']){
 const destination=path.join(target,file);fs.mkdirSync(path.dirname(destination),{recursive:true});fs.cpSync(path.join(ROOT,file),destination,{recursive:true,filter:source=>!/(?:^|[\\/])(?:node_modules|\.env(?:\..*)?|outputs|deliverables|scratch)(?:[\\/]|$)/.test(path.relative(path.join(ROOT,'video_pipeline'),source))});
}
console.log(target);
