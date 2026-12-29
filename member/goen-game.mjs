/**
 * 全国ローカル周遊ゲーム：那須エリア編 フロントエンドモジュール (member/goen-game.mjs)
 * 購入ポイント・ゲームポイント完全分離方式（B案）
 * - A. 購入ポイント：レシート撮影（購入金額の5%）→ 参加店舗の商品指定割引券交換専用（カード・ガチャ不可）
 * - B. ゲームポイント：パネルチェックイン・QR・ミッション → キャラカード交換・協賛品ガチャ専用（割引券不可）
 * - 購入ポイントとゲームポイントの相互交換は行わない
 */

const GAME_API_BASE = "/api/member-app/game";
const LOCAL_FALLBACK_KEY = "goen_local_game_preview_v4";

function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getAuthToken() {
  try {
    const lineToken = localStorage.getItem("goen_line_session_token");
    if (lineToken && lineToken.startsWith("goen_line.")) return Promise.resolve(lineToken);
  } catch {}
  try {
    if (window.firebase?.auth && window.firebase.auth().currentUser) {
      return window.firebase.auth().currentUser.getIdToken();
    }
  } catch {}
  return Promise.resolve(null);
}

function parseDisplayedBalance() {
  const node = document.querySelector("[data-point-balance]");
  if (!node) return 0;
  const text = String(node.textContent || "").replace(/[０-９]/g, (c) =>
    String.fromCharCode(c.charCodeAt(0) - 0xfee0)
  );
  const m = text.match(/(\d[\d,]*)/);
  return m ? Number(m[1].replaceAll(",", "")) || 0 : 0;
}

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
    else municipality = "那須エリア";
  }
  return { prefecture, municipality };
}

function resolveInstalledStoreCharImg(storeId) {
  if (storeId === "C001") return "../assets/karino-milk-midcity.png";
  return `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(storeId)}`;
}

const silhouetteCache = new Map();

function buildSilhouetteDataUrl(img) {
  const src = img.currentSrc || img.src;
  if (silhouetteCache.has(src)) return silhouetteCache.get(src);
  const w = img.naturalWidth || 0;
  const h = img.naturalHeight || 0;
  if (!w || !h) return null;
  const maxSide = 180;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, cw, ch);
  const imageData = ctx.getImageData(0, 0, cw, ch);
  const d = imageData.data;

  let transparentCount = 0;
  for (let i = 3; i < d.length; i += 4) {
    if (d[i] < 24) transparentCount++;
  }
  const hasTransparency = transparentCount > cw * ch * 0.05;

  if (!hasTransparency) {
    const visited = new Uint8Array(cw * ch);
    const bgSamples = [
      0,
      (cw - 1) * 4,
      (ch - 1) * cw * 4,
      ((ch - 1) * cw + (cw - 1)) * 4,
    ].map((idx) => [d[idx], d[idx + 1], d[idx + 2]]);

    const isBgPixel = (idx4) => {
      const r = d[idx4], g = d[idx4 + 1], b = d[idx4 + 2];
      if (r > 245 && g > 245 && b > 245) return true;
      for (const [br, bg, bb] of bgSamples) {
        if (Math.abs(r - br) + Math.abs(g - bg) + Math.abs(b - bb) < 28) return true;
      }
      return false;
    };

    const queue = new Int32Array(cw * ch);
    let head = 0, tail = 0;
    const pushIfBg = (x, y) => {
      const pos = y * cw + x;
      if (visited[pos]) return;
      if (isBgPixel(pos * 4)) {
        visited[pos] = 1;
        queue[tail++] = pos;
      }
    };
    for (let x = 0; x < cw; x++) {
      pushIfBg(x, 0);
      pushIfBg(x, ch - 1);
    }
    for (let y = 0; y < ch; y++) {
      pushIfBg(0, y);
      pushIfBg(cw - 1, y);
    }
    while (head < tail) {
      const pos = queue[head++];
      const x = pos % cw;
      const y = (pos - x) / cw;
      d[pos * 4 + 3] = 0;
      if (x > 0) pushIfBg(x - 1, y);
      if (x + 1 < cw) pushIfBg(x + 1, y);
      if (y > 0) pushIfBg(x, y - 1);
      if (y + 1 < ch) pushIfBg(x, y + 1);
    }
  }

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] >= 24) {
      d[i] = 24;
      d[i + 1] = 28;
      d[i + 2] = 38;
      d[i + 3] = Math.min(255, d[i + 3]);
    } else {
      d[i + 3] = 0;
    }
  }
  ctx.putImageData(imageData, 0, 0);
  const out = canvas.toDataURL("image/png");
  silhouetteCache.set(src, out);
  return out;
}

function applySilhouettes(root) {
  root.querySelectorAll("img[data-silhouette='1']").forEach((img) => {
    const run = () => {
      if (String(img.getAttribute("src") || "").startsWith("data:image/png")) return;
      if (!img.complete || img.naturalWidth <= 0) return;
      try {
        const dataUrl = buildSilhouetteDataUrl(img);
        if (dataUrl) {
          img.src = dataUrl;
          img.style.filter = "none";
          img.style.opacity = "1";
        }
      } catch (_) {}
    };
    img.addEventListener("load", run);
    if (img.complete && img.naturalWidth > 0) run();
  });
}

