import { api, el, image, renderVideos, pointsLabel, isMobileStore } from "./client.mjs?v=20261122y";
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
  if (store?.characterIconUrl) return store.characterIconUrl;
  const n = String(store?.characterName || "");
  if (n.includes("つつじ")) return "../assets/nasuno-tsutsuji-hd.png";
  if (n.includes("ちか")) return "../assets/otawara-chika.png";
  return "../assets/karino-milk.png";
}

function renderStoreCardExchange(root, store) {
  const existing = document.getElementById("store-card-exchange-section");
  if (existing) existing.remove();

  const box = el("section", undefined, {
    id: "store-card-exchange-section",
    class: "panel",
    style: "margin:16px 0;padding:16px;border-radius:14px;border:2px solid #f59e0b;background:linear-gradient(135deg,#fffbeb,#fff7ed);",
  });
  box.append(el("h2", "🎴 ご縁リアルカード交換（100P）", { style: "margin:0 0 8px;color:#b45309;" }));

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
    el("div", `${store.name} 限定リアルカード`, { style: "font-size:1rem;font-weight:900;color:#0f172a;" }),
    el("div", "店頭スタッフに画面を見せて 100P で交換できます。", { style: "font-size:.8rem;color:#64748b;" }),
  );
  preview.append(info);
  box.append(preview);

  const msg = el("p", "", { style: "font-size:.88rem;font-weight:700;margin:8px 0 0;color:#4a353b;" });
  const btn = el("button", "🎴 100Pでリアルカードと交換する", {
    type: "button",
    class: "button",
    style: "background:#d97706;color:#fff;font-weight:800;width:100%;",
  });

  btn.onclick = async () => {
    const authHeaders = await getMemberAuthHeaders();
    if (!authHeaders.Authorization) {
      msg.style.color = "#b91c1c";
      msg.textContent = "カードと交換するには会員ログインが必要です。";
      return;
    }
    if (!window.confirm(`${store.name} のご縁リアルカードと交換しますか？\n所持ポイントから 100P が使用済みになります。`)) {
      return;
    }
    btn.disabled = true;
    msg.style.color = "#4a353b";
    msg.textContent = "交換処理中...";
    try {
      const r = await fetch("/api/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ action: "redeem_card", storeId: sid, storeName: store.name }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok || !out.ok) throw new Error(out.error || "カード交換に失敗しました");
      btn.textContent = "✅ 交換済み（100P使用済み）";
      btn.style.background = "#16a34a";
      msg.style.color = "#15803d";
      msg.textContent = `100Pを使用済みにしてリアルカードと交換しました！（残りポイント: ${Number(out.availablePoints || 0).toLocaleString()}P）`;
    } catch (err) {
      btn.disabled = false;
      msg.style.color = "#b91c1c";
      msg.textContent = err?.message || "カード交換に失敗しました";
    }
  };

  box.append(btn, msg);
  const checkinEl = document.getElementById("checkin");
  if (checkinEl && checkinEl.parentElement) {
    checkinEl.parentElement.insertBefore(box, checkinEl);
  } else {
    root.append(box);
  }
}

