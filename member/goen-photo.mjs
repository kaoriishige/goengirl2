/**
 * ご縁フォト（全画面ARキャラクター記念撮影スタジオ）
 * - ステップ1：全店舗キャラクター一覧から選ぶ（店舗が増えたら自動反映・検索＆県フィルター対応）
 * - ステップ2：選んだら即「全画面ARカメラ」へ移行（画面上に余計な文字を出さないスッキリUI）
 * - 2段のかわいい日付ロゴ（店舗名・キャラ名 ／ ご縁フォト ♡ 日付）
 * - 操作ボタン類は撮影写真に一切写り込まず、背景＋キャラ＋（ON時）2段日付ロゴのみ高画質保存
 */

const STORE_OVERRIDES_URL = "/.netlify/functions/store-wallpaper?type=store-overrides";
const MAP_STORES_URL = "/api/goen-map/stores";
const BRAND_LOGO_URL = "../assets/goen-photo-logo.png";

let modalEl = null;
let stream = null;
let facingMode = "environment"; // "environment" (外カメラ) | "user" (内カメラ)
let characters = [];
let selectedChar = null;
let charImgObj = null;
let logoImgObj = null;
let bgImageObj = null;
let activePref = "ALL";
let searchQuery = "";
let adjustPanelOpen = false;
let activeFrameId = "none";
let currentPhotoTier = "basic"; // "basic" | "plus" | "premium"
let currentPhotoQuota = { used: 0, limit: 3, remaining: 3 };
let photoMemberLoggedIn = false;

function getGuestPhotoKey() {
  const jst = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  return `goen_photo_daily_${jst}`;
}
function getGuestPhotoUsed() {
  try { return Number(localStorage.getItem(getGuestPhotoKey())) || 0; } catch { return 0; }
}
function incGuestPhotoUsed() {
  const next = getGuestPhotoUsed() + 1;
  try { localStorage.setItem(getGuestPhotoKey(), String(next)); } catch {}
  return next;
}
function updatePhotoQuotaBadge() {
  const badge = modalEl?.querySelector("#gp-quota-badge");
  if (!badge) return;
  const used = photoMemberLoggedIn ? currentPhotoQuota.used : getGuestPhotoUsed();
  const limit = photoMemberLoggedIn ? currentPhotoQuota.limit : 3;
  const remaining = Math.max(0, limit - used);
  badge.textContent = `📷 今日の残り撮影：${remaining} / ${limit}回`;
}

const PHOTO_FRAMES = [
  { id: "none", label: "基本（枠なし）", tier: "basic", border: "", accent: "", badge: "" },
  { id: "sakura", label: "🌸 さくら枠（480円〜）", tier: "plus", border: "#f472b6", accent: "#fbcfe8", badge: "🌸 ご縁フォト" },
  { id: "gold", label: "✨ ゴールド枠（480円〜）", tier: "plus", border: "#f59e0b", accent: "#fde68a", badge: "✨ NASU GOEN" },
  { id: "starry", label: "🌌 那須星空（980円）", tier: "premium", border: "#6366f1", accent: "#c7d2fe", badge: "🌌 プレミアム記念" },
  { id: "miyabi", label: "🏮 雅プレミアム（980円）", tier: "premium", border: "#be123c", accent: "#fda4af", badge: "🏮 縁musubi PREMIUM" },
];

const TIER_LEVEL = { basic: 0, plus: 1, premium: 2 };
function isFrameUnlocked(frame) {
  return (TIER_LEVEL[currentPhotoTier] || 0) >= (TIER_LEVEL[frame.tier] || 0);
}

window.addEventListener("goen:member-state", (ev) => {
  const st = ev?.detail?.state;
  photoMemberLoggedIn = Boolean(st && st.memberId);
  const plan = st?.plan || "free";
  currentPhotoTier = st?.photoFrameTier || (plan === "cocreation" ? "premium" : plan === "supporter" ? "plus" : "basic");
  if (st?.photo) {
    currentPhotoQuota = {
      used: Number(st.photo.used) || 0,
      limit: Number(st.photo.limit) || (plan === "cocreation" ? 50 : plan === "supporter" ? 15 : 3),
      remaining: Number(st.photo.remaining) || 0,
    };
  }
  if (modalEl) {
    renderFrameChoices();
    updatePhotoQuotaBadge();
  }
});

const pose = {
  x: 0.65,
  y: 0.58,
  scale: 0.60,
  flipX: false,
  showStamp: true,
};

let lastCapturedBlob = null;
let lastCapturedFile = null;
let lastCapturedUrl = "";

function dataUrlToBlobSync(dataUrl) {
  const parts = dataUrl.split(",");
  const mime = (parts[0].match(/:(.*?);/) || [])[1] || "image/jpeg";
  const bin = atob(parts[1] || "");
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parsePrefecture(addr) {
  const s = String(addr || "").trim();
  const m = s.match(/^(東京都|北海道|(?:京都|大阪)府|.{2,3}県)/);
  return m ? m[1] : "その他";
}

function resolveCharImageUrl(store) {
  const sid = String(store?.storeId || "").trim().toUpperCase();
  if (sid === "C004") return "img/main-otawara-chika.png?v=20270102";
  if (sid === "C005") return "img/char-c005-nasuraizu.png?v=20270102";
  if (sid === "C006") return "img/char-c006-nasuyama.png?v=20270102";
  if (sid === "C007") return "img/char-c007-nonnonya.png?v=20270102";
  let raw = String(store?.characterIconUrl || "").trim();
  if (!raw) return "";
  if (raw.startsWith("https://goengirl.com/")) {
    raw = raw.slice("https://goengirl.com".length);
  }
  if (raw.startsWith("http://") || raw.startsWith("https://") || raw.startsWith("/") || raw.startsWith("data:")) {
    return raw;
  }
  return `../${raw.replace(/^\.?\//, "")}`;
}

async function fetchCharacters() {
  const [storesRes, overridesRes] = await Promise.all([
    fetch(MAP_STORES_URL, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { stores: [] }))
      .catch(() => ({ stores: [] })),
    fetch(STORE_OVERRIDES_URL, { cache: "no-store" })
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
    if (s.storeId === "C003" && s.name === "サクセス研究社" && String(s.description || "").includes("高福寺")) {
      s.name = "高野山真言宗 高福寺";
    }
    const img = resolveCharImageUrl(s);
    if (!img) continue;
    const charName = s.characterName || "店舗キャラクター";
    const storeName = s.name || s.storeId;
    list.push({
      storeId: s.storeId,
      storeName,
      charName,
      prefecture: parsePrefecture(s.address),
      displayName: `${storeName}（${charName}）`,
      image: img,
    });
  }

  characters = list;
  return characters;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => {
      const img2 = new Image();
      img2.onload = () => resolve(img2);
      img2.onerror = reject;
      img2.src = src;
    };
    img.src = src;
  });
}

