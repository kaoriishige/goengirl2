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
  const sid = String(storeId || "").trim().toUpperCase();
  if (sid === "C001") return "../assets/karino-milk-midcity.png";
  if (sid === "C004") return "img/main-otawara-chika.png?v=20270102";
  if (sid === "C005") return "img/char-c005-nasuraizu.png?v=20270102";
  if (sid === "C006") return "img/char-c006-nasuyama.png?v=20270102";
  if (sid === "C007") return "img/char-c007-nonnonya.png?v=20270102";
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
            ? "img/char-c007-nonnonya.png?v=20270102"
            : storeId === "C006"
            ? "img/char-c006-nasuyama.png?v=20270102"
            : storeId === "C005"
            ? "img/char-c005-nasuraizu.png?v=20270102"
            : storeId === "C004"
            ? "img/main-otawara-chika.png?v=20270102"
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
let cachedAdventure = null;
let cachedAdventureError = "";
let cachedMyInviteCode = "";
let selectedRelayFromStoreId = "C001";
let cachedStoreRelays = null;
let liveRegisteredStores = null;
let liveAllNasuSpots = [];
let activeTab = "mode"; // mode | adventure3 | mystery | national | dex | receipt | vouchers | gacha | ranking
let activeRankingCategory = "adventure"; // adventure | collection | contribution | national
let activeRankingModeFilter = "all"; // all | local | travel
let activeRankingScope = "region"; // region | national
let activeRankingRegionId = "";
let activeRankingPeriodType = "monthly"; // monthly | annual | all
let activeRankingPeriodKey = "";
let cachedRankingData = null;
let cachedRankingError = "";
let cachedPrizeCatalog = null;
let cachedPrizeTickets = null;
let statusBannerMessage = "";

async function fetchPrizeMasterData() {
  try {
    const token = await getAuthToken();
    const [catRes, tktRes] = await Promise.all([
      gameFetch("/prizes").catch(() => ({ enabled: false, prizes: [] })),
      token ? gameFetch("/prizes/tickets", { requireAuth: true }).catch(() => ({ enabled: false, tickets: [] })) : Promise.resolve({ enabled: false, tickets: [] }),
    ]);
    cachedPrizeCatalog = catRes;
    cachedPrizeTickets = tktRes;
  } catch {
    cachedPrizeCatalog = { enabled: false, prizes: [] };
    cachedPrizeTickets = { enabled: false, tickets: [] };
  }
}

async function fetchRankingsData() {
  const regionId = activeRankingRegionId || cachedGame?.activeRegionId || "nasushiobara";
  const qs = new URLSearchParams({
    category: activeRankingCategory,
    scope: activeRankingScope,
    regionId,
    mode: activeRankingModeFilter,
    periodType: activeRankingPeriodType,
  });
  if (activeRankingPeriodKey) qs.set("periodKey", activeRankingPeriodKey);
  try {
    cachedRankingData = await gameFetch(`/rankings?${qs.toString()}`);
    cachedRankingError = "";
    return cachedRankingData;
  } catch (err) {
    cachedRankingError = err.message || "ランキングデータの取得に失敗しました。";
    return null;
  }
}

function getClientDeviceFingerprint() {
  const key = "goen_adv_device_fp_v1";
  try {
    let fp = localStorage.getItem(key);
    if (!fp) {
      fp = "dev-" + Math.random().toString(36).slice(2, 10) + "-" + Date.now().toString(36);
      localStorage.setItem(key, fp);
    }
    return fp;
  } catch {
    return "dev-session";
  }
}

function isStoreClosedToday(sp) {
  if (!sp) return false;
  const rawClosed = String(sp.closedDays || "").trim();
  if (!rawClosed || /年中無休|無休|なし|不定休/.test(rawClosed)) return false;
  const jst = new Date(Date.now() + 9 * 3600000);
  const dow = jst.getUTCDay();
  const nthWeek = Math.ceil(jst.getUTCDate() / 7);
  const kanji = ["日", "月", "火", "水", "木", "金", "土"][dow];
  const nthMatch = rawClosed.match(/第([1-5・,、\s]+)([日月火水木金土])/);
  if (nthMatch) {
    const nums = nthMatch[1].match(/[1-5]/g) || [];
    return nthMatch[2] === kanji && nums.includes(String(nthWeek));
  }
  return new RegExp(`${kanji}(?:曜|曜日)?`).test(rawClosed);
}

function getClosedTodayStoreIds() {
  return liveAllNasuSpots.filter((s) => s && s.storeId && isStoreClosedToday(s)).map((s) => s.storeId);
}

async function fetchAdventureStateForRegion(regionId = "") {
  const token = await getAuthToken();
  if (!token) {
    cachedAdventure = null;
    cachedAdventureError = "LINEでログインすると、3階層冒険（個人・地域・全国）・紹介縁・地域貢献スコアを利用できます。";
    return null;
  }
  const targetRegion = regionId || cachedGame?.activeRegionId || "nasushiobara";
  const unavailable = getClosedTodayStoreIds().join(",");
  const qs = new URLSearchParams({ regionId: targetRegion });
  if (unavailable) qs.set("unavailable", unavailable);
  try {
    cachedAdventure = await gameFetch(`/adventure/state?${qs.toString()}`, { requireAuth: true });
    cachedAdventureError = "";
    if (cachedAdventure?.referrals?.myInviteCode) {
      cachedMyInviteCode = cachedAdventure.referrals.myInviteCode;
    }
    return cachedAdventure;
  } catch (err) {
    cachedAdventureError = err.message || "3階層冒険データの取得に失敗しました。";
    return null;
  }
}

function getHolidayBadgeHtml(storeId) {
  const sp = liveAllNasuSpots.find((s) => s && s.storeId === storeId);
  if (!sp) return "";
  const rawClosed = String(sp.closedDays || "").trim();
  const rawHours = String(sp.businessHours || "").trim();
  if (!rawClosed && !rawHours) return "";
  const jst = new Date(Date.now() + 9 * 3600000);
  const dow = jst.getUTCDay();
  const nthWeek = Math.ceil(jst.getUTCDate() / 7);
  const kanji = ["日", "月", "火", "水", "木", "金", "土"][dow];
  let isClosed = false;
  if (rawClosed && !/年中無休|無休|なし|不定休/.test(rawClosed)) {
    const nthMatch = rawClosed.match(/第([1-5・,、\s]+)([日月火水木金土])/);
    if (nthMatch) {
      const nums = nthMatch[1].match(/[1-5]/g) || [];
      if (nthMatch[2] === kanji && nums.includes(String(nthWeek))) isClosed = true;
    } else if (new RegExp(`${kanji}(?:曜|曜日)?`).test(rawClosed)) {
      isClosed = true;
    }
  }
  if (isClosed) {
    return `<div style="margin:2px 0 6px;font-size:11px;font-weight:900;color:#b91c1c;background:#fef2f2;border:1px solid #fca5a5;border-radius:8px;padding:3px 7px;display:inline-block;">🔴 本日定休日（${esc(rawClosed)}）</div>`;
  }
  const parts = [];
  if (rawHours) parts.push(`🕒 ${rawHours}`);
  if (rawClosed) parts.push(`定休：${rawClosed}`);
  return `<div style="margin:2px 0 6px;font-size:10.5px;font-weight:700;color:#475569;">${esc(parts.join(" ／ "))}</div>`;
}

async function fetchLiveNasuSpots() {
  try {
    const res = await fetch("/api/goen-map/stores", { cache: "no-store" });
    if (!res.ok) return [];
    const d = await res.json().catch(() => ({}));
    const raw = Array.isArray(d.stores) ? d.stores : [];
    const kws = ["那須塩原", "大田原", "那須町", "那須郡", "那珂川町", "矢板", "塩谷"];
    return raw.filter((s) => s && s.storeId && (kws.some((k) => String(s.address || "").includes(k)) || (Number(s.latitude) >= 36.66 && Number(s.latitude) <= 37.23)));
  } catch {
    return [];
  }
}

function generateShareCardDataUrl(g, dex) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const grad = ctx.createLinearGradient(0, 0, 1080, 1080);
  grad.addColorStop(0, "#38bdf8");
  grad.addColorStop(0.5, "#f472b6");
  grad.addColorStop(1, "#a855f7");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1080);

  ctx.fillStyle = "rgba(255,255,255,0.94)";
  ctx.beginPath();
  ctx.roundRect(64, 64, 952, 952, 42);
  ctx.fill();
  ctx.strokeStyle = "#f59e0b";
  ctx.lineWidth = 10;
  ctx.stroke();

  const rank = g?.rank || { level: 1, title: "パネル探検ビギナー" };
  const collected = dex.filter((d) => d.unlocked).length;
  const gameBal = Number(g?.pointSystem?.gamePoints?.balance) || 0;
  const profileName =
    document.getElementById("profile-name")?.textContent?.replace(/ログインして会員証を表示/, "那須の冒険者") || "那須の冒険者";

  ctx.fillStyle = "#be185d";
  ctx.font = "bold 40px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("縁musubi リアル冒険ゲーム", 540, 165);

  ctx.fillStyle = "#0f172a";
  ctx.font = "900 76px sans-serif";
  ctx.fillText("縁musubi", 540, 260);

  ctx.fillStyle = "#0284c7";
  ctx.font = "bold 36px sans-serif";
  ctx.fillText(`冒険者：${profileName}`, 540, 350);

  ctx.fillStyle = "#7e22ce";
  ctx.font = "900 54px sans-serif";
  ctx.fillText(`Lv.${rank.level || 1} ${rank.title}`, 540, 445);

  ctx.fillStyle = "#fdf2f8";
  ctx.beginPath();
  ctx.roundRect(120, 505, 840, 310, 28);
  ctx.fill();
  ctx.strokeStyle = "#f472b6";
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 42px sans-serif";
  ctx.fillText(`📍 訪問スポット：${collected} / ${Math.max(dex.length, liveAllNasuSpots.length)}`, 540, 595);
  ctx.fillText(`🎴 集めたキャラ：${collected} / ${dex.length}`, 540, 675);
  ctx.fillStyle = "#db2777";
  ctx.fillText(`🎮 ゲームポイント：${gameBal.toLocaleString()} P`, 540, 755);

  ctx.fillStyle = "#475569";
  ctx.font = "bold 30px sans-serif";
  ctx.fillText("#縁musubi #那須エリア周遊", 540, 910);
  ctx.fillStyle = "#94a3b8";
  ctx.font = "24px sans-serif";
  ctx.fillText("https://goengirl2.netlify.app/member/", 540, 965);
  return canvas.toDataURL("image/png");
}

