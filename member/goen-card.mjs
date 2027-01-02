/**
 * 縁musubi デジタル会員証モジュール（トップページ最上部）
 * (member/goen-card.mjs)
 *
 * 機能：
 * - 背景色の選択（7色グラデーション・localStorage保存）
 * - ご縁ロゴ（img/goen-card-watermark.png）を背景で浮かび上がらせる透かし演出
 * - 会員画像：スマホの写真から取り込み（軽量圧縮保存） OR ご縁ガールキャラクターから選択
 * - 会員ID・ニックネーム・誕生日（月/日）・登録地域・会員ランクを表示
 */
(function () {
  "use strict";

  const STORAGE_KEY = "goen_musubi_digital_card_v1";

  const CARD_THEMES = [
    { id: "purple", label: "パープル", swatch: "#b84ad8", bg: "linear-gradient(135deg, #c85ce2 0%, #9b30c7 52%, #7c22ad 100%)", border: "#e9b3ff" },
    { id: "sakura", label: "さくらピンク", swatch: "#ec4899", bg: "linear-gradient(135deg, #f472b6 0%, #db2777 55%, #be185d 100%)", border: "#fbcfe8" },
    { id: "sky", label: "スカイブルー", swatch: "#0284c7", bg: "linear-gradient(135deg, #38bdf8 0%, #0284c7 52%, #1d4ed8 100%)", border: "#bae6fd" },
    { id: "emerald", label: "エメラルド", swatch: "#10b981", bg: "linear-gradient(135deg, #34d399 0%, #059669 55%, #047857 100%)", border: "#a7f3d0" },
    { id: "gold", label: "ゴールド", swatch: "#d97706", bg: "linear-gradient(135deg, #f59e0b 0%, #d97706 55%, #b45309 100%)", border: "#fde68a" },
    { id: "crimson", label: "えんじ", swatch: "#dc2626", bg: "linear-gradient(135deg, #ef4444 0%, #b91c1c 55%, #7f1d1d 100%)", border: "#fecaca" },
    { id: "noir", label: "プレミアム黒", swatch: "#1e293b", bg: "linear-gradient(135deg, #334155 0%, #0f172a 60%, #020617 100%)", border: "#94a3b8" }
  ];

  const FALLBACK_STORE_CHARACTERS = [
    { id: "store:C001", storeId: "C001", name: "那須ミッドシティホテル", charName: "狩野みるく", prefecture: "栃木県", municipality: "那須塩原市", img: "../assets/karino-milk-midcity.png", fallback: "../assets/karino-milk.png" },
    { id: "store:C003", storeId: "C003", name: "高野山真言宗 高福寺", charName: "那須乃つつじ", prefecture: "栃木県", municipality: "那須町", img: "/.netlify/functions/store-wallpaper?type=character&storeId=C003", fallback: "../assets/nasuno-tsutsuji.png" },
    { id: "store:C004", storeId: "C004", name: "光丸山法輪寺", charName: "大俵ちか", prefecture: "栃木県", municipality: "大田原市", img: "img/main-otawara-chika.png?v=20270102", fallback: "img/main-otawara-chika.png?v=20270102" },
    { id: "store:C005", storeId: "C005", name: "那須らいず", charName: "狩野みるく", prefecture: "栃木県", municipality: "那須塩原市", img: "img/char-c005-nasuraizu.png?v=20270102", fallback: "../assets/karino-milk-midcity.png" },
    { id: "store:C006", storeId: "C006", name: "那須山千春運営事務局", charName: "狩野みるく", prefecture: "栃木県", municipality: "那須塩原市", img: "img/char-c006-nasuyama.png?v=20270102", fallback: "../assets/karino-milk-midcity.png" },
    { id: "store:C007", storeId: "C007", name: "のんのん屋", charName: "狩野みるく", prefecture: "栃木県", municipality: "那須塩原市", img: "img/char-c007-nonnonya.png?v=20270102", fallback: "/store-app/img/char-nonnonya.png" }
  ];

  // 旧選択ID互換用
  const LEGACY_CHAR_MAP = {
    "otawara-chika": { name: "大俵ちか", img: "img/main-otawara-chika.png?v=20270102", fallback: "" },
    "karino-milk": { name: "狩野みるく", img: "../assets/karino-milk-midcity.png", fallback: "../assets/karino-milk.png" },
    "nasuno-tsutsuji": { name: "那須乃つつじ", img: "../assets/nasuno-tsutsuji.png", fallback: "" }
  };

  let storeCharacters = [...FALLBACK_STORE_CHARACTERS];
  let storeCharactersLoaded = false;
  let selectedPrefecture = "";
  let selectedMunicipality = "";

  function parsePrefAndMuni(address) {
    const raw = String(address || "").trim();
    const prefMatch = raw.match(/^(北海道|東京都|(?:京都|大阪)府|.{2,3}県)/);
    const prefecture = prefMatch ? prefMatch[1] : "栃木県";
    const rest = prefMatch ? raw.slice(prefMatch[0].length).trim() : raw;
    const muniMatch = rest.match(/^(?:[^\s　]+?郡)?([^\s　]+?[市区町村])/);
    let municipality = muniMatch ? muniMatch[1] : "";
    if (!municipality) {
      if (raw.includes("那須塩原")) municipality = "那須塩原市";
      else if (raw.includes("大田原")) municipality = "大田原市";
      else if (raw.includes("那須町")) municipality = "那須町";
      else municipality = "その他";
    }
    return { prefecture, municipality };
  }

  function resolveInstalledStoreCharImg(storeId, ov) {
    const sid = String(storeId || "").trim().toUpperCase();
    if (sid === "C001") return "../assets/karino-milk-midcity.png";
    if (sid === "C004") return "img/main-otawara-chika.png?v=20270102";
    if (sid === "C005") return "img/char-c005-nasuraizu.png?v=20270102";
    if (sid === "C006") return "img/char-c006-nasuyama.png?v=20270102";
    if (sid === "C007") return "img/char-c007-nonnonya.png?v=20270102";
    const icon = String(ov?.characterIconUrl || "").trim();
    if (icon && !icon.includes("karino-milk.png")) return icon;
    return `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(storeId)}`;
  }

  async function loadInstalledStoreCharacters() {
    if (storeCharactersLoaded) return;
    storeCharactersLoaded = true;
    try {
      const res = await fetch("/.netlify/functions/store-wallpaper?type=store-overrides", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      const overrides = data?.overrides || {};
      const loaded = [];
      for (const [storeId, ov] of Object.entries(overrides)) {
        if (!/^C\d{3,}$/i.test(storeId) || !ov || ov.deleted || !ov.name) continue;
        const { prefecture, municipality } = parsePrefAndMuni(ov.address);
        loaded.push({
          id: `store:${storeId}`,
          storeId,
          name: String(ov.name).trim(),
          charName: String(ov.characterName || "ご縁ガール").trim(),
          prefecture,
          municipality,
          img: resolveInstalledStoreCharImg(storeId, ov),
          fallback: "../assets/karino-milk-midcity.png"
        });
      }
      if (loaded.length > 0) {
        loaded.sort((a, b) => a.storeId.localeCompare(b.storeId, "en"));
        storeCharacters = loaded;
        render();
      }
    } catch (_) {}
  }

  let memberCtx = { state: null, currentUser: null, policy: null, memberId: null, openEdit: null };
  let charPickerOpen = false;
  let customizeOpen = false;

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          if (parsed.charId === "en-yui" || parsed.charId === "moo-chan") {
            return { ...parsed, avatarMode: "empty", charId: "" };
          }
          return parsed;
        }
      }
    } catch (_) {}
    return { themeId: "purple", avatarMode: "empty", charId: "", photoDataUrl: "" };
  }

  function savePrefs(patch) {
    const next = { ...loadPrefs(), ...patch };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch (_) {}
    return next;
  }

  async function compressUploadedImage(file) {
    const bitmap = await createImageBitmap(file);
    try {
      const maxDim = 480;
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bitmap, 0, 0, w, h);
      return canvas.toDataURL("image/jpeg", 0.82);
    } finally {
      bitmap.close();
    }
  }

  function resolveAvatar(prefs) {
    if (prefs.avatarMode === "photo" && prefs.photoDataUrl) {
      return { src: prefs.photoDataUrl, fallback: "", alt: "会員写真", isPhoto: true, isEmpty: false };
    }
    if (prefs.avatarMode === "character" && prefs.charId) {
      const ch = storeCharacters.find((c) => c.id === prefs.charId);
      if (ch) {
        return { src: ch.img, fallback: ch.fallback || "", alt: `${ch.name}（${ch.charName}）`, isPhoto: false, isEmpty: false };
      }
      if (prefs.charImg) {
        return { src: prefs.charImg, fallback: "../assets/karino-milk-midcity.png", alt: prefs.charName || "ご縁ガール", isPhoto: false, isEmpty: false };
      }
      const legacy = LEGACY_CHAR_MAP[prefs.charId];
      if (legacy) {
        return { src: legacy.img, fallback: legacy.fallback || "", alt: legacy.name, isPhoto: false, isEmpty: false };
      }
    }
    return { src: "", fallback: "", alt: "", isPhoto: false, isEmpty: true };
  }

  function render() {
    const root = document.getElementById("member-digital-card-root");
    if (!root) return;

    const prefs = loadPrefs();
    const theme = CARD_THEMES.find((t) => t.id === prefs.themeId) || CARD_THEMES[0];
    const avatar = resolveAvatar(prefs);

    const profile = memberCtx.state?.profile || null;
    const memberId = memberCtx.memberId || profile?.memberId || memberCtx.state?.memberId || "";
    const nickname = (profile?.nickname || memberCtx.currentUser?.displayName || "").trim();
    const prefName = profile?.prefecture || "";
    const muniName = profile?.municipality || "";
    const locationText = [prefName, muniName].filter(Boolean).join(" ");
    const birthMonth = Number(profile?.birthMonth || 0);
    const birthDay = Number(profile?.birthDay || 0);
    const hasBirthday = birthMonth >= 1 && birthMonth <= 12 && birthDay >= 1 && birthDay <= 31;
    const planLabel = memberCtx.policy?.name || (memberCtx.currentUser ? "無料会員" : "ゲスト");

    const avatarImgHtml = avatar.isEmpty
      ? `<div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;background:rgba(255,255,255,0.92);color:#94a3b8;font-size:10.5px;font-weight:800;text-align:center;padding:6px;box-sizing:border-box;">
           <span style="font-size:22px;opacity:0.65;">📷</span>
           <span>画像未設定</span>
         </div>`
      : avatar.isPhoto
        ? `<img src="${esc(avatar.src)}" alt="${esc(avatar.alt)}" draggable="false" style="width:100%;height:100%;object-fit:cover;display:block;pointer-events:none;-webkit-touch-callout:none;user-select:none;">`
        : `<img src="${esc(avatar.src)}" alt="${esc(avatar.alt)}" draggable="false" ${avatar.fallback ? `onerror="this.onerror=null;this.src='${esc(avatar.fallback)}';"` : ""} style="width:100%;height:100%;object-fit:contain;object-position:bottom center;display:block;background:rgba(255,255,255,0.92);pointer-events:none;-webkit-touch-callout:none;user-select:none;">`;

    const colorSwatchesHtml = CARD_THEMES.map((t) => {
      const selected = t.id === theme.id;
      return `
        <button type="button" data-card-theme="${esc(t.id)}" title="${esc(t.label)}" aria-label="背景色：${esc(t.label)}"
          style="width:30px;height:30px;border-radius:999px;background:${t.bg};border:${selected ? "3px solid #0f172a" : "2px solid #ffffff"};box-shadow:${selected ? "0 0 0 2px #f59e0b" : "0 2px 6px rgba(15,23,42,0.2)"};cursor:pointer;padding:0;flex-shrink:0;">
        </button>
      `;
    }).join("");

    const prefList = Array.from(new Set(storeCharacters.map((c) => c.prefecture).filter(Boolean)));
    const muniSource = selectedPrefecture
      ? storeCharacters.filter((c) => c.prefecture === selectedPrefecture)
      : storeCharacters;
    const muniList = Array.from(new Set(muniSource.map((c) => c.municipality).filter(Boolean)));
    if (selectedMunicipality && !muniList.includes(selectedMunicipality)) {
      selectedMunicipality = "";
    }
    const visibleChars = storeCharacters.filter((c) => {
      if (selectedPrefecture && c.prefecture !== selectedPrefecture) return false;
      if (selectedMunicipality && c.municipality !== selectedMunicipality) return false;
      return true;
    });

    const charPickerHtml = charPickerOpen ? `
      <div style="margin-top:10px;padding:10px;border-radius:14px;background:#ffffff;border:1.5px solid #fbcfe8;box-shadow:0 4px 14px rgba(15,23,42,0.08);">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
          <strong style="font-size:12.5px;color:#831843;">🎀 設置店ご縁ガールから選ぶ（${visibleChars.length}店舗）</strong>
          <button type="button" data-toggle-char-picker style="border:none;background:#f1f5f9;color:#475569;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;cursor:pointer;">閉じる</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:9px;">
          <select id="goen-card-pref-select" aria-label="県を選ぶ"
            style="width:100%;padding:7px 8px;border-radius:9px;border:1.5px solid #cbd5e1;background:#f8fafc;font-size:12px;font-weight:800;color:#1e293b;">
            <option value="">県を選ぶ（すべて）</option>
            ${prefList.map((p) => `<option value="${esc(p)}" ${p === selectedPrefecture ? "selected" : ""}>${esc(p)}</option>`).join("")}
          </select>
          <select id="goen-card-muni-select" aria-label="市町村を選ぶ"
            style="width:100%;padding:7px 8px;border-radius:9px;border:1.5px solid #cbd5e1;background:#f8fafc;font-size:12px;font-weight:800;color:#1e293b;">
            <option value="">市町村を選ぶ（すべて）</option>
            ${muniList.map((m) => `<option value="${esc(m)}" ${m === selectedMunicipality ? "selected" : ""}>${esc(m)}</option>`).join("")}
          </select>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3, minmax(0, 1fr));gap:8px;">
          ${visibleChars.map((c) => {
            const isSel = prefs.avatarMode !== "photo" && prefs.charId === c.id;
            return `
              <button type="button" data-pick-char="${esc(c.id)}"
                style="padding:6px 4px;border-radius:12px;border:2px solid ${isSel ? "#db2777" : "#e2e8f0"};background:${isSel ? "#fdf2f8" : "#ffffff"};cursor:pointer;text-align:center;display:flex;flex-direction:column;align-items:center;gap:3px;">
                <img src="${esc(c.img)}" alt="${esc(c.name)}" draggable="false" ${c.fallback ? `onerror="this.onerror=null;this.src='${esc(c.fallback)}';"` : ""}
                  style="width:100%;height:78px;object-fit:contain;border-radius:8px;background:#ffffff;display:block;pointer-events:none;-webkit-touch-callout:none;user-select:none;">
                <strong style="font-size:10.5px;color:#0f172a;line-height:1.25;word-break:break-word;">${esc(c.name)}</strong>
                <span style="font-size:9.5px;color:#64748b;">${esc(c.municipality)}</span>
              </button>
            `;
          }).join("")}
        </div>
      </div>
    ` : "";

    root.innerHTML = `
      <div style="position:relative;border-radius:20px;background:${theme.bg};border:1.5px solid ${theme.border};padding:16px 16px 18px;color:#ffffff;box-shadow:0 12px 28px rgba(15,23,42,0.22);overflow:hidden;">
        <!-- 背景に浮かび上がるご縁ロゴ3Dエンボス透かし -->
        <img src="img/goen-card-watermark.png?v=20261225_emboss" alt="" aria-hidden="true" draggable="false"
          style="position:absolute;right:-14px;bottom:-8px;width:276px;max-width:78%;height:auto;opacity:0.58;pointer-events:none;user-select:none;-webkit-touch-callout:none;">
        <!-- 光沢アクセント -->
        <div style="position:absolute;top:-50px;left:-40px;width:190px;height:190px;border-radius:999px;background:radial-gradient(circle,rgba(255,255,255,0.24) 0%,rgba(255,255,255,0) 70%);pointer-events:none;"></div>

        <!-- カード上部ヘッダー -->
        <div style="position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:9px;margin-bottom:13px;border-bottom:1px solid rgba(255,255,255,0.52);">
          <div style="display:flex;align-items:center;gap:6px;">
            <span style="font-size:15px;">🌸</span>
            <strong style="font-size:15.5px;font-weight:900;letter-spacing:0.06em;text-shadow:0 1px 3px rgba(0,0,0,0.22);">縁musubi 会員証</strong>
          </div>
          <span style="font-size:10.5px;font-weight:800;background:rgba(255,255,255,0.22);border:1px solid rgba(255,255,255,0.48);color:#ffffff;padding:2px 9px;border-radius:999px;backdrop-filter:blur(4px);">
            ${esc(planLabel)}
          </span>
        </div>

        <!-- カード本体（左：会員画像 / 右：会員情報） -->
        <div style="position:relative;z-index:2;display:flex;gap:14px;align-items:center;">
          <!-- 左：会員画像枠 -->
          <div style="width:106px;height:136px;border-radius:10px;overflow:hidden;border:2.5px solid rgba(255,255,255,0.92);background:#ffffff;box-shadow:0 6px 14px rgba(0,0,0,0.24);flex-shrink:0;">
            ${avatarImgHtml}
          </div>

          <!-- 右：会員番号・ニックネーム・誕生日・地域 -->
          <div style="min-width:0;flex:1;text-shadow:0 1px 3px rgba(0,0,0,0.26);">
            <div style="font-size:12.5px;font-weight:800;letter-spacing:0.06em;opacity:0.95;margin-bottom:4px;word-break:break-all;">
              No. ${esc(memberId || "未発行")}
            </div>
            <div style="font-size:21px;font-weight:900;line-height:1.25;margin-bottom:8px;word-break:break-word;">
              ${nickname ? `${esc(nickname)} <span style="font-size:14px;font-weight:700;">様</span>` : "ご縁の仲間 <span style='font-size:14px;font-weight:700;'>様</span>"}
            </div>
            <div style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:700;">
              <div>
                ${hasBirthday
                  ? `🎂 誕生日：${birthMonth}月${birthDay}日 <span style="font-size:10px;background:rgba(255,255,255,0.24);padding:1px 6px;border-radius:999px;margin-left:4px;">🎁特典対象</span>`
                  : `<button type="button" data-open-profile-edit style="border:1px solid rgba(255,255,255,0.7);background:rgba(255,255,255,0.2);color:#ffffff;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;cursor:pointer;">🎂 誕生日を登録（🎁プレゼントあり）</button>`}
              </div>
              ${locationText ? `<div style="opacity:0.95;">📍 ${esc(locationText)}</div>` : ""}
            </div>
          </div>
        </div>
      </div>

      <!-- 会員証カスタマイズ操作パネル -->
      <div style="margin-top:10px;background:#ffffff;border:1.5px solid #e2e8f0;border-radius:16px;padding:11px 12px;box-shadow:0 3px 10px rgba(15,23,42,0.05);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:9px;">
          <span style="font-size:12px;font-weight:900;color:#334155;">🎨 会員証の背景色</span>
          <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
            ${colorSwatchesHtml}
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(2, minmax(0, 1fr));gap:8px;">
          <label style="display:flex;align-items:center;justify-content:center;gap:5px;padding:9px 8px;border-radius:10px;background:#eff6ff;border:1.5px solid #93c5fd;color:#1d4ed8;font-size:12px;font-weight:800;cursor:pointer;text-align:center;">
            <span>📱</span>
            <span>スマホ画像から選ぶ</span>
            <input type="file" accept="image/*" data-card-photo-input style="display:none;">
          </label>
          <button type="button" data-toggle-char-picker
            style="display:flex;align-items:center;justify-content:center;gap:5px;padding:9px 8px;border-radius:10px;background:#fdf2f8;border:1.5px solid #f9a8d4;color:#be185d;font-size:12px;font-weight:800;cursor:pointer;">
            <span>🎀</span>
            <span>ご縁ガールから選ぶ</span>
          </button>
        </div>
        ${memberCtx.currentUser ? `
          <button type="button" data-open-profile-edit
            style="margin-top:8px;width:100%;padding:7px 10px;border-radius:10px;border:1px solid #cbd5e1;background:#f8fafc;color:#475569;font-size:11.5px;font-weight:800;cursor:pointer;">
            ✏️ ニックネーム・誕生日・地域を変更する
          </button>
        ` : ""}
        ${charPickerHtml}
      </div>
    `;

    root.querySelectorAll("[data-card-theme]").forEach((btn) => {
      btn.addEventListener("click", () => {
        savePrefs({ themeId: btn.getAttribute("data-card-theme") || "purple" });
        render();
      });
    });

    const photoInput = root.querySelector("[data-card-photo-input]");
    if (photoInput) {
      photoInput.addEventListener("change", async () => {
        const file = photoInput.files && photoInput.files[0];
        if (!file) return;
        try {
          const dataUrl = await compressUploadedImage(file);
          savePrefs({ avatarMode: "photo", photoDataUrl: dataUrl });
          charPickerOpen = false;
          render();
        } catch (err) {
          alert("画像の読み込みに失敗しました。別の画像でお試しください。");
        }
      });
    }

    root.querySelectorAll("[data-toggle-char-picker]").forEach((btn) => {
      btn.addEventListener("click", () => {
        charPickerOpen = !charPickerOpen;
        render();
      });
    });

    const prefSel = root.querySelector("#goen-card-pref-select");
    if (prefSel) {
      prefSel.addEventListener("change", () => {
        selectedPrefecture = prefSel.value || "";
        selectedMunicipality = "";
        render();
      });
    }

    const muniSel = root.querySelector("#goen-card-muni-select");
    if (muniSel) {
      muniSel.addEventListener("change", () => {
        selectedMunicipality = muniSel.value || "";
        render();
      });
    }

    root.querySelectorAll("[data-pick-char]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pickedId = btn.getAttribute("data-pick-char") || "";
        const picked = storeCharacters.find((c) => c.id === pickedId);
        savePrefs({
          avatarMode: "character",
          charId: pickedId,
          charImg: picked?.img || "",
          charName: picked ? `${picked.name}（${picked.charName}）` : ""
        });
        charPickerOpen = false;
        render();
      });
    });

    root.querySelectorAll("[data-open-profile-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (typeof memberCtx.openEdit === "function") {
          memberCtx.openEdit();
        } else {
          const editBtn = document.getElementById("profile-edit");
          if (editBtn) editBtn.click();
        }
      });
    });
  }

  window.addEventListener("goen:member-state", (ev) => {
    memberCtx = { ...memberCtx, ...(ev.detail || {}) };
    render();
  });

  function init() {
    render();
    loadInstalledStoreCharacters();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
