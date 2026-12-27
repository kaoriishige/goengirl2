/**
 * ご縁ガール 全設置店・全紹介店 共通Webアプリ
 * (store-app/app.js)
 *
 * - 登録済み実データから自動表示：
 *   1) 16:9 店舗正面入り口画像 ＋ 右上店舗キャラクター
 *   2) 公式ホームページ・Googleページ・公式SNS URL
 *   3) 制作・納品済みショート動画一覧
 *   4) お店からの「今日のお知らせ（写真1枚＋ひとこと）」＋ Webプッシュ通知
 *   5) 縁musubiアプリでできること（現地チェックイン・100Pでご縁リアルカード交換・会員限定クーポン）
 */
(function () {
  "use strict";

  const API_URL = "/api/store-app";
  const COUPONS_API_URL = "/api/coupons";
  const STORAGE_PUSH_TOKEN_PREFIX = "goen_store_app_fcm_token_";
  const STORAGE_LINE_SESSION_TOKEN = "goen_line_session_token";
  const params = new URLSearchParams(location.search);
  const rawStore = String(params.get("store") || params.get("storeId") || "C007").trim();
  const STORE_ID = /^c\d+$/i.test(rawStore) ? rawStore.toUpperCase() : rawStore;

  const state = {
    store: null,
    pushConfig: { fcmEnabled: false, vapidPublicKey: "" },
    activeTab: "home",
    pushRegistered: false,
    memberToken: "",
    availablePoints: null,
    coupons: [],
    couponsLoaded: false,
    couponStatusMsg: {}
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

  function showToast(msg, durationMs = 4200) {
    const el = $("app-toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => { el.hidden = true; }, durationMs);
  }

  function switchTab(tabName) {
    const allowed = ["home", "news", "videos", "enmusubi"];
    const next = allowed.includes(tabName) ? tabName : "home";
    state.activeTab = next;
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.dataset.view === next));
    document.querySelectorAll(".nav-item").forEach((btn) => btn.classList.toggle("active", btn.dataset.tab === next));
    window.scrollTo({ top: 0, behavior: "instant" });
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
      titleEl.textContent = "新着・お知らせ通知";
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
      titleEl.textContent = "✅ 新着・お知らせの通知を受け取り中";
      statusEl.textContent = `${state.store?.name || "お店"}から新着お知らせが届くとスマホへお知らせします。`;
      enableBtn.hidden = true;
      disableBtn.hidden = false;
      return;
    }

    banner.classList.remove("enabled");
    titleEl.textContent = "新着・入荷情報をスマホにお届け";
    statusEl.textContent =
      STORE_ID === "C007"
        ? "完熟いちご・焼き芋などの入荷お知らせを、通知でいち早く受け取れますので、下記をクリック（いつでも解除可能）。"
        : `${state.store?.name || "お店"}からの新着お知らせを、通知でいち早く受け取れますので、下記をクリック（いつでも解除可能）。`;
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
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        updatePushBannerUi();
        showToast("通知はオフのままにしました（アプリはそのままご利用いただけます）");
        return;
      }
      const swReg = await navigator.serviceWorker.register("/firebase-messaging-sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;

      if (!state.pushConfig.fcmEnabled || !state.pushConfig.vapidPublicKey) {
        updatePushBannerUi();
        showToast("✅ ブラウザの通知許可は完了しました");
        return;
      }

      if (window.GoenFirebase && !window.GoenFirebase.isInitialized) window.GoenFirebase.init();
      const messaging = window.firebase.messaging();
      const fcmToken = await messaging.getToken({
        vapidKey: state.pushConfig.vapidPublicKey,
        serviceWorkerRegistration: swReg
      });
      if (!fcmToken) throw new Error("通知トークンを取得できませんでした");

      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "register_push_token",
          storeId: STORE_ID,
          token: fcmToken,
          platform: isIosDevice() ? "ios_pwa" : (/android/i.test(navigator.userAgent) ? "android_web" : "desktop_web")
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "通知トークンの登録に失敗しました");

      localStorage.setItem(STORAGE_PUSH_TOKEN_PREFIX + STORE_ID, fcmToken);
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
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "unregister_push_token", storeId: STORE_ID, token: savedToken })
        });
      }
    } catch (_) {}
    localStorage.removeItem(STORAGE_PUSH_TOKEN_PREFIX + STORE_ID);
    updatePushBannerUi();
    showToast("🔕 通知の受け取りをオフにしました");
  }

  // ======================== 描画ヘルパー ========================
  function renderPostCard(p) {
    return `
      <article class="perk-card">
        <div style="font-size:12px;color:#6b7280;margin-bottom:6px;">📅 ${esc(p.date || "")}</div>
        ${p.photoDataUrl ? `<img src="${esc(p.photoDataUrl)}" alt="お知らせ写真" style="width:100%;max-height:260px;object-fit:cover;border-radius:10px;margin-bottom:8px;">` : ""}
        <div style="font-size:14.5px;color:#1f2937;white-space:pre-wrap;line-height:1.65;">${esc(p.text)}</div>
      </article>
    `;
  }

  function renderVideoCard(v) {
    return `
      <div class="video-card">
        <video controls playsinline preload="metadata" poster="${esc(v.posterUrl || "")}">
          <source src="${esc(v.videoUrl)}" type="video/mp4">
        </video>
        <div class="video-card-body">
          <span class="pill-tag green">${esc(v.category || "ショート動画")}</span>
          ${v.deliveryDate ? `<span style="font-size:11.5px;color:#6b7280;margin-left:6px;">${esc(v.deliveryDate)}</span>` : ""}
          <div style="font-size:15px;font-weight:900;margin-top:6px;">${esc(v.title)}</div>
          ${v.description ? `<p style="font-size:12.5px;color:#4b5563;margin:4px 0 0;white-space:pre-wrap;">${esc(v.description.slice(0, 140))}</p>` : ""}
        </div>
      </div>
    `;
  }

  function renderEnmusubiCards(s) {
    const mapUrl = s.goenMapUrl || `/goen-map/store.html?id=${encodeURIComponent(STORE_ID)}`;
    const memberUrl = s.memberAppUrl || "/member/";
    return `
      <div class="discount-card" style="border-color:#f9a8d4;background:linear-gradient(135deg,#fdf2f8,#ffffff);">
        <span class="pill-tag pink">🎁 100Pでご縁カード交換</span>
        <div style="font-size:16px;font-weight:900;color:#9d174d;margin-top:6px;">100ポイント貯めてご縁カードと交換！</div>
        <p style="font-size:13px;color:#374151;margin:6px 0 12px;">
          地域のお店を巡って貯めた100Pで、限定のご縁カードや加盟店特典と交換できます。
        </p>
        <a href="${esc(memberUrl)}" class="btn-pink-lg">🌸 縁musubi会員アプリを開く ↗</a>
      </div>
      <div class="perk-card" style="border-color:#86efac;background:linear-gradient(135deg,#f0fdf4,#ffffff);">
        <span class="pill-tag green">📍 現地でチェックイン</span>
        <div style="font-size:16px;font-weight:900;color:#14532d;margin-top:6px;">お店へ行ってチェックイン＆ポイントGET！</div>
        <p style="font-size:13px;color:#374151;margin:6px 0 12px;">
          現地でチェックインすると、縁musubiの共通ポイントやご縁スタンプが貯まります（5個達成でご縁スタンプ完成！）。
        </p>
        <a href="${esc(mapUrl)}" class="btn-primary-lg">📍 ご縁マップで現地チェックインする ↗</a>
      </div>
    `;
  }

  function renderStampCircle(count) {
    const circle = $("home-stamp-circle");
    if (!circle) return;
    const n = Number(count) || 0;
    if (n >= 5) {
      circle.classList.add("is-complete");
      circle.innerHTML = `<img src="/assets/goen-stamp-complete.jpg" alt="ご縁スタンプ5個達成">`;
    } else {
      circle.classList.remove("is-complete");
      circle.innerHTML = `<span class="stamp-circle-hint" id="home-stamp-hint">${n > 0 ? `${n} / 5` : ""}</span>`;
    }
  }

  async function loadMemberStampProgress() {
    if (!/^C\d+$/i.test(STORE_ID)) return;
    try {
      const token = await getMemberBearerToken();
      if (!token) return;
      const res = await fetch("/api/goen-map/history", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store"
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      const targetId = STORE_ID.toUpperCase();
      let count = 0;
      const checkins = Array.isArray(data.checkins) ? data.checkins : (Array.isArray(data.history) ? data.history : []);
      for (const item of checkins) {
        const sid = String(item?.storeId || item?.shopId || item?.id || "").trim().toUpperCase();
        if (sid === targetId) count += 1;
      }
      if (Array.isArray(data.stamps)) {
        for (const st of data.stamps) {
          const sid = String(st?.storeId || st?.shopId || st?.id || "").trim().toUpperCase();
          if (sid === targetId) {
            const c = Number(st.count ?? st.visitCount ?? st.checkinCount ?? st.stamps);
            if (Number.isFinite(c) && c > count) count = c;
          }
        }
      }
      renderStampCircle(count);
    } catch (_) {}
  }

  function renderAll() {
    const s = state.store;
    if (!s) return;

    document.title = `${s.name} | ご縁ガール 店舗専用Webアプリ`;
    $("hdr-store-name").textContent = s.name;
    $("hdr-store-sub").textContent = `${(s.storeInfo?.address || "").replace(/^栃木県/, "").slice(0, 14) || "ご縁ガール"}・${s.category || "提携店舗"}`;

    const isPaidInstallStore = /^C\d+$/i.test(STORE_ID);
    const hdrLogo = $("hdr-logo-img");
    if (hdrLogo) {
      if (isPaidInstallStore && s.characterImage) {
        hdrLogo.onerror = () => { hdrLogo.src = "/store-app/img/app-icon.svg?v=20261226_goen_v1"; };
        hdrLogo.src = s.characterImage;
        hdrLogo.alt = `${s.name} キャラクター`;
        hdrLogo.style.objectFit = "cover";
        hdrLogo.style.objectPosition = "top center";
        hdrLogo.style.background = "#ffffff";
      } else {
        hdrLogo.src = "/store-app/img/referral-logo.jpg?v=20261226_v1";
        hdrLogo.alt = "紹介店ロゴ";
        hdrLogo.style.objectFit = "contain";
        hdrLogo.style.background = "#ffffff";
      }
    }

    $("home-hero-img").src = s.heroImage || "/store-app/img/hero-default.svg";
    const heroMedia = $("home-hero-media");
    const heroSide = $("home-hero-side");
    const charImg = $("home-character-img");
    if (heroMedia && heroSide) {
      if (isPaidInstallStore) {
        heroMedia.classList.add("is-install-store");
        heroMedia.classList.remove("is-referral-store");
        heroSide.hidden = false;
        if (charImg) {
          const charSrc = s.characterImage || (STORE_ID === "C001" ? "/assets/karino-milk-midcity.png" : STORE_ID === "C007" ? "/store-app/img/char-nonnonya.png" : `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(STORE_ID)}`);
          charImg.alt = `${s.name} キャラクター`;
          charImg.hidden = false;
          charImg.onerror = () => {
            if (!charImg.dataset.fallbackTried) {
              charImg.dataset.fallbackTried = "1";
              charImg.src = "/assets/karino-milk-midcity.png";
            } else {
              charImg.hidden = true;
            }
          };
          charImg.onload = () => { charImg.hidden = false; };
          charImg.src = charSrc;
        }
        renderStampCircle(0);
      } else {
        heroMedia.classList.remove("is-install-store");
        heroMedia.classList.add("is-referral-store");
        heroSide.hidden = true;
        if (charImg) charImg.hidden = true;
      }
    }
    $("home-category-badge").textContent = s.category || "提携店舗";
    $("home-store-title").textContent = s.name;
    $("home-store-tagline").textContent = s.tagline || "";

    // お店のご紹介・おすすめ商品（URL自動抽出＋店舗登録データ）
    const aboutSec = $("home-about-section");
    const aboutBox = $("home-about-box");
    const aboutParts = [];
    if (s.description) {
      aboutParts.push(`
        <div class="perk-card" style="background:#fff;border-color:#e5e7eb;">
          <div style="font-size:14px;color:#1f2937;line-height:1.75;white-space:pre-wrap;">${esc(s.description)}</div>
        </div>
      `);
    }
    const highlights = Array.isArray(s.highlights) ? s.highlights : [];
    if (highlights.length) {
      aboutParts.push(
        highlights
          .map(
            (h) => `
          <article class="perk-card" style="border-color:#bbf7d0;background:linear-gradient(135deg,#f0fdf4,#ffffff);">
            ${h.photoDataUrl ? `<img src="${esc(h.photoDataUrl)}" alt="${esc(h.title)}" style="width:100%;max-height:220px;object-fit:cover;border-radius:10px;margin-bottom:8px;">` : ""}
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong style="font-size:15.5px;color:#14532d;">${esc(h.title)}</strong>
              ${h.badge ? `<span class="pill-tag green">${esc(h.badge)}</span>` : ""}
            </div>
            ${h.summary ? `<p style="font-size:13px;color:#374151;margin:6px 0 0;line-height:1.65;white-space:pre-wrap;">${esc(h.summary)}</p>` : ""}
            ${h.producer ? `<div style="font-size:12px;color:#166534;font-weight:700;margin-top:6px;">${s.category === "農産物直売所" ? "🧑‍🌾 生産者：" : "📌 "}${esc(h.producer)}</div>` : ""}
          </article>`
          )
          .join("")
      );
    }
    if (aboutSec && aboutBox) {
      aboutBox.innerHTML = aboutParts.join("");
      aboutSec.hidden = aboutParts.length === 0;
    }

    // 公式リンク集（公式HP / Googleページ / SNS）
    const links = s.links || {};
    const linkBtns = [];
    if (links.officialUrl) {
      linkBtns.push(`<a href="${esc(links.officialUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary-lg">🌐 公式ホームページを見る ↗</a>`);
    }
    if (links.googleMapUrl) {
      linkBtns.push(`<a href="${esc(links.googleMapUrl)}" target="_blank" rel="noopener noreferrer" class="btn-outline-lg">🗺️ Googleページ・地図・口コミを見る ↗</a>`);
    }
    if (links.snsUrl) {
      linkBtns.push(`<a href="${esc(links.snsUrl)}" target="_blank" rel="noopener noreferrer" class="btn-outline-lg">📷 公式SNSを見る ↗</a>`);
    }
    $("home-official-links").innerHTML = linkBtns.length
      ? linkBtns.join("")
      : `<p class="section-note">公式リンクは現在準備中です。</p>`;

    // 今日のお知らせ（写真＋ひとこと）
    const posts = Array.isArray(s.posts) ? s.posts : [];
    $("home-posts-list").innerHTML = posts.length
      ? posts.slice(0, 2).map(renderPostCard).join("")
      : `<p class="section-note">お店からのお知らせが投稿されると、ここに最新情報が表示されます。</p>`;
    $("all-posts-list").innerHTML = posts.length
      ? posts.map(renderPostCard).join("")
      : `<p class="section-note">まだお知らせの投稿はありません。</p>`;

    // 制作したショート動画一覧
    const videos = Array.isArray(s.videos) ? s.videos : [];
    $("home-video-preview").innerHTML = videos.length
      ? renderVideoCard(videos[0])
      : `<p class="section-note">ショート動画が制作・納品されると、ここに自動で表示されます。</p>`;
    $("videos-list").innerHTML = videos.length
      ? videos.map(renderVideoCard).join("")
      : `<p class="section-note">まだ公開中のショート動画はありません。</p>`;

    // 縁musubiアプリでできること
    const enHtml = renderEnmusubiCards(s);
    $("home-enmusubi-box").innerHTML = enHtml;
    $("enmusubi-features-body").innerHTML = enHtml;

    // 縁musubi会員限定 割引券（実登録クーポン＋店員タップで使用済み＆ポイント引き落とし＆翌日復活）
    renderCoupons();

    // 基本情報（ポータル形式2列テーブル：トップページ＆縁musubiタブ両方へ表示）
    const info = s.storeInfo || {};
    const telClean = String(info.phone || "").replace(/[^0-9+]/g, "");
    const kodawariTags = String(info.kodawari || "")
      .split(/[、,／\/\n]+/)
      .map((x) => x.trim())
      .filter(Boolean);
    const rows = [
      ["名称", esc(s.name)],
      info.kana ? ["フリガナ", esc(info.kana)] : null,
      s.category ? ["ジャンル", esc(s.category)] : null,
      info.address ? ["住所", esc(info.address)] : null,
      info.access ? ["アクセス", esc(info.access)] : null,
      info.phone ? ["電話番号", telClean ? `<a href="tel:${esc(telClean)}" style="color:#15803d;font-weight:800;text-decoration:none;">${esc(info.phone)} ↗</a>` : esc(info.phone)] : null,
      info.hours ? ["営業時間", esc(info.hours)] : null,
      info.closedDays ? ["定休日", esc(info.closedDays)] : null,
      info.smoking ? ["禁煙・喫煙", esc(info.smoking)] : null,
      info.creditCards ? ["クレジットカード", esc(info.creditCards)] : null,
      info.eMoney ? ["電子マネー・その他", esc(info.eMoney)] : null,
      info.parking ? ["駐車場", esc(info.parking)] : (info.access && info.access.includes("駐車場") ? ["駐車場", "あり"] : null),
      links.officialUrl ? ["ホームページ", `<a href="${esc(links.officialUrl)}" target="_blank" rel="noopener noreferrer" style="color:#15803d;font-weight:800;text-decoration:underline;">${esc(links.officialUrl)} ↗</a>`] : null,
      links.snsUrl ? ["Instagram / SNS", `<a href="${esc(links.snsUrl)}" target="_blank" rel="noopener noreferrer" style="color:#15803d;font-weight:800;text-decoration:underline;">${esc(info.instagramAccount || "公式SNSを見る")} ↗</a>`] : (info.instagramAccount ? ["Instagramアカウント", esc(info.instagramAccount)] : null),
      kodawariTags.length ? ["こだわり", kodawariTags.map((t) => `<span style="display:inline-block;margin:2px 4px 2px 0;padding:2px 8px;border-radius:999px;background:#eef7f0;color:#1f5132;border:1px solid #bbf7d0;font-size:11.5px;font-weight:800;">${esc(t)}</span>`).join("")] : null
    ].filter(Boolean);

    const storeInfoHtml = `
      <table class="portal-info-table">
        <tbody>
          ${rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join("")}
        </tbody>
      </table>
      ${(!info.hours && !info.phone && (links.officialUrl || links.googleMapUrl)) ? `<p style="font-size:12px;color:#6b7280;margin:8px 0 0;">※最新の営業時間・定休日は公式ホームページまたはGoogleページをご確認ください。</p>` : ""}
      ${links.googleMapUrl ? `<a href="${esc(links.googleMapUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary-lg" style="margin-top:12px;">🗺️ Googleマップで道順・営業時間を見る ↗</a>` : ""}
    `;
    const homeInfoEl = $("home-store-info");
    if (homeInfoEl) homeInfoEl.innerHTML = storeInfoHtml;
    $("enmusubi-store-info").innerHTML = storeInfoHtml;

    updatePushBannerUi();
  }

  // ======================== 縁musubi会員限定 割引券（店員確認→使用済み→ポイント消費→翌日復活） ========================
  async function getMemberBearerToken() {
    try {
      const lineTok = String(localStorage.getItem(STORAGE_LINE_SESSION_TOKEN) || "").trim();
      if (lineTok) return lineTok;
    } catch (_) {}
    try {
      if (window.firebase && typeof window.firebase.auth === "function") {
        const user = window.firebase.auth().currentUser;
        if (user && typeof user.getIdToken === "function") {
          const fbTok = await user.getIdToken().catch(() => "");
          if (fbTok) return fbTok;
        }
      }
    } catch (_) {}
    return "";
  }

  function normalizeBootstrapCoupons(rawList) {
    if (!Array.isArray(rawList)) return [];
    return rawList.map((c, idx) => ({
      couponId: c.couponId || c.id || `${STORE_ID}_${idx}`,
      storeId: c.storeId || STORE_ID,
      storeName: state.store?.name || STORE_ID,
      productName: c.productName || c.title || "割引クーポン",
      discountYen: Number(c.discountYen || c.requiredPoints || 0),
      expiresAt: c.expiresAt || "",
      storeType: c.storeType || "panel",
      usedToday: Boolean(c.usedToday),
      remainingCount: typeof c.remainingCount === "number" ? c.remainingCount : null
    }));
  }

  async function loadCouponsAndPoints() {
    const token = await getMemberBearerToken();
    state.memberToken = token;
    const headers = token ? { Authorization: "Bearer " + token } : {};

    try {
      const reqs = [
        fetch(`${COUPONS_API_URL}?storeId=${encodeURIComponent(STORE_ID)}`, { headers, cache: "no-store" })
      ];
      if (token) {
        reqs.push(fetch(`${COUPONS_API_URL}?action=my-usage`, { headers, cache: "no-store" }));
      }
      const [cpnRes, usageRes] = await Promise.all(reqs);
      if (cpnRes && cpnRes.ok) {
        const cpnData = await cpnRes.json().catch(() => null);
        if (cpnData?.ok && Array.isArray(cpnData.coupons)) {
          state.coupons = cpnData.coupons;
          state.couponsLoaded = true;
        }
      }
      if (usageRes && usageRes.ok) {
        const usageData = await usageRes.json().catch(() => null);
        if (usageData?.ok && Number.isFinite(Number(usageData.availablePoints))) {
          state.availablePoints = Number(usageData.availablePoints);
        }
      } else if (usageRes && usageRes.status === 401) {
        state.memberToken = "";
        state.availablePoints = null;
      }
    } catch (_) {}

    if (!state.couponsLoaded) {
      state.coupons = normalizeBootstrapCoupons(state.store?.liveCoupons);
      state.couponsLoaded = true;
    }
    renderCoupons();
  }

  function renderPointsBarHtml() {
    if (!state.memberToken || state.availablePoints === null) return "";
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 14px;border-radius:12px;background:linear-gradient(135deg,#fdf2f8,#fff7ed);border:1.5px solid #f9a8d4;margin-bottom:10px;">
        <span style="font-size:12.5px;font-weight:800;color:#9d174d;">🌸 現在の保有ポイント</span>
        <strong style="font-size:18px;font-weight:900;color:#be185d;">${Number(state.availablePoints).toLocaleString()} P</strong>
      </div>
    `;
  }

  function renderCouponCardHtml(c) {
    const cid = String(c.couponId || c.storeId || STORE_ID);
    const yen = Number(c.discountYen || 0);
    const isUsed = Boolean(c.usedToday);
    const isLoggedIn = Boolean(state.memberToken);
    const remainNote =
      c.storeType === "referral" && typeof c.remainingCount === "number"
        ? ` ／ 残り ${c.remainingCount} 回`
        : " ／ 翌日0時に自動復活";
    const statusMsg = state.couponStatusMsg[cid] || "";

    let actionBtnHtml = "";
    if (isUsed) {
      actionBtnHtml = `
        <button type="button" disabled style="width:100%;padding:13px 14px;border:none;border-radius:12px;background:#9ca3af;color:#fff;font-size:14.5px;font-weight:900;cursor:not-allowed;margin-top:10px;">
          ✅ 本日使用済み（翌日に復活します）
        </button>`;
    } else if (isLoggedIn) {
      actionBtnHtml = `
        <button type="button" data-redeem-coupon="${esc(cid)}" style="width:100%;padding:13px 14px;border:none;border-radius:12px;background:linear-gradient(135deg,#db2777,#be185d);color:#fff;font-size:14.5px;font-weight:900;cursor:pointer;margin-top:10px;box-shadow:0 4px 12px rgba(190,24,93,.22);">
          🎟️ 店員確認：割引券を使用する（${yen.toLocaleString()}P消費）
        </button>`;
    } else {
      const memberUrl = state.store?.memberAppUrl || "/member/";
      actionBtnHtml = `
        <a href="${esc(memberUrl)}" class="btn-pink-lg" style="margin-top:10px;">
          🌸 縁musubi会員ログインして使う ↗
        </a>`;
    }

    return `
      <div class="discount-card" style="border:2px dashed ${isUsed ? "#cbd5e1" : "#f472b6"};background:${isUsed ? "#f8fafc" : "linear-gradient(135deg,#fff1f2,#ffffff)"};">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="pill-tag ${isUsed ? "green" : "pink"}" style="${isUsed ? "background:#64748b;color:#fff;" : ""}">
            ${isUsed ? "本日使用済み（翌日復活）" : "縁musubi会員限定 割引券"}
          </span>
          ${c.expiresAt ? `<span style="font-size:11.5px;color:#6b7280;">有効期限：${esc(c.expiresAt)}</span>` : ""}
        </div>
        <div style="font-size:16px;font-weight:900;color:#111827;margin-top:8px;">
          ${esc(c.productName || "割引クーポン")}
        </div>
        <div style="font-size:20px;font-weight:900;color:${isUsed ? "#64748b" : "#be185d"};margin-top:2px;">
          ${yen.toLocaleString()}円引き <span style="font-size:13px;font-weight:800;">（${yen.toLocaleString()}P使用）</span>
        </div>
        <p style="font-size:12px;color:#4b5563;margin:6px 0 0;line-height:1.5;">
          お会計時にこの画面をご提示いただき、<strong>店員様がボタンを押して使用済み</strong>にしてください${esc(remainNote)}。
        </p>
        ${actionBtnHtml}
        ${statusMsg ? `<div style="margin-top:8px;font-size:12.5px;font-weight:800;color:#15803d;">${esc(statusMsg)}</div>` : ""}
      </div>
    `;
  }

  function renderCoupons() {
    const pointsHtml = renderPointsBarHtml();
    ["home-points-bar", "enmusubi-points-bar"].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.innerHTML = pointsHtml;
      el.hidden = !pointsHtml;
    });

    const list = Array.isArray(state.coupons) ? state.coupons : [];
    const cardsHtml = list.length
      ? list.map(renderCouponCardHtml).join("")
      : `<p class="section-note">現在公開中の店舗割引券はありません（店舗管理ページから登録されると自動で表示されます）。</p>`;

    const homeList = $("home-coupons-list");
    const enList = $("enmusubi-coupons-list");
    if (homeList) homeList.innerHTML = cardsHtml;
    if (enList) enList.innerHTML = cardsHtml;
  }

  async function handleRedeemCoupon(couponId, btnEl) {
    const target = (state.coupons || []).find((c) => String(c.couponId || c.storeId) === String(couponId));
    if (!target || target.usedToday) return;

    const token = await getMemberBearerToken();
    if (!token) {
      showToast("⚠️ 割引券を使用するには縁musubi会員ログインが必要です。", 5000);
      return;
    }

    const yen = Number(target.discountYen || 0);
    const storeName = target.storeName || state.store?.name || STORE_ID;
    const ok = window.confirm(
      `【店員様確認】\n${storeName} の割引券「${target.productName}（${yen.toLocaleString()}円引き）」を使用済みにしますか？\n\n・会員の保有ポイントから ${yen.toLocaleString()}P が差し引かれます。\n・本日使用済みとなり、翌日0時に自動復活します。`
    );
    if (!ok) return;

    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = "⏳ 使用処理中…";
    }
    try {
      const res = await fetch(COUPONS_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token
        },
        body: JSON.stringify({
          action: "redeem",
          storeId: target.storeId || STORE_ID,
          couponId: target.couponId || target.storeId || STORE_ID
        })
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.ok) {
        throw new Error(out.error || "割引券の使用処理に失敗しました。");
      }

      if (Number.isFinite(Number(out.availablePoints))) {
        state.availablePoints = Number(out.availablePoints);
      }
      target.usedToday = true;
      if (typeof out.remainingCount === "number") {
        target.remainingCount = out.remainingCount;
      }

      if (target.storeType === "referral" && out.remainingCount === 0) {
        state.coupons = state.coupons.filter((item) => String(item.couponId || item.storeId) !== String(couponId));
        showToast(
          `✅ 使用済みになりました！${Number(out.usedPoints).toLocaleString()}P消費（残り ${Number(out.availablePoints).toLocaleString()}P）。上限3回に達しました。`,
          6000
        );
      } else {
        const msg = `✅ 使用済みになりました！${Number(out.usedPoints).toLocaleString()}Pを消費（残りポイント：${Number(out.availablePoints).toLocaleString()}P）`;
        state.couponStatusMsg[String(couponId)] = msg;
        showToast(msg, 6000);
      }
      renderCoupons();
    } catch (e) {
      showToast("⚠️ " + (e.message || e), 6000);
      renderCoupons();
    }
  }

  function bindEvents() {
    $("btn-push-enable").onclick = enableWebPush;
    $("btn-push-disable").onclick = disableWebPush;
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });
    $("app-main").addEventListener("click", (e) => {
      const redeemBtn = e.target.closest("[data-redeem-coupon]");
      if (redeemBtn) {
        handleRedeemCoupon(redeemBtn.getAttribute("data-redeem-coupon"), redeemBtn);
        return;
      }
      const tabBtn = e.target.closest("[data-go-tab]");
      if (tabBtn) switchTab(tabBtn.getAttribute("data-go-tab"));
    });
  }

  function isPartnerPreviewMode() {
    return params.get("preview") === "partner";
  }

  function hasMemberLoginSession() {
    try {
      if (localStorage.getItem(STORAGE_LINE_SESSION_TOKEN)) return true;
      if (localStorage.getItem("goen_member_id") || localStorage.getItem("goen_member_session")) return true;
      if (window.GoenFirebase?.auth?.currentUser || window.firebase?.auth?.()?.currentUser) return true;
    } catch (_) {}
    return false;
  }

  function renderMemberGateOverlay(storeName) {
    if (document.getElementById("store-app-member-gate")) return;
    const gate = document.createElement("div");
    gate.id = "store-app-member-gate";
    gate.style.cssText =
      "position:fixed;inset:0;z-index:9999;background:linear-gradient(160deg,#fdf2f8 0%,#ffffff 55%,#f0fdf4 100%);display:flex;align-items:center;justify-content:center;padding:24px;";
    gate.innerHTML = `
      <div style="max-width:420px;width:100%;background:#fff;border:2px solid #fbcfe8;border-radius:20px;padding:28px 22px;text-align:center;box-shadow:0 12px 32px rgba(15,23,42,0.12);">
        <div style="display:inline-block;background:#fce7f3;color:#be185d;font-size:12px;font-weight:800;padding:4px 12px;border-radius:999px;margin-bottom:12px;">
          🌸 縁musubiアプリ 会員専用ページ
        </div>
        <h1 style="margin:0 0 10px;font-size:20px;color:#0f172a;line-height:1.45;">
          ${esc(storeName || "店舗")}の特典・割引券は<br>縁musubi会員限定です
        </h1>
        <p style="margin:0 0 18px;font-size:13.5px;color:#475569;line-height:1.7;">
          30秒の無料会員登録（ログイン）をすると、割引クーポン・ご縁カード交換・現地チェックインがすぐにご利用いただけます。
        </p>
        <a href="/touch/" style="display:block;width:100%;box-sizing:border-box;padding:14px 18px;border-radius:12px;background:linear-gradient(135deg,#ec4899,#db2777);color:#fff;font-size:15px;font-weight:800;text-decoration:none;box-shadow:0 4px 14px rgba(219,39,119,0.3);margin-bottom:10px;">
          🌸 縁musubi無料会員登録・ログインへ進む
        </a>
        ${STORE_ID === "C007" ? `<a href="/shops/nonnonya/" style="display:inline-block;font-size:12.5px;color:#15803d;font-weight:700;text-decoration:underline;margin-top:4px;">のんのん屋 公式ホームページへ戻る</a>` : ""}
      </div>
    `;
    document.body.appendChild(gate);
  }

  async function init() {
    bindEvents();
    try {
      const res = await fetch(`${API_URL}?action=bootstrap&storeId=${encodeURIComponent(STORE_ID)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "店舗情報を取得できませんでした");
      state.store = data.store;
      state.pushConfig = data.pushConfig || state.pushConfig;
      if (!isPartnerPreviewMode() && !hasMemberLoginSession()) {
        renderMemberGateOverlay(state.store?.name);
        return;
      }
      renderAll();
      loadCouponsAndPoints();
      loadMemberStampProgress();
      const tabParam = params.get("tab");
      if (tabParam) switchTab(tabParam);
    } catch (e) {
      showToast("⚠️ 読み込みエラー：" + (e.message || e), 6000);
    }
  }

  init();
})();
