const fs = require('fs');
const path = require('path');

const adminJsPath = path.join(__dirname, '../admin/admin.js');
let adminJs = fs.readFileSync(adminJsPath, 'utf8');

// 1. deletedIds による無差別データ消去の廃止
// load() 内で、保存されている parsed.companies を勝手に deletedIds で消さない
const oldLoadBlock = `    // 1. Try permanent storage first
    try {
      const stored = localStorage.getItem(this.storageKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && Array.isArray(parsed.companies)) {
          parsed.companies = parsed.companies.filter(c => !deletedIds.includes(c.id));
          parsed.panels = (parsed.panels || []).filter(p => !deletedIds.includes(p.companyId));
          parsed.payments = (parsed.payments || []).filter(p => !deletedIds.includes(p.companyId));
          parsed.companies = parsed.companies.map(cleanAndSanitizeCompany);
          this.save(parsed);
          return parsed;
        }
      }
    } catch (e) {
      console.error("Error loading permanent store", e);
    }`;

const newLoadBlock = `    // 1. Try permanent storage first
    try {
      const stored = localStorage.getItem(this.storageKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && Array.isArray(parsed.companies) && parsed.companies.length > 0) {
          // 保存済み企業データを破損させず安全にサニタイズ
          parsed.companies = parsed.companies.map(cleanAndSanitizeCompany);
          // バックアップも更新
          try { localStorage.setItem("goen_girl_admin_db_backup", stored); } catch (_) {}
          return parsed;
        }
      }
    } catch (e) {
      console.error("Error loading permanent store", e);
    }`;

if (adminJs.includes(oldLoadBlock)) {
  adminJs = adminJs.replace(oldLoadBlock, newLoadBlock);
}

// 2. ID採番ロジックの改善（衝突防止＆最大値+1）
const oldNewId = `const newId = "C" + String(store.data.companies.length + 1).padStart(3, "0");`;
const newNewId = `// 既存IDと絶対に重複しないよう、数値最大値+1で安全採番
        const existingNums = store.data.companies.map(c => parseInt(c.id.replace(/\\D/g, ""), 10)).filter(n => !isNaN(n));
        const maxNum = existingNums.length > 0 ? Math.max(...existingNums) : 1;
        const newId = "C" + String(maxNum + 1).padStart(3, "0");
        
        // deletedIds に万一含まれていた場合は解除
        try {
          let delIds = JSON.parse(localStorage.getItem("goen_girl_deleted_company_ids") || "[]");
          delIds = delIds.filter(id => id !== newId);
          localStorage.setItem("goen_girl_deleted_company_ids", JSON.stringify(delIds));
        } catch (_) {}`;

if (adminJs.includes(oldNewId)) {
  adminJs = adminJs.replace(oldNewId, newNewId);
}

// 3. 新規登録時および編集保存時に、店舗マイページDB (partnerStore / goen_girl_partner_db) にも自動完全同期
const oldSaveAndClose = `      store.save();
      closeModal();
      renderAll();`;

const newSaveAndClose = `      // 店舗マイページ (partnerStore) にも自動同期してデータ乖離を防止
      try {
        const rawPdb = localStorage.getItem("goen_girl_partner_db");
        const pdb = rawPdb ? JSON.parse(rawPdb) : {};
        const targetSyncId = editId || newId;
        if (!pdb[targetSyncId]) {
          pdb[targetSyncId] = {
            info: {
              id: targetSyncId,
              name: formData.name,
              industry: formData.industry,
              representative: formData.representative,
              phone: formData.phone,
              email: formData.email,
              address: formData.address,
              character: formData.character,
              characterImg: formData.characterImg,
              costume: \`\${formData.character} 店舗専用衣装\`,
              plan: "PR動画月4本プラン + 等身大パネル",
              status: formData.status
            },
            deliveries: [],
            neighbors: [],
            inquiries: [],
            reservations: [],
            requests: []
          };
        } else {
          Object.assign(pdb[targetSyncId].info, {
            name: formData.name,
            industry: formData.industry,
            representative: formData.representative,
            phone: formData.phone,
            email: formData.email,
            address: formData.address,
            character: formData.character,
            characterImg: formData.characterImg,
            status: formData.status
          });
        }
        localStorage.setItem("goen_girl_partner_db", JSON.stringify(pdb));
      } catch (err) {
        console.warn("partnerDb sync skipped:", err);
      }

      store.save();
      closeModal();
      renderAll();`;

if (adminJs.includes(oldSaveAndClose)) {
  adminJs = adminJs.replace(oldSaveAndClose, newSaveAndClose);
}

fs.writeFileSync(adminJsPath, adminJs, 'utf8');
console.log('Successfully updated admin.js with robust persistence');
