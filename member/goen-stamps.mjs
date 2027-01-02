/**
 * ご縁スタンプラリー（店舗別5個スタンプ管理 ＆ 完了特大キャラスタンプ保管ページ）
 * - チェックイン履歴（/api/goen-map/history）と設置店一覧（/api/goen-map/stores + store-overrides）を自動連動
 * - 各店舗ごとに5個のスタンプ枠を表示・管理
 * - 5個完了した店舗は、その店舗のキャラクターの「特大完了スタンプ」を獲得
 * - 「🏆 完了スタンプ保管ページ」に獲得した特大スタンプを横並びで保管・拡大鑑賞可能
 */

const STAMPS_PER_COMPLETE = 5;
const MAP_STORES_URL = "/api/goen-map/stores";
const STORE_OVERRIDES_URL = "/.netlify/functions/store-wallpaper?type=store-overrides";
const HISTORY_URL = "/api/goen-map/history";

let storesList = [];
let countsByStore = new Map(); // storeId -> { count: number, dates: string[], completedAt: string }
let activeSubTab = "book"; // "book" (店舗ごとの管理) | "vault" (完了スタンプ保管ページ)
let activePref = "";
let activeCity = "ALL";
let vaultPref = "ALL";
let vaultCity = "ALL";
let statusFilter = "ALL"; // "ALL" | "IN_PROGRESS" | "COMPLETE"
let searchQuery = "";
let previewSampleMode = false;
let isLoading = false;
let isLoggedIn = false;

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parsePrefArea(addr) {
  const s = String(addr || "").trim();
  const pm = s.match(/^(東京都|北海道|(?:京都|大阪)府|.{2,3}県)/);
  const prefecture = pm ? pm[1] : "その他";
  const rest = pm ? s.slice(prefecture.length) : s;
  const mm = rest.match(/^([^0-9０-９\-－\s]+?[市区町村郡](?:[^0-9０-９\-－\s]+?[町村])?)/);
  let municipality = mm ? mm[1] : "";
  if (municipality.includes("郡")) {
    const sub = municipality.split("郡")[1];
    if (sub) municipality = sub;
  }
  return { prefecture, municipality };
}

function resolveCharImg(store) {
  const sid = String(store?.storeId || "").trim().toUpperCase();
  if (sid === "C004") return "img/main-otawara-chika.png?v=20270102";
  if (sid === "C005") return "img/char-c005-nasuraizu.png?v=20270102";
  if (sid === "C006") return "img/char-c006-nasuyama.png?v=20270102";
  if (sid === "C007") return "img/char-c007-nonnonya.png?v=20270102";
  let raw = String(store?.characterIconUrl || "").trim();
  if (!raw) return "../assets/karino-milk.png";
  if (raw.startsWith("https://goengirl.com/")) {
    raw = raw.slice("https://goengirl.com".length);
  }
  if (raw.startsWith("http://") || raw.startsWith("https://") || raw.startsWith("/") || raw.startsWith("data:")) {
    return raw;
  }
  return `../${raw.replace(/^\.?\//, "")}`;
}

function formatShortDate(raw) {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw).slice(0, 10);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

async function fetchStores() {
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
    const area = parsePrefArea(s.address);
    list.push({
      storeId: s.storeId,
      storeName: s.name || s.storeId,
      charName: s.characterName || "店舗キャラクター",
      address: s.address || "",
      prefecture: area.prefecture,
      municipality: area.municipality,
      image: resolveCharImg(s),
    });
  }
  storesList = list;
  return list;
}