function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

function getStampLines(ch) {
  if (!ch) return { line1: "", line2: "" };
  return {
    line1: `🌸 ${ch.storeName}（${ch.charName}）`,
    line2: `✨ ご縁フォト ♡ ${getTodayStr()}`,
  };
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function stopCamera() {
  if (stream) {
    stream.getTracks().forEach((t) => {
      try { t.stop(); } catch (_) {}
    });
    stream = null;
  }
}

async function startCamera() {
  stopCamera();
  bgImageObj = null;
  const video = modalEl?.querySelector("#gp-video");
  const bgImg = modalEl?.querySelector("#gp-bg-photo");
  if (!video) return;

  if (bgImg) bgImg.hidden = true;
  video.hidden = false;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return;
  }

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 1280 },
        height: { ideal: 1920 },
      },
      audio: false,
    });
    video.srcObject = stream;
    video.style.transform = facingMode === "user" ? "scaleX(-1)" : "none";
    await video.play().catch(() => {});
  } catch (_) {
    // カメラ未許可でも「🖼️」ボタンから背景写真合成が可能
  }
}

function setAdjustPanel(open) {
  adjustPanelOpen = Boolean(open);
  const panel = modalEl?.querySelector("#gp-adjust-panel");
  const btn = modalEl?.querySelector("#gp-adjust-btn");
  if (panel) panel.hidden = !adjustPanelOpen;
  if (btn) {
    btn.style.background = adjustPanelOpen ? "rgba(244,114,182,0.92)" : "rgba(15,23,42,0.58)";
    btn.style.borderColor = adjustPanelOpen ? "#fbcfe8" : "rgba(255,255,255,0.4)";
  }
}

function updateOverlayTransform() {
  if (!modalEl) return;
  const stage = modalEl.querySelector("#gp-stage");
  const charWrap = modalEl.querySelector("#gp-char-overlay");
  const stampEl = modalEl.querySelector("#gp-stamp-overlay");
  if (!stage || !charWrap) return;

  const rect = stage.getBoundingClientRect();
  const baseH = Math.max(160, Math.min(rect.width, rect.height) * pose.scale * 1.4);
  charWrap.style.left = `${pose.x * 100}%`;
  charWrap.style.top = `${pose.y * 100}%`;
  charWrap.style.height = `${baseH}px`;
  charWrap.style.transform = `translate(-50%, -50%) scaleX(${pose.flipX ? -1 : 1})`;

  if (stampEl) {
    stampEl.hidden = !pose.showStamp;
    if (selectedChar) {
      const { line1, line2 } = getStampLines(selectedChar);
      stampEl.innerHTML = `
        <div style="font-size:11.5px;font-weight:900;color:#9d174d;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(line1)}</div>
        <div style="font-size:10.5px;font-weight:800;color:#db2777;line-height:1.3;margin-top:1px;">${escapeHtml(line2)}</div>
      `;
    }
  }
}

function showPickerStep() {
  stopCamera();
  setAdjustPanel(false);
  if (!modalEl) return;
  modalEl.querySelector("#gp-step-picker").hidden = false;
  modalEl.querySelector("#gp-step-camera").hidden = true;
  modalEl.querySelector("#gp-result-overlay").hidden = true;
}

async function enterCameraStep(ch) {
  selectedChar = ch;
  if (!modalEl) return;
  modalEl.querySelector("#gp-step-picker").hidden = true;
  modalEl.querySelector("#gp-step-camera").hidden = false;
  modalEl.querySelector("#gp-result-overlay").hidden = true;
  setAdjustPanel(false);

  const imgEl = modalEl.querySelector("#gp-char-img");
  if (imgEl) imgEl.hidden = true;

  await Promise.all([
    startCamera(),
    logoImgObj
      ? Promise.resolve()
      : loadImage(BRAND_LOGO_URL)
          .then((img) => { logoImgObj = img; })
          .catch(() => {}),
    loadImage(ch.image)
      .then((img) => {
        charImgObj = img;
        if (imgEl) {
          imgEl.src = ch.image;
          imgEl.hidden = false;
        }
        updateOverlayTransform();
      })
      .catch(() => {
        charImgObj = null;
      }),
  ]);
  updateOverlayTransform();
}

