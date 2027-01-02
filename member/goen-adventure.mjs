/**
 * 縁musubi 那須エリア周遊ゲーム 第2画面：那須エリア冒険マップ (member/goen-adventure.mjs)
 * - 既存の縁musubiアプリ（#adventure-map ビュー）内で動作
 * - 紬しおりの正規画像（../assets/tsumugi-shiori.png）を無改変で使用
 * - 既存の実在登録店舗データ（/api/goen-map/stores）＋既存ゲーム状態（/api/member-app/game/status）を再利用
 * - 架空の店舗・施設は一切作成しない
 * - 既存のチェックイン・経路案内（/goen-map/store.html?id=...）および外部地図へ安全に接続
 */

const MAPLIBRE_CSS_URL = "https://unpkg.com/maplibre-gl@5.6.2/dist/maplibre-gl.css";
const MAPLIBRE_JS_URL = "https://unpkg.com/maplibre-gl@5.6.2/dist/maplibre-gl.js";
const OPENFREEMAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

const NASU_AREA_KEYWORDS = ["那須塩原", "大田原", "那須町", "那須郡", "那珂川町", "矢板", "塩谷"];

const CATEGORY_FILTERS = [
  { id: "all", label: "すべて", icon: "✨" },
  { id: "dining", label: "飲食店", icon: "🍽️" },
  { id: "retail", label: "小売店", icon: "🛍️" },
  { id: "tourism", label: "観光・遊び", icon: "🎡" },
  { id: "shrine", label: "神社・お寺", icon: "⛩️" },
  { id: "stay", label: "宿泊・その他", icon: "🏨" },
];

const ADV_LOCAL_MODE_KEY = "goen_adv_local_mode_v1";