async function fetchMemberStampCounts() {
  const map = new Map();
  let user = null;
  try {
    if (window.firebase && typeof window.firebase.auth === "function") {
      user = window.firebase.auth().currentUser;
    }
  } catch (_) {}

  isLoggedIn = Boolean(user);
  if (!user) {
    countsByStore = map;
    return map;
  }

  try {
    const token = await user.getIdToken();
    const res = await fetch(HISTORY_URL, {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    });
    if (!res.ok) {
      countsByStore = map;
      return map;
    }
    const data = await res.json().catch(() => ({}));

    const addVisit = (storeId, dateRaw, explicitCount) => {
      const id = String(storeId || "").trim();
      if (!id) return;
      const cur = map.get(id) || { count: 0, dates: [], completedAt: "" };
      if (Number.isFinite(explicitCount) && explicitCount > cur.count) {
        cur.count = explicitCount;
      } else if (!Number.isFinite(explicitCount)) {
        cur.count += 1;
      }
      if (dateRaw) {
        const ds = formatShortDate(dateRaw);
        if (ds) cur.dates.push(ds);
      }
      if (cur.count >= STAMPS_PER_COMPLETE && !cur.completedAt) {
        cur.completedAt = cur.dates[STAMPS_PER_COMPLETE - 1] || cur.dates[cur.dates.length - 1] || formatShortDate(new Date());
      }
      map.set(id, cur);
    };

    // 1. 個別チェックイン履歴配列（checkins / history / visits）
    const visitArrays = [data.checkins, data.history, data.visits].filter(Array.isArray);
    for (const arr of visitArrays) {
      for (const item of arr) {
        if (!item) continue;
        const sid = item.storeId || item.store_id || item.shopId || item.id;
        addVisit(sid, item.checkedInAt || item.createdAt || item.date || item.timestamp);
      }
    }

    // 2. 店舗別サマリー配列（stamps）
    if (Array.isArray(data.stamps)) {
      for (const st of data.stamps) {
        if (!st) continue;
        const sid = st.storeId || st.store_id || st.shopId || st.wallpaper?.storeId;
        const explicitCount = Number(st.count ?? st.visitCount ?? st.checkinCount ?? st.stamps);
        if (Number.isFinite(explicitCount) && explicitCount > 0) {
          addVisit(sid, st.completedAt || st.lastCheckedInAt || st.updatedAt || st.earnedAt, explicitCount);
        } else if (!map.has(String(sid || "").trim())) {
          // 履歴配列がなくstampsレコード自体が1回分を表す場合
          addVisit(sid, st.earnedAt || st.checkedInAt || st.createdAt || st.date);
        }
      }
    }
  } catch (_) {}

  countsByStore = map;
  return map;
}

function getEffectiveCountMap() {
  if (!previewSampleMode) return countsByStore;
  // 見本プレビューモード（DBには書き込まない表示テスト専用）
  const demo = new Map(countsByStore);
  storesList.forEach((s, idx) => {
    if (idx === 0) {
      demo.set(s.storeId, { count: 5, dates: ["2026.11.01", "2026.11.05", "2026.11.10", "2026.11.15", "2026.11.20"], completedAt: "2026.11.20" });
    } else if (idx === 1) {
      demo.set(s.storeId, { count: 5, dates: ["2026.11.02", "2026.11.06", "2026.11.11", "2026.11.16", "2026.11.20"], completedAt: "2026.11.20" });
    } else if (idx === 2) {
      demo.set(s.storeId, { count: 5, dates: ["2026.11.03", "2026.11.08", "2026.11.12", "2026.11.17", "2026.11.20"], completedAt: "2026.11.20" });
    } else if (idx === 3) {
      demo.set(s.storeId, { count: 3, dates: ["2026.11.12", "2026.11.16", "2026.11.20"], completedAt: "" });
    } else if (idx === 4) {
      demo.set(s.storeId, { count: 1, dates: ["2026.11.19"], completedAt: "" });
    }
  });
  return demo;
}

