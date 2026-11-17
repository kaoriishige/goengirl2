const $=s=>document.querySelector(s);
const CONTENTS=[
 ["map","GO!!縁マップ","🗺️","現在地と一緒に街を歩こう","利用できます","#dff2f6"],
 ["cards","ご縁カード","🎴","お気に入りのカードを見よう","プレビュー","#fbe5ed"],
 ["stamps","ご縁スタンプラリー","🌸","巡って、集めて、思い出に","準備中","#e5f2dc"],
 ["hiroba","ご縁ひろば","🌈","全国の仲間とつながろう","有料会員","#fce8e1"],
 ["talk","ご縁トーク","💬","推しとの会話を楽しもう","無料5回/日","#eee6fa"],
 ["alarm","ご縁アラーム","⏰","気持ちのよい朝を始めよう","無料3件","#fff0cf"],
 ["wallpaper","ご縁まちうけ","📱","スマホを推し色に！","プレビュー","#e0f1ed"],
 ["gacha","ご縁がちゃ","🎁","新しいご縁に出会おう","準備中","#fbe9d7"],
 ["drama","ご縁ドラマ","🎬","あなたの街のご縁物語","準備中","#e9e9f8"]
];
const CHARACTERS=[{name:"狩野みるく",image:"../assets/touch/milk-moo.webp"},{name:"那須乃つつじ",image:"../assets/touch/tsutsuji.webp"},{name:"大俵ちか",image:"../assets/touch/chika.webp"}];
let plans={free:{name:"無料会員",price:0,talkDaily:5,alarms:3},supporter:{name:"ご縁メイト会員",price:480,talkDaily:30,alarms:10},cocreation:{name:"ご縁アンバサダー会員",price:980,talkDaily:100,alarms:30}};
let config={plans,talkEnabled:false,billingEnabled:false},currentUser=null,lineSessionUser=null,forceOpenRegistration=false,pendingCheckoutComplete=null,state=null,auth=null,currentView="home",alarmEnabled=false,talkBusy=false,authGeneration=0;
const isAdminPreview=new URLSearchParams(location.search).get("admin_preview")==="goen_staff_only";
const sounded=new Set();
function parseLineSessionToken(token){
 if(typeof token!=="string"||!token.startsWith("goen_line."))return null;
 try{
  const [,payload]=token.split(".");
  const b64=payload.replace(/-/g,"+").replace(/_/g,"/");
  const data=JSON.parse(atob(b64));
  if(typeof data.uid==="string"&&data.uid.startsWith("line_"))return {uid:data.uid,displayName:null,getIdToken:async()=>token};
 }catch{}
 return null;
}
function el(tag,text,attrs={}){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);return n;}
function notice(message){$("#app-notice").textContent=message;$("#app-notice").hidden=!message;}
async function request(path,{method="GET",body,publicRequest=false}={}){
 const user=currentUser,headers={"Content-Type":"application/json"};
 if(!publicRequest){if(!user)throw Object.assign(Error("LINEでログインすると利用できます。"),{status:401});headers.Authorization="Bearer "+await user.getIdToken();}
 const response=await fetch("/api/member-app"+path,{method,headers,...(body?{body:JSON.stringify(body)}:{}),cache:"no-store"});
 const data=await response.json().catch(()=>({error:"通信を確認してください。"}));
 if(!publicRequest&&currentUser?.uid!==user.uid)throw Error("ログイン状態が変わりました。再度操作してください。");
 if(!response.ok)throw Object.assign(Error(data.error||"処理に失敗しました。"),{status:response.status,code:data.code});
 return data;
}
function applyState(data){
 state={...(state||{}),...data};
 if(data.config){config=data.config;plans=config.plans;}
 if(state?.profile){
  try{localStorage.setItem("goen_member_registered","1");}catch{}
 }
 const memberId=state?.memberId||state?.profile?.memberId;
 if(memberId){
  const url=new URL(location.href);
  if(url.searchParams.get("member_id")!==memberId){
   url.searchParams.set("member_id",memberId);
   history.replaceState(null,"",url);
  }
 }
 renderState();
}
function syncAccessGate(){
 const gate=$("#unregistered-gate"),form=$("#registration-form");
 if(!gate||!form)return;
 gate.hidden=true;
 form.hidden=false;
}
async function completeCheckoutAndReturn(plan,sessionId=""){
 if(!["supporter","cocreation"].includes(plan)||!currentUser)return;
 const completed=await request("/checkout-complete",{method:"POST",body:{plan,sessionId}});
 try{localStorage.removeItem("goen_pending_checkout_plan");}catch{}
 applyState(completed);
 location.hash="home";
 showView();
 const label=plan==="cocreation"?"ご縁アンバサダー会員（月額980円）":"ご縁メイト会員（月額480円）";
 notice(`🎉 決済が完了し、「${label}」としてアプリに戻りました！（会員ID: ${completed.memberId||completed.profile?.memberId||"連携済"}）`);
}
async function refresh(){if(!currentUser)return;const generation=authGeneration;try{
 if(pendingCheckoutComplete){
  const {plan,sessionId}=pendingCheckoutComplete;
  pendingCheckoutComplete=null;
  await completeCheckoutAndReturn(plan,sessionId);
  return;
 }
 const data=await request("/me");if(generation===authGeneration){
 applyState(data);
 if(forceOpenRegistration){
  forceOpenRegistration=false;
  document.documentElement.classList.add("registration-first");
  syncAccessGate();
  openRegistration(generation);
 }else if(data.profile){
  document.documentElement.classList.remove("registration-first");
 }
}}catch(e){if(generation===authGeneration){notice(e.message);if(forceOpenRegistration){forceOpenRegistration=false;document.documentElement.classList.add("registration-first");syncAccessGate();openRegistration(generation);}}}}
let rewardsRequest = 0;
async function refreshRewards() {
 const requestId = ++rewardsRequest;
 const user = currentUser;
 const balances = document.querySelectorAll("[data-point-balance]");
 const status = $("#earned-wallpaper-status");
 const gallery = $("#earned-wallpapers");
 const setBalance = value => balances.forEach(node => { node.textContent = value; });
 if (!user) {
  setBalance("0P");
  $("#checkin-balance-hint").hidden = false;
  status.textContent = "ログインして表示";
  gallery.replaceChildren();
  return;
 }
 try {
  const response = await fetch("/api/goen-map/history", {
   headers: { Authorization: "Bearer " + await user.getIdToken() },
   cache: "no-store",
  });
  if (!response.ok) throw new Error("ポイント情報を取得できませんでした。");
  const data = await response.json();
  if (requestId !== rewardsRequest) return;
  if (!Number.isFinite(data.points)) throw new Error("ポイント残高を確認できませんでした。");
  setBalance(data.points.toLocaleString("ja-JP") + "P");
  $("#checkin-balance-hint").hidden = true;
  gallery.replaceChildren();
  for (const stamp of data.stamps || []) {
   const wallpaper = stamp.wallpaper;
   if (!wallpaper || typeof wallpaper.url !== "string" ||
       (!wallpaper.url.startsWith("https://goengirl.com/assets/") &&
        !wallpaper.url.startsWith("https://goengirl.com/api/store-wallpaper"))) continue;
   const name = wallpaper.name || "店舗キャラクター";
   const link = el("a", undefined, { class: "character-button", href: wallpaper.url, target: "_blank", rel: "noopener" });
   link.append(el("img", undefined, { src: wallpaper.url, alt: name, loading: "lazy" }),
    el("strong", name), el("span", "壁紙を開く"));
   gallery.append(link);
  }
  status.textContent = gallery.childElementCount ? "" : "獲得した壁紙はまだありません。";
 } catch {
  if (requestId !== rewardsRequest) return;
  setBalance("取得できませんでした");
  $("#checkin-balance-hint").hidden = true;
  status.textContent = "獲得した壁紙を取得できませんでした。";
  gallery.replaceChildren();
 }
}
function renderState(){
 const plan=state?.plan||"free",policy=plans[plan],memberId=state?.memberId||state?.profile?.memberId||null;
 $("#header-plan").textContent=currentUser?(state?policy.name:"確認中"):"無料会員";
 $("#home-user").textContent=currentUser?(state?.profile?.nickname||currentUser.displayName||"ご縁の仲間")+"さん"+(memberId?`（会員ID: ${memberId}）`:"")+"、こんにちは！":"まずはマップとカードを見てみよう";
 $("#home-usage").textContent=state?`今日のトーク 残り${state.talk.remaining}/${state.talk.limit}回 ｜ アラーム ${state.alarms.length}/${state.alarmLimit}件` : "無料：トーク1日5回・アラーム登録3件";
 $("#talk-counter").textContent=state?`本日残り ${state.talk.remaining} / ${state.talk.limit} 回`:"無料：1日5回まで";
 $("#talk-availability").textContent=config.talkEnabled?"1回の送信につき1回分です。返信失敗時は回数を戻します。":"トークはAPI接続準備中です。接続後に会話できるようになります。";
 $("#alarm-counter").textContent=state?`${state.alarms.length} / ${state.alarmLimit} 件登録`:"無料：3件まで登録";
 $("#profile-name").textContent=state?.profile?.nickname||currentUser?.displayName||currentUser?.email||"ログインして会員証を表示";
 if($("#profile-member-id"))$("#profile-member-id").textContent=memberId?"会員ID："+memberId:currentUser?"会員ID：確認中":"会員ID：未発行（LINE無料登録で付与）";
 if($("#profile-member-url")){
  $("#profile-member-url").hidden=!memberId;
  $("#profile-member-url").textContent=memberId?`会員入室URL：https://goengirl.com/member/?member_id=${memberId}`:"";
 }
 if($("#profile-location"))$("#profile-location").textContent=state?.profile?`登録地域：${state.profile.prefecture} ${state.profile.municipality}`:currentUser?"登録地域：未設定（下のボタンから登録できます）":"登録地域：未設定";
 if($("#profile-edit"))$("#profile-edit").hidden=!currentUser;
 $("#profile-plan").textContent=state?policy.name:currentUser?"会員情報の確認中":"未ログイン";
 $("#profile-status").textContent=state?(state.profile?`認証済みの会員情報です。（${memberId||"会員ID連携済"}）`:"ニックネーム・都道府県・市町村を登録すると会員証が完成します。"):"ログインして会員情報を表示します。";
 $("#login").textContent=currentUser?"ログアウト":"LINEで無料登録・ログイン";
 $("#talk-upgrade").hidden=!state||state.talk.remaining>0;
 $("#alarm-upgrade").hidden=!state||state.alarms.length<state.alarmLimit;
 renderAlarms();renderPlans();renderCommunityGate();
}
function renderTiles(){const box=$("#content-buttons");for(const [id,name,icon,tagline,status,color]of CONTENTS){const a=el("a",undefined,{href:"#"+id,class:"content-button","data-content":id});a.style.setProperty("--tile-color",color);a.append(el("span",status,{class:"tile-status"}),el("span",icon,{class:"tile-icon","aria-hidden":"true"}),el("strong",name),el("small",tagline));box.append(a);}}
function showView(){
 let target=location.hash.slice(1)||"home";target=({"section-goen-map":"map","section-plans":"plans"})[target]||target;
 if(!document.getElementById("view-"+target))target="home";
 const old=currentView;currentView=target;
 for(const section of document.querySelectorAll(".app-view"))section.hidden=section.id!=="view-"+target;
 for(const a of document.querySelectorAll(".app-bottom a")){if(a.hash==="#"+target)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");}
 if(old==="map"&&target!=="map")setMemberMapExpanded(false);
 const frame=$("#member-map-frame");if(target==="map"&&frame.getAttribute("src")!=="../goen-map/")frame.src="../goen-map/";else if(old==="map"&&target!=="map")frame.src="about:blank";
 if(target==="hiroba")loadCommunity();
 if(["home","profile","wallpaper","checkin"].includes(target))refreshRewards();
 window.scrollTo({top:0,behavior:"instant"});
}
function imageGallery(container,wallpaper=false){for(const char of CHARACTERS){const b=el("button",undefined,{class:"character-button",type:"button"});b.append(el("strong",char.name),el("img",undefined,{src:char.image,alt:char.name+"の公式キャラクター画像",loading:"lazy"}),el("span",wallpaper?"画像をプレビュー":"カードイメージを見る"));b.onclick=()=>{$("#image-title").textContent=char.name;$("#image-preview").src=char.image;$("#image-preview").alt=char.name;$("#image-dialog").showModal();};$(container).append(b);}}
function renderPlans(){
 const active=state?.plan||"free",box=$("#plan-grid");box.replaceChildren();
 const features={free:["マップ・店舗紹介動画","基本キャラクターカード・スタンプラリー","チェックイン・ポイント獲得（準備中）","トーク：1日5回","アラーム：3件まで登録","ご縁まちうけ・ご縁ドラマ・基本会員証"],supporter:["無料会員の全機能","ご縁ひろば参加","会員限定コンテンツ（準備中）","特別なキャラクターコンテンツ（準備中）"],cocreation:["ご縁メイト会員の全機能","新企画への投票（準備中）","共同企画（準備中）","スペシャルキャラクターコンテンツ（準備中）"]};
 const isProd=location.origin==="https://goengirl.com";
 for(const [id,p]of Object.entries(plans)){
  const card=el("article",undefined,{class:"plan-card"+(state&&id===active?" current":"")}),price=el("div",String(p.price),{class:"plan-price"});price.append(el("small",p.price?"円 / 月・税込":"円"));
  card.append(el("span",id==="free"?"基本機能はずっと無料！":id==="supporter"?"もっとご縁を楽しもう！":"未来を一緒につくろう！",{class:"hint"}),el("h2",p.name),price);
  const list=el("ul");for(const feature of features[id])list.append(el("li",feature));card.append(list);
  if(id!=="free")card.append(el("p",`トーク1日${p.talkDaily}回・アラーム${p.alarms}件（初期設定）`,{class:"hint"}));
  const isRankDown=(id==="free"&&active!=="free")||(id==="supporter"&&active==="cocreation");
  const btnLabel=state&&id===active?"ご利用中":id==="free"?(active!=="free"?"⬇ 無料会員（0円）へランクダウン":"無料で楽しむ"):isRankDown?"⬇ ご縁メイト会員（480円）へランクダウン":(config.billingEnabled||isProd)?`⬆ ${p.name}（月額${p.price}円）へランクアップ`:"決済接続準備中";
  const button=el("button",btnLabel,{type:"button",class:isRankDown?"btn-rank-down":""});
  button.disabled=!!(state&&id===active);
  button.onclick=async()=>{
   if(state&&id===active)return;
   if(isRankDown){await changePlan(id,button);return;}
   if(id==="free"){location.hash="home";return;}
   if(!currentUser&&!isProd)return login();
   if(currentUser&&userNeedsRegistration(state||{})){openRegistration(authGeneration);return;}
   await checkout(id,button);
  };
  card.append(button);
  box.append(card);
 }
 $("#billing-status").textContent="480円決済でご縁メイト会員、980円決済でご縁アンバサダー会員としてアプリへ戻ります。ランクダウン・会員取消もいつでも行えます。";
 renderMembershipControls();
}
function renderMembershipControls(){
 const active=state?.plan||"free";
 for(const containerId of ["#membership-controls","#profile-membership-controls"]){
  const box=$(containerId);if(!box)continue;
  box.replaceChildren();
  if(active==="free"){
   const up480=el("button","⬆ ご縁メイト会員（480円）へランクアップ",{type:"button",class:"btn-rank-up"});
   up480.onclick=()=>checkout("supporter",up480);
   const up980=el("button","⬆ ご縁アンバサダー会員（980円）へランクアップ",{type:"button",class:"btn-rank-up"});
   up980.onclick=()=>checkout("cocreation",up980);
   box.append(up480,up980);
  }else if(active==="supporter"){
   const up980=el("button","⬆ ご縁アンバサダー会員（980円）へランクアップ",{type:"button",class:"btn-rank-up"});
   up980.onclick=()=>checkout("cocreation",up980);
   const downFree=el("button","⬇ 無料会員（0円）へランクダウン",{type:"button",class:"btn-rank-down"});
   downFree.onclick=()=>changePlan("free",downFree);
   box.append(up980,downFree);
  }else if(active==="cocreation"){
   const down480=el("button","⬇ ご縁メイト会員（480円）へランクダウン",{type:"button",class:"btn-rank-down"});
   down480.onclick=()=>changePlan("supporter",down480);
   const downFree=el("button","⬇ 無料会員（0円）へランクダウン",{type:"button",class:"btn-rank-down"});
   downFree.onclick=()=>changePlan("free",downFree);
   box.append(down480,downFree);
  }
  if(currentUser||state?.profile){
   const cancelBtn=el("button","✕ 会員取消（退会・登録リセット）",{type:"button",class:"btn-cancel-member"});
   cancelBtn.onclick=()=>cancelMembership(cancelBtn);
   box.append(cancelBtn);
  }
 }
}
async function changePlan(targetPlan,button){
 if(!currentUser||userNeedsRegistration(state||{})){
  document.documentElement.classList.add("registration-first");
  syncAccessGate();
  openRegistration(authGeneration);
  return;
 }
 const label=targetPlan==="supporter"?"ご縁メイト会員（月額480円）":"無料会員（0円）";
 if(!confirm(`「${label}」へランクダウンしますか？`))return;
 if(button)button.disabled=true;
 try{
  const result=await request("/plan-change",{method:"POST",body:{targetPlan}});
  applyState(result);
  location.hash="home";
  showView();
  notice(`⬇ 「${label}」へ変更しました！（会員ID: ${result.memberId||result.profile?.memberId||"連携済"}）`);
 }catch(e){notice(e.message);}
 finally{if(button)button.disabled=false;}
}
async function cancelMembership(button){
 if(!confirm("会員取消（退会・登録情報と有料プランのリセット）を行いますか？"))return;
 if(button)button.disabled=true;
 try{
  if(currentUser){
   await request("/cancel-membership",{method:"POST",body:{}}).catch(()=>{});
  }
  try{localStorage.removeItem("goen_pending_checkout_plan");localStorage.removeItem("goen_member_registered");}catch{}
  await logoutUser();
  location.hash="home";
  showView();
  notice("会員登録を取り消しました（退会・初期状態へリセット完了）。");
 }catch(e){notice(e.message);}
 finally{if(button)button.disabled=false;}
}
async function checkout(plan,button){
 if(!currentUser||userNeedsRegistration(state||{})){
  document.documentElement.classList.add("registration-first");
  syncAccessGate();
  openRegistration(authGeneration);
  return;
 }
 button.disabled=true;
 try{
  try{localStorage.setItem("goen_pending_checkout_plan",plan);}catch{}
  if(location.origin==="https://goengirl.com"){
   const testRes=await fetch("/api/member-app/test-checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({plan})});
   const data=await testRes.json().catch(()=>({}));
   if(testRes.ok&&data.url?.startsWith("https://checkout.stripe.com/")){
    location.assign(data.url);
    return;
   }
   throw Error(data.error||"Stripeのテスト決済画面を開けませんでした。");
  }
  const result=await request("/checkout",{method:"POST",body:{plan}});
  const u=new URL(result.url);
  if(u.protocol!=="https:"||u.hostname!=="checkout.stripe.com")throw Error("決済URLを確認できません。");
  location.assign(u.href);
 }catch(e){notice(e.message);}finally{button.disabled=false;}
}
async function portal(){try{const result=await request("/portal",{method:"POST",body:{}});const u=new URL(result.url);if(u.protocol!=="https:"||u.hostname!=="billing.stripe.com")throw Error("契約管理URLを確認できません。");location.assign(u.href);}catch(e){notice(e.message);}}
async function logoutUser(){
 lineSessionUser=null;
 forceOpenRegistration=false;
 try{localStorage.removeItem("goen_line_session_token");localStorage.removeItem("goen_member_registered");}catch{}
 const url=new URL(location.href);
 if(url.searchParams.has("member_id")){url.searchParams.delete("member_id");history.replaceState(null,"",url);}
 if(auth)await auth.signOut().catch(()=>{});
 if(currentUser)await handleAuthUser(null);
 syncAccessGate();
}
async function login(){
 if(!auth&&!currentUser){notice("ログイン機能を読み込んでいます。少し待って再度お試しください。");return;}
 try{if(currentUser){await logoutUser();return;}location.assign("/api/line-login/start");}
 catch(e){notice("ログインできませんでした。 "+(e.code||e.message));}
}
function bubble(text,type){$("#chat-messages .chat-guide")?.remove();$("#chat-messages").append(el("p",text,{class:"chat-bubble "+type}));$("#chat-messages").scrollTop=$("#chat-messages").scrollHeight;}
$("#talk-form").onsubmit=async e=>{
 e.preventDefault();if(talkBusy)return;if(!currentUser){notice("トークを始めるにはLINEで無料登録・ログインしてください。");return;}if(!config.talkEnabled){notice("トークは接続準備中です。利用回数は消費しません。");return;}
 const message=$("#talk-message").value.trim();if(!message)return;
 talkBusy=true;$("#talk-send").disabled=true;
 try{const result=await request("/talk",{method:"POST",body:{message,character:$("#talk-character").value,requestId:crypto.randomUUID()}});bubble(message,"user");bubble(result.reply,"assistant");$("#talk-message").value="";applyState(result);notice("");}
 catch(err){notice(err.message);if(err.code==="talk_limit")$("#talk-upgrade").hidden=false;}
 finally{talkBusy=false;$("#talk-send").disabled=false;}
};
const ALARM_SCENES={morning:"① 朝おはよう",notice:"② お時間お知らせ",night:"③ 夜おつかれさま"};
const ALARM_SCRIPTS={
 "狩野みるく":{
  morning:"おはよーっ！朝だよ！今日も素敵なご縁が見つかりますように！いってらっしゃい！",
  notice:"ねえねえ、時間だよ！そろそろ準備しよっか！",
  night:"今日もおつかれさま！ゆっくり休んで、また明日も楽しもうね！"
 },
 "那須乃つつじ":{
  morning:"おはようございます。心地よい朝ですね。今日も穏やかで素敵な一日になりますように。",
  notice:"お時間になりましたわ。焦らず、ゆっくりまいりましょうね。",
  night:"今日も一日おつかれさまでした。温かい気持ちでお休みくださいね。"
 },
 "大俵ちか":{
  morning:"おはよう！新しい一日の始まりだ！今日も全力で駆け抜けよう！",
  notice:"時間だぞ！次の予定へ向けて、気合を入れていこう！",
  night:"今日もよく頑張ったな！しっかり休んで明日に備えよう！"
 }
};
const ALARM_REPEATS={daily:"毎日",weekdays:"平日のみ",weekends:"土日のみ",once:"1回のみ"};
let alarmVoices={},activeAlarmAudio=null,alarmAudioCtx=null,alarmLoopTimer=null,alarmWakeLock=null,activeRingingAlarm=null,snoozedAlarms=[];
function getAlarmAudioContext(){
 const Ctx=window.AudioContext||window.webkitAudioContext;
 if(!Ctx)return null;
 if(!alarmAudioCtx||alarmAudioCtx.state==="closed")alarmAudioCtx=new Ctx();
 return alarmAudioCtx;
}
function unlockAlarmPlayback(){
 try{
  const ctx=getAlarmAudioContext();
  if(ctx){
   if(ctx.state==="suspended")ctx.resume().catch(()=>{});
   const buf=ctx.createBuffer(1,1,22050),src=ctx.createBufferSource();
   src.buffer=buf;src.connect(ctx.destination);src.start(0);
  }
 }catch(_){}
}
async function syncWakeLock(){
 const wantLock=alarmEnabled&&Boolean($("#alarm-wakelock")?.checked);
 const st=$("#alarm-wakelock-status");
 if(!wantLock){
  if(alarmWakeLock){try{await alarmWakeLock.release();}catch(_){}alarmWakeLock=null;}
  if(st)st.textContent="";
  return;
 }
 if(!("wakeLock"in navigator)){
  if(st)st.textContent="※ このブラウザーは画面スリープ防止に非対応です。端末側の画面消灯設定を長めにしてください。";
  return;
 }
 if(document.hidden||alarmWakeLock)return;
 try{
  alarmWakeLock=await navigator.wakeLock.request("screen");
  alarmWakeLock.addEventListener("release",()=>{alarmWakeLock=null;});
  if(st)st.textContent="🌙 スリープ防止（枕元モード）作動中：画面を開いたままお待ちください。";
 }catch(_){
  if(st)st.textContent="※ 画面スリープ防止を取得できませんでした（省電力モード時は無効になる場合があります）。";
 }
}
function getAlarmVolume(){
 const raw=$("#alarm-volume")?.value ?? localStorage.getItem("goen_alarm_volume") ?? "80";
 const n=Math.max(0,Math.min(100,Number(raw)||80));
 return n/100;
}
function initAlarmVolume(){
 const slider=$("#alarm-volume"),lbl=$("#alarm-volume-label");
 if(!slider)return;
 try{const saved=localStorage.getItem("goen_alarm_volume");if(saved!==null)slider.value=saved;}catch{}
 if(lbl)lbl.textContent=slider.value+"%";
 slider.oninput=()=>{if(lbl)lbl.textContent=slider.value+"%";try{localStorage.setItem("goen_alarm_volume",slider.value);}catch{}if(activeAlarmAudio)activeAlarmAudio.volume=getAlarmVolume();};
}
function findAlarmVoice(character,scene){
 return alarmVoices[`${character}::${scene||"morning"}`]||alarmVoices[character]||null;
}
async function loadAlarmVoices(){
 try{
  const r=await fetch("/.netlify/functions/alarm-voices",{cache:"no-store"});
  if(r.ok){const j=await r.json();if(j&&j.ok&&j.voices)alarmVoices=j.voices;}
 }catch(_){}
 updateAlarmCharacterUI();
}
function updateAlarmCharacterUI(){
 const sel=$("#alarm-character"),sceneSel=$("#alarm-scene"),st=$("#alarm-voice-status");
 if(!sel)return;
 const ch=sel.value||"狩野みるく",scene=sceneSel?.value||"morning";
 const charObj=CHARACTERS.find(c=>c.name===ch)||CHARACTERS[0];
 if($("#alarm-char-img")&&charObj)$("#alarm-char-img").src=charObj.image;
 if($("#alarm-char-name"))$("#alarm-char-name").textContent=ch;
 const script=(ALARM_SCRIPTS[ch]&&ALARM_SCRIPTS[ch][scene])||"今日も素敵な一日を。";
 if($("#alarm-char-script"))$("#alarm-char-script").textContent=`「${script}」`;
 const isPaid=Boolean(state&&state.plan!=="free");
 const customInput=$("#alarm-custom-text"),customHint=$("#alarm-custom-hint");
 if(customInput){
  customInput.disabled=!isPaid;
  if(!isPaid)customInput.value="";
 }
 if(customHint){
  customHint.textContent=isPaid?"入力すると、登録したオリジナルセリフで起こします（空欄なら上のシーン音声が鳴ります）。":"※ 無料会員は上の3シーンから選択できます。有料会員（ご縁メイト・アンバサダー）で好きな起こしセリフを自由に入力できます。";
 }
 if(st){
  const v=findAlarmVoice(ch,scene);
  st.textContent=v?`🎙️ ${ch}（${ALARM_SCENES[scene]}）：声優ボイス登録済み（${v.voiceActor||"担当声優"}）`:`🔊 ${ch}（${ALARM_SCENES[scene]}）：声優ボイス準備中（チャイム＋読み上げ音声で鳴動します）`;
 }
}
function stopAlarmAudio(){
 if(alarmLoopTimer){clearTimeout(alarmLoopTimer);alarmLoopTimer=null;}
 if(activeAlarmAudio){try{activeAlarmAudio.pause();activeAlarmAudio.currentTime=0;}catch(_){}activeAlarmAudio=null;}
 if("speechSynthesis"in window)try{speechSynthesis.cancel();}catch(_){}
 if(navigator.vibrate)try{navigator.vibrate(0);}catch(_){}
 activeRingingAlarm=null;
 const stopBtn=$("#alarm-stop");if(stopBtn)stopBtn.hidden=true;
 const dlg=$("#alarm-ring-dialog");if(dlg&&dlg.open)try{dlg.close();}catch(_){dlg.removeAttribute("open");}
}
function playGentleChime(){
 try{
  const vol=getAlarmVolume();if(vol<=0)return;
  const ctx=getAlarmAudioContext();if(!ctx)return;
  if(ctx.state==="suspended")ctx.resume().catch(()=>{});
  const now=ctx.currentTime;
  [523.25,659.25,783.99].forEach((freq,i)=>{
   const osc=ctx.createOscillator(),gain=ctx.createGain();
   osc.type="sine";osc.frequency.value=freq;
   gain.gain.setValueAtTime(0.001,now+i*0.14);
   gain.gain.exponentialRampToValueAtTime(0.18*vol,now+i*0.14+0.03);
   gain.gain.exponentialRampToValueAtTime(0.0001,now+i*0.14+0.45);
   osc.connect(gain);gain.connect(ctx.destination);
   osc.start(now+i*0.14);osc.stop(now+i*0.14+0.46);
  });
 }catch(_){}
}
function openAlarmRingModal(alarm,scriptText){
 const dlg=$("#alarm-ring-dialog");
 if(!dlg||!alarm)return;
 activeRingingAlarm=alarm;
 const charObj=CHARACTERS.find(c=>c.name===alarm.character)||CHARACTERS[0];
 if($("#alarm-ring-time"))$("#alarm-ring-time").textContent=alarm.time||"";
 if($("#alarm-ring-title"))$("#alarm-ring-title").textContent=alarm.label||"ご縁アラーム";
 if($("#alarm-ring-char"))$("#alarm-ring-char").textContent=alarm.character||"";
 if($("#alarm-ring-img")&&charObj)$("#alarm-ring-img").src=charObj.image;
 if($("#alarm-ring-script"))$("#alarm-ring-script").textContent=scriptText?`「${scriptText}」`:"";
 if(!dlg.open){
  try{dlg.showModal();}catch(_){dlg.setAttribute("open","");}
 }
}
function playAlarmVoice(character,scene,customText,fallbackLabel,opts={}){
 stopAlarmAudio();
 const isLoop=Boolean(opts.loop);
 const startedAt=Date.now();
 const scriptText=customText||((ALARM_SCRIPTS[character]&&ALARM_SCRIPTS[character][scene])||((fallbackLabel||"ご縁アラーム")+"の時間です。今日も素敵な一日を。"));
 if(opts.alarm)openAlarmRingModal(opts.alarm,scriptText);
 const runCycle=()=>{
  if(isLoop&&Date.now()-startedAt>300000){stopAlarmAudio();return;}
  const vol=getAlarmVolume();
  if(navigator.vibrate)try{navigator.vibrate([300,150,300]);}catch(_){}
  const stopBtn=$("#alarm-stop");if(stopBtn)stopBtn.hidden=false;
  const scheduleNext=(delay)=>{
   if(!isLoop)return;
   alarmLoopTimer=setTimeout(runCycle,delay);
  };
  if(customText){
   playGentleChime();
   speak(customText,vol,()=>scheduleNext(2000));
   if(!isLoop&&!opts.alarm)setTimeout(()=>{if(!activeAlarmAudio&&stopBtn)stopBtn.hidden=true;},4500);
   return;
  }
  const v=findAlarmVoice(character,scene);
  if(v&&v.audioUrl){
   const audio=new Audio(v.audioUrl);
   audio.volume=vol;
   activeAlarmAudio=audio;
   audio.onended=()=>{activeAlarmAudio=null;if(isLoop){scheduleNext(1500);}else if(!opts.alarm&&stopBtn){stopBtn.hidden=true;}};
   audio.onerror=()=>{activeAlarmAudio=null;playGentleChime();speak(scriptText,vol,()=>scheduleNext(2000));};
   audio.play().catch(()=>{activeAlarmAudio=null;playGentleChime();speak(scriptText,vol,()=>scheduleNext(2000));});
   return;
  }
  playGentleChime();
  speak(scriptText,vol,()=>scheduleNext(2000));
  if(!isLoop&&!opts.alarm)setTimeout(()=>{if(!activeAlarmAudio&&stopBtn)stopBtn.hidden=true;},4500);
 };
 runCycle();
}
function renderAlarms(){const box=$("#alarm-list");box.replaceChildren();updateAlarmCharacterUI();if(!state){box.append(el("p","LINEで無料登録・ログインするとアラームを登録できます。",{class:"hint"}));return;}
 for(const [index,a]of state.alarms.entries()){const row=el("article",undefined,{class:"alarm-row"}),info=el("div",undefined,{class:"alarm-info"}),available=index<state.alarmLimit,sc=a.scene||"morning",rep=ALARM_REPEATS[a.repeat||"daily"]||"毎日",hasVoice=!a.customText&&Boolean(findAlarmVoice(a.character,sc));const sub=a.character+" ／ "+rep+(a.loop!==false?" 🔁":"")+" ／ "+(a.customText?"✍️オリジナルセリフ":(ALARM_SCENES[sc]||"朝おはよう")+(hasVoice?" 🎙️声優ボイス":" 🔊準備中"))+(available?"":" ／ 現在のプラン上限外");info.append(el("div",a.label),el("small",sub));
 const preview=el("button","▶",{type:"button",class:"secondary",title:"このアラームの音声を試す"});preview.onclick=()=>{unlockAlarmPlayback();playAlarmVoice(a.character,sc,a.customText,a.label,{loop:false,alarm:a});};
 const toggle=el("button",a.enabled&&available?"ON":"OFF",{type:"button",class:"secondary"});toggle.disabled=!available;toggle.onclick=()=>alarmAction(async()=>applyState(await request("/alarms",{method:"POST",body:{...a,enabled:!a.enabled}})));
 const remove=el("button","削除",{type:"button",class:"secondary"});remove.onclick=()=>alarmAction(async()=>applyState(await request("/alarms/"+encodeURIComponent(a.id),{method:"DELETE"})));
 row.append(el("strong",a.time),info,preview,toggle,remove);box.append(row);
 }}
async function alarmAction(fn){try{await fn();notice("");}catch(e){notice(e.message);if(e.code==="alarm_limit")$("#alarm-upgrade").hidden=false;}}
$("#alarm-form").onsubmit=e=>{e.preventDefault();unlockAlarmPlayback();alarmAction(async()=>{const customText=state&&state.plan!=="free"?($("#alarm-custom-text")?.value.trim()||""):"";const result=await request("/alarms",{method:"POST",body:{id:crypto.randomUUID(),time:$("#alarm-time").value,label:$("#alarm-label").value,character:$("#alarm-character").value,scene:$("#alarm-scene")?.value||"morning",repeat:$("#alarm-repeat")?.value||"daily",loop:$("#alarm-loop")?$("#alarm-loop").checked:true,customText,enabled:true}});applyState(result);$("#alarm-label").value="";if($("#alarm-custom-text"))$("#alarm-custom-text").value="";});};
function speak(text,vol=getAlarmVolume(),onDone){if(!("speechSynthesis"in window)){notice("この端末では読み上げが利用できません。");if(onDone)onDone();return;}speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text);utterance.lang="ja-JP";utterance.volume=vol;if(onDone)utterance.onend=onDone;speechSynthesis.speak(utterance);}
$("#alarm-test").onclick=()=>{unlockAlarmPlayback();const ch=$("#alarm-character")?.value||"狩野みるく",sc=$("#alarm-scene")?.value||"morning",ct=state&&state.plan!=="free"?($("#alarm-custom-text")?.value.trim()||""):"";playAlarmVoice(ch,sc,ct,"音声テスト",{loop:false,alarm:{time:"テスト",label:$("#alarm-label")?.value.trim()||"音声テスト",character:ch,scene:sc,customText:ct}});};
if($("#alarm-stop"))$("#alarm-stop").onclick=stopAlarmAudio;
if($("#alarm-ring-stop"))$("#alarm-ring-stop").onclick=stopAlarmAudio;
if($("#alarm-ring-snooze"))$("#alarm-ring-snooze").onclick=()=>{
 const base=activeRingingAlarm;
 stopAlarmAudio();
 if(!base)return;
 const target=new Date(Date.now()+5*60000);
 const hhmm=String(target.getHours()).padStart(2,"0")+":"+String(target.getMinutes()).padStart(2,"0");
 snoozedAlarms.push({...base,time:hhmm,snoozed:true});
 alarmEnabled=true;
 $("#alarm-active").textContent="この画面を開いている間、登録した時刻に音声でお知らせします。";
 $("#alarm-enable").textContent="アラームを無効にする";
 syncWakeLock();
 notice(`${base.label||"ご縁アラーム"}を5分後（${hhmm}）にスヌーズ通知します。`);
};
if($("#alarm-character"))$("#alarm-character").onchange=updateAlarmCharacterUI;
if($("#alarm-scene"))$("#alarm-scene").onchange=updateAlarmCharacterUI;
if($("#alarm-wakelock"))$("#alarm-wakelock").onchange=syncWakeLock;
$("#alarm-enable").onclick=()=>{unlockAlarmPlayback();alarmEnabled=!alarmEnabled;$("#alarm-active").textContent=alarmEnabled?"✅ アラーム待機中：画面を閉じたり電源ボタンでOFF（ロック）にせず、この画面を開いたまま枕元に置いてください。":"アラームは無効です。使うときは上の「この画面でアラームを有効にする」を押してください。";$("#alarm-enable").textContent=alarmEnabled?"アラームを無効にする":"この画面でアラームを有効にする";syncWakeLock();};
initAlarmVolume();
loadAlarmVoices();
function matchesAlarmRepeat(alarm,now){
 const rep=alarm.repeat||"daily",dow=now.getDay();
 if(rep==="weekdays")return dow>=1&&dow<=5;
 if(rep==="weekends")return dow===0||dow===6;
 return true;
}
function checkAlarms(){
 if(!alarmEnabled||!currentUser||!state||document.hidden)return;
 const now=new Date(),time=String(now.getHours()).padStart(2,"0")+":"+String(now.getMinutes()).padStart(2,"0"),day=now.getFullYear()+"-"+now.getMonth()+"-"+now.getDate();
 for(let i=snoozedAlarms.length-1;i>=0;i--){
  const s=snoozedAlarms[i];
  if(s.time===time){
   snoozedAlarms.splice(i,1);
   playAlarmVoice(s.character,s.scene||"morning",s.customText,s.label,{loop:s.loop!==false,alarm:s});
   notice((s.label||"ご縁アラーム")+"（スヌーズ）の時間です。");
  }
 }
 for(const a of state.alarms.slice(0,state.alarmLimit)){
  const key=day+":"+a.id+":"+time;
  if(a.enabled&&a.time===time&&matchesAlarmRepeat(a,now)&&!sounded.has(key)){
   sounded.add(key);
   playAlarmVoice(a.character,a.scene||"morning",a.customText,a.label,{loop:a.loop!==false,alarm:a});
   notice(a.label+"の時間です。");
   if(a.repeat==="once"){
    request("/alarms",{method:"POST",body:{...a,enabled:false}}).then(applyState).catch(()=>{});
   }
  }
 }
 if(sounded.size>200)sounded.clear();
}
document.addEventListener("visibilitychange",()=>{if(!document.hidden){syncWakeLock();checkAlarms();}});
setInterval(checkAlarms,5000);
function renderCommunityGate(){const locked=!state||state.plan==="free";$("#community-content").hidden=locked;const box=$("#community-gate");box.replaceChildren();if(locked){const panel=el("div",undefined,{class:"upgrade-banner"});panel.append(el("h2","ご縁仲間との交流を、もっと。"),el("p","ご縁ひろばは、ご縁メイト会員・ご縁アンバサダー会員限定です。"),el("a","会員プランを見る",{href:"#plans",class:"button"}));box.append(panel);}}
async function loadCommunity(){renderCommunityGate();if(!state||state.plan==="free")return;try{const result=await request("/community"),box=$("#community-posts");box.replaceChildren();if(!result.posts.length)box.append(el("p","まだ投稿はありません。最初のご縁を共有してみましょう。",{class:"hint"}));for(const p of result.posts){const article=el("article",undefined,{class:"community-post"});article.append(el("small",p.author+" ｜ "+new Date(p.createdAt).toLocaleString("ja-JP")),el("p",p.text));box.append(article);}}catch(e){notice(e.message);}}
$("#community-form").onsubmit=async e=>{e.preventDefault();try{await request("/community",{method:"POST",body:{text:$("#community-text").value,agreed:$("#community-agreed").checked}});$("#community-text").value="";await loadCommunity();}catch(err){notice(err.message);}};
$("#login").onclick=login;if($("#billing-portal"))$("#billing-portal").onclick=portal;if($("#refresh-state"))$("#refresh-state").onclick=refresh;$("#image-close").onclick=()=>$("#image-dialog").close();
const panelPhoto = $("#member-panel-photo");
const checkinButton = $("#member-checkin");
const checkinStatus = $("#member-checkin-status");
checkinButton.onclick = () => {
 checkinStatus.textContent = currentUser
  ? "店頭パネル全体とロゴが入るように撮影してください。"
  : "テストモードです。店頭パネルを撮影してください。";
 panelPhoto.click();
};
panelPhoto.onchange = async () => {
 const file = panelPhoto.files[0];
 if (!file) return;
 const user = currentUser;
 const generation = authGeneration;
 checkinButton.disabled = true;
 $("#member-checkin-wallpaper").hidden = true;
 try {
  if (file.size > 12000000) throw new Error("写真は12MB以下で撮影してください。");
  checkinStatus.textContent = "現在地を取得しています…";
  if (!navigator.geolocation) throw new Error("このブラウザーでは位置情報を取得できません。");
  const position = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
   resolve, () => reject(new Error("位置情報を許可し、店頭で再度お試しください。")),
   { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
  ));
  const { latitude, longitude, accuracy } = position.coords;
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("写真を読み込めません。撮影し直してください。"); });
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  if (!user) {
   checkinStatus.textContent = "撮影と現在地取得のテストが完了しました。パネル照合・ポイント付与は会員チェックインで行います。";
   return;
  }
  const token = await user.getIdToken();
  if (generation !== authGeneration) return;
  checkinStatus.textContent = "現在地と登録パネルを照合しています…";
  const response = await fetch("/api/goen-map/checkin", {
   method: "POST",
   headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
   body: JSON.stringify({
    gps: { latitude, longitude, accuracy, timestamp: position.timestamp },
    image: canvas.toDataURL("image/jpeg", 0.78),
   }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "チェックインできませんでした。");
  if (generation !== authGeneration) return;
  checkinStatus.textContent = result.duplicate ? "この店舗では本日チェックイン済みです。" : result.awardedPoints + "Pを獲得しました！";
  $("#member-checkin-wallpaper").hidden = !result.wallpaperAwarded;
  refreshRewards();
 } catch (error) {
  if (generation === authGeneration) checkinStatus.textContent = error.message;
 } finally {
  panelPhoto.value = "";
  checkinButton.disabled = false;
 }
};
window.addEventListener("hashchange",showView);
window.addEventListener("pageshow",event=>{if(event.persisted)refreshRewards();});
for(const select of [$("#talk-character"),$("#alarm-character")])for(const c of CHARACTERS)select.append(el("option",c.name,{value:c.name}));
renderTiles();imageGallery("#card-gallery");imageGallery("#wallpaper-gallery",true);renderState();showView();document.body.dataset.appReady="true";
request("/config",{publicRequest:true}).then(c=>{config=c;plans=c.plans;renderState();}).catch(()=>notice("接続状況を確認できません。マップ・画像プレビューはそのまま利用できます。"));
const registration = $("#registration-dialog");
const registrationForm = $("#registration-form");
const prefecturePicker = $("#registration-prefecture");
const cityPicker = $("#registration-city");
const registrationStatus = $("#registration-status");
const registrationSave = $("#registration-save");
let registrationCities;