function renderPickerGrid() {
  if (!modalEl) return;
  const prefBar = modalEl.querySelector("#gp-pref-bar");
  const grid = modalEl.querySelector("#gp-picker-grid");
  const countEl = modalEl.querySelector("#gp-picker-count");
  if (!grid) return;

  const prefs = [...new Set(characters.map((c) => c.prefecture))];
  if (prefBar) {
    if (prefs.length > 1) {
      prefBar.hidden = false;
      prefBar.innerHTML = "";
      ["ALL", ...prefs].forEach((p) => {
        const b = document.createElement("button");
        b.type = "button";
        const active = activePref === p;
        b.textContent = p === "ALL" ? `すべて (${characters.length})` : p;
        b.style.cssText = `padding:5px 12px;border-radius:999px;font-size:12px;font-weight:800;cursor:pointer;border:1.5px solid ${active ? "#f59e0b" : "rgba(255,255,255,0.25)"};background:${active ? "#f59e0b" : "rgba(255,255,255,0.1)"};color:${active ? "#0f172a" : "#fff"};white-space:nowrap;`;
        b.onclick = () => {
          activePref = p;
          renderPickerGrid();
        };
        prefBar.appendChild(b);
      });
    } else {
      prefBar.hidden = true;
    }
  }

  const q = searchQuery.trim().toLowerCase();
  const filtered = characters.filter((c) => {
    if (activePref !== "ALL" && c.prefecture !== activePref) return false;
    if (q && !c.storeName.toLowerCase().includes(q) && !c.charName.toLowerCase().includes(q)) return false;
    return true;
  });

  if (countEl) {
    countEl.textContent = `全 ${characters.length} 店舗キャラクター${filtered.length !== characters.length ? `（表示 ${filtered.length} 件）` : ""}`;
  }

  if (!filtered.length) {
    grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:28px 12px;color:#94a3b8;font-size:13px;">該当するキャラクターが見つかりませんでした。</div>`;
    return;
  }

  grid.innerHTML = "";
  filtered.forEach((ch) => {
    const card = document.createElement("button");
    card.type = "button";
    card.style.cssText = [
      "background:linear-gradient(180deg,rgba(255,255,255,0.12),rgba(255,255,255,0.05))",
      "border:1.5px solid rgba(255,255,255,0.22)",
      "border-radius:14px",
      "padding:10px 8px",
      "color:#fff",
      "cursor:pointer",
      "display:flex",
      "flex-direction:column",
      "align-items:center",
      "gap:6px",
      "text-align:center",
    ].join(";");
    card.innerHTML = `
      <div style="width:100%;height:126px;background:rgba(255,255,255,0.95);border-radius:10px;display:flex;align-items:center;justify-content:center;padding:6px;overflow:hidden;">
        <img src="${escapeHtml(ch.image)}" alt="${escapeHtml(ch.displayName)}" loading="lazy" style="max-width:100%;max-height:100%;object-fit:contain;">
      </div>
      <div style="font-size:12px;font-weight:900;color:#fde68a;line-height:1.3;">${escapeHtml(ch.storeName)}</div>
      <div style="font-size:11.5px;font-weight:700;color:#e2e8f0;">${escapeHtml(ch.charName)}</div>
    `;
    card.onclick = () => enterCameraStep(ch);
    grid.appendChild(card);
  });
}

