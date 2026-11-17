import {createHash,createHmac,timingSafeEqual} from "node:crypto";
import {userKey} from "./store.mjs";
export const CHARACTERS=["狩野みるく","那須乃つつじ","大俵ちか"];
export const PLANS={free:{name:"無料会員",price:0,talkDaily:5,alarms:3},supporter:{name:"ご縁メイト会員",price:480,talkDaily:30,alarms:10},cocreation:{name:"ご縁アンバサダー会員",price:980,talkDaily:100,alarms:30}};
export const fail=(message,status=400,code="invalid_request")=>{throw Object.assign(Error(message),{status,code});};
export const jstDay=time=>new Date(time+9*3600000).toISOString().slice(0,10);
export function formatMemberId(uid=""){
 if(typeof uid!=="string"||!uid)return null;
 const hex=createHash("sha256").update("goen-member-id:"+uid).digest("hex").slice(0,8).toUpperCase();
 return `GOEN-${hex.slice(0,4)}-${hex.slice(4,8)}`;
}
const lineSessionSecret=(env={})=>env.LINE_LOGIN_CHANNEL_SECRET||env.STRIPE_WEBHOOK_SECRET||env.OPENAI_API_KEY||"goengirl-95ce6-line-member-session-v1";
export function createLineSessionToken(uid,env={},now=Date.now()){
 const cleanUid=typeof uid==="string"&&uid.startsWith("line_")?uid:"line_"+createHash("sha256").update(String(uid||now)).digest("hex").slice(0,32);
 const payload=Buffer.from(JSON.stringify({uid:cleanUid,iat:Math.floor(now/1000),exp:Math.floor(now/1000)+86400*365})).toString("base64url");
 const sig=createHmac("sha256",lineSessionSecret(env)).update(payload).digest("base64url");
 return `goen_line.${payload}.${sig}`;
}
export function verifyLineSessionToken(token,env={},now=Date.now()){
 if(typeof token!=="string"||!token.startsWith("goen_line."))return null;
 const parts=token.split(".");if(parts.length!==3)return null;
 const [,payload,sig]=parts;
 const expected=createHmac("sha256",lineSessionSecret(env)).update(payload).digest("base64url");
 if(sig.length!==expected.length||!timingSafeEqual(Buffer.from(sig),Buffer.from(expected)))return null;
 try{
  const data=JSON.parse(Buffer.from(payload,"base64url"));
  if(typeof data.uid!=="string"||!data.uid.startsWith("line_")||!data.exp||data.exp<=now/1000)return null;
  return {sub:data.uid,goen_line_member:true,firebase:{sign_in_provider:"custom"}};
 }catch{return null;}
}
export function currentPlan(state,now=Date.now()) {const s=state?.subscription;return s?.status==="active"&&s.paidUntil>now&&["supporter","cocreation"].includes(s.plan)?s.plan:"free";}
export function publicState(state={},now=Date.now(),uid=null){
 const plan=currentPlan(state,now),limit=PLANS[plan],used=state.usage?.date===jstDay(now)?state.usage.talk||0:0;
 const memberId=state.memberId||state.profile?.memberId||(uid?formatMemberId(uid):null);
 const profile=state.profile?{...state.profile,...(memberId?{memberId}:{})}:null;
 return {memberId,profile,plan,planName:limit.name,talk:{used,limit:limit.talkDaily,remaining:Math.max(0,limit.talkDaily-used),resetTimeZone:"Asia/Tokyo"},alarms:state.alarms||[],alarmLimit:limit.alarms,subscription:state.subscription?{status:state.subscription.status,paidUntil:state.subscription.paidUntil,cancelAtPeriodEnd:!!state.subscription.cancelAtPeriodEnd}:null};
}
export async function saveAlarm(repo,uid,input,now=Date.now()){
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time||""))fail("時刻を選択してください。");
 if(!CHARACTERS.includes(input.character))fail("キャラクターを選択してください。");
 if(typeof input.label!=="string"||input.label.length>60)fail("アラーム名は60文字以内です。");
 if(typeof input.id!=="string"||!/^[a-zA-Z0-9-]{8,80}$/.test(input.id))fail("アラームIDが不正です。");
 return repo.atomic(userKey(uid),state=>{
  const alarms=state.alarms||[],index=alarms.findIndex(a=>a.id===input.id),planId=currentPlan(state,now),limit=PLANS[planId].alarms;
  if(index<0&&alarms.length>=limit)fail("アラームの登録上限です。ランクアップで登録数を増やせます。",429,"alarm_limit");
  const scene=["morning","notice","night"].includes(input.scene)?input.scene:"morning";
  const repeat=["daily","weekdays","weekends","once"].includes(input.repeat)?input.repeat:"daily";
  const loop=input.loop!==false;
  const customText=planId!=="free"&&typeof input.customText==="string"?input.customText.trim().slice(0,120):"";
  const alarm={id:input.id,time:input.time,character:input.character,label:input.label.trim()||"ご縁アラーム",scene,repeat,loop,...(customText?{customText}:{}),enabled:input.enabled!==false};
  if(index<0)alarms.push(alarm);else alarms[index]=alarm;state.alarms=alarms;
  return publicState(state,now,uid);
 });
}
export async function removeAlarm(repo,uid,id,now=Date.now()){return repo.atomic(userKey(uid),s=>{s.alarms=(s.alarms||[]).filter(a=>a.id!==id);return publicState(s,now,uid);});}
export async function reserveTalk(repo,uid,id,hash,now=Date.now()){
 return repo.atomic(userKey(uid),s=>{
  const requests=s.talkRequests||{};
  if(requests[id]){if(requests[id].hash!==hash)fail("同じ送信IDで違う内容は送信できません。",409);if(requests[id].status==="done")return {cached:requests[id].reply};fail("前の送信を処理中です。しばらくお待ちください。",409,"talk_pending");}
  const date=jstDay(now);if(s.usage?.date!==date)s.usage={date,talk:0};
  if(s.usage.talk>=PLANS[currentPlan(s,now)].talkDaily)fail("今日のトーク回数を使い切りました。明日またはランクアップでお楽しみください。",429,"talk_limit");
  if(Object.values(requests).some(r=>r.status==="pending"&&now-r.at<120000))fail("前の返信を待ってから送信してください。",409,"talk_pending");
  s.usage.talk++;requests[id]={hash,status:"pending",date,at:now};
  s.talkRequests=Object.fromEntries(Object.entries(requests).sort((a,b)=>b[1].at-a[1].at).slice(0,60));return {reserved:true};
 });
}
export async function finishTalk(repo,uid,id,{reply,error},now=Date.now()){
 return repo.atomic(userKey(uid),s=>{const req=s.talkRequests?.[id];if(!req||req.status!=="pending")return publicState(s,now,uid);
  if(error){if(s.usage?.date===req.date)s.usage.talk=Math.max(0,s.usage.talk-1);delete s.talkRequests[id];}
  else{req.status="done";req.reply=reply;}return publicState(s,now,uid);
 });
}