function userNeedsRegistration(data) {
 const forceReg = new URLSearchParams(location.search).get("register") === "1";
 return (currentUser?.uid.startsWith("line_") || forceReg) && !data.profile;
}
function registrationOption(label,value){
 return el("option",label,{value});
}
function fillRegistrationCities(){
 const rows=(registrationCities||[]).filter(city=>city.prefecture===prefecturePicker.value);
 cityPicker.replaceChildren(registrationOption("市町村を選択",""),...rows.map(city=>registrationOption(city.name,city.code)));
 cityPicker.disabled=!rows.length;
}
prefecturePicker.onchange=fillRegistrationCities;
registration.addEventListener("cancel", event=>event.preventDefault());
$("#registration-logout").onclick=()=>logoutUser();
if($("#profile-edit"))$("#profile-edit").onclick=()=>openRegistration(authGeneration);
async function openRegistration(generation){
 const isPageFirst=document.documentElement.classList.contains("registration-first");
 if(!isPageFirst&&!registration.open)registration.showModal();
 if(!registrationCities){
  registrationSave.disabled=true;
  registrationStatus.textContent="地域を読み込んでいます…";
 }
 try{
  if(!registrationCities){
   const response=await fetch("/goen-map/data/cities.json");
   if(!response.ok)throw Error("地域一覧を読み込めませんでした。ページを再読み込みしてください。");
   registrationCities=(await response.json()).municipalities;
  }
  if(generation!==authGeneration&&!document.documentElement.classList.contains("registration-first"))return;
  if(prefecturePicker.options.length<=1){
   prefecturePicker.replaceChildren(registrationOption("都道府県を選択",""),
    ...[...new Set(registrationCities.map(city=>city.prefecture))].map(name=>registrationOption(name,name)));
   fillRegistrationCities();
  }
  if(state?.profile?.nickname&&!$("#registration-nickname").value)$("#registration-nickname").value=state.profile.nickname;
  if(state?.profile?.prefecture&&!prefecturePicker.value){
   prefecturePicker.value=state.profile.prefecture;
   fillRegistrationCities();
   if(state?.profile?.municipalityCode)cityPicker.value=state.profile.municipalityCode;
  }
  registrationStatus.textContent="";
  registrationSave.disabled=false;
 }catch(error){registrationStatus.textContent=error.message;}
}
 registrationForm.onsubmit=async event=>{
 event.preventDefault();
 registrationSave.disabled=true;
 registrationStatus.textContent="";
 try{
  if(!currentUser){
   throw Error("先に公式LINE（/touch/）から無料登録手続きを行ってください。");
  }
  const result=await request("/profile",{method:"POST",body:{
   nickname:$("#registration-nickname").value,prefecture:prefecturePicker.value,municipalityCode:cityPicker.value,
  }});
  try{localStorage.setItem("goen_member_registered","1");}catch{}
  document.documentElement.classList.remove("registration-first");
  if(registration.open)registration.close();
  applyState(result);
  showView();
  const url=new URL(location.href);
  if(url.searchParams.has("register")){url.searchParams.delete("register");history.replaceState(null,"",url);}
  notice(`無料会員登録が完了しました！（会員ID: ${result.memberId||result.profile?.memberId||"発行済"}）`);
 }catch(error){registrationStatus.textContent=error.message;}
 finally{registrationSave.disabled=false;}
};

