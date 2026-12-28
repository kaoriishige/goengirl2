
function toggleReqTargetShopVisibility(val) {
  const targetGroup = document.getElementById("group-req-target-shop");
  const selfGroup = document.getElementById("group-req-self-url");
  if (targetGroup) targetGroup.style.display = val === "neighbor" ? "block" : "none";
  if (selfGroup) selfGroup.style.display = val === "self" ? "block" : "none";
}
window.toggleReqTargetShopVisibility = toggleReqTargetShopVisibility;

/**
 * ご縁ガール 企業・店舗パートナー管理ポータル スクリプト
 */

const PARTNER_STORAGE_KEY = "goen_girl_partner_db";
const ADMIN_STORAGE_KEY = "goen_girl_admin_db_permanent";
const SUPPLY_CHAIN_STORAGE_KEY = "goen_girl_supply_chain_v1";
const ANNOUNCEMENTS_STORAGE_KEY = "goen_girl_announcements_v1";

const DEFAULT_ANNOUNCEMENTS = [];

// デフォルトデータ（店舗初期データ：例題・仮データ完全排除のクリーン状態）
const DEFAULT_PARTNER_DB = {
  // C001: 那須ミッドシティホテル（PC実データと完全一致：提携契約1社）
  "C001": {
    info: {
      id: "C001",
      name: "那須ミッドシティホテル",
      industry: "ホテル・旅館",
      representative: "泉 道夫",
      phone: "0287671400",
      email: "izumi@nasu-midcity.com",
      address: "栃木県那須塩原市方京1-1-10",
      character: "狩野みるく",
      characterImg: "../assets/karino-milk.png",
      costume: "ホテル制服コラボ衣装 設置中",
      plan: "PR動画月4本プラン + 等身大パネル",
      status: "契約中"
    },
    deliveries: [],
    neighbors: [],
    inquiries: [],
    reservations: [],
    requests: []
  }
};

class PartnerStore {
  constructor() {
    this.currentShopId = "C001";
    this.data = this.load();
    this.initCurrentShopFromSessionOrUrl();
  }

  initCurrentShopFromSessionOrUrl() {
    try {
      // 1. ログインセッションを最優先（他店舗へのURL偽装を防止）
      const sess = sessionStorage.getItem("goen_girl_partner_session");
      if (sess) {
        const parsed = JSON.parse(sess);
        if (parsed.shopId && this.data[parsed.shopId]) {
          this.currentShopId = parsed.shopId;
          return;
        }
      }
      // 2. トークンパラメータを確認
      const params = new URLSearchParams(window.location.search);
      const token = params.get("token");
      if (token) {
        for (const id in this.data) {
          if (this.data[id]?.info?.token === token) {
            this.currentShopId = id;
            return;
          }
        }
      }
      // 3. セッション未設定時のみURLパラメータを確認
      const urlShopId = params.get("shopId");
      if (urlShopId && this.data[urlShopId]) {
        this.currentShopId = urlShopId;
        return;
      }
    } catch (e) {}
  }

  // 既存のブラウザキャッシュ内に残っている例題・デモデータを完全クリーンアップ
  cleanDemoData(partnerDb) {
    if (!partnerDb || typeof partnerDb !== "object") return false;
    let modified = false;
    for (const shopId in partnerDb) {
      const shop = partnerDb[shopId];
      if (!shop) continue;
      if (Array.isArray(shop.deliveries) && shop.deliveries.length > 0) {
        const before = shop.deliveries.length;
        shop.deliveries = shop.deliveries.filter(d => !["DELIV_01", "DELIV_02", "DELIV_03", "DELIV_04", "DELIV_01_C002", "DELIV_01_C003"].includes(d.id));
        if (shop.deliveries.length !== before) modified = true;
      }
      if (Array.isArray(shop.neighbors) && shop.neighbors.length > 0) {
        const before = shop.neighbors.length;
        shop.neighbors = shop.neighbors.filter(n => !["NB_01", "NB_02", "NB_03", "NB_C002_01", "NB_C002_02", "NB_C003_01"].includes(n.id));
        if (shop.neighbors.length !== before) modified = true;
      }
      if (Array.isArray(shop.inquiries) && shop.inquiries.length > 0) {
        const before = shop.inquiries.length;
        shop.inquiries = shop.inquiries.filter(i => !["INQ_01"].includes(i.id));
        if (shop.inquiries.length !== before) modified = true;
      }
      if (Array.isArray(shop.reservations) && shop.reservations.length > 0) {
        const before = shop.reservations.length;
        shop.reservations = shop.reservations.filter(r => !["RES-9801", "RES-9802", "RES-9803"].includes(r.id));
        if (shop.reservations.length !== before) modified = true;
      }
      if (Array.isArray(shop.requests) && shop.requests.length > 0) {
        const before = shop.requests.length;
        shop.requests = shop.requests.filter(r => !["REQ-01", "REQ-02"].includes(r.id));
        if (shop.requests.length !== before) modified = true;
      }
    }
    return modified;
  }

  load() {
    try {
      const stored = localStorage.getItem(PARTNER_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === "object") {
          const changed = this.cleanDemoData(parsed);
          if (changed) {
            localStorage.setItem(PARTNER_STORAGE_KEY, JSON.stringify(parsed));
          }
          
          // 運営管理画面（admin）の登録企業マスターから最新キャラクター情報を自動同期
          try {
            const adminRaw = localStorage.getItem("goen_girl_admin_db");
            if (adminRaw) {
              const adminData = JSON.parse(adminRaw);
              if (Array.isArray(adminData.companies)) {
                adminData.companies.forEach(comp => {
                  if (comp && comp.id && parsed[comp.id]) {
                    if (comp.character) parsed[comp.id].info.character = comp.character;
                    if (comp.characterImg) parsed[comp.id].info.characterImg = comp.characterImg;
                    if (comp.name) parsed[comp.id].info.name = comp.name;
                    if (comp.address) parsed[comp.id].info.address = comp.address;
                  }
                });
              }
            }
          } catch (_) {}

          if (parsed["C001"] && Array.isArray(parsed["C001"].neighbors)) {
            parsed["C001"].neighbors = parsed["C001"].neighbors.filter(n => n && n.name !== "Success Shoken");
          }
          localStorage.setItem(PARTNER_STORAGE_KEY, JSON.stringify(parsed));

          if (parsed["C001"]) return parsed;
        }
      }
    } catch (e) {
      console.warn("Error loading partner DB:", e);
    }
    // 初期保存
    this.save(DEFAULT_PARTNER_DB);
    return JSON.parse(JSON.stringify(DEFAULT_PARTNER_DB));
  }

  save(data) {
    this.data = data;
    try {
      localStorage.setItem(PARTNER_STORAGE_KEY, JSON.stringify(data));
      // 運営側DBとも一部同期
      this.syncToAdminStore();
    } catch (e) {
      console.error("Save error:", e);
    }
  }

  getCurrentShop() {
    return this.data[this.currentShopId] || this.data["C001"];
  }

  setCurrentShop(shopId) {
    if (this.data[shopId]) {
      this.currentShopId = shopId;
      renderAll();
    }
  }

  // 運営側（admin.js）との連携同期
  syncToAdminStore() {
    try {
      const adminRaw = localStorage.getItem(ADMIN_STORAGE_KEY);
      if (adminRaw) {
        const adminDb = JSON.parse(adminRaw);
        // adminDBにpartnerInquiriesやpartnerRequestsを保持
        adminDb.partnerData = this.data;
        localStorage.setItem(ADMIN_STORAGE_KEY, JSON.stringify(adminDb));
      }
    } catch (e) {}
  }
}

const partnerStore = new PartnerStore();

const SESSION_AUTH_KEY = "goen_girl_partner_session";
const PARTNER_TOKEN_KEY = "goen_partner_auth_token_v1";
let isPartnerAdminMode = false;

// ==========================================================================
// 提携店舗専用招待トークン管理＆認証システム
// ==========================================================================

function generatePartnerToken(shopId) {
  const cleanId = (shopId || "shop").toLowerCase().replace(/[^a-z0-9]/g, "");
  const rand = Math.random().toString(36).substring(2, 9);
  const time = Date.now().toString(36);
  return `tok_shop_${cleanId}_${rand}${time}`;
}

function ensurePartnerTokens() {
  let modified = false;
  const db = partnerStore.data;
  if (!db || typeof db !== "object") return;
  for (const shopId in db) {
    const shop = db[shopId];
    if (shop && shop.info) {
      if (!shop.info.token) {
        shop.info.token = generatePartnerToken(shopId);
        modified = true;
      }
    }
  }
  if (modified) {
    partnerStore.save(db);
  }
}

function checkPartnerAuthentication() {
  ensurePartnerTokens();
  const params = new URLSearchParams(window.location.search);
  const adminParam = params.get("admin");
  const tokenParam = params.get("token");
  const bypassParam = params.get("bypass_auth");
  const shopIdParam = params.get("shopId");

  // 1. 運営者プレビューモード
  if (adminParam === "true" || bypassParam === "true") {
    isPartnerAdminMode = true;
    sessionStorage.setItem("goen_partner_admin_mode", "true");
    if (shopIdParam && partnerStore.data[shopIdParam]) {
      partnerStore.setCurrentShop(shopIdParam);
    }
    updatePartnerAuthGateDisplay(true);
    return true;
  }

  // 2. URLトークン指定での直接ログイン
  if (tokenParam) {
    let matchedShopId = null;
    for (const id in partnerStore.data) {
      if (partnerStore.data[id]?.info?.token === tokenParam) {
        matchedShopId = id;
        break;
      }
    }
    if (matchedShopId) {
      const shop = partnerStore.data[matchedShopId];
      sessionStorage.setItem(SESSION_AUTH_KEY, JSON.stringify({
        shopId: matchedShopId,
        shopName: shop.info?.name || matchedShopId,
        token: tokenParam,
        loginAt: new Date().toISOString()
      }));
      localStorage.setItem(PARTNER_TOKEN_KEY, tokenParam);
      partnerStore.setCurrentShop(matchedShopId);

      // URLからトークンを履歴から綺麗に消去
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete("token");
        window.history.replaceState({}, document.title, url.toString());
      } catch (_) {}

      updatePartnerAuthGateDisplay(true);
      return true;
    } else {
      updatePartnerAuthGateDisplay(false, "指定された認証キーが無効または見つかりません。最新のURLをご確認ください。");
      return false;
    }
  }

  // 3. 同一タブ内のログイン済みセッションのみ維持（https://goengirl.com/partner/ を新規で開いた場合は必ず認証キー入力画面を表示する）
  const sessionRaw = sessionStorage.getItem(SESSION_AUTH_KEY);
  if (sessionRaw) {
    try {
      const sess = JSON.parse(sessionRaw);
      if (sess.shopId && partnerStore.data[sess.shopId]) {
        partnerStore.setCurrentShop(sess.shopId);
        updatePartnerAuthGateDisplay(true);
        return true;
      }
    } catch (_) {}
  }

  // 4. 未認証状態：認証ゲート画面（認証キー手動入力）を表示
  updatePartnerAuthGateDisplay(false);
  return false;
}

function updatePartnerAuthGateDisplay(isAuthenticated, errorMessage) {
  const gate = document.getElementById("view-auth-gate");
  const sidebar = document.getElementById("sidebar");
  const mainWrapper = document.querySelector(".main-wrapper");
  const backdrop = document.getElementById("sidebar-backdrop");
  const adminBadge = document.getElementById("badge-admin-partner-mode");
  const shopSelect = document.getElementById("select-active-partner-shop");

  if (isAuthenticated) {
    if (gate) gate.style.display = "none";
    if (sidebar) sidebar.style.display = "";
    if (mainWrapper) mainWrapper.style.display = "";
    document.body.classList.remove("auth-locked");

    if (isPartnerAdminMode) {
      if (adminBadge) adminBadge.style.display = "inline-flex";
      if (shopSelect) {
        shopSelect.style.display = "inline-block";
        populatePartnerAdminShopSelect();
      }
    } else {
      if (adminBadge) adminBadge.style.display = "none";
      if (shopSelect) shopSelect.style.display = "none";
    }
    updateMyPartnerPortalUrlCard();
  } else {
    if (gate) gate.style.display = "flex";
    if (sidebar) sidebar.style.display = "none";
    if (mainWrapper) mainWrapper.style.display = "none";
    if (backdrop) backdrop.classList.remove("active");
    document.body.classList.add("auth-locked");

    const alert = document.getElementById("partner-gate-error");
    if (alert) {
      if (errorMessage) {
        alert.textContent = errorMessage;
        alert.style.display = "block";
      } else {
        alert.style.display = "none";
      }
    }
  }
}

function populatePartnerAdminShopSelect() {
  const select = document.getElementById("select-active-partner-shop");
  if (!select) return;
  const shops = Object.keys(partnerStore.data);
  select.innerHTML = shops.map(id => {
    const shop = partnerStore.data[id];
    const name = shop.info?.name || id;
    const isSelected = id === partnerStore.currentShopId ? "selected" : "";
    return `<option value="${id}" ${isSelected}>🏢 ${escapeHtmlPartner(name)} (${id})</option>`;
  }).join("");
}

function handlePartnerShopSwitch(shopId) {
  if (partnerStore.data[shopId]) {
    partnerStore.setCurrentShop(shopId);
    setupShopSelect();
    renderAll();
    updateMyPartnerPortalUrlCard();
  }
}

function handlePartnerLogout() {
  if (confirm("提携店舗管理ポータルからログアウトしますか？\n（再度アクセスするには専用招待URLが必要です）")) {
    sessionStorage.removeItem(SESSION_AUTH_KEY);
    sessionStorage.removeItem("goen_partner_admin_mode");
    localStorage.removeItem(PARTNER_TOKEN_KEY);
    window.location.href = window.location.pathname;
  }
}

function handleDirectPartnerTokenSubmit(e) {
  if (e) e.preventDefault();
  const input = document.getElementById("input-partner-gate-token");
  if (!input) return;
  const token = input.value.trim();
  if (!token) return;
  window.location.href = `${window.location.pathname}?token=${encodeURIComponent(token)}`;
}

function copyMyPartnerPortalUrl() {
  const currentShop = partnerStore.getCurrentShop();
  if (!currentShop) return;
  ensurePartnerTokens();
  const token = currentShop.info?.token;
  if (!token) return;

  const origin = window.location.origin;
  const path = window.location.pathname.replace(/\/index\.html$/, '/') || '/partner/';
  const url = `${origin}${path}?token=${token}`;
  
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(() => {
      alert(`🔑 【${currentShop.info?.name || '貴店'} 専用】\n管理画面URLをコピーしました！\n\nブラウザのブックマーク（お気に入り）に登録してお使いください。`);
    }).catch(() => {
      prompt("以下の専用URLをコピーしてブックマークしてください：", url);
    });
  } else {
    prompt("以下の専用URLをコピーしてブックマークしてください：", url);
  }
}

function updateMyPartnerPortalUrlCard() {
  const currentShop = partnerStore.getCurrentShop();
  const input = document.getElementById("input-my-partner-portal-url");
  if (currentShop && input) {
    const token = currentShop.info?.token;
    const origin = window.location.origin;
    const path = window.location.pathname.replace(/\/index\.html$/, '/') || '/partner/';
    input.value = `${origin}${path}?token=${token || ''}`;
  }
}

function escapeHtmlPartner(str) {
  return String(str || "").replace(/[&<>"']/g, m => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[m]);
}

// グローバル公開
window.handlePartnerLogout = handlePartnerLogout;
window.handleDirectPartnerTokenSubmit = handleDirectPartnerTokenSubmit;
window.copyMyPartnerPortalUrl = copyMyPartnerPortalUrl;
window.handlePartnerShopSwitch = handlePartnerShopSwitch;
window.switchTab = switchTab;

// ==========================================================================
// イベントリスナー初期化
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
  if (!checkPartnerAuthentication()) return;

  setupNavigation();
  setupShopSelect();
  setupForms();
  initPlacesAutocomplete();
  renderAll();
});

function setupNavigation() {
  const navBtns = document.querySelectorAll(".nav-btn[data-tab]");
  navBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      const tabId = btn.getAttribute("data-tab");
      switchTab(tabId);
    });
  });

  // URLパラメータ（?tab=xxx）およびハッシュ（#xxx）による初期タブ遷移サポート
  const urlParams = new URLSearchParams(window.location.search);
  let paramTab = urlParams.get("tab");
  if (paramTab) {
    if (paramTab === "network" || paramTab === "goen-network" || paramTab === "invite") {
      paramTab = "partner-goen-network";
    } else if (paramTab === "spots" || paramTab === "list") {
      paramTab = "partner-spots-list";
    }
  }
  if (paramTab && document.getElementById(`tab-${paramTab}`)) {
    switchTab(paramTab);
  } else if (window.location.hash) {
    const hashTab = window.location.hash.replace("#", "");
    if (document.getElementById(`tab-${hashTab}`)) {
      switchTab(hashTab);
    }
  }

  // モバイルメニュー開閉
  const menuToggle = document.getElementById("btn-toggle-menu");
  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");

  if (menuToggle && sidebar && backdrop) {
    menuToggle.addEventListener("click", () => {
      sidebar.classList.toggle("mobile-open");
      backdrop.classList.toggle("show");
    });
    backdrop.addEventListener("click", () => {
      sidebar.classList.remove("mobile-open");
      backdrop.classList.remove("show");
    });
  }
}