async function fetchRegisteredPanelStores() {
  try {
    const res = await fetch("/.netlify/functions/store-wallpaper?type=store-overrides", { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    const overrides = data?.overrides || {};
    const list = [];
    for (const [storeId, ov] of Object.entries(overrides)) {
      if (!/^C\d{3,}$/i.test(storeId) || !ov || ov.deleted || !ov.name) continue;
      const { prefecture, municipality } = parsePrefAndMuni(ov.address);
      list.push({
        storeId,
        storeName: String(ov.name).trim(),
        prefecture,
        municipality,
        characterName: String(ov.characterName || "ご縁ガール").trim(),
        image: resolveInstalledStoreCharImg(storeId),
        fallbackImage:
          storeId === "C007"
            ? "/store-app/img/char-nonnonya.png"
            : storeId === "C004"
            ? "img/main-otawara-chika.png"
            : storeId === "C003"
            ? "../assets/nasuno-tsutsuji.png"
            : "../assets/karino-milk-midcity.png",
        storePageUrl: `/goen-map/store.html?id=${encodeURIComponent(storeId)}`,
      });
    }
    if (list.length > 0) {
      list.sort((a, b) => a.storeId.localeCompare(b.storeId, "en"));
      return list;
    }
  } catch {}
  return null;
}

function mergeDexWithRegisteredStores(g, liveStores) {
  const collectedStores = g?.collectedStores || {};
  const baseList = Array.isArray(liveStores) && liveStores.length > 0 ? liveStores : g?.characterDex || [];
  return baseList.map((st) => {
    const met = collectedStores[st.storeId] || (st.unlocked ? st : null);
    return {
      ...st,
      unlocked: Boolean(met && met.unlocked !== false),
      metCount: met ? Number(met.metCount) || 1 : 0,
      checkedInToday: Boolean(met && met.checkedInToday),
      firstMetAt: met ? met.firstMetAt || null : null,
    };
  });
}

async function gameFetch(path, { method = "GET", body, requireAuth = false } = {}) {
  const token = await getAuthToken();
  if (requireAuth && !token) {
    throw Object.assign(new Error("ログインするとキャラ図鑑・ポイント・割引券・ガチャが記録されます。"), {
      code: "login_required",
    });
  }
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const res = await fetch(GAME_API_BASE + path, {
    method,
    headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({ error: "通信エラーが発生しました。" }));
  if (!res.ok) {
    throw Object.assign(new Error(data.error || "処理に失敗しました。"), {
      status: res.status,
      code: data.code,
    });
  }
  return data;
}

let cachedGame = null;
let liveRegisteredStores = null;
let activeTab = "mode"; // 最初に「参加モード設定」を表示（mode | dex | receipt | vouchers | gacha）
let statusBannerMessage = "";

function setStatus(msg, isError = false) {
  statusBannerMessage = msg;
  const el = document.getElementById("game-action-status");
  if (!el) return;
  el.textContent = msg;
  el.hidden = !msg;
  el.style.background = isError ? "#fef2f2" : "#ecfdf5";
  el.style.color = isError ? "#b91c1c" : "#065f46";
  el.style.borderColor = isError ? "#fecaca" : "#a7f3d0";
}

function renderTwoPointCards(g) {
  const purchaseBal = Number(g?.pointSystem?.purchasePoints?.balance) || 0;
  const gameBal = Number(g?.pointSystem?.gamePoints?.balance) || 0;
  return `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px;">
      <div style="background:#fffbeb;border:1.5px solid #f59e0b;border-radius:12px;padding:9px 10px;">
        <div style="font-size:10.5px;font-weight:900;color:#b45309;">🛒 購入ポイント</div>
        <div style="font-size:20px;font-weight:900;color:#d97706;line-height:1.2;margin:2px 0;">${esc(purchaseBal.toLocaleString())} P</div>
        <div style="font-size:9.5px;color:#78350f;line-height:1.35;">レシート5%で獲得<br><strong>商品指定割引券</strong>の交換専用</div>
      </div>
      <div style="background:#fdf2f8;border:1.5px solid #ec4899;border-radius:12px;padding:9px 10px;">
        <div style="font-size:10.5px;font-weight:900;color:#be185d;">🎮 ゲームポイント</div>
        <div style="font-size:20px;font-weight:900;color:#db2777;line-height:1.2;margin:2px 0;">${esc(gameBal.toLocaleString())} P</div>
        <div style="font-size:9.5px;color:#831843;line-height:1.35;">パネル・QR・ミッションで獲得<br><strong>カード交換・協賛品ガチャ</strong>専用</div>
      </div>
    </div>
    <p style="margin:0 0 10px;font-size:10.5px;color:#64748b;text-align:center;">※購入ポイントとゲームポイントは別管理です（相互交換はできません）</p>
  `;
}

function renderSponsorAdsHtml(ads = []) {
  if (!ads.length) return "";
  return `
    <div style="margin-top:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <span style="font-size:12px;font-weight:900;color:#0f172a;">📣 協賛品提供店舗（スポンサー広告）</span>
        <span style="font-size:10px;font-weight:800;background:#e0f2fe;color:#0369a1;padding:2px 8px;border-radius:999px;">PR・協賛店</span>
      </div>
      <div style="display:grid;gap:8px;">
        ${ads
          .map(
            (ad) => `
          <a href="${esc(ad.linkUrl || "#map")}" style="display:block;text-decoration:none;background:#ffffff;border:1.5px solid #e2e8f0;border-radius:12px;padding:10px 12px;color:#0f172a;box-shadow:0 2px 6px rgba(15,23,42,0.04);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
              <strong style="font-size:13px;color:#0f172a;">${esc(ad.storeName)}</strong>
              <span style="font-size:10px;font-weight:800;background:#fef3c7;color:#92400e;padding:2px 7px;border-radius:999px;">🎁 協賛：${esc(ad.sponsorItem)}</span>
            </div>
            <p style="margin:0 0 4px;font-size:12px;color:#475569;line-height:1.5;">${esc(ad.headline)}</p>
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#0284c7;font-weight:800;">
              <span>📍 ${esc(ad.area)} / ${esc(ad.category)}</span>
              <span>${esc(ad.ctaLabel || "詳しく見る")} →</span>
            </div>
          </a>`
          )
          .join("")}
      </div>
    </div>
  `;
}

function attachImageFallbacks(root) {
  root.querySelectorAll("img[data-fallback]").forEach((img) => {
    img.addEventListener("error", () => {
      const current = img.getAttribute("src") || "";
      if (current.includes("store-wallpaper") && !img.dataset.retried) {
        img.dataset.retried = "1";
        const sep = current.includes("?") ? "&" : "?";
        img.src = `${current}${sep}r=${Date.now()}`;
        return;
      }
      const fb = img.getAttribute("data-fallback");
      if (fb && current !== fb) {
        img.src = fb;
      }
    });
  });
}

function renderModeAndSeasonsHtml(g, prefix = "game") {
  const s = g.season || {};
  const defaultCheckIn = g.travelStay?.checkInDate || s.today || "";
  const defaultCheckOut = g.travelStay?.checkOutDate || defaultCheckIn;
  const activeBadge =
    g.mode === "travel" && g.travelStay?.checkInDate
      ? `🧳 現在の設定：旅行モード（${esc(g.travelStay.checkInDate)}〜${esc(g.travelStay.checkOutDate)}）`
      : "🏡 現在の設定：地元モード（毎日ポイント付与）";

  return `
    <div class="panel" style="margin-bottom:12px;border:2px solid #0284c7;background:linear-gradient(180deg,#f0f9ff 0%,#ffffff 100%);">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
        <h3 style="margin:0;font-size:15px;color:#0f172a;">🧭 1. まず参加モードを設定しよう（旅行 ／ 地元）</h3>
        <span style="font-size:11px;font-weight:900;background:#e0f2fe;color:#0369a1;padding:3px 9px;border-radius:999px;">${activeBadge}</span>
      </div>
      <div id="${prefix}-mode-feedback" role="status" hidden style="margin-bottom:8px;padding:8px 10px;border-radius:8px;font-size:12px;font-weight:800;border:1.5px solid #a7f3d0;background:#ecfdf5;color:#065f46;"></div>
      <div style="display:grid;gap:10px;">
        <div style="border:2px solid ${g.mode === "local" ? "#0284c7" : "#e2e8f0"};border-radius:12px;padding:11px;background:${
    g.mode === "local" ? "#f0f9ff" : "#fff"
  };">
          <strong style="font-size:13.5px;">🏡 地元モード（毎日ポイント付与）</strong>
          <p style="margin:4px 0 8px;font-size:12px;color:#475569;">地元・近隣の方におすすめ。毎日パネルチェックインやレシート登録でポイントを貯められます。</p>
          <button type="button" data-set-local-mode="1" style="padding:8px 14px;border:none;border-radius:999px;background:#0284c7;color:#fff;font-size:12px;font-weight:900;cursor:pointer;">
            ${g.mode === "local" ? "✅ 地元モード選択中" : "地元モードで登録する"}
          </button>
        </div>

        <form data-set-travel-form="1" style="border:2px solid ${g.mode === "travel" ? "#ec4899" : "#e2e8f0"};border-radius:12px;padding:11px;background:${
    g.mode === "travel" ? "#fdf2f8" : "#fff"
  };display:grid;gap:8px;">
          <strong style="font-size:13.5px;">🧳 旅行モード（チェックイン日〜チェックアウト日）</strong>
          <p style="margin:0;font-size:12px;color:#475569;">1泊2日に限らず、連泊も含めてチェックイン日とチェックアウト日を自由に設定できます。</p>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <label style="font-size:12px;font-weight:800;">
              チェックイン日
              <input name="checkInDate" type="date" value="${esc(defaultCheckIn)}" required style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #cbd5e1;box-sizing:border-box;">
            </label>
            <label style="font-size:12px;font-weight:800;">
              チェックアウト日
              <input name="checkOutDate" type="date" value="${esc(defaultCheckOut)}" required style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #cbd5e1;box-sizing:border-box;">
            </label>
          </div>
          <label style="font-size:12px;font-weight:800;">
            宿泊施設名（任意）
            <input name="hotelName" type="text" maxlength="60" value="${esc(g.travelStay?.hotelName || "")}" placeholder="例：那須ミッドシティホテル" style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #cbd5e1;box-sizing:border-box;">
          </label>
          <button type="submit" style="padding:10px 14px;border:none;border-radius:999px;background:#ec4899;color:#fff;font-size:12.5px;font-weight:900;cursor:pointer;">
            🧳 この宿泊日程で旅行モードを登録する
          </button>
        </form>
      </div>
    </div>

    <div class="panel" style="margin-bottom:12px;">
      <h3 style="margin:0 0 8px;font-size:14.5px;">🗓️ 年間4シーズン制スケジュール（毎年継続）</h3>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        ${(g.annualSeasons || [])
          .map(
            (as) => `
          <div style="padding:9px;border-radius:12px;border:1.5px solid ${as.active ? "#db2777" : "#e2e8f0"};background:${
              as.active ? "#fdf2f8" : "#f8fafc"
            };">
            <div style="font-size:12.5px;font-weight:900;color:#0f172a;">${esc(as.badge)} ${esc(as.label)} ${as.active ? "（開催中）" : ""}</div>
            <div style="font-size:11px;font-weight:800;color:#db2777;margin:2px 0;">${esc(as.periodText)}</div>
            <div style="font-size:11px;color:#475569;">${esc(as.theme)}</div>
          </div>`
          )
          .join("")}
      </div>
    </div>
  `;
}

function bindModeEvents(root, prefix = "game") {
  const showLocalFeedback = (msg, isError = false) => {
    setStatus(msg, isError);
    const fb = root.querySelector(`#${prefix}-mode-feedback`);
    if (!fb) return;
    fb.textContent = msg;
    fb.hidden = !msg;
    fb.style.background = isError ? "#fef2f2" : "#ecfdf5";
    fb.style.color = isError ? "#b91c1c" : "#065f46";
    fb.style.borderColor = isError ? "#fecaca" : "#a7f3d0";
  };

  const localBtn = root.querySelector("[data-set-local-mode='1']");
  if (localBtn) {
    localBtn.addEventListener("click", async () => {
      localBtn.disabled = true;
      try {
        cachedGame = await gameFetch("/mode", {
          method: "POST",
          body: { mode: "local" },
          requireAuth: true,
        });
        try { localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(cachedGame)); } catch {}
        setStatus("🏡 地元モード（毎日ポイント付与）を登録しました！");
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
        const fb = document.getElementById(`${prefix}-mode-feedback`);
        if (fb) { fb.textContent = "🏡 地元モード（毎日ポイント付与）を登録しました！"; fb.hidden = false; }
      } catch (err) {
        if (err.code === "login_required") {
          // 未ログイン時はローカルにも仮保持しつつログイン案内を表示
          if (cachedGame) {
            cachedGame = { ...cachedGame, mode: "local" };
            try { localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(cachedGame)); } catch {}
            renderHomeWidget(cachedGame);
            renderGameView(cachedGame);
          }
          showLocalFeedback("🏡 地元モードを選択しました（右上の「LINEで無料登録・ログイン」をするとアカウントへ永続保存されます）。", false);
        } else {
          showLocalFeedback(err.message, true);
          localBtn.disabled = false;
        }
      }
    });
  }

  const travelForm = root.querySelector("[data-set-travel-form='1']");
  if (travelForm) {
    travelForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const checkInDate = travelForm.querySelector("[name='checkInDate']")?.value || "";
      const checkOutDate = travelForm.querySelector("[name='checkOutDate']")?.value || "";
      const hotelName = travelForm.querySelector("[name='hotelName']")?.value?.trim() || "";
      if (!checkInDate || !checkOutDate) {
        showLocalFeedback("チェックイン日とチェックアウト日を入力してください。", true);
        return;
      }
      if (checkOutDate < checkInDate) {
        showLocalFeedback("チェックアウト日はチェックイン日以降の日付を選んでください。", true);
        return;
      }
      const submitBtn = travelForm.querySelector("button[type='submit']");
      if (submitBtn) submitBtn.disabled = true;
      try {
        cachedGame = await gameFetch("/mode", {
          method: "POST",
          body: { mode: "travel", checkInDate, checkOutDate, hotelName },
          requireAuth: true,
        });
        try { localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(cachedGame)); } catch {}
        const okMsg = `🧳 旅行モードを登録しました！（宿泊期間：${cachedGame.travelStay?.checkInDate}〜${cachedGame.travelStay?.checkOutDate}）`;
        setStatus(okMsg);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
        const fb = document.getElementById(`${prefix}-mode-feedback`);
        if (fb) { fb.textContent = okMsg; fb.hidden = false; }
      } catch (err) {
        if (err.code === "login_required") {
          if (cachedGame) {
            cachedGame = {
              ...cachedGame,
              mode: "travel",
              travelStay: { checkInDate, checkOutDate, hotelName: hotelName || "那須エリア宿泊施設", active: true },
            };
            try { localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(cachedGame)); } catch {}
            renderHomeWidget(cachedGame);
            renderGameView(cachedGame);
          }
          showLocalFeedback(`🧳 旅行モード（${checkInDate}〜${checkOutDate}）を設定しました（※右上の「LINEで無料登録・ログイン」をするとアカウントへ永続保存されます）。`, false);
        } else {
          showLocalFeedback(err.message, true);
          if (submitBtn) submitBtn.disabled = false;
        }
      }
    });
  }
}