async function handleSnsShare(g, dex) {
  const rank = g?.rank || { level: 1, title: "パネル探検ビギナー" };
  const collected = dex.filter((d) => d.unlocked).length;
  const gameBal = Number(g?.pointSystem?.gamePoints?.balance) || 0;
  const text = `【縁musubi】Lv.${rank.level || 1} ${rank.title}！訪問スポット${collected}件・ゲームポイント${gameBal}P獲得中！紬しおりと那須を冒険しよう✨ #縁musubi #那須エリア周遊`;
  const url = `${location.origin}/member/`;
  const dataUrl = generateShareCardDataUrl(g, dex);

  try {
    if (navigator.share) {
      if (dataUrl && navigator.canShare) {
        const blob = await (await fetch(dataUrl)).blob();
        const file = new File([blob], "nasu-goen-hunt.png", { type: "image/png" });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ title: "縁musubi", text, url, files: [file] });
          setStatus("📣 SNSへ冒険記録をシェアしました！");
          return;
        }
      }
      await navigator.share({ title: "縁musubi", text, url });
      setStatus("📣 SNSへ冒険記録をシェアしました！");
      return;
    }
  } catch {}

  if (dataUrl) {
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = "nasu-goen-hunt-card.png";
    a.click();
  }
  const xUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
  window.open(xUrl, "_blank", "noopener,noreferrer");
  setStatus("📸 共有用カードを保存し、SNS投稿画面を開きました！");
}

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
        <div style="font-size:9.5px;color:#831843;line-height:1.35;">パネル・QR・ミッションで獲得<br><strong>カード交換・ガチャ</strong>専用</div>
      </div>
    </div>
    <p style="margin:0 0 8px;font-size:10.5px;color:#64748b;text-align:center;">※購入ポイントとゲームポイントは別管理です（相互交換はできません）</p>
    <div style="background:#ecfdf5;border:1.5px solid #10b981;border-radius:12px;padding:8px 11px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
      <div>
        <div style="font-size:11px;font-weight:900;color:#065f46;">🤝 地域貢献スコア（ポイントとは別管理・ランキング評価専用）</div>
        <div style="font-size:9.5px;color:#047857;line-height:1.4;">紹介縁・地域協力・謎解き貢献で加算 ※ポイント交換・換金不可</div>
      </div>
      <div style="text-align:right;white-space:nowrap;">
        <strong style="font-size:16px;color:#059669;">${esc((Number(cachedAdventure?.contribution?.totalScore) || 0).toLocaleString())} pt</strong>
        ${
          cachedAdventure?.regionName
            ? `<div style="font-size:9.5px;font-weight:800;color:#065f46;">${esc(cachedAdventure.regionName)}：${esc(
                (Number(cachedAdventure?.contribution?.regionScore) || 0).toLocaleString()
              )} pt</div>`
            : ""
        }
      </div>
    </div>
  `;
}

function renderSponsorAdsHtml(ads = []) {
  if (!ads.length) return "";
  return `
    <div style="margin-top:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <span style="font-size:12px;font-weight:900;color:#0f172a;">🏪 参加登録店舗（設置店）のご紹介</span>
        <span style="font-size:10px;font-weight:800;background:#e0f2fe;color:#0369a1;padding:2px 8px;border-radius:999px;">登録設置店</span>
      </div>
      <div style="display:grid;gap:8px;">
        ${ads
          .map(
            (ad) => `
          <a href="${esc(ad.linkUrl || "#map")}" style="display:block;text-decoration:none;background:#ffffff;border:1.5px solid #e2e8f0;border-radius:12px;padding:10px 12px;color:#0f172a;box-shadow:0 2px 6px rgba(15,23,42,0.04);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
              <strong style="font-size:13px;color:#0f172a;">${esc(ad.storeName)}</strong>
              <span style="font-size:10px;font-weight:800;background:#fce7f3;color:#9d174d;padding:2px 7px;border-radius:999px;">${esc(ad.badge || "参加設置店")}</span>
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
  const regionsCatalog = Array.isArray(g.availableRegions) && g.availableRegions.length
    ? g.availableRegions
    : [
        { regionId: "nasushiobara", regionName: "那須塩原市", prefecture: "栃木県", status: "active" },
        { regionId: "otawara", regionName: "大田原市", prefecture: "栃木県", status: "active" },
        { regionId: "nasu_town", regionName: "那須町", prefecture: "栃木県", status: "active" },
        { regionId: "nakagawa", regionName: "那珂川町", prefecture: "栃木県", status: "active" },
        { regionId: "yaita", regionName: "矢板市", prefecture: "栃木県", status: "active" },
        { regionId: "shioya", regionName: "塩谷町", prefecture: "栃木県", status: "active" },
        { regionId: "utsunomiya", regionName: "宇都宮市", prefecture: "栃木県", status: "coming_soon" },
        { regionId: "nikko", regionName: "日光市", prefecture: "栃木県", status: "coming_soon" },
      ];
  const regionSettings = g.regionSettings && typeof g.regionSettings === "object" ? g.regionSettings : {};
  const activeRegionId = g.activeRegionId || Object.keys(regionSettings)[0] || "nasushiobara";
  const activeRegion = regionSettings[activeRegionId] || {
    regionId: activeRegionId,
    regionName: regionsCatalog.find((r) => r.regionId === activeRegionId)?.regionName || "那須塩原市",
    mode: g.mode || "local",
    reason: "",
    travelStay: g.travelStay || null,
  };
  const activeMode = activeRegion.mode || g.mode || "local";
  const activeStay = activeMode === "travel" ? (activeRegion.travelStay || g.travelStay || null) : (g.travelStay || null);
  const defaultCheckIn = activeStay?.checkInDate || s.today || "";
  const defaultCheckOut = activeStay?.checkOutDate || defaultCheckIn;
  const activeBadge =
    activeMode === "travel" && activeStay?.checkInDate
      ? `🧳 ${esc(activeRegion.regionName)}：旅行モード（${esc(activeStay.checkInDate)}〜${esc(activeStay.checkOutDate)}）`
      : `🏡 ${esc(activeRegion.regionName)}：地元モード（毎日ポイント付与）`;
  const savedRegions = Object.values(regionSettings);

  return `
    <div class="panel" style="margin-bottom:12px;border:2px solid #0284c7;background:linear-gradient(180deg,#f0f9ff 0%,#ffffff 100%);">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
        <h3 style="margin:0;font-size:15px;color:#0f172a;">🧭 1. 地域ごとの参加モード設定（複数地域対応）</h3>
        <span style="font-size:11px;font-weight:900;background:#e0f2fe;color:#0369a1;padding:3px 9px;border-radius:999px;">${activeBadge}</span>
      </div>
      <p style="margin:0 0 8px;font-size:11.5px;color:#475569;line-height:1.55;">
        居住地・勤務先・生活圏など<strong>複数の地域を「地元モード」</strong>に設定し、観光・出張先は<strong>「旅行モード」</strong>として地域ごとに登録できます（GPSだけで自動判定はしません）。地域を切り替えても会員ID・2種類のポイント・カード・訪問履歴・謎解き進捗はすべて共通で引き継がれます。
      </p>

      ${
        savedRegions.length
          ? `<div style="margin-bottom:10px;padding:8px 10px;border-radius:10px;background:#ffffff;border:1px solid #bae6fd;">
              <div style="font-size:11px;font-weight:900;color:#0369a1;margin-bottom:6px;">📍 登録済みの地域（タップで表示地域を切替）</div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;">
                ${savedRegions
                  .map(
                    (rs) => `
                  <button type="button" data-switch-region="${esc(rs.regionId)}" style="padding:5px 10px;border-radius:999px;border:1.5px solid ${
                      rs.regionId === activeRegionId ? "#0284c7" : "#cbd5e1"
                    };background:${
                      rs.regionId === activeRegionId ? "#0284c7" : "#f8fafc"
                    };color:${
                      rs.regionId === activeRegionId ? "#ffffff" : "#334155"
                    };font-size:11px;font-weight:900;cursor:pointer;">
                    ${rs.mode === "travel" ? "🧳" : "🏡"} ${esc(rs.regionName)}（${rs.mode === "travel" ? "旅行" : "地元"}${
                      rs.reason ? `・${esc(rs.reason)}` : ""
                    }）
                  </button>`
                  )
                  .join("")}
              </div>
            </div>`
          : ""
      }

      <label style="display:block;font-size:12px;font-weight:900;color:#0f172a;margin-bottom:8px;">
        設定・変更する対象地域を選ぶ
        <select data-mode-region-select="1" style="width:100%;margin-top:4px;padding:8px 10px;border-radius:8px;border:1.5px solid #0284c7;background:#ffffff;font-size:13px;font-weight:800;color:#0f172a;box-sizing:border-box;">
          ${regionsCatalog
            .map((r) => {
              const reg = regionSettings[r.regionId];
              const suffix = reg ? `［登録済：${reg.mode === "travel" ? "旅行" : "地元"}］` : r.status === "coming_soon" ? "［事前設定可］" : "";
              return `<option value="${esc(r.regionId)}" ${r.regionId === activeRegionId ? "selected" : ""}>${esc(r.prefecture)} ${esc(r.regionName)}${suffix}</option>`;
            })
            .join("")}
        </select>
      </label>

      <div id="${prefix}-mode-feedback" role="status" hidden style="margin-bottom:8px;padding:8px 10px;border-radius:8px;font-size:12px;font-weight:800;border:1.5px solid #a7f3d0;background:#ecfdf5;color:#065f46;"></div>
      <div style="display:grid;gap:10px;">
        <div style="border:2px solid ${activeMode === "local" ? "#0284c7" : "#e2e8f0"};border-radius:12px;padding:11px;background:${
    activeMode === "local" ? "#f0f9ff" : "#fff"
  };">
          <strong style="font-size:13.5px;">🏡 地元モード（毎日ポイント付与・複数地域OK）</strong>
          <p style="margin:4px 0 6px;font-size:12px;color:#475569;">居住地だけでなく、勤務先・通学先・生活圏の地域も地元モードとして複数登録できます。</p>
          <label style="display:block;font-size:11.5px;font-weight:800;color:#334155;margin-bottom:8px;">
            地元区分（任意）
            <select data-local-reason-select="1" style="width:100%;margin-top:3px;padding:7px;border-radius:8px;border:1px solid #cbd5e1;font-size:12px;box-sizing:border-box;">
              <option value="居住地" ${activeRegion.reason === "居住地" ? "selected" : ""}>居住地</option>
              <option value="勤務先・通学先" ${activeRegion.reason === "勤務先・通学先" ? "selected" : ""}>勤務先・通学先</option>
              <option value="生活圏・よく訪れる地域" ${activeRegion.reason === "生活圏・よく訪れる地域" ? "selected" : ""}>生活圏・よく訪れる地域</option>
            </select>
          </label>
          <button type="button" data-set-local-mode="1" style="padding:8px 14px;border:none;border-radius:999px;background:#0284c7;color:#fff;font-size:12px;font-weight:900;cursor:pointer;">
            ${activeMode === "local" ? `✅ ${esc(activeRegion.regionName)}を地元モードで更新` : `🏡 ${esc(activeRegion.regionName)}を地元モードで登録する`}
          </button>
        </div>

        <form data-set-travel-form="1" style="border:2px solid ${activeMode === "travel" ? "#ec4899" : "#e2e8f0"};border-radius:12px;padding:11px;background:${
    activeMode === "travel" ? "#fdf2f8" : "#fff"
  };display:grid;gap:8px;">
          <strong style="font-size:13.5px;">🧳 旅行モード（チェックイン日〜チェックアウト日）</strong>
          <p style="margin:0;font-size:12px;color:#475569;">観光・遊び・買い物・出張などで訪れる地域に宿泊日程を登録できます（他の地域の地元設定は消えません）。</p>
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
            到着予定日（任意・未入力はチェックイン日と同じ）
            <input name="arrivalDate" type="date" value="${esc(activeStay?.arrivalDate || defaultCheckIn)}" style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #cbd5e1;box-sizing:border-box;">
          </label>
          <label style="font-size:12px;font-weight:800;">
            宿泊施設名（任意）
            <input name="hotelName" type="text" maxlength="60" value="${esc(activeStay?.hotelName || "")}" placeholder="例：那須ミッドシティホテル" style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #cbd5e1;box-sizing:border-box;">
          </label>
          ${
            activeMode === "travel" && activeStay?.checkInDate
              ? (() => {
                  const days = Math.max(1, Number(activeStay.stayDays) || 1);
                  const panelSample = (g.characterDex || []).slice(0, 3);
                  const refSample = (g.referralVisitHistory || g.discoveryDex || []).slice(0, 3);
                  return `<div style="background:#ffffff;border:1.5px solid #fbcfe8;border-radius:12px;padding:10px 11px;font-size:11.5px;color:#334155;line-height:1.6;">
                    <strong style="color:#be185d;font-size:12.5px;">✨ 紬しおりのおすすめ冒険ルート（${esc(days)}日間プラン）</strong>
                    <div style="margin-top:4px;"><strong>1日目（設置店＋紹介店で第1〜2章クリア）：</strong><br>
                      🏨 設置店：${esc(panelSample[0]?.storeName || "那須ミッドシティホテル")}（初回${esc(g.pointRules?.panelFirst || 300)}P＆キャラカード）<br>
                      ☕ 紹介店：${esc(refSample[0]?.storeName || "Cafe Salon Kiranasu")}（初回${esc(g.pointRules?.referralFirst || 50)}P＆手がかり）
                    </div>
                    ${
                      days >= 2
                        ? `<div style="margin-top:5px;"><strong>2日目（那須エリア広域めぐり・第3章へ）：</strong><br>
                            🛍️ 設置店：${esc(panelSample[1]?.storeName || "のんのん屋")}（公式グッズ＆パネル）<br>
                            🐟 紹介店：${esc(refSample[1]?.storeName || "たい焼き専門店ルアン")}・${esc(refSample[3]?.storeName || "栃木県なかがわ水遊園")}
                          </div>`
                        : ""
                    }
                    ${
                      days >= 3
                        ? `<div style="margin-top:5px;"><strong>3日目以降（大田原・那須町制覇・第4章へ）：</strong><br>
                            ⛩️ 設置店：${esc(panelSample[2]?.storeName || "光丸山法輪寺")} ＋ 紹介店で那須全域の謎を解き明かそう！
                          </div>`
                        : ""
                    }
                  </div>`;
                })()
              : ""
          }
          <button type="submit" style="padding:10px 14px;border:none;border-radius:999px;background:#ec4899;color:#fff;font-size:12.5px;font-weight:900;cursor:pointer;">
            🧳 ${esc(activeRegion.regionName)}を旅行モードで登録する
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

  const regionSelect = root.querySelector("[data-mode-region-select='1']");
  const getSelectedRegionId = () => regionSelect?.value || cachedGame?.activeRegionId || "nasushiobara";
  const getSelectedRegionName = () => {
    const rid = getSelectedRegionId();
    const hit = (cachedGame?.availableRegions || []).find((r) => r.regionId === rid);
    return hit?.regionName || rid;
  };

  // 登録済み地域バッジクリックで切替
  root.querySelectorAll("[data-switch-region]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const regionId = btn.getAttribute("data-switch-region");
      if (!regionId) return;
      btn.disabled = true;
      try {
        cachedGame = await gameFetch("/mode", {
          method: "POST",
          body: { action: "switch_region", regionId },
          requireAuth: true,
        });
        try { localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(cachedGame)); } catch {}
        await fetchAdventureStateForRegion(cachedGame?.activeRegionId || regionId);
        setStatus(`📍 表示地域を「${cachedGame.activeRegion?.regionName || regionId}」に切り替えました。`);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
      } catch (err) {
        if (err.code === "login_required" && cachedGame) {
          const rs = cachedGame.regionSettings?.[regionId];
          cachedGame = {
            ...cachedGame,
            activeRegionId: regionId,
            activeRegion: rs || cachedGame.activeRegion,
            mode: rs?.mode || "local",
            travelStay: rs?.travelStay || null,
          };
          try { localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(cachedGame)); } catch {}
          renderHomeWidget(cachedGame);
          renderGameView(cachedGame);
          showLocalFeedback(`📍 表示地域を「${rs?.regionName || regionId}」に切り替えました。`, false);
        } else {
          showLocalFeedback(err.message, true);
          btn.disabled = false;
        }
      }
    });
  });

  // 対象地域セレクト変更時：既存の登録済み地域なら即表示同期
  if (regionSelect) {
    regionSelect.addEventListener("change", () => {
      const rid = regionSelect.value;
      const meta = (cachedGame?.availableRegions || []).find((r) => r.regionId === rid);
      const localBtnEl = root.querySelector("[data-set-local-mode='1']");
      const travelBtnEl = root.querySelector("[data-set-travel-form='1'] button[type='submit']");
      if (meta) {
        if (localBtnEl) localBtnEl.textContent = `🏡 ${meta.regionName}を地元モードで登録する`;
        if (travelBtnEl) travelBtnEl.textContent = `🧳 ${meta.regionName}を旅行モードで登録する`;
      }
    });
  }

  const localBtn = root.querySelector("[data-set-local-mode='1']");
  if (localBtn) {
    localBtn.addEventListener("click", async () => {
      const regionId = getSelectedRegionId();
      const regionName = getSelectedRegionName();
      const reason = root.querySelector("[data-local-reason-select='1']")?.value || "居住地";
      localBtn.disabled = true;
      try {
        cachedGame = await gameFetch("/mode", {
          method: "POST",
          body: { regionId, mode: "local", reason },
          requireAuth: true,
        });
        try { localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(cachedGame)); } catch {}
        const okMsg = `🏡 「${regionName}」を地元モード（${reason}）で登録しました！`;
        setStatus(okMsg);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
        const fb = document.getElementById(`${prefix}-mode-feedback`);
        if (fb) { fb.textContent = okMsg; fb.hidden = false; }
      } catch (err) {
        if (err.code === "login_required") {
          if (cachedGame) {
            const nextRegions = { ...(cachedGame.regionSettings || {}) };
            nextRegions[regionId] = { regionId, regionName, mode: "local", reason, travelStay: null, updatedAt: Date.now() };
            cachedGame = { ...cachedGame, activeRegionId: regionId, activeRegion: nextRegions[regionId], regionSettings: nextRegions, mode: "local" };
            try { localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(cachedGame)); } catch {}
            renderHomeWidget(cachedGame);
            renderGameView(cachedGame);
          }
          showLocalFeedback(`🏡 「${regionName}」を地元モード（${reason}）に設定しました（右上の「LINEで無料登録・ログイン」で永続保存されます）。`, false);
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
      const regionId = getSelectedRegionId();
      const regionName = getSelectedRegionName();
      const checkInDate = travelForm.querySelector("[name='checkInDate']")?.value || "";
      const checkOutDate = travelForm.querySelector("[name='checkOutDate']")?.value || "";
      const arrivalDate = travelForm.querySelector("[name='arrivalDate']")?.value || checkInDate;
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
          body: { regionId, mode: "travel", reason: "観光・旅行", checkInDate, checkOutDate, arrivalDate, hotelName },
          requireAuth: true,
        });
        try { localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(cachedGame)); } catch {}
        const okMsg = `🧳 「${regionName}」を旅行モードで登録しました！（宿泊期間：${cachedGame.travelStay?.checkInDate}〜${cachedGame.travelStay?.checkOutDate}）`;
        setStatus(okMsg);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
        const fb = document.getElementById(`${prefix}-mode-feedback`);
        if (fb) { fb.textContent = okMsg; fb.hidden = false; }
      } catch (err) {
        if (err.code === "login_required") {
          if (cachedGame) {
            const stayObj = { checkInDate, checkOutDate, arrivalDate, hotelName: hotelName || "宿泊施設", active: true };
            const nextRegions = { ...(cachedGame.regionSettings || {}) };
            nextRegions[regionId] = { regionId, regionName, mode: "travel", reason: "観光・旅行", travelStay: stayObj, updatedAt: Date.now() };
            cachedGame = {
              ...cachedGame,
              activeRegionId: regionId,
              activeRegion: nextRegions[regionId],
              regionSettings: nextRegions,
              mode: "travel",
              travelStay: stayObj,
            };
            try { localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(cachedGame)); } catch {}
            renderHomeWidget(cachedGame);
            renderGameView(cachedGame);
          }
          showLocalFeedback(`🧳 「${regionName}」を旅行モード（${checkInDate}〜${checkOutDate}）に設定しました（※右上の「LINEで無料登録・ログイン」で永続保存されます）。`, false);
        } else {
          showLocalFeedback(err.message, true);
          if (submitBtn) submitBtn.disabled = false;
        }
      }
    });
  }
}

function showCelebrateEffect({ badge = "✨", title = "", message = "", sub = "", autoCloseMs = 0, onClose = null } = {}) {
  const existing = document.getElementById("hunt-celebrate-overlay");
  if (existing) existing.remove();
  const overlay = document.createElement("div");
  overlay.id = "hunt-celebrate-overlay";
  overlay.className = "hunt-celebrate-overlay";
  overlay.innerHTML = `
    <div class="hunt-celebrate-card" role="dialog" aria-modal="true">
      <div style="font-size:32px;line-height:1;margin-bottom:6px;">${esc(badge)}</div>
      <h3 style="margin:0 0 8px;font-size:18px;font-weight:900;color:#be185d;">${esc(title)}</h3>
      <img src="../assets/tsumugi-shiori.png" alt="紬しおり" style="width:110px;height:142px;object-fit:contain;display:block;margin:0 auto 8px;">
      <p style="margin:0 0 6px;font-size:13.5px;font-weight:800;color:#0f172a;line-height:1.55;">${esc(message)}</p>
      ${sub ? `<p style="margin:0 0 12px;font-size:12px;font-weight:700;color:#7e22ce;">${esc(sub)}</p>` : ""}
      <button type="button" id="hunt-celebrate-close" style="width:100%;padding:11px;border-radius:999px;border:none;background:linear-gradient(135deg,#ec4899,#f59e0b);color:#fff;font-size:14px;font-weight:900;cursor:pointer;">つぎへ進む →</button>
    </div>
  `;
  document.body.appendChild(overlay);
  const close = () => {
    if (!overlay.isConnected) return;
    overlay.remove();
    if (typeof onClose === "function") onClose();
  };
  overlay.querySelector("#hunt-celebrate-close")?.addEventListener("click", close);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });
  if (autoCloseMs > 0) setTimeout(close, autoCloseMs);
}

