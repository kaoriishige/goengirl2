import { api } from "../goen-map/client.mjs";
const $ = selector => document.querySelector(selector);
const panelFile = $("#company-reference-file");
const panelCanvas = $("#company-reference-preview");
const panelContext = panelCanvas.getContext("2d");
const panelHint = $("#company-reference-status");
const maxPanelDataLength = 1200000;
let panelData, panelGeneration = 0;
panelFile.onchange = async () => {
  const generation = ++panelGeneration;
  panelData = null;
  panelCanvas.hidden = true;
  panelHint.textContent = "店舗ロゴとご縁ガールロゴが入った完成画像を選んでください。";
  const file = panelFile.files[0];
  if (!file) return;
  if (!["image/jpeg", "image/png"].includes(file.type)) {
    panelHint.textContent = "JPEGまたはPNGを選択してください。";
    return;
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (generation !== panelGeneration) return;
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    panelCanvas.width = Math.max(1, Math.round(image.width * scale));
    panelCanvas.height = Math.max(1, Math.round(image.height * scale));
    panelContext.drawImage(image, 0, 0, panelCanvas.width, panelCanvas.height);
    for (const quality of [.86, .76, .66, .56, .46, .36]) {
      const compressed = panelCanvas.toDataURL("image/jpeg", quality);
      if (compressed.length <= maxPanelDataLength) {
        panelData = compressed;
        break;
      }
    }
    if (!panelData) {
      panelHint.textContent = "画像を登録できる容量まで自動調整できませんでした。";
      return;
    }
    panelCanvas.hidden = false;
    panelHint.textContent = "完成パネル画像を自動調整しました。店舗情報と一緒に登録できます。";
  } catch {
    if (generation === panelGeneration) panelHint.textContent = "画像を読み込めませんでした。";
  } finally {
    URL.revokeObjectURL(url);
  }
};

const checkinEnabledEl = () => $("#form-company-checkin-enabled");
const checkinRadiusEl = () => $("#form-company-checkin-radius");
const wallpaperUrlEl = () => $("#form-company-wallpaper-url");
const checkinStatusEl = () => $("#company-checkin-sync-status");
const composeBtnEl = () => $("#btn-compose-store-wallpaper");
const composeStatusEl = () => $("#company-wallpaper-compose-status");
const composedPreviewEl = () => $("#company-wallpaper-composed-preview");
const entranceFallbackEl = () => $("#company-entrance-portrait-fallback");

let existingStoreSetting = null, panelReadyFlag = false;
let currentStoreId = "", currentEntrancePortraitUrl = "", entranceFallbackDataUrl = "";
let pendingComposedWallpaperDataUrl = "";
let cachedFrameMeta = {
  accentColor: "#d97706",
  headerText: "GO!!縁マップ チェックイン特典",
  footerText: "ご来店ありがとうございます！",
  hasFrameImage: false,
};
let pendingFrameImageDataUrl = "", clearFrameImageFlag = false;

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src) && !src.startsWith(location.origin)) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("画像を読み込めませんでした: " + src));
    img.src = src;
  });
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("ファイルを読み込めませんでした。"));
    reader.readAsDataURL(file);
  });
}

async function loadWallpaperFrameSettings() {
  try {
    const r = await fetch("/api/store-wallpaper?type=frame", { cache: "no-store" });
    if (!r.ok) return;
    const j = await r.json();
    if (!j || !j.ok || !j.frame) return;
    cachedFrameMeta = j.frame;
    if ($("#wallpaper-frame-color")) $("#wallpaper-frame-color").value = j.frame.accentColor || "#d97706";
    if ($("#wallpaper-frame-header")) $("#wallpaper-frame-header").value = j.frame.headerText || "GO!!縁マップ チェックイン特典";
    if ($("#wallpaper-frame-footer")) $("#wallpaper-frame-footer").value = j.frame.footerText || "ご来店ありがとうございます！";
    const preview = $("#wallpaper-frame-preview-img");
    const note = $("#wallpaper-frame-img-note");
    if (preview) {
      if (j.frame.hasFrameImage) {
        preview.src = "/api/store-wallpaper?type=frame-image&t=" + Date.now();
        preview.style.display = "block";
        if (note) note.textContent = "枠画像登録済み";
      } else {
        preview.style.display = "none";
        if (note) note.textContent = "未設定時は標準デザイン枠を使用";
      }
    }
  } catch (_) {}
}