function renderAdventureStartHero(g, dex) {
  const s = g.season || {};
  const rank = g.rank || { level: 1, badge: "🌱", title: "パネル探検ビギナー" };
  const collected = dex.filter((d) => d.unlocked).length;
  const total = dex.length;
  const gameBal = Number(g?.pointSystem?.gamePoints?.balance) || 0;
  return `
    <div style="position:relative;overflow:hidden;border-radius:20px;padding:16px 14px;margin-bottom:12px;background:linear-gradient(155deg,#38bdf8 0%,#bae6fd 35%,#fdf2f8 72%,#f3e8ff 100%);border:2px solid #f472b6;box-shadow:0 10px 24px rgba(236,72,153,0.18);">
      <div style="display:grid;grid-template-columns:1fr 112px;gap:8px;align-items:end;">
        <div>
          <span style="display:inline-block;font-size:10.5px;font-weight:900;background:rgba(255,255,255,0.92);color:#be185d;padding:3px 10px;border-radius:999px;margin-bottom:6px;">那須をめぐる、ワクワクの冒険へ！</span>
          <div style="font-size:11px;font-weight:900;color:#db2777;">縁musubi ${esc(s.badge || "🌸")} ${esc(s.label || "")}</div>
          <h2 style="margin:2px 0 4px;font-size:21px;font-weight:900;color:#1e293b;line-height:1.25;">那須エリア<br>周遊ゲーム</h2>
          <p style="margin:0 0 10px;font-size:11.5px;font-weight:800;color:#334155;line-height:1.5;">お店や観光スポットをめぐってご縁を集めよう！</p>
          <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:10px;font-size:10.5px;font-weight:900;">
            <span style="background:rgba(255,255,255,0.92);color:#7e22ce;padding:3px 8px;border-radius:999px;">Lv.${esc(rank.level || 1)} ${esc(rank.title)}</span>
            <span style="background:rgba(255,255,255,0.92);color:#0369a1;padding:3px 8px;border-radius:999px;">訪問 ${esc(collected)}/${esc(total)}</span>
            <span style="background:rgba(255,255,255,0.92);color:#db2777;padding:3px 8px;border-radius:999px;">ゲームP ${esc(gameBal.toLocaleString())}P</span>
          </div>
        </div>
        <div style="text-align:center;">
          <img src="../assets/tsumugi-shiori.png" alt="縁musubi専属秘書 紬しおり" style="width:110px;height:146px;object-fit:contain;object-position:bottom center;display:block;margin:0 auto;filter:drop-shadow(0 6px 10px rgba(15,23,42,0.18));">
        </div>
      </div>
      <a href="#adventure-map" style="display:flex;align-items:center;justify-content:center;gap:8px;width:100%;box-sizing:border-box;padding:13px 16px;border-radius:999px;background:linear-gradient(135deg,#f472b6 0%,#ec4899 55%,#db2777 100%);border:2.5px solid #fde68a;color:#ffffff;font-size:16px;font-weight:900;text-decoration:none;box-shadow:0 6px 16px rgba(219,39,119,0.34);letter-spacing:0.04em;">
        🌸 冒険をはじめる！ ＞
      </a>
    </div>
  `;
}

