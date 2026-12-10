/**
 * のんのん屋（および全設置店展開対応）専用Webアプリ
 * (store-app/app.js)
 *
 * - 入口①（店舗LINE・非会員OK）と入口②（ご縁マップ・縁musubi会員）で同一アプリを使用
 * - 共通会員番号（GOEN-XXXX-XXXX）および既存 /api/line-login/session による安全な会員認証
 * - 店舗独自スタンプカード と 縁musubi共通ポイント を完全分離管理
 * - FCM Webプッシュ通知（firebase-messaging-sw.js + トークン安全登録 + タップ時ディープリンク遷移）
 */
(function () {
  "use strict";

  const API_URL = "/api/store-app";
  const STORAGE_VISITOR_KEY = "goen_store_app_visitor_id_v1";
  const STORAGE_MEMBER_TOKEN_KEY = "goen_line_session_token_v1";
  const STORAGE_MEMBER_ID_KEY = "goen_line_member_id_v1";
  const STORAGE_PUSH_TOKEN_PREFIX = "goen_store_app_fcm_token_";

  const params = new URLSearchParams(location.search);
  const STORE_ID = String(params.get("store") || params.get("storeId") || "C007").trim().toUpperCase();

  const state = {
    store: null,
    pushConfig: { fcmEnabled: false, vapidPublicKey: "" },
    member: null,          // { memberId, authType } | null
    memberToken: "",
    stampState: { count: 0, totalEarned: 0, lastStampDay: "", history: [], rewardHistory: [] },
    usedDiscounts: {},
    commonPoints: { available: false, earnedPoints: 0, spentPoints: 0, balance: 0, history: [] },
    productFilter: "all",
    activeTab: "home",
    pushRegistered: false
  };

  const $ = (id) => document.getElementById(id);

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getOrCreateVisitorId() {
    let id = "";
    try {
      id = localStorage.getItem(STORAGE_VISITOR_KEY) || "";
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
        id = "vis_" + (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "") : String(Date.now()) + Math.random().toString(36).slice(2));
        localStorage.setItem(STORAGE_VISITOR_KEY, id);
      }
    } catch (_) {
      id = "vis_" + Date.now();
    }
    return id;
  }

  const VISITOR_ID = getOrCreateVisitorId();

  function showToast(msg, durationMs = 4200) {
    const el = $("app-toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      el.hidden = true;
    }, durationMs);
  }

  function openSheet(title, htmlContent) {
    $("sheet-title").textContent = title;
    $("sheet-body").innerHTML = htmlContent;
    $("sheet-backdrop").hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeSheet() {
    $("sheet-backdrop").hidden = true;
    document.body.style.overflow = "";
  }

  function authHeaders() {
    const h = { "Content-Type": "application/json" };
    if (state.memberToken) h.Authorization = "Bearer " + state.memberToken;
    return h;
  }

  // ======================== タブ切替 ========================
  function switchTab(tabName, focusTarget = "") {
    const allowed = ["home", "products", "benefits", "stamp", "info"];
    const next = allowed.includes(tabName) ? tabName : "home";
    state.activeTab = next;

    document.querySelectorAll(".view").forEach((v) => {
      v.classList.toggle("active", v.dataset.view === next);
    });
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === next);
    });

    window.scrollTo({ top: 0, behavior: "instant" });
    if (focusTarget === "points") {
      setTimeout(() => {
        $("section-common-points")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 80);
    }
  }

  // ======================== 縁musubi会員認証（既存方式準拠） ========================
  async function tryRestoreMemberSession() {
    // 1. URLパラメータに member_id=GOEN-XXXX-XXXX がある場合（ご縁マップ等からの遷移）
    const urlMemberId = (params.get("member_id") || "").trim().toUpperCase();
    const savedToken = localStorage.getItem(STORAGE_MEMBER_TOKEN_KEY) || "";
    const savedMemberId = localStorage.getItem(STORAGE_MEMBER_ID_KEY) || "";

    if (urlMemberId && /^GOEN-[0-9A-F]{4}-[0-9A-F]{4}$/.test(urlMemberId)) {
      await authenticateWithMemberId(urlMemberId, { silent: true });
      return;
    }

    if (savedToken) {
      state.memberToken = savedToken;
      if (savedMemberId) {
        state.member = { memberId: savedMemberId, authType: "line_session" };
      }
      return;
    }

    // 2. ご縁マップ経由（entry=goen_map）で既存Cookieセッションがあるか確認（自動生成はせず認証状態のみ確認）
    if (params.get("entry") === "goen_map" && savedMemberId) {
      await authenticateWithMemberId(savedMemberId, { silent: true });
    }
  }

  async function authenticateWithMemberId(memberIdRaw, { silent = false } = {}) {
    const clean = String(memberIdRaw || "").trim().toUpperCase();
    if (!/^GOEN-[0-9A-F]{4}-[0-9A-F]{4}$/.test(clean)) {
      if (!silent) alert("共通会員番号は「GOEN-XXXX-XXXX」の形式で入力してください。");
      return false;
    }
    try {
      const res = await fetch("/api/line-login/session?member_id=" + encodeURIComponent(clean), {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store"
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) {
        if (!silent) alert("会員認証に失敗しました。時間をおいて再度お試しください。");
        return false;
      }
      state.memberToken = data.token;
      state.member = { memberId: data.memberId || clean, authType: "line_session" };
      try {
        localStorage.setItem(STORAGE_MEMBER_TOKEN_KEY, data.token);
        localStorage.setItem(STORAGE_MEMBER_ID_KEY, state.member.memberId);
      } catch (_) {}
      await loadMemberState();
      renderAll();
      if (!silent) {
        closeSheet();
        showToast(`🌸 縁musubi会員（${state.member.memberId}）として認証しました！`);
      }
      return true;
    } catch (e) {
      if (!silent) alert("通信エラー：" + e.message);
      return false;
    }
  }

  function logoutMember() {
    state.memberToken = "";
    state.member = null;
    try {
      localStorage.removeItem(STORAGE_MEMBER_TOKEN_KEY);
      localStorage.removeItem(STORAGE_MEMBER_ID_KEY);
    } catch (_) {}
    loadMemberState().then(renderAll);
    closeSheet();
    showToast("会員認証を解除しました（通常のお客様としてご利用いただけます）");
  }

  function openMemberAuthSheet() {
    if (state.member) {
      openSheet("🌸 縁musubi会員 認証済み", `
        <div style="background:#f0fdf4;border:1.5px solid #86efac;border-radius:14px;padding:16px;margin-bottom:14px;">
          <div style="font-size:12px;font-weight:800;color:#166534;">共通会員番号（本人識別ID）</div>
          <div style="font-size:22px;font-weight:900;color:#14532d;margin-top:4px;">${esc(state.member.memberId)}</div>
          <div style="font-size:12.5px;color:#374151;margin-top:6px;">
            縁musubi会員限定割引券および共通ポイント（現在 <strong>${state.commonPoints.balance.toLocaleString()} P</strong>）をご利用いただけます。
          </div>
        </div>
        <a href="/member/?member_id=${encodeURIComponent(state.member.memberId)}" class="btn-pink-lg" style="margin-bottom:10px;">
          🌸 縁musubi会員アプリを開く
        </a>
        <button type="button" id="btn-sheet-logout" class="btn-outline-lg">ログアウト（認証解除）</button>
      `);
      $("btn-sheet-logout").onclick = logoutMember;
      return;
    }

    openSheet("🌸 縁musubi会員 認証", `
      <p style="font-size:13.5px;color:#374151;margin-top:0;">
        縁musubiの<strong>共通会員番号（GOEN-XXXX-XXXX）</strong>を入力すると、会員限定割引券と共通ポイントをご利用いただけます。<br>
        <small style="color:#6b7280;">※非会員のお客様も、商品・入荷情報・のんのん屋独自特典・来店スタンプはそのままご利用いただけます。</small>
      </p>
      <label style="font-size:13px;font-weight:800;display:block;">共通会員番号（GOEN-XXXX-XXXX）</label>
      <input id="input-member-id" class="sheet-input" placeholder="例：GOEN-1A2B-3C4D" autocomplete="off">
      <button type="button" id="btn-do-member-auth" class="btn-pink-lg" style="margin-bottom:14px;">
        ✅ 会員番号で認証する
      </button>
      <div style="border-top:1px solid #e5e7eb;padding-top:14px;">
        <p style="font-size:12.5px;color:#4b5563;margin:0 0 8px;">まだ縁musubi会員でない方・会員番号を確認したい方：</p>
        <a href="/api/line-login/start" class="btn-outline-lg">🌸 縁musubi会員登録・LINEログインへ</a>
      </div>
    `);
    $("btn-do-member-auth").onclick = async () => {
      const val = $("input-member-id").value;
      await authenticateWithMemberId(val);
    };
  }

  // ======================== APIデータ取得 ========================
  async function loadBootstrap() {
    const res = await fetch(`${API_URL}?action=bootstrap&storeId=${encodeURIComponent(STORE_ID)}`, { cache: "no-store" });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || "店舗情報を取得できませんでした");
    state.store = data.store;
    state.pushConfig = data.pushConfig || { fcmEnabled: false, vapidPublicKey: "" };
  }

  async function loadMemberState() {
    const headers = state.memberToken ? { Authorization: "Bearer " + state.memberToken } : {};
    const res = await fetch(
      `${API_URL}?action=member_state&storeId=${encodeURIComponent(STORE_ID)}&visitorId=${encodeURIComponent(VISITOR_ID)}`,
      { headers, cache: "no-store" }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) return;
    if (data.authenticated && data.member) {
      state.member = data.member;
    } else if (state.memberToken && !data.authenticated) {
      state.member = null;
      state.memberToken = "";
    }
    state.stampState = data.stampState || state.stampState;
    state.usedDiscounts = data.usedDiscounts || {};
    state.commonPoints = data.commonPoints || state.commonPoints;
  }

  // ======================== Webプッシュ通知（FCM） ========================
  function isIosDevice() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent);
  }

  function isStandalonePwa() {
    return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  }

  function updatePushBannerUi() {
    const banner = $("push-banner");
    const titleEl = $("push-title");
    const statusEl = $("push-status-text");
    const enableBtn = $("btn-push-enable");
    const disableBtn = $("btn-push-disable");
    const iosGuide = $("push-ios-guide");

    const savedToken = localStorage.getItem(STORAGE_PUSH_TOKEN_PREFIX + STORE_ID) || "";
    const permission = typeof Notification !== "undefined" ? Notification.permission : "unsupported";
    state.pushRegistered = Boolean(savedToken && permission === "granted");

    iosGuide.hidden = !(isIosDevice() && !isStandalonePwa());

    if (permission === "unsupported" || !("serviceWorker" in navigator)) {
      banner.classList.remove("enabled");
      titleEl.textContent = "新着・入荷情報のお知らせ";
      statusEl.textContent = isIosDevice()
        ? "iPhoneでは下の案内どおり「ホーム画面に追加」してから開くとプッシュ通知を受け取れます。"
        : "お使いのブラウザはWebプッシュ通知に対応していません（アプリ自体はそのままご利用いただけます）。";
      enableBtn.hidden = true;
      disableBtn.hidden = true;
      return;
    }

    if (permission === "denied") {
      banner.classList.remove("enabled");
      titleEl.textContent = "通知がブロックされています";
      statusEl.textContent = "通知を許可しない状態でもアプリはご利用いただけます。受け取る場合はスマホのブラウザ設定から通知を許可してください。";
      enableBtn.hidden = false;
      enableBtn.disabled = true;
      enableBtn.textContent = "🔕 ブラウザ設定で通知オフ中";
      disableBtn.hidden = true;
      return;
    }

    if (state.pushRegistered) {
      banner.classList.add("enabled");
      titleEl.textContent = "✅ 新着・入荷の通知を受け取り中";
      statusEl.textContent = `${state.store?.name || "のんのん屋"}から新商品・入荷情報が届くとスマホへお知らせします。`;
      enableBtn.hidden = true;
      disableBtn.hidden = false;
      return;
    }

    banner.classList.remove("enabled");
    titleEl.textContent = "新着・入荷情報をスマホにお届け";
    statusEl.textContent = "完熟いちご・焼き芋などの入荷お知らせを、通知でいち早く受け取れますので、下記をクリック（いつでも解除可能）。";
    enableBtn.hidden = false;
    enableBtn.disabled = false;
    enableBtn.textContent = "🔔 新着情報を受け取る";
    disableBtn.hidden = true;
  }

  async function enableWebPush() {
    if (typeof Notification === "undefined" || !("serviceWorker" in navigator)) {
      showToast("⚠️ このブラウザではプッシュ通知に対応していません");
      return;
    }
    if (isIosDevice() && !isStandalonePwa()) {
      showToast("📱 iPhoneでは先に「ホーム画面に追加」してから通知をONにしてください", 5500);
      return;
    }

    const btn = $("btn-push-enable");
    btn.disabled = true;
    btn.textContent = "⏳ 通知を登録しています…";

    try {
      // 1. 必ずユーザーの明示クリック後に通知許可を取得
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        updatePushBannerUi();
        showToast("通知はオフのままにしました（アプリはそのままご利用いただけます）");
        return;
      }

      // 2. Service Worker を登録
      const swReg = await navigator.serviceWorker.register("/firebase-messaging-sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;

      // 3. VAPID公開鍵が設定されている場合は FCM トークンを取得してサーバーへ登録
      if (!state.pushConfig.fcmEnabled || !state.pushConfig.vapidPublicKey) {
        updatePushBannerUi();
        showToast("✅ ブラウザの通知許可は完了しました（サーバー側のFCM VAPID鍵設定後に自動配信が有効になります）", 6000);
        return;
      }

      if (window.GoenFirebase && !window.GoenFirebase.isInitialized) {
        window.GoenFirebase.init();
      }
      const messaging = window.firebase.messaging();
      const fcmToken = await messaging.getToken({
        vapidKey: state.pushConfig.vapidPublicKey,
        serviceWorkerRegistration: swReg
      });

      if (!fcmToken) {
        throw new Error("通知トークンを取得できませんでした");
      }

      const res = await fetch(API_URL, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          action: "register_push_token",
          storeId: STORE_ID,
          token: fcmToken,
          visitorId: VISITOR_ID,
          platform: isIosDevice() ? "ios_pwa" : (/android/i.test(navigator.userAgent) ? "android_web" : "desktop_web")
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "通知トークンの登録に失敗しました");

      localStorage.setItem(STORAGE_PUSH_TOKEN_PREFIX + STORE_ID, fcmToken);
      attachForegroundPushListener();
      updatePushBannerUi();
      showToast("🔔 新着情報のプッシュ通知をONにしました！");
    } catch (e) {
      updatePushBannerUi();
      showToast("⚠️ 通知登録エラー：" + (e.message || e));
    }
  }

  async function disableWebPush() {
    const savedToken = localStorage.getItem(STORAGE_PUSH_TOKEN_PREFIX + STORE_ID) || "";
    try {
      if (savedToken) {
        await fetch(API_URL, {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({
            action: "unregister_push_token",
            storeId: STORE_ID,
            token: savedToken
          })
        });
      }
    } catch (_) {}
    localStorage.removeItem(STORAGE_PUSH_TOKEN_PREFIX + STORE_ID);
    updatePushBannerUi();
    showToast("🔕 通知の受け取りをオフにしました");
  }

  let fgListenerAttached = false;
  function attachForegroundPushListener() {
    if (fgListenerAttached) return;
    try {
      if (window.firebase && typeof window.firebase.messaging === "function") {
        if (window.GoenFirebase && !window.GoenFirebase.isInitialized) window.GoenFirebase.init();
        const messaging = window.firebase.messaging();
        messaging.onMessage((payload) => {
          const title = payload?.notification?.title || payload?.data?.title || state.store?.name || "お知らせ";
          const body = payload?.notification?.body || payload?.data?.body || "新着情報があります！";
          showToast(`🔔 ${title}：${body}`, 6500);
        });
        fgListenerAttached = true;
      }
    } catch (_) {}
  }

  // ======================== 画面描画 ========================
  function renderHeaderAndHome() {
    const s = state.store;
    if (!s) return;

    document.title = `${s.name} 公式Webアプリ | ${s.category}`;
    $("hdr-store-name").textContent = s.name;
    $("hdr-store-sub").textContent = `${s.storeInfo?.address?.replace(/^栃木県/, "").slice(0, 12) || ""}・${s.category}`;
    $("home-hero-img").src = s.heroImage;
    const charImg = $("home-character-img");
    if (charImg) {
      if (s.characterImage) {
        charImg.alt = `${s.name} キャラクター`;
        charImg.onerror = () => {
          charImg.hidden = true;
        };
        charImg.onload = () => {
          charImg.hidden = false;
        };
        if (charImg.getAttribute("src") !== s.characterImage) {
          charImg.src = s.characterImage;
        } else if (charImg.complete && charImg.naturalWidth > 0) {
          charImg.hidden = false;
        }
      } else {
        charImg.hidden = true;
      }
    }
    $("home-category-badge").textContent = s.category;
    $("home-store-title").textContent = s.name;
    $("home-store-tagline").textContent = s.tagline;

    const hdrBtn = $("btn-header-member");
    if (state.member) {
      hdrBtn.textContent = `🌸 ${state.member.memberId}`;
      hdrBtn.classList.add("verified");
    } else {
      hdrBtn.textContent = "👤 会員認証";
      hdrBtn.classList.remove("verified");
    }

    const goal = s.stampCard?.goal || 5;
    $("home-stamp-summary").textContent = `${state.stampState.count || 0} / ${goal}個`;
    $("home-point-summary").textContent = state.member
      ? `${state.commonPoints.balance.toLocaleString()} P`
      : "会員認証で確認";

    // ホーム：お知らせ（最新3件）
    const newsHtml = (s.announcements || []).slice(0, 3).map((n) => renderNewsCardHtml(n)).join("");
    $("home-news-list").innerHTML = newsHtml || `<p class="section-note">現在お知らせはありません。</p>`;

    // ホーム：おすすめ・新着商品（最大4件）
    const homeProds = (s.products || []).slice(0, 4);
    $("home-products-grid").innerHTML = homeProds.map((p) => renderProductCardHtml(p)).join("");

    // ホーム：特典・割引券ハイライト
    const perk0 = s.storePerks?.[0];
    const disc0 = s.memberDiscounts?.[0];
    const benefitsHtml = [
      perk0 ? `
        <div class="perk-card" data-go-tab="benefits" style="cursor:pointer;">
          <span class="pill-tag green">${esc(perk0.tag)}</span>
          <div style="font-size:15px;font-weight:900;margin-top:6px;">${esc(perk0.title)}</div>
          <div style="font-size:12.5px;color:#4b5563;margin-top:3px;">${esc(perk0.condition)}</div>
        </div>` : "",
      disc0 ? `
        <div class="discount-card" data-go-tab="benefits" style="cursor:pointer;">
          <span class="pill-tag pink">🌸 縁musubi会員限定</span>
          <div class="discount-amount">${esc(disc0.discountText)}</div>
          <div style="font-size:14px;font-weight:800;">${esc(disc0.title)}</div>
          <div style="font-size:11.5px;color:#6b7280;margin-top:4px;">${esc(disc0.condition)}</div>
        </div>` : ""
    ].join("");
    $("home-benefits-preview").innerHTML = benefitsHtml;

    // ホーム：動画（1本目）
    const vid0 = s.videos?.[0];
    $("home-video-preview").innerHTML = vid0 ? renderVideoCardHtml(vid0) : `<p class="section-note">動画準備中です。</p>`;

    // ホーム：店舗簡易情報
    $("home-store-info-card").innerHTML = renderStoreInfoHtml(s.storeInfo, true);
  }

  function renderNewsCardHtml(n) {
    return `
      <button type="button" class="news-card" data-open-news="${esc(n.id)}">
        <div class="news-meta">
          ${n.isNew ? `<span class="badge-new">NEW</span>` : ""}
          <span class="pill-tag amber">${esc(n.category)}</span>
          <span>${esc(n.date)}</span>
        </div>
        <div class="news-title">${esc(n.title)}</div>
        <div class="news-summary">${esc(n.summary)}</div>
      </button>
    `;
  }

  function renderProductCardHtml(p) {
    return `
      <button type="button" class="product-card" data-open-product="${esc(p.id)}">
        <div class="product-img-wrap">
          <img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy">
          ${p.badge ? `<span class="product-badge">${esc(p.badge)}</span>` : ""}
        </div>
        <div class="product-body">
          <div class="product-name">${esc(p.name)}</div>
          <div class="product-price">${esc(p.priceText || "")}</div>
          <div class="product-arrival">📦 ${esc(p.arrivalNote || p.seasonNote || "")}</div>
        </div>
      </button>
    `;
  }

  function renderProductsTab() {
    const s = state.store;
    if (!s) return;
    let items = s.products || [];
    if (state.productFilter === "new") items = items.filter((p) => p.isNew);
    if (state.productFilter === "recommended") items = items.filter((p) => p.isRecommended);
    $("products-list").innerHTML = items.length
      ? items.map((p) => renderProductCardHtml(p)).join("")
      : `<p class="section-note">該当する商品がありません。</p>`;
  }

  function renderBenefitsTab() {
    const s = state.store;
    if (!s) return;

    $("store-perks-list").innerHTML = (s.storePerks || []).map((pk) => `
      <div class="perk-card">
        <span class="pill-tag green">${esc(pk.tag)}</span>
        <div style="font-size:16px;font-weight:900;margin-top:6px;">${esc(pk.title)}</div>
        <p style="font-size:13.5px;color:#374151;margin:6px 0 4px;">${esc(pk.condition)}</p>
        <p style="font-size:12px;color:#6b7280;margin:0;">${esc(pk.note || "")}</p>
      </div>
    `).join("");

    // 縁musubi会員認証バナー
    const authBox = $("member-discounts-auth-box");
    if (!state.member) {
      authBox.innerHTML = `
        <div style="background:#fdf2f8;border:1.5px solid #f9a8d4;border-radius:14px;padding:14px;margin-bottom:12px;">
          <strong style="display:block;font-size:14.5px;color:#9d174d;margin-bottom:4px;">🔒 縁musubi会員様限定の機能です</strong>
          <p style="font-size:12.5px;color:#4b5563;margin:0 0 10px;">
            すでに会員の方は共通会員番号で認証、非会員の方は縁musubi会員登録を行うと割引券をご利用いただけます。
          </p>
          <button type="button" class="btn-pink-lg" data-open-member-auth="1">🌸 縁musubi会員認証・登録へ</button>
        </div>
      `;
    } else {
      authBox.innerHTML = `
        <div style="background:#f0fdf4;border:1.5px solid #86efac;border-radius:12px;padding:10px 13px;margin-bottom:12px;font-size:13px;font-weight:800;color:#166534;">
          ✅ 会員認証済み（${esc(state.member.memberId)}）｜店頭レジでスタッフへご提示ください
        </div>
      `;
    }

    $("member-discounts-list").innerHTML = (s.memberDiscounts || []).map((d) => {
      const usedRec = state.usedDiscounts[d.id];
      const isUsed = Boolean(usedRec);
      return `
        <div class="discount-card ${isUsed ? "used" : ""}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <span class="pill-tag pink">縁musubi会員限定</span>
            <span style="font-size:11.5px;color:#6b7280;">期限：${esc(d.expiresAt)}</span>
          </div>
          <div class="discount-amount">${esc(d.discountText)}</div>
          <div style="font-size:15.5px;font-weight:900;">${esc(d.title)}</div>
          <p style="font-size:13px;color:#374151;margin:6px 0;">${esc(d.condition)}</p>
          <p style="font-size:11.5px;color:#92400e;margin:0 0 12px;">${esc(d.restrictions)}</p>
          ${isUsed
            ? `<button type="button" class="btn-pink-lg" disabled>✔ 使用済み（${esc(usedRec.usedDay || "")}）</button>`
            : state.member
              ? `<button type="button" class="btn-pink-lg" data-redeem-discount="${esc(d.id)}">🎫 この割引券を使用する（レジ提示）</button>`
              : `<button type="button" class="btn-outline-lg" data-open-member-auth="1">🔒 会員認証して利用する</button>`
          }
        </div>
      `;
    }).join("");
  }

  function renderStampAndPointsTab() {
    const s = state.store;
    if (!s) return;
    const sc = s.stampCard || { title: "来店スタンプカード", goal: 5, rewardTitle: "", ruleNote: "" };
    const goal = Number(sc.goal || 5);
    const count = Number(state.stampState.count || 0);

    $("stamp-card-title").textContent = sc.title;
    $("stamp-current-num").textContent = String(count);
    $("stamp-goal-num").textContent = String(goal);
    $("stamp-reward-title").textContent = sc.rewardTitle;
    $("stamp-rule-note").textContent = sc.ruleNote;

    const slots = [];
    for (let i = 1; i <= goal; i++) {
      const filled = i <= count;
      slots.push(`
        <div class="stamp-slot ${filled ? "filled" : ""}">
          <span>${filled ? "💮" : i}</span>
          <small>${filled ? "済" : `${i}個目`}</small>
        </div>
      `);
    }
    $("stamp-grid").innerHTML = slots.join("");

    const exchangeBtn = $("btn-exchange-reward");
    exchangeBtn.hidden = count < goal;

    // 履歴
    const histRows = [
      ...(state.stampState.rewardHistory || []).map((r) => `
        <div class="history-row">
          <span>🎁 特典交換：${esc(r.rewardTitle)}</span>
          <strong>-${r.usedStamps}個（${esc(r.date)}）</strong>
        </div>
      `),
      ...(state.stampState.history || []).map((h) => `
        <div class="history-row">
          <span>💮 ${esc(h.note || "来店スタンプ")}</span>
          <strong style="color:#15803d;">+${h.delta}個（${esc(h.date)}）</strong>
        </div>
      `)
    ];
    $("stamp-history-list").innerHTML = histRows.length
      ? histRows.join("")
      : `<p class="section-note" style="margin:6px 0;">まだスタンプ履歴はありません。</p>`;

    // 縁musubi共通ポイント
    const cpBody = $("common-points-body");
    if (!state.member) {
      cpBody.innerHTML = `
        <div class="point-balance-card">
          <div style="font-size:13px;font-weight:800;color:#9d174d;">縁musubi会員様向けの共通ポイントです</div>
          <p style="font-size:12.5px;color:#4b5563;margin:8px 0 14px;">
            共通会員番号で認証すると、現在の保有ポイント・利用履歴を確認し、対象の設置店でご利用いただけます。
          </p>
          <button type="button" class="btn-pink-lg" data-open-member-auth="1">🌸 縁musubi会員認証を行う</button>
        </div>
      `;
    } else {
      const cp = state.commonPoints;
      const cpHist = (cp.history || []).map((h) => `
        <div class="history-row">
          <span>${esc(h.label)}</span>
          <strong>+${Number(h.delta || 0)} P</strong>
        </div>
      `).join("");
      cpBody.innerHTML = `
        <div class="point-balance-card">
          <div style="font-size:12px;font-weight:800;color:#6b7280;">現在の保有ポイント（${esc(state.member.memberId)}）</div>
          <div class="point-balance-num">${cp.balance.toLocaleString()} <span style="font-size:18px;">P</span></div>
          <div style="font-size:11.5px;color:#6b7280;margin-top:4px;">
            獲得合計：${cp.earnedPoints.toLocaleString()} P ／ 利用済み：${cp.spentPoints.toLocaleString()} P
          </div>
        </div>
        <div class="rule-callout" style="margin-bottom:12px;">
          📌 <strong>ポイント利用条件：</strong>縁musubi共通ポイントは対象設置店でご利用いただけます。<strong>縁musubi会員限定割引券との併用はできません。</strong>
        </div>
        <a href="/member/?member_id=${encodeURIComponent(state.member.memberId)}" class="btn-pink-lg" style="margin-bottom:10px;">
          🌸 共通ポイントを使う・ご縁アプリへ
        </a>
        <details class="history-accordion" style="border-color:#fbcfe8;">
          <summary style="color:#9d174d;">📋 共通ポイントの獲得履歴</summary>
          <div class="history-list">
            ${cpHist || `<p class="section-note" style="margin:6px 0;">まだ履歴がありません。</p>`}
          </div>
        </details>
      `;
    }
  }

  function renderVideoCardHtml(v) {
    return `
      <div class="video-card">
        <video controls playsinline preload="metadata" poster="${esc(v.posterUrl || "")}">
          <source src="${esc(v.videoUrl)}" type="video/mp4">
        </video>
        <div class="video-card-body">
          <span class="pill-tag green">${esc(v.category || "動画")}</span>
          <div style="font-size:15px;font-weight:900;margin-top:6px;">${esc(v.title)}</div>
          <p style="font-size:12.5px;color:#4b5563;margin:4px 0 0;">${esc(v.description || "")}</p>
        </div>
      </div>
    `;
  }

  function renderStoreInfoHtml(info, compact = false) {
    const rows = [
      { k: "📍 所在地", v: info?.address || "-" },
      { k: "⏰ 営業時間", v: info?.hours || "-" },
      { k: "📅 定休日", v: info?.closedDays || "-" },
      ...(!compact ? [
        { k: "📞 電話番号", v: info?.phone || "-" },
        { k: "🚗 アクセス", v: info?.access || "-" }
      ] : [])
    ];
    const snsButtons = (info?.sns || []).map((sn) => `
      <a href="${esc(sn.url)}" target="_blank" rel="noopener noreferrer" class="btn-outline-lg" style="margin-top:8px;">
        📷 ${esc(sn.label)}
      </a>
    `).join("");

    return `
      ${rows.map((r) => `
        <div class="info-row">
          <span class="info-key">${r.k}</span>
          <span class="info-val">${esc(r.v)}</span>
        </div>
      `).join("")}
      ${info?.mapUrl ? `
        <a href="${esc(info.mapUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary-lg" style="margin-top:12px;">
          🗺️ Googleマップで道順を見る
        </a>
      ` : ""}
      ${!compact ? snsButtons : ""}
    `;
  }

  function renderInfoTab() {
    const s = state.store;
    if (!s) return;
    $("videos-list").innerHTML = (s.videos || []).map((v) => renderVideoCardHtml(v)).join("") || `<p class="section-note">動画準備中です。</p>`;
    $("all-news-list").innerHTML = (s.announcements || []).map((n) => renderNewsCardHtml(n)).join("") || `<p class="section-note">お知らせはありません。</p>`;
    $("full-store-info-card").innerHTML = renderStoreInfoHtml(s.storeInfo, false);
  }

  function renderAll() {
    renderHeaderAndHome();
    renderProductsTab();
    renderBenefitsTab();
    renderStampAndPointsTab();
    renderInfoTab();
    updatePushBannerUi();
  }

  // ======================== 商品詳細・お知らせ詳細・アクション ========================
  function openProductDetail(productId) {
    const p = (state.store?.products || []).find((x) => x.id === productId);
    if (!p) return;
    openSheet(p.name, `
      <img class="sheet-hero-img" src="${esc(p.image)}" alt="${esc(p.name)}">
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
        ${p.badge ? `<span class="badge-new">${esc(p.badge)}</span>` : ""}
        <span class="pill-tag green">${esc(p.category || "")}</span>
        ${p.seasonNote ? `<span class="pill-tag amber">${esc(p.seasonNote)}</span>` : ""}
      </div>
      <div style="font-size:19px;font-weight:900;color:#d96b27;margin-bottom:6px;">${esc(p.priceText || "")}</div>
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:9px 12px;font-size:13px;font-weight:700;color:#166534;margin-bottom:12px;">
        📦 入荷情報：${esc(p.arrivalNote || "店頭にてご確認ください")}
      </div>
      <p style="font-size:14.5px;color:#1f2937;white-space:pre-wrap;margin:0 0 16px;">${esc(p.description || p.shortDesc)}</p>
      <button type="button" class="btn-primary-lg" id="btn-sheet-prod-close">閉じる</button>
    `);
    $("btn-sheet-prod-close").onclick = closeSheet;
  }

  function openNewsDetail(newsId) {
    const n = (state.store?.announcements || []).find((x) => x.id === newsId);
    if (!n) return;
    openSheet(n.category || "お知らせ", `
      <div style="font-size:12px;color:#6b7280;margin-bottom:6px;">${esc(n.date)}</div>
      <h4 style="margin:0 0 12px;font-size:18px;font-weight:900;color:#14532d;">${esc(n.title)}</h4>
      <p style="font-size:14.5px;color:#1f2937;white-space:pre-wrap;line-height:1.75;margin:0 0 18px;">${esc(n.body || n.summary)}</p>
      <button type="button" class="btn-primary-lg" id="btn-sheet-news-close">閉じる</button>
    `);
    $("btn-sheet-news-close").onclick = closeSheet;
  }

  async function redeemDiscount(couponId) {
    const d = (state.store?.memberDiscounts || []).find((x) => x.id === couponId);
    if (!d) return;
    if (!confirm(`【スタッフ確認】\n「${d.title}（${d.discountText}）」を使用済みにしますか？\n\n※縁musubi共通ポイントとの併用はできません。\n※一度使用済みにすると元に戻せません。`)) {
      return;
    }
    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ action: "redeem_discount", storeId: STORE_ID, couponId })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        alert(data.error || "割引券の使用処理に失敗しました。");
        return;
      }
      state.usedDiscounts = data.usedDiscounts || state.usedDiscounts;
      renderAll();
      showToast(`✅ 「${d.title}」を使用済みにしました！`);
    } catch (e) {
      alert("通信エラー：" + e.message);
    }
  }

  async function submitStampQrToken(qrToken) {
    const clean = String(qrToken || "").trim();
    if (!clean) {
      alert("店頭のQRコードを読み取るか、QRコード文字列を入力してください。");
      return;
    }
    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          action: "collect_stamp",
          storeId: STORE_ID,
          visitorId: VISITOR_ID,
          qrToken: clean
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        alert(data.error || "スタンプを付与できませんでした。");
        return;
      }
      state.stampState = data.stampState || state.stampState;
      closeSheet();
      renderAll();
      showToast(`💮 来店スタンプを1個獲得しました！（現在 ${state.stampState.count}個）`);
    } catch (e) {
      alert("通信エラー：" + e.message);
    }
  }

  function openQrStampSheet() {
    openSheet("📷 店頭QRで来店スタンプ", `
      <p style="font-size:13.5px;color:#374151;margin-top:0;">
        店頭レジ横の<strong>「のんのん屋 来店スタンプQRコード」</strong>をスマホのカメラで読み取ると、自動でスタンプが1個付与されます。<br>
        <small style="color:#6b7280;">※不正な自己申告や同一来店日での重複付与はサーバー側で防止されています。</small>
      </p>
      <div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:12px;padding:12px;margin-bottom:12px;">
        <label style="font-size:12.5px;font-weight:800;display:block;">QRコード読み取り結果・店頭コード入力</label>
        <input id="input-qr-token" class="sheet-input" placeholder="店頭QRコードの文字列を入力">
        <button type="button" id="btn-submit-qr-token" class="btn-primary-lg">💮 来店スタンプを付与する</button>
      </div>
      <div style="background:#fffbeb;border:1px solid #fcd34d;border-radius:10px;padding:10px 12px;font-size:12px;color:#92400e;">
        💡 テスト確認用：店頭QRコードURLは <code>?store=C007&amp;stamp_qr=NONNONYA_C007_VISIT_QR</code> です。
      </div>
    `);
    $("btn-submit-qr-token").onclick = () => submitStampQrToken($("input-qr-token").value);
  }

  async function exchangeStampReward() {
    const goal = state.store?.stampCard?.goal || 5;
    if (!confirm(`【スタッフ確認】\nスタンプ${goal}個と「${state.store?.stampCard?.rewardTitle}」を交換しますか？`)) {
      return;
    }
    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          action: "exchange_stamp_reward",
          storeId: STORE_ID,
          visitorId: VISITOR_ID
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        alert(data.error || "特典交換に失敗しました。");
        return;
      }
      state.stampState = data.stampState || state.stampState;
      renderAll();
      showToast("🎉 店舗独自特典と交換しました！ご来店ありがとうございます。");
    } catch (e) {
      alert("通信エラー：" + e.message);
    }
  }

  // ======================== イベントバインド ========================
  function bindGlobalEvents() {
    $("btn-header-member").onclick = openMemberAuthSheet;
    $("btn-sheet-close").onclick = closeSheet;
    $("sheet-backdrop").addEventListener("click", (e) => {
      if (e.target === $("sheet-backdrop")) closeSheet();
    });

    $("btn-push-enable").onclick = enableWebPush;
    $("btn-push-disable").onclick = disableWebPush;
    $("btn-open-qr-stamp").onclick = openQrStampSheet;
    $("btn-exchange-reward").onclick = exchangeStampReward;
    $("btn-open-all-news").onclick = () => switchTab("info");

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    document.querySelectorAll("#product-filter-chips .chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        state.productFilter = chip.dataset.prodFilter || "all";
        document.querySelectorAll("#product-filter-chips .chip").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        renderProductsTab();
      });
    });

    // 動的要素へのイベント委譲
    $("app-main").addEventListener("click", (e) => {
      const prodBtn = e.target.closest("[data-open-product]");
      if (prodBtn) {
        openProductDetail(prodBtn.getAttribute("data-open-product"));
        return;
      }
      const newsBtn = e.target.closest("[data-open-news]");
      if (newsBtn) {
        openNewsDetail(newsBtn.getAttribute("data-open-news"));
        return;
      }
      const tabBtn = e.target.closest("[data-go-tab]");
      if (tabBtn) {
        switchTab(tabBtn.getAttribute("data-go-tab"), tabBtn.getAttribute("data-focus") || "");
        return;
      }
      const authBtn = e.target.closest("[data-open-member-auth]");
      if (authBtn) {
        openMemberAuthSheet();
        return;
      }
      const discBtn = e.target.closest("[data-redeem-discount]");
      if (discBtn) {
        redeemDiscount(discBtn.getAttribute("data-redeem-discount"));
      }
    });
  }

  // ======================== 初期化 ========================
  async function init() {
    bindGlobalEvents();
    try {
      await loadBootstrap();
      await tryRestoreMemberSession();
      await loadMemberState();
      renderAll();

      if (Notification?.permission === "granted" && localStorage.getItem(STORAGE_PUSH_TOKEN_PREFIX + STORE_ID)) {
        attachForegroundPushListener();
      }

      // ディープリンク遷移（通知タップ・QR読み取り対応）
      const tabParam = params.get("tab");
      if (tabParam) switchTab(tabParam);
      const prodParam = params.get("product");
      if (prodParam) openProductDetail(prodParam);
      const newsParam = params.get("news");
      if (newsParam) openNewsDetail(newsParam);

      const stampQr = params.get("stamp_qr");
      if (stampQr) {
        switchTab("stamp");
        await submitStampQrToken(stampQr);
      }
    } catch (e) {
      showToast("⚠️ 読み込みエラー：" + (e.message || e), 6000);
    }
  }

  init();
})();