async function initWallpaperFrameEditor() {
  await loadWallpaperFrameSettings();
  const fileEl = $("#wallpaper-frame-file");
  const clearBtn = $("#btn-wallpaper-frame-clear-img");
  const saveBtn = $("#btn-save-wallpaper-frame");
  const statusEl = $("#wallpaper-frame-save-status");
  if (fileEl) {
    fileEl.onchange = async () => {
      const f = fileEl.files[0];
      if (!f) return;
      if (f.size > 4.2 * 1024 * 1024) {
        if (statusEl) statusEl.textContent = "枠画像は4MB以下のPNG/JPEG/WebPを選択してください。";
        fileEl.value = "";
        return;
      }
      pendingFrameImageDataUrl = await readFileAsDataUrl(f);
      clearFrameImageFlag = false;
      const preview = $("#wallpaper-frame-preview-img");
      if (preview) {
        preview.src = pendingFrameImageDataUrl;
        preview.style.display = "block";
      }
      if ($("#wallpaper-frame-img-note")) $("#wallpaper-frame-img-note").textContent = "新しい枠画像を選択中（保存で反映）";
    };
  }
  if (clearBtn) {
    clearBtn.onclick = () => {
      pendingFrameImageDataUrl = "";
      clearFrameImageFlag = true;
      if (fileEl) fileEl.value = "";
      if ($("#wallpaper-frame-preview-img")) $("#wallpaper-frame-preview-img").style.display = "none";
      if ($("#wallpaper-frame-img-note")) $("#wallpaper-frame-img-note").textContent = "枠画像をクリア予定（保存で反映）";
    };
  }
  if (saveBtn) {
    saveBtn.onclick = async () => {
      if (statusEl) statusEl.textContent = "保存中…";
      saveBtn.disabled = true;
      try {
        const res = await fetch("/api/store-wallpaper", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "save_frame",
            accentColor: $("#wallpaper-frame-color")?.value || "#d97706",
            headerText: $("#wallpaper-frame-header")?.value || "",
            footerText: $("#wallpaper-frame-footer")?.value || "",
            ...(pendingFrameImageDataUrl ? { frameImageDataUrl: pendingFrameImageDataUrl } : {}),
            ...(clearFrameImageFlag ? { clearFrameImage: true } : {}),
          }),
        });
        const j = await res.json();
        if (!res.ok || !j.ok) throw new Error(j.error || "保存に失敗しました");
        cachedFrameMeta = j.frame;
        pendingFrameImageDataUrl = "";
        clearFrameImageFlag = false;
        if (statusEl) statusEl.textContent = "✅ 基本枠デザインを保存しました！";
        await loadWallpaperFrameSettings();
      } catch (err) {
        if (statusEl) statusEl.textContent = "⚠️ " + err.message;
      } finally {
        saveBtn.disabled = false;
      }
    };
  }
}

async function resolveEntrancePortraitUrl(id) {
  if (entranceFallbackDataUrl) return entranceFallbackDataUrl;
  if (currentEntrancePortraitUrl) return currentEntrancePortraitUrl;
  if (!id) return "";
  try {
    const res = await fetch("/api/goen-map/stores", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const found = (data.stores || []).find((s) => s.storeId === id);
      if (found?.entrancePortraitUrl) {
        currentEntrancePortraitUrl = found.entrancePortraitUrl;
        return currentEntrancePortraitUrl;
      }
    }
  } catch (_) {}
  return "";
}