function openBigStampModal(store, info) {
  let dialog = document.getElementById("goen-big-stamp-modal");
  if (!dialog) {
    dialog = document.createElement("div");
    dialog.id = "goen-big-stamp-modal";
    dialog.style.cssText = "position:fixed;inset:0;z-index:99998;background:rgba(15,23,42,0.82);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:18px;";
    dialog.onclick = (e) => {
      if (e.target === dialog) dialog.remove();
    };
    document.body.appendChild(dialog);
  }
  dialog.innerHTML = `
    <div style="background:linear-gradient(160deg,#fffbeb 0%,#fff 50%,#fff1f2 100%);border:4px solid #f59e0b;border-radius:24px;max-width:360px;width:100%;padding:22px 18px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,0.4);position:relative;">
      <button type="button" id="gs-modal-close" style="position:absolute;top:12px;right:12px;width:34px;height:34px;border-radius:999px;border:none;background:#f1f5f9;color:#334155;font-size:18px;font-weight:900;cursor:pointer;">✕</button>
      <div style="display:inline-block;background:linear-gradient(135deg,#f59e0b,#ea580c);color:#fff;font-size:11.5px;font-weight:900;padding:4px 14px;border-radius:999px;margin-bottom:12px;letter-spacing:0.04em;">
        🏆 5個完了 特大キャラクタースタンプ
      </div>
      <div style="width:220px;height:220px;margin:0 auto 12px;border-radius:999px;background:radial-gradient(circle,#fff 55%,#fef3c7 100%);border:5px double #dc2626;display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box;position:relative;box-shadow:0 8px 24px rgba(220,38,38,0.18);">
        <img src="${escapeHtml(store.image)}" alt="${escapeHtml(store.charName)}" style="max-width:100%;max-height:100%;object-fit:contain;">
        <span style="position:absolute;bottom:6px;right:6px;width:50px;height:50px;border-radius:999px;background:#dc2626;color:#fff;border:2px solid #fff;font-size:11px;font-weight:900;display:flex;align-items:center;justify-content:center;transform:rotate(-12deg);line-height:1.1;box-shadow:0 2px 8px rgba(0,0,0,0.25);">ご縁<br>満願</span>
      </div>
      <div style="font-size:17px;font-weight:900;color:#0f172a;margin-bottom:4px;">${escapeHtml(store.storeName)}</div>
      <div style="font-size:13.5px;font-weight:800;color:#b45309;margin-bottom:6px;">${escapeHtml(store.charName)}</div>
      <div style="font-size:12px;color:#64748b;margin-bottom:14px;">チェックイン ${info.count}回達成${info.completedAt ? ` ／ 完了日：${escapeHtml(info.completedAt)}` : ""}</div>
      <button type="button" id="gs-modal-ok" style="width:100%;background:linear-gradient(135deg,#f59e0b,#ec4899);color:#fff;border:none;border-radius:999px;padding:11px;font-size:14px;font-weight:900;cursor:pointer;">閉じる</button>
    </div>
  `;
  dialog.querySelector("#gs-modal-close").onclick = () => dialog.remove();
  dialog.querySelector("#gs-modal-ok").onclick = () => dialog.remove();
}