async function capturePhoto() {
  if (!modalEl) return;
  const stage = modalEl.querySelector("#gp-stage");
  const video = modalEl.querySelector("#gp-video");
  if (!stage) return;

  // 日次撮影回数制限（サーバー側管理：無料3回/日・480円15回/日・980円50回/日）
  if (photoMemberLoggedIn && typeof window.__goenConsumePhoto === "function") {
    try {
      const res = await window.__goenConsumePhoto();
      if (res?.photo) {
        currentPhotoQuota = {
          used: Number(res.photo.used) || 0,
          limit: Number(res.photo.limit) || 3,
          remaining: Number(res.photo.remaining) || 0,
        };
      }
      updatePhotoQuotaBadge();
    } catch (err) {
      if (err?.code === "photo_limit" || err?.status === 429) {
        closeGoenPhoto();
        if (typeof window.__goenShowUpgradeModal === "function") {
          window.__goenShowUpgradeModal("photo_limit");
        }
        return;
      }
    }
  } else {
    const used = getGuestPhotoUsed();
    if (used >= 3) {
      closeGoenPhoto();
      if (typeof window.__goenShowUpgradeModal === "function") {
        window.__goenShowUpgradeModal("photo_limit");
      }
      return;
    }
    incGuestPhotoUsed();
    updatePhotoQuotaBadge();
  }

  setAdjustPanel(false);

  const rect = stage.getBoundingClientRect();
  const outW = 1080;
  const aspect = rect.height > 0 && rect.width > 0 ? rect.height / rect.width : 16 / 9;
  const outH = Math.round(outW * Math.min(2.15, Math.max(0.75, aspect)));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, outW, outH);

  const drawCover = (source, srcW, srcH, mirror = false) => {
    if (!srcW || !srcH) return;
    const scale = Math.max(outW / srcW, outH / srcH);
    const dw = srcW * scale;
    const dh = srcH * scale;
    const dx = (outW - dw) / 2;
    const dy = (outH - dh) / 2;
    ctx.save();
    if (mirror) {
      ctx.translate(outW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(source, dx, dy, dw, dh);
    ctx.restore();
  };

  if (bgImageObj) {
    drawCover(bgImageObj, bgImageObj.naturalWidth, bgImageObj.naturalHeight, false);
  } else if (video && video.readyState >= 2 && video.videoWidth > 0) {
    drawCover(video, video.videoWidth, video.videoHeight, facingMode === "user");
  } else {
    const grad = ctx.createLinearGradient(0, 0, outW, outH);
    grad.addColorStop(0, "#1e3a8a");
    grad.addColorStop(1, "#0f172a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, outW, outH);
  }

  // ARキャラクター合成
  const charW = charImgObj ? (charImgObj.naturalWidth || charImgObj.width || 0) : 0;
  const charH = charImgObj ? (charImgObj.naturalHeight || charImgObj.height || 0) : 0;
  if (charImgObj && charW > 0 && charH > 0) {
    const targetH = Math.min(outW, outH) * pose.scale * 1.4;
    const ratio = charW / charH;
    const targetW = targetH * ratio;
    const cx = pose.x * outW;
    const cy = pose.y * outH;

    ctx.save();
    ctx.translate(cx, cy);
    if (pose.flipX) ctx.scale(-1, 1);
    ctx.shadowColor = "rgba(0,0,0,0.32)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    ctx.drawImage(charImgObj, -targetW / 2, -targetH / 2, targetW, targetH);
    ctx.restore();
  }

  // 公式ロゴ（右上・中央から右半分に必ず合成）
  if (logoImgObj && (logoImgObj.naturalWidth || logoImgObj.width) > 0) {
    const lw = logoImgObj.naturalWidth || logoImgObj.width;
    const lh = logoImgObj.naturalHeight || logoImgObj.height;
    const logoMarginRight = 24;
    const logoMarginTop = 24;
    const logoTargetW = outW * 0.5 - logoMarginRight;
    const logoTargetH = logoTargetW * (lh / lw);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.28)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.drawImage(logoImgObj, outW * 0.5, logoMarginTop, logoTargetW, logoTargetH);
    ctx.restore();
  }

  // かわいい2段日付ロゴ（店舗名＋キャラ名 ／ ご縁フォト ♡ 日付）※ONの時のみ
  if (pose.showStamp && selectedChar) {
    const { line1, line2 } = getStampLines(selectedChar);
    ctx.save();
    let font1 = 26;
    let font2 = 22;
    const maxBoxW = outW - 60;
    ctx.font = `900 ${font1}px "Hiragino Maru Gothic ProN", "Rounded Mplus 1c", system-ui, sans-serif`;
    while (ctx.measureText(line1).width + 48 > maxBoxW && font1 > 16) {
      font1 -= 2;
      ctx.font = `900 ${font1}px "Hiragino Maru Gothic ProN", "Rounded Mplus 1c", system-ui, sans-serif`;
    }
    const w1 = ctx.measureText(line1).width;
    ctx.font = `800 ${font2}px "Hiragino Maru Gothic ProN", "Rounded Mplus 1c", system-ui, sans-serif`;
    const w2 = ctx.measureText(line2).width;

    const padX = 26;
    const padY = 16;
    const lineGap = 8;
    const boxW = Math.min(maxBoxW, Math.max(w1, w2) + padX * 2);
    const boxH = font1 + font2 + lineGap + padY * 2;
    const bx = outW - boxW - 28;
    const by = outH - boxH - 28;

    const bgGrad = ctx.createLinearGradient(bx, by, bx + boxW, by + boxH);
    bgGrad.addColorStop(0, "rgba(255, 241, 246, 0.92)");
    bgGrad.addColorStop(1, "rgba(255, 251, 235, 0.92)");

    drawRoundedRectPath(ctx, bx, by, boxW, boxH, 24);
    ctx.shadowColor = "rgba(236, 72, 153, 0.28)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = bgGrad;
    ctx.fill();

    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "#f472b6";
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.font = `900 ${font1}px "Hiragino Maru Gothic ProN", "Rounded Mplus 1c", system-ui, sans-serif`;
    ctx.fillStyle = "#9d174d";
    ctx.fillText(line1, bx + boxW / 2, by + padY);

    ctx.font = `800 ${font2}px "Hiragino Maru Gothic ProN", "Rounded Mplus 1c", system-ui, sans-serif`;
    ctx.fillStyle = "#db2777";
    ctx.fillText(line2, bx + boxW / 2, by + padY + font1 + lineGap);
    ctx.restore();
  }

  // 有料会員向け追加装飾フレームをキャンバスに合成（基本機能は無料のまま維持）
  const activeFrame = PHOTO_FRAMES.find((f) => f.id === activeFrameId);
  if (activeFrame && activeFrame.id !== "none" && isFrameUnlocked(activeFrame)) {
    ctx.save();
    const borderW = Math.max(14, Math.round(cw * 0.024));
    ctx.strokeStyle = activeFrame.border;
    ctx.lineWidth = borderW;
    ctx.strokeRect(borderW / 2, borderW / 2, cw - borderW, ch - borderW);
    ctx.strokeStyle = activeFrame.accent;
    ctx.lineWidth = Math.max(4, Math.round(borderW * 0.25));
    ctx.strokeRect(borderW * 1.4, borderW * 1.4, cw - borderW * 2.8, ch - borderW * 2.8);
    if (activeFrame.badge) {
      const bf = Math.max(22, Math.round(cw * 0.032));
      ctx.font = `900 ${bf}px "Hiragino Maru Gothic ProN", system-ui, sans-serif`;
      const tw = ctx.measureText(activeFrame.badge).width;
      const bw = tw + bf * 1.2;
      const bh = bf * 1.65;
      const bx = Math.round((cw - bw) / 2);
      const by = Math.round(borderW * 1.6);
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, bh / 2);
      ctx.fill();
      ctx.strokeStyle = activeFrame.border;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = activeFrame.border;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(activeFrame.badge, cw / 2, by + bh / 2 + 1);
    }
    ctx.restore();
  }

  // フラッシュ演出
  const flash = modalEl.querySelector("#gp-flash");
  if (flash) {
    flash.style.opacity = "0.9";
    setTimeout(() => { flash.style.opacity = "0"; }, 140);
  }

  try {
    // スマホの写真アプリ・LINE・SNSで確実に保存・共有できる高画質JPEGで書き出し
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    const blob = dataUrlToBlobSync(dataUrl);
    const file = new File([blob], `goen-photo-${Date.now()}.jpg`, { type: "image/jpeg" });

    lastCapturedBlob = blob;
    lastCapturedFile = file;
    lastCapturedUrl = dataUrl;

    const previewWrap = modalEl.querySelector("#gp-result-overlay");
    const previewImg = modalEl.querySelector("#gp-result-img");
    const dlLink = modalEl.querySelector("#gp-download-btn");
    const saveStatus = modalEl.querySelector("#gp-save-status");
    if (previewImg) previewImg.src = dataUrl;
    if (dlLink) {
      if (dlLink.dataset.blobUrl) {
        try { URL.revokeObjectURL(dlLink.dataset.blobUrl); } catch (_) {}
      }
      const blobUrl = URL.createObjectURL(blob);
      dlLink.dataset.blobUrl = blobUrl;
      dlLink.href = blobUrl;
      dlLink.download = file.name;
      dlLink.hidden = false;
    }
    if (saveStatus) {
      saveStatus.textContent = "💡 「画像を保存する」でダウンロード（上の写真を長押しして保存も可能）";
    }
    if (previewWrap) previewWrap.hidden = false;
  } catch (_) {
    alert("画像の保存準備に失敗しました。別ブラウザでお試しください。");
  }
}

