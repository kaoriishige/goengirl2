import { api, el, image, renderVideos, pointsLabel, isMobileStore, getTodayHolidayInfo } from "./client.mjs?v=20261230_holiday_v1";
// キャラクター画像の右クリック・長押し・ドラッグ保存を防止
document.addEventListener("contextmenu", (ev) => {
  const t = ev.target;
  if (t && (t.tagName === "IMG" || t.closest?.(".goen-store-char-wrap,#store-card-exchange-section,#goen-card-exchange-modal"))) {
    ev.preventDefault();
  }
}, { passive: false });
document.addEventListener("dragstart", (ev) => {
  if (ev.target && ev.target.tagName === "IMG") ev.preventDefault();
});
const $ = (s) => document.querySelector(s),
  sid = new URLSearchParams(location.search).get("id");
let store,
  settings,
  qrToken = "",
  stream = null,
  scanTimer = null;
function socialLinkLabel(url, index) {
  const lower = String(url || "").toLowerCase();
  if (lower.includes("instagram.com")) return "Instagram";
  if (lower.includes("x.com") || lower.includes("twitter.com")) return "X (Twitter)";
  if (lower.includes("tiktok.com")) return "TikTok";
  if (lower.includes("youtube.com") || lower.includes("youtu.be")) return "YouTube";
  if (lower.includes("facebook.com") || lower.includes("fb.com")) return "Facebook";
  if (lower.includes("line.me") || lower.includes("lin.ee")) return "LINE";
  return "SNS " + (index + 1);
}
if (location.hash.startsWith("#qr=")) {
  qrToken = location.hash.slice(4);
  history.replaceState(
    null,
    "",
    location.pathname + location.search + "#checkin",
  );
}
async function getMemberAuthHeaders() {
  try {
    const lineTok = String(localStorage.getItem("goen_line_session_token") || "").trim();
    if (lineTok) return { Authorization: "Bearer " + lineTok };
  } catch (_) {}
  const user = window.GoenFirebase?.auth?.currentUser;
  const token = user ? await user.getIdToken().catch(() => null) : null;
  return token ? { Authorization: "Bearer " + token } : {};
}

async function renderStoreCoupon(root) {
  const existing = document.getElementById("store-coupon-section");
  if (existing) existing.remove();
  try {
    const headers = await getMemberAuthHeaders();
    const res = await fetch("/api/coupons?storeId=" + encodeURIComponent(sid), { headers, cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok || !Array.isArray(data.coupons) || !data.coupons.length) return;

    const box = el("section", undefined, {
      id: "store-coupon-section",
      class: "panel",
      style: "margin:16px 0;padding:16px;border-radius:14px;border:2px solid #f0c5d1;background:linear-gradient(135deg,#fff9fb,#fff5ec);",
    });
    box.append(el("h2", "🎟️ ご縁クーポン", { style: "margin:0 0 10px;color:#b83b5e;" }));

    for (const c of data.coupons) {
      const itemWrap = el("div", undefined, {
        style: "padding:12px;margin-bottom:10px;border-radius:10px;background:#fff;border:1px solid #f5d0da;",
      });
      itemWrap.append(el("p", `${c.productName}：${Number(c.discountYen || 0).toLocaleString()}円引き（${Number(c.discountYen || 0).toLocaleString()}P使用）`, {
        style: "font-size:1.05rem;font-weight:800;color:#3d242a;margin:0 0 6px;",
      }));
      const metaText = `有効期限：${c.expiresAt} / 1P = 1円（翌日復活）`
        + (c.storeType === "referral" && Number.isFinite(c.remainingCount) ? ` / 残り ${c.remainingCount} / 3回` : " / 来店回数制限なし");
      itemWrap.append(el("p", metaText, { style: "font-size:.82rem;color:#6b555b;margin:0 0 10px;" }));

      const msg = el("p", "", { style: "font-size:.88rem;font-weight:700;margin:8px 0 0;color:#4a353b;" });
      const btn = el("button", c.usedToday ? "本日使用済み（翌日に復活します）" : `🎟️ 割引クーポンを使う（${Number(c.discountYen || 0).toLocaleString()}P使用）`, {
        type: "button",
        class: "button",
        style: c.usedToday
          ? "background:#9ca3af;cursor:not-allowed;width:100%;"
          : "background:#d45d79;color:#fff;font-weight:800;width:100%;",
      });
      if (c.usedToday) btn.disabled = true;

      btn.onclick = async () => {
        const authHeaders = await getMemberAuthHeaders();
        if (!authHeaders.Authorization) {
          msg.style.color = "#b91c1c";
          msg.textContent = "クーポンを利用するには会員ログインが必要です。";
          return;
        }
        if (!window.confirm(`${c.storeName} の割引クーポン「${c.productName}（${Number(c.discountYen).toLocaleString()}円引き）」を使用しますか？\n所持ポイントから ${Number(c.discountYen).toLocaleString()}P が差し引かれます。`)) {
          return;
        }
        btn.disabled = true;
        msg.style.color = "#4a353b";
        msg.textContent = "使用処理中...";
        try {
          const r = await fetch("/api/coupons", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeaders },
            body: JSON.stringify({ action: "redeem", storeId: sid, couponId: c.couponId || sid }),
          });
          const out = await r.json().catch(() => ({}));
          if (!r.ok || !out.ok) throw new Error(out.error || "クーポンの使用に失敗しました");
          btn.textContent = "本日使用済み（翌日に復活します）";
          btn.style.background = "#9ca3af";
          btn.style.cursor = "not-allowed";
          msg.style.color = "#15803d";
          msg.textContent = `使用完了！${Number(out.usedPoints || 0).toLocaleString()}P を使用しました（残りポイント: ${Number(out.availablePoints || 0).toLocaleString()}P）。翌日に再表示されます。`;
        } catch (err) {
          btn.disabled = false;
          msg.style.color = "#b91c1c";
          msg.textContent = err?.message || "クーポンの使用に失敗しました";
        }
      };

      itemWrap.append(btn, msg);
      box.append(itemWrap);
    }

    const checkinEl = document.getElementById("checkin");
    if (checkinEl && checkinEl.parentElement) {
      checkinEl.parentElement.insertBefore(box, checkinEl);
    } else {
      root.append(box);
    }
  } catch {
    // クーポン取得失敗時は店舗ページ本体の表示を妨げない
  }
}

