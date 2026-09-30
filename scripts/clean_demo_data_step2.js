/**
 * clean_demo_data_step2.js
 * 提携企業・店舗パートナー連携コンソール および 全国サプライチェーン＆就労支援マスター管理 の
 * 残存例題・デモデータ・ハードコード選択肢を完全クリーンアップするスクリプト
 */

const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');

// ============================================================================
// 1. admin/admin.js のサプライチェーンマスター例題完全削除 ＆ パートナー店舗動的化
// ============================================================================
const adminJsPath = path.join(rootDir, 'admin', 'admin.js');
let adminJs = fs.readFileSync(adminJsPath, 'utf8');

// DEFAULT_SUPPLY_CHAIN_DATA を完全クリーンに
const cleanDefaultSupplyChain = `const DEFAULT_SUPPLY_CHAIN_DATA = {
  facilities: [],
  suppliers: [],
  orders: []
};`;

const scStart = adminJs.indexOf('const DEFAULT_SUPPLY_CHAIN_DATA = {');
const scEnd = adminJs.indexOf('function getSupplyChainDb()');

if (scStart !== -1 && scEnd !== -1) {
  adminJs = adminJs.slice(0, scStart) + cleanDefaultSupplyChain + '\n\n' + adminJs.slice(scEnd);
} else {
  console.error('Failed to locate DEFAULT_SUPPLY_CHAIN_DATA in admin.js');
}

// getSupplyChainDb を強化（既存キャッシュ内の例題 fac_01〜05, sup_01〜03, ord_c001〜003 も完全消去）
const cleanGetSupplyChainDb = `function getSupplyChainDb() {
  try {
    const raw = localStorage.getItem(SUPPLY_CHAIN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        let changed = false;
        // 例題就労支援施設（fac_01〜fac_05等）を排除
        if (Array.isArray(parsed.facilities)) {
          const before = parsed.facilities.length;
          parsed.facilities = parsed.facilities.filter(f => f && f.id && !f.id.startsWith("fac_"));
          if (parsed.facilities.length !== before) changed = true;
        } else {
          parsed.facilities = [];
        }
        // 例題発注業者（sup_01〜sup_03等）を排除
        if (Array.isArray(parsed.suppliers)) {
          const before = parsed.suppliers.length;
          parsed.suppliers = parsed.suppliers.filter(s => s && s.id && !s.id.startsWith("sup_"));
          if (parsed.suppliers.length !== before) changed = true;
        } else {
          parsed.suppliers = [];
        }
        // 例題注文データを排除
        if (Array.isArray(parsed.orders)) {
          const before = parsed.orders.length;
          parsed.orders = parsed.orders.filter(o => o && o.id && !["ord_c001", "ord_c002", "ord_c003"].includes(o.id));
          if (parsed.orders.length !== before) changed = true;
        } else {
          parsed.orders = [];
        }
        if (changed) {
          localStorage.setItem(SUPPLY_CHAIN_STORAGE_KEY, JSON.stringify(parsed));
        }
        return parsed;
      }
    }
  } catch (e) {
    console.warn("Error loading supply chain DB:", e);
  }
  return JSON.parse(JSON.stringify(DEFAULT_SUPPLY_CHAIN_DATA));
}`;

const getScStart = adminJs.indexOf('function getSupplyChainDb() {');
const getScEnd = adminJs.indexOf('function saveSupplyChainDb(db) {');

if (getScStart !== -1 && getScEnd !== -1) {
  adminJs = adminJs.slice(0, getScStart) + cleanGetSupplyChainDb + '\n\n' + adminJs.slice(getScEnd);
} else {
  console.error('Failed to locate getSupplyChainDb in admin.js');
}

// openPoModal の安全ガード（0件時エラー防止）
const cleanOpenPoModal = `// 4. 発注指示書プレビューモーダル
function openPoModal(orderId) {
  const modal = document.getElementById("modal-view-po");
  const container = document.getElementById("po-preview-content");
  if (!modal || !container) return;

  const db = getSupplyChainDb();
  const ord = db.orders.find(o => o.id === orderId);
  if (!ord) {
    container.innerHTML = '<div style="text-align:center; padding:32px; color:#64748b;">対象の発注データが見つかりません。</div>';
    modal.classList.add("active");
    return;
  }
  const fac = db.facilities.find(f => f.id === ord.facilityId) || { name: ord.facilityName || "未指定の就労支援施設", email: "-", phone: "-" };
  const supGoods = db.suppliers.find(s => s.category.includes("グッズ")) || { name: "提携グッズ製造工場", email: "order@factory-example.com" };`;