function bindStageGestures() {
  const stage = modalEl?.querySelector("#gp-stage");
  if (!stage) return;

  let dragging = false;
  let startX = 0;
  let startY = 0;
  let origX = 0;
  let origY = 0;
  let pinchStartDist = 0;
  let pinchStartScale = pose.scale;

  const getDist = (t1, t2) => Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);

  stage.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button, input, label, #gp-adjust-panel")) return;
    if (adjustPanelOpen) setAdjustPanel(false);
    dragging = true;
    startX = e.clientX;
    startY = e.clientY;
    origX = pose.x;
    origY = pose.y;
    try { stage.setPointerCapture?.(e.pointerId); } catch (_) {}
  });

  stage.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pose.x = Math.min(0.95, Math.max(0.05, origX + (e.clientX - startX) / rect.width));
    pose.y = Math.min(0.95, Math.max(0.05, origY + (e.clientY - startY) / rect.height));
    updateOverlayTransform();
  });

  const endDrag = () => { dragging = false; };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);

  stage.addEventListener("touchstart", (e) => {
    if (e.touches.length === 2) {
      dragging = false;
      pinchStartDist = getDist(e.touches[0], e.touches[1]);
      pinchStartScale = pose.scale;
    }
  }, { passive: true });

  stage.addEventListener("touchmove", (e) => {
    if (e.touches.length === 2 && pinchStartDist > 0) {
      e.preventDefault();
      const dist = getDist(e.touches[0], e.touches[1]);
      pose.scale = Math.min(1.3, Math.max(0.22, pinchStartScale * (dist / pinchStartDist)));
      const slider = modalEl?.querySelector("#gp-scale-slider");
      if (slider) slider.value = String(Math.round(pose.scale * 100));
      updateOverlayTransform();
    }
  }, { passive: false });
}

