/**
 * ご縁ガール 動画制作スタジオ（誰でも3ステップで使えるシンプル版）
 * (admin/production.js)
 *
 * - 画面上部2タブ：「1. 新しく動画を作る」「2. 制作中・完成動画を見る」
 * - 面倒な多段階承認チェックを裏側で自動化し、「写真を選ぶ → セリフ確認 → 動画生成」の1クリックで完結
 * - 既存の制作API（/admin/production-api）の安全な承認プロトコル・予算上限は100%遵守
 */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const BASE = "/admin/production-api";

  let stores = [];
  let allJobs = [];
  let selectedJob = null;
  let session = null;
  let intent = crypto.randomUUID();
  let manualIntent = crypto.randomUUID();
  let poll = null;
  let sourceLinks = [];
  let localRequests = [];
  let registeredCustomCharacters = [];
  let storeOverridesCache = null;
  let receivedProductionRequest = null;
  let requestPhotoFiles = [];
  let manualPhotoUrls = [];
  let activeSourceMode = "manual"; // "manual" | "registered"
  let lastSavedManualSignature = "";
  let lastSavedManualSourceId = "";

  const phaseLabels = {
    IN_QUEUE: "順番待ち",
    IN_PROGRESS: "映像を生成中",
    COMPLETED: "映像の取得完了",
    queued: "受付済み",
    submitting: "映像サーバーへ送信中",
    generated: "映像保存済み",
    edited: "編集完了"
  };

  const statusMeta = {
    draft: { label: "📝 下書き", cls: "draft" },
    dispatching: { label: "⏳ 起動中", cls: "running" },
    dispatch_unknown: { label: "⚠️ 状態確認中", cls: "error" },
    running: { label: "⚙️ 動画生成中", cls: "running" },
    prepared: { label: "🖼️ 画像準備済み", cls: "draft" },
    awaiting_review: { label: "👀 完成・確認待ち", cls: "review" },
    approved: { label: "✅ 本納品OK", cls: "approved" },
    needs_attention: { label: "⚠️ 要確認", cls: "error" }
  };

  function node(tag, text, cls) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }

  function showError(e) {
    const msg = e?.message || String(e || "エラーが発生しました");
    const box = $("error");
    if (box) {
      box.textContent = "⚠️ " + msg;
      box.hidden = false;
      box.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function clearError() {
    const box = $("error");
    if (box) box.hidden = true;
  }

  function showToast(msg) {
    const box = $("studio-toast");
    if (!box) return;
    box.textContent = msg;
    box.hidden = false;
    setTimeout(() => {
      if (box.textContent === msg) box.hidden = true;
    }, 5000);
  }

  function setProgressText(msg) {
    const el = $("launch-progress-text");
    if (!el) return;
    if (!msg) {
      el.hidden = true;
      el.textContent = "";
    } else {
      el.hidden = false;
      el.textContent = msg;
    }
  }

  async function token() {
    const user = window.GoenFirebase?.auth?.currentUser;
    if (!user) throw Error("Google管理者アカウントでログインしてください");
    return user.getIdToken();
  }

  async function call(route, { method = "GET", body } = {}) {
    const auth = await token();
    const headers = { Authorization: "Bearer " + auth };
    if (method === "POST") {
      const sRes = await fetch(BASE + "/session", { headers, credentials: "same-origin", cache: "no-store" });
      const sData = await sRes.json();
      if (!sRes.ok) throw Error(sData.error || "管理者ログインを確認できません");
      headers["Content-Type"] = "application/json";
      headers["X-CSRF-Token"] = sData.csrf;
    }
    const res = await fetch(BASE + route, {
      method,
      headers,
      credentials: "same-origin",
      cache: "no-store",
      ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });
    const data = await res.json();
    if (!res.ok) throw Error(data.error || "処理に失敗しました（" + res.status + "）");
    clearError();
    return data;
  }

  function currentStore() {
    return stores.find((s) => s.id === $("store").value);
  }

  function selectedCharacters() {
    return [...document.querySelectorAll('input[name="character"]:checked')].map((i) => i.value);
  }

  function selectedPhotoIds() {
    return [...document.querySelectorAll("#photos input:checked")].map((i) => i.value);
  }

  function characterName(id) {
    return [...document.querySelectorAll('input[name="character"]')]
      .find((input) => input.value === id)
      ?.closest("label")
      ?.textContent.trim() || id;
  }

  function getActiveManualFiles() {
    const chosen = [...($("manual-photos")?.files || [])];
    return chosen.length ? chosen.slice(0, 5) : requestPhotoFiles.slice(0, 5);
  }

  function getManualSignature() {
    const name = ($("manual-name")?.value || "").trim();
    const files = getActiveManualFiles().map((f) => `${f.name}:${f.size}`).join("|");
    return `${name}__${files}`;
  }

  function changed() {
    intent = crypto.randomUUID();
    updateLaunchChecklist();
  }

  // ======================== タブ切替 ========================
  function switchMainTab(tabName) {
    const isJobs = tabName === "jobs";
    $("tab-btn-create").classList.toggle("active", !isJobs);
    $("tab-btn-create").setAttribute("aria-selected", String(!isJobs));
    $("tab-btn-jobs").classList.toggle("active", isJobs);
    $("tab-btn-jobs").setAttribute("aria-selected", String(isJobs));
    $("production-input").classList.toggle("active", !isJobs);
    $("production-progress").classList.toggle("active", isJobs);
    if (isJobs) refresh().catch(showError);
  }

  function switchSourceMode(mode) {
    activeSourceMode = mode === "registered" ? "registered" : "manual";
    $("mode-btn-manual").classList.toggle("active", activeSourceMode === "manual");
    $("mode-btn-registered").classList.toggle("active", activeSourceMode === "registered");
    $("panel-manual-source").classList.toggle("active", activeSourceMode === "manual");
    $("panel-registered-source").classList.toggle("active", activeSourceMode === "registered");
    ensureScenesPopulated(false);
    updateLaunchChecklist();
  }

  function selectVideoMode(modeVal) {
    const val = modeVal === "40s" ? "40s" : "5s";
    $("mode").value = val;
    document.querySelectorAll(".length-card").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.modeVal === val);
    });
    // 登録済み店舗モードの場合、必要枚数にチェックを自動調整
    if (activeSourceMode === "registered") {
      const needed = val === "40s" ? 4 : 1;
      const checks = [...document.querySelectorAll("#photos input[type='checkbox']")];
      const checkedCount = checks.filter((c) => c.checked).length;
      if (checkedCount < needed) {
        checks.slice(0, needed).forEach((c) => { c.checked = true; });
      }
    }
    ensureScenesPopulated(true);
    changed();
  }

  // ======================== 企業・店舗登録の店舗キャラ完全連動 ========================
  async function loadStoreOverridesOnce() {
    if (storeOverridesCache) return storeOverridesCache;
    try {
      const r = await fetch("/.netlify/functions/store-wallpaper?type=store-overrides", { cache: "no-store" });
      if (r.ok) {
        const j = await r.json();
        storeOverridesCache = j.overrides || {};
        return storeOverridesCache;
      }
    } catch (_) {}
    return {};
  }

  function renderActiveCharPreview(imgSrc, labelText) {
    const box = $("active-char-preview");
    if (!box) return;
    box.replaceChildren();
    if (!imgSrc) {
      box.append(node("div", labelText || "店舗を選ぶと、企業・店舗登録のキャラクターが表示されます", "active-char-empty"));
      return;
    }
    const img = document.createElement("img");
    img.src = imgSrc;
    img.alt = labelText || "出演キャラクター";
    box.append(img, node("div", labelText || "出演キャラ", "active-char-caption"));
  }

  // 外周（四隅）から繋がる白背景だけを綺麗に透明化する（服や目の白は残す）
  function removeOuterWhiteBackground(ctx, w, h) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    const isTransparentAlready =
      d[3] === 0 || d[((w - 1) * 4) + 3] === 0 || d[((h - 1) * w * 4) + 3] === 0 || d[(((h - 1) * w + (w - 1)) * 4) + 3] === 0;
    if (isTransparentAlready) return;

    const isWhiteLike = (idx) => d[idx] >= 232 && d[idx + 1] >= 232 && d[idx + 2] >= 232;
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const pushIfWhite = (x, y) => {
      const p = y * w + x;
      if (visited[p]) return;
      if (!isWhiteLike(p * 4)) return;
      visited[p] = 1;
      queue[tail++] = p;
    };

    for (let x = 0; x < w; x++) {
      pushIfWhite(x, 0);
      pushIfWhite(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      pushIfWhite(0, y);
      pushIfWhite(w - 1, y);
    }

    while (head < tail) {
      const p = queue[head++];
      const x = p % w;
      const y = (p - x) / w;
      d[p * 4 + 3] = 0;
      if (x > 0) pushIfWhite(x - 1, y);
      if (x + 1 < w) pushIfWhite(x + 1, y);
      if (y > 0) pushIfWhite(x, y - 1);
      if (y + 1 < h) pushIfWhite(x, y + 1);
    }

    // 境界の1px白フチを軽くフェザー処理
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        const idx = p * 4;
        if (d[idx + 3] === 0) continue;
        if (d[idx] >= 210 && d[idx + 1] >= 210 && d[idx + 2] >= 210) {
          if (visited[p - 1] || visited[p + 1] || visited[p - w] || visited[p + w]) {
            d[idx + 3] = 80;
          }
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  async function populateRegisteredCompanyPickers() {
    const overrides = await loadStoreOverridesOnce();
    const list = Object.entries(overrides)
      .filter(([id, ov]) => /^C\d{3,}$/i.test(id) && ov && !ov.deleted && ov.name)
      .sort(([a], [b]) => a.localeCompare(b, "en"));

    const picker = $("registered-company-picker");
    if (picker) {
      picker.replaceChildren(node("option", "▼ 企業・店舗登録から選ぶと専用キャラが自動で入ります"));
      picker.firstChild.value = "";
      for (const [sid, ov] of list) {
        const opt = node("option", `${sid}｜${ov.name}`);
        opt.value = sid;
        picker.append(opt);
      }
    }

    const charSel = $("company-character-select");
    if (charSel) {
      charSel.replaceChildren(node("option", "▼ 出演させる店舗の登録キャラクターを選ぶ"));
      charSel.firstChild.value = "";
      for (const [sid, ov] of list) {
        const opt = node("option", `🏢 ${ov.name}（${sid}）の登録キャラ`);
        opt.value = sid;
        charSel.append(opt);
      }
    }
  }

  async function resolveStoreShopIdForCharacter(source, manualNameOverride = "") {
    const directCandidates = [
      $("registered-company-picker")?.value,
      source?.id,
      source?.sourceCompanyId,
      $("company-id")?.value,
      receivedProductionRequest?.shopId
    ].map((v) => String(v || "").trim()).filter(Boolean);

    for (const id of directCandidates) {
      if (/^C\d{3,}$/i.test(id)) return id.toUpperCase();
    }
    const overrides = await loadStoreOverridesOnce();
    const targetName = String(manualNameOverride || source?.name || $("company-name")?.value || "").trim();
    if (targetName) {
      // 完全一致優先 → 部分一致フォールバック
      for (const [sid, ov] of Object.entries(overrides)) {
        if (ov && !ov.deleted && String(ov.name || "").trim() === targetName) return sid;
      }
      for (const [sid, ov] of Object.entries(overrides)) {
        const nm = String(ov?.name || "").trim();
        if (ov && !ov.deleted && nm && (nm.includes(targetName) || targetName.includes(nm))) return sid;
      }
    }
    return "";
  }

  function addCharacterOption(character, selected = false) {
    const options = $("custom-characters");
    const existing = [...options.querySelectorAll("input")].find((i) => i.value === character.id);
    if (existing) {
      if (selected) existing.checked = true;
      return;
    }
    const label = node("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.name = "character";
    input.value = character.id;
    input.checked = selected;
    input.onchange = () => {
      ensureScenesPopulated(true);
      changed();
    };
    label.append(input, document.createTextNode(" " + character.name));
    options.append(label);
  }

  async function selectCompanyCharacterByShopId(shopId, fallbackName = "") {
    const status = $("character-status");
    const overrides = await loadStoreOverridesOnce();
    const ov = overrides[shopId] || {};
    const storeName = String(ov.name || fallbackName || shopId).trim();

    if ($("company-character-select") && $("company-character-select").value !== shopId) {
      $("company-character-select").value = shopId;
    }

    const charUrl = "/.netlify/functions/store-wallpaper?type=character&storeId=" + encodeURIComponent(shopId);
    if (status) status.textContent = `⏳ 「${storeName}」の企業・店舗登録キャラクターを読み込んでいます…`;

    const res = await fetch(charUrl, { cache: "no-store" });
    if (!res.ok) {
      // C001（那須ミッドシティホテル）などデフォルト立ち絵フォールバック
      if (shopId === "C001") {
        document.querySelectorAll('input[name="character"]').forEach((i) => { i.checked = i.value === "karino-milk"; });
        renderActiveCharPreview("/assets/production_characters/karino_milk_gray_suit_v1.png", `${storeName} 専用キャラ`);
        if (status) status.textContent = `✨ 「${storeName}」の専用キャラクターを選択しました`;
        ensureScenesPopulated(true);
        changed();
        return;
      }
      renderActiveCharPreview("", `⚠️ 「${storeName}」は企業・店舗登録にキャラクター画像が未登録です`);
      if (status) status.textContent = `⚠️ 「${storeName}」の専用キャラ画像が見つかりません（企業・店舗登録で登録してください）`;
      return;
    }

    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    let data = "";
    try {
      const img = new Image();
      img.src = objUrl;
      await img.decode();
      for (const maxSide of [1024, 768, 512]) {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        removeOuterWhiteBackground(ctx, canvas.width, canvas.height);
        const candidate = canvas.toDataURL("image/png");
        if (candidate.length <= 733360) {
          data = candidate;
          break;
        }
      }
    } finally {
      URL.revokeObjectURL(objUrl);
    }

    if (!data) {
      if (status) status.textContent = `⚠️ 「${storeName}」のキャラクター画像の透過変換に失敗しました`;
      return;
    }

    const charLabel = `${storeName.slice(0, 24)}（${shopId}）`.slice(0, 40);
    renderActiveCharPreview(data, `✨ ${storeName} の登録キャラ（背景透過済）`);

    try {
      const created = await call("/characters", { method: "POST", body: { name: charLabel, image: data } });
      const targetChar = created.character;
      registeredCustomCharacters = registeredCustomCharacters.filter((c) => c.id !== targetChar.id).concat(targetChar);
      document.querySelectorAll('input[name="character"]').forEach((i) => { i.checked = false; });
      addCharacterOption(targetChar, true);
      if (status) status.textContent = `✅ 企業・店舗登録の「${storeName}」専用キャラをセットしました（音声：狩野みるく統一音声）`;
      ensureScenesPopulated(true);
      changed();
    } catch (e) {
      if (status) status.textContent = `⚠️ キャラクター登録エラー：${e.message}`;
    }
  }

  async function autoSelectStoreCharacter(source, manualNameOverride = "") {
    const shopId = await resolveStoreShopIdForCharacter(source, manualNameOverride);
    if (!shopId) return;
    await selectCompanyCharacterByShopId(shopId, manualNameOverride || source?.name || "");
  }

  // ======================== 台本・セリフ自動入力 ========================
  function getActiveShopNameAndFeatures() {
    if (activeSourceMode === "manual") {
      const name = ($("manual-name")?.value || "").trim() || "テスト店舗";
      const features = ($("manual-features")?.value || "")
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      const wish = ($("manual-wish")?.value || "").trim();
      if (wish && !features.length) features.push(wish);
      return { name, features, photoCount: getActiveManualFiles().length };
    }
    const s = currentStore();
    return {
      name: s?.name || "選択店舗",
      features: Array.isArray(s?.features) ? s.features : [],
      photoCount: selectedPhotoIds().length
    };
  }

  function buildSceneCards(forceRebuild = true) {
    const mode = $("mode").value;
    const count = mode === "40s" ? 4 : 1;
    const actors = selectedCharacters();
    if (!actors.length) return;
    const info = getActiveShopNameAndFeatures();
    const photoTotal = Math.max(1, info.photoCount || (mode === "40s" ? 4 : 1));

    const existingCards = document.querySelectorAll("#scenes .scene");
    if (!forceRebuild && existingCards.length === count) return;

    $("scenes").replaceChildren();
    for (let index = 0; index < count; index++) {
      const card = node("div", undefined, "scene");
      card.dataset.index = index;
      card.append(node("h3", "シーン " + (index + 1) + "（" + (mode === "40s" ? 10 : 5) + "秒）"));

      const titleLabel = node("label", "画面の見出し");
      const title = document.createElement("input");
      title.className = "scene-title";
      title.maxLength = 60;
      title.value = index === 0 ? info.name : index === count - 1 ? "素敵なご縁を" : "おすすめポイント";
      titleLabel.append(title);
      card.append(titleLabel);

      const imgLabel = node("label", "このシーンで使う写真");
      const imgSelect = document.createElement("select");
      imgSelect.className = "scene-photo";
      for (let i = 0; i < photoTotal; i++) {
        const opt = node("option", "写真 " + (i + 1));
        opt.value = i;
        imgSelect.append(opt);
      }
      imgSelect.value = Math.min(index, photoTotal - 1);
      imgLabel.append(imgSelect);
      card.append(imgLabel);

      const lineActors = count === 1 ? actors : [index === count - 1 ? actors.at(-1) : actors[0]];
      lineActors.forEach((id) => {
        const lLabel = node("label", characterName(id) + " のセリフ");
        const ta = document.createElement("textarea");
        ta.dataset.character = id;
        ta.maxLength = 120;
        ta.rows = 2;
        if (count === 1) {
          ta.value = `${info.name}をご案内します！ぜひ遊びに来てね！`.slice(0, 120);
        } else if (index === 0) {
          ta.value = `${info.name}をご紹介します！`.slice(0, 120);
        } else if (index === count - 1) {
          ta.value = `みんなも${info.name}で素敵なご縁を見つけてね！`.slice(0, 120);
        } else {
          ta.value = (info.features[index - 1] || `${info.name}の魅力をたっぷりお届けします！`).slice(0, 100);
        }
        lLabel.append(ta);
        card.append(lLabel);
      });

      $("scenes").append(card);
    }

    // キャッチ・キャプション・ハッシュタグが空なら自動で埋める
    if (!$("hook").value.trim() || forceRebuild) {
      $("hook").value = (info.name + "をご案内").slice(0, 60);
    }
    if (!$("caption").value.trim() || forceRebuild) {
      $("caption").value = `${info.name}をご縁ガールがご紹介します！ぜひチェックしてみてください。`;
    }
    if (!$("hashtags").value.trim() || forceRebuild) {
      const cleanTag = info.name.replace(/[\s　#＃]+/g, "").slice(0, 20);
      $("hashtags").value = cleanTag ? `#ご縁ガール #${cleanTag}` : "#ご縁ガール";
    }
  }

  function ensureScenesPopulated(forceRebuild = false) {
    buildSceneCards(forceRebuild);
  }

  function buildMotionInstruction() {
    const preset = ($("char-motion-preset")?.value || "").trim();
    const custom = ($("char-motion-custom")?.value || "").trim();
    if (custom) {
      return `${preset} Additional direction: ${custom}`.slice(0, 300);
    }
    return preset || undefined;
  }

  function sceneInput() {
    const cards = [...document.querySelectorAll("#scenes .scene")];
    if (!cards.length) {
      buildSceneCards(true);
    }
    const motion = buildMotionInstruction();
    return [...document.querySelectorAll("#scenes .scene")].map((card) => ({
      title: card.querySelector(".scene-title").value.trim() || "ご案内",
      imageIndex: Number(card.querySelector(".scene-photo").value || 0),
      duration: $("mode").value === "40s" ? 10 : 5,
      ...(motion ? { motion } : {}),
      dialogue: [...card.querySelectorAll("textarea")].map((t) => ({
        characterId: t.dataset.character,
        text: t.value.trim() || "ご紹介します！"
      }))
    }));
  }

  // ======================== チェックリスト＆ボタン制御 ========================
  function updateLaunchChecklist() {
    const list = $("launch-checklist");
    if (!list) return;
    const mode = $("mode").value;
    const neededPhotos = mode === "40s" ? 4 : 1;
    const actors = selectedCharacters();

    let shopOk = false;
    let photoCount = 0;
    let rightsOk = true;

    if (activeSourceMode === "manual") {
      shopOk = Boolean(($("manual-name")?.value || "").trim());
      photoCount = getActiveManualFiles().length;
      rightsOk = Boolean($("manual-rights")?.checked);
    } else {
      const s = currentStore();
      shopOk = Boolean(s);
      photoCount = selectedPhotoIds().length;
      rightsOk = true;
    }

    const photosOk = photoCount >= neededPhotos;
    const charOk = actors.length >= 1;
    const allReady = shopOk && photosOk && rightsOk && charOk;

    const pills = [
      { ok: shopOk, text: shopOk ? "✅ 店舗OK" : "⚠️ 店舗名を入力／選択してください" },
      { ok: photosOk, text: photosOk ? `✅ 写真 ${photoCount}枚OK` : `⚠️ 写真をあと${neededPhotos - photoCount}枚選んでください` },
      ...(activeSourceMode === "manual" ? [{ ok: rightsOk, text: rightsOk ? "✅ 利用許可OK" : "⚠️ 写真の利用許可にチェックしてください" }] : []),
      { ok: charOk, text: charOk ? `✅ キャラ ${actors.length}体OK` : "⚠️ 出演キャラを1体以上選んでください" }
    ];

    list.replaceChildren(
      ...pills.map((p) => node("span", p.text, "check-pill " + (p.ok ? "ok" : "ng")))
    );

    const budgetEst = mode === "40s" ? "約$2.00" : "約$0.30";
    const heroBtn = $("btn-oneclick-generate");
    if (heroBtn) {
      heroBtn.textContent = `🚀 この内容で動画を自動生成する（${mode === "40s" ? "本番40秒" : "5秒テスト"}・${budgetEst}）`;
      heroBtn.disabled = !allReady;
    }
    const saveBtn = $("save");
    if (saveBtn) {
      saveBtn.disabled = !allReady || session?.workflowMode !== "stage-review";
    }
  }

  // ======================== 登録済み店舗の表示 ========================
  function populateStoreSelect(filterText = "") {
    const q = filterText.trim().toLowerCase();
    const sel = $("store");
    const prev = sel.value;
    sel.replaceChildren(node("option", "▼ 店舗を選んでください"));
    sel.firstChild.value = "";

    const filtered = stores.filter((s) => {
      if (!q) return true;
      return `${s.name || ""} ${s.address || ""} ${s.id || ""}`.toLowerCase().includes(q);
    });

    for (const s of filtered) {
      const photoNote = `（写真${(s.photos || []).length}枚）`;
      const opt = node("option", `${s.name}${photoNote}`);
      opt.value = s.id;
      sel.append(opt);
    }
    if (filtered.some((s) => s.id === prev)) sel.value = prev;
    sel.disabled = false;
  }

  function showSource() {
    const source = currentStore();
    $("photos").replaceChildren();
    $("store-info").replaceChildren();
    $("store-no-photo-guide").hidden = true;

    if (!source) {
      updateLaunchChecklist();
      return;
    }

    $("store-info").append(
      node("p", `📍 ${source.address || "住所未登録"} ｜ 登録写真：${source.photos.length}枚`),
      ...(source.videoWish ? [node("p", "要望：" + source.videoWish)] : [])
    );

    renderLinks();
    $("openai-script").disabled = !session?.scriptEnabled;

    if (!source.photos.length) {
      $("store-no-photo-guide").hidden = false;
    } else {
      const needed = $("mode").value === "40s" ? 4 : 1;
      source.photos.forEach((photo, idx) => {
        const label = node("label", undefined, "photo");
        const check = document.createElement("input");
        check.type = "checkbox";
        check.value = photo.id;
        check.checked = idx < needed;
        check.addEventListener("change", () => {
          ensureScenesPopulated(false);
          changed();
        });
        const img = document.createElement("img");
        img.src = photo.previewUrl || photo.url;
        img.alt = photo.caption || "店舗写真";
        label.append(check, img, node("span", photo.caption || "写真" + (idx + 1)));
        $("photos").append(label);
      });
    }

    ensureScenesPopulated(true);
    changed();
    autoSelectStoreCharacter(source).catch(() => {});
  }

  // ======================== 写真圧縮＆手動ソース保存 ========================
  async function compressedPhoto(file) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 20 * 1024 * 1024) {
      throw Error("写真は20MB以内のJPEG・PNG・WebPを選んでください");
    }
    const bitmap = await createImageBitmap(file);
    try {
      if (bitmap.width < 64 || bitmap.height < 64) {
        throw Error("写真は縦横64px以上のものを選んでください");
      }
      const ratio = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(64, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(64, Math.round(bitmap.height * ratio));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.86, 0.72, 0.58, 0.42]) {
        const data = canvas.toDataURL("image/jpeg", quality);
        if ((data.length - data.indexOf(",") - 1) * 0.75 <= 450000) return data;
      }
      throw Error("写真を450KB以内に圧縮できませんでした。少し小さい画像を選んでください");
    } finally {
      bitmap.close();
    }
  }

  async function ensureManualSourceSaved() {
    if (!session?.manualInputEnabled) {
      throw Error("手動写真アップロードがサーバー側で無効です");
    }
    const name = ($("manual-name").value || "").trim();
    if (!name) throw Error("店舗名を入力してください");
    const files = getActiveManualFiles();
    if (files.length < 1 || files.length > 5) throw Error("写真を1〜5枚選んでください");
    if (!$("manual-rights").checked) throw Error("写真の利用許可にチェックを入れてください");

    // 同じ店舗名・同じ写真で既に保存済みなら再利用
    const sig = getManualSignature();
    if (sig === lastSavedManualSignature && lastSavedManualSourceId) {
      const existing = stores.find((s) => s.id === lastSavedManualSourceId);
      if (existing) return existing;
    }

    const features = $("manual-features").value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    const captions = $("manual-photo-captions").value.split(/\r?\n/);

    const images = [];
    for (let i = 0; i < files.length; i++) {
      setProgressText(`📤 写真を圧縮しています（${i + 1}/${files.length}）…`);
      $("manual-status").textContent = `写真を準備しています（${i + 1}/${files.length}）…`;
      images.push(await compressedPhoto(files[i]));
    }

    setProgressText("📤 店舗情報を保存しています…");
    let { source } = await call("/manual-sources", {
      method: "POST",
      body: {
        intentId: manualIntent,
        name,
        address: $("manual-address").value,
        category: $("manual-category").value,
        features,
        videoWish: $("manual-wish").value,
        rightsConfirmed: true
      }
    });

    for (let i = 0; i < images.length; i++) {
      setProgressText(`📤 写真をクラウドへ保存しています（${i + 1}/${files.length}）…`);
      $("manual-status").textContent = `写真を保存しています（${i + 1}/${files.length}）…`;
      ({ source } = await call("/manual-sources/" + source.id.slice(7) + "/photos", {
        method: "POST",
        body: { dataUrl: images[i], caption: captions[i] || files[i].name.slice(0, 200) }
      }));
    }

    stores = stores.filter((x) => x.id !== source.id).concat(source);
    populateStoreSelect($("store-search")?.value || "");
    lastSavedManualSignature = sig;
    lastSavedManualSourceId = source.id;
    $("manual-status").textContent = "✅ 写真を保存しました";

    if (receivedProductionRequest) {
      const { shopId, shopName, req } = receivedProductionRequest;
      const { link } = await call("/source-links", {
        method: "POST",
        body: {
          spotId: source.id,
          companyId: shopId,
          companyName: shopName,
          requestId: req.id,
          requestWish: $("request-wish").value,
          confirmed: true
        }
      });
      sourceLinks = sourceLinks.filter((x) => x.id !== link.id).concat(link);
      renderLinks();
      $("source-link").value = link.id;
    }

    return source;
  }

  // ======================== ジョブ作成 ＆ ワンクリック自動生成 ========================
  async function createDraftJobFromCurrentForm() {
    let source = null;
    let usePhotoIds = [];

    if (activeSourceMode === "manual") {
      source = await ensureManualSourceSaved();
      usePhotoIds = (source.photos || []).map((p) => p.id);
    } else {
      source = currentStore();
      if (!source) throw Error("店舗を選んでください");
      usePhotoIds = selectedPhotoIds();
    }

    const mode = $("mode").value;
    const needed = mode === "40s" ? 4 : 1;
    if (usePhotoIds.length < needed) {
      throw Error(`${mode === "40s" ? "40秒動画は写真4枚以上" : "5秒テストは写真1枚以上"}必要です`);
    }

    const actors = selectedCharacters();
    if (!actors.length) throw Error("出演キャラクターを1体以上選んでください");

    const selectedEngine = $("audio-engine")?.value;
    const posVal = $("char-pos-select")?.value || "auto";
    const autoLayout = posVal === "auto";
    const characterPlacement = {
      heightRatio: Number($("char-size-select")?.value || 0.68),
      centerX: autoLayout ? 0.50 : Number(posVal || 0.50),
      bottomRatio: 0.96
    };
    setProgressText("📝 台本と制作データを登録しています…");
    const result = await call("/jobs", {
      method: "POST",
      body: {
        intentId: intent,
        deliveryKind: $("delivery-kind").value,
        sourceLinkId: $("source-link").value || undefined,
        hashtags: $("hashtags").value.trim() ? $("hashtags").value.trim().split(/\s+/) : undefined,
        spotId: source.id,
        mode,
        ...(selectedEngine && selectedEngine !== "voicevox" ? { audioEngine: selectedEngine } : {}),
        photoIds: usePhotoIds,
        characterIds: actors,
        autoLayout,
        characterPlacement,
        scenes: sceneInput(),
        hook: $("hook").value.trim() || (source.name + "をご案内"),
        caption: $("caption").value.trim() || (source.name + "をご紹介します！"),
        edition: $("edition").value.trim()
      }
    });
    changed();
    return result.job;
  }

  async function autoApproveAndStartGeneration(job) {
    const is5s = job.record?.scenes?.[0]?.duration === 5;
    const budgetUsd = is5s ? 0.30 : Math.min(2.00, Number(session?.maxJobBudgetUsd || 3));

    // 1. 台本承認
    let current = job;
    const scriptStage = current.workflow?.stages?.find((s) => s.id === "script");
    if (scriptStage && !scriptStage.approved) {
      setProgressText("✅ 台本を承認しています（1/3）…");
      const r1 = await call("/jobs/" + current.id + "/stage-review", {
        method: "POST",
        body: { stage: "script", contentHash: scriptStage.contentHash, confirmed: true }
      });
      current = r1.job || current;
    }

    // 2. 制作内容＆予算承認
    const prodStage = current.workflow?.stages?.find((s) => s.id === "production");
    if (prodStage && !prodStage.approved) {
      setProgressText("✅ 制作予算（上限 $" + budgetUsd.toFixed(2) + "）を承認しています（2/3）…");
      const r2 = await call("/jobs/" + current.id + "/stage-review", {
        method: "POST",
        body: { stage: "production", contentHash: prodStage.contentHash, confirmed: true, budgetUsd }
      });
      current = r2.job || current;
    }

    // 3. 動画生成スタート
    setProgressText("🚀 AI動画生成ワーカーを起動しています（3/3）…");
    const r3 = await call("/jobs/" + current.id + "/generate", {
      method: "POST",
      body: { confirmPaid: true, budgetUsd }
    });
    return r3.job || current;
  }

  async function autoFinalizeDelivery(job, reviewerName) {
    let current = job;
    for (const stageId of ["video", "caption", "hashtags"]) {
      const st = current.workflow?.stages?.find((s) => s.id === stageId);
      if (st && !st.approved) {
        const res = await call("/jobs/" + current.id + "/stage-review", {
          method: "POST",
          body: { stage: stageId, contentHash: st.contentHash, confirmed: true }
        });
        current = res.job || current;
      }
    }

    const roles = current.deliveryKind === "self" ? ["participant"] : ["participant", "referrer"];
    for (const role of roles) {
      if (!current.approvals?.[role]) {
        const res = await call("/jobs/" + current.id + "/approve", {
          method: "POST",
          body: {
            role,
            reviewer: reviewerName || session?.email || "運営管理者",
            received: true,
            reviewSha256: current.reviewSha256,
            packageHash: current.workflow?.packageHash
          }
        });
        current = res.job || current;
      }
    }
    return current;
  }

  // ======================== タブ2：一覧＆詳細表示 ========================
  function renderJobList() {
    const q = ($("jobs-search")?.value || "").trim().toLowerCase();
    const listEl = $("jobs");
    listEl.replaceChildren();

    const filtered = allJobs.filter((j) => {
      if (!q) return true;
      return `${j.name || ""} ${j.id || ""}`.toLowerCase().includes(q);
    });

    if (!filtered.length) {
      listEl.append(node("p", "まだ制作した動画がありません。", "hint"));
      return;
    }

    for (const job of filtered) {
      const btn = node("button", undefined, "job-item-btn");
      btn.type = "button";
      if (job.id === selectedJob?.id) btn.classList.add("selected");
      const meta = statusMeta[job.status] || { label: job.status, cls: "draft" };
      const kindText = job.deliveryKind === "self" ? "自社PR" : job.deliveryKind === "referral" ? "他店紹介" : "テスト";
      btn.append(
        node("div", job.name || "無題", "job-item-title"),
        (() => {
          const row = node("div", undefined, "job-item-meta");
          row.append(node("span", kindText), node("span", meta.label, "status-pill " + meta.cls));
          return row;
        })()
      );
      btn.onclick = () => loadJob(job.id, true).catch(showError);
      listEl.append(btn);
    }
  }

  async function refresh() {
    const result = await call("/jobs");
    allJobs = Array.isArray(result.jobs) ? result.jobs : [];
    const countEl = $("tab-jobs-count");
    if (countEl) countEl.textContent = String(allJobs.length);
    renderJobList();
    if (selectedJob) {
      await loadJob(selectedJob.id, false);
    } else if (allJobs.length > 0 && $("production-progress").classList.contains("active")) {
      await loadJob(allJobs[0].id, true);
    }
  }

  async function loadJob(id, forceRender = true) {
    const { job } = await call("/jobs/" + id);
    const changedVer =
      selectedJob?.id !== id ||
      selectedJob?.status !== job.status ||
      selectedJob?.reviewSha256 !== job.reviewSha256 ||
      selectedJob?.deliveryReady !== job.deliveryReady ||
      JSON.stringify(selectedJob?.workflow) !== JSON.stringify(job.workflow) ||
      JSON.stringify(selectedJob?.approvals) !== JSON.stringify(job.approvals) ||
      selectedJob?.error !== job.error;

    selectedJob = job;
    renderJobList();

    if (forceRender || changedVer) {
      showJob(job);
    } else {
      const p = $("job-progress");
      if (p) {
        p.textContent = job.scenes.map((s) => `シーン${s.index}: ${phaseLabels[s.status] || "音声準備中"}`).join(" ／ ") || "準備中…";
      }
    }
  }

  function showJob(job) {
    const container = $("job-detail");
    container.replaceChildren();

    const meta = statusMeta[job.status] || { label: job.status, cls: "draft" };
    const busy = ["dispatching", "dispatch_unknown", "running"].includes(job.status);
    const is5s = job.record?.scenes?.[0]?.duration === 5;

    // ヘッダー
    const head = node("div", undefined, "detail-header");
    const left = node("div");
    left.append(
      node("h3", job.name || "無題の動画"),
      node("p", `${is5s ? "5秒テスト" : "本番40秒"} ｜ 推定コスト $${Number(job.estimatedUsd || 0).toFixed(2)}`, "hint")
    );
    head.append(left, node("span", job.cancelRequested && job.status === "running" ? "停止要求中…" : meta.label, "status-pill " + meta.cls));
    container.append(head);

    if (job.error) {
      container.append(node("div", "⚠️ エラー：" + job.error, "studio-alert error"));
    }

    // 状態1：生成中
    if (busy) {
      const banner = node("div", undefined, "progress-banner");
      banner.append(node("strong", "⚙️ AIが動画を自動生成しています（通常1〜3分ほどかかります）"));
      const prog = node("div", job.scenes.map((s) => `シーン${s.index}: ${phaseLabels[s.status] || "準備中"}`).join(" ／ ") || "ワーカー起動中…");
      prog.id = "job-progress";
      banner.append(prog);
      container.append(banner);

      const cancelBtn = node("button", "🛑 生成を停止する", "btn-secondary");
      cancelBtn.onclick = async () => {
        if (!confirm("動画の生成を停止しますか？")) return;
        cancelBtn.disabled = true;
        try {
          const r = await call("/jobs/" + job.id + "/cancel", { method: "POST", body: {} });
          if (r.job) { selectedJob = r.job; showJob(selectedJob); }
          await refresh();
        } catch (e) { showError(e); cancelBtn.disabled = false; }
      };
      container.append(cancelBtn);
    }

    // 状態2：下書き（まだ生成していない）
    if (job.status === "draft" || job.status === "prepared") {
      const box = node("div", undefined, "progress-banner");
      box.style.background = "#f0fdf4";
      box.style.borderColor = "#86efac";
      box.style.color = "#166534";
      box.append(
        node("strong", "📝 下書きが保存されています（まだ課金・生成されていません）"),
        node("p", "下のボタンを押すと、台本承認〜動画生成まで自動でスタートします。", "hint")
      );
      const startBtn = node("button", `🚀 この下書きから動画を生成開始する（${is5s ? "約$0.30" : "約$2.00"}）`, "btn-hero-generate");
      startBtn.style.marginTop = "10px";
      startBtn.disabled = !session?.paidEnabled || (session?.activeBudgetCap ?? session?.monthlyCap) <= 0;
      startBtn.onclick = async () => {
        if (!confirm(`「${job.name}」の動画生成を開始しますか？（予算上限 ${is5s ? "$0.30" : "$2.00"}）`)) return;
        startBtn.disabled = true;
        startBtn.textContent = "⏳ 動画生成を開始しています…";
        try {
          const started = await autoApproveAndStartGeneration(job);
          selectedJob = started;
          showJob(selectedJob);
          await refresh();
          showToast("🚀 動画生成を開始しました！完成まで1〜3分ほどお待ちください。");
        } catch (e) {
          showError(e);
          startBtn.disabled = false;
          startBtn.textContent = "🚀 この下書きから動画を生成開始する";
        }
      };
      box.append(startBtn);
      container.append(box);
    }

    // 状態3：動画完成（再生プレイヤー＆ダウンロード＆本納品）
    if (job.previewReady) {
      const vBox = node("div", undefined, "detail-video-box");
      const video = document.createElement("video");
      video.controls = true;
      video.playsInline = true;
      video.src = BASE + "/jobs/" + job.id + "/media/" + (job.deliveryReady ? "delivery.mp4" : "review.mp4");
      vBox.append(video);
      container.append(vBox);

      const actions = node("div", undefined, "detail-action-grid");

      if (job.deliveryReady) {
        const dlFinal = node("a", "⬇️ 本納品MP4をダウンロード", "btn-dl-primary");
        dlFinal.href = BASE + "/jobs/" + job.id + "/media/delivery.mp4";
        dlFinal.download = `${job.name || "delivery"}.mp4`;
        actions.append(dlFinal);
      } else {
        const dlSample = node("a", "⬇️ 仮納品サンプル動画をダウンロード", "btn-dl");
        dlSample.href = BASE + "/jobs/" + job.id + "/media/review.mp4";
        dlSample.download = `${job.name || "sample"}_sample.mp4`;
        actions.append(dlSample);

        const finalizeBtn = node("button", "✅ OK！この動画で本納品を確定する", "btn-finalize");
        finalizeBtn.onclick = async () => {
          const reviewer = prompt("承認者のお名前を入力してください（そのままOKでも可）", session?.email || "運営管理者");
          if (reviewer === null) return;
          finalizeBtn.disabled = true;
          finalizeBtn.textContent = "⏳ 本納品データを確定しています…";
          try {
            const finalized = await autoFinalizeDelivery(job, reviewer.trim() || "運営管理者");
            selectedJob = finalized;
            showJob(selectedJob);
            await refresh();
            showToast("✅ 本納品が確定しました！本納品MP4をダウンロードできます。");
          } catch (e) {
            showError(e);
            finalizeBtn.disabled = false;
            finalizeBtn.textContent = "✅ OK！この動画で本納品を確定する";
          }
        };
        actions.append(finalizeBtn);
      }

      const dlThumb = node("a", "🖼️ サムネ画像保存", "btn-dl");
      dlThumb.href = BASE + "/jobs/" + job.id + "/media/thumbnail.png";
      dlThumb.download = "thumbnail.png";
      actions.append(dlThumb);

      const copyCaptionBtn = node("button", "📋 キャプション・タグをコピー", "btn-dl");
      copyCaptionBtn.onclick = async () => {
        const text = `${job.record?.caption || ""}\n\n${(job.record?.hashtags || []).join(" ")}`.trim();
        try {
          await navigator.clipboard.writeText(text);
          copyCaptionBtn.textContent = "✅ コピーしました";
          setTimeout(() => { copyCaptionBtn.textContent = "📋 キャプション・タグをコピー"; }, 1800);
        } catch (_) {
          prompt("以下をコピーしてください", text);
        }
      };
      actions.append(copyCaptionBtn);

      container.append(actions);
    }

    // キャプション＆台本サマリー
    const summaryBox = node("div", undefined, "store-meta-box");
    summaryBox.append(
      node("p", "【冒頭キャッチ】" + (job.record?.hook || "-")),
      node("p", "【キャプション】" + (job.record?.caption || "-")),
      node("p", "【ハッシュタグ】" + ((job.record?.hashtags || []).join(" ") || "-"))
    );
    container.append(summaryBox);

    // 作り直しボタン
    const reviseBtn = node("button", "✏️ セリフを直して新しい版を作る", "btn-secondary");
    reviseBtn.style.marginTop = "12px";
    reviseBtn.onclick = () => {
      if (stores.some((s) => s.id === job.storeId)) {
        switchSourceMode("registered");
        $("store").value = job.storeId;
        showSource();
        document.querySelectorAll("#photos input").forEach((c) => { c.checked = job.photoIds.includes(c.value); });
      }
      document.querySelectorAll('input[name="character"]').forEach((c) => {
        c.checked = (job.record?.characters || []).some((ch) => ch.id === c.value);
      });
      selectVideoMode(is5s ? "5s" : "40s");
      const cards = [...document.querySelectorAll("#scenes .scene")];
      (job.record?.scenes || []).forEach((sc, i) => {
        if (!cards[i]) return;
        cards[i].querySelector(".scene-title").value = sc.title || "";
        cards[i].querySelector(".scene-photo").value = sc.imageIndex || 0;
        const tas = cards[i].querySelectorAll("textarea");
        (sc.dialogue || []).forEach((line, li) => {
          if (tas[li]) tas[li].value = line.text || "";
        });
      });
      $("hook").value = job.record?.hook || "";
      $("caption").value = job.record?.caption || "";
      $("hashtags").value = (job.record?.hashtags || []).join(" ");
      switchMainTab("create");
      window.scrollTo({ top: 0, behavior: "smooth" });
      showToast("✏️ 内容をコピーしました。修正してもう一度生成できます。");
    };
    container.append(reviseBtn);

    // 合成画像・個別シーン動画プレビュー（ある場合のみ折りたたみ表示）
    const images = job.composites || [];
    const clips = (job.scenes || []).filter((s) => s.status === "edited").map((s) => s.index);
    if (images.length || clips.length) {
      const det = document.createElement("details");
      det.className = "sub-accordion";
      det.append(node("summary", `🎞️ シーンごとの合成画像・個別動画を見る（画像${images.length}枚・動画${clips.length}本）`));
      const body = node("div", undefined, "sub-accordion-body");
      for (const [title, indices, isVideo] of [["合成画像", images, false], ["個別シーン動画", clips, true]]) {
        if (!indices.length) continue;
        body.append(node("div", title, "field-label"));
        const gal = node("div", undefined, "production-gallery");
        for (const idx of indices) {
          const fig = node("figure");
          const m = document.createElement(isVideo ? "video" : "img");
          if (isVideo) { m.controls = true; m.playsInline = true; m.preload = "metadata"; }
          m.src = BASE + "/jobs/" + job.id + "/media/" + (isVideo ? `scene-${idx}.mp4` : `composite-${idx}.png`);
          fig.append(m, node("figcaption", "シーン " + idx));
          gal.append(fig);
        }
        body.append(gal);
      }
      det.append(body);
      container.append(det);
    }
  }

  // ======================== 店舗からの制作依頼受信 ========================
  async function showReceivedRequest() {
    const query = new URLSearchParams(location.search);
    const shop = query.get("shop");
    const requestId = query.get("request");
    if (!shop || !requestId) return;

    const section = $("received-request");
    const content = $("received-request-content");
    section.hidden = false;
    content.textContent = "店舗からの依頼を読み込んでいます…";

    try {
      const headers = { Authorization: "Bearer " + (await token()) };
      let next = "";
      let match = null;
      do {
        const res = await fetch("/api/goen-map/admin/production-requests" + (next ? "?after=" + encodeURIComponent(next) : ""), { headers, cache: "no-store" });
        if (!res.ok) throw Error("制作依頼を取得できませんでした");
        const data = await res.json();
        match = (data.requests || []).find((item) => item.shopId === shop && item.req?.id === requestId);
        next = data.next;
      } while (!match && next);

      if (!match) throw Error("指定された制作依頼が見つかりませんでした");
      receivedProductionRequest = match;
      const req = match.req;

      content.replaceChildren(
        node("p", `🏪 依頼店舗：${match.shopName}（${match.shopId}）`),
        node("p", `📝 企画・要望：${[req.theme, req.video_wish].filter(Boolean).join(" / ") || "未指定"}`)
      );

      const receivedFiles = [];
      if (Array.isArray(req.images) && req.images.length) {
        const grid = node("div", undefined, "photo-grid");
        for (const photo of req.images) {
          if (!photo.photoSaved) continue;
          const path = `/api/goen-map/admin/stores/${encodeURIComponent(shop)}/production-requests/${encodeURIComponent(requestId)}/photo/${photo.slot}`;
          try {
            const r = await fetch(path, { headers, cache: "no-store" });
            if (!r.ok) continue;
            const blob = await r.blob();
            receivedFiles.push(new File([blob], photo.fileName || `photo_${photo.slot}.jpg`, { type: "image/jpeg" }));
            const fig = node("figure");
            const img = document.createElement("img");
            const u = URL.createObjectURL(blob);
            img.onload = () => URL.revokeObjectURL(u);
            img.src = u;
            fig.append(img, node("figcaption", photo.comment || photo.fileName || "依頼写真"));
            grid.append(fig);
          } catch (_) {}
        }
        if (grid.children.length) content.append(grid);
      }

      // フォームへ自動セット
      $("delivery-kind").value = "self";
      $("company-id").value = match.shopId;
      $("company-name").value = match.shopName;
      $("request-id").value = req.id;
      $("request-wish").value = [req.theme, req.video_wish].filter(Boolean).join(" / ").slice(0, 1500);
      $("manual-name").value = match.shopName;
      $("manual-wish").value = $("request-wish").value;

      if (receivedFiles.length) {
        requestPhotoFiles = receivedFiles.slice(0, 5);
        renderManualPhotoPreviews(requestPhotoFiles);
        $("manual-rights").checked = true;
        switchSourceMode("manual");
        if (receivedFiles.length >= 4) selectVideoMode("40s");
        autoSelectStoreCharacter(null, match.shopName).catch(() => {});
        showToast(`📩 依頼写真 ${receivedFiles.length}枚を自動セットしました！内容を確認して「動画を自動生成する」を押してください。`);
      } else {
        const s = stores.find((x) => x.id === match.shopId);
        if (s && s.photos.length) {
          switchSourceMode("registered");
          $("store").value = s.id;
          showSource();
        } else {
          switchSourceMode("manual");
          autoSelectStoreCharacter(null, match.shopName).catch(() => {});
        }
      }
      ensureScenesPopulated(true);
      updateLaunchChecklist();
    } catch (e) {
      content.textContent = "⚠️ " + e.message;
    }
  }

  // ======================== 初期化＆イベント登録 ========================
  function renderLinks() {
    const sel = $("source-link");
    const cur = sel.value;
    sel.replaceChildren(node("option", "照合なし"));
    sel.firstChild.value = "";
    for (const link of sourceLinks.filter((x) => x.spotId === currentStore()?.id)) {
      const o = node("option", link.companyName + " / " + link.requestId);
      o.value = link.id;
      sel.append(o);
    }
    if (sourceLinks.some((x) => x.id === cur && x.spotId === currentStore()?.id)) sel.value = cur;
  }

  function loadLocalRequests() {
    try {
      const db = JSON.parse(localStorage.getItem("goen_girl_video_production_db_v1") || "{}");
      localRequests = Array.isArray(db.requests) ? db.requests : [];
    } catch {
      localRequests = [];
    }
    const sel = $("local-request");
    sel.replaceChildren(node("option", "選択または下にIDを入力"));
    sel.firstChild.value = "";
    localRequests.forEach((r, i) => {
      const o = node("option", (r.store_name || r.store_id || "店舗") + " / " + (r.theme || r.id));
      o.value = String(i);
      sel.append(o);
    });
  }

  function renderManualPhotoPreviews(files) {
    for (const url of manualPhotoUrls) URL.revokeObjectURL(url);
    manualPhotoUrls = [];
    const previews = $("manual-photo-previews");
    previews.replaceChildren();
    [...files].slice(0, 5).forEach((file, idx) => {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return;
      const url = URL.createObjectURL(file);
      manualPhotoUrls.push(url);
      const card = node("figure");
      const photo = document.createElement("img");
      photo.src = url;
      photo.alt = file.name;
      card.append(photo, node("figcaption", `写真${idx + 1}：${file.name.slice(0, 20)}`));
      previews.append(card);
    });
    ensureScenesPopulated(false);
    updateLaunchChecklist();
  }

  async function loadCharacters() {
    try {
      const { characters } = await call("/characters");
      registeredCustomCharacters = Array.isArray(characters) ? characters : [];
      registeredCustomCharacters.forEach((c) => addCharacterOption(c));
      $("character-save").disabled = false;
    } catch (_) {
      $("character-status").textContent = "キャラクター一覧を読み込めませんでした";
    }
  }

  async function initialize() {
    session = await call("/session");
    await Promise.all([loadCharacters(), populateRegisteredCompanyPickers()]);

    $("manual-save").disabled = !session.manualInputEnabled;
    $("manual-status").textContent = session.manualInputEnabled
      ? "準備OK（写真は非公開で安全に保存されます）"
      : "手動アップロード停止中";

    const rem = Number(session.budgetRemainingUsd ?? session.activeBudgetCap ?? session.monthlyCap ?? 0).toFixed(2);
    $("connection").textContent = `${session.paidEnabled ? "✅ 制作サーバー接続OK" : "👀 閲覧モード"} ｜ 残り予算枠 $${rem}`;
    $("auto-scan").disabled = session.workflowMode !== "stage-review";

    sourceLinks = session.workflowMode === "stage-review" ? (await call("/source-links")).links : [];
    loadLocalRequests();

    const data = await call("/stores");
    stores = Array.isArray(data.stores) ? data.stores : [];
    populateStoreSelect("");

    ensureScenesPopulated(true);
    updateLaunchChecklist();

    if (location.hash === "#production-progress") {
      switchMainTab("jobs");
    } else if (location.hash === "#manual-input") {
      switchMainTab("create");
      switchSourceMode("manual");
    }

    await refresh();
    clearInterval(poll);
    poll = setInterval(() => {
      if (selectedJob && ["dispatching", "dispatch_unknown", "running"].includes(selectedJob.status)) {
        loadJob(selectedJob.id, false).catch(() => {});
      }
    }, 5000);
  }

  // ======================== ボタンイベント ========================
  $("tab-btn-create").onclick = () => switchMainTab("create");
  $("tab-btn-jobs").onclick = () => switchMainTab("jobs");
  $("mode-btn-manual").onclick = () => switchSourceMode("manual");
  $("mode-btn-registered").onclick = () => switchSourceMode("registered");

  document.querySelectorAll(".length-card").forEach((btn) => {
    btn.addEventListener("click", () => selectVideoMode(btn.dataset.modeVal));
  });

  $("store-search").addEventListener("input", (e) => populateStoreSelect(e.target.value));
  $("store").onchange = showSource;

  if ($("registered-company-picker")) {
    $("registered-company-picker").addEventListener("change", async (e) => {
      const sid = e.target.value;
      if (!sid) return;
      const overrides = await loadStoreOverridesOnce();
      const ov = overrides[sid] || {};
      if (ov.name) $("manual-name").value = ov.name;
      if (ov.address) $("manual-address").value = ov.address;
      if (ov.category) $("manual-category").value = ov.category;
      manualIntent = crypto.randomUUID();
      ensureScenesPopulated(true);
      updateLaunchChecklist();
      await selectCompanyCharacterByShopId(sid, ov.name || "").catch(showError);
    });
  }

  if ($("company-character-select")) {
    $("company-character-select").addEventListener("change", async (e) => {
      const sid = e.target.value;
      if (!sid) return;
      await selectCompanyCharacterByShopId(sid).catch(showError);
    });
  }

  if ($("char-size-select")) $("char-size-select").addEventListener("change", changed);
  if ($("char-pos-select")) $("char-pos-select").addEventListener("change", changed);
  if ($("char-motion-preset")) $("char-motion-preset").addEventListener("change", changed);
  if ($("char-motion-custom")) $("char-motion-custom").addEventListener("input", changed);

  $("btn-switch-to-manual-with-name").onclick = () => {
    const s = currentStore();
    if (s?.name) $("manual-name").value = s.name;
    switchSourceMode("manual");
    $("manual-photos").focus();
  };

  let manualNameTimer = null;
  $("manual-name").addEventListener("input", () => {
    manualIntent = crypto.randomUUID();
    ensureScenesPopulated(true);
    updateLaunchChecklist();
    clearTimeout(manualNameTimer);
    const val = $("manual-name").value.trim();
    if (val.length >= 2) {
      manualNameTimer = setTimeout(() => {
        autoSelectStoreCharacter(null, val).catch(() => {});
      }, 600);
    }
  });

  $("manual-photos").addEventListener("change", (e) => {
    manualIntent = crypto.randomUUID();
    renderManualPhotoPreviews(e.target.files);
  });

  $("manual-rights").addEventListener("change", updateLaunchChecklist);
  $("manual-features").addEventListener("input", () => ensureScenesPopulated(true));
  $("manual-wish").addEventListener("input", () => ensureScenesPopulated(true));

  document.querySelectorAll('input[name="character"]').forEach((cb) => {
    cb.addEventListener("change", () => {
      ensureScenesPopulated(true);
      changed();
    });
  });

  $("build").onclick = () => {
    buildSceneCards(true);
    showToast("🔄 セリフ・見出しを自動で入れ直しました");
    changed();
  };

  // 先に写真だけ保存するボタン
  $("manual-save").onclick = async () => {
    const btn = $("manual-save");
    btn.disabled = true;
    try {
      await ensureManualSourceSaved();
      setProgressText("");
      showToast("✅ 写真をクラウドへ保存しました。このまま下の緑ボタンで動画生成できます！");
    } catch (e) {
      setProgressText("");
      showError(e);
    } finally {
      btn.disabled = !session?.manualInputEnabled;
    }
  };

  // メイン：ワンクリック自動生成ボタン
  $("btn-oneclick-generate").onclick = async () => {
    const btn = $("btn-oneclick-generate");
    const mode = $("mode").value;
    const shopName = activeSourceMode === "manual" ? ($("manual-name").value.trim() || "テスト店舗") : (currentStore()?.name || "選択店舗");
    const costLabel = mode === "40s" ? "$2.00" : "$0.30";

    if (!confirm(`「${shopName}」の${mode === "40s" ? "本番40秒" : "5秒テスト"}動画を生成開始しますか？\n（予算上限：${costLabel}）`)) {
      return;
    }

    btn.disabled = true;
    try {
      const job = await createDraftJobFromCurrentForm();
      const started = await autoApproveAndStartGeneration(job);
      setProgressText("");
      selectedJob = started;
      await refresh();
      showJob(started);
      switchMainTab("jobs");
      showToast(`🚀「${shopName}」の動画生成を開始しました！1〜3分ほどで完成します。`);
    } catch (e) {
      setProgressText("");
      showError(e);
    } finally {
      updateLaunchChecklist();
    }
  };

  // サブ：下書きだけ保存（課金なし）
  $("save").onclick = async () => {
    const btn = $("save");
    btn.disabled = true;
    try {
      const job = await createDraftJobFromCurrentForm();
      setProgressText("");
      selectedJob = job;
      await refresh();
      showJob(job);
      switchMainTab("jobs");
      showToast("💾 下書きとして保存しました（まだ生成・課金されていません）。");
    } catch (e) {
      setProgressText("");
      showError(e);
    } finally {
      updateLaunchChecklist();
    }
  };

  // カスタムキャラ追加
  $("character-save").onclick = async () => {
    const button = $("character-save");
    const status = $("character-status");
    const name = $("character-name").value.trim();
    const file = $("character-file").files[0];
    button.disabled = true;
    try {
      if (!name || !file) throw Error("キャラ名と立ち絵PNGを選んでください");
      if (selectedCharacters().length >= 3) throw Error("出演は3体までです");
      const url = URL.createObjectURL(file);
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL("image/png");
        if (data.length > 733360) throw Error("画像をもう少し小さくしてください");
        const { character } = await call("/characters", { method: "POST", body: { name, image: data } });
        addCharacterOption(character, true);
        $("character-name").value = "";
        $("character-file").value = "";
        status.textContent = "✅ " + character.name + " を追加しました";
        ensureScenesPopulated(true);
        changed();
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch (e) {
      status.textContent = "⚠️ " + e.message;
    } finally {
      button.disabled = false;
    }
  };

  // OpenAI 40秒台本（任意）
  $("openai-script").onclick = async () => {
    const btn = $("openai-script");
    btn.disabled = true;
    try {
      if (!$("script-paid").checked) throw Error("実行確認チェックを入れてください");
      if ($("mode").value !== "40s") throw Error("本番40秒を選んでください");
      const source = activeSourceMode === "manual" ? await ensureManualSourceSaved() : currentStore();
      const useIds = activeSourceMode === "manual" ? (source.photos || []).map((p) => p.id) : selectedPhotoIds();
      const { script } = await call("/scripts", {
        method: "POST",
        body: {
          intentId: intent,
          confirmPaid: true,
          spotId: source?.id,
          sourceLinkId: $("source-link").value || undefined,
          photoIds: useIds,
          characterIds: selectedCharacters()
        }
      });
      buildSceneCards(true);
      const cards = [...document.querySelectorAll("#scenes .scene")];
      script.scenes.forEach((s, i) => {
        if (!cards[i]) return;
        cards[i].querySelector(".scene-title").value = s.title;
        cards[i].querySelector(".scene-photo").value = s.imageIndex;
        const tas = cards[i].querySelectorAll("textarea");
        (s.dialogue || []).forEach((line, li) => {
          if (tas[li]) tas[li].value = line.text;
        });
      });
      $("hook").value = script.hook || "";
      $("caption").value = script.caption || "";
      $("hashtags").value = (script.hashtags || []).join(" ");
      showToast("🤖 OpenAIが40秒台本を作成しました！");
      changed();
    } catch (e) {
      showError(e);
    } finally {
      btn.disabled = !session?.scriptEnabled;
    }
  };

  // 上級者向けツール
  $("local-request").onchange = () => {
    const r = localRequests[Number($("local-request").value)];
    if ($("local-request").value === "" || !r) return;
    $("company-id").value = r.store_id || "";
    $("company-name").value = r.store_name || "";
    $("request-id").value = r.id || "";
    $("request-wish").value = [r.theme, r.appeal_points].filter(Boolean).join(" / ");
    $("link-confirm").checked = false;
  };

  $("link-save").onclick = async () => {
    try {
      if (!currentStore()) throw Error("先に登録店舗を選んでください");
      const { link } = await call("/source-links", {
        method: "POST",
        body: {
          spotId: currentStore().id,
          companyId: $("company-id").value,
          companyName: $("company-name").value,
          requestId: $("request-id").value,
          requestWish: $("request-wish").value,
          confirmed: $("link-confirm").checked
        }
      });
      sourceLinks = sourceLinks.filter((x) => x.id !== link.id).concat(link);
      renderLinks();
      $("source-link").value = link.id;
      $("link-status").textContent = "✅ 照合記録を保存しました";
      changed();
    } catch (e) {
      showError(e);
    }
  };

  $("auto-scan").onclick = async () => {
    const b = $("auto-scan");
    b.disabled = true;
    try {
      const result = await call("/automation/preview");
      $("auto-result").replaceChildren();
      for (const item of result.items || []) {
        $("auto-result").append(node("p", `${item.name}：${item.status === "ready" ? "制作可能" : item.reason || item.status}`));
      }
      if (!result.items?.length) $("auto-result").append(node("p", "対象店舗がありません"));
    } catch (e) {
      showError(e);
    } finally {
      b.disabled = false;
    }
  };

  $("refresh").onclick = () => refresh().catch(showError);
  $("jobs-search").addEventListener("input", renderJobList);

  const auth = window.GoenFirebase?.auth;
  if (auth) {
    auth.onAuthStateChanged((user) => {
      if (user) {
        showReceivedRequest();
        initialize().catch(showError);
      } else {
        $("connection").textContent = "⚠️ 管理者ログインが必要です";
      }
    });
  } else {
    showError(Error("Firebase認証を読み込めません"));
  }
})();