function resolveStoreCharImage(store) {
  const id = String(store?.storeId || sid || "").trim().toUpperCase();
  if (id === "C001") return "../assets/karino-milk-midcity.png";
  if (id === "C007") return "/store-app/img/char-nonnonya.png";
  if (store?.characterIconUrl) return store.characterIconUrl;
  const n = String(store?.characterName || "");
  if (n.includes("つつじ")) return "../assets/nasuno-tsutsuji-hd.png";
  if (n.includes("ちか")) return "../assets/otawara-chika.png";
  return "../assets/karino-milk-midcity.png";
}

async function applyStampCircleProgress(circleEl) {
  if (!circleEl) return;
  try {
    const headers = await getMemberAuthHeaders();
    if (!headers.Authorization) return;
    const res = await fetch("/api/goen-map/history", { headers, cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json().catch(() => ({}));
    const targetId = String(sid || "").trim().toUpperCase();
    let count = 0;
    const checkins = Array.isArray(data.checkins) ? data.checkins : (Array.isArray(data.history) ? data.history : []);
    for (const item of checkins) {
      if (String(item?.storeId || item?.shopId || item?.id || "").trim().toUpperCase() === targetId) count += 1;
    }
    if (Array.isArray(data.stamps)) {
      for (const st of data.stamps) {
        if (String(st?.storeId || st?.shopId || st?.id || "").trim().toUpperCase() === targetId) {
          const c = Number(st.count ?? st.visitCount ?? st.checkinCount ?? st.stamps);
          if (Number.isFinite(c) && c > count) count = c;
        }
      }
    }
    if (count >= 5) {
      circleEl.classList.add("is-complete");
      circleEl.innerHTML = "";
      const stampImg = image("../assets/goen-stamp-complete.jpg", "ご縁スタンプ5個達成");
      if (stampImg) circleEl.append(stampImg);
    } else if (count > 0) {
      circleEl.innerHTML = "";
      circleEl.append(el("span", `${count} / 5`, { class: "goen-store-stamp-hint" }));
    }
  } catch (_) {}
}

function renderStoreCardExchange(root, store) {
  const existing = document.getElementById("store-card-exchange-section");
  if (existing) existing.remove();

  const box = el("section", undefined, {
    id: "store-card-exchange-section",
    class: "panel",
    style: "margin:16px 0;padding:16px;border-radius:14px;border:2px solid #f59e0b;background:linear-gradient(135deg,#fffbeb,#fff7ed);",
  });
  box.append(el("h2", "🎴 ご縁カード交換（100P）", { style: "margin:0 0 8px;color:#b45309;" }));

  const preview = el("div", undefined, {
    style: "display:flex;align-items:center;gap:12px;background:#fff;border:1.5px dashed #f59e0b;border-radius:12px;padding:10px 12px;margin-bottom:12px;",
  });
  const charImg = image(resolveStoreCharImage(store), store.characterName || store.name);
  if (charImg) {
    charImg.style.cssText = "width:64px;height:64px;object-fit:contain;flex-shrink:0;";
    preview.append(charImg);
  }
  const info = el("div");
  info.append(
    el("div", store.characterName || "ご縁ガール", { style: "font-size:.8rem;font-weight:800;color:#b45309;" }),
    el("div", `${store.name} 限定ご縁カード`, { style: "font-size:1rem;font-weight:900;color:#0f172a;" }),
    el("div", "店頭スタッフに画面を見せて 100P で交換できます。", { style: "font-size:.8rem;color:#64748b;" }),
  );
  preview.append(info);
  box.append(preview);

  const msg = el("p", "", { style: "font-size:.88rem;font-weight:700;margin:8px 0 0;color:#4a353b;" });
  const btn = el("button", "🎴 100Pでご縁カードと交換する", {
    type: "button",
    class: "button",
    style: "background:#d97706;color:#fff;font-weight:800;width:100%;",
  });

  btn.onclick = () => {
    openCardExchangeModal(store, btn, msg);
  };

  box.append(btn, msg);
  root.append(box);
}

function openCardExchangeModal(store, triggerBtn, parentMsg) {
  const existing = document.getElementById("goen-card-exchange-modal");
  if (existing) existing.remove();

  const backdrop = el("div", undefined, {
    id: "goen-card-exchange-modal",
    class: "goen-card-modal-backdrop",
    role: "dialog",
    "aria-modal": "true",
    "aria-label": "ご縁カード交換 スタッフ確認",
  });

  const modal = el("div", undefined, { class: "goen-card-modal" });
  const head = el("div", undefined, { class: "goen-card-modal-head" });
  head.append(
    el("div", "🏪 店頭スタッフ確認画面", { class: "goen-card-modal-pill" }),
    el("h3", "✨ ご縁カード交換 ✨"),
  );

  const body = el("div", undefined, { class: "goen-card-modal-body" });
  const visual = el("div", undefined, { class: "goen-card-modal-visual" });
  const cImg = image(resolveStoreCharImage(store), store.characterName || store.name);
  if (cImg) visual.append(cImg);
  const storeInfoBox = el("div", undefined, { class: "goen-card-modal-store" });
  storeInfoBox.append(
    el("div", store.characterName || "ご縁ガール", { class: "char-name" }),
    el("div", `${store.name} 限定ご縁カード`, { class: "store-title" }),
    el("span", "🪙 100P 使用", { class: "goen-card-modal-pts" }),
  );
  visual.append(storeInfoBox);

  const staffBox = el("div", undefined, { class: "goen-card-staff-box" });
  staffBox.append(
    el("strong", "🏪 お店のスタッフ様へ"),
    document.createTextNode("お客様へご縁カードをお渡し後、下の「使用済みにする」ボタンを押してください（所持ポイントから100Pが使用済みになります）。"),
  );

  const actions = el("div", undefined, { class: "goen-card-modal-actions" });
  const useBtn = el("button", "✅ スタッフ確認：使用済みにする（100P）", {
    type: "button",
    class: "goen-card-btn-use",
  });
  const cancelBtn = el("button", "キャンセル（戻る）", {
    type: "button",
    class: "goen-card-btn-cancel",
  });
  const modalMsg = el("p", "", { class: "goen-card-modal-msg" });

  const closeModal = () => backdrop.remove();
  cancelBtn.onclick = closeModal;
  backdrop.addEventListener("click", (ev) => {
    if (ev.target === backdrop) closeModal();
  });

  useBtn.onclick = async () => {
    const authHeaders = await getMemberAuthHeaders();
    if (!authHeaders.Authorization) {
      modalMsg.style.color = "#dc2626";
      modalMsg.textContent = "⚠️ カードと交換するには会員ログインが必要です。";
      return;
    }
    useBtn.disabled = true;
    useBtn.textContent = "⏳ 使用済み処理中…";
    modalMsg.style.color = "#475569";
    modalMsg.textContent = "";
    try {
      const r = await fetch("/api/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ action: "redeem_card", storeId: sid, storeName: store.name }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok || !out.ok) throw new Error(out.error || "カード交換に失敗しました");

      const nowStr = new Intl.DateTimeFormat("ja-JP", {
        timeZone: "Asia/Tokyo",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date());

      if (triggerBtn) {
        triggerBtn.textContent = "✅ 使用済み（100P交換完了）";
        triggerBtn.style.background = "#16a34a";
        triggerBtn.disabled = true;
      }
      if (parentMsg) {
        parentMsg.style.color = "#15803d";
        parentMsg.textContent = `✅ ${nowStr} 使用済み（100P交換完了 / 残り ${Number(out.availablePoints || 0).toLocaleString()}P）`;
      }

      head.style.background = "linear-gradient(135deg, #10b981 0%, #059669 100%)";
      head.innerHTML = "";
      head.append(
        el("div", "🎉 交換完了", { class: "goen-card-modal-pill" }),
        el("h3", "使用済みになりました！"),
      );
      body.innerHTML = "";
      const stamp = el("div", undefined, { class: "goen-card-done-stamp" });
      stamp.append(
        el("span", "✅", { style: "font-size:30px;line-height:1;" }),
        el("span", "使用済み", { style: "font-size:16px;margin-top:4px;" }),
        el("span", nowStr, { style: "font-size:11px;color:#166534;margin-top:2px;" }),
      );
      body.append(
        stamp,
        el("p", `${store.name} 限定ご縁カード（100P）を使用済みにしました。`, {
          style: "margin:0 0 6px;font-size:14px;font-weight:900;color:#0f172a;",
        }),
        el("p", `残りポイント：${Number(out.availablePoints || 0).toLocaleString()}P`, {
          style: "margin:0 0 16px;font-size:13px;font-weight:800;color:#15803d;",
        }),
      );
      const doneBtn = el("button", "閉じる", {
        type: "button",
        class: "goen-card-btn-use",
      });
      doneBtn.onclick = closeModal;
      body.append(doneBtn);
    } catch (err) {
      useBtn.disabled = false;
      useBtn.textContent = "✅ スタッフ確認：使用済みにする（100P）";
      modalMsg.style.color = "#dc2626";
      modalMsg.textContent = "⚠️ " + (err?.message || "カード交換に失敗しました");
    }
  };

  actions.append(useBtn, cancelBtn);
  body.append(visual, staffBox, actions, modalMsg);
  modal.append(head, body);
  backdrop.append(modal);
  document.body.append(backdrop);
}

async function start() {
  try {
    let overridesResult;
    let storeAppExtra = null;
    let storeError = null;
    [store, settings, overridesResult, storeAppExtra] = await Promise.all([
      api("/stores/" + encodeURIComponent(sid)).catch((e) => { storeError = e; return null; }),
      api("/config").catch(() => ({ checkinsEnabled: false })),
      fetch("/.netlify/functions/store-wallpaper?type=store-overrides", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { overrides: {} })).catch(() => ({ overrides: {} })),
      fetch("/.netlify/functions/store-app?store=" + encodeURIComponent(sid), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    if (!store) {
      const cRes = await fetch("/api/coupons?storeId=" + encodeURIComponent(sid), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const c = cRes?.coupons?.[0];
      if (c) {
        store = {
          storeId: sid,
          name: c.storeName || sid,
          storeType: c.storeType || "referral",
          address: [c.prefecture, c.municipality].filter(Boolean).join(" "),
          category: "紹介店",
          description: "ご縁クーポン対象店舗です。",
          galleryImages: [],
          socialLinks: [],
          checkinEnabled: false,
        };
      } else {
        throw storeError || new Error("店舗情報が見つかりません");
      }
    }
    const ov = overridesResult?.overrides?.[sid];
    if (ov && !ov.deleted) store = { ...store, ...ov };
    if (store.storeId === "C003" && (store.name === "サクセス研究社" || String(store.description || "").includes("高福寺"))) {
      if (store.name === "サクセス研究社") store.name = "高野山真言宗 高福寺";
      if (!ov?.address && (!store.address || store.address.includes("上厚崎"))) {
        store.address = "栃木県那須郡那須町大字高久甲578";
      }
    }
    document.title = store.name + "｜GO!!縁マップ";
    const root = $("#store-content"),
      section = el("section", undefined, { class: "profile" });
    const panel = store.storeType === "panel";
    const mobile = isMobileStore(store);
    const hero = el("div", undefined, { class: "oshi-hero" });
    const heroCopy = el("div");
    heroCopy.append(
      el("span", panel ? "ご縁ガール設置店" : "紹介店", { class: "badge " + store.storeType }),
    );
    if (mobile) {
      heroCopy.append(el("span", "移動店舗", { class: "badge mobile-store" }));
    }
    const appStoreData = storeAppExtra?.store || {};
    const appInfo = appStoreData.storeInfo || {};
    const appLinks = appStoreData.links || {};
    const heroPhotoUrl = store.mainImageUrl || appStoreData.heroImage || "";

    // 1. トップヒーロー画像：設置店＝左：店舗横画像＋右：キャラ縦画像＆下にご縁スタンプ円枠 ／ 紹介店＝店舗画像のみ
    const heroMedia = el("div", undefined, {
      class: "goen-store-hero-media " + (panel ? "is-panel-store" : "is-referral-store"),
    });
    const photoWrap = el("div", undefined, { class: "goen-store-hero-photo" });
    if (heroPhotoUrl) {
      const landscape = image(heroPhotoUrl, store.name + "の正面入口（横写真）");
      if (landscape) photoWrap.append(landscape);
    }
    heroMedia.append(photoWrap);

    if (panel) {
      const side = el("div", undefined, { class: "goen-store-hero-side" });
      const charWrap = el("div", undefined, { class: "goen-store-char-wrap" });
      const charSrc = resolveStoreCharImage(store);
      const charImgEl = image(charSrc, store.characterName || "店舗キャラクター");
      if (charImgEl) charWrap.append(charImgEl);
      side.append(charWrap);
      heroMedia.append(side);
    }
    section.append(heroMedia);

    const descText = String(appStoreData.description || store.description || "").trim();
    heroCopy.append(
      el("h1", store.name),
      el("p", [mobile ? "移動店舗" : "", store.category, mobile ? "" : (appInfo.address || store.address)].filter(Boolean).join(" ・ "), { class: "place-meta" }),
    );
    if (descText && !descText.includes("【AI自動抽出モード】")) {
      heroCopy.append(
        el("p", descText, {
          class: "place-description",
          style: "margin:10px 0 0;font-size:13.5px;color:#334155;line-height:1.75;white-space:pre-wrap;",
        }),
      );
    }
    // 営業時間・定休日の親切表示（お出かけ前に一目で分かるよう店名直下に配置）
    const topHours = appInfo.hours || store.businessHours || "";
    const topClosed = appInfo.closedDays || store.closedDays || "";
    const holidayInfo = getTodayHolidayInfo(topClosed, topHours);
    if (topHours || topClosed) {
      const hBox = el("div", undefined, {
        style: holidayInfo.isClosedToday
          ? "margin:10px 0 0;padding:10px 12px;border-radius:12px;background:#fef2f2;border:1.5px solid #f87171;color:#991b1b;font-size:12.5px;line-height:1.6;"
          : "margin:10px 0 0;padding:9px 12px;border-radius:12px;background:#f0fdf4;border:1px solid #86efac;color:#166534;font-size:12.5px;line-height:1.6;",
      });
      if (holidayInfo.isClosedToday) {
        hBox.append(el("strong", `⚠️ 本日は定休日の可能性があります（定休日：${topClosed}）`, { style: "display:block;font-size:13px;margin-bottom:2px;" }));
      }
      const lineParts = [];
      if (topHours) lineParts.push(`🕒 営業時間：${topHours}`);
      if (topClosed) lineParts.push(`📅 定休日：${topClosed}`);
      hBox.append(el("div", lineParts.join(" ／ "), { style: "font-weight:700;" }));
      heroCopy.append(hBox);
    }
    hero.append(heroCopy);
    section.append(hero);

    const actions = el("nav", undefined, { class: "place-actions", "aria-label": "店舗の操作" });
    const resolvedWebsite = appLinks.officialUrl || store.websiteUrl;
    const resolvedGoogleMaps = mobile ? "" : (appLinks.googleMapUrl || store.googleMapsUrl);
    for (const [label, href] of [
      ["地図に戻る", "./"], ["チェックイン", "#checkin"], ["動画", "#store-videos"],
      ["公式サイト", resolvedWebsite],
      ["Googleマップ", resolvedGoogleMaps],
    ]) {
      if (href) {
        const external = href === resolvedWebsite || href === resolvedGoogleMaps;
        actions.append(el("a", label, {
          href, class: "button", ...(external ? { target: "_blank", rel: "noopener noreferrer" } : {}),
        }));
      }
    }
    section.append(actions);

    // 2. アプリでできること
    const benefits = el("section");
    benefits.append(el("h2", "アプリでできること"), el("p", panel
      ? "店頭パネルとGPSでチェックイン。初回300P・2回目以降は1日1回100P（店舗ごと）と店舗キャラクターカード・手がかりを獲得できます。"
      : "店頭QRでチェックイン。初回50Pとこのお店独自の謎解き手がかりを獲得でき、紹介店訪問履歴に記録されます（設置店と合わせて全体の謎を解こう！）。"));
    section.append(benefits);

    root.append(section);

    // 3. 設置店のみ：ご縁カード交換 ＋ 公式グッズ販売（既存決済は変更せず店頭販売情報のみ表示）
    if (panel) {
      renderStoreCardExchange(root, store);
      try {
        const pubRes = await fetch("/api/member-app/game/public", { cache: "no-store" });
        const pubData = pubRes.ok ? await pubRes.json().catch(() => null) : null;
        const goodsList =
          (Array.isArray(appStoreData.goods) && appStoreData.goods.length ? appStoreData.goods : null) ||
          (pubData?.panelStoreGoods && Array.isArray(pubData.panelStoreGoods[sid]) ? pubData.panelStoreGoods[sid] : []);
        if (goodsList.length) {
          const goodsSec = el("section", undefined, {
            id: "store-official-goods",
            class: "panel",
            style: "margin:16px 0;padding:16px;border-radius:14px;border:2px solid #fbcfe8;background:linear-gradient(135deg,#fff5f8,#ffffff);",
          });
          goodsSec.append(
            el("h2", "🛍️ ご縁ガール公式グッズ販売（店頭販売）", { style: "margin:0 0 6px;color:#be185d;" }),
            el("p", "設置店の店頭でお求めいただける公式グッズです（ゲーム内の仮想カードとは別の実物商品です）。", {
              style: "margin:0 0 12px;font-size:.82rem;color:#64748b;",
            })
          );
          const grid = el("div", undefined, { style: "display:grid;gap:10px;" });
          for (const g of goodsList) {
            const card = el("article", undefined, {
              style: "display:grid;grid-template-columns:76px 1fr;gap:10px;align-items:center;padding:10px;border-radius:12px;background:#fff;border:1px solid #f5d0da;",
            });
            const gImg = image(g.image || resolveStoreCharImage(store), g.name || "公式グッズ");
            if (gImg) {
              gImg.style.cssText = "width:76px;height:76px;object-fit:contain;border-radius:10px;background:#fff5f8;border:1px solid #fbcfe8;";
              card.append(gImg);
            }
            const body = el("div");
            if (g.category) {
              body.append(el("span", g.category, {
                style: "display:inline-block;font-size:.7rem;font-weight:800;background:#fce7f3;color:#be185d;padding:2px 7px;border-radius:999px;margin-bottom:4px;",
              }));
            }
            body.append(
              el("div", g.name || "", { style: "font-size:.95rem;font-weight:900;color:#0f172a;line-height:1.35;" }),
              el("div", `店頭価格：¥${Number(g.priceYen || 0).toLocaleString()}（税込）`, {
                style: "font-size:.88rem;font-weight:900;color:#db2777;margin:3px 0;",
              })
            );
            if (g.description) {
              body.append(el("p", g.description, { style: "margin:0;font-size:.78rem;color:#475569;line-height:1.45;" }));
            }
            card.append(body);
            grid.append(card);
          }
          goodsSec.append(grid);
          root.append(goodsSec);
        }
      } catch (_) {}
    }

    // 4. ご縁クーポン（チェックインの上）
    await renderStoreCoupon(root);

    // 5. チェックインの下エリア（① 動画 → ② 基本情報）
    const belowCheckin = $("#store-below-checkin") || root;
    belowCheckin.innerHTML = "";

    // 5-1. 動画（チェックインの下）
    const videos = el("section", undefined, { id: "store-videos", class: "oshi-videos" }),
      list = el("div", undefined, { class: "video-grid" });
    videos.append(el("h2", "🎬 ショート動画", { style: "margin:0 0 12px;" }), list);
    const v = await api("/stores/" + encodeURIComponent(sid) + "/videos").catch(() => ({ videos: [] }));
    const published = panel ? v.videos : v.videos.slice(0, 3);
    renderVideos(list, published, { inline: true });
    if (!published.length) list.append(el("p", "公開動画は準備中です。"));
    if (panel && v.next) videos.append(
      el("a", "すべての動画を見る", {
        href: "videos.html?id=" + encodeURIComponent(sid),
      }),
    );
    belowCheckin.append(videos);

    // 5-2. 今日のお知らせ（店舗管理ページからのリアルタイム投稿）
    const livePosts = Array.isArray(appStoreData.posts) ? appStoreData.posts : [];
    if (livePosts.length) {
      const newsSec = el("section", undefined, { class: "goen-portal-info-section" });
      newsSec.append(el("h2", "📢 最新のニュース・今日のお知らせ"));
      for (const p of livePosts.slice(0, 5)) {
        const card = el("article", undefined, {
          style: "padding:12px;margin-bottom:10px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;",
        });
        const dt = p.createdAt ? new Date(p.createdAt).toLocaleDateString("ja-JP") : (p.date || "");
        if (dt) card.append(el("div", `📅 ${dt}`, { style: "font-size:11.5px;color:#64748b;margin-bottom:6px;font-weight:700;" }));
        const pImg = p.photoDataUrl || p.imageUrl || "";
        if (pImg) {
          const imgEl = image(pImg, "お知らせ写真");
          if (imgEl) {
            imgEl.style.cssText = "width:100%;max-height:240px;object-fit:cover;border-radius:10px;margin-bottom:8px;display:block;";
            card.append(imgEl);
          }
        }
        card.append(el("p", p.text || p.body || "", { style: "margin:0;font-size:13.5px;color:#1e293b;line-height:1.65;white-space:pre-wrap;" }));
        newsSec.append(card);
      }
      belowCheckin.append(newsSec);
    }

    // 5-3. ピックアップ・おすすめ（店舗管理ページ登録の商品・見どころ）
    const liveHighlights = Array.isArray(appStoreData.highlights) ? appStoreData.highlights : [];
    if (liveHighlights.length) {
      const hlSec = el("section", undefined, { class: "goen-portal-info-section" });
      hlSec.append(el("h2", "✨ ピックアップ・おすすめ"));
      for (const h of liveHighlights) {
        const card = el("article", undefined, {
          style: "padding:12px;margin-bottom:10px;border-radius:12px;background:#f0fdf4;border:1px solid #bbf7d0;",
        });
        const hImg = h.photoDataUrl || h.imageUrl || "";
        if (hImg) {
          const imgEl = image(hImg, h.title || "おすすめ写真");
          if (imgEl) {
            imgEl.style.cssText = "width:100%;max-height:220px;object-fit:cover;border-radius:10px;margin-bottom:8px;display:block;";
            card.append(imgEl);
          }
        }
        const headRow = el("div", undefined, { style: "display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;" });
        headRow.append(el("strong", h.title || "", { style: "font-size:14.5px;color:#14532d;" }));
        if (h.badge) headRow.append(el("span", h.badge, { class: "goen-portal-kodawari-tag" }));
        card.append(headRow);
        if (h.summary) card.append(el("p", h.summary, { style: "margin:6px 0 0;font-size:13px;color:#334155;line-height:1.6;white-space:pre-wrap;" }));
        if (h.producer) card.append(el("div", `📌 ${h.producer}`, { style: "margin-top:6px;font-size:12px;font-weight:700;color:#166534;" }));
        hlSec.append(card);
      }
      belowCheckin.append(hlSec);
    }

    // 5-4. 店舗の情報（動画の下・ポータル形式の基本情報テーブル）
    const infoSec = el("section", undefined, { class: "goen-portal-info-section" });
    infoSec.append(el("h2", "📋 基本情報"));

    if (store.galleryImages.length) {
      const gallery = el("div", undefined, { class: "gallery", style: "margin-bottom:12px;" });
      for (const u of store.galleryImages)
        gallery.append(image(u, store.name + "の写真"));
      infoSec.append(gallery);
    }

    const table = el("table", undefined, { class: "goen-portal-info-table" });
    const tbody = el("tbody");
    const addRow = (label, valueOrNode) => {
      if (!valueOrNode) return;
      const tr = el("tr");
      tr.append(el("th", label));
      const td = el("td");
      if (typeof valueOrNode === "string") {
        td.textContent = valueOrNode;
      } else {
        td.append(valueOrNode);
      }
      tr.append(td);
      tbody.append(tr);
    };

    const finalAddress = appInfo.address || store.address || "";
    const finalAccess = appInfo.access || store.access || "";
    const finalPhone = appInfo.phone || store.phone || "";
    const finalHours = appInfo.hours || store.businessHours || "";
    const finalClosed = appInfo.closedDays || store.closedDays || "";
    const finalParking = appInfo.parking || (finalAccess.includes("駐車場") ? "あり" : "");
    const finalSns = appLinks.snsUrl || (store.socialLinks && store.socialLinks[0]) || "";
    const finalKodawari = String(appInfo.kodawari || "").trim();

    addRow("名称", store.name);
    if (appInfo.kana) addRow("フリガナ", appInfo.kana);
    if (store.category) addRow("ジャンル", store.category);
    if (mobile) addRow("営業形態", "移動店舗（場所非公開・イベント出店）");
    if (!mobile && finalAddress) addRow("住所", finalAddress);
    if (!mobile && finalAccess) addRow("アクセス", finalAccess);
    if (finalPhone) {
      const telClean = finalPhone.replace(/[^0-9+]/g, "");
      if (telClean) {
        addRow("電話番号", el("a", finalPhone, { href: "tel:" + telClean, style: "color:#15803d;font-weight:800;text-decoration:none;" }));
      } else {
        addRow("電話番号", finalPhone);
      }
    }
    if (finalHours) addRow("営業時間", finalHours);
    if (finalClosed) addRow("定休日", finalClosed);
    if (appInfo.smoking) addRow("禁煙・喫煙", appInfo.smoking);
    if (appInfo.creditCards) addRow("クレジットカード", appInfo.creditCards);
    if (appInfo.eMoney) addRow("電子マネー・その他", appInfo.eMoney);
    if (!mobile && finalParking) addRow("駐車場", finalParking);
    if (resolvedWebsite) {
      addRow("ホームページ", el("a", resolvedWebsite, { href: resolvedWebsite, target: "_blank", rel: "noopener noreferrer", style: "color:#15803d;font-weight:800;" }));
    }
    if (finalSns) {
      addRow("Instagram / SNS", el("a", socialLinkLabel(finalSns, 0) + " ↗", { href: finalSns, target: "_blank", rel: "noopener noreferrer", style: "color:#15803d;font-weight:800;" }));
    }
    if (finalKodawari) {
      addRow("こだわり", el("div", finalKodawari, { style: "white-space:pre-wrap;line-height:1.7;color:#1e293b;" }));
    } else if (store.features?.length) {
      addRow("こだわり", el("div", store.features.join("\n"), { style: "white-space:pre-wrap;line-height:1.7;color:#1e293b;" }));
    }

    table.append(tbody);
    infoSec.append(table);

    if (resolvedGoogleMaps) {
      const mapWrap = el("div", undefined, { class: "controls", style: "margin-top:12px;" });
      mapWrap.append(el("a", "🗺️ Googleマップで道順を見る ↗", {
        href: resolvedGoogleMaps,
        target: "_blank",
        rel: "noopener noreferrer",
        class: "button",
      }));
      infoSec.append(mapWrap);
    }
    belowCheckin.append(infoSec);
    const panelMissing = store.storeType === "panel" && store.panelReady !== true && !(store.checkinEnabled === true && store.wallpaperReady === true);
    const wallpaperMissing = store.storeType === "panel" && store.wallpaperReady !== true;
    $("#checkin-status").textContent =
      pointsLabel(store) +
      "。" +
      (panelMissing
        ? "照合用の完成パネル画像が未登録です。"
        : wallpaperMissing ? "チェックイン特典の壁紙は準備中です。"
        : !settings.checkinsEnabled || !store.checkinEnabled
        ? "ログインなしで撮影やQR読み取りを試せます。テストでポイントは付与されません。"
        : "会員ログイン後に現地で操作してください。");
    const isReferral = store.storeType === "referral";
    const checkinHeading = $("#checkin h2");
    if (isReferral) {
      if (checkinHeading) checkinHeading.textContent = "店のQRを読み取る";
      $("#checkin-button")?.remove();
      const scanBtn = $("#scan-qr");
      if (scanBtn) {
        scanBtn.hidden = false;
        scanBtn.style.display = "";
      }
    } else {
      if (checkinHeading) checkinHeading.textContent = "現地でチェックイン";
      $("#scan-qr")?.remove();
      const checkinBtn = $("#checkin-button");
      if (checkinBtn) {
        checkinBtn.hidden = false;
        checkinBtn.disabled = false;
        checkinBtn.style.display = "";
      }
    }
    if (isReferral && qrToken) {
      if (!window.GoenFirebase?.auth?.currentUser || !settings.checkinsEnabled) {
        $("#checkin-status").textContent = "テスト：店のQRから店舗ページを開けました。ポイントは付与していません。";
      } else {
        await submit({ qrToken });
      }
    }
  } catch (e) {
    $("#checkin-status").textContent = e.message;
  }
}
async function submit(body) {
  const button = $("#checkin-button");
  if (button) button.disabled = true;
  try {
    const result = await api("/checkin", {
      method: "POST",
      body: JSON.stringify({ storeId: sid, ...body }),
    });
    $("#checkin-status").textContent = result.duplicate
      ? "訪問済みです。ポイントの再付与はありません。"
      : result.awardedPoints +
        "Pを獲得しました！スタンプをご縁帳に記録しました。";
    if (result.wallpaperAwarded) {
      $("#checkin-status").append(" 壁紙を獲得しました。 ", el("a", "獲得した壁紙を見る", {href: "/member/#wallpaper", target: "_top"}));
    }
    qrToken = "";
  } catch (e) {
    $("#checkin-status").textContent =
      e.message + "。獲得履歴を確認してから再操作してください。";
  } finally {
    if (button) button.disabled = false;
  }
}
const reader = $("#checkin-reader");
const checkinStatus = $("#checkin-status");
const statusHome = checkinStatus.parentElement;
let readerGeneration = 0;

function openReader(title) {
  $("#reader-title").textContent = title;
  $("#reader-status").append(checkinStatus);
  if (!reader.open) reader.showModal();
  return ++readerGeneration;
}

function closeReader() {
  readerGeneration++;
  stop();
  $("#capture-panel").hidden = true;
  $("#capture-qr").hidden = true;
  $("#capture").value = "";
  $("#qr-image").value = "";
  delete window.goenCheckinGps;
  statusHome.insertBefore(checkinStatus, statusHome.querySelector(".controls"));
}
reader.addEventListener("close", closeReader);
$("#stop-camera").onclick = () => {
  closeReader();
  reader.close();
};
$("#checkin-button").onclick = async () => {
  if (!store) return;
  if (store.storeType === "referral") {
    if (!qrToken) {
      $("#scan-qr").click();
      return;
    }
    if (!window.GoenFirebase?.auth?.currentUser || !settings.checkinsEnabled) {
      $("#checkin-status").textContent = "テスト：店頭QRから店舗ページを開けました。ポイントは付与していません。";
      return;
    }
    await submit({ qrToken });
    return;
  }
  if (!navigator.geolocation) {
    $("#checkin-status").textContent =
      "位置情報に対応したブラウザーで操作してください。";
    return;
  }
  const generation = openReader("店頭のパネルを読み取る");
  checkinStatus.textContent = "位置情報を確認しています…";
  navigator.geolocation.getCurrentPosition(
    (p) => {
      if (generation !== readerGeneration || !reader.open) return;
      window.goenCheckinGps = {
        latitude: p.coords.latitude,
        longitude: p.coords.longitude,
        accuracy: p.coords.accuracy,
        timestamp: p.timestamp,
      };
      $("#capture-panel").hidden = false;
      $("#capture").setAttribute("aria-label", "店頭のパネルを撮影");
      $("#checkin-status").textContent =
        "位置情報を確認しました。下の写真選択から店頭パネル全体とロゴを撮影してください。";
    },
    () => {
      if (generation === readerGeneration && reader.open)
        checkinStatus.textContent = "位置情報を許可し、店舗の近くでお試しください。";
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
  );
};
$("#capture").onchange = async (e) => {
  const file = e.target.files[0];
  const generation = readerGeneration;
  if (!file) return;
  if (file.size > 12000000) {
    $("#checkin-status").textContent = "写真は12MB以下にしてください。";
    return;
  }
  try {
    const bitmap = await createImageBitmap(file),
      canvas = document.createElement("canvas"),
      scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    canvas.width = bitmap.width * scale;
    canvas.height = bitmap.height * scale;
    canvas
      .getContext("2d")
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    if (generation !== readerGeneration || !reader.open) return;
    if (!window.GoenFirebase?.auth?.currentUser || !settings.checkinsEnabled) {
      $("#checkin-status").textContent = "撮影と現在地取得のテストが完了しました。ポイントは付与していません。";
      return;
    }
    await submit({
      gps: window.goenCheckinGps,
      image: canvas.toDataURL("image/jpeg", 0.78),
    });
  } catch {
    $("#checkin-status").textContent =
      "写真を読み込めません。JPEGまたはPNGで撮影し直してください。";
  } finally {
    e.target.value = "";

  }
};
function stop() {
  clearTimeout(scanTimer);
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  const video = $("#qr-camera");
  video.srcObject = null;
  video.hidden = true;
}
window.addEventListener("pagehide", stop);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && stream) stop();
});

function acceptQr(raw) {
  let url;
  try { url = new URL(raw); } catch { return false; }
  if (url.origin !== "https://goengirl.com" || url.pathname !== "/goen-map/store.html" ||
      url.searchParams.get("id") !== sid || !/^#qr=[a-f0-9]{64}$/.test(url.hash)) return false;
  qrToken = url.hash.slice(4);
  closeReader();
  reader.close();
  if (!window.GoenFirebase?.auth?.currentUser || !settings.checkinsEnabled) {
    checkinStatus.textContent = "テスト：店のQRを読み取りました。ポイントは付与していません。";
  } else {
    checkinStatus.textContent = "店のQRを確認しました。チェックインを処理しています…";
    submit({ qrToken });
  }
  return true;
}

const qrCanvas = document.createElement("canvas");
function decodeQr(source, width, height) {
  if (!window.jsQR || !width || !height) return "";
  const scale = Math.min(1, 1280 / Math.max(width, height));
  qrCanvas.width = Math.max(1, Math.round(width * scale));
  qrCanvas.height = Math.max(1, Math.round(height * scale));
  const context = qrCanvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(source, 0, 0, qrCanvas.width, qrCanvas.height);
  const pixels = context.getImageData(0, 0, qrCanvas.width, qrCanvas.height);
  return window.jsQR(pixels.data, pixels.width, pixels.height)?.data || "";
}
$("#qr-image").onchange = async event => {
  const file = event.target.files[0];
  const generation = readerGeneration;
  if (!file) return;
  try {
    const bitmap = await createImageBitmap(file);
    let raw;
    try { raw = decodeQr(bitmap, bitmap.width, bitmap.height); }
    finally { bitmap.close(); }
    if (generation === readerGeneration && reader.open && !acceptQr(raw))
      checkinStatus.textContent = "この店舗のQRを読み取れませんでした。画像をご確認ください。";
  } catch {
    if (generation === readerGeneration && reader.open)
      checkinStatus.textContent = "QR画像を開けませんでした。";
  } finally {
    event.target.value = "";
  }
};

$("#scan-qr").onclick = async () => {
  const generation = openReader("店のQRを読み取る");
  $("#capture-qr").hidden = false;
  checkinStatus.textContent = "QRをカメラに映すか、QR画像を選んでください。";
  if (!navigator.mediaDevices?.getUserMedia) return;
  try {
    const camera = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } }, audio: false,
    });
    if (!reader.open || generation !== readerGeneration) {
      camera.getTracks().forEach(track => track.stop());
      return;
    }
    stream = camera;
    const video = $("#qr-camera");
    video.srcObject = camera;
    video.hidden = false;
    await video.play();
    async function scan() {
      if (stream !== camera || generation !== readerGeneration) return;
      if (video.readyState >= 2 && acceptQr(decodeQr(video, video.videoWidth, video.videoHeight))) return;
      scanTimer = setTimeout(scan, 350);
    }
    scan();
  } catch {
    if (generation !== readerGeneration) return;
    stop();
    checkinStatus.textContent = "カメラを利用できません。QR画像を選ぶこともできます。";
  }
};
start();