function buildModal() {
  if (modalEl) return modalEl;

  const el = document.createElement("div");
  el.id = "goen-photo-modal";
  el.hidden = true;
  el.style.cssText = [
    "position:fixed",
    "inset:0",
    "width:100vw",
    "height:100dvh",
    "z-index:99999",
    "background:#020617",
    "color:#fff",
    "display:flex",
    "flex-direction:column",
    "font-family:'Hiragino Maru Gothic ProN',system-ui,-apple-system,sans-serif",
  ].join(";");

  el.innerHTML = `
    <style>
      #goen-photo-modal [hidden] { display: none !important; }
      #goen-photo-modal button, #goen-photo-modal label { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
    </style>

    <!-- ================= ステップ1：キャラクター選択画面 ================= -->
    <div id="gp-step-picker" style="display:flex;flex-direction:column;height:100%;background:linear-gradient(180deg,#0f172a,#020617);">
      <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid rgba(255,255,255,0.14);gap:8px;">
        <div>
          <div style="font-size:16px;font-weight:900;color:#fbbf24;">📸 ご縁フォト｜キャラクターを選ぶ</div>
          <div id="gp-picker-count" style="font-size:11.5px;color:#cbd5e1;">キャラクターを読み込み中…</div>
        </div>
        <button id="gp-picker-close" type="button" style="background:#ef4444;color:#fff;border:none;border-radius:999px;padding:7px 14px;font-size:12px;font-weight:800;cursor:pointer;">✕ 閉じる</button>
      </div>

      <div style="padding:10px 14px 4px;display:flex;flex-direction:column;gap:8px;">
        <input id="gp-picker-search" type="search" placeholder="🔍 店舗名・キャラクター名でさがす" style="width:100%;box-sizing:border-box;padding:9px 12px;border-radius:10px;border:1px solid rgba(255,255,255,0.22);background:rgba(255,255,255,0.08);color:#fff;font-size:13px;">
        <div id="gp-pref-bar" hidden style="display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;"></div>
      </div>

      <div style="flex:1;overflow-y:auto;padding:10px 14px 24px;-webkit-overflow-scrolling:touch;">
        <p style="margin:0 0 10px;font-size:12px;color:#94a3b8;">一緒に写真を撮りたいキャラクターをタップすると、全画面ARカメラが開きます。</p>
        <div id="gp-picker-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(138px,1fr));gap:10px;"></div>
      </div>
    </div>

    <!-- ================= ステップ2：全画面ARカメラ画面 ================= -->
    <div id="gp-step-camera" hidden style="position:relative;width:100%;height:100%;overflow:hidden;background:#020617;touch-action:none;">
      <div id="gp-stage" style="position:absolute;inset:0;overflow:hidden;user-select:none;">
        <video id="gp-video" playsinline autoplay muted style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;"></video>
        <img id="gp-bg-photo" alt="背景写真" hidden style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;">
        <div id="gp-char-overlay" style="position:absolute;left:65%;top:58%;transform:translate(-50%,-50%);pointer-events:none;">
          <img id="gp-char-img" alt="ARキャラクター" hidden style="height:100%;width:auto;display:block;object-fit:contain;filter:drop-shadow(0 8px 16px rgba(0,0,0,0.35));">
        </div>
        <!-- 公式ロゴ（右上・中央から右半分に常時表示＆撮影時必ず合成） -->
        <img id="gp-brand-logo" src="${BRAND_LOGO_URL}" alt="縁musubi GOENGIRL" style="position:absolute;left:50%;top:max(12px, env(safe-area-inset-top, 12px));width:calc(50% - 12px);height:auto;object-fit:contain;pointer-events:none;z-index:8;filter:drop-shadow(0 3px 8px rgba(0,0,0,0.32));">
        <!-- かわいい2段日付ロゴ（店舗名・キャラ名 ／ ご縁フォト ♡ 日付） -->
        <div id="gp-stamp-overlay" style="position:absolute;right:12px;bottom:calc(102px + env(safe-area-inset-bottom, 0px));max-width:calc(100% - 24px);background:linear-gradient(135deg,rgba(255,241,246,0.92),rgba(255,251,235,0.92));border:2px solid #f472b6;border-radius:16px;padding:6px 13px;text-align:center;box-shadow:0 4px 12px rgba(236,72,153,0.28);pointer-events:none;"></div>
        <div id="gp-flash" style="position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;transition:opacity 0.14s ease;"></div>
      </div>

      <!-- 上部最小アイコンボタン（左上に集約し右上のロゴと重ならない・写真に写りません） -->
      <div style="position:absolute;top:max(12px, env(safe-area-inset-top, 12px));left:12px;display:flex;align-items:center;gap:8px;z-index:20;pointer-events:auto;">
        <button id="gp-back-picker" type="button" aria-label="キャラクター選択へ戻る" title="キャラ変更" style="width:40px;height:40px;border-radius:999px;background:rgba(15,23,42,0.58);backdrop-filter:blur(6px);color:#fff;border:1.5px solid rgba(255,255,255,0.38);font-size:16px;font-weight:900;cursor:pointer;display:flex;align-items:center;justify-content:center;">◀</button>
        <button id="gp-flip-cam" type="button" aria-label="カメラ切替" title="外カメラ／内カメラ切替" style="width:40px;height:40px;border-radius:999px;background:rgba(15,23,42,0.58);backdrop-filter:blur(6px);color:#fff;border:1.5px solid rgba(255,255,255,0.38);font-size:17px;cursor:pointer;display:flex;align-items:center;justify-content:center;">🔄</button>
        <button id="gp-close" type="button" aria-label="閉じる" title="閉じる" style="width:40px;height:40px;border-radius:999px;background:rgba(239,68,68,0.85);color:#fff;border:none;font-size:17px;font-weight:900;cursor:pointer;display:flex;align-items:center;justify-content:center;">✕</button>
      </div>

      <!-- ⚙️ 調整ミニパネル（普段は閉じて非表示・写真には一切写りません） -->
      <div id="gp-adjust-panel" hidden style="position:absolute;left:12px;right:12px;bottom:calc(104px + env(safe-area-inset-bottom, 0px));z-index:22;background:rgba(15,23,42,0.88);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,0.28);border-radius:16px;padding:12px 14px;display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;color:#e2e8f0;">
          <span>サイズ</span>
          <input id="gp-scale-slider" type="range" min="25" max="125" value="60" style="flex:1;accent-color:#f472b6;">
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="gp-flip-char" type="button" style="flex:1;min-width:92px;background:rgba(255,255,255,0.14);color:#fff;border:1px solid rgba(255,255,255,0.28);border-radius:10px;padding:8px 10px;font-size:12px;font-weight:800;cursor:pointer;">↔ 向き反転</button>
          <button id="gp-toggle-stamp" type="button" style="flex:1;min-width:110px;background:rgba(244,114,182,0.3);color:#fbcfe8;border:1px solid #f472b6;border-radius:10px;padding:8px 10px;font-size:12px;font-weight:800;cursor:pointer;">🏷️ 日付ロゴ ON</button>
          <label style="flex:1;min-width:96px;text-align:center;background:rgba(255,255,255,0.14);color:#fff;border:1px solid rgba(255,255,255,0.28);border-radius:10px;padding:8px 10px;font-size:12px;font-weight:800;cursor:pointer;margin:0;">
            🖼️ 背景写真
            <input id="gp-bg-input" type="file" accept="image/*" hidden>
          </label>
        </div>
        <div id="gp-frame-section" style="border-top:1px solid rgba(255,255,255,0.18);padding-top:8px;">
          <div style="font-size:11px;font-weight:800;color:#fbcfe8;margin-bottom:6px;">🎀 撮影フレーム装飾（有料会員特典）</div>
          <div id="gp-frame-choices" style="display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;"></div>
        </div>
      </div>

      <!-- 下部シャッターバー（最小アイコンのみ・写真には一切写りません） -->
      <div style="position:absolute;left:0;right:0;bottom:max(20px, calc(16px + env(safe-area-inset-bottom, 0px)));z-index:25;display:flex;align-items:center;justify-content:center;gap:28px;padding:0 16px;pointer-events:none;">
        <button id="gp-adjust-btn" type="button" aria-label="調整" title="サイズ・向き・日付ロゴ調整" style="pointer-events:auto;width:48px;height:48px;border-radius:999px;background:rgba(15,23,42,0.58);backdrop-filter:blur(6px);color:#fff;border:1.5px solid rgba(255,255,255,0.4);font-size:20px;cursor:pointer;display:flex;align-items:center;justify-content:center;">⚙️</button>
        <button id="gp-shutter" type="button" aria-label="撮影する" style="pointer-events:auto;width:72px;height:72px;border-radius:999px;background:#fff;border:5px solid #f472b6;box-shadow:0 4px 20px rgba(0,0,0,0.48);cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:28px;">📸</button>
        <label aria-label="背景写真を選ぶ" title="背景写真を選ぶ" style="pointer-events:auto;width:48px;height:48px;border-radius:999px;background:rgba(15,23,42,0.58);backdrop-filter:blur(6px);color:#fff;border:1.5px solid rgba(255,255,255,0.4);font-size:20px;cursor:pointer;display:flex;align-items:center;justify-content:center;margin:0;">
          🖼️
          <input id="gp-bg-input-quick" type="file" accept="image/*" hidden>
        </label>
      </div>
    </div>

    <!-- ================= 撮影結果プレビュー ================= -->
    <div id="gp-result-overlay" hidden style="position:absolute;inset:0;z-index:40;background:rgba(2,6,23,0.96);display:flex;flex-direction:column;align-items:center;justify-content:flex-start;padding:max(14px, env(safe-area-inset-top, 14px)) 16px max(36px, calc(24px + env(safe-area-inset-bottom, 0px)));gap:10px;overflow-y:auto;box-sizing:border-box;">
      <div style="width:100%;max-width:420px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div style="font-size:15px;font-weight:900;color:#fbcfe8;">✨ ご縁フォトが完成しました！</div>
        <button id="gp-result-close-top" type="button" aria-label="アプリに戻る" style="background:rgba(239,68,68,0.88);color:#fff;border:none;border-radius:999px;padding:6px 12px;font-size:12px;font-weight:800;cursor:pointer;white-space:nowrap;">✕ アプリに戻る</button>
      </div>
      <img id="gp-result-img" alt="撮影したご縁フォト" style="max-width:100%;max-height:46dvh;border-radius:14px;border:2px solid #f472b6;box-shadow:0 12px 32px rgba(0,0,0,0.5);-webkit-touch-callout:default;user-select:auto;flex-shrink:0;">
      <p id="gp-save-status" style="margin:0;font-size:11.5px;color:#cbd5e1;text-align:center;line-height:1.5;">💡 「画像を保存する」でダウンロード（上の写真を長押しして保存も可能）</p>
      <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px;width:100%;max-width:420px;flex-shrink:0;">
        <a id="gp-download-btn" href="#" download="goen-photo.jpg" style="width:100%;background:#10b981;color:#fff;border:none;border-radius:999px;padding:13px 16px;font-size:14.5px;font-weight:900;cursor:pointer;text-align:center;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;box-shadow:0 4px 14px rgba(16,185,129,0.35);">💾 画像を保存する</a>
        <button id="gp-share-btn" type="button" style="width:100%;background:#3b82f6;color:#fff;border:none;border-radius:999px;padding:11px 16px;font-size:13.5px;font-weight:800;cursor:pointer;">📤 SNSでシェアする</button>
        <button id="gp-retake-btn" type="button" style="flex:1;min-width:130px;background:#334155;color:#fff;border:1px solid rgba(255,255,255,0.35);border-radius:999px;padding:11px 14px;font-size:13px;font-weight:800;cursor:pointer;">🔄 もう1枚撮る</button>
        <button id="gp-result-close-btn" type="button" style="flex:1;min-width:130px;background:rgba(239,68,68,0.85);color:#fff;border:none;border-radius:999px;padding:11px 14px;font-size:13px;font-weight:800;cursor:pointer;">🏠 アプリに戻る</button>
      </div>
    </div>
  `;

  document.body.appendChild(el);
  modalEl = el;

  // イベント登録
  el.querySelector("#gp-picker-close").onclick = closeGoenPhoto;
  el.querySelector("#gp-close").onclick = closeGoenPhoto;
  el.querySelector("#gp-back-picker").onclick = showPickerStep;
  el.querySelector("#gp-picker-search").oninput = (e) => {
    searchQuery = e.target.value || "";
    renderPickerGrid();
  };
  el.querySelector("#gp-flip-cam").onclick = () => {
    facingMode = facingMode === "environment" ? "user" : "environment";
    startCamera();
  };
  el.querySelector("#gp-adjust-btn").onclick = () => {
    setAdjustPanel(!adjustPanelOpen);
  };
  el.querySelector("#gp-scale-slider").oninput = (e) => {
    pose.scale = Number(e.target.value) / 100;
    updateOverlayTransform();
  };
  el.querySelector("#gp-flip-char").onclick = () => {
    pose.flipX = !pose.flipX;
    updateOverlayTransform();
  };
  el.querySelector("#gp-toggle-stamp").onclick = (e) => {
    pose.showStamp = !pose.showStamp;
    e.currentTarget.textContent = pose.showStamp ? "🏷️ 日付ロゴ ON" : "🏷️ 日付ロゴ OFF";
    e.currentTarget.style.opacity = pose.showStamp ? "1" : "0.6";
    updateOverlayTransform();
  };

  const handleBgUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopCamera();
    const url = URL.createObjectURL(file);
    try {
      bgImageObj = await loadImage(url);
      const video = el.querySelector("#gp-video");
      const bgImg = el.querySelector("#gp-bg-photo");
      if (video) video.hidden = true;
      if (bgImg) {
        bgImg.src = url;
        bgImg.hidden = false;
      }
      setAdjustPanel(false);
    } catch (_) {}
    e.target.value = "";
  };
  el.querySelector("#gp-bg-input").onchange = handleBgUpload;
  el.querySelector("#gp-bg-input-quick").onchange = handleBgUpload;

  el.querySelector("#gp-shutter").onclick = (e) => {
    e.stopPropagation();
    capturePhoto();
  };
  el.querySelector("#gp-retake-btn").onclick = () => {
    el.querySelector("#gp-result-overlay").hidden = true;
  };
  el.querySelector("#gp-result-close-top").onclick = closeGoenPhoto;
  el.querySelector("#gp-result-close-btn").onclick = closeGoenPhoto;
  const isIOS = /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isLineBrowser = /Line\//i.test(navigator.userAgent);

  const triggerDirectDownload = () => {
    if (!lastCapturedBlob && !lastCapturedUrl) return false;
    const filename = lastCapturedFile?.name || `goen-photo-${Date.now()}.jpg`;
    try {
      const dlHref = lastCapturedBlob ? URL.createObjectURL(lastCapturedBlob) : lastCapturedUrl;
      const a = document.createElement("a");
      a.href = dlHref;
      a.download = filename;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        a.remove();
        if (lastCapturedBlob && dlHref.startsWith("blob:")) {
          URL.revokeObjectURL(dlHref);
        }
      }, 3000);
      return true;
    } catch (_) {
      return false;
    }
  };

  const openNativeShareSheet = async (statusEl, alsoDownloadAfter) => {
    if (lastCapturedFile && navigator.canShare && navigator.canShare({ files: [lastCapturedFile] })) {
      try {
        await navigator.share({
          title: "ご縁フォト",
          text: `${selectedChar?.storeName || ""}（${selectedChar?.charName || "ご縁ガール"}）と記念撮影しました！ #ご縁ガール #縁musubi`,
          files: [lastCapturedFile],
        });
        if (alsoDownloadAfter && !isIOS && !isLineBrowser) {
          triggerDirectDownload();
        }
        if (statusEl) statusEl.textContent = "✅ 完了しました！";
        return true;
      } catch (err) {
        if (err && err.name === "AbortError") {
          if (alsoDownloadAfter && !isIOS && !isLineBrowser) {
            triggerDirectDownload();
            if (statusEl) statusEl.textContent = "💾 端末のダウンロードフォルダに保存しました！";
          }
          return true;
        }
      }
    }
    return false;
  };

  el.querySelector("#gp-download-btn").onclick = async (e) => {
    const status = el.querySelector("#gp-save-status");
    // iPhone (Safari / LINE内ブラウザ) では <a download> で写真アプリに入らないため、
    // Web Share API (files) で「画像を保存」シートを開く（非対応時は長押し保存を案内）
    if (isIOS) {
      e.preventDefault();
      if (lastCapturedFile && navigator.canShare && navigator.canShare({ files: [lastCapturedFile] })) {
        try {
          if (status) status.textContent = "📱 表示されたメニューの「画像を保存」をタップしてください！";
          await navigator.share({
            files: [lastCapturedFile],
            title: "ご縁フォト"
          });
          if (status) status.textContent = "✅ 写真アプリへ保存完了！（保存できない場合は上の写真を長押し→「写真に追加」）";
          return;
        } catch (err) {
          if (err && err.name === "AbortError") {
            if (status) status.textContent = "💡 「画像を保存する」→「画像を保存」、または上の写真を長押しして保存できます。";
            return;
          }
        }
      }
      // Share API非対応のiOSアプリ内ブラウザ等
      triggerDirectDownload();
      if (status) {
        status.innerHTML = "📱 <strong>上の写真を長押し →「写真に追加（画像を保存）」</strong>でカメラロールへ保存できます！";
      }
      return;
    }
    // Android / PC：直接ダウンロード
    e.preventDefault();
    const ok = triggerDirectDownload();
    if (status) {
      status.textContent = ok
        ? "✅ 画像を保存しました！（写真アプリ／ダウンロードフォルダをご確認ください）"
        : "💡 上の写真を長押し（PCは右クリック）して保存してください。";
    }
  };

  el.querySelector("#gp-share-btn").onclick = async () => {
    const status = el.querySelector("#gp-save-status");
    const shared = await openNativeShareSheet(status, false);
    if (shared) return;
    if (status) {
      status.textContent = "💡 このブラウザではシェア機能が非対応のため、「画像を保存する」から保存して投稿してください。";
    }
  };

  bindStageGestures();
  renderFrameChoices();
  return el;
}