function switchTab(tabId) {
  // 旧独立タブ「partner-annual-plan」は「① 自店の動画を依頼・確認・納品 (request)」の最上部へ統合
  if (tabId === "partner-annual-plan") {
    tabId = "request";
  }

  // ナビボタンのハイライト更新
  document.querySelectorAll(".nav-btn[data-tab]").forEach(b => {
    b.classList.toggle("active", b.getAttribute("data-tab") === tabId);
  });

  // タブペインの表示切り替え
  document.querySelectorAll(".tab-pane").forEach(pane => {
    pane.classList.remove("active");
  });
  const targetPane = document.getElementById(`tab-${tabId}`);
  if (targetPane) {
    targetPane.classList.add("active");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // タイトル更新
  const titles = {
    dashboard: "📊 ダッシュボード",
    request: "① 自店の動画を依頼・確認・納品",
    "monthly-videos": "① 自店の動画を依頼・確認・納品",
    "partner-goen-network": "② 紹介先企業・店舗へのご案内・登録",
    "partner-spots-list": "③ 紹介企業・提携先一覧（動画選択）",
    "partner-coupon-manage": "④ 自店の割引クーポン登録・管理",
    "partner-annual-plan": "⑤ 年間動画企画（48本）",
    "self-network-listing": "🏪 自店を紹介先企業・店舗リストへ掲載",
    guide: "📖 はじめてガイド",
    "photo-tips": "🌐 URL自動生成の仕組み＆動画制作フロー",
    inquiry: "💬 運営事務局への問い合わせ",
    reservations: "🎫 グッズ現地受取予約管理"
  };
  const titleEl = document.getElementById("current-page-title");
  if (titleEl) {
    titleEl.innerHTML = `<span>${titles[tabId] || "提携店舗管理ポータル"}</span>`;
  }
  const backButton = document.getElementById("back-to-dashboard");
  if (backButton) {
    backButton.hidden = tabId === "dashboard";
  }
  if ((tabId === "request" || tabId === "monthly-videos") && window.renderPartnerMonthlyVideoSection) {
    if (window.renderPartnerAnnualPlanTab) {
      renderPartnerAnnualPlanTab();
    }
    if (typeof syncAndPopulateSelfUrls === "function") {
      syncAndPopulateSelfUrls();
    }
    renderPartnerMonthlyVideoSection();
    renderDeliveries();
    loadCloudDeliveries();
  }
  if (tabId === "partner-goen-network" && window.renderPartnerGoenNetworkTab) {
    renderPartnerGoenNetworkTab();
  }
  if (tabId === "self-network-listing" && window.renderPartnerSelfNetworkListing) {
    renderPartnerSelfNetworkListing();
  }
  if (tabId === "partner-spots-list" && window.renderPartnerSpotsListTab) {
    renderPartnerSpotsListTab();
  }

  // モバイルメニューを閉じる
  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");
  if (sidebar && backdrop) {
    sidebar.classList.remove("mobile-open");
    backdrop.classList.remove("show");
  }
}

function setupShopSelect() {
  const nameEl = document.getElementById("display-partner-shop-name");
  const idEl = document.getElementById("display-partner-shop-id");
  const shop = partnerStore.getCurrentShop();
  if (nameEl) {
    nameEl.textContent = shop.info?.name || "提携店舗";
  }
  if (idEl) {
    idEl.textContent = `ID: ${partnerStore.currentShopId}`;
  }
}


// 自店のURL登録時に、紹介先企業・店舗リスト（ネットワーク台帳・Firestore shared_network_spots）へ自動登録・同期する共通処理
async function syncSelfUrlToNetworkListing(storeId, storeName, hpUrl, googleUrl, snsUrl, extra = {}) {
  const result = { localSaved: false, cloudSaved: false, error: "" };
  try {
    // 1. partnerStore の currentShop に URL 反映
    if (typeof partnerStore !== "undefined" && partnerStore.data) {
      const shop = partnerStore.data[storeId] || partnerStore.getCurrentShop();
      if (shop && shop.info) {
        if (hpUrl) shop.info.hp_url = hpUrl;
        if (googleUrl) shop.info.googleMapUrl = googleUrl;
        if (snsUrl) shop.info.sns = snsUrl;
        partnerStore.save(partnerStore.data);
      }
    }

    // 2. 自店を紹介先スポット台帳（goen_spot_portal_db_v1）へ PARTNER_STORE として登録・更新
    const spotKey = "goen_spot_portal_db_v1";
    const raw = localStorage.getItem(spotKey);
    const db = raw ? JSON.parse(raw) : { spots: [] };
    const spotId = `PARTNER_${storeId}`;
    const shop = typeof partnerStore !== "undefined" ? (partnerStore.data[storeId] || partnerStore.getCurrentShop()) : null;
    const category = shop?.info?.industry || "提携企業・店舗";
    const address = shop?.info?.address || "那須塩原市";
    const nowIso = new Date().toISOString();
    const customDesc = String(extra?.mapDescription || "").trim();
    const videoWish = String(extra?.videoWish || "").trim();

    const existingIdx = db.spots.findIndex(s => s.spot_id === spotId || s.store_id === storeId || s.name === storeName);
    const existingRegisteredAt = existingIdx >= 0 ? db.spots[existingIdx]?.registered_at : "";
    const spotData = {
      spot_id: spotId,
      store_id: storeId,
      name: storeName,
      category: category,
      address: address,
      official_url: hpUrl || "",
      google_maps_url: googleUrl || "",
      sns_other_url: snsUrl || "",
      experience: customDesc || `【提携企業・店舗】${storeName}の公式情報・口コミ・写真を解析し、全国の参加企業・店舗の紹介ショート動画候補として連携されます。`,
      ...(videoWish ? { video_wish: videoWish } : {}),
      category_type: "PARTNER_STORE",
      is_approved: true,
      network_status: "ACTIVE",
      is_video_ready: true,
      listing_consent: true,
      registered_at: existingRegisteredAt || nowIso,
      updated_at: nowIso
    };

    if (existingIdx >= 0) {
      db.spots[existingIdx] = { ...db.spots[existingIdx], ...spotData };
    } else {
      db.spots.push(spotData);
    }
    localStorage.setItem(spotKey, JSON.stringify(db));

    // 管理コンソールの「登録済み紹介先・店舗一覧」用ストレージ（goen_spot_registrations_v1）にも即時同期！
    try {
      const regKey = 'goen_spot_registrations_v1';
      const regList = JSON.parse(localStorage.getItem(regKey) || '[]');
      const regIdx = regList.findIndex(s => s.spot_id === spotId || s.name === storeName);
      if (regIdx >= 0) {
        regList[regIdx] = { ...regList[regIdx], ...spotData };
      } else {
        regList.unshift(spotData);
      }
      localStorage.setItem(regKey, JSON.stringify(regList));
    } catch (_) {}

    // 自店舗掲載デモ用ストレージ（goen_partner_self_listing_demo_v1）にも同期
    localStorage.setItem("goen_partner_self_listing_demo_v1", JSON.stringify({ profile: spotData }));
    result.localSaved = true;

    // 3. ☁️ Firestore 共有コレクション（shared_network_spots）へクラウド同期
    //    運営管理画面「近隣店舗の新規登録・動画許可」および他設置店の「③ 紹介企業・提携先一覧」へ即時反映
    try {
      const fsDb = typeof window !== "undefined" ? window.GoenFirebase?.db : null;
      let targetSpotId = spotId;
      if (fsDb) {
        try {
          const masterSnap = await fsDb.collection("shared_network_spots").doc("master").get();
          const deletedIds = masterSnap.exists ? (masterSnap.data()?.deleted_ids || []) : [];
          if (Array.isArray(deletedIds) && deletedIds.includes(targetSpotId)) {
            // 過去に固定IDが削除されている場合は、削除済みIDを復活させず新しいIDで新規登録する
            const existingSnap = await fsDb.collection("shared_network_spots").get();
            const activeSameStore = existingSnap.docs.find((d) => {
              if (d.id === "master" || deletedIds.includes(d.id)) return false;
              const data = d.data() || {};
              return data.store_id === storeId && data.category_type === "PARTNER_STORE";
            });
            targetSpotId = activeSameStore ? activeSameStore.id : `PARTNER_${storeId}_${Date.now()}`;
          }
        } catch (_) {}
      }
      const cloudSpotData = { ...spotData, spot_id: targetSpotId };
      if (typeof window !== "undefined" && window.SpotMediaStore && typeof window.SpotMediaStore.save === "function") {
        await window.SpotMediaStore.save(cloudSpotData);
        result.cloudSaved = true;
      } else if (fsDb) {
        await fsDb.collection("shared_network_spots").doc(targetSpotId).set(cloudSpotData, { merge: true });
        result.cloudSaved = true;
      }
    } catch (cloudErr) {
      result.error = cloudErr?.message || String(cloudErr || "クラウド同期エラー");
      console.warn("自店URLのFirestore shared_network_spots 同期エラー:", cloudErr);
    }

    // 4. API サーバー稼働時
    if (typeof window !== "undefined" && window.goenApi?.savePartnerNetworkProfile) {
      window.goenApi.savePartnerNetworkProfile({
        name: storeName,
        category: category,
        address: address,
        official_url: hpUrl || "",
        google_maps_url: googleUrl || "",
        sns_other_url: snsUrl || "",
        experience: spotData.experience,
        listing_consent: true
      }).catch(() => {});
    }
  } catch (err) {
    result.error = err?.message || String(err || "同期エラー");
    console.warn("自店URLの紹介先ネットワーク自動登録同期エラー:", err);
  }
  return result;
}
window.syncSelfUrlToNetworkListing = syncSelfUrlToNetworkListing;

function getSavedSelfUrls(storeId) {
  const id = storeId || partnerStore.currentShopId || "C001";
  const shop = partnerStore.data?.[id] || partnerStore.getCurrentShop() || {};
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem("goen_partner_saved_self_urls_" + id) || "{}") || {};
  } catch (_) {}
  const lastSelfReq = Array.isArray(shop.requests)
    ? [...shop.requests].reverse().find(r => r && r.type !== "spot" && (r.hp_url || r.google_url || r.sns_url))
    : null;
  return {
    hpUrl: (saved.hpUrl || shop.info?.hp_url || lastSelfReq?.hp_url || "").trim(),
    googleUrl: (saved.googleUrl || shop.info?.googleMapUrl || lastSelfReq?.google_url || "").trim(),
    snsUrl: (saved.snsUrl || shop.info?.sns || lastSelfReq?.sns_url || "").trim()
  };
}

function saveSelfUrls(storeId, { hpUrl, googleUrl, snsUrl }) {
  const id = storeId || partnerStore.currentShopId || "C001";
  const prev = getSavedSelfUrls(id);
  const next = {
    hpUrl: (hpUrl || prev.hpUrl || "").trim(),
    googleUrl: (googleUrl || prev.googleUrl || "").trim(),
    snsUrl: (snsUrl || prev.snsUrl || "").trim(),
    updatedAt: new Date().toISOString()
  };
  try {
    localStorage.setItem("goen_partner_saved_self_urls_" + id, JSON.stringify(next));
  } catch (_) {}
  const shop = partnerStore.data?.[id] || partnerStore.getCurrentShop();
  if (shop && shop.info) {
    if (next.hpUrl) shop.info.hp_url = next.hpUrl;
    if (next.googleUrl) shop.info.googleMapUrl = next.googleUrl;
    if (next.snsUrl) shop.info.sns = next.snsUrl;
    partnerStore.save(partnerStore.data);
  }
  return next;
}

function syncAndPopulateSelfUrls() {
  const submitBtn = document.querySelector('#form-video-request button[type="submit"]');
  if (submitBtn && submitBtn.getAttribute("data-target-spot-name")) return;

  const { hpUrl, googleUrl, snsUrl } = getSavedSelfUrls(partnerStore.currentShopId);
  const hpInput = document.getElementById("req-hp-url");
  const googleInput = document.getElementById("req-google-url");
  const snsInput = document.getElementById("req-sns-url");

  if (hpInput && hpUrl) hpInput.value = hpUrl;
  if (googleInput && googleUrl) googleInput.value = googleUrl;
  if (snsInput && snsUrl) snsInput.value = snsUrl;

  const hasSaved = Boolean(hpUrl || googleUrl || snsUrl);
  const bannerEl = document.getElementById("self-urls-registered-banner");
  const summaryEl = document.getElementById("self-urls-registered-summary");
  const inputsContainer = document.getElementById("self-urls-inputs-container");
  const toggleBtn = document.getElementById("btn-toggle-self-url-edit");

  if (bannerEl && summaryEl && inputsContainer && toggleBtn) {
    if (hasSaved) {
      const parts = [];
      if (hpUrl) parts.push(`🌐 公式HP: ${escapeHtml(hpUrl)}`);
      if (googleUrl) parts.push(`📍 Google: ${escapeHtml(googleUrl)}`);
      if (snsUrl) parts.push(`📱 SNS: ${escapeHtml(snsUrl.replace(/\r?\n/g, " / "))}`);
      summaryEl.innerHTML = parts.join("<br>");
      bannerEl.style.display = "block";
      toggleBtn.style.display = "inline-flex";
      if (inputsContainer.dataset.userExpanded !== "true") {
        inputsContainer.style.display = "none";
        toggleBtn.textContent = "✏️ URLを変更・追加する";
      }
    } else {
      bannerEl.style.display = "none";
      toggleBtn.style.display = "none";
      inputsContainer.style.display = "block";
    }
  }
}

function toggleSelfUrlEditFields() {
  const inputsContainer = document.getElementById("self-urls-inputs-container");
  const toggleBtn = document.getElementById("btn-toggle-self-url-edit");
  if (!inputsContainer) return;
  const isHidden = inputsContainer.style.display === "none";
  inputsContainer.style.display = isHidden ? "block" : "none";
  inputsContainer.dataset.userExpanded = isHidden ? "true" : "false";
  if (toggleBtn) {
    toggleBtn.textContent = isHidden ? "▲ URL入力欄を閉じる" : "✏️ URLを変更・追加する";
  }
}
window.syncAndPopulateSelfUrls = syncAndPopulateSelfUrls;
window.toggleSelfUrlEditFields = toggleSelfUrlEditFields;