function resolveCharacterPortraitSrc() {
  const hiddenData = $("#form-company-char-img-data")?.value?.trim();
  if (hiddenData) return hiddenData;
  const previewImg = $("#company-panel-preview");
  const previewSrc = previewImg && previewImg.style.display !== "none" ? (previewImg.getAttribute("src") || "").trim() : "";
  if (previewSrc) return previewSrc;
  const charName = $("#form-company-character")?.value || "";
  if (charName.includes("みるく")) return "../assets/karino-milk.png";
  if (charName.includes("つつじ")) return "../assets/nasuno-tsutsuji.png";
  if (charName.includes("ちか")) return "../assets/otawara-chika.png";
  throw new Error("「公開用キャラクター画像」が未選択です。店舗のキャラクター画像を選択してから壁紙を作成してください。");
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function composeThreeLayerWallpaper() {
  const storeName = $("#form-company-name")?.value?.trim() || "ご縁ガール提携店";
  const bgSrc = await resolveEntrancePortraitUrl(currentStoreId);
  const charSrc = resolveCharacterPortraitSrc();
  const W = 900, H = 1600;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  // 1. 9:16 店舗正面画像 (cover) または未登録時の基本グラデーション背景
  if (bgSrc) {
    const bgImg = await loadImageElement(bgSrc);
    const bgScale = Math.max(W / bgImg.naturalWidth, H / bgImg.naturalHeight);
    const bw = bgImg.naturalWidth * bgScale, bh = bgImg.naturalHeight * bgScale;
    ctx.drawImage(bgImg, (W - bw) / 2, (H - bh) / 2, bw, bh);
  } else {
    const accentBg = cachedFrameMeta.accentColor || "#d97706";
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, "#fffbeb");
    bgGrad.addColorStop(0.55, "#fef3c7");
    bgGrad.addColorStop(1, accentBg);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);
  }

  // 下部を少し暗くグラデーション（キャラ・文字を見やすく）
  const grad = ctx.createLinearGradient(0, H * 0.55, 0, H);
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(15,23,42,0.58)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, H * 0.55, W, H * 0.45);

  // 2. キャラクター画像（パネル画像ではない）
  const charImg = await loadImageElement(charSrc);
  const maxCharW = W * 0.68, maxCharH = H * 0.54;
  const cScale = Math.min(maxCharW / charImg.naturalWidth, maxCharH / charImg.naturalHeight);
  const cw = charImg.naturalWidth * cScale, ch = charImg.naturalHeight * cScale;
  const cx = W - cw - 36;
  const cy = H - ch - 130;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.42)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.drawImage(charImg, cx, cy, cw, ch);
  ctx.restore();

  // 3. 基本枠デザイン（運営設定）
  const accent = cachedFrameMeta.accentColor || "#d97706";
  if (cachedFrameMeta.hasFrameImage) {
    try {
      const frameImg = await loadImageElement("/api/store-wallpaper?type=frame-image&t=" + Date.now());
      ctx.drawImage(frameImg, 0, 0, W, H);
    } catch (_) {}
  } else {
    ctx.save();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 18;
    drawRoundedRect(ctx, 22, 22, W - 44, H - 44, 38);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 4;
    drawRoundedRect(ctx, 36, 36, W - 72, H - 72, 28);
    ctx.stroke();
    ctx.restore();
  }

  // 上部バッジ
  const headerText = cachedFrameMeta.headerText || "GO!!縁マップ チェックイン特典";
  ctx.save();
  ctx.fillStyle = accent;
  drawRoundedRect(ctx, 64, 58, W - 128, 72, 36);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 30px 'Noto Sans JP', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(headerText, W / 2, 94);
  ctx.restore();

  // 下部店舗名＋メッセージ帯
  const footerText = cachedFrameMeta.footerText || "ご来店ありがとうございます！";
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  drawRoundedRect(ctx, 56, H - 170, W - 112, 110, 24);
  ctx.fill();
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 34px 'Noto Sans JP', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(storeName, W / 2, H - 122);
  ctx.fillStyle = accent;
  ctx.font = "bold 24px 'Noto Sans JP', sans-serif";
  ctx.fillText(footerText, W / 2, H - 82);
  ctx.restore();

  return canvas.toDataURL("image/jpeg", 0.88);
}

async function uploadComposedWallpaper(storeId, dataUrl) {
  const res = await fetch("/api/store-wallpaper", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "save_wallpaper", storeId, imageDataUrl: dataUrl }),
  });
  const j = await res.json();
  if (!res.ok || !j.ok) throw new Error(j.error || "特典壁紙の保存に失敗しました");
  return j.wallpaperUrl;
}

