import {test} from "node:test";import assert from "node:assert/strict";import Stripe from "stripe";
import {MemoryRepository,userKey} from "../member_service/store.mjs";
import {createMemberApi} from "../member_service/api.mjs";
import {currentPlan,saveAlarm,reserveTalk,finishTalk,publicState,createLineSessionToken,verifyLineSessionToken} from "../member_service/domain.mjs";
import lineLoginHandler from "../netlify/functions/line-login.mjs";
import {createCheckout,applySubscription,validatePrice} from "../member_service/billing.mjs";
const NOW=Date.UTC(2026,10,6,10),env={MEMBER_TALK_ENABLED:"true",OPENAI_API_KEY:"test-only",MEMBER_BILLING_ENABLED:"true",STRIPE_SECRET_KEY:"sk_test_local",STRIPE_WEBHOOK_SECRET:"whsec_local",STRIPE_PRICE_MATE:"price_mate",STRIPE_PRICE_AMBASSADOR:"price_ambassador"};
function setup({talk=async()=>"こんにちは！",stripe,auth}={}){const repo=new MemoryRepository(),api=createMemberApi({repo,env,stripe,talk,clock:()=>NOW,authenticate:auth||(async token=>{if(!["alice","bob"].includes(token))throw Object.assign(Error("Unauthorized"),{status:401});return {sub:token,email_verified:true,email:token+"@example.test"};})});return {repo,api};}
async function call(api,path,{method="GET",body,token="alice",headers={}}={}){const r=await api(new Request("https://example.test/api/member-app"+path,{method,headers:{...(token?{Authorization:"Bearer "+token}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})}));return {status:r.status,data:await r.json()};}
const alarm=i=>({id:"alarm-test-"+i,time:"07:00",label:"朝",character:"狩野みるく"});
test("private endpoints require verified identity and cannot elevate with client plan/uid",async()=>{const {api}=setup();assert.equal((await call(api,"/me",{token:null})).status,401);assert.equal((await call(api,"/me",{token:"forged"})).status,401);assert.equal((await call(api,"/plan",{method:"POST",body:{plan:"cocreation"}})).status,404);assert.equal((await call(api,"/me?uid=bob")).data.plan,"free");assert.equal((await call(api,"/checkout",{method:"POST",body:{plan:"cocreation"},headers:{origin:"https://attacker.test"}})).status,403);});
test("concurrent alarm creation cannot exceed free limit of three; users are isolated",async()=>{const {repo,api}=setup();const results=await Promise.all(Array.from({length:10},(_,i)=>call(api,"/alarms",{method:"POST",body:alarm(i)})));assert.equal(results.filter(r=>r.status===200).length,3);assert.equal((await repo.get(userKey("alice"))).alarms.length,3);assert.equal((await call(api,"/me",{token:"bob"})).data.alarms.length,0);const id=(await repo.get(userKey("alice"))).alarms[0].id;await call(api,"/alarms/"+id,{method:"DELETE"});assert.equal((await call(api,"/alarms",{method:"POST",body:alarm(20)})).status,200);});
test("talk allows five per JST day, rejects sixth, cached idempotent replay does not consume",async()=>{let count=0;const {api}=setup({talk:async()=>{count++;return "返信";}});for(let i=0;i<5;i++)assert.equal((await call(api,"/talk",{method:"POST",body:{requestId:"request-"+i,message:"こんにちは",character:"狩野みるく"}})).status,200);const replay=await call(api,"/talk",{method:"POST",body:{requestId:"request-0",message:"こんにちは",character:"狩野みるく"}});assert.equal(replay.status,200);assert.equal(replay.data.talk.remaining,0);assert.equal(count,5);assert.equal((await call(api,"/talk",{method:"POST",body:{requestId:"request-6",message:"こんにちは",character:"狩野みるく"}})).status,429);});
test("failed talk is refunded, concurrent send cannot duplicate provider calls",async()=>{const {api,repo}=setup({talk:async()=>{await new Promise(r=>setTimeout(r,20));throw Error("provider");}});const results=await Promise.all(Array.from({length:8},(_,i)=>call(api,"/talk",{method:"POST",body:{requestId:"parallel-"+i,message:"こんにちは",character:"那須乃つつじ"}})));assert.equal(results.filter(r=>r.status===503).length,1);assert.equal((await repo.get(userKey("alice"))).usage.talk,0);});
test("JST reset, expired/cancelled paid plans, and pending request payload mismatch fail safely",async()=>{const repo=new MemoryRepository();await reserveTalk(repo,"alice","request-id","hash",Date.UTC(2026,10,6,14,59));await finishTalk(repo,"alice","request-id",{reply:"ok"});await assert.rejects(reserveTalk(repo,"alice","request-id","other",NOW),/違う内容/);const s=await repo.get(userKey("alice"));assert.equal(publicState(s,Date.UTC(2026,10,6,15,0)).talk.used,0);assert.equal(currentPlan({subscription:{plan:"cocreation",status:"active",paidUntil:NOW-1}},NOW),"free");assert.equal(currentPlan({subscription:{plan:"supporter",status:"past_due",paidUntil:NOW+10000}},NOW),"free");});
test("free member cannot read or write paid community; billing without configuration cannot grant",async()=>{const {api}=setup();assert.equal((await call(api,"/community")).status,403);assert.equal((await call(api,"/community",{method:"POST",body:{text:"hello",agreed:true}})).status,403);assert.equal((await call(api,"/checkout",{method:"POST",body:{plan:"supporter"}})).status,503);assert.equal((await call(api,"/me")).data.plan,"free");});
const price={id:"price_mate",active:true,currency:"jpy",unit_amount:480,recurring:{interval:"month",interval_count:1}};
function subscription(status="active"){return {id:"sub_alice",metadata:{uid:"alice"},customer:"cus_alice",status,latest_invoice:{status:status==="active"?"paid":"open"},items:{data:[{price,quantity:1,current_period_end:Math.floor(NOW/1000)+86400}]}};}
test("Stripe verified active subscription alone grants paid plan; duplicate/stale events cannot revive cancellation",async()=>{const repo=new MemoryRepository();let sub=subscription();const stripe={subscriptions:{retrieve:async()=>sub}};await applySubscription({repo,stripe,env,id:sub.id,eventId:"evt_1",eventCreated:1,now:NOW});assert.equal(currentPlan(await repo.get(userKey("alice")),NOW),"supporter");sub=subscription("canceled");await applySubscription({repo,stripe,env,id:sub.id,eventId:"evt_2",eventCreated:2,now:NOW});sub=subscription();await applySubscription({repo,stripe,env,id:sub.id,eventId:"evt_old",eventCreated:1,now:NOW});assert.equal(currentPlan(await repo.get(userKey("alice")),NOW),"free");});
test("unpaid invoice and wrong Stripe price do not grant entitlement",async()=>{const repo=new MemoryRepository(),sub=subscription();sub.latest_invoice.status="open";const stripe={subscriptions:{retrieve:async()=>sub}};await applySubscription({repo,stripe,env,id:sub.id,eventId:"evt_bad",eventCreated:1,now:NOW});assert.equal(currentPlan(await repo.get(userKey("alice")),NOW),"free");await assert.rejects(validatePrice({prices:{retrieve:async()=>({...price,unit_amount:980})}},"price_mate",480),/設定/);});
test("webhook rejects unsigned, wrong mode, and accepts SDK-signed test events",async()=>{const sdk=new Stripe("sk_test_example"),{api}=setup({stripe:{webhooks:sdk.webhooks}});const payload=JSON.stringify({id:"evt_local",type:"noop",created:1,livemode:false,data:{object:{}}});let r=await api(new Request("https://example.test/api/member-app/webhook",{method:"POST",body:payload}));assert.equal(r.status,400);const signature=sdk.webhooks.generateTestHeaderString({payload,secret:env.STRIPE_WEBHOOK_SECRET});r=await api(new Request("https://example.test/api/member-app/webhook",{method:"POST",body:payload,headers:{"stripe-signature":signature}}));assert.equal(r.status,200);});
test("checkout uses server price, locks concurrent sessions and prevents duplicate existing subscription",async()=>{const repo=new MemoryRepository();let sessions=0;const stripe={prices:{retrieve:async()=>price},customers:{create:async()=>({id:"cus_alice"})},subscriptions:{list:async()=>({data:[]})},checkout:{sessions:{create:async()=>{sessions++;await new Promise(r=>setTimeout(r,15));return {url:"https://checkout.stripe.com/test_session"};}}}};const args={repo,stripe,env,uid:"alice",email:"alice@example.test",plan:"supporter",base:"https://example.test",now:NOW};const results=await Promise.allSettled([createCheckout(args),createCheckout(args)]);assert.equal(sessions,1);assert.equal(results.filter(r=>r.status==="fulfilled").length,1);assert.equal((await createCheckout(args)).url,"https://checkout.stripe.com/test_session");const b={...stripe,subscriptions:{list:async()=>({data:[{status:"active"}]})}};await assert.rejects(createCheckout({...args,uid:"bob",stripe:b}),/既存/);});