const poStart = adminJs.indexOf('// 4. 発注指示書プレビューモーダル\nfunction openPoModal(orderId) {');
const poStartAlt = adminJs.indexOf('function openPoModal(orderId) {');
const poEnd = adminJs.indexOf('container.innerHTML = `\n    <div style="background:#fff;');

const actualPoStart = poStart !== -1 ? poStart : poStartAlt;
if (actualPoStart !== -1 && poEnd !== -1) {
  adminJs = adminJs.slice(0, actualPoStart) + cleanOpenPoModal + '\n\n  ' + adminJs.slice(poEnd);
}

// getPartnerDb を修正（C001依存を解除し、キャッシュの例題も除去）
const cleanGetPartnerDb = `function getPartnerDb() {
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
}`;

const partnerDbStart = adminJs.indexOf('function getPartnerDb() {');
const partnerDbEnd = adminJs.indexOf('function savePartnerDb(db) {');

if (partnerDbStart !== -1 && partnerDbEnd !== -1) {
  adminJs = adminJs.slice(0, partnerDbStart) + cleanGetPartnerDb + '\n\n' + adminJs.slice(partnerDbEnd);
}

// 提携店舗セレクトボックスを動的生成する populatePartnerShopSelects を追加
const dynamicSelectMethod = `// 提携店舗セレクトボックス（納品フィルター＆納品先選択）を実データから動的に生成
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
      opts += \`<option value="\${escapeHtml(id)}">\${escapeHtml(name)} (\${escapeHtml(id)})</option>\`;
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
        opts += \`<option value="\${escapeHtml(id)}">\${escapeHtml(name)} (\${escapeHtml(id)})</option>\`;
      });
      targetSelect.innerHTML = opts;
    }
  }
}

function renderAdminPartnerPortal() {
  populatePartnerShopSelects();
  renderAdminPartnerInquiries();
  renderAdminPartnerRequests();
  renderAdminDeliveries();
}`;

const renderPortalStart = adminJs.indexOf('function renderAdminPartnerPortal() {');
const renderPortalEnd = adminJs.indexOf('// 1. 店舗問い合わせ対応キュー');

if (renderPortalStart !== -1 && renderPortalEnd !== -1) {
  adminJs = adminJs.slice(0, renderPortalStart) + dynamicSelectMethod + '\n\n' + adminJs.slice(renderPortalEnd);
}

fs.writeFileSync(adminJsPath, adminJs, 'utf8');
console.log('✅ admin/admin.js updated (Supply chain & Partner portal cleaned)');

// ============================================================================
// 2. admin/index.html のハードコードされた店舗選択肢の撤去
// ============================================================================
const adminHtmlPath = path.join(rootDir, 'admin', 'index.html');
let adminHtml = fs.readFileSync(adminHtmlPath, 'utf8');

// select-filter-delivery-shop からハードコードされた C001, C002, C003 を撤去
adminHtml = adminHtml.replace(
  /<select id="select-filter-delivery-shop"[\s\S]*?<\/select>/,
  `<select id="select-filter-delivery-shop" style="font-size: 12px; padding: 4px 8px; border: 1px solid var(--admin-line); border-radius: 4px;">\n                <option value="ALL">すべての店舗</option>\n              </select>`
);

// deliv-target-shop からハードコードされた C001, C002, C003 を撤去
adminHtml = adminHtml.replace(
  /<select id="deliv-target-shop" required[\s\S]*?<\/select>/,
  `<select id="deliv-target-shop" required style="width: 100%; font-size: 13px; padding: 6px;">\n                <option value="" disabled selected>店舗を選択してください</option>\n              </select>`
);

// プレースホルダーの例題感を改善
adminHtml = adminHtml.replace(
  'placeholder="例: 【那須塩原駅徒歩3分】那須ミッドシティホテルへようこそ🌸"',
  'placeholder="例: 【駅徒歩3分】公式コラボ店舗へようこそ🌸"'
);

adminHtml = adminHtml.replace(
  'placeholder="#ご縁ガール #那須ミッドシティホテル #狩野みるく #那須塩原"',
  'placeholder="#ご縁ガール #提携店舗 #公式キャラクター #地域PR"'
);

fs.writeFileSync(adminHtmlPath, adminHtml, 'utf8');
console.log('✅ admin/index.html updated (Removed hardcoded sample shop options)');

console.log('\n🎉 追加の例題クリーンアップが正常に完了しました！');