async function handleAuthUser(firebaseUser){
 const user=firebaseUser||lineSessionUser;
 authGeneration++;
 const keepReg=document.documentElement.classList.contains("registration-first")||forceOpenRegistration;
 if(!keepReg){
  if(registration.open)registration.close();
  registrationForm.reset();
 }
 currentUser=user;
 state=null;
 alarmEnabled=false;
 sounded.clear();
 syncAccessGate();
 if(isAdminPreview)notice("🔒 【運営確認プレビュー（社外秘）】このURLは運営確認専用です。一般会員様には必ず公開用URL（https://goengirl.com/touch/）をご案内ください。");
 $("#chat-messages").replaceChildren(el("p","好きなキャラクターを選んで、話しかけてみよう。",{class:"chat-guide"}));
 $("#community-posts").replaceChildren();
 renderState();
 $("#earned-wallpapers").replaceChildren();
 $("#earned-wallpaper-status").textContent=user?"確認中":"ログインして表示";
 document.querySelectorAll("[data-point-balance]").forEach(node=>{node.textContent=user?"確認中":"0P";});
 refreshRewards();
 if(user)await refresh();
 if(currentView==="hiroba")loadCommunity();
}

async function claimLineSession(memberIdParam=""){
 const q=memberIdParam?`?member_id=${encodeURIComponent(memberIdParam)}`:"";
 const response=await fetch("/api/line-login/session"+q,{method:"POST"});
 if(!response.ok)throw Error("LINEのログイン情報を取得できませんでした。");
 const {token}=await response.json();
 if(!token)throw Error("LINEのログイン情報を取得できませんでした。");
 if(token.startsWith("goen_line.")){
  lineSessionUser=parseLineSessionToken(token);
  try{localStorage.setItem("goen_line_session_token",token);}catch{}
 }else if(auth){
  await auth.signInWithCustomToken(token);
 }
}