function initComposerHandlers() {
  const fallback = entranceFallbackEl();
  if (fallback) {
    fallback.onchange = async () => {
      const f = fallback.files[0];
      if (!f) return;
      entranceFallbackDataUrl = await readFileAsDataUrl(f);
      if (composeStatusEl()) composeStatusEl().textContent = "手動選択した9:16正面画像を使用します。「3要素で特典壁紙を作成」を押してください。";
    };
  }
  const btn = composeBtnEl();
  if (btn) {
    btn.onclick = async () => {
      btn.disabled = true;
      if (composeStatusEl()) composeStatusEl().textContent = "3要素（店舗正面9:16・キャラ・枠）を合成しています…";
      try {
        const dataUrl = await composeThreeLayerWallpaper();
        if (composedPreviewEl()) {
          composedPreviewEl().src = dataUrl;
          composedPreviewEl().style.display = "block";
        }
        if (currentStoreId) {
          const uploadedUrl = await uploadComposedWallpaper(currentStoreId, dataUrl);
          if (wallpaperUrlEl()) wallpaperUrlEl().value = uploadedUrl;
          pendingComposedWallpaperDataUrl = "";
          if (composeStatusEl()) composeStatusEl().textContent = "✅ 3要素合成壁紙を作成し、URLをセットしました（「保存」で店舗へ反映されます）。";
        } else {
          pendingComposedWallpaperDataUrl = dataUrl;
          if (composeStatusEl()) composeStatusEl().textContent = "✅ プレビューを作成しました（新規店舗の登録保存時に自動でアップロード・反映されます）。";
        }
      } catch (err) {
        if (composeStatusEl()) composeStatusEl().textContent = "⚠️ " + err.message;
      } finally {
        btn.disabled = false;
      }
    };
  }
  const clearWpBtn = $("#btn-clear-company-wallpaper-url");
  if (clearWpBtn) {
    clearWpBtn.onclick = () => {
      pendingComposedWallpaperDataUrl = "";
      if (wallpaperUrlEl()) wallpaperUrlEl().value = "";
      if (composedPreviewEl()) {
        composedPreviewEl().src = "";
        composedPreviewEl().style.display = "none";
      }
      if (composeStatusEl()) composeStatusEl().textContent = "壁紙URLをクリアしました。";
    };
  }
}

initWallpaperFrameEditor();
initComposerHandlers();

function extractPrefecture(address = "") {
  const m = String(address).trim().match(/^(東京都|北海道|(?:京都|大阪)府|.{2,3}県)/);
  return m ? m[1] : "栃木県";
}

function defaultWallpaperForCharacter(character = "") {
  if (character.includes("みるく")) return "https://goengirl.com/assets/touch/milk-moo.webp";
  if (character.includes("ちか")) return "https://goengirl.com/assets/touch/chika.webp";
  if (character.includes("つつじ")) return "https://goengirl.com/assets/touch/tsutsuji.webp";
  return "";
}

const savedRefImgEl = () => $("#company-reference-saved-img");
const savedRefNoImgEl = () => $("#company-reference-no-img");

function showReferenceThumb(src, fallbackLabel = "未登録") {
  const img = savedRefImgEl(), noImg = savedRefNoImgEl();
  if (!img || !noImg) return;
  if (!src) {
    img.src = "";
    img.style.display = "none";
    noImg.textContent = fallbackLabel;
    noImg.style.display = "block";
    return;
  }
  img.onload = () => {
    img.style.display = "block";
    noImg.style.display = "none";
  };
  img.onerror = () => {
    img.style.display = "none";
    noImg.textContent = fallbackLabel;
    noImg.style.display = "block";
  };
  img.src = src;
}