function renderAdventureStartHero(g, dex) {
  const s = g.season || {};
  const rank = g.rank || { level: 1, badge: "🌱", title: "パネル探検ビギナー", remainingToNext: 1, progressPercent: 0 };
  const collected = dex.filter((d) => d.unlocked).length;
  const totalSpots = Math.max(dex.length, liveAllNasuSpots.length || dex.length);
  const gameBal = Number(g?.pointSystem?.gamePoints?.balance) || 0;
  const profileName =
    document.getElementById("profile-name")?.textContent?.replace(/ログインして会員証を表示/, "冒険者ゲスト") || "冒険者ゲスト";
  const visitedIds = new Set(g.adventure?.visitedStoreIds || []);
  const recSpot =
    liveAllNasuSpots.find((sp) => !visitedIds.has(sp.storeId)) ||
    liveAllNasuSpots[0] ||
    (dex[0]
      ? {
          storeId: dex[0].storeId,
          name: dex[0].storeName,
          storeType: "panel",
          description: `${dex[0].municipality}・${dex[0].characterName}専用パネル設置店`,
          mainImageUrl: dex[0].image,
        }
      : null);
  const national = g.nationalEvent || { stageTitle: "第1章：那須の最初の扉", percent: 0, remaining: 100, totalActions: 0, target: 100 };
  const travel = g.travelStay;
  const phaseLabel =
    travel?.phase === "before" ? "旅行前プラン準備中" : travel?.phase === "during" ? "旅行中・冒険本番！" : travel?.phase === "after" ? "旅行後の思い出記録" : "";
  const recRewardText = recSpot?.storeType === "panel" ? "ゲームP 100P ＋ 店舗キャラ図鑑解放" : "ゲームP 50P（初回QR）";

  return `
    <div class="hunt-shell">
      <!-- 那須の自然・青空・山並み・桜背景SVG -->
      <svg class="hunt-scenery-svg" viewBox="0 0 400 310" preserveAspectRatio="none" aria-hidden="true">
        <g fill="#ffffff" opacity="0.72">
          <circle cx="58" cy="48" r="24"/><circle cx="84" cy="42" r="30"/><circle cx="112" cy="50" r="20"/>
          <circle cx="290" cy="64" r="20"/><circle cx="316" cy="56" r="26"/><circle cx="342" cy="66" r="18"/>
        </g>
        <path d="M0,210 Q70,138 148,176 T295,152 T400,178 L400,310 L0,310 Z" fill="#60a5fa" opacity="0.32"/>
        <path d="M0,234 Q95,172 195,212 T400,192 L400,310 L0,310 Z" fill="#34d399" opacity="0.46"/>
        <path d="M0,262 Q130,224 250,256 T400,242 L400,310 L0,310 Z" fill="#86efac" opacity="0.58"/>
        <g fill="#f9a8d4" opacity="0.82">
          <ellipse cx="42" cy="120" rx="5" ry="3" transform="rotate(28 42 120)"/>
          <ellipse cx="182" cy="96" rx="4.5" ry="2.5" transform="rotate(-22 182 96)"/>
          <ellipse cx="356" cy="138" rx="5" ry="3" transform="rotate(35 356 138)"/>
          <ellipse cx="228" cy="168" rx="4" ry="2.2" transform="rotate(-18 228 168)"/>
        </g>
      </svg>

      <div class="hunt-content">
        <!-- ① ヘッダー（お知らせ ＋ プロフィール＆進捗） -->
        <div class="hunt-top-bar">
          <button type="button" class="hunt-notice-btn" data-hunt-notice="1">
            <span class="hunt-notice-dot">!</span>
            <span style="font-size:18px;line-height:1;">🔔</span>
            <span>お知らせ</span>
          </button>

          <div class="hunt-status-col">
            <a href="#profile" class="hunt-profile-pill">
              <img class="hunt-profile-avatar" src="../assets/tsumugi-shiori.png" alt="">
              <div style="flex:1;min-width:0;">
                <div style="font-size:12px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(profileName)}</div>
                <div style="display:flex;align-items:center;gap:6px;margin-top:2px;">
                  <span style="font-size:10.5px;font-weight:900;color:#be185d;">Lv.${esc(rank.level || 1)}</span>
                  <div style="flex:1;height:6px;background:#e2e8f0;border-radius:999px;overflow:hidden;">
                    <div style="width:${esc(rank.progressPercent || 0)}%;height:100%;background:linear-gradient(90deg,#ec4899,#f59e0b);"></div>
                  </div>
                  <span style="font-size:9.5px;font-weight:800;color:#64748b;">${
                    rank.nextLevelTarget ? `あと${esc(rank.remainingToNext)}店` : "MAX"
                  }</span>
                </div>
              </div>
            </a>

            <!-- D. 冒険の進み具合（実DB連動） -->
            <div class="hunt-stats-strip">
              <div>
                <span class="hunt-stat-label">📍 訪問</span>
                <strong class="hunt-stat-val" style="color:#0f172a;">${esc(collected)}/${esc(totalSpots)}</strong>
              </div>
              <div>
                <span class="hunt-stat-label">🎴 カード</span>
                <strong class="hunt-stat-val" style="color:#0369a1;">${esc(collected)}/${esc(dex.length)}</strong>
              </div>
              <div>
                <span class="hunt-stat-label">🎮 ゲームP</span>
                <strong class="hunt-stat-val" style="color:#db2777;">${esc(gameBal.toLocaleString())}P</strong>
              </div>
            </div>
          </div>
        </div>

        <!-- A. 冒険の世界（縁musubi ＋ 紬しおり正規画像） -->
        <div class="hunt-hero-stage">
          <div class="hunt-title-col">
            <div class="hunt-ribbon-top">🧭 那須に隠されたご縁を探せ！</div>
            <h1 class="hunt-main-title">縁musubi</h1>
            <div class="hunt-sub-ribbon">10万人で挑むリアル冒険ゲーム！</div>
            <p class="hunt-shiori-speech">「さあ、一緒に那須の冒険へ出発しましょう！」</p>
          </div>
          <div class="hunt-shiori-wrap">
            <img class="hunt-shiori-img" src="../assets/tsumugi-shiori.png" alt="縁musubi専属秘書 紬しおり">
          </div>
        </div>

        <!-- B. 画面で最も目立つ唯一のメインボタン -->
        <a href="#adventure-map" class="hunt-cta-start" data-hunt-start-btn="1">
          <span class="hunt-cta-start-main">🧭 冒険をはじめる！</span>
          <span class="hunt-cta-start-sub">タップして那須エリア冒険マップへ出発</span>
        </a>

        <!-- C. 今日の冒険（今日やることを1つ、迷わず大きく提示） -->
        <div class="hunt-today-card">
          <div class="hunt-today-head">
            <span class="hunt-today-badge">✨ 今日の冒険</span>
            <span style="font-size:11px;font-weight:900;color:#be185d;">まず1店舗へ行ってみよう！</span>
          </div>
          ${
            recSpot
              ? `<div class="hunt-today-body">
                  <img class="hunt-today-thumb" src="${esc(recSpot.mainImageUrl || resolveInstalledStoreCharImg(recSpot.storeId))}" alt="${esc(recSpot.name)}">
                  <div style="min-width:0;">
                    <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-bottom:3px;">
                      <span style="font-size:10px;font-weight:900;background:${recSpot.storeType === "panel" ? "#fce7f3" : "#e0f2fe"};color:${recSpot.storeType === "panel" ? "#be185d" : "#0369a1"};padding:2px 7px;border-radius:999px;">${recSpot.storeType === "panel" ? "パネル設置店" : "紹介店"}</span>
                      <span style="font-size:10px;font-weight:800;color:#0369a1;">那須エリア登録店舗</span>
                    </div>
                    <strong style="display:block;font-size:15px;color:#0f172a;line-height:1.3;margin-bottom:3px;">${esc(recSpot.name)}</strong>
                    <div style="font-size:11.5px;font-weight:800;color:#db2777;">🎁 ${esc(recRewardText)}</div>
                  </div>
                </div>
                <a href="/goen-map/store.html?id=${encodeURIComponent(recSpot.storeId)}" class="hunt-today-go">🧭 ここへ行く（詳細・経路・チェックイン）</a>`
              : `<p style="margin:0 0 8px;font-size:12.5px;color:#475569;">冒険マップから那須エリアの登録店舗を選んで出発しよう！</p>
                 <a href="#adventure-map" class="hunt-today-go">🧭 冒険マップを開く</a>`
          }
        </div>

        <!-- E. その他の機能（5大ゲームメニュー） -->
        <div class="hunt-menu-row">
          <a href="#adventure-map" class="hunt-menu-item">
            <span class="hunt-menu-circle">🗺️</span>
            <span class="hunt-menu-label">マップ</span>
          </a>
          <a href="#game" data-open-game-tab="dex" class="hunt-menu-item">
            <span class="hunt-menu-circle">📜</span>
            <span class="hunt-menu-label">ミッション</span>
          </a>
          <a href="#cards" class="hunt-menu-item">
            <span class="hunt-menu-circle">🎴</span>
            <span class="hunt-menu-label">カード</span>
          </a>
          <a href="#game" data-open-game-tab="gacha" class="hunt-menu-item">
            <span class="hunt-menu-circle">🎁</span>
            <span class="hunt-menu-label">プレゼント</span>
          </a>
          <a href="#game" data-open-game-tab="ranking" class="hunt-menu-item">
            <span class="hunt-menu-circle">👑</span>
            <span class="hunt-menu-label">ランキング</span>
          </a>
        </div>

        <!-- 季節イベント ＆ 全国参加型イベント -->
        <div class="hunt-two-col">
          <div class="hunt-mini-card">
            <span style="display:inline-block;font-size:10px;font-weight:900;background:#ec4899;color:#fff;padding:2px 8px;border-radius:999px;margin-bottom:4px;">🌸 季節イベント</span>
            <div style="display:flex;justify-content:space-around;font-size:16px;margin:3px 0;">
              <span style="opacity:${s.key === "spring" ? "1" : "0.4"};">🌸</span>
              <span style="opacity:${s.key === "summer" ? "1" : "0.4"};">🌻</span>
              <span style="opacity:${s.key === "autumn" ? "1" : "0.4"};">🍁</span>
              <span style="opacity:${s.key === "winter" ? "1" : "0.4"};">❄️</span>
            </div>
            <strong style="display:block;font-size:11px;color:#9d174d;">${esc(s.label || "")}（${esc(s.periodText || "")}）</strong>
          </div>

          <div class="hunt-mini-card national">
            <span style="display:inline-block;font-size:10px;font-weight:900;background:#4f46e5;color:#fff;padding:2px 8px;border-radius:999px;margin-bottom:4px;">💎 全国協力イベント</span>
            <strong style="display:block;font-size:10.5px;color:#312e81;margin-bottom:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(national.stageTitle)}</strong>
            <div style="height:7px;background:#e0e7ff;border-radius:999px;overflow:hidden;margin-bottom:3px;">
              <div style="width:${esc(national.percent)}%;height:100%;background:linear-gradient(90deg,#6366f1,#ec4899);"></div>
            </div>
            <div style="font-size:10px;font-weight:800;color:#4338ca;">進行 ${esc(national.percent)}%（あと${esc(national.remaining.toLocaleString())}件）</div>
          </div>
        </div>

        <!-- 旅行モード・宿泊予定バー ＆ SNS共有 -->
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;background:rgba(255,255,255,0.95);border:1.5px solid #fde68a;border-radius:14px;padding:9px 10px;">
          <div style="font-size:11px;color:#334155;flex:1;min-width:140px;">
            ${
              g.mode === "travel" && travel?.checkInDate
                ? `<strong style="color:#be185d;">🧳 旅行モード（${esc(phaseLabel)}）</strong><br>${esc(travel.checkInDate)}〜${esc(travel.checkOutDate)}（${esc(travel.stayDays || 1)}日間）`
                : `<strong style="color:#0369a1;">🧳 旅行モード / 🏡 地元モード</strong><br>宿泊予定を登録して冒険プランを作成！`
            }
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <a href="#game" data-open-game-tab="mode" style="padding:7px 11px;border-radius:999px;background:linear-gradient(135deg,#ec4899,#db2777);color:#fff;font-size:11px;font-weight:900;text-decoration:none;white-space:nowrap;">宿泊予定を登録</a>
            <button type="button" data-hunt-share="1" style="padding:7px 10px;border:none;border-radius:999px;background:linear-gradient(135deg,#0284c7,#8b5cf6);color:#fff;font-size:11px;font-weight:900;cursor:pointer;white-space:nowrap;">📤 共有</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderHomeWidget(g) {
  const topPointsRoot = document.getElementById("home-separated-points-root");
  if (topPointsRoot && g) {
    topPointsRoot.innerHTML = renderTwoPointCards(g);
  }
  const dex = mergeDexWithRegisteredStores(g, liveRegisteredStores);
  const topHeroRoot = document.getElementById("nasu-hunt-top-root");
  if (topHeroRoot && g) {
    topHeroRoot.innerHTML = renderAdventureStartHero(g, dex);
    attachImageFallbacks(topHeroRoot);
    bindHeroExtras(topHeroRoot, g, dex);
    topHeroRoot.querySelectorAll("[data-open-game-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTab = btn.getAttribute("data-open-game-tab") || "mode";
        if (cachedGame) renderGameView(cachedGame);
      });
    });
  }
  const root = document.getElementById("member-local-game-home-root");
  if (!root || !g) return;
  const s = g.season || {};
  const rank = g.rank || { badge: "🌱", title: "パネル探検ビギナー" };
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
          <span>🎰 ポイントガチャ</span>
          <span style="font-size:10px;opacity:0.95;">ゲームPで参加</span>
        </a>
      </div>

      ${renderSponsorAdsHtml(g.sponsorAds)}
    </div>
  `;

  attachImageFallbacks(root);
  applySilhouettes(root);
  bindModeEvents(root, "home");
  bindHeroExtras(root, g, dex);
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
    const pRules = g.pointRules || { panelFirst: 300, panelDaily: 100, referralFirst: 50 };
    const referralHistory = Array.isArray(g.referralVisitHistory)
      ? g.referralVisitHistory
      : Array.isArray(g.discoveryDex)
      ? g.discoveryDex
      : [];
    const referralVisited = referralHistory.filter((d) => d.visited || d.unlocked).length;
    bodyHtml = `
      <div class="panel" style="margin-bottom:12px;border:2px solid #fbcfe8;background:linear-gradient(180deg,#fff5f8 0%,#ffffff 100%);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <h3 style="margin:0;font-size:15.5px;color:#9d174d;">🎴 ① キャラクターカード図鑑（設置店：${esc(collected)} / ${esc(total)} 店舗）</h3>
          <span style="font-size:11px;font-weight:900;background:#fce7f3;color:#be185d;padding:3px 9px;border-radius:999px;">初回 ${esc(pRules.panelFirst)}P ／ 2回目以降 1日${esc(pRules.panelDaily)}P（店舗ごと）</span>
        </div>
        <p style="margin:0 0 12px;font-size:12.5px;color:#475569;line-height:1.6;">
          キャラクターパネル設置店にチェックインすると<strong>店舗キャラクターカード</strong>＆手がかりが解放されます（初回${esc(pRules.panelFirst)}P・2回目以降は店舗ごとに1日1回${esc(pRules.panelDaily)}P）。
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
                  <span style="font-size:10px;font-weight:800;background:#e0f2fe;color:#0369a1;padding:2px 7px;border-radius:999px;">${
                    c.isMobileStore || c.storeId === "C005" || c.storeId === "C006" ? "🚐 移動店舗" : `📍 ${esc(c.municipality)}`
                  }</span>
                  <span style="font-size:10px;font-weight:800;background:#fce7f3;color:#be185d;padding:2px 7px;border-radius:999px;">設置店</span>
                </div>
                <strong style="display:block;font-size:14.5px;color:#0f172a;">${esc(c.storeName)}</strong>
                <div style="font-size:12px;font-weight:900;color:#db2777;margin:2px 0 4px;">
                  担当キャラ：${esc(c.characterName)}（店舗専用パネル）
                </div>
                ${(() => {
                  const lo = c.loyalty || { badge: "🔒", label: "未訪問", metCount: c.metCount || 0, nextTarget: 5, remaining: 5, progressPercent: 0, perkText: "5回通うと常連ブロンズ解放！" };
                  const tierColor = lo.tier === "gold" ? "#b45309" : lo.tier === "silver" ? "#475569" : lo.tier === "bronze" ? "#9a3412" : "#64748b";
                  const tierBg = lo.tier === "gold" ? "#fef3c7" : lo.tier === "silver" ? "#f1f5f9" : lo.tier === "bronze" ? "#ffedd5" : "#f8fafc";
                  return `<div style="margin:3px 0 6px;padding:6px 8px;border-radius:9px;background:${tierBg};border:1px solid #e2e8f0;">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;font-size:10.5px;font-weight:900;color:${tierColor};">
                      <span>${esc(lo.badge)} 常連ランク：${esc(lo.label)}</span>
                      <span>${lo.nextTarget ? `あと${esc(lo.remaining)}回` : "殿堂入り"}</span>
                    </div>
                    <div style="height:5px;background:#e2e8f0;border-radius:999px;overflow:hidden;margin:3px 0;">
                      <div style="width:${esc(lo.progressPercent || 0)}%;height:100%;background:linear-gradient(90deg,#f59e0b,#ec4899);"></div>
                    </div>
                    <div style="font-size:9.5px;color:#475569;">${esc(lo.perkText)}</div>
                  </div>`;
                })()}
                ${getHolidayBadgeHtml(c.storeId)}
                <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                  ${
                    c.checkedInToday
                      ? `<span style="font-size:11.5px;font-weight:900;color:#15803d;background:#dcfce7;padding:5px 10px;border-radius:999px;">✅ 本日チェックイン済（明日また${esc(pRules.panelDaily)}P）</span>`
                      : `<button type="button" data-panel-encounter="${esc(c.storeId)}" data-store-name="${esc(c.storeName)}" data-store-muni="${esc(c.municipality)}" data-char-name="${esc(c.characterName)}" style="padding:7px 12px;font-size:11.5px;font-weight:900;border:none;border-radius:999px;background:linear-gradient(135deg,#ec4899,#db2777);color:#fff;cursor:pointer;">📍 パネルでチェックイン（${esc(c.unlocked ? pRules.panelDaily : pRules.panelFirst)}ゲームP）</button>`
                  }
                  <a href="${esc(c.storePageUrl || "#map")}" style="font-size:11.5px;font-weight:800;color:#0284c7;text-decoration:none;padding:5px 8px;">店舗・グッズを見る →</a>
                </div>
              </div>
            </article>`
            )
            .join("")}
        </div>
      </div>

      <!-- ② 紹介店訪問履歴（紹介店：初回QR訪問50P・2回目以降付与なし・店舗別訪問履歴＆謎解き手がかり） -->
      <div class="panel" style="margin-bottom:12px;border:2px solid #38bdf8;background:linear-gradient(180deg,#f0f9ff 0%,#ffffff 100%);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <h3 style="margin:0;font-size:15.5px;color:#0369a1;">📍 ② 紹介店訪問履歴（紹介店：${esc(referralVisited)} / ${esc(referralHistory.length)} 店舗）</h3>
          <span style="font-size:11px;font-weight:900;background:#e0f2fe;color:#0369a1;padding:3px 9px;border-radius:999px;">初回QR訪問 ${esc(pRules.referralFirst)}P（初回のみ）</span>
        </div>
        <p style="margin:0 0 12px;font-size:12px;color:#475569;line-height:1.6;">
          紹介店にはキャラクターやカードはありません。店頭QRコードでチェックインすると、<strong>初回50ゲームポイントと店舗独自の謎解き手がかり</strong>を獲得でき、訪問履歴に記録されます（2回目以降のポイント付与はありません）。
        </p>
        <div style="display:grid;gap:8px;">
          ${referralHistory
            .map(
              (d) => `
            <article style="padding:11px 12px;border-radius:14px;border:1.5px solid ${
              d.visited || d.unlocked ? "#0ea5e9" : "#e2e8f0"
            };background:${d.visited || d.unlocked ? "#ffffff" : "#f8fafc"};">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
                <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
                  <span style="font-size:10px;font-weight:900;background:#e0f2fe;color:#0369a1;padding:2px 7px;border-radius:999px;">📍 ${esc(d.municipality)}</span>
                  <span style="font-size:10px;font-weight:900;background:#f1f5f9;color:#475569;padding:2px 7px;border-radius:999px;">紹介店・${esc(d.category)}</span>
                </div>
                <span style="font-size:10.5px;font-weight:900;color:${d.visited || d.unlocked ? "#0284c7" : "#64748b"};">${d.visited || d.unlocked ? "✅ 訪問済み（初回50P獲得済）" : "🔒 未訪問"}</span>
              </div>
              <strong style="display:block;font-size:14px;color:#0f172a;margin-bottom:4px;">${esc(d.storeName)}</strong>
              ${d.firstVisitedDay ? `<div style="font-size:11px;color:#64748b;margin-bottom:4px;">初回訪問日：${esc(d.firstVisitedDay)}</div>` : ""}
              ${getHolidayBadgeHtml(d.storeId)}
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                ${
                  d.visited || d.unlocked
                    ? `<span style="font-size:11.5px;font-weight:900;color:#0369a1;background:#e0f2fe;padding:5px 10px;border-radius:999px;">📜 訪問記録済・手がかり解放済</span>`
                    : `<button type="button" data-referral-visit="${esc(d.storeId)}" data-store-name="${esc(d.storeName)}" data-store-muni="${esc(d.municipality)}" style="padding:7px 12px;font-size:11.5px;font-weight:900;border:none;border-radius:999px;background:linear-gradient(135deg,#0284c7,#0ea5e9);color:#fff;cursor:pointer;">📲 紹介店QRチェックイン（初回${esc(pRules.referralFirst)}P）</button>`
                }
                <a href="${esc(d.storePageUrl || "#map")}" style="font-size:11.5px;font-weight:800;color:#0284c7;text-decoration:none;padding:5px 8px;">店舗ページを見る →</a>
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
          <h3 style="margin:0;font-size:15.5px;color:#9d174d;">🎰 ゲームポイントガチャ（ゲームポイント専用）</h3>
          <span style="font-size:12px;font-weight:900;background:#fce7f3;color:#be185d;padding:3px 10px;border-radius:999px;">1回 ${esc(g.gachaCost || 200)}ゲームP</span>
        </div>
        <p style="margin:0 0 8px;font-size:12.5px;color:#334155;line-height:1.6;">
          パネルチェックイン・QR・ミッションで貯めた<strong>ゲームポイントのみ</strong>で参加できます（現在のゲームP残高：<strong>${esc(gameBal.toLocaleString())}P</strong>）。<br>
          ※購入ポイントはガチャに使用できません。<br>
          ※無料会員（0円）・有料会員（480円）・プレミアム会員（980円）の<strong>すべての会員で参加条件・当選確率は完全に同一</strong>です。<br>
          ※ゲームに参加できる店舗は参加登録済みの設置店・紹介店のみです（外部協賛企業・団体は対象外）。今後の景品構成は別途決定予定です。
        </p>
        <button id="game-gacha-spin-btn" type="button" style="width:100%;padding:12px;border:none;border-radius:12px;background:linear-gradient(135deg,#ec4899,#db2777);color:#fff;font-size:14.5px;font-weight:900;cursor:pointer;box-shadow:0 4px 12px rgba(219,39,119,0.25);">
          🎰 ${esc(g.gachaCost || 200)}ゲームP でガチャを回す！
        </button>
      </div>

      ${
        cachedPrizeCatalog?.enabled
          ? `<!-- 新景品マスター公開一覧（ENABLE_PRIZE_MASTER=true時のみ表示・S4%/A12%/B28%/C56%） -->
             <div class="panel" style="margin-bottom:12px;border:2px solid #0284c7;background:linear-gradient(180deg,#f0f9ff 0%,#ffffff 100%);">
               <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                 <h3 style="margin:0;font-size:14.5px;color:#0369a1;">🎁 抽選対象の景品一覧（S 4%・A 12%・B 28%・C 56%）</h3>
                 <span style="font-size:10px;font-weight:900;background:#e0f2fe;color:#0369a1;padding:2px 8px;border-radius:999px;">設置店・運営デジタル限定</span>
               </div>
               ${
                 (cachedPrizeCatalog.prizes || []).length
                   ? `<div style="display:grid;gap:8px;">${cachedPrizeCatalog.prizes
                       .map((p) => {
                         const refPrice = Number(p.referencePriceYen) || 0;
                         const refBadge =
                           p.referencePriceLabel || (refPrice > 0 ? `通常 ${refPrice.toLocaleString("ja-JP")}円相当` : "");
                         return `
                       <div style="padding:10px;border-radius:12px;background:#ffffff;border:1.5px solid #bae6fd;font-size:12px;display:flex;gap:10px;align-items:flex-start;">
                         ${
                           p.imageUrl
                             ? `<img src="${esc(p.imageUrl)}" alt="${esc(p.prizeName)}" style="width:68px;height:68px;object-fit:cover;border-radius:10px;border:1px solid #e0f2fe;flex-shrink:0;background:#f8fafc;">`
                             : ""
                         }
                         <div style="flex:1;min-width:0;">
                           <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                             <strong>【${esc(p.rankLabel || `${p.rank}賞`)}】${esc(p.prizeName)}</strong>
                             <span style="font-size:10px;font-weight:900;background:#ecfdf5;color:#065f46;padding:2px 7px;border-radius:999px;">${esc(p.stockBadge)}</span>
                           </div>
                           ${
                             refBadge
                               ? `<div style="margin-top:4px;"><span style="display:inline-block;font-size:11px;font-weight:900;background:#fef3c7;color:#92400e;border:1px solid #fcd34d;padding:2px 8px;border-radius:999px;">💰 ${esc(refBadge)}</span></div>`
                               : ""
                           }
                           ${p.description ? `<div style="font-size:11.5px;color:#334155;margin-top:4px;line-height:1.45;">${esc(p.description)}</div>` : ""}
                           <div style="font-size:11px;color:#475569;margin-top:4px;">
                             提供元：${esc(p.providerName)}${
                               p.storePageUrl
                                 ? ` <a href="${esc(p.storePageUrl)}" style="color:#0284c7;font-weight:800;text-decoration:underline;margin-left:4px;">お店を見る →</a>`
                                 : ""
                             } ／ 受取：${esc(p.receiveLocation)} ／ 期限：${esc(p.expiresAt)}
                           </div>
                           ${p.conditions ? `<div style="font-size:10.5px;color:#64748b;margin-top:2px;">条件：${esc(p.conditions)}</div>` : ""}
                         </div>
                       </div>`;
                       })
                       .join("")}</div>`
                   : `<p style="margin:0;font-size:12px;color:#64748b;">現在公開中の新景品はありません。</p>`
               }
             </div>

             <!-- 当選チケット・店舗スタッフ立会い受取（ENABLE_PRIZE_MASTER=true時のみ表示） -->
             <div class="panel" style="margin-bottom:12px;border:2px solid #10b981;background:linear-gradient(180deg,#ecfdf5 0%,#ffffff 100%);">
               <h3 style="margin:0 0 8px;font-size:14.5px;color:#065f46;">🎟️ あなたの景品当選チケット（店舗スタッフ立会い受取）</h3>
               ${
                 (cachedPrizeTickets?.tickets || []).length
                   ? `<div style="display:grid;gap:8px;">${cachedPrizeTickets.tickets
                       .map((t) => {
                         const effStatus = t.effectiveStatus || t.status;
                         const refPrice = Number(t.referencePriceYen) || 0;
                         return `
                       <div style="padding:10px 11px;border-radius:10px;background:#ffffff;border:1.5px solid ${
                         effStatus === "unredeemed" ? "#10b981" : "#cbd5e1"
                       };font-size:12px;">
                         <div style="display:flex;gap:10px;align-items:flex-start;">
                           ${
                             t.imageUrl
                               ? `<img src="${esc(t.imageUrl)}" alt="${esc(t.prizeName)}" style="width:58px;height:58px;object-fit:cover;border-radius:8px;border:1px solid #d1fae5;flex-shrink:0;background:#f8fafc;">`
                               : ""
                           }
                           <div style="flex:1;min-width:0;">
                             <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                               <strong>【${esc(t.rankLabel || `${t.rank}賞`)}】${esc(t.prizeName)}</strong>
                               <span style="font-weight:900;color:#be185d;">${esc(t.claimCode)}</span>
                             </div>
                             ${
                               refPrice > 0
                                 ? `<div style="margin-top:3px;"><span style="display:inline-block;font-size:10.5px;font-weight:900;background:#fef3c7;color:#92400e;border:1px solid #fcd34d;padding:1px 7px;border-radius:999px;">💰 通常 ${refPrice.toLocaleString("ja-JP")}円相当</span></div>`
                                 : ""
                             }
                             <div style="font-size:11px;color:#475569;margin-top:3px;">
                               提供元：${esc(t.providerName)}${
                                 t.storePageUrl
                                   ? ` <a href="${esc(t.storePageUrl)}" style="color:#0284c7;font-weight:800;text-decoration:underline;margin-left:4px;">お店を見る →</a>`
                                   : ""
                               } ／ 期限：${esc(t.expiresAt)}
                             </div>
                           </div>
                         </div>
                         ${
                           t.replacementNotice
                             ? `<div style="margin-top:5px;padding:6px 8px;border-radius:8px;background:#fffbeb;border:1px solid #f59e0b;font-size:11px;color:#92400e;">
                                 <strong>📢 運営承認による景品変更通知：</strong>${esc(t.replacementNotice.message)}（承認者：${esc(t.replacementNotice.approvedBy)}）
                               </div>`
                             : ""
                         }
                         ${
                           effStatus === "delivered"
                             ? `<div style="margin-top:6px;font-size:11.5px;font-weight:900;color:#0369a1;">✨ デジタル景品 付与済み</div>`
                             : effStatus === "redeemed"
                             ? `<div style="margin-top:6px;font-size:11.5px;font-weight:900;color:#15803d;">✅ 受取完了（担当：${esc(t.redeemedByStaff || "店舗スタッフ")}）</div>`
                             : effStatus === "expired"
                             ? `<div style="margin-top:6px;font-size:11.5px;font-weight:900;color:#64748b;">⏰ 受取期限切れ</div>`
                             : `<form data-prize-redeem-form="${esc(t.ticketId)}" data-prize-id="${esc(t.prizeId)}" style="margin-top:8px;padding-top:8px;border-top:1px dashed #a7f3d0;display:grid;gap:6px;">
                                 <div style="font-size:11px;font-weight:800;color:#065f46;">店舗スタッフ立会いのもと確認して受取完了を押してください（会員のみでは完了できません）</div>
                                 <label style="display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:800;">
                                   <input name="staffConfirmed" type="checkbox" required> 店舗スタッフ立会い・本人確認済み
                                 </label>
                                 <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                                   <input name="staffName" type="text" required maxlength="40" placeholder="店舗担当者名" style="padding:7px;border-radius:8px;border:1px solid #10b981;font-size:12px;">
                                   <input name="storeConfirmCode" type="password" inputmode="numeric" required maxlength="8" placeholder="店舗確認コード" style="padding:7px;border-radius:8px;border:1px solid #10b981;font-size:12px;">
                                 </div>
                                 <button type="submit" style="padding:8px;border:none;border-radius:999px;background:#059669;color:#fff;font-size:12px;font-weight:900;cursor:pointer;">✅ スタッフ立会いで受取完了にする</button>
                               </form>`
                         }
                       </div>`;
                       })
                       .join("")}</div>`
                   : `<p style="margin:0;font-size:12px;color:#64748b;">まだ新景品マスターの当選チケットはありません。</p>`
               }
             </div>`
          : ""
      }

      <div class="panel" style="margin-bottom:12px;">
        <h3 style="margin:0 0 8px;font-size:14.5px;">🎫 ガチャ当選履歴</h3>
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
                  <div style="font-size:11px;color:#64748b;margin-top:2px;">提供元：${esc(h.sponsorName || "運営事務局")}</div>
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
  } else if (activeTab === "adventure3") {
    const adv = cachedAdventure;
    const allRegisteredList = [
      ...(g.characterDex || []).map((c) => ({ storeId: c.storeId, storeName: c.storeName, storeType: "panel", municipality: c.municipality, unlocked: Boolean(c.unlocked) })),
      ...(g.referralVisitHistory || g.discoveryDex || []).map((r) => ({ storeId: r.storeId, storeName: r.storeName, storeType: "referral", municipality: r.municipality, unlocked: Boolean(r.visited || r.unlocked) })),
    ];
    const visitedIdSet = new Set(allRegisteredList.filter((x) => x.unlocked).map((x) => x.storeId));
    if (!adv) {
      bodyHtml = `
        <div class="panel" style="border:2px solid #0284c7;background:#f0f9ff;">
          <h3 style="margin:0 0 6px;font-size:15.5px;color:#0369a1;">🏆 3階層冒険・紹介縁（個人・地域・全国）</h3>
          <p style="margin:0 0 10px;font-size:12.5px;color:#334155;line-height:1.6;">${esc(
            cachedAdventureError || "3階層冒険データを読み込んでいます。LINEでログインしてご利用ください。"
          )}</p>
          <button type="button" id="adv3-reload-btn" style="padding:8px 14px;border:none;border-radius:999px;background:#0284c7;color:#fff;font-size:12px;font-weight:900;cursor:pointer;">🔄 再読み込みする</button>
        </div>
      `;
    } else {
      const ind = adv.tiers?.individual || { solvedCount: 0, totalCount: 0, mysteries: [], treasures: [], hiddenClues: [] };
      const reg = adv.tiers?.regional || { slots: {}, mySubmittedSlots: [] };
      const nat = adv.tiers?.national || { requiredRegionKeys: [], unlockedRegionKeys: [], remainingKeys: [] };
      const refs = adv.referrals || { completedReferrals: [], storeRelays: [] };
      const preview = adv.travelPreview || {};
      const isBefore = Boolean(adv.isTravelBefore);

      bodyHtml = `
        <!-- 対象地域・モード確認バナー -->
        <div class="panel" style="margin-bottom:12px;border:2px solid #0284c7;background:linear-gradient(135deg,#f0f9ff 0%,#ffffff 100%);">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
            <strong style="font-size:14.5px;color:#0f172a;">📍 表示中の地域：${esc(adv.regionName)}</strong>
            <span style="font-size:11px;font-weight:900;background:${adv.mode === "travel" ? "#fce7f3" : "#e0f2fe"};color:${
        adv.mode === "travel" ? "#be185d" : "#0369a1"
      };padding:3px 9px;border-radius:999px;">${adv.mode === "travel" ? (isBefore ? "🧳 旅行モード（到着前・予習期間）" : "🧳 旅行モード") : "🏡 地元モード"}</span>
          </div>
          <p style="margin:0;font-size:11.5px;color:#475569;line-height:1.55;">
            個人の宝・地域の宝・全国の伝説の宝はそれぞれ独立管理されています。地域を切り替える場合は「⚙️ 参加モード」タブから変更してください（会員ID・2種類のポイント・訪問履歴は全地域共通です）。
          </p>
        </div>

        ${
          isBefore
            ? `<!-- 旅行前の専用制御パネル（プロローグ・物語・ルート予習のみ可／現地訪問までポイント＆現地限定手がかり禁止） -->
               <div class="panel" style="margin-bottom:12px;border:2px solid #ec4899;background:linear-gradient(180deg,#fdf2f8 0%,#ffffff 100%);">
                 <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                   <h3 style="margin:0;font-size:15px;color:#be185d;">📖 ${esc(preview.prologueTitle || "旅行前プロローグ・ルート予習")}</h3>
                   <span style="font-size:10.5px;font-weight:900;background:#fee2e2;color:#b91c1c;padding:2px 8px;border-radius:999px;">現地到着前（予習のみ）</span>
                 </div>
                 <p style="margin:0 0 8px;font-size:12px;color:#334155;line-height:1.6;">${esc(preview.prologueText || "")}</p>
                 <div style="background:#ffffff;border:1.5px solid #fbcfe8;border-radius:10px;padding:9px 10px;font-size:12px;color:#1e293b;margin-bottom:8px;">
                   ${esc(preview.storyIntro || "")}
                 </div>
                 <div style="background:#fffbeb;border:1.5px solid #f59e0b;border-radius:10px;padding:9px 10px;font-size:11.5px;color:#92400e;margin-bottom:8px;line-height:1.55;">
                   <strong>⚠️ 旅行前のルール：</strong>${esc(
                     preview.onSiteRewardsNote || "現地店舗での訪問確認が完了するまで、ポイント取得・現地限定手がかり取得・謎解放・ミッション完了はできません。"
                   )}
                 </div>
                 <div style="display:grid;gap:6px;font-size:11.5px;">
                   <div style="background:#f8fafc;border-radius:8px;padding:8px;">
                     <strong style="color:#be185d;">🏨 予習おすすめ設置店：</strong>
                     ${(preview.suggestedRoute?.panelCandidates || []).map((p) => esc(p.storeName)).join(" ／ ") || "参加登録設置店"}
                   </div>
                   <div style="background:#f8fafc;border-radius:8px;padding:8px;">
                     <strong style="color:#0369a1;">☕ 予習おすすめ紹介店：</strong>
                     ${(preview.suggestedRoute?.referralCandidates || []).map((r) => esc(r.storeName)).join(" ／ ") || "参加登録紹介店"}
                   </div>
                 </div>
               </div>`
            : ""
        }

        <!-- 第1階層：個人の宝 -->
        <div class="panel" style="margin-bottom:12px;border:2px solid #f472b6;background:linear-gradient(180deg,#fff5f8 0%,#ffffff 100%);">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
            <h3 style="margin:0;font-size:15.5px;color:#9d174d;">🗝️ 第1階層：個人の宝（${esc(adv.regionName)}：${esc(ind.solvedCount)} / ${esc(ind.totalCount)}）</h3>
            <span style="font-size:10.5px;font-weight:900;background:#fce7f3;color:#be185d;padding:3px 8px;border-radius:999px;">個人謎・店舗間謎</span>
          </div>
          <p style="margin:0 0 10px;font-size:12px;color:#475569;line-height:1.55;">
            1人で挑戦できる謎と、設置店・紹介店をつなぐ店舗間謎です。定休日や休業の店舗がある場合でも、参加登録済みの代替店舗で進行を継続できます。
          </p>
          <div style="display:grid;gap:9px;">
            ${(ind.mysteries || []).length
              ? (ind.mysteries || [])
                  .map(
                    (m) => `
                  <div style="padding:11px;border-radius:12px;border:1.5px solid ${
                    m.solved ? "#86efac" : m.unlocked ? "#f472b6" : "#cbd5e1"
                  };background:${m.solved ? "#f0fdf4" : "#ffffff"};">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
                      <strong style="font-size:13.5px;color:#0f172a;">${m.solved ? "✅" : m.unlocked ? "🔓" : "🔒"} ${esc(m.title)}</strong>
                      <span style="font-size:10.5px;font-weight:900;background:#f1f5f9;color:#334155;padding:2px 7px;border-radius:999px;">${
                        m.tier === "individual_cross_store" ? "店舗間謎" : "個人謎"
                      }</span>
                    </div>
                    <p style="margin:0 0 6px;font-size:11.5px;color:#475569;line-height:1.5;">${esc(m.description)}</p>
                    <div style="display:grid;gap:5px;margin-bottom:8px;">
                      ${(m.groups || [])
                        .map(
                          (grp) => `
                        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:7px 9px;font-size:11px;">
                          <div style="font-weight:900;color:${grp.satisfied ? "#15803d" : "#0f172a"};">
                            ${grp.satisfied ? "✅ 条件達成" : "📍 訪問条件"}：${esc(grp.label)}（${esc(grp.visitedCount)} / ${esc(grp.minVisits)}）
                          </div>
                          ${
                            !grp.satisfied && (grp.alternativeStores || []).length
                              ? `<div style="margin-top:3px;color:#0369a1;line-height:1.45;">
                                  <strong>🔄 代替ルート（営業中・参加登録店舗のみ）：</strong>
                                  ${grp.alternativeStores.map((st) => `${esc(st.storeName)}（${st.storeType === "panel" ? "設置店" : "紹介店"}）`).join(" ／ ")}
                                  ${grp.excludedUnavailableCount > 0 ? ` ※本日休業等 ${esc(grp.excludedUnavailableCount)}店舗を自動除外済` : ""}
                                </div>`
                              : ""
                          }
                        </div>`
                        )
                        .join("")}
                    </div>
                    <div style="background:#fdf2f8;border-radius:8px;padding:8px 10px;font-size:12px;color:#1e293b;margin-bottom:8px;">
                      <strong>Q：</strong>${esc(m.question)}
                    </div>
                    ${
                      m.source === "published_puzzle" && m.unlocked && !isBefore
                        ? (() => {
                            const unlockedHints = (m.hints || []).filter((h) => h && h.unlocked && h.text);
                            const totalHints = Number(m.totalHints) || (m.hints || []).length;
                            const unlockedStep = Number(m.unlockedHintStep) || unlockedHints.length;
                            return `
                              <div style="margin-bottom:8px;">
                                ${
                                  unlockedHints.length
                                    ? `<div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:7px 9px;font-size:11.5px;color:#78350f;margin-bottom:6px;">
                                        ${unlockedHints.map((h) => `<div><strong>💡 ヒント${esc(h.step)}：</strong>${esc(h.text)}</div>`).join("")}
                                      </div>`
                                    : ""
                                }
                                ${
                                  !m.solved && unlockedStep < totalHints
                                    ? `<button type="button" data-adv3-unlock-hint="${esc(m.puzzleId || m.mysteryId)}" data-region-id="${esc(
                                        m.regionId
                                      )}" style="padding:5px 10px;border:1.5px solid #f59e0b;border-radius:999px;background:#fffbeb;color:#92400e;font-size:11px;font-weight:900;cursor:pointer;">💡 ヒントを1段階見る（${esc(
                                        unlockedStep
                                      )} / ${esc(totalHints)}）</button>`
                                    : ""
                                }
                              </div>`;
                          })()
                        : ""
                    }
                    ${
                      m.solved
                        ? `<div style="font-size:12px;font-weight:900;color:#15803d;">🏆 獲得済み：${esc(m.rewardTitle)}</div>`
                        : m.unlocked && !isBefore
                        ? `<form data-adv3-solve-form="1" data-tier="${esc(m.tier)}" data-mystery-id="${esc(m.mysteryId)}" data-region-id="${esc(m.regionId)}" style="display:flex;gap:6px;flex-wrap:wrap;">
                            <input name="answer" type="text" required maxlength="40" placeholder="答えを入力" style="flex:1;min-width:140px;padding:8px 10px;border-radius:8px;border:1.5px solid #f472b6;font-size:13px;">
                            <button type="submit" style="padding:8px 14px;border:none;border-radius:8px;background:#db2777;color:#fff;font-size:12px;font-weight:900;cursor:pointer;">解答する</button>
                          </form>`
                        : `<div style="font-size:11px;font-weight:800;color:#64748b;">${
                            isBefore ? "🔒 現地到着・店舗訪問後に解答できます" : "🔒 対象店舗（または代替店舗）を訪問すると解答できます"
                          }</div>`
                    }
                  </div>`
                  )
                  .join("")
              : `<p style="margin:0;font-size:12px;color:#64748b;">この地域の個人謎は準備中です（那須塩原市・大田原市で挑戦できます）。</p>`}
          </div>
          ${
            (ind.hiddenClues || []).length
              ? `<div style="margin-top:10px;padding:9px 10px;border-radius:10px;background:#fefce8;border:1.5px solid #facc15;">
                  <strong style="display:block;font-size:12px;color:#854d0e;margin-bottom:4px;">✨ 紹介縁で解放された隠し手がかり（${esc(ind.hiddenClues.length)}件）</strong>
                  ${ind.hiddenClues
                    .map((cl) => `<div style="font-size:11.5px;color:#334155;margin-top:3px;">・<strong>${esc(cl.title)}</strong>：${esc(cl.text)}</div>`)
                    .join("")}
                </div>`
              : ""
          }
        </div>

        <!-- 第2階層：地域の宝（全員協力） -->
        <div class="panel" style="margin-bottom:12px;border:2px solid #0ea5e9;background:linear-gradient(180deg,#f0f9ff 0%,#ffffff 100%);">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
            <h3 style="margin:0;font-size:15.5px;color:#0369a1;">🌍 第2階層：地域の宝（${esc(reg.regionName || adv.regionName)}・全員協力）</h3>
            <span style="font-size:10.5px;font-weight:900;background:#e0f2fe;color:#0369a1;padding:3px 8px;border-radius:999px;">${
              reg.myClaimed ? "✅ 地域の宝 獲得済" : reg.regionalMysteryUnlocked ? "🔓 地域の謎 解放中" : "🤝 みんなで協力中"
            }</span>
          </div>
          <p style="margin:0 0 8px;font-size:12px;color:#334155;line-height:1.55;">
            <strong>${esc(reg.title || "地域共同ミッション")}</strong><br>
            1人だけでは達成できません。地元会員・旅行会員が訪問手がかりを提出し、全枠が揃うと地域の謎が解放されます。
          </p>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:10px;text-align:center;">
            <div style="background:#ffffff;border:1px solid #bae6fd;border-radius:10px;padding:7px 4px;">
              <div style="font-size:10px;color:#64748b;font-weight:800;">🏡 地元協力</div>
              <strong style="font-size:15px;color:#0284c7;">${esc(reg.localContributions || 0)}</strong>
            </div>
            <div style="background:#ffffff;border:1px solid #fbcfe8;border-radius:10px;padding:7px 4px;">
              <div style="font-size:10px;color:#64748b;font-weight:800;">🧳 旅行協力</div>
              <strong style="font-size:15px;color:#db2777;">${esc(reg.travelContributions || 0)}</strong>
            </div>
            <div style="background:#ffffff;border:1px solid #a7f3d0;border-radius:10px;padding:7px 4px;">
              <div style="font-size:10px;color:#64748b;font-weight:800;">👥 協力人数</div>
              <strong style="font-size:15px;color:#059669;">${esc(reg.contributorCount || 0)}人</strong>
            </div>
          </div>
          <div style="display:grid;gap:7px;margin-bottom:10px;">
            ${Object.values(reg.slots || {})
              .map((sl) => {
                const slotKey = `${adv.seasonId}:${sl.slotId}`;
                const submitted = (reg.mySubmittedSlots || []).includes(slotKey);
                return `
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:9px 10px;border-radius:10px;background:#ffffff;border:1.5px solid ${
                    sl.unlocked ? "#86efac" : "#bae6fd"
                  };">
                    <div>
                      <strong style="font-size:12.5px;color:#0f172a;">${sl.unlocked ? "✅" : "🧩"} ${esc(sl.label)}</strong>
                      <div style="font-size:11px;color:#475569;">地域全体の提出数：<strong>${esc(sl.count)} / ${esc(sl.targetCount)}人</strong></div>
                    </div>
                    ${
                      submitted
                        ? `<span style="font-size:11px;font-weight:900;color:#15803d;background:#dcfce7;padding:4px 9px;border-radius:999px;">✅ 提出済み</span>`
                        : isBefore
                        ? `<span style="font-size:10.5px;font-weight:800;color:#64748b;">🔒 現地訪問後に提出可</span>`
                        : `<button type="button" data-adv3-contribute-slot="${esc(sl.slotId)}" data-region-id="${esc(reg.regionId || adv.regionId)}" style="padding:7px 11px;border:none;border-radius:999px;background:#0284c7;color:#fff;font-size:11.5px;font-weight:900;cursor:pointer;">手がかりを提出する</button>`
                    }
                  </div>`;
              })
              .join("")}
          </div>
          <div style="background:#ffffff;border:1.5px solid #bae6fd;border-radius:10px;padding:9px 10px;">
            <div style="font-size:12px;color:#1e293b;margin-bottom:6px;"><strong>地域の謎：</strong>${esc(reg.question || "")}</div>
            ${
              reg.myClaimed
                ? `<div style="font-size:12px;font-weight:900;color:#15803d;">👑 地域の宝 獲得済み！（全国キー「${esc(reg.regionKeyCode)}」へ反映）</div>`
                : reg.regionalMysteryUnlocked && !isBefore
                ? `<form data-adv3-solve-form="1" data-tier="regional" data-region-id="${esc(reg.regionId || adv.regionId)}" style="display:flex;gap:6px;flex-wrap:wrap;">
                    <input name="answer" type="text" required maxlength="40" placeholder="地域の謎の答えを入力" style="flex:1;min-width:140px;padding:8px 10px;border-radius:8px;border:1.5px solid #0284c7;font-size:13px;">
                    <button type="submit" style="padding:8px 14px;border:none;border-radius:8px;background:#0284c7;color:#fff;font-size:12px;font-weight:900;cursor:pointer;">地域の謎に挑む</button>
                  </form>`
                : `<div style="font-size:11px;color:#64748b;font-weight:800;">🔒 地域全体の全スロットが目標人数に達すると解放されます（1人では達成できません）。</div>`
            }
          </div>
        </div>

        <!-- 第3階層：全国の伝説の宝（複数地域協力） -->
        <div class="panel" style="margin-bottom:12px;border:2px solid #7c3aed;background:linear-gradient(180deg,#f5f3ff 0%,#ffffff 100%);">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
            <h3 style="margin:0;font-size:15.5px;color:#5b21b6;">👑 第3階層：全国の伝説の宝（複数地域協力）</h3>
            <span style="font-size:10.5px;font-weight:900;background:#ede9fe;color:#6d28d9;padding:3px 8px;border-radius:999px;">${
              nat.myClaimed ? "🏆 伝説達成" : nat.finalMysteryUnlocked ? "🔓 最終謎 解放中" : "🔒 複数地域の協力待ち"
            }</span>
          </div>
          <p style="margin:0 0 8px;font-size:12px;color:#334155;line-height:1.55;">
            <strong>${esc(nat.title || "全国の伝説の宝")}</strong><br>
            1人や1地域だけでは到達できません。複数地域の仲間がそれぞれの「地域の宝」を達成して地域キーが揃うと、全国最終謎が解放されます。
          </p>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">
            ${(nat.requiredRegionKeys || [])
              .map((rk) => {
                const ok = (nat.unlockedRegionKeys || []).includes(rk);
                return `<span style="font-size:11px;font-weight:900;padding:4px 9px;border-radius:999px;background:${
                  ok ? "#dcfce7" : "#f1f5f9"
                };color:${ok ? "#15803d" : "#64748b"};border:1px solid ${ok ? "#86efac" : "#cbd5e1"};">${ok ? "✅" : "🔒"} ${esc(rk)}</span>`;
              })
              .join("")}
          </div>
          <div style="background:#ffffff;border:1.5px solid #ddd6fe;border-radius:10px;padding:9px 10px;">
            <div style="font-size:12px;color:#1e293b;margin-bottom:6px;"><strong>全国最終謎：</strong>${esc(nat.question || "")}</div>
            ${
              nat.myClaimed
                ? `<div style="font-size:12px;font-weight:900;color:#6d28d9;">✨ 全国の伝説の宝 達成済み！（全国達成者：${esc(nat.totalNationalAchievers || 0)}人）</div>`
                : nat.finalMysteryUnlocked
                ? `<form data-adv3-solve-form="1" data-tier="national" data-region-id="${esc(adv.regionId)}" style="display:flex;gap:6px;flex-wrap:wrap;">
                    <input name="answer" type="text" required maxlength="40" placeholder="全国最終謎の答えを入力" style="flex:1;min-width:140px;padding:8px 10px;border-radius:8px;border:1.5px solid #7c3aed;font-size:13px;">
                    <button type="submit" style="padding:8px 14px;border:none;border-radius:8px;background:#7c3aed;color:#fff;font-size:12px;font-weight:900;cursor:pointer;">最終謎に挑む</button>
                  </form>`
                : `<div style="font-size:11px;color:#64748b;font-weight:800;">🔒 未解放理由：残り必要な地域キー（${esc(
                    (nat.remainingKeys || []).join(" / ") || "他地域の地域の宝"
                  )}）が揃っていません。</div>`
            }
          </div>
        </div>

        <!-- 人から人への紹介縁（ゲームP・購入P付与なし／隠し手がかり＋地域貢献スコア） -->
        <div class="panel" style="margin-bottom:12px;border:2px solid #10b981;background:linear-gradient(180deg,#ecfdf5 0%,#ffffff 100%);">
          <h3 style="margin:0 0 6px;font-size:15px;color:#065f46;">🤝 人から人への紹介縁（ポイント付与なし）</h3>
          <p style="margin:0 0 8px;font-size:11.5px;color:#334155;line-height:1.55;">
            紹介コードを登録しただけでは成立しません。<strong>紹介された会員が初めて参加登録店舗へチェックインした時点</strong>で紹介縁が成立し、<strong>隠し手がかり解放と地域貢献スコア（別枠）</strong>に反映されます。※ゲームポイント・購入ポイントは一切付与されません。
          </p>
          <div style="background:#ffffff;border:1px solid #a7f3d0;border-radius:10px;padding:9px 10px;margin-bottom:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
              <div>
                <div style="font-size:10.5px;color:#64748b;font-weight:800;">あなたの紹介コード</div>
                <strong id="adv3-my-code" style="font-size:16px;color:#059669;letter-spacing:0.06em;">${esc(cachedMyInviteCode || refs.myInviteCode || "未発行")}</strong>
              </div>
              <div style="display:flex;gap:6px;">
                <button type="button" id="adv3-issue-code-btn" style="padding:6px 10px;border:none;border-radius:8px;background:#059669;color:#fff;font-size:11px;font-weight:900;cursor:pointer;">コード発行・更新</button>
                <button type="button" id="adv3-copy-code-btn" style="padding:6px 10px;border:1.5px solid #059669;border-radius:8px;background:#fff;color:#059669;font-size:11px;font-weight:900;cursor:pointer;">コピー</button>
              </div>
            </div>
            <div style="font-size:11px;color:#065f46;font-weight:800;margin-top:6px;">成立済みの紹介縁：${esc(refs.completedCount || 0)}件</div>
          </div>
          ${
            refs.invitedByCode
              ? `<div style="font-size:12px;font-weight:800;color:#065f46;background:#dcfce7;padding:8px 10px;border-radius:8px;">✅ 登録済みの紹介元コード：${esc(refs.invitedByCode)}（初回実店舗チェックインで成立）</div>`
              : `<form id="adv3-referral-bind-form" style="display:flex;gap:6px;flex-wrap:wrap;">
                  <input id="adv3-referral-code-input" type="text" required maxlength="16" placeholder="紹介コード（例：NASU-XXXXXX）" style="flex:1;min-width:150px;padding:8px 10px;border-radius:8px;border:1.5px solid #10b981;font-size:13px;">
                  <button type="submit" style="padding:8px 14px;border:none;border-radius:8px;background:#059669;color:#fff;font-size:12px;font-weight:900;cursor:pointer;">紹介コードを登録</button>
                </form>`
          }
        </div>

        <!-- 店舗から店舗への紹介縁（参加登録店舗限定・ゲームP付与なし） -->
        <div class="panel" style="margin-bottom:12px;border:2px solid #f59e0b;background:linear-gradient(180deg,#fffbeb 0%,#ffffff 100%);">
          <h3 style="margin:0 0 6px;font-size:15px;color:#92400e;">🏪 店舗から店舗への紹介縁（参加登録店舗限定）</h3>
          <p style="margin:0 0 8px;font-size:11.5px;color:#334155;line-height:1.55;">
            参加登録済みの設置店・紹介店から次のおすすめ店舗をご案内します。紹介元・紹介先の両店舗を訪問すると紹介縁が成立し、<strong>隠し手がかり解放と地域貢献スコア（別枠）</strong>に反映されます。※ゲームポイントは付与されません。
          </p>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
            <select id="adv3-relay-from-select" style="flex:1;min-width:160px;padding:8px;border-radius:8px;border:1.5px solid #f59e0b;font-size:12.5px;font-weight:800;">
              ${allRegisteredList
                .map(
                  (st) =>
                    `<option value="${esc(st.storeId)}" ${st.storeId === selectedRelayFromStoreId ? "selected" : ""}>${esc(st.storeName)}（${
                      st.storeType === "panel" ? "設置店" : "紹介店"
                    }${st.unlocked ? "・訪問済" : "・未訪問"}）</option>`
                )
                .join("")}
            </select>
            <button type="button" id="adv3-load-relays-btn" style="padding:8px 12px;border:none;border-radius:8px;background:#d97706;color:#fff;font-size:12px;font-weight:900;cursor:pointer;">おすすめ先を見る</button>
          </div>
          ${
            cachedStoreRelays && Array.isArray(cachedStoreRelays.recommendedStores)
              ? `<div style="display:grid;gap:7px;margin-bottom:8px;">
                  ${cachedStoreRelays.recommendedStores
                    .map((rec) => {
                      const fromVisited = visitedIdSet.has(cachedStoreRelays.fromStore?.storeId);
                      const toVisited = visitedIdSet.has(rec.storeId);
                      const relayKey = `${cachedStoreRelays.fromStore?.storeId}->${rec.storeId}`;
                      const alreadyDone = (refs.storeRelays || []).some((r) => r.relayKey === relayKey);
                      return `
                        <div style="padding:9px 10px;border-radius:10px;background:#ffffff;border:1.5px solid #fde68a;">
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                            <strong style="font-size:13px;color:#0f172a;">${esc(rec.storeName)}（${rec.storeType === "panel" ? "設置店" : "紹介店"}）</strong>
                            <span style="font-size:10.5px;font-weight:900;color:${toVisited ? "#15803d" : "#64748b"};">${toVisited ? "✅ 訪問済み" : "🔒 未訪問"}</span>
                          </div>
                          <div style="font-size:11px;color:#475569;margin:3px 0 6px;">紹介元：${esc(cachedStoreRelays.fromStore?.storeName || "")}（${
                        fromVisited ? "訪問済" : "未訪問"
                      }） → 紹介先：${esc(rec.storeName)}（${toVisited ? "訪問済" : "未訪問"}）</div>
                          ${
                            alreadyDone
                              ? `<span style="font-size:11px;font-weight:900;color:#15803d;background:#dcfce7;padding:4px 9px;border-radius:999px;">✅ 店舗間紹介縁 成立済み</span>`
                              : isBefore
                              ? `<span style="font-size:11px;color:#64748b;font-weight:800;">🔒 現地訪問後に成立できます</span>`
                              : `<button type="button" data-adv3-complete-relay="1" data-from-id="${esc(
                                  cachedStoreRelays.fromStore?.storeId || ""
                                )}" data-to-id="${esc(rec.storeId)}" style="padding:7px 11px;border:none;border-radius:999px;background:#d97706;color:#fff;font-size:11.5px;font-weight:900;cursor:pointer;">🤝 店舗間紹介縁を成立させる</button>`
                          }
                        </div>`;
                    })
                    .join("")}
                </div>`
              : `<p style="margin:0 0 8px;font-size:11.5px;color:#64748b;">紹介元店舗を選んで「おすすめ先を見る」を押すと、参加登録済みの次のおすすめ店舗が表示されます。</p>`
          }
          ${
            (refs.storeRelays || []).length
              ? `<div style="font-size:11.5px;color:#78350f;background:#fef3c7;border-radius:8px;padding:7px 9px;">
                  <strong>成立済みの店舗間紹介縁（${esc(refs.storeRelays.length)}件）：</strong>
                  ${refs.storeRelays.map((r) => `${esc(r.fromStoreName)}→${esc(r.toStoreName)}`).join(" ／ ")}
                </div>`
              : ""
          }
        </div>
      `;
    }
  } else if (activeTab === "mode") {
    bodyHtml = renderModeAndSeasonsHtml(g, "game");
  } else if (activeTab === "mystery") {
    const mystery = g.mystery || { currentChapterNo: 1, solvedCount: 0, totalChapters: 5, cluesUnlockedCount: 0, totalClues: 6, clues: [], chapters: [] };
    bodyHtml = `
      <div class="panel" style="margin-bottom:12px;border:2px solid #6366f1;background:linear-gradient(180deg,#eef2ff 0%,#ffffff 100%);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <h3 style="margin:0;font-size:15.5px;color:#312e81;">🔍 縁musubi ストーリー＆謎解き（第1章〜最終章）</h3>
          <span style="font-size:11px;font-weight:900;background:#4f46e5;color:#fff;padding:3px 9px;border-radius:999px;">踏破 ${esc(mystery.solvedCount)} / ${esc(mystery.totalChapters)}章</span>
        </div>
        <!-- かんたん3ステップ遊び方ガイド -->
        <div style="background:#ffffff;border:1.5px solid #c7d2fe;border-radius:14px;padding:11px;margin-bottom:12px;">
          <div style="font-size:12.5px;font-weight:900;color:#3730a3;margin-bottom:7px;">🧭 謎解きの遊び方（かんたん3ステップ）</div>
          <div style="display:grid;gap:6px;font-size:11.5px;color:#334155;line-height:1.55;">
            <div style="background:#f8fafc;border-radius:9px;padding:7px 9px;"><strong style="color:#db2777;">STEP 1｜お店へ行ってチェックイン</strong><br>設置店（店頭パネル）または紹介店（店頭QR）でチェックインします。※どの設置店・紹介店でもOK（定休日を避けて自由に回れます）</div>
            <div style="background:#f8fafc;border-radius:9px;padding:7px 9px;"><strong style="color:#d97706;">STEP 2｜「手がかり（合言葉）」が自動で解放</strong><br>訪問したお店だけ、下の「手がかり帳」のカギが開いて文章と【合言葉】が読めるようになります。</div>
            <div style="background:#f8fafc;border-radius:9px;padding:7px 9px;"><strong style="color:#4f46e5;">STEP 3｜設置店＋紹介店の両方を巡って謎を解く！</strong><br>条件を満たした章の謎に答えてクリアすると、ゲームポイント＆限定称号をゲット！</div>
          </div>
          <div style="margin-top:8px;">
            <a href="#adventure-map" style="display:block;text-align:center;padding:8px 10px;border-radius:999px;background:linear-gradient(135deg,#0284c7,#4f46e5);color:#fff;font-size:12px;font-weight:900;text-decoration:none;">🗺️ 冒険マップで設置店・紹介店を探しに行く →</a>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:4px;margin-bottom:12px;">
          ${(mystery.chapters || [])
            .map(
              (ch) => `
            <div style="text-align:center;padding:6px 2px;border-radius:8px;border:1.5px solid ${
              ch.solved ? "#10b981" : ch.unlocked ? "#6366f1" : "#cbd5e1"
            };background:${ch.solved ? "#dcfce7" : ch.unlocked ? "#e0e7ff" : "#f8fafc"};font-size:10px;font-weight:900;color:${
                ch.solved ? "#166534" : ch.unlocked ? "#3730a3" : "#64748b"
              };">
              ${ch.solved ? "✅" : ch.unlocked ? "🔥" : "🔒"}<br>${esc(ch.chapterLabel)}
            </div>`
            )
            .join("")}
        </div>
        <div style="display:grid;gap:10px;">
          ${(mystery.chapters || [])
            .map(
              (ch) => `
            <div style="background:#ffffff;border:1.5px solid ${
              ch.solved ? "#86efac" : ch.unlocked ? "#818cf8" : "#e2e8f0"
            };border-radius:14px;padding:12px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                <strong style="font-size:14px;color:#0f172a;">${ch.solved ? "✅" : ch.unlocked ? "🔍" : "🔒"} ${esc(ch.chapterLabel)}：${esc(ch.title)}</strong>
                <span style="font-size:11px;font-weight:900;color:#db2777;background:#fdf2f8;padding:2px 8px;border-radius:999px;">報酬 ${esc(ch.rewardGamePoints)}ゲームP</span>
              </div>
              <p style="margin:0 0 6px;font-size:12px;color:#475569;">目標：${esc(ch.goalText)}（${
                ch.requiredPanelVisits > 0 && ch.requiredReferralVisits > 0
                  ? `設置店 ${esc(ch.currentPanelVisits)}/${esc(ch.requiredPanelVisits)} ＋ 紹介店 ${esc(ch.currentReferralVisits)}/${esc(ch.requiredReferralVisits)}`
                  : `訪問 ${esc(ch.currentVisits)} / ${esc(ch.requiredVisits)}店舗`
              }）</p>
              <div style="background:#f8fafc;border-radius:10px;padding:8px 10px;font-size:12px;color:#1e293b;margin-bottom:8px;">
                <strong>問題：</strong>${esc(ch.question)}
              </div>
              ${
                ch.solved
                  ? `<div style="font-size:12px;font-weight:900;color:#15803d;">🏅 クリア済み！獲得称号：${esc(ch.rewardBadge)}</div>`
                  : ch.unlocked
                  ? `<form data-mystery-solve-form="${esc(ch.id)}" style="display:flex;gap:6px;flex-wrap:wrap;">
                      <input type="text" name="answer" required placeholder="謎の答えを入力..." style="flex:1;min-width:150px;padding:8px 10px;border-radius:10px;border:1.5px solid #818cf8;font-size:13px;">
                      <button type="submit" style="padding:8px 14px;border:none;border-radius:10px;background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#fff;font-size:12.5px;font-weight:900;cursor:pointer;">謎を解く！</button>
                    </form>`
                  : `<div style="font-size:11.5px;font-weight:800;color:#64748b;">🔒 まずは設置店・紹介店を訪問してチェックイン（あと${Math.max(0, ch.requiredVisits - ch.currentVisits)}店舗）＆前の章をクリアしよう！</div>`
              }
            </div>`
            )
            .join("")}
        </div>
      </div>

      <!-- ② シーズン番外編の謎解き（春・夏・秋・冬ごとに1問：本編クリア済みの地元会員限定） -->
      <div class="panel" style="margin-bottom:12px;border:2px solid #ec4899;background:linear-gradient(180deg,#fdf2f8 0%,#ffffff 100%);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <h3 style="margin:0;font-size:15px;color:#9d174d;">✨ シーズン番外編の謎解き（地元クリア特典）</h3>
          <span style="font-size:10.5px;font-weight:900;background:#fce7f3;color:#be185d;padding:2px 8px;border-radius:999px;">春夏秋冬 各1問</span>
        </div>
        <p style="margin:0 0 10px;font-size:11.5px;color:#475569;line-height:1.55;">
          本編（最終章）をクリアした<strong>地元モードの会員限定</strong>で、春・夏・秋・冬それぞれの開催シーズンに挑める追加ミッションです！
        </p>
        <div style="display:grid;gap:8px;">
          ${(mystery.seasonalExtras || [])
            .map(
              (ex) => `
            <div style="background:#ffffff;border:1.5px solid ${
              ex.solved ? "#86efac" : ex.unlocked ? "#f472b6" : "#e2e8f0"
            };border-radius:12px;padding:10px 12px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
                <strong style="font-size:13px;color:#0f172a;">${esc(ex.badge)} ${esc(ex.title)}</strong>
                <span style="font-size:10.5px;font-weight:900;color:${ex.isActiveSeason ? "#db2777" : "#64748b"};">${ex.isActiveSeason ? "🔥 開催中" : esc(ex.seasonLabel)}｜報酬 ${esc(ex.rewardGamePoints)}P</span>
              </div>
              <p style="margin:0 0 7px;font-size:12px;color:#334155;">${esc(ex.question)}</p>
              ${
                ex.solved
                  ? `<div style="font-size:11.5px;font-weight:900;color:#15803d;">✅ クリア済み！称号：${esc(ex.rewardBadge)}</div>`
                  : ex.unlocked
                  ? `<form data-extra-mystery-form="${esc(ex.id)}" style="display:flex;gap:6px;flex-wrap:wrap;">
                      <input type="text" name="answer" required placeholder="番外編の答えを入力..." style="flex:1;min-width:140px;padding:7px 10px;border-radius:10px;border:1.5px solid #f472b6;font-size:12.5px;">
                      <button type="submit" style="padding:7px 13px;border:none;border-radius:10px;background:linear-gradient(135deg,#ec4899,#db2777);color:#fff;font-size:12px;font-weight:900;cursor:pointer;">番外編を解く！</button>
                    </form>`
                  : `<div style="font-size:11px;font-weight:800;color:#64748b;">🔒 ${esc(ex.question)}</div>`
              }
            </div>`
            )
            .join("")}
        </div>
      </div>

      <div class="panel" style="border:2px solid #facc15;background:linear-gradient(180deg,#fefce8 0%,#ffffff 100%);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <h3 style="margin:0;font-size:15px;color:#854d0e;">🔑 店舗ごとの手がかり帳（${esc(mystery.cluesUnlockedCount)} / ${esc(mystery.totalClues)}件 解放）</h3>
        </div>
        <div style="display:grid;gap:8px;">
          ${(mystery.clues || [])
            .map(
              (c) => `
            <div style="background:#ffffff;border:1.5px solid ${c.unlocked ? "#facc15" : "#e2e8f0"};border-radius:12px;padding:10px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:3px;">
                <strong style="font-size:13px;color:#0f172a;">${c.unlocked ? "🔑" : "🔒"} ${esc(c.storeName)}（${esc(c.clueCode)}）</strong>
                ${
                  c.unlocked && c.clueKeyword
                    ? `<span style="font-size:11px;font-weight:900;background:#fef3c7;color:#92400e;padding:2px 8px;border-radius:999px;">合言葉：${esc(c.clueKeyword)}</span>`
                    : `<span style="font-size:10.5px;font-weight:800;color:#64748b;">未訪問</span>`
                }
              </div>
              <p style="margin:0;font-size:12px;color:#475569;line-height:1.5;">${esc(c.clueText)}</p>
            </div>`
            )
            .join("")}
        </div>
      </div>
    `;
  } else if (activeTab === "national") {
    const nat = g.nationalEvent || { registeredChallengers: 0, actualVisitors: 0, targetChallengers: 100000, localCluesCount: 0, travelCluesCount: 0, stageTitle: "第1章：那須の最初の扉", percent: 0, remaining: 100 };
    const sup = g.supporter || { isLocalSupporter: true, myTipsCount: 0, tips: [] };
    const soc = g.social || { inviteCode: "NASU-GUEST", teamName: "", invitedByCode: "", snsCampaigns: [] };
    bodyHtml = `
      <!-- 全国参加型の最終イベント進行ボード -->
      <div class="panel" style="margin-bottom:12px;border:2px solid #4f46e5;background:linear-gradient(145deg,#eef2ff 0%,#ffffff 55%,#fdf2f8 100%);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <h3 style="margin:0;font-size:15.5px;color:#312e81;">💎 全国10万人参加型 最終イベント進行状況</h3>
          <span style="font-size:11px;font-weight:900;background:#4f46e5;color:#fff;padding:3px 9px;border-radius:999px;">STAGE ${esc(nat.currentStage || 1)} / 5</span>
        </div>
        <strong style="display:block;font-size:14px;color:#1e1b4b;margin-bottom:6px;">${esc(nat.stageTitle)}</strong>
        <div style="height:12px;background:#e0e7ff;border-radius:999px;overflow:hidden;margin-bottom:6px;">
          <div style="width:${esc(nat.percent)}%;height:100%;background:linear-gradient(90deg,#4f46e5,#ec4899,#f59e0b);"></div>
        </div>
        <div style="font-size:12px;font-weight:900;color:#4338ca;margin-bottom:10px;">
          全体進行 ${esc(nat.percent)}%（次の解放まであと ${esc((nat.remaining || 0).toLocaleString())} 成果｜報酬：${esc(nat.rewardText || "")}）
        </div>

        <!-- 参加登録者数 vs 実訪問者数（別指標管理）＆ 地元＋遠方の協力 -->
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
          <div style="background:#ffffff;border:1.5px solid #c7d2fe;border-radius:12px;padding:9px;text-align:center;">
            <div style="font-size:10.5px;font-weight:800;color:#4338ca;">全国 参加登録者数</div>
            <div style="font-size:18px;font-weight:900;color:#312e81;">${esc((nat.registeredChallengers || 0).toLocaleString())} 人</div>
            <div style="font-size:10px;color:#64748b;">目標 ${(nat.targetChallengers || 100000).toLocaleString()}人</div>
          </div>
          <div style="background:#ffffff;border:1.5px solid #fbcfe8;border-radius:12px;padding:9px;text-align:center;">
            <div style="font-size:10.5px;font-weight:800;color:#be185d;">那須 実訪問者数</div>
            <div style="font-size:18px;font-weight:900;color:#9d174d;">${esc((nat.actualVisitors || 0).toLocaleString())} 人</div>
            <div style="font-size:10px;color:#64748b;">実店舗チェックイン済</div>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div style="background:#f0f9ff;border:1px solid #bae6fd;border-radius:10px;padding:7px 9px;font-size:11.5px;">
            <strong style="color:#0369a1;">🏡 地元参加者の手がかり：</strong>${esc((nat.localCluesCount || 0).toLocaleString())}件
          </div>
          <div style="background:#fdf2f8;border:1px solid #fbcfe8;border-radius:10px;padding:7px 9px;font-size:11.5px;">
            <strong style="color:#be185d;">🧳 遠方旅行者の手がかり：</strong>${esc((nat.travelCluesCount || 0).toLocaleString())}件
          </div>
        </div>
      </div>

      <!-- 全国エリア展開（那須マスター遠征パス＆全国エリア一覧） -->
      ${(() => {
        const na = g.nationalAreas || { hasNasuMasterPassport: false, passportTitle: "🧭 那須マスター遠征パス", areas: [] };
        return `<div class="panel" style="margin-bottom:12px;border:2px solid #10b981;background:linear-gradient(180deg,#ecfdf5 0%,#ffffff 100%);">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
            <h3 style="margin:0;font-size:15px;color:#065f46;">🗾 全国エリア展開・他地域への遠征</h3>
            <span style="font-size:10.5px;font-weight:900;background:${na.hasNasuMasterPassport ? "#fef3c7" : "#e2e8f0"};color:${na.hasNasuMasterPassport ? "#92400e" : "#475569"};padding:2px 8px;border-radius:999px;">${na.hasNasuMasterPassport ? "👑 那須マスター" : "挑戦中"}</span>
          </div>
          <p style="margin:0 0 8px;font-size:11.5px;color:#334155;line-height:1.55;">
            ${esc(na.passportTitle)}<br>
            今後「日光エリア編」「宇都宮エリア編」「全国他県エリア編」が追加された際、那須マスターとして旅行モードで他地域へ遠征できます！
          </p>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;">
            ${(na.areas || [])
              .map(
                (ar) => `
              <div style="background:#ffffff;border:1.5px solid ${ar.status === "active" ? "#10b981" : "#e2e8f0"};border-radius:11px;padding:9px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:3px;">
                  <strong style="font-size:12.5px;color:#0f172a;">${esc(ar.name)}</strong>
                  <span style="font-size:9.5px;font-weight:900;color:${ar.status === "active" ? "#059669" : "#64748b"};">${esc(ar.badge || "")}</span>
                </div>
                <div style="font-size:10.5px;color:#475569;line-height:1.45;">${esc(ar.subtitle || "")}</div>
              </div>`
              )
              .join("")}
          </div>
        </div>`;
      })()}

      <!-- 地元参加者向け「那須の冒険サポーター」 -->
      <div class="panel" style="margin-bottom:12px;border:2px solid #0284c7;background:linear-gradient(180deg,#f0f9ff 0%,#ffffff 100%);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <h3 style="margin:0;font-size:15px;color:#0369a1;">🤝 那須の冒険サポーター（地元→旅行者へおすすめ紹介）</h3>
          <span style="font-size:11px;font-weight:900;background:#e0f2fe;color:#0369a1;padding:2px 8px;border-radius:999px;">${sup.isLocalSupporter ? "🏡 あなたは地元サポーター" : "🧳 旅行者閲覧中"}</span>
        </div>
        <p style="margin:0 0 10px;font-size:12px;color:#475569;line-height:1.55;">
          地元の参加者が「那須の冒険サポーター」として、遠方から来る旅行者に向けておすすめルートや店舗の魅力を紹介するコーナーです！
        </p>
        ${
          sup.isLocalSupporter
            ? `<form id="game-supporter-tip-form" style="display:grid;gap:8px;background:#ffffff;border:1.5px solid #bae6fd;border-radius:12px;padding:10px;margin-bottom:10px;">
                <input id="supporter-tip-title" type="text" maxlength="40" required placeholder="おすすめタイトル（例：朝いちご＆温泉めぐりルート）" style="width:100%;padding:8px;border-radius:8px;border:1px solid #cbd5e1;font-size:12.5px;box-sizing:border-box;">
                <select id="supporter-tip-store" style="width:100%;padding:8px;border-radius:8px;border:1px solid #cbd5e1;font-size:12.5px;box-sizing:border-box;">
                  <option value="">那須エリア全域のおすすめ</option>
                  ${dex.filter((c) => !c.isMobileStore && c.storeId !== "C005" && c.storeId !== "C006").map((c) => `<option value="${esc(c.storeId)}">${esc(c.storeName)}</option>`).join("")}
                </select>
                <textarea id="supporter-tip-note" rows="2" maxlength="220" required placeholder="遠方から来る冒険者へのアドバイスやお店の魅力を書こう！" style="width:100%;padding:8px;border-radius:8px;border:1px solid #cbd5e1;font-size:12.5px;box-sizing:border-box;"></textarea>
                <button type="submit" style="padding:9px;border:none;border-radius:999px;background:linear-gradient(135deg,#0284c7,#0ea5e9);color:#fff;font-size:12.5px;font-weight:900;cursor:pointer;">🤝 おすすめルートを投稿する（1日3件まで）</button>
              </form>`
            : `<p style="margin:0 0 10px;font-size:11.5px;color:#0369a1;background:#e0f2fe;padding:8px 10px;border-radius:10px;">💡 地元モードに切り替えると、あなたも「那須の冒険サポーター」としておすすめルートを投稿できます。</p>`
        }
        <div style="display:grid;gap:7px;">
          ${
            (sup.tips || []).length
              ? sup.tips
                  .map(
                    (t) => `
                <div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:10px;padding:9px 10px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:3px;">
                    <strong style="font-size:13px;color:#0f172a;">🗺️ ${esc(t.title)}</strong>
                    <span style="font-size:10.5px;font-weight:800;background:#e0f2fe;color:#0369a1;padding:2px 7px;border-radius:999px;">📍 ${esc(t.storeName)}</span>
                  </div>
                  <p style="margin:0 0 4px;font-size:12px;color:#334155;line-height:1.5;">${esc(t.routeNote)}</p>
                  <div style="font-size:10.5px;color:#64748b;">投稿者：${esc(t.author)}</div>
                </div>`
                  )
                  .join("")
              : `<p style="margin:0;font-size:12px;color:#64748b;">まだサポーター投稿はありません。地元のみなさん、ぜひ最初のおすすめルートを投稿してください！</p>`
          }
        </div>
      </div>

      <!-- チーム参加・友人紹介 ＆ SNS告知（第1〜3弾） -->
      <div class="panel" style="border:2px solid #f472b6;background:linear-gradient(180deg,#fdf2f8 0%,#ffffff 100%);">
        <h3 style="margin:0 0 6px;font-size:15px;color:#9d174d;">📣 SNSで広げる・仲間とチーム参加</h3>
        <p style="margin:0 0 10px;font-size:11.5px;color:#475569;line-height:1.55;">
          あなたの紹介コード：<strong style="color:#be185d;">${esc(soc.inviteCode)}</strong><br>
          ${esc(soc.note || "※SNS投稿だけで店舗訪問の報酬は付与されません。")}
        </p>
        <form id="game-team-form" style="display:grid;gap:7px;background:#ffffff;border:1px solid #fbcfe8;border-radius:12px;padding:10px;margin-bottom:10px;">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
            <input id="game-team-name" type="text" maxlength="20" value="${esc(soc.teamName || "")}" placeholder="チーム名（例：那須探検隊）" style="width:100%;padding:8px;border-radius:8px;border:1px solid #cbd5e1;font-size:12px;box-sizing:border-box;">
            <input id="game-invited-by" type="text" maxlength="20" value="${esc(soc.invitedByCode || "")}" ${soc.invitedByCode ? "readonly" : ""} placeholder="友人の紹介コード" style="width:100%;padding:8px;border-radius:8px;border:1px solid #cbd5e1;font-size:12px;box-sizing:border-box;">
          </div>
          <button type="submit" style="padding:8px;border:none;border-radius:999px;background:#db2777;color:#fff;font-size:12px;font-weight:900;cursor:pointer;">👥 チーム名・紹介コードを保存する</button>
        </form>
        <div style="display:grid;gap:6px;">
          ${(soc.snsCampaigns || [])
            .map(
              (cp) => `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;background:#ffffff;border:1px solid #fbcfe8;border-radius:10px;padding:8px 10px;">
              <div style="min-width:0;">
                <span style="font-size:10px;font-weight:900;color:#be185d;">${esc(cp.phase)}</span>
                <div style="font-size:12px;font-weight:800;color:#0f172a;">${esc(cp.headline)}</div>
              </div>
              <button type="button" data-sns-campaign-text="${esc(cp.text)}" style="padding:6px 10px;border:none;border-radius:999px;background:#0284c7;color:#fff;font-size:11px;font-weight:900;white-space:nowrap;cursor:pointer;">📤 投稿する</button>
            </div>`
            )
            .join("")}
        </div>
      </div>
    `;
  } else if (activeTab === "ranking") {
    const rk = cachedRankingData;
    const catDefs = [
      { id: "adventure", label: "🧭 冒険進行", desc: "個人の宝・地域の宝・全国の伝説の宝の進行実績（※ポイントは対象外）" },
      { id: "collection", label: "🎴 キャラ収集", desc: "設置店キャラクターのユニーク獲得数・達成率（※紹介店訪問・ポイントは対象外）" },
      { id: "contribution", label: "🤝 地域貢献", desc: "地域貢献スコア（紹介縁・地域協力・謎解き貢献 ※ポイント別管理・交換不可）" },
      { id: "national", label: "💎 全国協力", desc: "複数地域の協力実績・地域スロット提出・地域の宝/全国の宝（※ゲームP保有数は対象外）" },
    ];
    const activeDef = catDefs.find((c) => c.id === activeRankingCategory) || catDefs[0];
    const regionList =
      (Array.isArray(rk?.availableRegions) && rk.availableRegions.length ? rk.availableRegions : g.availableRegions) || [
        { regionId: "nasushiobara", regionName: "那須塩原市" },
        { regionId: "otawara", regionName: "大田原市" },
        { regionId: "nasu_town", regionName: "那須町" },
        { regionId: "utsunomiya", regionName: "宇都宮市" },
        { regionId: "nikko", regionName: "日光市" },
      ];
    const selectedRegionId = activeRankingRegionId || g.activeRegionId || "nasushiobara";
    const entries = Array.isArray(rk?.entries) ? rk.entries : [];
    const availPeriods = Array.isArray(rk?.availablePeriods) && rk.availablePeriods.length ? rk.availablePeriods : [];
    const myRank = rk?.myRank || null;

    bodyHtml = `
      <div class="panel" style="border:2px solid #f59e0b;background:linear-gradient(180deg,#fffbeb 0%,#ffffff 100%);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
          <h3 style="margin:0;font-size:15.5px;color:#92400e;">👑 4部門ランキング（地域別・全国・月間/年間）</h3>
          <button type="button" data-hunt-share="1" style="padding:5px 10px;border:none;border-radius:999px;background:#0284c7;color:#fff;font-size:11px;font-weight:900;cursor:pointer;">📤 結果をSNS共有</button>
        </div>

        <!-- 4部門切替 -->
        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin-bottom:8px;">
          ${catDefs
            .map(
              (c) => `
            <button type="button" data-rank-cat="${c.id}" style="padding:7px 6px;border-radius:10px;border:1.5px solid ${
              activeRankingCategory === c.id ? "#d97706" : "#fde68a"
            };background:${activeRankingCategory === c.id ? "#f59e0b" : "#ffffff"};color:${
              activeRankingCategory === c.id ? "#ffffff" : "#92400e"
            };font-size:11.5px;font-weight:900;cursor:pointer;">${c.label}</button>`
            )
            .join("")}
        </div>

        <!-- 地域別 ／ 全国 スコープ切替 -->
        <div style="display:flex;gap:5px;margin-bottom:7px;">
          <button type="button" data-rank-scope="region" style="flex:1;padding:6px;border-radius:999px;border:1.5px solid ${
            activeRankingScope === "region" ? "#059669" : "#cbd5e1"
          };background:${activeRankingScope === "region" ? "#ecfdf5" : "#ffffff"};color:${
      activeRankingScope === "region" ? "#065f46" : "#475569"
    };font-size:11.5px;font-weight:900;cursor:pointer;">📍 地域別</button>
          <button type="button" data-rank-scope="national" style="flex:1;padding:6px;border-radius:999px;border:1.5px solid ${
            activeRankingScope === "national" ? "#7c3aed" : "#cbd5e1"
          };background:${activeRankingScope === "national" ? "#f5f3ff" : "#ffffff"};color:${
      activeRankingScope === "national" ? "#5b21b6" : "#475569"
    };font-size:11.5px;font-weight:900;cursor:pointer;">🗾 全国</button>
        </div>

        ${
          activeRankingScope === "region"
            ? `<div style="margin-bottom:7px;">
                <select id="rank-region-select" style="width:100%;padding:7px 9px;border-radius:8px;border:1.5px solid #10b981;background:#ffffff;font-size:12.5px;font-weight:800;box-sizing:border-box;">
                  ${regionList
                    .map(
                      (r) =>
                        `<option value="${esc(r.regionId)}" ${r.regionId === selectedRegionId ? "selected" : ""}>📍 ${esc(r.regionName)}のランキング</option>`
                    )
                    .join("")}
                </select>
              </div>`
            : ""
        }

        <!-- 地元 ／ 旅行 公平フィルタ -->
        <div style="display:flex;gap:5px;margin-bottom:7px;">
          ${[
            { id: "all", label: "すべて" },
            { id: "local", label: "🏡 地元モード" },
            { id: "travel", label: "🧳 旅行モード" },
          ]
            .map(
              (f) => `
            <button type="button" data-rank-mode="${f.id}" style="flex:1;padding:5px;border-radius:999px;border:1.5px solid ${
              activeRankingModeFilter === f.id ? "#0284c7" : "#cbd5e1"
            };background:${activeRankingModeFilter === f.id ? "#e0f2fe" : "#ffffff"};color:${
              activeRankingModeFilter === f.id ? "#0369a1" : "#475569"
            };font-size:11px;font-weight:900;cursor:pointer;">${f.label}</button>`
            )
            .join("")}
        </div>

        <!-- 期間切替（月間［初期表示］・年間・累計）＋アーカイブ選択 -->
        <div style="display:flex;gap:5px;margin-bottom:7px;">
          ${[
            { id: "monthly", label: "📅 月間" },
            { id: "annual", label: "🗓️ 年間" },
            { id: "all", label: "🏆 累計" },
          ]
            .map(
              (p) => `
            <button type="button" data-rank-period-type="${p.id}" style="flex:1;padding:5px;border-radius:999px;border:1.5px solid ${
              activeRankingPeriodType === p.id ? "#db2777" : "#cbd5e1"
            };background:${activeRankingPeriodType === p.id ? "#fdf2f8" : "#ffffff"};color:${
              activeRankingPeriodType === p.id ? "#be185d" : "#475569"
            };font-size:11px;font-weight:900;cursor:pointer;">${p.label}</button>`
            )
            .join("")}
        </div>

        ${
          activeRankingPeriodType !== "all" && availPeriods.length > 0
            ? `<div style="margin-bottom:8px;">
                <select id="rank-period-select" style="width:100%;padding:6px 9px;border-radius:8px;border:1px solid #cbd5e1;background:#ffffff;font-size:12px;font-weight:800;box-sizing:border-box;">
                  ${availPeriods
                    .map(
                      (pk) =>
                        `<option value="${esc(pk)}" ${pk === (rk?.periodKey || activeRankingPeriodKey) ? "selected" : ""}>${
                          activeRankingPeriodType === "monthly" ? `📅 ${esc(pk)} 月間アーカイブ` : `🗓️ ${esc(pk)}年 年間アーカイブ`
                        }</option>`
                    )
                    .join("")}
                </select>
              </div>`
            : ""
        }

        <div style="background:#ffffff;border:1px solid #fde68a;border-radius:9px;padding:7px 9px;margin-bottom:8px;font-size:11px;color:#475569;line-height:1.5;">
          <strong>評価基準（${esc(activeDef.label)}）：</strong>${esc(rk?.categoryMeta?.ruleLabel || activeDef.desc)}<br>
          <span style="color:#64748b;">${esc(rk?.rulesNote || "※ゲームポイント・購入ポイントはランキング評価に使用しません。地域貢献スコアは交換・換金不可です。")}</span>
        </div>

        ${
          myRank
            ? `<div style="background:#ecfdf5;border:1.5px solid #10b981;border-radius:10px;padding:8px 10px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;font-size:12px;">
                <strong style="color:#065f46;">✨ あなたの現在順位（${esc(rk?.regionName || "")}）</strong>
                <strong style="color:#059669;font-size:14px;">${esc(myRank.rank)}位</strong>
              </div>`
            : ""
        }

        ${
          cachedRankingError
            ? `<p style="margin:0;font-size:12px;color:#b91c1c;font-weight:800;">${esc(cachedRankingError)}</p>`
            : entries.length
            ? `<div style="display:grid;gap:6px;">${entries
                .map((row) => {
                  const metricHtml =
                    activeRankingCategory === "collection"
                      ? `<strong style="color:#db2777;">設置店キャラ ${esc(row.collectionCount || 0)}体</strong><div style="font-size:10.5px;color:#0369a1;font-weight:800;">達成率 ${esc(row.collectionRate || 0)}%｜常連${esc(row.loyaltyCount || 0)}</div>`
                      : activeRankingCategory === "contribution"
                      ? `<strong style="color:#059669;">貢献 ${esc(row.contributionScore || 0)}pt</strong><div style="font-size:10.5px;color:#047857;font-weight:800;">貢献実績 ${esc(row.contributionEvents || 0)}件</div>`
                      : activeRankingCategory === "national"
                      ? `<strong style="color:#4f46e5;">全国協力 ${esc(row.nationalScore || 0)}pt</strong><div style="font-size:10.5px;color:#0369a1;font-weight:800;">地域宝${esc(row.details?.regionalTreasures || 0)}・全国宝${esc(row.details?.nationalTreasures || 0)}</div>`
                      : `<strong style="color:#db2777;">進行 ${esc(row.adventureScore || 0)}pt</strong><div style="font-size:10.5px;color:#0369a1;font-weight:800;">個人${esc((row.details?.individualSolved || 0) + (row.details?.crossStoreSolved || 0))}・地域${esc(row.details?.regionalTreasures || 0)}・全国${esc(row.details?.nationalTreasures || 0)}</div>`;
                  const modeIcon = row.mode === "travel" ? "🧳" : row.mode === "both" ? "🏡🧳" : "🏡";
                  return `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:9px 11px;border-radius:12px;background:${
                  row.rank === 1 ? "#fef3c7" : "#ffffff"
                };border:1.5px solid ${row.rank === 1 ? "#f59e0b" : "#e2e8f0"};font-size:12.5px;">
                  <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                    <strong style="font-size:15px;color:${row.rank <= 3 ? "#d97706" : "#475569"};">${
                    row.rank === 1 ? "🥇" : row.rank === 2 ? "🥈" : row.rank === 3 ? "🥉" : `${row.rank}位`
                  }</strong>
                    <div style="min-width:0;">
                      <strong style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(row.nickname)} ${modeIcon}</strong>
                      <div style="font-size:10px;color:#64748b;">${row.teamName ? `チーム：${esc(row.teamName)}` : esc(rk?.regionName || "")}</div>
                    </div>
                  </div>
                  <div style="text-align:right;white-space:nowrap;">${metricHtml}</div>
                </div>`;
                })
                .join("")}</div>`
            : `<p style="margin:0;font-size:12.5px;color:#64748b;">この条件（${esc(rk?.regionName || "")}・${esc(
                rk?.periodKey || ""
              )}）の記録はまだありません。実店舗訪問や3階層冒険に挑戦しよう！</p>`
        }
      </div>
    `;
  }

  root.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
      <a href="#adventure-map" style="font-size:12.5px;font-weight:900;color:#db2777;text-decoration:none;background:#fdf2f8;border:1.5px solid #fbcfe8;padding:6px 12px;border-radius:999px;">← 那須エリア冒険マップへ戻る</a>
      <button type="button" id="game-back-to-splash" style="font-size:11.5px;font-weight:900;color:#475569;background:#f1f5f9;border:1px solid #cbd5e1;padding:6px 10px;border-radius:999px;cursor:pointer;">トップ画像へ</button>
    </div>

    ${renderTwoPointCards(g)}

    <div id="game-action-status" role="status" ${statusBannerMessage ? "" : "hidden"} style="margin-bottom:10px;padding:10px 12px;border-radius:10px;border:1.5px solid #a7f3d0;background:#ecfdf5;color:#065f46;font-size:12.5px;font-weight:800;">${esc(statusBannerMessage)}</div>

    <div style="display:flex;gap:5px;margin-bottom:12px;flex-wrap:wrap;">
      ${tabBtn("mode", "⚙️ 参加モード")}
      ${tabBtn("adventure3", "🏆 3階層冒険・紹介縁")}
      ${tabBtn("mystery", "🔍 謎解き・章")}
      ${tabBtn("national", "💎 全国・サポーター")}
      ${tabBtn("dex", "👧 キャラ図鑑")}
      ${tabBtn("receipt", "🧾 レシート(5%)")}
      ${tabBtn("vouchers", "🎟️ 商品割引券")}
      ${tabBtn("gacha", "🎰 ポイントガチャ")}
      ${tabBtn("ranking", "👑 4部門ランキング")}
    </div>

    ${bodyHtml}
  `;

  attachImageFallbacks(root);
  applySilhouettes(root);
  bindGameEvents(root);
  bindHeroExtras(root, g, dex);
  root.querySelector("#game-back-to-splash")?.addEventListener("click", () => {
    if (typeof window.openGoenTitleSplash === "function") window.openGoenTitleSplash();
  });
}

