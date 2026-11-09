import { api, el, image, renderVideos, pointsLabel } from "./client.mjs?v=video-thumbnails";
const $ = (s) => document.querySelector(s),
  sid = new URLSearchParams(location.search).get("id");
let store,
  settings,
  qrToken = "",
  stream = null,
  scanTimer = null;
if (location.hash.startsWith("#qr=")) {
  qrToken = location.hash.slice(4);
  history.replaceState(
    null,
    "",
    location.pathname + location.search + "#checkin",
  );
}
async function start() {
  try {
    [store, settings] = await Promise.all([
      api("/stores/" + encodeURIComponent(sid)),
      api("/config"),
    ]);
    document.title = store.name + "｜GO!!縁マップ";
    const root = $("#store-content"),
      section = el("section", undefined, { class: "profile" });
    const panel = store.storeType === "panel";
    const hero = el("div", undefined, { class: "oshi-hero" });
    const heroCopy = el("div");
    heroCopy.append(
      el("span", panel ? "ご縁ガール設置店" : "紹介店", { class: "badge " + store.storeType }),
      el("h1", store.name),
      el("p", [store.category, store.address].filter(Boolean).join(" ・ "), { class: "place-meta" }),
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
    if (store.mainImageUrl)
      section.append(image(store.mainImageUrl, store.name + "の写真", "cover place-cover"));
    section.append(hero);
    const actions = el("nav", undefined, { class: "place-actions", "aria-label": "店舗の操作" });
    for (const [label, href] of [
      ["地図に戻る", "./"], ["チェックイン", "#checkin"], ["動画", "#store-videos"],
      ["公式サイト", store.websiteUrl],
    ]) {
      if (href) actions.append(el("a", label, {
        href, class: "button", ...(href === store.websiteUrl ? { target: "_blank", rel: "noopener noreferrer" } : {}),
      }));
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
    if (store.features?.length) {
      const features = el("ul");
      for (const f of store.features) features.append(el("li", f));
      section.append(features);
    }
    if (store.access)
      section.append(el("h2", "アクセス"), el("p", store.access));
    const dl = el("dl");
    for (const [label, value] of [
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
    section.append(el("h2", "公式ホームページ・SNS"));
    const links = el("div", undefined, { class: "controls" });
    for (const [label, url] of [
      ["公式ホームページ", store.websiteUrl],
      ["ご予約", store.reservationUrl],
      ...store.socialLinks.map((u, i) => ["SNS " + (i + 1), u]),
    ])
      if (url)
        links.append(
          el("a", label, {
            href: url,
            target: "_blank",
            rel: "noopener noreferrer",
          }),
        );
    section.append(links);
    root.append(section);
    const videos = el("section", undefined, { id: "store-videos", class: "oshi-videos" }),
      list = el("div", undefined, { class: "video-grid" });
    videos.append(list);
    const v = await api("/stores/" + encodeURIComponent(sid) + "/videos");
    const published = panel ? v.videos : v.videos.slice(0, 3);
    renderVideos(list, published, { inline: true });
    if (!published.length) list.append(el("p", "公開動画は準備中です。"));
    if (panel && v.next) videos.append(
      el("a", "すべての動画を見る", {
        href: "videos.html?id=" + encodeURIComponent(sid),
      }),
    );
    root.append(videos);
    const panelMissing = store.storeType === "panel" && store.panelReady !== true;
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
    $("#checkin-button").disabled = false;
    $("#scan-qr").hidden = store.storeType !== "referral";
  } catch (e) {
    $("#checkin-status").textContent = e.message;
  }
}
async function submit(body) {
  const button = $("#checkin-button");
  button.disabled = true;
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
    button.disabled = false;
  }
}
$("#checkin-button").onclick = async () => {
  if (!store) return;
  if (store.storeType === "referral") {
    if (!qrToken) {
      $("#checkin-status").textContent =
        "店頭QRコードを読み取って、このページを開いてください。";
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
  $("#checkin-status").textContent = "位置情報を確認しています…";
  navigator.geolocation.getCurrentPosition(
    (p) => {
      window.goenCheckinGps = {
        latitude: p.coords.latitude,
        longitude: p.coords.longitude,
        accuracy: p.coords.accuracy,
        timestamp: p.timestamp,
      };
      $("#capture").hidden = false;
      $("#capture").setAttribute("aria-label", "店頭のパネルを撮影");
      $("#checkin-status").textContent =
        "位置情報を確認しました。下の写真選択から店頭パネル全体とロゴを撮影してください。";
    },
    () =>
      ($("#checkin-status").textContent =
        "位置情報を許可し、店舗の近くでお試しください。"),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
  );
};
$("#capture").onchange = async (e) => {
  const file = e.target.files[0];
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
    e.target.hidden = true;
    delete window.goenCheckinGps;
  }
};
function stop() {
  clearTimeout(scanTimer);
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  $("#qr-camera").hidden = true;
  $("#stop-camera").hidden = true;
}
$("#stop-camera").onclick = stop;
window.addEventListener("pagehide", stop);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stop();
});
$("#scan-qr").onclick = async () => {
  if (!window.BarcodeDetector) {
    $("#checkin-status").textContent =
      "スマートフォン標準カメラで店頭QRを読み取り、リンクを開いてください。";
    return;
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false,
    });
    const video = $("#qr-camera");
    video.srcObject = stream;
    video.hidden = false;
    $("#stop-camera").hidden = false;
    await video.play();
    const detector = new BarcodeDetector({ formats: ["qr_code"] });
    async function scan() {
      if (!stream) return;
      try {
        const codes = await detector.detect(video);
        for (const code of codes) {
          const u = new URL(code.rawValue);
          if (
            u.origin === "https://goengirl.com" &&
            u.pathname === "/goen-map/store.html" &&
            u.searchParams.get("id") === sid &&
            /^#qr=[a-f0-9]{64}$/.test(u.hash)
          ) {
            qrToken = u.hash.slice(4);
            stop();
            $("#checkin-status").textContent =
              "店頭QRを確認しました。チェックインボタンで確定してください。";
            return;
          }
        }
        scanTimer = setTimeout(scan, 350);
      } catch {
        stop();
        $("#checkin-status").textContent =
          "QRを読み取れません。標準カメラでお試しください。";
      }
    }
    scan();
  } catch {
    stop();
    $("#checkin-status").textContent =
      "カメラを利用できません。許可設定を確認してください。";
  }
};
start();