function renderHomeWidget(g) {
  const topPointsRoot = document.getElementById("home-separated-points-root");
  if (topPointsRoot && g) {
    topPointsRoot.innerHTML = renderTwoPointCards(g);
  }
  const root = document.getElementById("member-local-game-home-root");
  if (!root || !g) return;
  const s = g.season || {};
  const rank = g.rank || { badge: "🌱", title: "パネル探検ビギナー" };
  const dex = mergeDexWithRegisteredStores(g, liveRegisteredStores);
  const collected = dex.filter((d) => d.unlocked).length;
  const total = dex.length;
  const modeBadge =
    g.mode === "travel"
      ? g.travelStay?.checkInDate && g.travelStay?.checkOutDate
        ? `🧳 旅行モード（${esc(g.travelStay.checkInDate)}〜${esc(g.travelStay.checkOutDate)}）`
        : "🧳 旅行モード（宿泊日程を設定）"
      : "🏡 地元モード（毎日ポイント付与）";

  root.innerHTML = `
    <div style="background:linear-gradient(145deg,#fdf2f8 0%,#ffffff 48%,#eff6ff 100%);border:2px solid #f472b6;border-radius:16px;padding:14px;box-shadow:0 6px 18px rgba(236,72,153,0.12);">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
        <div>
          <div style="font-size:11px;font-weight:900;color:#db2777;letter-spacing:0.04em;">全国ローカル周遊ゲーム｜お店ごとの専用キャラパネルに会おう！</div>
          <h2 style="margin:2px 0 0;font-size:17px;font-weight:900;color:#0f172a;">
            ${esc(s.badge || "🌸")} ${esc(g.area?.name || "那須エリア編")}・${esc(s.label || "")}
          </h2>
          <p style="margin:2px 0 0;font-size:12px;color:#475569;font-weight:700;">${esc(s.periodText || "")}｜${modeBadge}</p>
        </div>
        <span style="font-size:11px;font-weight:800;background:#ffffff;border:1.5px solid #fbcfe8;color:#be185d;padding:4px 10px;border-radius:999px;">
          ${esc(rank.badge)} ${esc(rank.title)}
        </span>
      </div>

      ${renderAdventureStartHero(g, dex)}

      ${renderModeAndSeasonsHtml(g, "home")}

      <div style="background:#ffffff;border:1.5px solid #fce7f3;border-radius:12px;padding:10px;margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <strong style="font-size:12.5px;color:#9d174d;">👧 登録店舗キャラクター図鑑</strong>
          <span style="font-size:12px;font-weight:900;color:#db2777;">${esc(collected)} / ${esc(total)} 店舗</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
          ${dex
            .map(
              (c) => `
            <a href="#game" data-open-game-tab="dex" title="${esc(c.storeName)}（${esc(c.characterName)}）" style="display:flex;flex-direction:column;align-items:center;justify-content:flex-start;text-decoration:none;background:${
                c.unlocked ? "#fff1f2" : "#f8fafc"
              };border:1.5px solid ${c.unlocked ? "#f472b6" : "#cbd5e1"};border-radius:10px;padding:6px 4px;text-align:center;">
              <img src="${esc(c.image)}" data-fallback="${esc(c.fallbackImage || "../assets/karino-milk-midcity.png")}" ${
                c.unlocked ? "" : 'data-silhouette="1"'
              } alt="${esc(c.storeName)}" style="width:48px;height:58px;object-fit:contain;${
                c.unlocked ? "" : "filter:brightness(0);opacity:0.82;"
              }">
              <span style="font-size:10px;font-weight:800;color:${
                c.unlocked ? "#9d174d" : "#334155"
              };margin-top:4px;line-height:1.25;word-break:break-word;display:block;width:100%;">${esc(
                c.storeName
              )}</span>
            </a>`
            )
            .join("")}
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin-bottom:4px;">
        <a href="#game" data-open-game-tab="dex" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:9px 6px;border-radius:11px;background:linear-gradient(135deg,#ec4899,#db2777);color:#fff;text-decoration:none;font-size:12px;font-weight:900;text-align:center;">
          <span>👧 キャラ図鑑＆チェックイン</span>
          <span style="font-size:10px;opacity:0.95;">ゲームPを獲得</span>
        </a>
        <a href="#game" data-open-game-tab="receipt" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:9px 6px;border-radius:11px;background:linear-gradient(135deg,#f59e0b,#ea580c);color:#fff;text-decoration:none;font-size:12px;font-weight:900;text-align:center;">
          <span>🧾 レシート登録（5%）</span>
          <span style="font-size:10px;opacity:0.95;">購入Pを獲得</span>
        </a>
        <a href="#game" data-open-game-tab="vouchers" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:9px 6px;border-radius:11px;background:linear-gradient(135deg,#059669,#0d9488);color:#fff;text-decoration:none;font-size:12px;font-weight:900;text-align:center;">
          <span>🎟️ 商品指定割引券</span>
          <span style="font-size:10px;opacity:0.95;">購入Pで交換</span>
        </a>
        <a href="#game" data-open-game-tab="gacha" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:9px 6px;border-radius:11px;background:linear-gradient(135deg,#0284c7,#2563eb);color:#fff;text-decoration:none;font-size:12px;font-weight:900;text-align:center;">
          <span>🎰 協賛品ガチャ</span>
          <span style="font-size:10px;opacity:0.95;">ゲームPで参加</span>
        </a>
      </div>

      ${renderSponsorAdsHtml(g.sponsorAds)}
    </div>
  `;

  attachImageFallbacks(root);
  applySilhouettes(root);
  bindModeEvents(root, "home");
  root.querySelectorAll("[data-open-game-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTab = btn.getAttribute("data-open-game-tab") || "dex";
      if (cachedGame) renderGameView(cachedGame);
    });
  });
}

