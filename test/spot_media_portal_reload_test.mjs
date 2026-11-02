import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const code=readFileSync(new URL('../spot/spot.js',import.meta.url),'utf8');
const begin=code.indexOf('async function verifyToken()'),end=code.indexOf('\n}',begin)+2;
const fn=code.slice(begin,end);
const record={spot_id:'SECOND_DEVICE',management_token:'test-private-token',name:'test',assets:[{url:'https://example.test/original.png'}]};
async function check(deleted=false,networkFail=false){let local=null,rendered=false,error=null,queries=0;
 const db={collection:()=>({doc:()=>({get:async()=>({exists:true,data:()=>({deleted_ids:deleted?[record.spot_id]:[]})})}),where:(field,op,token)=>{assert.equal(field,'management_token');assert.equal(token,record.management_token);queries++;return {limit:()=>({get:async()=>{if(networkFail)throw new Error('offline');return {empty:false,docs:[{data:()=>record}]};}})};}})};
 const context={window:{GoenFirebase:{db}},currentToken:record.management_token,OPERATOR_INFO:{},findStoredSpotByToken:()=>local,upsertStoredSpot:async(value,options)=>{assert.equal(options.localOnly,true);local=value;},renderSpotView:()=>{rendered=true;},populateProfileForm(){},renderExistingSpotAssets(){},setupDropzone(){},showError:(title,message)=>{error={title,message};}};
 vm.createContext(context);vm.runInContext(fn,context);await context.verifyToken();return {rendered,error,queries};}
assert.equal((await check()).rendered,true);assert.equal((await check(true)).rendered,false);assert.ok((await check(true)).error.message.includes('削除'));
const offline=await check(false,true);assert.equal(offline.rendered,false);assert.ok(offline.error.message.includes('接続'));
console.log('PASS: empty-cache device retrieves its record by exact management token, deleted records denied, network errors reported');