window.companyPanelReference = {
  reset() {
    existingStoreSetting = null;
    panelReadyFlag = false;
    currentStoreId = "";
    currentEntrancePortraitUrl = "";
    entranceFallbackDataUrl = "";
    pendingComposedWallpaperDataUrl = "";
    panelFile.value = "";
    panelFile.onchange();
    showReferenceThumb("", "未登録");
    if (entranceFallbackEl()) entranceFallbackEl().value = "";
    if (composedPreviewEl()) { composedPreviewEl().src = ""; composedPreviewEl().style.display = "none"; }
    if (composeStatusEl()) composeStatusEl().textContent = "";
    if (checkinEnabledEl()) checkinEnabledEl().checked = false;
    if (checkinRadiusEl()) checkinRadiusEl().value = "100";
    if (wallpaperUrlEl()) wallpaperUrlEl().value = "";
    if (checkinStatusEl()) checkinStatusEl().textContent = "";
  },
  async showSavedStatus(id) {
    this.reset();
    currentStoreId = id || "";
    const generation = panelGeneration;
    panelHint.textContent = "完成パネルの登録状態を確認しています…";
    try {
      const result = await api("/admin/stores/" + encodeURIComponent(id));
      if (generation !== panelGeneration) return;
      existingStoreSetting = result;
      panelReadyFlag = Boolean(result.panelReady);
      currentEntrancePortraitUrl = result.entrancePortraitUrl || "";
      panelHint.textContent = result.panelReady
        ? "完成パネル画像は登録済みです。差し替える場合だけ新しい画像を選んでください。"
        : "完成パネル画像は未登録です。登録する画像を選んでください。";
      if (result.panelReady) {
        showReferenceThumb("/api/store-wallpaper?type=panel-preview&storeId=" + encodeURIComponent(id) + "&t=" + Date.now(), "登録済");
      } else {
        showReferenceThumb("", "未登録");
      }
      if (checkinEnabledEl()) checkinEnabledEl().checked = result.checkinEnabled === true;
      if (checkinRadiusEl() && result.radius) checkinRadiusEl().value = String(result.radius);
      const currentCharName = ($("#form-company-character")?.value || "").trim();
      const charImgData = ($("#form-company-char-img-data")?.value || "").trim();
      const hasCustomCharImg = charImgData.startsWith("data:image/") || (charImgData && !/karino-milk|nasuno-tsutsuji|otawara-chika/i.test(charImgData));
      const rawWp = (result.wallpaperUrl || "").trim();
      const isLegacyDefaultWp = /^https:\/\/goengirl\.com\/assets\/touch\/(milk-moo|tsutsuji|chika)\.webp$/i.test(rawWp);
      const isMismatchedWp = isLegacyDefaultWp && (
        hasCustomCharImg ||
        (rawWp.endsWith("/milk-moo.webp") && !currentCharName.includes("みるく")) ||
        (rawWp.endsWith("/tsutsuji.webp") && !currentCharName.includes("つつじ")) ||
        (rawWp.endsWith("/chika.webp") && !currentCharName.includes("ちか"))
      );
      const effectiveWp = isMismatchedWp ? "" : rawWp;
      if (wallpaperUrlEl()) wallpaperUrlEl().value = effectiveWp;
      if (effectiveWp && composedPreviewEl()) {
        composedPreviewEl().src = effectiveWp;
        composedPreviewEl().style.display = "block";
      } else if (composedPreviewEl()) {
        composedPreviewEl().src = "";
        composedPreviewEl().style.display = "none";
      }
      if (composeStatusEl()) {
        const portraitOk = Boolean(currentEntrancePortraitUrl);
        composeStatusEl().textContent = isMismatchedWp
          ? "⚠️ 以前の別キャラクター壁紙URLを解除しました。「3要素で特典壁紙を作成」を押して保存してください。"
          : portraitOk
            ? "✅ 提携ポータル登録の9:16店舗正面画像を読み込みました。「3要素で特典壁紙を作成」を押せます。"
            : "※ ポータル側の9:16正面画像が未登録の場合は、「正面9:16画像を手動選択」から指定できます。";
      }
      if (checkinStatusEl()) {
        checkinStatusEl().textContent = result.checkinEnabled
          ? `現在：チェックイン有効（公開状態: ${result.status || "published"} / 距離 ${result.radius || 100}m）`
          : "現在：チェックイン未有効（チェックを入れて保存すると有効になります）";
      }
    } catch {
      if (generation === panelGeneration) {
        panelHint.textContent = "登録状態を確認できませんでした。差し替える場合は画像を選んでください。";
        if (checkinStatusEl()) checkinStatusEl().textContent = "";
      }
    }
  },
  selected: () => !!panelFile.files.length,
  validate() {
    if (!panelData) throw Error("完成パネル画像を選択してください。");
  },
  async save(id, company) {
    this.validate();
    const savedImageData = panelData;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    try {
      await api("/admin/stores/" + encodeURIComponent(id) + "/panel-image", {
        method: "POST",
        signal: controller.signal,
        body: JSON.stringify({
          image: savedImageData,
          registration: { name: company.name, address: company.address, category: company.industry },
        }),
      });
      panelReadyFlag = true;
      fetch("/api/store-wallpaper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_panel_preview", storeId: id, imageDataUrl: savedImageData }),
      }).catch(() => {});
      showReferenceThumb(savedImageData, "登録済");
    } catch (error) {
      if (controller.signal.aborted)
        throw new Error("画像の送信結果を確認できませんでした。時間をおいて再試行してください。");
      throw error;
    } finally {
      clearTimeout(timeout);
    }
    panelFile.value = "";
    panelData = null;
    panelCanvas.hidden = true;
    panelHint.textContent = "完成パネル画像を登録しました。";
  },
  async saveCheckinSettings(id, company) {
    if (pendingComposedWallpaperDataUrl) {
      const uploadedUrl = await uploadComposedWallpaper(id, pendingComposedWallpaperDataUrl);
      if (wallpaperUrlEl()) wallpaperUrlEl().value = uploadedUrl;
      pendingComposedWallpaperDataUrl = "";
    }
    const enabled = Boolean(checkinEnabledEl()?.checked);
    if (!enabled && !existingStoreSetting && !(wallpaperUrlEl()?.value || "").trim()) return null;
    if (enabled && !panelReadyFlag && !panelData) {
      throw new Error("チェックインを有効化するには「照合用の完成パネル画像（非公開）」を選択して一緒に保存してください。");
    }
    if (enabled && !(wallpaperUrlEl()?.value || "").trim()) {
      try {
        const autoDataUrl = await composeThreeLayerWallpaper();
        const uploadedUrl = await uploadComposedWallpaper(id, autoDataUrl);
        if (wallpaperUrlEl()) wallpaperUrlEl().value = uploadedUrl;
        if (composedPreviewEl()) {
          composedPreviewEl().src = uploadedUrl;
          composedPreviewEl().style.display = "block";
        }
      } catch (_) {}
    }
    const radiusVal = Math.max(10, Math.min(250, Number(checkinRadiusEl()?.value) || 100));
    const wallpaperVal = (wallpaperUrlEl()?.value || "").trim();
    const base = existingStoreSetting || {};
    const payload = {
      ...base,
      storeId: id,
      sourceCollection: base.sourceCollection || "stores",
      storeType: "panel",
      status: enabled ? "published" : (base.status || "draft"),
      latitude: Number.isFinite(Number(company.lat)) ? Number(company.lat) : Number(base.latitude),
      longitude: Number.isFinite(Number(company.lng)) ? Number(company.lng) : Number(base.longitude),
      region: base.region || extractPrefecture(company.address),
      publicPhone: base.publicPhone || "",
      publicDescription: base.publicDescription || `${company.name}（${company.industry || "提携店"}）`,
      characterName: (company.character || "").trim() || base.characterName || "",
      wallpaperUrl: wallpaperVal,
      radius: radiusVal,
      maxAccuracy: Number(base.maxAccuracy) || 100,
      checkinEnabled: enabled,
      downgradeAcknowledged: Boolean(base.downgradeAcknowledged),
    };
    const res = await api("/admin/stores/" + encodeURIComponent(id), {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    existingStoreSetting = { ...payload, ...res };
    if (checkinStatusEl()) {
      checkinStatusEl().textContent = enabled
        ? "✅ チェックインを有効化しました（公開状態: published）。"
        : "チェックイン設定を保存しました（無効）。";
    }
    return res;
  },
};