function bindHeroExtras(root, g, dex) {
  root.querySelectorAll("[data-hunt-share='1']").forEach((btn) => {
    btn.addEventListener("click", () => handleSnsShare(g, dex));
  });
  root.querySelectorAll("[data-hunt-notice='1']").forEach((btn) => {
    btn.addEventListener("click", () => {
      const evt = g?.adventure?.seasonalEvent;
      const msg = evt
        ? `「${evt.title}（${evt.period}）」開催中！那須エリアの登録店舗を巡ってご縁を集めましょう！`
        : "縁musubi開催中！";
      showCelebrateEffect({ badge: "🔔", title: "紬しおりからのお知らせ", message: msg });
    });
  });
  root.querySelectorAll("[data-hunt-start-btn='1']").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      showCelebrateEffect({
        badge: "🧭✨",
        title: "縁musubi 出発！",
        message: "さあ、那須エリア冒険マップへご案内します！",
        sub: "気になるスポットを選んで冒険を始めましょう！",
        autoCloseMs: 900,
        onClose: () => {
          location.hash = "#adventure-map";
        },
      });
    });
  });
}

function bindGameEvents(root) {
  root.querySelectorAll("[data-game-tab]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      activeTab = btn.getAttribute("data-game-tab") || "dex";
      setStatus("");
      if (activeTab === "adventure3" && !cachedAdventure) {
        await fetchAdventureStateForRegion(cachedGame?.activeRegionId || "nasushiobara");
      }
      if (activeTab === "ranking") {
        await fetchRankingsData();
      }
      if (activeTab === "gacha") {
        await fetchPrizeMasterData();
      }
      if (cachedGame) renderGameView(cachedGame);
    });
  });

  // Phase 2-2：3階層冒険・紹介縁イベント接続（すべてPhase 2-1 APIの判定結果に従う）
  const adv3ReloadBtn = root.querySelector("#adv3-reload-btn");
  if (adv3ReloadBtn) {
    adv3ReloadBtn.addEventListener("click", async () => {
      adv3ReloadBtn.disabled = true;
      await fetchAdventureStateForRegion(cachedGame?.activeRegionId || "nasushiobara");
      if (cachedGame) renderGameView(cachedGame);
    });
  }

  root.querySelectorAll("[data-adv3-unlock-hint]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const puzzleId = btn.getAttribute("data-adv3-unlock-hint") || "";
      const regionId = btn.getAttribute("data-region-id") || cachedAdventure?.regionId || "nasushiobara";
      btn.disabled = true;
      try {
        const res = await gameFetch("/adventure/hint", {
          method: "POST",
          body: { puzzleId, regionId, unavailableStoreIds: getClosedTodayStoreIds() },
          requireAuth: true,
        });
        await fetchAdventureStateForRegion(regionId);
        setStatus(`💡 ヒント${res.unlockedHintStep}を解放しました！`);
        if (cachedGame) renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        btn.disabled = false;
      }
    });
  });

  root.querySelectorAll("[data-adv3-solve-form='1']").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const tier = form.getAttribute("data-tier") || "individual";
      const mysteryId = form.getAttribute("data-mystery-id") || "";
      const regionId = form.getAttribute("data-region-id") || cachedAdventure?.regionId || "nasushiobara";
      const answer = form.querySelector("[name='answer']")?.value?.trim() || "";
      const btn = form.querySelector("button[type='submit']");
      if (btn) btn.disabled = true;
      try {
        const res = await gameFetch("/adventure/solve", {
          method: "POST",
          body: { tier, regionId, mysteryId, answer, unavailableStoreIds: getClosedTodayStoreIds() },
          requireAuth: true,
        });
        if (res.adventure) cachedAdventure = res.adventure;
        setStatus(`🏆 クリア！「${res.rewardTitle || "宝"}」を獲得しました（地域貢献スコアへ反映・ゲームP付与なし）`);
        if (cachedGame) renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        if (btn) btn.disabled = false;
      }
    });
  });

  root.querySelectorAll("[data-adv3-contribute-slot]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const slotId = btn.getAttribute("data-adv3-contribute-slot") || "";
      const regionId = btn.getAttribute("data-region-id") || cachedAdventure?.regionId || "nasushiobara";
      btn.disabled = true;
      try {
        const res = await gameFetch("/adventure/contribute-region", {
          method: "POST",
          body: { regionId, slotId },
          requireAuth: true,
        });
        if (res.adventure) cachedAdventure = res.adventure;
        setStatus(
          res.regionalMysteryUnlocked
            ? "🌍 地域共同ミッションの全枠が揃い、地域の謎が解放されました！"
            : "🧩 地域共同ミッションへ手がかりを提出しました！（地域貢献スコアへ反映・ゲームP付与なし）"
        );
        if (cachedGame) renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        btn.disabled = false;
      }
    });
  });

  const issueCodeBtn = root.querySelector("#adv3-issue-code-btn");
  if (issueCodeBtn) {
    issueCodeBtn.addEventListener("click", async () => {
      issueCodeBtn.disabled = true;
      try {
        const qs = new URLSearchParams({ deviceFingerprint: getClientDeviceFingerprint() });
        const res = await gameFetch(`/adventure/my-invite-code?${qs.toString()}`, { requireAuth: true });
        cachedMyInviteCode = res.inviteCode || "";
        setStatus(`🤝 あなたの紹介コード「${cachedMyInviteCode}」を発行・登録しました！`);
        if (cachedGame) renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        issueCodeBtn.disabled = false;
      }
    });
  }

  const copyCodeBtn = root.querySelector("#adv3-copy-code-btn");
  if (copyCodeBtn) {
    copyCodeBtn.addEventListener("click", async () => {
      const codeText = root.querySelector("#adv3-my-code")?.textContent?.trim() || "";
      if (!codeText || codeText === "未発行") {
        setStatus("先に「コード発行・更新」を押してください。", true);
        return;
      }
      try {
        await navigator.clipboard.writeText(codeText);
        setStatus(`📋 紹介コード「${codeText}」をコピーしました！`);
      } catch {
        setStatus(`紹介コード：${codeText}`);
      }
    });
  }

  const refBindForm = root.querySelector("#adv3-referral-bind-form");
  if (refBindForm) {
    refBindForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const inviteCode = root.querySelector("#adv3-referral-code-input")?.value?.trim().toUpperCase() || "";
      const btn = refBindForm.querySelector("button[type='submit']");
      if (btn) btn.disabled = true;
      try {
        const res = await gameFetch("/adventure/referral-bind", {
          method: "POST",
          body: { inviteCode, deviceFingerprint: getClientDeviceFingerprint() },
          requireAuth: true,
        });
        await fetchAdventureStateForRegion(cachedGame?.activeRegionId || "nasushiobara");
        setStatus(res.note || "紹介コードを登録しました（初回実店舗チェックインで成立します）。");
        if (cachedGame) renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        if (btn) btn.disabled = false;
      }
    });
  }

  const loadRelaysBtn = root.querySelector("#adv3-load-relays-btn");
  if (loadRelaysBtn) {
    loadRelaysBtn.addEventListener("click", async () => {
      const sel = root.querySelector("#adv3-relay-from-select");
      selectedRelayFromStoreId = sel?.value || "C001";
      loadRelaysBtn.disabled = true;
      try {
        const qs = new URLSearchParams({ fromStoreId: selectedRelayFromStoreId });
        const unavail = getClosedTodayStoreIds().join(",");
        if (unavail) qs.set("unavailable", unavail);
        cachedStoreRelays = await gameFetch(`/adventure/store-relays?${qs.toString()}`, { requireAuth: true });
        setStatus(`🏪 「${cachedStoreRelays.fromStore?.storeName || selectedRelayFromStoreId}」からのおすすめ紹介先を取得しました。`);
        if (cachedGame) renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        loadRelaysBtn.disabled = false;
      }
    });
  }

  root.querySelectorAll("[data-adv3-complete-relay='1']").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const fromStoreId = btn.getAttribute("data-from-id") || "";
      const toStoreId = btn.getAttribute("data-to-id") || "";
      btn.disabled = true;
      try {
        const res = await gameFetch("/adventure/store-relay", {
          method: "POST",
          body: { fromStoreId, toStoreId },
          requireAuth: true,
        });
        if (res.adventure) cachedAdventure = res.adventure;
        setStatus(`🤝 店舗間紹介縁が成立しました！（隠し手がかり解放・地域貢献スコア加算・ゲームP付与なし）`);
        if (cachedGame) renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        btn.disabled = false;
      }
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
        const prevLevel = cachedGame?.rank?.level || 1;
        cachedGame = res.game;
        const newLevel = cachedGame?.rank?.level || 1;
        const prefix = res.isNewDexEntry ? "✨ 新しい店舗キャラクターを発見！" : "📍 チェックイン完了！";
        await fetchAdventureStateForRegion(cachedGame?.activeRegionId || "nasushiobara");
        setStatus(
          `${prefix}「${res.encounter.storeName}」で +${res.awardedPoints} ゲームポイント獲得！${
            res.personReferralCompleted ? " 🤝 人から人への紹介縁も成立しました！" : ""
          }`
        );
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
        showCelebrateEffect({
          badge: res.loyaltyRankUp ? res.loyaltyRankUp.badge : newLevel > prevLevel ? "🎉👑" : res.isNewDexEntry ? "✨🎴" : "📍✨",
          title: res.loyaltyRankUp
            ? `常連ランクアップ！${res.loyaltyRankUp.label}`
            : newLevel > prevLevel
            ? `レベルアップ！Lv.${newLevel}`
            : prefix,
          message: `「${res.encounter.storeName}」で +${res.awardedPoints} ゲームポイントを獲得しました！`,
          sub: res.loyaltyRankUp
            ? res.loyaltyRankUp.perkText
            : newLevel > prevLevel
            ? `称号「${cachedGame.rank.title}」になりました！`
            : "全国協力イベントの進捗もアップしました！",
        });
      } catch (err) {
        setStatus(err.message, true);
        btn.disabled = false;
      }
    });
  });

  root.querySelectorAll("[data-referral-visit]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const storeId = btn.getAttribute("data-referral-visit");
      const storeName = btn.getAttribute("data-store-name") || "";
      const municipality = btn.getAttribute("data-store-muni") || "";
      btn.disabled = true;
      try {
        const res = await gameFetch("/referral-visit", {
          method: "POST",
          body: { storeId, storeName, municipality },
          requireAuth: true,
        });
        cachedGame = res.game;
        await fetchAdventureStateForRegion(cachedGame?.activeRegionId || "nasushiobara");
        setStatus(
          `📍 紹介店「${res.visit.storeName}」の訪問履歴＆手がかりを記録しました！（+${res.awardedPoints} ゲームポイント）${
            res.personReferralCompleted ? " 🤝 人から人への紹介縁も成立しました！" : ""
          }`
        );
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
        showCelebrateEffect({
          badge: "📍✨",
          title: "紹介店訪問を記録しました！",
          message: `「${res.visit.storeName}」の初回QRチェックイン完了！+${res.awardedPoints} ゲームポイントを獲得し、訪問履歴に記録されました。`,
          sub: `手がかりキーワード：【${res.clueUnlocked?.clueKeyword || "ご縁"}】が解放されました！`,
        });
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
        showCelebrateEffect({
          badge: "🏅✨",
          title: "ミッション達成！",
          message: `「${res.mission.title}」をクリアして +${res.mission.rewardPoints} ゲームポイントを獲得しました！`,
          sub: "次の冒険も紬しおりと一緒に楽しみましょう！",
        });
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
      const reqId = `gch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      try {
        const res = await gameFetch("/gacha", {
          method: "POST",
          body: { externalGamePoints: parseDisplayedBalance(), requestId: reqId },
          requireAuth: true,
        });
        cachedGame = res.game;
        await fetchPrizeMasterData();
        setStatus(`🎰 【${res.result.tier}】${res.result.label} が当たりました！（引換コード：${res.result.claimCode}）`);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        gachaBtn.disabled = false;
      }
    });
  }

  // 新景品マスター：店舗スタッフ立会い受取確認フォーム
  root.querySelectorAll("[data-prize-redeem-form]").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const ticketId = form.getAttribute("data-prize-redeem-form") || "";
      const prizeId = form.getAttribute("data-prize-id") || "";
      const staffConfirmed = Boolean(form.querySelector("[name='staffConfirmed']")?.checked);
      const staffName = form.querySelector("[name='staffName']")?.value?.trim() || "";
      const storeConfirmCode = form.querySelector("[name='storeConfirmCode']")?.value?.trim() || "";
      const btn = form.querySelector("button[type='submit']");
      if (btn) btn.disabled = true;
      try {
        const res = await gameFetch(`/prizes/tickets/${encodeURIComponent(ticketId)}/redeem`, {
          method: "POST",
          body: { prizeId, staffConfirmed, staffName, storeConfirmCode },
          requireAuth: true,
        });
        await fetchPrizeMasterData();
        setStatus(`✅ 「${res.ticket.prizeName}」の店頭受取が完了しました！（担当：${res.ticket.redeemedByStaff}）`);
        if (cachedGame) renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        if (btn) btn.disabled = false;
      }
    });
  });

  bindModeEvents(root, "game");

  // 謎解き・章クリアフォーム
  root.querySelectorAll("[data-mystery-solve-form]").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const chapterId = form.getAttribute("data-mystery-solve-form");
      const answer = form.querySelector("[name='answer']")?.value?.trim() || "";
      const btn = form.querySelector("button[type='submit']");
      if (btn) btn.disabled = true;
      try {
        const res = await gameFetch("/mystery/solve", {
          method: "POST",
          body: { chapterId, answer },
          requireAuth: true,
        });
        cachedGame = res.game;
        setStatus(`🎉 ${res.solved.chapterLabel}「${res.solved.title}」をクリア！+${res.awardedPoints} ゲームポイント獲得！`);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
        showCelebrateEffect({
          badge: "🔍✨",
          title: `${res.solved.chapterLabel} クリア！`,
          message: `見事です！「${res.solved.title}」の謎を解き明かし、+${res.awardedPoints} ゲームポイントを獲得しました！`,
          sub: `獲得称号：${res.solved.rewardBadge}`,
        });
      } catch (err) {
        setStatus(err.message, true);
        if (btn) btn.disabled = false;
      }
    });
  });

  // シーズン番外編の謎解きフォーム
  root.querySelectorAll("[data-extra-mystery-form]").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const extraId = form.getAttribute("data-extra-mystery-form");
      const answer = form.querySelector("[name='answer']")?.value?.trim() || "";
      const btn = form.querySelector("button[type='submit']");
      if (btn) btn.disabled = true;
      try {
        const res = await gameFetch("/mystery/solve-extra", {
          method: "POST",
          body: { extraId, answer },
          requireAuth: true,
        });
        cachedGame = res.game;
        setStatus(`✨ ${res.solved.seasonLabel}「${res.solved.title}」クリア！+${res.awardedPoints} ゲームポイント獲得！`);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
        showCelebrateEffect({
          badge: "✨🏅",
          title: `${res.solved.seasonLabel} クリア！`,
          message: `本編クリア後の限定ミッションを達成し、+${res.awardedPoints} ゲームポイントを獲得しました！`,
          sub: `獲得称号：${res.solved.rewardBadge}`,
        });
      } catch (err) {
        setStatus(err.message, true);
        if (btn) btn.disabled = false;
      }
    });
  });

  // 地元サポーター投稿フォーム
  const tipForm = root.querySelector("#game-supporter-tip-form");
  if (tipForm) {
    tipForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const title = root.querySelector("#supporter-tip-title")?.value?.trim() || "";
      const storeId = root.querySelector("#supporter-tip-store")?.value || "";
      const routeNote = root.querySelector("#supporter-tip-note")?.value?.trim() || "";
      const btn = tipForm.querySelector("button[type='submit']");
      if (btn) btn.disabled = true;
      try {
        const res = await gameFetch("/supporter-tip", {
          method: "POST",
          body: { title, storeId, routeNote },
          requireAuth: true,
        });
        cachedGame = res.game;
        setStatus(`🤝 那須の冒険サポーターとしておすすめルート「${res.tip.title}」を投稿しました！`);
        renderHomeWidget(cachedGame);
        renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
        if (btn) btn.disabled = false;
      }
    });
  }

  // チーム参加・友人紹介コード
  const teamForm = root.querySelector("#game-team-form");
  if (teamForm) {
    teamForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const teamName = root.querySelector("#game-team-name")?.value?.trim() || "";
      const invitedByCode = root.querySelector("#game-invited-by")?.value?.trim() || "";
      try {
        const res = await gameFetch("/team", {
          method: "POST",
          body: { teamName, invitedByCode },
          requireAuth: true,
        });
        cachedGame = res.game;
        setStatus(`👥 チーム・紹介設定を保存しました！（チーム：${res.teamName || "未設定"}）`);
        renderGameView(cachedGame);
      } catch (err) {
        setStatus(err.message, true);
      }
    });
  }

  // SNS告知第1〜3弾シェアボタン
  root.querySelectorAll("[data-sns-campaign-text]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const text = btn.getAttribute("data-sns-campaign-text") || "";
      const url = `${location.origin}/member/`;
      try {
        if (navigator.share) {
          await navigator.share({ title: "縁musubi", text, url });
          setStatus("📣 SNSで縁musubiをシェアしました！");
          return;
        }
      } catch {}
      window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`, "_blank", "noopener,noreferrer");
      setStatus("📣 SNS投稿画面を開きました！");
    });
  });

  // 4部門ランキング切替＆地域別/全国＆地元/旅行＆月間/年間/累計フィルタ
  root.querySelectorAll("[data-rank-cat]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      activeRankingCategory = btn.getAttribute("data-rank-cat") || "adventure";
      await fetchRankingsData();
      if (cachedGame) renderGameView(cachedGame);
    });
  });
  root.querySelectorAll("[data-rank-scope]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      activeRankingScope = btn.getAttribute("data-rank-scope") || "region";
      await fetchRankingsData();
      if (cachedGame) renderGameView(cachedGame);
    });
  });
  const rankRegionSel = root.querySelector("#rank-region-select");
  if (rankRegionSel) {
    rankRegionSel.addEventListener("change", async () => {
      activeRankingRegionId = rankRegionSel.value;
      await fetchRankingsData();
      if (cachedGame) renderGameView(cachedGame);
    });
  }
  root.querySelectorAll("[data-rank-mode]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      activeRankingModeFilter = btn.getAttribute("data-rank-mode") || "all";
      await fetchRankingsData();
      if (cachedGame) renderGameView(cachedGame);
    });
  });
  root.querySelectorAll("[data-rank-period-type]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      activeRankingPeriodType = btn.getAttribute("data-rank-period-type") || "monthly";
      activeRankingPeriodKey = "";
      await fetchRankingsData();
      if (cachedGame) renderGameView(cachedGame);
    });
  });
  const rankPeriodSel = root.querySelector("#rank-period-select");
  if (rankPeriodSel) {
    rankPeriodSel.addEventListener("change", async () => {
      activeRankingPeriodKey = rankPeriodSel.value;
      await fetchRankingsData();
      if (cachedGame) renderGameView(cachedGame);
    });
  }
}

