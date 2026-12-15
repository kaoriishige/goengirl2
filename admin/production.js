/**
 * ご縁ガール 動画制作スタジオ（4ステップ完全版）
 * (admin/production.js)
 *
 * STEP 1: 店舗選択 → 公式HP・SNSから画像自動抽出 → 背景×キャラ合成画像×5枚（ポーズ・サイズ自由指定）
 * STEP 2: キャラのセリフ・動きプロンプト作成（冒頭2〜5秒 ＋ 本編10秒×4）
 * STEP 3: 冒頭サムネイル・テロップ・キャプション・ハッシュタグ
 * STEP 4: 動画生成（冒頭2〜5秒メッセージ動画 ＋ 本編10秒×4動画）＆制作中・完成動画管理
 */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const PROD_API = "/admin/production-api";
  const STUDIO_HELPER_API = "/api/studio-media-extract";
  const GOEN_VIDEO_LOGO_URL = "/assets/goengirl-video-logo.png";

  const POSE_PRESETS = [
    { label: "🤖 背景画像＆台本に合わせて自動ポーズ", prompt: "AUTO_BY_BG_AND_SCRIPT" },
    { label: "笑顔でカメラに手を振る", prompt: "smiling warmly at the camera and gently waving one hand" },
    { label: "横の商品・お店を指差して紹介", prompt: "smiling brightly and gesturing with one hand toward the store products beside them" },
    { label: "両手でおすすめを紹介するポーズ", prompt: "happy welcoming pose presenting the shop and specialty with both open hands" },
    { label: "丁寧にお辞儀して歓迎", prompt: "polite gentle welcoming bow with a friendly smile" },
    { label: "ワクワク・驚きの表情", prompt: "excited cheerful expression leaning slightly forward as if discovering a delicious local gem" }
  ];

  const state = {
    session: null,
    stores: [],
    overrides: {},
    jobs: [],
    selectedJobId: "",
    activeCharDataUrl: "",
    activeCharName: "狩野みるく",
    activeCharId: "karino-milk",
    extractedImages: [],
    slots: [
      createSlot(0, "① 冒頭メッセージ（2〜5秒）", true),
      createSlot(1, "② 本編 シーン1（10秒）", false),
      createSlot(2, "③ 本編 シーン2（10秒）", false),
      createSlot(3, "④ 本編 シーン3（10秒）", false),
      createSlot(4, "⑤ 本編 シーン4（10秒）", false)
    ]
  };

  function createSlot(index, label, isIntro) {
    return {
      index,
      label,
      isIntro,
      bgDataUrl: "",
      composedDataUrl: "",
      mode: "ai", // "ai" | "paste"
      posePreset: "AUTO_BY_BG_AND_SCRIPT",
      poseCustom: "",
      sizePercent: 65,
      position: "auto",
      dialogue: "",
      motion: POSE_PRESETS[(index % (POSE_PRESETS.length - 1)) + 1].prompt,
      telop: "",
      visualApproved: false,
      busy: false
    };
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showError(msg) {
    const el = $("error");
    el.textContent = "⚠️ " + (msg?.message || msg);
    el.hidden = false;
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function clearError() {
    $("error").hidden = true;
  }

  function showToast(msg) {
    const el = $("studio-toast");
    el.textContent = msg;
    el.hidden = false;
    setTimeout(() => {
      if (el.textContent === msg) el.hidden = true;
    }, 5000);
  }

  async function getFirebaseIdToken() {
    const auth = window.GoenFirebase?.auth;
    let user = auth?.currentUser || null;
    if (!user && auth && typeof auth.onAuthStateChanged === "function") {
      user = await new Promise((resolve) => {
        let done = false;
        const t = setTimeout(() => { if (!done) { done = true; unsub(); resolve(auth.currentUser || null); } }, 3500);
        const unsub = auth.onAuthStateChanged((u) => {
          if (u && !done) { done = true; clearTimeout(t); unsub(); resolve(u); }
        });
      });
    }
    return user ? await user.getIdToken().catch(() => "") : "";
  }

  async function prodApi(path, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (opts.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
    if (opts.method === "POST" && state.session?.csrf) {
      headers["X-CSRF-Token"] = state.session.csrf;
    }
    const res = await fetch(PROD_API + path, {
      ...opts,
      credentials: "same-origin",
      headers,
      body: opts.body && typeof opts.body !== "string" ? JSON.stringify(opts.body) : opts.body
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `制作APIエラー (HTTP ${res.status})`);
    return data;
  }

  async function helperApi(payload) {
    const token = await getFirebaseIdToken();
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    const res = await fetch(STUDIO_HELPER_API, {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || `支援APIエラー (HTTP ${res.status})`);
    return data;
  }

  function loadImg(src) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error("画像の読み込みに失敗しました"));
      im.src = src;
    });
  }

  async function fileToResizedDataUrl(file, maxW = 1080, mime = "image/jpeg") {
    const url = URL.createObjectURL(file);
    try {
      const im = await loadImg(url);
      const scale = Math.min(1, maxW / Math.max(im.width, im.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(im.width * scale));
      c.height = Math.max(1, Math.round(im.height * scale));
      const ctx = c.getContext("2d");
      ctx.drawImage(im, 0, 0, c.width, c.height);
      return c.toDataURL(mime, mime === "image/png" ? undefined : 0.88);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function urlToDataUrl(url) {
    if (!url) return "";
    if (url.startsWith("data:image/")) return url;
    if (url.startsWith("/") || url.startsWith(location.origin)) {
      const r = await fetch(url, { credentials: "same-origin" });
      if (!r.ok) throw new Error("ローカル画像を取得できませんでした");
      const blob = await r.blob();
      return await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.onerror = reject;
        fr.readAsDataURL(blob);
      });
    }
    const data = await helperApi({ action: "fetch_image", url });
    return data.dataUrl;
  }

  // ======================== ✂️ そのまま配置合成（無料・即プレビュー・9:16） ========================
  async function composePasteLocal(slot) {
    if (!slot.bgDataUrl) throw new Error("背景画像を選択してください");
    const c = document.createElement("canvas");
    c.width = 768;
    c.height = 1366;
    const ctx = c.getContext("2d");

    // 背景を9:16カバー描画
    const bg = await loadImg(slot.bgDataUrl);
    const scale = Math.max(c.width / bg.width, c.height / bg.height);
    const dw = bg.width * scale;
    const dh = bg.height * scale;
    ctx.drawImage(bg, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);

    // キャラクターを大きめサイズ（52〜85%）＆右上45%ロゴ帯・下部テロップ帯を避けて描画
    if (state.activeCharDataUrl) {
      const ch = await loadImg(state.activeCharDataUrl);
      const targetH = c.height * (Math.min(85, Math.max(52, Number(slot.sizePercent || 65))) / 100);
      const targetW = targetH * (ch.width / ch.height);
      const effectivePos = slot.position === "auto" ? "left" : slot.position;
      const cxRatio = effectivePos === "left" ? 0.27 : effectivePos === "right" ? 0.73 : 0.5;
      const dx = Math.max(8, Math.min(c.width - targetW - 8, c.width * cxRatio - targetW / 2));
      // 下部テロップ帯（下端から約20%）に顔・上半身がかぶらず、かつ右上45%ロゴ帯（上端18%）にも頭がかぶらない高さに配置
      const minTopY = effectivePos === "right" ? Math.round(c.height * 0.19) : Math.round(c.height * 0.12);
      const desiredBottomY = Math.round(c.height * 0.86);
      const dy = Math.max(minTopY, Math.min(c.height - targetH - 16, desiredBottomY - targetH));
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.28)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      ctx.drawImage(ch, dx, dy, targetW, targetH);
      ctx.restore();
    }

    return c.toDataURL("image/jpeg", 0.9);
  }

  async function composeSlot(index) {
    clearError();
    const slot = state.slots[index];
    if (!slot.bgDataUrl) {
      showError(`${slot.label} の背景画像を先に選んでください。`);
      return;
    }
    slot.busy = true;
    renderSlots();
    try {
      if (slot.mode === "ai") {
        if (!state.activeCharDataUrl) throw new Error("出演キャラクターが読み込まれていません。");
        const posePrompt = [slot.posePreset, slot.poseCustom].filter(Boolean).join(". ");
        const res = await helperApi({
          action: "compose_ai_image",
          backgroundDataUrl: slot.bgDataUrl,
          characterDataUrl: state.activeCharDataUrl,
          posePrompt,
          sizePercent: slot.sizePercent,
          position: slot.position,
          shopName: $("studio-shop-name").value.trim(),
          dialogue: slot.dialogue || "",
          telop: slot.telop || "",
          motion: slot.motion || "",
          sceneLabel: slot.label || ""
        });
        // 9:16 768x1366 JPEG へ正規化（アップロードサイズ最適化）
        const im = await loadImg(res.dataUrl);
        const c = document.createElement("canvas");
        c.width = 768;
        c.height = 1366;
        const ctx = c.getContext("2d");
        const scale = Math.max(c.width / im.width, c.height / im.height);
        ctx.drawImage(im, (c.width - im.width * scale) / 2, (c.height - im.height * scale) / 2, im.width * scale, im.height * scale);
        slot.composedDataUrl = c.toDataURL("image/jpeg", 0.9);
      } else {
        slot.composedDataUrl = await composePasteLocal(slot);
      }
      slot.visualApproved = false;
      showToast(`✅ ${slot.label} の合成画像を作成しました！画像を拡大して目視確認してください。`);
      if (index === 0) renderThumbnailCanvas();
    } catch (e) {
      showError(`${slot.label}: ${e.message}`);
    } finally {
      slot.busy = false;
      renderSlots();
      renderLaunchSummary();
    }
  }

  // ======================== 描画 ========================
  function renderExtractedGallery() {
    const box = $("extracted-gallery");
    if (!state.extractedImages.length) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    box.hidden = false;
    box.innerHTML = state.extractedImages
      .map(
        (img, i) => `
      <div class="ext-card">
        <img src="${esc(img.url)}" alt="${esc(img.title)}" loading="lazy" onerror="this.closest('.ext-card').style.display='none'">
        <div style="font-size:11px;color:#475569;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(img.source)}：${esc(img.title || "写真")}</div>
        <div class="ext-slot-btns">
          ${[0, 1, 2, 3, 4]
            .map((sIdx) => `<button type="button" class="ext-slot-btn" data-assign-ext="${i}" data-slot="${sIdx}">${sIdx === 0 ? "①冒頭" : `②③④⑤`[sIdx - 1]}</button>`)
            .join("")}
        </div>
      </div>`
      )
      .join("");
  }

  function renderSlots() {
    const grid = $("slots-5-grid");
    grid.innerHTML = state.slots
      .map((s, idx) => {
        const previewSrc = s.composedDataUrl || s.bgDataUrl;
        const badgeText = s.busy
          ? "⏳ 合成中…"
          : s.composedDataUrl
            ? (s.visualApproved ? "✅ 目視OK" : "👁️ 目視確認待ち")
            : s.bgDataUrl
              ? "背景のみ"
              : "未設定";
        const badgeCls = s.composedDataUrl && s.visualApproved ? "slot-badge ok" : "slot-badge";
        const badgeStyle = s.composedDataUrl && !s.visualApproved ? ' style="background:#d97706;color:#fff;"' : "";
        return `
        <div class="slot-card ${s.composedDataUrl && s.visualApproved ? "done" : ""}" data-slot-card="${idx}">
          <div class="slot-head">
            <span>${esc(s.label)}</span>
            <label class="btn-secondary-sm file-btn" style="padding:3px 7px;font-size:11px;">
              📷 背景
              <input type="file" accept="image/jpeg,image/png,image/webp" data-slot-bg-file="${idx}" hidden>
            </label>
          </div>
          <div class="slot-preview" data-zoom-slot="${idx}">
            ${previewSrc ? `<img src="${esc(previewSrc)}" alt="${esc(s.label)}">` : `<span style="font-size:12px;color:#64748b;text-align:center;padding:10px;">背景画像を選ぶか<br>HP/SNSから割当</span>`}
            ${previewSrc ? `<img src="${GOEN_VIDEO_LOGO_URL}" alt="ご縁ガール公式ロゴ" style="position:absolute;top:2.2%;right:2.5%;width:45%;height:auto;pointer-events:none;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.28));">` : ""}
            ${previewSrc ? `<div style="position:absolute;left:0;right:0;bottom:0;height:20%;border-top:1.5px dashed rgba(254,240,138,0.85);background:linear-gradient(to top,rgba(0,0,0,0.38),transparent);pointer-events:none;display:flex;align-items:flex-end;justify-content:center;padding-bottom:4px;"><span style="font-size:9.5px;font-weight:800;color:#fef08a;text-shadow:0 1px 2px #000;">テロップ専用帯（被り禁止）</span></div>` : ""}
            <span class="${badgeCls}"${badgeStyle}>${badgeText}</span>
          </div>
          <label class="field">
            <span class="slot-mini-label">合成方式</span>
            <select data-slot-field="mode" data-slot="${idx}">
              <option value="ai" ${s.mode === "ai" ? "selected" : ""}>🎨 AIポーズ変更＆自然合成</option>
              <option value="paste" ${s.mode === "paste" ? "selected" : ""}>✂️ そのまま配置合成（無料即反映）</option>
            </select>
          </label>
          <label class="field">
            <span class="slot-mini-label">💃 ポーズプリセット</span>
            <select data-slot-field="posePreset" data-slot="${idx}">
              ${POSE_PRESETS.map((p) => `<option value="${esc(p.prompt)}" ${s.posePreset === p.prompt ? "selected" : ""}>${esc(p.label)}</option>`).join("")}
            </select>
          </label>
          <label class="field">
            <span class="slot-mini-label">ポーズ自由指示（任意）</span>
            <input data-slot-field="poseCustom" data-slot="${idx}" value="${esc(s.poseCustom)}" placeholder="例：両手で焼き芋を持って笑顔">
          </label>
          <div class="form-grid-2" style="gap:6px;margin-bottom:0;">
            <label class="field">
              <span class="slot-mini-label">サイズ (${s.sizePercent}%)</span>
              <input type="range" min="52" max="85" value="${Math.max(52, Number(s.sizePercent || 65))}" data-slot-field="sizePercent" data-slot="${idx}" style="padding:2px;">
            </label>
            <label class="field">
              <span class="slot-mini-label">位置</span>
              <select data-slot-field="position" data-slot="${idx}">
                <option value="auto" ${s.position === "auto" ? "selected" : ""}>🤖 AI最適（自動）</option>
                <option value="left" ${s.position === "left" ? "selected" : ""}>左</option>
                <option value="center" ${s.position === "center" ? "selected" : ""}>中央</option>
                <option value="right" ${s.position === "right" ? "selected" : ""}>右</option>
              </select>
            </label>
          </div>
          <button type="button" class="btn-primary" style="padding:8px;font-size:13px;" data-compose-slot="${idx}" ${s.busy || !s.bgDataUrl ? "disabled" : ""}>
            ${s.busy ? "⏳ 合成中…" : s.composedDataUrl ? "🔄 作り直す" : "✨ この1枚を合成"}
          </button>
          ${s.composedDataUrl ? `
            <div style="display:flex;gap:6px;margin-top:6px;">
              <button type="button" class="btn-secondary-sm" style="flex:1;padding:7px 6px;font-size:11.5px;font-weight:700;" data-zoom-slot="${idx}">
                🔍 拡大確認
              </button>
              <button type="button" data-approve-slot="${idx}" style="flex:1.2;padding:7px 6px;font-size:11.5px;font-weight:800;border-radius:6px;cursor:pointer;border:1.5px solid ${s.visualApproved ? "#16a34a" : "#f59e0b"};background:${s.visualApproved ? "#dcfce7" : "#fffbeb"};color:${s.visualApproved ? "#15803d" : "#b45309"};">
                ${s.visualApproved ? "✅ 目視OK済み" : "👁️ 目視OKにする"}
              </button>
            </div>
          ` : ""}
        </div>`;
      })
      .join("");
  }

  function renderScriptList() {
    const introSec = Number($("intro-seconds-select").value || 3);
    $("script-5-list").innerHTML = state.slots
      .map(
        (s, idx) => `
      <div class="script-row">
        <div class="script-row-head">${idx === 0 ? `① 冒頭メッセージ動画（${introSec}秒）` : `②③④⑤`[idx - 1] + ` 本編 シーン${idx}（10秒）`}</div>
        <div class="form-grid-3" style="margin-bottom:0;">
          <label class="field">
            <span class="field-label">キャラクターのセリフ</span>
            <textarea rows="2" maxlength="120" data-script-field="dialogue" data-slot="${idx}" placeholder="セリフを入力…">${esc(s.dialogue)}</textarea>
          </label>
          <label class="field">
            <span class="field-label">動画の動きプロンプト</span>
            <textarea rows="2" maxlength="300" data-script-field="motion" data-slot="${idx}" placeholder="動きの指示…">${esc(s.motion)}</textarea>
          </label>
          <label class="field">
            <span class="field-label">テロップ（字幕見出し）</span>
            <textarea rows="2" maxlength="60" data-script-field="telop" data-slot="${idx}" placeholder="画面に出すテロップ…">${esc(s.telop)}</textarea>
          </label>
        </div>
      </div>`
      )
      .join("");
  }

  async function renderThumbnailCanvas() {
    const canvas = $("thumb-canvas");
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const src = state.slots[0].composedDataUrl || state.slots[0].bgDataUrl;
    if (src) {
      try {
        const im = await loadImg(src);
        const scale = Math.max(canvas.width / im.width, canvas.height / im.height);
        ctx.drawImage(im, (canvas.width - im.width * scale) / 2, (canvas.height - im.height * scale) / 2, im.width * scale, im.height * scale);
      } catch (_) {}
    }

    // 右上 45% 幅にご縁ガール公式ロゴを必ず描画
    try {
      const logoImg = await loadImg(GOEN_VIDEO_LOGO_URL);
      const logoW = Math.round(canvas.width * 0.45);
      const logoH = Math.round(logoW * (logoImg.height / logoImg.width));
      const padX = Math.round(canvas.width * 0.025);
      const padY = Math.round(canvas.height * 0.018);
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.28)";
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      ctx.drawImage(logoImg, canvas.width - logoW - padX, padY, logoW, logoH);
      ctx.restore();
    } catch (_) {}

    const title = $("thumb-title-input").value.trim() || $("studio-shop-name").value.trim() || "ご縁ガール紹介動画";
    const sub = $("thumb-sub-input").value.trim();
    const color = $("thumb-color-input").value || "#b01b4c";
    const pos = $("thumb-pos-input").value || "bottom";

    const bandH = sub ? 185 : 130;
    const bandY = pos === "top" ? 44 : pos === "center" ? (canvas.height - bandH) / 2 : canvas.height - bandH - 46;

    ctx.fillStyle = color;
    ctx.globalAlpha = 0.9;
    ctx.fillRect(24, bandY, canvas.width - 48, bandH);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 5;
    ctx.strokeRect(24, bandY, canvas.width - 48, bandH);

    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.font = "900 36px 'Hiragino Kaku Gothic ProN', 'Yu Gothic', sans-serif";
    ctx.fillText(title.slice(0, 14), canvas.width / 2, bandY + 66);
    if (title.length > 14) {
      ctx.fillText(title.slice(14, 28), canvas.width / 2, bandY + 110);
    }
    if (sub) {
      ctx.font = "700 24px 'Hiragino Kaku Gothic ProN', 'Yu Gothic', sans-serif";
      ctx.fillStyle = "#fef08a";
      ctx.fillText(sub.slice(0, 22), canvas.width / 2, bandY + bandH - 26);
    }
  }

  function renderLaunchSummary() {
    const mode = $("studio-generate-mode").value;
    const needed = mode === "5s" ? 1 : 5;
    const targetSlots = state.slots.slice(0, needed);
    const readyCount = targetSlots.filter((s) => Boolean(s.composedDataUrl)).length;
    const approvedCount = targetSlots.filter((s) => Boolean(s.composedDataUrl && s.visualApproved)).length;
    const allApproved = approvedCount === needed;
    const introSec = Number($("intro-seconds-select").value || 3);
    const estPrice = state.session ? (mode === "5s" ? state.session.price5s : (state.session.price5s || 0.2) + (state.session.price40s || 1.6)) : null;

    const launchBtn = $("btn-start-video-generation");
    if (launchBtn) {
      launchBtn.disabled = !allApproved;
      launchBtn.style.opacity = allApproved ? "1" : "0.55";
      launchBtn.style.cursor = allApproved ? "pointer" : "not-allowed";
    }

    const remainApprove = needed - approvedCount;
    const gateHtml = allApproved
      ? `<div style="margin-top:6px;color:#15803d;font-weight:800;">✅ 全 ${needed} 枚の合成画像が目視確認済みです。動画生成を開始できます。</div>`
      : `<div style="margin-top:6px;color:#b91c1c;font-weight:800;">⚠️ ムダ課金防止：STEP 1 で全 ${needed} 枚の合成画像を目視確認し「👁️ 目視OKにする」を押すまで動画生成ボタンは押せません（あと ${remainApprove} 枚未確認）。</div>`;

    $("launch-summary-box").innerHTML = `
      <strong>現在の準備状況：</strong>
      合成済み <strong>${readyCount} / ${needed} 枚</strong> ／
      目視確認OK <strong>${approvedCount} / ${needed} 枚</strong> ／
      構成：${mode === "5s" ? `冒頭 ${introSec}秒テスト` : `冒頭 ${introSec}秒 ＋ 本編 10秒×4（計5本）`}
      ${estPrice ? ` ／ 推定生成費 約 $${estPrice.toFixed(2)}` : ""}
      ${gateHtml}
    `;
  }

  // ======================== キャラクター・店舗ロード ========================
  async function selectCharacterByUrl(url, name, id) {
    $("char-load-status").textContent = "読み込み中…";
    try {
      const dataUrl = await urlToDataUrl(url);
      state.activeCharDataUrl = dataUrl;
      state.activeCharName = name;
      state.activeCharId = id;
      $("char-preview-box").innerHTML = `<img src="${esc(dataUrl)}" alt="${esc(name)}">`;
      $("char-load-status").textContent = `✅ ${name} をセットしました`;
    } catch (e) {
      $("char-load-status").textContent = `⚠️ 読込失敗: ${e.message}`;
    }
  }

  async function initData() {
    try {
      const [sess, stData, ovData, jobsData] = await Promise.all([
        prodApi("/session").catch(() => null),
        prodApi("/stores").catch(() => ({ stores: [] })),
        fetch("/.netlify/functions/store-wallpaper?type=store-overrides", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : { overrides: {} }))
          .catch(() => ({ overrides: {} })),
        prodApi("/jobs").catch(() => ({ jobs: [] }))
      ]);
      state.session = sess;
      state.stores = stData.stores || [];
      state.overrides = ovData.overrides || {};
      state.jobs = jobsData.jobs || [];

      $("connection").textContent = sess
        ? `✅ 接続中 (${sess.model} / 残予算 $${Number(sess.budgetRemainingUsd || 0).toFixed(2)})`
        : "⚠️ 動画生成サーバー未接続（画像抽出・合成・台本作成は利用可）";

      // 店舗プルダウン構築
      const picker = $("studio-store-picker");
      const opts = [`<option value="">▼ 店舗を選ぶとURL・店舗キャラが自動で入ります</option>`];
      for (const s of state.stores) {
        opts.push(`<option value="spot:${esc(s.id)}">${esc(s.name)}（写真${s.photos?.length || 0}枚${s.officialUrl || s.snsUrl ? "・URLあり" : ""}）</option>`);
      }
      for (const [cid, ov] of Object.entries(state.overrides)) {
        if (!ov || ov.deleted || !ov.name) continue;
        opts.push(`<option value="company:${esc(cid)}">【企業登録】${esc(ov.name)} (${esc(cid)})</option>`);
      }
      picker.innerHTML = opts.join("");

      // キャラクタープルダウン構築
      const charSel = $("studio-char-select");
      const cOpts = [
        `<option value="karino-milk|/assets/production_characters/karino_milk_gray_suit_v1.png|狩野みるく">狩野みるく（標準）</option>`,
        `<option value="nasuno-tsutsuji|/assets/nasuno-tsutsuji.png|那須乃つつじ">那須乃つつじ</option>`,
        `<option value="otawara-chika|/assets/otawara-chika.png|大俵ちか">大俵ちか</option>`
      ];
      for (const [cid, ov] of Object.entries(state.overrides)) {
        if (!ov || ov.deleted || !ov.name) continue;
        cOpts.push(`<option value="store:${esc(cid)}|/.netlify/functions/store-wallpaper?type=character&storeId=${esc(cid)}|${esc(ov.name)}キャラ">【店舗キャラ】${esc(ov.name)} (${esc(cid)})</option>`);
      }
      charSel.innerHTML = cOpts.join("");
      await selectCharacterByUrl("/assets/production_characters/karino_milk_gray_suit_v1.png", "狩野みるく", "karino-milk");

      renderJobs();
      renderLaunchSummary();
      applyIncomingRequestPrefill();
    } catch (e) {
      showError(e);
    }
  }

  function applyIncomingRequestPrefill() {
    const qp = new URLSearchParams(location.search);
    const qShop = String(qp.get("shop") || "").trim();
    const qReq = String(qp.get("request") || "").trim();
    let prefill = null;
    try {
      const raw = sessionStorage.getItem("goen_studio_prefill_request_v1");
      if (raw) prefill = JSON.parse(raw);
    } catch (_) {}

    const shopId = qShop || prefill?.shopId || "";
    if (!shopId && !prefill) return;

    const picker = $("studio-store-picker");
    if (picker && shopId) {
      const companyOpt = Array.from(picker.options).find((o) => o.value === `company:${shopId}`);
      const spotOpt = Array.from(picker.options).find((o) => o.value === `spot:${shopId}` || o.value === `spot:PARTNER_${shopId}`);
      const chosen = companyOpt || spotOpt;
      if (chosen) {
        picker.value = chosen.value;
        picker.dispatchEvent(new Event("change"));
      }
    }

    if (prefill && (!qReq || !prefill.reqId || prefill.reqId === qReq)) {
      if (prefill.shopName && !$("studio-shop-name").value.trim()) {
        $("studio-shop-name").value = prefill.shopName;
      }
      if (prefill.theme && !$("thumb-title-input").value.trim()) {
        $("thumb-title-input").value = prefill.theme.slice(0, 40);
      }
      if (prefill.video_wish) {
        $("studio-shop-wish").value = prefill.video_wish;
      } else if (prefill.theme) {
        $("studio-shop-wish").value = prefill.theme;
      }
      if (prefill.hp_url) $("extract-hp-url").value = prefill.hp_url;
      if (prefill.sns_url) $("extract-sns-url").value = prefill.sns_url;
      const attachedPhotos = (Array.isArray(prefill.images) ? prefill.images : [])
        .filter((img) => img && img.photoUrl)
        .map((img, idx) => ({
          url: img.photoUrl,
          title: `[スロット${img.slot || idx + 1}] ${img.comment || img.fileName || "店舗添付画像"}`,
          source: "店舗依頼添付"
        }));
      if (attachedPhotos.length > 0) {
        state.extractedImages = [...attachedPhotos, ...state.extractedImages];
        renderExtractedGallery();
      }
      renderThumbnailCanvas();
      showToast(`📩 ${prefill.shopName || shopId} の制作依頼内容をスタジオへ読み込みました`);
    }
  }

  // ======================== 動画生成ジョブ起動 ========================
  async function startVideoGeneration() {
    clearError();
    if (!state.session) {
      showError("動画生成API（Cloud Run）へ接続できていません。管理画面へログインし直してください。");
      return;
    }
    const shopName = $("studio-shop-name").value.trim();
    if (!shopName) {
      showError("店舗名を入力してください。");
      return;
    }
    if (!$("studio-rights-check").checked) {
      showError("許諾確認チェックを入れてください。");
      return;
    }

    const mode = $("studio-generate-mode").value;
    const needed = mode === "5s" ? 1 : 5;
    const targetSlots = state.slots.slice(0, needed);
    if (targetSlots.some((s) => !s.composedDataUrl)) {
      showError(`STEP 1 で ${needed} 枚すべての合成画像を作成してから動画生成を開始してください。`);
      return;
    }
    if (targetSlots.some((s) => !s.visualApproved)) {
      const unapprovedLabels = targetSlots.filter((s) => !s.visualApproved).map((s) => s.label).join("・");
      showError(`ムダ課金防止のため、先に合成画像を目視確認して「✅ 目視OK」にしてください（未確認：${unapprovedLabels}）。`);
      return;
    }
    if (targetSlots.some((s) => !s.dialogue.trim())) {
      showError("STEP 2 ですべてのシーンのキャラクターセリフを入力してください（AI一括作成ボタンも使えます）。");
      return;
    }

    const btn = $("btn-start-video-generation");
    const prog = $("launch-progress-text");
    btn.disabled = true;
    prog.hidden = false;

    try {
      // 1. 確定済み合成画像を manual-source として Cloud Run へアップロード
      prog.textContent = "⏳ (1/4) 確定済みの合成画像を制作サーバーへアップロードしています…";
      const manualRes = await prodApi("/manual-sources", {
        method: "POST",
        body: {
          intentId: crypto.randomUUID(),
          name: shopName,
          address: $("studio-shop-address").value.trim(),
          category: $("studio-shop-category").value.trim(),
          features: $("studio-shop-features").value.trim() ? [$("studio-shop-features").value.trim()] : [shopName],
          videoWish: $("studio-shop-wish").value.trim(),
          rightsConfirmed: true
        }
      });
      const manualId = manualRes.source.id.replace(/^manual-/, "");
      const photoIds = [];
      for (let i = 0; i < targetSlots.length; i++) {
        prog.textContent = `⏳ (1/4) 合成画像 ${i + 1} / ${targetSlots.length} 枚目をアップロード中…`;
        const pRes = await prodApi(`/manual-sources/${manualId}/photos`, {
          method: "POST",
          body: {
            image: targetSlots[i].composedDataUrl,
            caption: targetSlots[i].telop || targetSlots[i].label
          }
        });
        const uploaded = pRes.source.photos[pRes.source.photos.length - 1];
        photoIds.push(uploaded.id);
      }

      // 2. ジョブ作成（precomposed: true, skipStaticHook: true で確定済み合成画像をそのまま動画化）
      prog.textContent = "⏳ (2/4) 動画制作ジョブを作成しています…";
      const introSec = Number($("intro-seconds-select").value || 3);
      const scenes = targetSlots.map((s, i) => ({
        title: s.telop || s.label,
        telop: s.telop || "",
        imageIndex: i,
        duration: i === 0 ? 5 : 10,
        ...(i === 0 ? { trimDuration: introSec } : {}),
        dialogue: [{ characterId: "karino-milk", text: s.dialogue.trim().slice(0, 120) }],
        motion: s.motion.trim() || "The character smiles brightly and speaks naturally."
      }));
      const rawTags = $("studio-hashtags")
        .value.split(/\s+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith("#") ? t : "#" + t))
        .slice(0, 20);

      const jobRes = await prodApi("/jobs", {
        method: "POST",
        body: {
          intentId: crypto.randomUUID(),
          spotId: manualRes.source.id,
          deliveryKind: $("studio-delivery-kind").value,
          mode,
          precomposed: true,
          skipStaticHook: true,
          autoLayout: false,
          photoIds,
          characterIds: ["karino-milk"],
          audioEngine: $("studio-audio-engine").value,
          hook: ($("thumb-title-input").value.trim() || shopName).slice(0, 60),
          caption: ($("studio-caption").value.trim() || `${shopName}をご紹介！`).slice(0, 2000),
          ...(rawTags.length ? { hashtags: rawTags } : {}),
          scenes
        }
      });
      const job = jobRes.job;

      // 3. 段階承認（script / production）
      prog.textContent = "⏳ (3/4) 制作仕様と予算上限を確認しています…";
      await prodApi(`/jobs/${job.id}/stage-review`, {
        method: "POST",
        body: { stage: "script", approved: true, note: "4ステップスタジオから確認済み" }
      });
      const budgetUsd = Math.min(Number(state.session.maxJobBudgetUsd || 5), Number((job.quoteReservedUsd || 2.5).toFixed(2)));
      await prodApi(`/jobs/${job.id}/stage-review`, {
        method: "POST",
        body: { stage: "production", approved: true, budgetUsd, note: "4ステップスタジオから生成実行" }
      });

      // 4. 動画生成ジョブ起動
      prog.textContent = "⏳ (4/4) 動画生成サーバーを起動しています…";
      await prodApi(`/jobs/${job.id}/generate`, {
        method: "POST",
        body: { confirmPaid: true, budgetUsd }
      });

      showToast("🎬 動画生成を開始しました！「制作中・完成動画を見る」タブで進捗を確認できます。");
      const jList = await prodApi("/jobs");
      state.jobs = jList.jobs || [];
      renderJobs();
      switchMainTab("jobs");
      openJobDetail(job.id);
    } catch (e) {
      showError(e);
    } finally {
      btn.disabled = false;
      prog.hidden = true;
    }
  }

  // ======================== タブ2：制作中・完成動画 ========================
  function renderJobs() {
    $("tab-jobs-count").textContent = String(state.jobs.length);
    const box = $("jobs-list");
    if (!state.jobs.length) {
      box.innerHTML = `<p class="status-note">まだ制作ジョブはありません。</p>`;
      return;
    }
    box.innerHTML = state.jobs
      .map(
        (j) => `
      <div class="job-item" data-open-job="${esc(j.id)}">
        <div style="font-weight:900;font-size:15px;">${esc(j.name)}</div>
        <div style="font-size:12.5px;color:#475569;margin:4px 0;">状態：<strong>${esc(j.status)}</strong> ／ 推定 $${Number(j.estimatedUsd || 0).toFixed(2)}</div>
        <div style="font-size:11.5px;color:#64748b;">${esc((j.createdAt || "").slice(0, 16).replace("T", " "))}</div>
        ${j.error ? `<div style="font-size:12px;color:#b91c1c;margin-top:4px;">⚠️ ${esc(j.error)}</div>` : ""}
      </div>`
      )
      .join("");
  }

  function openJobDetail(jobId) {
    const j = state.jobs.find((x) => x.id === jobId);
    if (!j) return;
    state.selectedJobId = jobId;
    $("job-detail-card").hidden = false;
    $("job-detail-title").textContent = `${j.name}（${j.status}）`;
    $("job-detail-meta").textContent = `ジョブID: ${j.id} ／ シーン進捗: ${(j.scenes || []).map((s) => `#${s.index}:${s.status}`).join(", ") || "待機中"}`;
    $("btn-cancel-job").hidden = ["awaiting_review", "approved"].includes(j.status);

    if (j.previewReady) {
      $("job-detail-video").innerHTML = `
        <video controls playsinline style="max-height:520px;border-radius:12px;background:#000;" src="${PROD_API}/jobs/${esc(j.id)}/media/review.mp4"></video>
        <div class="action-row" style="margin-top:10px;">
          <a class="btn-primary" style="text-decoration:none;" download="${esc(j.name)}.mp4" href="${PROD_API}/jobs/${esc(j.id)}/media/review.mp4">⬇️ 完成MP4をダウンロード</a>
        </div>
      `;
    } else {
      $("job-detail-video").innerHTML = `<p class="status-note">動画が完成するとここに再生プレイヤーが表示されます（自動更新または「最新状態に更新」で確認できます）。</p>`;
    }

    $("job-detail-social").innerHTML = `
      <div class="sub-box">
        <div class="sub-box-title">📝 キャプション・ハッシュタグ</div>
        <pre style="white-space:pre-wrap;margin:0;font-family:inherit;font-size:13.5px;">${esc(j.record?.caption || "")}\n\n${esc((j.record?.hashtags || []).join(" "))}</pre>
      </div>
    `;
  }

  function switchMainTab(tab) {
    $("tab-btn-create").classList.toggle("active", tab === "create");
    $("tab-btn-jobs").classList.toggle("active", tab === "jobs");
    $("panel-create").classList.toggle("active", tab === "create");
    $("panel-jobs").classList.toggle("active", tab === "jobs");
  }

  // ======================== イベントバインド ========================
  function bindEvents() {
    $("tab-btn-create").onclick = () => switchMainTab("create");
    $("tab-btn-jobs").onclick = () => switchMainTab("jobs");

    $("studio-store-picker").onchange = async () => {
      const val = $("studio-store-picker").value;
      if (!val) return;
      if (val.startsWith("spot:")) {
        const s = state.stores.find((x) => x.id === val.slice(5));
        if (!s) return;
        $("studio-shop-name").value = s.name || "";
        $("studio-shop-category").value = s.category || "";
        $("studio-shop-address").value = s.address || "";
        $("studio-shop-features").value = (s.features || []).join(" / ");
        $("studio-shop-wish").value = s.videoWish || "";
        $("extract-hp-url").value = s.officialUrl || "";
        $("extract-sns-url").value = s.snsUrl || "";
        $("thumb-sub-input").value = s.name || "";
        // すでに登録済み写真があれば抽出ギャラリーへ即表示
        if (s.photos?.length) {
          state.extractedImages = s.photos.map((p, idx) => ({ url: p.url, title: p.caption || `登録写真${idx + 1}`, source: "登録済み" }));
          renderExtractedGallery();
        }
        // 対応する企業キャラがあれば自動選択
        const matchCid = s.sourceCompanyId || (s.id.match(/^PARTNER_([A-Za-z0-9]+)/)?.[1] || "");
        if (matchCid) {
          const opt = Array.from($("studio-char-select").options).find((o) => o.value.startsWith(`store:${matchCid}|`));
          if (opt) {
            $("studio-char-select").value = opt.value;
            $("studio-char-select").dispatchEvent(new Event("change"));
          }
        }
      } else if (val.startsWith("company:")) {
        const cid = val.slice(8);
        const ov = state.overrides[cid];
        if (!ov) return;
        $("studio-shop-name").value = ov.name || "";
        $("studio-shop-address").value = ov.address || "";
        $("studio-shop-category").value = ov.category || "";
        $("thumb-sub-input").value = ov.name || "";
        const opt = Array.from($("studio-char-select").options).find((o) => o.value.startsWith(`store:${cid}|`));
        if (opt) {
          $("studio-char-select").value = opt.value;
          $("studio-char-select").dispatchEvent(new Event("change"));
        }
      }
      renderThumbnailCanvas();
    };

    $("studio-char-select").onchange = async () => {
      const [id, url, name] = $("studio-char-select").value.split("|");
      if (url) await selectCharacterByUrl(url, name || id, id);
    };

    $("custom-char-upload").onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const dataUrl = await fileToResizedDataUrl(file, 1024, "image/png");
      state.activeCharDataUrl = dataUrl;
      state.activeCharName = file.name.replace(/\.[^.]+$/, "");
      $("char-preview-box").innerHTML = `<img src="${esc(dataUrl)}" alt="カスタムキャラ">`;
      $("char-load-status").textContent = `✅ ${state.activeCharName} を読み込みました`;
    };

    // 公式HP・SNSから画像を自動抽出
    $("btn-extract-images").onclick = async () => {
      clearError();
      const urls = [$("extract-hp-url").value.trim(), $("extract-sns-url").value.trim()].filter(Boolean);
      if (!urls.length) {
        showError("公式ホームページまたはSNSのURLを入力してください。");
        return;
      }
      const btn = $("btn-extract-images");
      btn.disabled = true;
      $("extract-status").textContent = "⏳ 公式HP・SNSから店舗・商品画像を自動抽出しています…";
      try {
        const res = await helperApi({ action: "extract_images", urls });
        state.extractedImages = res.images || [];
        renderExtractedGallery();
        const warn = (res.warnings || []).length ? `（※ ${res.warnings.join(" / ")}）` : "";
        $("extract-status").textContent = `✅ ${state.extractedImages.length} 枚の候補画像を抽出しました。各画像のボタンで①〜⑤の背景へ割り当ててください。${warn}`;
      } catch (e) {
        showError(e);
        $("extract-status").textContent = "";
      } finally {
        btn.disabled = false;
      }
    };

    // 手元の背景写真をまとめて選択
    $("bulk-bg-upload").onchange = async (e) => {
      const files = Array.from(e.target.files || []).slice(0, 5);
      for (let i = 0; i < files.length; i++) {
        state.slots[i].bgDataUrl = await fileToResizedDataUrl(files[i], 1080, "image/jpeg");
        state.slots[i].composedDataUrl = "";
      }
      renderSlots();
      renderThumbnailCanvas();
      renderLaunchSummary();
      showToast(`📷 ${files.length} 枚の背景画像をセットしました`);
    };

    // 5枚まとめて合成
    $("btn-compose-all-5").onclick = async () => {
      for (let i = 0; i < 5; i++) {
        if (state.slots[i].bgDataUrl) {
          await composeSlot(i);
        }
      }
    };

    // AI台本・プロンプト・サムネ・テロップ・SNS文一括生成
    $("btn-ai-script-bundle").onclick = async () => {
      clearError();
      const btn = $("btn-ai-script-bundle");
      btn.disabled = true;
      btn.textContent = "⏳ AIが冒頭＋10秒×4の台本を作成中…";
      try {
        const res = await helperApi({
          action: "generate_script_bundle",
          shopName: $("studio-shop-name").value.trim(),
          category: $("studio-shop-category").value.trim(),
          address: $("studio-shop-address").value.trim(),
          features: $("studio-shop-features").value.trim(),
          wish: $("studio-shop-wish").value.trim(),
          introSeconds: Number($("intro-seconds-select").value || 3),
          sceneHints: state.slots.map((s) => s.poseCustom || s.label)
        });
        if (Array.isArray(res.scenes)) {
          res.scenes.slice(0, 5).forEach((sc, i) => {
            state.slots[i].dialogue = sc.dialogue || "";
            state.slots[i].motion = sc.motion || state.slots[i].motion;
            state.slots[i].telop = sc.telop || "";
          });
        }
        if (res.thumbnailTitle) $("thumb-title-input").value = res.thumbnailTitle;
        if (res.thumbnailSub) $("thumb-sub-input").value = res.thumbnailSub;
        if (res.caption) $("studio-caption").value = res.caption;
        if (res.hashtags) $("studio-hashtags").value = Array.isArray(res.hashtags) ? res.hashtags.join(" ") : res.hashtags;
        renderScriptList();
        renderThumbnailCanvas();
        showToast("✨ セリフ・動きプロンプト・サムネ・テロップ・キャプション・ハッシュタグを一括作成しました！");
      } catch (e) {
        showError(e);
      } finally {
        btn.disabled = false;
        btn.textContent = "🤖 AIでセリフ・プロンプト・サムネ・テロップ・SNS文を一括作成";
      }
    };

    // 動的要素イベント委譲
    document.body.addEventListener("click", async (e) => {
      const assignBtn = e.target.closest("[data-assign-ext]");
      if (assignBtn) {
        const extIdx = Number(assignBtn.dataset.assignExt);
        const slotIdx = Number(assignBtn.dataset.slot);
        const ext = state.extractedImages[extIdx];
        if (!ext) return;
        assignBtn.disabled = true;
        try {
          state.slots[slotIdx].bgDataUrl = await urlToDataUrl(ext.url);
          state.slots[slotIdx].composedDataUrl = "";
          state.slots[slotIdx].visualApproved = false;
          renderSlots();
          renderLaunchSummary();
          if (slotIdx === 0) renderThumbnailCanvas();
          showToast(`✅ ${state.slots[slotIdx].label} の背景に割り当てました`);
        } catch (err) {
          showError("画像の取り込みに失敗しました: " + err.message);
        } finally {
          assignBtn.disabled = false;
        }
        return;
      }

      const compBtn = e.target.closest("[data-compose-slot]");
      if (compBtn) {
        await composeSlot(Number(compBtn.dataset.composeSlot));
        return;
      }

      const approveBtn = e.target.closest("[data-approve-slot]");
      if (approveBtn) {
        const idx = Number(approveBtn.dataset.approveSlot);
        const s = state.slots[idx];
        if (s && s.composedDataUrl) {
          s.visualApproved = !s.visualApproved;
          renderSlots();
          renderLaunchSummary();
          showToast(s.visualApproved ? `✅ ${s.label} を目視確認OKにしました` : `↩ ${s.label} の目視確認を解除しました`);
        }
        return;
      }

      const zoomBox = e.target.closest("[data-zoom-slot]");
      if (zoomBox) {
        const idx = Number(zoomBox.dataset.zoomSlot);
        const s = state.slots[idx];
        const src = s?.composedDataUrl || s?.bgDataUrl;
        if (src) {
          $("img-modal-pic").src = src;
          const modalApproveBtn = $("btn-approve-modal-slot");
          if (modalApproveBtn) {
            modalApproveBtn.hidden = !s?.composedDataUrl;
            modalApproveBtn.dataset.slotIndex = String(idx);
            modalApproveBtn.textContent = s?.visualApproved
              ? "✅ 目視確認済み（閉じる）"
              : "✅ この合成画像でOK（目視確認完了）";
          }
          $("img-modal").hidden = false;
        }
        return;
      }

      const jobCard = e.target.closest("[data-open-job]");
      if (jobCard) {
        openJobDetail(jobCard.dataset.openJob);
      }
    });

    document.body.addEventListener("change", async (e) => {
      const bgFile = e.target.closest("[data-slot-bg-file]");
      if (bgFile && bgFile.files?.[0]) {
        const idx = Number(bgFile.dataset.slotBgFile);
        state.slots[idx].bgDataUrl = await fileToResizedDataUrl(bgFile.files[0], 1080, "image/jpeg");
        state.slots[idx].composedDataUrl = "";
        state.slots[idx].visualApproved = false;
        renderSlots();
        renderLaunchSummary();
        if (idx === 0) renderThumbnailCanvas();
        return;
      }
      const fieldEl = e.target.closest("[data-slot-field]");
      if (fieldEl) {
        const idx = Number(fieldEl.dataset.slot);
        const key = fieldEl.dataset.slotField;
        state.slots[idx][key] = key === "sizePercent" ? Number(fieldEl.value) : fieldEl.value;
        if (key === "sizePercent") renderSlots();
      }
    });

    document.body.addEventListener("input", (e) => {
      const sField = e.target.closest("[data-script-field]");
      if (sField) {
        state.slots[Number(sField.dataset.slot)][sField.dataset.scriptField] = sField.value;
        return;
      }
      const slotField = e.target.closest("[data-slot-field='poseCustom']");
      if (slotField) {
        state.slots[Number(slotField.dataset.slot)].poseCustom = slotField.value;
      }
    });

    ["thumb-title-input", "thumb-sub-input", "thumb-color-input", "thumb-pos-input"].forEach((id) => {
      $(id).addEventListener("input", renderThumbnailCanvas);
    });
    $("intro-seconds-select").onchange = () => {
      renderScriptList();
      renderLaunchSummary();
    };
    $("studio-generate-mode").onchange = renderLaunchSummary;

    $("btn-download-thumb").onclick = () => {
      const a = document.createElement("a");
      a.download = `${($("studio-shop-name").value.trim() || "goengirl")}_thumbnail.png`;
      a.href = $("thumb-canvas").toDataURL("image/png");
      a.click();
    };
    $("btn-copy-caption").onclick = () => {
      navigator.clipboard.writeText($("studio-caption").value);
      showToast("📋 キャプションをコピーしました");
    };
    $("btn-copy-hashtags").onclick = () => {
      navigator.clipboard.writeText($("studio-hashtags").value);
      showToast("📋 ハッシュタグをコピーしました");
    };

    $("btn-start-video-generation").onclick = startVideoGeneration;
    $("btn-refresh-jobs").onclick = async () => {
      try {
        const jList = await prodApi("/jobs");
        state.jobs = jList.jobs || [];
        renderJobs();
        if (state.selectedJobId) openJobDetail(state.selectedJobId);
        showToast("🔄 最新状態へ更新しました");
      } catch (e) {
        showError(e);
      }
    };
    $("btn-cancel-job").onclick = async () => {
      if (!state.selectedJobId || !confirm("この動画生成を停止しますか？")) return;
      try {
        await prodApi(`/jobs/${state.selectedJobId}/cancel`, { method: "POST", body: {} });
        showToast("⏹ 停止リクエストを送信しました");
      } catch (e) {
        showError(e);
      }
    };
    const modalApproveBtn = $("btn-approve-modal-slot");
    if (modalApproveBtn) {
      modalApproveBtn.onclick = () => {
        const idx = Number(modalApproveBtn.dataset.slotIndex);
        const s = state.slots[idx];
        if (s && s.composedDataUrl) {
          s.visualApproved = true;
          renderSlots();
          renderLaunchSummary();
          showToast(`✅ ${s.label} を目視確認OKにしました`);
        }
        $("img-modal").hidden = true;
      };
    }
    $("btn-close-img-modal").onclick = () => { $("img-modal").hidden = true; };
    $("img-modal").onclick = (e) => { if (e.target === $("img-modal")) $("img-modal").hidden = true; };
  }

  renderSlots();
  renderScriptList();
  renderThumbnailCanvas();
  bindEvents();
  initData();
})();