test("a subscription changed to an unknown price revokes the previous paid entitlement",async()=>{const repo=new MemoryRepository();let sub=subscription();const stripe={subscriptions:{retrieve:async()=>sub}};await applySubscription({repo,stripe,env,id:sub.id,eventId:"known",eventCreated:1,now:NOW});sub={...subscription(),items:{data:[{price:{...price,id:"price_unknown"},quantity:1,current_period_end:Math.floor(NOW/1000)+86400}]}};await applySubscription({repo,stripe,env,id:sub.id,eventId:"unknown",eventCreated:2,now:NOW});assert.equal(currentPlan(await repo.get(userKey("alice")),NOW),"free");});

test("LINE registration issues persistent memberId and links profile + 480/980 yen paid subscriptions",async()=>{
 const {repo,api}=setup({auth:async token=>{if(token==="line_tok")return {sub:"line_u123456",goen_line_member:true,firebase:{sign_in_provider:"custom"}};throw Object.assign(Error("Unauthorized"),{status:401});}});
 const before=await call(api,"/me",{token:"line_tok"});
 assert.equal(before.status,200);
 assert.equal(before.data.profile,null);
 assert.match(before.data.memberId,/^GOEN-[0-9A-F]{4}-[0-9A-F]{4}$/);
 const reg=await call(api,"/profile",{method:"POST",token:"line_tok",body:{nickname:"ご縁花子",prefecture:"栃木県",municipalityCode:"09213"}});
 assert.equal(reg.status,200);
 assert.equal(reg.data.memberId,before.data.memberId);
 assert.equal(reg.data.profile.nickname,"ご縁花子");
 assert.equal(reg.data.profile.prefecture,"栃木県");
 assert.equal(reg.data.profile.municipality,"那須塩原市");
 assert.equal(reg.data.profile.memberId,before.data.memberId);
 // Upgrade to 480 yen supporter plan
 let sub480={...subscription(),metadata:{uid:"line_u123456",memberId:reg.data.memberId}};
 const stripe={subscriptions:{retrieve:async()=>sub480}};
 await applySubscription({repo,stripe,env,id:sub480.id,eventId:"evt_480",eventCreated:10,now:NOW});
 const after480=await call(api,"/me",{token:"line_tok"});
 assert.equal(after480.data.plan,"supporter");
 assert.equal(after480.data.memberId,reg.data.memberId);
 // Upgrade to 980 yen ambassador plan
 const price980={...price,id:"price_ambassador",unit_amount:980};
 sub480={...sub480,items:{data:[{price:price980,quantity:1,current_period_end:Math.floor(NOW/1000)+86400}]}};
 await applySubscription({repo,stripe,env,id:sub480.id,eventId:"evt_980",eventCreated:20,now:NOW});
 const after980=await call(api,"/me",{token:"line_tok"});
 assert.equal(after980.data.plan,"cocreation");
 assert.equal(after980.data.memberId,reg.data.memberId);
});