function renderStampsView() {
  const root = document.getElementById("stamps-rally-root");
  if (!root) return;

  const countMap = getEffectiveCountMap();
  let totalStamps = 0;
  const completedStores = [];

  for (const s of storesList) {
    const info = countMap.get(s.storeId) || { count: 0, dates: [], completedAt: "" };
    totalStamps += info.count;
    if (info.count >= STAMPS_PER_COMPLETE) {
      completedStores.push({ store: s, info });
    }
  }

  const prefs = [...new Set(storesList.map((s) => s.prefecture).filter(Boolean))];
  if (!activePref || (activePref !== "ALL" && !prefs.includes(activePref))) {
    activePref = prefs[0] || "ALL";
    activeCity = "ALL";
  }

  const prefStores = activePref === "ALL" ? storesList : storesList.filter((s) => s.prefecture === activePref);
  const cities = [...new Set(prefStores.map((s) => s.municipality || "その他"))];
  if (activeCity !== "ALL" && !cities.includes(activeCity)) {
    activeCity = "ALL";
  }

  const q = searchQuery.trim().toLowerCase();
  const filteredStores = prefStores.filter((s) => {
    const city = s.municipality || "その他";
    if (activeCity !== "ALL" && city !== activeCity) return false;
    const info = countMap.get(s.storeId) || { count: 0 };
    if (statusFilter === "COMPLETE" && info.count < STAMPS_PER_COMPLETE) return false;
    if (statusFilter === "IN_PROGRESS" && (info.count === 0 || info.count >= STAMPS_PER_COMPLETE)) return false;
    if (q && !s.storeName.toLowerCase().includes(q) && !s.charName.toLowerCase().includes(q) && !city.toLowerCase().includes(q)) return false;
    return true;
  });

  root.innerHTML = `
    <!-- サマリー ＆ ルール案内 -->
    <div class="panel" style="background:linear-gradient(135deg,#fffbeb 0%,#ffffff 55%,#fdf2f8 100%);border:1.5px solid #fcd34d;margin-bottom:12px;">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;">
        <div>
          <strong style="font-size:14.5px;color:#92400e;">🌸 店舗ごとに5個集めて「特大キャラスタンプ」をGET！</strong>
          <p style="margin:4px 0 0;font-size:12px;color:#64748b;line-height:1.5;">
            設置店でチェックインすると店舗スタンプが1個貯まります。5個完了すると、その店舗の大きなキャラクタースタンプが「保管ページ」に横並びで保管されます。
          </p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <span style="background:#fef3c7;color:#92400e;font-size:12px;font-weight:900;padding:5px 12px;border-radius:999px;border:1px solid #fbbf24;">🏆 完了 ${completedStores.length} 店舗</span>
          <span style="background:#fce7f3;color:#9d174d;font-size:12px;font-weight:900;padding:5px 12px;border-radius:999px;border:1px solid #f9a8d4;">🌸 合計 ${totalStamps} 個</span>
        </div>
      </div>

      ${!isLoggedIn && !previewSampleMode ? `
        <div style="background:#eff6ff;border:1px solid #93c5fd;border-radius:10px;padding:8px 12px;font-size:12px;color:#1e40af;font-weight:700;margin-bottom:10px;">
          💡 ログインすると、あなたのチェックイン実績と獲得スタンプが自動で反映されます。
        </div>
      ` : ""}

      <!-- 2タブ切替 -->
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <button type="button" id="gs-tab-book" style="padding:11px 8px;border-radius:12px;font-size:13px;font-weight:900;cursor:pointer;border:2px solid ${activeSubTab === "book" ? "#ec4899" : "#e2e8f0"};background:${activeSubTab === "book" ? "linear-gradient(135deg,#ec4899,#f59e0b)" : "#fff"};color:${activeSubTab === "book" ? "#fff" : "#334155"};">
          📍 店舗スタンプ帳
        </button>
        <button type="button" id="gs-tab-vault" style="padding:11px 8px;border-radius:12px;font-size:13px;font-weight:900;cursor:pointer;border:2px solid ${activeSubTab === "vault" ? "#f59e0b" : "#e2e8f0"};background:${activeSubTab === "vault" ? "linear-gradient(135deg,#f59e0b,#dc2626)" : "#fff"};color:${activeSubTab === "vault" ? "#fff" : "#334155"};">
          🏆 完了スタンプ保管 (${completedStores.length})
        </button>
      </div>
    </div>

    ${activeSubTab === "vault" ? renderVaultHtml(completedStores) : renderBookHtml(filteredStores, countMap, prefs, prefStores, cities)}

    <!-- 確認用：5個完了見本プレビュー切替（DBには保存されません） -->
    <div style="margin-top:16px;text-align:center;">
      <button type="button" id="gs-toggle-preview" class="secondary" style="font-size:11.5px;padding:6px 14px;border-radius:999px;">
        ${previewSampleMode ? "🔄 自分の実データ表示に戻す" : "👀 5個完了・横並び保管の見本を見る（テスト表示）"}
      </button>
    </div>
  `;

  root.querySelector("#gs-tab-book").onclick = () => {
    activeSubTab = "book";
    renderStampsView();
  };
  root.querySelector("#gs-tab-vault").onclick = () => {
    activeSubTab = "vault";
    renderStampsView();
  };
  root.querySelector("#gs-toggle-preview").onclick = () => {
    previewSampleMode = !previewSampleMode;
    renderStampsView();
  };

  // タブ①（店舗スタンプ帳：県→市町村→状態→検索）イベント
  const searchEl = root.querySelector("#gs-search");
  if (searchEl) {
    searchEl.oninput = (e) => {
      searchQuery = e.target.value || "";
      renderStampsView();
    };
  }
  root.querySelectorAll("[data-gs-pref]").forEach((btn) => {
    btn.onclick = () => {
      activePref = btn.dataset.gsPref;
      activeCity = "ALL";
      renderStampsView();
    };
  });
  root.querySelectorAll("[data-gs-city]").forEach((btn) => {
    btn.onclick = () => {
      activeCity = btn.dataset.gsCity;
      renderStampsView();
    };
  });
  root.querySelectorAll("[data-gs-status]").forEach((btn) => {
    btn.onclick = () => {
      statusFilter = btn.dataset.gsStatus;
      renderStampsView();
    };
  });
  root.querySelectorAll("[data-gs-open-vault]").forEach((btn) => {
    btn.onclick = () => {
      activeSubTab = "vault";
      renderStampsView();
    };
  });

  // タブ②（保管ページ：県→市町村フィルタ＆拡大モーダル）イベント
  root.querySelectorAll("[data-gs-vpref]").forEach((btn) => {
    btn.onclick = () => {
      vaultPref = btn.dataset.gsVpref;
      vaultCity = "ALL";
      renderStampsView();
    };
  });
  root.querySelectorAll("[data-gs-vcity]").forEach((btn) => {
    btn.onclick = () => {
      vaultCity = btn.dataset.gsVcity;
      renderStampsView();
    };
  });
  root.querySelectorAll("[data-gs-big-store]").forEach((card) => {
    card.onclick = () => {
      const sid = card.dataset.gsBigStore;
      const found = completedStores.find((x) => x.store.storeId === sid);
      if (found) openBigStampModal(found.store, found.info);
    };
  });
}