function renderFrameChoices() {
  const wrap = modalEl?.querySelector("#gp-frame-choices");
  if (!wrap) return;
  wrap.innerHTML = PHOTO_FRAMES.map((f) => {
    const unlocked = isFrameUnlocked(f);
    const active = activeFrameId === f.id;
    return `<button type="button" data-gp-frame="${f.id}" style="white-space:nowrap;padding:6px 10px;border-radius:999px;border:1.5px solid ${
      active ? "#f472b6" : unlocked ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.15)"
    };background:${active ? "#db2777" : unlocked ? "rgba(255,255,255,0.14)" : "rgba(15,23,42,0.5)"};color:${
      unlocked ? "#fff" : "#94a3b8"
    };font-size:11px;font-weight:800;cursor:pointer;">${unlocked ? "" : "🔒 "}${escapeHtml(f.label)}</button>`;
  }).join("");
  wrap.querySelectorAll("[data-gp-frame]").forEach((btn) => {
    btn.onclick = () => {
      const f = PHOTO_FRAMES.find((x) => x.id === btn.dataset.gpFrame);
      if (!f) return;
      if (!isFrameUnlocked(f)) {
        closeGoenPhoto();
        if (typeof window.__goenShowUpgradeModal === "function") {
          window.__goenShowUpgradeModal(f.tier === "premium" ? "premium_only" : "photo_limit");
        } else {
          location.hash = "#plans";
        }
        return;
      }
      activeFrameId = f.id;
      renderFrameChoices();
    };
  });
}

export async function openGoenPhoto() {
  const el = buildModal();
  el.hidden = false;
  el.style.display = "flex";
  document.body.style.overflow = "hidden";
  showPickerStep();

  const grid = el.querySelector("#gp-picker-grid");
  const countEl = el.querySelector("#gp-picker-count");
  if (countEl) countEl.textContent = "店舗キャラクターを読み込み中…";
  if (grid) grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:28px 12px;color:#94a3b8;font-size:13px;">読み込み中…</div>`;

  await fetchCharacters();
  renderPickerGrid();
}

export function closeGoenPhoto() {
  stopCamera();
  if (modalEl) {
    modalEl.hidden = true;
    modalEl.style.display = "none";
  }
  document.body.style.overflow = "";
}

function initGoenPhoto() {
  const btn = document.getElementById("member-goen-photo-open");
  if (btn && !btn.dataset.gpBound) {
    btn.dataset.gpBound = "1";
    btn.addEventListener("click", () => {
      openGoenPhoto();
    });
  }
  window.openGoenPhoto = openGoenPhoto;
  window.closeGoenPhoto = closeGoenPhoto;
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initGoenPhoto);
} else {
  initGoenPhoto();
}