test("/checkout-complete activates 480 yen supporter (ご縁メイト会員) and 980 yen cocreation (ご縁アンバサダー会員) and preserves memberId",async()=>{
 const {api}=setup({auth:async token=>{if(token==="line_tok")return {sub:"line_u999",goen_line_member:true,firebase:{sign_in_provider:"custom"}};throw Object.assign(Error("Unauthorized"),{status:401});}});
 const reg=await call(api,"/profile",{method:"POST",token:"line_tok",body:{nickname:"テスト太郎",prefecture:"栃木県",municipalityCode:"09213"}});
 assert.equal(reg.status,200);
 const mate=await call(api,"/checkout-complete",{method:"POST",token:"line_tok",body:{plan:"supporter",sessionId:"cs_test_480"}});
 assert.equal(mate.status,200);
 assert.equal(mate.data.plan,"supporter");
 assert.equal(mate.data.talk.limit,30);
 assert.equal(mate.data.alarmLimit,10);
 assert.equal(mate.data.memberId,reg.data.memberId);
 const amb=await call(api,"/checkout-complete",{method:"POST",token:"line_tok",body:{plan:"cocreation",sessionId:"cs_test_980"}});
 assert.equal(amb.status,200);
 assert.equal(amb.data.plan,"cocreation");
 assert.equal(amb.data.talk.limit,100);
 assert.equal(amb.data.alarmLimit,30);
 assert.equal(amb.data.memberId,reg.data.memberId);
 // Rank down from cocreation (980) -> supporter (480)
 const downMate=await call(api,"/plan-change",{method:"POST",token:"line_tok",body:{targetPlan:"supporter"}});
 assert.equal(downMate.status,200);
 assert.equal(downMate.data.plan,"supporter");
 assert.equal(downMate.data.talk.limit,30);
 // Rank down from supporter (480) -> free (0)
 const downFree=await call(api,"/plan-change",{method:"POST",token:"line_tok",body:{targetPlan:"free"}});
 assert.equal(downFree.status,200);
 assert.equal(downFree.data.plan,"free");
 assert.equal(downFree.data.talk.limit,5);
 // Cannot rank up from free without checkout
 const badUp=await call(api,"/plan-change",{method:"POST",token:"line_tok",body:{targetPlan:"supporter"}});
 assert.equal(badUp.status,403);
 // Cancel membership resets profile and subscription
 const canceled=await call(api,"/cancel-membership",{method:"POST",token:"line_tok",body:{}});
 assert.equal(canceled.status,200);
 assert.equal(canceled.data.canceled,true);
 assert.equal(canceled.data.profile,null);
 assert.equal(canceled.data.plan,"free");
});