function renderVaultHtml(completedStores) {
  if (!completedStores.length) {
    return `
      <div class="panel" style="text-align:center;padding:28px 16px;background:linear-gradient(180deg,#fffbeb,#fff);border:2px dashed #f59e0b;">
        <div style="font-size:40px;margin-bottom:8px;">🏆</div>
        <h2 style="margin:0 0 8px;font-size:17px;color:#92400e;">完了スタンプ保管ページ</h2>
        <p style="margin:0 0 14px;font-size:13px;color:#64748b;line-height:1.65;">
          同じ店舗で <strong>5回チェックイン</strong> してスタンプを5個集めると、<br>
          その店舗のキャラクターの <strong>特大完了スタンプ</strong> がここに横並びで保管されます！
        </p>
        <a class="button" href="#map">📍 マップから店舗へチェックインしに行く</a>
      </div>
    `;
  }

  const vPrefs = [...new Set(completedStores.map((x) => x.store.prefecture).filter(Boolean))];
  if (vaultPref !== "ALL" && !vPrefs.includes(vaultPref)) {
    vaultPref = "ALL";
    vaultCity = "ALL";
  }
  const byPref = vaultPref === "ALL" ? completedStores : completedStores.filter((x) => x.store.prefecture === vaultPref);
  const vCities = [...new Set(byPref.map((x) => x.store.municipality || "その他"))];
  if (vaultCity !== "ALL" && !vCities.includes(vaultCity)) {
    vaultCity = "ALL";
  }
  const visibleCompleted = vaultCity === "ALL" ? byPref : byPref.filter((x) => (x.store.municipality || "その他") === vaultCity);

  return `
    <!-- 保管ページ：県・市町村で絞り込み -->
    <div class="panel" style="margin-bottom:12px;padding:12px 14px;">
      <p style="margin:0 0 6px;font-size:12.5px;font-weight:800;color:#92400e;">1. 都道府県で絞り込む</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
        <button type="button" data-gs-vpref="ALL" style="padding:5px 11px;border-radius:999px;font-size:12px;font-weight:800;cursor:pointer;border:1.5px solid ${vaultPref === "ALL" ? "#f59e0b" : "#cbd5e1"};background:${vaultPref === "ALL" ? "#fef3c7" : "#fff"};color:${vaultPref === "ALL" ? "#92400e" : "#475569"};">
          全国 (${completedStores.length})
        </button>
        ${vPrefs.map((p) => {
          const cnt = completedStores.filter((x) => x.store.prefecture === p).length;
          return `<button type="button" data-gs-vpref="${escapeHtml(p)}" style="padding:5px 11px;border-radius:999px;font-size:12px;font-weight:800;cursor:pointer;border:1.5px solid ${vaultPref === p ? "#f59e0b" : "#cbd5e1"};background:${vaultPref === p ? "#fef3c7" : "#fff"};color:${vaultPref === p ? "#92400e" : "#475569"};">${escapeHtml(p)} (${cnt})</button>`;
        }).join("")}
      </div>
      <p style="margin:0 0 6px;font-size:12.5px;font-weight:800;color:#92400e;">2. 市町村で絞り込む</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button type="button" data-gs-vcity="ALL" style="padding:4px 11px;border-radius:999px;font-size:11.5px;font-weight:800;cursor:pointer;border:1.5px solid ${vaultCity === "ALL" ? "#ec4899" : "#cbd5e1"};background:${vaultCity === "ALL" ? "#fdf2f8" : "#fff"};color:${vaultCity === "ALL" ? "#be185d" : "#475569"};">
          すべて (${byPref.length})
        </button>
        ${vCities.map((c) => {
          const cnt = byPref.filter((x) => (x.store.municipality || "その他") === c).length;
          return `<button type="button" data-gs-vcity="${escapeHtml(c)}" style="padding:4px 11px;border-radius:999px;font-size:11.5px;font-weight:800;cursor:pointer;border:1.5px solid ${vaultCity === c ? "#ec4899" : "#cbd5e1"};background:${vaultCity === c ? "#fdf2f8" : "#fff"};color:${vaultCity === c ? "#be185d" : "#475569"};">${escapeHtml(c)} (${cnt})</button>`;
        }).join("")}
      </div>
    </div>

    <div class="panel" style="background:linear-gradient(160deg,#fffbeb 0%,#fff7ed 50%,#fdf2f8 100%);border:2px solid #f59e0b;padding:16px 14px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
        <div>
          <h2 style="margin:0;font-size:16px;color:#92400e;">🏆 完了した特大キャラクタースタンプ保管棚</h2>
          <p style="margin:2px 0 0;font-size:11.5px;color:#78350f;">横にスクロールしてコレクションを楽しめます（タップで大きく拡大）</p>
        </div>
        <span style="font-size:12px;font-weight:900;background:#dc2626;color:#fff;padding:3px 10px;border-radius:999px;">${visibleCompleted.length} 店舗表示中</span>
      </div>

      <!-- 横並びコレクション棚 -->
      <div style="display:flex;flex-direction:row;gap:14px;overflow-x:auto;padding:6px 4px 14px;-webkit-overflow-scrolling:touch;scroll-snap-type:x mandatory;">
        ${visibleCompleted.map(({ store, info }) => `
          <button type="button" data-gs-big-store="${escapeHtml(store.storeId)}" style="flex:0 0 198px;scroll-snap-align:start;background:linear-gradient(180deg,#ffffff 0%,#fffbeb 100%);border:3px solid #f59e0b;border-radius:20px;padding:14px 10px;text-align:center;cursor:pointer;box-shadow:0 8px 20px rgba(217,119,6,0.18);display:flex;flex-direction:column;align-items:center;gap:6px;position:relative;">
            <span style="background:linear-gradient(135deg,#f59e0b,#dc2626);color:#fff;font-size:10px;font-weight:900;padding:3px 10px;border-radius:999px;letter-spacing:0.04em;">🏆 5個完了 COMPLETE</span>
            <div style="width:146px;height:146px;border-radius:999px;background:radial-gradient(circle,#fff 58%,#fef3c7 100%);border:4px double #dc2626;display:flex;align-items:center;justify-content:center;padding:8px;box-sizing:border-box;position:relative;">
              <img src="${escapeHtml(store.image)}" alt="${escapeHtml(store.charName)}" loading="lazy" style="max-width:100%;max-height:100%;object-fit:contain;">
              <span style="position:absolute;bottom:2px;right:2px;width:40px;height:40px;border-radius:999px;background:#dc2626;color:#fff;border:2px solid #fff;font-size:9.5px;font-weight:900;display:flex;align-items:center;justify-content:center;transform:rotate(-12deg);line-height:1.05;">ご縁<br>満願</span>
            </div>
            <div style="font-size:13px;font-weight:900;color:#0f172a;line-height:1.3;">${escapeHtml(store.storeName)}</div>
            <div style="font-size:11.5px;font-weight:800;color:#b45309;">${escapeHtml(store.charName)}</div>
            <div style="font-size:10.5px;color:#64748b;">📍 ${escapeHtml(store.municipality || store.prefecture)}</div>
            <div style="font-size:10px;color:#94a3b8;">${info.completedAt ? `達成日 ${escapeHtml(info.completedAt)}` : `${info.count}回達成`}</div>
          </button>
        `).join("")}
      </div>
    </div>
  `;
}

function renderBookHtml(stores, countMap, prefs, prefStores, cities) {
  if (isLoading && !storesList.length) {
    return `<div class="panel" style="text-align:center;padding:24px;color:#64748b;">店舗スタンプ帳を読み込み中…</div>`;
  }

  return `
    <!-- 1. 都道府県 → 2. 市町村 の階層選択（100店舗以上対応） -->
    <div class="panel" style="margin-bottom:12px;padding:12px 14px;">
      <p style="margin:0 0 6px;font-size:13px;font-weight:800;color:#0f172a;">1. 都道府県を選ぶ</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
        ${prefs.length > 1 ? `
          <button type="button" data-gs-pref="ALL" style="padding:5px 12px;border-radius:999px;font-size:12px;font-weight:800;cursor:pointer;border:1.5px solid ${activePref === "ALL" ? "#ec4899" : "#cbd5e1"};background:${activePref === "ALL" ? "#fdf2f8" : "#fff"};color:${activePref === "ALL" ? "#be185d" : "#475569"};">
            全国 (${storesList.length})
          </button>
        ` : ""}
        ${prefs.map((p) => {
          const cnt = storesList.filter((s) => s.prefecture === p).length;
          return `
            <button type="button" data-gs-pref="${escapeHtml(p)}" style="padding:5px 12px;border-radius:999px;font-size:12px;font-weight:800;cursor:pointer;border:1.5px solid ${activePref === p ? "#ec4899" : "#cbd5e1"};background:${activePref === p ? "#fdf2f8" : "#fff"};color:${activePref === p ? "#be185d" : "#475569"};">
              ${escapeHtml(p)} (${cnt})
            </button>
          `;
        }).join("")}
      </div>

      <p style="margin:0 0 6px;font-size:13px;font-weight:800;color:#0f172a;">2. 市町村を選ぶ</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
        <button type="button" data-gs-city="ALL" style="padding:5px 12px;border-radius:999px;font-size:12px;font-weight:800;cursor:pointer;border:1.5px solid ${activeCity === "ALL" ? "#0284c7" : "#cbd5e1"};background:${activeCity === "ALL" ? "#e0f2fe" : "#fff"};color:${activeCity === "ALL" ? "#0369a1" : "#475569"};">
          すべて (${prefStores.length})
        </button>
        ${cities.map((c) => {
          const cnt = prefStores.filter((s) => (s.municipality || "その他") === c).length;
          return `
            <button type="button" data-gs-city="${escapeHtml(c)}" style="padding:5px 12px;border-radius:999px;font-size:12px;font-weight:800;cursor:pointer;border:1.5px solid ${activeCity === c ? "#0284c7" : "#cbd5e1"};background:${activeCity === c ? "#e0f2fe" : "#fff"};color:${activeCity === c ? "#0369a1" : "#475569"};">
              ${escapeHtml(c)} (${cnt})
            </button>
          `;
        }).join("")}
      </div>

      <!-- 進捗絞り込み ＆ キーワード検索 -->
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
        <button type="button" data-gs-status="ALL" style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:800;cursor:pointer;border:1px solid ${statusFilter === "ALL" ? "#334155" : "#cbd5e1"};background:${statusFilter === "ALL" ? "#334155" : "#fff"};color:${statusFilter === "ALL" ? "#fff" : "#475569"};">すべて表示</button>
        <button type="button" data-gs-status="IN_PROGRESS" style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:800;cursor:pointer;border:1px solid ${statusFilter === "IN_PROGRESS" ? "#ec4899" : "#cbd5e1"};background:${statusFilter === "IN_PROGRESS" ? "#ec4899" : "#fff"};color:${statusFilter === "IN_PROGRESS" ? "#fff" : "#475569"};">🌸 集め途中</button>
        <button type="button" data-gs-status="COMPLETE" style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:800;cursor:pointer;border:1px solid ${statusFilter === "COMPLETE" ? "#f59e0b" : "#cbd5e1"};background:${statusFilter === "COMPLETE" ? "#f59e0b" : "#fff"};color:${statusFilter === "COMPLETE" ? "#fff" : "#475569"};">🏆 5個完了のみ</button>
      </div>
      <input id="gs-search" type="search" value="${escapeHtml(searchQuery)}" placeholder="🔍 店舗名・キャラクター名でさがす" style="width:100%;box-sizing:border-box;padding:9px 12px;border-radius:10px;border:1.5px solid #cbd5e1;font-size:13px;">
    </div>

    <!-- 店舗ごとのスタンプカード一覧 -->
    <div style="display:grid;gap:12px;">
      ${stores.length ? stores.map((store) => {
        const info = countMap.get(store.storeId) || { count: 0, dates: [], completedAt: "" };
        const filled = Math.min(STAMPS_PER_COMPLETE, info.count);
        const isComplete = info.count >= STAMPS_PER_COMPLETE;
        const remain = Math.max(0, STAMPS_PER_COMPLETE - info.count);

        const slotsHtml = Array.from({ length: STAMPS_PER_COMPLETE }, (_, i) => {
          const stamped = i < filled;
          const dateLabel = info.dates[i] ? info.dates[i].slice(5) : "";
          if (stamped) {
            return `
              <div style="display:flex;flex-direction:column;align-items:center;gap:3px;">
                <div style="width:48px;height:48px;border-radius:999px;background:radial-gradient(circle,#fff1f2 35%,#fecdd3 100%);border:2.5px solid #e11d48;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#be123c;font-weight:900;box-shadow:0 2px 6px rgba(225,29,72,0.18);transform:rotate(${i % 2 === 0 ? -5 : 4}deg);">
                  <span style="font-size:15px;line-height:1;">🌸</span>
                  <span style="font-size:9px;line-height:1;margin-top:1px;">済</span>
                </div>
                <span style="font-size:9.5px;color:#9d174d;font-weight:700;">${escapeHtml(dateLabel || `${i + 1}回目`)}</span>
              </div>
            `;
          }
          return `
            <div style="display:flex;flex-direction:column;align-items:center;gap:3px;">
              <div style="width:48px;height:48px;border-radius:999px;background:#f8fafc;border:2px dashed #cbd5e1;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:14px;font-weight:800;">
                ${i + 1}
              </div>
              <span style="font-size:9.5px;color:#94a3b8;">未獲得</span>
            </div>
          `;
        }).join("");

        return `
          <div class="panel" style="padding:14px;border:2px solid ${isComplete ? "#f59e0b" : "#e2e8f0"};background:${isComplete ? "linear-gradient(135deg,#fffbeb 0%,#ffffff 65%)" : "#fff"};">
            <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;">
              <div style="width:58px;height:58px;border-radius:14px;background:#fff;border:2px solid ${isComplete ? "#f59e0b" : "#fbcfe8"};display:flex;align-items:center;justify-content:center;padding:3px;flex-shrink:0;overflow:hidden;">
                <img src="${escapeHtml(store.image)}" alt="${escapeHtml(store.charName)}" loading="lazy" style="max-width:100%;max-height:100%;object-fit:contain;">
              </div>
              <div style="flex:1;min-width:0;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">
                  <strong style="font-size:14.5px;color:#0f172a;">${escapeHtml(store.storeName)}</strong>
                  <span style="font-size:11px;font-weight:900;padding:2px 9px;border-radius:999px;${isComplete ? "background:#fef3c7;color:#92400e;border:1px solid #f59e0b;" : "background:#f1f5f9;color:#475569;"}">
                    ${isComplete ? "🏆 5個完了！" : `${filled} / ${STAMPS_PER_COMPLETE} 個`}
                  </span>
                </div>
                <div style="font-size:12px;font-weight:700;color:#db2777;margin-top:2px;">🎀 ${escapeHtml(store.charName)}</div>
                <div style="font-size:11px;color:#64748b;margin-top:1px;">📍 ${escapeHtml(store.prefecture)} ${escapeHtml(store.municipality)}</div>
              </div>
            </div>

            <!-- 5個のスタンプ台紙 -->
            <div style="background:#fffdf7;border:1.5px solid #fde68a;border-radius:14px;padding:12px 8px;display:flex;justify-content:space-around;align-items:center;gap:4px;margin-bottom:10px;">
              ${slotsHtml}
            </div>

            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              ${isComplete ? `
                <span style="font-size:12px;font-weight:800;color:#b45309;">✨ 特大キャラスタンプ獲得済み！</span>
                <button type="button" data-gs-open-vault="1" style="background:linear-gradient(135deg,#f59e0b,#dc2626);color:#fff;border:none;border-radius:999px;padding:7px 14px;font-size:12px;font-weight:900;cursor:pointer;">
                  🏆 保管ページで見る →
                </button>
              ` : `
                <span style="font-size:11.5px;color:#64748b;font-weight:700;">あと <strong>${remain}回</strong> チェックインで特大キャラスタンプ獲得！</span>
                <a href="/goen-map/store.html?id=${encodeURIComponent(store.storeId)}" style="background:#0284c7;color:#fff;text-decoration:none;border-radius:999px;padding:6px 13px;font-size:11.5px;font-weight:800;">
                  📍 店舗ページへ
                </a>
              `}
            </div>
          </div>
        `;
      }).join("") : `<div class="panel" style="text-align:center;padding:24px;color:#64748b;">該当する店舗が見つかりませんでした。</div>`}
    </div>
  `;
}

export async function refreshGoenStamps() {
  isLoading = true;
  renderStampsView();
  await Promise.all([fetchStores(), fetchMemberStampCounts()]);
  isLoading = false;
  renderStampsView();
}

function initGoenStamps() {
  window.refreshGoenStamps = refreshGoenStamps;

  const checkHashAndLoad = () => {
    if (location.hash === "#stamps") {
      refreshGoenStamps();
    }
  };
  window.addEventListener("hashchange", checkHashAndLoad);
  checkHashAndLoad();

  // Firebase Auth のログイン状態変化に追従して最新スタンプ数を自動再取得
  const attachAuthListener = () => {
    try {
      if (window.firebase && typeof window.firebase.auth === "function") {
        window.firebase.auth().onAuthStateChanged(() => {
          if (location.hash === "#stamps") {
            refreshGoenStamps();
          }
        });
        return true;
      }
    } catch (_) {}
    return false;
  };
  if (!attachAuthListener()) {
    setTimeout(attachAuthListener, 800);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initGoenStamps);
} else {
  initGoenStamps();
}
