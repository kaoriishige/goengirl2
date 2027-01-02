const $=s=>document.querySelector(s);
const CONTENTS=[
 ["photo","ご縁フォト","📸","推しキャラと記念撮影しよう！","AR撮影","#fce7f3"],
 ["cards","ご縁カード","🎴","設置店で100Pでリアルカード交換","100P交換","#fbe5ed"],
 ["stamps","ご縁スタンプラリー","🌸","巡って、集めて、思い出に","5個で特大印","#e5f2dc"],
 ["hiroba","ご縁ひろば","🌈","全国の仲間とつながろう","完全無料","#fce8e1"],
 ["talk","ご縁トーク","💬","推しとの会話を楽しもう","無料5回/日","#eee6fa"],
 ["fortune","ご縁占い","🔮","推しキャラが今日の運勢を占う！","各1日1回","#fff0cf"],
 ["wallpaper","ご縁まちうけ","📱","スマホを推し色に！","プレビュー","#e0f1ed"],
 ["coupon","ご縁クーポン","🎟️","おトクな割引券を使おう","1P=1円","#fbe9d7"],
 ["drama","ご縁ドラマ","🎬","あなたの街のご縁物語","準備中","#e9e9f8"]
];
const CHARACTERS=[];
let plans={
 free:{name:"無料会員",price:0,photoDaily:3,talkDaily:5,fullVoiceDaily:0,alarms:3,fortuneTypes:["omikuji","zodiac"],fortuneDaily:1,fortuneDailyPerType:1,photoFrameTier:"basic"},
 supporter:{name:"ご縁メイト会員",price:480,photoDaily:15,talkDaily:30,fullVoiceDaily:0,alarms:10,fortuneTypes:["omikuji","zodiac","tarot","color"],fortuneDaily:5,fortuneDailyPerType:5,photoFrameTier:"plus"},
 cocreation:{name:"ご縁アンバサダー会員",price:980,photoDaily:50,talkDaily:100,fullVoiceDaily:5,alarms:30,fortuneTypes:["omikuji","zodiac","tarot","color","stone"],fortuneDaily:10,fortuneDailyPerType:10,photoFrameTier:"premium"},
};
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
  setBalance("０ポイント");
  if ($("#checkin-balance-hint")) $("#checkin-balance-hint").hidden = true;
  status.textContent = "ログインして表示";
  gallery.replaceChildren();
  return;
 }
 try {
  const token = await user.getIdToken();
  const [response, usageRes] = await Promise.all([
   fetch("/api/goen-map/history", {
    headers: { Authorization: "Bearer " + token },
    cache: "no-store",
   }),
   fetch("/api/coupons?action=my-usage", {
    headers: { Authorization: "Bearer " + token },
    cache: "no-store",
   }).catch(() => null),
  ]);
  if (!response.ok) throw new Error("ポイント情報を取得できませんでした。");
  const data = await response.json();
  const usageData = usageRes && usageRes.ok ? await usageRes.json().catch(() => ({})) : {};
  const spent = Number(usageData?.spentPoints) || 0;
  if (requestId !== rewardsRequest) return;
  if (!Number.isFinite(data.points)) throw new Error("ポイント残高を確認できませんでした。");
  const pts = Math.max(0, data.points - spent);
  setBalance(pts === 0 ? "０ポイント" : pts.toLocaleString("ja-JP") + "ポイント");
  if ($("#checkin-balance-hint")) $("#checkin-balance-hint").hidden = true;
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
  setBalance("０ポイント");
  if ($("#checkin-balance-hint")) $("#checkin-balance-hint").hidden = true;
  status.textContent = "";
  gallery.replaceChildren();
 }
}
function renderState(){
 const plan=state?.plan||"free",policy=plans[plan],memberId=state?.memberId||state?.profile?.memberId||null;
 const memberName=(state?.profile?.nickname||currentUser?.displayName||"").trim();
 $("#header-plan").textContent=currentUser?(state?`${policy.name}・特典`:"確認中"):"プラン＆特典";
 if($("#home-thankyou")){
  $("#home-thankyou").textContent=memberName?`ご縁の仲間（${memberName}）さん、ありがとうございます!!`:"ご縁の仲間さん、ありがとうございます!!";
 }
 if($("#home-user")){
  $("#home-user").textContent="";
  $("#home-user").hidden=true;
 }
 if($("#home-usage")){
  $("#home-usage").textContent="";
  $("#home-usage").hidden=true;
 }
 $("#talk-counter").textContent=state?`本日残り ${state.talk.remaining} / ${state.talk.limit} 回`:"無料：1日5回まで";
 if($("#talk-fullvoice-wrap")){
  const fvLimit=Number(state?.talk?.fullVoiceLimit)||0;
  $("#talk-fullvoice-wrap").hidden=fvLimit<=0;
  if($("#talk-fullvoice-counter"))$("#talk-fullvoice-counter").textContent=`本日残り ${state?.talk?.fullVoiceRemaining??0} / ${fvLimit} 回`;
 }
 $("#talk-availability").textContent=config.talkEnabled?"1回の送信につき1回分です。返信失敗時は回数を戻します。":"トークはAPI接続準備中です。接続後に会話できるようになります。";
 if($("#profile-name"))$("#profile-name").textContent=state?.profile?.nickname||currentUser?.displayName||currentUser?.email||"ログインして会員証を表示";
 if($("#profile-member-id"))$("#profile-member-id").textContent=memberId?"会員ID："+memberId:currentUser?"会員ID：確認中":"会員ID：未発行（LINE無料登録で付与）";
 if($("#profile-member-url")){
  $("#profile-member-url").hidden=!memberId;
  $("#profile-member-url").textContent=memberId?`会員入室URL：https://goengirl.com/member/?member_id=${memberId}`:"";
 }
 if($("#profile-location"))$("#profile-location").textContent=state?.profile?`登録地域：${state.profile.prefecture} ${state.profile.municipality}`:currentUser?"登録地域：未設定（下のボタンから登録できます）":"登録地域：未設定";
 if($("#profile-edit"))$("#profile-edit").hidden=!currentUser;
 if($("#profile-plan"))$("#profile-plan").textContent=state?policy.name:currentUser?"会員情報の確認中":"未ログイン";
 if($("#profile-status"))$("#profile-status").textContent=state?(state.profile?`認証済みの会員情報です。（${memberId||"会員ID連携済"}）`:"ニックネーム・都道府県・市町村を登録すると会員証が完成します。"):"ログインして会員情報を表示します。";
 $("#login").textContent=currentUser?"ログアウト":"LINEで無料登録・ログイン";
 $("#talk-upgrade").hidden=!state||state.talk.remaining>0;
 renderPlans();renderCommunityGate();
 try{window.dispatchEvent(new CustomEvent("goen:member-state",{detail:{state,currentUser,policy,memberId,openEdit:()=>openRegistration(authGeneration)}}));}catch{}
 if(currentView==="fortune")initFortuneView();
}
function renderTilesInto(box){
 if(!box)return;
 box.replaceChildren();
 for(const [id,name,icon,tagline,status,color]of CONTENTS){
  const a=el("a",undefined,{href:id==="photo"?"#photo":"#"+id,class:"content-button","data-content":id});
  a.style.setProperty("--tile-color",color);
  a.append(el("span",status,{class:"tile-status"}),el("span",icon,{class:"tile-icon","aria-hidden":"true"}),el("strong",name),el("small",tagline));
  if(id==="photo"){
   a.addEventListener("click",(e)=>{e.preventDefault();if(typeof window.openGoenPhoto==="function")window.openGoenPhoto();});
  }
  box.append(a);
 }
}
function renderTiles(){renderTilesInto($("#content-buttons"));}
window.renderGoenNineTiles=renderTilesInto;
function showView(){
 let target=location.hash.slice(1)||"adventure-map";target=({"home":"adventure-map","section-goen-map":"map","section-plans":"plans"})[target]||target;
 if(!document.getElementById("view-"+target))target="adventure-map";
 const old=currentView;currentView=target;
 for(const section of document.querySelectorAll(".app-view"))section.hidden=section.id!=="view-"+target;
 const navTarget=target==="adventure-map"?"home":target;
 for(const a of document.querySelectorAll(".app-bottom a")){if(a.hash==="#"+navTarget)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");}
 if(old==="map"&&target!=="map")setMemberMapExpanded(false);
 const frame=$("#member-map-frame");if(target==="map"&&frame.getAttribute("src")!=="../goen-map/?v=20261228_pin_vw_v3")frame.src="../goen-map/?v=20261228_pin_vw_v3";else if(old==="map"&&target!=="map")frame.src="about:blank";
 if(target==="hiroba")loadCommunity();
 if(target==="fortune")initFortuneView();
 if(target==="talk")refreshTalkCharacters();
 if(target==="profile")refreshProfileMedal();
 if(target==="cards")loadCardsView();
 if(target==="coupon")loadCouponsView();
 if(["home","profile","wallpaper","checkin","coupon","cards"].includes(target))refreshRewards();
 window.scrollTo({top:0,behavior:"instant"});
}

let couponsState = { coupons: [], selectedPref: "", selectedCity: "" };

function escapeCouponHtml(s) {
 return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function renderCouponPrefectures() {
 const prefEl = document.getElementById("coupon-prefectures");
 const cityEl = document.getElementById("coupon-municipalities");
 const titleEl = document.getElementById("coupon-city-title");
 const listEl = document.getElementById("coupon-list");
 if (!prefEl || !cityEl || !listEl) return;

 const prefs = [...new Set(couponsState.coupons.map((c) => c.prefecture || "その他"))];
 prefEl.innerHTML = "";
 if (!prefs.length) {
  cityEl.innerHTML = "";
  if (titleEl) titleEl.textContent = "";
  listEl.innerHTML = '<div class="panel" style="padding:16px;text-align:center;color:#666;">現在利用可能なご縁クーポンはありません。</div>';
  return;
 }

 if (!couponsState.selectedPref || !prefs.includes(couponsState.selectedPref)) {
  couponsState.selectedPref = prefs[0];
 }

 prefs.forEach((pref) => {
  const count = couponsState.coupons.filter((c) => (c.prefecture || "その他") === pref).length;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "choice-btn" + (couponsState.selectedPref === pref ? " is-active" : "");
  btn.style.cssText = couponsState.selectedPref === pref
   ? "padding:8px 14px;border-radius:999px;border:2px solid #d45d79;background:#d45d79;color:#fff;font-weight:700;cursor:pointer;"
   : "padding:8px 14px;border-radius:999px;border:1px solid #d8c6cb;background:#fff;color:#4a353b;font-weight:600;cursor:pointer;";
  btn.textContent = `${pref} (${count})`;
  btn.onclick = () => {
   couponsState.selectedPref = pref;
   couponsState.selectedCity = "";
   renderCouponPrefectures();
  };
  prefEl.appendChild(btn);
 });

 renderCouponMunicipalities();
}

function renderCouponMunicipalities() {
 const cityEl = document.getElementById("coupon-municipalities");
 const titleEl = document.getElementById("coupon-city-title");
 const listEl = document.getElementById("coupon-list");
 if (!cityEl || !listEl) return;

 const inPref = couponsState.coupons.filter((c) => (c.prefecture || "その他") === couponsState.selectedPref);
 const cities = [...new Set(inPref.map((c) => c.municipality || "その他"))];
 cityEl.innerHTML = "";
 if (!cities.length) {
  if (titleEl) titleEl.textContent = "";
  listEl.innerHTML = "";
  return;
 }

 if (!couponsState.selectedCity || !cities.includes(couponsState.selectedCity)) {
  couponsState.selectedCity = cities[0];
 }

 cities.forEach((city) => {
  const count = inPref.filter((c) => (c.municipality || "その他") === city).length;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "choice-btn" + (couponsState.selectedCity === city ? " is-active" : "");
  btn.style.cssText = couponsState.selectedCity === city
   ? "padding:7px 13px;border-radius:999px;border:2px solid #e67e22;background:#e67e22;color:#fff;font-weight:700;cursor:pointer;font-size:.9rem;"
   : "padding:7px 13px;border-radius:999px;border:1px solid #e5d4c5;background:#fffaf5;color:#5a4231;font-weight:600;cursor:pointer;font-size:.9rem;";
  btn.textContent = `${city} (${count})`;
  btn.onclick = () => {
   couponsState.selectedCity = city;
   renderCouponMunicipalities();
  };
  cityEl.appendChild(btn);
 });

 if (titleEl) {
  titleEl.textContent = `${couponsState.selectedPref} ${couponsState.selectedCity} のご縁クーポン`;
 }

 const matched = inPref.filter((c) => (c.municipality || "その他") === couponsState.selectedCity);
 listEl.innerHTML = "";
 matched.forEach((c) => {
  const isUsed = !!c.usedToday;
  const badgeText = isUsed ? "本日使用済み（翌日復活）" : "利用可能";
  const badgeBg = isUsed ? "#9ca3af" : "#16a34a";
  const remainHtml = c.storeType === "referral" && Number.isFinite(c.remainingCount)
   ? `<span style="display:inline-block;margin-left:6px;padding:2px 8px;border-radius:999px;background:#fef3c7;color:#92400e;font-size:.75rem;font-weight:700;">残り ${c.remainingCount} / 3回</span>`
   : "";
  const addrText = c.address || [c.prefecture, c.municipality].filter(Boolean).join(" ");
  const card = document.createElement("div");
  card.style.cssText = "background:#fff;border:1px solid #f0dfe4;border-radius:14px;padding:14px 16px;margin-bottom:12px;box-shadow:0 4px 14px rgba(180,90,110,.08);";
  card.innerHTML = `
   <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
    <strong style="font-size:1.05rem;color:#3d242a;">${escapeCouponHtml(c.storeName)}</strong>
    <span data-role="badge" style="padding:3px 9px;border-radius:999px;background:${badgeBg};color:#fff;font-size:.75rem;font-weight:700;">${badgeText}</span>
   </div>
   ${addrText ? `<div style="font-size:.8rem;color:#6b555b;margin-bottom:6px;">📍 ${escapeCouponHtml(addrText)}</div>` : ""}
   <div style="font-size:1.15rem;font-weight:800;color:#d45d79;margin-bottom:4px;">
    ${escapeCouponHtml(c.productName)}：${Number(c.discountYen || 0).toLocaleString()}円引き（${Number(c.discountYen || 0).toLocaleString()}P）
   </div>
   <div data-role="meta" style="font-size:.82rem;color:#6b555b;margin-bottom:10px;">
    有効期限：${escapeCouponHtml(c.expiresAt)}${remainHtml}
   </div>
   <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
    <button type="button" data-role="redeem-btn" ${isUsed ? "disabled" : ""}
     style="flex:1;min-width:190px;padding:10px 14px;border:none;border-radius:10px;font-weight:800;font-size:.9rem;cursor:${isUsed ? "not-allowed" : "pointer"};background:${isUsed ? "#9ca3af" : "#d45d79"};color:#fff;">
     ${isUsed ? "本日使用済み（翌日に復活します）" : `🎟️ クーポンを使う（${Number(c.discountYen || 0).toLocaleString()}P）`}
    </button>
    <a href="../goen-map/store.html?id=${encodeURIComponent(c.storeId)}"
     style="padding:10px 12px;border-radius:10px;border:1px solid #e5cbd2;background:#fff7f9;color:#b83b5e;font-size:.82rem;font-weight:700;text-decoration:none;">
     店舗ページ →
    </a>
   </div>
   <div data-role="msg" style="font-size:.82rem;font-weight:700;margin-top:8px;"></div>
  `;

  const redeemBtn = card.querySelector("[data-role='redeem-btn']");
  const msgEl = card.querySelector("[data-role='msg']");
  redeemBtn.onclick = async () => {
   if (redeemBtn.disabled) return;
   const headers = { "Content-Type": "application/json" };
   if (currentUser && typeof currentUser.getIdToken === "function") {
    const tok = await currentUser.getIdToken().catch(() => null);
    if (tok) headers.Authorization = "Bearer " + tok;
   }
   if (!headers.Authorization) {
    msgEl.style.color = "#b91c1c";
    msgEl.textContent = "クーポンを使用するには会員ログインが必要です。";
    return;
   }
   if (!window.confirm(`${c.storeName} の割引クーポン「${c.productName}（${Number(c.discountYen).toLocaleString()}円引き）」を使用済みにしますか？\n所持ポイントから ${Number(c.discountYen).toLocaleString()}P が差し引かれます。`)) {
    return;
   }
   redeemBtn.disabled = true;
   redeemBtn.textContent = "使用処理中...";
   msgEl.style.color = "#4a353b";
   msgEl.textContent = "";
   try {
    const r = await fetch("/api/coupons", {
     method: "POST",
     headers,
     body: JSON.stringify({ action: "redeem", storeId: c.storeId, couponId: c.couponId || c.storeId }),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || !out.ok) throw new Error(out.error || "クーポンの使用に失敗しました");
    c.usedToday = true;
    if (typeof out.remainingCount === "number") c.remainingCount = out.remainingCount;
    await refreshRewards();
    if (c.storeType === "referral" && out.remainingCount === 0) {
     couponsState.coupons = couponsState.coupons.filter((item) => item.storeId !== c.storeId);
     renderCouponPrefectures();
     const statusEl = document.getElementById("coupon-status");
     if (statusEl) {
      statusEl.textContent = `使用完了！${Number(out.usedPoints).toLocaleString()}P を使用しました（残りポイント: ${Number(out.availablePoints).toLocaleString()}P）。上限の3回に達したため一覧から非表示になりました。`;
     }
     return;
    }
    const badge = card.querySelector("[data-role='badge']");
    if (badge) {
     badge.textContent = "本日使用済み（翌日復活）";
     badge.style.background = "#9ca3af";
    }
    redeemBtn.textContent = "本日使用済み（翌日に復活します）";
    redeemBtn.style.background = "#9ca3af";
    redeemBtn.style.cursor = "not-allowed";
    msgEl.style.color = "#15803d";
    msgEl.textContent = `使用済みになりました！${Number(out.usedPoints).toLocaleString()}P を使用（残り: ${Number(out.availablePoints).toLocaleString()}P）。`;
   } catch (err) {
    redeemBtn.disabled = false;
    redeemBtn.textContent = `🎟️ クーポンを使う（${Number(c.discountYen || 0).toLocaleString()}P）`;
    msgEl.style.color = "#b91c1c";
    msgEl.textContent = err?.message || "クーポンの使用に失敗しました";
   }
  };

  listEl.appendChild(card);
 });
}

async function loadCouponsView() {
 const statusEl = document.getElementById("coupon-status");
 if (statusEl) statusEl.textContent = "クーポンを読み込み中...";
 try {
  const headers = {};
  if (currentUser && typeof currentUser.getIdToken === "function") {
   const tok = await currentUser.getIdToken();
   if (tok) headers.Authorization = "Bearer " + tok;
  }
  const res = await fetch("/api/coupons", { headers, cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.error || "クーポンの取得に失敗しました");
  couponsState.coupons = Array.isArray(data.coupons) ? data.coupons : [];
  if (statusEl) {
   statusEl.textContent = couponsState.coupons.length
    ? `都道府県・市町村を選んで店舗ページから割引クーポンをご利用ください（1P = 1円）。`
    : "現在公開中のご縁クーポンはありません。";
  }
  renderCouponPrefectures();
 } catch (e) {
  if (statusEl) statusEl.textContent = e?.message || "クーポンの読み込みに失敗しました";
 }
}

let cardsState = { stores: [], selectedPref: "", selectedCity: "" };

function parseCardArea(addr) {
 const s = String(addr || "").trim();
 const pm = s.match(/^(東京都|北海道|(?:京都|大阪)府|.{2,3}県)/);
 const prefecture = pm ? pm[1] : "その他";
 const rest = pm ? s.slice(prefecture.length) : s;
 const mm = rest.match(/^([^0-9０-９\-－\s]+?[市区町村郡](?:[^0-9０-９\-－\s]+?[町村])?)/);
 let municipality = mm ? mm[1] : "その他";
 if (municipality.includes("郡")) {
  const sub = municipality.split("郡")[1];
  if (sub) municipality = sub;
 }
 return { prefecture, municipality };
}

function resolveCardCharImage(store) {
 const sid = String(store?.storeId || "").trim().toUpperCase();
 if (sid === "C004") return "img/main-otawara-chika.png?v=20270102";
 if (sid === "C005") return "img/char-c005-nasuraizu.png?v=20270102";
 if (sid === "C006") return "img/char-c006-nasuyama.png?v=20270102";
 if (sid === "C007") return "img/char-c007-nonnonya.png?v=20270102";
 return String(store?.characterIconUrl || "").trim();
}

function renderCardPrefectures() {
 const prefEl = document.getElementById("card-prefectures");
 const cityTitleEl = document.getElementById("card-city-title");
 const cityEl = document.getElementById("card-municipalities");
 const galleryEl = document.getElementById("card-gallery");
 if (!prefEl || !cityEl || !galleryEl) return;

 const prefs = [...new Set(cardsState.stores.map((s) => s.prefecture))];
 prefEl.innerHTML = "";
 if (!prefs.length) {
  if (cityTitleEl) cityTitleEl.hidden = true;
  cityEl.innerHTML = "";
  galleryEl.innerHTML = '<div class="panel" style="padding:16px;text-align:center;color:#666;">現在交換できる設置店のカードはありません。</div>';
  return;
 }

 if (!cardsState.selectedPref || !prefs.includes(cardsState.selectedPref)) {
  cardsState.selectedPref = prefs[0];
 }

 prefs.forEach((pref) => {
  const count = cardsState.stores.filter((s) => s.prefecture === pref).length;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.style.cssText = cardsState.selectedPref === pref
   ? "padding:8px 14px;border-radius:999px;border:2px solid #d45d79;background:#d45d79;color:#fff;font-weight:700;cursor:pointer;"
   : "padding:8px 14px;border-radius:999px;border:1px solid #d8c6cb;background:#fff;color:#4a353b;font-weight:600;cursor:pointer;";
  btn.textContent = `${pref} (${count})`;
  btn.onclick = () => {
   cardsState.selectedPref = pref;
   cardsState.selectedCity = "";
   renderCardPrefectures();
  };
  prefEl.appendChild(btn);
 });

 renderCardMunicipalities();
}

function renderCardMunicipalities() {
 const cityTitleEl = document.getElementById("card-city-title");
 const cityEl = document.getElementById("card-municipalities");
 const galleryEl = document.getElementById("card-gallery");
 if (!cityEl || !galleryEl) return;

 const inPref = cardsState.stores.filter((s) => s.prefecture === cardsState.selectedPref);
 const cities = [...new Set(inPref.map((s) => s.municipality))];
 cityEl.innerHTML = "";
 if (!cities.length) {
  if (cityTitleEl) cityTitleEl.hidden = true;
  galleryEl.innerHTML = "";
  return;
 }
 if (cityTitleEl) cityTitleEl.hidden = false;

 if (!cardsState.selectedCity || !cities.includes(cardsState.selectedCity)) {
  cardsState.selectedCity = cities[0];
 }

 cities.forEach((city) => {
  const count = inPref.filter((s) => s.municipality === city).length;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.style.cssText = cardsState.selectedCity === city
   ? "padding:7px 13px;border-radius:999px;border:2px solid #e67e22;background:#e67e22;color:#fff;font-weight:700;cursor:pointer;font-size:.9rem;"
   : "padding:7px 13px;border-radius:999px;border:1px solid #e5d4c5;background:#fffaf5;color:#5a4231;font-weight:600;cursor:pointer;font-size:.9rem;";
  btn.textContent = `${city} (${count})`;
  btn.onclick = () => {
   cardsState.selectedCity = city;
   renderCardMunicipalities();
  };
  cityEl.appendChild(btn);
 });

 const matched = inPref.filter((s) => s.municipality === cardsState.selectedCity);
 galleryEl.innerHTML = "";
 galleryEl.style.cssText = "display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:14px;";

 matched.forEach((s) => {
  const isMobile = s.isMobileStore === true || s.storeId === "C005" || s.storeId === "C006" || /那須らいず|那須ライズ|那須山千春/.test(String(s.name || ""));
  const charImg = resolveCardCharImage(s);
  const a = document.createElement("a");
  a.href = `../goen-map/store.html?id=${encodeURIComponent(s.storeId)}`;
  a.style.cssText = "display:flex;flex-direction:column;justify-content:space-between;aspect-ratio:9 / 16;text-decoration:none;color:inherit;border-radius:16px;overflow:hidden;border:2px solid #f59e0b;background:linear-gradient(160deg,#fffbeb 0%,#fff 55%,#fdf2f8 100%);box-shadow:0 8px 20px rgba(217,119,6,.16);transition:transform .15s;";
  a.innerHTML = `
   <div style="background:linear-gradient(90deg,#d97706,#f59e0b);color:#fff;padding:6px 10px;display:flex;justify-content:space-between;align-items:center;font-size:10.5px;font-weight:800;flex-shrink:0;">
    <span>${isMobile ? "🚐 移動店舗" : "🎴 ご縁カード"}</span>
    <span style="background:#fff;color:#b45309;padding:2px 7px;border-radius:999px;">100P交換</span>
   </div>
   <div style="flex:1;min-height:0;padding:10px 10px 6px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;text-align:center;">
    <div style="flex:1;min-height:0;width:100%;display:flex;align-items:center;justify-content:center;padding:4px 0;">
     ${charImg
      ? `<img src="${escapeCouponHtml(charImg)}" alt="${escapeCouponHtml(s.characterName || s.name)}" loading="lazy" style="max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;filter:drop-shadow(0 4px 10px rgba(0,0,0,.14));">`
      : `<div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;border:1.5px dashed #fcd34d;border-radius:12px;background:#fffbeb;color:#b45309;font-size:11px;font-weight:700;padding:8px;"><span style="font-size:32px;margin-bottom:4px;">🎴</span><span>キャラ画像未設定</span></div>`
     }
    </div>
    <div style="width:100%;flex-shrink:0;padding-top:6px;">
     <div style="font-size:12.5px;font-weight:900;color:#0f172a;line-height:1.35;margin-bottom:3px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${escapeCouponHtml(s.name ? `${s.name}（${s.characterName || "ご縁ガール"}）` : (s.characterName || "ご縁ガール"))}</div>
     <div style="font-size:10px;color:#64748b;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${isMobile ? "🚐 移動店舗" : "📍 " + escapeCouponHtml(s.address || `${s.prefecture} ${s.municipality}`)}</div>
    </div>
   </div>
   <div style="background:#fff7ed;border-top:1px dashed #fed7aa;padding:7px 10px;text-align:center;font-size:11px;font-weight:800;color:#c2410c;flex-shrink:0;">
    設置店ページで100P交換 →
   </div>
  `;
  galleryEl.appendChild(a);
 });
}

let _mergedPanelStoresPromise = null;

async function fetchMergedPanelStores(forceReload = false) {
 if (!_mergedPanelStoresPromise || forceReload) {
  _mergedPanelStoresPromise = (async () => {
   const [storesRes, overridesRes] = await Promise.all([
    fetch("/api/goen-map/stores", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { stores: [] })),
    fetch("/.netlify/functions/store-wallpaper?type=store-overrides", { cache: "no-store" })
     .then((r) => (r.ok ? r.json() : { overrides: {} }))
     .catch(() => ({ overrides: {} })),
   ]);
   const overrides = overridesRes?.overrides || {};
   const list = [];
   for (const raw of storesRes?.stores || []) {
    if (!raw || raw.storeType !== "panel") continue;
    const ov = overrides[raw.storeId];
    if (ov?.deleted) continue;
    const s = ov ? { ...raw, ...ov } : { ...raw };
    if (s.storeId === "C003" && (s.name === "サクセス研究社" || String(s.description || "").includes("高福寺"))) {
     if (s.name === "サクセス研究社") s.name = "高野山真言宗 高福寺";
     if (!ov?.address && (!s.address || s.address.includes("上厚崎"))) {
      s.address = "栃木県那須郡那須町大字高久甲578";
     }
    }
    const area = parseCardArea(s.address);
    list.push({ ...s, prefecture: area.prefecture, municipality: area.municipality });
   }
   return list;
  })().catch((err) => {
   _mergedPanelStoresPromise = null;
   throw err;
  });
 }
 return _mergedPanelStoresPromise;
}

async function getAllAppCharacters(forceReload = false) {
 const stores = await fetchMergedPanelStores(forceReload).catch(() => []);
 return stores.map((s) => {
  const charName = s.characterName || "店舗キャラクター";
  const storeName = s.name || s.storeId;
  return {
   storeId: s.storeId,
   storeName,
   name: charName,
   displayName: storeName ? `${storeName}（${charName}）` : charName,
   image: resolveCardCharImage(s),
  };
 });
}

async function loadCardsView() {
 const statusEl = document.getElementById("card-status");
 if (statusEl) statusEl.textContent = "設置店カードを読み込み中...";
 try {
  const list = await fetchMergedPanelStores();
  cardsState.stores = list;
  if (statusEl) {
   statusEl.textContent = list.length
    ? "都道府県・市町村を選んで、カードをタップすると設置店のページで100Pとリアルカードを交換できます。"
    : "現在公開中の設置店カードはありません。";
  }
  renderCardPrefectures();
 } catch (e) {
  if (statusEl) statusEl.textContent = e?.message || "カードの読み込みに失敗しました";
 }
}
function renderCharacterGalleryList(container, list, wallpaper = false) {
 const target = $(container);
 if (!target) return;
 target.replaceChildren();
 if (!list.length) {
  target.innerHTML = '<div class="panel" style="padding:14px;text-align:center;color:#64748b;">店舗別キャラクターを読み込み中...</div>';
  return;
 }
 for (const char of list) {
  const label = char.displayName || char.name;
  const b = el("button", undefined, { class: "character-button", type: "button" });
  const visual = char.image
   ? el("img", undefined, { src: char.image, alt: label + "のキャラクター画像", loading: "lazy" })
   : el("div", "🎴 店舗キャラ画像未設定", { style: "padding:24px 8px;border:1.5px dashed #fcd34d;border-radius:10px;background:#fffbeb;color:#b45309;font-size:11.5px;font-weight:700;" });
  b.append(
   el("strong", label),
   visual,
   el("span", wallpaper ? (char.image ? "画像をプレビュー" : "画像未同期") : "カードイメージを見る")
  );
  b.onclick = () => {
   if (!char.image) return;
   $("#image-title").textContent = label;
   $("#image-preview").src = char.image;
   $("#image-preview").alt = label;
   $("#image-dialog").showModal();
  };
  target.append(b);
 }
}
function imageGallery(container, wallpaper = false) {
 renderCharacterGalleryList(container, [], wallpaper);
 getAllAppCharacters().then((list) => {
  renderCharacterGalleryList(container, list || [], wallpaper);
 }).catch(() => {});
}
function showUpgradeModal(caseType="talk_limit"){
 const copyMap={
  talk_limit:{
   badge:"💬 ご縁トーク",
   title:"今日はたくさんお話ししてくれてありがとう！",
   body:"もっとキャラクターとの会話を楽しみたい方は、ご縁メイト会員（480円）がおすすめです。",
   buttons:[
    {label:"ご縁メイト会員（480円）を見る",primary:true,action:()=>{close();goToPlanCard("supporter");}},
    {label:"ご縁アンバサダー会員（980円）を見る",premium:true,action:()=>{close();goToPlanCard("cocreation");}},
    {label:"明日また楽しむ",secondary:true,action:()=>close()},
   ],
  },
  photo_limit:{
   badge:"📸 ご縁フォト",
   title:"もっと一緒に写真を撮りたい！",
   body:"有料会員になると、1日の撮影回数が増えます。",
   buttons:[
    {label:"ご縁メイト会員（480円）を見る",primary:true,action:()=>{close();goToPlanCard("supporter");}},
    {label:"ご縁アンバサダー会員（980円）を見る",premium:true,action:()=>{close();goToPlanCard("cocreation");}},
    {label:"明日また楽しむ",secondary:true,action:()=>close()},
   ],
  },
  fortune_limit:{
   badge:"🔮 ご縁占い",
   title:"今日の占いはここまで！",
   body:"もっと占いを楽しみたい方は、有料会員プランをご覧ください。",
   buttons:[
    {label:"ご縁メイト会員（480円）を見る",primary:true,action:()=>{close();goToPlanCard("supporter");}},
    {label:"ご縁アンバサダー会員（980円）を見る",premium:true,action:()=>{close();goToPlanCard("cocreation");}},
    {label:"明日また楽しむ",secondary:true,action:()=>close()},
   ],
  },
  premium_only:{
   badge:"👑 ご縁アンバサダー会員限定",
   title:"このコンテンツはご縁アンバサダー会員（980円）限定です。",
   body:"特別なキャラクター交流や限定コレクションを楽しめます。",
   buttons:[
    {label:"ご縁アンバサダー会員に進む",premium:true,action:()=>{close();goToPlanCard("cocreation");}},
    {label:"プランの違いを見る",secondary:true,action:()=>{close();goToPlanCard("compare");}},
   ],
  },
 };
 const spec=copyMap[caseType]||copyMap.talk_limit;
 let overlay=document.getElementById("goen-upgrade-modal");
 if(!overlay){
  overlay=document.createElement("div");
  overlay.id="goen-upgrade-modal";
  overlay.setAttribute("role","dialog");
  overlay.setAttribute("aria-modal","true");
  overlay.style.cssText="position:fixed;inset:0;z-index:10050;background:rgba(15,23,42,.62);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;";
  document.body.appendChild(overlay);
 }
 function close(){overlay.hidden=true;overlay.style.display="none";}
 function goToPlanCard(target){
  location.hash="plans";
  showView();
  setTimeout(()=>{
   const elTarget=target==="compare"?document.getElementById("plan-compare-wrap"):document.querySelector(`[data-plan-card="${target}"]`);
   if(elTarget)elTarget.scrollIntoView({behavior:"smooth",block:"center"});
  },120);
 }
 overlay.innerHTML=`
  <div style="width:100%;max-width:390px;background:#fff;border-radius:20px;padding:18px 16px;box-shadow:0 20px 44px rgba(15,23,42,.28);border:2px solid #fbcfe8;text-align:center;">
   <div style="display:inline-block;font-size:11px;font-weight:900;background:#fdf2f8;color:#be185d;padding:3px 10px;border-radius:999px;margin-bottom:8px;">${escapeCouponHtml(spec.badge)}</div>
   <img src="../assets/tsumugi-shiori.png" alt="縁musubi専属秘書 紬しおり" style="width:92px;height:120px;object-fit:contain;display:block;margin:0 auto 8px;">
   <h3 style="margin:0 0 6px;font-size:16px;font-weight:900;color:#1e293b;line-height:1.4;">${escapeCouponHtml(spec.title)}</h3>
   <p style="margin:0 0 14px;font-size:13px;color:#475569;line-height:1.6;">${escapeCouponHtml(spec.body)}</p>
   <div id="goen-upgrade-modal-actions" style="display:grid;gap:8px;"></div>
   <p style="margin:10px 0 0;font-size:11px;color:#94a3b8;">※利用回数は毎日 日本時間0時にリセットされます</p>
  </div>
 `;
 const actions=overlay.querySelector("#goen-upgrade-modal-actions");
 for(const b of spec.buttons){
  const btn=document.createElement("button");
  btn.type="button";
  btn.textContent=b.label;
  btn.style.cssText=b.premium
   ?"width:100%;padding:11px 14px;border-radius:999px;border:none;background:linear-gradient(135deg,#7c3aed,#ec4899);color:#fff;font-size:13.5px;font-weight:900;cursor:pointer;"
   :b.primary
   ?"width:100%;padding:11px 14px;border-radius:999px;border:none;background:linear-gradient(135deg,#ec4899,#f43f5e);color:#fff;font-size:13.5px;font-weight:900;cursor:pointer;"
   :"width:100%;padding:10px 14px;border-radius:999px;border:1.5px solid #cbd5e1;background:#fff;color:#475569;font-size:13px;font-weight:800;cursor:pointer;";
  btn.onclick=b.action;
  actions.appendChild(btn);
 }
 overlay.onclick=(e)=>{if(e.target===overlay)close();};
 overlay.hidden=false;
 overlay.style.display="flex";
}
window.__goenShowUpgradeModal=showUpgradeModal;
window.__goenConsumePhoto=async()=>{
 if(!currentUser)return null;
 const res=await request("/photo/use",{method:"POST",body:{}});
 applyState(res);
 return res;
};
function renderPlans(){
 const active=state?.plan||"free",box=$("#plan-grid");box.replaceChildren();
 const statusBox=$("#plan-current-status");
 if(statusBox){
  const curPolicy=plans[active]||plans.free;
  const sub=state?.subscription;
  const paidUntilStr=sub?.paidUntil?new Date(sub.paidUntil).toLocaleDateString("ja-JP"):"";
  let subNote="現在、無料会員（0円）としてご利用中です。基本の冒険・マップ・ご縁ひろば・ご縁フォトはそのまま無料でお楽しみいただけます。";
  if(active!=="free"){
   subNote=sub?.cancelAtPeriodEnd
    ?`現在の契約：${curPolicy.name}（月額${curPolicy.price}円・税込）※${paidUntilStr}までご利用いただけます（解約予約済み）`
    :`現在の契約：${curPolicy.name}（月額${curPolicy.price}円・税込・自動更新${paidUntilStr?`／次回更新日 ${paidUntilStr}`:""}）`;
  }else if(sub&&["past_due","unpaid","incomplete"].includes(sub.status)){
   subNote="お支払いの確認が取れていないため無料会員状態です。Stripe契約確認ポータルよりお支払い方法をご確認ください。";
  }
  const photoStat=state?.photo||{used:0,limit:curPolicy.photoDaily||3,remaining:curPolicy.photoDaily||3};
  const talkStat=state?.talk||{used:0,limit:curPolicy.talkDaily||5,remaining:curPolicy.talkDaily||5};
  const fortuneStat=state?.fortune||{used:0,limit:curPolicy.fortuneDaily||1,remaining:curPolicy.fortuneDaily||1};
  statusBox.innerHTML=`
   <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
    <strong style="font-size:15px;color:#9d174d;">👑 現在の会員プラン：${escapeCouponHtml(curPolicy.name)}</strong>
    <span style="font-size:11px;font-weight:900;background:#fce7f3;color:#be185d;padding:2px 9px;border-radius:999px;">月額 ${curPolicy.price.toLocaleString()}円${curPolicy.price?"（税込）":""}</span>
   </div>
   <p style="margin:0 0 8px;font-size:12px;color:#475569;line-height:1.55;">${escapeCouponHtml(subNote)}</p>
   <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;text-align:center;">
    <div style="background:#fff;border:1px solid #fbcfe8;border-radius:10px;padding:6px 4px;"><div style="font-size:10.5px;color:#64748b;font-weight:700;">📸 ご縁フォト</div><div style="font-size:13px;font-weight:900;color:#be185d;">残 ${photoStat.remaining}/${photoStat.limit}回</div></div>
    <div style="background:#fff;border:1px solid #fbcfe8;border-radius:10px;padding:6px 4px;"><div style="font-size:10.5px;color:#64748b;font-weight:700;">💬 ご縁トーク</div><div style="font-size:13px;font-weight:900;color:#be185d;">残 ${talkStat.remaining}/${talkStat.limit}往復</div></div>
    <div style="background:#fff;border:1px solid #fbcfe8;border-radius:10px;padding:6px 4px;"><div style="font-size:10.5px;color:#64748b;font-weight:700;">🔮 ご縁占い</div><div style="font-size:13px;font-weight:900;color:#be185d;">残 ${fortuneStat.remaining}/${fortuneStat.limit}回</div></div>
   </div>
  `;
 }
 const planMeta={
  free:{
   badge:"基本プラン",
   badgeBg:"#e2e8f0",
   badgeColor:"#334155",
   catchCopy:"まずは無料で、縁musubiの冒険を始めよう！",
   intro:"縁musubiの世界を気軽に楽しめる基本プランです。地元の街歩きや旅行先での冒険、店舗訪問、謎解き、キャラ交流・写真撮影・占い・ご縁ひろばを体験できます。",
   features:[
    "地元モード・旅行モード／複数地域への参加",
    "店舗訪問・チェックイン・謎解き・冒険ゲーム",
    "基本的なカード収集・基本ランキング・会員証",
    `ご縁フォト：1日${plans.free.photoDaily||3}回`,
    `ご縁トーク：1日${plans.free.talkDaily||5}往復`,
    `ご縁占い：1日${plans.free.fortuneDaily||1}回（おみくじ・12星座）`,
    "ご縁ひろば：投稿・閲覧・交流",
   ],
  },
  supporter:{
   badge:"おすすめ",
   badgeBg:"#ec4899",
   badgeColor:"#ffffff",
   catchCopy:"もっと話したい。もっと撮りたい。縁musubiをもっと楽しもう！",
   intro:"無料会員よりも、キャラクターとの交流や写真撮影をもっと楽しめます。毎日の縁musubiをもっと豊かに楽しみたい方におすすめの主力プランです。",
   features:[
    "無料会員の全機能",
    `ご縁フォト：1日${plans.supporter.photoDaily||15}回`,
    `ご縁トーク：1日${plans.supporter.talkDaily||30}往復（感情別AI相づちボイス対応）`,
    `ご縁占い：1日${plans.supporter.fortuneDaily||5}回（4種類：＋タロット・カラー＆相性）`,
    "有料会員限定コンテンツ・会員限定フォト演出（さくら枠・ゴールド枠）",
    "ご縁ひろばの全機能",
   ],
  },
  cocreation:{
   badge:"プレミアム",
   badgeBg:"#7c3aed",
   badgeColor:"#ffffff",
   catchCopy:"縁musubiの世界を、もっと深く。特別な体験をあなたに。",
   intro:"縁musubiの世界を、もっと深く楽しみたい方へ。最上位の回数枠に加え、ご縁アンバサダー会員だけの特別なキャラクター交流・限定フォト演出・限定コンテンツを楽しめます。",
   features:[
    "ご縁メイト会員（480円）の全機能",
    `ご縁フォト：1日${plans.cocreation.photoDaily||50}回`,
    `ご縁トーク：1日${plans.cocreation.talkDaily||100}往復（うち1日${plans.cocreation.fullVoiceDaily||5}回 全文AIボイス交流）`,
    `ご縁占い：1日${plans.cocreation.fortuneDaily||10}回（全5種類：＋パワーストーンお守り）`,
    "特別フォト演出（那須星空・雅プレミアム）",
    "プレミアム限定コンテンツ・特別キャラクター交流・限定コレクション",
   ],
  },
 };
 const isProd=location.origin==="https://goengirl.com";
 for(const id of ["free","supporter","cocreation"]){
  const p=plans[id];if(!p)continue;
  const meta=planMeta[id];
  const card=el("article",undefined,{class:"plan-card"+(state&&id===active?" current":""),"data-plan-card":id});
  if(id==="supporter")card.style.border="2.5px solid #ec4899";
  if(id==="cocreation")card.style.border="2px solid #7c3aed";
  const topRow=el("div",undefined,{style:"display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;"});
  const badge=el("span",meta.badge,{style:`display:inline-block;padding:2px 10px;border-radius:999px;font-size:11px;font-weight:900;background:${meta.badgeBg};color:${meta.badgeColor};`});
  topRow.append(badge);
  if(state&&id===active){topRow.append(el("span","ご利用中",{style:"font-size:11px;font-weight:900;color:#15803d;background:#dcfce7;padding:2px 8px;border-radius:999px;"}));}
  const price=el("div",String(p.price),{class:"plan-price"});price.append(el("small",p.price?"円 / 月（税込）":"円"));
  const catchEl=el("p",`「${meta.catchCopy}」`,{style:"margin:4px 0 6px;font-size:13px;font-weight:900;color:#9d174d;line-height:1.45;"});
  const introEl=el("p",meta.intro,{style:"margin:0 0 8px;font-size:12px;color:#475569;line-height:1.55;"});
  card.append(topRow,el("h2",p.name),price,catchEl,introEl);
  const list=el("ul");for(const feature of meta.features)list.append(el("li",feature));card.append(list);
  const isRankDown=(id==="free"&&active!=="free")||(id==="supporter"&&active==="cocreation");
  const btnLabel=state&&id===active?"✅ ご利用中のプラン":id==="free"?(active!=="free"?"⬇ 無料会員（0円）へ変更":"無料で冒険を始める"):isRankDown?"⬇ ご縁メイト会員へ変更する":(config.billingEnabled||isProd)?(active==="supporter"&&id==="cocreation"?"⬆ ご縁アンバサダー会員へアップグレード":`⬆ ${p.name}（月額${p.price}円）に加入する`):"決済接続準備中";
  const button=el("button",btnLabel,{type:"button",class:isRankDown?"btn-rank-down":""});
  button.disabled=!!(state&&id===active);
  button.onclick=async()=>{
   if(state&&id===active)return;
   if(isRankDown){await changePlan(id,button);return;}
   if(id==="free"){location.hash="adventure-map";return;}
   if(!currentUser&&!isProd)return login();
   if(currentUser&&userNeedsRegistration(state||{})){openRegistration(authGeneration);return;}
   await checkout(id,button);
  };
  card.append(button);
  box.append(card);
 }
 const compareWrap=$("#plan-compare-wrap");
 if(compareWrap){
  const rows=[
   ["月額料金","0円","480円","980円"],
   ["地元・旅行モード","○","○","○"],
   ["店舗訪問・謎解き","○","○","○"],
   ["カード収集","○","○","○"],
   ["ご縁フォト","3回/日","15回/日","50回/日"],
   ["ご縁トーク","5往復/日","30往復/日","100往復/日"],
   ["ご縁占い","1回/日","5回/日","10回/日"],
   ["ご縁ひろば","基本利用","全機能","全機能"],
   ["限定コンテンツ","一部閲覧","利用可能","全利用"],
   ["特別キャラクター交流","－","－","○"],
   ["特別フォト演出","－","○","○"],
   ["限定コレクション","－","－","○"],
  ];
  compareWrap.innerHTML=`
   <h2 style="margin:0 0 8px;font-size:15.5px;color:#1e293b;">📊 3プラン比較表</h2>
   <div style="overflow-x:auto;-webkit-overflow-scrolling:touch;">
    <table style="width:100%;border-collapse:collapse;font-size:12px;min-width:300px;">
     <thead>
      <tr style="background:#fdf2f8;color:#9d174d;">
       <th style="text-align:left;padding:8px 6px;border-bottom:2px solid #fbcfe8;">機能</th>
       <th style="text-align:center;padding:8px 6px;border-bottom:2px solid #fbcfe8;">無料会員</th>
       <th style="text-align:center;padding:8px 6px;border-bottom:2px solid #fbcfe8;background:#fce7f3;">ご縁メイト<div style="font-size:10px;color:#db2777;">480円・おすすめ</div></th>
       <th style="text-align:center;padding:8px 6px;border-bottom:2px solid #fbcfe8;background:#f3e8ff;color:#6d28d9;">ご縁アンバサダー<div style="font-size:10px;">980円・プレミアム</div></th>
      </tr>
     </thead>
     <tbody>
      ${rows.map((r,idx)=>`<tr style="background:${idx%2?"#f8fafc":"#fff"};">
       <td style="padding:7px 6px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#334155;">${r[0]}</td>
       <td style="padding:7px 6px;border-bottom:1px solid #e2e8f0;text-align:center;color:#475569;">${r[1]}</td>
       <td style="padding:7px 6px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:800;color:#be185d;background:${idx%2?"#fdf2f8":"#fff5f8"};">${r[2]}</td>
       <td style="padding:7px 6px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:800;color:#6d28d9;">${r[3]}</td>
      </tr>`).join("")}
     </tbody>
    </table>
   </div>
   <p class="hint" style="margin:8px 0 0;line-height:1.6;">
    ※利用回数は1日単位でサーバー側にて管理し、毎日 日本時間0時にリセットされます。<br>
    ※ガチャ当選確率・ゲームポイント付与・店舗チェックインポイント・謎解き報酬・ランキングの公平性・購入ポイント付与は、無料会員・ご縁メイト会員・ご縁アンバサダー会員すべて同一条件です。
   </p>
  `;
 }
 $("#billing-status").textContent="Stripeの安全な決済画面で加入でき、契約確認・プラン変更・解約はいつでも行えます。";
 renderMembershipControls();
}
function renderMembershipControls(){
 const active=state?.plan||"free";
 for(const containerId of ["#membership-controls","#profile-membership-controls"]){
  const box=$(containerId);if(!box)continue;
  box.replaceChildren();
  if(active==="free"){
   const up480=el("button","⬆ ご縁メイト会員（480円・おすすめ）へアップグレード",{type:"button",class:"btn-rank-up"});
   up480.onclick=()=>checkout("supporter",up480);
   const up980=el("button","⬆ ご縁アンバサダー会員（980円・プレミアム）へアップグレード",{type:"button",class:"btn-rank-up"});
   up980.onclick=()=>checkout("cocreation",up980);
   box.append(up480,up980);
  }else if(active==="supporter"){
   const up980=el("button","⬆ ご縁アンバサダー会員（980円・プレミアム）へアップグレード",{type:"button",class:"btn-rank-up"});
   up980.onclick=()=>checkout("cocreation",up980);
   const downFree=el("button","⬇ 無料会員（0円）へ解約・変更",{type:"button",class:"btn-rank-down"});
   downFree.onclick=()=>changePlan("free",downFree);
   box.append(up980,downFree);
  }else if(active==="cocreation"){
   const down480=el("button","⬇ ご縁メイト会員（480円）へプラン変更",{type:"button",class:"btn-rank-down"});
   down480.onclick=()=>changePlan("supporter",down480);
   const downFree=el("button","⬇ 無料会員（0円）へ解約・変更",{type:"button",class:"btn-rank-down"});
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
async function sendTalkMessage(rawMessage, { hideUserBubble = false } = {}) {
 if (talkBusy) return;
 if (!currentUser) { notice("トークを始めるにはLINEで無料登録・ログインしてください。"); return; }
 if (!config.talkEnabled) { notice("トークは接続準備中です。利用回数は消費しません。"); return; }
 const message = String(rawMessage || "").trim();
 if (!message) return;
 unlockMobileAudio();
 talkBusy = true;
 $("#talk-send").disabled = true;
 try {
  const charName = $("#talk-character").value || "狩野みるく";
  const wantFullVoice = Boolean($("#talk-fullvoice-check")?.checked);
  const result = await request("/talk", { method: "POST", body: { message, character: charName, wantFullVoice, requestId: crypto.randomUUID() } });
  if (!hideUserBubble) bubble(message, "user");
  bubble(result.reply, "assistant");
  if (!hideUserBubble) $("#talk-message").value = "";
  applyState(result);
  notice("");
  if (result.reply) {
   // C案：事前生成AIクローン相づちMP3（配置済み時）または980円全文読み上げ枠で再生
   speakWithCharacterVoice(result.reply, { characterName: charName, mood: result.emotion || "normal" });
  }
 } catch (err) {
  notice(err.message);
  if (err.code === "talk_limit") {
   $("#talk-upgrade").hidden = false;
   showUpgradeModal("talk_limit");
  }
 } finally {
  talkBusy = false;
  $("#talk-send").disabled = false;
 }
}
$("#talk-form").onsubmit = async e => {
 e.preventDefault();
 await sendTalkMessage($("#talk-message").value, { hideUserBubble: false });
};
if ($("#talk-char-ask-btn")) {
 $("#talk-char-ask-btn").onclick = () => sendTalkMessage("[CHAR_ASK] 会員に楽しく質問を1つ投げかけてください。", { hideUserBubble: true });
}
if ($("#talk-active-avatar-wrap")) {
 $("#talk-active-avatar-wrap").onclick = () => sendTalkMessage("[CHAR_ASK] 会員に楽しく質問を1つ投げかけてください。", { hideUserBubble: true });
}
document.querySelectorAll(".talk-quick-q").forEach((btn) => {
 btn.onclick = () => sendTalkMessage(btn.dataset.q || btn.textContent, { hideUserBubble: false });
});

(() => {
 const micBtn = $("#talk-mic-btn");
 const micStatus = $("#talk-mic-status");
 if (!micBtn) return;
 const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
 let activeRec = null;
 let isListening = false;

 const resetMicUi = (msg = "") => {
  isListening = false;
  activeRec = null;
  micBtn.textContent = "🎤 音声入力";
  micBtn.style.background = "#fffbeb";
  micBtn.style.borderColor = "#f59e0b";
  micBtn.style.color = "#b45309";
  if (micStatus) {
   micStatus.textContent = msg;
   micStatus.hidden = !msg;
  }
 };

 micBtn.onclick = () => {
  unlockMobileAudio();
  stopCharacterVoice();
  if (!SpeechRec) {
   resetMicUi("お使いのブラウザは音声入力に対応していません（Chrome / Safari をご利用ください）。");
   return;
  }
  if (isListening && activeRec) {
   try { activeRec.stop(); } catch (_) {}
   resetMicUi("");
   return;
  }
  try {
   const rec = new SpeechRec();
   rec.lang = "ja-JP";
   rec.interimResults = true;
   rec.continuous = false;
   rec.maxAlternatives = 1;
   activeRec = rec;
   isListening = true;
   micBtn.textContent = "🔴 聞き取り中...";
   micBtn.style.background = "#ffe4e6";
   micBtn.style.borderColor = "#e11d48";
   micBtn.style.color = "#be123c";
   if (micStatus) {
    micStatus.textContent = "🎤 お話しください…（話し終わると自動送信します）";
    micStatus.hidden = false;
   }
   let finalTranscript = "";
   rec.onresult = (event) => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
     const t = event.results[i][0]?.transcript || "";
     if (event.results[i].isFinal) {
      finalTranscript += t;
     } else {
      interim += t;
     }
    }
    const text = (finalTranscript || interim).trim();
    if ($("#talk-message")) $("#talk-message").value = text;
   };
   rec.onerror = (event) => {
    const err = event?.error || "";
    if (err === "not-allowed" || err === "service-not-allowed") {
     resetMicUi("マイクの使用が許可されていません。ブラウザの設定でマイクを許可してください。");
    } else if (err === "no-speech") {
     resetMicUi("音声が聞き取れませんでした。もう一度「🎤 音声入力」を押してお話しください。");
    } else {
     resetMicUi("音声入力エラーが発生しました。もう一度お試しください。");
    }
   };
   rec.onend = () => {
    const spoken = (finalTranscript || $("#talk-message")?.value || "").trim();
    resetMicUi("");
    if (spoken) {
     sendTalkMessage(spoken, { hideUserBubble: false });
    }
   };
   rec.start();
  } catch (_) {
   resetMicUi("音声入力を開始できませんでした。");
  }
 };
})();

let fortuneState = {
  charIndex: 0,
  type: "omikuji",
  voiceOn: true,
  voicePreset: "auto",
  initialized: false,
};

const FORTUNE_DAILY_LIMIT_ENABLED = false;

const FORTUNE_TYPES = [
  { id: "omikuji", label: "⛩️ ご縁おみくじ" },
  { id: "tarot", label: "🃏 ご縁タロット" },
  { id: "zodiac", label: "⭐ 12星座占い" },
  { id: "color", label: "💕 ご縁カラー＆相性" },
  { id: "stone", label: "💎 パワーストーンお守り" },
];

function getFortuneDateKey() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getFortuneStorageKey() {
  const uid = currentUser?.uid || "guest";
  return `goen_fortune_daily_v1_${uid}_${getFortuneDateKey()}`;
}

function getTodayFortuneMap() {
  try {
    const raw = localStorage.getItem(getFortuneStorageKey());
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (_) {
    return {};
  }
}

function getTodayFortuneEntry(typeId) {
  if (!FORTUNE_DAILY_LIMIT_ENABLED) return null;
  return getTodayFortuneMap()[typeId] || null;
}

function saveTodayFortuneEntry(typeId, resultHtml) {
  if (!FORTUNE_DAILY_LIMIT_ENABLED) return;
  const map = getTodayFortuneMap();
  map[typeId] = {
    at: new Date().toISOString(),
    charName: getFortuneChar().name,
    html: resultHtml,
  };
  try {
    localStorage.setItem(getFortuneStorageKey(), JSON.stringify(map));
  } catch (_) {}
}

function getFortunePlanInfo() {
  const planId = state?.plan || "free";
  const p = plans[planId] || plans.free;
  return {
    planId,
    allowedTypes: Array.isArray(state?.fortune?.allowedTypes) ? state.fortune.allowedTypes : (p.fortuneTypes || ["omikuji", "zodiac"]),
    dailyLimit: Number(state?.fortune?.limit) || p.fortuneDaily || 1,
    dailyUsed: Number(state?.fortune?.used) || 0,
    dailyPerType: Number(state?.fortune?.dailyPerType) || p.fortuneDailyPerType || 1,
    usedCounts: state?.fortune?.usedCounts || {},
  };
}

function showFortuneUpgradeBanner(title, body) {
  const box = $("#fortune-upgrade");
  if (!box) return;
  if ($("#fortune-upgrade-title")) $("#fortune-upgrade-title").textContent = title;
  if ($("#fortune-upgrade-body")) $("#fortune-upgrade-body").textContent = body;
  box.hidden = false;
}

function hideFortuneUpgradeBanner() {
  const box = $("#fortune-upgrade");
  if (box) box.hidden = true;
}

async function completeFortuneToday(stage, typeId, resultHtml) {
  const area = stage.querySelector("#fortune-result-area");
  const info = getFortunePlanInfo();
  if (!info.allowedTypes.includes(typeId)) {
    showFortuneUpgradeBanner("この占いは有料会員プランでご利用いただけます。", "ご縁メイト会員（480円）で4種類、ご縁アンバサダー会員（980円）で全5種類の占いをお楽しみいただけます。");
    showUpgradeModal(typeId === "stone" ? "premium_only" : "fortune_limit");
    return;
  }
  if (currentUser) {
    try {
      const res = await request("/fortune/draw", { method: "POST", body: { type: typeId } });
      applyState(res);
      hideFortuneUpgradeBanner();
    } catch (err) {
      if (err.code === "fortune_limit" || err.code === "fortune_upgrade_required") {
        showFortuneUpgradeBanner(
          err.code === "fortune_limit" ? "今日の占いはここまで！" : "この占いは有料会員プランでご利用いただけます。",
          "もっと占いを楽しみたい方は、有料会員プランをご覧ください。"
        );
        showUpgradeModal(err.code === "fortune_upgrade_required" && typeId === "stone" ? "premium_only" : "fortune_limit");
        if (area) area.innerHTML = `<p style="margin:8px 0;font-size:13px;font-weight:800;color:#b45309;text-align:center;">${escapeCouponHtml(err.message)}</p>`;
        return;
      }
    }
  } else {
    const map = getTodayFortuneMap();
    const totalUsed = Object.values(map).reduce((sum, entry) => sum + (Number(entry?.count) || 0), 0);
    if (totalUsed >= info.dailyLimit) {
      showFortuneUpgradeBanner("今日の占いはここまで！", "もっと占いを楽しみたい方は、有料会員プランをご覧ください。");
      showUpgradeModal("fortune_limit");
      return;
    }
    const cur = Number(map[typeId]?.count) || 0;
    map[typeId] = { count: cur + 1, at: new Date().toISOString(), charName: getFortuneChar().name, html: resultHtml };
    try { localStorage.setItem(getFortuneStorageKey(), JSON.stringify(map)); } catch (_) {}
  }
  if (area) area.innerHTML = resultHtml;
  renderFortuneBars();
  stage.querySelectorAll("button").forEach((b) => { b.disabled = false; });
}

const CHAR_PERSONAS = {
  "狩野みるく": {
    greet: "わ〜い！みるくが今日の運勢をバッチリ占っちゃうよ♪",
    daikichi: "おめでとうございます！大吉です！！今日はすっごくハッピーなご縁がいっぱい舞い込むよ〜！",
    normal: (rank) => `じゃーん！結果は【${rank}】だよ！今日も素敵な一日になりますように♪`,
  },
  "那須乃つつじ": {
    greet: "つつじにお任せください。心を落ち着けて、あなたのご縁を占いますね。",
    daikichi: "おめでとうございます！大吉です！お花の香りが届くような素晴らしいご縁が訪れますよ。",
    normal: (rank) => `本日の運勢は【${rank}】となりました。穏やかで優しいお時間をお過ごしくださいね。`,
  },
  "大俵ちか": {
    greet: "おっしゃ、ちかに任せとけ！今日の運気とご縁をズバッと占うぞ！",
    daikichi: "おめでとうございます！大吉だー！！最高の一日になること間違いなし！思いっきり楽しもうぜ！",
    normal: (rank) => `出たぞ！結果は【${rank}】だ！前向きに行けばきっと良いご縁につながるぞ！`,
  },
};

let fortuneStoreChars = [];
let fortuneStoreCharsLoaded = false;

function getFortuneCharacters() {
  return fortuneStoreChars;
}

async function loadFortuneStoreChars() {
  if (fortuneStoreCharsLoaded) return;
  try {
    const stores = await fetchMergedPanelStores();
    const mapped = stores.map((s) => ({
      storeId: s.storeId,
      storeName: s.name || s.storeId,
      name: s.characterName || "店舗キャラクター",
      image: resolveCardCharImage(s),
    }));
    if (mapped.length > 0) {
      fortuneStoreChars = mapped;
      fortuneStoreCharsLoaded = true;
      renderFortuneBars();
      renderFortuneStage();
    }
  } catch (_) {}
}

function getFortuneChar() {
  const list = getFortuneCharacters();
  return list[fortuneState.charIndex] || list[0] || { storeId: "", storeName: "", name: "店舗キャラクター", image: "" };
}

function getPersona(name) {
  return CHAR_PERSONAS[name] || {
    greet: `${name}が今日の運勢を占うよ！準備ができたらタップしてね。`,
    daikichi: "おめでとうございます！大吉です！素晴らしいご縁に恵まれる一日になりますように！",
    normal: (rank) => `本日の結果は【${rank}】です！今日も素敵なご縁がありますように♪`,
  };
}

function splitTtsSentences(text, maxLen = 55) {
  const cleaned = String(text || "").trim();
  if (!cleaned) return [];
  const raw = (cleaned.match(/[^。！？\n]+[。！？\n]*/g) || [cleaned]).map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (const s of raw) {
    if (s.length <= maxLen) {
      out.push(s);
      continue;
    }
    let rest = s;
    while (rest.length > maxLen) {
      let cut = rest.lastIndexOf("、", maxLen);
      if (cut < 12) cut = rest.lastIndexOf(" ", maxLen);
      if (cut < 12) cut = maxLen;
      else cut += 1;
      out.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

const ttsAudioUrlCache = new Map();
const ttsInflightCache = new Map();
let sharedVoiceAudio = null;
let voicePlaybackSession = 0;
let mouthWatchdogTimer = null;
let mouthPollTimer = null;

function getSharedVoiceAudio() {
  if (!sharedVoiceAudio) {
    sharedVoiceAudio = new Audio();
    sharedVoiceAudio.preload = "auto";
    sharedVoiceAudio.playsInline = true;
  }
  return sharedVoiceAudio;
}

let ttsServerEnabled = null;
async function checkTtsServerStatus() {
  if (ttsServerEnabled !== null) return ttsServerEnabled;
  try {
    const res = await fetch("/api/tts?action=status", { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    ttsServerEnabled = Boolean(res.ok && data?.enabled);
  } catch (_) {
    ttsServerEnabled = false;
  }
  return ttsServerEnabled;
}

let sharedAudioCtx = null;
let activeVoiceSource = null;

function getSharedAudioCtx() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  return sharedAudioCtx;
}

function unlockMobileAudio() {
  try {
    const ctx = getSharedAudioCtx();
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    if (ctx) {
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    }
  } catch (_) {}
  try {
    const audio = getSharedVoiceAudio();
    if (!audio.src) {
      audio.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
    }
    audio.load();
  } catch (_) {}
}

function setCharacterMouthAmplitude(amp = 0) {
  const safeAmp = Math.max(0, Math.min(1, Number(amp) || 0));
  const scaleY = (1 + safeAmp * 0.055).toFixed(3);
  const offsetY = (-safeAmp * 3.5).toFixed(2);
  for (const id of ["#fortune-char-avatar", "#talk-active-avatar"]) {
    const elNode = $(id);
    if (elNode) {
      elNode.style.transform = safeAmp > 0.02 ? `translateY(${offsetY}px) scaleY(${scaleY})` : "";
    }
  }
}

function setCharacterMouthActive(active) {
  for (const id of ["#fortune-char-avatar", "#talk-active-avatar"]) {
    const avatar = $(id);
    if (avatar) {
      avatar.classList.toggle("goen-mouth-talking", Boolean(active));
      if (!active) avatar.style.transform = "";
    }
  }
  for (const id of ["#fortune-mouth-indicator", "#talk-mouth-indicator"]) {
    const indicator = $(id);
    if (indicator) {
      indicator.hidden = !active;
    }
  }
  const video = $("#fortune-char-video");
  if (video && video.tagName === "VIDEO") {
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.disablePictureInPicture = true;
    if (active) {
      video.play().catch(() => {});
    } else {
      try { video.pause(); } catch (_) {}
    }
  }
}

function clearMouthSyncTimers() {
  if (mouthWatchdogTimer) {
    clearTimeout(mouthWatchdogTimer);
    mouthWatchdogTimer = null;
  }
  if (mouthPollTimer) {
    clearInterval(mouthPollTimer);
    mouthPollTimer = null;
  }
}

function stopCharacterVoice() {
  voicePlaybackSession += 1;
  clearMouthSyncTimers();
  setCharacterMouthActive(false);
  if (activeVoiceSource) {
    try {
      activeVoiceSource.onended = null;
      activeVoiceSource.stop();
    } catch (_) {}
    activeVoiceSource = null;
  }
  if (sharedVoiceAudio) {
    try {
      sharedVoiceAudio.onplaying = null;
      sharedVoiceAudio.onended = null;
      sharedVoiceAudio.onerror = null;
      sharedVoiceAudio.pause();
    } catch (_) {}
  }
}

async function fetchTtsChunkUrl(chunkText, characterName, voicePreset, mood = "normal") {
  const safeMood = mood === "happy" || mood === "calm" ? mood : "normal";
  const cacheKey = `auto::${characterName}::${safeMood}::${chunkText}`;
  if (ttsAudioUrlCache.has(cacheKey)) {
    return ttsAudioUrlCache.get(cacheKey);
  }
  if (ttsInflightCache.has(cacheKey)) {
    return ttsInflightCache.get(cacheKey);
  }
  const p = (async () => {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: chunkText,
        characterName,
        voicePreset: "auto",
        mood: safeMood,
      }),
    });
    if (!res.ok) {
      throw new Error(`TTS HTTP ${res.status}`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    if (ttsAudioUrlCache.size >= 60) {
      const oldestKey = ttsAudioUrlCache.keys().next().value;
      const oldestUrl = ttsAudioUrlCache.get(oldestKey);
      ttsAudioUrlCache.delete(oldestKey);
      if (oldestUrl) {
        try { URL.revokeObjectURL(oldestUrl); } catch (_) {}
      }
    }
    ttsAudioUrlCache.set(cacheKey, url);
    return url;
  })().finally(() => {
    ttsInflightCache.delete(cacheKey);
  });
  ttsInflightCache.set(cacheKey, p);
  return p;
}

function prefetchCharacterVoice(text, characterName, voicePreset = "auto", mood = "normal") {
  const chunks = splitTtsSentences(text, 55);
  if (!chunks.length) return;
  // 全チャンクをバックグラウンドで事前プリフェッチ
  chunks.forEach((ch) => {
    fetchTtsChunkUrl(ch, characterName, voicePreset, mood).catch(() => {});
  });
}

function resolveCharacterAudioTuning(characterName = "", mood = "normal") {
  // VOICEVOXキャラクター本来の声質を活かしつつ、占い結果の感情差をつける
  if (mood === "happy") return { playbackRate: 1.03, volume: 1.0 };
  if (mood === "calm") return { playbackRate: 0.97, volume: 0.80 };
  return { playbackRate: 1.0, volume: 0.96 };
}

async function playWithWebAudio(audioUrl, sessionId, tuning) {
  const ctx = getSharedAudioCtx();
  if (!ctx) return false;
  if (ctx.state === "suspended") {
    await ctx.resume();
  }
  const res = await fetch(audioUrl);
  const arrBuf = await res.arrayBuffer();
  if (sessionId !== voicePlaybackSession) return true;
  const audioBuf = await ctx.decodeAudioData(arrBuf);
  if (sessionId !== voicePlaybackSession) return true;

  await new Promise((resolve) => {
    let settled = false;
    let rafId = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (rafId) cancelAnimationFrame(rafId);
      clearMouthSyncTimers();
      if (activeVoiceSource === src) activeVoiceSource = null;
      setCharacterMouthAmplitude(0);
      setCharacterMouthActive(false);
      resolve();
    };
    const src = ctx.createBufferSource();
    src.buffer = audioBuf;
    src.playbackRate.value = tuning.playbackRate;
    const gain = ctx.createGain();
    gain.gain.value = tuning.volume;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    const freqData = new Uint8Array(analyser.frequencyBinCount);
    src.connect(gain);
    gain.connect(analyser);
    analyser.connect(ctx.destination);
    activeVoiceSource = src;
    src.onended = finish;
    const expectedMs = Math.ceil((audioBuf.duration / tuning.playbackRate) * 1000) + 1200;
    mouthWatchdogTimer = setTimeout(finish, Math.max(2500, expectedMs));
    src.start(0);
    setTimeout(() => {
      if (!settled && sessionId === voicePlaybackSession) {
        setCharacterMouthActive(true);
        const tickLip = () => {
          if (settled || sessionId !== voicePlaybackSession) return;
          analyser.getByteTimeDomainData(freqData);
          let sum = 0;
          for (let i = 0; i < freqData.length; i += 1) {
            const v = (freqData[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / freqData.length);
          setCharacterMouthAmplitude(Math.min(1, rms * 4.5));
          rafId = requestAnimationFrame(tickLip);
        };
        rafId = requestAnimationFrame(tickLip);
      }
    }, 20);
  });
  return true;
}

function playSingleAudioUrl(audioUrl, sessionId, { characterName = "", mood = "normal", voicePreset = "auto" } = {}) {
  const tuning = resolveCharacterAudioTuning(characterName, mood, voicePreset);
  return playWithWebAudio(audioUrl, sessionId, tuning)
    .then((handled) => {
      if (handled) return;
      return playWithHtmlAudio(audioUrl, sessionId, tuning);
    })
    .catch(() => playWithHtmlAudio(audioUrl, sessionId, tuning));
}

function playWithHtmlAudio(audioUrl, sessionId, tuning) {
  return new Promise((resolve) => {
    if (sessionId !== voicePlaybackSession) {
      resolve();
      return;
    }
    const audio = getSharedVoiceAudio();
    try {
      audio.preservesPitch = false;
      audio.webkitPreservesPitch = false;
      audio.mozPreservesPitch = false;
      audio.playbackRate = tuning.playbackRate;
      audio.volume = tuning.volume;
    } catch (_) {}
    let mouthStarted = false;
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      clearMouthSyncTimers();
      audio.onplaying = null;
      audio.onended = null;
      audio.onerror = null;
      setCharacterMouthActive(false);
      resolve();
    };

    const tryStartMouth = () => {
      if (settled || sessionId !== voicePlaybackSession) return;
      if (!mouthStarted && !audio.paused && audio.currentTime > 0.01) {
        mouthStarted = true;
        setCharacterMouthActive(true);
      }
    };

    audio.onplaying = () => {
      tryStartMouth();
      if (!mouthPollTimer) {
        mouthPollTimer = setInterval(tryStartMouth, 35);
      }
    };
    audio.onended = finish;
    audio.onerror = finish;

    // 口が開きっぱなしになるのを防ぐ監視タイマー（watchdogTimer）
    mouthWatchdogTimer = setTimeout(finish, 18000);

    audio.src = audioUrl;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(finish);
    }
  });
}

async function speakWithCharacterVoice(text, { characterName = "", voicePreset = "auto", mood = "normal" } = {}) {
  const chunks = splitTtsSentences(text, 55);
  if (!chunks.length) return;
  stopCharacterVoice();
  const sessionId = voicePlaybackSession;

  // 全文チャンクを並列プリフェッチ開始し、1文目が届いた瞬間に再生開始
  const chunkPromises = chunks.map((ch) => fetchTtsChunkUrl(ch, characterName, voicePreset, mood));

  for (let i = 0; i < chunkPromises.length; i += 1) {
    if (sessionId !== voicePlaybackSession) return;
    try {
      const audioUrl = await chunkPromises[i];
      if (sessionId !== voicePlaybackSession) return;
      await playSingleAudioUrl(audioUrl, sessionId, { characterName, mood, voicePreset });
    } catch (_) {
      setCharacterMouthActive(false);
      return;
    }
  }
}

function speakFortune(text, characterName = getFortuneChar().name, mood = "normal") {
  if (!fortuneState.voiceOn || !text) return;
  speakWithCharacterVoice(text, {
    characterName,
    voicePreset: fortuneState.voicePreset || "auto",
    mood,
  });
}

function ensureFortuneAnimStyle() {
  if (document.getElementById("fortune-anim-style")) return;
  const style = document.createElement("style");
  style.id = "fortune-anim-style";
  style.textContent = `
    @keyframes fortuneFall {
      0% { transform: translateY(-20px) rotate(0deg) scale(1); opacity: 1; }
      100% { transform: translateY(420px) rotate(540deg) scale(0.9); opacity: 0; }
    }
    @keyframes fortuneShake {
      0%,100% { transform: rotate(0deg); }
      25% { transform: rotate(-7deg); }
      50% { transform: rotate(7deg); }
      75% { transform: rotate(-5deg); }
    }
    @keyframes goenMouthTalk {
      0%,100% { transform: translateY(0) scaleY(1); box-shadow: 0 0 0 0 rgba(245,158,11,0.4); }
      50% { transform: translateY(-2px) scaleY(1.04); box-shadow: 0 0 0 6px rgba(245,158,11,0); }
    }
    .goen-mouth-talking {
      animation: goenMouthTalk 0.34s ease-in-out infinite;
      border-color: #e11d48 !important;
    }
  `;
  document.head.appendChild(style);
}

function launchFortuneConfetti(stage) {
  if (!stage) return;
  const old = stage.querySelector(".fortune-confetti-layer");
  if (old) old.remove();
  const layer = document.createElement("div");
  layer.className = "fortune-confetti-layer";
  layer.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:20;";
  ensureFortuneAnimStyle();
  const petals = ["🌸", "🌺", "✨", "🎊", "💐", "🌷", "⭐"];
  for (let i = 0; i < 36; i++) {
    const span = document.createElement("span");
    span.textContent = petals[i % petals.length];
    const left = Math.random() * 96;
    const delay = (Math.random() * 0.9).toFixed(2);
    const dur = (2.2 + Math.random() * 1.4).toFixed(2);
    const size = 16 + Math.floor(Math.random() * 14);
    span.style.cssText = `position:absolute;top:-24px;left:${left}%;font-size:${size}px;animation:fortuneFall ${dur}s ease-in ${delay}s forwards;`;
    layer.appendChild(span);
  }
  stage.appendChild(layer);
  setTimeout(() => layer.remove(), 4200);
}

function buildCharSpeechHeader(char, speechText) {
  ensureFortuneAnimStyle();
  const displayName = char.storeName ? `${char.storeName}（${char.name}）` : char.name;
  const avatarHtml = char.image
    ? `<img id="fortune-char-avatar" src="${escapeCouponHtml(char.image)}" alt="${escapeCouponHtml(displayName)}" style="width:72px;height:72px;object-fit:contain;border-radius:14px;background:#fff8eb;border:2px solid #f59e0b;flex-shrink:0;">`
    : `<div id="fortune-char-avatar" style="width:72px;height:72px;display:flex;align-items:center;justify-content:center;border-radius:14px;background:#fff8eb;border:2px dashed #fcd34d;color:#b45309;font-size:28px;flex-shrink:0;">🎴</div>`;
  return `
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
      ${avatarHtml}
      <div style="flex:1;background:#fffbeb;border:1.5px solid #fcd34d;border-radius:14px;padding:10px 14px;position:relative;">
        <div style="display:flex;align-items:center;gap:6px;margin-bottom:2px;">
          <span style="font-size:11.5px;font-weight:800;color:#b45309;">${displayName}</span>
          <span id="fortune-mouth-indicator" hidden style="font-size:10.5px;font-weight:800;background:#ffe4e6;color:#be123c;padding:1px 7px;border-radius:999px;">🎤 お話し中</span>
        </div>
        <div style="font-size:13.5px;font-weight:700;color:#451a03;line-height:1.55;">${speechText}</div>
      </div>
    </div>
  `;
}

function renderFortuneStage() {
  const stage = $("#fortune-stage");
  if (!stage) return;
  const char = getFortuneChar();
  const persona = getPersona(char.name);
  const memberName = getMemberDisplayName();
  const typeObj = FORTUNE_TYPES.find((ft) => ft.id === fortuneState.type) || FORTUNE_TYPES[0];
  const doneEntry = getTodayFortuneEntry(fortuneState.type);
  if (doneEntry) {
    stage.innerHTML = `
      ${buildCharSpeechHeader(char, `${memberName}さん、今日の「${typeObj.label}」はすでに占い済みだよ！また明日（0時以降）に占おうね♪`)}
      <div style="margin:8px 0 12px;padding:10px 14px;border-radius:12px;background:#fef3c7;border:1px solid #fcd34d;color:#92400e;font-size:13px;font-weight:800;text-align:center;">
        ✅ 本日の「${typeObj.label}」は終了しました（各占い1日1回まで・翌日0時にリセット）
      </div>
      <div id="fortune-result-area">${doneEntry.html || ""}</div>
    `;
    return;
  }

  if (fortuneState.type === "omikuji") {
    const greetLine = `${memberName}さんの今日の運勢は？`;
    if (fortuneState.voiceOn && ttsServerEnabled === true) {
      prefetchCharacterVoice(greetLine, char.name, fortuneState.voicePreset);
    }
    const omikujiSvg = `
      <svg viewBox="0 0 120 120" width="94" height="94" style="display:inline-block;filter:drop-shadow(0 4px 10px rgba(180,83,9,.22));" aria-hidden="true">
        <rect x="40" y="34" width="40" height="72" rx="8" fill="#d97706" stroke="#92400e" stroke-width="3"/>
        <polygon points="36,34 84,34 76,22 44,22" fill="#f59e0b" stroke="#92400e" stroke-width="2.5"/>
        <rect x="48" y="46" width="24" height="46" rx="4" fill="#fffbeb" stroke="#b45309" stroke-width="1.5"/>
        <text x="60" y="61" text-anchor="middle" font-size="11" font-weight="900" fill="#b91c1c">お</text>
        <text x="60" y="73" text-anchor="middle" font-size="11" font-weight="900" fill="#b91c1c">み</text>
        <text x="60" y="85" text-anchor="middle" font-size="11" font-weight="900" fill="#b91c1c">く</text>
        <rect x="57" y="6" width="6" height="20" rx="2" fill="#fef3c7" stroke="#b45309" stroke-width="1.5"/>
        <rect x="57" y="6" width="6" height="5" fill="#dc2626"/>
        <path d="M40 42 C32 42, 32 52, 40 52" fill="none" stroke="#dc2626" stroke-width="3"/>
      </svg>
    `;
    stage.innerHTML = `
      ${buildCharSpeechHeader(char, `${memberName}さん、今日の運勢は？おみくじを引いてみよう！${persona.greet}`)}
      <div style="text-align:center;padding:12px 0;">
        <div id="omikuji-box" style="margin-bottom:10px;">${omikujiSvg}</div>
        <button id="btn-draw-omikuji" type="button" class="button" style="background:linear-gradient(135deg,#e11d48,#f59e0b);color:#fff;font-size:16px;padding:12px 28px;border-radius:999px;">
          ⛩️ 今日の運勢！おみくじを引く
        </button>
      </div>
      <div id="fortune-result-area"></div>
    `;
    const omikujiPool = [
      { rank: "大吉", weight: 28, color: "#dc2626", bg: "#fef2f2", border: "#f87171",
        overall: "素晴らしい幸運が舞い込む最高の一日！新しい場所への一歩が大きなご縁を呼びます。",
        love: "運命的な出会いや、大切な人との絆がぐっと深まる予感。",
        work: "直感が冴えわたり、これまでの努力が実を結びます。",
        health: "エネルギーに満ちて絶好調！笑顔がさらに運気を上げます。",
        luckyColor: "さくらピンク", luckySpot: "地元のカフェ・神社仏閣" },
      { rank: "中吉", weight: 26, color: "#d97706", bg: "#fffbeb", border: "#fbbf24",
        overall: "穏やかで嬉しい出来事が続く好調な日。人との会話を大切にすると吉。",
        love: "思いやりのひと言が相手の心を温めます。",
        work: "丁寧な進め方が周囲からの信頼につながります。",
        health: "お気に入りの飲み物でひと息つくとさらに快調。",
        luckyColor: "ハニーゴールド", luckySpot: "駅近のパン屋さん・公園" },
      { rank: "吉", weight: 22, color: "#15803d", bg: "#f0fdf4", border: "#4ade80",
        overall: "安定した良い運気。身近な人たちへの「ありがとう」が幸せを広げます。",
        love: "自然な笑顔が素敵なご縁を引き寄せます。",
        work: "コツコツ進めることで思いがけない良い発見がありそう。",
        health: "軽いストレッチや散歩でリフレッシュしましょう。",
        luckyColor: "若葉グリーン", luckySpot: "商店街・道の駅" },
      { rank: "小吉", weight: 14, color: "#0369a1", bg: "#f0f9ff", border: "#38bdf8",
        overall: "小さな幸運が積み重なる日。焦らずマイペースに進むのが開運の鍵。",
        love: "まずは自分の好きなことを楽しむと魅力が輝きます。",
        work: "メモや整理整頓をすると運気がアップ！",
        health: "今夜は早めにゆっくり休んでパワー充電を。",
        luckyColor: "スカイブルー", luckySpot: "書店・静かな喫茶店" },
      { rank: "末吉", weight: 10, color: "#6d28d9", bg: "#f5f3ff", border: "#a78bfa",
        overall: "これから運気がぐんぐん上昇するスタートの日！準備を整えてチャンスを待とう。",
        love: "古い友人や家族への連絡から嬉しいご縁がつながりそう。",
        work: "基本を大切にすると後半に大きな追い風が吹きます。",
        health: "温かい食事で心も体もポカポカに。",
        luckyColor: "ラベンダー", luckySpot: "温泉・お花屋さん" },
    ];
    if (fortuneState.voiceOn && ttsServerEnabled !== false) {
      omikujiPool.forEach((item) => {
        const m = item.rank === "大吉" ? persona.daikichi : persona.normal(item.rank);
        const md = (item.rank === "大吉" || item.rank === "中吉") ? "happy" : (item.rank === "小吉" || item.rank === "末吉") ? "calm" : "normal";
        const firstChunk = splitTtsSentences(m + " " + item.overall, 55)[0];
        if (firstChunk) fetchTtsChunkUrl(firstChunk, char.name, "auto", md).catch(() => {});
      });
    }
    stage.querySelector("#btn-draw-omikuji").onclick = () => {
      if (getTodayFortuneEntry("omikuji")) return;
      unlockMobileAudio();
      const box = stage.querySelector("#omikuji-box");
      const btn = stage.querySelector("#btn-draw-omikuji");
      btn.disabled = true;
      if (box) box.style.animation = "fortuneShake 0.35s ease-in-out 1";

      const totalW = omikujiPool.reduce((a, b) => a + b.weight, 0);
      let rnd = Math.random() * totalW;
      let pick = omikujiPool[0];
      for (const item of omikujiPool) {
        rnd -= item.weight;
        if (rnd <= 0) { pick = item; break; }
      }
      const isDaikichi = pick.rank === "大吉";
      const msg = isDaikichi ? persona.daikichi : persona.normal(pick.rank);
      const omikujiMood = (pick.rank === "大吉" || pick.rank === "中吉") ? "happy" : (pick.rank === "小吉" || pick.rank === "末吉") ? "calm" : "normal";
      const speechText = msg + " " + pick.overall;
      if (isDaikichi) launchFortuneConfetti(stage);
      speakFortune(speechText, char.name, omikujiMood);

      const resultHtml = `
        <div style="margin-top:10px;background:${pick.bg};border:2px solid ${pick.border};border-radius:14px;padding:16px;">
          <div style="text-align:center;margin-bottom:10px;">
            <div style="font-size:12px;font-weight:800;color:${pick.color};">⛩️ ご縁おみくじ結果 ⛩️</div>
            <div style="font-size:34px;font-weight:900;color:${pick.color};letter-spacing:4px;margin:4px 0;">【 ${pick.rank} 】</div>
            <p style="margin:0;font-size:13.5px;font-weight:800;color:#1e293b;">${char.name}：「${msg}」</p>
          </div>
          <div style="background:#fff;border-radius:10px;padding:12px;font-size:13px;line-height:1.7;color:#334155;">
            <div><strong>✨ 全体運：</strong>${pick.overall}</div>
            <div><strong>💕 ご縁・恋愛運：</strong>${pick.love}</div>
            <div><strong>💼 仕事・金運：</strong>${pick.work}</div>
            <div><strong>🍀 健康運：</strong>${pick.health}</div>
            <div style="margin-top:6px;padding-top:6px;border-top:1px dashed #cbd5e1;">
              <strong>🎨 ラッキーカラー：</strong>${pick.luckyColor} ／ <strong>📍 ラッキースポット：</strong>${pick.luckySpot}
            </div>
          </div>
        </div>
      `;
      completeFortuneToday(stage, "omikuji", resultHtml);
    };
  } else if (fortuneState.type === "tarot") {
    const cards = [
      { title: "THE SUN（太陽）", emoji: "☀️", msg: "すべてが明るく照らされる大幸運！自信を持って一歩踏み出そう。", action: "気になるお店や人に自分から声をかけてみて！" },
      { title: "THE LOVERS（恋人）", emoji: "💞", msg: "心ときめく素敵なご縁や調和が訪れるサインです。", action: "「ありがとう」を普段より多く伝えると最高！" },
      { title: "THE STAR（星）", emoji: "🌟", msg: "願いや目標に向かって希望の光が差し込む一日です。", action: "やりたかったことを1つ今日始めてみよう！" },
      { title: "WHEEL OF FORTUNE（運命の輪）", emoji: "🎡", msg: "嬉しい偶然やチャンスが巡ってくる転換点です！", action: "いつもと違う道を通ってみると良い発見があるかも♪" },
      { title: "THE EMPRESS（女帝）", emoji: "👑", msg: "豊かさと優しさに包まれる実り多き日になります。", action: "美味しいスイーツや食事で自分にご褒美を！" },
    ];
    stage.innerHTML = `
      ${buildCharSpeechHeader(char, `${memberName}さん、ピンと来たタロットカードを1枚タップして選んでね！`)}
      <div id="tarot-cards" style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:12px 0;">
        ${[0,1,2].map(i => `
          <button type="button" data-tarot="${i}" style="padding:26px 8px;border-radius:12px;border:2px solid #8b5cf6;background:linear-gradient(135deg,#4c1d95,#6d28d9);color:#fef08a;font-size:28px;font-weight:800;cursor:pointer;">
            🃏<div style="font-size:11px;margin-top:4px;color:#ede9fe;">カード ${i+1}</div>
          </button>
        `).join("")}
      </div>
      <div id="fortune-result-area"></div>
    `;
    if (fortuneState.voiceOn && ttsServerEnabled !== false) {
      cards.forEach((c) => {
        const firstChunk = splitTtsSentences(`出たカードは【${c.title}】！${c.msg}`, 55)[0];
        if (firstChunk) fetchTtsChunkUrl(firstChunk, char.name, "auto", "normal").catch(() => {});
      });
    }
    stage.querySelectorAll("[data-tarot]").forEach((btn) => {
      btn.onclick = () => {
        if (getTodayFortuneEntry("tarot")) return;
        unlockMobileAudio();
        const pick = cards[Math.floor(Math.random() * cards.length)];
        launchFortuneConfetti(stage);
        const line = `出たカードは【${pick.title}】！${pick.msg}`;
        speakFortune(line);
        const resultHtml = `
          <div style="background:#f5f3ff;border:2px solid #8b5cf6;border-radius:14px;padding:16px;text-align:center;">
            <div style="font-size:44px;">${pick.emoji}</div>
            <div style="font-size:18px;font-weight:900;color:#5b21b6;margin:4px 0;">${pick.title}</div>
            <p style="margin:6px 0;font-size:13.5px;font-weight:700;color:#1e293b;">${char.name}：「${pick.msg}」</p>
            <div style="background:#fff;border-radius:10px;padding:10px;font-size:13px;color:#4c1d95;">
              <strong>🌟 開運アクション：</strong>${pick.action}
            </div>
          </div>
        `;
        completeFortuneToday(stage, "tarot", resultHtml);
      };
    });
  } else if (fortuneState.type === "zodiac") {
    const signs = ["牡羊座","牡牛座","双子座","蟹座","獅子座","乙女座","天秤座","蠍座","射手座","山羊座","水瓶座","魚座"];
    stage.innerHTML = `
      ${buildCharSpeechHeader(char, `${memberName}さんの星座を選んでね！今日の星の動きから運勢をお伝えするよ⭐`)}
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:12px;">
        ${signs.map(z => `<button type="button" data-zodiac="${z}" class="secondary" style="padding:8px 4px;font-size:12px;font-weight:700;">${z}</button>`).join("")}
      </div>
      <div id="fortune-result-area"></div>
    `;
    stage.querySelectorAll("[data-zodiac]").forEach((btn) => {
      btn.onclick = () => {
        if (getTodayFortuneEntry("zodiac")) return;
        unlockMobileAudio();
        const z = btn.dataset.zodiac;
        const daySeed = getFortuneDateKey().split("").reduce((a, c) => a + c.charCodeAt(0), 0) + z.charCodeAt(0);
        const stars = 3 + (daySeed % 3);
        const starStr = "★".repeat(stars) + "☆".repeat(5 - stars);
        const items = ["ハンカチ", "お気に入りのペン", "ホットコーヒー", "スマホストラップ", "季節の花", "ハンドクリーム"];
        const advice = [
          "今日は思いがけない嬉しいメッセージが届きそう！",
          "笑顔で挨拶すると、素敵なチャンスが舞い込みます♪",
          "少しだけ背伸びしたチャレンジが大成功する予感！",
          "お気に入りのお店に立ち寄ると幸運度がアップします！",
        ];
        const item = items[daySeed % items.length];
        const adv = advice[daySeed % advice.length];
        if (stars === 5) launchFortuneConfetti(stage);
        const zMood = stars >= 5 ? "happy" : stars <= 3 ? "calm" : "normal";
        speakFortune(`${z}の今日の運勢は5つ星中${stars}つ！${adv}`, char.name, zMood);
        const resultHtml = `
          <div style="background:#eff6ff;border:2px solid #3b82f6;border-radius:14px;padding:16px;">
            <div style="font-size:18px;font-weight:900;color:#1d4ed8;">⭐ ${z} の今日の運勢：${starStr}</div>
            <p style="margin:8px 0;font-size:13.5px;font-weight:700;color:#1e293b;">${char.name}：「${adv}」</p>
            <div style="background:#fff;border-radius:10px;padding:10px;font-size:13px;color:#1e3a8a;">
              <strong>🎁 今日のラッキーアイテム：</strong>${item}
            </div>
          </div>
        `;
        completeFortuneToday(stage, "zodiac", resultHtml);
      };
    });
  } else if (fortuneState.type === "color") {
    const moods = ["ワクワクしたい", "癒されたい", "元気を出したい", "新しい出会い希望"];
    const results = [
      { colorName: "チェリーピンク", hex: "#f43f5e", partner: "笑顔が明るく、よく話す人", spot: "スイーツ店・パン屋さん", msg: "華やかなピンクがあなたの魅力を最大限に引き出します！" },
      { colorName: "ミントグリーン", hex: "#10b981", partner: "聞き上手で優しい人", spot: "緑の多い公園・カフェ", msg: "爽やかなグリーンで心穏やかに過ごすと良いご縁に恵まれます♪" },
      { colorName: "サンシャインイエロー", hex: "#f59e0b", partner: "行動力があって前向きな人", spot: "商店街・イベント広場", msg: "元気なイエローがポジティブな出会いを引き寄せます！" },
      { colorName: "アクアブルー", hex: "#0ea5e9", partner: "誠実で落ち着いた人", spot: "観光スポット・美術館", msg: "澄んだブルーを取り入れると直感が冴えてベストな選択ができます！" },
    ];
    stage.innerHTML = `
      ${buildCharSpeechHeader(char, `今の気分を選んでね！${char.name}が今日のご縁カラーと相性を占うよ💕`)}
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
        ${moods.map((m, idx) => `<button type="button" data-mood="${idx}" class="secondary" style="padding:9px 14px;font-weight:700;">${m}</button>`).join("")}
      </div>
      <div id="fortune-result-area"></div>
    `;
    if (fortuneState.voiceOn && ttsServerEnabled !== false) {
      results.forEach((r) => {
        const firstChunk = splitTtsSentences(`今日のご縁カラーは${r.colorName}！${r.msg}`, 55)[0];
        if (firstChunk) fetchTtsChunkUrl(firstChunk, char.name, "auto", "normal").catch(() => {});
      });
    }
    stage.querySelectorAll("[data-mood]").forEach((btn) => {
      btn.onclick = () => {
        if (getTodayFortuneEntry("color")) return;
        unlockMobileAudio();
        const pick = results[Number(btn.dataset.mood) % results.length];
        speakFortune(`今日のご縁カラーは${pick.colorName}！${pick.msg}`);
        const resultHtml = `
          <div style="background:#fdf2f8;border:2px solid #ec4899;border-radius:14px;padding:16px;">
            <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px;">
              <span style="width:42px;height:42px;border-radius:50%;background:${pick.hex};display:inline-block;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.15);"></span>
              <div>
                <div style="font-size:12px;color:#be185d;font-weight:800;">今日のご縁ラッキーカラー</div>
                <div style="font-size:19px;font-weight:900;color:#831843;">${pick.colorName}</div>
              </div>
            </div>
            <p style="margin:6px 0;font-size:13.5px;font-weight:700;color:#1e293b;">${char.name}：「${pick.msg}」</p>
            <div style="background:#fff;border-radius:10px;padding:10px;font-size:13px;color:#831843;line-height:1.65;">
              <div><strong>🤝 今日相性の良い人：</strong>${pick.partner}</div>
              <div><strong>📍 おすすめご縁スポット：</strong>${pick.spot}</div>
            </div>
          </div>
        `;
        completeFortuneToday(stage, "color", resultHtml);
      };
    });
  } else if (fortuneState.type === "stone") {
    const stones = [
      { name: "ローズクォーツ", emoji: "🌸", meaning: "愛と優しさのご縁を結ぶお守り", msg: "今日は自分をたくさん褒めてあげてね。優しいご縁が広がるよ！" },
      { name: "シトリン", emoji: "🌟", meaning: "金運と笑顔を呼ぶ太陽のお守り", msg: "お金や仕事面で嬉しいニュースが舞い込むかも！明るく過ごそう！" },
      { name: "アクアマリン", emoji: "💧", meaning: "穏やかな心と良質なコミュニケーション", msg: "伝えるべき想いがスムーズに届く日。大切な人に連絡してみよう！" },
      { name: "アメジスト", emoji: "🔮", meaning: "直感力アップと魔除けのお守り", msg: "迷ったときは最初の直感を信じて大丈夫！${char.name}も応援してるよ！" },
    ];
    stage.innerHTML = `
      ${buildCharSpeechHeader(char, "気になるパワーストーンを直感で1つ選んでみて！今日のお守りメッセージを伝えるね💎")}
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:12px;">
        ${stones.map((st, idx) => `
          <button type="button" data-stone="${idx}" class="secondary" style="padding:14px 10px;font-weight:800;font-size:13.5px;">
            ${st.emoji} ${st.name}
          </button>
        `).join("")}
      </div>
      <div id="fortune-result-area"></div>
    `;
    if (fortuneState.voiceOn && ttsServerEnabled !== false) {
      stones.forEach((st) => {
        const msg = st.msg.replace("${char.name}", char.name);
        const firstChunk = splitTtsSentences(`選んだお守りは${st.name}！${st.meaning}。${msg}`, 55)[0];
        if (firstChunk) fetchTtsChunkUrl(firstChunk, char.name, "auto", "normal").catch(() => {});
      });
    }
    stage.querySelectorAll("[data-stone]").forEach((btn) => {
      btn.onclick = () => {
        if (getTodayFortuneEntry("stone")) return;
        unlockMobileAudio();
        const st = stones[Number(btn.dataset.stone)];
        const msg = st.msg.replace("${char.name}", char.name);
        launchFortuneConfetti(stage);
        speakFortune(`選んだお守りは${st.name}！${st.meaning}。${msg}`);
        const resultHtml = `
          <div style="background:#f0fdfa;border:2px solid #14b8a6;border-radius:14px;padding:16px;text-align:center;">
            <div style="font-size:40px;">${st.emoji}</div>
            <div style="font-size:18px;font-weight:900;color:#0f766e;margin:4px 0;">${st.name}</div>
            <div style="font-size:12.5px;font-weight:700;color:#115e59;margin-bottom:8px;">${st.meaning}</div>
            <p style="margin:0;background:#fff;border-radius:10px;padding:10px;font-size:13.5px;font-weight:700;color:#1e293b;">
              ${char.name}：「${msg}」
            </p>
          </div>
        `;
        completeFortuneToday(stage, "stone", resultHtml);
      };
    });
  }
}

function renderFortuneBars() {
  const charBar = $("#fortune-char-bar");
  const typeBar = $("#fortune-type-bar");
  const voiceBtn = $("#fortune-voice-toggle");
  if (!charBar || !typeBar) return;

  if (voiceBtn) {
    voiceBtn.textContent = fortuneState.voiceOn ? "🔊 キャラ音声 ON" : "🔇 キャラ音声 OFF";
    voiceBtn.onclick = () => {
      fortuneState.voiceOn = !fortuneState.voiceOn;
      if (fortuneState.voiceOn) {
        unlockMobileAudio();
      } else {
        stopCharacterVoice();
      }
      renderFortuneBars();
    };
    const oldPresetSel = $("#fortune-voice-preset");
    if (oldPresetSel) oldPresetSel.remove();
    fortuneState.voicePreset = "auto";
  }

  charBar.innerHTML = "";
  const fortuneChars = getFortuneCharacters();
  if (!fortuneChars.length) {
    charBar.innerHTML = '<span style="font-size:12px;color:#64748b;">店舗別キャラクターを読み込み中...</span>';
  }
  if (fortuneState.charIndex >= fortuneChars.length) fortuneState.charIndex = 0;
  fortuneChars.forEach((c, idx) => {
    const active = idx === fortuneState.charIndex;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.style.cssText = active
      ? "display:flex;flex-direction:column;align-items:center;gap:3px;padding:8px 8px;border-radius:12px;border:2px solid #f59e0b;background:#fffbeb;cursor:pointer;min-width:92px;max-width:118px;flex-shrink:0;"
      : "display:flex;flex-direction:column;align-items:center;gap:3px;padding:8px 8px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;cursor:pointer;min-width:92px;max-width:118px;flex-shrink:0;";
    const sub = c.storeName ? `<span style="font-size:9.5px;font-weight:700;color:#b45309;line-height:1.2;text-align:center;display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden;">${escapeCouponHtml(c.storeName)}</span>` : "";
    const thumb = c.image
      ? `<img src="${escapeCouponHtml(c.image)}" alt="${escapeCouponHtml(c.name)}" style="width:48px;height:48px;object-fit:contain;border-radius:8px;">`
      : `<div style="width:48px;height:48px;display:flex;align-items:center;justify-content:center;border-radius:8px;background:#fffbeb;border:1px dashed #fcd34d;color:#b45309;font-size:20px;">🎴</div>`;
    btn.innerHTML = `${thumb}${sub}<span style="font-size:11px;font-weight:800;color:#0f172a;white-space:nowrap;">${escapeCouponHtml(c.name)}</span>`;
    btn.onclick = () => {
      unlockMobileAudio();
      stopCharacterVoice();
      fortuneState.charIndex = idx;
      renderFortuneBars();
      renderFortuneStage();
    };
    charBar.appendChild(btn);
  });

  typeBar.innerHTML = "";
  const info = getFortunePlanInfo();
  const localMap = !currentUser ? getTodayFortuneMap() : {};
  FORTUNE_TYPES.forEach((ft) => {
    const active = ft.id === fortuneState.type;
    const allowed = info.allowedTypes.includes(ft.id);
    const used = currentUser ? (Number(info.usedCounts[ft.id]) || 0) : (Number(localMap[ft.id]?.count) || 0);
    const isDone = allowed && used >= info.dailyPerType;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.style.cssText = !allowed
      ? "padding:8px 12px;border-radius:999px;border:1px dashed #f472b6;background:#fdf2f8;color:#9d174d;font-size:12px;font-weight:800;cursor:pointer;"
      : active
      ? "padding:8px 12px;border-radius:999px;border:2px solid #d97706;background:#d97706;color:#fff;font-size:12.5px;font-weight:800;cursor:pointer;"
      : isDone
        ? "padding:8px 12px;border-radius:999px;border:1px solid #cbd5e1;background:#f1f5f9;color:#64748b;font-size:12.5px;font-weight:700;cursor:pointer;"
        : "padding:8px 12px;border-radius:999px;border:1px solid #cbd5e1;background:#fff;color:#334155;font-size:12.5px;font-weight:700;cursor:pointer;";
    btn.textContent = !allowed ? `🔒 ${ft.label}` : `${ft.label} (${used}/${info.dailyPerType})`;
    btn.onclick = () => {
      if (!allowed) {
        const tierLabel = ft.id === "stone" ? "980円会員（ご縁アンバサダー）" : "480円会員（ご縁メイト）以上";
        showFortuneUpgradeBanner(`「${ft.label}」は${tierLabel}でご利用いただけます。`, "有料会員プランなら、占いの種類と1日の回数がさらに広がります。");
        return;
      }
      hideFortuneUpgradeBanner();
      fortuneState.type = ft.id;
      renderFortuneBars();
      renderFortuneStage();
    };
    typeBar.appendChild(btn);
  });
}

function initFortuneView() {
  checkTtsServerStatus();
  renderFortuneBars();
  renderFortuneStage();
  loadFortuneStoreChars();
}

let pendingHirobaImageDataUrl = "";

async function getHirobaAuthHeaders() {
 const headers = {};
 if (currentUser && typeof currentUser.getIdToken === "function") {
  const tok = await currentUser.getIdToken().catch(() => null);
  if (tok) headers.Authorization = "Bearer " + tok;
 }
 return headers;
}

function getMemberDisplayName() {
 return state?.profile?.nickname || state?.name || currentUser?.displayName || "ご縁会員";
}

function renderMedalBadgeHtml(medal) {
 if (!medal || medal.tier === "none") return "";
 const colors = {
  bronze: "background:#fef3c7;color:#92400e;border:1px solid #d97706;",
  silver: "background:#f1f5f9;color:#334155;border:1px solid #94a3b8;",
  gold: "background:#fef08a;color:#854d0e;border:1px solid #eab308;",
 };
 return `<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:800;${colors[medal.tier] || ""}">${medal.emoji} ${medal.label}</span>`;
}

async function refreshProfileMedal() {
 const box = $("#profile-medal-box");
 if (!box) return;
 const headers = await getHirobaAuthHeaders();
 if (!headers.Authorization) {
  box.hidden = true;
  return;
 }
 try {
  const res = await fetch("/api/hiroba?action=my-stats", { headers, cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  box.hidden = false;
  if (data?.banned) {
   box.style.background = "#fee2e2";
   box.style.borderColor = "#dc2626";
   box.innerHTML = `<strong style="color:#991b1b;">🟥 ご縁ひろば利用停止（退会処理済み）</strong><p style="margin:4px 0 0;font-size:12.5px;color:#7f1d1d;">レッドカード2回目のため退会処理となりました。</p>`;
   return;
  }
  if (!res.ok || !data.ok || !data.myStats) {
   box.hidden = true;
   return;
  }
  const st = data.myStats;
  const total = st.receivedStamps?.total || 0;
  const medal = st.medal || { tier: "none" };
  let nextHint = "あと " + Math.max(0, 100 - total) + " 個で 🥉 Bronze Medal！";
  if (total >= 500) nextHint = "最高ランク 🥇 Gold Medal 達成！";
  else if (total >= 300) nextHint = "あと " + (500 - total) + " 個で 🥇 Gold Medal！";
  else if (total >= 100) nextHint = "あと " + (300 - total) + " 個で 🥈 Silver Medal！";

  const medalTitle = medal.tier !== "none"
   ? `<div style="font-size:16px;font-weight:900;color:#92400e;margin-bottom:4px;">${medal.emoji} ${medal.label} 受賞！</div>`
   : `<div style="font-size:14px;font-weight:800;color:#78350f;margin-bottom:4px;">🏅 ご縁ひろば 表彰メダル（未獲得）</div>`;

  box.style.background = medal.tier === "gold"
   ? "linear-gradient(135deg,#fef9c3,#fde047)"
   : medal.tier === "silver"
   ? "linear-gradient(135deg,#f8fafc,#e2e8f0)"
   : "linear-gradient(135deg,#fffbeb,#fef3c7)";
  box.style.borderColor = medal.tier === "silver" ? "#94a3b8" : "#f59e0b";
  box.innerHTML = `
   ${medalTitle}
   <div style="font-size:12.5px;color:#451a03;margin-bottom:4px;">
    受取スタンプ合計：<strong>${total}個</strong>（🙏 ありがとう ${st.receivedStamps?.arigato || 0} ／ 💐 感謝 ${st.receivedStamps?.kansha || 0} ／ 🌈 おかげ様 ${st.receivedStamps?.okagesama || 0}）
   </div>
   <div style="font-size:12px;color:#92400e;font-weight:700;">${nextHint}</div>
  `;
 } catch (_) {
  box.hidden = true;
 }
}

function renderCommunityGate(myStats = null, bannedMsg = "") {
 const gate = $("#community-gate");
 const content = $("#community-content");
 if (!gate || !content) return;
 gate.replaceChildren();
 if (!currentUser) {
  content.hidden = false;
  const bar = el("div", undefined, {
   class: "panel",
   style: "display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px;padding:10px 14px;background:#f0f9ff;border:1px solid #bae6fd;",
  });
  bar.append(
   el("span", "投稿・スタンプ・コメントを送るには会員ログインが必要です（閲覧は無料・ログイン不要）", { style: "font-size:12.5px;font-weight:700;color:#0369a1;" }),
   el("button", "LINEでログイン", { type: "button", class: "button", style: "padding:6px 14px;font-size:12.5px;" }),
  );
  bar.querySelector("button").onclick = login;
  gate.append(bar);
  return;
 }
 if (myStats?.banned || bannedMsg) {
  content.hidden = true;
  const panel = el("div", undefined, {
   class: "panel",
   style: "background:#fef2f2;border:2px solid #dc2626;color:#991b1b;padding:16px;",
  });
  panel.innerHTML = `<strong>🟥 ご縁ひろば 退会処理済み</strong><p style="margin:6px 0 0;font-size:13px;">${escapeCouponHtml(bannedMsg || "AIレフリーにより2回目のレッドカードが発行されたため、即退会処理となりました。")}</p>`;
  gate.append(panel);
  return;
 }
 content.hidden = false;
}

const hirobaImgInput = $("#community-image");
if (hirobaImgInput) {
 hirobaImgInput.onchange = async () => {
  const file = hirobaImgInput.files?.[0];
  if (!file) return;
  try {
   const bitmap = await createImageBitmap(file);
   const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
   const c = document.createElement("canvas");
   c.width = Math.max(1, Math.round(bitmap.width * scale));
   c.height = Math.max(1, Math.round(bitmap.height * scale));
   c.getContext("2d").drawImage(bitmap, 0, 0, c.width, c.height);
   bitmap.close();
   pendingHirobaImageDataUrl = c.toDataURL("image/jpeg", 0.82);
   const prev = $("#community-image-preview");
   const wrap = $("#community-image-preview-wrap");
   if (prev) prev.src = pendingHirobaImageDataUrl;
   if (wrap) wrap.hidden = false;
  } catch (_) {
   notice("画像を読み込めませんでした。別の画像をお試しください。");
  }
 };
}
const hirobaImgClear = $("#community-image-clear");
if (hirobaImgClear) {
 hirobaImgClear.onclick = () => {
  pendingHirobaImageDataUrl = "";
  if (hirobaImgInput) hirobaImgInput.value = "";
  const wrap = $("#community-image-preview-wrap");
  if (wrap) wrap.hidden = true;
 };
}

function ensureHirobaStampStyle() {
 if (document.getElementById("hiroba-stamp-style")) return;
 const st = document.createElement("style");
 st.id = "hiroba-stamp-style";
 st.textContent = `
  .hiroba-stamp-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:10px 0 8px;}
  .hiroba-stamp-btn{
   position:relative;display:flex;align-items:center;justify-content:center;gap:4px;
   width:100%;height:44px;padding:0 6px;border-radius:999px;cursor:pointer;box-sizing:border-box;
   font-family:inherit;font-weight:900;font-size:clamp(10.5px,2.8vw,13px);letter-spacing:.01em;white-space:nowrap;
   box-shadow:inset 0 3px 6px rgba(255,255,255,.92),inset 0 -2px 5px rgba(0,0,0,.06),0 3px 8px rgba(0,0,0,.09);
   transition:transform .12s ease,box-shadow .12s ease,opacity .12s ease;overflow:hidden;
  }
  .hiroba-stamp-btn:hover:not(:disabled){transform:translateY(-1px);box-shadow:inset 0 3px 6px rgba(255,255,255,.95),0 5px 12px rgba(0,0,0,.13);}
  .hiroba-stamp-btn:active:not(:disabled){transform:translateY(0) scale(.97);}
  .hiroba-stamp-btn:disabled{cursor:default;}
  .hiroba-stamp-btn.is-locked{opacity:.52;filter:grayscale(.15);}
  .hiroba-stamp-btn::after{
   content:"";position:absolute;left:12px;right:12px;bottom:3px;height:2px;border-radius:99px;opacity:.55;pointer-events:none;
  }
  .hiroba-stamp-arigato{
   background:linear-gradient(180deg,#fff5f9 0%,#ffd8ea 55%,#ffc2df 100%);
   border:1.8px solid #f472b6;color:#db2777;
  }
  .hiroba-stamp-arigato::after{background:linear-gradient(90deg,transparent,#f472b6,transparent);}
  .hiroba-stamp-arigato.is-active{border-width:2.5px;border-color:#db2777;box-shadow:inset 0 2px 5px rgba(255,255,255,.9),0 0 0 2px rgba(236,72,153,.28),0 4px 10px rgba(219,39,119,.24);}
  .hiroba-stamp-kansha{
   background:linear-gradient(180deg,#f7fee7 0%,#dcfce7 58%,#bbf7d0 100%);
   border:1.8px solid #65a30d;color:#15803d;
  }
  .hiroba-stamp-kansha::after{background:linear-gradient(90deg,transparent,#4ade80,transparent);}
  .hiroba-stamp-kansha.is-active{border-width:2.5px;border-color:#15803d;box-shadow:inset 0 2px 5px rgba(255,255,255,.9),0 0 0 2px rgba(22,163,74,.28),0 4px 10px rgba(21,128,61,.24);}
  .hiroba-stamp-okagesama{
   background:linear-gradient(180deg,#fffbeb 0%,#fef3c7 55%,#fde68a 100%);
   border:1.8px solid #f59e0b;color:#d9480f;
  }
  .hiroba-stamp-okagesama::after{background:linear-gradient(90deg,transparent,#fb7185,transparent);}
  .hiroba-stamp-okagesama.is-active{border-width:2.5px;border-color:#d9480f;box-shadow:inset 0 2px 5px rgba(255,255,255,.9),0 0 0 2px rgba(245,158,11,.3),0 4px 10px rgba(217,72,15,.24);}
  .hiroba-stamp-ico{width:20px;height:20px;flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;}
  .hiroba-stamp-label{overflow:hidden;text-overflow:ellipsis;}
  .hiroba-stamp-count{
   background:rgba(255,255,255,.9);padding:1px 6px;border-radius:999px;font-size:11px;font-weight:800;flex-shrink:0;
   box-shadow:inset 0 1px 2px rgba(0,0,0,.06);
  }
 `;
 document.head.appendChild(st);
}

function buildHirobaStampButtonsHtml(p) {
 ensureHirobaStampStyle();
 const c = p.stampCounts || {};
 const m = p.myStamps || {};
 const isOwnPost = Boolean(currentUser?.uid && p.authorUid && p.authorUid === currentUser.uid);
 const svgArigato = `<svg viewBox="0 0 32 32" width="20" height="20" aria-hidden="true"><path d="M16 28s-11-6.7-11-15a6.5 6.5 0 0 1 11-4.6A6.5 6.5 0 0 1 27 13c0 8.3-11 15-11 15z" fill="#ff7eb6" stroke="#f43f8e" stroke-width="1.2"/><path d="M15.2 10.5l-4.2 12c-.4 1 .3 2 1.4 2h2.8V10.5zm1.6 0v14h2.8c1.1 0 1.8-1 1.4-2l-4.2-12z" fill="#fde6d2" stroke="#7c4a2d" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
 const svgKansha = `<svg viewBox="0 0 32 32" width="20" height="20" aria-hidden="true"><circle cx="11.5" cy="11.5" r="5.5" fill="#84cc16"/><circle cx="20.5" cy="11.5" r="5.5" fill="#a3e635"/><circle cx="11.5" cy="20.5" r="5.5" fill="#65a30d"/><circle cx="20.5" cy="20.5" r="5.5" fill="#84cc16"/><path d="M16 19.8s-3.6-2.3-3.6-4.7a2.1 2.1 0 0 1 3.6-1.5 2.1 2.1 0 0 1 3.6 1.5c0 2.4-3.6 4.7-3.6 4.7z" fill="#fff"/><path d="M18 23c2 2.5 4.8 4 7.5 4.5" stroke="#84cc16" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`;
 const svgOkagesama = `<svg viewBox="0 0 32 32" width="20" height="20" aria-hidden="true"><circle cx="13" cy="13" r="6.5" fill="#fbbf24" stroke="#f59e0b" stroke-width="1.2"/><path d="M6 21a4.5 4.5 0 0 1 3.2-4.3 5 5 0 0 1 9.5 1A3.8 3.8 0 0 1 18.5 25H9a3.8 3.8 0 0 1-3-4z" fill="#fff" stroke="#e2e8f0" stroke-width="1.1"/><circle cx="22.5" cy="20.5" r="4.5" fill="#fda4af"/><circle cx="22.5" cy="20.5" r="1.4" fill="#fb7185"/></svg>`;
 const cls = (key) => (m[key] ? " is-active" : isOwnPost ? " is-locked" : "");
 const dis = isOwnPost ? " disabled" : "";
 return `
  <div class="hiroba-stamp-row">
   <button type="button" data-stamp="arigato" title="投稿に対する感謝や共感を伝える（もう一度押すと取り消し）" class="hiroba-stamp-btn hiroba-stamp-arigato${cls("arigato")}"${dis}>
    <span class="hiroba-stamp-ico">${svgArigato}</span>
    <span class="hiroba-stamp-label">ありがとう</span>
    <span class="hiroba-stamp-count">${c.arigato || 0}</span>
   </button>
   <button type="button" data-stamp="kansha" title="心に残る行動や言葉に感謝を伝える（もう一度押すと取り消し）" class="hiroba-stamp-btn hiroba-stamp-kansha${cls("kansha")}"${dis}>
    <span class="hiroba-stamp-ico">${svgKansha}</span>
    <span class="hiroba-stamp-label">感謝</span>
    <span class="hiroba-stamp-count">${c.kansha || 0}</span>
   </button>
   <button type="button" data-stamp="okagesama" title="おかげで良いことがあった・助けられた気持ちを伝える（もう一度押すと取り消し）" class="hiroba-stamp-btn hiroba-stamp-okagesama${cls("okagesama")}"${dis}>
    <span class="hiroba-stamp-ico">${svgOkagesama}</span>
    <span class="hiroba-stamp-label">おかげ様</span>
    <span class="hiroba-stamp-count">${c.okagesama || 0}</span>
   </button>
  </div>
  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;font-size:10.5px;color:#64748b;margin-bottom:4px;">
   <span>${isOwnPost ? "※ご自身の投稿には押せません" : "※1投稿につき1つ選択（再タップで取り消し・変更可）"}</span>
   ${!isOwnPost ? `<button type="button" data-report-post="${escapeCouponHtml(p.id)}" style="border:none;background:transparent;color:#94a3b8;font-size:10.5px;font-weight:700;cursor:pointer;padding:2px 4px;">🚩 通報</button>` : ""}
  </div>
 `;
}

let hirobaRankingState = { periodType: "monthly", periodKey: "" };

async function loadHirobaRanking() {
 const panel = $("#hiroba-ranking-panel");
 if (!panel) return;
 panel.innerHTML = '<div class="panel" style="text-align:center;padding:20px;color:#64748b;">ランキングを読み込み中…</div>';
 try {
  const headers = await getHirobaAuthHeaders();
  const qs = new URLSearchParams({ action: "rankings", period: hirobaRankingState.periodType });
  if (hirobaRankingState.periodKey) qs.set("key", hirobaRankingState.periodKey);
  const res = await fetch("/api/hiroba?" + qs.toString(), { headers, cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.error || "ランキングを取得できませんでした");
  const r = data.ranking;
  hirobaRankingState.periodKey = r.periodKey;
  const isYearly = r.periodType === "yearly";
  const periodLabel = isYearly ? `${r.periodKey}年（年間累計）` : `${r.periodKey}（月間：月初〜月末）`;
  const scoringNote = r.scoringConfig?.scoringFinalized
   ? "設定された配点に基づくランキングポイントです。"
   : "※3種ボタンの配点は現在検討中のため、各ボタンの獲得数と合計獲得数で仮集計しています（無料・有料会員とも完全公平）。";

  panel.innerHTML = `
   <div class="panel" style="margin-bottom:12px;border:2px solid #f59e0b;background:linear-gradient(180deg,#fffbeb 0%,#ffffff 100%);">
    <div style="display:flex;gap:6px;margin-bottom:10px;">
     <button type="button" data-hr-period="monthly" style="flex:1;padding:8px;border-radius:999px;border:2px solid ${!isYearly ? "#d97706" : "#cbd5e1"};background:${!isYearly ? "#f59e0b" : "#fff"};color:${!isYearly ? "#fff" : "#475569"};font-size:12.5px;font-weight:900;cursor:pointer;">📅 月間ランキング</button>
     <button type="button" data-hr-period="yearly" style="flex:1;padding:8px;border-radius:999px;border:2px solid ${isYearly ? "#d97706" : "#cbd5e1"};background:${isYearly ? "#f59e0b" : "#fff"};color:${isYearly ? "#fff" : "#475569"};font-size:12.5px;font-weight:900;cursor:pointer;">🏆 年間ランキング</button>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
     <strong style="font-size:13.5px;color:#92400e;">集計期間：${escapeCouponHtml(periodLabel)}</strong>
     <select id="hr-period-select" aria-label="過去の期間を選択" style="padding:5px 8px;border-radius:8px;border:1px solid #fcd34d;font-size:12px;font-weight:800;">
      ${(r.availablePeriods || [r.periodKey]).map((k) => `<option value="${escapeCouponHtml(k)}" ${k === r.periodKey ? "selected" : ""}>${escapeCouponHtml(isYearly ? `${k}年` : k)}</option>`).join("")}
     </select>
    </div>
    <p style="margin:0 0 10px;font-size:11px;color:#64748b;line-height:1.5;">${escapeCouponHtml(scoringNote)}</p>
    ${
     r.myRank
      ? `<div style="background:#fdf2f8;border:1.5px solid #f472b6;border-radius:12px;padding:10px 12px;margin-bottom:10px;font-size:12.5px;">
          <strong style="color:#be185d;">🌟 あなたの順位：${r.myRank.rank}位（合計 ${r.myRank.totalCount}件）</strong>
          <div style="font-size:11px;color:#475569;margin-top:2px;">ありがとう ${r.myRank.arigato} ／ 感謝 ${r.myRank.kansha} ／ おかげ様 ${r.myRank.okagesama}</div>
         </div>`
      : `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:8px 10px;margin-bottom:10px;font-size:11.5px;color:#64748b;">この期間のあなたの獲得実績はまだありません。投稿や交流で感謝の輪を広げましょう！</div>`
    }
    ${
     (r.entries || []).length
      ? `<div style="display:grid;gap:7px;">${r.entries.map((row) => `
         <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 11px;border-radius:12px;background:${row.rank <= 3 ? "#fef3c7" : "#ffffff"};border:1.5px solid ${row.rank <= 3 ? "#f59e0b" : "#e2e8f0"};">
          <div style="display:flex;align-items:center;gap:8px;min-width:0;">
           <strong style="font-size:15px;color:${row.rank <= 3 ? "#d97706" : "#475569"};white-space:nowrap;">${row.rank === 1 ? "🥇 1位" : row.rank === 2 ? "🥈 2位" : row.rank === 3 ? "🥉 3位" : `${row.rank}位`}</strong>
           <div style="min-width:0;">
            <strong style="display:block;font-size:13px;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeCouponHtml(row.displayName)}</strong>
            <div style="font-size:10.5px;color:#64748b;">ありがとう ${row.arigato}・感謝 ${row.kansha}・おかげ様 ${row.okagesama}</div>
           </div>
          </div>
          <div style="text-align:right;white-space:nowrap;">
           <strong style="font-size:14px;color:#db2777;">${row.totalCount}件</strong>
           ${row.rank <= 3 ? '<div style="font-size:10px;font-weight:900;color:#b45309;">✨ 入賞圏内</div>' : ""}
          </div>
         </div>`).join("")}</div>`
      : `<p style="margin:0;font-size:12.5px;color:#64748b;text-align:center;padding:12px 0;">この期間のランキング記録はまだありません。</p>`
    }
    <div style="margin-top:12px;padding:9px 11px;border-radius:10px;background:#f8fafc;border:1px dashed #cbd5e1;font-size:11px;color:#475569;line-height:1.55;">
     🎁 <strong>上位者特典について（検討中）</strong><br>
     月間・年間ランキングの上位者には、今後「限定デジタル称号」「限定カード」「参加登録店舗（設置店・紹介店）の特典」「年間表彰」などの記念特典をご用意する予定です。
    </div>
   </div>
  `;

  panel.querySelectorAll("[data-hr-period]").forEach((btn) => {
   btn.onclick = () => {
    hirobaRankingState.periodType = btn.dataset.hrPeriod || "monthly";
    hirobaRankingState.periodKey = "";
    loadHirobaRanking();
   };
  });
  const sel = panel.querySelector("#hr-period-select");
  if (sel) {
   sel.onchange = () => {
    hirobaRankingState.periodKey = sel.value;
    loadHirobaRanking();
   };
  }
 } catch (e) {
  panel.innerHTML = `<div class="panel" style="color:#b91c1c;font-size:12.5px;">${escapeCouponHtml(e.message)}</div>`;
 }
}

if ($("#hiroba-tab-feed") && $("#hiroba-tab-ranking")) {
 const setHirobaSubTab = (mode) => {
  const isRank = mode === "ranking";
  $("#hiroba-tab-feed").style.background = isRank ? "#fff" : "#db2777";
  $("#hiroba-tab-feed").style.color = isRank ? "#334155" : "#fff";
  $("#hiroba-tab-feed").style.borderColor = isRank ? "#cbd5e1" : "#db2777";
  $("#hiroba-tab-ranking").style.background = isRank ? "#db2777" : "#fff";
  $("#hiroba-tab-ranking").style.color = isRank ? "#fff" : "#334155";
  $("#hiroba-tab-ranking").style.borderColor = isRank ? "#db2777" : "#cbd5e1";
  if ($("#hiroba-ranking-panel")) $("#hiroba-ranking-panel").hidden = !isRank;
  if ($("#community-content")) $("#community-content").hidden = isRank;
  if (isRank) loadHirobaRanking();
  else loadCommunity();
 };
 $("#hiroba-tab-feed").onclick = () => setHirobaSubTab("feed");
 $("#hiroba-tab-ranking").onclick = () => setHirobaSubTab("ranking");
}

async function loadCommunity() {
 renderCommunityGate();
 const box = $("#community-posts");
 try {
  const headers = await getHirobaAuthHeaders();
  const res = await fetch("/api/hiroba", { headers, cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (data?.banned) {
   renderCommunityGate({ banned: true }, data.error);
   return;
  }
  if (!res.ok || !data.ok) throw new Error(data.error || "読み込みに失敗しました");
  renderCommunityGate(data.myStats || null);
  box.replaceChildren();
  const posts = Array.isArray(data.posts) ? data.posts : [];
  if (!posts.length) {
   box.append(el("p", "まだ投稿はありません。最初のメッセージや画像を共有してみましょう！", { class: "hint" }));
   return;
  }

  for (const p of posts) {
   const article = document.createElement("article");
   article.className = "community-post panel";
   article.style.cssText = "margin-bottom:14px;padding:14px 16px;";

   let refBanner = "";
   if (p.referee?.card === "yellow") {
    refBanner = `<div style="background:#fef9c3;border:1.5px solid #eab308;color:#854d0e;border-radius:8px;padding:8px 10px;margin-bottom:8px;font-size:12.5px;font-weight:800;">🟨 ご縁ひろばAIレフリー：イエローカード（警告）<br><span style="font-weight:600;">${escapeCouponHtml(p.referee.reason)}</span></div>`;
   } else if (p.referee?.card === "red") {
    refBanner = `<div style="background:#fee2e2;border:1.5px solid #dc2626;color:#991b1b;border-radius:8px;padding:8px 10px;margin-bottom:8px;font-size:12.5px;font-weight:800;">🟥 ご縁ひろばAIレフリー：レッドカード${p.referee.banned ? "（2回目・即退会処理）" : ""}<br><span style="font-weight:600;">${escapeCouponHtml(p.referee.reason)}</span></div>`;
   }

   const imgHtml = p.imageUrl
    ? `<img src="${escapeCouponHtml(p.imageUrl)}" alt="投稿画像" loading="lazy" style="max-width:100%;max-height:340px;border-radius:10px;margin:8px 0;display:block;border:1px solid #e2e8f0;">`
    : "";

   const repliesHtml = (p.replies || []).map((rep) => {
    const rRef = rep.referee?.card === "yellow"
     ? `<span style="background:#fef08a;color:#854d0e;padding:1px 6px;border-radius:4px;font-size:11px;font-weight:800;margin-left:4px;">🟨 イエロー</span>`
     : rep.referee?.card === "red"
     ? `<span style="background:#fecaca;color:#991b1b;padding:1px 6px;border-radius:4px;font-size:11px;font-weight:800;margin-left:4px;">🟥 レッド</span>`
     : "";
    return `<div style="padding:6px 10px;background:#f8fafc;border-radius:8px;margin-top:6px;font-size:12.5px;">
     <strong style="color:#334155;">${escapeCouponHtml(rep.authorName)}</strong>${rRef}
     <span style="color:#94a3b8;font-size:11px;margin-left:6px;">${new Date(rep.createdAt).toLocaleString("ja-JP")}</span>
     <div style="margin-top:2px;color:#1e293b;">${escapeCouponHtml(rep.text)}</div>
    </div>`;
   }).join("");

   article.innerHTML = `
    ${refBanner}
    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
     <strong style="font-size:14px;color:#0f172a;">${escapeCouponHtml(p.authorName)}</strong>
     ${renderMedalBadgeHtml(p.authorMedal)}
     <small style="color:#64748b;margin-left:auto;">${new Date(p.createdAt).toLocaleString("ja-JP")}</small>
    </div>
    ${p.text ? `<p style="margin:4px 0 8px;white-space:pre-wrap;line-height:1.6;">${escapeCouponHtml(p.text)}</p>` : ""}
    ${imgHtml}
    ${buildHirobaStampButtonsHtml(p)}
    <div data-role="replies">${repliesHtml}</div>
    <form data-role="reply-form" style="display:flex;gap:6px;margin-top:8px;">
     <input type="text" maxlength="300" required placeholder="この投稿にメッセージを送る…" style="flex:1;padding:7px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:12.5px;">
     <button type="submit" class="secondary" style="padding:7px 12px;font-size:12.5px;white-space:nowrap;">送信</button>
    </form>
   `;

   article.querySelectorAll("[data-stamp]").forEach((btn) => {
    btn.onclick = async () => {
     if (!currentUser) {
      notice("スタンプを送るにはログインしてください。");
      login();
      return;
     }
     btn.disabled = true;
     try {
      const h = await getHirobaAuthHeaders();
      const r = await fetch("/api/hiroba", {
       method: "POST",
       headers: { "Content-Type": "application/json", ...h },
       body: JSON.stringify({ action: "send_stamp", postId: p.id, stampType: btn.dataset.stamp }),
      });
      const out = await r.json().catch(() => ({}));
      if (out?.banned) {
       renderCommunityGate({ banned: true }, out.error);
       return;
      }
      if (!r.ok || !out.ok) throw new Error(out.error || "スタンプの送信に失敗しました");
      await loadCommunity();
     } catch (err) {
      btn.disabled = false;
      notice(err?.message || "スタンプの送信に失敗しました");
     }
    };
   });

   article.querySelectorAll("[data-report-post]").forEach((btn) => {
    btn.onclick = async () => {
     if (!currentUser) {
      notice("通報するにはログインしてください。");
      login();
      return;
     }
     if (!window.confirm("この投稿を不適切な内容として運営へ通報しますか？")) return;
     btn.disabled = true;
     try {
      const h = await getHirobaAuthHeaders();
      const r = await fetch("/api/hiroba", {
       method: "POST",
       headers: { "Content-Type": "application/json", ...h },
       body: JSON.stringify({ action: "report_post", postId: btn.dataset.reportPost }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok || !out.ok) throw new Error(out.error || "通報に失敗しました");
      notice("🚩 ご報告ありがとうございます。運営確認リストへ記録しました。");
     } catch (err) {
      btn.disabled = false;
      notice(err?.message || "通報に失敗しました");
     }
    };
   });

   const replyForm = article.querySelector("[data-role='reply-form']");
   replyForm.onsubmit = async (ev) => {
    ev.preventDefault();
    if (!currentUser) {
     notice("コメントを送るにはログインしてください。");
     login();
     return;
    }
    const input = replyForm.querySelector("input");
    const msgText = input.value.trim();
    if (!msgText) return;
    const submitBtn = replyForm.querySelector("button");
    submitBtn.disabled = true;
    try {
     const h = await getHirobaAuthHeaders();
     const r = await fetch("/api/hiroba", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...h },
      body: JSON.stringify({
       action: "add_reply",
       postId: p.id,
       text: msgText,
       authorName: getMemberDisplayName(),
      }),
     });
     const out = await r.json().catch(() => ({}));
     if (out?.banned) {
      notice("AIレフリーにより2回目のレッドカードが発行されたため、退会処理となりました。");
      renderCommunityGate({ banned: true });
      return;
     }
     if (out?.referee?.card === "yellow") {
      notice("🟨 ご縁ひろばAIレフリー：不適切な表現のためイエローカードが貼られました。次回の違反でレッドカードになります。");
     } else if (out?.referee?.card === "red") {
      notice("🟥 ご縁ひろばAIレフリー：レッドカードが発行されました。次回のレッドカードで即退会処理となります。");
     }
     if (!r.ok || !out.ok) throw new Error(out.error || "メッセージの送信に失敗しました");
     input.value = "";
     await loadCommunity();
    } catch (err) {
     submitBtn.disabled = false;
     notice(err?.message || "メッセージの送信に失敗しました");
    }
   };

   box.append(article);
  }
 } catch (e) {
  notice(e.message);
 }
}

$("#community-form").onsubmit = async (e) => {
 e.preventDefault();
 if (!currentUser) {
  notice("投稿するにはログインしてください。");
  login();
  return;
 }
 const statusEl = $("#community-form-status");
 const btn = $("#community-submit-btn");
 if (btn) btn.disabled = true;
 if (statusEl) statusEl.textContent = "AIレフリー確認・投稿中…";
 try {
  const headers = await getHirobaAuthHeaders();
  const res = await fetch("/api/hiroba", {
   method: "POST",
   headers: { "Content-Type": "application/json", ...headers },
   body: JSON.stringify({
    action: "create_post",
    text: $("#community-text").value,
    imageDataUrl: pendingHirobaImageDataUrl,
    authorName: getMemberDisplayName(),
    agreed: $("#community-agreed").checked,
   }),
  });
  const out = await res.json().catch(() => ({}));
  if (out?.banned) {
   notice("🟥 ご縁ひろばAIレフリーにより2回目のレッドカードが発行されたため、即退会処理となりました。");
   renderCommunityGate({ banned: true });
   return;
  }
  if (!res.ok || !out.ok) throw new Error(out.error || "投稿に失敗しました");
  if (out?.referee?.card === "yellow") {
   notice("🟨 ご縁ひろばAIレフリー：ルール違反のため投稿にイエローカードが貼られました。2回目でレッドカードとなります。");
  } else if (out?.referee?.card === "red") {
   notice("🟥 ご縁ひろばAIレフリー：投稿にレッドカードが表示されました。同じ会員が2回目のレッドカードになると即退会処理となります。");
  }
  $("#community-text").value = "";
  pendingHirobaImageDataUrl = "";
  if ($("#community-image")) $("#community-image").value = "";
  if ($("#community-image-preview-wrap")) $("#community-image-preview-wrap").hidden = true;
  if (statusEl) statusEl.textContent = "";
  await loadCommunity();
 } catch (err) {
  if (statusEl) statusEl.textContent = err?.message || "投稿に失敗しました";
  notice(err?.message || "投稿に失敗しました");
 } finally {
  if (btn) btn.disabled = false;
 }
};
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
function getTalkOpeningQuestion(charObj) {
 const name = charObj?.name || "ご縁ガール";
 const store = charObj?.storeName ? `${charObj.storeName}の` : "";
 if (name.includes("つつじ")) {
  return `こんにちは、${store}那須乃つつじですわ♪ 今日はどんな気分でお出かけされていますか？おいしいスイーツや、ゆっくり癒されたい場所など、何でも教えてくださいね。`;
 }
 if (name.includes("ちか")) {
  return `やっほー！${store}大俵ちかだよ！今日はどんな一日になりそう？ワクワクしたいこととか、気になっていることがあったら教えてね！`;
 }
 return `こんにちは！${store}${name}だよ♪ 今日はどんな楽しいことを探してるの？美味しいものや街歩きの気分、ぜひ教えてね！`;
}

function updateTalkActiveStage(charObj, { speakOpening = false } = {}) {
 if (!charObj) return;
 const label = charObj.displayName || charObj.name;
 const stage = $("#talk-avatar-stage");
 if (stage) stage.hidden = false;
 if ($("#talk-active-name")) $("#talk-active-name").textContent = label;
 if ($("#talk-active-avatar")) {
  $("#talk-active-avatar").src = charObj.image || "../assets/karino-milk.png";
  $("#talk-active-avatar").alt = label;
 }
 const sel = $("#talk-character");
 if (sel) sel.value = label;
 const bar = $("#talk-char-bar");
 if (bar) {
  bar.querySelectorAll("button[data-talk-char]").forEach((btn) => {
   const isSel = btn.dataset.talkChar === label;
   btn.style.border = isSel ? "2.5px solid #f59e0b" : "1px solid #e2e8f0";
   btn.style.background = isSel ? "#fffbeb" : "#fff";
   btn.style.transform = isSel ? "scale(1.03)" : "";
  });
 }
 if (speakOpening) {
  const opening = getTalkOpeningQuestion(charObj);
  bubble(opening, "assistant");
  speakWithCharacterVoice(opening, { characterName: charObj.name });
 }
}

async function refreshTalkCharacters() {
 const sel = $("#talk-character");
 const bar = $("#talk-char-bar");
 if (!sel) return;
 let list = await getAllAppCharacters().catch(() => []);
 if (!list || !list.length) {
  list = await getAllAppCharacters(true).catch(() => []);
 }
 if (!list || !list.length) {
  if (bar) bar.innerHTML = '<span style="font-size:12px;color:#b45309;">キャラクターを取得できませんでした。画面を更新してください。</span>';
  return;
 }
 const prev = sel.value;
 const hadBarRendered = bar && bar.querySelectorAll("button[data-talk-char]").length === list.length;
 if (hadBarRendered) return;
 sel.replaceChildren();
 if (bar) bar.replaceChildren();
 for (const c of list) {
  const label = c.displayName || c.name;
  sel.append(el("option", label, { value: label }));
  if (bar) {
   const btn = document.createElement("button");
   btn.type = "button";
   btn.dataset.talkChar = label;
   btn.style.cssText = "display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px 8px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;cursor:pointer;min-width:96px;max-width:124px;transition:transform 0.12s;";
   const sub = c.storeName ? `<span style="font-size:10px;font-weight:700;color:#b45309;line-height:1.25;text-align:center;display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden;">${escapeCouponHtml(c.storeName)}</span>` : "";
   const thumb = c.image
    ? `<img src="${escapeCouponHtml(c.image)}" alt="${escapeCouponHtml(label)}" style="width:62px;height:62px;object-fit:contain;border-radius:10px;background:#fff8eb;">`
    : `<div style="width:62px;height:62px;display:flex;align-items:center;justify-content:center;border-radius:10px;background:#fffbeb;border:1px dashed #fcd34d;font-size:24px;">🎴</div>`;
   btn.innerHTML = `${thumb}${sub}<span style="font-size:11.5px;font-weight:800;color:#0f172a;white-space:nowrap;">${escapeCouponHtml(c.name)}</span>`;
   btn.onclick = () => {
    unlockMobileAudio();
    stopCharacterVoice();
    updateTalkActiveStage(c, { speakOpening: true });
   };
   bar.appendChild(btn);
  }
 }
 if (prev) {
  const active = list.find((c) => (c.displayName || c.name) === prev);
  if (active) updateTalkActiveStage(active, { speakOpening: false });
 }
}
refreshTalkCharacters();
initFortuneView();
renderTiles();imageGallery("#wallpaper-gallery",true);renderState();showView();document.body.dataset.appReady="true";
// アプリ内キャラクター画像の右クリック・長押し・ドラッグ保存を完全防止（獲得済み壁紙・ご縁フォト完成写真を除く）
document.addEventListener("contextmenu", (ev) => {
 const t = ev.target;
 if (t && (t.id === "gp-result-img" || t.closest?.("#earned-wallpapers"))) return;
 if (t && (t.tagName === "IMG" || t.closest?.("#member-digital-card-root,#member-prefecture-girls-root,#member-goen-girl-detail-modal,#view-cards,#view-stamps,#goen-big-stamp-modal,#view-talk,#view-fortune,#wallpaper-gallery,#image-dialog,#alarm-ring-dialog,#gp-picker-grid"))) {
  ev.preventDefault();
 }
}, { passive: false });
document.addEventListener("dragstart", (ev) => {
 if (ev.target && ev.target.tagName === "IMG" && ev.target.id !== "gp-result-img") ev.preventDefault();
});
request("/config",{publicRequest:true}).then(c=>{config=c;plans=c.plans;renderState();}).catch(()=>notice("接続状況を確認できません。マップ・画像プレビューはそのまま利用できます。"));
const registration = $("#registration-dialog");
const registrationForm = $("#registration-form");
const prefecturePicker = $("#registration-prefecture");
const cityPicker = $("#registration-city");
const birthMonthPicker = $("#registration-birth-month");
const birthDayPicker = $("#registration-birth-day");
const registrationStatus = $("#registration-status");
const registrationSave = $("#registration-save");
let registrationCities;

function initBirthDatePickers(){
 if(!birthMonthPicker||!birthDayPicker)return;
 if(birthMonthPicker.options.length<=1){
  birthMonthPicker.replaceChildren(
   registrationOption("月を選択",""),
   ...Array.from({length:12},(_,i)=>registrationOption(`${i+1}月`,String(i+1)))
  );
 }
 fillBirthDays();
}
function fillBirthDays(){
 if(!birthMonthPicker||!birthDayPicker)return;
 const m=Number(birthMonthPicker.value)||0;
 const maxMap=[0,31,29,31,30,31,30,31,31,30,31,30,31];
 const maxDay=m>=1&&m<=12?maxMap[m]:31;
 const prev=birthDayPicker.value;
 birthDayPicker.replaceChildren(
  registrationOption("日を選択",""),
  ...Array.from({length:maxDay},(_,i)=>registrationOption(`${i+1}日`,String(i+1)))
 );
 if(prev&&Number(prev)<=maxDay)birthDayPicker.value=prev;
}
if(birthMonthPicker)birthMonthPicker.onchange=fillBirthDays;
initBirthDatePickers();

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
  initBirthDatePickers();
  if(state?.profile?.birthMonth&&birthMonthPicker&&!birthMonthPicker.value){
   birthMonthPicker.value=String(state.profile.birthMonth);
   fillBirthDays();
   if(state?.profile?.birthDay&&birthDayPicker)birthDayPicker.value=String(state.profile.birthDay);
  }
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
  const birthMonth=Number(birthMonthPicker?.value||0);
  const birthDay=Number(birthDayPicker?.value||0);
  if(!birthMonth||!birthDay){
   throw Error("誕生日の月と日を選択してください（誕生日プレゼントのお届けに必要です）。");
  }
  const result=await request("/profile",{method:"POST",body:{
   nickname:$("#registration-nickname").value,
   birthMonth,
   birthDay,
   prefecture:prefecturePicker.value,
   municipalityCode:cityPicker.value,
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
 syncAccessGate();
 if(isAdminPreview)notice("🔒 【運営確認プレビュー（社外秘）】このURLは運営確認専用です。一般会員様には必ず公開用URL（https://goengirl.com/touch/）をご案内ください。");
 $("#chat-messages").replaceChildren(el("p","好きなキャラクターを選んで、話しかけてみよう。",{class:"chat-guide"}));
 $("#community-posts").replaceChildren();
 renderState();
 $("#earned-wallpapers").replaceChildren();
 $("#earned-wallpaper-status").textContent=user?"確認中":"ログインして表示";
 document.querySelectorAll("[data-point-balance]").forEach(node=>{node.textContent="０ポイント";});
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