function setupForms() {
  syncAndPopulateSelfUrls();
  // 1. 自店の動画を運営へ依頼する（公式HP・Google・SNSのURLのみ）
  const formRequest = document.getElementById("form-video-request");
  if (formRequest) {
    formRequest.addEventListener("click", (event) => {
      const button = event.target.closest("[data-remove-request-image]");
      if (!button) return;
      const input = formRequest.querySelector('.req-image-file[data-slot="' + button.dataset.removeRequestImage + '"]');
      if (input) {
        input.value = "";
        input.focus();
      }
    });
    formRequest.addEventListener("submit", async (e) => {
      e.preventDefault();
      const shop = partnerStore.getCurrentShop();
      const savedUrls = getSavedSelfUrls(partnerStore.currentShopId);
      const hpUrl = document.getElementById("req-hp-url")?.value.trim() || savedUrls.hpUrl || "";
      const googleUrl = document.getElementById("req-google-url")?.value.trim() || savedUrls.googleUrl || "";
      const snsUrl = document.getElementById("req-sns-url")?.value.trim() || savedUrls.snsUrl || "";
      const videoWish = document.getElementById("req-video-wish")?.value.trim() || "";
      const statusEl = document.getElementById("video-request-submit-status");

      if (!hpUrl && !googleUrl && !snsUrl) {
        alert("先に上の【①-0 年間48本動画企画】で公式ホームページ・Googleマップ・SNSのいずれかのURLを登録してください。");
        document.getElementById("partner-annual-plan-embedded")?.scrollIntoView({ behavior: "smooth" });
        return;
      }

      const submitBtn = formRequest.querySelector('button[type="submit"]');
      const originalSubmitHtml = submitBtn ? submitBtn.innerHTML : "";
      const setSubmittingUi = (active, progressMsg = "") => {
        if (submitBtn) {
          submitBtn.disabled = active;
          submitBtn.style.opacity = active ? "0.75" : "";
          submitBtn.style.cursor = active ? "wait" : "pointer";
          if (active) {
            submitBtn.innerHTML = `<span>⏳ 登録中... しばらくお待ちください</span>`;
          } else if (originalSubmitHtml) {
            submitBtn.innerHTML = originalSubmitHtml;
          }
        }
        if (statusEl) {
          if (active) {
            statusEl.style.display = "block";
            statusEl.style.padding = "10px 14px";
            statusEl.style.borderRadius = "8px";
            statusEl.style.background = "#eff6ff";
            statusEl.style.border = "1.5px solid #93c5fd";
            statusEl.style.color = "#1d4ed8";
            statusEl.style.fontWeight = "700";
            statusEl.textContent = progressMsg || "⏳ 運営事務局へ登録中です... 画面を閉じずにそのままお待ちください。";
          } else if (!statusEl.textContent || statusEl.textContent.startsWith("⏳")) {
            statusEl.style.display = "none";
          }
        }
      };

      const targetSpotName = submitBtn?.getAttribute('data-target-spot-name') || '';
      const isNeighborMode = Boolean(targetSpotName);
      if (!isNeighborMode) {
        saveSelfUrls(partnerStore.currentShopId, { hpUrl, googleUrl, snsUrl });
      }
      const requestType = isNeighborMode ? "spot" : "self";
      const requestTheme = isNeighborMode ? `【近隣紹介】${targetSpotName} 様の紹介動画制作` : "自店の魅力PR動画制作";

      const entranceFile = document.getElementById("req-map-entrance")?.files[0];
      const portraitFile = document.getElementById("req-map-entrance-portrait")?.files[0];
      const mapDescription = document.getElementById("req-map-description")?.value.trim() || "";
      const isMapAlreadyRegistered = Boolean(
        localStorage.getItem("goen_partner_map_registered_" + partnerStore.currentShopId) ||
        savedUrls.hpUrl || savedUrls.googleUrl || savedUrls.snsUrl
      );
      if (!isNeighborMode && (!isMapAlreadyRegistered || entranceFile || portraitFile)) {
        if (!entranceFile) {
          alert("横長の正面入口写真（推奨1600×900px）を選択してください。");
          document.getElementById("req-map-entrance")?.focus();
          return;
        }
        if (!portraitFile) {
          alert("縦長の正面入口写真（推奨900×1600px）を選択してください。");
          document.getElementById("req-map-entrance-portrait")?.focus();
          return;
        }
      }
      let mapSkipped = false;
      let fallbackEntranceDataUrl = "";
      let fallbackPortraitDataUrl = "";
      const compressPartnerImage = async (file, maxEdge = 1200, quality = 0.78) => {
        if (!file) return "";
        const bitmap = await createImageBitmap(file);
        try {
          const canvas = document.createElement("canvas");
          const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          return canvas.toDataURL("image/jpeg", quality);
        } finally {
          bitmap.close();
        }
      };
      if (formRequest.dataset.submittingVideoRequest === "true") return;
      formRequest.dataset.submittingVideoRequest = "true";
      setSubmittingUi(true, "⏳ 登録中... 入力内容と写真を準備しています（画面を閉じずにそのままお待ちください）");

      try {
      const hasMapMediaOrDesc = Boolean(entranceFile || portraitFile || mapDescription);
      const hasSelfProfileUrls = Boolean(hpUrl || googleUrl || snsUrl);
      if (!isNeighborMode && (hasMapMediaOrDesc || hasSelfProfileUrls)) {
        if (formRequest.dataset.savingMap === "true") return;
        formRequest.dataset.savingMap = "true";
        setSubmittingUi(true, "⏳ 登録中（1/3）：店舗情報・正面入口写真を準備しています...");
        try {
          const user = window.GoenFirebase?.auth?.currentUser || window.firebase?.auth().currentUser;
          const photo = await window.prepareMapEntrancePhoto(entranceFile);
          const portrait = await window.prepareMapEntrancePhoto(portraitFile, { portrait: true });
          if (user) {
            const config = await fetch("/api/goen-map/config", { cache: "no-store" });
            if (config.status === 503) throw Object.assign(new Error("マップは接続準備中です。"), { mapUnavailable: true });
            if (!config.ok) throw new Error("マップの接続を確認できませんでした。");
            const storeId = partnerStore.currentShopId;
            const uploaded = (photo || portrait) && await window.SpotMediaStore.prepare({
              spot_id: storeId, ...(photo ? { photo } : {}), ...(portrait ? { portrait } : {}),
            });
            const response = await fetch("/api/goen-map/admin/stores/" + encodeURIComponent(storeId) + "/panel-profile", {
              method: "POST",
              headers: { Authorization: "Bearer " + await user.getIdToken(), "Content-Type": "application/json" },
              body: JSON.stringify({ ...(uploaded?.photo ? { entrance: uploaded.photo.url } : {}), ...(uploaded?.portrait ? { entrancePortrait: uploaded.portrait.url } : {}), description: mapDescription, website: hpUrl, googleMaps: googleUrl, sns: snsUrl.split(/\r?\n/) }),
            });
            if (response.status === 503) throw Object.assign(new Error("マップは接続準備中です。"), { mapUnavailable: true });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "マップ掲載情報を保存できませんでした。");
          } else {
            if (entranceFile) fallbackEntranceDataUrl = await compressPartnerImage(entranceFile, 1200, 0.76);
            if (portraitFile) {
              const bmp = await createImageBitmap(portraitFile);
              try {
                const c = document.createElement("canvas");
                c.width = 900; c.height = 1600;
                const cx = c.getContext("2d");
                const sc = Math.max(900 / bmp.width, 1600 / bmp.height);
                const dw = bmp.width * sc, dh = bmp.height * sc;
                cx.fillStyle = "#fff";
                cx.fillRect(0, 0, 900, 1600);
                cx.drawImage(bmp, (900 - dw) / 2, (1600 - dh) / 2, dw, dh);
                fallbackPortraitDataUrl = c.toDataURL("image/jpeg", 0.76);
              } finally { bmp.close(); }
            }
          }
        } catch (error) {
          if (hasMapMediaOrDesc) {
            if (portraitFile || !error.mapUnavailable) {
              alert(error.message);
              return;
            }
            mapSkipped = confirm("マップは接続準備中です。正面入口写真とマップ用紹介文は保存されません。動画制作依頼だけを送信しますか？");
            if (!mapSkipped) return;
          }
        } finally {
          delete formRequest.dataset.savingMap;
        }
      }

      // 画像スロット1〜6のファイル・コメントを収集
      const imageSlots = [];
      const requestPhotos = [];
      const fileInputs = formRequest.querySelectorAll('.req-image-file');
      const commentInputs = formRequest.querySelectorAll('.req-image-comment');

      for (let i = 0; i < 6; i++) {
        const slotNum = i + 1;
        const fileInput = formRequest.querySelector(`.req-image-file[data-slot="${slotNum}"]`);
        const commentInput = formRequest.querySelector(`.req-image-comment[data-slot="${slotNum}"]`);
        const comment = commentInput ? commentInput.value.trim() : "";
        const file = fileInput && fileInput.files && fileInput.files[0] ? fileInput.files[0].name : "";

        if (file && !isNeighborMode) requestPhotos.push({ slot: slotNum, file: fileInput.files[0] });
        if (file || comment) {
          imageSlots.push({
            slot: slotNum,
            fileName: file || `画像${slotNum}`,
            comment: comment || "（コメントなし）"
          });
        }
      }

      const requestId = "REQ_" + (isNeighborMode ? Date.now().toString().slice(-6) : (formRequest.dataset.cloudRequestId ||= crypto.randomUUID()));
      const newRequest = {
        id: requestId,
        date: new Date().toLocaleString("ja-JP"),
        type: requestType,
        target_spot: targetSpotName || undefined,
        shopName: shop.info?.name || "自店",
        hp_url: hpUrl,
        google_url: googleUrl,
        sns_url: snsUrl,
        video_wish: videoWish,
        images: imageSlots,
        theme: requestTheme,
        description: `【URL連携依頼】公式HP: ${hpUrl || 'なし'} / Google: ${googleUrl || 'なし'} / SNS: ${snsUrl || 'なし'}${videoWish ? `\n【動画内容のご希望】: ${videoWish}` : ''}${imageSlots.length > 0 ? `\n【指定画像】: ${imageSlots.length}枚` : ''}`,
        status: "制作受付済み（運営進行中）",
        created_at: new Date().toISOString()
      };

      // 自店PR動画（self）も近隣おすすめ店の紹介動画（spot）も両方クラウドへ確実に送信する
      if (formRequest.dataset.savingRequest === "true") return;
      formRequest.dataset.savingRequest = "true";
      setSubmittingUi(true, "⏳ 登録中（2/3）：動画制作依頼と写真を運営事務局へ送信しています...");
      try {
        const firebaseUser = window.GoenFirebase?.auth?.currentUser || window.firebase?.auth().currentUser;
        const partnerToken = localStorage.getItem("goen_partner_auth_token_v1") || shop?.info?.token || "";
        let lastCloudError = null;

        // 1. 本命の運営サーバー（partner-requests / Netlify Blobs：画像同梱・同一企画自動合体）へ最優先で送信
        if (partnerToken) {
          const photoDataBySlot = new Map();
          for (const photo of requestPhotos) {
            try {
              const dataUrl = await compressPartnerImage(photo.file, 1080, 0.74);
              if (dataUrl) photoDataBySlot.set(photo.slot, dataUrl);
            } catch (_) {}
          }
          const cloudImagesPayload = imageSlots.map((slotItem) => ({
            ...slotItem,
            ...(photoDataBySlot.has(slotItem.slot) ? { dataUrl: photoDataBySlot.get(slotItem.slot) } : {})
          }));
          const res = await fetch("/.netlify/functions/partner-requests", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...newRequest,
              images: cloudImagesPayload,
              token: partnerToken,
              store_name: shop.info?.name || "自店",
              map_description: mapDescription,
              entrance_data_url: fallbackEntranceDataUrl,
              entrance_portrait_data_url: fallbackPortraitDataUrl,
            }),
          });
          if (res.ok) {
            const resData = await res.json().catch(() => ({}));
            if (resData?.request?.id) {
              newRequest.id = resData.request.id;
            }
            if (Array.isArray(resData?.request?.images) && resData.request.images.length > 0) {
              newRequest.images = resData.request.images;
            }
            newRequest.merged = Boolean(resData?.merged);
            newRequest.cloudReceived = true;
          } else {
            const errData = await res.json().catch(() => ({}));
            lastCloudError = new Error(errData.error || `運営サーバーへの送信に失敗しました (HTTP ${res.status})`);
          }
        }

        // 2. Firebaseログイン時は補助経路（goen-map API）にも同期（本命が成功済みなら補助経路の失敗で止めない）
        if (firebaseUser && !isNeighborMode && !newRequest.cloudReceived) {
          await saveCloudProductionRequest(partnerStore.currentShopId, newRequest);
          for (const photo of requestPhotos) await saveCloudProductionPhoto(partnerStore.currentShopId, newRequest.id, photo);
          newRequest.cloudReceived = true;
        }

        if (!newRequest.cloudReceived) {
          throw lastCloudError || new Error("店舗認証トークンが確認できませんでした。専用ログインURLから開き直してから再送信してください。");
        }
        delete formRequest.dataset.cloudRequestId;
      } catch (error) {
        alert(error.message + " 依頼の送信は完了していません。");
        return;
      } finally {
        delete formRequest.dataset.savingRequest;
      }
      if (!shop.requests) shop.requests = [];
      const extractLocalPlanKey = (r) => {
        const txt = String(r?.video_wish || r?.description || "");
        const m = txt.match(/【年間企画\s*(\d{4})年(\d{1,2})月\s*第(\d+)本/);
        if (m) return `plan:${m[1]}-${m[2]}-${m[3]}`;
        const th = String(r?.theme || "").trim();
        return th && th !== "自店の魅力PR動画制作" ? `theme:${th}` : "";
      };
      const newLocalKey = extractLocalPlanKey(newRequest);
      const existingLocalIdx = shop.requests.findIndex(
        (r) =>
          r &&
          (r.id === newRequest.id ||
            (newLocalKey && extractLocalPlanKey(r) === newLocalKey))
      );
      if (existingLocalIdx >= 0) {
        shop.requests[existingLocalIdx] = { ...shop.requests[existingLocalIdx], ...newRequest };
      } else {
        shop.requests.push(newRequest);
      }
      partnerStore.save(partnerStore.data);

      if (window.videoStore) {
        window.videoStore.addRequest({
          id: requestId,
          store_id: partnerStore.currentShopId,
          store_name: shop.info?.name || "自店",
          theme: requestTheme,
          type: requestType,
          target_spot: targetSpotName || undefined,
          hp_url: hpUrl,
          google_url: googleUrl,
          sns_url: snsUrl,
          video_wish: videoWish,
          description: `【URL連携依頼】公式HP: ${hpUrl || 'なし'} / Google: ${googleUrl || 'なし'} / SNS: ${snsUrl || 'なし'}${videoWish ? `\n【動画内容のご希望】: ${videoWish}` : ''}`,
          status: "依頼受付済み",
          created_at: new Date().toISOString()
        });
      }

      const summaryList = [
        hpUrl ? `・公式HP: ${hpUrl}` : null,
        googleUrl ? `・Googleページ: ${googleUrl}` : null,
        snsUrl ? `・SNS:\n  ${snsUrl.split('\n').filter(Boolean).map(u => u.trim()).join('\n  ')}` : null,
        videoWish ? `・動画内容のご希望:\n  ${videoWish}` : null
      ].filter(Boolean).join("\n");

      // 【自店舗を紹介先企業・店舗リストへ完全自動登録（Firestore shared_network_spots へもクラウド同期）】
      let networkSyncResult = { cloudSaved: false };
      if (!isNeighborMode) {
        setSubmittingUi(true, "⏳ 登録中（3/3）：最終登録処理を行っています...");
        networkSyncResult = await syncSelfUrlToNetworkListing(
          partnerStore.currentShopId,
          shop.info?.name || "自店",
          hpUrl,
          googleUrl,
          snsUrl,
          { mapDescription, videoWish }
        );
      }

      // 【STEP 08完了 ➔ STEP 09 自動前進】自社URL登録完了により専用紹介URL発行ステップへ
      try {
        const pipeRaw = localStorage.getItem('goen_girl_workflow_pipeline_v1');
        if (pipeRaw) {
          const pipelines = JSON.parse(pipeRaw);
          const targetPipe = pipelines.find(p => p.shopName === shop.info?.name || (shop.info?.name && p.shopName.includes(shop.info?.name)) || p.id === partnerStore.currentShopId);
          if (targetPipe && targetPipe.currentStep < 9) {
            targetPipe.currentStep = 9; // STEP 09へ前進
            targetPipe.hpUrl = hpUrl;
            targetPipe.googleUrl = googleUrl;
            targetPipe.snsUrl = snsUrl;
            targetPipe.selfUrlRegisteredAt = new Date().toISOString();
            localStorage.setItem('goen_girl_workflow_pipeline_v1', JSON.stringify(pipelines));
          }
        }
      } catch (pipeErr) {
        console.error("パイプラインSTEP 09前進エラー:", pipeErr);
      }

      alert(`✅ 自店動画の制作リクエスト（自社URL登録）を受け付けました！\n\n【登録URL】\n${summaryList}\n\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n【全自動パイプライン連携】\n・【STEP 08：自社URL登録】が完了しました！\n・【紹介先企業リストへの自動掲載】自店のURLが全国の紹介先リストへ自動登録されました！他店舗からの推薦動画の対象として掲載されます。\n・【STEP 09：紹介企業・店舗の専用URL発行】へ自動前進しました。\n・近隣のおすすめ店舗へ送る専用URLを発行しましたので、「② 紹介先企業・店舗へのご案内・登録」タブもご確認ください。\n\n🎬 運営事務局にてURLの情報を確認し、PRショート動画の制作を進めます。完成・納品次第、管理ポータルにお届けいたします。`);

      if (statusEl) {
        statusEl.style.display = "block";
        statusEl.style.padding = "10px 14px";
        statusEl.style.borderRadius = "8px";
        statusEl.style.background = "#ecfdf5";
        statusEl.style.border = "1.5px solid #6ee7b7";
        statusEl.style.color = "#065f46";
        statusEl.style.fontWeight = "700";
        statusEl.textContent = mapSkipped
          ? "✔ 動画制作依頼を受け付けました。マップ掲載情報は接続後に登録してください。"
          : "✔ 依頼完了：内容を受け付けました。運営事務局にて動画制作を開始いたします。";
      }

      if (typeof renderPartnerMonthlyVideoSection === "function") {
        renderPartnerMonthlyVideoSection();
      }

      formRequest.reset();
      const inputsContainer = document.getElementById("self-urls-inputs-container");
      if (inputsContainer) inputsContainer.dataset.userExpanded = "false";
      if (typeof clearSelectedSpotMode === "function") {
        clearSelectedSpotMode();
      }
      syncAndPopulateSelfUrls();
      } finally {
        delete formRequest.dataset.submittingVideoRequest;
        setSubmittingUi(false);
      }
    });
  }

  // 2. 問い合わせ送信フォーム（メール直通・見落としゼロ）
  const formInquiry = document.getElementById("form-inquiry-send");
  if (formInquiry) {
    formInquiry.addEventListener("submit", (e) => {
      e.preventDefault();
      const shop = partnerStore.getCurrentShop();
      const shopName = shop.info?.name || "提携店舗";
      const category = document.getElementById("inquiry-category").value;
      const subject = document.getElementById("inquiry-subject").value;
      const message = document.getElementById("inquiry-message").value;

      const now = new Date();
      const dateStr = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')} ${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;

      if (!shop.inquiries) shop.inquiries = [];
      shop.inquiries.unshift({
        id: "INQ_" + Date.now(),
        date: dateStr,
        category,
        subject,
        message,
        status: "送信済（受付中）",
        reply: "運営事務局（菊地）へ直通メール送信済みです。迅速にお電話またはご返信いたします。"
      });

      partnerStore.save(partnerStore.data);
      formInquiry.reset();
      renderInquiries();
      renderDashboard();

      // メール作成・起動（見落としゼロ直通送信）
      const mailSubject = encodeURIComponent(`【ご縁ガール】${shopName} 様よりお問い合わせ: ${subject}`);
      const mailBody = encodeURIComponent(
        `【ご縁ガール運営事務局 御中】\n\n` +
        `提携店舗名: ${shopName}\n` +
        `カテゴリ: ${category}\n` +
        `件名: ${subject}\n` +
        `送信日時: ${dateStr}\n\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `【お問い合わせ内容】\n` +
        `${message}\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━\n`
      );
      window.location.href = `mailto:goengirl.ipc@gmail.com?subject=${mailSubject}&body=${mailBody}`;
      alert(`✅ お問い合わせを作成しました！\nメール送信画面が開きますので、そのまま送信してください。\n運営事務局（菊地）より迅速に対応いたします。`);
    });
  }

  // 3. 近隣紹介先追加モーダルフォーム（Googleプレイス検索連動）
  const formAddNeighbor = document.getElementById("form-add-neighbor");
  if (formAddNeighbor) {
    formAddNeighbor.addEventListener("submit", (e) => {
      e.preventDefault();
      const shop = partnerStore.getCurrentShop();
      const name = document.getElementById("neighbor-name").value;
      const category = document.getElementById("neighbor-category").value;
      const address = document.getElementById("neighbor-address").value || "";
      const photoUrl = document.getElementById("neighbor-photo-url").value || "";
      const photoType = document.getElementById("neighbor-photo-type").value || "exterior";
      const googleMapUrl = document.getElementById("neighbor-map-url").value || "";
      const hours = document.getElementById("neighbor-hours").value || "";
      const reason = document.getElementById("neighbor-reason").value;
      const sns = document.getElementById("neighbor-sns").value;
      const permission = document.getElementById("neighbor-permission").value;

      if (!name) {
        alert("店名を入力し、Googleマップ候補から店舗を選択してください。");
        return;
      }

      let videoStatus = "外観特化動画 自動生成待機";
      if (photoType === "streetview") videoStatus = "ストリートビュー動画 自動生成待機";
      else if (photoType === "map_art") videoStatus = "マップ演出型動画 自動生成待機";
      else if (photoType === "custom") videoStatus = "店舗提供写真動画 自動生成待機";

      if (!shop.neighbors) shop.neighbors = [];
      shop.neighbors.push({
        id: "NB_" + Date.now(),
        name,
        category,
        address,
        hours,
        photoUrl,
        photoType,
        googleMapUrl,
        reason,
        sns: sns || "未設定",
        permission,
        photosCount: 1,
        videoStatus,
        collabStatus: sns && sns !== "未設定" ? "共同投稿 連携準備中" : "単独PR配信"
      });

      partnerStore.save(partnerStore.data);
      closeAddNeighborModal();
      renderNeighbors();
      renderDashboard();
      // 【STEP 09完了 ➔ STEP 10 自動前進】近隣紹介先・動画許可登録により月次動画スロット発注へ
      try {
        const pipeRaw = localStorage.getItem('goen_girl_workflow_pipeline_v1');
        if (pipeRaw) {
          const pipelines = JSON.parse(pipeRaw);
          const targetPipe = pipelines.find(p => p.shopName === shop.info?.name || (shop.info?.name && p.shopName.includes(shop.info?.name)) || p.id === partnerStore.currentShopId);
          if (targetPipe && targetPipe.currentStep < 10) {
            targetPipe.currentStep = 10; // STEP 10へ前進
            targetPipe.neighborRegisteredAt = new Date().toISOString();
            localStorage.setItem('goen_girl_workflow_pipeline_v1', JSON.stringify(pipelines));
          }
        }
      } catch (pipeErr) {
        console.error("パイプラインSTEP 10前進エラー:", pipeErr);
      }

      showToast(`✅ 【${name}】の外観紹介動画の生成リクエストを登録しました！（STEP 10: 動画制作スロットへ自動発注）`);
    });
  }
}

// ==========================================================================
// 画面全体レンダリング
// ==========================================================================
function renderAll() {
  renderDashboard();
  renderDeliveries();
  renderNeighbors();
  renderInquiries();
  renderReservations();
  if (window.renderPartnerMonthlyVideoSection) {
    renderPartnerMonthlyVideoSection();
  }
  updateMyPartnerPortalUrlCard();
}

// 1. ダッシュボード
const PARTNER_CHAR_PLACEHOLDER_SVG = "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="60" fill="#e0f2fe"/><circle cx="60" cy="46" r="22" fill="#0284c7"/><path d="M24 104c4-22 20-34 36-34s32 12 36 34" fill="#0284c7"/></svg>'
);

function sanitizePartnerCostumeLabel(raw) {
  const s = String(raw || "").replace(/\s*設置中$/, "").trim();
  if (!s || /カスタム金額|カスタム発注|無料|請求|パネル|発注|見積|円/.test(s)) {
    return "店舗オリジナル衣装";
  }
  return s;
}
window.sanitizePartnerCostumeLabel = sanitizePartnerCostumeLabel;

function resolvePartnerCharacterImage(shopId, shopInfo) {
  const sid = String(shopId || shopInfo?.id || "").trim().toUpperCase();
  const isMidcity = sid === "C001";
  const isValidForShop = (src) => {
    const s = String(src || "").trim();
    if (!s) return false;
    if (!isMidcity && s.includes("karino-milk.png")) return false;
    return true;
  };
  if (isValidForShop(shopInfo?.characterImg)) {
    return String(shopInfo.characterImg).trim();
  }
  try {
    const adminRaw = localStorage.getItem("goen_girl_admin_db");
    if (adminRaw) {
      const adminData = JSON.parse(adminRaw);
      const comp = (adminData?.companies || []).find((c) => c && String(c.id || "").toUpperCase() === sid);
      if (comp && isValidForShop(comp.characterImg)) {
        return String(comp.characterImg).trim();
      }
    }
  } catch (_) {}
  if (isMidcity) return "../assets/karino-milk.png";
  return `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(sid)}`;
}
window.resolvePartnerCharacterImage = resolvePartnerCharacterImage;
window.PARTNER_CHAR_PLACEHOLDER_SVG = PARTNER_CHAR_PLACEHOLDER_SVG;

function getPartnerTargetVideoMonth(shopId, shopInfo) {
  const now = new Date();
  let year = now.getFullYear();
  let month = now.getMonth() + 1;
  const nowYm = `${year}-${String(month).padStart(2, "0")}`;

  const sid = String(shopId || shopInfo?.id || "").trim().toUpperCase();
  const rawStart = String(
    shopInfo?.videoStartMonth ||
    (sid === "C007" ? "2026-12" : "")
  ).trim();

  let isUpcomingStart = false;
  const m = rawStart.match(/^(\d{4})-(\d{1,2})$/);
  if (m) {
    const sy = Number(m[1]);
    const sm = Number(m[2]);
    if (sy >= 2025 && sm >= 1 && sm <= 12) {
      const startYm = `${sy}-${String(sm).padStart(2, "0")}`;
      if (startYm > nowYm) {
        year = sy;
        month = sm;
        isUpcomingStart = true;
      }
    }
  }

  return {
    year,
    month,
    ym: `${year}-${String(month).padStart(2, "0")}`,
    label: `${year}年${month}月度`,
    isUpcomingStart
  };
}
window.getPartnerTargetVideoMonth = getPartnerTargetVideoMonth;

function renderDashboard() {
  const shop = partnerStore.getCurrentShop();
  const info = shop.info;
  let videoProjects = window.videoStore ? window.videoStore.getProjects(info.id) : [];
  if ((!videoProjects || videoProjects.length === 0) && typeof generateInitialMonthlyProjects === 'function') {
    videoProjects = generateInitialMonthlyProjects();
    if (window.videoStore && window.videoStore.data) {
      window.videoStore.data.projects = videoProjects;
      window.videoStore.save(window.videoStore.data);
    }
  }
  // 店舗ごとの動画制作開始月（例：のんのん屋は2026年12月度スタート）を考慮して対象月度を算出
  const targetMonth = getPartnerTargetVideoMonth(partnerStore.currentShopId, info);
  const currentYear = targetMonth.year;
  const currentMonthNumber = targetMonth.month;
  const currentMonthLabel = targetMonth.label;

  // ヒーローカード
  document.getElementById("hero-shop-id").textContent = info.id;
  document.getElementById("hero-shop-name").textContent = info.name;
  document.getElementById("hero-shop-addr").textContent = `📍 ${info.address}`;
  document.getElementById("hero-shop-rep").textContent = `👤 ご担当: ${info.representative} 様`;
  document.getElementById("hero-char-name").textContent = info.character;
  document.getElementById("hero-char-costume").textContent = sanitizePartnerCostumeLabel(info.costume);
  
  const avatarImg = document.getElementById("hero-char-avatar");
  if (avatarImg) {
    const shopIdStr = String(info.id || partnerStore.currentShopId || "");
    const resolvedCharImg = resolvePartnerCharacterImage(shopIdStr, info);
    avatarImg.style.display = "";
    avatarImg.onerror = function () {
      this.onerror = null;
      if (shopIdStr.toUpperCase() === "C001") {
        this.src = "../assets/karino-milk.png";
      } else {
        this.style.display = "none";
      }
    };
    avatarImg.src = resolvedCharImg;
  }

  // KPI（実データに基づく完全自動計算：当月分のみを正確に集計し、動画制作枠メーターと完全一致させる）
  const currentMonthStr = `${currentYear}-${String(currentMonthNumber).padStart(2, '0')}`;
  const monthlySummary = getPartnerMonthlyDeliverySummary(partnerStore.currentShopId, shop, videoProjects, currentMonthStr);
  const videoCount = monthlySummary.totalCount;

  // 年間48本契約の残り本数カウントダウン（納品されるたびに48本から自動減算）
  const annualSummary = getPartnerAnnualDeliverySummary(partnerStore.currentShopId, shop, videoProjects);
  const kpiAnnualRemEl = document.getElementById("kpi-annual-remaining");
  if (kpiAnnualRemEl) {
    kpiAnnualRemEl.innerHTML = `残 ${annualSummary.remainingCount} <small style="font-size:14px; font-weight:normal;">/ ${annualSummary.annualTotal}本</small>`;
  }
  const kpiAnnualDescEl = document.getElementById("kpi-annual-delivered-desc");
  if (kpiAnnualDescEl) {
    kpiAnnualDescEl.textContent = `✔ 累計 ${annualSummary.deliveredCount}本 納品済み（年間${annualSummary.annualTotal}本契約）`;
    kpiAnnualDescEl.style.color = annualSummary.deliveredCount > 0 ? "#0369a1" : "#64748b";
  }
  
  const kpiVideoCountEl = document.getElementById("kpi-video-count");
  if (kpiVideoCountEl) {
    kpiVideoCountEl.innerHTML = `${videoCount} <small style="font-size:14px; font-weight:normal;">/ 4本</small>`;
  }
  const videoLabel = document.getElementById('kpi-video-month-label');
  if (videoLabel) videoLabel.innerHTML = `${currentMonthLabel}の納品動画 <span>🎬</span>`;
  
  const videoStatus = document.getElementById('kpi-video-month-status');
  if (videoStatus) {
    if (videoCount >= 4) {
      videoStatus.textContent = `✔ ${currentMonthLabel} 納品完了`;
      videoStatus.style.color = "var(--success, #10b981)";
    } else if (videoCount > 0) {
      videoStatus.textContent = `🎬 ${videoCount}本 納品済（残り${4 - videoCount}本 制作中）`;
      videoStatus.style.color = "var(--primary, #6366f1)";
    } else {
      videoStatus.textContent = `⏳ ${currentMonthLabel} 納品準備中`;
      videoStatus.style.color = "#64748b";
    }
  }

  const ruleTitle = document.getElementById('monthly-rule-title');
  if (ruleTitle) ruleTitle.textContent = `🎬 動画運用ルール（はじめての方向けガイド）`;
  const ruleMonth = document.getElementById('monthly-rule-month');
  if (ruleMonth) ruleMonth.textContent = currentMonthLabel;
  
  const neighborCount = (shop.neighbors || []).length;
  const kpiNeighborCountEl = document.getElementById("kpi-neighbor-count");
  if (kpiNeighborCountEl) {
    kpiNeighborCountEl.innerHTML = `${neighborCount} <small style="font-size:14px; font-weight:normal;">箇所</small>`;
  }
  const kpiNeighborDescEl = document.getElementById("kpi-neighbor-desc");
  if (kpiNeighborDescEl) {
    kpiNeighborDescEl.textContent = neighborCount > 0 ? "近隣スポットと相互紹介中" : "近隣スポットと相互紹介中（0箇所登録）";
  }

  const pendingResCount = (shop.reservations || []).filter(r => r.status && r.status.includes("予約中")).length;
  const kpiReserveCountEl = document.getElementById("kpi-reserve-count");
  if (kpiReserveCountEl) {
    kpiReserveCountEl.innerHTML = `${pendingResCount} <small style="font-size:14px; font-weight:normal;">件</small>`;
  }
  const kpiReserveDescEl = document.getElementById("kpi-reserve-desc");
  if (kpiReserveDescEl) {
    kpiReserveDescEl.textContent = pendingResCount > 0 ? "ファンが店頭受取予定" : "未引渡の予約はありません";
  }

  const inquiries = shop.inquiries || [];
  const lastInquiry = inquiries[0];
  let inqStatus = "なし";
  let inqDesc = "直近のやり取り完了";
  if (lastInquiry) {
    inqStatus = lastInquiry.status || "回答済";
    inqDesc = inqStatus === "未回答" || inqStatus === "対応中" ? "運営事務局にて確認中" : "直近のやり取り完了";
  } else {
    inqStatus = "なし";
    inqDesc = "直近のやり取り完了";
  }
  const kpiInqStatusEl = document.getElementById("kpi-inquiry-status");
  if (kpiInqStatusEl) kpiInqStatusEl.textContent = inqStatus;
  const kpiInqDescEl = document.getElementById("kpi-inquiry-desc");
  if (kpiInqDescEl) kpiInqDescEl.textContent = inqDesc;

  // バッジ類
  const badgeDelivery = document.getElementById("badge-delivery-count");
  if (badgeDelivery) badgeDelivery.textContent = `${videoCount}本`;
  const badgeNeighbor = document.getElementById("badge-neighbor-count");
  if (badgeNeighbor) badgeNeighbor.textContent = `${neighborCount}件`;
  const badgeRes = document.getElementById("badge-res-count");
  if (badgeRes) badgeRes.textContent = `${pendingResCount}件`;
  const badgeInquiry = document.getElementById("badge-inquiry-count");
  if (badgeInquiry) badgeInquiry.textContent = `${inquiries.length}件`;
  const badgePartnerSpots = document.getElementById("badge-partner-spots-count");
  if (badgePartnerSpots && window.getAllNetworkSpotsForPartner) {
    try {
      const spList = window.getAllNetworkSpotsForPartner();
      badgePartnerSpots.textContent = `${spList.length}件`;
    } catch (_) {}
  }

  // 🪧 パネルデザイン承認 ＆ 🛍️ 就労支援施設ステータス連動（運営側DBと直接連動）
  renderPartnerSupplyChainStatus(shop);

  // 📣 運営事務局からのお知らせ（運営側配信データと自動連動）
  renderPartnerAnnouncements();
}

// 運営側お知らせの動的レンダリング
function renderPartnerAnnouncements() {
  const container = document.getElementById("dashboard-announcements-list");
  if (!container) return;

  let announcements = [];
  try {
    const raw = localStorage.getItem(ANNOUNCEMENTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        announcements = parsed.filter(item => item && item.id !== "ANN_001" && item.id !== "ANN_002");
        if (announcements.length !== parsed.length) {
          localStorage.setItem(ANNOUNCEMENTS_STORAGE_KEY, JSON.stringify(announcements));
        }
      }
    }
  } catch (_) {}

  if (!announcements || announcements.length === 0) {
    container.innerHTML = `<p style="margin: 0; color: var(--text-muted); font-size: 12.5px;">現在、運営事務局からのお知らせはありません。</p>`;
    return;
  }

  container.innerHTML = announcements.map(item => `
    <div style="background: #f8fafc; padding: 10px 14px; border-radius: 6px; border-left: 3px solid ${item.borderColor || '#0284c7'};">
      <div style="font-weight: 700; color: #1e293b; display: flex; justify-content: space-between; align-items: center; gap: 8px;">
        <span>${escapeHtml(item.title)}</span>
        <small style="color: var(--text-muted); font-weight: normal; white-space: nowrap;">${escapeHtml(item.date)}</small>
      </div>
      <p style="color: var(--text-muted); margin-top: 4px; font-size: 12px; line-height: 1.6;">
        ${escapeHtml(item.content)}
      </p>
    </div>
  `).join("");
}

// サプライチェーン＆パネル承認のレンダリング（運営側発注管理DBと直接連動）
function renderPartnerSupplyChainStatus(shop) {
  const info = shop.info;
  const panelImg = document.getElementById("panel-preview-img");
  const panelName = document.getElementById("panel-preview-name");
  const panelBadge = document.getElementById("panel-approval-status-badge");
  const panelShipping = document.getElementById("panel-shipping-info");
  const panelActionArea = document.getElementById("panel-approval-action-area");

  const facilityName = document.getElementById("goods-assigned-facility");
  const goodsBadge = document.getElementById("goods-facility-status-badge");
  const goodsPkg = document.getElementById("goods-pkg-name");
  const goodsStage = document.getElementById("goods-facility-stage");
  const goodsDate = document.getElementById("goods-store-delivery-date");
  const goodsTracking = document.getElementById("goods-tracking-code");

  if (!panelImg) return;

  // 1. パイプラインおよび納品データの動的取得（STEP 04/05/06/07/08との完全同期）
  let pipeItem = null;
  try {
    const pipeRaw = localStorage.getItem('goen_girl_workflow_pipeline_v1');
    if (pipeRaw) {
      const pipes = JSON.parse(pipeRaw);
      pipeItem = pipes.find(p => p.shopName === info.name || (info.name && p.shopName.includes(info.name)) || p.id === info.id);
    }
  } catch (_) {}

  let deliveredCostume = null;
  try {
    const deliveryKey = "goen_partner_costume_delivery_" + encodeURIComponent(info.name);
    const dRaw = localStorage.getItem(deliveryKey);
    if (dRaw) deliveredCostume = JSON.parse(dRaw);
    if (!deliveredCostume && pipeItem?.finalCostumeImageUrl) {
      deliveredCostume = {
        title: pipeItem.costumeTitle || "店舗オリジナル衣装",
        imageUrl: pipeItem.finalCostumeImageUrl,
        status: "DELIVERED"
      };
    }
    if (!deliveredCostume) {
      const taskRaw = localStorage.getItem('goen_costume_order_tasks');
      if (taskRaw) {
        const tasks = JSON.parse(taskRaw);
        const t = tasks.find(tk => (tk.shopName === info.name || tk.shopName === info.id) && tk.status === 'DELIVERED');
        if (t && t.deliveredImageUrl) {
          deliveredCostume = {
            title: t.costumeTitle,
            imageUrl: t.deliveredImageUrl,
            status: "DELIVERED"
          };
        }
      }
    }
  } catch (_) {}

  // 納品画像があればプレビュー画像と名称を更新
  if (deliveredCostume?.imageUrl) {
    panelImg.src = deliveredCostume.imageUrl;
    panelName.textContent = `${info.character || "担当ご縁ガール"}（${deliveredCostume.title || info.costume || "店舗制服コラボ衣装"}）`;
  } else {
    const shopIdStr = String(info.id || partnerStore.currentShopId || "");
    const resolvedPanelImg = resolvePartnerCharacterImage(shopIdStr, info);
    panelImg.style.display = "";
    panelImg.onerror = function () {
      this.onerror = null;
      if (shopIdStr.toUpperCase() === "C001") {
        this.src = "../assets/karino-milk.png";
      } else {
        this.style.display = "none";
      }
    };
    panelImg.src = resolvedPanelImg;
    panelName.textContent = `${info.character || "担当ご縁ガール"}（${sanitizePartnerCostumeLabel(info.costume)}）`;
  }

  // 【STEP 04：イラストレーター作画依頼中（未納品）】
  if (pipeItem && pipeItem.currentStep === 4 && !deliveredCostume && !shop.panelApproved) {
    panelBadge.className = "status-pill status-pending";
    panelBadge.innerHTML = "🎨 STEP 04: 作画中";
    panelShipping.innerHTML = "イラスト納品・店舗承認後に印刷所へ発注";
    panelActionArea.innerHTML = `
      <div style="background: #fdf4ff; border: 1px solid #d8b4fe; border-radius: 6px; padding: 10px 12px;">
        <strong style="color: #6b21a8; font-size: 12px; display: block; margin-bottom: 2px;">
          🎨 公式イラストレーターが専用衣装を作画中です
        </strong>
        <div style="font-size: 11px; color: #581c87; line-height: 1.5;">
          発注衣装: <strong>${escapeHtml(pipeItem.costumeTitle || '店舗専用衣装')}</strong><br>
          完成次第、本画面にて高解像度プレビューと「デザイン最終決定」が可能になります。
        </div>
      </div>
    `;

    facilityName.textContent = "テトテ那須野が原事業所";
    goodsBadge.style.background = "#f1f5f9";
    goodsBadge.style.color = "#64748b";
    goodsBadge.innerHTML = "⏸ デザイン最終決定後に自動発注";
    goodsStage.textContent = "イラスト完成・デザイン最終決定後にグッズ製造が開始されます";
    goodsDate.textContent = "未定（デザイン決定後 約6営業日）";
    goodsTracking.textContent = "未発注";
    return;
  }

  // 【STEP 05：デザイン最終受領・確認待ち（納品完了、未承認）】
  if ((deliveredCostume || (pipeItem && pipeItem.currentStep === 5)) && !shop.panelApproved) {
    panelBadge.className = "status-pill status-pending";
    panelBadge.innerHTML = "✨ STEP 05: 完成デザイン受領・確認待ち";
    panelShipping.innerHTML = "デザイン承認後に印刷所へ即時自動発注";
    panelActionArea.innerHTML = `
      <div style="background: #fdf4ff; border: 1.5px solid #d8b4fe; border-radius: 8px; padding: 12px 14px; margin-top: 6px;">
        <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 6px;">
          <span style="font-size: 16px;">✨</span>
          <strong style="color: #6b21a8; font-size: 13px;">公式イラストレーターより完成衣装イラストが納品されました！</strong>
        </div>
        <p style="font-size: 11.5px; color: #581c87; margin: 0 0 10px; line-height: 1.5;">
          親キャラクター（名前・顔・髪型同一）を継承し、貴店専用衣装を反映した完成デザインです。<br>
          等身大パネル・公認限定グッズの印刷製造を開始するには、以下のボタンを押してください。
        </p>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button class="btn btn-primary btn-sm" style="background: #7c3aed; border: none; font-weight: 800; font-size: 12px; padding: 7px 14px; border-radius: 6px; cursor: pointer;" onclick="approveCurrentPanelDesign()">
            ✅ このデザインで最終決定する（STEP 06 印刷へ進む）
          </button>
          <button class="btn btn-secondary btn-sm" style="font-size: 11px; padding: 6px 12px;" onclick="switchTab('inquiry')">
            💬 修正要望・相談
          </button>
        </div>
      </div>
    `;

    facilityName.textContent = "テトテ那須野が原事業所";
    goodsBadge.style.background = "#fef3c7";
    goodsBadge.style.color = "#92400e";
    goodsBadge.innerHTML = "⏳ デザイン承認待ち";
    goodsStage.textContent = "店舗様によるデザイン最終決定後に自動発注されます";
    goodsDate.textContent = "承認より約6営業日でお届け予定";
    goodsTracking.textContent = "伝票手配準備中";
    return;
  }

  // 運営側サプライチェーンDBから最新オーダーデータを取得
  let adminOrder = null;
  try {
    const raw = localStorage.getItem(SUPPLY_CHAIN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.orders)) {
        adminOrder = parsed.orders.find(o => o.shopId === info.id || o.id === `ord_${info.id.toLowerCase()}` || (o.shopName && o.shopName.includes(info.name)));
      }
    }
  } catch (_) {}

  // 【STEP 06：パネル・グッズ印刷発注・製造中】
  if (pipeItem && pipeItem.currentStep === 6 && !shop.deliveryInstalled) {
    panelBadge.className = "status-pill status-active";
    panelBadge.innerHTML = "🏭 STEP 06: 印刷・グッズ製造中";
    panelShipping.innerHTML = adminOrder?.panelCarrier ? `便: ${escapeHtml(adminOrder.panelCarrier)} [伝票: ${escapeHtml(adminOrder.panelTrackingNo)}]` : "工場印刷手配完了・伝票発行中";
    panelActionArea.innerHTML = `
      <div style="background: #f0fdf4; border: 1.5px solid #86efac; border-radius: 8px; padding: 12px 14px;">
        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
          <div>
            <strong style="color: #15803d; font-size: 13px; display: block; margin-bottom: 2px;">
              🏭 印刷工場および地域の就労支援施設にて製造・個別包装中
            </strong>
            <div style="font-size: 11.5px; color: #166534; line-height: 1.4;">
              デザイン承認を受領し、自動EDI発注を行いました。発送が完了すると本画面にて【設置完了報告】が可能になります。
            </div>
          </div>
          <button class="btn btn-secondary btn-sm" style="font-size: 11px;" onclick="simulateShipmentReady()">
            🚚 発送通知を反映（テスト）
          </button>
        </div>
      </div>
    `;

    facilityName.textContent = (adminOrder?.facilityName && !adminOrder.facilityName.includes("あおぞらワークス")) ? adminOrder.facilityName : "テトテ那須野が原事業所";
    goodsBadge.style.background = "#e0f2fe";
    goodsBadge.style.color = "#0369a1";
    goodsBadge.innerHTML = "🏭 工場製造中 ➔ 就労施設へ納品手配中";
    goodsPkg.textContent = adminOrder?.goodsPkg || "公認限定グッズ (アクリルキーホルダー100個 / 和紙ご縁印100枚)";
    goodsStage.textContent = adminOrder?.goodsFacilityDate || "工場印刷中 ➔ 就労支援施設へ直送";
    goodsDate.textContent = adminOrder?.goodsShippingPlanDate || "約4営業日後 店舗発送予定";
    goodsTracking.textContent = adminOrder?.storeTrackingNo || "伝票番号手配中";
    return;
  }

  // 【STEP 07：パネル・グッズ納品中（発送完了 ➔ 店舗着荷・店頭設置待ち）】
  if (pipeItem && pipeItem.currentStep === 7 && !shop.deliveryInstalled) {
    const carrier = adminOrder?.panelCarrier || "ヤマト便";
    const trackingNo = adminOrder?.panelTrackingNo || "3892-1029-4401";

    panelBadge.className = "status-pill status-active";
    panelBadge.innerHTML = "📦 STEP 07: 発送済み・店頭設置待ち";
    panelShipping.innerHTML = `配送: ${escapeHtml(carrier)} [伝票: ${escapeHtml(trackingNo)}]`;
    panelActionArea.innerHTML = `
      <div style="background: #eff6ff; border: 1.5px solid #93c5fd; border-radius: 8px; padding: 12px 14px;">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
          <div>
            <strong style="color: #1e40af; font-size: 13px; display: block; margin-bottom: 2px;">
              📦 等身大パネル・限定グッズ一式が発送されました！
            </strong>
            <div style="font-size: 11.5px; color: #1e3a8a; line-height: 1.4;">
              伝票番号: <code style="background:#dbeafe; padding:1px 5px; border-radius:3px;">${escapeHtml(trackingNo)}</code><br>
              お荷物が店舗ロビー・フロントへ届きましたら、スタンドを組み立て設置完了ボタンを押してください。
            </div>
          </div>
          <button class="btn btn-primary btn-sm" style="background: #2563eb; font-weight: 800; font-size: 12.5px; padding: 8px 18px; border-radius: 6px; cursor: pointer; white-space: nowrap; box-shadow: 0 2px 6px rgba(37,99,235,0.3);" onclick="confirmPartnerDeliveryInstalled()">
            📦 パネル・グッズを受け取り、設置完了 ➔
          </button>
        </div>
      </div>
    `;

    facilityName.textContent = (adminOrder?.facilityName && !adminOrder.facilityName.includes("あおぞらワークス")) ? adminOrder.facilityName : "テトテ那須野が原事業所";
    goodsBadge.style.background = "#fef3c7";
    goodsBadge.style.color = "#92400e";
    goodsBadge.innerHTML = "🤝 就労施設での個別検品包装 完了";
    goodsPkg.textContent = adminOrder?.goodsPkg || "公認限定グッズ (アクリルキーホルダー100個 / 和紙ご縁印100枚)";
    goodsStage.textContent = "就労支援施設での封入検品完了 ➔ 店舗宛て発送完了";
    goodsDate.textContent = "本日〜明日 店舗着荷予定";
    goodsTracking.textContent = (adminOrder?.storeTrackingNo && !adminOrder.storeTrackingNo.includes("9910-4420-1123")) ? adminOrder.storeTrackingNo : "配達中";
    return;
  }

  // 【STEP 08以降：店頭設置完了・稼働中】
  if (shop.deliveryInstalled || (pipeItem && pipeItem.currentStep >= 8) || info.id === "C001") {
    panelBadge.className = "status-pill status-active";
    panelBadge.innerHTML = "✔ 承認・設置完了（稼働中）";
    panelShipping.innerHTML = adminOrder?.panelCarrier ? `配送: ${escapeHtml(adminOrder.panelCarrier)} [伝票: ${escapeHtml(adminOrder.panelTrackingNo)}]` : "配送: ヤマト便 [伝票: 3892-1029-4401]";
    panelActionArea.innerHTML = `
      <div style="font-size: 12px; color: #047857; background: #ecfdf5; padding: 8px 12px; border-radius: 4px; border: 1px solid #a7f3d0; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px;">
        <div style="display: flex; align-items: center; gap: 6px;">
          <span>✅</span> <span>店舗デザイン承認完了：店頭ロビーにて現在設置稼働中</span>
        </div>
        <button class="btn btn-secondary btn-sm" style="font-size: 10.5px; padding: 2px 8px;" onclick="switchTab('request')">
          動画依頼へ ➔
        </button>
      </div>
    `;

    facilityName.textContent = (adminOrder?.facilityName && !adminOrder.facilityName.includes("あおぞらワークス")) ? adminOrder.facilityName : "テトテ那須野が原事業所";
    goodsBadge.style.background = "#ecfdf5";
    goodsBadge.style.color = "#047857";
    goodsBadge.innerHTML = "✔ 納品完了（店頭稼働中）";
    goodsPkg.textContent = adminOrder?.goodsPkg || "公認限定グッズ (アクリルキーホルダー / 和紙ご縁印)";
    goodsStage.textContent = "就労支援施設での封入検品完了 ➔ 店舗ロビー・フロントへ納品完了";
    goodsDate.textContent = "納品完了（受取予約・現地引渡 稼働中）";
    goodsTracking.textContent = (adminOrder?.storeTrackingNo && !adminOrder.storeTrackingNo.includes("9910-4420-1123")) ? adminOrder.storeTrackingNo : "配達済";
    return;
  }

  // フォールバック（未承認）
  panelBadge.className = "status-pill status-pending";
  panelBadge.innerHTML = "⏳ デザインご確認待ち";
  panelShipping.innerHTML = "承認完了後に印刷所へ自動発注されます";
  panelActionArea.innerHTML = `
    <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; padding: 10px; display: flex; justify-content: space-between; align-items: center; gap: 10px;">
      <div style="font-size: 11px; color: #92400e; line-height: 1.4;">
        ※ 表示中の立ち絵＆ロゴ配置で等身大パネルを印刷します。問題なければ承認ボタンを押してください。
      </div>
      <button class="btn btn-primary btn-sm" style="white-space: nowrap; padding: 6px 14px; font-weight: 700;" onclick="approveCurrentPanelDesign()">
        ✨ デザインを承認する
      </button>
    </div>
  `;
  facilityName.textContent = "テトテ那須野が原事業所";
  goodsPkg.textContent = "公認限定グッズ (アクリルキーホルダー / 和紙ご縁印)";
  goodsBadge.style.background = "#f1f5f9";
  goodsBadge.style.color = "#64748b";
  goodsBadge.innerHTML = "⏸ パネル承認後に自動発注";
  goodsStage.textContent = "店舗様によるパネルデザイン承認後にグッズ製造が開始されます";
  goodsDate.textContent = "未定（承認後約6営業日）";
  goodsTracking.textContent = "-";
}

// パネルデザイン承認アクション（STEP 05 ➔ STEP 06）
function approveCurrentPanelDesign() {
  const shop = partnerStore.getCurrentShop();
  if (confirm(`【${shop.info.name}】の衣装デザインを最終決定し、パネル・グッズの印刷発注（STEP 06）へ進みますか？\n\n承認すると印刷所およびグッズ製造工場へ自動で発注が送信され、地域の就労支援施設へ個別包装・検品指示データが即座に連携されます。`)) {
    shop.panelApproved = true;

    // 1. パイプラインを STEP 06（パネル・グッズ印刷発注）へ前進
    try {
      const pipeRaw = localStorage.getItem('goen_girl_workflow_pipeline_v1');
      if (pipeRaw) {
        const pipelines = JSON.parse(pipeRaw);
        const targetPipe = pipelines.find(p => p.shopName === shop.info.name || (shop.info.name && p.shopName.includes(shop.info.name)) || p.id === shop.info.id);
        if (targetPipe) {
          targetPipe.currentStep = 6; // STEP 06
          targetPipe.designApprovedAt = new Date().toISOString();
          localStorage.setItem('goen_girl_workflow_pipeline_v1', JSON.stringify(pipelines));
        }
      }

      // 2. 作画依頼タスクを APPROVED に更新
      const taskRaw = localStorage.getItem('goen_costume_order_tasks');
      if (taskRaw) {
        const tasks = JSON.parse(taskRaw);
        const task = tasks.find(t => t.shopName === shop.info.name || (shop.info.name && t.shopName.includes(shop.info.name)));
        if (task) {
          task.status = 'APPROVED';
          task.approvedAt = new Date().toISOString();
          localStorage.setItem('goen_costume_order_tasks', JSON.stringify(tasks));
        }
      }

      // 3. サプライチェーン台帳（SUPPLY_CHAIN_STORAGE_KEY）へオーダー自動登録
      const scRaw = localStorage.getItem(SUPPLY_CHAIN_STORAGE_KEY);
      let scData = scRaw ? JSON.parse(scRaw) : { orders: [] };
      let ord = scData.orders ? scData.orders.find(o => o.shopName === shop.info.name || o.shopId === shop.info.id) : null;
      if (!ord) {
        if (!scData.orders) scData.orders = [];
        ord = {
          id: "ord_" + (shop.info.id ? shop.info.id.toLowerCase() : Date.now().toString(36)),
          shopId: shop.info.id || "C" + String(Date.now()).slice(-3),
          shopName: shop.info.name,
          pref: "栃木県",
          city: "那須塩原市",
          facilityName: "テトテ那須野が原事業所",
          panelDesignApproved: true,
          panelStatus: "印刷工場にて製造中",
          panelCarrier: "ヤマト便",
          panelTrackingNo: "3892-" + Math.floor(1000 + Math.random() * 9000) + "-4401",
          goodsStatus: "工場製造中（就労施設へ納品手配中）",
          goodsPkg: "公認限定グッズ (アクリルキーホルダー100個 / 和紙ご縁印100枚)",
          goodsFactoryDate: "本日 工場へ自動発注済",
          goodsFacilityDate: "2営業日後 施設納品予定",
          goodsShippingPlanDate: "4営業日後 店舗発送予定",
          storeTrackingNo: "配達手配中"
        };
        scData.orders.unshift(ord);
      } else {
        ord.panelDesignApproved = true;
        ord.panelStatus = "印刷工場にて製造中";
        ord.goodsStatus = "工場製造中（就労施設へ納品手配中）";
      }
      localStorage.setItem(SUPPLY_CHAIN_STORAGE_KEY, JSON.stringify(scData));

      // 4. 納品衣装があれば店舗情報のアイコン・衣装名を更新
      const deliveryKey = "goen_partner_costume_delivery_" + encodeURIComponent(shop.info.name);
      const dRaw = localStorage.getItem(deliveryKey);
      if (dRaw) {
        const delivered = JSON.parse(dRaw);
        if (delivered.imageUrl) shop.info.characterImg = delivered.imageUrl;
        if (delivered.title) shop.info.costume = delivered.title;
      }
    } catch (e) {
      console.error("承認同期エラー:", e);
    }

    partnerStore.save(partnerStore.data);
    renderDashboard();
    showToast("✅ デザインを最終決定しました！等身大パネル・グッズの製造を手配しました。（STEP 06へ進行）");
    alert(`🎉 【${shop.info.name}】様の衣装デザインを最終決定しました！
━━━━━━━━━━━━━━━━━━━━━━━━━━━━
【自動連携パイプライン】
1. 【STEP 06：パネル・グッズ印刷発注】へ自動前進しました
2. 印刷工場および地域の就労支援施設へ製造手配データを自動送信しました！`);
  }
}
window.approveCurrentPanelDesign = approveCurrentPanelDesign;

// 店舗側での荷物着荷・店頭設置完了報告（STEP 07 ➔ STEP 08）
function confirmPartnerDeliveryInstalled() {
  const shop = partnerStore.getCurrentShop();
  if (confirm(`【${shop.info.name}】様\n等身大パネル・公認限定グッズを店頭に設置完了したことを報告しますか？\n\n報告すると次の【STEP 08：自社URL登録・管理ページ案内】へ進み、自社PR動画や近隣紹介動画の制作依頼が可能になります。`)) {
    shop.deliveryInstalled = true;
    shop.panelApproved = true;

    // 1. パイプラインを STEP 08（管理ページ案内・自社URL登録）へ自動前進
    try {
      const pipeRaw = localStorage.getItem('goen_girl_workflow_pipeline_v1');
      if (pipeRaw) {
        const pipelines = JSON.parse(pipeRaw);
        const targetPipe = pipelines.find(p => p.shopName === shop.info.name || (shop.info.name && p.shopName.includes(shop.info.name)) || p.id === shop.info.id);
        if (targetPipe) {
          targetPipe.currentStep = 8; // STEP 08へ自動前進
          targetPipe.deliveryInstalledAt = new Date().toISOString();
          localStorage.setItem('goen_girl_workflow_pipeline_v1', JSON.stringify(pipelines));
        }
      }

      // 2. サプライチェーン台帳のステータスを「納品完了・稼働中」に確定
      const scRaw = localStorage.getItem(SUPPLY_CHAIN_STORAGE_KEY);
      if (scRaw) {
        const scData = JSON.parse(scRaw);
        if (scData.orders) {
          const ord = scData.orders.find(o => o.shopName === shop.info.name || o.shopId === shop.info.id);
          if (ord) {
            ord.panelStatus = "店舗納品完了（設置稼働中）";
            ord.goodsStatus = "納品完了（店頭稼働中）";
            ord.goodsShippingPlanDate = "店頭設置完了（稼働中）";
            localStorage.setItem(SUPPLY_CHAIN_STORAGE_KEY, JSON.stringify(scData));
          }
        }
      }
    } catch (e) {
      console.error("着荷設置同期エラー:", e);
    }

    partnerStore.save(partnerStore.data);
    renderDashboard();
    showToast("🎉 等身大パネル・グッズの店頭設置が完了しました！自社URLを登録しましょう。");
    alert(`🎉 店頭設置・納品完了のご報告ありがとうございます！
━━━━━━━━━━━━━━━━━━━━━━━━━━━━
【自動連携パイプライン】
・【STEP 08：自社URL登録】へ自動前進しました！
・続いて、自社ホームページ・Googleマップ・SNSのURLを登録し、
  今月のPR動画4本の自動制作を開始しましょう！`);

    // 自社URL登録タブ（自店の動画を依頼 ＆ 確認・納品）へ案内
    switchTab('request');
  }
}
window.confirmPartnerDeliveryInstalled = confirmPartnerDeliveryInstalled;

// 検証用：発送完了通知のシミュレーション
function simulateShipmentReady() {
  const shop = partnerStore.getCurrentShop();
  try {
    const pipeRaw = localStorage.getItem('goen_girl_workflow_pipeline_v1');
    if (pipeRaw) {
      const pipelines = JSON.parse(pipeRaw);
      const targetPipe = pipelines.find(p => p.shopName === shop.info.name || (shop.info.name && p.shopName.includes(shop.info.name)) || p.id === shop.info.id);
      if (targetPipe) {
        targetPipe.currentStep = 7; // STEP 07へ前進
        localStorage.setItem('goen_girl_workflow_pipeline_v1', JSON.stringify(pipelines));
      }
    }
  } catch (_) {}
  renderDashboard();
  showToast("🚚 荷物発送完了を反映しました（STEP 07: 納品待ち）");
}
window.simulateShipmentReady = simulateShipmentReady;



// 2. 納品動画リスト
const cloudDeliveries = new Map();

function getMergedDeliveriesForShop(shopId, shop) {
  const local = Array.isArray(shop?.deliveries) ? shop.deliveries : [];
  const remote = typeof cloudDeliveries !== "undefined" ? (cloudDeliveries.get(shopId) || []) : [];
  const deletedIds = new Set(remote.filter((item) => item && item.deleted && item.id).map((item) => item.id));
  const mergedMap = new Map();
  for (const item of [...remote, ...local]) {
    if (!item || item.deleted) continue;
    if (item.id && deletedIds.has(item.id)) continue;
    const key = item.id || `${item.deliveryDate || ""}_${item.title || ""}`;
    if (!mergedMap.has(key)) mergedMap.set(key, item);
  }
  return Array.from(mergedMap.values());
}
window.getMergedDeliveriesForShop = getMergedDeliveriesForShop;

function isDeliveryInMonth(item, monthStr) {
  if (!item || !monthStr) return false;
  const raw = String(item.month || item.deliveryDate || item.date || item.created_at || "").trim();
  if (!raw) return false;
  const normalized = raw.replace(/\//g, "-");
  return normalized.startsWith(monthStr);
}

function getPartnerMonthlyDeliverySummary(shopId, shop, videoProjects, monthStr) {
  const targetMonth = monthStr || (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  })();
  const projectsThisMonth = (Array.isArray(videoProjects) ? videoProjects : []).filter(
    (p) => p && p.month === targetMonth && p.status !== "空き枠"
  );
  const deliveriesThisMonth = getMergedDeliveriesForShop(shopId, shop).filter((d) => isDeliveryInMonth(d, targetMonth));

  if (projectsThisMonth.length > 0) {
    const selfCount = projectsThisMonth.filter((p) => p.type === "self").length;
    const spotCount = projectsThisMonth.filter((p) => p.type !== "self").length;
    return {
      monthStr: targetMonth,
      source: "projects",
      items: projectsThisMonth,
      selfCount,
      spotCount,
      totalCount: projectsThisMonth.length
    };
  }
  const selfCount = deliveriesThisMonth.filter((d) => d.type !== "neighbor" && d.type !== "spot").length;
  const spotCount = deliveriesThisMonth.filter((d) => d.type === "neighbor" || d.type === "spot").length;
  return {
    monthStr: targetMonth,
    source: "deliveries",
    items: deliveriesThisMonth,
    selfCount,
    spotCount,
    totalCount: deliveriesThisMonth.length
  };
}
window.getPartnerMonthlyDeliverySummary = getPartnerMonthlyDeliverySummary;

// 年間48本契約の納品済み・残り本数集計（48本からスタートし、納品ごとに減算）
const ANNUAL_CONTRACT_VIDEO_TOTAL = 48;
const INITIAL_DELIVERED_FLOOR_BY_SHOP = {
  C001: 8 // 那須ミッドシティホテル：10月・11月分 計8本納品済み（残40本）
};

function getPartnerAnnualDeliverySummary(shopId, shop, videoProjects) {
  const id = String(shopId || "C001").toUpperCase();
  const mergedDeliveries = getMergedDeliveriesForShop(shopId, shop);
  const completedProjects = (Array.isArray(videoProjects) ? videoProjects : []).filter(
    (p) => p && (p.status === "納品済み" || p.status === "final_delivered")
  );
  const observedDelivered = Math.max(mergedDeliveries.length, completedProjects.length);
  const floorDelivered = INITIAL_DELIVERED_FLOOR_BY_SHOP[id] || 0;
  const deliveredCount = Math.max(observedDelivered, floorDelivered);
  const remainingCount = Math.max(0, ANNUAL_CONTRACT_VIDEO_TOTAL - deliveredCount);
  return {
    annualTotal: ANNUAL_CONTRACT_VIDEO_TOTAL,
    deliveredCount,
    remainingCount
  };
}
window.getPartnerAnnualDeliverySummary = getPartnerAnnualDeliverySummary;
async function saveCloudProductionRequest(shopId, request) {
  const user = window.GoenFirebase?.auth?.currentUser;
  if (!user) throw new Error("運営または店舗担当者のログインが必要です。");
  const response = await fetch("/api/goen-map/admin/stores/" + encodeURIComponent(shopId) +
    "/production-requests/" + encodeURIComponent(request.id), {
    method: "PUT",
    headers: { Authorization: "Bearer " + await user.getIdToken(), "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || "運営への送信を確認できませんでした。");
  }
}

async function saveCloudProductionPhoto(shopId, requestId, { slot, file }) {
  const user = window.GoenFirebase?.auth?.currentUser;
  if (!user) throw Error("店舗担当者のログインが必要です。");
  const bitmap = await createImageBitmap(file);
  let jpeg;
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    jpeg = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", .75));
  } finally { bitmap.close(); }
  if (!jpeg || jpeg.size > 900000) throw Error("制作写真を自動調整できませんでした。");
  const response = await fetch("/api/goen-map/admin/stores/" + encodeURIComponent(shopId) +
    "/production-requests/" + encodeURIComponent(requestId) + "/photo/" + slot, {
    method:"PUT", headers:{Authorization:"Bearer "+await user.getIdToken(),"Content-Type":"image/jpeg"},body:jpeg,
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw Error(result.error || "制作写真を送信できませんでした。");
  }
}

async function syncSavedProductionRequests() {
  const shopId = partnerStore.currentShopId;
  const shop = partnerStore.getCurrentShop();
  const requests = shop?.requests || [];
  const firebaseUser = window.GoenFirebase?.auth?.currentUser || window.firebase?.auth().currentUser;
  const partnerToken = localStorage.getItem("goen_partner_auth_token_v1") || shop?.info?.token || "";
  for (const request of requests) {
    if (!request || request.cloudReceived || !/^REQ_[A-Za-z0-9_-]{4,80}$/.test(String(request.id || ""))) continue;
    try {
      if (firebaseUser && request.type === "self") {
        await saveCloudProductionRequest(shopId, request);
        request.cloudReceived = true;
      }
      if (partnerToken) {
        const res = await fetch("/.netlify/functions/partner-requests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...request,
            token: partnerToken,
            store_name: shop?.info?.name || "自店",
          }),
        });
        if (res.ok) request.cloudReceived = true;
      }
      if (request.cloudReceived) {
        partnerStore.save(partnerStore.data);
      }
    } catch (error) {
      console.warn("制作依頼の同期に失敗しました", error.message);
    }
  }
}

async function loadCloudDeliveries() {
  const shopId = partnerStore.currentShopId;
  const shop = partnerStore.getCurrentShop();
  const user = window.GoenFirebase?.auth?.currentUser;
  const partnerToken = localStorage.getItem("goen_partner_auth_token_v1") || shop?.info?.token || "";
  if (!user && !partnerToken) return;

  try {
    const mergedMap = new Map();

    // 1. Firebase Auth経由（運営ログイン・マップAPI）
    if (user) {
      try {
        let after = "";
        do {
          const response = await fetch("/api/goen-map/admin/stores/" + encodeURIComponent(shopId) +
            "/deliveries" + (after ? "?after=" + encodeURIComponent(after) : ""), {
            headers: { Authorization: "Bearer " + await user.getIdToken() }, cache: "no-store",
          });
          if (!response.ok) break;
          const data = await response.json();
          for (const row of data.rows || []) {
            if (row && row.id) mergedMap.set(row.id, row);
          }
          after = data.next;
        } while (after);
      } catch (_) {}
    }

    // 2. 設置店トークン経由（どのスマホ・PCからも10月分・11月分の全納品動画を取得）
    if (partnerToken) {
      try {
        const res = await fetch(
          `/.netlify/functions/partner-requests?type=deliveries&token=${encodeURIComponent(partnerToken)}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const data = await res.json();
          for (const row of data.deliveries || []) {
            if (row && row.id && !mergedMap.has(row.id)) {
              mergedMap.set(row.id, row);
            }
          }
        }
      } catch (_) {}
    }

    const rows = Array.from(mergedMap.values()).sort((a, b) =>
      String(b.deliveryDate || b.updated_at || "").localeCompare(String(a.deliveryDate || a.updated_at || ""))
    );
    cloudDeliveries.set(shopId, rows);
    if (shopId === partnerStore.currentShopId) {
      renderDeliveries();
      renderDashboard();
      if (typeof renderPartnerMonthlyVideoSection === "function") renderPartnerMonthlyVideoSection();
      if (typeof renderMonthlyQuotaMeter === "function") renderMonthlyQuotaMeter();
    }
  } catch (error) {
    console.warn("納品一覧の同期に失敗しました", error);
  }
}
window.GoenFirebase?.auth?.onAuthStateChanged(user => {
  cloudDeliveries.clear();
  renderDeliveries();
  loadCloudDeliveries();
  if (user) { syncSavedProductionRequests(); }
});
window.addEventListener("DOMContentLoaded", () => { loadCloudDeliveries(); });
window.addEventListener("focus", loadCloudDeliveries);