function loadLocalModeOverride() {
  try {
    const raw = localStorage.getItem(ADV_LOCAL_MODE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveLocalModeOverride(mode, travelStay = null, activeRegionId = null, regionSettings = null) {
  try {
    const prev = loadLocalModeOverride() || {};
    localStorage.setItem(
      ADV_LOCAL_MODE_KEY,
      JSON.stringify({
        mode,
        travelStay,
        activeRegionId: activeRegionId || prev.activeRegionId || "nasushiobara",
        regionSettings: regionSettings || prev.regionSettings || null,
      })
    );
  } catch {}
}

let advMap = null;
let advMarkers = [];
let allSpots = [];
let gameData = null;
let adventureStateData = null;
let memberProfile = null;
let userCoords = null; // { lat, lng }
let activeCategory = "all";
let selectedSpotId = null;
let mapLibreLoading = null;

function esc(v) {
  return String(v ?? "")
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

function ensureMapLibreLoaded() {
  if (window.maplibregl) return Promise.resolve(window.maplibregl);
  if (mapLibreLoading) return mapLibreLoading;
  mapLibreLoading = new Promise((resolve, reject) => {
    if (!document.querySelector(`link[href="${MAPLIBRE_CSS_URL}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = MAPLIBRE_CSS_URL;
      document.head.appendChild(link);
    }
    const script = document.createElement("script");
    script.src = MAPLIBRE_JS_URL;
    script.async = true;
    script.onload = () => (window.maplibregl ? resolve(window.maplibregl) : reject(new Error("MapLibre unavailable")));
    script.onerror = () => reject(new Error("MapLibre load failed"));
    document.head.appendChild(script);
  });
  return mapLibreLoading;
}

function classifyCategory(store) {
  const text = `${store.category || ""} ${store.name || ""} ${store.description || ""}`;
  if (/飲食|カフェ|cafe|麺|ラーメン|たい焼き|茶屋|レストラン|食堂|グルメ|ランチ/i.test(text)) return "dining";
  if (/神社|寺|天満宮|仏閣|宗教|高福寺|法輪寺/.test(text)) return "shrine";
  if (/観光|水遊園|公園|牧場|遊び|レジャー|ミュージアム/.test(text)) return "tourism";
  if (/小売|物販|直売|ショップ|ストア|園芸|メガネ|のんのん屋/.test(text)) return "retail";
  return "stay";
}

function categoryMeta(catId) {
  return CATEGORY_FILTERS.find((c) => c.id === catId) || CATEGORY_FILTERS[CATEGORY_FILTERS.length - 1];
}

function isNasuAreaStore(store) {
  const addr = String(store.address || "");
  if (NASU_AREA_KEYWORDS.some((kw) => addr.includes(kw))) return true;
  const lat = Number(store.latitude), lng = Number(store.longitude);
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    return lat >= 36.66 && lat <= 37.23 && lng >= 139.70 && lng <= 140.30;
  }
  return false;
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function resolveCharImg(store) {
  const sid = String(store.storeId || "").trim().toUpperCase();
  if (sid === "C001") return "../assets/karino-milk-midcity.png";
  if (sid === "C004") return "img/main-otawara-chika.png?v=20270102";
  if (sid === "C005") return "img/char-c005-nasuraizu.png?v=20270102";
  if (sid === "C006") return "img/char-c006-nasuyama.png?v=20270102";
  if (sid === "C007") return "img/char-c007-nonnonya.png?v=20270102";
  if (/^C\d{3,}$/i.test(sid)) {
    return `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(sid)}`;
  }
  const cname = String(store.characterName || "");
  if (cname.includes("つつじ")) return "../assets/nasuno-tsutsuji.png";
  if (cname.includes("ちか")) return "img/main-otawara-chika.png?v=20270102";
  return "../assets/karino-milk.png";
}

function getSpotStatus(spot) {
  const visitedSet = new Set(gameData?.adventure?.visitedStoreIds || []);
  const eventIds = new Set(gameData?.adventure?.seasonalEvent?.highlightStoreIds || []);
  const isVisited = visitedSet.has(spot.storeId);
  if (isVisited) return { key: "visited", label: "訪問済み", badge: "✅", color: "#15803d", bg: "#dcfce7" };
  if (eventIds.has(spot.storeId)) return { key: "event", label: "期間限定イベント", badge: "✨", color: "#7e22ce", bg: "#f3e8ff" };
  if (spot.storeType === "panel" || classifyCategory(spot) === "dining") {
    return { key: "mission", label: "ミッション開催中", badge: "🔥", color: "#be185d", bg: "#fce7f3" };
  }
  return { key: "unvisited", label: "未訪問", badge: "📍", color: "#0369a1", bg: "#e0f2fe" };
}

function getPointRules() {
  return (
    gameData?.pointConfig || {
      panel: { firstVisitPoints: 300, repeatVisitPoints: 100, repeatRule: "per_store_daily" },
      referral: { firstVisitPoints: 50, repeatVisitPoints: 0 },
      dailyThreeCharsBonus: 300,
    }
  );
}

function getSpotMissionText(spot) {
  const cfg = getPointRules();
  const cat = classifyCategory(spot);
  if (spot.storeType === "panel") {
    return `パネルチェックイン初回 ${cfg.panel.firstVisitPoints}P／2回目以降は1日1回 ${cfg.panel.repeatVisitPoints}P（店舗ごと）`;
  }
  if (cat === "dining") {
    return `紹介店QR初回訪問で ${cfg.referral.firstVisitPoints}P ＋訪問履歴＆謎解き手がかり獲得`;
  }
  return `紹介店QR初回訪問で ${cfg.referral.firstVisitPoints}P ＋訪問履歴＆手がかり獲得（設置店と合わせて謎を解こう！）`;
}

function getSpotRewardText(spot) {
  const cfg = getPointRules();
  return spot.storeType === "panel"
    ? `ゲームP 初回${cfg.panel.firstVisitPoints}P・2回目以降1日${cfg.panel.repeatVisitPoints}P（店舗ごと）／店舗キャラクターカード＆手がかり解放`
    : `ゲームP 初回${cfg.referral.firstVisitPoints}P（2回目以降は付与なし）／紹介店訪問履歴＆店舗独自の謎解き手がかり解放`;
}

function getSpotRecommendText(spot) {
  if (spot.recommend) return spot.recommend;
  const cat = classifyCategory(spot);
  if (spot.storeType === "panel") return "店頭の店舗専用ご縁ガールパネルに会えるスポット！限定グッズやお店の魅力もチェックしよう。";
  if (cat === "dining") return "冒険の途中のランチやカフェタイムにぴったりのおすすめグルメスポット。";
  if (cat === "tourism") return "那須エリアの自然や文化を満喫できる人気観光スポット。";
  if (cat === "shrine") return "歴史とご縁を感じる静かな参拝・散策スポット。";
  return "地域ならではの出会いが見つかる登録スポットです。";
}

async function fetchAdventureData() {
  const token = await getAuthToken();
  const headers = token ? { Authorization: "Bearer " + token } : {};

  const [storesRes, gameRes, meRes, advRes] = await Promise.all([
    fetch("/api/goen-map/stores", { cache: "no-store" }).catch(() => null),
    fetch(token ? "/api/member-app/game/status" : "/api/member-app/game/public", { headers, cache: "no-store" }).catch(() => null),
    token ? fetch("/api/member-app/me", { headers, cache: "no-store" }).catch(() => null) : Promise.resolve(null),
    token ? fetch("/api/member-app/game/adventure/state", { headers, cache: "no-store" }).catch(() => null) : Promise.resolve(null),
  ]);

  if (gameRes && gameRes.ok) {
    gameData = await gameRes.json().catch(() => gameData);
  }
  if (advRes && advRes.ok) {
    adventureStateData = await advRes.json().catch(() => null);
  } else if (!token) {
    adventureStateData = null;
  }
  // 未ログイン時でも選択した複数地域・旅行モード・宿泊日程を維持する
  if (!token && gameData) {
    const localOv = loadLocalModeOverride();
    if (localOv && (localOv.mode === "local" || localOv.mode === "travel")) {
      gameData = {
        ...gameData,
        mode: localOv.mode,
        ...(localOv.travelStay ? { travelStay: localOv.travelStay } : {}),
        ...(localOv.activeRegionId ? { activeRegionId: localOv.activeRegionId } : {}),
        ...(localOv.regionSettings ? { regionSettings: localOv.regionSettings } : {}),
      };
    }
  }
  if (meRes && meRes.ok) {
    const me = await meRes.json().catch(() => null);
    if (me?.profile) memberProfile = me.profile;
  }

  let rawStores = [];
  if (storesRes && storesRes.ok) {
    const d = await storesRes.json().catch(() => ({}));
    rawStores = Array.isArray(d.stores) ? d.stores : [];
  }

  // 那須エリアの実在登録スポットを抽出（重複ID除去・移動店舗C005/C006は場所情報から除外・架空店舗は一切作らない）
  const seen = new Set();
  const nasuSpots = [];
  for (const s of rawStores) {
    if (!s || !s.storeId || seen.has(s.storeId)) continue;
    if (s.isMobileStore === true || s.storeId === "C005" || s.storeId === "C006" || /那須らいず|那須ライズ|那須山千春/.test(String(s.name || ""))) continue;
    if (!isNasuAreaStore(s)) continue;
    if (!Number.isFinite(Number(s.latitude)) || !Number.isFinite(Number(s.longitude))) continue;
    seen.add(s.storeId);
    nasuSpots.push({
      ...s,
      latitude: Number(s.latitude),
      longitude: Number(s.longitude),
      catId: classifyCategory(s),
      charImg: resolveCharImg(s),
    });
  }

  // 万一 /api/goen-map/stores が一時的に空でも、登録済み設置店フォールバック（実在店舗のみ）
  if (nasuSpots.length === 0 && Array.isArray(gameData?.characterDex)) {
    const fallbackCoords = {
      C001: [36.9312, 139.9834, "栃木県那須塩原市方京1-1-10", "ホテル・旅館"],
      C003: [37.001896, 140.059875, "栃木県那須郡那須町大字高久甲578", "神社仏閣"],
      C004: [36.794861, 140.116608, "栃木県大田原市佐良土1401", "寺社・宗教法人"],
      C007: [36.9355, 140.0258, "栃木県那須塩原市島方534-3", "小売・物販"],
    };
    for (const c of gameData.characterDex) {
      const fc = fallbackCoords[c.storeId];
      if (!fc) continue;
      nasuSpots.push({
        storeId: c.storeId,
        name: c.storeName,
        storeType: "panel",
        category: fc[3],
        address: fc[2],
        latitude: fc[0],
        longitude: fc[1],
        characterName: c.characterName,
        description: `${c.storeName}（${fc[3]}）`,
        mainImageUrl: "",
        catId: classifyCategory({ category: fc[3], name: c.storeName }),
        charImg: resolveCharImg(c),
      });
    }
  }

  allSpots = nasuSpots;
}

function getFilteredSpots() {
  if (activeCategory === "all") return allSpots;
  return allSpots.filter((s) => s.catId === activeCategory);
}

function getRecommendedSpots() {
  const mode = gameData?.mode || "local";
  const eventIds = new Set(gameData?.adventure?.seasonalEvent?.highlightStoreIds || []);
  const visitedSet = new Set(gameData?.adventure?.visitedStoreIds || []);

  return [...allSpots]
    .map((s) => {
      const distKm = userCoords ? haversineKm(userCoords.lat, userCoords.lng, s.latitude, s.longitude) : null;
      let score = 0;
      if (!visitedSet.has(s.storeId)) score += 30;
      if (eventIds.has(s.storeId)) score += 20;
      if (s.storeType === "panel") score += 15;
      if (mode === "travel" && (s.catId === "tourism" || s.catId === "shrine" || s.catId === "stay")) score += 10;
      if (mode === "local" && (s.catId === "dining" || s.catId === "retail")) score += 10;
      if (distKm !== null) score += Math.max(0, 25 - distKm);
      return { spot: s, distKm, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
}

function buildSpotDetailHtml(spot) {
  if (!spot) return "";
  const st = getSpotStatus(spot);
  const cm = categoryMeta(spot.catId);
  const isPanel = spot.storeType === "panel";
  // 設置店（のんのん屋・那須ミッドシティホテル等）は店舗専用キャラクター画像、紹介店は店舗写真（キャラは付けない）
  const useCharPhoto = isPanel;
  const photoUrl = isPanel ? spot.charImg : (spot.mainImageUrl || "../assets/touch/goen-map-logo-source.jpg");
  const distKm = userCoords ? haversineKm(userCoords.lat, userCoords.lng, spot.latitude, spot.longitude) : null;
  const goenMapStoreUrl = `/goen-map/store.html?id=${encodeURIComponent(spot.storeId)}`;
  const externalGoogleMapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    `${spot.latitude},${spot.longitude}`
  )}`;

  return `
    <div style="background:#ffffff;border:2px solid #f472b6;border-radius:18px;padding:14px;box-shadow:0 8px 24px rgba(219,39,119,0.14);margin-top:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <span style="font-size:11px;font-weight:900;background:${st.bg};color:${st.color};padding:3px 9px;border-radius:999px;">${st.badge} ${esc(st.label)}</span>
          <span style="font-size:11px;font-weight:800;background:#f3e8ff;color:#6b21a8;padding:3px 9px;border-radius:999px;">${cm.icon} ${esc(spot.category || cm.label)}</span>
          <span style="font-size:11px;font-weight:800;background:${
            spot.storeType === "panel" ? "#fce7f3" : "#e0f2fe"
          };color:${spot.storeType === "panel" ? "#be185d" : "#0369a1"};padding:3px 9px;border-radius:999px;">${
    spot.storeType === "panel" ? "パネル設置店" : "紹介店"
  }</span>
        </div>
        <button type="button" id="adv-detail-close" style="border:1px solid #cbd5e1;background:#f8fafc;color:#334155;border-radius:999px;padding:4px 10px;font-size:11.5px;font-weight:800;cursor:pointer;">閉じる ×</button>
      </div>

      <!-- 1. 写真（設置店はキャラクター画像） ＋ 2. 店舗名 ＋ 3. 店舗キャラクター -->
      <div style="display:grid;grid-template-columns:112px 1fr;gap:12px;align-items:start;margin-bottom:12px;">
        <img src="${esc(photoUrl)}" alt="${esc(spot.name)}" style="width:112px;height:112px;object-fit:${
    useCharPhoto ? "contain" : "cover"
  };border-radius:14px;background:#fdf2f8;border:1.5px solid #fbcfe8;">
        <div>
          <h3 style="margin:0 0 6px;font-size:16.5px;font-weight:900;color:#0f172a;line-height:1.35;">${esc(spot.name)}</h3>
          ${
            isPanel
              ? `<div style="display:flex;align-items:center;gap:8px;background:#fff5f8;border:1px solid #fbcfe8;border-radius:10px;padding:6px 8px;margin-bottom:6px;">
                  <img src="${esc(spot.charImg)}" alt="${esc(spot.characterName || "店舗キャラクター")}" style="width:36px;height:42px;object-fit:contain;border-radius:6px;background:#fff;">
                  <div style="font-size:11.5px;line-height:1.35;">
                    <div style="font-weight:900;color:#be185d;">担当キャラクター（設置店）</div>
                    <div style="font-weight:800;color:#0f172a;">${esc(spot.characterName || "ご縁ガール")}</div>
                  </div>
                </div>`
              : `<div style="background:#e0f2fe;border:1px solid #bae6fd;border-radius:10px;padding:6px 8px;margin-bottom:6px;font-size:11.5px;line-height:1.45;">
                  <div style="font-weight:900;color:#0369a1;">📍 紹介店スポット（QR訪問履歴・手がかり対象）</div>
                  <div style="color:#334155;">店頭QRチェックインで初回50P＆このお店独自の謎解き手がかりをゲット！</div>
                </div>`
          }
          ${
            distKm !== null
              ? `<div style="font-size:12px;font-weight:800;color:#0284c7;">📍 現在地から約 ${distKm.toFixed(1)} km</div>`
              : ""
          }
        </div>
      </div>

      <!-- 4〜9 詳細情報 -->
      <div style="display:grid;gap:7px;font-size:12.5px;color:#334155;line-height:1.6;margin-bottom:12px;">
        <div style="background:#f8fafc;border-radius:10px;padding:8px 10px;">
          <strong style="color:#0f172a;">📍 住所：</strong>${esc(spot.address || "那須エリア")}
        </div>
        <div style="background:#f8fafc;border-radius:10px;padding:8px 10px;">
          <strong style="color:#0f172a;">🏪 紹介：</strong>${esc(spot.description || `${spot.name}の魅力を現地で発見しよう！`)}
        </div>
        <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:8px 10px;">
          <strong style="color:#92400e;">✨ おすすめ情報：</strong>${esc(getSpotRecommendText(spot))}
        </div>
        <div style="background:#fdf2f8;border:1px solid #fbcfe8;border-radius:10px;padding:8px 10px;">
          <strong style="color:#9d174d;">🎯 開催中のミッション：</strong>${esc(getSpotMissionText(spot))}
        </div>
        <div style="background:#eff6ff;border:1px solid #bae6fd;border-radius:10px;padding:8px 10px;">
          <strong style="color:#0369a1;">🎁 訪問時の報酬：</strong>${esc(getSpotRewardText(spot))}
        </div>
        ${(() => {
          const clue = (gameData?.mystery?.clues || []).find((c) => c.storeId === spot.storeId);
          if (!clue) return "";
          return `<div style="background:${clue.unlocked ? "#fefce8" : "#f8fafc"};border:1.5px solid ${
            clue.unlocked ? "#facc15" : "#cbd5e1"
          };border-radius:10px;padding:8px 10px;">
            <strong style="color:${clue.unlocked ? "#854d0e" : "#475569"};">${clue.unlocked ? "🔑 獲得済みの手がかり" : "🔒 この店舗の手がかり"}：</strong>
            <div style="margin-top:3px;font-size:12px;color:#334155;">${esc(clue.clueText)}</div>
            ${
              clue.unlocked && clue.clueKeyword
                ? `<div style="margin-top:4px;font-size:11.5px;font-weight:900;color:#b45309;">合言葉キーワード：【${esc(clue.clueKeyword)}】</div>`
                : ""
            }
          </div>`;
        })()}
        <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:8px 10px;">
          <strong style="color:#166534;">📋 訪問状況：</strong>${st.badge} ${esc(st.label)}
        </div>
      </div>

      <!-- アクションボタン -->
      <div style="display:grid;gap:8px;">
        <a href="${esc(goenMapStoreUrl)}" style="display:flex;align-items:center;justify-content:center;gap:6px;padding:13px;border-radius:999px;background:linear-gradient(135deg,#ec4899,#8b5cf6);color:#fff;font-size:15px;font-weight:900;text-decoration:none;box-shadow:0 6px 16px rgba(236,72,153,0.28);">
          🧭 この場所へ行く（経路案内・チェックイン）
        </a>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <a href="${esc(externalGoogleMapsUrl)}" target="_blank" rel="noopener noreferrer" style="display:flex;align-items:center;justify-content:center;padding:9px 8px;border-radius:10px;background:#e0f2fe;color:#0369a1;font-size:12px;font-weight:800;text-decoration:none;">
            🗺️ Googleマップで経路
          </a>
          <button type="button" id="adv-copy-address" data-address="${esc(spot.address || "")}" style="padding:9px 8px;border-radius:10px;border:1.5px solid #cbd5e1;background:#ffffff;color:#334155;font-size:12px;font-weight:800;cursor:pointer;">
            📋 住所をコピー
          </button>
        </div>
      </div>
    </div>
  `;
}

function selectSpot(spotId, scrollToDetail = true) {
  selectedSpotId = spotId;
  const spot = allSpots.find((s) => s.storeId === spotId) || null;
  const detailRoot = document.getElementById("adv-spot-detail-root");
  if (!detailRoot) return;
  detailRoot.innerHTML = buildSpotDetailHtml(spot);
  if (spot && advMap) {
    advMap.flyTo({ center: [spot.longitude, spot.latitude], zoom: Math.max(advMap.getZoom(), 13.2), duration: 450 });
  }
  const closeBtn = document.getElementById("adv-detail-close");
  if (closeBtn) {
    closeBtn.addEventListener("click", () => {
      selectedSpotId = null;
      detailRoot.innerHTML = "";
    });
  }
  const copyBtn = document.getElementById("adv-copy-address");
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      const addr = copyBtn.getAttribute("data-address") || "";
      try {
        await navigator.clipboard.writeText(addr);
        copyBtn.textContent = "✅ コピーしました";
      } catch {
        copyBtn.textContent = addr;
      }
    });
  }
  if (scrollToDetail && spot) {
    detailRoot.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

function clearMarkers() {
  for (const m of advMarkers) m.remove();
  advMarkers = [];
}

function renderMapMarkers() {
  if (!advMap || !window.maplibregl) return;
  clearMarkers();
  const spots = getFilteredSpots();
  for (const spot of spots) {
    const st = getSpotStatus(spot);
    const cm = categoryMeta(spot.catId);
    const pin = document.createElement("button");
    pin.type = "button";
    pin.setAttribute("aria-label", `${spot.name}（${st.label}）`);
    pin.style.cssText =
      "display:flex;flex-direction:column;align-items:center;border:none;background:transparent;padding:0;cursor:pointer;";
    pin.innerHTML = `
      <div style="position:relative;width:44px;height:44px;border-radius:50%;background:#ffffff;border:3px solid ${st.color};box-shadow:0 4px 10px rgba(15,23,42,0.28);display:flex;align-items:center;justify-content:center;overflow:hidden;">
        ${
          spot.storeType === "panel"
            ? `<img src="${esc(spot.charImg)}" alt="" style="width:38px;height:38px;object-fit:contain;">`
            : `<span style="font-size:20px;line-height:1;">${cm.icon}</span>`
        }
      </div>
      <span style="margin-top:-10px;position:relative;z-index:2;font-size:11px;background:${st.bg};color:${st.color};border:1.5px solid #fff;border-radius:999px;padding:0 5px;font-weight:900;box-shadow:0 2px 4px rgba(0,0,0,0.16);">${st.badge}</span>
      <span style="margin-top:2px;font-size:10px;font-weight:900;color:#0f172a;background:rgba(255,255,255,0.92);padding:1px 5px;border-radius:6px;white-space:nowrap;max-width:110px;overflow:hidden;text-overflow:ellipsis;box-shadow:0 1px 3px rgba(0,0,0,0.15);">${esc(spot.name)}</span>
    `;
    pin.addEventListener("click", (e) => {
      e.stopPropagation();
      selectSpot(spot.storeId, true);
    });
    const marker = new window.maplibregl.Marker({ element: pin, anchor: "bottom" })
      .setLngLat([spot.longitude, spot.latitude])
      .addTo(advMap);
    advMarkers.push(marker);
  }

  if (userCoords) {
    const meEl = document.createElement("div");
    meEl.style.cssText =
      "width:18px;height:18px;border-radius:50%;background:#2563eb;border:3px solid #ffffff;box-shadow:0 0 0 6px rgba(37,99,235,0.25);";
    const meMarker = new window.maplibregl.Marker({ element: meEl }).setLngLat([userCoords.lng, userCoords.lat]).addTo(advMap);
    advMarkers.push(meMarker);
  }
}

async function mountAdventureMapCanvas() {
  // フォルダ「ご縁ガール」の正式マップ（../goen-map/）を iframe で直接表示するため追加のMapLibre初期化は不要
  const frame = document.getElementById("adv-goen-map-frame");
  if (frame && !frame.getAttribute("src")) {
    frame.setAttribute("src", "../goen-map/?v=20261229_6towns_v1");
  }
}

function renderAdventureScreen() {
  const root = document.getElementById("adventure-map-root");
  if (!root) return;

  const level = gameData?.adventure?.progress?.level || gameData?.rank?.level || 1;
  const rankTitle = gameData?.adventure?.progress?.title || gameData?.rank?.title || "パネル探検ビギナー";
  const gamePoints = Number(gameData?.pointSystem?.gamePoints?.balance) || 0;
  const purchasePoints = Number(gameData?.pointSystem?.purchasePoints?.balance) || 0;
  const seasonalEvent = gameData?.adventure?.seasonalEvent || { title: "那須エリア周遊シーズン", period: "" };
  const missions = gameData?.adventure?.missions || [];
  const recommended = getRecommendedSpots();
  const regionsCatalog = Array.isArray(gameData?.availableRegions) && gameData.availableRegions.length
    ? gameData.availableRegions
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
  const regionSettings = gameData?.regionSettings && typeof gameData.regionSettings === "object" ? gameData.regionSettings : {};
  const activeRegionId = gameData?.activeRegionId || Object.keys(regionSettings)[0] || "nasushiobara";
  const activeRegionObj = regionSettings[activeRegionId] || {
    regionId: activeRegionId,
    regionName: regionsCatalog.find((r) => r.regionId === activeRegionId)?.regionName || "那須塩原市",
    mode: gameData?.mode || "local",
    travelStay: gameData?.travelStay || null,
  };
  const mode = activeRegionObj.mode || gameData?.mode || "local";
  const travel = mode === "travel" ? (activeRegionObj.travelStay || gameData?.travelStay || null) : (gameData?.travelStay || null);
  const savedRegions = Object.values(regionSettings);

  root.innerHTML = `
    <!-- A. 上部ヘッダー（会員名なし・地元/旅行モード切替と説明・2ポイント残高） -->
    <div style="background:linear-gradient(135deg,#ec4899 0%,#a855f7 52%,#38bdf8 100%);border-radius:20px;padding:14px;color:#ffffff;box-shadow:0 8px 22px rgba(168,85,247,0.22);margin-bottom:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
        <img src="../assets/touch/en-musubi-logo-transparent.png" alt="縁musubi" style="height:28px;width:auto;background:rgba(255,255,255,0.94);border-radius:8px;padding:2px 6px;">
        <button type="button" id="adv-back-to-top" style="font-size:11.5px;font-weight:900;color:#ffffff;background:rgba(15,23,42,0.3);border:1px solid rgba(255,255,255,0.4);padding:5px 11px;border-radius:999px;cursor:pointer;">← トップへ戻る</button>
      </div>
      <h1 style="margin:0;font-size:21px;font-weight:900;line-height:1.25;letter-spacing:0.02em;">🗺️ 那須エリア冒険マップ</h1>
      <p style="margin:4px 0 10px;font-size:12.5px;font-weight:700;opacity:0.96;">紬しおりと一緒に、那須の新しい魅力を発見しよう！</p>

      <!-- 地域別 地元モード・旅行モード選択ボタンと説明（複数地域対応・会員名欄の代わり） -->
      <div style="background:rgba(255,255,255,0.96);color:#0f172a;border-radius:14px;padding:10px;margin-bottom:8px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px;flex-wrap:wrap;">
          <label for="adv-region-select" style="font-size:11px;font-weight:900;color:#0369a1;">📍 対象地域（複数地域設定可）</label>
          <select id="adv-region-select" style="padding:4px 8px;border-radius:8px;border:1.5px solid #0284c7;background:#fff;font-size:11.5px;font-weight:900;color:#0f172a;">
            ${regionsCatalog
              .map((r) => {
                const reg = regionSettings[r.regionId];
                const tag = reg ? `（${reg.mode === "travel" ? "旅行" : "地元"}）` : "";
                return `<option value="${esc(r.regionId)}" ${r.regionId === activeRegionId ? "selected" : ""}>${esc(r.regionName)}${tag}</option>`;
              })
              .join("")}
          </select>
        </div>
        ${
          savedRegions.length > 1
            ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px;">
                ${savedRegions
                  .map(
                    (rs) => `<button type="button" data-adv-switch-region="${esc(rs.regionId)}" style="padding:3px 8px;border-radius:999px;border:1px solid ${
                      rs.regionId === activeRegionId ? "#0284c7" : "#cbd5e1"
                    };background:${rs.regionId === activeRegionId ? "#0284c7" : "#f8fafc"};color:${
                      rs.regionId === activeRegionId ? "#fff" : "#334155"
                    };font-size:10px;font-weight:900;cursor:pointer;">${rs.mode === "travel" ? "🧳" : "🏡"}${esc(rs.regionName)}</button>`
                  )
                  .join("")}
              </div>`
            : ""
        }
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px;">
          <button type="button" id="adv-mode-local" style="padding:8px 6px;border-radius:10px;border:2px solid ${
            mode === "local" ? "#0284c7" : "#cbd5e1"
          };background:${mode === "local" ? "#e0f2fe" : "#ffffff"};color:${
            mode === "local" ? "#0369a1" : "#475569"
          };font-size:12px;font-weight:900;cursor:pointer;">🏡 地元モード${mode === "local" ? "（選択中）" : ""}</button>
          <button type="button" id="adv-mode-travel" style="padding:8px 6px;border-radius:10px;border:2px solid ${
            mode === "travel" ? "#ec4899" : "#cbd5e1"
          };background:${mode === "travel" ? "#fdf2f8" : "#ffffff"};color:${
            mode === "travel" ? "#be185d" : "#475569"
          };font-size:12px;font-weight:900;cursor:pointer;">🧳 旅行モード${mode === "travel" ? "（選択中）" : ""}</button>
        </div>
        <p style="margin:0;font-size:11px;color:#475569;line-height:1.5;">
          ${
            mode === "travel"
              ? travel?.checkInDate
                ? `🧳 <strong>${esc(activeRegionObj.regionName)}（旅行モード）</strong>：宿泊期間に合わせてポイント獲得＆冒険プランを提案します。`
                : `🧳 <strong>${esc(activeRegionObj.regionName)}（旅行モード）</strong>：下のチェックイン日〜チェックアウト日を登録して、滞在中の冒険を楽しめます。`
              : `🏡 <strong>${esc(activeRegionObj.regionName)}（地元モード）</strong>：居住地・勤務先・生活圏として複数地域登録OK。毎日パネルチェックイン（100P）やレシート登録（5%）でコツコツ貯められます。`
          }
        </p>
        ${
          mode === "travel"
            ? `<form id="adv-travel-inline-form" style="margin-top:8px;padding-top:8px;border-top:1px solid #fbcfe8;display:grid;gap:6px;">
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                  <label style="font-size:11px;font-weight:800;color:#831843;">
                    チェックイン日
                    <input id="adv-stay-checkin" type="date" value="${esc(travel?.checkInDate || gameData?.season?.today || "")}" required style="width:100%;margin-top:2px;padding:6px;border-radius:8px;border:1px solid #f472b6;font-size:12px;">
                  </label>
                  <label style="font-size:11px;font-weight:800;color:#831843;">
                    チェックアウト日
                    <input id="adv-stay-checkout" type="date" value="${esc(travel?.checkOutDate || travel?.checkInDate || gameData?.season?.today || "")}" required style="width:100%;margin-top:2px;padding:6px;border-radius:8px;border:1px solid #f472b6;font-size:12px;">
                  </label>
                </div>
                <input id="adv-stay-hotel" type="text" maxlength="60" value="${esc(travel?.hotelName || "")}" placeholder="宿泊施設名（例：那須ミッドシティホテル）" style="width:100%;padding:6px 8px;border-radius:8px;border:1px solid #f472b6;font-size:12px;">
                <button type="submit" style="padding:8px;border:none;border-radius:999px;background:linear-gradient(135deg,#ec4899,#db2777);color:#fff;font-size:12px;font-weight:900;cursor:pointer;">🧳 この宿泊日程を登録する</button>
                <p id="adv-travel-feedback" role="status" hidden style="margin:0;font-size:11.5px;font-weight:800;color:#15803d;text-align:center;"></p>
              </form>`
            : ""
        }
      </div>

      <!-- 現在のレベル・ゲームポイント・購入ポイント（既存2ポイント枠） -->
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;background:rgba(255,255,255,0.95);color:#0f172a;border-radius:14px;padding:8px 10px;text-align:center;margin-bottom:7px;">
        <div>
          <div style="font-size:10px;color:#64748b;font-weight:800;">現在のレベル</div>
          <div style="font-size:13px;font-weight:900;color:#7e22ce;">Lv.${esc(level)}</div>
          <div style="font-size:9.5px;color:#64748b;font-weight:700;">${esc(rankTitle)}</div>
        </div>
        <div>
          <div style="font-size:10px;color:#be185d;font-weight:800;">🎮 ゲームP</div>
          <div style="font-size:15px;font-weight:900;color:#db2777;">${esc(gamePoints.toLocaleString())} P</div>
          <div style="font-size:9px;color:#64748b;">カード・ガチャ用</div>
        </div>
        <div>
          <div style="font-size:10px;color:#b45309;font-weight:800;">🛒 購入P</div>
          <div style="font-size:15px;font-weight:900;color:#d97706;">${esc(purchasePoints.toLocaleString())} P</div>
          <div style="font-size:9px;color:#64748b;">商品割引券用</div>
        </div>
      </div>

      <!-- 地域貢献スコア（ポイントとは完全分離の別枠・交換/換金不可）＋ 3階層冒険サマリー -->
      <div style="background:rgba(236,253,245,0.96);color:#065f46;border-radius:12px;padding:8px 10px;border:1.5px solid #6ee7b7;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
          <div>
            <div style="font-size:10.5px;font-weight:900;">🤝 地域貢献スコア（ポイント別管理・交換不可）</div>
            <div style="font-size:9.5px;color:#047857;">ランキング評価専用｜紹介縁・地域協力で加算</div>
          </div>
          <strong style="font-size:15px;color:#059669;white-space:nowrap;">${esc(
            (Number(adventureStateData?.contribution?.totalScore) || 0).toLocaleString()
          )} pt</strong>
        </div>
        ${
          adventureStateData?.isTravelBefore
            ? `<div style="margin-top:6px;padding:6px 8px;border-radius:8px;background:#fffbeb;border:1px solid #f59e0b;color:#92400e;font-size:10.5px;font-weight:800;line-height:1.45;">
                📖 旅行前モード：プロローグ閲覧・ルート予習が可能です（※現地訪問までポイント・現地限定手がかりは取得不可）。
              </div>`
            : ""
        }
        <div style="margin-top:6px;display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;font-size:10.5px;">
          <span>🗝️ 個人 ${esc(adventureStateData?.tiers?.individual?.solvedCount || 0)}/${esc(
            adventureStateData?.tiers?.individual?.totalCount || 0
          )} ｜ 🌍 地域 ${adventureStateData?.tiers?.regional?.myClaimed ? "達成" : "協力中"} ｜ 👑 全国 ${
            adventureStateData?.tiers?.national?.finalMysteryUnlocked ? "解放" : "協力待ち"
          }</span>
          <a href="#game" data-adv-go-tab="adventure3" style="padding:4px 9px;border-radius:999px;background:#059669;color:#fff;font-size:10.5px;font-weight:900;text-decoration:none;white-space:nowrap;">🏆 3階層冒険・紹介縁へ →</a>
        </div>
      </div>
    </div>

    <!-- 地域別ご縁ガール一覧（那須エリア冒険マップの上部ヘッダー直下） -->
    <div id="adv-prefecture-girls-root" class="panel" style="margin-bottom:12px;background:linear-gradient(155deg,#fff5f8 0%,#ffffff 55%,#f0f9ff 100%);border:2px solid #fbcfe8;"></div>

    <!-- マップの上：ポイント取得（チェックイン・支払い5%レシート）・ガチャ・割引券・キャラ図鑑 -->
    <div class="panel" style="padding:11px;margin-bottom:12px;border:2px solid #f59e0b;background:linear-gradient(180deg,#fffbeb 0%,#ffffff 100%);">
      <div style="font-size:12.5px;font-weight:900;color:#92400e;margin-bottom:8px;">🪙 ポイントを貯める・使う（マップの上からすぐ操作）</div>
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:7px;margin-bottom:7px;">
        <a href="#game" data-adv-go-tab="dex" style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:10px 6px;border-radius:12px;background:linear-gradient(135deg,#ec4899,#db2777);color:#fff;text-decoration:none;text-align:center;box-shadow:0 4px 10px rgba(219,39,119,0.22);">
          <strong style="font-size:13px;">📍 チェックイン</strong>
          <span style="font-size:10px;opacity:0.95;">設置店 初回${esc(getPointRules().panel.firstVisitPoints)}P / 紹介店${esc(getPointRules().referral.firstVisitPoints)}P</span>
        </a>
        <a href="#game" data-adv-go-tab="receipt" style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:10px 6px;border-radius:12px;background:linear-gradient(135deg,#f59e0b,#ea580c);color:#fff;text-decoration:none;text-align:center;box-shadow:0 4px 10px rgba(234,88,12,0.22);">
          <strong style="font-size:13px;">🧾 支払い5%ポイント</strong>
          <span style="font-size:10px;opacity:0.95;">レシート撮影で購入P獲得</span>
        </a>
        <a href="#game" data-adv-go-tab="gacha" style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:10px 6px;border-radius:12px;background:linear-gradient(135deg,#8b5cf6,#6366f1);color:#fff;text-decoration:none;text-align:center;box-shadow:0 4px 10px rgba(99,102,241,0.22);">
          <strong style="font-size:13px;">🎰 ポイントガチャ</strong>
          <span style="font-size:10px;opacity:0.95;">ゲームP 200Pで抽選</span>
        </a>
        <a href="#game" data-adv-go-tab="vouchers" style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:10px 6px;border-radius:12px;background:linear-gradient(135deg,#059669,#0d9488);color:#fff;text-decoration:none;text-align:center;box-shadow:0 4px 10px rgba(5,150,105,0.22);">
          <strong style="font-size:13px;">🎟️ 商品割引券</strong>
          <span style="font-size:10px;opacity:0.95;">購入Pで店舗割引券と交換</span>
        </a>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-bottom:7px;">
        <a href="#game" data-adv-go-tab="mystery" style="display:flex;align-items:center;justify-content:center;gap:4px;padding:9px 6px;border-radius:10px;background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#ffffff;font-size:12px;font-weight:900;text-decoration:none;box-shadow:0 3px 8px rgba(79,70,229,0.22);">🔍 謎解き・第${esc(gameData?.mystery?.currentChapterNo || 1)}章</a>
        <a href="#game" data-adv-go-tab="national" style="display:flex;align-items:center;justify-content:center;gap:4px;padding:9px 6px;border-radius:10px;background:linear-gradient(135deg,#0284c7,#0ea5e9);color:#ffffff;font-size:12px;font-weight:900;text-decoration:none;box-shadow:0 3px 8px rgba(2,132,199,0.22);">💎 全国イベント・サポーター</a>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;">
        <a href="#game" data-adv-go-tab="dex" style="display:flex;align-items:center;justify-content:center;gap:4px;padding:8px;border-radius:10px;background:#fdf2f8;border:1.5px solid #fbcfe8;color:#9d174d;font-size:12px;font-weight:900;text-decoration:none;">👧 キャラ図鑑を見る</a>
        <a href="#game" data-adv-go-tab="ranking" style="display:flex;align-items:center;justify-content:center;gap:4px;padding:8px;border-radius:10px;background:#fef3c7;border:1.5px solid #fde68a;color:#92400e;font-size:12px;font-weight:900;text-decoration:none;">👑 4部門ランキング</a>
      </div>
    </div>

    <!-- B. 紬しおりの案内（正規画像を無改変で使用） -->
    <div style="display:grid;grid-template-columns:92px 1fr;gap:10px;align-items:end;background:linear-gradient(145deg,#fff5f8 0%,#ffffff 60%,#f0f9ff 100%);border:2px solid #fbcfe8;border-radius:18px;padding:12px 12px 10px;margin-bottom:12px;box-shadow:0 4px 14px rgba(236,72,153,0.1);">
      <div style="text-align:center;">
        <img src="../assets/tsumugi-shiori.png" alt="縁musubi専属秘書 紬しおり" style="width:90px;height:118px;object-fit:contain;object-position:bottom center;display:block;margin:0 auto;">
        <span style="display:inline-block;margin-top:2px;font-size:10px;font-weight:900;color:#be185d;background:#fce7f3;padding:1px 7px;border-radius:999px;">専属秘書 紬しおり</span>
      </div>
      <div>
        <div style="position:relative;background:#ffffff;border:1.5px solid #f472b6;border-radius:14px;padding:10px 12px;font-size:13px;color:#1e293b;font-weight:700;line-height:1.6;box-shadow:0 2px 8px rgba(236,72,153,0.08);">
          ${
            mode === "travel" && travel?.checkInDate
              ? `「旅行モード（${esc(travel.checkInDate)}〜${esc(travel.checkOutDate)}）ですね！まずは<strong>設置店1店舗＋紹介店1店舗</strong>の組み合わせで巡ると、第2章の謎が一気に進みますよ！」`
              : `「こんにちは！いよいよ那須の冒険が始まります。おいしい食べ物、楽しい場所、素敵な出会いを探しに行きましょう！」`
          }
        </div>
        <p style="margin:7px 0 0;font-size:12px;font-weight:900;color:#7e22ce;">✨ まずは気になるスポットを選んでみてください！</p>
      </div>
    </div>

    <!-- C. 那須エリア冒険マップ（フォルダ「ご縁ガール」の正式GO!!縁マップを使用） -->
    <div class="panel" style="padding:10px;margin-bottom:12px;border:2px solid #bae6fd;background:#ffffff;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
        <div>
          <strong style="font-size:14.5px;color:#0f172a;">🗺️ 那須エリア冒険マップ（GO!!縁マップ）</strong>
          <div style="font-size:11px;color:#7e22ce;font-weight:800;">✨ 開催中：${esc(seasonalEvent.title)}｜絵本3D・ジオラマ・アニメ2D対応</div>
        </div>
        <a href="#map" style="padding:6px 11px;border-radius:999px;background:#0284c7;color:#fff;font-size:11.5px;font-weight:900;text-decoration:none;">⛶ 全画面で開く</a>
      </div>

      <!-- フォルダ「ご縁ガール」の正式マップ（../goen-map/）を埋め込み -->
      <div id="adv-map-canvas" style="width:100%;height:560px;border-radius:14px;overflow:hidden;border:1.5px solid #cbd5e1;background:#fff6e7;">
        <iframe id="adv-goen-map-frame" src="../goen-map/?v=20261229_6towns_v1" title="GO!!縁マップ 街歩きマップ" allow="geolocation 'self'; camera 'self'" referrerpolicy="no-referrer" style="width:100%;height:100%;border:0;display:block;"></iframe>
      </div>

      <!-- D. スポット詳細パネル -->
      <div id="adv-spot-detail-root"></div>
    </div>

    <!-- E. 今日のミッション -->
    <div class="panel" style="margin-bottom:12px;border:2px solid #fbcfe8;background:linear-gradient(180deg,#fff5f8 0%,#ffffff 100%);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <h2 style="margin:0;font-size:15.5px;color:#9d174d;">🚩 今日のミッション</h2>
        <span style="font-size:11px;font-weight:800;color:#be185d;background:#fce7f3;padding:2px 9px;border-radius:999px;">ゲームポイント獲得</span>
      </div>
      <div style="display:grid;gap:8px;">
        ${missions
          .map(
            (m) => `
          <div style="background:#ffffff;border:1.5px solid ${m.completed ? "#86efac" : "#fbcfe8"};border-radius:12px;padding:10px 12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <strong style="font-size:13.5px;color:#0f172a;">${m.completed ? "✅" : "🚩"} ${esc(m.title)}</strong>
              <span style="font-size:12px;font-weight:900;color:#db2777;white-space:nowrap;">報酬 ${esc(m.rewardGamePoints)}P</span>
            </div>
            <p style="margin:4px 0 6px;font-size:12px;color:#475569;">${esc(m.conditionText)}</p>
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;font-weight:800;">
              <span style="color:#0369a1;">進捗：${esc(m.progress)} / ${esc(m.target)}</span>
              <span style="color:${m.completed ? "#15803d" : "#64748b"};">${m.completed ? "達成！" : "挑戦中"}</span>
            </div>
          </div>`
          )
          .join("")}
      </div>
    </div>

    <!-- F. さあ、どれで楽しむ？（9つのご縁をタップ！ ※GO縁マップを削除し、ご縁フォトを配置） -->
    <div class="panel" style="margin-bottom:12px;border:2px solid #ddd6fe;background:linear-gradient(180deg,#f5f3ff 0%,#ffffff 100%);">
      <div class="play-heading" style="margin-top:0;">
        <h2>さあ、どれで楽しむ？</h2>
        <span>9つのご縁をタップ！</span>
      </div>
      <div id="adv-nine-tiles-root" class="content-buttons" aria-label="9つのコンテンツ"></div>
    </div>

    <!-- 控えめな有料プラン案内（冒険の邪魔をしない配置） -->
    <div class="panel" style="margin-bottom:12px;padding:12px 14px;border:1.5px solid #fbcfe8;background:linear-gradient(135deg,#fff5f8 0%,#ffffff 100%);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
      <div style="min-width:180px;flex:1;">
        <strong style="display:block;font-size:13.5px;color:#9d174d;">✨ もっと縁musubiを楽しもう！</strong>
        <span style="font-size:11.5px;color:#475569;line-height:1.5;">有料会員なら、ご縁トークやご縁占い・ご縁フォトの装飾がもっと楽しめます。</span>
      </div>
      <a href="#plans" style="padding:8px 14px;border-radius:999px;background:linear-gradient(135deg,#ec4899,#db2777);color:#fff;font-size:12px;font-weight:900;text-decoration:none;white-space:nowrap;">プラン＆特典を見る →</a>
    </div>
  `;

  // 地域別ご縁ガール一覧＆9つのご縁をタップ！を描画
  if (typeof window.renderGoenPrefectureGirls === "function") {
    window.renderGoenPrefectureGirls();
  }
  const nineTilesRoot = document.getElementById("adv-nine-tiles-root");
  if (nineTilesRoot && typeof window.renderGoenNineTiles === "function") {
    window.renderGoenNineTiles(nineTilesRoot);
  }

  // イベント接続
  const backBtn = document.getElementById("adv-back-to-top");
  if (backBtn) {
    backBtn.addEventListener("click", () => {
      if (typeof window.openGoenTitleSplash === "function") {
        window.openGoenTitleSplash();
      } else {
        location.hash = "#home";
      }
    });
  }

  const regionSelect = document.getElementById("adv-region-select");
  const getAdvSelectedRegionId = () => regionSelect?.value || activeRegionId || "nasushiobara";
  const getAdvSelectedRegionName = (rid) =>
    regionsCatalog.find((r) => r.regionId === rid)?.regionName || regionSettings[rid]?.regionName || rid;

  const switchAdvRegion = async (targetRegionId) => {
    const nextRegions = { ...regionSettings };
    if (!nextRegions[targetRegionId]) {
      nextRegions[targetRegionId] = {
        regionId: targetRegionId,
        regionName: getAdvSelectedRegionName(targetRegionId),
        mode: "local",
        reason: "",
        travelStay: null,
        updatedAt: Date.now(),
      };
    }
    const target = nextRegions[targetRegionId];
    saveLocalModeOverride(target.mode, target.travelStay || null, targetRegionId, nextRegions);
    if (gameData) {
      gameData = {
        ...gameData,
        activeRegionId: targetRegionId,
        activeRegion: target,
        regionSettings: nextRegions,
        mode: target.mode,
        travelStay: target.travelStay || gameData.travelStay || null,
      };
    }
    const token = await getAuthToken();
    if (token) {
      try {
        const r = await fetch("/api/member-app/game/mode", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
          body: JSON.stringify({ action: "switch_region", regionId: targetRegionId }),
        });
        if (r.ok) gameData = await r.json();
        const advR = await fetch(`/api/member-app/game/adventure/state?regionId=${encodeURIComponent(targetRegionId)}`, {
          headers: { Authorization: "Bearer " + token },
          cache: "no-store",
        });
        if (advR.ok) adventureStateData = await advR.json();
      } catch {}
    }
    renderAdventureScreen();
    mountAdventureMapCanvas();
  };

  if (regionSelect) {
    regionSelect.addEventListener("change", () => switchAdvRegion(regionSelect.value));
  }
  root.querySelectorAll("[data-adv-switch-region]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const rid = btn.getAttribute("data-adv-switch-region");
      if (rid) switchAdvRegion(rid);
    });
  });

  const modeLocalBtn = document.getElementById("adv-mode-local");
  if (modeLocalBtn) {
    modeLocalBtn.addEventListener("click", async () => {
      const targetRegionId = getAdvSelectedRegionId();
      const targetRegionName = getAdvSelectedRegionName(targetRegionId);
      const nextRegions = { ...regionSettings };
      nextRegions[targetRegionId] = {
        regionId: targetRegionId,
        regionName: targetRegionName,
        mode: "local",
        reason: "居住地・生活圏",
        travelStay: null,
        updatedAt: Date.now(),
      };
      saveLocalModeOverride("local", gameData?.travelStay || null, targetRegionId, nextRegions);
      if (gameData) {
        gameData = {
          ...gameData,
          activeRegionId: targetRegionId,
          activeRegion: nextRegions[targetRegionId],
          regionSettings: nextRegions,
          mode: "local",
        };
      }
      const token = await getAuthToken();
      if (token) {
        try {
          const r = await fetch("/api/member-app/game/mode", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
            body: JSON.stringify({ regionId: targetRegionId, mode: "local" }),
          });
          if (r.ok) gameData = await r.json();
        } catch {}
      }
      renderAdventureScreen();
      mountAdventureMapCanvas();
    });
  }

  const modeTravelBtn = document.getElementById("adv-mode-travel");
  if (modeTravelBtn) {
    modeTravelBtn.addEventListener("click", async () => {
      const targetRegionId = getAdvSelectedRegionId();
      const targetRegionName = getAdvSelectedRegionName(targetRegionId);
      const today = gameData?.season?.today || new Date().toISOString().slice(0, 10);
      const nextStay =
        regionSettings[targetRegionId]?.travelStay ||
        gameData?.travelStay ||
        { checkInDate: today, checkOutDate: today, hotelName: "" };
      const nextRegions = { ...regionSettings };
      nextRegions[targetRegionId] = {
        regionId: targetRegionId,
        regionName: targetRegionName,
        mode: "travel",
        reason: "観光・旅行",
        travelStay: nextStay,
        updatedAt: Date.now(),
      };
      saveLocalModeOverride("travel", nextStay, targetRegionId, nextRegions);
      if (gameData) {
        gameData = {
          ...gameData,
          activeRegionId: targetRegionId,
          activeRegion: nextRegions[targetRegionId],
          regionSettings: nextRegions,
          mode: "travel",
          travelStay: nextStay,
        };
      }
      const token = await getAuthToken();
      if (token) {
        try {
          const r = await fetch("/api/member-app/game/mode", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
            body: JSON.stringify({
              regionId: targetRegionId,
              mode: "travel",
              checkInDate: nextStay.checkInDate,
              checkOutDate: nextStay.checkOutDate,
              hotelName: nextStay.hotelName || "",
            }),
          });
          if (r.ok) gameData = await r.json();
        } catch {}
      }
      renderAdventureScreen();
      mountAdventureMapCanvas();
    });
  }

  const travelInlineForm = document.getElementById("adv-travel-inline-form");
  if (travelInlineForm) {
    travelInlineForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const targetRegionId = getAdvSelectedRegionId();
      const targetRegionName = getAdvSelectedRegionName(targetRegionId);
      const checkInDate = document.getElementById("adv-stay-checkin")?.value || "";
      const checkOutDate = document.getElementById("adv-stay-checkout")?.value || "";
      const hotelName = document.getElementById("adv-stay-hotel")?.value?.trim() || "";
      const fb = document.getElementById("adv-travel-feedback");
      if (!checkInDate || !checkOutDate || checkOutDate < checkInDate) {
        if (fb) {
          fb.style.color = "#b91c1c";
          fb.textContent = "チェックアウト日はチェックイン日以降を選んでください。";
          fb.hidden = false;
        }
        return;
      }
      const nextStay = { checkInDate, checkOutDate, hotelName: hotelName || "宿泊施設", active: true };
      const nextRegions = { ...regionSettings };
      nextRegions[targetRegionId] = {
        regionId: targetRegionId,
        regionName: targetRegionName,
        mode: "travel",
        reason: "観光・旅行",
        travelStay: nextStay,
        updatedAt: Date.now(),
      };
      saveLocalModeOverride("travel", nextStay, targetRegionId, nextRegions);
      if (gameData) {
        gameData = {
          ...gameData,
          activeRegionId: targetRegionId,
          activeRegion: nextRegions[targetRegionId],
          regionSettings: nextRegions,
          mode: "travel",
          travelStay: nextStay,
        };
      }
      const token = await getAuthToken();
      if (token) {
        try {
          const r = await fetch("/api/member-app/game/mode", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
            body: JSON.stringify({ regionId: targetRegionId, mode: "travel", checkInDate, checkOutDate, hotelName }),
          });
          if (r.ok) gameData = await r.json();
        } catch {}
      }
      renderAdventureScreen();
      mountAdventureMapCanvas();
      const fbAfter = document.getElementById("adv-travel-feedback");
      if (fbAfter) {
        fbAfter.style.color = "#15803d";
        fbAfter.textContent = `✅ 「${targetRegionName}」を旅行モードで登録しました（${checkInDate}〜${checkOutDate}）`;
        fbAfter.hidden = false;
      }
    });
  }

  root.querySelectorAll("[data-adv-go-tab]").forEach((link) => {
    link.addEventListener("click", (e) => {
      const tab = link.getAttribute("data-adv-go-tab");
      if (tab && typeof window.openGoenGameTab === "function") {
        e.preventDefault();
        window.openGoenGameTab(tab);
      }
    });
  });

  root.querySelectorAll("[data-adv-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeCategory = btn.getAttribute("data-adv-cat") || "all";
      renderAdventureScreen();
      mountAdventureMapCanvas();
    });
  });

  root.querySelectorAll("[data-adv-open-spot]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sid = btn.getAttribute("data-adv-open-spot");
      if (sid) selectSpot(sid, true);
    });
  });

  const locateBtn = document.getElementById("adv-locate-btn");
  if (locateBtn) {
    locateBtn.addEventListener("click", () => {
      const msg = document.getElementById("adv-gps-msg");
      if (!navigator.geolocation) {
        if (msg) msg.textContent = "お使いのブラウザでは位置情報を取得できません。各スポットの住所・Googleマップ案内をご利用ください。";
        return;
      }
      if (msg) msg.textContent = "現在地を取得しています…";
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          userCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          if (msg) msg.textContent = "✅ 現在地を取得しました！おすすめスポットに距離を表示しています。";
          renderAdventureScreen();
          mountAdventureMapCanvas();
        },
        () => {
          if (msg) msg.textContent = "位置情報が許可されませんでした。スポット詳細の「Googleマップで経路」または住所コピーをご利用ください。";
        },
        { enableHighAccuracy: false, timeout: 8000 }
      );
    });
  }

  if (selectedSpotId) {
    selectSpot(selectedSpotId, false);
  }
}

function isAdventureActiveHash() {
  return !location.hash || location.hash === "#home" || location.hash === "#adventure-map";
}

async function openAdventureMapIfActive() {
  if (!isAdventureActiveHash()) return;
  const root = document.getElementById("adventure-map-root");
  if (!root) return;
  await fetchAdventureData();
  renderAdventureScreen();
  await mountAdventureMapCanvas();
}

document.addEventListener("DOMContentLoaded", () => {
  openAdventureMapIfActive();
  window.addEventListener("hashchange", () => {
    if (isAdventureActiveHash()) {
      openAdventureMapIfActive();
    } else if (advMap) {
      advMap.remove();
      advMap = null;
    }
  });
});