async function start() {
  try {
    let overridesResult;
    let storeError = null;
    [store, settings, overridesResult] = await Promise.all([
      api("/stores/" + encodeURIComponent(sid)).catch((e) => { storeError = e; return null; }),
      api("/config").catch(() => ({ checkinsEnabled: false })),
      fetch("/.netlify/functions/store-wallpaper?type=store-overrides", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { overrides: {} })).catch(() => ({ overrides: {} })),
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
    heroCopy.append(
      el("h1", store.name),
      el("p", [mobile ? "移動店舗" : "", store.category, store.address].filter(Boolean).join(" ・ "), { class: "place-meta" }),
    );
    hero.append(heroCopy);
    if (panel && store.characterIconUrl) {
      const character = el("figure", undefined, { class: "oshi-character" });
      character.append(
        image(store.characterIconUrl, store.characterName || "店舗キャラクター", "store-character-icon"),
        el("figcaption", store.characterName || "店舗キャラクター"),
      );
      hero.append(character);
    }
    if (store.mainImageUrl || store.entrancePortraitUrl) {
      const photos = el("div", undefined, { class: "place-entrance-photos" });
      const landscape = image(store.mainImageUrl, store.name + "の正面入口（横写真）", "cover place-cover");
      const portrait = image(store.entrancePortraitUrl, store.name + "の正面入口（縦写真）", "cover place-portrait");
      if (landscape) photos.append(landscape);
      if (portrait) photos.append(portrait);
      section.append(photos);
    }
    section.append(hero);
    const actions = el("nav", undefined, { class: "place-actions", "aria-label": "店舗の操作" });
    for (const [label, href] of [
      ["地図に戻る", "./"], ["チェックイン", "#checkin"], ["動画", "#store-videos"],
      ["公式サイト", store.websiteUrl],
      ["Googleマップ", store.googleMapsUrl],
    ]) {
      if (href) {
        const external = href === store.websiteUrl || href === store.googleMapsUrl;
        actions.append(el("a", label, {
          href, class: "button", ...(external ? { target: "_blank", rel: "noopener noreferrer" } : {}),
        }));
      }
    }
    section.append(actions);
    const benefits = el("section");
    benefits.append(el("h2", "アプリでできること"), el("p", panel
      ? "店頭パネルとGPSでチェックイン。ポイントと店舗キャラクターの壁紙を獲得できます。"
      : "店頭QRでチェックイン。このお店での初回のみ50Pを獲得できます。"));
    section.append(benefits);
    if (store.galleryImages.length) {
      const gallery = el("section", undefined, { class: "gallery" });
      for (const u of store.galleryImages)
        gallery.append(image(u, store.name + "の写真"));
      section.append(gallery);
    }
    section.append(el("h2", "お店の紹介"), el("p", store.description || "紹介文は準備中です。"));
    const storeLinkEntries = [
      ["公式ホームページ", store.websiteUrl],
      ["Googleマップ", store.googleMapsUrl],
      ["ご予約", store.reservationUrl],
      ...(store.socialLinks || []).map((u, i) => [socialLinkLabel(u, i), u]),
    ].filter(([, url]) => Boolean(url));
    if (storeLinkEntries.length) {
      const introLinks = el("div", undefined, { class: "controls" });
      for (const [label, url] of storeLinkEntries) {
        introLinks.append(
          el("a", label, {
            href: url,
            target: "_blank",
            rel: "noopener noreferrer",
          }),
        );
      }
      section.append(introLinks);
    }
    if (store.features?.length) {
      const features = el("ul");
      for (const f of store.features) features.append(el("li", f));
      section.append(features);
    }
    if (store.access)
      section.append(el("h2", "アクセス"), el("p", store.access));
    const dl = el("dl");
    for (const [label, value] of [
      ...(mobile ? [["営業形態", "移動店舗（地図非掲載）"]] : []),
      ["住所", store.address],
      ["電話", store.phone],
      ["営業時間", store.businessHours],
      ["定休日", store.closedDays],
    ])
      if (value) {
        const row = el("div");
        row.append(el("dt", label), el("dd", value));
        dl.append(row);
      }
    section.append(dl);
    section.append(el("h2", "公式ホームページ・Googleマップ・SNS"));
    const links = el("div", undefined, { class: "controls" });
    for (const [label, url] of storeLinkEntries)
      links.append(
        el("a", label, {
          href: url,
          target: "_blank",
          rel: "noopener noreferrer",
        }),
      );
    section.append(links);
    root.append(section);
    await renderStoreCoupon(root);
    if (panel) renderStoreCardExchange(root, store);
    const videos = el("section", undefined, { id: "store-videos", class: "oshi-videos" }),
      list = el("div", undefined, { class: "video-grid" });
    videos.append(list);
    const v = await api("/stores/" + encodeURIComponent(sid) + "/videos").catch(() => ({ videos: [] }));
    const published = panel ? v.videos : v.videos.slice(0, 3);
    renderVideos(list, published, { inline: true });
    if (!published.length) list.append(el("p", "公開動画は準備中です。"));
    if (panel && v.next) videos.append(
      el("a", "すべての動画を見る", {
        href: "videos.html?id=" + encodeURIComponent(sid),
      }),
    );
    root.append(videos);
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