async function loadGame() {
  try {
    const token = await getAuthToken();
    const [gameData, stores, nasuSpots] = await Promise.all([
      gameFetch(token ? "/status" : "/public"),
      liveRegisteredStores ? Promise.resolve(liveRegisteredStores) : fetchRegisteredPanelStores(),
      liveAllNasuSpots.length ? Promise.resolve(liveAllNasuSpots) : fetchLiveNasuSpots(),
    ]);
    cachedGame = gameData;
    if (stores) liveRegisteredStores = stores;
    if (Array.isArray(nasuSpots) && nasuSpots.length) liveAllNasuSpots = nasuSpots;
    if (token) {
      await fetchAdventureStateForRegion(cachedGame?.activeRegionId || "nasushiobara");
    } else {
      cachedAdventure = null;
      cachedAdventureError = "LINEでログインすると、3階層冒険（個人・地域・全国）・紹介縁・地域貢献スコアを利用できます。";
    }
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

function initTitleSplash() {
  const splash = document.getElementById("hunt-title-splash");
  const startBtn = document.getElementById("hunt-title-start-btn");
  if (!splash || !startBtn) return;

  const isRegistrationFlow = document.documentElement.classList.contains("registration-first");
  const entered = (() => {
    try { return sessionStorage.getItem("goen_hunt_entered") === "1"; } catch { return false; }
  })();
  const initialHash = location.hash || "";
  const shouldShow = !isRegistrationFlow && !entered && (!initialHash || initialHash === "#home");
  splash.hidden = !shouldShow;

  const enterApp = () => {
    try { sessionStorage.setItem("goen_hunt_entered", "1"); } catch {}
    splash.classList.add("is-leaving");
    setTimeout(() => {
      splash.hidden = true;
      splash.classList.remove("is-leaving");
      location.hash = "#adventure-map";
    }, 240);
  };

  startBtn.addEventListener("click", enterApp);

  // 「← トップへ戻る」から必ず公式トップ画像へ戻れるグローバル関数
  window.openGoenTitleSplash = () => {
    try { sessionStorage.removeItem("goen_hunt_entered"); } catch {}
    splash.classList.remove("is-leaving");
    splash.hidden = false;
  };
  // 冒険マップの上のボタン（チェックイン・支払い5%・ガチャ・割引券・参加モード等）から該当タブを即座に開く
  window.openGoenGameTab = async (tabId) => {
    activeTab = tabId || "dex";
    location.hash = "#game";
    if (activeTab === "ranking") await fetchRankingsData();
    if (activeTab === "gacha") await fetchPrizeMasterData();
    if (activeTab === "adventure3" && !cachedAdventure) await fetchAdventureStateForRegion(cachedGame?.activeRegionId || "nasushiobara");
    if (cachedGame) renderGameView(cachedGame);
  };
}

document.addEventListener("DOMContentLoaded", () => {
  initTitleSplash();
  loadGame();
  window.addEventListener("hashchange", () => {
    if (location.hash === "#game" || location.hash === "#home" || !location.hash) {
      loadGame();
    }
  });
});