function renderGameView(g) {
  const root = document.getElementById("member-local-game-view-root");
  if (!root || !g) return;
  const s = g.season || {};
  const rank = g.rank || { badge: "🌱", title: "パネル探検ビギナー" };
  const dex = mergeDexWithRegisteredStores(g, liveRegisteredStores);
  const collected = dex.filter((d) => d.unlocked).length;
  const total = dex.length;
  const isFirstEver = !g.hasFirstPanelCheckin;
  const purchaseBal = Number(g?.pointSystem?.purchasePoints?.balance) || 0;
  const gameBal = Number(g?.pointSystem?.gamePoints?.balance) || 0;

  const tabBtn = (id, label) => `
    <button type="button" data-game-tab="${id}" style="flex:1;min-width:84px;padding:8px 6px;border-radius:10px;border:1.5px solid ${
      activeTab === id ? "#db2777" : "#cbd5e1"
    };background:${activeTab === id ? "#db2777" : "#ffffff"};color:${
      activeTab === id ? "#ffffff" : "#334155"
    };font-size:11.5px;font-weight:900;cursor:pointer;">${label}</button>
  `;

  let bodyHtml = "";

  if (activeTab === "dex") {
    bodyHtml = `
      <div class="panel" style="margin-bottom:12px;border:2px solid #fbcfe8;background:linear-gradient(180deg,#fff5f8 0%,#ffffff 100%);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <h3 style="margin:0;font-size:15.5px;color:#9d174d;">👧 登録店舗キャラクター図鑑（${esc(collected)} / ${esc(total)} 店舗）</h3>
          <span style="font-size:11px;font-weight:900;background:#fce7f3;color:#be185d;padding:3px 9px;border-radius:999px;">ゲームP：1日1回 100P（翌日も100P）</span>
        </div>
        <p style="margin:0 0 12px;font-size:12.5px;color:#475569;line-height:1.6;">
          企業・登録店舗の専用パネルにチェックインすると<strong>ゲームポイント</strong>を獲得でき、図鑑のシルエットが解放されます（専用パネルの衣装は通年同じです）。
        </p>
        <div style="display:grid;gap:10px;">
          ${dex
            .map(
              (c) => `
            <article style="display:grid;grid-template-columns:86px 1fr;gap:12px;align-items:center;padding:11px;border-radius:14px;border:1.5px solid ${
                c.unlocked ? "#f472b6" : "#e2e8f0"
              };background:${c.unlocked ? "#ffffff" : "#f8fafc"};box-shadow:0 2px 8px rgba(15,23,42,0.04);">
              <div style="text-align:center;background:${c.unlocked ? "#fff1f2" : "#f1f5f9"};border-radius:12px;padding:6px 4px;border:1px solid ${
                c.unlocked ? "#fbcfe8" : "#cbd5e1"
              };">
                <img src="${esc(c.image)}" data-fallback="${esc(c.fallbackImage || "../assets/karino-milk-midcity.png")}" ${
                c.unlocked ? "" : 'data-silhouette="1"'
              } alt="${esc(c.storeName)}" style="width:72px;height:94px;object-fit:contain;display:block;margin:0 auto;${
                c.unlocked ? "" : "filter:brightness(0);opacity:0.85;"
              }">
                <span style="display:inline-block;margin-top:4px;font-size:10px;font-weight:900;color:${
                  c.unlocked ? "#be185d" : "#475569"
                };">${c.unlocked ? `出会い ${esc(c.metCount)}回` : "未出会い"}</span>
              </div>
              <div>
                <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:4px;">
                  <span style="font-size:10px;font-weight:800;background:#e0f2fe;color:#0369a1;padding:2px 7px;border-radius:999px;">📍 ${esc(c.municipality)}</span>
                  <span style="font-size:10px;font-weight:800;background:#f1f5f9;color:#475569;padding:2px 7px;border-radius:999px;">店舗ID：${esc(c.storeId)}</span>
                </div>
                <strong style="display:block;font-size:14.5px;color:#0f172a;">${esc(c.storeName)}</strong>
                <div style="font-size:12px;font-weight:900;color:#db2777;margin:2px 0 8px;">
                  担当キャラ：${esc(c.characterName)}（店舗専用パネル）
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                  ${
                    c.checkedInToday
                      ? `<span style="font-size:11.5px;font-weight:900;color:#15803d;background:#dcfce7;padding:5px 10px;border-radius:999px;">✅ 本日チェックイン済（明日また100P）</span>`
                      : `<button type="button" data-panel-encounter="${esc(c.storeId)}" data-store-name="${esc(c.storeName)}" data-store-muni="${esc(c.municipality)}" data-char-name="${esc(c.characterName)}" style="padding:7px 12px;font-size:11.5px;font-weight:900;border:none;border-radius:999px;background:linear-gradient(135deg,#ec4899,#db2777);color:#fff;cursor:pointer;">📍 パネルでチェックイン（100ゲームP）</button>`
                  }
                  <a href="${esc(c.storePageUrl || "#map")}" style="font-size:11.5px;font-weight:800;color:#0284c7;text-decoration:none;padding:5px 8px;">店舗・動画を見る →</a>
                </div>
              </div>
            </article>`
            )
            .join("")}
        </div>
      </div>

      <div class="panel">
        <h3 style="margin:0 0 8px;font-size:15px;">🎯 ${esc(s.label)}パネル周遊ミッション</h3>
        <div style="display:grid;gap:8px;">
          ${(g.missions || [])
            .map(
              (m) => `
            <div style="border:1.5px solid ${m.claimed ? "#bbf7d0" : m.claimable ? "#f59e0b" : "#e2e8f0"};background:${
                m.claimed ? "#f0fdf4" : "#ffffff"
              };border-radius:12px;padding:10px 12px;">
              <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
                <strong style="font-size:13.5px;color:#0f172a;">${esc(m.title)}</strong>
                <span style="font-size:11.5px;font-weight:900;color:${
                  m.pointType === "purchase" ? "#b45309" : "#be185d"
                };white-space:nowrap;">${esc(m.rewardLabel)}</span>
              </div>
              <p style="margin:4px 0 8px;font-size:12px;color:#475569;">${esc(m.description)}</p>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <span style="font-size:12px;font-weight:800;color:#0369a1;">本日の進捗：${esc(m.progress)} / ${esc(m.target)}</span>
                ${
                  m.type === "claimable"
                    ? m.claimed
                      ? `<span style="font-size:11.5px;font-weight:800;color:#15803d;">✅ 本日受取済み</span>`
                      : m.claimable
                      ? `<button type="button" data-claim-mission="${esc(m.id)}" style="padding:6px 12px;font-size:12px;font-weight:900;border:none;border-radius:999px;background:#ec4899;color:#fff;cursor:pointer;">🎁 300ゲームPを受け取る</button>`
                      : `<span style="font-size:11px;color:#64748b;">あと ${Math.max(0, m.target - m.progress)} 店舗</span>`
                    : m.completed
                    ? `<span style="font-size:11.5px;font-weight:800;color:#15803d;">✅ 本日達成</span>`
                    : `<span style="font-size:11px;color:#64748b;">自動付与</span>`
                }
              </div>
            </div>`
            )
            .join("")}
        </div>
      </div>
    `;
  } else if (activeTab === "receipt") {
    bodyHtml = `
      <div class="panel" style="margin-bottom:12px;border:2px solid #f59e0b;background:linear-gradient(180deg,#fffbeb 0%,#ffffff 100%);">
        <h3 style="margin:0 0 6px;font-size:15px;color:#92400e;">🧾 レシート撮影で「購入ポイント（5%）」を獲得</h3>
        <p style="margin:0 0 10px;font-size:12.5px;color:#475569;line-height:1.6;">
          キャラクター設置店・紹介店でお買い物したレシートを読み込むと、<strong>購入金額の5％を購入ポイントとして付与</strong>します。<br>
          ※購入ポイントは<strong>参加店舗の商品指定割引券との交換専用</strong>です（カード交換・ガチャには使えません）。<br>
          ※同一レシートの重複登録、返品・取消・不正レシートは対象外です。
        </p>
        <form id="game-receipt-form" style="display:grid;gap:10px;">
          <label style="display:block;font-size:12.5px;font-weight:800;">
            1. レシートを撮影・選択（カメラ起動可）
            <input id="game-receipt-photo" type="file" accept="image/*" capture="environment" style="display:block;margin-top:4px;width:100%;">
          </label>
          <div id="game-receipt-preview-wrap" hidden>
            <img id="game-receipt-preview" alt="レシートプレビュー" style="max-width:100%;max-height:180px;border-radius:10px;border:1px solid #cbd5e1;">
          </div>
          <label style="display:block;font-size:12.5px;font-weight:800;">
            2. 利用した対象店舗名（設置店・紹介店）
            <input id="game-receipt-store" type="text" required maxlength="60" placeholder="例：のんのん屋 / 那須ミッドシティホテル" style="width:100%;margin-top:4px;padding:9px;border-radius:8px;border:1px solid #cbd5e1;box-sizing:border-box;">
          </label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <label style="display:block;font-size:12.5px;font-weight:800;">
              3. 購入金額（円）
              <input id="game-receipt-amount" type="number" min="100" max="500000" required placeholder="例：2400" style="width:100%;margin-top:4px;padding:9px;border-radius:8px;border:1px solid #cbd5e1;box-sizing:border-box;">
            </label>
            <label style="display:block;font-size:12.5px;font-weight:800;">
              4. 購入日
              <input id="game-receipt-date" type="date" value="${esc(s.today || "")}" required style="width:100%;margin-top:4px;padding:9px;border-radius:8px;border:1px solid #cbd5e1;box-sizing:border-box;">
            </label>
          </div>
          <button type="submit" style="padding:11px;border:none;border-radius:10px;background:linear-gradient(135deg,#f59e0b,#ea580c);color:#fff;font-size:14px;font-weight:900;cursor:pointer;">
            🧾 レシートを登録して購入ポイント獲得（5%）
          </button>
        </form>
      </div>

      <div class="panel">
        <h3 style="margin:0 0 8px;font-size:14.5px;">最近のレシート登録履歴（購入ポイント）</h3>
        ${
          (g.receipts || []).length
            ? `<div style="display:grid;gap:6px;">${g.receipts
                .map(
                  (r) => `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:10px;background:#fffbeb;border:1px solid #fde68a;font-size:12px;">
                  <div>
                    <strong>${esc(r.storeName)}</strong>
                    <div style="color:#64748b;">${esc(r.receiptDate)}｜¥${Number(r.amount).toLocaleString()}</div>
                  </div>
                  <strong style="color:#d97706;">+${esc(r.awardedPoints)} 購入P</strong>
                </div>`
                )
                .join("")}</div>`
            : `<p style="margin:0;font-size:12.5px;color:#64748b;">まだ今シーズンのレシート登録はありません。</p>`
        }
      </div>
    `;
  } else if (activeTab === "vouchers") {
    bodyHtml = `
      <div class="panel" style="margin-bottom:12px;border:2px solid #10b981;background:linear-gradient(180deg,#ecfdf5 0%,#ffffff 100%);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <h3 style="margin:0;font-size:15.5px;color:#065f46;">🎟️ 参加店舗の商品指定割引券（購入ポイント専用）</h3>
          <span style="font-size:12px;font-weight:900;background:#fef3c7;color:#92400e;padding:3px 10px;border-radius:999px;">購入P残高：${esc(purchaseBal.toLocaleString())}P</span>
        </div>
        <p style="margin:0 0 10px;font-size:12px;color:#334155;line-height:1.6;">
          レシート登録で貯めた<strong>購入ポイントのみ</strong>で交換できます（ゲームポイントは使用不可）。<br>
          ※割引額は対象商品の購入金額が上限となり、差額の現金返金やポイント還元は行いません。
        </p>
        <div style="display:grid;gap:8px;">
          ${(g.storeVouchers || [])
            .map(
              (v) => `
            <div style="border:1.5px solid #a7f3d0;border-radius:12px;padding:11px 12px;background:#fff;">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                <div>
                  <span style="font-size:10.5px;font-weight:900;background:#dcfce7;color:#166534;padding:2px 7px;border-radius:999px;">📍 ${esc(v.storeName)}</span>
                  <strong style="display:block;margin-top:4px;font-size:14px;color:#0f172a;">${esc(v.itemName)}：${esc(v.effectiveDiscount)}円引き</strong>
                  <div style="font-size:11.5px;color:#475569;margin-top:2px;">通常価格 ¥${Number(v.regularPrice).toLocaleString()} → 割引後目安 ¥${Math.max(0, v.regularPrice - v.effectiveDiscount).toLocaleString()}</div>
                  <div style="font-size:11px;color:#64748b;margin-top:2px;">利用期限：${esc(v.expiresAt)} ／ 発行枠：${esc(v.issueLimit)}枚</div>
                </div>
                <button type="button" data-exchange-voucher="${esc(v.id)}" style="padding:8px 11px;font-size:12px;font-weight:900;border:none;border-radius:10px;background:#059669;color:#fff;white-space:nowrap;cursor:pointer;">購入${esc(v.costPurchasePoints)}P 交換</button>
              </div>
              <p style="margin:6px 0 0;font-size:11px;color:#64748b;line-height:1.45;">条件：${esc(v.conditions)}</p>
            </div>`
            )
            .join("")}
        </div>
      </div>

      <div class="panel">
        <h3 style="margin:0 0 8px;font-size:14.5px;">🎫 交換済みの商品指定割引券</h3>
        ${
          (g.vouchersHistory || []).length
            ? `<div style="display:grid;gap:8px;">${g.vouchersHistory
                .map(
                  (vh) => `
                <div style="padding:10px 12px;border-radius:10px;background:${
                  vh.status === "used" ? "#f1f5f9" : "#fffbeb"
                };border:1.5px solid ${vh.status === "used" ? "#cbd5e1" : "#f59e0b"};font-size:12px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                    <strong>${esc(vh.storeName)}｜${esc(vh.itemName)}（${esc(vh.discountAmount)}円引き）</strong>
                    <span style="font-weight:900;color:#b45309;">${esc(vh.claimCode)}</span>
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:6px;">
                    <span style="font-size:11px;color:#64748b;">期限：${esc(vh.expiresAt)}</span>
                    ${
                      vh.status === "used"
                        ? `<span style="font-size:11px;font-weight:900;color:#64748b;">✅ 利用済み</span>`
                        : `<button type="button" data-redeem-voucher="${esc(vh.id)}" style="padding:5px 10px;font-size:11px;font-weight:900;border:none;border-radius:999px;background:#0f172a;color:#fff;cursor:pointer;">店頭で利用済みにする</button>`
                    }
                  </div>
                </div>`
                )
                .join("")}</div>`
            : `<p style="margin:0;font-size:12.5px;color:#64748b;">まだ交換した商品指定割引券はありません。</p>`
        }
      </div>
    `;
  } else if (activeTab === "gacha") {
    bodyHtml = `
      <div class="panel" style="margin-bottom:12px;background:linear-gradient(145deg,#fdf2f8 0%,#ffffff 60%,#eff6ff 100%);border:2px solid #ec4899;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <h3 style="margin:0;font-size:15.5px;color:#9d174d;">🎰 協賛品ガチャ（ゲームポイント専用）</h3>
          <span style="font-size:12px;font-weight:900;background:#fce7f3;color:#be185d;padding:3px 10px;border-radius:999px;">1回 ${esc(g.gachaCost || 200)}ゲームP</span>
        </div>
        <p style="margin:0 0 8px;font-size:12.5px;color:#334155;line-height:1.6;">
          パネルチェックイン・QR・ミッションで貯めた<strong>ゲームポイントのみ</strong>で参加できます（現在のゲームP残高：<strong>${esc(gameBal.toLocaleString())}P</strong>）。<br>
          ※購入ポイントはガチャに使用できません。<br>
          ※無料会員（0円）・有料会員（480円）・プレミアム会員（980円）の<strong>すべての会員で参加条件・当選確率は完全に同一</strong>です。
        </p>
        <button id="game-gacha-spin-btn" type="button" style="width:100%;padding:12px;border:none;border-radius:12px;background:linear-gradient(135deg,#ec4899,#db2777);color:#fff;font-size:14.5px;font-weight:900;cursor:pointer;box-shadow:0 4px 12px rgba(219,39,119,0.25);">
          🎰 ${esc(g.gachaCost || 200)}ゲームP で協賛品ガチャを回す！
        </button>
      </div>

      <div class="panel" style="margin-bottom:12px;">
        <h3 style="margin:0 0 8px;font-size:14.5px;">🎫 協賛品ガチャ当選履歴</h3>
        ${
          (g.gachaHistory || []).length
            ? `<div style="display:grid;gap:6px;">${g.gachaHistory
                .map(
                  (h) => `
                <div style="padding:8px 10px;border-radius:10px;background:#fdf2f8;border:1px solid #fbcfe8;font-size:12px;">
                  <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                    <strong>🎰 ${esc(h.tier)}：${esc(h.label)}</strong>
                    <span style="font-weight:900;color:#be185d;">${esc(h.claimCode)}</span>
                  </div>
                  <div style="font-size:11px;color:#64748b;margin-top:2px;">協賛：${esc(h.sponsorName || "協賛店舗")}</div>
                </div>`
                )
                .join("")}</div>`
            : `<p style="margin:0;font-size:12.5px;color:#64748b;">まだガチャ履歴はありません。</p>`
        }
      </div>

      <div class="panel">
        ${renderSponsorAdsHtml(g.sponsorAds)}
      </div>
    `;
  } else if (activeTab === "mode") {
    bodyHtml = renderModeAndSeasonsHtml(g, "game");
  }

  root.innerHTML = `
    ${renderAdventureStartHero(g, dex)}

    <div id="game-action-status" role="status" ${statusBannerMessage ? "" : "hidden"} style="margin-bottom:10px;padding:10px 12px;border-radius:10px;border:1.5px solid #a7f3d0;background:#ecfdf5;color:#065f46;font-size:12.5px;font-weight:800;">${esc(statusBannerMessage)}</div>

    <div style="display:flex;gap:5px;margin-bottom:12px;flex-wrap:wrap;">
      ${tabBtn("mode", "⚙️ 参加モード")}
      ${tabBtn("dex", "👧 キャラ図鑑")}
      ${tabBtn("receipt", "🧾 レシート(5%)")}
      ${tabBtn("vouchers", "🎟️ 商品割引券")}
      ${tabBtn("gacha", "🎰 協賛品ガチャ")}
    </div>

    ${bodyHtml}
  `;

  attachImageFallbacks(root);
  applySilhouettes(root);
  bindGameEvents(root);
}

