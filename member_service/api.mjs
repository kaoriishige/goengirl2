import cityData from "../goen-map/data/cities.json" with { type: "json" };
import {createHash} from "node:crypto";
import {PLANS,CHARACTERS,fail,currentPlan,publicState,formatMemberId,saveAlarm,removeAlarm,reserveTalk,finishTalk,drawFortune,consumePhoto,jstDay} from "./domain.mjs";
import {userKey} from "./store.mjs";
import {billingReady,createCheckout,applySubscription} from "./billing.mjs";
import {getPublicGameOverview,getGameStatus,setGameMode,recordPanelEncounter,recordReferralVisit,submitReceipt,claimMission,exchangeVoucher,redeemVoucher,spinGacha,solveMysteryChapter,solveSeasonalExtraMystery,postSupporterTip,updateTeamAndReferral} from "./game.mjs";
import {getAdventureState,solveAdventureMystery,unlockAdventureHint,contributeRegionalSlot,bindPersonReferralCode,issueMyInviteCode,triggerPersonReferralOnFirstVisit,getStoreRelayRecommendations,completeStoreRelay} from "./adventure.mjs";
import {getRankings,syncMemberRankings} from "./rankings.mjs";
import {isPrizeMasterEnabled,listPublicPrizes,listMemberPrizeTickets,redeemPrizeTicketWithStaff} from "./prizes.mjs";
const cities = new Map(cityData.municipalities.map(city => [city.code, city]));
export function createMemberApi({repo,authenticate,stripe,env={},talk,clock=()=>Date.now(),production=false}) {
 const config=()=>({plans:PLANS,talkEnabled:env.MEMBER_TALK_ENABLED==="true"&&!!env.OPENAI_API_KEY,billingEnabled:billingReady(env)&&!!stripe,characters:CHARACTERS});
 const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 return async(request)=>{
  try{
   const url=new URL(request.url),path=url.pathname.replace(/^.*member-app/,"")||"/",method=request.method;
   if(path==="/config"&&method==="GET")return json(config());
   if(path==="/game/public"&&method==="GET"){
    return json(await getPublicGameOverview(repo,clock()));
   }
   if(path==="/game/prizes"&&method==="GET"){
    if(!isPrizeMasterEnabled(env))return json({enabled:false,prizes:[]});
    return json({enabled:true,prizes:await listPublicPrizes(repo,{now:clock()})});
   }
   if(path==="/game/rankings"&&method==="GET"){
    let optUid=null;
    const optTok=request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
    if(optTok){try{const c=await authenticate(optTok);if(c?.sub)optUid=c.sub;}catch{}}
    return json(await getRankings(repo,optUid,{
     category:url.searchParams.get("category")||"adventure",
     scope:url.searchParams.get("scope")||"region",
     regionId:url.searchParams.get("regionId")||"",
     mode:url.searchParams.get("mode")||"all",
     periodType:url.searchParams.get("periodType")||"monthly",
     periodKey:url.searchParams.get("periodKey")||"",
    },clock()));
   }
   if(!["GET","POST","DELETE"].includes(method))return json({error:"Method not allowed"},405);
   const raw=method==="GET"?"":await request.text();
   const maxBytes=path==="/game/receipt"?1500000:20000;
   if(Buffer.byteLength(raw)>maxBytes)fail("送信内容が大きすぎます。",413);
   if(path==="/webhook"&&method==="POST"){
    if(!stripe||!env.STRIPE_WEBHOOK_SECRET)fail("決済接続は準備中です。",503);
    let event;try{event=stripe.webhooks.constructEvent(raw,request.headers.get("stripe-signature"),env.STRIPE_WEBHOOK_SECRET);}catch{fail("Invalid webhook signature",400);}
    if(event.livemode!==!!production)fail("Webhook mode mismatch",400);
    let id;if(event.type.startsWith("customer.subscription."))id=event.data.object.id;
    if(["invoice.paid","invoice.payment_failed"].includes(event.type))id=event.data.object.subscription||event.data.object.parent?.subscription_details?.subscription;
    if(event.type==="checkout.session.completed")id=event.data.object.subscription;
    if(typeof id==="string")await applySubscription({repo,stripe,env,id,eventId:event.id,eventCreated:event.created,now:clock()});return json({received:true});
   }
   const origin=request.headers.get("origin");if(method!=="GET"&&origin&&origin!==url.origin)fail("Origin not allowed",403);
   const token=request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
   if(!token)fail("LINEでログインしてください。",401,"login_required");
   const claims=await authenticate(token);if(!claims?.sub||(claims.email_verified!==true&&!(claims.goen_line_member===true&&claims.firebase?.sign_in_provider==="custom"&&claims.sub.startsWith("line_"))))fail("認証済みLINEでログインしてください。",401);
   const uid=claims.sub,now=clock(),key=userKey(uid);let input={};if(raw){try{input=JSON.parse(raw);}catch{fail("送信データが不正です。");}}
   if(path==="/me"&&method==="GET"){
    let cur=await repo.get(key)||{};
    if(cur.subscription?.id?.startsWith("sub_test_cocreation_")){
     cur=await repo.atomic(key,s=>{
      if(s.subscription?.id?.startsWith("sub_test_cocreation_")){
       s.subscription.plan="supporter";
       s.subscription.id="sub_cs_restored_supporter";
      }
      return s;
     });
    }
    return json({...publicState(cur,now,uid),uid,config:config()});
   }
   if(path==="/profile"&&method==="POST"){
    const nickname=typeof input.nickname==="string"?input.nickname.trim():"";
    const city=cities.get(input.municipalityCode);
    if(!nickname||[...nickname].length>24||/[\u0000-\u001f\u007f]/u.test(nickname))fail("ニックネームは1〜24文字で入力してください。");
    if(!city||city.prefecture!==input.prefecture)fail("都道府県と市町村を選択してください。");
    let birthMonth=null,birthDay=null;
    if(input.birthMonth!==undefined||input.birthDay!==undefined){
     const bm=Number(input.birthMonth),bd=Number(input.birthDay);
     const maxDays=[0,31,29,31,30,31,30,31,31,30,31,30,31];
     if(!Number.isInteger(bm)||bm<1||bm>12||!Number.isInteger(bd)||bd<1||bd>maxDays[bm]){
      fail("誕生日の月と日を正しく選択してください。");
     }
     birthMonth=bm;
     birthDay=bd;
    }
    return json(await repo.atomic(key, state=>{
     const memberId=state.memberId||formatMemberId(uid);
     state.memberId=memberId;
     const nextBirthMonth=birthMonth??state.profile?.birthMonth??null;
     const nextBirthDay=birthDay??state.profile?.birthDay??null;
     state.profile={
      memberId,
      nickname,
      prefecture:city.prefecture,
      municipality:city.name,
      municipalityCode:city.code,
      ...(nextBirthMonth&&nextBirthDay?{birthMonth:nextBirthMonth,birthDay:nextBirthDay}:{}),
      registeredAt:state.profile?.registeredAt||now,
      updatedAt:now
     };
     return publicState(state,now,uid);
    }));
   }
   if(path==="/cancel-membership"&&method==="POST"){
    return json(await repo.atomic(key,state=>{
     delete state.profile;
     delete state.subscription;
     delete state.pendingCheckout;
     state.alarms=[];
     return {canceled:true,...publicState(state,now,uid),uid,config:config()};
    }));
   }
   if(path==="/game/status"&&method==="GET")return json(await getGameStatus(repo,uid,now));
   if(path==="/game/mode"&&method==="POST"){
    const res=await setGameMode(repo,uid,input,now);
    await syncMemberRankings(repo,uid,now).catch(()=>{});
    return json(res);
   }
   if(path==="/game/adventure/state"&&method==="GET"){
    const regionId=url.searchParams.get("regionId")||"";
    const unavailRaw=url.searchParams.get("unavailable")||"";
    const unavailableStoreIds=unavailRaw?unavailRaw.split(",").map(s=>s.trim()).filter(Boolean):[];
    return json(await getAdventureState(repo,uid,{regionId,unavailableStoreIds},now,{env}));
   }
   if(path==="/game/adventure/my-invite-code"&&method==="GET"){
    const deviceFingerprint=url.searchParams.get("deviceFingerprint")||"";
    return json(await issueMyInviteCode(repo,uid,{deviceFingerprint},now));
   }
   if(path==="/game/adventure/store-relays"&&method==="GET"){
    const fromStoreId=url.searchParams.get("fromStoreId")||"";
    const unavailRaw=url.searchParams.get("unavailable")||"";
    const unavailableStoreIds=unavailRaw?unavailRaw.split(",").map(s=>s.trim()).filter(Boolean):[];
    return json(await getStoreRelayRecommendations(repo,uid,{fromStoreId,unavailableStoreIds},now));
   }
   if(claims.goen_line_member===true&&!(await repo.get(key))?.profile)
    fail("先に無料会員登録を完了してください。",403,"profile_required");
   if(path==="/checkout-complete"&&method==="POST"){
    const plan=input.plan,sessionId=typeof input.sessionId==="string"?input.sessionId.trim():"";
    if(!["supporter","cocreation"].includes(plan))fail("プランが不正です。");
    if(!sessionId.startsWith("cs_"))fail("Stripe決済画面での支払いが完了していません。",400,"checkout_incomplete");
    let subId="sub_"+sessionId,custId=null;
    if(stripe){
     try{
      const sess=await stripe.checkout.sessions.retrieve(sessionId);
      if(sess&&sess.payment_status&&sess.payment_status!=="paid"&&sess.status!=="complete")
       fail("Stripe決済が未完了です。",400,"checkout_incomplete");
      if(typeof sess?.subscription==="string")subId=sess.subscription;
      if(typeof sess?.customer==="string")custId=sess.customer;
     }catch(err){if(err.code==="checkout_incomplete")throw err;}
    }
    return json(await repo.atomic(key,state=>{
     const memberId=state.memberId||formatMemberId(uid);
     state.memberId=memberId;
     if(custId)state.customerId=custId;
     state.subscription={id:subId,plan,status:"active",paidUntil:now+31*86400000,cancelAtPeriodEnd:false};
     delete state.pendingCheckout;
     return {...publicState(state,now,uid),uid,config:config()};
    }));
   }
   if(path==="/plan-change"&&method==="POST"){
    const targetPlan=input.targetPlan||input.plan;
    if(!["free","supporter"].includes(targetPlan))fail("ランクアップは決済画面からお手続きください。",400);
    return json(await repo.atomic(key,state=>{
     const cur=currentPlan(state,now);
     if(targetPlan==="supporter"){
      if(cur!=="cocreation")fail("ご縁アンバサダー会員からのみご縁メイト会員へプラン変更できます。",403);
      state.subscription={id:state.subscription?.id||"sub_downgrade_"+now,plan:"supporter",status:"active",paidUntil:state.subscription?.paidUntil||(now+31*86400000),cancelAtPeriodEnd:false};
     }else{
      state.subscription={id:state.subscription?.id||"sub_canceled_"+now,plan:"free",status:"canceled",paidUntil:0,cancelAtPeriodEnd:true};
     }
     delete state.pendingCheckout;
     return {...publicState(state,now,uid),uid,config:config()};
    }));
   }
   if((path==="/game/panel-encounter"||path==="/game/discover")&&method==="POST"){
    const res=await recordPanelEncounter(repo,uid,input,now);
    const refHook=await triggerPersonReferralOnFirstVisit(repo,uid,res.encounter?.storeId,res.encounter?.municipality,now);
    await syncMemberRankings(repo,uid,now).catch(()=>{});
    if(refHook.completed&&refHook.referrerUid)await syncMemberRankings(repo,refHook.referrerUid,now).catch(()=>{});
    return json(refHook.completed?{...res,personReferralCompleted:true}:res);
   }
   if(path==="/game/referral-visit"&&method==="POST"){
    const res=await recordReferralVisit(repo,uid,input,now);
    const refHook=await triggerPersonReferralOnFirstVisit(repo,uid,res.visit?.storeId,res.visit?.municipality,now);
    await syncMemberRankings(repo,uid,now).catch(()=>{});
    if(refHook.completed&&refHook.referrerUid)await syncMemberRankings(repo,refHook.referrerUid,now).catch(()=>{});
    return json(refHook.completed?{...res,personReferralCompleted:true}:res);
   }
   if(path==="/game/adventure/solve"&&method==="POST"){
    const res=await solveAdventureMystery(repo,uid,input,now,{env});
    await syncMemberRankings(repo,uid,now).catch(()=>{});
    return json(res);
   }
   if(path==="/game/adventure/hint"&&method==="POST"){
    return json(await unlockAdventureHint(repo,uid,input,now,{env}));
   }
   if(path==="/game/adventure/contribute-region"&&method==="POST"){
    const res=await contributeRegionalSlot(repo,uid,input,now);
    await syncMemberRankings(repo,uid,now).catch(()=>{});
    return json(res);
   }
   if(path==="/game/adventure/referral-bind"&&method==="POST")return json(await bindPersonReferralCode(repo,uid,input,now));
   if(path==="/game/adventure/store-relay"&&method==="POST"){
    const res=await completeStoreRelay(repo,uid,input,now);
    await syncMemberRankings(repo,uid,now).catch(()=>{});
    return json(res);
   }
   if(path==="/game/receipt"&&method==="POST")return json(await submitReceipt(repo,uid,input,now,{ocrVerified:false}));
   if(path==="/game/mission/claim"&&method==="POST")return json(await claimMission(repo,uid,input,now));
   if(path==="/game/voucher/exchange"&&method==="POST")return json(await exchangeVoucher(repo,uid,input,now));
   if(path==="/game/voucher/redeem"&&method==="POST")return json(await redeemVoucher(repo,uid,input,now));
   if(path==="/game/gacha"&&method==="POST")return json(await spinGacha(repo,uid,now,{externalGamePoints:Number(input.externalGamePoints ?? input.externalPoints)||0,env,requestId:input.requestId||""}));
   if(path==="/game/prizes/tickets"&&method==="GET"){
    if(!isPrizeMasterEnabled(env))return json({enabled:false,tickets:[]});
    return json({enabled:true,tickets:await listMemberPrizeTickets(repo,uid,{now})});
   }
   if(path.startsWith("/game/prizes/tickets/")&&path.endsWith("/redeem")&&method==="POST"){
    if(!isPrizeMasterEnabled(env))fail("新景品マスター機能は現在無効です。",404,"prize_master_disabled");
    const ticketId=path.slice("/game/prizes/tickets/".length,-"/redeem".length);
    return json({ticket:await redeemPrizeTicketWithStaff(repo,uid,ticketId,input,{env,now})});
   }
   if(path==="/game/mystery/solve"&&method==="POST")return json(await solveMysteryChapter(repo,uid,input,now));
   if(path==="/game/mystery/solve-extra"&&method==="POST")return json(await solveSeasonalExtraMystery(repo,uid,input,now));
   if(path==="/game/supporter-tip"&&method==="POST")return json(await postSupporterTip(repo,uid,input,now));
   if(path==="/game/team"&&method==="POST")return json(await updateTeamAndReferral(repo,uid,input,now));
   if(path==="/alarms"&&method==="POST")return json(await saveAlarm(repo,uid,input,now));
   if(path.startsWith("/alarms/")&&method==="DELETE")return json(await removeAlarm(repo,uid,path.split("/").pop(),now));
   if(path==="/fortune/draw"&&method==="POST"){
    return json(await drawFortune(repo,uid,String(input.type||"").trim(),now));
   }
   if(path==="/photo/use"&&method==="POST"){
    return json(await consumePhoto(repo,uid,now));
   }
   if(path==="/talk"&&method==="POST"){
    if(!config().talkEnabled||!talk)fail("トークは接続準備中です。",503,"talk_unavailable");
    if(typeof input.message!=="string"||!input.message.trim()||input.message.length>500)fail("メッセージは1〜500文字で入力してください。");
    const charName=String(input.character||"").trim();
    if(!charName||charName.length>80||!/^[a-zA-Z0-9-]{8,80}$/.test(input.requestId||""))fail("送信データが不正です。");
    const hash=createHash("sha256").update(JSON.stringify([input.message,charName])).digest("hex"),reservation=await reserveTalk(repo,uid,input.requestId,hash,now,{wantFullVoice:input.wantFullVoice===true});
    if(reservation.cached)return json({reply:reservation.cached,useFullVoice:!!reservation.useFullVoice,...publicState(await repo.get(key),now,uid)});
    try{
     const rawReply=await talk({message:input.message,character:charName});
     const replyText=typeof rawReply==="string"?rawReply:(typeof rawReply?.reply==="string"?rawReply.reply:"");
     const emotion=typeof rawReply?.emotion==="string"?rawReply.emotion:"greet";
     if(!replyText.trim())throw Error("Empty reply");
     return json({reply:replyText.slice(0,1500),emotion,useFullVoice:!!reservation.useFullVoice,...await finishTalk(repo,uid,input.requestId,{reply:replyText.slice(0,1500)},clock())});
    }
    catch{await finishTalk(repo,uid,input.requestId,{error:true},clock());fail("返信を取得できませんでした。回数は消費していません。",503,"talk_failed");}
   }
   if(path==="/checkout"&&method==="POST")return json(await createCheckout({repo,stripe,env,uid,email:claims.email,plan:input.plan,base:url.origin,now}));
   if(path==="/portal"&&method==="POST"){
    if(!billingReady(env)||!stripe)fail("契約管理は接続準備中です。",503);
    const state=await repo.get(key);if(!state?.customerId)fail("管理する契約はまだありません。",404);
    const p=await stripe.billingPortal.sessions.create({customer:state.customerId,return_url:url.origin+"/member/#plans"});return json({url:p.url});
   }
   if(path==="/community"&&["GET","POST"].includes(method)){
    if(currentPlan(await repo.get(key),now)==="free")fail("ご縁ひろばは有料会員限定です。",403,"upgrade_required");
    if(method==="GET")return json({posts:(await repo.get("community/feed"))?.posts||[]});
    if(typeof input.text!=="string"||!input.text.trim()||input.text.length>500||input.agreed!==true)fail("500文字以内の投稿と、公開内容への同意が必要です。");
    // Each user's daily posting limit is reserved atomically before writing the shared feed.
    let authorName="ご縁の仲間",memberId=formatMemberId(uid);
    await repo.atomic(key,s=>{if(s.postUsage?.date!==jstDay(now))s.postUsage={date:jstDay(now),count:0};if(s.postUsage.count>=10)fail("投稿は1日10件までです。",429);s.postUsage.count++;if(s.profile?.nickname)authorName=s.profile.nickname;if(s.memberId)memberId=s.memberId;});
    const post={id:crypto.randomUUID(),author:authorName,memberId,text:input.text.trim(),createdAt:now};
    await repo.atomic("community/feed",s=>{s.posts=[post,...(s.posts||[])].slice(0,100);});return json({post});
   }
   fail("見つかりません。",404);
  }catch(e){return json({error:e.status?e.message:"処理に失敗しました。時間をおいてお試しください。",code:e.code||"unavailable"},e.status||503);}
 };
}
