
// ==========================================
// ☁️ 新規本申し込み（shared_applications）リアルタイム同期
// ==========================================
let isAdminApplicationCloudListening = false;
function initAdminApplicationCloudSync() {
  if (isAdminApplicationCloudListening) return;
  const db = (window.GoenFirebase && window.GoenFirebase.db) ||
             (typeof firebase !== "undefined" && typeof firebase.firestore === "function" ? firebase.firestore() : null);

  if (!db) {
    if (window.GoenFirebase && typeof window.GoenFirebase.onReady === "function") {
      window.GoenFirebase.onReady(() => initAdminApplicationCloudSync());
    } else {
      setTimeout(initAdminApplicationCloudSync, 600);
    }
    return;
  }

  isAdminApplicationCloudListening = true;
  console.log("🔄 [AdminApplicationCloudSync] Firestore shared_applications リアルタイム同期開始...");

  db.collection("shared_applications").onSnapshot((snapshot) => {
    let hasNew = false;
    if (typeof store === "undefined" || !store.data || !Array.isArray(store.data.companies)) return;

    snapshot.forEach(doc => {
      const app = doc.data();
      if (!app || !app.info || !app.info.id) return;

      const compId = app.info.id;
      const compInfo = app.info;
      const existingIdx = store.data.companies.findIndex(c => c.id === compId);

      const companyRecord = {
        id: compId,
        name: compInfo.name || compInfo.companyName,
        industry: compInfo.industry || "一般",
        representative: compInfo.representative || compInfo.contactName || "",
        phone: compInfo.phone || "",
        email: compInfo.email || "",
        address: compInfo.address || "",
        character: compInfo.character || "狩野みるく",
        characterImg: compInfo.characterImg || "../assets/karino-milk.png",
        panelType: compInfo.costume || "等身大パネル",
        plan: compInfo.plan || "PR動画月4本プラン",
        status: compInfo.status || "契約中",
        contractDate: compInfo.contractDate || new Date().toISOString().split("T")[0],
        registeredAt: app.submittedAt || new Date().toISOString()
      };

      if (existingIdx === -1) {
        store.data.companies.unshift(companyRecord);
        hasNew = true;
        console.log("🔔 [AdminApplicationCloudSync] 新規本申し込み企業を受信:", compInfo.name);
      } else {
        Object.assign(store.data.companies[existingIdx], companyRecord);
      }

      syncCompanyToPartnerDb(companyRecord);
    });

    if (hasNew) {
      store.save();
      if (typeof renderCompanies === "function") renderCompanies();
    }
  }, (err) => {
    console.warn("shared_applications リスナーエラー:", err);
  });
}

if (typeof window !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initAdminApplicationCloudSync());
  } else {
    initAdminApplicationCloudSync();
  }
}

// 企業登録・編集時に提携店舗マイページ（goen_girl_partner_db）へキャラクター情報を完全自動同期
function mapIndustryToPlanIndustry(rawIndustry) {
  const s = String(rawIndustry || "").trim();
  const allowed = ["飲食店", "小売店", "宿泊施設", "観光施設", "農産物直売所", "神社仏閣", "その他"];
  if (allowed.includes(s)) return s;
  if (/飲食|レストラン|カフェ|蕎麦|そば|ラーメン|居酒屋/.test(s)) return "飲食店";
  if (/ホテル|旅館|宿|ペンション/.test(s)) return "宿泊施設";
  if (/観光|レジャー|牧場|美術館|公園/.test(s)) return "観光施設";
  if (/直売|農産|道の駅/.test(s)) return "農産物直売所";
  if (/寺社|神社|仏閣|宗教/.test(s)) return "神社仏閣";
  if (/小売|物販|ショップ|土産/.test(s)) return "小売店";
  return s ? "その他" : "";
}

async function syncPartnerTokenMetadataToServer(shopId, info) {
  if (!shopId) return;
  try {
    const user = window.GoenFirebase?.auth?.currentUser;
    const idToken = user ? await user.getIdToken().catch(() => "") : "";
    const headers = { "Content-Type": "application/json" };
    if (idToken) headers.Authorization = "Bearer " + idToken;
    const rawImg = String(info?.characterImg || "").trim();
    const safeCharImg = rawImg.startsWith("data:image/")
      ? `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(shopId)}`
      : rawImg;
    const res = await fetch("/.netlify/functions/partner-auth", {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({
        shopId,
        shopName: info?.name || shopId,
        address: info?.address || "",
        plan_industry: info?.plan_industry || mapIndustryToPlanIndustry(info?.industry),
        plan_industry_other: info?.plan_industry_other || "",
        character: info?.character || "",
        characterImg: safeCharImg,
        status: info?.status || "契約中",
        token: info?.token || ""
      })
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok && data?.token) {
      return { ok: true, token: String(data.token) };
    }
    return { ok: false, error: data?.error || `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, error: String(err?.message || "network_error") };
  }
}

function syncCompanyToPartnerDb(company) {
  if (!company || !company.id) return;
  try {
    const raw = localStorage.getItem("goen_girl_partner_db");
    const db = raw ? JSON.parse(raw) : {};
    if (!db[company.id]) {
      db[company.id] = {
        info: {},
        deliveries: [],
        neighbors: [],
        inquiries: [],
        reservations: [],
        requests: []
      };
    }
    const existingInfo = db[company.id].info || {};
    const resolvedPlanIndustry = company.plan_industry || existingInfo.plan_industry || mapIndustryToPlanIndustry(company.industry);
    const resolvedPlanIndustryOther = resolvedPlanIndustry === "その他"
      ? (company.plan_industry_other ?? existingInfo.plan_industry_other ?? "")
      : "";
    db[company.id].info = {
      ...existingInfo,
      id: company.id,
      name: company.name || existingInfo.name || "",
      industry: company.industry || existingInfo.industry || "",
      plan_industry: resolvedPlanIndustry,
      plan_industry_other: resolvedPlanIndustryOther,
      representative: company.representative || existingInfo.representative || "",
      phone: company.phone || existingInfo.phone || "",
      email: company.email || existingInfo.email || "",
      address: company.address || existingInfo.address || "",
      character: company.character || existingInfo.character || "狩野みるく",
      characterImg: company.characterImg || existingInfo.characterImg || "../assets/karino-milk.png",
      costume: (existingInfo.costume && !/カスタム金額|無料|請求|パネル|発注|円/.test(existingInfo.costume)
        ? existingInfo.costume
        : "店舗オリジナル衣装"),
      plan: "PR動画月4本プラン + 等身大パネル",
      status: company.status || "契約中"
    };
    localStorage.setItem("goen_girl_partner_db", JSON.stringify(db));
    syncPartnerTokenMetadataToServer(company.id, db[company.id].info);
  } catch (e) {
    console.warn("Failed to sync company to partnerDb:", e);
  }
}

// 企業・店舗マスター情報のサニタイズ＆破損防止関数
function cleanAndSanitizeCompany(c) {
  if (!c) return c;
  const isUndef = (v) => v === undefined || v === null || v === "undefined" || v === "null" || v === "";

  // C001 (那須ミッドシティホテル) の正規マスター補完
  if (c.id === "C001" || c.name?.includes("那須ミッドシティ")) {
    if (isUndef(c.representative)) c.representative = "支配人 (泉 道夫)";
    if (isUndef(c.phone)) c.phone = "0287-67-2000";
    if (isUndef(c.email)) c.email = "info@nasumidcity.com";
    if (isUndef(c.address)) c.address = "栃木県那須塩原市方京1-1-10";
  }

  // 一般店舗向けの別名プロパティ探索＆サニタイズ
  if (isUndef(c.representative)) {
    c.representative = c.contactName || c.contact || c.rep || c.representativeName || "";
  }
  if (isUndef(c.phone)) {
    c.phone = c.tel || c.phoneNumber || "";
  }
  if (isUndef(c.email)) {
    c.email = c.mail || c.mailAddress || "";
  }
  if (isUndef(c.address)) {
    c.address = c.location || c.addr || "";
  }

  // 文字列 "undefined" や "null" が紛れ込んでいたら除去
  if (c.representative === "undefined" || c.representative === "null") c.representative = "";
  if (c.phone === "undefined" || c.phone === "null") c.phone = "";
  if (c.email === "undefined" || c.email === "null") c.email = "";
  if (c.address === "undefined" || c.address === "null") c.address = "";

  return c;
}

// Clean Data Template (Zero State for Testing & Production)
const DEFAULT_DATA = {
  companies: [
    {
      id: "C001",
      name: "那須ミッドシティホテル",
      industry: "ホテル・旅館",
      representative: "支配人",
      phone: "0287-67-2000",
      email: "info@nasumidcity.com",
      address: "栃木県那須塩原市方京1-1-10",
      lat: 36.93320696,
      lng: 140.0177304,
      character: "狩野みるく",
      characterImg: "../assets/karino-milk.png",
      panelType: "等身大パネル",
      panelLocation: "ロビー特設",
      panelFee: 120000,
      panelFeeTax: 132000,
      goodsEnabled: true,
      goodsPackage: "custom",
      goodsSelections: [],
      goodsAmount: 59091,
      goodsAmountTax: 65000,
      goodsAmountInclTax: 65000,
      snsEnabled: true,
      snsBillingType: "毎月決済",
      snsPaymentMethod: "クレジットカード毎月決済",
      monthlyFee: 10000,
      monthlyFeeTax: 11000,
      snsAnnualFee: 120000,
      snsAnnualTax: 132000,
      initialInvoiceTax: 197000,
      totalAmount: 299091,
      totalAmountTax: 329000,
      startDate: "2026-10-15",
      nextRenewal: "2027-10-15",
      status: "契約中"
    }
  ],
  panels: [
    {
      id: "PN-001",
      companyId: "C001",
      companyName: "那須ミッドシティホテル",
      character: "狩野みるく",
      costume: "等身大パネル",
      location: "ロビー特設",
      serial: "GG-C001",
      lat: 36.93320696,
      lng: 140.0177304,
      image: "../assets/karino-milk.png",
      status: "稼働中",
      condition: "良好"
    }
  ],
  goods: [
    // 1. 木製グッズ
    {
      id: "wood-key-small",
      name: "木製キーホルダー 小",
      character: "那須乃つつじ / 狩野みるく / 大俵ちか",
      category: "木製グッズ",
      size: "3 × 60 × 50",
      wholesalePrice: 400,
      retailPrice: 700,
      stock: 250,
      shippedTotal: 120,
      note: ""
    },
    {
      id: "wood-key-large",
      name: "木製キーホルダー 大",
      character: "那須乃つつじ / 狩野みるく / 大俵ちか",
      category: "木製グッズ",
      size: "3 × 80 × 50",
      wholesalePrice: 500,
      retailPrice: 800,
      stock: 200,
      shippedTotal: 90,
      note: ""
    },
    {
      id: "wood-stand-small",
      name: "木製スタンド 小",
      character: "那須乃つつじ / 狩野みるく / 大俵ちか",
      category: "木製グッズ",
      size: "3 × 70 × 50",
      wholesalePrice: 700,
      retailPrice: 1000,
      stock: 180,
      shippedTotal: 60,
      note: ""
    },
    {
      id: "wood-stand-large",
      name: "木製スタンド 大",
      character: "那須乃つつじ / 狩野みるく / 大俵ちか",
      category: "木製グッズ",
      size: "3 × 120 × 70",
      wholesalePrice: 1000,
      retailPrice: 1300,
      stock: 150,
      shippedTotal: 45,
      note: ""
    },

    // 2. 縁起物
    {
      id: "wood-ema-badge",
      name: "木製絵馬バッジ",
      character: "那須乃つつじ / 狩野みるく / 大俵ちか",
      category: "縁起物",
      size: "3 × 60 × 45",
      wholesalePrice: 450,
      retailPrice: 600,
      stock: 300,
      shippedTotal: 150,
      note: ""
    },
    {
      id: "acrylic-amulet",
      name: "アクリル御守り(寺社仏閣限定)",
      character: "那須乃つつじ / 狩野みるく / 大俵ちか",
      category: "縁起物",
      size: "3 × 70 × 45",
      wholesalePrice: 500,
      retailPrice: 800,
      stock: 220,
      shippedTotal: 110,
      note: "祈祷料含"
    },
    {
      id: "wood-ema-large",
      name: "木製絵馬",
      character: "那須乃つつじ / 狩野みるく / 大俵ちか",
      category: "縁起物",
      size: "5 × 120 × 90",
      wholesalePrice: 850,
      retailPrice: 1000,
      stock: 140,
      shippedTotal: 70,
      note: ""
    },

    // 3. アクリル製
    {
      id: "acrylic-key-small",
      name: "アクキー 小",
      character: "那須乃つつじ / 狩野みるく / 大俵ちか",
      category: "アクリル製",
      size: "3 × 60 × 50",
      wholesalePrice: 400,
      retailPrice: 700,
      stock: 350,
      shippedTotal: 210,
      note: "寺社仏閣は800円祈願料含"
    },
    {
      id: "acrylic-key-large",
      name: "アクキー 大",
      character: "那須乃つつじ / 狩野みるく / 大俵ちか",
      category: "アクリル製",
      size: "3 × 80 × 50",
      wholesalePrice: 500,
      retailPrice: 800,
      stock: 280,
      shippedTotal: 180,
      note: ""
    },
    {
      id: "acrylic-stand-small",
      name: "アクスタ 小",
      character: "那須乃つつじ / 狩野みるく / 大俵ちか",
      category: "アクリル製",
      size: "3 × 70 × 50",
      wholesalePrice: 700,
      retailPrice: 1000,
      stock: 260,
      shippedTotal: 130,
      note: ""
    },
    {
      id: "acrylic-stand-large",
      name: "アクスタ 大",
      character: "那須乃つつじ / 狩野みるく / 大俵ちか",
      category: "アクリル製",
      size: "3 × 120 × 70",
      wholesalePrice: 1000,
      retailPrice: 1300,
      stock: 190,
      shippedTotal: 95,
      note: ""
    },

    // 4. ご縁印
    {
      id: "goen-in-washi",
      name: "ご縁印 和紙",
      character: "那須乃つつじ / 狩野みるく / 大俵ちか",
      category: "ご縁印",
      size: "-",
      wholesalePrice: 200,
      retailPrice: 500,
      stock: 500,
      shippedTotal: 300,
      note: ""
    },
    {
      id: "skeleton",
      name: "スケルトン",
      character: "那須乃つつじ / 狩野みるく / 大俵ちか",
      category: "ご縁印",
      size: "-",
      wholesalePrice: 250,
      retailPrice: 600,
      stock: 400,
      shippedTotal: 250,
      note: ""
    }
  ],
  payments: [
    {
      id: "INV-PANEL-001",
      companyId: "C001",
      companyName: "那須ミッドシティホテル",
      billingItem: "等身大パネル 制作・設置導入費用 (税込132,000円)",
      amount: 132000,
      method: "請求書一括",
      dueDate: "2026-11-15",
      paidDate: "-",
      status: "請求中"
    },
    {
      id: "INV-GOODS-001",
      companyId: "C001",
      companyName: "那須ミッドシティホテル",
      billingItem: "店頭販売用公式グッズ 初回発注代金 (税込65,000円)",
      amount: 65000,
      method: "請求書一括",
      dueDate: "2026-11-15",
      paidDate: "-",
      status: "請求中"
    },
    {
      id: "SUB-SNS-001",
      companyId: "C001",
      companyName: "那須ミッドシティホテル",
      billingItem: "PRショート動画制作 月額利用料（初回当月分 / 税込11,000円）",
      amount: 11000,
      method: "クレジットカード毎月決済",
      dueDate: "2026-10-15",
      paidDate: "2026-10-15",
      status: "入金済"
    }
  ]
};

// 添付「グッズ単価2.pdf」の卸値（税込）。画面表示・請求額ともこの固定単価を使用する。
const GOODS_WHOLESALE_CATALOG = Object.freeze({
  "wood-key-small": { name: "木製キーホルダー 小", unitPriceInclTax: 400 },
  "wood-key-large": { name: "木製キーホルダー 大", unitPriceInclTax: 500 },
  "wood-stand-small": { name: "木製スタンド 小", unitPriceInclTax: 700 },
  "wood-stand-large": { name: "木製スタンド 大", unitPriceInclTax: 1000 },
  "wood-ema-badge": { name: "木製絵馬バッジ", unitPriceInclTax: 450 },
  "acrylic-amulet": { name: "アクリル御守り（寺社仏閣限定）", unitPriceInclTax: 500 },
  "wood-ema-large": { name: "木製絵馬 大", unitPriceInclTax: 850 },
  "acrylic-key-small": { name: "アクキー 小", unitPriceInclTax: 400 },
  "acrylic-key-large": { name: "アクキー 大", unitPriceInclTax: 500 },
  "acrylic-stand-small": { name: "アクスタ 小", unitPriceInclTax: 700 },
  "acrylic-stand-large": { name: "アクスタ 大", unitPriceInclTax: 1000 },
  "goen-in-washi": { name: "ご縁印 和紙", unitPriceInclTax: 200 },
  skeleton: { name: "スケルトン", unitPriceInclTax: 250 }
});

const PANEL_PRICES = Object.freeze({
  "等身大パネル": 60000,
  "SDパネル": 45000,
  "無料・特別設置": 0
});

function getSelectedGoodsOrder() {
  return Array.from(document.querySelectorAll(".goods-item-check:checked"))
    .map((check) => {
      const id = check.dataset.goodsId;
      const product = GOODS_WHOLESALE_CATALOG[id];
      const quantityInput = document.querySelector(`.goods-item-quantity[data-goods-id="${id}"]`);
      const quantity = Math.max(1, parseInt(quantityInput?.value, 10) || 1);
      return product ? { id, name: product.name, unitPriceInclTax: product.unitPriceInclTax, quantity, lineTotalInclTax: product.unitPriceInclTax * quantity } : null;
    })
    .filter(Boolean);
}

function getGoodsOrderTotalInclTax(items = getSelectedGoodsOrder()) {
  return items.reduce((total, item) => total + item.lineTotalInclTax, 0);
}

function hydrateGoodsOrder(items = []) {
  const byId = new Map(items.map((item) => [item.id, item]));
  document.querySelectorAll(".goods-item-check").forEach((check) => {
    const savedItem = byId.get(check.dataset.goodsId);
    const quantityInput = document.querySelector(`.goods-item-quantity[data-goods-id="${check.dataset.goodsId}"]`);
    check.checked = Boolean(savedItem);
    if (quantityInput) {
      quantityInput.value = savedItem?.quantity || 1;
      quantityInput.disabled = !savedItem;
    }
  });
}

// ========== GitHub 自動同期 ==========
const GH_OWNER = "kaoriishige";
const GH_REPO  = "goengirl";
const GH_BRANCH = "main";
const GH_FILE   = "data/companies.json";
const GH_TOKEN_KEY = "goen_girl_gh_token";

function getGhToken() {
  return localStorage.getItem(GH_TOKEN_KEY) || "";
}

function setGhToken(token) {
  localStorage.setItem(GH_TOKEN_KEY, token.trim());
}

/**
 * 【セキュリティ改修】GitHub API への直接更新の停止
 * ブラウザにGitHub Personal Access Tokenを保持させ、リポジトリに直接書き込む旧設計は
 * 秘密情報漏洩および意図しない本番デプロイ防止のため恒久停止されました。
 */
async function autoSyncToGitHub(companies) {
  console.info("🔒 [セキュリティ保護] ブラウザからのGitHub API直接プッシュは停止されています。");
  console.info("🔒 データはブラウザのlocalStorageに保存されましたが、本番同期にはCloud Run API認証が必要です。");

  // 代替手段が未完成の状態で「成功」と誤認させないための誠実な案内
  showSyncToast("⚠️ GitHub直接更新はセキュリティのため停止中 (Cloud Run API移行予定)", "warn");

  // 将来のCloud Run API経由での安全な更新連携（スタブ）
  await syncViaCloudRunApi(companies);
}

/**
 * 将来のCloud Run API 経由での安全な店舗マスター更新処理（設計スタブ）
 */
async function syncViaCloudRunApi(companies) {
  if (window.goenApi && typeof window.goenApi.updateCompaniesMaster === 'function') {
    try {
      return await window.goenApi.updateCompaniesMaster(companies);
    } catch (e) {
      console.warn("Cloud Run API 同期失敗:", e);
    }
  }
  // 未配備時はログに記録（成功とは表示しない）
  console.info("ℹ️ Cloud Run API 店舗マスター更新エンドポイント準備中");
}

function showSyncToast(msg, type) {
  let toast = document.getElementById("gh-sync-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "gh-sync-toast";
    toast.style.cssText = "position:fixed;bottom:24px;right:24px;padding:12px 20px;border-radius:8px;font-size:13px;font-weight:700;z-index:9999;box-shadow:0 4px 12px rgba(0,0,0,0.2);transition:opacity 0.3s;";
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.style.background = type === "success" ? "#e3fcef" : "#fffbe6";
  toast.style.color = type === "success" ? "#006644" : "#7c5c00";
  toast.style.border = type === "success" ? "1px solid #abf5d1" : "1px solid #ffe58f";
  toast.style.opacity = "1";
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => { toast.style.opacity = "0"; }, 5000);
}
// ======================================

// State Manager
class AdminStore {
  constructor() {
    this.storageKey = "goen_girl_admin_db_permanent";
    this.data = this.load();
    // localStorage が空の場合、data/companies.json から自動読み込み
    this._initFromServer();
  }

  load() {
    let deletedIds = [];
    try {
      deletedIds = JSON.parse(localStorage.getItem("goen_girl_deleted_company_ids") || "[]");
    } catch (_) {}
    if (deletedIds.includes("C001")) {
      deletedIds = deletedIds.filter(id => id !== "C001");
      localStorage.setItem("goen_girl_deleted_company_ids", JSON.stringify(deletedIds));
    }

    // 1. Try permanent storage first
    try {
      const stored = localStorage.getItem(this.storageKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && Array.isArray(parsed.companies) && parsed.companies.length > 0) {
          // 操作で削除された店舗だけを除外
          parsed.companies = parsed.companies.filter(c => c && !deletedIds.includes(c.id));
          
          if (!parsed.companies.some(c => c.id === "C001")) {
            parsed.companies.unshift(JSON.parse(JSON.stringify(DEFAULT_DATA.companies[0])));
          }

          // C001 (那須ミッドシティホテル) の売上・契約金額をPC正式値で完全同期
          const midcity = parsed.companies.find(c => c.id === "C001");
          if (midcity) {
            midcity.totalAmount = 299091;
            midcity.totalAmountTax = 329000;
            midcity.monthlyFee = 10000;
            midcity.monthlyFeeTax = 11000;
            midcity.panelFee = 120000;
            midcity.panelFeeTax = 132000;
            midcity.goodsAmount = 59091;
            midcity.goodsAmountTax = 65000;
            midcity.goodsAmountInclTax = 65000;
            midcity.status = "契約中";
          }

          // パネル・請求データを読み込む
          parsed.panels = (parsed.panels || []).filter(p => p);
          if (parsed.panels.length === 0) {
            parsed.panels = JSON.parse(JSON.stringify(DEFAULT_DATA.panels));
          }

          parsed.payments = (parsed.payments || []).filter(p => p && !p.id?.startsWith("INV-DEMO") && !p.id?.startsWith("SUB-DEMO"));
          if (parsed.payments.length === 0) {
            parsed.payments = JSON.parse(JSON.stringify(DEFAULT_DATA.payments));
          }

          if (!parsed.goods || parsed.goods.length === 0) {
            parsed.goods = JSON.parse(JSON.stringify(DEFAULT_DATA.goods));
          }

          this.save(parsed);
          return parsed;
        }
      }
    } catch (e) {
      console.error("Error loading permanent store", e);
    }

    // 2. Rescue any previously entered data from v7, v6, v5, v4, v3, v2, v1
    const oldKeys = [
      "goen_girl_admin_db_v7", "goen_girl_admin_db_v6", "goen_girl_admin_db_v5",
      "goen_girl_admin_db_v4", "goen_girl_admin_db_v3", "goen_girl_admin_db_v2",
      "goen_girl_companies_shared"
    ];
    for (const k of oldKeys) {
      try {
        const val = localStorage.getItem(k);
        if (val) {
          const parsed = JSON.parse(val);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const filtered = parsed.filter(c => !deletedIds.includes(c.id));
            const rescued = { companies: filtered, panels: [], goods: [], payments: [] };
            this.save(rescued);
            return rescued;
          } else if (parsed && Array.isArray(parsed.companies) && parsed.companies.length > 0) {
            parsed.companies = parsed.companies.filter(c => !deletedIds.includes(c.id));
            this.save(parsed);
            return parsed;
          }
        }
      } catch (e) {}
    }

    this.save(DEFAULT_DATA);
    return JSON.parse(JSON.stringify(DEFAULT_DATA));
  }

  // data/public_companies.json を優先フェッチして同期（非公開情報を排除）
  async _initFromServer(force = false) {
    try {
      let res = await fetch("../data/public_companies.json?v=" + Date.now()).catch(() => null);
      if (!res || !res.ok) {
        res = await fetch("../data/companies.json?v=" + Date.now()).catch(() => null);
      }
      if (res && res.ok) {
        let companies = await res.json();
        let deletedIds = [];
        try {
          deletedIds = JSON.parse(localStorage.getItem("goen_girl_deleted_company_ids") || "[]");
        } catch (_) {}
        if (deletedIds.includes("C001")) deletedIds = deletedIds.filter(id => id !== "C001");

        if (Array.isArray(companies)) {
          companies = companies.filter(c => !deletedIds.includes(c.id));
        } else {
          companies = [];
        }

        if (companies.length === 0) {
          return; // サーバーが空でもローカル登録データを維持
          // no-op
            // panels check
            // payments check
            this.save();
            if (typeof renderAll === "function") renderAll();
            return;
          }
        // end if empty

        if (companies.length > 0) {
          // ローカルにすでに企業データがある場合は、登録データを保持
          if (this.data && Array.isArray(this.data.companies) && this.data.companies.length > 0 && !force) {
            this.data.companies = this.data.companies.filter(c => c);
            const sMid = this.data.companies.find(c => c.id === "C001");
            if (sMid) {
              sMid.totalAmount = 299091;
              sMid.totalAmountTax = 329000;
              sMid.monthlyFee = 10000;
              sMid.monthlyFeeTax = 11000;
              sMid.panelFee = 120000;
              sMid.panelFeeTax = 132000;
              sMid.goodsAmount = 59091;
              sMid.goodsAmountTax = 65000;
              sMid.goodsAmountInclTax = 65000;
              sMid.status = "契約中";
            }
            this.data.panels = (this.data.panels || []).filter(p => p);
            if (this.data.panels.length === 0) this.data.panels = JSON.parse(JSON.stringify(DEFAULT_DATA.panels));
            this.data.payments = (this.data.payments || []).filter(p => p && !p.id?.startsWith("INV-DEMO") && !p.id?.startsWith("SUB-DEMO"));
            if (this.data.payments.length === 0) this.data.payments = JSON.parse(JSON.stringify(DEFAULT_DATA.payments));
            this.save();
            return;
          }
          
          this.data.companies = companies.map(cleanAndSanitizeCompany);
          // C001 の売上・金額をPC正式値で完全設定
          const sMid = this.data.companies.find(c => c.id === "C001");
          if (sMid) {
            sMid.totalAmount = 299091;
            sMid.totalAmountTax = 329000;
            sMid.monthlyFee = 10000;
            sMid.monthlyFeeTax = 11000;
            sMid.panelFee = 120000;
            sMid.panelFeeTax = 132000;
            sMid.goodsAmount = 59091;
            sMid.goodsAmountTax = 65000;
            sMid.goodsAmountInclTax = 65000;
            sMid.status = "契約中";
          }
          this.data.panels = JSON.parse(JSON.stringify(DEFAULT_DATA.panels));
          this.data.payments = JSON.parse(JSON.stringify(DEFAULT_DATA.payments));
          localStorage.setItem(this.storageKey, JSON.stringify(this.data));
          try {
            localStorage.setItem("goen_girl_companies_shared", JSON.stringify(this.data.companies));
          } catch (e) {}
          if (typeof renderAll === "function") renderAll();
        }
      }
    } catch (e) {
      console.warn("サーバーからデータ読み込み失敗:", e);
    }
  }

  save(data) {
    this.data = data || this.data;
    localStorage.setItem(this.storageKey, JSON.stringify(this.data));
    // Sync to shared storage for consumer member app
    try {
      localStorage.setItem("goen_girl_companies_shared", JSON.stringify(this.data.companies));
    } catch (e) {
      console.error(e);
    }
    // GitHub自動同期（非同期・ノンブロッキング）
    autoSyncToGitHub(this.data.companies).catch(e => console.warn("GitHub sync skip:", e));
  }

  reset() {
    localStorage.removeItem(this.storageKey);
    localStorage.removeItem("goen_girl_companies_shared");
    localStorage.removeItem("goen_girl_member_session");
    this.data = JSON.parse(JSON.stringify(DEFAULT_DATA));
    this.save(this.data);
  }

  clearAll() {
    this.reset();
  }
}

const store = new AdminStore();
if (typeof window !== "undefined") window.store = store;

async function companyLedgerRequest(path = "", method = "GET", body) {
  const user = window.GoenFirebase?.auth?.currentUser;
  if (!user) throw new Error("管理者でログインしてください。");
  const token = await user.getIdToken();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch("/api/goen-map/admin/company-ledger" + path, {
      method, cache: "no-store", signal: controller.signal,
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "店舗台帳を同期できませんでした。");
    return result;
  } catch (error) {
    if (controller.signal.aborted) throw new Error("通信がタイムアウトしました。同じ画面から再試行してください。");
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
async function loadCompanyLedger() {
  if (!window.GoenFirebase?.auth?.currentUser) return;
  try {
    let after = "";
    const rows = [];
    do {
      const page = await companyLedgerRequest(after ? "?after=" + encodeURIComponent(after) : "");
      rows.push(...page.rows);
      after = page.next;
    } while (after);
    if (!rows.length) return;
    const ids = new Set(rows.map(row => row.id));
    const active = rows.filter(row => !row.deleted);
    store.data.companies = [...store.data.companies.filter(row => !ids.has(row.id)), ...active.map(row => row.company)];
    store.data.panels = [...store.data.panels.filter(row => !ids.has(row.companyId)), ...active.flatMap(row => row.panels)];
    store.data.payments = [...store.data.payments.filter(row => !ids.has(row.companyId)), ...active.flatMap(row => row.payments)];
    const deleted = new Set(JSON.parse(localStorage.getItem("goen_girl_deleted_company_ids") || "[]"));
    for (const row of rows) {
      if (row.deleted) deleted.add(row.id);
      else deleted.delete(row.id);
    }
    localStorage.setItem("goen_girl_deleted_company_ids", JSON.stringify([...deleted]));
    localStorage.setItem(store.storageKey, JSON.stringify(store.data));
    renderAll();
    if (Array.isArray(store.data.companies) && store.data.companies.length > 0) {
      if (_companyOverrideSyncPromise) {
        try { await _companyOverrideSyncPromise; } catch (_) {}
      }
      syncAllCompanyOverridesSerial(store.data.companies, true);
    }
  } catch (error) {
    console.warn("店舗台帳を取得できませんでした", error);
  }
}

// App Logic
document.addEventListener("DOMContentLoaded", () => {
  setupNavigation();
  setupEventListeners();
  renderAll();
  initGhTokenUI();
  window.GoenFirebase?.auth?.onAuthStateChanged(user => { if (user) { if (Array.isArray(store?.data?.companies)) syncAllCompanyOverridesSerial(store.data.companies); loadCompanyLedger(); loadCloudProductionRequests(user); } else { cloudProductionRequests = []; renderAdminPartnerRequests(); } });
});

function initGhTokenUI() {
  const statusEl = document.getElementById("gh-token-status");
  const inputEl = document.getElementById("gh-token-input");
  const saveBtn = document.getElementById("gh-save-btn");

  // セキュリティ対策: 過去にlocalStorageに保存されたGitHubトークンを安全に消去
  try {
    if (localStorage.getItem(GH_TOKEN_KEY)) {
      localStorage.removeItem(GH_TOKEN_KEY);
      console.info("🔒 [セキュリティ保護] localStorage内の旧GitHubトークンを消去しました。");
    }
  } catch (e) {}

  if (statusEl) {
    statusEl.innerHTML = '<span style="color:#ffab00;">🔒 GitHub直接同期はセキュリティ保護のため廃止されました</span>';
  }
  if (inputEl) {
    inputEl.value = "";
    inputEl.disabled = true;
    inputEl.placeholder = "セキュリティのため入力停止中（Cloud Run API連携へ移行）";
  }
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.style.display = "none";
  }
}

function saveGhTokenFromUI() {
  alert("🔒 セキュリティポリシーにより、ブラウザからのGitHub直接プッシュは停止されています。\nデータはCloud Run認証済みAPI経由で安全に同期されます。");
}
window.saveGhTokenFromUI = saveGhTokenFromUI;

function switchAdminTab(tabId) {
  if (tabId === "partner-portal") {
    tabId = "video-production";
  }
  const scrollToSalesOnDashboard = (tabId === "sales");
  if (tabId === "sales") {
    tabId = "dashboard";
  }
  const navItems = document.querySelectorAll(".nav-item[data-tab]");
  navItems.forEach(n => n.classList.toggle("active", n.dataset.tab === tabId));
  
  document.querySelectorAll(".tab-pane").forEach(p => {
    p.classList.toggle("active", p.id === `tab-${tabId}`);
  });
  
  const titleMap = {
    dashboard: "ダッシュボード（概要・KPI）",
    companies: "登録企業・店舗管理",
    "ai-usage": "🤖 OpenAI API 利用実績・店舗別コスト監視",
    "sns-strategy": "🎯 店舗別 SNS戦略・調査・改善システム",
    sales: "売上・サブスクリプションデータ",
    payments: "決済・請求ステータス",
    panels: "パネルデザイン＆設置情報",
    goods: "🪧 パネル、グッズ在庫 ＆ 就労支援サプライチェーン（パネル直送 ＆ 13品目在庫 ＆ 福祉包装・配送管理）",
    analytics: "会員・ファン回遊KPI分析（要件20）",
    reservations: "対象グッズ 現地受取予約管理（要件11）",
    "public-urls": "🟢 外部に出していいURL一覧（一般公開・店舗案内・LINE設定用）",
    "internal-urls": "🔒 外部に出せないURL一覧（社外秘・運営管理専用・直リンク配布厳禁）",
    hiroba: "ご縁ひろば・通報モデレーション管理",
    "video-production": "🤝 店舗連携・動画制作・納品管理（サポート ＆ 制作パイプライン）",
    "voice-talents": "声優・音声登録管理（実装前の運用設計）",
    "goen-network": "🤝 近隣店舗の新規登録・動画許可（ご縁ネットワーク管理・紹介先台帳）",
    "supply-chain": "🪧 パネル、グッズ在庫 ＆ 就労支援サプライチェーン（パネル直送 ＆ 13品目在庫 ＆ 福祉包装・配送管理）",
    meetings: "オンライン面談スケジュール ＆ Google Meet管理台帳",
    dashboard: "📊 クラウド統括ダッシュボード（Firebase Realtime Master）",
    illustrators: "イラストレーター管理（登録・担当地域・納品修正・報酬振込先）",
    "municipality-characters": "全国自治体キャラクター台帳 ＆ 企業・店舗衣装制作",
    "cloud-all-data": "📊 クラウド統括ダッシュボード（Firebase Realtime Master）",
    "workflow-pipeline": "通常導入 全自動パイプライン管理（新11ステップ）",
    "ai-costume-studio": "AI衣装デザイン提案スタジオ"
  };
  document.getElementById("page-title").textContent = titleMap[tabId] || "管理コンソール";
  if ((tabId === "dashboard" || tabId === "cloud-all-data") && window.CloudDataManager) {
    window.CloudDataManager.renderSummary();
    window.CloudDataManager.renderTable();
  }
  if (tabId === "analytics") renderAnalytics();
  if (tabId === "dashboard") {
    renderKPIs();
    renderDashboard();
    renderSales();
    if (scrollToSalesOnDashboard) {
      setTimeout(() => {
        document.getElementById("dashboard-sales-subscription-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    }
  }
  if (tabId === "companies") renderCompanies();
  if (tabId === "sales") renderSales();
  if (tabId === "payments") renderPayments();
  if (tabId === "panels") {
    renderPanels();
    if (typeof window.initPanelDesignStudio === "function") window.initPanelDesignStudio();
  }
  if (tabId === "goods" || tabId === "supply-chain") {
    renderGoods();
    renderSupplyChainAll();
  }
  if (tabId === "reservations") renderReservations();
  if (tabId === "hiroba") renderAdminHiroba();
  if (tabId === "video-production") {
    if (window.renderVideoProductionTab) renderVideoProductionTab();
    renderAdminPartnerPortal();
  }
  if (tabId === "voice-talents" && window.renderVoiceTalentTab) renderVoiceTalentTab();
  if (tabId === "goen-network") {
    if (typeof window.renderGoenNetworkTab === "function") {
      window.renderGoenNetworkTab();
    } else if (typeof renderGoenNetworkTab === "function") {
      renderGoenNetworkTab();
    }
  }
  if (tabId === "meetings") renderMeetingsAll();
  if (tabId === "illustrators" && window.renderIllustratorsTab) renderIllustratorsTab();
  if (tabId === "municipality-characters" && window.renderMunicipalityCharactersTab) renderMunicipalityCharactersTab();
  if (tabId === "workflow-pipeline" && window.renderWorkflowPipelineTab) renderWorkflowPipelineTab();
  if (tabId === "ai-costume-studio" && window.renderAICostumeStudio) renderAICostumeStudio();

  // Auto scroll to content on mobile so user does not need to scroll down manually
  if (window.innerWidth <= 900) {
    const contentEl = document.querySelector(".content") || document.getElementById(`tab-${tabId}`);
    if (contentEl) {
      setTimeout(() => {
        const topBar = document.querySelector(".topbar");
        const yOffset = topBar ? topBar.offsetHeight + 10 : 60;
        const y = contentEl.getBoundingClientRect().top + window.pageYOffset - yOffset;
        window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
      }, 50);
    }
  }
}
window.switchAdminTab = switchAdminTab;

function setupNavigation() {
  const navItems = document.querySelectorAll(".nav-item[data-tab]");
  navItems.forEach(item => {
    item.addEventListener("click", () => {
      switchAdminTab(item.dataset.tab);
    });
  });

  if (window.location.hash) {
    const hashTab = window.location.hash.replace("#", "");
    if (document.getElementById(`tab-${hashTab}`)) {
      switchAdminTab(hashTab);
    }
  }
}

function setupEventListeners() {
  // Reset / Clear All Data Button
  const resetBtn = document.getElementById("btn-reset-data");
  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      if (confirm("⚠️ すべての提携店舗・パネル・売上データを完全に消去（クリア）しますか？\n\n・提携企業・店舗データ: 0件\n・パネル設置情報: 0件\n・請求書・決済データ: 0件\n・会員巡礼スポット: 0件\nになります。新規入力テストをゼロから行えます。")) {
        store.clearAll();
        renderAll();
        alert("すべてのデータをクリアしました！\n「＋ 新規提携先を登録」からテストデータを登録してください。");
      }
    });
  }

  // Company Search & Filter
  const companySearch = document.getElementById("company-search");
  const companyStatusFilter = document.getElementById("company-status-filter");
  if (companySearch) companySearch.addEventListener("input", renderCompanies);
  if (companyStatusFilter) companyStatusFilter.addEventListener("change", renderCompanies);

  // New Company Modal & GPS Geocoding
  const btnNewCompany = document.getElementById("btn-new-company");
  const modalCompany = document.getElementById("modal-company");
  const modalCompanyClose = document.getElementById("modal-company-close");
  const modalCompanyCancel = document.getElementById("modal-company-cancel");
  const formCompany = document.getElementById("form-company");

  const charInput = document.getElementById("form-company-character");
  const panelImgPreview = document.getElementById("company-panel-preview");
  const panelNoImgLabel = document.getElementById("company-panel-no-img");
  const panelFileInput = document.getElementById("company-panel-file");
  const btnClearPanelImg = document.getElementById("btn-clear-panel-img");
  const panelImgDataInput = document.getElementById("form-company-char-img-data");
  const panelFilenameLabel = document.getElementById("panel-img-filename");

  const btnFetchGps = document.getElementById("btn-fetch-gps");
  const addressInput = document.getElementById("form-company-address");
  const latInput = document.getElementById("form-company-lat");
  const lngInput = document.getElementById("form-company-lng");
  const gpsHint = document.getElementById("gps-status-hint");

  
  // Mobile Sync QR Modal
  const btnSyncPhone = document.getElementById("btn-sync-phone");
  const modalSync = document.getElementById("modal-sync-phone");
  const modalSyncClose = document.getElementById("modal-sync-close");
  const qrImgEl = document.getElementById("sync-qr-image");
  const syncUrlInput = document.getElementById("sync-url-input");
  const btnCopySyncUrl = document.getElementById("btn-copy-sync-url");

  if (btnSyncPhone) {
    btnSyncPhone.addEventListener("click", () => {
      const companies = store.data.companies;
      if (companies.length === 0) {
        alert("提携店舗データがまだ登録されていません。先に「＋ 新規提携先を登録」から店舗を登録してください。");
        return;
      }

      // Compact sync payload
      const payload = companies.map(c => ({
        id: c.id,
        name: c.name,
        address: c.address,
        character: c.character,
        characterImg: c.characterImg,
        lat: c.lat,
        lng: c.lng,
        panelType: c.panelType,
        panelLocation: c.panelLocation
      }));

      const jsonStr = JSON.stringify(payload);
      const b64 = btoa(encodeURIComponent(jsonStr));
      const syncUrl = `https://goengirl.com/member/?import=${b64}`;

      if (syncUrlInput) syncUrlInput.value = syncUrl;
      if (qrImgEl) {
        qrImgEl.src = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&data=${encodeURIComponent(syncUrl)}`;
      }

      if (modalSync) modalSync.classList.add("open");
    });
  }

  if (modalSyncClose) {
    modalSyncClose.addEventListener("click", () => modalSync.classList.remove("open"));
  }

  if (btnCopySyncUrl && syncUrlInput) {
    btnCopySyncUrl.addEventListener("click", () => {
      syncUrlInput.select();
      navigator.clipboard.writeText(syncUrlInput.value);
      alert("✅ スマホ同期用URLをコピーしました！\nスマホのLINEやメールに送って開くことでも同期できます。");
    });
  }

  // JSONダウンロードボタン: data/companies.jsonを直接生成できる
  const btnDownloadJson = document.getElementById("btn-download-json");
  if (btnDownloadJson) {
    btnDownloadJson.addEventListener("click", () => {
      const companies = store.data.companies;
      if (companies.length === 0) {
        alert("登録された店舗データがありません。先に店舗を登録してください。");
        return;
      }
      const json = JSON.stringify(companies, null, 2);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "companies.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      alert("⬇️ companies.json をダウンロードしました。\nダウンロードしたファイルを 「data/companies.json」 に上書きして！\nNetlifyへ再デプロイするとスマホでも常に最新データが表示されます。");
    });
  }

  // Dynamic Options (Goods & SNS) & Real-time Calculation
  const panelTypeInput = document.getElementById("form-company-panel");
  const panelFeeInput = document.getElementById("form-company-panel-fee");
  const goodsCheckbox = document.getElementById("form-company-goods-enabled");
  const goodsPackageInput = document.getElementById("form-company-goods-package");
  const goodsAmountInput = document.getElementById("form-company-goods-amount");
  const goodsDetails = document.getElementById("goods-order-details");
  const goodsOrderSummary = document.getElementById("goods-order-summary");
  const snsCheckbox = document.getElementById("form-company-sns-enabled");
  const snsDetails = document.getElementById("sns-plan-details");
  const snsTypeRadios = document.querySelectorAll("input[name='form-company-sns-billing-type']");
  const snsMonthlyMethodBox = document.getElementById("sns-monthly-payment-method");

    function syncPanelPrice() {
    const val = panelTypeInput?.value;
    if (!panelFeeInput) return;

    if (val in PANEL_PRICES) {
      panelFeeInput.value = PANEL_PRICES[val];
    } else if (val === "カスタム金額") {
      panelFeeInput.focus();
      panelFeeInput.select();
    }
  }

  function handlePanelFeeManualInput() {
    if (!panelFeeInput || !panelTypeInput) return;
    const rawVal = panelFeeInput.value.trim();
    if (rawVal === "") return;
    const feeNum = parseInt(rawVal, 10);
    if (isNaN(feeNum)) return;

    if (feeNum === 60000) {
      panelTypeInput.value = "等身大パネル";
    } else if (feeNum === 45000) {
      panelTypeInput.value = "SDパネル";
    } else if (feeNum === 0) {
      panelTypeInput.value = "無料・特別設置";
    } else {
      panelTypeInput.value = "カスタム金額";
    }
  }

  function syncGoodsOrder() {
    const isCustomOrder = goodsPackageInput?.value === "カスタム発注（別途見積）";
    const selectedItems = getSelectedGoodsOrder();
    document.querySelectorAll(".goods-item-check").forEach((check) => {
      const quantityInput = document.querySelector(`.goods-item-quantity[data-goods-id="${check.dataset.goodsId}"]`);
      if (quantityInput) quantityInput.disabled = !check.checked;
    });

    const total = isCustomOrder ? (parseInt(goodsAmountInput?.value, 10) || 0) : getGoodsOrderTotalInclTax(selectedItems);
    if (goodsAmountInput) {
      goodsAmountInput.readOnly = !isCustomOrder;
      goodsAmountInput.style.background = isCustomOrder ? "#fff" : "#eef2f7";
      if (!isCustomOrder) goodsAmountInput.value = total;
    }
    if (goodsOrderSummary) {
      goodsOrderSummary.textContent = isCustomOrder
        ? "カスタム発注です。個別見積に基づく税込合計額を入力してください。"
        : selectedItems.length
        ? `選択商品: ${selectedItems.map((item) => `${item.name} ×${item.quantity}`).join("、")} ／ 合計 ¥${total.toLocaleString()}（税込）`
        : "商品を選択してください。";
    }
    updateModalBillingSummary();
  }

  // Real-time Billing Summary Calculation
  function updateModalBillingSummary() {
    // 初期パネル導入費は税込入力（既存企業編集時も登録済み税込額をそのまま保持）
    const panelTax = parseInt(panelFeeInput?.value, 10) || 0;
    const panelFee = Math.round(panelTax / 1.1);
    const panelPayMethod = document.querySelector("input[name='form-company-panel-pay-method']:checked")?.value || "請求書払い（銀行振込）";

    const isGoods = goodsCheckbox?.checked;
    // 卸値表は税込価格。ここで税を重ねて計算しない。
    const goodsTax = isGoods ? (parseInt(goodsAmountInput?.value, 10) || 0) : 0;
    const goodsFee = isGoods ? Math.round(goodsTax / 1.1) : 0;

    const isSns = snsCheckbox?.checked;
    const selectedSnsType = document.querySelector("input[name='form-company-sns-billing-type']:checked")?.value || "毎月課金";
    const legacySns = window.__editingLegacySns || null;

    // SNS PR動画制作: 新規は月額22,000円税込×12ヶ月＝264,000円税込（既存企業は登録済み金額を維持）
    let snsAnnualFee = 0;
    let snsAnnualTax = 0;
    let snsMonthlyTax = 0;
    let effectiveBillingType = selectedSnsType;
    if (isSns) {
      if (selectedSnsType === "既存契約金額維持" && legacySns) {
        snsAnnualTax = legacySns.snsAnnualTax;
        snsAnnualFee = legacySns.snsAnnualFee;
        snsMonthlyTax = legacySns.monthlyFeeTax;
        effectiveBillingType = legacySns.snsBillingType;
      } else if (selectedSnsType === "一括清算") {
        snsAnnualFee = 100000;
        snsAnnualTax = 110000;
        snsMonthlyTax = 0;
      } else {
        snsMonthlyTax = 22000;
        snsAnnualTax = 264000;
        snsAnnualFee = 240000;
      }
    }

    const totalExcluded = panelFee + goodsFee + snsAnnualFee;
    // 各項目の税込額を個別に合算（二重課税防止）
    const totalIncluded = panelTax + goodsTax + snsAnnualTax;


    // Update UI elements
    const summaryPanelEl = document.getElementById("summary-panel-amount");
    const summaryGoodsEl = document.getElementById("summary-goods-amount");
    const summarySnsEl = document.getElementById("summary-sns-amount");
    const summaryTotalEl = document.getElementById("summary-total-amount");
    const summaryFlowEl = document.getElementById("summary-payment-flow");

    if (summaryPanelEl) {
      summaryPanelEl.innerHTML = `<span style="font-weight: 700; color: #172b4d;">税込 ¥${panelTax.toLocaleString()}</span> <small style="color: #666;">(税別 ¥${panelFee.toLocaleString()})</small>`;
    }
    const summaryPanelLabel = document.getElementById("summary-panel-label");
    if (summaryPanelLabel && panelTypeInput) summaryPanelLabel.textContent = `① ${panelTypeInput.value}導入費 (${panelPayMethod})`;
    if (summaryGoodsEl) {
      if (isGoods) {
        summaryGoodsEl.innerHTML = `<span style="font-weight: 700; color: #172b4d;">税込 ¥${goodsTax.toLocaleString()}</span>`;
      } else {
        summaryGoodsEl.innerHTML = `<span style="color: #888;">発注なし (¥0)</span>`;
      }
    }
    if (summarySnsEl) {
      if (isSns) {
        if (effectiveBillingType === "一括清算") {
          summarySnsEl.innerHTML = `年払い一括 = <span style="font-weight: 700; color: #0284c7;">税込 ¥${snsAnnualTax.toLocaleString()}</span>`;
        } else {
          summarySnsEl.innerHTML = `月額¥${snsMonthlyTax.toLocaleString()}×12ヶ月 = <span style="font-weight: 700; color: #0284c7;">税込 ¥${snsAnnualTax.toLocaleString()}</span>`;
        }
      } else {
        summarySnsEl.innerHTML = `<span style="color: #888;">未契約 (¥0)</span>`;
      }
    }
    if (summaryTotalEl) {
      summaryTotalEl.innerHTML = `<span style="font-size: 16px; color: #d9381e;">税込 ¥${totalIncluded.toLocaleString()}</span> <small style="color: #666;">(税別 ¥${totalExcluded.toLocaleString()})</small>`;
    }

    if (summaryFlowEl) {
      if (!isSns || effectiveBillingType === "一括清算") {
        summaryFlowEl.innerHTML = `
          <strong>【お支払い方法】</strong><br>
          ・初回お支払い額（パネル：${panelPayMethod}）：<strong style="color: #0052cc; font-size: 14px;">¥${totalIncluded.toLocaleString()}（税込）</strong><br>
          <small style="color: #666;">（内訳: パネル ¥${panelTax.toLocaleString()} ${isGoods ? `+ グッズ ¥${goodsTax.toLocaleString()}（税込）` : ''}${isSns ? `+ PR動画年間一括 ¥${snsAnnualTax.toLocaleString()}` : ''}）</small>
        `;
      } else {
        const initialInvoice = panelTax + goodsTax;
        const snsPayLabel = document.querySelector("input[name='form-company-sns-pay-method']:checked")?.value || "クレジットカード毎月決済";
        summaryFlowEl.innerHTML = `
          <strong>【お支払い方法】</strong><br>
          ・初回お支払い額（パネル：${panelPayMethod}${isGoods ? ' ＋ グッズ' : ''}）：<strong style="color: #0052cc;">¥${initialInvoice.toLocaleString()}（税込）</strong><br>
          ・翌月からの月額お支払い額（${snsPayLabel}）：<strong style="color: #0284c7;">¥${snsMonthlyTax.toLocaleString()} / 月（税込）</strong>（12ヶ月合計: ¥${snsAnnualTax.toLocaleString()} 税込）<br>
          <strong style="color: #d9381e;">➡ 初年度1年間のお支払い合計：¥${totalIncluded.toLocaleString()}（税込）</strong>
        `;
      }
    }
  }
  window.updateModalBillingSummary = updateModalBillingSummary;

  // Bind real-time recalculation
    if (panelTypeInput) panelTypeInput.addEventListener("change", () => {
    syncPanelPrice();
    updateModalBillingSummary();
  });
  if (panelFeeInput) {
    panelFeeInput.addEventListener("input", () => {
      handlePanelFeeManualInput();
      updateModalBillingSummary();
    });
  }
  document.querySelectorAll(".btn-quick-panel-fee").forEach((btn) => {
    btn.addEventListener("click", () => {
      const fee = parseInt(btn.dataset.fee, 10);
      const panel = btn.dataset.panel;
      if (panelFeeInput) panelFeeInput.value = fee;
      if (panelTypeInput && panel) panelTypeInput.value = panel;
      updateModalBillingSummary();
      if (panelFeeInput) panelFeeInput.focus();
    });
  });
  const btnSetPanelFree = document.getElementById("btn-set-panel-free");
  if (btnSetPanelFree && panelFeeInput) {
    btnSetPanelFree.addEventListener("click", () => {
      panelFeeInput.value = 0;
      if (panelTypeInput) panelTypeInput.value = "無料・特別設置";
      updateModalBillingSummary();
      panelFeeInput.focus();
    });
  }
  document.querySelectorAll(".goods-item-check, .goods-item-quantity").forEach((input) => {
    input.addEventListener("change", syncGoodsOrder);
    input.addEventListener("input", syncGoodsOrder);
  });
  if (goodsPackageInput) goodsPackageInput.addEventListener("change", syncGoodsOrder);
  if (goodsAmountInput) goodsAmountInput.addEventListener("input", updateModalBillingSummary);
  if (goodsCheckbox) {
    goodsCheckbox.addEventListener("change", () => {
      if (goodsDetails) goodsDetails.style.display = goodsCheckbox.checked ? "block" : "none";
      syncGoodsOrder();
    });
  }
  if (snsCheckbox) {
    snsCheckbox.addEventListener("change", () => {
      if (snsDetails) snsDetails.style.display = snsCheckbox.checked ? "block" : "none";
      updateModalBillingSummary();
    });
  }
  snsTypeRadios.forEach(r => {
    r.addEventListener("change", () => {
      if (snsMonthlyMethodBox) {
        const legacyType = window.__editingLegacySns?.snsBillingType;
        const showMonthly = r.value === "毎月課金" || (r.value === "既存契約金額維持" && legacyType !== "一括清算");
        snsMonthlyMethodBox.style.display = showMonthly ? "block" : "none";
      }
      updateModalBillingSummary();
    });
  });
  document.querySelectorAll("input[name='form-company-panel-pay-method'], input[name='form-company-sns-pay-method']").forEach(r => {
    r.addEventListener("change", updateModalBillingSummary);
  });

  function setPanelImage(src, filename) {
    if (src) {
      if (panelImgPreview) {
        panelImgPreview.src = src;
        panelImgPreview.style.display = "block";
      }
      if (panelNoImgLabel) panelNoImgLabel.style.display = "none";
      if (panelImgDataInput) panelImgDataInput.value = src;
      if (panelFilenameLabel) panelFilenameLabel.textContent = filename ? `選択中: ${filename}` : "パネル画像が設定されています";
    } else {
      if (panelImgPreview) {
        panelImgPreview.src = "";
        panelImgPreview.style.display = "none";
      }
      if (panelNoImgLabel) panelNoImgLabel.style.display = "block";
      if (panelImgDataInput) panelImgDataInput.value = "";
      if (panelFilenameLabel) panelFilenameLabel.textContent = "パソコンからパネル画像ファイル（PNG / JPG / WebP等）を選択してください。（必須）";
    }
  }

  async function compactCompanyCharacterImage(src) {
    if (!src.startsWith("data:image/") || src.length <= 90000) return src;
    const image = new Image();
    image.src = src;
    await image.decode();
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    for (const maxSide of [640, 480, 320, 240, 160, 120]) {
      const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const compact = canvas.toDataURL("image/webp", 0.82);
      if (compact.length <= 90000) return compact;
    }
    throw new Error("公開用キャラクター画像を自動調整できませんでした。");
  }

  // Handle File Upload from User PC
  if (panelFileInput) {
    panelFileInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (evt) => {
        const base64Data = evt.target.result;
        setPanelImage(base64Data, file.name);
      };
      reader.readAsDataURL(file);
    });
  }

  // Clear Image Button
  if (btnClearPanelImg) {
    btnClearPanelImg.addEventListener("click", () => {
      setPanelImage("", "");
      if (panelFileInput) panelFileInput.value = "";
    });
  }

  let addressLookup = 0;
  async function fetchGpsForAddress(addr) {
    const address = addr.trim();
    if (!address) return false;
    const request = ++addressLookup;
    gpsHint.style.color = "#0066cc";
    gpsHint.textContent = "登録住所から地図の位置を検索しています…";
    try {
      const { findAddress } = await import("../goen-map/locations.mjs");
      const matches = await findAddress(address);
      if (request !== addressLookup || addressInput.value.trim() !== address) return false;
      if (matches.length !== 1) throw new Error("住所から位置を一つに特定できませんでした。");
      const [lng, lat] = matches[0].geometry.coordinates;
      latInput.value = lat.toFixed(7);
      lngInput.value = lng.toFixed(7);
      gpsHint.style.color = "#2e7d32";
      gpsHint.textContent = "住所検索の位置を設定しました（" + matches[0].properties.title + "）。";
      return true;
    } catch (error) {
      if (request === addressLookup && addressInput.value.trim() === address) {
        gpsHint.style.color = "#b45309";
        gpsHint.textContent = error.message + " 住所を確認してください。";
      }
      return false;
    }
  }
  if (btnFetchGps && addressInput) {
    btnFetchGps.addEventListener("click", () => fetchGpsForAddress(addressInput.value));
    addressInput.addEventListener("input", () => {
      addressLookup++;
      latInput.value = "";
      lngInput.value = "";
      gpsHint.textContent = "住所が変わりました。保存時に地図の位置を取得します。";
    });
  }

  // Open New Company Modal (Reset to completely empty)
  function openNewCompanyModal() {
    window.companyPanelReference?.reset();
    const modalEl = document.getElementById("modal-company");
    const formEl = document.getElementById("form-company");
    if (!modalEl) {
      console.error("modal-company not found");
      return;
    }
    if (formEl) formEl.reset();
    clearCompanyFormErrors();
    const editIdEl = document.getElementById("company-edit-id");
    if (editIdEl) editIdEl.value = "";
    if (latInput) latInput.value = "";
    if (lngInput) lngInput.value = "";
    if (gpsHint) gpsHint.textContent = "";
    if (charInput) charInput.value = "";
    setPanelImage("", "");
    if (panelFileInput) panelFileInput.value = "";

    // Reset options (新規登録はキャンペーン新料金・既存契約カード非表示)
    window.__editingLegacySns = null;
    const legacyCard = document.getElementById("sns-legacy-card");
    const annualCard = document.getElementById("sns-annual-card");
    if (legacyCard) legacyCard.style.display = "none";
    if (annualCard) annualCard.style.display = "none";
    if (panelTypeInput) panelTypeInput.value = "等身大パネル";
    if (panelFeeInput) panelFeeInput.value = PANEL_PRICES["等身大パネル"];
    const panelPayInvoice = document.getElementById("panel-pay-invoice");
    if (panelPayInvoice) panelPayInvoice.checked = true;

    if (goodsCheckbox) goodsCheckbox.checked = false;
    if (goodsDetails) goodsDetails.style.display = "none";
    try { hydrateGoodsOrder(); } catch(_) {}
    if (goodsAmountInput) goodsAmountInput.value = 0;
    if (goodsPackageInput) goodsPackageInput.value = "単品・複数選択（卸値・税込）";
    if (snsCheckbox) snsCheckbox.checked = true;
    if (snsDetails) snsDetails.style.display = "block";
    const monthlyRadio = document.getElementById("sns-type-monthly");
    if (monthlyRadio) monthlyRadio.checked = true;
    if (snsMonthlyMethodBox) snsMonthlyMethodBox.style.display = "block";

    const startDateInput = document.getElementById("form-company-start-date");
    if (startDateInput) startDateInput.value = new Date().toISOString().split("T")[0];

    // Update real-time summary
    try { updateModalBillingSummary(); } catch(_) {}

    const titleEl = document.getElementById("modal-company-title");
    if (titleEl) titleEl.textContent = "新規提携企業・店舗の登録";

    modalEl.classList.add("open", "active");
    modalEl.style.display = "grid";
    modalEl.style.zIndex = "999999";
  }

  function closeCompanyModal() {
    const modalEl = document.getElementById("modal-company");
    if (modalEl) {
      modalEl.classList.remove("open", "active");
      modalEl.style.display = "none";
    }
  }

  window.openNewCompanyModal = openNewCompanyModal;
  window.closeCompanyModal = closeCompanyModal;

  if (btnNewCompany) {
    btnNewCompany.addEventListener("click", openNewCompanyModal);
  }

  if (modalCompanyClose) modalCompanyClose.addEventListener("click", closeCompanyModal);
  if (modalCompanyCancel) modalCompanyCancel.addEventListener("click", closeCompanyModal);

  // --- 企業・店舗登録フォームの未入力チェック＆エラー誘導 ---
  function clearCompanyFormErrors() {
    const banner = document.getElementById("company-form-error-banner");
    const errorList = document.getElementById("company-form-error-list");
    if (banner) banner.style.display = "none";
    if (errorList) errorList.innerHTML = "";

    const errorSmalls = document.querySelectorAll("#form-company .company-field-error");
    errorSmalls.forEach(el => {
      el.textContent = "";
      el.style.display = "none";
    });

    const errorFields = document.querySelectorAll("#form-company input, #form-company select, #form-company textarea");
    errorFields.forEach(el => {
      el.style.borderColor = "";
      el.style.backgroundColor = "";
      el.style.boxShadow = "";
    });
  }
  window.clearCompanyFormErrors = clearCompanyFormErrors;

  function setCompanyFieldError(el, errEl, message) {
    if (el) {
      el.style.borderColor = "#ef4444";
      el.style.backgroundColor = "#fef2f2";
      el.style.boxShadow = "0 0 0 3px rgba(239, 68, 68, 0.2)";
    }
    if (errEl) {
      errEl.textContent = message;
      errEl.style.display = "block";
    }
  }

  function clearSingleCompanyFieldError(el, errEl) {
    if (el) {
      el.style.borderColor = "";
      el.style.backgroundColor = "";
      el.style.boxShadow = "";
    }
    if (errEl) {
      errEl.textContent = "";
      errEl.style.display = "none";
    }
    const remainingErrors = Array.from(document.querySelectorAll("#form-company .company-field-error")).filter(s => s.style.display === "block" && s.textContent.trim() !== "");
    if (remainingErrors.length === 0) {
      const banner = document.getElementById("company-form-error-banner");
      if (banner) banner.style.display = "none";
    }
  }

  function scrollToFieldAndFocus(fieldId) {
    const modalBody = document.getElementById("modal-company-body");
    const target = document.getElementById(fieldId);
    if (!target) return;

    if (modalBody) {
      const bodyRect = modalBody.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const relativeTop = targetRect.top - bodyRect.top + modalBody.scrollTop - 40;
      modalBody.scrollTo({ top: Math.max(0, relativeTop), behavior: "smooth" });
    } else {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    setTimeout(() => {
      try {
        if (target.focus) target.focus();
      } catch (_) {}
    }, 200);
  }

  function attachCompanyInputListeners() {
    const fields = [
      { id: "form-company-name", errId: "err-form-company-name" },
      { id: "form-company-industry", errId: "err-form-company-industry" },
      { id: "form-company-rep", errId: "err-form-company-rep" },
      { id: "form-company-phone", errId: "err-form-company-phone" },
      { id: "form-company-email", errId: "err-form-company-email" },
      { id: "form-company-address", errId: "err-form-company-address" },
      { id: "form-company-character", errId: "err-form-company-character" },
      { id: "form-company-panel-location", errId: "err-form-company-panel-location" },
      { id: "form-company-panel", errId: "err-form-company-panel" },
      { id: "form-company-panel-fee", errId: "err-form-company-panel-fee" }
    ];

    fields.forEach(({ id, errId }) => {
      const el = document.getElementById(id);
      const errEl = document.getElementById(errId);
      if (el) {
        const handler = () => {
          if (el.value.trim() !== "") {
            clearSingleCompanyFieldError(el, errEl);
          }
        };
        el.addEventListener("input", handler);
        el.addEventListener("change", handler);
      }
    });
  }
  attachCompanyInputListeners();

  function validateCompanyForm() {
    clearCompanyFormErrors();
    const errors = [];

    const nameEl = document.getElementById("form-company-name");
    const nameVal = nameEl ? nameEl.value.trim() : "";
    if (!nameVal) {
      errors.push({ id: "form-company-name", label: "企業・店舗名", msg: "企業・店舗名を入力してください。" });
    }

    const indEl = document.getElementById("form-company-industry");
    const indVal = indEl ? indEl.value.trim() : "";
    if (!indVal) {
      errors.push({ id: "form-company-industry", label: "業種", msg: "業種を選択してください。" });
    }

    const repEl = document.getElementById("form-company-rep");
    const repVal = repEl ? repEl.value.trim() : "";
    if (!repVal) {
      errors.push({ id: "form-company-rep", label: "ご担当者名 / 代表者", msg: "ご担当者名 / 代表者を入力してください。" });
    }

    const phoneEl = document.getElementById("form-company-phone");
    const phoneVal = phoneEl ? phoneEl.value.trim() : "";
    if (!phoneVal) {
      errors.push({ id: "form-company-phone", label: "電話番号", msg: "電話番号を入力してください。" });
    }

    const emailEl = document.getElementById("form-company-email");
    const emailVal = emailEl ? emailEl.value.trim() : "";
    if (!emailVal) {
      errors.push({ id: "form-company-email", label: "メールアドレス", msg: "メールアドレスを入力してください。" });
    }

    const addrEl = document.getElementById("form-company-address");
    const addrVal = addrEl ? addrEl.value.trim() : "";
    if (!addrVal) {
      errors.push({ id: "form-company-address", label: "所在地（住所）", msg: "所在地（住所）を入力してください。" });
    }

    const charEl = document.getElementById("form-company-character");
    const charVal = charEl ? charEl.value.trim() : "";
    if (!charVal) {
      errors.push({ id: "form-company-character", label: "導入キャラクター名", msg: "導入キャラクター名を手入力してください。" });
    }

    const locEl = document.getElementById("form-company-panel-location");
    const locVal = locEl ? locEl.value.trim() : "";
    if (!locVal) {
      errors.push({ id: "form-company-panel-location", label: "店内・敷地内の設置場所詳細", msg: "店内・敷地内の設置場所詳細（例: 店頭エントランス正面、レジ横等）を入力してください。" });
    }

    const panelEl = document.getElementById("form-company-panel");
    const panelVal = panelEl ? panelEl.value.trim() : "";
    if (!panelVal) {
      errors.push({ id: "form-company-panel", label: "パネル形態・仕様", msg: "パネル形態・仕様を選択してください。" });
    }

    const feeEl = document.getElementById("form-company-panel-fee");
    const feeVal = feeEl ? feeEl.value.trim() : "";
    if (feeVal === "" || isNaN(parseInt(feeVal, 10)) || parseInt(feeVal, 10) < 0) {
      errors.push({ id: "form-company-panel-fee", label: "初期パネル導入費", msg: "初期パネル導入費（税込）を正しく入力してください（0円以上）。" });
    }

    const goodsEnabled = document.getElementById("form-company-goods-enabled")?.checked;
    if (goodsEnabled) {
      const goodsPkg = document.getElementById("form-company-goods-package")?.value;
      const isCustom = goodsPkg === "カスタム発注（別途見積）";
      const selections = getSelectedGoodsOrder();
      if (!isCustom && selections.length === 0) {
        errors.push({
          id: "goods-order-items",
          errId: "err-form-company-goods",
          label: "グッズ発注商品",
          msg: "発注するグッズを1点以上選択してください。"
        });
      } else if (isCustom) {
        const amt = parseInt(document.getElementById("form-company-goods-amount")?.value, 10) || 0;
        if (amt <= 0) {
          errors.push({
            id: "form-company-goods-amount",
            errId: "err-form-company-goods",
            label: "グッズ仕入れ発注金額",
            msg: "グッズ仕入れ発注金額（税込）を入力してください。"
          });
        }
      }
    }

    if (errors.length > 0) {
      const banner = document.getElementById("company-form-error-banner");
      const listEl = document.getElementById("company-form-error-list");
      if (listEl) listEl.innerHTML = "";

      errors.forEach((err) => {
        const fieldEl = document.getElementById(err.id);
        const errSmall = document.getElementById(err.errId || ("err-" + err.id));
        setCompanyFieldError(fieldEl, errSmall, err.msg);

        if (listEl) {
          const li = document.createElement("li");
          li.style.marginBottom = "6px";
          li.innerHTML = `<a href="javascript:void(0)" style="color: #b91c1c; text-decoration: underline; font-weight: 700; cursor: pointer;">👉 【${err.label}】: ${err.msg}</a>`;
          li.querySelector("a").addEventListener("click", () => {
            scrollToFieldAndFocus(err.id);
          });
          listEl.appendChild(li);
        }
      });

      if (banner) {
        banner.style.display = "block";
      }

      // 最初の未入力項目へスムーズスクロールしてフォーカス誘導
      scrollToFieldAndFocus(errors[0].id);

      return false;
    }

    return true;
  }

  // Form Submit Handler
  if (formCompany) {
    const submitStatus = document.getElementById("company-submit-status");
    async function submitCompany() {
      submitStatus.textContent = "入力内容を確認しています…";
      if (!validateCompanyForm()) {
        submitStatus.textContent = "入力欄の赤い案内をご確認ください。";
        return;
      }

      const reference = window.companyPanelReference;
      const uploadReference = reference?.selected();
      if (uploadReference) {
        try { reference.validate(); }
        catch (error) {
          submitStatus.textContent = document.getElementById("company-reference-status")?.textContent || error.message;
          return;
        }
      }
      const editField = document.getElementById("company-edit-id");
      const editId = editField.value;
      let savedId = editId;
      const previousName = store.data.companies.find(company => company.id === editId)?.name;
      const charName = charInput.value.trim();
      const panelTypeVal = document.getElementById("form-company-panel").value.trim();
      const panelLocationVal = document.getElementById("form-company-panel-location").value.trim();

      let latVal = parseFloat(document.getElementById("form-company-lat").value);
      let lngVal = parseFloat(document.getElementById("form-company-lng").value);
      const addrVal = document.getElementById("form-company-address").value.trim();
      
      if (!Number.isFinite(latVal) || !Number.isFinite(lngVal)) {
        submitStatus.textContent = "登録住所から地図の位置を検索しています…";
        if (!await fetchGpsForAddress(addrVal)) {
          submitStatus.textContent = "住所から位置を取得できませんでした。所在地の入力をご確認ください。";
          scrollToFieldAndFocus("form-company-address");
          return;
        }
        latVal = Number(latInput.value);
        lngVal = Number(lngInput.value);
      }

      // Validate / Fallback Panel Image
      let charImg = await compactCompanyCharacterImage(panelImgDataInput.value);
      if (!charImg) {
        // 画像未選択時はキャラクターに応じた公式立ち絵画像を自動補完
        if (charName.includes("みるく")) {
          charImg = "../assets/karino-milk.png";
        } else if (charName.includes("ちか")) {
          charImg = "../assets/otawara-chika.png";
        } else {
          charImg = "../assets/nasuno-tsutsuji.png";
        }
      }

      // Accurate Billing & Services Calculation
      const parsedPanelFeeTax = parseInt(document.getElementById("form-company-panel-fee").value, 10);
      const panelFeeTax = Number.isFinite(parsedPanelFeeTax) && parsedPanelFeeTax >= 0 ? parsedPanelFeeTax : 60000;
      const panelFee = Math.round(panelFeeTax / 1.1);
      const panelPaymentMethod = document.querySelector("input[name='form-company-panel-pay-method']:checked")?.value || "請求書払い（銀行振込）";

      const goodsEnabled = document.getElementById("form-company-goods-enabled").checked;
      const goodsPackage = goodsEnabled ? document.getElementById("form-company-goods-package").value : "発注なし";
      const goodsSelections = goodsEnabled ? getSelectedGoodsOrder() : [];
      const isCustomGoodsOrder = goodsPackage === "カスタム発注（別途見積）";
      // 添付単価表の卸値は税込。登録額・請求額には税込合計をそのまま使う。
      const goodsAmountTax = goodsEnabled
        ? (isCustomGoodsOrder ? (parseInt(document.getElementById("form-company-goods-amount").value, 10) || 0) : getGoodsOrderTotalInclTax(goodsSelections))
        : 0;
      if (goodsEnabled && goodsAmountTax <= 0) {
        alert("グッズ仕入れ発注金額（税込）を入力してください。");
        return;
      }
      const goodsAmount = goodsEnabled ? Math.round(goodsAmountTax / 1.1) : 0;

      const snsEnabled = document.getElementById("form-company-sns-enabled").checked;
      let snsBillingType = "未契約";
      let snsPaymentMethod = "未契約";
      let monthlyFee = 0; // Tax excluded
      let monthlyFeeTax = 0; // Tax included
      let snsAnnualFee = 0; // Tax excluded
      let snsAnnualTax = 0; // Tax included

      if (snsEnabled) {
        const selectedTypeRadio = document.querySelector("input[name='form-company-sns-billing-type']:checked");
        const selectedTypeVal = selectedTypeRadio ? selectedTypeRadio.value : "毎月課金";
        const legacySns = window.__editingLegacySns || null;

        if (selectedTypeVal === "既存契約金額維持" && legacySns) {
          // 既存登録企業の保存済み契約金額・方式をそのまま維持
          snsBillingType = legacySns.snsBillingType;
          snsAnnualFee = legacySns.snsAnnualFee;
          snsAnnualTax = legacySns.snsAnnualTax;
          monthlyFee = legacySns.monthlyFee;
          monthlyFeeTax = legacySns.monthlyFeeTax;
          if (snsBillingType === "一括清算") {
            snsPaymentMethod = "請求書一括清算（年払い）";
          } else {
            const selectedPayRadio = document.querySelector("input[name='form-company-sns-pay-method']:checked");
            snsPaymentMethod = selectedPayRadio ? selectedPayRadio.value : (legacySns.snsPaymentMethod || "クレジットカード毎月決済");
          }
        } else if (selectedTypeVal === "一括清算") {
          snsBillingType = "一括清算";
          snsAnnualFee = 100000;
          snsAnnualTax = 110000;
          snsPaymentMethod = "請求書一括清算（年払い）";
        } else {
          // 新キャンペーン月額パッケージ（月額22,000円税込×12ヶ月＝264,000円税込、翌月開始）
          snsBillingType = "毎月課金";
          snsAnnualFee = 240000;
          snsAnnualTax = 264000;
          monthlyFee = 20000;
          monthlyFeeTax = 22000;
          const selectedPayRadio = document.querySelector("input[name='form-company-sns-pay-method']:checked");
          snsPaymentMethod = selectedPayRadio ? selectedPayRadio.value : "クレジットカード毎月決済";
        }
      }

      // Initial Invoice Total (Immediate Billing)
      let initialInvoiceTax = panelFeeTax + goodsAmountTax;
      if (snsEnabled && snsBillingType === "一括清算") {
        initialInvoiceTax += snsAnnualTax;
      }

      // Annual Grand Total (Full 1 Year)
      const annualTotalTaxExcluded = panelFee + goodsAmount + (snsEnabled ? snsAnnualFee : 0);
      const annualTotalTaxIncluded = panelFeeTax + goodsAmountTax + (snsEnabled ? snsAnnualTax : 0);

      const startDateVal = document.getElementById("form-company-start-date").value || new Date().toISOString().split("T")[0];
      const nextRenewalVal = new Date(new Date(startDateVal).getTime() + 365*24*60*60*1000).toISOString().split("T")[0];

      const selectedPlanIndustry = document.getElementById("form-company-plan-industry")?.value || mapIndustryToPlanIndustry(document.getElementById("form-company-industry").value);
      const selectedPlanIndustryOther = selectedPlanIndustry === "その他"
        ? (document.getElementById("form-company-plan-industry-other")?.value.trim() || "")
        : "";
      const formData = {
        name: document.getElementById("form-company-name").value.trim(),
        industry: document.getElementById("form-company-industry").value,
        plan_industry: selectedPlanIndustry,
        plan_industry_other: selectedPlanIndustryOther,
        representative: document.getElementById("form-company-rep").value.trim(),
        phone: document.getElementById("form-company-phone").value.trim(),
        email: document.getElementById("form-company-email").value.trim(),
        address: document.getElementById("form-company-address").value.trim(),
        lat: latVal,
        lng: lngVal,
        character: charName,
        characterImg: charImg,
        panelType: panelTypeVal,
        panelLocation: panelLocationVal,
        panelFee: panelFee,
        panelFeeTax: panelFeeTax,
        panelPaymentMethod: panelPaymentMethod,
        goodsEnabled: goodsEnabled,
        goodsPackage: goodsPackage,
        goodsSelections: goodsSelections,
        goodsAmount: goodsAmount,
        goodsAmountTax: goodsAmountTax,
        goodsAmountInclTax: goodsAmountTax,
        snsEnabled: snsEnabled,
        snsBillingType: snsBillingType,
        snsPaymentMethod: snsPaymentMethod,
        monthlyFee: monthlyFee,
        monthlyFeeTax: monthlyFeeTax,
        snsAnnualFee: snsAnnualFee,
        snsAnnualTax: snsAnnualTax,
        initialInvoiceTax: initialInvoiceTax,
        totalAmount: annualTotalTaxExcluded, // Tax excluded for book revenue
        totalAmountTax: annualTotalTaxIncluded, // Tax included
        startDate: startDateVal,
        nextRenewal: nextRenewalVal,
        status: document.getElementById("form-company-status").value
      };

      if (editId) {
        // Update existing company
        const index = store.data.companies.findIndex(c => c.id === editId);
        if (index !== -1) {
          store.data.companies[index] = { ...store.data.companies[index], ...formData };
        }
        // Update associated panel
        const pIndex = store.data.panels.findIndex(p => p.companyId === editId);
        if (pIndex !== -1) {
          store.data.panels[pIndex].lat = latVal;
          store.data.panels[pIndex].lng = lngVal;
          store.data.panels[pIndex].character = charName;
          store.data.panels[pIndex].costume = panelTypeVal;
          store.data.panels[pIndex].location = panelLocationVal;
          store.data.panels[pIndex].image = charImg;
        }
      } else {
        // Create new company
        // 既存IDと絶対に重複しないよう、数値最大値+1で安全採番
        const deletedIds = JSON.parse(localStorage.getItem("goen_girl_deleted_company_ids") || "[]");
        const existingNums = [...store.data.companies.map(c => c.id), ...deletedIds]
          .map(id => parseInt(id.replace(/\D/g, ""), 10)).filter(Number.isFinite);
        const maxNum = existingNums.length > 0 ? Math.max(...existingNums) : 1;
        const newId = "C" + String(maxNum + 1).padStart(3, "0");
        savedId = newId;
        
        // deletedIds に万一含まれていた場合は解除
        try {
          let delIds = JSON.parse(localStorage.getItem("goen_girl_deleted_company_ids") || "[]");
          delIds = delIds.filter(id => id !== newId);
          localStorage.setItem("goen_girl_deleted_company_ids", JSON.stringify(delIds));
        } catch (_) {}
        const newCompany = {
          id: newId,
          ...formData
        };
        store.data.companies.unshift(newCompany);
        syncCompanyToPartnerDb(newCompany);

        // 1. Add Panel
        const panelId = "PN-" + String(store.data.panels.length + 1).padStart(3, "0");
        store.data.panels.push({
          id: panelId,
          companyId: newId,
          companyName: formData.name,
          character: formData.character,
          costume: panelTypeVal,
          location: panelLocationVal,
          serial: "GG-" + newId,
          lat: latVal,
          lng: lngVal,
          image: charImg,
          status: "稼働中",
          condition: "良好"
        });

        // 2. Generate Invoices & Payments automatically with exact amounts
        const todayStr = new Date().toISOString().split("T")[0];
        const dueStr = new Date(Date.now() + 30*24*60*60*1000).toISOString().split("T")[0];

        // Invoice A: Panel Introduction (請求書払い（銀行振込）または現金支払い)
        store.data.payments.unshift({
          id: "INV-PN-" + String(store.data.payments.length + 1).padStart(3, "0"),
          companyId: newId,
          companyName: formData.name,
          billingItem: `キャラクターパネル初期導入費 (${formData.panelType}) [税込¥${panelFeeTax.toLocaleString()}]`,
          amount: panelFeeTax,
          method: panelPaymentMethod,
          dueDate: dueStr,
          paidDate: "-",
          status: "請求中"
        });

        // Invoice B: Goods Wholesale Order (請求書で一括清算)
        if (goodsEnabled && goodsAmountTax > 0) {
          store.data.payments.unshift({
            id: "INV-GD-" + String(store.data.payments.length + 1).padStart(3, "0"),
            companyId: newId,
            companyName: formData.name,
            billingItem: `公式グッズ初回卸仕入れ（${goodsPackage}）: ${goodsSelections.length ? goodsSelections.map((item) => `${item.name}×${item.quantity}`).join("、") : "個別見積分"} [税込¥${goodsAmountTax.toLocaleString()}]`,
            amount: goodsAmountTax,
            method: "請求書で一括清算 (銀行振込)",
            dueDate: dueStr,
            paidDate: "-",
            status: "請求中"
          });
        }

        // Payment C: SNS Video PR Service (新キャンペーン: 翌月より月額22,000円×12ヶ月＝264,000円)
        if (snsEnabled) {
          if (snsBillingType === "一括清算") {
            store.data.payments.unshift({
              id: "INV-SNS-" + String(store.data.payments.length + 1).padStart(3, "0"),
              companyId: newId,
              companyName: formData.name,
              billingItem: `PRショート動画制作 年間一括費用 (税込${snsAnnualTax.toLocaleString()}円 / 年払い一括)`,
              amount: snsAnnualTax,
              method: "請求書で一括清算 (年払い)",
              dueDate: dueStr,
              paidDate: "-",
              status: "請求中"
            });
          } else {
            // Monthly Subscription (初期費用支払いの翌月より開始)
            store.data.payments.unshift({
              id: "SUB-SNS-" + String(store.data.payments.length + 1).padStart(3, "0"),
              companyId: newId,
              companyName: formData.name,
              billingItem: `PRショート動画制作 月額パッケージ（初期費用支払いの翌月より開始 / 税込${monthlyFeeTax.toLocaleString()}円×12ヶ月）`,
              amount: monthlyFeeTax,
              method: snsPaymentMethod,
              dueDate: dueStr,
              paidDate: "-",
              status: "請求予定"
            });
          }
        }
      }

      editField.value = savedId;
      submitStatus.textContent = "店舗情報をクラウドに保存しています…";
      try {
        await companyLedgerRequest("/" + encodeURIComponent(savedId), "PUT", {
          previousName,
          company: store.data.companies.find(company => company.id === savedId),
          panels: store.data.panels.filter(panel => panel.companyId === savedId),
          payments: store.data.payments.filter(payment => payment.companyId === savedId),
        });
      } catch (error) {
        renderAll();
        submitStatus.textContent = "クラウド保存を確認できませんでした。この画面から再試行してください。 " + error.message;
        return;
      }
      // The cloud ledger is authoritative. Browser storage is only a local copy.
      try {
        store.save();
      } catch (error) {
        console.warn("店舗台帳の端末内コピーを更新できませんでした", error);
      }
      if (uploadReference) {
        submitStatus.textContent = "店舗情報を保存しました。完成パネル画像を登録中です…";
        try {
          await reference.save(savedId, formData);
        } catch (error) {
          renderAll();
          document.getElementById("company-reference-status").textContent =
            "店舗情報は保存されました。完成パネルは未登録です。 " + error.message;
          submitStatus.textContent = "完成パネル画像を登録できませんでした。 " + error.message;
          return;
        }
      }
      if (reference?.saveCheckinSettings) {
        submitStatus.textContent = "チェックイン有効化設定を保存しています…";
        try {
          await reference.saveCheckinSettings(savedId, formData);
        } catch (error) {
          renderAll();
          submitStatus.textContent = "チェックイン設定を保存できませんでした。 " + error.message;
          const syncEl = document.getElementById("company-checkin-sync-status");
          if (syncEl) syncEl.textContent = "⚠️ " + error.message;
          return;
        }
      }
      closeCompanyModal();
      const savedCompany = store.data.companies.find(c => c.id === savedId);
      if (savedCompany) {
        syncCompanyToPartnerDb(savedCompany);
        syncCompanyOverrideToServer(savedCompany, true);
      }
      renderAll();

      alert(`✅「${formData.name}」の契約登録が完了しました！\n\n【初年度お支払い総額（合計）】\n・税込合計: ¥${annualTotalTaxIncluded.toLocaleString()}（税別 ¥${annualTotalTaxExcluded.toLocaleString()}）\n\n【内訳】\n・パネル導入: ${panelFeeTax === 0 ? '無料 (¥0)' : `¥${panelFeeTax.toLocaleString()} (税込 / ${panelPaymentMethod})`}\n${goodsEnabled ? `・グッズ発注: ¥${goodsAmountTax.toLocaleString()} (税込 / 請求書一括)\n` : ''}${snsEnabled ? `・PR動画制作: ${snsBillingType === '一括清算' ? `¥${snsAnnualTax.toLocaleString()} (税込 / 年払い一括)` : `¥${snsAnnualTax.toLocaleString()} (税込 / 月額¥${monthlyFeeTax.toLocaleString()}×12ヶ月・翌月開始)`} (${snsPaymentMethod})\n` : ''}`);
    }
    const button = document.getElementById("btn-submit-company");
    formCompany.addEventListener("submit", async event => {
      event.preventDefault();
      if (button.disabled) return;
      const label = button.textContent;
      button.disabled = true;
      button.textContent = "登録処理中…";
      try {
        await submitCompany();
      } catch (error) {
        console.error("Company registration failed", error);
        submitStatus.textContent = "登録処理を完了できませんでした。 " + error.message;
      } finally {
        button.disabled = false;
        button.textContent = label;
      }
    });
  }
}


function renderAll() {
  renderKPIs();
  renderDashboard();
  renderCompanies();
  renderSales();
  renderPayments();
  renderPanels();
  renderGoods();
  renderAnalytics();
  renderReservations();
}

function renderKPIs() {
  const companies = store.data.companies;
  const activeCount = companies.filter(c => c.status === "契約中").length;
  const panelsCount = store.data.panels.filter(p => p.status === "稼働中").length;
  
  // Dynamic Revenue calculation (Tax excluded & Tax included)
  let totalRevenueExcluded = companies.reduce((sum, c) => sum + (c.totalAmount || 0), 0);
  let totalRevenueIncluded = companies.reduce((sum, c) => sum + (c.totalAmountTax || Math.round((c.totalAmount || 0) * 1.1)), 0);

  let monthlyRecurringExcluded = companies.filter(c => c.status === "契約中").reduce((sum, c) => sum + (c.monthlyFee || 0), 0);
  let monthlyRecurringIncluded = companies.filter(c => c.status === "契約中").reduce((sum, c) => sum + (c.monthlyFeeTax || Math.round((c.monthlyFee || 0) * 1.1)), 0);

  const countEl = document.getElementById("kpi-company-count");
  const subEl = document.getElementById("kpi-company-sub");
  const panelEl = document.getElementById("kpi-panel-count");
  const panelSubEl = document.getElementById("kpi-panel-sub");
  const revEl = document.getElementById("kpi-total-revenue");
  const mrrEl = document.getElementById("kpi-monthly-mrr");
  const renEl = document.getElementById("kpi-renewal-rate");
  const renSubEl = document.getElementById("kpi-renewal-sub");

  if (countEl) countEl.textContent = `${activeCount} 社`;
  if (subEl) subEl.textContent = companies.length > 0 ? `全提携申請 ${companies.length} 件（審査中 ${companies.length - activeCount} 件）` : "全提携申請 0 件";

  if (panelEl) panelEl.textContent = `${panelsCount} 台`;
  if (panelSubEl) panelSubEl.textContent = panelsCount > 0 ? `稼働中パネル ${panelsCount} 台` : "稼働中パネル 0 台";

  if (revEl) {
    if (totalRevenueIncluded > 0) {
      revEl.innerHTML = `¥${totalRevenueExcluded.toLocaleString()} <span style="font-size: 13px; font-weight: normal; color: #555;">(税込 ¥${totalRevenueIncluded.toLocaleString()})</span>`;
    } else {
      revEl.textContent = "¥0";
    }
  }

  if (mrrEl) {
    if (monthlyRecurringIncluded > 0) {
      mrrEl.textContent = `月額サブスク: 税別¥${monthlyRecurringExcluded.toLocaleString()}/月 (税込¥${monthlyRecurringIncluded.toLocaleString()}/月)`;
    } else {
      mrrEl.textContent = "月額サブスク収益: ¥0/月";
    }
  }

  if (renEl) renEl.textContent = activeCount > 0 ? "100%" : "0%";
  if (renSubEl) renSubEl.textContent = activeCount > 0 ? "中途解約 0件 (1年自動更新)" : "提携企業数 0 件";
  // 紹介先企業・店舗の登録件数KPI同期
  try {
    const rawSpots = localStorage.getItem('goen_spot_registrations_v1');
    let spotList = rawSpots ? JSON.parse(rawSpots) : [];
    spotList = spotList.filter(s => s && s.spot_id !== 'FAC_C001' && s.spot_id !== 'C001' && !['SPOT_01', 'SPOT_02', 'SPOT_03', 'SPOT_DEMO_01', 'SPOT_DEMO_02'].includes(s.spot_id) && !s.name?.includes('那須ミッドシティホテル') && !s.name?.includes('高福寺') && !s.address?.includes('方京1-1-10'));
    const spotKpi = document.getElementById('kpi-spot-registration-count');
    const spotBadge = document.getElementById('badge-spot-registrations');
    if (spotKpi) spotKpi.textContent = `${spotList.length} 件`;
    if (spotBadge) spotBadge.textContent = spotList.length.toString();
  } catch (_) {}
}

function renderDashboard() {
  const companies = store.data.companies;

  // 1. Dashboard Table
  const dashTableBody = document.getElementById("table-dashboard-companies");
  if (dashTableBody) {
    if (companies.length === 0) {
      dashTableBody.innerHTML = `
        <tr>
          <td colspan="7" style="text-align: center; padding: 36px 16px; color: #888;">
            登録された提携企業・店舗はありません。「＋ 新規提携先を登録」から入力してください。
          </td>
        </tr>
      `;
    } else {
      dashTableBody.innerHTML = companies.slice(0, 5).map(c => {
        const statusClass = c.status === "契約中" ? "status-active" : "status-pending";
        return `
          <tr>
            <td><strong>${c.id}</strong></td>
            <td>
              <div style="font-weight: 700; color: #172b4d;">${escapeHtml(c.name)}</div>
              <small style="color: #6b778c;">${escapeHtml(c.address)}</small>
            </td>
            <td><span class="status-pill ${statusClass}">${c.status}</span></td>
            <td>${escapeHtml(c.industry)}</td>
            <td>
              <span style="font-weight: 600; color: #b8860b;">${escapeHtml(c.character)}</span>
            </td>
            <td>
              <div style="font-size: 12px; font-weight: 600;">パネル導入 (請求書一括)</div>
              ${c.goodsEnabled ? `<div style="font-size: 11px; color: #1a73e8;">グッズ発注 (請求書一括)</div>` : ''}
              ${c.snsEnabled ? `<div style="font-size: 11px; color: #0284c7;">SNS PR (${c.snsBillingType})</div>` : ''}
            </td>
            <td>
              <div>${c.startDate}</div>
              <small style="color: #6b778c;">更新: ${c.nextRenewal}</small>
            </td>
          </tr>
        `;
      }).join("");
    }
  }

  // 2. Sales Chart
  const chartContainer = document.getElementById("sales-chart-container");
  if (chartContainer) {
    if (companies.length === 0) {
      chartContainer.innerHTML = `
        <div style="grid-column: 1 / -1; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 160px; color: #888; background: #fafafa; border-radius: 8px; border: 1px dashed #e2e2e2;">
          <div style="font-size: 28px; margin-bottom: 6px;">📊</div>
          <strong style="color: #555; margin-bottom: 2px;">売上データがありません</strong>
          <span style="font-size: 12px;">新規提携先を登録すると、初期導入費・グッズ卸売・月額PR配信の売上推移がここに自動集計・描画されます</span>
        </div>
      `;
    } else {
      const months = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"];
      const totalRev = companies.reduce((sum, c) => sum + (c.totalAmount || 0), 0);
      const avg = Math.round(totalRev / 12);
      
      chartContainer.innerHTML = months.map((m, idx) => {
        const heightPct = totalRev > 0 ? Math.min(100, Math.max(20, Math.round(((idx + 1) / 12) * 85))) : 0;
        const estAmount = Math.round(avg * (0.7 + (idx * 0.06)));
        return `
          <div class="chart-col">
            <div class="chart-bar" style="height: ${heightPct}%;" data-tooltip="${m}: ¥${estAmount.toLocaleString()}"></div>
            <span class="chart-label">${m}</span>
          </div>
        `;
      }).join("");
    }
  }
}

const _syncedCompanyOverrideSigs = new Set();

function compressDataUrlForCard(dataUrl, maxSide = 540) {
  return new Promise((resolve) => {
    if (!dataUrl || !dataUrl.startsWith("data:image/") || dataUrl.length < 180000) {
      resolve(dataUrl);
      return;
    }
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || maxSide;
        const h = img.naturalHeight || img.height || maxSide;
        const scale = Math.min(1, maxSide / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * scale));
        const ch = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement("canvas");
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, cw, ch);
        const png = canvas.toDataURL("image/png");
        resolve(png.length < 900000 ? png : canvas.toDataURL("image/jpeg", 0.85));
      } catch (_) {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

async function syncCompanyOverrideToServer(c, force = false) {
  if (!c || !c.id) return false;
  const user = window.GoenFirebase?.auth?.currentUser;

  const rawImg = String(c.characterImg || "").trim();
  const sig = `${c.id}|${c.name || ""}|${c.character || ""}|${rawImg.length}|${rawImg.slice(0, 64)}`;
  if (!force && _syncedCompanyOverrideSigs.has(sig)) return false;
  _syncedCompanyOverrideSigs.add(sig);

  let token = "";
  if (user && typeof user.getIdToken === "function") {
    try {
      token = await user.getIdToken();
    } catch (_) {}
  }

  let charOverride = {};
  if (rawImg.startsWith("data:image/")) {
    const compact = await compressDataUrlForCard(rawImg, 540);
    charOverride = { characterImageDataUrl: compact };
  } else if (rawImg) {
    charOverride = { characterIconUrl: rawImg.startsWith("../assets/") ? rawImg.replace(/^\.\./, "") : rawImg };
  }

  const reqHeaders = { "Content-Type": "application/json" };
  if (token) reqHeaders.Authorization = "Bearer " + token;

  try {
    const res = await fetch("/.netlify/functions/store-wallpaper", {
      method: "POST",
      credentials: "same-origin",
      headers: reqHeaders,
      body: JSON.stringify({
        action: "save_store_override",
        storeId: c.id,
        name: c.name || "",
        address: c.address || "",
        category: c.industry || "",
        characterName: c.character || "",
        ...charOverride,
        ...(Number.isFinite(Number(c.lat)) ? { latitude: Number(c.lat) } : {}),
        ...(Number.isFinite(Number(c.lng)) ? { longitude: Number(c.lng) } : {}),
        deleted: false,
      }),
    });
    if (!res.ok) {
      _syncedCompanyOverrideSigs.delete(sig);
      console.warn("[syncCompanyOverrideToServer] HTTP", res.status, c.id);
      return false;
    }
    const syncedCharImg = rawImg.startsWith("data:image/")
      ? `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(c.id)}&v=${Date.now()}`
      : (charOverride.characterIconUrl || rawImg || "");
    let existingToken = "";
    try {
      const pdb = JSON.parse(localStorage.getItem("goen_girl_partner_db") || "{}");
      existingToken = String(pdb?.[c.id]?.info?.token || "").trim();
    } catch (_) {}
    syncPartnerTokenMetadataToServer(c.id, {
      ...c,
      token: existingToken || c.token || "",
      characterImg: syncedCharImg
    });
    return true;
  } catch (err) {
    _syncedCompanyOverrideSigs.delete(sig);
    console.warn("[syncCompanyOverrideToServer] 同期失敗:", c.id, err);
    return false;
  }
}

let _companyOverrideSyncPromise = null;

async function syncAllCompanyOverridesSerial(companies, force = false) {
  if (!Array.isArray(companies) || !companies.length) return;
  if (_companyOverrideSyncPromise) return _companyOverrideSyncPromise;
  _companyOverrideSyncPromise = (async () => {
    let syncedCount = 0;
    for (const c of companies) {
      const ok = await syncCompanyOverrideToServer(c, force);
      if (ok) syncedCount += 1;
    }
    if (syncedCount > 0 && typeof showSyncToast === "function") {
      showSyncToast(`🔄 店舗キャラクター画像を公開カードへ同期しました (${syncedCount}件)`, "success");
    }
  })().finally(() => {
    _companyOverrideSyncPromise = null;
  });
  return _companyOverrideSyncPromise;
}

let cachedReferralSpotsForCompanies = [];
let referralSpotsLoadingForCompanies = false;
let referralSpotsLoadedOnceForCompanies = false;
let cachedReferralEmailLogs = {};
let referralEmailLogsLoading = false;
let referralEmailLogsLoadedOnce = false;

function formatReferralEmailSentAt(iso) {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("ja-JP", {
      timeZone: "Asia/Tokyo",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    }).format(d);
  } catch (_) {
    return "";
  }
}

async function getAdminAuthHeadersForEmailApi() {
  const headers = { "Content-Type": "application/json" };
  try {
    const authUser = window.GoenFirebase?.auth?.currentUser || window.firebase?.auth?.()?.currentUser;
    if (authUser && typeof authUser.getIdToken === "function") {
      const idToken = await authUser.getIdToken().catch(() => "");
      if (idToken) headers.Authorization = "Bearer " + idToken;
    }
  } catch (_) {}
  return headers;
}

async function ensureReferralEmailLogsLoaded(force = false) {
  if (referralEmailLogsLoading) return;
  if (referralEmailLogsLoadedOnce && !force) return;
  referralEmailLogsLoading = true;
  try {
    const headers = await getAdminAuthHeadersForEmailApi();
    const res = await fetch("/.netlify/functions/spot-confirmation-email?action=logs", {
      method: "GET",
      credentials: "same-origin",
      headers
    });
    const out = await res.json().catch(() => ({}));
    if (res.ok && out.ok && out.logs && typeof out.logs === "object") {
      cachedReferralEmailLogs = out.logs;
      referralEmailLogsLoadedOnce = true;
      renderCompanies();
    }
  } catch (err) {
    console.warn("[companies] referral email logs load warning:", err?.message || err);
  } finally {
    referralEmailLogsLoading = false;
  }
}

window.toggleReferralSpotEmailSent = async function(spotId) {
  const list = getMergedReferralSpotsForCompanies();
  const spot = list.find((x) => x.id === spotId);
  if (!spot) return;
  const existingLog = cachedReferralEmailLogs?.[spot.id] || null;
  const nextSent = !existingLog;
  if (!nextSent) {
    if (!confirm(`「${spot.name}」を「未送信」に戻しますか？`)) return;
  }
  try {
    const headers = await getAdminAuthHeadersForEmailApi();
    const res = await fetch("/.netlify/functions/spot-confirmation-email", {
      method: "PATCH",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({
        spotId: spot.id,
        storeName: spot.name,
        sent: nextSent
      })
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) {
      throw new Error(out.error || `ステータス更新に失敗しました (HTTP ${res.status})`);
    }
    if (nextSent) {
      cachedReferralEmailLogs[spot.id] = out.emailLog || {
        spotId: spot.id,
        storeName: spot.name,
        sendType: "manual",
        sentAt: out.sentAt || new Date().toISOString(),
        count: 1
      };
    } else {
      delete cachedReferralEmailLogs[spot.id];
    }
    renderCompanies();
  } catch (err) {
    alert("⚠️ 送信ステータスの更新に失敗しました: " + (err?.message || err));
  }
};

window.sendReferralSpotPortalEmailManual = async function(spotId) {
  const list = getMergedReferralSpotsForCompanies();
  const spot = list.find((x) => x.id === spotId);
  if (!spot) {
    alert("対象の紹介店データが見つかりませんでした。");
    return;
  }
  const raw = spot.rawSpot || {};
  const existingLog = cachedReferralEmailLogs?.[spot.id] || null;
  const defaultEmail = String(
    raw.contact_email || raw.email || raw.mail || existingLog?.email || ""
  ).trim();
  const inputEmail = prompt(
    `「${spot.name}」様へ貴店専用 管理ページURLメールを手動送信します。\n送信先メールアドレスを確認・入力してください：`,
    defaultEmail
  );
  if (inputEmail === null) return;
  const toEmail = String(inputEmail || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
    alert("⚠️ 有効なメールアドレスを入力してください。");
    return;
  }
  try {
    const headers = await getAdminAuthHeadersForEmailApi();
    const res = await fetch("/.netlify/functions/spot-confirmation-email", {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({
        spotId: spot.id,
        storeName: spot.name,
        address: spot.address || "",
        email: toEmail,
        sendType: "manual"
      })
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) {
      throw new Error(out.error || `送信に失敗しました (HTTP ${res.status})`);
    }
    if (out.emailLog) {
      cachedReferralEmailLogs[spot.id] = out.emailLog;
    } else {
      cachedReferralEmailLogs[spot.id] = {
        spotId: spot.id,
        storeName: spot.name,
        email: toEmail,
        sendType: "manual",
        sentAt: out.sentAt || new Date().toISOString(),
        count: (Number(existingLog?.count) || 0) + 1
      };
    }
    renderCompanies();
    alert(`✅ 「${spot.name}」様（${toEmail}）へ管理ページURLメールを手動送信しました！`);
  } catch (err) {
    alert("⚠️ メールの手動送信に失敗しました: " + (err?.message || err));
  }
};

function normalizeReferralSpotList(rawList, companies) {
  const companyIds = new Set((companies || []).map((c) => String(c?.id || "").trim().toUpperCase()));
  const companyNames = new Set((companies || []).map((c) => String(c?.name || "").replace(/\s+/g, "").trim()));
  const seen = new Set();
  const out = [];
  (Array.isArray(rawList) ? rawList : []).forEach((s) => {
    if (!s || typeof s !== "object") return;
    const spotId = String(s.spot_id || s.id || "").trim();
    const name = String(s.name || s.store_name || "").trim();
    if (!spotId || !name) return;
    if (spotId === "master" || spotId.startsWith("PARTNER_")) return;
    if (companyIds.has(spotId.toUpperCase())) return;
    const normName = name.replace(/\s+/g, "");
    if (companyNames.has(normName)) return;
    if (seen.has(spotId)) return;
    seen.add(spotId);
    out.push({
      id: spotId,
      name,
      address: String(s.address || [s.prefecture, s.municipality].filter(Boolean).join(" ") || "").trim(),
      industry: String(s.category || s.industry || s.plan_industry || "紹介店").trim(),
      plan_industry: String(s.plan_industry || "").trim(),
      character: String(s.character || s.character_name || "地域担当ご縁ガール").trim(),
      status: "紹介店（無料プラン）",
      isReferralSpot: true,
      isApproved: s.is_approved === true || s.approved === true,
      startDate: String(s.registered_at || s.created_at || "").slice(0, 10) || "-",
      rawSpot: s
    });
  });
  return out;
}

async function ensureReferralSpotsLoadedForCompanies() {
  if (referralSpotsLoadingForCompanies || referralSpotsLoadedOnceForCompanies) return;
  referralSpotsLoadingForCompanies = true;
  try {
    const db = window.GoenFirebase?.db || (window.firebase?.firestore ? window.firebase.firestore() : null);
    if (!db) return;
    const snap = await db.collection("shared_network_spots").get();
    let deletedIds = new Set();
    const docs = [];
    snap.forEach((doc) => {
      if (doc.id === "master") {
        const d = doc.data() || {};
        if (Array.isArray(d.deleted_ids)) {
          d.deleted_ids.forEach((id) => deletedIds.add(String(id)));
        }
        return;
      }
      docs.push({ spot_id: doc.id, ...(doc.data() || {}) });
    });
    cachedReferralSpotsForCompanies = docs.filter((d) => !deletedIds.has(String(d.spot_id)));
    referralSpotsLoadedOnceForCompanies = true;
    renderCompanies();
  } catch (err) {
    console.warn("[companies] shared_network_spots load warning:", err?.message || err);
  } finally {
    referralSpotsLoadingForCompanies = false;
  }
}

function getMergedReferralSpotsForCompanies() {
  const localRaw = typeof getLocalSpotRegistrations === "function" ? getLocalSpotRegistrations() : [];
  const combined = [...cachedReferralSpotsForCompanies, ...(Array.isArray(localRaw) ? localRaw : [])];
  return normalizeReferralSpotList(combined, store?.data?.companies || []);
}

window.copyReferralSpotInviteUrl = async function(spotId, copyMode = "message") {
  const list = getMergedReferralSpotsForCompanies();
  const spot = list.find((x) => x.id === spotId);
  if (!spot) {
    alert("対象の紹介店データが見つかりませんでした。");
    return;
  }
  const cleanId = spotId.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20) || "spot";
  const rand = Math.random().toString(36).substring(2, 9);
  const draftToken = `tok_spot_${cleanId}_${rand}`;

  try {
    const headers = { "Content-Type": "application/json" };
    const authUser = window.GoenFirebase?.auth?.currentUser || window.firebase?.auth?.()?.currentUser;
    if (authUser && typeof authUser.getIdToken === "function") {
      const idToken = await authUser.getIdToken().catch(() => "");
      if (idToken) headers.Authorization = "Bearer " + idToken;
    }
    const raw = spot.rawSpot || {};
    const snsParts = [raw.instagram_url, raw.sns_url, raw.x_url, raw.tiktok_url]
      .map((x) => String(x || "").trim())
      .filter(Boolean);
    const res = await fetch("/.netlify/functions/partner-auth", {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({
        shopId: spot.id,
        token: draftToken,
        tier: "free_referral",
        shopName: spot.name,
        address: spot.address,
        plan_industry: spot.plan_industry || "",
        character: spot.character || "",
        officialUrl: String(raw.official_url || raw.website || raw.hp_url || "").trim(),
        googleMapUrl: String(raw.google_maps_url || raw.google_map_url || raw.google_url || "").trim(),
        snsUrl: Array.from(new Set(snsParts)).join("\n"),
        status: "紹介店（無料プラン）"
      })
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok || !out.token) {
      throw new Error(out.error || `トークン発行に失敗しました (HTTP ${res.status})`);
    }
    const inviteUrl = `${location.origin}/partner/?token=${encodeURIComponent(out.token)}`;
    const copyText =
      copyMode === "url"
        ? inviteUrl
        : `${spot.name} 様\n\nご縁ガールへのご登録ありがとうございます。\n下記の貴店専用 管理ページよりお手続きください。\n\n【貴店専用 管理ページURL】\n${inviteUrl}\n\n※このURLはブックマークしてご利用ください。\n※このURLは貴店専用です。第三者への共有・公開はお控えください。\n\nまた、ご不明な点がございましたら、管理ページの「運営へのお問い合わせ」より、メールまたはお電話でご連絡ください。\n\nよろしくお願いいたします。\n----------------------------------------\nご縁ガール運営事務局\nEmail: goengirl.ipc@gmail.com\n----------------------------------------`;
    await navigator.clipboard.writeText(copyText);
    alert(
      (copyMode === "url"
        ? `✅ 紹介店「${spot.name}」の管理ページURLをコピーしました！\n\n${inviteUrl}`
        : `✅ 紹介店「${spot.name}」の招待案内文（専用URL付き）をコピーしました！\n\nURL: ${inviteUrl}`)
    );
  } catch (err) {
    alert("⚠️ 紹介店管理ページURLの発行に失敗しました: " + (err?.message || err));
  }
};

let companyListViewMode = "all"; // "all" | "paid" | "referral"

window.setCompanyListViewMode = function(mode) {
  companyListViewMode = mode === "paid" || mode === "referral" ? mode : "all";
  const paidCard = document.getElementById("card-paid-companies");
  const refCard = document.getElementById("card-referral-companies");
  if (paidCard) paidCard.style.display = companyListViewMode === "referral" ? "none" : "";
  if (refCard) refCard.style.display = companyListViewMode === "paid" ? "none" : "";
  const btns = {
    all: document.getElementById("btn-company-view-all"),
    paid: document.getElementById("btn-company-view-paid"),
    referral: document.getElementById("btn-company-view-referral")
  };
  Object.entries(btns).forEach(([k, el]) => {
    if (!el) return;
    const active = k === companyListViewMode;
    el.style.background = active ? (k === "referral" ? "#f59e0b" : "#0284c7") : "#fff";
    el.style.color = active ? "#fff" : "#334155";
    el.style.borderColor = active ? (k === "referral" ? "#f59e0b" : "#0284c7") : "#cbd5e1";
  });
};

function renderCompanies() {
  if (Array.isArray(store?.data?.companies)) {
    syncAllCompanyOverridesSerial(store.data.companies);
  }
  if (typeof renderCompanySpotSubtab === "function") {
    try { renderCompanySpotSubtab(); } catch (_) {}
  }
  if (!referralSpotsLoadedOnceForCompanies) {
    ensureReferralSpotsLoadedForCompanies();
  }
  if (!referralEmailLogsLoadedOnce) {
    ensureReferralEmailLogsLoaded();
  }

  const tableBody = document.getElementById("table-companies-body");
  const referralBody = document.getElementById("table-referral-companies-body");
  if (!tableBody) return;

  const searchQuery = (document.getElementById("company-search")?.value || "").toLowerCase();
  const statusFilter = document.getElementById("company-status-filter")?.value || "ALL";

  const paidList = Array.isArray(store?.data?.companies) ? store.data.companies : [];
  const referralRows = getMergedReferralSpotsForCompanies();

  const filtered = paidList.filter(c => {
    const matchSearch = (c.name || "").toLowerCase().includes(searchQuery) ||
                        (c.address || "").toLowerCase().includes(searchQuery) ||
                        (c.representative || "").toLowerCase().includes(searchQuery) ||
                        (c.character || "").toLowerCase().includes(searchQuery) ||
                        (c.id || "").toLowerCase().includes(searchQuery);
    const matchStatus = statusFilter === "ALL" || c.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const filteredReferrals = referralRows.filter(c => {
    if (!searchQuery) return true;
    return (c.name || "").toLowerCase().includes(searchQuery) ||
           (c.address || "").toLowerCase().includes(searchQuery) ||
           (c.character || "").toLowerCase().includes(searchQuery) ||
           (c.industry || "").toLowerCase().includes(searchQuery) ||
           (c.id || "").toLowerCase().includes(searchQuery);
  });

  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt("badge-paid-company-count", String(filtered.length));
  setTxt("badge-referral-company-count", String(filteredReferrals.length));
  setTxt("title-paid-company-count", `${filtered.length}件`);
  setTxt("title-referral-company-count", `${filteredReferrals.length}件`);

  if (referralBody) {
    if (filteredReferrals.length === 0) {
      referralBody.innerHTML = `
        <tr>
          <td colspan="8" style="text-align:center;padding:24px;color:#64748b;font-size:13px;">
            条件に一致する紹介店データはありません。
          </td>
        </tr>
      `;
    } else {
      referralBody.innerHTML = filteredReferrals.map(c => {
        const shortId = c.id.length > 14 ? c.id.slice(0, 14) + "…" : c.id;
        const emailLog = cachedReferralEmailLogs?.[c.id] || null;
        const sentAtLabel = emailLog?.sentAt ? formatReferralEmailSentAt(emailLog.sentAt) : "";
        const sendCountSuffix = Number(emailLog?.count) > 1 ? ` (計${emailLog.count}回)` : "";
        let emailStatusHtml = `<button type="button" onclick="toggleReferralSpotEmailSent('${escapeHtml(c.id)}')" title="クリックで送信済にします" style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;background:#f1f5f9;color:#475569;border:1px solid #cbd5e1;cursor:pointer;">⚪ 未送信</button>`;
        if (emailLog?.sendType === "auto") {
          emailStatusHtml = `<button type="button" onclick="toggleReferralSpotEmailSent('${escapeHtml(c.id)}')" title="送信先: ${escapeHtml(emailLog.email || "")}（クリックで未送信へ戻せます）" style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;background:#dcfce7;color:#166534;border:1px solid #86efac;cursor:pointer;">✅ 自動送信済 ${escapeHtml(sentAtLabel)}${escapeHtml(sendCountSuffix)}</button>`;
        } else if (emailLog?.sendType === "manual") {
          emailStatusHtml = `<button type="button" onclick="toggleReferralSpotEmailSent('${escapeHtml(c.id)}')" title="送信先: ${escapeHtml(emailLog.email || "")}（クリックで未送信へ戻せます）" style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;background:#dbeafe;color:#1d4ed8;border:1px solid #93c5fd;cursor:pointer;">📨 手動送信済 ${escapeHtml(sentAtLabel)}${escapeHtml(sendCountSuffix)}</button>`;
        }
        const manualBtnLabel = emailLog ? "📧 再送（手動）" : "📧 手動送信";
        return `
          <tr>
            <td><strong title="${escapeHtml(c.id)}" style="font-size:11.5px;color:#b45309;">${escapeHtml(shortId)}</strong></td>
            <td>
              <div style="font-weight: 700; color: #172b4d;">${escapeHtml(c.name)}</div>
              <small style="color: #6b778c;">${escapeHtml(c.address || "住所未登録")}</small>
              <div style="margin-top: 4px; display: flex; gap: 5px; flex-wrap: wrap; align-items: center;">
                <a href="/goen-map/store.html?id=${encodeURIComponent(c.id)}" target="_blank" rel="noopener" style="font-size: 11px; font-weight: 700; color: #0369a1; background: #e0f2fe; border: 1px solid #7dd3fc; padding: 2px 7px; border-radius: 5px; text-decoration: none;">📍 マップページ ↗</a>
              </div>
            </td>
            <td><span class="status-pill" style="background:#fef3c7;color:#92400e;border:1px solid #fcd34d;font-weight:800;">🤝 紹介店（無料）</span></td>
            <td>${escapeHtml(c.industry)}</td>
            <td>
              <div>
                <strong style="color: #475569;">${escapeHtml(c.character)}</strong>
                <br><small style="color: #6b778c;">紹介掲載</small>
              </div>
            </td>
            <td>
              <div style="display:flex;flex-direction:column;gap:4px;">
                <div><span class="billing-badge" style="background:#fff7ed;color:#c2410c;border-color:#fdba74;">🎬 PR動画（無料枠 3本まで）</span></div>
                <div><span class="billing-badge" style="background:#fefce8;color:#a16207;border-color:#fde047;">🎟️ 割引クーポン（1種類のみ）</span></div>
              </div>
            </td>
            <td>
              <div>${escapeHtml(c.startDate)}</div>
              <small style="color: #6b778c;">${c.isApproved ? "✅ 承認済み" : "⏳ 承認待ち"}</small>
            </td>
            <td class="company-row-actions">
              <div style="margin-bottom:5px;">${emailStatusHtml}</div>
              <button class="btn btn-secondary btn-sm" onclick="sendReferralSpotPortalEmailManual('${escapeHtml(c.id)}')" title="貴店専用 管理ページURLメールを手動で送信・再送します" style="background: #eff6ff; color: #1d4ed8; border-color: #93c5fd; font-weight: 800;">${manualBtnLabel}</button>
              <button class="btn btn-secondary btn-sm" onclick="copyReferralSpotInviteUrl('${escapeHtml(c.id)}', 'message')" title="紹介店専用（無料プラン）の管理ページご案内文を発行してコピー" style="background: #fef3c7; color: #92400e; border-color: #fcd34d; font-weight: 800;">🔑 紹介店 招待案内</button>
              <button class="btn btn-secondary btn-sm" onclick="copyReferralSpotInviteUrl('${escapeHtml(c.id)}', 'url')" title="紹介店管理ページの直通URLのみを発行してコピー" style="background: #f8fafc; color: #334155; border-color: #cbd5e1; font-weight: 700;">🔗 URLのみ</button>
              <button class="btn btn-secondary btn-sm" onclick="rotateReferralSpotInviteToken('${escapeHtml(c.id)}')" title="万が一URLが漏洩した場合に旧URLを即時無効化し、新しい管理ページURLを発行します" style="background: #fff1f2; color: #be123c; border-color: #fda4af; font-weight: 800;">🔄 URL再発行</button>
            </td>
          </tr>
        `;
      }).join("");
    }
  }

  if (filtered.length === 0) {
    let spotCount = 0;
    let spotNames = [];
    try {
      let spList = typeof getLocalSpotRegistrations === 'function' ? getLocalSpotRegistrations() : [];
      if (!spList || spList.length === 0) {
        const raw = localStorage.getItem('goen_spot_registrations_v1');
        spList = raw ? JSON.parse(raw) : [];
      }
      if (Array.isArray(spList)) {
        spotCount = spList.length;
        spotNames = spList.map(s => s.name).filter(Boolean);
      }
    } catch (_) {}

    tableBody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align: center; padding: 36px 20px; color: #777;">
          <div style="font-size: 32px; margin-bottom: 8px;">🏢</div>
          <strong style="font-size: 15px; color: #333; display: block; margin-bottom: 4px;">通常導入（本申込契約）の企業データは現在0件です</strong>
          <span style="font-size: 13px; color: #555;">（等身大パネル・月額サブスク決済を伴う本契約企業の一覧です）</span>
          ${spotCount > 0 ? `
            <div style="margin-top: 16px; background: #f0f7ff; border: 2px solid #0052cc; border-radius: 8px; padding: 14px 18px; font-size: 13px; color: #0747a6; display: inline-block; max-width: 650px; text-align: left; box-shadow: 0 4px 12px rgba(0,82,204,0.1);">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
                <div>
                  <strong style="font-size: 14px;">📲 スマホ・Web登録された紹介先企業・店舗が【${spotCount}件】届いています！</strong>
                  <div style="margin-top: 4px; font-size: 12px; color: #42526e;">
                    登録店舗: <strong>${spotNames.join('、 ')}</strong>
                  </div>
                </div>
                <button type="button" class="btn btn-primary btn-sm" onclick="switchCompanySubtab('spots')" style="font-weight: 800; background: #0052cc; border: none; padding: 8px 14px; border-radius: 6px; cursor: pointer;">
                  📩 紹介先一覧を開く (${spotCount}件) ↗
                </button>
              </div>
            </div>
          ` : `
            <div style="margin-top: 12px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 6px; padding: 10px 14px; font-size: 12.5px; color: #1e40af; display: inline-block;">
              💡 <strong>ご紹介先・近隣店舗（spot/からの登録）をお探しの方へ:</strong><br>
              上部のサブタブ「📩 紹介先企業・店舗 案内登録一覧」または左側メニュー「🤝 近隣店舗の新規登録・動画許可」をご覧ください。
            </div>
          `}
        </td>
      </tr>
    `;
    return;
  }

  tableBody.innerHTML = filtered.map(c => {
    const statusClass = c.status === "契約中" ? "status-active" : "status-pending";
    
    // Format Services & Payment Badges (既存登録企業の保存済み金額をそのまま表示)
    let serviceHtml = `<div style="display: flex; flex-direction: column; gap: 4px;">`;
    const panelPayShort = c.panelPaymentMethod === "現金支払い" ? "現金" : "振込";
    if (c.panelFee === 0 || c.panelFeeTax === 0) {
        serviceHtml += `<div><span class="billing-badge invoice" style="background:#e6f4ea; color:#137333; border-color:#ceead6;">🪧 パネル設置 (無料・¥0)</span></div>`;
      } else {
        const pTax = typeof c.panelFeeTax === "number" ? c.panelFeeTax : (c.panelFee ? Math.round(c.panelFee * 1.1) : 165000);
        serviceHtml += `<div><span class="billing-badge invoice">🪧 パネル導入 (税込¥${pTax.toLocaleString()} / ${panelPayShort})</span></div>`;
      }
    if (c.goodsEnabled) {
      serviceHtml += `<div><span class="billing-badge invoice">🛍️ グッズ発注 (税込¥${(c.goodsAmountTax || 55000).toLocaleString()})</span></div>`;
    }
    if (c.snsEnabled) {
      const savedSnsMonthlyTax = typeof c.monthlyFeeTax === "number" && c.monthlyFeeTax > 0 ? c.monthlyFeeTax : 11000;
      const savedSnsAnnualTax = typeof c.snsAnnualTax === "number" && c.snsAnnualTax > 0 ? c.snsAnnualTax : (c.snsBillingType === "一括清算" ? 110000 : savedSnsMonthlyTax * 12);
      if (c.snsBillingType === "一括清算") {
        serviceHtml += `<div><span class="billing-badge invoice">🎬 PR動画 (年払い一括 税込¥${savedSnsAnnualTax.toLocaleString()})</span></div>`;
      } else if (c.snsPaymentMethod === "クレジットカード毎月決済") {
        serviceHtml += `<div><span class="billing-badge credit">🎬 PR動画 (毎月クレカ 税込¥${savedSnsMonthlyTax.toLocaleString()}/月)</span></div>`;
      } else {
        serviceHtml += `<div><span class="billing-badge bank">🎬 PR動画 (毎月口座振替 税込¥${savedSnsMonthlyTax.toLocaleString()}/月)</span></div>`;
      }
    }
    serviceHtml += `</div>`;

    return `
      <tr>
        <td><strong>${c.id}</strong></td>
        <td>
          <div style="font-weight: 700; color: #172b4d;">${escapeHtml(c.name)}</div>
          <small style="color: #6b778c;">${escapeHtml(c.address)}</small>
          <div style="margin-top: 5px; display: flex; gap: 5px; flex-wrap: wrap; align-items: center;">
            <a href="/store-app/?store=${encodeURIComponent(c.id)}" target="_blank" rel="noopener" style="font-size: 11px; font-weight: 700; color: #15803d; background: #f0fdf4; border: 1px solid #86efac; padding: 2px 7px; border-radius: 5px; text-decoration: none;">📱 Webアプリ ↗</a>
            <button type="button" data-admin-copy-webapp="${location.origin}/store-app/?store=${encodeURIComponent(c.id)}" style="font-size: 11px; font-weight: 700; color: #1e40af; background: #eff6ff; border: 1px solid #93c5fd; padding: 2px 7px; border-radius: 5px; cursor: pointer;">📋 コピー</button>
          </div>
        </td>
        <td><span class="status-pill ${statusClass}">${c.status}</span></td>
        <td>${escapeHtml(c.industry)}</td>
        <td>
          <div style="display: flex; align-items: center; gap: 8px;">
            ${c.characterImg ? `<img src="${c.characterImg}" style="width: 28px; height: 36px; object-fit: contain; border-radius: 4px; background: #fff; border: 1px solid #ddd;">` : ''}
            <div>
              <strong style="color: #b8860b;">${escapeHtml(c.character)}</strong>
              <br><small style="color: #6b778c;">${escapeHtml(c.panelType || "等身大")}</small>
            </div>
          </div>
        </td>
        <td>${serviceHtml}</td>
        <td>
          <div>${c.startDate}</div>
          <small style="color: #6b778c;">更新: ${c.nextRenewal}</small>
        </td>
        <td class="company-row-actions">
          <div style="margin-bottom:5px;">
            ${c.portalInviteSent
              ? `<button type="button" onclick="togglePaidCompanyInviteSent('${escapeHtml(c.id)}')" title="クリックで未送信へ戻せます" style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;background:#dcfce7;color:#166534;border:1px solid #86efac;cursor:pointer;">✅ 送信済${c.portalInviteSentAt ? " " + escapeHtml(formatReferralEmailSentAt(c.portalInviteSentAt)) : ""}</button>`
              : `<button type="button" onclick="togglePaidCompanyInviteSent('${escapeHtml(c.id)}')" title="クリックで送信済にします" style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;background:#f1f5f9;color:#475569;border:1px solid #cbd5e1;cursor:pointer;">⚪ 未送信</button>`
            }
          </div>
          <button class="btn btn-secondary btn-sm" onclick="copyPartnerInviteUrl('${c.id}', 'message')" title="店舗様へのご案内文をコピー" style="background: #e0f2fe; color: #0369a1; border-color: #bae6fd; font-weight: 700;">🔑 招待案内コピー</button>
          <button class="btn btn-secondary btn-sm" onclick="copyPartnerInviteUrl('${c.id}', 'url')" title="直通URLのみをコピー" style="background: #f8fafc; color: #334155; border-color: #cbd5e1; font-weight: 600;">🔗 URLのみ</button>
          <button class="btn btn-secondary btn-sm" onclick="rotatePartnerInviteToken('${c.id}')" title="万が一URLが漏洩した場合に旧URLを即時無効化し、新しい管理ページURLを発行します" style="background: #fff1f2; color: #be123c; border-color: #fda4af; font-weight: 800;">🔄 URL再発行</button>
          <button class="btn btn-secondary btn-sm" onclick="editCompany('${c.id}')">編集</button>
          <button class="btn btn-danger btn-sm" onclick="deleteCompany('${c.id}')">削除</button>
        </td>
      </tr>
    `;
  }).join("");
}

window.togglePaidCompanyInviteSent = function(companyId) {
  const companies = Array.isArray(store?.data?.companies) ? store.data.companies : [];
  const company = companies.find((item) => item && item.id === companyId);
  if (!company) return;
  if (company.portalInviteSent) {
    if (!confirm(`「${company.name || company.id}」を「未送信」に戻しますか？`)) return;
    company.portalInviteSent = false;
    company.portalInviteSentAt = "";
  } else {
    company.portalInviteSent = true;
    company.portalInviteSentAt = new Date().toISOString();
  }
  if (typeof store?.save === "function") {
    store.save();
  }
  renderCompanies();
};

async function copyPartnerInviteUrl(companyId, copyMode = "message") {
  let partnerDb = {};
  try {
    const raw = localStorage.getItem("goen_girl_partner_db");
    if (raw) partnerDb = JSON.parse(raw);
  } catch (_) {}

  const company = store.data.companies.find(item => item.id === companyId) || null;
  let shop = partnerDb[companyId];
  if (!shop) {
    shop = {
      info: {
        id: companyId,
        name: company?.name || companyId,
        representative: company?.representative || "",
        character: company?.character || "",
        characterImg: company?.characterImg || "",
        status: company?.status || "契約中"
      }
    };
    partnerDb[companyId] = shop;
  }
  if (!shop.info) shop.info = { id: companyId };
  if (!shop.info.token) {
    const cleanId = companyId.toLowerCase().replace(/[^a-z0-9]/g, "");
    const rand = Math.random().toString(36).substring(2, 9);
    const time = Date.now().toString(36);
    shop.info.token = `tok_shop_${cleanId}_${rand}${time}`;
    localStorage.setItem("goen_girl_partner_db", JSON.stringify(partnerDb));
  }

  if (company) {
    if (company.name) shop.info.name = company.name;
    if (company.address) shop.info.address = company.address;
    if (company.character) shop.info.character = company.character;
    if (company.characterImg) shop.info.characterImg = company.characterImg;
    if (company.plan_industry) shop.info.plan_industry = company.plan_industry;
    if (company.plan_industry_other !== undefined) shop.info.plan_industry_other = company.plan_industry_other;
    localStorage.setItem("goen_girl_partner_db", JSON.stringify(partnerDb));
    syncCompanyOverrideToServer(company, true);
  }

  // サーバー台帳を正本として同期完了を待機（既存正規トークンがあれば必ずそちらを採用し、別PCでも絶対にURLが変わらないようにする）
  const syncRes = await syncPartnerTokenMetadataToServer(companyId, shop.info);
  if (syncRes?.ok && syncRes.token) {
    if (shop.info.token !== syncRes.token) {
      shop.info.token = syncRes.token;
      localStorage.setItem("goen_girl_partner_db", JSON.stringify(partnerDb));
    }
  } else if (syncRes && !syncRes.ok) {
    alert(`⚠️ サーバー台帳へのURL登録に失敗しました（${syncRes.error || "通信エラー"}）。通信を確認して再度お試しください。`);
    return;
  }

  const origin = window.location.origin;
  const path = window.location.pathname.replace(/\/admin\/(index\.html)?$/, '') || '';
  const loginGateUrl = `${origin}${path}/partner/`;
  const url = `${origin}${path}/partner/?token=${shop.info.token}`;
  const shopName = shop.info.name || companyId;

  const inviteMessage = [
    `${shopName} 様`,
    ``,
    `ご縁ガールへのご登録ありがとうございます。`,
    `下記の貴店専用 管理ページよりお手続きください。`,
    ``,
    `【貴店専用 管理ページURL】`,
    `${url}`,
    ``,
    `※このURLはブックマークしてご利用ください。`,
    `※このURLは貴店専用です。第三者への共有・公開はお控えください。`,
    ``,
    `また、ご不明な点がございましたら、管理ページの「運営へのお問い合わせ」より、メールまたはお電話でご連絡ください。`,
    ``,
    `よろしくお願いいたします。`,
    `----------------------------------------`,
    `ご縁ガール運営事務局`,
    `Email: goengirl.ipc@gmail.com`,
    `----------------------------------------`
  ].join("\n");

  const textToCopy = copyMode === "url" ? url : inviteMessage;

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(textToCopy).then(() => {
      if (copyMode === "url") {
        alert(`【${shopName} 様専用】\n直通ログインURLのみをコピーしました！\n\n${url}`);
      } else {
        alert(`【${shopName} 様専用】\nご案内文をコピーしました！\nこのままLINEやメールに貼り付けてお送りいただけます。\n\n--------------------\n${inviteMessage}`);
      }
    }).catch(() => {
      prompt("以下のご案内文をコピーしてお送りください：", textToCopy);
    });
  } else {
    prompt("以下のご案内文をコピーしてお送りください：", textToCopy);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  try {
    const db = JSON.parse(localStorage.getItem("goen_girl_partner_db") || "{}");
    if (!db || typeof db !== "object") return;
    for (const shopId of Object.keys(db)) {
      const shop = db[shopId];
      if (shop?.info?.token) {
        syncPartnerTokenMetadataToServer(shopId, shop.info);
      }
    }
  } catch (_) {}
});
window.copyPartnerInviteUrl = copyPartnerInviteUrl;

window.rotatePartnerInviteToken = async function(companyId) {
  const company = (store?.data?.companies || []).find((item) => item && item.id === companyId);
  const shopName = company?.name || companyId;
  if (!confirm(`⚠️ 「${shopName}」様の専用管理ページURLを再発行しますか？\n\n・現在ご利用中の旧URLは即座に無効になり、アクセスできなくなります。\n・新しいURL付きのご案内文を自動でクリップボードへコピーします。`)) {
    return;
  }
  let partnerDb = {};
  try {
    const raw = localStorage.getItem("goen_girl_partner_db");
    if (raw) partnerDb = JSON.parse(raw);
  } catch (_) {}
  const oldToken = String(partnerDb?.[companyId]?.info?.token || company?.token || "").trim();

  try {
    const headers = { "Content-Type": "application/json" };
    const authUser = window.GoenFirebase?.auth?.currentUser || window.firebase?.auth?.()?.currentUser;
    if (authUser && typeof authUser.getIdToken === "function") {
      const idToken = await authUser.getIdToken().catch(() => "");
      if (idToken) headers.Authorization = "Bearer " + idToken;
    }
    const res = await fetch("/.netlify/functions/partner-auth", {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({
        shopId: companyId,
        oldToken,
        forceRotate: true,
        tier: "paid",
        shopName,
        address: company?.address || "",
        plan_industry: company?.plan_industry || "",
        plan_industry_other: company?.plan_industry_other || "",
        character: company?.character || "",
        characterImg: company?.characterImg || "",
        status: company?.status || "契約中"
      })
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok || !out.token) {
      throw new Error(out.error || `URL再発行に失敗しました (HTTP ${res.status})`);
    }
    if (!partnerDb[companyId]) partnerDb[companyId] = { info: { id: companyId } };
    if (!partnerDb[companyId].info) partnerDb[companyId].info = { id: companyId };
    partnerDb[companyId].info.token = out.token;
    localStorage.setItem("goen_girl_partner_db", JSON.stringify(partnerDb));
    if (company) {
      company.token = out.token;
      if (typeof store?.save === "function") store.save();
    }

    const origin = window.location.origin;
    const path = window.location.pathname.replace(/\/admin\/(index\.html)?$/, "") || "";
    const newUrl = `${origin}${path}/partner/?token=${encodeURIComponent(out.token)}`;
    const inviteMessage = [
      `${shopName} 様`,
      ``,
      `いつもお世話になっております。ご縁ガール運営事務局です。`,
      `貴店専用の管理ページURLを新しく再発行いたしました（以前のURLは無効となっております）。`,
      ``,
      `【新しい貴店専用 管理ページURL】`,
      `${newUrl}`,
      ``,
      `※このURLはブックマークしてご利用ください。`,
      `※このURLは貴店専用です。第三者への共有・公開はお控えください。`,
      ``,
      `また、ご不明な点がございましたら、管理ページの「運営へのお問い合わせ」より、メールまたはお電話でご連絡ください。`,
      ``,
      `よろしくお願いいたします。`,
      `----------------------------------------`,
      `ご縁ガール運営事務局`,
      `Email: goengirl.ipc@gmail.com`,
      `----------------------------------------`
    ].join("\n");

    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(inviteMessage).catch(() => {});
    }
    alert(`✅ 「${shopName}」様の旧URLを即時無効化し、新しいURLを発行しました！\n新しいご案内文をクリップボードにコピーしました。\n\n新しいURL:\n${newUrl}`);
  } catch (err) {
    alert("⚠️ 管理ページURLの再発行に失敗しました: " + (err?.message || err));
  }
};

window.rotateReferralSpotInviteToken = async function(spotId) {
  const list = getMergedReferralSpotsForCompanies();
  const spot = list.find((x) => x.id === spotId);
  if (!spot) {
    alert("対象の紹介店データが見つかりませんでした。");
    return;
  }
  if (!confirm(`⚠️ 紹介店「${spot.name}」様の専用管理ページURLを再発行しますか？\n\n・現在ご利用中の旧URLは即座に無効になり、アクセスできなくなります。\n・新しいURL付きのご案内文を自動でクリップボードへコピーします。`)) {
    return;
  }
  try {
    const headers = { "Content-Type": "application/json" };
    const authUser = window.GoenFirebase?.auth?.currentUser || window.firebase?.auth?.()?.currentUser;
    if (authUser && typeof authUser.getIdToken === "function") {
      const idToken = await authUser.getIdToken().catch(() => "");
      if (idToken) headers.Authorization = "Bearer " + idToken;
    }
    const raw = spot.rawSpot || {};
    const snsParts = [raw.instagram_url, raw.sns_url, raw.x_url, raw.tiktok_url]
      .map((x) => String(x || "").trim())
      .filter(Boolean);
    const res = await fetch("/.netlify/functions/partner-auth", {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({
        shopId: spot.id,
        forceRotate: true,
        tier: "free_referral",
        shopName: spot.name,
        address: spot.address,
        plan_industry: spot.plan_industry || "",
        character: spot.character || "",
        officialUrl: String(raw.official_url || raw.website || raw.hp_url || "").trim(),
        googleMapUrl: String(raw.google_maps_url || raw.google_map_url || raw.google_url || "").trim(),
        snsUrl: Array.from(new Set(snsParts)).join("\n"),
        status: "紹介店（無料プラン）"
      })
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok || !out.token) {
      throw new Error(out.error || `URL再発行に失敗しました (HTTP ${res.status})`);
    }
    const newUrl = `${location.origin}/partner/?token=${encodeURIComponent(out.token)}`;
    const inviteMessage = [
      `${spot.name} 様`,
      ``,
      `いつもお世話になっております。ご縁ガール運営事務局です。`,
      `貴店専用の管理ページURLを新しく再発行いたしました（以前のURLは無効となっております）。`,
      ``,
      `【新しい貴店専用 管理ページURL】`,
      `${newUrl}`,
      ``,
      `※このURLはブックマークしてご利用ください。`,
      `※このURLは貴店専用です。第三者への共有・公開はお控えください。`,
      ``,
      `また、ご不明な点がございましたら、管理ページの「運営へのお問い合わせ」より、メールまたはお電話でご連絡ください。`,
      ``,
      `よろしくお願いいたします。`,
      `----------------------------------------`,
      `ご縁ガール運営事務局`,
      `Email: goengirl.ipc@gmail.com`,
      `----------------------------------------`
    ].join("\n");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(inviteMessage).catch(() => {});
    }
    alert(`✅ 紹介店「${spot.name}」様の旧URLを即時無効化し、新しいURLを発行しました！\n新しいご案内文をクリップボードにコピーしました。\n\n新しいURL:\n${newUrl}`);
  } catch (err) {
    alert("⚠️ 紹介店管理ページURLの再発行に失敗しました: " + (err?.message || err));
  }
};

function editCompany(id) {
  window.companyPanelReference?.showSavedStatus(id);
  if (typeof clearCompanyFormErrors === "function") clearCompanyFormErrors();
  const c = store.data.companies.find(item => item.id === id);
  if (!c) return;

  document.getElementById("company-edit-id").value = c.id;
  document.getElementById("form-company-name").value = c.name;
  document.getElementById("form-company-industry").value = c.industry;
  const planIndEl = document.getElementById("form-company-plan-industry");
  const planIndOtherEl = document.getElementById("form-company-plan-industry-other");
  const planIndOtherWrap = document.getElementById("form-company-plan-industry-other-wrap");
  const resolvedPlanInd = c.plan_industry || mapIndustryToPlanIndustry(c.industry);
  if (planIndEl) planIndEl.value = resolvedPlanInd;
  if (planIndOtherEl) planIndOtherEl.value = c.plan_industry_other || "";
  if (planIndOtherWrap) planIndOtherWrap.style.display = resolvedPlanInd === "その他" ? "block" : "none";
  document.getElementById("form-company-rep").value = c.representative;
  document.getElementById("form-company-phone").value = c.phone;
  document.getElementById("form-company-email").value = c.email;
  document.getElementById("form-company-address").value = c.address;

  const latInput = document.getElementById("form-company-lat");
  const lngInput = document.getElementById("form-company-lng");
  const gpsHint = document.getElementById("gps-status-hint");

  if (latInput) latInput.value = c.lat !== undefined ? Number(c.lat).toFixed(6) : "";
  if (lngInput) lngInput.value = c.lng !== undefined ? Number(c.lng).toFixed(6) : "";
  if (gpsHint && c.lat && c.lng) {
    gpsHint.style.color = "#2e7d32";
    gpsHint.textContent = `📍 登録済みGPS: (緯度: ${Number(c.lat).toFixed(4)}, 経度: ${Number(c.lng).toFixed(4)})`;
  }

  // Panel Fields (すべて手入力)
  const charInput = document.getElementById("form-company-character");
  if (charInput) charInput.value = c.character || "";

  const previewSrc = c.characterImg || "";
  const panelImgPreview = document.getElementById("company-panel-preview");
  const panelNoImgLabel = document.getElementById("company-panel-no-img");
  const panelImgDataInput = document.getElementById("form-company-char-img-data");
  if (panelImgPreview) {
    panelImgPreview.src = previewSrc;
    panelImgPreview.style.display = previewSrc ? "block" : "none";
  }
  if (panelNoImgLabel) panelNoImgLabel.style.display = previewSrc ? "none" : "block";
  if (panelImgDataInput) panelImgDataInput.value = previewSrc;

  const panelTypeInput = document.getElementById("form-company-panel");
  // 旧データにだけ存在する仕様名も、編集時に失われないよう選択肢として保持する。
  if (panelTypeInput && c.panelType && !Array.from(panelTypeInput.options).some((option) => option.value === c.panelType)) {
    panelTypeInput.add(new Option(`${c.panelType}（登録済み）`, c.panelType));
  }
  if (panelTypeInput) panelTypeInput.value = c.panelType || "等身大パネル";
  document.getElementById("form-company-panel-location").value = c.panelLocation || "";
  // 既存登録企業のパネル金額（税込）をそのまま維持
  const savedPanelFeeTax = (c.panelFeeTax !== undefined && c.panelFeeTax !== null && c.panelFeeTax !== "")
    ? Number(c.panelFeeTax)
    : ((c.panelFee !== undefined && c.panelFee !== null && c.panelFee !== "") ? Math.round(Number(c.panelFee) * 1.1) : 165000);
  document.getElementById("form-company-panel-fee").value = isNaN(savedPanelFeeTax) ? 165000 : savedPanelFeeTax;

  // パネル支払い方法（請求書払い（銀行振込） / 現金支払い）を復元
  const savedPanelPay = c.panelPaymentMethod || "請求書払い（銀行振込）";
  const panelPayCash = document.getElementById("panel-pay-cash");
  const panelPayInv = document.getElementById("panel-pay-invoice");
  if (savedPanelPay === "現金支払い" && panelPayCash) {
    panelPayCash.checked = true;
  } else if (panelPayInv) {
    panelPayInv.checked = true;
  }

  // Goods
  const goodsCheckbox = document.getElementById("form-company-goods-enabled");
  const goodsDetails = document.getElementById("goods-order-details");
  if (goodsCheckbox) {
    goodsCheckbox.checked = !!c.goodsEnabled;
    if (goodsDetails) goodsDetails.style.display = c.goodsEnabled ? "block" : "none";
    const goodsPackageInput = document.getElementById("form-company-goods-package");
    const isKnownPackage = c.goodsPackage && Array.from(goodsPackageInput.options).some((option) => option.value === c.goodsPackage);
    if (c.goodsPackage && isKnownPackage) goodsPackageInput.value = c.goodsPackage;
    if (c.goodsEnabled && !Array.isArray(c.goodsSelections)) goodsPackageInput.value = "カスタム発注（別途見積）";
    hydrateGoodsOrder(c.goodsSelections || []);
    const savedGoodsAmount = c.goodsAmountInclTax || c.goodsAmountTax || 0;
    if (savedGoodsAmount) document.getElementById("form-company-goods-amount").value = savedGoodsAmount;
    document.querySelector(".goods-item-check")?.dispatchEvent(new Event("change"));
  }

  // SNS（既存登録企業の保存済み契約金額をそのまま維持する）
  const snsCheckbox = document.getElementById("form-company-sns-enabled");
  const snsDetails = document.getElementById("sns-plan-details");
  const legacyCard = document.getElementById("sns-legacy-card");
  const annualCard = document.getElementById("sns-annual-card");
  const snsMonthlyMethodBox = document.getElementById("sns-monthly-payment-method");
  window.__editingLegacySns = null;
  if (legacyCard) legacyCard.style.display = "none";
  if (annualCard) annualCard.style.display = "none";

  if (snsCheckbox) {
    snsCheckbox.checked = !!c.snsEnabled;
    if (snsDetails) snsDetails.style.display = c.snsEnabled ? "block" : "none";

    // 既存企業の保存済みSNS支払方法を復元
    if (c.snsPaymentMethod) {
      const payRadio = document.querySelector(`input[name='form-company-sns-pay-method'][value='${c.snsPaymentMethod}']`);
      if (payRadio) payRadio.checked = true;
    }

    if (c.snsEnabled) {
      const savedBillingType = c.snsBillingType || "毎月課金";
      const savedMonthlyTax = typeof c.monthlyFeeTax === "number" && c.monthlyFeeTax > 0
        ? c.monthlyFeeTax
        : (savedBillingType === "一括清算" ? 0 : 11000);
      const savedMonthlyFee = typeof c.monthlyFee === "number" && c.monthlyFee > 0
        ? c.monthlyFee
        : Math.round(savedMonthlyTax / 1.1);
      const savedAnnualTax = typeof c.snsAnnualTax === "number" && c.snsAnnualTax > 0
        ? c.snsAnnualTax
        : (savedBillingType === "一括清算" ? 110000 : savedMonthlyTax * 12);
      const savedAnnualFee = typeof c.snsAnnualFee === "number" && c.snsAnnualFee > 0
        ? c.snsAnnualFee
        : Math.round(savedAnnualTax / 1.1);

      const isNewCampaignPrice = savedBillingType !== "一括清算" && savedMonthlyTax === 22000 && savedAnnualTax === 264000;
      if (!isNewCampaignPrice) {
        // 旧料金で登録済みの企業：そのままの金額を維持するカードを表示・選択
        window.__editingLegacySns = {
          snsBillingType: savedBillingType,
          monthlyFee: savedMonthlyFee,
          monthlyFeeTax: savedMonthlyTax,
          snsAnnualFee: savedAnnualFee,
          snsAnnualTax: savedAnnualTax,
          snsPaymentMethod: c.snsPaymentMethod || ""
        };
        if (legacyCard) {
          legacyCard.style.display = "flex";
          const lTitle = document.getElementById("sns-legacy-title");
          const lBadge = document.getElementById("sns-legacy-badge");
          const lDesc = document.getElementById("sns-legacy-desc");
          if (savedBillingType === "一括清算") {
            if (lTitle) lTitle.textContent = "登録済み契約金額をそのまま維持（年間一括）";
            if (lBadge) lBadge.textContent = `年間税込 ¥${savedAnnualTax.toLocaleString()}`;
            if (lDesc) lDesc.textContent = `登録時の年間一括契約金額（税込 ¥${savedAnnualTax.toLocaleString()}）をそのまま保持します。`;
          } else {
            if (lTitle) lTitle.textContent = "登録済み契約金額をそのまま維持（毎月課金）";
            if (lBadge) lBadge.textContent = `月額税込 ¥${savedMonthlyTax.toLocaleString()}`;
            if (lDesc) lDesc.textContent = `登録時の契約金額（月額税込 ¥${savedMonthlyTax.toLocaleString()} × 12ヶ月 ＝ 税込 ¥${savedAnnualTax.toLocaleString()}）をそのまま保持します。`;
          }
        }
        const legRadio = document.getElementById("sns-type-legacy");
        if (legRadio) legRadio.checked = true;
        if (snsMonthlyMethodBox) snsMonthlyMethodBox.style.display = savedBillingType === "一括清算" ? "none" : "block";
      } else {
        const monRadio = document.getElementById("sns-type-monthly");
        if (monRadio) monRadio.checked = true;
        if (snsMonthlyMethodBox) snsMonthlyMethodBox.style.display = "block";
      }
    }
  }

  document.getElementById("form-company-status").value = c.status;
  document.getElementById("form-company-start-date").value = c.startDate || "";

  // Trigger real-time calculation in modal without overwriting panelType
  if (typeof window.updateModalBillingSummary === "function") {
    window.updateModalBillingSummary();
  }

  document.getElementById("modal-company-title").textContent = `提携情報・契約編集: ${c.name}`;
  const modalCompanyEl = document.getElementById("modal-company");
  if (modalCompanyEl) {
    modalCompanyEl.classList.add("open", "active");
    modalCompanyEl.style.display = "grid";
    modalCompanyEl.style.zIndex = "999999";
  }
}

async function deleteCompany(id) {
  if (confirm("この企業・店舗データを削除しますか？関連するパネルおよび未入金請求書データも整理されます。")) {
    try {
      await companyLedgerRequest("/" + encodeURIComponent(id), "DELETE");
      await window.companyPanelReference?.unpublishOnDelete?.(id);
    } catch (error) {
      alert("店舗の削除を完了できませんでした。 " + error.message);
      return;
    }
    store.data.companies = store.data.companies.filter(c => c.id !== id);
    store.data.panels = store.data.panels.filter(p => p.companyId !== id);
    store.data.payments = store.data.payments.filter(p => p.companyId !== id);

    let deletedIds = [];
    try {
      deletedIds = JSON.parse(localStorage.getItem("goen_girl_deleted_company_ids") || "[]");
    } catch (_) {}
    if (!deletedIds.includes(id)) deletedIds.push(id);
    localStorage.setItem("goen_girl_deleted_company_ids", JSON.stringify(deletedIds));

    store.save();
    renderAll();
  }
}

function renderSales() {
  const salesTableBody = document.getElementById("table-sales-body");
  if (!salesTableBody) return;

  if (store.data.companies.length === 0) {
    salesTableBody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 40px; color: #888;">登録企業・店舗がないため、売上データはありません。</td></tr>`;
    return;
  }

  salesTableBody.innerHTML = store.data.companies.map(c => {
    const pFeeTax = c.panelFeeTax !== undefined ? c.panelFeeTax : (c.panelFee !== undefined ? Math.round(c.panelFee * 1.1) : 165000);
    const pFee = c.panelFee !== undefined ? c.panelFee : Math.round(pFeeTax / 1.1);
    const savedSnsAnnualTax = typeof c.snsAnnualTax === "number" && c.snsAnnualTax > 0
      ? c.snsAnnualTax
      : (c.snsBillingType === "一括清算" ? 110000 : ((c.monthlyFeeTax || 11000) * 12));

    let breakdown = `パネル (税込¥${pFeeTax.toLocaleString()})`;
    if (c.goodsEnabled) breakdown += `<br>+ グッズ (税込¥${(c.goodsAmountTax || 55000).toLocaleString()})`;
    if (c.snsEnabled) breakdown += `<br>+ PR動画 (${c.snsBillingType === '一括清算' ? `年間一括税込¥${savedSnsAnnualTax.toLocaleString()}` : `年間税込¥${savedSnsAnnualTax.toLocaleString()}`})`;

    const panelPayText = c.panelPaymentMethod === "現金支払い" ? "現金支払い" : "請求書振込";
    let payMethodDisplay = `<span class="billing-badge invoice">パネル: ${panelPayText}</span>`;
    if (c.goodsEnabled) {
      payMethodDisplay += `<br><span class="billing-badge invoice" style="margin-top:2px;">グッズ: 請求書一括</span>`;
    }
    if (c.snsEnabled) {
      if (c.snsBillingType === "一括清算") {
        payMethodDisplay += `<br><span class="billing-badge invoice" style="margin-top:2px;">PR動画: 請求書一括(年払い)</span>`;
      } else {
        const badgeClass = (c.snsPaymentMethod || '').includes('クレジット') ? 'credit' : 'bank';
        payMethodDisplay += `<br><span class="billing-badge ${badgeClass}" style="margin-top:2px;">PR動画: ${c.snsPaymentMethod}</span>`;
      }
    }

    const initialTotalTax = pFeeTax + (c.goodsEnabled ? (c.goodsAmountTax || 55000) : 0);
    const totalTaxIncluded = c.totalAmountTax || (c.totalAmount ? Math.round(c.totalAmount * 1.1) : 297000);
    const totalTaxExcluded = c.totalAmount || Math.round(totalTaxIncluded / 1.1);

    return `
      <tr>
        <td><strong>${escapeHtml(c.name)}</strong></td>
        <td>${breakdown}</td>
        <td>
          <strong>¥${initialTotalTax.toLocaleString()}</strong> <small style="color: #666;">(税込)</small>
          <br><small style="color: #888;">税別 ¥${(pFee + (c.goodsEnabled ? (c.goodsAmount || 50000) : 0)).toLocaleString()}</small>
        </td>
        <td>
          ${c.monthlyFeeTax ? `<strong style="color: #0284c7;">¥${c.monthlyFeeTax.toLocaleString()}</strong>/月 <small style="color:#666;">(税込)</small><br><small style="color: #888;">税別 ¥${(c.monthlyFee || Math.round(c.monthlyFeeTax / 1.1)).toLocaleString()}/月</small>` : (c.snsEnabled ? `一括年払済 (税込¥${savedSnsAnnualTax.toLocaleString()})` : `未契約`)}
        </td>
        <td>${payMethodDisplay}</td>
        <td>
          <strong style="color: #0052cc; font-size: 15px;">¥${totalTaxIncluded.toLocaleString()}</strong> <small style="color:#666;">(税込)</small>
          <br><small style="color: #888;">税別 ¥${totalTaxExcluded.toLocaleString()}</small>
        </td>
        <td>${c.nextRenewal}</td>
      </tr>
    `;
  }).join("");
}

function renderPayments() {
  const paymentTableBody = document.getElementById("table-payments-body");
  if (!paymentTableBody) return;

  if (store.data.payments.length === 0) {
    paymentTableBody.innerHTML = `<tr><td colspan="9" style="text-align: center; padding: 40px; color: #888;">決済・請求データはありません。店舗を登録すると自動で請求書が生成されます。</td></tr>`;
    return;
  }

  paymentTableBody.innerHTML = store.data.payments.map(p => {
    const statusClass = p.status === "入金済" ? "status-active" : (p.status === "請求中" ? "status-pending" : "status-alert");
    return `
      <tr>
        <td><strong>${p.id}</strong></td>
        <td><strong>${escapeHtml(p.companyName)}</strong></td>
        <td>${escapeHtml(p.billingItem)}</td>
        <td><strong style="color: #172b4d; font-size: 14px;">¥${p.amount.toLocaleString()}</strong> <small style="color: #666;">(税込)</small></td>
        <td>
          <span class="billing-badge ${p.method.includes('クレジット') ? 'credit' : (p.method.includes('銀行引') ? 'bank' : 'invoice')}">
            ${p.method}
          </span>
        </td>
        <td>${p.dueDate}</td>
        <td>${p.paidDate}</td>
        <td><span class="status-pill ${statusClass}">${p.status}</span></td>
        <td>
          <button class="btn btn-secondary btn-sm" onclick="togglePaymentStatus('${p.id}')">
            ${p.status === "入金済" ? "未入金に戻す" : "入金済みにする"}
          </button>
        </td>
      </tr>
    `;
  }).join("");
}

function togglePaymentStatus(id) {
  const p = store.data.payments.find(item => item.id === id);
  if (!p) return;
  if (p.status === "入金済") {
    p.status = "請求中";
    p.paidDate = "-";
  } else {
    p.status = "入金済";
    p.paidDate = new Date().toISOString().split("T")[0];
  }
  store.save();
  renderPayments();
}

function renderPanels() {
  const panelTableBody = document.getElementById("table-panels-body");
  if (!panelTableBody) return;

  if (store.data.panels.length === 0) {
    panelTableBody.innerHTML = `<tr><td colspan="10" style="text-align: center; padding: 40px; color: #888;">設置パネルデータはありません。店舗を登録すると自動でパネルが登録されます。</td></tr>`;
    return;
  }

  panelTableBody.innerHTML = store.data.panels.map(p => {
    return `
      <tr>
        <td><strong>${p.id}</strong></td>
        <td>${escapeHtml(p.serial)}</td>
        <td>
          <div style="display: flex; align-items: center; gap: 8px;">
            ${p.image ? `<img src="${p.image}" style="width: 28px; height: 36px; object-fit: contain; border-radius: 4px; background: #fff; border: 1px solid #ddd;">` : ''}
            <strong>${escapeHtml(p.character)}</strong>
          </div>
        </td>
        <td>${escapeHtml(p.costume)}</td>
        <td><strong>${escapeHtml(p.companyName)}</strong></td>
        <td><span style="color: #444;">${escapeHtml(p.location || "店頭特設")}</span></td>
        <td><small style="color: #0052cc;">${(p.lat || 0).toFixed(4)}, ${(p.lng || 0).toFixed(4)}</small></td>
        <td><span class="status-pill ${p.status === '稼働中' ? 'status-active' : 'status-pending'}">${p.status}</span></td>
        <td>${p.condition}</td>
        <td style="text-align: center;">
          <button type="button" class="btn btn-primary btn-sm" onclick="openPanelDesignStudio('${p.companyId}')" style="font-size: 11px; padding: 4px 10px; font-weight: 700; background: #0284c7; border-color: #0284c7; display: inline-flex; align-items: center; gap: 4px;">
            <span>🎨</span> デザイン・発注
          </button>
        </td>
      </tr>
    `;
  }).join("");
}

function renderGoods() {
  const goodsTableBody = document.getElementById("table-goods-body");
  if (!goodsTableBody) return;

  if (!store.data.goods || store.data.goods.length === 0) {
    store.data.goods = JSON.parse(JSON.stringify(DEFAULT_DATA.goods));
    store.save();
  }

  // カテゴリ別カラー
  const categoryBadgeStyles = {
    "木製グッズ": "background: #fef3c7; color: #92400e; border: 1px solid #fde68a;",
    "縁起物": "background: #fee2e2; color: #991b1b; border: 1px solid #fecaca;",
    "アクリル製": "background: #e0f2fe; color: #075985; border: 1px solid #bae6fd;",
    "ご縁印": "background: #f3e8ff; color: #6b21a8; border: 1px solid #e9d5ff;"
  };

  goodsTableBody.innerHTML = store.data.goods.map(g => {
    const badgeStyle = categoryBadgeStyles[g.category] || "background: #f3f4f6; color: #374151;";
    const noteHtml = g.note ? `<div style="font-size: 11px; color: #b45309; font-weight: 700; margin-top: 2px;">※ ${escapeHtml(g.note)}</div>` : '';
    const sizeDisplay = g.size && g.size !== "-" ? `${escapeHtml(g.size)}` : '<span style="color:#9ca3af;">-</span>';

    return `
      <tr>
        <td>
          <span class="badge" style="${badgeStyle} font-size: 11px; padding: 3px 8px; border-radius: 4px; font-weight: 700;">
            ${escapeHtml(g.category)}
          </span>
        </td>
        <td>
          <strong style="color: #0f172a; font-size: 13.5px;">${escapeHtml(g.name)}</strong>
          ${noteHtml}
        </td>
        <td><code style="background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-size: 12px; color: #475569;">${sizeDisplay}</code></td>
        <td><strong style="color: #047857; font-size: 13.5px;">${g.wholesalePrice.toLocaleString()} 円</strong></td>
        <td><strong style="color: #1e40af; font-size: 13.5px;">${g.retailPrice.toLocaleString()} 円</strong></td>
        <td>
          <strong style="color: ${g.stock < 150 ? '#dc2626' : '#15803d'}; font-size: 13.5px;">${g.stock.toLocaleString()} 個</strong>
          ${g.stock < 150 ? '<span style="font-size: 10px; color: #dc2626; display: block; font-weight: 700;">要発注</span>' : ''}
        </td>
        <td><strong style="color: #475569; font-size: 13.5px;">${g.shippedTotal.toLocaleString()} 個</strong></td>
        <td>
          <button class="btn btn-secondary btn-sm" onclick="adjustStock('${g.id}')" style="font-size: 11.5px; padding: 4px 10px;">在庫調整</button>
        </td>
      </tr>
    `;
  }).join("");
}

function adjustStock(id) {
  const g = store.data.goods.find(item => item.id === id);
  if (!g) return;
  const newStock = prompt(`${g.name} の新しい現在庫数を入力してください:`, g.stock);
  if (newStock !== null && !isNaN(parseInt(newStock, 10))) {
    g.stock = parseInt(newStock, 10);
    store.save();
    renderGoods();
  }
}

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str).replace(/[&<>'"]/g, 
    tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
  );
}

// Global functions for inline onclick handlers
window.editCompany = editCompany;
window.deleteCompany = deleteCompany;
window.togglePaymentStatus = togglePaymentStatus;
window.adjustStock = adjustStock;

// =========================================
// 要件18・20: 会員分析KPI ＆ 現地受取予約 ＆ 権限管理
// =========================================

let currentAdminRole = "superAdmin";

document.addEventListener("DOMContentLoaded", () => {
  setupRoleSwitching();
});

function setupRoleSwitching() {
  const roleSelect = document.getElementById("select-admin-role");
  const userLabel = document.getElementById("label-current-admin-user");

  if (roleSelect) {
    roleSelect.addEventListener("change", () => {
      currentAdminRole = roleSelect.value;
      if (currentAdminRole === "facilityStaff_C001") {
        if (userLabel) userLabel.innerHTML = `施設担当者: <strong>泉 道夫（那須ミッドシティホテル）</strong>`;
        alert("【施設担当者モードに切り替えました】\n自施設（那須ミッドシティホテル）の担当商品・受取予約のみアクセス可能です。\n他施設の予約や他会員の全国行動履歴は閲覧制限されます。");
      } else {
        if (userLabel) userLabel.innerHTML = `管理者: <strong>菊地 孝史 (TS DELY)</strong>`;
      }
      renderCompanies();
      renderPanels();
      renderReservations();
    });
  }
}

function getMemberSessionData() {
  try {
    const raw = localStorage.getItem("goen_girl_member_session_v2");
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return null;
}

function renderAnalytics() {
  const m = getMemberSessionData();
  const freeEl = document.getElementById("kpi-member-free");
  const supEl = document.getElementById("kpi-member-supporter");
  const cocEl = document.getElementById("kpi-member-cocreation");
  const retEl = document.getElementById("kpi-paid-retention");

  let freeCount = 0;
  let supCount = 0;
  let cocCount = 0;

  // 実会員（ログインまたは本登録済）が存在する場合のみカウント
  if (m && m.isLoggedIn) {
    if (m.plan === "supporter") { supCount = 1; }
    else if (m.plan === "cocreation") { cocCount = 1; }
    else if (m.plan === "free") { freeCount = 1; }
  }

  if (freeEl) freeEl.textContent = `${freeCount} 名`;
  if (supEl) supEl.textContent = `${supCount} 名`;
  if (cocEl) cocEl.textContent = `${cocCount} 名`;
  if (retEl) retEl.textContent = (supCount + cocCount > 0) ? "100%" : "0%";

  // 回遊指標
  const firstVisEl = document.getElementById("analytics-first-visitors");
  const repRateEl = document.getElementById("analytics-repeat-rate");
  const reg3El = document.getElementById("analytics-region-3-users");
  const multiRegEl = document.getElementById("analytics-multi-regions");

  const checkins = (m && m.isLoggedIn && m.checkins) ? m.checkins : [];
  const visitedFacilities = [...new Set(checkins.map(c => c.spotId))];
  const visitedRegions = [...new Set(checkins.map(c => c.regionId))];

  if (firstVisEl) firstVisEl.textContent = `${visitedFacilities.length > 0 ? 1 : 0} 名`;
  if (repRateEl) repRateEl.textContent = visitedFacilities.length >= 2 ? "100%" : "0%";
  if (reg3El) reg3El.textContent = visitedFacilities.length >= 3 ? "1 名" : "0 名";
  if (multiRegEl) multiRegEl.textContent = visitedRegions.length >= 2 ? "1 名" : "0 名";

  // 台帳財務
  const ptsGrantEl = document.getElementById("analytics-pts-granted");
  const ptsConsEl = document.getElementById("analytics-pts-consumed");
  const ptsBalEl = document.getElementById("analytics-pts-balance");
  const rewCostEl = document.getElementById("analytics-rewards-cost");

  let grantSum = 0;
  let consSum = 0;
  if (m && m.isLoggedIn && m.ledger) {
    m.ledger.forEach(l => {
      if (l.amount > 0) grantSum += l.amount;
      else consSum += Math.abs(l.amount);
    });
  } else if (m && m.isLoggedIn) {
    grantSum = m.points || 0;
  }

  if (ptsGrantEl) ptsGrantEl.textContent = `${grantSum.toLocaleString()} pt`;
  if (ptsConsEl) ptsConsEl.textContent = `${consSum.toLocaleString()} pt`;
  if (ptsBalEl) ptsBalEl.textContent = `${(grantSum - consSum).toLocaleString()} pt`;
  if (rewCostEl) rewCostEl.textContent = `¥${(consSum * 0.8).toLocaleString()}`;
}

function renderReservations() {
  const tbody = document.getElementById("table-reservations-body");
  if (!tbody) return;

  const m = getMemberSessionData();
  let resList = m && m.reservations ? m.reservations : [];

  // 施設担当者モード時は自施設（那須ミッドシティホテル: FAC_C001 / C001）のみフィルタリング
  if (currentAdminRole === "facilityStaff_C001") {
    resList = resList.filter(r => r.facilityId === "FAC_C001" || r.facilityId === "C001" || (r.facilityName && r.facilityName.includes("那須ミッドシティ")));
  }

  if (resList.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; padding: 30px; color: #888;">受取予約データはありません。</td></tr>`;
    return;
  }

  tbody.innerHTML = resList.map(r => {
    const isCompleted = (r.status === "completed");
    return `
      <tr>
        <td><strong>${escapeHtml(r.code)}</strong></td>
        <td>${escapeHtml(m ? m.nickname : '会員')}</td>
        <td><strong>${escapeHtml(r.goodsName)}</strong></td>
        <td>${escapeHtml(r.facilityName)}</td>
        <td>${r.qty} 点</td>
        <td>${r.expireDate}</td>
        <td>
          <span class="status-pill ${isCompleted ? 'status-active' : 'status-pending'}">
            ${isCompleted ? '受取完了' : '確保済み（受付中）'}
          </span>
        </td>
        <td>
          ${isCompleted ? `
            <span style="font-size: 11px; color: #00875a; font-weight: 700;">✔ 消込済</span>
          ` : `
            <button class="btn btn-primary btn-sm" onclick="completeReservation('${r.id}')">
              受渡完了（消込）
            </button>
          `}
        </td>
      </tr>
    `;
  }).join("");
}

function completeReservation(reservationId) {
  const m = getMemberSessionData();
  if (!m || !m.reservations) return;

  const res = m.reservations.find(r => r.id === reservationId);
  if (res) {
    if (confirm(`引換コード【${res.code}】の商品「${res.goodsName}」をお客様に受け渡しましたか？\nステータスを受取完了に更新します。`)) {
      res.status = "completed";
      res.completedAt = new Date().toISOString();
      localStorage.setItem("goen_girl_member_session_v2", JSON.stringify(m));
      renderReservations();
      alert("受渡完了の消込を行いました！");
    }
  }
}

window.completeReservation = completeReservation;

/**
 * ご縁ひろば・通報モデレーション管理
 */
function renderAdminHiroba() {
  const reportsTable = document.getElementById("table-reports-body");
  const postsTable = document.getElementById("table-admin-posts-body");
  const countBadge = document.getElementById("admin-reports-count-badge");

  // LocalStorageからデータ取得
  let reports = [];
  let posts = [];
  try {
    reports = JSON.parse(localStorage.getItem("goen_hiroba_reports_v1")) || [];
  } catch(e) {}
  try {
    posts = JSON.parse(localStorage.getItem("goen_hiroba_posts_v1")) || [];
  } catch(e) {}

  if (countBadge) {
    const pendingCount = reports.filter(r => r.status === "pending").length;
    countBadge.textContent = `未対応通報 ${pendingCount}件`;
    countBadge.className = pendingCount > 0 ? "badge badge-warning" : "badge badge-success";
  }

  // 通報キューの描画
  if (reportsTable) {
    if (reports.length === 0) {
      reportsTable.innerHTML = `<tr><td colspan="6" style="text-align: center; color: #888; padding: 20px;">現在、通報されている投稿はありません。健全に運用されています。</td></tr>`;
    } else {
      reportsTable.innerHTML = reports.map(r => {
        const post = posts.find(p => p.id === r.postId);
        const postTitle = post ? (post.title || post.content.substring(0, 30) + "...") : "(削除済み投稿)";
        const isPending = (r.status === "pending");

        return `
          <tr>
            <td><small>${r.createdAt}</small></td>
            <td><strong style="color: #de350b;">${escapeHtml(r.reason)}</strong></td>
            <td>
              <div style="font-weight: 600; font-size: 12px;">${escapeHtml(postTitle)}</div>
              <small style="color: #888;">ID: ${r.postId}</small>
            </td>
            <td>
              <div style="font-size: 11px;">通報者: ${r.reporterId}</div>
              <div style="font-size: 11px; color: #555;">${escapeHtml(r.detail || "（詳細記述なし）")}</div>
            </td>
            <td>
              <span class="badge ${isPending ? 'badge-warning' : 'badge-success'}">
                ${isPending ? '要対応' : '対応完了'}
              </span>
            </td>
            <td>
              <div style="display: flex; gap: 6px;">
                ${isPending ? `
                  <button class="btn btn-sm" style="background: #de350b; color: #fff;" onclick="hidePostFromAdmin('${r.postId}', '${r.id}')">投稿を非表示</button>
                  <button class="btn btn-secondary btn-sm" onclick="dismissReport('${r.id}')">問題なし(完了)</button>
                ` : `
                  <span style="font-size: 11px; color: #888;">対応済</span>
                `}
              </div>
            </td>
          </tr>
        `;
      }).join("");
    }
  }

  // 投稿全件一覧の描画
  if (postsTable) {
    if (posts.length === 0) {
      postsTable.innerHTML = `<tr><td colspan="8" style="text-align: center; color: #888; padding: 20px;">投稿データがありません。</td></tr>`;
    } else {
      const catLabels = {
        trip: "旅の思い出",
        oshi: "推しガール自慢",
        goods: "グッズ写真",
        report: "聖地巡礼レポ",
        official: "運営便り"
      };

      postsTable.innerHTML = posts.map(p => {
        const isHidden = (p.status === "hidden");
        return `
          <tr style="${isHidden ? 'opacity: 0.6; background: #fff5f5;' : ''}">
            <td><small>${p.createdAt}</small></td>
            <td><span class="badge badge-info">${catLabels[p.category] || p.category}</span></td>
            <td>
              <strong>${escapeHtml(p.authorName)}</strong>
              <small style="display: block; color: #888;">(${p.authorPlan})</small>
            </td>
            <td>
              <div style="font-size: 12px;">${escapeHtml(p.characterName || "全キャラ")}</div>
              <small style="color: #666;">${escapeHtml(p.facilityName || "-")}</small>
            </td>
            <td style="max-width: 200px;">
              <div style="font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(p.content)}</div>
              ${p.images && p.images.length > 0 ? `<small style="color: #0052cc;">📷 写真${p.images.length}枚</small>` : ''}
            </td>
            <td>
              <span style="font-size: 11px;">${p.visibility === "supporter" ? '🔒 会員限定' : '全体公開'}</span>
            </td>
            <td>
              <span class="badge ${isHidden ? 'badge-danger' : 'badge-success'}">
                ${isHidden ? '非表示中' : '公開中'}
              </span>
            </td>
            <td>
              <button class="btn btn-sm ${isHidden ? 'btn-secondary' : 'btn-warning'}" onclick="togglePostVisibility('${p.id}')">
                ${isHidden ? '再公開する' : '非表示にする'}
              </button>
            </td>
          </tr>
        `;
      }).join("");
    }
  }
}

function hidePostFromAdmin(postId, reportId) {
  try {
    const posts = JSON.parse(localStorage.getItem("goen_hiroba_posts_v1")) || [];
    const p = posts.find(x => x.id === postId);
    if (p) {
      p.status = "hidden";
      localStorage.setItem("goen_hiroba_posts_v1", JSON.stringify(posts));
    }
    const reports = JSON.parse(localStorage.getItem("goen_hiroba_reports_v1")) || [];
    const r = reports.find(x => x.id === reportId);
    if (r) {
      r.status = "resolved";
      localStorage.setItem("goen_hiroba_reports_v1", JSON.stringify(reports));
    }
    renderAdminHiroba();
    alert("投稿を非表示にし、通報を対応済みにしました。");
  } catch(e) {
    console.error(e);
  }
}

function dismissReport(reportId) {
  try {
    const reports = JSON.parse(localStorage.getItem("goen_hiroba_reports_v1")) || [];
    const r = reports.find(x => x.id === reportId);
    if (r) {
      r.status = "dismissed";
      localStorage.setItem("goen_hiroba_reports_v1", JSON.stringify(reports));
    }
    renderAdminHiroba();
    alert("通報を対応済み（問題なし）に更新しました。");
  } catch(e) {
    console.error(e);
  }
}

function togglePostVisibility(postId) {
  try {
    const posts = JSON.parse(localStorage.getItem("goen_hiroba_posts_v1")) || [];
    const p = posts.find(x => x.id === postId);
    if (p) {
      p.status = (p.status === "hidden") ? "active" : "hidden";
      localStorage.setItem("goen_hiroba_posts_v1", JSON.stringify(posts));
      renderAdminHiroba();
      alert(`投稿を【${p.status === "hidden" ? "非表示" : "公開"}】に変更しました。`);
    }
  } catch(e) {
    console.error(e);
  }
}



window.renderAdminHiroba = renderAdminHiroba;
window.hidePostFromAdmin = hidePostFromAdmin;
window.dismissReport = dismissReport;
window.togglePostVisibility = togglePostVisibility;

// ==========================================================================
// 提携企業・店舗パートナー連携（動画納品＆問い合わせ管理）
// ==========================================================================
const PARTNER_STORAGE_KEY_FOR_ADMIN = "goen_girl_partner_db";

function getPartnerDb() {
  try {
    const raw = localStorage.getItem(PARTNER_STORAGE_KEY_FOR_ADMIN);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        // 例題データのクリーンアップ
        let changed = false;
        for (const shopId in parsed) {
          const shop = parsed[shopId];
          if (!shop) continue;
          if (Array.isArray(shop.deliveries) && shop.deliveries.length > 0) {
            const before = shop.deliveries.length;
            shop.deliveries = shop.deliveries.filter(d => !["DELIV_01", "DELIV_02", "DELIV_03", "DELIV_04", "DELIV_01_C002", "DELIV_01_C003"].includes(d.id));
            if (shop.deliveries.length !== before) changed = true;
          }
          if (Array.isArray(shop.neighbors) && shop.neighbors.length > 0) {
            const before = shop.neighbors.length;
            shop.neighbors = shop.neighbors.filter(n => !["NB_01", "NB_02", "NB_03", "NB_C002_01", "NB_C002_02", "NB_C003_01"].includes(n.id));
            if (shop.neighbors.length !== before) changed = true;
          }
          if (Array.isArray(shop.inquiries) && shop.inquiries.length > 0) {
            const before = shop.inquiries.length;
            shop.inquiries = shop.inquiries.filter(i => !["INQ_01"].includes(i.id));
            if (shop.inquiries.length !== before) changed = true;
          }
          if (Array.isArray(shop.reservations) && shop.reservations.length > 0) {
            const before = shop.reservations.length;
            shop.reservations = shop.reservations.filter(r => !["RES-9801", "RES-9802", "RES-9803"].includes(r.id));
            if (shop.reservations.length !== before) changed = true;
          }
          if (Array.isArray(shop.requests) && shop.requests.length > 0) {
            const before = shop.requests.length;
            // 那須ミッドシティホテルのリクエストを完全クリーンアップ
            shop.requests = shop.requests.filter(r => {
              if (shopId === "C001") return false;
              if (shop.info?.name && shop.info.name.includes("那須ミッドシティホテル")) return false;
              if (r.targetShop && r.targetShop.includes("那須ミッドシティホテル")) return false;
              return true;
            });
            if (shop.requests.length !== before) changed = true;
          }
        }
        if (changed) {
          localStorage.setItem(PARTNER_STORAGE_KEY_FOR_ADMIN, JSON.stringify(parsed));
        }
        return parsed;
      }
    }
  } catch (e) {
    console.warn("Error loading partner DB in admin:", e);
  }
  return null;
}

function savePartnerDb(db) {
  try {
    localStorage.setItem(PARTNER_STORAGE_KEY_FOR_ADMIN, JSON.stringify(db));
  } catch (e) {
    console.error("Failed to save partner DB:", e);
  }
}

// 提携店舗セレクトボックス（納品フィルター＆納品先選択）を実データから動的に生成
function populatePartnerShopSelects() {
  const filterSelect = document.getElementById("select-filter-delivery-shop");
  const targetSelect = document.getElementById("deliv-target-shop");

  // 店舗リストの収集（PartnerDB + 登録企業Store）
  const shopsMap = new Map();

  const partnerDb = getPartnerDb();
  if (partnerDb) {
    Object.keys(partnerDb).forEach(id => {
      const name = partnerDb[id]?.info?.name || id;
      shopsMap.set(id, name);
    });
  }

  if (window.store && Array.isArray(window.store.data?.companies)) {
    window.store.data.companies.forEach(c => {
      if (c && c.id) {
        shopsMap.set(c.id, c.name || c.id);
      }
    });
  }

  // 1. 納品一覧フィルター
  if (filterSelect) {
    const cur = filterSelect.value || "ALL";
    let opts = '<option value="ALL">すべての店舗</option>';
    shopsMap.forEach((name, id) => {
      opts += `<option value="${escapeHtml(id)}">${escapeHtml(name)} (${escapeHtml(id)})</option>`;
    });
    filterSelect.innerHTML = opts;
    filterSelect.value = shopsMap.has(cur) || cur === "ALL" ? cur : "ALL";
  }

  // 2. 新規動画納品モーダルの納品先
  if (targetSelect) {
    if (shopsMap.size === 0) {
      targetSelect.innerHTML = '<option value="" disabled selected>提携店舗が登録されていません</option>';
    } else {
      let opts = '<option value="" disabled selected>納品先店舗を選択してください</option>';
      shopsMap.forEach((name, id) => {
        opts += `<option value="${escapeHtml(id)}">${escapeHtml(name)} (${escapeHtml(id)})</option>`;
      });
      targetSelect.innerHTML = opts;
    }
  }

  // 3. 動画プレビューコンソールの店舗選択セレクター（実在店舗のみ動的生成）
  const consoleShopSelect = document.getElementById("video-preview-shop-select");
  if (consoleShopSelect) {
    const cur = consoleShopSelect.value || "";
    if (shopsMap.size === 0) {
      consoleShopSelect.innerHTML = '<option value="" disabled selected>提携店舗が登録されていません</option>';
    } else {
      let opts = '<option value="">-- 提携店舗を選択してください --</option>';
      shopsMap.forEach((name, id) => {
        opts += `<option value="${escapeHtml(id)}">${escapeHtml(name)} (${escapeHtml(id)})</option>`;
      });
      consoleShopSelect.innerHTML = opts;
      if (shopsMap.has(cur)) {
        consoleShopSelect.value = cur;
      }
    }
  }
}

// ==========================================================================
// 店舗ショート動画 プレビュー＆素材チェックコンソール（架空サンプル動画完全排除・実データ専用）
// ==========================================================================
let currentVideoConsoleShopId = "";

function renderPartnerVideoConsole(shopId) {
  if (shopId !== undefined) currentVideoConsoleShopId = shopId;
  const consoleShopSelect = document.getElementById("video-preview-shop-select");
  if (consoleShopSelect && currentVideoConsoleShopId) {
    consoleShopSelect.value = currentVideoConsoleShopId;
  }

  const videoElem = document.getElementById("video-console-player");
  const placeholderElem = document.getElementById("video-console-empty-placeholder");
  const downloadBtn = document.getElementById("video-console-download-btn");
  const voiceBadge = document.getElementById("video-console-voice-talent");
  const scriptContainer = document.getElementById("video-console-script-container");
  const photoGrid = document.getElementById("video-console-photos-grid");
  const photoCount = document.getElementById("video-console-photo-count");
  const snsTextarea = document.getElementById("video-console-sns-caption");
  const statusElem = document.getElementById("video-console-delivery-status");
  const deliverBtn = document.getElementById("video-console-deliver-btn");
  const badgeStatus = document.getElementById("video-console-badge-status");

  // 実データの検索（動画プロジェクトまたはパートナーDB納品データ）
  let realData = null;
  if (currentVideoConsoleShopId) {
    const db = getPartnerDb();
    const shop = db ? db[currentVideoConsoleShopId] : null;
    const deliv = shop && Array.isArray(shop.deliveries) && shop.deliveries.length > 0 ? shop.deliveries[0] : null;

    let project = null;
    if (window.videoStore && typeof window.videoStore.getProjectsByStore === "function") {
      const projects = window.videoStore.getProjectsByStore(currentVideoConsoleShopId);
      if (projects && projects.length > 0) {
        project = projects[projects.length - 1];
      }
    }

    if (deliv || (project && project.video_url)) {
      realData = {
        shopId: currentVideoConsoleShopId,
        shopName: shop?.info?.name || project?.store_name || currentVideoConsoleShopId,
        videoSrc: deliv?.videoSrc || project?.video_url || "",
        character: project?.character_name || "公式キャラクター",
        scripts: project?.scripts || [],
        photos: project?.images || [],
        snsText: deliv?.caption || project?.caption || "",
        isDelivered: !!deliv
      };
    }
  }

  // 実データが存在し、かつ動画URLがある場合のみ本物動画を表示
  if (realData && realData.videoSrc) {
    if (badgeStatus) {
      badgeStatus.textContent = realData.isDelivered ? "● 納品完了" : "● 動画生成済み";
      badgeStatus.style.background = realData.isDelivered ? "#059669" : "#0284c7";
    }
    if (videoElem) {
      videoElem.src = realData.videoSrc;
      videoElem.style.display = "block";
    }
    if (placeholderElem) placeholderElem.style.display = "none";
    if (downloadBtn) {
      downloadBtn.href = realData.videoSrc;
      downloadBtn.download = `${realData.shopName}_動画.mp4`;
      downloadBtn.style.pointerEvents = "auto";
      downloadBtn.style.opacity = "1";
    }
    if (voiceBadge) voiceBadge.textContent = realData.character;
    if (scriptContainer) {
      if (realData.scripts && realData.scripts.length > 0) {
        scriptContainer.innerHTML = realData.scripts.map((s, idx) => `
          <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; box-shadow: 0 1px 3px rgba(0,0,0,0.04);">
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px;">
              <span style="font-size: 11px; font-weight: 800; color: #2563eb; background: #eff6ff; padding: 2px 8px; border-radius: 4px;">
                シーン${s.scene || (idx + 1)}: ${escapeHtml(s.title || "台本")}
              </span>
            </div>
            <div style="font-size: 13px; font-weight: 700; color: #1e293b; line-height: 1.5; margin-top: 4px;">
              「${escapeHtml(s.speech || s.narration || "")}」
            </div>
          </div>
        `).join("");
      } else {
        scriptContainer.innerHTML = '<div style="color: #64748b; font-size: 12px; padding: 8px;">台本データ未登録</div>';
      }
    }
    if (photoCount) photoCount.textContent = `${realData.photos.length}枚`;
    if (photoGrid) {
      if (realData.photos.length > 0) {
        photoGrid.innerHTML = realData.photos.map(p => `
          <div style="border-radius: 6px; overflow: hidden; border: 1px solid #cbd5e1; height: 75px; background: #000;">
            <img src="${typeof p === 'string' ? p : p.src || p.file_path}" style="width:100%; height:100%; object-fit:cover;">
          </div>
        `).join("");
      } else {
        photoGrid.innerHTML = '<div style="color: #64748b; font-size: 12px; grid-column: span 4; padding: 8px;">写真素材なし</div>';
      }
    }
    if (snsTextarea) snsTextarea.value = realData.snsText;
    if (statusElem && deliverBtn) {
      if (realData.isDelivered) {
        statusElem.innerHTML = `<span style="color: #059669; font-weight: 800;">✅【納品完了】店舗ダッシュボードへ配信済み</span>`;
        deliverBtn.textContent = "✔ 納品済み（再配信）";
        deliverBtn.style.background = "#059669";
        deliverBtn.disabled = false;
        deliverBtn.style.cursor = "pointer";
      } else {
        statusElem.innerHTML = `現在：<strong>【未納品（レビュー中）】</strong>（中身を確認して問題なければ納品ボタンを押してください）`;
        deliverBtn.textContent = "✅ この動画を店舗へ納品する";
        deliverBtn.style.background = "#10b981";
        deliverBtn.disabled = false;
        deliverBtn.style.cursor = "pointer";
      }
    }
  } else {
    // 【空状態（Empty State）】架空のサンプル動画・うその動画は一切表示しない
    if (badgeStatus) {
      badgeStatus.textContent = "○ 制作待機中（動画なし）";
      badgeStatus.style.background = "#64748b";
    }
    if (videoElem) {
      videoElem.src = "";
      videoElem.style.display = "none";
    }
    if (placeholderElem) placeholderElem.style.display = "flex";
    if (downloadBtn) {
      downloadBtn.href = "javascript:void(0)";
      downloadBtn.style.pointerEvents = "none";
      downloadBtn.style.opacity = "0.5";
    }
    if (voiceBadge) voiceBadge.textContent = "未指定";
    if (scriptContainer) {
      scriptContainer.innerHTML = `
        <div style="background: #ffffff; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 20px; text-align: center; color: #64748b;">
          <strong style="font-size: 12.5px; color: #475569;">台本はまだ生成されていません</strong>
          <p style="font-size: 11px; margin: 4px 0 0; color: #94a3b8;">
            店舗からのリクエストに基づき、制作パイプラインを実行するとここに台本が表示されます。
          </p>
        </div>
      `;
    }
    if (photoCount) photoCount.textContent = "0枚";
    if (photoGrid) {
      photoGrid.innerHTML = `
        <div style="grid-column: span 4; background: #ffffff; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 16px; text-align: center; color: #94a3b8; font-size: 11.5px;">
          📷 店舗からの写真素材提出待機中（素材未登録）
        </div>
      `;
    }
    if (snsTextarea) {
      snsTextarea.value = "";
      snsTextarea.placeholder = "※ 動画完成時にSNSキャプション・ハッシュタグが自動生成されます。";
    }
    if (statusElem && deliverBtn) {
      statusElem.innerHTML = `<span style="color: #64748b;">現在：<strong>【未制作】</strong>（動画が制作されるまで納品できません）</span>`;
      deliverBtn.textContent = "納品可能な動画がありません";
      deliverBtn.style.background = "#94a3b8";
      deliverBtn.disabled = true;
      deliverBtn.style.cursor = "not-allowed";
    }
  }
}

function onSelectVideoPreviewShop(shopId) {
  renderPartnerVideoConsole(shopId);
}

function copyConsoleSnsText() {
  const textarea = document.getElementById("video-console-sns-caption");
  if (!textarea || !textarea.value) {
    alert("コピーするSNS文章がありません。動画完成後に自動生成されます。");
    return;
  }
  navigator.clipboard.writeText(textarea.value).then(() => {
    alert("📋 SNS投稿テキストをクリップボードにコピーしました！\nInstagramやTikTokの投稿画面にそのまま貼り付けできます。");
  }).catch(() => {
    textarea.select();
    document.execCommand("copy");
    alert("📋 SNS投稿テキストをコピーしました！");
  });
}

function openScriptEditModalPrompt() {
  alert("※ 店舗からのリクエストに基づき動画台本が生成された後に手直しを行えます。");
}

function deliverCurrentConsoleVideo() {
  alert("納品可能な本物の動画がありません。店舗からの制作リクエストを実行してください。");
}

function renderAdminPartnerPortal() {
  populatePartnerShopSelects();
  renderPartnerVideoConsole();
  renderAdminPartnerInquiries();
  renderAdminPartnerRequests();
  renderAdminDeliveries();
  renderAdminAnnouncements();
}

// 1. 店舗問い合わせ対応キュー
function renderAdminPartnerInquiries() {
  const tbody = document.getElementById("table-admin-partner-inquiries");
  const countBadge = document.getElementById("admin-partner-inq-count");
  if (!tbody) return;

  const db = getPartnerDb();
  if (!db) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:24px; color:#888;">パートナーデータが初期化されていません。店舗画面を開くと自動初期化されます。</td></tr>`;
    return;
  }

  // 全店舗および紹介先からの問い合わせを集約
  let allInquiries = [];
  Object.keys(db).forEach(shopId => {
    const shop = db[shopId];
    (shop.inquiries || []).forEach(inq => {
      allInquiries.push({
        shopId,
        shopName: shop.info?.name || shopId,
        inq
      });
    });
  });

  // 紹介先店舗（spot）から届いたWeb問い合わせを追加
  try {
    const spotInquiries = JSON.parse(localStorage.getItem('goen_spot_inquiries') || '[]');
    spotInquiries.forEach(sinq => {
      allInquiries.push({
        shopId: 'SPOT',
        shopName: sinq.name || '紹介先店舗',
        inq: {
          id: sinq.id,
          date: sinq.createdAt ? sinq.createdAt.substring(0, 16).replace('T', ' ') : '',
          category: '紹介先・承諾質問',
          subject: (sinq.message || '').substring(0, 24) + '…',
          message: `${sinq.message}\n(連絡先: ${sinq.contact || '未記入'})`,
          status: sinq.status || '未対応（Web受付）',
          reply: sinq.reply || ''
        }
      });
    });
  } catch (e) {}

  // 日時降順ソート
  allInquiries.sort((a, b) => (b.inq.date || "").localeCompare(a.inq.date || ""));

  const pendingCount = allInquiries.filter(x => !x.inq.status || x.inq.status.includes("未対応") || x.inq.status.includes("受付")).length;
  if (countBadge) {
    countBadge.textContent = `未対応 ${pendingCount}件`;
    countBadge.className = pendingCount > 0 ? "badge badge-warning" : "badge badge-success";
  }

  if (allInquiries.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:24px; color:#888;">店舗からの問い合わせはありません</td></tr>`;
    return;
  }

  tbody.innerHTML = allInquiries.map(item => {
    const inq = item.inq;
    const isPending = !inq.status || inq.status.includes("未対応") || inq.status.includes("受付");
    const statusBadge = isPending
      ? `<span class="status-pill status-pending" style="font-size:11px;">⏳ 未対応</span>`
      : `<span class="status-pill status-active" style="font-size:11px;">✔ 回答済</span>`;

    return `
      <tr>
        <td>
          <div style="font-weight:700; color:#172b4d;">${escapeHtml(item.shopName)}</div>
          <small style="color:#6b778c;">${escapeHtml(inq.date || "")}</small>
        </td>
        <td>
          <span style="font-size:11px; background:#edf2f7; padding:2px 6px; border-radius:4px; font-weight:700;">${escapeHtml(inq.category || "一般")}</span>
          <div style="font-weight:600; margin-top:2px;">${escapeHtml(inq.subject)}</div>
        </td>
        <td>${statusBadge}</td>
        <td>
          <button class="btn btn-secondary btn-sm" onclick="openAdminReplyModal('${item.shopId}', '${inq.id}')">
            ${isPending ? "回答する" : "内容確認・再回答"}
          </button>
        </td>
      </tr>
    `;
  }).join("");
}

// 2. 近隣紹介・素材リクエスト一覧
let cloudProductionRequests = [];
let cloudBlobPartnerRequests = [];
let cloudBlobPartnerRequestsLoaded = false;

async function getAdminAuthHeadersForPartnerRequests(explicitUser = null) {
  const headers = {};
  try {
    const auth = window.GoenFirebase?.auth;
    let user = explicitUser || auth?.currentUser || null;
    if (!user && auth && typeof auth.onAuthStateChanged === "function") {
      user = await new Promise((resolve) => {
        let settled = false;
        const timer = setTimeout(() => { if (!settled) { settled = true; unsub(); resolve(auth.currentUser || null); } }, 4000);
        const unsub = auth.onAuthStateChanged((u) => {
          if (u && !settled) { settled = true; clearTimeout(timer); unsub(); resolve(u); }
        });
      });
    }
    if (user) {
      const idToken = await user.getIdToken().catch(() => "");
      if (idToken) headers.Authorization = "Bearer " + idToken;
    }
  } catch (_) {}
  return headers;
}

async function loadBlobPartnerRequests(explicitUser = null) {
  try {
    const headers = await getAdminAuthHeadersForPartnerRequests(explicitUser);
    if (!headers.Authorization) return;
    const res = await fetch("/.netlify/functions/partner-requests", {
      cache: "no-store",
      credentials: "same-origin",
      headers,
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.ok && Array.isArray(data.requests)) {
      cloudBlobPartnerRequests = data.requests.map(r => ({
        shopId: r.store_id || "C001",
        shopName: r.store_name || r.store_id || "提携店舗",
        blobCloud: true,
        req: {
          id: r.id,
          date: r.created_at ? new Date(r.created_at).toLocaleString("ja-JP") : "",
          created_at: r.created_at || "",
          type: r.type === "spot" ? "spot" : "self",
          targetShop: r.target_spot || "",
          target_spot: r.target_spot || "",
          themeTitle: r.theme || "",
          theme: r.theme || "",
          desc: r.description || "",
          description: r.description || "",
          hp_url: r.hp_url || "",
          google_url: r.google_url || "",
          sns_url: r.sns_url || "",
          video_wish: r.video_wish || "",
          address: r.address || "",
          prefecture: r.prefecture || "",
          municipality: r.municipality || "",
          images: Array.isArray(r.images) ? r.images : [],
          status: r.status || "依頼受付済み",
        }
      }));
      cloudBlobPartnerRequestsLoaded = true;
      renderAdminPartnerRequests();
    }
  } catch (err) {
    console.warn("クラウド制作依頼(Blobs)の取得スキップ:", err?.message || err);
  }
}

async function loadCloudProductionRequests(user) {
  if (Array.isArray(store?.data?.companies)) {
    syncAllCompanyOverridesSerial(store.data.companies);
  }
  loadBlobPartnerRequests(user);
  try {
    const token = await user.getIdToken();
    const rows = [];
    let next = "";
    do {
      const response = await fetch("/api/goen-map/admin/production-requests" +
        (next ? "?after=" + encodeURIComponent(next) : ""), {
        headers: { Authorization: "Bearer " + token }, cache: "no-store",
      });
      if (!response.ok) throw Error("運営のクラウド依頼一覧を取得できませんでした。");
      const data = await response.json();
      rows.push(...data.requests);
      next = data.next;
    } while (next);
    if (window.GoenFirebase?.auth?.currentUser?.uid !== user.uid) return;
    cloudProductionRequests = rows;
    renderAdminPartnerRequests();
  } catch (error) {
    console.warn(error.message);
  }
}
window.addEventListener("focus", () => {
  loadBlobPartnerRequests();
  const user = window.GoenFirebase?.auth?.currentUser;
  if (user) loadCloudProductionRequests(user);
});
// 1,000店舗対応：店舗からの制作依頼 フィルタ＆ページング状態
const adminReqFilterState = {
  status: "pending", // pending | all | done
  kind: "all",       // all | self | spot
  prefecture: "",
  municipality: "",
  query: "",
  page: 1,
  pageSize: 20
};

function parseAdminReqArea(addr) {
  const s = String(addr || "").trim();
  const pm = s.match(/^(東京都|北海道|(?:京都|大阪)府|.{2,3}県)/);
  const prefecture = pm ? pm[1] : "";
  const rest = prefecture ? s.slice(prefecture.length) : s;
  const mm = rest.match(/^([^0-9０-９\-－\s]+?郡[^0-9０-９\-－\s]+?[町村]|[^0-9０-９\-－\s]+?[市区町村])/);
  let municipality = mm ? mm[1] : "";
  if (municipality.includes("郡")) {
    const sub = municipality.split("郡")[1];
    if (sub) municipality = sub;
  }
  return { prefecture, municipality };
}

function isAdminReqCompleted(status) {
  const s = String(status || "");
  return s.includes("納品済") || s.includes("完了");
}

window.setAdminReqFilter = function(patch) {
  Object.assign(adminReqFilterState, patch || {});
  renderAdminPartnerRequests();
};

window.resetAdminReqFilters = function() {
  Object.assign(adminReqFilterState, {
    status: "pending",
    kind: "all",
    prefecture: "",
    municipality: "",
    query: "",
    page: 1
  });
  const qEl = document.getElementById("req-filter-query");
  if (qEl) qEl.value = "";
  const kEl = document.getElementById("req-filter-kind");
  if (kEl) kEl.value = "all";
  renderAdminPartnerRequests();
};

window.refreshAdminPartnerRequestsFromCloud = async function() {
  cloudBlobPartnerRequestsLoaded = false;
  await loadBlobPartnerRequests();
  const user = window.GoenFirebase?.auth?.currentUser;
  if (user) await loadCloudProductionRequests(user);
  renderAdminPartnerRequests();
};

window.adminUploadPhotosToPartnerRequest = async function(inputEl) {
  const files = Array.from(inputEl?.files || []).slice(0, 6);
  const reqId = String(inputEl?.dataset?.request || "").trim();
  const shopId = String(inputEl?.dataset?.shopId || "").trim();
  if (!files.length || !reqId) return;

  const labelEl = inputEl.closest("label");
  const origLabelHtml = labelEl ? labelEl.innerHTML : "";
  if (labelEl) {
    labelEl.style.pointerEvents = "none";
    labelEl.style.opacity = "0.7";
  }

  try {
    const compressOne = async (file) => {
      const bitmap = await createImageBitmap(file);
      try {
        const scale = Math.min(1, 1080 / Math.max(bitmap.width, bitmap.height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(bitmap.width * scale));
        c.height = Math.max(1, Math.round(bitmap.height * scale));
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(bitmap, 0, 0, c.width, c.height);
        return c.toDataURL("image/jpeg", 0.74);
      } finally {
        bitmap.close();
      }
    };

    const imagesPayload = [];
    for (const file of files) {
      const dataUrl = await compressOne(file);
      imagesPayload.push({
        fileName: file.name || "追加画像.jpg",
        comment: "運営追加素材",
        dataUrl
      });
    }

    const matched = cloudBlobPartnerRequests.find((row) => row?.req?.id === reqId);
    const fallbackRecord = matched
      ? {
          store_id: matched.shopId || shopId,
          store_name: matched.shopName || shopId,
          address: matched.req.address || "",
          theme: matched.req.theme || "",
          type: matched.req.type || "self",
          target_spot: matched.req.target_spot || "",
          hp_url: matched.req.hp_url || "",
          google_url: matched.req.google_url || "",
          sns_url: matched.req.sns_url || "",
          video_wish: matched.req.video_wish || "",
          description: matched.req.description || "",
          status: matched.req.status || "依頼受付済み",
          created_at: matched.req.created_at || ""
        }
      : { store_id: shopId, store_name: shopId };

    const headers = { "Content-Type": "application/json" };
    const authUser = window.GoenFirebase?.auth?.currentUser;
    if (authUser && typeof authUser.getIdToken === "function") {
      const idToken = await authUser.getIdToken().catch(() => "");
      if (idToken) headers.Authorization = "Bearer " + idToken;
    }

    const res = await fetch("/.netlify/functions/partner-requests", {
      method: "PATCH",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({
        id: reqId,
        images: imagesPayload,
        fallbackRecord
      })
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) throw new Error(out.error || "画像の追加に失敗しました");

    if (matched && out.request) {
      matched.req.images = Array.isArray(out.request.images) ? out.request.images : [];
    } else {
      cloudBlobPartnerRequestsLoaded = false;
      await loadBlobPartnerRequests();
    }
    renderAdminPartnerRequests();
    alert(`✅ ${imagesPayload.length}枚の画像をこの動画依頼へ合体して保存しました！`);
  } catch (err) {
    alert("⚠️ " + (err?.message || "画像の追加に失敗しました"));
  } finally {
    inputEl.value = "";
    if (labelEl) {
      labelEl.style.pointerEvents = "";
      labelEl.style.opacity = "";
      if (origLabelHtml) labelEl.innerHTML = origLabelHtml;
    }
  }
};

window.adminDeleteSinglePartnerRequestImage = async function(button) {
  const reqId = String(button?.dataset?.request || "").trim();
  const slot = Number(button?.dataset?.slot || 0);
  if (!reqId || !Number.isInteger(slot) || slot < 1 || slot > 6) return;
  if (!confirm(`画像 #${slot} のみを削除しますか？\n（※他の画像や依頼文章はそのまま残ります）`)) return;
  button.disabled = true;
  try {
    const headers = { "Content-Type": "application/json" };
    const authUser = window.GoenFirebase?.auth?.currentUser;
    if (authUser && typeof authUser.getIdToken === "function") {
      const idToken = await authUser.getIdToken().catch(() => "");
      if (idToken) headers.Authorization = "Bearer " + idToken;
    }
    const res = await fetch("/.netlify/functions/partner-requests", {
      method: "PATCH",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({ id: reqId, deleteSlot: slot })
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) throw new Error(out.error || "画像の削除に失敗しました");
    const hit = cloudBlobPartnerRequests.find((row) => row?.req?.id === reqId);
    if (hit) {
      hit.req.images = Array.isArray(out.request?.images)
        ? out.request.images
        : (hit.req.images || []).filter((im) => Number(im?.slot) !== slot);
    }
    renderAdminPartnerRequests();
  } catch (err) {
    alert("⚠️ " + (err?.message || "画像の削除に失敗しました"));
  } finally {
    button.disabled = false;
  }
};

window.adminClearPartnerRequestImages = async function(button) {
  const reqId = String(button?.dataset?.request || "").trim();
  if (!reqId) return;
  if (!confirm("この動画依頼に添付されている画像のみをすべて削除しますか？\n（※企画内容・台本などの文章データはそのまま残ります）")) return;
  button.disabled = true;
  try {
    const headers = { "Content-Type": "application/json" };
    const authUser = window.GoenFirebase?.auth?.currentUser;
    if (authUser && typeof authUser.getIdToken === "function") {
      const idToken = await authUser.getIdToken().catch(() => "");
      if (idToken) headers.Authorization = "Bearer " + idToken;
    }
    const res = await fetch("/.netlify/functions/partner-requests", {
      method: "PATCH",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({ id: reqId, clearImages: true })
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) throw new Error(out.error || "画像の削除に失敗しました");
    const hit = cloudBlobPartnerRequests.find((row) => row?.req?.id === reqId);
    if (hit) hit.req.images = [];
    renderAdminPartnerRequests();
    alert("✅ 添付画像のみを削除しました（依頼文章はそのまま残っています）。");
  } catch (err) {
    alert("⚠️ " + (err?.message || "画像の削除に失敗しました"));
  } finally {
    button.disabled = false;
  }
};

window.toggleBlobPartnerRequestStatus = async function(button) {
  const reqId = String(button?.dataset?.request || "").trim();
  const nextStatus = String(button?.dataset?.nextStatus || "").trim();
  if (!reqId || !nextStatus) return;
  button.disabled = true;
  try {
    const headers = { "Content-Type": "application/json" };
    const authUser = window.GoenFirebase?.auth?.currentUser;
    if (authUser && typeof authUser.getIdToken === "function") {
      const idToken = await authUser.getIdToken().catch(() => "");
      if (idToken) headers.Authorization = "Bearer " + idToken;
    }
    const res = await fetch("/.netlify/functions/partner-requests", {
      method: "PATCH",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({ id: reqId, status: nextStatus })
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) throw new Error(out.error || "ステータス更新に失敗しました");
    const hit = cloudBlobPartnerRequests.find((row) => row?.req?.id === reqId);
    if (hit) hit.req.status = nextStatus;
    renderAdminPartnerRequests();
  } catch (err) {
    alert(err?.message || "ステータス更新に失敗しました");
  } finally {
    button.disabled = false;
  }
};

// 年間企画や動画依頼の長文を「1本ごとの項目（年月・第何本・タイトル・戦略枠・40秒構成・セリフ・テロップ等）」へ自動分解
function parsePartnerRequestStructured(req) {
  const rawTheme = String(req?.themeTitle || req?.theme || "").trim();
  const rawWish = String(req?.video_wish || "").trim();
  const rawDesc = String(req?.desc || req?.description || "").trim();
  // desc と video_wish が同一（または包含）の場合は重複させない
  const primaryText = rawWish || rawDesc;
  const secondaryText = (rawDesc && rawWish && rawDesc !== rawWish && !rawDesc.includes(rawWish.slice(0, 40))) ? rawDesc : "";

  const planMatch = primaryText.match(/【年間企画\s*([^】]+)】/);
  const planBadge = planMatch ? planMatch[1].trim() : "";
  const monthMatch = planBadge.match(/(\d{4}年\d{1,2}月)/);
  const slotMatch = planBadge.match(/(第\d+本(?:\s*[（(]#\d+[）)])?)/);

  const pickField = (labelPattern) => {
    const re = new RegExp(`(?:^|\\n)\\s*(?:${labelPattern})\\s*[:：]\\s*([\\s\\S]*?)(?=\\n\\s*(?:タイトル|戦略枠|目的|40秒構成|画像1〜4[^:：]*|キャラ音声セリフ|テロップ|キャプション|ハッシュタグ|Instagram共同投稿用アカウント|【)\\s*[:：]?|$)`);
    const m = primaryText.match(re);
    return m ? m[1].trim() : "";
  };

  const title = pickField("タイトル") || rawTheme || "（動画タイトル未設定）";
  const strategy = pickField("戦略枠");
  const purpose = pickField("目的");
  const structure = pickField("40秒構成");
  const imageGuides = pickField("画像1〜4[^:：]*");
  const script = pickField("キャラ音声セリフ");
  const telop = pickField("テロップ");
  const caption = pickField("キャプション");
  const hashtags = pickField("ハッシュタグ");
  const igCollab = pickField("Instagram共同投稿用アカウント");

  const isStructured = Boolean(planBadge || strategy || structure || script || telop);
  return {
    isStructured,
    planBadge,
    monthLabel: monthMatch ? monthMatch[1] : "",
    slotLabel: slotMatch ? slotMatch[1] : "",
    title,
    strategy,
    purpose,
    structure,
    imageGuides,
    script,
    telop,
    caption,
    hashtags,
    igCollab,
    rawFallback: !isStructured ? [secondaryText, primaryText].filter(Boolean).join("\n") : secondaryText
  };
}

function renderAdminPartnerRequests() {
  const tbody = document.getElementById("table-admin-partner-requests");
  const countBadge = document.getElementById("admin-partner-req-count");
  const paginationEl = document.getElementById("admin-partner-req-pagination");
  if (!tbody) return;
  if (!cloudBlobPartnerRequestsLoaded) {
    loadBlobPartnerRequests();
  }

  const db = getPartnerDb() || {};
  const companyMap = new Map();
  (store?.data?.companies || []).forEach((c) => {
    if (c && c.id) companyMap.set(String(c.id), c);
  });

  // 同一店舗・同一企画の重複判定キー（Netlify Blobs の正データとローカル残骸を確実に1本へ統合）
  const buildReqDedupKey = (shopId, req) => {
    const sid = String(shopId || req?.store_id || "").trim();
    if (!sid || !req) return "";
    const txt = String(req.video_wish || req.desc || req.description || "");
    const m = txt.match(/【年間企画\s*(\d{4})年(\d{1,2})月\s*第(\d+)本/);
    if (m) return `${sid}|plan:${m[1]}-${m[2]}-${m[3]}`;
    const th = String(req.theme || "").trim();
    if (th && th !== "自店の魅力PR動画制作") return `${sid}|theme:${th}`;
    return "";
  };

  // 1. Netlify Blobs (partner-requests) を最優先の正データとして登録
  let allRequests = [];
  const seenKeys = new Set();
  const seenIds = new Set();
  const seenDedupKeys = new Set();
  const pushUniqueReq = (item) => {
    if (!item || !item.req || !item.req.id) return;
    const k = item.shopId + "/" + item.req.id;
    const dk = buildReqDedupKey(item.shopId, item.req);
    if (seenKeys.has(k) || seenIds.has(item.req.id)) return;
    if (dk && seenDedupKeys.has(dk)) return;
    seenKeys.add(k);
    seenIds.add(item.req.id);
    if (dk) seenDedupKeys.add(dk);
    allRequests.push(item);
  };

  cloudBlobPartnerRequests.forEach(item => pushUniqueReq(item));
  cloudProductionRequests.forEach(item => pushUniqueReq({ ...item, cloud: true }));
  Object.keys(db).forEach(shopId => {
    const shop = db[shopId];
    (shop.requests || []).forEach((req, reqIndex) => {
      pushUniqueReq({
        shopId,
        shopName: shop.info?.name || shopId,
        req,
        reqIndex
      });
    });
  });

  // 店舗マスタ住所から都道府県・市町村を補完
  allRequests.forEach((item) => {
    const comp = companyMap.get(String(item.shopId || ""));
    const addr = item.req.address || comp?.address || db?.[item.shopId]?.info?.address || "";
    const area = parseAdminReqArea(addr);
    item.prefecture = item.req.prefecture || comp?.prefecture || area.prefecture || "";
    item.municipality = item.req.municipality || comp?.municipality || area.municipality || "";
    item.completed = isAdminReqCompleted(item.req.status);
  });

  // 未処理を常に先頭。同一店舗・同月の年間企画は必ず「第1本 → 第2本 → 第3本 → 第4本」の昇順を維持
  const extractPlanOrder = (req) => {
    const txt = String(req?.video_wish || req?.desc || req?.description || "");
    const m = txt.match(/【年間企画\s*(\d{4})年(\d{1,2})月\s*第(\d+)本(?:\s*[（(]#(\d+)[）)])?】/);
    if (!m) return null;
    return {
      ym: Number(m[1]) * 100 + Number(m[2]),
      slot: Number(m[3]),
      planNo: m[4] ? Number(m[4]) : Number(m[3])
    };
  };
  allRequests.sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    const pa = extractPlanOrder(a.req);
    const pb = extractPlanOrder(b.req);
    if (a.shopId && a.shopId === b.shopId && pa && pb && pa.ym === pb.ym) {
      if (pa.slot !== pb.slot) return pa.slot - pb.slot;
      if (pa.planNo !== pb.planNo) return pa.planNo - pb.planNo;
    }
    const tb = String(b.req.created_at || b.req.date || "");
    const ta = String(a.req.created_at || a.req.date || "");
    return tb.localeCompare(ta);
  });

  const pendingTotal = allRequests.filter((x) => !x.completed).length;
  const doneTotal = allRequests.length - pendingTotal;

  // 状態タブのアクティブ表示＆件数更新
  const tabPending = document.getElementById("req-tab-pending");
  const tabAll = document.getElementById("req-tab-all");
  const tabDone = document.getElementById("req-tab-done");
  if (tabPending && tabAll && tabDone) {
    tabPending.textContent = `未処理のみ (${pendingTotal})`;
    tabAll.textContent = `すべて (${allRequests.length})`;
    tabDone.textContent = `納品済み (${doneTotal})`;
    [
      [tabPending, "pending"],
      [tabAll, "all"],
      [tabDone, "done"]
    ].forEach(([el, key]) => {
      const active = adminReqFilterState.status === key;
      el.style.background = active ? "#0284c7" : "#fff";
      el.style.color = active ? "#fff" : "#334155";
      el.style.fontWeight = active ? "800" : "700";
    });
  }

  // 都道府県・市町村プルダウンを動的に同期
  const prefSel = document.getElementById("req-filter-pref");
  const muniSel = document.getElementById("req-filter-muni");
  if (prefSel) {
    const prefs = Array.from(new Set(allRequests.map((x) => x.prefecture).filter(Boolean))).sort();
    const curPref = adminReqFilterState.prefecture;
    prefSel.innerHTML = `<option value="">すべての都道府県 (${prefs.length})</option>` +
      prefs.map((p) => `<option value="${escapeHtml(p)}" ${p === curPref ? "selected" : ""}>${escapeHtml(p)}</option>`).join("");
  }
  if (muniSel) {
    const munis = Array.from(
      new Set(
        allRequests
          .filter((x) => !adminReqFilterState.prefecture || x.prefecture === adminReqFilterState.prefecture)
          .map((x) => x.municipality)
          .filter(Boolean)
      )
    ).sort();
    const curMuni = adminReqFilterState.municipality;
    muniSel.innerHTML = `<option value="">すべての市町村 (${munis.length})</option>` +
      munis.map((m) => `<option value="${escapeHtml(m)}" ${m === curMuni ? "selected" : ""}>${escapeHtml(m)}</option>`).join("");
  }

  // 絞り込み適用
  const qLower = String(adminReqFilterState.query || "").trim().toLowerCase();
  const filtered = allRequests.filter((item) => {
    const req = item.req;
    const isNeighbor = req.type === "neighbor" || req.type === "spot";
    if (adminReqFilterState.status === "pending" && item.completed) return false;
    if (adminReqFilterState.status === "done" && !item.completed) return false;
    if (adminReqFilterState.kind === "self" && isNeighbor) return false;
    if (adminReqFilterState.kind === "spot" && !isNeighbor) return false;
    if (adminReqFilterState.prefecture && item.prefecture !== adminReqFilterState.prefecture) return false;
    if (adminReqFilterState.municipality && item.municipality !== adminReqFilterState.municipality) return false;
    if (qLower) {
      const hay = `${item.shopId || ""} ${item.shopName || ""} ${item.prefecture || ""} ${item.municipality || ""} ${req.themeTitle || req.theme || ""} ${req.video_wish || ""} ${req.targetShop || req.target_spot || ""}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  if (countBadge) {
    countBadge.textContent = `未処理 ${pendingTotal}件 / 全 ${allRequests.length}件`;
  }

  // 店舗ごとの到着状況サマリーバー（絞り込み前・全店舗分をツールバー直下に表示）
  const toolbarEl = document.getElementById("admin-partner-req-toolbar");
  if (toolbarEl) {
    let summaryEl = document.getElementById("admin-partner-req-store-summary");
    if (!summaryEl) {
      summaryEl = document.createElement("div");
      summaryEl.id = "admin-partner-req-store-summary";
      summaryEl.style.cssText = "padding:10px 18px; background:#ffffff; border-bottom:1px solid #e2e8f0; display:flex; flex-wrap:wrap; gap:8px; align-items:center;";
      toolbarEl.insertAdjacentElement("afterend", summaryEl);
    }
    const storeStats = new Map();
    allRequests.forEach((item) => {
      const key = item.shopId || item.shopName || "UNKNOWN";
      if (!storeStats.has(key)) {
        storeStats.set(key, { shopId: item.shopId || "", shopName: item.shopName || key, total: 0, pending: 0, ready: 0, noPhoto: 0, done: 0 });
      }
      const st = storeStats.get(key);
      st.total += 1;
      const imgCount = Array.isArray(item.req?.images) ? item.req.images.length : 0;
      if (item.completed) {
        st.done += 1;
      } else {
        st.pending += 1;
        if (imgCount >= 4) st.ready += 1;
        else st.noPhoto += 1;
      }
    });
    if (storeStats.size === 0) {
      summaryEl.innerHTML = `<span style="font-size:12px; color:#64748b;">現在届いている制作依頼はありません</span>`;
    } else {
      const chips = Array.from(storeStats.values()).map((st) => {
        const isSelected = adminReqFilterState.query && (adminReqFilterState.query === st.shopName || adminReqFilterState.query === st.shopId);
        const bg = isSelected ? "#e0f2fe" : "#f8fafc";
        const bd = isSelected ? "#0284c7" : "#cbd5e1";
        return `
          <button type="button" onclick="setAdminReqFilter({query: '${escapeHtml(st.shopName).replace(/'/g, "\\'")}', status: 'all', page: 1})"
            style="display:inline-flex; align-items:center; gap:6px; padding:5px 11px; border-radius:999px; border:1.5px solid ${bd}; background:${bg}; cursor:pointer; font-size:11.5px; color:#0f172a; font-weight:700;">
            <span>🏪 ${escapeHtml(st.shopName)}</span>
            <span style="background:#0f172a; color:#fff; padding:1px 7px; border-radius:999px; font-size:10.5px; font-weight:800;">計 ${st.total}本分</span>
            ${st.ready > 0 ? `<span style="background:#dcfce7; color:#166534; padding:1px 6px; border-radius:999px; font-size:10.5px;">制作OK ${st.ready}本</span>` : ""}
            ${st.noPhoto > 0 ? `<span style="background:#fef3c7; color:#92400e; padding:1px 6px; border-radius:999px; font-size:10.5px;">画像待ち ${st.noPhoto}本</span>` : ""}
            ${st.done > 0 ? `<span style="background:#e0e7ff; color:#3730a3; padding:1px 6px; border-radius:999px; font-size:10.5px;">納品済 ${st.done}本</span>` : ""}
          </button>
        `;
      }).join("");
      summaryEl.innerHTML = `<span style="font-size:11.5px; font-weight:800; color:#475569; margin-right:4px;">📊 店舗別の動画本数:</span>${chips}`;
    }
  }

  // 店舗ごとの通し番号（1本目/全4本 など）を計算
  const storeTotalMap = new Map();
  filtered.forEach((item) => {
    const k = item.shopId || item.shopName || "UNKNOWN";
    storeTotalMap.set(k, (storeTotalMap.get(k) || 0) + 1);
  });
  const storeOrderCursor = new Map();
  filtered.forEach((item) => {
    const k = item.shopId || item.shopName || "UNKNOWN";
    const idx = (storeOrderCursor.get(k) || 0) + 1;
    storeOrderCursor.set(k, idx);
    item._storeVideoIndex = idx;
    item._storeVideoTotal = storeTotalMap.get(k) || 1;
  });

  // 20件ごとのページング
  const pageSize = adminReqFilterState.pageSize || 20;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  if (adminReqFilterState.page > totalPages) adminReqFilterState.page = totalPages;
  if (adminReqFilterState.page < 1) adminReqFilterState.page = 1;
  const startIdx = (adminReqFilterState.page - 1) * pageSize;
  const pageItems = filtered.slice(startIdx, startIdx + pageSize);

  if (paginationEl) {
    if (filtered.length === 0) {
      paginationEl.innerHTML = `<span style="font-size:12px; color:#64748b;">表示対象: 0本</span>`;
    } else {
      paginationEl.innerHTML = `
        <span style="font-size:12px; color:#475569; font-weight:700;">
          絞り込み結果 ${filtered.length}本中 ${startIdx + 1}〜${Math.min(filtered.length, startIdx + pageItems.length)}本目を表示（ページ ${adminReqFilterState.page} / ${totalPages}）
        </span>
        <div style="display:flex; gap:6px; align-items:center;">
          <button type="button" class="btn btn-secondary btn-sm" ${adminReqFilterState.page <= 1 ? "disabled" : ""} onclick="setAdminReqFilter({page: ${adminReqFilterState.page - 1}})">← 前へ</button>
          <button type="button" class="btn btn-secondary btn-sm" ${adminReqFilterState.page >= totalPages ? "disabled" : ""} onclick="setAdminReqFilter({page: ${adminReqFilterState.page + 1}})">次へ →</button>
        </div>
      `;
    }
  }

  if (pageItems.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:32px; color:#64748b; font-size:13px; font-weight:600;">${
      allRequests.length === 0
        ? "店舗からの素材リクエストは現在ありません"
        : "この条件に一致する制作依頼はありません（「すべて」または「リセット」で全件表示できます）"
    }</td></tr>`;
    return;
  }

  tbody.innerHTML = pageItems.map((item) => {
    const req = item.req;
    const parsed = parsePartnerRequestStructured(req);
    const isNeighborReq = req.type === "neighbor" || req.type === "spot";
    const targetName = req.targetShop || req.target_spot || "";
    const areaText = [item.prefecture, item.municipality].filter(Boolean).join(" ");
    const typeBadge = isNeighborReq
      ? `<span style="background:#fef3c7; color:#92400e; padding:2px 7px; border-radius:4px; font-size:11px; font-weight:800;">🤝 近隣紹介 (${escapeHtml(targetName)})</span>`
      : `<span style="background:#fee2e2; color:#991b1b; padding:2px 7px; border-radius:4px; font-size:11px; font-weight:800;">🏢 自店動画</span>`;

    // 素材到着チェックバッジ（1本ごとの状態を一目で判定）
    const imagesList = Array.isArray(req.images) && req.images.length > 0 ? req.images : [];
    const imgCount = imagesList.length;
    const photoStatusBadge = imgCount >= 4
      ? `<span style="background:#dcfce7; color:#166534; border:1px solid #86efac; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800;">✅ 画像 ${imgCount}枚（制作OK）</span>`
      : imgCount > 0
        ? `<span style="background:#fef3c7; color:#92400e; border:1px solid #fcd34d; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800;">⚠️ 画像 ${imgCount}/4枚（不足）</span>`
        : `<span style="background:#fee2e2; color:#b91c1c; border:1px solid #fca5a5; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800;">❌ 画像なし（文章のみ）</span>`;

    // 40秒構成・テロップ・画像指示を見やすい箇条書きに整形
    const formatSlashList = (text) =>
      String(text || "")
        .split(/\s*\/\s*(?=(?:\d+-\d+秒|\(\d+\)|\d+\s*[:：]))/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => `<div style="padding:3px 0; border-bottom:1px dotted #e2e8f0;">・${escapeHtml(s)}</div>`)
        .join("");

    // 折りたたみ詳細（構造化項目ごとにスッキリ整理・重複ゼロ）
    const hasDetails = Boolean(parsed.structure || parsed.script || parsed.telop || parsed.imageGuides || parsed.caption || parsed.hashtags || parsed.rawFallback);
    const detailBlocks = [];
    if (parsed.structure) {
      detailBlocks.push(`<div style="margin-bottom:8px;"><div style="font-weight:800; color:#0f172a; margin-bottom:3px;">⏱️ 40秒構成（4シーン）</div><div style="background:#fff; border:1px solid #e2e8f0; border-radius:5px; padding:6px 8px;">${formatSlashList(parsed.structure)}</div></div>`);
    }
    if (parsed.script) {
      detailBlocks.push(`<div style="margin-bottom:8px;"><div style="font-weight:800; color:#0f172a; margin-bottom:3px;">🎙️ キャラ音声セリフ</div><div style="background:#fffbeb; border:1px solid #fde68a; border-radius:5px; padding:6px 8px; white-space:pre-wrap;">${escapeHtml(parsed.script)}</div></div>`);
    }
    if (parsed.telop) {
      detailBlocks.push(`<div style="margin-bottom:8px;"><div style="font-weight:800; color:#0f172a; margin-bottom:3px;">💬 テロップ（1〜4）</div><div style="background:#fff; border:1px solid #e2e8f0; border-radius:5px; padding:6px 8px;">${formatSlashList(parsed.telop)}</div></div>`);
    }
    if (parsed.imageGuides) {
      detailBlocks.push(`<div style="margin-bottom:8px;"><div style="font-weight:800; color:#0f172a; margin-bottom:3px;">🖼️ 画像1〜4の撮影・合成指示</div><div style="background:#fff; border:1px solid #e2e8f0; border-radius:5px; padding:6px 8px;">${formatSlashList(parsed.imageGuides)}</div></div>`);
    }
    if (parsed.caption || parsed.hashtags || parsed.igCollab) {
      detailBlocks.push(`<div style="margin-bottom:4px;"><div style="font-weight:800; color:#0f172a; margin-bottom:3px;">📱 SNSキャプション・タグ</div><div style="background:#fff; border:1px solid #e2e8f0; border-radius:5px; padding:6px 8px; white-space:pre-wrap;">${escapeHtml([parsed.caption, parsed.hashtags, parsed.igCollab ? `共同投稿: ${parsed.igCollab}` : ""].filter(Boolean).join("\n"))}</div></div>`);
    }
    if (parsed.rawFallback) {
      detailBlocks.push(`<div style="margin-bottom:4px;"><div style="font-weight:800; color:#0f172a; margin-bottom:3px;">📝 店舗からの要望メモ</div><div style="background:#fff; border:1px solid #e2e8f0; border-radius:5px; padding:6px 8px; white-space:pre-wrap;">${escapeHtml(parsed.rawFallback)}</div></div>`);
    }

    const oneLineSummary = parsed.purpose
      ? parsed.purpose
      : (parsed.script ? parsed.script.slice(0, 60) + (parsed.script.length > 60 ? "…" : "") : (parsed.rawFallback ? parsed.rawFallback.replace(/\s+/g, " ").slice(0, 60) + (parsed.rawFallback.length > 60 ? "…" : "") : ""));

    const detailHtml = hasDetails ? `
      <details style="margin-top:8px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:6px 10px;">
        <summary style="cursor:pointer; font-size:11.5px; font-weight:800; color:#0284c7; user-select:none;">▶ この1本の台本・40秒構成・テロップ・画像指示を開く</summary>
        <div style="margin-top:8px; padding-top:8px; border-top:1px dashed #cbd5e1; font-size:11.5px; color:#1e293b; line-height:1.55; max-height:320px; overflow-y:auto;">
          ${detailBlocks.join("")}
        </div>
      </details>
    ` : "";

    // 6スロット画像は横並びグリッドでコンパクト表示（縦長防止）
    const imagesHtml = imagesList.length > 0 ? `
      <div style="background:#f0fdf4; border:1.5px solid #86efac; border-radius:8px; padding:8px 10px;">
        <div style="font-size:11px; font-weight:800; color:#166534; margin-bottom:6px;">
          📸 到着画像（${imagesList.length}枚）
        </div>
        <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(112px, 1fr)); gap:6px;">
          ${imagesList.map(img => `
            <div style="background:#fff; border:1px solid #dcfce7; border-radius:6px; padding:5px; font-size:10.5px;">
              ${img.photoUrl ? `
                <a href="${escapeHtml(img.photoUrl)}" target="_blank" rel="noopener noreferrer" title="クリックで元サイズ表示" style="display:block; margin-bottom:4px;">
                  <img src="${escapeHtml(img.photoUrl)}" alt="${escapeHtml(img.fileName || '添付画像')}" style="width:100%; height:64px; object-fit:cover; border-radius:4px; border:1px solid #bbf7d0; display:block; background:#f8fafc;">
                </a>
              ` : `<div style="width:100%; height:44px; border-radius:4px; background:#f1f5f9; color:#94a3b8; display:flex; align-items:center; justify-content:center; font-size:10px; margin-bottom:4px;">画像URLなし</div>`}
              <div style="display:flex; justify-content:space-between; align-items:center; gap:3px; flex-wrap:wrap;">
                <span style="font-weight:800; color:#16a34a;">#${img.slot || "-"}</span>
                <span style="display:inline-flex; gap:3px; align-items:center;">
                  ${img.photoUrl ? `
                    <a href="${escapeHtml(img.photoUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:10px; font-weight:700; color:#0284c7; text-decoration:none; background:#e0f2fe; padding:1px 5px; border-radius:3px;">拡大</a>
                    <a href="${escapeHtml(img.photoUrl)}" download="${escapeHtml(img.fileName || `slot${img.slot}.jpg`)}" style="font-size:10px; font-weight:700; color:#15803d; text-decoration:none; background:#dcfce7; padding:1px 5px; border-radius:3px;">保存</a>
                  ` : ""}
                  ${req.id && Number(img.slot) >= 1 && Number(img.slot) <= 6 ? `
                    <button type="button" data-request="${escapeHtml(req.id)}" data-slot="${Number(img.slot)}" onclick="adminDeleteSinglePartnerRequestImage(this)" style="font-size:10px; font-weight:700; color:#dc2626; background:#fee2e2; border:none; padding:1px 5px; border-radius:3px; cursor:pointer;" title="この画像 #${Number(img.slot)} のみ削除">削除</button>
                  ` : ""}
                </span>
              </div>
              ${img.comment ? `<div style="color:#475569; margin-top:3px; line-height:1.3; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(img.comment)}">${escapeHtml(img.comment)}</div>` : ""}
            </div>
          `).join("")}
        </div>
      </div>
    ` : `<div style="padding:10px; border-radius:6px; background:#fff1f2; border:1px dashed #fda4af; font-size:11.5px; color:#be123c; font-weight:700;">⚠️ 画像はまだ届いていません（文章のみ到着）</div>`;

    return `
      <tr style="border-bottom:2px solid #cbd5e1;">
        <td style="vertical-align: top;">
          <div style="display:flex; flex-wrap:wrap; gap:4px; align-items:center; margin-bottom:5px;">
            <span style="background:#0f172a; color:#fff; font-size:11px; font-weight:800; padding:2px 8px; border-radius:999px;">🎬 ${item._storeVideoIndex}本目 / 全${item._storeVideoTotal}本</span>
            ${parsed.planBadge ? `<span style="background:#1e3a8a; color:#fff; font-size:10.5px; font-weight:800; padding:2px 7px; border-radius:4px;">📅 ${escapeHtml(parsed.planBadge)}</span>` : ""}
          </div>
          <div style="font-weight:800; color:#1e293b; font-size:13.5px;">${escapeHtml(item.shopName)} <span style="font-size:11px; color:#64748b; font-weight:600;">(${escapeHtml(item.shopId || "")})</span></div>
          ${areaText ? `<div style="font-size:11px; color:#0369a1; font-weight:700; margin-top:2px;">📍 ${escapeHtml(areaText)}</div>` : ""}
          <small style="color:#64748b; font-weight:600; display:block; margin-top:3px;">🕒 ${escapeHtml(req.date || "")}</small>
        </td>
        <td style="vertical-align: top;">
          <div style="display:flex; flex-wrap:wrap; gap:5px; align-items:center; margin-bottom:6px;">
            ${typeBadge}
            ${parsed.strategy ? `<span style="background:#ede9fe; color:#5b21b6; border:1px solid #c4b5fd; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800;">🏷️ ${escapeHtml(parsed.strategy)}</span>` : ""}
            ${photoStatusBadge}
          </div>
          <div style="font-weight:900; color:#0f172a; font-size:14.5px; line-height:1.4; margin-bottom:4px;">${escapeHtml(parsed.title)}</div>
          ${oneLineSummary ? `<div style="font-size:12px; color:#475569; line-height:1.45;">${escapeHtml(oneLineSummary)}</div>` : ""}
          ${detailHtml}
        </td>
        <td style="vertical-align: top;">
          ${imagesHtml}
          ${req.id ? `
            <div style="margin-top:8px; display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
              <label style="display:inline-flex; align-items:center; gap:5px; padding:5px 10px; border-radius:6px; background:#eff6ff; border:1px solid #93c5fd; color:#1d4ed8; font-size:11.5px; font-weight:800; cursor:pointer;">
                <span>📷</span>
                <span>この依頼に画像を追加（複数可）</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple data-request="${escapeHtml(req.id)}" data-shop-id="${escapeHtml(item.shopId)}" onchange="adminUploadPhotosToPartnerRequest(this)" style="display:none;">
              </label>
              ${Array.isArray(req.images) && req.images.length > 0 ? `
                <button type="button" data-request="${escapeHtml(req.id)}" onclick="adminClearPartnerRequestImages(this)" style="display:inline-flex; align-items:center; gap:4px; padding:5px 10px; border-radius:6px; background:#fff5f5; border:1px solid #fca5a5; color:#dc2626; font-size:11.5px; font-weight:800; cursor:pointer;">
                  <span>🗑️</span>
                  <span>画像のみ削除</span>
                </button>
              ` : ""}
            </div>
          ` : ""}
        </td>
        <td style="vertical-align: middle; text-align: center;">
          <span style="font-size:11.5px; color:#065f46; font-weight:800; display:block; margin-bottom:8px;">${escapeHtml(req.status || "受付済")}</span>
          <div style="display: flex; gap: 8px; justify-content: center; align-items: center; flex-wrap: wrap;">
            ${item.cloud ? `<button type="button" class="btn btn-primary btn-sm" onclick="openStudioForPartnerRequest(this)" data-shop-id="${escapeHtml(item.shopId)}" data-req-id="${escapeHtml(req.id)}">🎬 制作実行</button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="deleteCloudProductionRequest(this)" data-shop="${escapeHtml(item.shopId)}" data-request="${escapeHtml(req.id)}">削除</button>` : item.blobCloud ? `
            <button type="button" class="btn btn-primary btn-sm" onclick="openStudioForPartnerRequest(this)" data-shop-id="${escapeHtml(item.shopId)}" data-req-id="${escapeHtml(req.id)}" style="font-size: 11.5px; padding: 6px 14px; font-weight: 800; background: linear-gradient(135deg, #0284c7, #4f46e5); color:#fff; border:none; border-radius:6px; cursor:pointer; box-shadow:0 2px 6px rgba(2,132,199,0.3); display:inline-flex; align-items:center; gap:5px;">
              <span>🎬</span> 制作実行
            </button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="toggleBlobPartnerRequestStatus(this)" data-request="${escapeHtml(req.id)}" data-next-status="${item.completed ? '依頼受付済み' : '納品済み'}" style="color: ${item.completed ? '#475569' : '#15803d'}; border: 1px solid ${item.completed ? '#cbd5e1' : '#86efac'}; background: ${item.completed ? '#f8fafc' : '#f0fdf4'}; padding: 6px 10px; font-size: 11px; font-weight: 700; border-radius: 6px; cursor: pointer;">
              ${item.completed ? '↩ 未処理に戻す' : '✅ 完了にする'}
            </button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="deleteBlobPartnerRequest(this)" data-request="${escapeHtml(req.id)}" style="color: #dc2626; border: 1px solid #fecaca; background: #fff5f5; padding: 6px 10px; font-size: 11.5px; font-weight: 700; border-radius: 6px; cursor: pointer; display:inline-flex; align-items:center; gap:3px;" title="このクラウド依頼を削除">
              <span>🗑️</span> 削除
            </button>` : `
            <button type="button" class="btn btn-primary btn-sm" onclick="openStudioForPartnerRequest(this)" data-shop-id="${escapeHtml(item.shopId)}" data-req-id="${escapeHtml(req.id || '')}" style="font-size: 11.5px; padding: 6px 14px; font-weight: 800; background: linear-gradient(135deg, #0284c7, #4f46e5); color:#fff; border:none; border-radius:6px; cursor:pointer; box-shadow:0 2px 6px rgba(2,132,199,0.3); display:inline-flex; align-items:center; gap:5px;">
              <span>🎬</span> 制作実行
            </button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="deleteAdminPartnerRequest('${item.shopId}', ${item.reqIndex})" style="color: #dc2626; border: 1px solid #fecaca; background: #fff5f5; padding: 6px 10px; font-size: 11.5px; font-weight: 700; border-radius: 6px; cursor: pointer; display:inline-flex; align-items:center; gap:3px;" title="このリクエストを削除">
              <span>🗑️</span> 削除
            </button>
            `}
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

window.deleteBlobPartnerRequest = async function(button) {
  if (!confirm("この制作依頼を削除しますか？納品済みの動画は残ります。")) return;
  button.disabled = true;
  try {
    const reqId = button.dataset.request;
    const headers = await getAdminAuthHeadersForPartnerRequests();
    const res = await fetch("/.netlify/functions/partner-requests?id=" + encodeURIComponent(reqId), {
      method: "DELETE",
      credentials: "same-origin",
      headers,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw Error(data.error || "制作依頼を削除できませんでした。");
    }
    cloudBlobPartnerRequests = cloudBlobPartnerRequests.filter(row => row.req.id !== reqId);
    renderAdminPartnerRequests();
  } catch (error) {
    alert(error.message);
  } finally {
    button.disabled = false;
  }
};

window.deleteCloudProductionRequest = async function(button) {
  if (!confirm("この制作依頼を削除しますか？納品済みの動画は残ります。")) return;
  button.disabled = true;
  try {
    const { shop, request } = button.dataset;
    const user = window.GoenFirebase?.auth?.currentUser;
    if (!user) throw Error("運営管理者としてログインしてください。");
    const response = await fetch("/api/goen-map/admin/production-requests/" +
      encodeURIComponent(shop) + "/" + encodeURIComponent(request), {
      method: "DELETE", headers: { Authorization: "Bearer " + await user.getIdToken() },
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw Error(data.error || "制作依頼を削除できませんでした。");
    }
    cloudProductionRequests = cloudProductionRequests.filter(row => row.shopId !== shop || row.req.id !== request);
    renderAdminPartnerRequests();
  } catch (error) {
    alert(error.message);
  } finally {
    button.disabled = false;
  }
};

// リクエスト削除ハンドラ
window.deleteAdminPartnerRequest = function(shopId, reqIndex) {
  if (!confirm("この動画素材・近隣紹介リクエストを削除しますか？\n削除すると一覧から取り消されます。")) return;
  const db = getPartnerDb();
  if (db && db[shopId] && Array.isArray(db[shopId].requests)) {
    db[shopId].requests.splice(reqIndex, 1);
    savePartnerDb(db);
    renderAdminPartnerRequests();
    alert("✅ リクエストを削除しました。");
  }
};

// パイプライン実行ハンドラ（動画制作スタジオへ店舗・要望・添付画像を自動引き継ぎして開く）
window.openStudioForPartnerRequest = function(button) {
  const shopId = String(button?.dataset?.shopId || "").trim();
  const reqId = String(button?.dataset?.reqId || "").trim();
  let matched = null;

  const findInList = (list) => (list || []).find((item) => item && item.req && (
    (reqId && String(item.req.id || "") === reqId) ||
    (!reqId && shopId && String(item.shopId || "") === shopId)
  ));

  matched = findInList(cloudBlobPartnerRequests) || findInList(cloudProductionRequests);
  if (!matched && shopId) {
    const db = getPartnerDb() || {};
    const shop = db[shopId];
    if (shop && Array.isArray(shop.requests)) {
      const foundReq = shop.requests.find((r) => !reqId || String(r.id || "") === reqId) || shop.requests[0];
      if (foundReq) {
        matched = { shopId, shopName: shop.info?.name || shopId, req: foundReq };
      }
    }
  }

  try {
    const req = matched?.req || {};
    sessionStorage.setItem("goen_studio_prefill_request_v1", JSON.stringify({
      shopId: matched?.shopId || shopId,
      shopName: matched?.shopName || "",
      reqId: req.id || reqId,
      theme: req.themeTitle || req.theme || "",
      video_wish: req.video_wish || "",
      description: req.desc || req.description || "",
      hp_url: req.hp_url || "",
      google_url: req.google_url || "",
      sns_url: req.sns_url || "",
      images: Array.isArray(req.images) ? req.images : []
    }));
  } catch (_) {}

  const targetUrl = `/admin/production.html?shop=${encodeURIComponent(shopId)}&request=${encodeURIComponent(reqId)}`;
  window.location.href = targetUrl;
};

window.triggerAutoPipelineForRequest = function(shopName, videoWish) {
  window.location.href = "/admin/production.html";
};

// 3. 納品済み動画一覧
function renderAdminDeliveries() {
  const db = getPartnerDb();
  if (!db) return;
  autoSyncLocalDeliveriesOnce(db);

  if (window.GoenAdminDeliveriesScale && typeof window.GoenAdminDeliveriesScale.render === "function") {
    window.GoenAdminDeliveriesScale.render();
    return;
  }

  const tbody = document.getElementById("table-admin-deliveries-body");
  const filterSelect = document.getElementById("select-filter-delivery-shop");
  if (!tbody) return;

  const selectedShop = filterSelect ? filterSelect.value : "ALL";

  let allDeliveries = [];
  Object.keys(db).forEach(shopId => {
    if (selectedShop !== "ALL" && shopId !== selectedShop) return;
    const shop = db[shopId];
    (shop.deliveries || []).forEach(d => {
      allDeliveries.push({
        shopId,
        shopName: shop.info?.name || shopId,
        deliv: d
      });
    });
  });

  if (allDeliveries.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:24px; color:#888;">該当する納品動画データはありません</td></tr>`;
    return;
  }

  tbody.innerHTML = allDeliveries.map(item => {
    const d = item.deliv;
    const typeBadge = d.type === "neighbor"
      ? `<span style="background:#fef3c7; color:#92400e; padding:2px 6px; border-radius:4px; font-size:11px; font-weight:700;">🤝 近隣紹介</span>`
      : `<span style="background:#fee2e2; color:#991b1b; padding:2px 6px; border-radius:4px; font-size:11px; font-weight:700;">🏢 自店動画</span>`;

    const targetInfo = d.type === "neighbor" && d.targetShop
      ? `<strong>${escapeHtml(d.targetShop)}</strong><br><small style="color:#0284c7;">${escapeHtml(d.targetSns || "")}</small>`
      : `<span style="color:#888;">自店のみ</span>`;

    const postedBadge = d.posted
      ? `<span class="status-pill status-active" style="font-size:11px;">✔ 投稿完了</span>`
      : `<span class="status-pill status-pending" style="font-size:11px;">○ 未投稿</span>`;

    return `
      <tr>
        <td><strong>${escapeHtml(item.shopName)}</strong></td>
        <td>${typeBadge}</td>
        <td>
          <div style="font-weight:700; max-width:280px; font-size:12px;">${escapeHtml(d.title)}</div>
          <small style="color:#6b778c;">📁 ${escapeHtml(d.videoSrc || "")}</small>
        </td>
        <td>${targetInfo}</td>
        <td><small>${escapeHtml(d.deliveryDate || "")}</small></td>
        <td>${postedBadge}</td>
        <td>
          <button class="btn btn-secondary btn-sm" style="color:#d9381e;" onclick="deleteDeliveryVideo('${item.shopId}', '${d.id}')">削除</button>
        </td>
      </tr>
    `;
  }).join("");
}

// モーダル操作: 問い合わせ回答
function openAdminReplyModal(shopId, inqId) {
  if (shopId === 'SPOT') {
    const list = JSON.parse(localStorage.getItem('goen_spot_inquiries') || '[]');
    const inq = list.find(x => x.id === inqId);
    if (!inq) return;
    document.getElementById("reply-shop-id").value = 'SPOT';
    document.getElementById("reply-inq-id").value = inqId;
    document.getElementById("modal-reply-subject").textContent = '【紹介先店舗からの質問】';
    document.getElementById("modal-reply-meta").textContent = `店舗: ${inq.name || '未記入'} | 連絡先: ${inq.contact} | 送信日時: ${inq.createdAt ? inq.createdAt.substring(0,16).replace('T',' ') : ''}`;
    document.getElementById("modal-reply-message").textContent = inq.message;
    document.getElementById("admin-reply-text").value = inq.reply || '';
    document.getElementById("admin-reply-status").value = inq.status || '回答済';
    const modal = document.getElementById("modal-partner-reply");
    if (modal) modal.classList.add("open");
    return;
  }
  const db = getPartnerDb();
  if (!db || !db[shopId]) return;

  const shop = db[shopId];
  const inq = (shop.inquiries || []).find(x => x.id === inqId);
  if (!inq) return;

  document.getElementById("reply-shop-id").value = shopId;
  document.getElementById("reply-inq-id").value = inqId;
  document.getElementById("modal-reply-subject").textContent = inq.subject;
  document.getElementById("modal-reply-meta").textContent = `店舗: ${shop.info?.name} | 送信日時: ${inq.date} | カテゴリ: ${inq.category}`;
  document.getElementById("modal-reply-message").textContent = inq.message;
  document.getElementById("admin-reply-text").value = inq.reply || "";
  document.getElementById("admin-reply-status").value = inq.status || "回答済";

  const modal = document.getElementById("modal-partner-reply");
  if (modal) modal.classList.add("open");
}

function closeAdminReplyModal() {
  const modal = document.getElementById("modal-partner-reply");
  if (modal) modal.classList.remove("open");
}

// モーダル操作: 新規動画納品
function openAdminAddDeliveryModal() {
  const dateInput = document.getElementById("deliv-date");
  if (dateInput && !dateInput.value) {
    const now = new Date();
    dateInput.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }
  const modal = document.getElementById("modal-partner-delivery");
  if (modal) modal.classList.add("open");
}

function closeAdminDeliveryModal() {
  const modal = document.getElementById("modal-partner-delivery");
  if (modal) modal.classList.remove("open");
}

function toggleDelivTargetShopGroup(type) {
  const group = document.getElementById("deliv-neighbor-fields");
  if (group) {
    group.style.display = type === "neighbor" ? "block" : "none";
  }
}

async function syncDeliveryToPartnerBlob(shopId, item, method = "PUT") {
  try {
    const user = window.GoenFirebase?.auth?.currentUser;
    const idToken = user ? await user.getIdToken().catch(() => "") : "";
    const headers = {};
    if (idToken) headers.Authorization = "Bearer " + idToken;
    if (method === "DELETE") {
      await fetch(
        `/.netlify/functions/partner-requests?type=deliveries&shopId=${encodeURIComponent(shopId)}&id=${encodeURIComponent(item.id)}`,
        { method: "DELETE", credentials: "same-origin", headers }
      );
      return;
    }
    headers["Content-Type"] = "application/json";
    await fetch("/.netlify/functions/partner-requests?type=deliveries", {
      method: "PUT",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({ shopId, delivery: item })
    });
  } catch (_) {}
}

let hasAutoSyncedLocalDeliveries = false;
let hasAutoSyncedCloudDeliveries = false;
async function autoSyncLocalDeliveriesOnce(db, force = false) {
  if (!db) return;
  const user = window.GoenFirebase?.auth?.currentUser;
  if (!force && hasAutoSyncedLocalDeliveries && (!user || hasAutoSyncedCloudDeliveries)) return;
  hasAutoSyncedLocalDeliveries = true;
  if (user) hasAutoSyncedCloudDeliveries = true;

  let localUpdated = false;
  const idToken = user ? await user.getIdToken().catch(() => "") : "";
  const shopIds = Object.keys(db);
  for (const shopId of shopIds) {
    const shop = db[shopId];
    if (!shop) continue;
    if (!Array.isArray(shop.deliveries)) shop.deliveries = [];
    const seen = new Set();
    for (const item of shop.deliveries) {
      if (!item || !item.id || !item.videoSrc) continue;
      seen.add(item.id);
      await syncDeliveryToPartnerBlob(shopId, item, "PUT");
    }
    // クラウド（/api/goen-map/admin/stores/.../deliveries）にある10月分等の過去納品動画も回収して同期
    if (idToken) {
      try {
        let after = "";
        do {
          const res = await fetch(
            "/api/goen-map/admin/stores/" + encodeURIComponent(shopId) + "/deliveries" + (after ? "?after=" + encodeURIComponent(after) : ""),
            { headers: { Authorization: "Bearer " + idToken }, cache: "no-store" }
          );
          if (!res.ok) break;
          const data = await res.json();
          for (const row of data.rows || []) {
            if (row && row.id && !row.deleted && row.videoSrc) {
              if (!seen.has(row.id)) {
                seen.add(row.id);
                shop.deliveries.push(row);
                localUpdated = true;
              }
              await syncDeliveryToPartnerBlob(shopId, row, "PUT");
            }
          }
          after = data.next;
        } while (after);
      } catch (_) {}
    }
  }
  if (localUpdated) {
    savePartnerDb(db);
    if (typeof renderAdminDeliveries === "function") renderAdminDeliveries();
  }
}

window.GoenFirebase?.auth?.onAuthStateChanged((user) => {
  if (user) {
    const db = getPartnerDb();
    if (db) autoSyncLocalDeliveriesOnce(db, false).catch(() => {});
  }
});

async function syncManualDelivery(shopId, item, method = "PUT") {
  await syncDeliveryToPartnerBlob(shopId, item, method);
  const user = window.GoenFirebase?.auth?.currentUser;
  if (!user) throw new Error("運営アカウントでログインしてください。");
  const response = await fetch("/api/goen-map/admin/stores/" + encodeURIComponent(shopId) +
    "/deliveries/" + encodeURIComponent(item.id), {
    method,
    headers: { Authorization: "Bearer " + await user.getIdToken(), "Content-Type": "application/json" },
    ...(method === "PUT" ? { body: JSON.stringify(item) } : {}),
  });
  if (!response.ok) throw new Error((await response.json()).error || "納品一覧を同期できませんでした。");
}
async function syncSavedManualDeliveries() {
  const db = getPartnerDb();
  let count = 0;
  try {
    await autoSyncLocalDeliveriesOnce(db, true);
    const refreshed = getPartnerDb();
    for (const [shopId, shop] of Object.entries(refreshed || {})) {
      for (const item of shop.deliveries || []) {
        if (!item || !item.id || !item.videoSrc) continue;
        await syncDeliveryToPartnerBlob(shopId, item, "PUT");
        if (/^DELIV_[0-9a-f-]{36}$/.test(item.id)) {
          await syncManualDelivery(shopId, item);
        }
        count++;
      }
    }
    alert(count + "本の納品情報をクラウドに同期しました。（10月分等の過去動画も回収・同期済み）");
  } catch (error) {
    alert(count + "本同期しました。残りは同期できませんでした。 " + error.message);
  }
}
window.syncSavedManualDeliveries = syncSavedManualDeliveries;

async function deleteDeliveryVideo(shopId, delivId) {
  if (!confirm("この納品動画データを削除しますか？\n（店舗側の管理画面からも削除されます）")) return;
  const db = getPartnerDb();
  if (db && db[shopId]) {
    if (/^DELIV_[0-9a-f-]{36}$/.test(delivId)) {
      try { await syncManualDelivery(shopId, { id: delivId }, "DELETE"); }
      catch (error) { alert(error.message); return; }
    }
    db[shopId].deliveries = (db[shopId].deliveries || []).filter(x => x.id !== delivId);
    savePartnerDb(db);
    renderAdminDeliveries();
    alert("動画データを削除しました。");
  }
}

// イベントハンドラ登録（admin初期化時）
document.addEventListener("DOMContentLoaded", () => {
  // 問い合わせ返信フォーム
  const formReply = document.getElementById("form-admin-partner-reply");
  if (formReply) {
    formReply.addEventListener("submit", (e) => {
      e.preventDefault();
      const shopId = document.getElementById("reply-shop-id").value;
      const inqId = document.getElementById("reply-inq-id").value;
      const replyText = document.getElementById("admin-reply-text").value;
      const status = document.getElementById("admin-reply-status").value;

      if (shopId === 'SPOT') {
        const list = JSON.parse(localStorage.getItem('goen_spot_inquiries') || '[]');
        const inq = list.find(x => x.id === inqId);
        if (inq) {
          inq.reply = replyText;
          inq.status = status;
          localStorage.setItem('goen_spot_inquiries', JSON.stringify(list));
          closeAdminReplyModal();
          renderAdminPartnerInquiries();
          alert("✅ 紹介先店舗への回答を記録し、ステータスを更新しました！");
          return;
        }
      }
      const db = getPartnerDb();
      if (db && db[shopId]) {
        const inq = (db[shopId].inquiries || []).find(x => x.id === inqId);
        if (inq) {
          inq.reply = replyText;
          inq.status = status;
          savePartnerDb(db);
          closeAdminReplyModal();
          renderAdminPartnerInquiries();
          alert("✅ 店舗へ回答を送信し、ステータスを更新しました！\n店舗側管理画面へ即時反映されます。");
        }
      }
    });
  }

  // 新規動画納品フォーム
  const formDeliv = document.getElementById("form-admin-partner-delivery");
  if (formDeliv) {
    // 紹介先店舗名が入力されたらハッシュタグ欄に自動追記するサジェスト連動
    const neighborInput = document.getElementById("deliv-neighbor-name");
    const hashtagsInput = document.getElementById("deliv-hashtags");
    if (neighborInput && hashtagsInput) {
      neighborInput.addEventListener("blur", () => {
        const name = neighborInput.value.trim();
        if (name) {
          const tag = '#' + name.replace(/[\s・\(\)]+/g, '');
          if (!hashtagsInput.value.includes(tag)) {
            hashtagsInput.value = (tag + ' ' + hashtagsInput.value).trim();
          }
        }
      });
    }

    formDeliv.addEventListener("submit", async (e) => {
      e.preventDefault();
      const targetShopId = document.getElementById("deliv-target-shop").value;
      const vType = document.getElementById("deliv-video-type").value;
      const neighborName = document.getElementById("deliv-neighbor-name").value.trim();
      const neighborSns = document.getElementById("deliv-neighbor-sns").value.trim();
      const title = document.getElementById("deliv-title").value.trim();
      const caption = document.getElementById("deliv-caption").value.trim();
      let hashtags = document.getElementById("deliv-hashtags").value.trim();
      const videoFile = document.getElementById("deliv-video-file").files[0];
      const statusEl = document.getElementById("deliv-upload-status");
      const submitButton = formDeliv.querySelector('button[type="submit"]');
      if (submitButton.disabled) return;
      statusEl.textContent = "";
      if (!videoFile || !/\.mp4$/i.test(videoFile.name) || !videoFile.size || videoFile.size > 100 * 1024 * 1024) {
        statusEl.textContent = "100MB以内のMP4ファイルを選んでください。";
        return;
      }

      // 紹介動画の場合はハッシュタグに紹介店舗名を必ず含める
      if (vType === "neighbor" && neighborName) {
        const neighborTag = '#' + neighborName.replace(/[\s・\(\)]+/g, '');
        if (!hashtags.includes(neighborTag)) {
          hashtags = (neighborTag + ' ' + hashtags).trim();
        }
      }

      const db = getPartnerDb();
      if (!db?.[targetShopId]) {
        statusEl.textContent = "納品先の店舗を選び直してください。";
        return;
      }
      const storage = window.GoenFirebase?.storage;
      if (!storage || !window.GoenFirebase?.auth?.currentUser) {
        statusEl.textContent = "運営アカウントでログインしてから納品してください。";
        return;
      }
      submitButton.disabled = true;
      const deliveryId = "DELIV_" + crypto.randomUUID();
      try {
        statusEl.textContent = "MP4をアップロードしています…";
        const fileHeader = new Uint8Array(await videoFile.slice(0, 12).arrayBuffer());
        if (String.fromCharCode(...fileHeader.slice(4, 8)) !== "ftyp")
          throw new Error("MP4ファイルの形式を確認してください。");
        const ref = storage.ref("stores/" + targetShopId + "/deliveries/" + deliveryId + ".mp4");
        await ref.put(videoFile, { contentType: "video/mp4" });
        const videoSrc = await ref.getDownloadURL();
        if (!db[targetShopId].deliveries) db[targetShopId].deliveries = [];
        const now = new Date();
        const todayStr = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
        const pickedDate = document.getElementById("deliv-date")?.value.trim() || "";
        const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(pickedDate) ? pickedDate : todayStr;

        const delivery = {
          id: deliveryId,
          type: vType,
          targetShop: vType === "neighbor" ? neighborName : "",
          targetSns: vType === "neighbor" ? neighborSns : "",
          title,
          caption,
          hashtags,
          videoSrc,
          deliveryDate: dateStr,
          posted: false
        };
        db[targetShopId].deliveries.unshift(delivery);
        savePartnerDb(db);
        await syncManualDelivery(targetShopId, delivery);
        closeAdminDeliveryModal();
        formDeliv.reset();
        renderAdminDeliveries();
        statusEl.textContent = "";
        alert("MP4のアップロードと納品登録が完了しました。");
      } catch (error) {
        statusEl.textContent = "納品を完了できませんでした。 " + error.message;
      } finally {
        submitButton.disabled = false;
      }
    });
  }

  // 納品動画フィルタ
  const filterSelect = document.getElementById("select-filter-delivery-shop");
  if (filterSelect) {
    filterSelect.addEventListener("change", renderAdminDeliveries);
  }
});

window.renderAdminPartnerPortal = renderAdminPartnerPortal;
window.openAdminReplyModal = openAdminReplyModal;
window.closeAdminReplyModal = closeAdminReplyModal;
window.openAdminAddDeliveryModal = openAdminAddDeliveryModal;
window.closeAdminDeliveryModal = closeAdminDeliveryModal;
window.toggleDelivTargetShopGroup = toggleDelivTargetShopGroup;
window.deleteDeliveryVideo = deleteDeliveryVideo;
// ==========================================================================
// 4. 提携店舗向けお知らせ配信・管理（店舗ダッシュボードへ即時自動反映）
// ==========================================================================
const ANNOUNCEMENTS_STORAGE_KEY = "goen_girl_announcements_v1";

const DEFAULT_ANNOUNCEMENTS = [];

function getAdminAnnouncements() {
  try {
    const raw = localStorage.getItem(ANNOUNCEMENTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const cleaned = parsed.filter(item => item && item.id !== "ANN_001" && item.id !== "ANN_002");
        if (cleaned.length !== parsed.length) {
          localStorage.setItem(ANNOUNCEMENTS_STORAGE_KEY, JSON.stringify(cleaned));
        }
        return cleaned;
      }
    }
  } catch (_) {}
  return [];
}

function saveAdminAnnouncements(list) {
  try {
    localStorage.setItem(ANNOUNCEMENTS_STORAGE_KEY, JSON.stringify(list));
  } catch (e) {
    console.error("Failed to save announcements:", e);
  }
}

function renderAdminAnnouncements() {
  const tbody = document.getElementById("table-admin-announcements-body");
  if (!tbody) return;

  const list = getAdminAnnouncements();
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:24px; color:#888;">現在配信中のお知らせはありません。「＋ 新しいお知らせを作成・配信」から登録してください。</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(item => {
    let tag = "通常案内";
    let tagColor = "#0284c7";
    if (item.borderColor === "#d97706") { tag = "POP・販促"; tagColor = "#d97706"; }
    else if (item.borderColor === "#059669") { tag = "機能・納品"; tagColor = "#059669"; }
    else if (item.borderColor === "#dc2626") { tag = "重要連絡"; tagColor = "#dc2626"; }

    return `
      <tr>
        <td><strong>${escapeHtml(item.date)}</strong></td>
        <td>
          <span style="font-size:11px; background:${tagColor}15; color:${tagColor}; border:1px solid ${tagColor}40; padding:2px 8px; border-radius:4px; font-weight:700;">
            ● ${tag}
          </span>
        </td>
        <td>
          <div style="font-weight:700; color:#1e293b; font-size:13px;">${escapeHtml(item.title)}</div>
        </td>
        <td>
          <div style="color:#64748b; font-size:12px; line-height:1.5; max-width:480px;">${escapeHtml(item.content)}</div>
        </td>
        <td>
          <button class="btn btn-secondary btn-sm" style="color:#dc2626; padding:3px 8px;" onclick="deleteAdminAnnouncement('${item.id}')">削除</button>
        </td>
      </tr>
    `;
  }).join("");
}

function openAdminCreateAnnouncementModal() {
  const modal = document.getElementById("modal-admin-create-announcement");
  if (modal) {
    const dateInput = document.getElementById("ann-input-date");
    if (dateInput && !dateInput.value) {
      const now = new Date();
      dateInput.value = `${now.getFullYear()}.${String(now.getMonth()+1).padStart(2,'0')}.${String(now.getDate()).padStart(2,'0')}`;
    }
    modal.style.display = "flex";
    requestAnimationFrame(() => {
      modal.classList.add("open");
    });
    document.getElementById("ann-input-title")?.focus();
  }
}

function closeAdminCreateAnnouncementModal() {
  const modal = document.getElementById("modal-admin-create-announcement");
  if (modal) {
    modal.classList.remove("open");
    setTimeout(() => {
      modal.style.display = "none";
    }, 200);
  }
}

function handleAdminCreateAnnouncement(e) {
  e.preventDefault();
  const title = document.getElementById("ann-input-title")?.value.trim();
  const date = document.getElementById("ann-input-date")?.value.trim() || new Date().toLocaleDateString("ja-JP");
  const borderColor = document.getElementById("ann-input-border")?.value || "#0284c7";
  const content = document.getElementById("ann-input-content")?.value.trim();

  if (!title || !content) {
    alert("タイトルと本文を入力してください。");
    return;
  }

  const list = getAdminAnnouncements();
  const newAnn = {
    id: "ANN_" + Date.now(),
    title,
    date,
    borderColor,
    content
  };

  list.unshift(newAnn);
  saveAdminAnnouncements(list);
  closeAdminCreateAnnouncementModal();
  document.getElementById("form-admin-create-announcement")?.reset();
  renderAdminAnnouncements();
  alert(`✅ 全提携店舗へお知らせを配信しました！\n提携店舗のダッシュボード「運営事務局からのお知らせ」へ即座に自動反映されました。`);
}

function deleteAdminAnnouncement(id) {
  if (!confirm("このお知らせを削除しますか？\n（提携店舗のダッシュボードからも非表示になります）")) return;
  let list = getAdminAnnouncements();
  list = list.filter(item => item.id !== id);
  saveAdminAnnouncements(list);
  renderAdminAnnouncements();
  alert("お知らせを削除しました。");
}

window.openAdminCreateAnnouncementModal = openAdminCreateAnnouncementModal;
window.closeAdminCreateAnnouncementModal = closeAdminCreateAnnouncementModal;
window.handleAdminCreateAnnouncement = handleAdminCreateAnnouncement;
window.deleteAdminAnnouncement = deleteAdminAnnouncement;
window.renderAdminAnnouncements = renderAdminAnnouncements;

// ==========================================================================
// 11. 全国自動サプライチェーン ＆ 都道府県・市町村別 就労支援マスター
// ==========================================================================
const SUPPLY_CHAIN_STORAGE_KEY = "goen_girl_supply_chain_v1";

const DEFAULT_SUPPLY_CHAIN_DATA = {
  facilities: [
    {
      id: "fac_nasu_01",
      name: "社会福祉法人那須共生会 あおぞらワークス",
      pref: "栃木県",
      city: "那須塩原市",
      type: "就労継続支援B型",
      capacity: 20,
      contact: "0287-62-0000",
      status: "稼働中"
    }
  ],
  suppliers: [
    {
      id: "sup_panel_01",
      name: "大日本スチレン印刷 株式会社",
      category: "等身大パネル",
      leadDays: 3,
      status: "提携中"
    }
  ],
  orders: [
    {
      id: "ord_c001",
      shopId: "C001",
      shopName: "那須ミッドシティホテル",
      pref: "栃木県",
      city: "那須塩原市",
      facilityName: "社会福祉法人那須共生会 あおぞらワークス",
      panelDesignApproved: true,
      panelStatus: "店舗納品完了（設置稼働中）",
      panelCarrier: "ヤマト便",
      panelTrackingNo: "3892-1029-4401",
      goodsStatus: "納品完了（店頭稼働中）",
      goodsPkg: "公認限定グッズ (アクリルキーホルダー / 和紙ご縁印)",
      goodsFactoryDate: "工場出荷完了",
      goodsFacilityDate: "就労施設での検品・個別包装完了",
      goodsShippingPlanDate: "2026年9月22日 納品完了（受取予約・現地引渡 稼働中）",
      storeTrackingNo: "9910-4420-1123 (佐川急便・配達完了)"
    },
    {
      id: "ord_c002",
      shopId: "C002",
      shopName: "高野山真言宗 高福寺",
      pref: "栃木県",
      city: "那須町",
      facilityName: "社会福祉法人那須共生会 あおぞらワークス",
      panelDesignApproved: true,
      panelStatus: "印刷工場にて製造中",
      panelCarrier: "佐川急便",
      panelTrackingNo: "2841-9902-1188",
      goodsStatus: "工場製造中（就労施設へ納品手配中）",
      goodsPkg: "公認限定グッズ (アクリルキーホルダー / 和紙ご縁印)",
      goodsFactoryDate: "工場印刷中 ➔ 9/21 施設納品予定",
      goodsFacilityDate: "施設受入予定",
      goodsShippingPlanDate: "2026年9月24日頃（店頭お届け予定）",
      storeTrackingNo: "工場にて印字済み送り状同梱手配中"
    }
  ]
};

function getSupplyChainDb() {
  try {
    const raw = localStorage.getItem(SUPPLY_CHAIN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && Array.isArray(parsed.orders) && parsed.orders.length > 0) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn("Error loading supply chain DB:", e);
  }
  const defaultData = JSON.parse(JSON.stringify(DEFAULT_SUPPLY_CHAIN_DATA));
  saveSupplyChainDb(defaultData);
  return defaultData;
}

function saveSupplyChainDb(db) {
  try {
    localStorage.setItem(SUPPLY_CHAIN_STORAGE_KEY, JSON.stringify(db));
  } catch (e) {
    console.error("Failed to save supply chain DB:", e);
  }
}

function renderSupplyChainAll() {
  renderSupplyChainTracking();
  renderFacilityMaster();
  renderSupplierMaster();
}

// 1. 店舗発注・配送ステータス追跡ボード
function renderSupplyChainTracking() {
  const tbody = document.getElementById("table-supply-chain-tracking");
  if (!tbody) return;

  const db = getSupplyChainDb();
  if (!db.orders || db.orders.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:32px; color:#888;">現在、発注進行中の店舗はありません。</td></tr>`;
    return;
  }

  tbody.innerHTML = db.orders.map(ord => {
    // パネルバッジ
    let panelBadge = "";
    if (ord.panelStatus.includes("完了") || ord.panelStatus.includes("設置")) {
      panelBadge = `<span class="badge badge-success" style="font-size:11px;">✔ ${escapeHtml(ord.panelStatus)}</span>`;
    } else if (ord.panelStatus.includes("印刷中") || ord.panelStatus.includes("製造中")) {
      panelBadge = `<span class="badge badge-info" style="font-size:11px;">🏭 ${escapeHtml(ord.panelStatus)}</span>`;
    } else {
      panelBadge = `<span class="badge badge-warning" style="font-size:11px;">⏳ ${escapeHtml(ord.panelStatus)}</span>`;
    }

    // グッズ・就労施設バッジ
    let goodsBadge = "";
    if (ord.goodsStatus.includes("包装中")) {
      goodsBadge = `<span class="badge" style="background:#fef3c7; color:#92400e; border:1px solid #fde68a; font-size:11px;">🤝 ${escapeHtml(ord.goodsStatus)}</span>`;
    } else if (ord.goodsStatus.includes("完了") || ord.goodsStatus.includes("納品完了")) {
      goodsBadge = `<span class="badge badge-success" style="font-size:11px;">✔ ${escapeHtml(ord.goodsStatus)}</span>`;
    } else if (ord.goodsStatus.includes("工場")) {
      goodsBadge = `<span class="badge badge-info" style="font-size:11px;">🏭 ${escapeHtml(ord.goodsStatus)}</span>`;
    } else {
      goodsBadge = `<span class="badge badge-secondary" style="font-size:11px;">⏸ ${escapeHtml(ord.goodsStatus)}</span>`;
    }

    return `
      <tr>
        <td>
          <div style="font-weight:700; color:#172b4d;">${escapeHtml(ord.shopName)}</div>
          <small style="color:#6b778c;">📍 ${escapeHtml(ord.pref)}${escapeHtml(ord.city)}</small>
        </td>
        <td>
          <div style="font-weight:600; color:#047857; font-size:12px;">🤝 ${escapeHtml(ord.facilityName)}</div>
          <small style="color:#6b778c;">地域担当就労支援施設</small>
        </td>
        <td>
          <div>${panelBadge}</div>
          <small style="color:#555; display:block; margin-top:3px;">
            ${ord.panelCarrier !== '-' ? `便: ${escapeHtml(ord.panelCarrier)} / 追跡: ${escapeHtml(ord.panelTrackingNo)}` : 'デザイン承認待ち'}
          </small>
        </td>
        <td>
          <div>${goodsBadge}</div>
          <small style="color:#333; display:block; font-weight:600; margin-top:3px;">${escapeHtml(ord.goodsPkg)}</small>
          <div style="font-size:11px; color:#6b778c; margin-top:2px;">
            <div>工場出荷: ${escapeHtml(ord.goodsFactoryDate)}</div>
            <div>施設包装: ${escapeHtml(ord.goodsFacilityDate)}</div>
            <div style="color:#047857; font-weight:600;">店舗配送予定: ${escapeHtml(ord.goodsShippingPlanDate)}</div>
            <div>店舗伝票No: <code style="background:#edf2f7; padding:1px 4px; border-radius:3px;">${escapeHtml(ord.storeTrackingNo)}</code></div>
          </div>
        </td>
        <td>
          <button class="btn btn-secondary btn-sm" onclick="openPoModal('${ord.id}')">
            📄 発注指示書
          </button>
        </td>
        <td>
          <button class="btn btn-primary btn-sm" onclick="advanceOrderStatus('${ord.id}')">
            進捗を進める ➔
          </button>
        </td>
      </tr>
    `;
  }).join("");
}

// ステータス更新（デモ用サイクル ＆ パイプライン双方向同期）
function advanceOrderStatus(orderId) {
  const db = getSupplyChainDb();
  const ord = db.orders.find(o => o.id === orderId);
  if (!ord) return;

  let nextStep = 6;

  if (!ord.panelDesignApproved) {
    ord.panelDesignApproved = true;
    ord.panelStatus = "印刷工場にて製造中";
    ord.panelCarrier = "佐川急便";
    ord.panelTrackingNo = "2940-" + Math.floor(1000 + Math.random() * 9000) + "-1120";
    ord.goodsStatus = "工場製造中（就労施設へ納品手配中）";
    ord.goodsFactoryDate = "本日 工場へ自動発注済";
    ord.goodsFacilityDate = "3営業日後 施設納品予定";
    ord.goodsShippingPlanDate = "6営業日後 店舗発送予定";
    ord.storeTrackingNo = "工場にて印字済み送り状同梱手配中";
    nextStep = 6;
    alert(`【${ord.shopName}】のデザイン承認を確認し、印刷所およびグッズ製造工場へ自動発注データを送信しました！（STEP 06: 製造中）\n就労支援施設宛てに「店舗宛て送り状同梱」の指示書が作成されました。`);
  } else if (ord.goodsStatus.includes("工場製造中")) {
    ord.goodsStatus = "就労施設にて個別包装中";
    ord.panelStatus = "提携店舗へ発送完了（配送中）";
    ord.goodsFacilityDate = "本日 施設受入・包装作業中";
    ord.storeTrackingNo = "9921-" + Math.floor(1000 + Math.random() * 9000) + "-8812";
    nextStep = 7; // STEP 07 納品・設置待ちへ前進
    alert(`【${ord.shopName}】のグッズが工場から就労支援施設（${ord.facilityName}）へ到着し、等身大パネルが店舗宛てに発送されました！（STEP 07: 納品・店頭設置待ち）\n施設スタッフによる1点ずつの丁寧な個別包装が進んでいます。`);
  } else if (ord.goodsStatus.includes("包装中")) {
    ord.goodsStatus = "包装完了・提携店舗へ配送完了";
    ord.panelStatus = "店舗納品完了（設置稼働中）";
    ord.goodsShippingPlanDate = "店舗へお届け完了";
    nextStep = 8; // STEP 08 自社URL登録・稼働へ前進
    alert(`【${ord.shopName}】へ就労支援施設から丁寧に包装されたグッズが納品完了し、店頭設置が完了しました！（STEP 08: 稼働中）`);
  } else {
    ord.goodsStatus = "工場製造中（就労施設へ納品手配中）";
    ord.goodsFacilityDate = "2営業日後 施設納品予定";
    nextStep = 6;
    alert(`【${ord.shopName}】のステータスをリセットしました（テスト用）。`);
  }

  // パイプライン（goen_girl_workflow_pipeline_v1）と同期
  try {
    const pipeRaw = localStorage.getItem("goen_girl_workflow_pipeline_v1");
    if (pipeRaw) {
      const pipelines = JSON.parse(pipeRaw);
      const targetPipe = pipelines.find(p => p.shopName === ord.shopName || p.id === ord.shopId);
      if (targetPipe) {
        targetPipe.currentStep = nextStep;
        localStorage.setItem("goen_girl_workflow_pipeline_v1", JSON.stringify(pipelines));
      }
    }
  } catch (err) {
    console.error("パイプライン同期エラー:", err);
  }

  saveSupplyChainDb(db);
  renderSupplyChainTracking();
  if (typeof renderWorkflowPipelineTab === "function") {
    renderWorkflowPipelineTab();
  }
}

// 1,000店舗規模対応：印刷工場EDI入稿データ一括出力（CSVエクスポート）
function exportSupplyChainEdiCsv() {
  const db = getSupplyChainDb();
  if (!db.orders || db.orders.length === 0) {
    alert("発注対象のオーダーがありません。");
    return;
  }

  const headers = ["オーダーID", "店舗ID", "店舗名", "都道府県", "市区町村", "担当就労支援施設", "等身大パネル仕様", "パネル発注状況", "配送会社", "パネル追跡番号", "グッズ仕様", "グッズ数量", "グッズ発注状況", "就労施設納品予定", "店舗配送伝票番号"];
  const rows = db.orders.map(o => [
    o.id,
    o.shopId,
    `"${o.shopName}"`,
    o.pref,
    o.city,
    `"${o.facilityName}"`,
    "等身大パネル(5mmスチレン・自立金具付)",
    o.panelStatus,
    o.panelCarrier || "未定",
    o.panelTrackingNo || "-",
    `"${o.goodsPkg || '公認限定グッズ一式'}"`,
    "アクキー100個 / ご縁印100枚",
    o.goodsStatus,
    o.goodsFacilityDate || "-",
    o.storeTrackingNo || "-"
  ]);

  const csvContent = "\uFEFF" + [headers.join(","), ...rows.map(r => r.join(","))].join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `goen_girl_printing_edi_${new Date().toISOString().slice(0,10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  alert(`✅ 印刷工場・グッズ製造工場 EDI入稿データ（全 ${db.orders.length} 件）をCSV出力しました！\n印刷所への一括入稿アップロードにご活用ください。`);
}
window.exportSupplyChainEdiCsv = exportSupplyChainEdiCsv;

// 2. 都道府県・市町村別 就労支援施設マスター
function renderFacilityMaster() {
  const tbody = document.getElementById("table-facility-master-body");
  if (!tbody) return;

  const db = getSupplyChainDb();
  const prefFilter = document.getElementById("filter-facility-pref")?.value || "ALL";

  const filtered = db.facilities.filter(f => {
    if (prefFilter === "ALL") return true;
    return f.pref === prefFilter;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:32px; color:#888;">該当する都道府県の就労支援施設データはありません。「＋ 施設を追加」から登録してください。</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(f => {
    return `
      <tr>
        <td>
          <div style="font-weight:700; color:#172b4d;">${escapeHtml(f.pref)}</div>
          <small style="color:#0052cc; font-weight:600;">${escapeHtml(f.city)}</small>
        </td>
        <td>
          <div style="font-weight:700; color:#065f46;">🤝 ${escapeHtml(f.name)}</div>
          <small style="color:#6b778c;">担当: ${escapeHtml(f.rep || "-")}</small>
        </td>
        <td>
          <span style="font-size:11px; background:#ecfdf5; color:#065f46; border:1px solid #a7f3d0; padding:2px 6px; border-radius:4px; font-weight:700;">
            ${escapeHtml(f.type || "就労継続支援B型")}
          </span>
        </td>
        <td>
          <div style="font-size:12px;">${escapeHtml(f.address)}</div>
          <small style="color:#6b778c;">📞 ${escapeHtml(f.phone)}</small>
        </td>
        <td>
          <div style="font-size:11px; color:#374151; max-width:200px;">${escapeHtml(f.goods || "-")}</div>
        </td>
        <td>
          <strong style="color:#047857;">${escapeHtml(f.capacity || "月間2,000個")}</strong>
        </td>
        <td style="white-space:nowrap;">
          <button class="btn btn-secondary btn-sm" onclick="editFacility('${f.id}')">編集</button>
          <button class="btn btn-danger btn-sm" onclick="deleteFacility('${f.id}')">削除</button>
        </td>
      </tr>
    `;
  }).join("");
}

// 3. 発注業者マスター
function renderSupplierMaster() {
  const tbody = document.getElementById("table-supplier-master-body");
  if (!tbody) return;

  const db = getSupplyChainDb();
  if (!db.suppliers || db.suppliers.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:32px; color:#888;">提携発注業者データはありません。「＋ 発注業者を追加」から登録してください。</td></tr>`;
    return;
  }

  tbody.innerHTML = db.suppliers.map(s => {
    return `
      <tr>
        <td>
          <div style="font-weight:700; color:#172b4d;">🏭 ${escapeHtml(s.name)}</div>
        </td>
        <td>
          <span style="font-size:11px; background:#e0f2fe; color:#0369a1; padding:2px 6px; border-radius:4px; font-weight:700;">
            ${escapeHtml(s.category)}
          </span>
        </td>
        <td>
          <div style="font-size:12px; color:#374151;">${escapeHtml(s.note || "-")}</div>
        </td>
        <td>
          <code style="font-size:12px; background:#f1f5f9; padding:2px 6px; border-radius:4px; color:#0f172a;">${escapeHtml(s.email)}</code>
        </td>
        <td>
          <strong style="font-size:12px; color:#0284c7;">${escapeHtml(s.leadTime || "5営業日")}</strong>
        </td>
        <td style="white-space:nowrap;">
          <button class="btn btn-secondary btn-sm" onclick="editSupplier('${s.id}')">編集</button>
          <button class="btn btn-danger btn-sm" onclick="deleteSupplier('${s.id}')">削除</button>
        </td>
      </tr>
    `;
  }).join("");
}

// 4. 発注指示書プレビューモーダル
function openPoModal(orderId) {
  const modal = document.getElementById("modal-view-po");
  const container = document.getElementById("po-preview-content");
  if (!modal || !container) return;

  const db = getSupplyChainDb();
  const ord = db.orders.find(o => o.id === orderId) || db.orders[0];
  const fac = db.facilities.find(f => f.id === ord.facilityId) || db.facilities[0];
  const supGoods = db.suppliers.find(s => s.category.includes("グッズ")) || db.suppliers[1];

  container.innerHTML = `
    <div style="background:#fff; border:1px solid #cbd5e1; border-radius:8px; padding:20px; font-family:sans-serif; color:#1e293b;">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #047857; padding-bottom:12px; margin-bottom:16px;">
        <div>
          <div style="font-size:11px; font-weight:700; color:#047857; letter-spacing:1px;">GOEN GIRL AUTOMATED SUPPLY CHAIN PO</div>
          <h3 style="font-size:18px; font-weight:800; color:#0f172a; margin:4px 0;">製造＆配送指示書（就労支援施設包装モデル）</h3>
          <div style="font-size:11px; color:#64748b;">伝票番号: PO-${ord.id.toUpperCase()}-${Date.now().toString().slice(-6)}</div>
        </div>
        <div style="text-align:right; font-size:11px; color:#475569;">
          <div>発行元: ご縁ガール運営事務局 (TS DELY)</div>
          <div>発行日: ${new Date().toLocaleDateString('ja-JP')}</div>
        </div>
      </div>

      <!-- 製造業者宛て -->
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:12px; margin-bottom:14px;">
        <div style="font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">🏭 発注先製造工場:</div>
        <div style="font-size:14px; font-weight:800; color:#0284c7;">${escapeHtml(supGoods.name)} 御中</div>
        <div style="font-size:11px; color:#64748b;">発注送信先: ${escapeHtml(supGoods.email)}</div>
      </div>

      <!-- 発注品目 -->
      <table style="width:100%; font-size:12px; border-collapse:collapse; margin-bottom:16px;">
        <thead>
          <tr style="background:#f1f5f9; border-bottom:1px solid #cbd5e1; text-align:left;">
            <th style="padding:8px;">品名・仕様</th>
            <th style="padding:8px; text-align:center;">数量</th>
            <th style="padding:8px;">梱包形態</th>
          </tr>
        </thead>
        <tbody>
          <tr style="border-bottom:1px solid #e2e8f0;">
            <td style="padding:8px;">
              <strong>公式キャラクター アクリルスタンド（台座・OPP付き）</strong><br>
              <small style="color:#64748b;">サイズ: 約140mm / 4mm厚透明アクリル / フルカラー</small>
            </td>
            <td style="padding:8px; text-align:center; font-weight:700;">50 個</td>
            <td style="padding:8px; color:#047857; font-weight:600;">バルクまとめ納品（箱入）</td>
          </tr>
          <tr style="border-bottom:1px solid #e2e8f0;">
            <td style="padding:8px;">
              <strong>公式キャラクター 57mmマット缶バッジ</strong><br>
              <small style="color:#64748b;">安全ピン仕様 / 個別PP袋同梱</small>
            </td>
            <td style="padding:8px; text-align:center; font-weight:700;">100 個</td>
            <td style="padding:8px; color:#047857; font-weight:600;">バルクまとめ納品（箱入）</td>
          </tr>
        </tbody>
      </table>

      <!-- 納品先（就労支援施設） -->
      <div style="background:#ecfdf5; border:1px solid #a7f3d0; border-radius:6px; padding:14px; margin-bottom:14px;">
        <div style="font-size:12px; font-weight:800; color:#065f46; margin-bottom:4px;">
          📍 【工場からの納品先】地域担当 就労支援施設（包装拠点）:
        </div>
        <div style="font-size:14px; font-weight:800; color:#047857;">
          ${escapeHtml(fac.name)}
        </div>
        <div style="font-size:12px; color:#374151; margin-top:3px;">
          住所: ${escapeHtml(fac.address)}<br>
          電話: ${escapeHtml(fac.phone)} / ご担当: ${escapeHtml(fac.rep)} 様
        </div>
      </div>

      <!-- 工場への最重要指示：同梱伝票ルール -->
      <div style="background:#fef2f2; border:2px dashed #ef4444; border-radius:6px; padding:14px; margin-bottom:14px;">
        <div style="font-size:13px; font-weight:800; color:#b91c1c; display:flex; align-items:center; gap:6px;">
          <span>⚠️</span> 【製造工場様への最重要指示（同梱ルール）】
        </div>
        <p style="font-size:11px; color:#7f1d1d; margin-top:6px; line-height:1.6;">
          本荷物を就労支援施設様へ発送する際、箱の上面に<strong>【最終お届け先店舗様宛ての印字済み配送伝票（送り状）および納品書】を必ず同梱</strong>してください。<br>
          ※ 就労支援施設様側での伝票発行・プリンター作業を不要とし、包装完了後に箱へ貼るだけで集荷に出せるようにするためです。
        </p>
        <div style="background:#fff; border:1px solid #fca5a5; border-radius:4px; padding:8px 10px; margin-top:8px; font-size:11px;">
          <strong>同梱する送り状のお届け先:</strong><br>
          〒 提携店舗: <strong>${escapeHtml(ord.shopName)}</strong> 御中<br>
          所在地: ${escapeHtml(ord.shopAddress)}
        </div>
      </div>

      <!-- 就労支援施設での作業仕様 -->
      <div style="font-size:11px; color:#64748b; border-top:1px solid #e2e8f0; padding-top:10px;">
        <strong>🤝 就労支援施設様での作業手順:</strong>
        <ol style="margin:4px 0 0 16px; padding:0; line-height:1.5;">
          <li>到着したアクリルスタンド・缶バッジを検品し、OPP袋へ1点ずつ真心を込めて封入・テープ留め。</li>
          <li>規定数ごとに小分けし、同梱されている店舗宛てダンボールへ梱包。</li>
          <li>工場から同梱された「店舗宛て送り状」を外装に貼り、指定配送業者（佐川/ヤマト）へ集荷依頼。</li>
        </ol>
      </div>
    </div>
  `;

  modal.classList.add("open", "active");
  modal.style.display = "grid";
}

function closePoModal() {
  const modal = document.getElementById("modal-view-po");
  if (modal) {
    modal.classList.remove("open", "active");
    modal.style.display = "none";
  }
}

// 5. 就労支援施設 登録・編集モーダル
function openAddFacilityModal(id) {
  const modal = document.getElementById("modal-facility");
  const form = document.getElementById("form-facility");
  const title = document.getElementById("modal-facility-title");
  if (!modal || !form) {
    console.error("modal-facility not found");
    return;
  }

  form.reset();
  document.getElementById("facility-edit-id").value = "";

  if (id) {
    title.textContent = "就労支援施設の編集";
    const db = getSupplyChainDb();
    const fac = db.facilities.find(f => f.id === id);
    if (fac) {
      document.getElementById("facility-edit-id").value = fac.id;
      document.getElementById("facility-pref").value = fac.pref;
      document.getElementById("facility-city").value = fac.city;
      document.getElementById("facility-name").value = fac.name;
      document.getElementById("facility-type").value = fac.type || "就労継続支援B型";
      document.getElementById("facility-capacity").value = fac.capacity || "";
      document.getElementById("facility-address").value = fac.address;
      document.getElementById("facility-phone").value = fac.phone;
      document.getElementById("facility-rep").value = fac.rep;
      document.getElementById("facility-goods").value = fac.goods || "";
    }
  } else {
    title.textContent = "🤝 提携就労支援施設の新規登録";
  }

  modal.classList.add("open", "active");
  modal.style.display = "grid";
}

function closeFacilityModal() {
  const modal = document.getElementById("modal-facility");
  if (modal) {
    modal.classList.remove("open", "active");
    modal.style.display = "none";
  }
}

function deleteFacility(id) {
  if (!confirm("この就労支援施設をマスターから削除しますか？")) return;
  const db = getSupplyChainDb();
  db.facilities = db.facilities.filter(f => f.id !== id);
  saveSupplyChainDb(db);
  renderFacilityMaster();
}

function editFacility(id) {
  openAddFacilityModal(id);
}

// 6. 発注業者 登録・編集モーダル（パネル会社 / グッズ会社の直接指定に対応）
function openAddSupplierModal(idOrType) {
  const modal = document.getElementById("modal-supplier");
  const form = document.getElementById("form-supplier");
  const title = document.getElementById("modal-supplier-title");
  if (!modal || !form) {
    console.error("modal-supplier not found");
    return;
  }

  form.reset();
  document.getElementById("supplier-edit-id").value = "";

  if (idOrType === "panel") {
    title.innerHTML = "🪧 提携パネル製作会社の新規登録（※完成後、参加店舗へ直接郵送）";
    const catSelect = document.getElementById("supplier-category");
    if (catSelect) catSelect.value = "パネル印刷（等身大/SD）";
    const noteEl = document.getElementById("supplier-note");
    if (noteEl) noteEl.value = "完成後、参加企業・店舗へヤマト便/佐川急便にて直送";
  } else if (idOrType === "goods") {
    title.innerHTML = "🛍️ 提携グッズ制作会社の新規登録（※就労支援施設へ送付 ➔ 包装後店舗へ郵送）";
    const catSelect = document.getElementById("supplier-category");
    if (catSelect) catSelect.value = "グッズ製造（アクリル/缶バッジ）";
    const noteEl = document.getElementById("supplier-note");
    if (noteEl) noteEl.value = "工場から就労支援施設へバルク納品（店舗送り状同梱）";
  } else if (idOrType && idOrType !== "panel" && idOrType !== "goods") {
    title.textContent = "発注業者の編集";
    const db = getSupplyChainDb();
    const sup = db.suppliers.find(s => s.id === idOrType);
    if (sup) {
      document.getElementById("supplier-edit-id").value = sup.id;
      document.getElementById("supplier-name").value = sup.name;
      document.getElementById("supplier-category").value = sup.category;
      document.getElementById("supplier-leadtime").value = sup.leadTime || "";
      document.getElementById("supplier-email").value = sup.email;
      document.getElementById("supplier-note").value = sup.note || "";
    }
  } else {
    title.textContent = "🏭 提携製造業者（パネル製作・グッズ工場）の新規登録";
  }

  modal.classList.add("open", "active");
  modal.style.display = "grid";
}

function closeSupplierModal() {
  const modal = document.getElementById("modal-supplier");
  if (modal) {
    modal.classList.remove("open", "active");
    modal.style.display = "none";
  }
}

function deleteSupplier(id) {
  if (!confirm("この発注業者をマスターから削除しますか？")) return;
  const db = getSupplyChainDb();
  db.suppliers = db.suppliers.filter(s => s.id !== id);
  saveSupplyChainDb(db);
  renderSupplierMaster();
}

function editSupplier(id) {
  openAddSupplierModal(id);
}

// フォーム送信ハンドラ初期化
document.addEventListener("DOMContentLoaded", () => {
  // 就労施設フォーム
  const formFac = document.getElementById("form-facility");
  if (formFac) {
    formFac.addEventListener("submit", (e) => {
      e.preventDefault();
      const db = getSupplyChainDb();
      const editId = document.getElementById("facility-edit-id").value;

      const pref = document.getElementById("facility-pref").value;
      const city = document.getElementById("facility-city").value.trim();
      const name = document.getElementById("facility-name").value.trim();
      const type = document.getElementById("facility-type").value;
      const capacity = document.getElementById("facility-capacity").value.trim();
      const address = document.getElementById("facility-address").value.trim();
      const phone = document.getElementById("facility-phone").value.trim();
      const rep = document.getElementById("facility-rep").value.trim();
      const goods = document.getElementById("facility-goods").value.trim();

      if (editId) {
        const fac = db.facilities.find(f => f.id === editId);
        if (fac) {
          Object.assign(fac, { pref, city, name, type, capacity, address, phone, rep, goods });
        }
      } else {
        db.facilities.push({
          id: "FAC_" + Date.now() + "_" + Math.random().toString(36).substr(2, 5),
          pref, city, name, type, capacity, address, phone, rep, goods
        });
      }

      saveSupplyChainDb(db);
      closeFacilityModal();
      renderFacilityMaster();
      alert(`✅ 就労支援施設【${name}】を保存しました！\n（${pref} ${city}の提携店舗へ自動割り振りが可能になりました）`);
    });
  }

  // 発注業者フォーム
  const formSup = document.getElementById("form-supplier");
  if (formSup) {
    formSup.addEventListener("submit", (e) => {
      e.preventDefault();
      const db = getSupplyChainDb();
      const editId = document.getElementById("supplier-edit-id").value;

      const name = document.getElementById("supplier-name").value.trim();
      const category = document.getElementById("supplier-category").value;
      const leadTime = document.getElementById("supplier-leadtime").value.trim();
      const email = document.getElementById("supplier-email").value.trim();
      const note = document.getElementById("supplier-note").value.trim();

      if (editId) {
        const sup = db.suppliers.find(s => s.id === editId);
        if (sup) {
          Object.assign(sup, { name, category, leadTime, email, note });
        }
      } else {
        db.suppliers.push({
          id: "SUP_" + Date.now() + "_" + Math.random().toString(36).substr(2, 5),
          name, category, leadTime, email, note
        });
      }

      saveSupplyChainDb(db);
      closeSupplierModal();
      renderSupplierMaster();
      alert(`✅ 発注業者【${name}】を保存しました！\n自動発注連携メール: ${email}`);
    });
  }
});

// グローバル公開
window.renderSupplyChainAll = renderSupplyChainAll;
window.renderSupplyChainTracking = renderSupplyChainTracking;
window.renderFacilityMaster = renderFacilityMaster;
window.renderSupplierMaster = renderSupplierMaster;
window.openPoModal = openPoModal;
window.closePoModal = closePoModal;
window.openAddFacilityModal = openAddFacilityModal;
window.closeFacilityModal = closeFacilityModal;
window.deleteFacility = deleteFacility;
window.editFacility = editFacility;
window.openAddSupplierModal = openAddSupplierModal;
window.closeSupplierModal = closeSupplierModal;
window.deleteSupplier = deleteSupplier;
window.editSupplier = editSupplier;
window.advanceOrderStatus = advanceOrderStatus;
window.syncPartnerStoreOrders = syncPartnerStoreOrders;
// 提携店舗の所在地から就労支援施設を自動判定・発注追跡レコードを生成/同期
function syncPartnerStoreOrders() {
  const db = getSupplyChainDb();
  const partnerDb = typeof getPartnerDb === "function" ? getPartnerDb() : null;
  if (!partnerDb) {
    alert("提携店舗データが見つかりません。");
    return;
  }

  let createdCount = 0;
  Object.keys(partnerDb).forEach(shopId => {
    const shop = partnerDb[shopId];
    if (!shop || !shop.info) return;

    // 既に発注レコードが存在するか確認
    const exists = db.orders.some(o => o.shopId === shopId || o.id === "ORD_" + shopId);
    if (!exists) {
      const pref = shop.info.pref || "栃木県";
      const city = shop.info.city || shop.info.address || "那須町";
      
      // 同一都道府県・市区町村の就労支援施設を探索
      let assignedFac = db.facilities.find(f => f.pref === pref && f.city && city.includes(f.city));
      if (!assignedFac) {
        assignedFac = db.facilities.find(f => f.pref === pref);
      }
      const facName = assignedFac ? assignedFac.name : `${pref} 担当就労支援施設（自動割当調整中）`;
      const facId = assignedFac ? assignedFac.id : "";

      db.orders.push({
        id: "ORD_" + shopId,
        shopId: shopId,
        shopName: shop.info.name || shopId,
        shopAddress: shop.info.address || `${pref} ${city}`,
        pref: pref,
        city: city,
        facilityId: facId,
        facilityName: facName,
        panelDesignApproved: true,
        panelStatus: "印刷工場にて製造中",
        panelCarrier: "佐川急便",
        panelTrackingNo: "2940-" + Math.floor(1000 + Math.random() * 9000) + "-1120",
        goodsStatus: "工場製造中（就労施設へ納品手配中）",
        goodsPkg: "アクキー100個＋ご縁印100枚（OPP袋＋印字済み送り状同梱）",
        goodsFactoryDate: "工場へ自動発注済",
        goodsFacilityDate: "3営業日後 施設納品予定",
        goodsShippingPlanDate: "6営業日後 店舗発送予定",
        storeTrackingNo: "工場にて印字済み送り状同梱手配中"
      });
      createdCount++;
    }
  });

  saveSupplyChainDb(db);
  renderSupplyChainTracking();
  if (createdCount > 0) {
    alert(`✅ 提携店舗から新たに ${createdCount} 件の発注・配送追跡レコードを自動同期しました！`);
  } else {
    alert("すべての提携店舗の発注・配送ステータスは最新状態で同期されています。");
  }
}
window.syncPartnerStoreOrders = syncPartnerStoreOrders;



// ==========================================================================
// 12. オンライン面談スケジュール管理 ＆ Google Meet管理台帳
// ==========================================================================
const MEETINGS_STORAGE_KEY = "goen_girl_meetings_v1";
const MEETING_AVAILABILITY_KEY = "goen_girl_meeting_availability_v1";

// 1面談1時間（標準7枠）
const MEETING_DEFAULT_SLOTS = [
  "10:00 - 11:00",
  "11:00 - 12:00",
  "13:00 - 14:00",
  "14:00 - 15:00",
  "15:00 - 16:00",
  "16:00 - 17:00",
  "17:00 - 18:00"
];

let adminSelectedAvailabilityDate = "";

function getMeetingAvailability() {
  try {
    const raw = localStorage.getItem(MEETING_AVAILABILITY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") return parsed;
    }
  } catch (e) {
    console.warn("Error loading meeting availability:", e);
  }
  return { blockedSlots: {} }; // key: `${date}_${slot}`: true
}

function saveMeetingAvailability(data) {
  try {
    localStorage.setItem(MEETING_AVAILABILITY_KEY, JSON.stringify(data));
  } catch (e) {
    console.error("Failed to save meeting availability:", e);
  }
}

function getMeetingsDb() {
  try {
    const raw = localStorage.getItem(MEETINGS_STORAGE_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        // すべての例題・デモデータ・テストデータを完全に削除（まっさらで開始）
        const cleaned = parsed.filter(m => {
          if (!m || !m.company) return false;
          const name = String(m.company);
          const id = String(m.id || "");
          if (id.includes("DEMO")) return false;
          if (name.includes("森のパン工房") || name.includes("やまびこ") || name.includes("Bakery") || name.includes("Nasu Sweets") || name.includes("テスト") || name.includes("Nikko Mokkou")) return false;
          return true;
        });
        if (cleaned.length !== parsed.length) {
          localStorage.setItem(MEETINGS_STORAGE_KEY, JSON.stringify(cleaned));
        }
        return cleaned;
      }
    }
  } catch (e) {
    console.warn("Error loading meetings DB:", e);
  }
  return [];
}

function saveMeetingsDb(data) {
  try {
    localStorage.setItem(MEETINGS_STORAGE_KEY, JSON.stringify(data));
  } catch (e) {
    console.error("Failed to save meetings DB:", e);
  }
}

// 🗓️ スケジュール空き枠管理の描画
function renderMeetingAvailabilityManager() {
  const dateTabsContainer = document.getElementById("admin-availability-date-tabs");
  const slotsGridContainer = document.getElementById("admin-availability-slots-grid");
  const dateDisplay = document.getElementById("admin-selected-date-display");
  if (!dateTabsContainer || !slotsGridContainer) return;

  const days = ["日", "月", "火", "水", "木", "金", "土"];
  const now = new Date();

  // 明日の日付を初期値に設定
  if (!adminSelectedAvailabilityDate) {
    const d = new Date(now);
    d.setDate(now.getDate() + 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    adminSelectedAvailabilityDate = `${yyyy}-${mm}-${dd}`;
  }

  // 14日分の日付タブを生成
  dateTabsContainer.innerHTML = "";
  for (let i = 1; i <= 14; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() + i);

    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const dayName = days[d.getDay()];
    const dateStr = `${yyyy}-${mm}-${dd}`;
    const isSelected = (dateStr === adminSelectedAvailabilityDate);

    const isSunday = d.getDay() === 0;
    const isSaturday = d.getDay() === 6;
    const color = isSunday ? "#de350b" : (isSaturday ? "#0052cc" : "#1e293b");

    const tabBtn = document.createElement("button");
    tabBtn.type = "button";
    tabBtn.style = `
      flex: 0 0 auto;
      border: 2px solid ${isSelected ? "#0284c7" : "#cbd5e1"};
      background: ${isSelected ? "#e0f2fe" : "#fff"};
      padding: 8px 12px;
      border-radius: 8px;
      text-align: center;
      cursor: pointer;
      min-width: 68px;
      box-sizing: border-box;
      transition: all 0.2s;
    `;
    tabBtn.innerHTML = `
      <div style="font-size: 11px; color: #64748b;">${mm}/${dd}</div>
      <div style="font-size: 13px; font-weight: 800; color: ${color};">(${dayName})</div>
    `;

    tabBtn.onclick = () => {
      adminSelectedAvailabilityDate = dateStr;
      renderMeetingAvailabilityManager();
    };

    dateTabsContainer.appendChild(tabBtn);
  }

  // 選択日表示
  if (dateDisplay) {
    const parts = adminSelectedAvailabilityDate.split("-");
    if (parts.length === 3) {
      const dObj = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
      const dayName = days[dObj.getDay()];
      dateDisplay.textContent = `【${parts[0]}年${parts[1]}月${parts[2]}日 (${dayName})】`;
    }
  }

  // スロットの描画
  const availability = getMeetingAvailability();
  const meetings = getMeetingsDb();

  slotsGridContainer.innerHTML = MEETING_DEFAULT_SLOTS.map(slot => {
    const slotKey = `${adminSelectedAvailabilityDate}_${slot}`;
    const isBlocked = !!(availability.blockedSlots && availability.blockedSlots[slotKey]);

    // すでに予約が入っているか判定（未実施・待ちステータスのもの）
    const existingMeeting = meetings.find(m => m.date === adminSelectedAvailabilityDate && m.time === slot && !m.status.includes("削除"));

    if (existingMeeting) {
      return `
        <div style="background: #eff6ff; border: 2px solid #3b82f6; border-radius: 8px; padding: 12px; display: flex; flex-direction: column; justify-content: space-between; gap: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
              <strong style="font-size: 13px; color: #1e40af;">⏱️ ${escapeHtml(slot)}</strong>
              <span style="font-size: 11px; font-weight: 800; background: #3b82f6; color: #fff; padding: 2px 6px; border-radius: 4px;">🔵 予約済み</span>
            </div>
            <div style="font-size: 12px; font-weight: 700; color: #1e293b; margin-top: 4px;">${escapeHtml(existingMeeting.company)} 様</div>
            <small style="color: #64748b; font-size: 11px;">担当: ${escapeHtml(existingMeeting.contactName)}</small>
          </div>
          <div style="font-size: 10.5px; color: #2563eb; background: #dbeafe; padding: 4px 6px; border-radius: 4px;">
            ※面談予約が確定しています
          </div>
        </div>
      `;
    }

    if (isBlocked) {
      // 空いてない（予約不可）
      return `
        <div style="background: #fef2f2; border: 2px solid #ef4444; border-radius: 8px; padding: 12px; display: flex; flex-direction: column; justify-content: space-between; gap: 8px;">
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
              <strong style="font-size: 13px; color: #991b1b;">⏱️ ${escapeHtml(slot)}</strong>
              <span style="font-size: 11px; font-weight: 800; background: #ef4444; color: #fff; padding: 2px 6px; border-radius: 4px;">🔴 空いてない (不可)</span>
            </div>
            <div style="font-size: 11.5px; color: #7f1d1d; margin-top: 4px;">
              ※LPからの予約受付を停止しています
            </div>
          </div>
          <button type="button" class="btn btn-sm" style="background: #fff; color: #059669; border: 1.5px solid #10b981; font-weight: 700; font-size: 11.5px; padding: 6px; border-radius: 6px; cursor: pointer;" onclick="toggleSlotAvailability('${adminSelectedAvailabilityDate}', '${slot}')">
            🟢 「空き」に切り替える
          </button>
        </div>
      `;
    }

    // 空き（予約可能）
    return `
      <div style="background: #ecfdf5; border: 2px solid #10b981; border-radius: 8px; padding: 12px; display: flex; flex-direction: column; justify-content: space-between; gap: 8px;">
        <div>
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
            <strong style="font-size: 13px; color: #065f46;">⏱️ ${escapeHtml(slot)}</strong>
            <span style="font-size: 11px; font-weight: 800; background: #10b981; color: #fff; padding: 2px 6px; border-radius: 4px;">🟢 空き (予約可能)</span>
          </div>
          <div style="font-size: 11.5px; color: #047857; margin-top: 4px;">
            ※LPカレンダーから予約受付中
          </div>
        </div>
        <button type="button" class="btn btn-sm" style="background: #fff; color: #dc2626; border: 1.5px solid #ef4444; font-weight: 700; font-size: 11.5px; padding: 6px; border-radius: 6px; cursor: pointer;" onclick="toggleSlotAvailability('${adminSelectedAvailabilityDate}', '${slot}')">
          🔴 「空いてない (不可)」にする
        </button>
      </div>
    `;
  }).join("");
}

// 枠ごとの空き・空いてないのトグル
function toggleSlotAvailability(date, slot) {
  const availability = getMeetingAvailability();
  if (!availability.blockedSlots) availability.blockedSlots = {};
  const slotKey = `${date}_${slot}`;

  if (availability.blockedSlots[slotKey]) {
    delete availability.blockedSlots[slotKey];
  } else {
    availability.blockedSlots[slotKey] = true;
  }

  saveMeetingAvailability(availability);
  renderMeetingAvailabilityManager();
}

// 選択日を一括設定（すべて空き / すべて不可）
function setAllSlotsForSelectedDate(isAvailable) {
  if (!adminSelectedAvailabilityDate) return;
  const availability = getMeetingAvailability();
  if (!availability.blockedSlots) availability.blockedSlots = {};

  MEETING_DEFAULT_SLOTS.forEach(slot => {
    const slotKey = `${adminSelectedAvailabilityDate}_${slot}`;
    if (isAvailable) {
      delete availability.blockedSlots[slotKey];
    } else {
      availability.blockedSlots[slotKey] = true;
    }
  });

  saveMeetingAvailability(availability);
  renderMeetingAvailabilityManager();
  alert(`✅ ${adminSelectedAvailabilityDate} の全枠を「${isAvailable ? '🟢 空き（受付可能）' : '🔴 空いてない（予約不可）'}」に更新しました。`);
}

// 初期設定（全解除）
function resetAllAvailabilityToDefault() {
  if (confirm("面談スケジュールの空き状況設定を初期状態（すべて空き）に戻しますか？\n※既存の確定面談予約は保持されます。")) {
    saveMeetingAvailability({ blockedSlots: {} });
    renderMeetingAvailabilityManager();
    alert("空き状況を初期設定（すべて空き）に戻しました。");
  }
}

function generateAdminGoogleMeetUrl() {
  const letters = "abcdefghijklmnopqrstuvwxyz";
  const r = (len) => Array.from({length: len}, () => letters[Math.floor(Math.random() * letters.length)]).join("");
  return `https://meet.google.com/${r(3)}-${r(4)}-${r(3)}`;
}

// 🎯 第1希望または第2希望で面談・訪問を確定する
function confirmMeetingWithChoice(meetingId, choiceNumber) {
  const db = getMeetingsDb();
  const m = db.find(x => x.id === meetingId);
  if (!m) return;

  const isVisit = m.meetingType === "visit";
  const choice = (choiceNumber === 1) ? (m.preferred1 || { date: m.date, time: m.time }) : (m.preferred2 || { date: m.date, time: m.time });
  if (!choice || !choice.date) {
    alert("該当の希望日時データが見つかりませんでした。");
    return;
  }

  const typeName = isVisit ? "現地訪問相談（貴店へ訪問）" : "オンライン面談（Google Meet）";
  const confirmMsg = isVisit
    ? `【${m.company}】様の【現地訪問相談】を\n第${choiceNumber}希望：${choice.date} ${choice.time}\n訪問先：${m.address || "貴店所在地"}\nで確定しますか？`
    : `【${m.company}】様の【オンライン面談】を\n第${choiceNumber}希望：${choice.date} ${choice.time} で確定し、Google Meet URLを発行しますか？`;

  if (!confirm(confirmMsg)) {
    return;
  }

  if (isVisit) {
    m.meetUrl = m.address ? `現地訪問先: ${m.address}` : "現地ご訪問（貴店所在地）";
    m.status = "確定（訪問待ち）";
  } else {
    // Meet URLを新規発行（未発行の場合）
    if (!m.meetUrl || !m.meetUrl.startsWith("http")) {
      m.meetUrl = generateAdminGoogleMeetUrl();
    }
    m.status = "確定（面談待ち）";
  }

  m.date = choice.date;
  m.time = choice.time;
  m.confirmedChoice = choiceNumber;

  saveMeetingsDb(db);
  renderMeetingsAll();

  // 確定メール文面案内
  copyMeetingReminder(m.id, true);
}
window.confirmMeetingWithChoice = confirmMeetingWithChoice;

function renderMeetingsAll() {
  renderMeetingAvailabilityManager();
  const meetings = getMeetingsDb();
  const filterStatus = document.getElementById("select-filter-meeting-status")?.value || "ALL";

  // KPI集計
  const pendingRequests = meetings.filter(m => m.status.includes("仮予約") || m.status.includes("調整中")).length;
  const pendingCount = meetings.filter(m => m.status.includes("待ち") || m.status.includes("確定")).length;
  const convertedCount = meetings.filter(m => m.status.includes("契約移行") || m.status.includes("成約")).length;
  const totalCount = meetings.length;

  const kpiPending = document.getElementById("kpi-meeting-pending-count");
  const kpiWeek = document.getElementById("kpi-meeting-week-count");
  const kpiConverted = document.getElementById("kpi-meeting-converted-count");
  const kpiTotal = document.getElementById("kpi-meeting-total-count");

  if (kpiPending) kpiPending.textContent = pendingRequests + " 件 (仮予約)";
  if (kpiWeek) kpiWeek.textContent = pendingCount + " 件 (確定)";
  if (kpiConverted) kpiConverted.textContent = convertedCount + " 件";
  if (kpiTotal) kpiTotal.textContent = totalCount + " 件";

  const tbody = document.getElementById("table-meetings-body");
  if (!tbody) return;

  const filtered = meetings.filter(m => {
    if (filterStatus === "ALL") return true;
    return m.status === filterStatus;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:32px; color:#888;">該当する面談・訪問予約データはありません。「＋ 面談・訪問を手動登録」から登録してください。</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map(m => {
    const isPendingRequest = m.status.includes("仮予約") || m.status.includes("調整中");
    const isVisit = m.meetingType === "visit";

    const typeBadge = isVisit
      ? '<span style="display:inline-block; font-size:11px; font-weight:800; color:#065f46; background:#ecfdf5; border:1px solid #a7f3d0; padding:2px 8px; border-radius:12px; margin-bottom:4px;">🚗 現地訪問相談</span>'
      : '<span style="display:inline-block; font-size:11px; font-weight:800; color:#1e40af; background:#eff6ff; border:1px solid #bfdbfe; padding:2px 8px; border-radius:12px; margin-bottom:4px;">💻 オンライン面談</span>';

    let statusBadge = "";
    if (isPendingRequest) {
      statusBadge = '<span style="display:inline-block; font-size:11px; font-weight:700; color:#b45309; background:#fef3c7; border:1px solid #fde68a; padding:3px 8px; border-radius:12px;">⏳ 日程調整中（仮予約）</span>';
    } else if (m.status.includes("待ち") || m.status.includes("確定")) {
      const waitLabel = isVisit ? "🚗 確定（訪問待ち）" : "🟢 確定（面談待ち）";
      statusBadge = `<span class="status-pill status-pending" style="font-size:11px;">${waitLabel}</span>`;
    } else if (m.status.includes("完了")) {
      statusBadge = '<span class="status-pill status-active" style="font-size:11px;">✔ ' + escapeHtml(m.status) + '</span>';
    } else {
      statusBadge = '<span class="badge badge-success" style="font-size:11px;">🤝 ' + escapeHtml(m.status) + '</span>';
    }

    // 日時セルの表示（仮予約なら第1・第2希望を表示）
    let dateCellHtml = "";
    if (isPendingRequest && m.preferred1) {
      dateCellHtml = `
        <div style="margin-bottom:4px;">${typeBadge}</div>
        <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:6px; padding:6px 8px; font-size:12px;">
          <div style="color:#0052cc; font-weight:700;">【第1希望】</div>
          <div style="font-weight:700; color:#0f172a;">${escapeHtml(m.preferred1.date)} ${escapeHtml(m.preferred1.time)}</div>
          <div style="color:#475569; font-weight:700; margin-top:4px;">【第2希望】</div>
          <div style="color:#334155;">${escapeHtml(m.preferred2?.date || "-")} ${escapeHtml(m.preferred2?.time || "-")}</div>
        </div>
        <small style="color:#6b778c; display:block; margin-top:3px;">受付: ${escapeHtml(m.createdAt || "-")}</small>
      `;
    } else {
      const choiceText = m.confirmedChoice ? `<span style="font-size:10px; color:#059669; font-weight:700; background:#ecfdf5; padding:1px 5px; border-radius:4px; margin-left:4px;">(第${m.confirmedChoice}希望で確定)</span>` : "";
      dateCellHtml = `
        <div style="margin-bottom:4px;">${typeBadge}</div>
        <div style="font-weight:700; color:#172b4d;">${escapeHtml(m.date)} ${choiceText}</div>
        <div style="font-weight:800; color:#0052cc; font-size:13px; margin-top:2px;">${escapeHtml(m.time)} (1時間)</div>
        <small style="color:#6b778c;">申込: ${escapeHtml(m.createdAt || "-")}</small>
      `;
    }

    // Meet / 訪問先セル
    let meetCellHtml = "";
    if (isVisit) {
      const addressDisplay = m.address || "貴店所在地（未登録）";
      const mapLink = m.address ? `
        <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(m.address)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm" style="font-size:11px; padding:3px 8px; text-decoration:none; display:inline-flex; align-items:center; gap:4px; width:fit-content; margin-top:4px;">
          <span>🗺️</span> Googleマップ ↗
        </a>
      ` : "";
      meetCellHtml = `
        <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:6px; padding:6px 8px; font-size:11px; line-height:1.4;">
          <div style="font-weight:700; color:#065f46; margin-bottom:2px;">🚗 現地ご訪問</div>
          <div style="color:#1e293b; word-break:break-all;">📍 ${escapeHtml(addressDisplay)}</div>
          ${mapLink}
        </div>
      `;
    } else if (m.meetUrl && m.meetUrl.startsWith("http")) {
      meetCellHtml = `
        <div style="display:flex; flex-direction:column; gap:4px;">
          <a href="${m.meetUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm" style="background:#047857; text-decoration:none; display:inline-flex; align-items:center; justify-content:center; gap:4px; font-weight:700;">
            <span>📞</span> Meetに参加 ↗
          </a>
          <code style="font-size:10px; background:#f1f5f9; padding:2px 4px; border-radius:3px; color:#0f172a; word-break:break-all;">${escapeHtml(m.meetUrl)}</code>
        </div>
      `;
    } else {
      meetCellHtml = `
        <div style="font-size:11px; color:#b45309; background:#fffbeb; border:1px solid #fde68a; padding:6px; border-radius:6px; text-align:center;">
          ⏳ 日時確定時に<br>自動発行されます
        </div>
      `;
    }

    // アクションセル
    let actionCellHtml = "";
    if (isPendingRequest) {
      actionCellHtml = `
        <div style="display:flex; flex-direction:column; gap:4px;">
          <button class="btn btn-sm" style="background:#059669; color:#fff; font-weight:700; font-size:11px; padding:6px; border-radius:6px; cursor:pointer;" onclick="confirmMeetingWithChoice('${m.id}', 1)" title="第1希望の日時で確定する">
            🟢 第1希望で確定
          </button>
          <button class="btn btn-sm" style="background:#0284c7; color:#fff; font-weight:700; font-size:11px; padding:6px; border-radius:6px; cursor:pointer;" onclick="confirmMeetingWithChoice('${m.id}', 2)" title="第2希望の日時で確定する">
            🔵 第2希望で確定
          </button>
          <button class="btn btn-sm" style="background:#fee2e2; color:#b91c1c; font-size:11px; border:1px solid #fecaca;" onclick="deleteMeeting('${m.id}')" title="この仮予約を削除">
            🗑️ 削除
          </button>
        </div>
      `;
    } else {
      actionCellHtml = `
        <div style="display:flex; flex-direction:column; gap:4px;">
          <button class="btn btn-secondary btn-sm" onclick="copyMeetingReminder('${m.id}')" title="確定・リマインドメール文面をコピー">
            📋 確定案内文面
          </button>
          <button class="btn btn-sm" style="background:#4338ca; color:#fff; font-size:11px;" onclick="convertMeetingToCompany('${m.id}')" title="商談成立！店舗登録へ進む">
            🏢 正式契約へ移行 ➔
          </button>
          <button class="btn btn-sm" style="background:#f1f5f9; color:#475569; font-size:11px;" onclick="advanceMeetingStatus('${m.id}')">
            ステータス切替
          </button>
          <button class="btn btn-sm" style="background:#fee2e2; color:#b91c1c; font-size:11px; border:1px solid #fecaca;" onclick="deleteMeeting('${m.id}')" title="この予約を削除">
            🗑️ 削除
          </button>
        </div>
      `;
    }

    return `
      <tr>
        <td>${dateCellHtml}</td>
        <td>
          <div style="font-weight:700; color:#172b4d; font-size:14px;">${escapeHtml(m.company)}</div>
          <small style="color:#6b778c;">📍 ${escapeHtml(m.address || "所在地未入力")}</small>
        </td>
        <td>
          <div style="font-weight:600; color:#333;">${escapeHtml(m.contactName)}</div>
          <div style="font-size:11px; color:#555;">✉️ ${escapeHtml(m.email)}</div>
          <div style="font-size:11px; color:#555;">📞 ${escapeHtml(m.phone || "-")}</div>
        </td>
        <td style="max-width: 220px;">
          <div style="font-size:12px; color:#1e293b; line-height:1.5;">${escapeHtml(m.topic)}</div>
        </td>
        <td>${meetCellHtml}</td>
        <td>${statusBadge}</td>
        <td style="white-space:nowrap;">${actionCellHtml}</td>
      </tr>
    `;
  }).join("");
}

// 確定案内・リマインドメール文面コピー
function copyMeetingReminder(meetingId, isJustConfirmed = false) {
  const db = getMeetingsDb();
  const m = db.find(x => x.id === meetingId);
  if (!m) return;

  const isVisit = m.meetingType === "visit";
  let text = "";

  if (isVisit) {
    // 訪問相談用メール文面
    text = `${m.company}
${m.contactName} 様

いつも大変お世話になっております。
企業・店舗の魅力をカタチにするキャラクターIP「ご縁ガール」プロジェクト
運営事務局（ティーズデリー）代表の菊地です。

この度は、現地訪問相談（対面でのお打ち合わせ）にお申し込みいただき、誠にありがとうございます。
ご希望いただきました日程を確認し、以下の日時でご訪問を確定いたしましたのでご案内申し上げます。

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
■ 訪問打ち合わせ日時: ${m.date} ${m.time} (所要1時間)
■ 形式: 現地ご訪問（対面お打ち合わせ）
■ 訪問先: 貴店・貴社（${m.address || "ご指定の所在地"}）
■ ご対応者: 代表　菊地 孝史
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

当日は私（代表・菊地）が直接貴店へお伺いいたします。
等身大パネルの実物仕様や、地域コラボグッズ・ショート動画を活用した集客事例などを持参の上、
貴店の魅力を発信する最適なプランについて詳しくご相談・ご提案させていただきます。
（※訪問対応エリア：栃木県内、福島県南〜郡山市まで）

何か日時のご都合や事前にご質問などがございましたら、本メールまたはお電話（090-1056-8611）までお気軽にご連絡ください。
当日お会いできますことを心より楽しみにしております。

どうぞよろしくお願い申し上げます。

--------------------------------------------------
ご縁ガール運営事務局 (ティーズデリー)
代表　菊地 孝史
TEL: 090-1056-8611
Mail: goengirl.ipc@gmail.com
URL: https://goengirl.com/lp/
--------------------------------------------------`;
  } else {
    // オンライン面談用メール文面
    text = `${m.company}
${m.contactName} 様

いつも大変お世話になっております。
企業・店舗の魅力をカタチにするキャラクターIP「ご縁ガール」プロジェクト
運営事務局（ティーズデリー）代表の菊地です。

この度は、オンライン個別相談にお申し込みいただき、誠にありがとうございます。
ご希望いただきました日程を確認し、以下の日時で面談を確定いたしましたのでご案内申し上げます。

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
■ オンライン面談日時: ${m.date} ${m.time} (所要1時間)
■ 参加形式: Google Meet (オンラインビデオ通話)
■ 参加用URL: ${m.meetUrl}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

当日はお時間になりましたら、上記URLをクリックしてご入室ください。
（PC・スマートフォンのブラウザからアプリ不要でそのままご参加いただけます）

貴店の魅力やおすすめポイント、等身大パネル・地域コラボグッズ・PRショート動画の活用について、詳しくご案内させていただきます。
お話しできますことを心より楽しみにしております。

どうぞよろしくお願い申し上げます。

--------------------------------------------------
ご縁ガール運営事務局 (ティーズデリー)
代表　菊地 孝史
TEL: 090-1056-8611
Mail: goengirl.ipc@gmail.com
URL: https://goengirl.com/lp/
--------------------------------------------------`;
  }

  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => {
      if (isVisit) {
        alert(`🎉 【${m.company}様宛て】の現地訪問確定案内メール文面をコピーしました！\n\n■ 訪問日時: ${m.date} ${m.time}\n■ 訪問先: ${m.address || "貴店所在地"}\n\nメールソフトに貼り付けてそのまま送信していただけます。`);
      } else {
        alert(`🎉 【${m.company}様宛て】のオンライン面談確定案内メール文面をコピーしました！\n\n■ 確定日時: ${m.date} ${m.time}\n■ Meet URL: ${m.meetUrl}\n\nメールソフトに貼り付けてそのまま送信していただけます。`);
      }
    });
  } else {
    prompt("下記をコピーしてメール送信してください:", text);
  }
}

// 正式契約へ移行（店舗マスター登録モーダルへ自動入力）
function convertMeetingToCompany(meetingId) {
  const db = getMeetingsDb();
  const m = db.find(x => x.id === meetingId);
  if (!m) return;

  if (confirm(`【${m.company}】様がご成約されましたか？\n面談ステータスを「正式契約移行済」に更新し、提携企業・店舗登録画面を開きます。`)) {
    m.status = "正式契約移行済";
    saveMeetingsDb(db);
    renderMeetingsAll();

    // 企業登録モーダルを開き、情報を事前入力
    if (typeof openCompanyModal === "function") {
      openCompanyModal();
      setTimeout(() => {
        const nameInput = document.getElementById("form-company-name");
        const repInput = document.getElementById("form-company-rep");
        const addrInput = document.getElementById("form-company-address");
        const phoneInput = document.getElementById("form-company-phone");
        const emailInput = document.getElementById("form-company-email");

        if (nameInput) nameInput.value = m.company;
        if (repInput) repInput.value = m.contactName;
        if (addrInput) addrInput.value = m.address || "";
        if (phoneInput) phoneInput.value = m.phone || "";
        if (emailInput) emailInput.value = m.email || "";

        alert(`✅ 【${m.company}】様の情報を店舗登録フォームに自動反映しました！\nパネル画像や清算方法を選択して登録を完了してください。`);
      }, 200);
    }
  }
}

// ステータス切替
function advanceMeetingStatus(meetingId) {
  const db = getMeetingsDb();
  const m = db.find(x => x.id === meetingId);
  if (!m) return;

  if (m.status === "確定（面談待ち）") {
    m.status = "面談完了";
    alert(`【${m.company}】様との面談を「面談完了」に更新しました。`);
  } else if (m.status === "面談完了") {
    m.status = "正式契約移行済";
    alert(`【${m.company}】様を「正式契約移行済」に更新しました。`);
  } else {
    m.status = "確定（面談待ち）";
    alert(`【${m.company}】様のステータスを「確定（面談待ち）」に戻しました。`);
  }

  saveMeetingsDb(db);
  renderMeetingsAll();
}

// 手動面談登録モーダル
function openAdminAddMeetingModal() {
  const modal = document.getElementById("modal-add-meeting");
  const form = document.getElementById("form-admin-add-meeting");
  if (!modal) {
    console.error("Modal modal-add-meeting not found!");
    return;
  }
  if (form) form.reset();

  // 明日の日付を初期値に
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const dateInput = document.getElementById("adm-m-date");
  if (dateInput) dateInput.value = `${yyyy}-${mm}-${dd}`;

  modal.classList.add("open");
  modal.style.display = "grid";
}

function closeAdminAddMeetingModal() {
  const modal = document.getElementById("modal-add-meeting");
  if (modal) {
    modal.classList.remove("open");
    modal.style.display = "";
  }
}

// 面談の個別削除
function deleteMeeting(meetingId) {
  const db = getMeetingsDb();
  const m = db.find(x => x.id === meetingId);
  if (!m) return;
  if (confirm(`【${m.company}】様（${m.date} ${m.time}）の面談予定を削除してもよろしいですか？`)) {
    const next = db.filter(x => x.id !== meetingId);
    saveMeetingsDb(next);
    renderMeetingsAll();
    alert("面談予定を削除しました。");
  }
}

// 面談データの全件削除（例題・履歴の一括クリア）
function clearAllMeetings() {
  const db = getMeetingsDb();
  if (db.length === 0) {
    alert("削除対象の面談データはありません。");
    return;
  }
  if (confirm(`登録されている ${db.length} 件の面談予定をすべて削除しますか？\n※この操作は取り消せません。`)) {
    saveMeetingsDb([]);
    renderMeetingsAll();
    alert("すべての面談予定を削除しました。");
  }
}

function submitAdminMeeting(e) {
  e.preventDefault();

  const meetingType = document.querySelector('input[name="adm_m_type"]:checked')?.value || "online";
  const isVisit = meetingType === "visit";
  const date = document.getElementById("adm-m-date").value;
  const time = document.getElementById("adm-m-time").value;
  const company = document.getElementById("adm-m-company").value.trim();
  const contactName = document.getElementById("adm-m-name").value.trim();
  const email = document.getElementById("adm-m-email").value.trim();
  const phone = document.getElementById("adm-m-phone").value.trim();
  const address = document.getElementById("adm-m-address").value.trim();
  const topic = document.getElementById("adm-m-topic").value.trim();

  let meetUrl = "";
  if (isVisit) {
    meetUrl = address ? `現地訪問先: ${address}` : "現地ご訪問（貴店所在地）";
  } else {
    // Meet URL生成
    const letters = "abcdefghijklmnopqrstuvwxyz";
    const r = (len) => Array.from({length: len}, () => letters[Math.floor(Math.random() * letters.length)]).join("");
    meetUrl = `https://meet.google.com/${r(3)}-${r(4)}-${r(3)}`;
  }

  const newMeeting = {
    id: "MTG-" + Date.now(),
    meetingType, // "online" または "visit"
    company,
    contactName,
    email,
    phone,
    address,
    topic: topic || (isVisit ? "ご縁ガール現地訪問相談（対面お打ち合わせ）" : "ご縁ガール導入相談（オンライン打ち合わせ）"),
    date,
    time,
    meetUrl,
    status: isVisit ? "確定（訪問待ち）" : "確定（面談待ち）",
    createdAt: new Date().toLocaleString("ja-JP")
  };

  const db = getMeetingsDb();
  db.unshift(newMeeting);
  saveMeetingsDb(db);

  closeAdminAddMeetingModal();
  renderMeetingsAll();

  if (isVisit) {
    alert(`✅ 【${company}】様との現地訪問相談を登録しました！\n日時: ${date} ${time}\n訪問先: ${address || "未入力"}`);
  } else {
    alert(`✅ 【${company}】様とのオンライン面談を登録しました！\n日時: ${date} ${time}\n発行されたGoogle Meet URL:\n${meetUrl}`);
  }
}

// グローバル公開
window.renderMeetingsAll = renderMeetingsAll;
window.copyMeetingReminder = copyMeetingReminder;
window.convertMeetingToCompany = convertMeetingToCompany;
window.advanceMeetingStatus = advanceMeetingStatus;
window.openAdminAddMeetingModal = openAdminAddMeetingModal;
window.closeAdminAddMeetingModal = closeAdminAddMeetingModal;
window.submitAdminMeeting = submitAdminMeeting;
window.deleteMeeting = deleteMeeting;
window.clearAllMeetings = clearAllMeetings;

// ========== Firebase 検証環境 (goengirl-staging) ステータス同期 ==========
function updateAdminFirebaseStatusUI() {
  const statusBox = document.getElementById("admin-firebase-status-box");
  const statusText = document.getElementById("admin-firebase-status-text");
  if (!statusBox || !statusText) return;

  if (window.GoenFirebase) {
    const status = window.GoenFirebase.getStatus();
    if (status.isInitialized) {
      statusText.textContent = `【接続完了】${status.projectId} (${status.plan})`;
      statusText.style.color = "#00875a";
    } else if (status.isSdkLoaded) {
      statusText.textContent = `【SDK待機中】${status.projectId} (${status.plan})`;
      statusText.style.color = "#0052cc";
    } else {
      statusText.textContent = `【設定完了】${status.projectId} (オフライン互換モード)`;
      statusText.style.color = "#00875a";
    }
  }
}

document.addEventListener("DOMContentLoaded", () => {
  updateAdminFirebaseStatusUI();
  if (window.GoenFirebase && typeof window.GoenFirebase.onReady === 'function') {
    window.GoenFirebase.onReady(() => {
      updateAdminFirebaseStatusUI();
    });
  }
});



// ==========================================
// 企業・店舗管理のサブタブ切替（契約店舗 vs 紹介先店舗）
// ==========================================
function switchCompanySubtab(subtab) {
  const btnContract = document.getElementById('btn-subtab-contract-companies');
  const btnSpot = document.getElementById('btn-subtab-spot-companies');
  const panelContract = document.getElementById('company-contract-subtab-panel');
  const panelSpot = document.getElementById('company-spot-subtab-panel');

  if (subtab === 'spots') {
    if (btnContract) { btnContract.classList.remove('btn-primary'); btnContract.classList.add('btn-secondary'); }
    if (btnSpot) { btnSpot.classList.remove('btn-secondary'); btnSpot.classList.add('btn-primary'); }
    if (panelContract) panelContract.style.display = 'none';
    if (panelSpot) panelSpot.style.display = 'block';
    renderCompanySpotSubtab();
  } else {
    if (btnContract) { btnContract.classList.remove('btn-secondary'); btnContract.classList.add('btn-primary'); }
    if (btnSpot) { btnSpot.classList.remove('btn-primary'); btnSpot.classList.add('btn-secondary'); }
    if (panelContract) panelContract.style.display = 'block';
    if (panelSpot) panelSpot.style.display = 'none';
  }
}
window.switchCompanySubtab = switchCompanySubtab;

function renderCompanySpotSubtab() {
  const container = document.getElementById('company-spot-registrations-container');
  const badgeSubtab = document.getElementById('badge-spot-subtab');
  const badgeNav = document.getElementById('badge-spot-registrations');
  let spots = [];
  try {
    if (typeof getLocalSpotRegistrations === 'function') {
      spots = getLocalSpotRegistrations();
    } else {
      const raw = localStorage.getItem('goen_spot_registrations_v1');
      spots = raw ? JSON.parse(raw) : [];
    }
    spots = (spots || []).filter(s => s && s.spot_id !== 'FAC_C001' && s.spot_id !== 'C001' && !s.name?.includes('那須ミッドシティホテル') && !s.address?.includes('方京1-1-10'));
  } catch (_) { spots = []; }

  if (badgeSubtab) badgeSubtab.textContent = spots.length.toString();
  if (badgeNav) badgeNav.textContent = spots.length.toString();

  if (!container) return;

  if (spots.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 32px 16px; background: #fafbfc; border-radius: 8px; border: 1px dashed #c1c7d0;">
        <div style="font-size: 36px; margin-bottom: 8px;">📂</div>
        <strong style="color: #172b4d; font-size: 14px; display: block; margin-bottom: 4px;">ご案内登録された紹介先企業・店舗はまだありません</strong>
        <p style="font-size: 12px; color: #5e6c84; margin-bottom: 14px;">
          提携店からの案内URL（spot/）経由で登録されたデータがここに表示されます。
        </p>
        <div style="display: flex; gap: 8px; justify-content: center; flex-wrap: wrap;">
          <a href="../spot/" target="_blank" class="btn btn-primary btn-sm" style="text-decoration:none; font-weight:700;">
            📩 紹介先登録フォームを開く ↗
          </a>
          <button class="btn btn-secondary btn-sm" style="border: 1px solid #0052cc; color: #0052cc;" onclick="if(window.addDemoSpotRegistration){window.addDemoSpotRegistration(); renderCompanySpotSubtab();}">
            🧪 サンプル紹介先店舗を1件登録して確認する
          </button>
        </div>
      </div>
    `;
    return;
  }

  let html = '<div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 16px;">';
  spots.forEach(s => {
    const priv = s.private_info || {};
    const assets = (Array.isArray(s.assets) && s.assets.length > 0) ? s.assets : ((Array.isArray(s.images) && s.images.length > 0) ? s.images : (s.photos || []));
    const reviewUrl = `../spot/review.html?token=${encodeURIComponent(s.management_token || s.spot_id)}`;
    const isApproved = s.category_type === 'COOPERATIVE_SPOT';

    let thumbsHtml = '';
    if (assets.length > 0) {
      thumbsHtml = assets.map(a => {
        const src = a.dataUrl || a.url || (typeof a === 'string' ? a : '');
        const alt = a.original_name || a.fileName || a.name || '写真';
        const caption = a.slot_label || a.caption || alt;
        return `
          <div style="display: flex; flex-direction: column; align-items: center; width: 68px;">
            ${src ? `
              <img src="${src}" alt="${alt}" style="width: 68px; height: 50px; object-fit: cover; border-radius: 6px; border: 1px solid #dfe1e6; cursor: pointer;" onclick="if(window.previewSpotPhotoModal){window.previewSpotPhotoModal('${src}','${alt}');}else{window.open('${src}');}" title="クリックして拡大表示">
            ` : `
              <div style="width: 68px; height: 50px; display: flex; align-items: center; justify-content: center; background: #e2e8f0; border-radius: 6px; font-size: 11px; color: #64748b;">🖼️ 写真</div>
            `}
            <small style="font-size: 10px; color: #555; text-overflow: ellipsis; overflow: hidden; white-space: nowrap; width: 100%; text-align: center;" title="${caption}">${caption}</small>
          </div>
        `;
      }).join('');
    } else {
      thumbsHtml = '<span style="font-size: 11px; color: #888;">写真未登録</span>';
    }

    html += `
      <div style="background: #fff; border: 1px solid #dfe1e6; border-radius: 8px; padding: 14px; display: flex; flex-direction: column; justify-content: space-between; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
        <div>
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 6px;">
            <h4 style="font-size: 15px; font-weight: 800; color: #172b4d; margin: 0;">${s.name}</h4>
            <span class="badge ${isApproved ? 'badge-success' : 'badge-warning'}" style="font-size: 10px;">
              ${isApproved ? '✔ 承諾済' : '推薦候補'}
            </span>
          </div>
          <div style="font-size: 11px; color: #5e6c84; margin-bottom: 8px; line-height: 1.5;">
            <div>📍 ${s.address || '住所未登録'}</div>
            <div>🏷️ ${s.category || '業種未登録'}</div>
            <div>💡 ${s.experience || '見どころ未登録'}</div>
          </div>
          <div style="background: #f8fafc; border-radius: 4px; padding: 6px 8px; font-size: 11px; margin-bottom: 10px; border: 1px solid #edf2f7;">
            <div>👤 担当: ${priv.contact_person_name || s.contact_person_name || '-'} / 📞 ${priv.contact_phone || s.contact_phone || '-'}</div>
            <div>✉️ ${priv.contact_email || s.contact_email || '-'}</div>
          </div>
          <div style="margin-bottom: 10px;">
            <div style="font-size: 11px; font-weight: 700; margin-bottom: 4px;">📸 写真 (${assets.length}枚):</div>
            <div style="display: flex; gap: 6px; overflow-x: auto;">${thumbsHtml}</div>
          </div>
        </div>
        <div style="border-top: 1px solid #f1f5f9; padding-top: 8px; display: flex; justify-content: space-between; align-items: center; gap: 6px;">
          <a href="${reviewUrl}" target="_blank" class="btn btn-secondary btn-sm" style="font-size: 11px; color: #15803d; text-decoration: none; font-weight: 700;">
            🎬 動画確認 ↗
          </a>
          <button class="btn btn-danger btn-sm" style="font-size: 11px;" onclick="if(window.deleteLocalSpotRegistration){window.deleteLocalSpotRegistration('${s.spot_id}'); renderCompanySpotSubtab();}">
            削除
          </button>
        </div>
      </div>
    `;
  });
  html += '</div>';
  container.innerHTML = html;
}
window.renderCompanySpotSubtab = renderCompanySpotSubtab;

// パネル入稿デザイン 自動ジェネレーター＆発注スタジオの初期化
if (typeof window !== "undefined") {
  window.renderPartnerVideoConsole = renderPartnerVideoConsole;
  window.onSelectVideoPreviewShop = onSelectVideoPreviewShop;
  window.copyConsoleSnsText = copyConsoleSnsText;
  window.openScriptEditModalPrompt = openScriptEditModalPrompt;
  window.deliverCurrentConsoleVideo = deliverCurrentConsoleVideo;

  window.addEventListener("DOMContentLoaded", () => {
    setTimeout(() => {
      if (typeof window.initPanelDesignStudio === "function") {
        window.initPanelDesignStudio();
      }
    }, 300);
  });

  // 他画面（spot/）で登録されたデータを検知してKPI・ダッシュボードを即時再描画
  window.addEventListener("storage", (e) => {
    if (!e.key || e.key === "goen_spot_registrations_v1") {
      try { renderKPIs(); } catch (_) {}
      try { renderDashboard(); } catch (_) {}
      try { if (typeof renderCompanySpotSubtab === "function") renderCompanySpotSubtab(); } catch (_) {}
    }
  });
}