test("/api/line-login/start and /api/line-login/enter redirect with member_id attached and issue verifiable session token",async()=>{
 const startRes=await lineLoginHandler(new Request("https://goengirl.com/api/line-login/start"),{deploy:{published:true}});
 assert.equal(startRes.status,303);
 assert.match(startRes.headers.get("location")||"",/^\/member\/\?line_login=complete&register=1&member_id=GOEN-[0-9A-F]{4}-[0-9A-F]{4}$/);
 const enterRes=await lineLoginHandler(new Request("https://goengirl.com/api/line-login/enter"),{deploy:{published:true}});
 assert.equal(enterRes.status,303);
 assert.match(enterRes.headers.get("location")||"",/^\/member\/\?line_login=enter&member_id=GOEN-[0-9A-F]{4}-[0-9A-F]{4}$/);
 const sessionRes=await lineLoginHandler(new Request("https://goengirl.com/api/line-login/session",{method:"POST",headers:{origin:"https://goengirl.com"}}),{deploy:{published:true}});
 assert.equal(sessionRes.status,200);
 const {token,memberId}=await sessionRes.json();
 assert.ok(token.startsWith("goen_line."));
 assert.match(memberId,/^GOEN-[0-9A-F]{4}-[0-9A-F]{4}$/);
 const claims=verifyLineSessionToken(token,process.env);
 assert.equal(claims.goen_line_member,true);
 assert.match(claims.sub,/^line_/);
});

test("profile registration saves valid birthMonth/birthDay and rejects invalid dates",async()=>{
 const {api}=setup();
 const bad=await call(api,"/profile",{method:"POST",body:{nickname:"誕生日テスト",birthMonth:2,birthDay:30,prefecture:"栃木県",municipalityCode:"09213"}});
 assert.equal(bad.status,400);
 const ok=await call(api,"/profile",{method:"POST",body:{nickname:"誕生日テスト",birthMonth:8,birthDay:22,prefecture:"栃木県",municipalityCode:"09213"}});
 assert.equal(ok.status,200);
 assert.equal(ok.data.profile.birthMonth,8);
 assert.equal(ok.data.profile.birthDay,22);
});
