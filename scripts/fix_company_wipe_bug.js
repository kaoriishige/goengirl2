const fs = require('fs');
const path = require('path');

const adminJsPath = path.join(__dirname, '../admin/admin.js');
let adminJs = fs.readFileSync(adminJsPath, 'utf8');

// 1. constructor の修正: すでにローカルデータがある場合は _initFromServer を呼ばない
const oldConstructor = `  constructor() {
    this.storageKey = "goen_girl_admin_db_permanent";
    this.data = this.load();
    // localStorage が空の場合、data/companies.json から自動読み込み
    this._initFromServer();
  }`;

const newConstructor = `  constructor() {
    this.storageKey = "goen_girl_admin_db_permanent";
    this.data = this.load();
    // ローカルストレージが完全に空の場合のみ、初期データから読み込み
    if (!this.data || !Array.isArray(this.data.companies) || this.data.companies.length === 0) {
      this._initFromServer();
    }
  }`;

if (adminJs.includes(oldConstructor)) {
  adminJs = adminJs.replace(oldConstructor, newConstructor);
}

// 2. _initFromServer の修正: ローカルの登録データを破壊的に上書きする狂った判定 (currentFirst !== serverFirst) を完全撤廃
// ローカルに既にデータがある場合は、ローカルの登録企業を最優先保持する
const oldInitLogic = `        if (companies.length > 0) {
          const currentFirst = this.data.companies[0]?.name;
          const serverFirst = companies[0]?.name;
          const isDifferent = !this.data.companies.length || (currentFirst !== serverFirst) || (this.data.companies[0]?.totalAmount !== companies[0]?.totalAmount);
          
          if (force || isDifferent) {
            this.data.companies = companies;
            // パネルデータ補完
            this.data.panels = companies.map((c, i) => ({
              id: \`PN-\${String(i+1).padStart(3,"0")}\`,
              serial: \`GG-\${c.id}\`,
              character: c.character || "狩野みるく",
              costume: c.panelType || "等身大",
              companyId: c.id,
              companyName: c.name,
              location: c.panelLocation || "ロビー特設",
              lat: c.lat || 0,
              lng: c.lng || 0,
              status: "稼働中",
              condition: "良好",
              image: c.characterImg || ""
            }));
            localStorage.setItem(this.storageKey, JSON.stringify(this.data));
            try {
              localStorage.setItem("goen_girl_companies_shared", JSON.stringify(this.data.companies));
            } catch (e) {}
            if (typeof renderAll === "function") renderAll();
          }
        }`;

const newInitLogic = `        if (companies.length > 0) {
          // ローカルにすでに企業データがある場合は、ユーザーの登録データを最優先保護し、絶対に消去・上書きしない
          if (this.data && Array.isArray(this.data.companies) && this.data.companies.length > 0 && !force) {
            console.info("🔒 既存の登録企業マスター (" + this.data.companies.length + "件) を保護します。外部ファイルでの上書きを防止しました。");
            return;
          }
          
          this.data.companies = companies.map(cleanAndSanitizeCompany);
          this.data.panels = companies.map((c, i) => ({
            id: \`PN-\${String(i+1).padStart(3,"0")}\`,
            serial: \`GG-\${c.id}\`,
            character: c.character || "狩野みるく",
            costume: c.panelType || "等身大",
            companyId: c.id,
            companyName: c.name,
            location: c.panelLocation || "ロビー特設",
            lat: c.lat || 0,
            lng: c.lng || 0,
            status: "稼働中",
            condition: "良好",
            image: c.characterImg || ""
          }));
          localStorage.setItem(this.storageKey, JSON.stringify(this.data));
          try {
            localStorage.setItem("goen_girl_companies_shared", JSON.stringify(this.data.companies));
          } catch (e) {}
          if (typeof renderAll === "function") renderAll();
        }`;

if (adminJs.includes(oldInitLogic)) {
  adminJs = adminJs.replace(oldInitLogic, newInitLogic);
}

fs.writeFileSync(adminJsPath, adminJs, 'utf8');
console.log('Successfully fixed company wipe bug in admin.js');