function bindGameEvents(root) {
  root.querySelectorAll("[data-game-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTab = btn.getAttribute("data-game-tab") || "dex";
      setStatus("");
      if (cachedGame) renderGameView(cachedGame);
    });
  });

  root.querySelectorAll("[data-panel-encounter]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const storeId = btn.getAttribute("data-panel-encounter");
      const storeName = btn.getAttribute("data-store-name") || "";
      const municipality = btn.getAttribute("data-store-muni") || "";
      const characterName = btn.getAttribute("data-char-name") || "";
      btn.disabled = true;
      try {
        const res = await gameFetch("/panel-encounter", {
          method: "POST",
          body: { storeId, storeName, municipality, characterName },
          requireAuth: true,
        });
        cachedGame = res.game;
        const prefix = res.isNewDexEntry ? "✨ キャラ図鑑に新登録！" : "📍 チェックイン完了！";
        setStatus(`${prefix}「${res.encounter.storeName}」で +${res.awardedPoints} ゲームポイント獲得！`);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        btn.disabled = false;
      }
    });
  });

  root.querySelectorAll("[data-claim-mission]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const missionId = btn.getAttribute("data-claim-mission");
      btn.disabled = true;
      try {
        const res = await gameFetch("/mission/claim", {
          method: "POST",
          body: { missionId },
          requireAuth: true,
        });
        cachedGame = res.game;
        setStatus(`🏅 ミッション達成ボーナスを受け取りました！（+${res.mission.rewardPoints} ゲームポイント）`);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        btn.disabled = false;
      }
    });
  });

  const receiptPhoto = root.querySelector("#game-receipt-photo");
  if (receiptPhoto) {
    receiptPhoto.addEventListener("change", () => {
      const file = receiptPhoto.files?.[0];
      const wrap = root.querySelector("#game-receipt-preview-wrap");
      const img = root.querySelector("#game-receipt-preview");
      if (!file || !wrap || !img) return;
      const reader = new FileReader();
      reader.onload = () => {
        img.src = String(reader.result || "");
        wrap.hidden = false;
      };
      reader.readAsDataURL(file);
    });
  }

  const receiptForm = root.querySelector("#game-receipt-form");
  if (receiptForm) {
    receiptForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const storeName = root.querySelector("#game-receipt-store")?.value?.trim() || "";
      const amount = Number(root.querySelector("#game-receipt-amount")?.value || 0);
      const receiptDate = root.querySelector("#game-receipt-date")?.value || "";
      const hasPhoto = Boolean(root.querySelector("#game-receipt-photo")?.files?.length);
      try {
        const res = await gameFetch("/receipt", {
          method: "POST",
          body: { storeName, amount, receiptDate, hasPhoto },
          requireAuth: true,
        });
        cachedGame = res.game;
        setStatus(`🧾 レシートを登録しました！「${storeName}」のお買い物で +${res.awardedPoints} 購入ポイント（5%）獲得！`);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
      }
    });
  }

  root.querySelectorAll("[data-exchange-voucher]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const voucherId = btn.getAttribute("data-exchange-voucher");
      btn.disabled = true;
      try {
        const res = await gameFetch("/voucher/exchange", {
          method: "POST",
          body: { voucherId },
          requireAuth: true,
        });
        cachedGame = res.game;
        setStatus(
          `🎟️ 「${res.voucher.storeName}：${res.voucher.itemName}（${res.voucher.discountAmount}円引き）」と交換しました！（コード：${res.voucher.claimCode}）`
        );
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        btn.disabled = false;
      }
    });
  });

  root.querySelectorAll("[data-redeem-voucher]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const issuedId = btn.getAttribute("data-redeem-voucher");
      if (!window.confirm("店頭でスタッフに提示しましたか？「利用済み」にすると元に戻せません。")) return;
      btn.disabled = true;
      try {
        const res = await gameFetch("/voucher/redeem", {
          method: "POST",
          body: { issuedId },
          requireAuth: true,
        });
        cachedGame = res.game;
        setStatus(`✅ 「${res.voucher.itemName}」の割引券を利用済みにしました。`);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        btn.disabled = false;
      }
    });
  });

  const gachaBtn = root.querySelector("#game-gacha-spin-btn");
  if (gachaBtn) {
    gachaBtn.addEventListener("click", async () => {
      gachaBtn.disabled = true;
      try {
        const res = await gameFetch("/gacha", {
          method: "POST",
          body: { externalGamePoints: parseDisplayedBalance() },
          requireAuth: true,
        });
        cachedGame = res.game;
        setStatus(`🎰 【${res.result.tier}】${res.result.label} が当たりました！（引換コード：${res.result.claimCode}）`);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        gachaBtn.disabled = false;
      }
    });
  }

  bindModeEvents(root, "game");
}

async function loadGame() {
  try {
    const token = await getAuthToken();
    const [gameData, stores] = await Promise.all([
      gameFetch(token ? "/status" : "/public"),
      liveRegisteredStores ? Promise.resolve(liveRegisteredStores) : fetchRegisteredPanelStores(),
    ]);
    cachedGame = gameData;
    if (stores) liveRegisteredStores = stores;
    try {
      localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(cachedGame));
    } catch {}
  } catch {
    try {
      const saved = localStorage.getItem(LOCAL_FALLBACK_KEY);
      if (saved) cachedGame = JSON.parse(saved);
    } catch {}
  }
  if (cachedGame) {
    renderHomeWidget(cachedGame);
    renderGameView(cachedGame);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  loadGame();
  window.addEventListener("hashchange", () => {
    if (location.hash === "#game" || location.hash === "#home" || !location.hash) {
      loadGame();
    }
  });
});