async function setupAuth(){
 try{lineSessionUser=parseLineSessionToken(localStorage.getItem("goen_line_session_token"));}catch{}
 const params = new URLSearchParams(location.search);
 const lineLogin = params.get("line_login");
 const wantRegister = params.get("register") === "1";
 const isEnter = lineLogin === "enter" || params.get("line_enter") === "1";
 const paramMemberId = params.get("member_id") || params.get("id") || "";
 const checkoutDone = params.get("checkout") === "success" || params.get("test_checkout") === "complete" || params.get("completed") === "1";
 const checkoutPlan = params.get("plan") || (()=>{try{return localStorage.getItem("goen_pending_checkout_plan")||"";}catch{return "";}})();
 const checkoutSessionId = params.get("session_id") || (checkoutDone ? "cs_test_completed_" + Date.now() : "");
 if(checkoutDone && ["supporter","cocreation"].includes(checkoutPlan) && checkoutSessionId.startsWith("cs_")){
  pendingCheckoutComplete = {plan: checkoutPlan, sessionId: checkoutSessionId};
  const url = new URL(location.href);
  url.searchParams.delete("checkout");
  url.searchParams.delete("test_checkout");
  url.searchParams.delete("completed");
  url.searchParams.delete("plan");
  url.searchParams.delete("session_id");
  url.hash = "home";
  history.replaceState(null,"",url);
 }
 if(lineLogin || wantRegister || isEnter || checkoutDone || (paramMemberId && !lineSessionUser)){
  if(wantRegister || (lineLogin && lineLogin !== "enter")) forceOpenRegistration = true;
  const url = new URL(location.href);
  url.searchParams.delete("line_login");
  url.searchParams.delete("register");
  url.searchParams.delete("line_enter");
  history.replaceState(null,"",url);
  if(!lineSessionUser || lineLogin){
   try{
    await claimLineSession(paramMemberId);
   }catch(e){
    notice("LINEでログインできませんでした。再度お試しください。");
   }
  }
 }
 if(lineSessionUser){
  await handleAuthUser(null);
  return;
 }
 for(let n=0;n<100;n++){auth=window.GoenFirebase?.auth;if(auth)break;await new Promise(r=>setTimeout(r,100));}
 if(!auth){
  notice("ログイン接続を読み込めません。再読み込みしてください。");
  return;
 }
 auth.onAuthStateChanged(handleAuthUser);
}
if(document.documentElement.classList.contains("registration-first")){syncAccessGate();openRegistration(authGeneration);}
setupAuth();