function renderDeliveries() {
  const container = document.getElementById("video-delivery-container");
  const pastContainer = document.getElementById("video-past-delivery-container");
  if (!container && !pastContainer) return;

  const shop = partnerStore.getCurrentShop();
  const local = shop.deliveries || [];
  const remote = cloudDeliveries.get(partnerStore.currentShopId) || [];
  const remoteIds = new Set(remote.map(item => item.id));
  const allList = [...local.filter(item => !remoteIds.has(item.id)), ...remote.filter(item => !item.deleted)]
    .sort((a, b) => String(b.deliveryDate || b.updated_at || "").localeCompare(String(a.deliveryDate || a.updated_at || "")));

  const targetMonth = getPartnerTargetVideoMonth(partnerStore.currentShopId, shop.info);
  const currentMonthStr = targetMonth.ym;
  const currentMonthList = allList.filter(item => isDeliveryInMonth(item, currentMonthStr));
  const pastList = allList.filter(item => !isDeliveryInMonth(item, currentMonthStr));

  if (container) {
    if (currentMonthList.length === 0) {
      container.innerHTML = "";
    } else {
      container.innerHTML = currentMonthList.map((item, idx) => {
    const isSelf = item.type === "self";
    const typeBadge = isSelf
      ? `<span class="delivery-type-badge self">🏢 自店体験動画 (第${idx+1}弾)</span>`
      : `<span class="delivery-type-badge neighbor">🤝 近隣紹介動画 (${escapeHtml(item.targetShop || "地域連携")})</span>`;

    // 紹介動画の場合はハッシュタグに紹介先店舗名を必ず含める
    let tags = item.hashtags || "";
    let introShopTag = "";
    if (!isSelf && item.targetShop) {
      introShopTag = '#' + item.targetShop.replace(/[\s・\(\)]+/g, '');
      if (!tags.includes(introShopTag)) {
        tags = introShopTag + ' ' + tags;
      }
    }

    const collabNotice = !isSelf && item.targetSns
      ? `<div class="delivery-collab-notice">
           <span>📱 共同投稿（Collabs）推奨タグ: <strong>${escapeHtml(item.targetSns)}</strong></span>
           <button class="btn-copy" onclick="copyText('${escapeHtml(item.targetSns)}', this)">コピー</button>
         </div>`
      : "";

    const postedClass = item.posted ? "btn-primary" : "btn-secondary";
    const postedText = item.posted ? "✔ 自社SNS投稿済み" : "○ 未投稿（投稿完了を報告）";

    return `
      <div class="delivery-card">
        <div class="delivery-header">
          ${typeBadge}
          <small style="color: var(--text-muted); font-size: 11px;">納品日: ${item.deliveryDate}</small>
        </div>

        <div class="delivery-body">
          <div class="delivery-video-col">
            <video class="delivery-video-player" controls preload="metadata" playsinline>
              <source src="${item.videoSrc}" type="video/mp4">
              動画再生に対応していません
            </video>
            <div class="delivery-video-actions">
              <a href="${item.videoSrc}" download class="btn btn-secondary btn-sm" style="width: 100%;">
                <span>⬇ 動画をDL</span>
              </a>
            </div>
          </div>

          <div class="delivery-info-col">
            <!-- タイトル -->
            <div class="delivery-field">
              <div class="delivery-field-header">
                <span class="delivery-field-label">📌 投稿タイトル</span>
                <button class="btn-copy" onclick="copyTextFromElement(this.parentElement.nextElementSibling, this)">📋 コピー</button>
              </div>
              <div class="delivery-field-text" style="font-weight: 700;">${escapeHtml(item.title)}</div>
            </div>

            <!-- キャプション・投稿文 -->
            <div class="delivery-field">
              <div class="delivery-field-header">
                <span class="delivery-field-label" style="display: flex; align-items: center; gap: 4px;">
                  <span>🤖</span><span>SNS AI ＆ 👥 人に選ばれるキャプション（投稿本文）</span>
                </span>
                <button class="btn-copy" onclick="copyTextFromElement(this.parentElement.nextElementSibling, this)">📋 コピー</button>
              </div>
              <div class="delivery-field-text">${escapeHtml(item.caption)}</div>
            </div>

            <!-- ハッシュタグ -->
            <div class="delivery-field">
              <div class="delivery-field-header">
                <span class="delivery-field-label" style="display: flex; align-items: center; gap: 4px;">
                  <span>🏷️</span><span>最適化ハッシュタグ一括</span>
                  ${introShopTag ? `<span style="font-size: 10px; color: #0284c7; background: #e0f2fe; padding: 1px 6px; border-radius: 4px; font-weight: 700;">${escapeHtml(introShopTag)} 収録済</span>` : ''}
                </span>
                <button class="btn-copy" onclick="copyTextFromElement(this.parentElement.nextElementSibling, this)">📋 コピー</button>
              </div>
              <div class="delivery-field-tags">${escapeHtml(tags)}</div>
            </div>

            ${collabNotice}
          </div>
        </div>

        <div class="delivery-footer">
          <span style="font-size: 11px; color: var(--text-muted);">
            ※ 動画を保存後、Instagramリール/YouTubeショート/TikTok/Xへ貼り付けて投稿してください。
          </span>
          <button class="btn ${postedClass} btn-sm" onclick="togglePosted('${item.id}')">
            ${postedText}
          </button>
        </div>
      </div>
    `;
      }).join("");
    }
  }

  // 過去の納品動画（先月以前・投稿とは別枠のアーカイブ）
  const monthLabelEl = document.getElementById("delivery-month-label");
  if (monthLabelEl) {
    monthLabelEl.textContent = pastList.length > 0 ? `過去動画 ${pastList.length}本` : "過去動画なし";
  }
  if (pastContainer) {
    if (pastList.length === 0) {
      pastContainer.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 32px; background: #f8fafc; border-radius: 10px; border: 1px dashed #cbd5e1;">
          <div style="font-size: 28px; margin-bottom: 6px;">📁</div>
          <p style="margin: 0; font-size: 13px; color: #64748b;">先月以前の過去動画はまだありません。</p>
        </div>
      `;
    } else {
      pastContainer.innerHTML = pastList.map((item) => {
        const isSelf = item.type === "self";
        const monthTag = String(item.deliveryDate || "").slice(0, 7).replace("-", "年") + (String(item.deliveryDate || "").length >= 7 ? "月分" : "過去分");
        const typeBadge = isSelf
          ? `<span class="delivery-type-badge self">🏢 自店PR</span>`
          : `<span class="delivery-type-badge neighbor">🤝 近隣紹介 (${escapeHtml(item.targetShop || "地域連携")})</span>`;
        return `
          <div class="delivery-card" style="background: #f8fafc; border: 1px solid #cbd5e1;">
            <div class="delivery-header" style="background: #f1f5f9;">
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <span style="font-size: 11px; font-weight: 800; background: #334155; color: #fff; padding: 2px 8px; border-radius: 4px;">${escapeHtml(monthTag)}</span>
                ${typeBadge}
              </div>
              <small style="color: #64748b; font-size: 11px;">納品日: ${escapeHtml(item.deliveryDate || "-")}</small>
            </div>
            <div style="padding: 14px; display: flex; flex-direction: column; gap: 10px;">
              <div style="font-weight: 800; font-size: 14px; color: #0f172a;">${escapeHtml(item.title || "納品ショート動画")}</div>
              <video class="delivery-video-player" controls preload="metadata" playsinline style="max-height: 360px; width: 100%; border-radius: 8px; background: #000;">
                <source src="${item.videoSrc}" type="video/mp4">
                動画再生に対応していません
              </video>
              <a href="${item.videoSrc}" download class="btn btn-secondary btn-sm" style="width: 100%; text-align: center;">
                <span>⬇ 過去動画をダウンロード</span>
              </a>
            </div>
          </div>
        `;
      }).join("");
    }
  }
}

// 紹介先（近隣店舗）詳細モーダル表示
function openPartnerNeighborDetailModal(neighborIdOrName) {
  const shop = partnerStore.getCurrentShop();
  const list = shop.neighbors || [];
  const n = list.find(item => item.id === neighborIdOrName || item.name === neighborIdOrName);
  if (!n) {
    alert("該当の紹介先情報が見つかりませんでした。");
    return;
  }

  const existing = document.getElementById("partner-neighbor-detail-modal");
  if (existing) existing.remove();

  const modalHtml = `
    <div id="partner-neighbor-detail-modal" class="modal-backdrop" style="position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(0,0,0,0.5); z-index:9999; display:flex; align-items:center; justify-content:center;" onclick="if(event.target === this) this.remove();">
      <div class="modal-dialog" style="background:#fff; border-radius:12px; width:90%; max-width:580px; max-height:85vh; overflow-y:auto; padding:24px; box-shadow:0 8px 30px rgba(0,0,0,0.25);">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:16px; border-bottom:1px solid #e2e8f0; padding-bottom:12px;">
          <div>
            <span style="font-size:11px; background:#e0f2fe; color:#0369a1; padding:2px 8px; border-radius:4px; font-weight:700;">🤝 近隣・紹介先情報</span>
            <h3 style="margin:4px 0 0; font-size:18px; color:#0f172a;">${escapeHtml(n.name)}</h3>
          </div>
          <button onclick="document.getElementById('partner-neighbor-detail-modal').remove()" style="background:none; border:none; font-size:20px; cursor:pointer; color:#64748b;">✕</button>
        </div>

        <div style="display:flex; flex-direction:column; gap:14px; font-size:13px; line-height:1.6;">
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px 14px;">
            <div style="font-weight:700; color:#334155; margin-bottom:6px;">📍 施設・立地情報</div>
            <div><strong>業種:</strong> ${escapeHtml(n.category || "未分類")}</div>
            ${n.address ? `<div><strong>所在地:</strong> ${escapeHtml(n.address)}</div>` : ""}
            <div style="margin-top:6px;">
              <strong>Googleマップ:</strong>
              ${n.googleMapUrl 
                ? `<a href="${escapeHtml(n.googleMapUrl)}" target="_blank" style="color:#0284c7; font-weight:700; margin-left:4px; text-decoration:none;">📍 Googleマップを開く ↗</a>` 
                : `<span style="color:#94a3b8; margin-left:4px;">未登録</span>`}
            </div>
            ${n.sns && n.sns !== "未設定" ? `
              <div style="margin-top:4px;">
                <strong>SNSアカウント:</strong>
                <span style="color:#e11d48; font-weight:600; margin-left:4px;">${escapeHtml(n.sns)}</span>
              </div>
            ` : ""}
          </div>

          <div style="background:#fff7ed; border:1px solid #fed7aa; border-radius:8px; padding:12px 14px;">
            <div style="font-weight:700; color:#9a3412; margin-bottom:4px;">💡 推薦・紹介理由</div>
            <p style="margin:0; color:#431407;">${escapeHtml(n.reason || "近隣連携スポットとしての魅力PR")}</p>
          </div>

          <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:12px 14px;">
            <div style="font-weight:700; color:#166534; margin-bottom:4px;">🎬 動画制作＆連携状況</div>
            <div><strong>許諾状況:</strong> <span style="color:#059669; font-weight:700;">${escapeHtml(n.permission || "動画制作・掲載 許諾済み")}</span></div>
            <div><strong>動画制作:</strong> ${escapeHtml(n.videoStatus || "紹介動画 自動生成待機")}</div>
            <div><strong>SNS共同投稿:</strong> ${escapeHtml(n.collabStatus || "連携準備中")}</div>
          </div>
        </div>

        <div style="margin-top:20px; display:flex; justify-content:flex-end;">
          <button class="btn btn-secondary" onclick="document.getElementById('partner-neighbor-detail-modal').remove()" style="padding:8px 20px; font-weight:600;">閉じる</button>
        </div>
      </div>
    </div>
  `;
  document.body.insertAdjacentHTML("beforeend", modalHtml);
}
window.openPartnerNeighborDetailModal = openPartnerNeighborDetailModal;


function togglePosted(delivId) {
  const shop = partnerStore.getCurrentShop();
  const deliv = (shop.deliveries || []).find(d => d.id === delivId);
  if (deliv) {
    deliv.posted = !deliv.posted;
    partnerStore.save(partnerStore.data);
    renderDeliveries();
    showToast(deliv.posted ? "投稿済みに更新しました！" : "未投稿に戻しました");
  }
}

// 3. 近隣紹介管理テーブル
function renderNeighbors() {
  const tbody = document.getElementById("table-neighbor-body");
  if (!tbody) return;

  const shop = partnerStore.getCurrentShop();
  const list = shop.neighbors || [];

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" style="text-align: center; padding: 32px; color: var(--text-muted);">
          紹介先がまだ登録されていません。「＋ 新しい紹介先を追加」から登録してください。
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = list.map(n => {
    let permClass = "done";
    if (n.permission && n.permission.includes("確認待ち")) permClass = "progress";
    if (n.permission && n.permission.includes("これから")) permClass = "wait";

    const thumbHtml = n.photoUrl
      ? `<img src="${escapeHtml(n.photoUrl)}" alt="${escapeHtml(n.name)}" class="table-shop-thumb">`
      : `<div class="table-shop-thumb" style="display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:20px;">🏢</div>`;

    const mapLinkHtml = n.googleMapUrl
      ? `<a href="${escapeHtml(n.googleMapUrl)}" target="_blank" style="color:#0284c7; font-size:11px; text-decoration:none; display:inline-flex; align-items:center; gap:2px; margin-top:2px;">📍 Googleマップ ↗</a>`
      : "";

    return `
      <tr>
        <td>
          <div class="table-thumb-cell">
            ${thumbHtml}
            <div>
              <strong style="font-size: 13px; color: #1e293b;">${escapeHtml(n.name)}</strong>
              ${mapLinkHtml}
              ${n.sns && n.sns !== "未設定" ? `<div style="color: var(--accent); font-size: 11px;">${escapeHtml(n.sns)}</div>` : ""}
            </div>
          </div>
        </td>
        <td>
          <div style="font-weight: 600; font-size: 12px;">${escapeHtml(n.category)}</div>
          <small style="color: var(--text-muted); display: block; max-width: 240px;">${escapeHtml(n.reason)}</small>
        </td>
        <td>
          <span class="table-status-pill ${permClass}">${escapeHtml(n.permission)}</span>
        </td>
        <td>
          ${n.photoType === "streetview"
            ? `<span style="font-size: 11px; background: #eff6ff; color: #1d4ed8; padding: 2px 6px; border-radius: 4px; font-weight: 700;">🗺️ ストリートビュー</span>`
            : n.photoType === "map_art"
            ? `<span style="font-size: 11px; background: #fdf4ff; color: #86198f; padding: 2px 6px; border-radius: 4px; font-weight: 700;">🎨 マップ演出</span>`
            : n.photoType === "custom"
            ? `<span style="font-size: 11px; background: #fefce8; color: #854d0e; padding: 2px 6px; border-radius: 4px; font-weight: 700;">📷 撮影写真</span>`
            : `<span style="font-size: 11px; background: #f0fdf4; color: #166534; padding: 2px 6px; border-radius: 4px; font-weight: 700;">📷 外観1枚</span>`
          }
        </td>
        <td>
          <span style="font-weight: 600; color: #0284c7; font-size: 12px;">${escapeHtml(n.videoStatus || "外観特化動画")}</span>
        </td>
        <td>
          <small style="color: var(--text-muted);">${escapeHtml(n.collabStatus)}</small>
        </td>
        <td>
          <button class="btn btn-secondary btn-sm" onclick="openPartnerNeighborDetailModal('${escapeHtml(n.id || n.name)}')">詳細</button>
        </td>
      </tr>
    `;
  }).join("");
}

// 4. お問い合わせ履歴
function renderInquiries() {
  const container = document.getElementById("inquiry-history-container");
  if (!container) return;

  const shop = partnerStore.getCurrentShop();
  const list = shop.inquiries || [];

  if (list.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 40px; color: var(--text-muted); background: #f8fafc; border-radius: 8px;">
        <div style="font-size: 32px; margin-bottom: 6px;">💬</div>
        お問い合わせ履歴はありません。左のフォームからお気軽にご相談ください。
      </div>
    `;
    return;
  }

  container.innerHTML = list.map(inq => {
    const isDone = inq.status === "回答済";
    const statusPill = isDone
      ? `<span class="table-status-pill done">✔ 回答済み</span>`
      : `<span class="table-status-pill progress">⏳ 対応中・受付中</span>`;

    const replyBox = inq.reply ? `
      <div class="inquiry-reply">
        <div class="inquiry-reply-author">🌸 運営事務局（菊地）からの回答:</div>
        <div>${escapeHtml(inq.reply)}</div>
      </div>
    ` : `
      <div style="font-size: 11px; color: var(--text-muted); margin-top: 6px;">
        ※ 担当者が内容を確認しております。しばらくお待ちください。
      </div>
    `;

    return `
      <div class="inquiry-item">
        <div class="inquiry-header">
          <span class="inquiry-cat-badge">${escapeHtml(inq.category)}</span>
          <div style="display: flex; align-items: center; gap: 8px;">
            ${statusPill}
            <span class="inquiry-date">${inq.date}</span>
          </div>
        </div>
        <h4 class="inquiry-title">${escapeHtml(inq.subject)}</h4>
        <div class="inquiry-content">${escapeHtml(inq.message)}</div>
        ${replyBox}
      </div>
    `;
  }).join("");
}

// 5. グッズ現地受取予約管理
function renderReservations() {
  const tbody = document.getElementById("table-reservation-body");
  if (!tbody) return;

  const shop = partnerStore.getCurrentShop();
  const list = shop.reservations || [];

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" style="text-align: center; padding: 32px; color: var(--text-muted);">
          現在、現地受取予約の受付データはありません。
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = list.map(r => {
    const isDone = r.status.includes("引渡済");
    const statusHtml = isDone
      ? `<span class="table-status-pill done">✔ 引渡済（会計完了）</span>`
      : `<span class="table-status-pill wait">● 予約中（ご来店待ち）</span>`;

    const btnHtml = isDone
      ? `<button class="btn btn-secondary btn-sm" disabled style="opacity:0.6;">完了</button>`
      : `<button class="btn btn-primary btn-sm" onclick="completeReservation('${r.id}')">引渡完了にする</button>`;

    return `
      <tr>
        <td><strong>${r.id}</strong></td>
        <td><strong>${escapeHtml(r.customerName)}</strong></td>
        <td>${escapeHtml(r.item)}</td>
        <td>${r.date}</td>
        <td><strong>¥${(r.price || 0).toLocaleString()}</strong> <small style="color:var(--text-muted);">(税込)</small></td>
        <td>${statusHtml}</td>
        <td>${btnHtml}</td>
      </tr>
    `;
  }).join("");
}

function completeReservation(resId) {
  const shop = partnerStore.getCurrentShop();
  const r = (shop.reservations || []).find(item => item.id === resId);
  if (r) {
    if (confirm(`【現地引渡完了の確認】\n${r.customerName} 様に商品をお渡しし、¥${(r.price || 0).toLocaleString()} のお会計が完了しましたか？`)) {
      r.status = "引渡済（会計完了）";
      partnerStore.save(partnerStore.data);
      renderReservations();
      renderDashboard();
      showToast("グッズ引渡完了を記録しました！");
    }
  }
}

// ==========================================================================
// Googleプレイス検索連動＆外観特化紹介先追加ロジック
// ==========================================================================
// ==========================================================================
// Googleプレイス検索連動＆外観特化紹介先追加ロジック
// ==========================================================================
const DEFAULT_STREETVIEW_IMG = "https://images.unsplash.com/photo-1577495508048-b635879837f1?auto=format&fit=crop&w=400&q=80";
const DEFAULT_MAP_ART_IMG = "https://images.unsplash.com/photo-1524661135-423995f22d0b?auto=format&fit=crop&w=400&q=80";

const GOOGLE_PLACES_MOCK_DATABASE = [
  {
    name: "手打ち蕎麦処 柏屋",
    category: "飲食店（十割蕎麦・和食）",
    address: "栃木県那須塩原市大原間西1-12-8（那須塩原駅東口 車5分）",
    hours: "11:00〜15:00 / 木曜定休",
    photoUrl: "https://images.unsplash.com/photo-1617196034796-73dfa7b1fd56?auto=format&fit=crop&w=400&q=80",
    photoType: "exterior",
    googleMapUrl: "https://maps.google.com/?q=手打ち蕎麦処+柏屋+那須塩原",
    sns: "@kashiwaya_soba",
    defaultReason: "当ホテルから車で約5分！石臼挽きの絶品十割蕎麦が味わえる地元民憩いの名店です。"
  },
  {
    name: "那須高原パン工房 ベルフルール",
    category: "ベーカリー・カフェ",
    address: "栃木県那須郡那須町湯本494-15",
    hours: "9:00〜17:00 / 年中無休",
    photoUrl: "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=400&q=80",
    photoType: "exterior",
    googleMapUrl: "https://maps.google.com/?q=那須高原パン工房+ベルフルール",
    sns: "@belles_fleurs_nasu",
    defaultReason: "完熟とちおとめを使ったプレミアムブレッドが大人気！旅のお土産におすすめです。"
  },
  {
    name: "手打うどん 蔵人 (KURODO)",
    category: "飲食店（讃岐手打うどん・天ぷら）",
    address: "栃木県那須塩原市末広町64-1",
    hours: "11:30〜14:30 / 火水定休",
    photoUrl: DEFAULT_STREETVIEW_IMG,
    photoType: "streetview",
    googleMapUrl: "https://maps.google.com/?q=手打うどん+蔵人+那須塩原",
    sns: "",
    defaultReason: "【写真なし店舗】Googleストリートビューから公道外観を自動照合！コシの強い手打ちうどんが評判の隠れ家店です。"
  },
  {
    name: "隠れ家ギャラリー 那須の森",
    category: "美術工芸・カフェ",
    address: "栃木県那須郡那須町高久丙（林道奥）",
    hours: "10:00〜17:00 / 不定休",
    photoUrl: DEFAULT_MAP_ART_IMG,
    photoType: "map_art",
    googleMapUrl: "https://maps.google.com/?q=那須の森+ギャラリー",
    sns: "@nasu_forest_art",
    defaultReason: "【路地裏・外観写真なし】ご縁ガール公式マップアニメーション演出で紹介！静寂な森に佇む隠れ家スポットです。"
  },
  {
    name: "黒磯ブロートハイム",
    category: "ドイツパン・デリ",
    address: "栃木県那須塩原市本町5-2（黒磯駅徒歩4分）",
    hours: "10:00〜18:00 / 月火定休",
    photoUrl: "https://images.unsplash.com/photo-1586985289688-ca3cf47d3e6e?auto=format&fit=crop&w=400&q=80",
    photoType: "exterior",
    googleMapUrl: "https://maps.google.com/?q=黒磯ブロートハイム",
    sns: "@kuroiso_brotheim",
    defaultReason: "本格的なライ麦パンと自家製ソーセージサンド！黒磯の街歩きのお供にぴったり。"
  },
  {
    name: "那須のお米パン 穂香 (HONOKA)",
    category: "ベーカリー（グルテンフリー米粉パン）",
    address: "栃木県那須塩原市高林321",
    hours: "10:00〜16:00 / 水木定休",
    photoUrl: "https://images.unsplash.com/photo-1568252542512-9fe8fe9c87bb?auto=format&fit=crop&w=400&q=80",
    photoType: "exterior",
    googleMapUrl: "https://maps.google.com/?q=那須のお米パン+穂香",
    sns: "@nasu_honoka",
    defaultReason: "地元那須産コシヒカリ100%のもちもち米粉パン！朝食や軽食に喜ばれています。"
  },
  {
    name: "那須ラスクテラス (NASU RUSK TERRACE)",
    category: "スイーツ・カフェ・お土産",
    address: "栃木県那須郡那須町高久乙594-423",
    hours: "10:00〜18:00 / 年中無休",
    photoUrl: "https://images.unsplash.com/photo-1558961363-fa8fdf82db35?auto=format&fit=crop&w=400&q=80",
    photoType: "exterior",
    googleMapUrl: "https://maps.google.com/?q=NASU+RUSK+TERRACE",
    sns: "@nasu_rusk_terrace",
    defaultReason: "イタリアンソフトクリームと焼き立てラスクが食べ放題！観光のお立ち寄りスポットに大人気。"
  },
  {
    name: "大田原とうがらしの郷 吉岡食品",
    category: "ご当地特産品・直売処",
    address: "栃木県大田原市町島182",
    hours: "9:00〜17:00 / 土日祝休",
    photoUrl: "https://images.unsplash.com/photo-1596040033229-a9821ebd058d?auto=format&fit=crop&w=400&q=80",
    photoType: "exterior",
    googleMapUrl: "https://maps.google.com/?q=吉岡食品+大田原",
    sns: "@ohtawara_togarashi",
    defaultReason: "日本一の辛さと旨味を誇る大田原名物「栃木三鷹とうがらし」の老舗直売所です。"
  },
  {
    name: "茶臼岳 峠の茶屋",
    category: "絶景観光地・甘味処",
    address: "栃木県那須郡那須町湯本（茶臼岳登山口）",
    hours: "8:00〜16:00 / 冬期休業",
    photoUrl: "https://images.unsplash.com/photo-1503899036084-c55cdd92da26?auto=format&fit=crop&w=400&q=80",
    photoType: "exterior",
    googleMapUrl: "https://maps.google.com/?q=茶臼岳+峠の茶屋",
    sns: "",
    defaultReason: "那須連山を一望できる絶景の茶屋！名物のお団子と湧き水コーヒーが登山・ドライブ客に大人気。"
  }
];

function initPlacesAutocomplete() {
  const searchInput = document.getElementById("neighbor-search-input");
  const suggestList = document.getElementById("places-suggest-list");
  const spinner = document.getElementById("places-suggest-spinner");
  if (!searchInput || !suggestList) return;

  let debounceTimer = null;

  searchInput.addEventListener("input", (e) => {
    const query = e.target.value.trim().toLowerCase();
    clearTimeout(debounceTimer);

    if (!query) {
      suggestList.style.display = "none";
      suggestList.innerHTML = "";
      return;
    }

    if (spinner) spinner.style.display = "block";

    debounceTimer = setTimeout(() => {
      if (spinner) spinner.style.display = "none";
      renderPlaceSuggestions(query);
    }, 200);
  });

  // 枠外クリックで閉じる
  document.addEventListener("click", (e) => {
    if (!searchInput.contains(e.target) && !suggestList.contains(e.target)) {
      suggestList.style.display = "none";
    }
  });
}

function renderPlaceSuggestions(query) {
  const suggestList = document.getElementById("places-suggest-list");
  if (!suggestList) return;

  // マスターから検索（店名・カテゴリ・住所）
  const matches = GOOGLE_PLACES_MOCK_DATABASE.filter(item => {
    return item.name.toLowerCase().includes(query) ||
           item.category.toLowerCase().includes(query) ||
           item.address.toLowerCase().includes(query);
  });

  let html = "";

  if (matches.length > 0) {
    html = matches.map((item, idx) => {
      let typeLabel = "📷 外観写真";
      if (item.photoType === "streetview") typeLabel = "🗺️ ストリートビュー照合";
      if (item.photoType === "map_art") typeLabel = "🎨 公式マップ演出";

      return `
        <div class="places-suggest-item" onclick="selectPlaceItemFromDb(${idx})">
          <img src="${escapeHtml(item.photoUrl)}" alt="${escapeHtml(item.name)}" class="places-suggest-thumb">
          <div class="places-suggest-info">
            <div class="places-suggest-name">${escapeHtml(item.name)}</div>
            <div class="places-suggest-meta">
              <span style="color:#0284c7; font-weight:700;">${typeLabel}</span>
              <span>・</span>
              <span>📍 ${escapeHtml(item.address)}</span>
            </div>
          </div>
        </div>
      `;
    }).join("");
  } else {
    // 候補にない自由入力でもGoogleプレイス互換として選択可能にする（写真なし時はストリートビュー自動適用）
    const fallbackObj = {
      name: document.getElementById("neighbor-search-input").value.trim(),
      category: "地域店舗・スポット",
      address: "周辺エリア（Googleマップ照合中）",
      hours: "Googleマップ公開情報に準拠",
      photoUrl: DEFAULT_STREETVIEW_IMG,
      photoType: "streetview",
      googleMapUrl: `https://maps.google.com/?q=${encodeURIComponent(document.getElementById("neighbor-search-input").value.trim())}`,
      sns: "",
      defaultReason: `当ホテルからアクセス良好！おすすめの地域人気スポット「${escapeHtml(document.getElementById("neighbor-search-input").value.trim())}」です。`
    };
    window._tempCustomPlace = fallbackObj;

    html = `
      <div class="places-suggest-item" onclick="selectPlaceCustom()">
        <div class="places-suggest-thumb" style="display:flex;align-items:center;justify-content:center;background:#e0f2fe;color:#0284c7;font-size:18px;">🗺️</div>
        <div class="places-suggest-info">
          <div class="places-suggest-name">「${escapeHtml(fallbackObj.name)}」をGoogleマップから検索・登録</div>
          <div class="places-suggest-meta">
            <span>✔ 写真未登録時はストリートビューまたは公式マップ背景を自動適用</span>
          </div>
        </div>
      </div>
    `;
  }

  suggestList.innerHTML = html;
  suggestList.style.display = "block";
}

function selectPlaceItemFromDb(index) {
  const item = GOOGLE_PLACES_MOCK_DATABASE[index];
  if (item) applySelectedPlace(item);
}

function selectPlaceCustom() {
  if (window._tempCustomPlace) {
    applySelectedPlace(window._tempCustomPlace);
  }
}

function applySelectedPlace(place) {
  // プレビューカードに反映
  document.getElementById("preview-place-name").textContent = place.name;
  document.getElementById("preview-place-category").textContent = place.category;
  document.getElementById("preview-place-address").textContent = "📍 " + place.address;
  document.getElementById("preview-place-hours").textContent = "⏰ " + place.hours;
  const placePhoto = document.getElementById("preview-place-photo");
  placePhoto.src = place.photoUrl;
  placePhoto.dataset.originalSrc = place.photoUrl;
  placePhoto.dataset.originalPhotoType = place.photoType || 'exterior';
  document.getElementById('btn-clear-custom-photo').style.display = 'none';
  const mapLink = document.getElementById("preview-place-maplink");
  if (mapLink) mapLink.href = place.googleMapUrl;

  // 写真バッジ・説明文の切り替え
  const badgeEl = document.getElementById("preview-photo-badge");
  const descEl = document.getElementById("preview-photo-desc");
  const sourceBadgeEl = document.getElementById("preview-source-badge");
  const pType = place.photoType || "exterior";

  if (pType === "streetview") {
    if (badgeEl) {
      badgeEl.textContent = "🗺️ ストリートビュー";
      badgeEl.style.background = "rgba(29, 78, 216, 0.85)";
    }
    if (descEl) descEl.textContent = "※ 外観写真未登録のため、Googleストリートビュー（公道写真）で動画生成します";
    if (sourceBadgeEl) {
      sourceBadgeEl.textContent = "✔ ストリートビュー自動照合";
      sourceBadgeEl.style.color = "#1d4ed8";
    }
  } else if (pType === "map_art") {
    if (badgeEl) {
      badgeEl.textContent = "🎨 公式マップ演出";
      badgeEl.style.background = "rgba(134, 25, 143, 0.85)";
    }
    if (descEl) descEl.textContent = "※ 路地裏・写真不要モデルのため、可愛いご当地マップアニメーション演出で動画生成します";
    if (sourceBadgeEl) {
      sourceBadgeEl.textContent = "✔ 公式マップ演出（写真不要）";
      sourceBadgeEl.style.color = "#86198f";
    }
  } else {
    if (badgeEl) {
      badgeEl.textContent = "📷 外観写真";
      badgeEl.style.background = "rgba(0, 0, 0, 0.72)";
    }
    if (descEl) descEl.textContent = "※ Googleマップ公式の外観写真をAI動画の背景として使用します";
    if (sourceBadgeEl) {
      sourceBadgeEl.textContent = "✔ Googleマップ公式データ";
      sourceBadgeEl.style.color = "#059669";
    }
  }

  // 隠しフィールドにセット
  document.getElementById("neighbor-name").value = place.name;
  document.getElementById("neighbor-category").value = place.category;
  document.getElementById("neighbor-address").value = place.address;
  document.getElementById("neighbor-photo-url").value = place.photoUrl;
  document.getElementById("neighbor-photo-type").value = pType;
  document.getElementById("neighbor-map-url").value = place.googleMapUrl;
  document.getElementById("neighbor-hours").value = place.hours;

  // SNSが設定されている場合は反映
  const snsInput = document.getElementById("neighbor-sns");
  if (snsInput && place.sns) snsInput.value = place.sns;

  // おすすめ理由が空の場合はデフォルトをセット
  const reasonInput = document.getElementById("neighbor-reason");
  if (reasonInput && (!reasonInput.value || reasonInput.value.length < 5)) {
    reasonInput.value = place.defaultReason || `当ホテルからアクセス便利なおすすめ店です。`;
  }

  // 検索入力欄を更新＆サジェスト非表示
  document.getElementById("neighbor-search-input").value = place.name;
  const suggestList = document.getElementById("places-suggest-list");
  if (suggestList) suggestList.style.display = "none";

  // プレビューカードを表示＆登録ボタン有効化
  document.getElementById("place-selected-card").style.display = "block";
  document.getElementById("btn-submit-neighbor").disabled = false;
}

function applyReasonPreset(presetText) {
  const textarea = document.getElementById("neighbor-reason");
  if (textarea) {
    textarea.value = presetText;
    textarea.focus();
  }
}

// モーダル操作
function openAddNeighborModal() {
  // フォームリセット
  const form = document.getElementById("form-add-neighbor");
  if (form) form.reset();

  const previewCard = document.getElementById("place-selected-card");
  if (previewCard) previewCard.style.display = "none";

  const suggestList = document.getElementById("places-suggest-list");
  if (suggestList) suggestList.style.display = "none";

  const submitBtn = document.getElementById("btn-submit-neighbor");
  if (submitBtn) submitBtn.disabled = true;

  const modal = document.getElementById("modal-add-neighbor");
  if (modal) modal.classList.add("open");

  // 検索窓にフォーカス
  setTimeout(() => {
    const searchInput = document.getElementById("neighbor-search-input");
    if (searchInput) searchInput.focus();
  }, 100);
}

function closeAddNeighborModal() {
  const modal = document.getElementById("modal-add-neighbor");
  if (modal) modal.classList.remove("open");
}

window.applyReasonPreset = applyReasonPreset;
window.selectPlaceItemFromDb = selectPlaceItemFromDb;
window.selectPlaceCustom = selectPlaceCustom;


// ==========================================================================
// クリップボードコピー
// ==========================================================================
function copyText(text, btnElement) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => {
      handleCopySuccess(btnElement);
    }).catch(() => {
      fallbackCopy(text, btnElement);
    });
  } else {
    fallbackCopy(text, btnElement);
  }
}

function copyTextFromElement(el, btnElement) {
  if (!el) return;
  const text = el.innerText || el.textContent;
  copyText(text.trim(), btnElement);
}

function fallbackCopy(text, btnElement) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  document.body.removeChild(textarea);
  handleCopySuccess(btnElement);
}

function handleCopySuccess(btnElement) {
  if (btnElement) {
    const originalText = btnElement.innerHTML;
    btnElement.classList.add("copied");
    btnElement.innerHTML = "✔ コピー完了";
    setTimeout(() => {
      btnElement.classList.remove("copied");
      btnElement.innerHTML = originalText;
    }, 2000);
  }
  showToast("クリップボードにコピーしました！");
}

function showToast(msg) {
  const toast = document.getElementById("toast-notice");
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    toast.classList.remove("show");
  }, 2500);
}

// ユーティリティ
function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