// Prevent LINE in-app browser sheet pull-to-close / swipe-back while scrolling
(function preventLineWebViewDismissOnScroll(){
 let startX=0,startY=0;
 window.addEventListener("touchstart",e=>{
  if(e.touches.length!==1)return;
  startX=e.touches[0].clientX;
  startY=e.touches[0].clientY;
 },{passive:true});
 window.addEventListener("touchmove",e=>{
  if(e.touches.length!==1)return;
  const dx=e.touches[0].clientX-startX;
  const dy=e.touches[0].clientY-startY;
  // Block left/right edge swipe-back gesture in LINE WebView
  if(startX<24&&Math.abs(dx)>Math.abs(dy)&&dx>10){
   e.preventDefault();
   return;
  }
  // Block pull-down-to-close sheet gesture when at top of page in LINE WebView
  if(window.scrollY<=0&&dy>6){
   const scrollable=e.target?.closest?.(".chat-messages, dialog, select, textarea");
   if(!scrollable||scrollable.scrollTop<=0){
    e.preventDefault();
   }
  }
 },{passive:false});
})();

function setMemberMapExpanded(expanded) {
 $("#view-map").classList.toggle("map-expanded", expanded);
 document.body.classList.toggle("member-map-expanded", expanded);
}
window.addEventListener("message", event => {
 if (event.origin !== location.origin || event.source !== $("#member-map-frame").contentWindow ||
     currentView !== "map" || event.data?.type !== "goen-map-fullscreen" ||
     typeof event.data.expanded !== "boolean") return;
 setMemberMapExpanded(event.data.expanded);
});
