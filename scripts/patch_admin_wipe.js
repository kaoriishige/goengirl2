const fs = require('fs');
const path = require('path');

const targetPath = path.join(__dirname, '../admin/admin.js');
let c = fs.readFileSync(targetPath, 'utf8');

const regex = /if\s*\(\s*companies\.length\s*>\s*0\s*\)\s*\{\s*const\s*currentFirst[\s\S]*?renderAll\(\);\s*\}\s*\}/;

const replacement = `if (companies.length > 0) {
          // ローカルにすでに企業データがある場合は、ユーザーの登録データを最優先保護し、絶対に消去・上書きしない
          if (this.data && Array.isArray(this.data.companies) && this.data.companies.length > 0 && !force) {
            console.info("🔒 既存の登録企業マスター (" + this.data.companies.length + "件) を保護します。外部ファイルでの上書きを防止しました。");
            return;
          }
          
          this.data.companies = companies.map(cleanAndSanitizeCompany);
          this.data.panels = companies.map((comp, i) => ({
            id: "PN-" + String(i + 1).padStart(3, "0"),
            serial: "GG-" + comp.id,
            character: comp.character || "狩野みるく",
            costume: comp.panelType || "等身大",
            companyId: comp.id,
            companyName: comp.name,
            location: comp.panelLocation || "ロビー特設",
            lat: comp.lat || 0,
            lng: comp.lng || 0,
            status: "稼働中",
            condition: "良好",
            image: comp.characterImg || ""
          }));
          localStorage.setItem(this.storageKey, JSON.stringify(this.data));
          try {
            localStorage.setItem("goen_girl_companies_shared", JSON.stringify(this.data.companies));
          } catch (e) {}
          if (typeof renderAll === "function") renderAll();
        }`;

if (regex.test(c)) {
  c = c.replace(regex, replacement);
  fs.writeFileSync(targetPath, c, 'utf8');
  console.log('SUCCESSFULLY_PATCHED_ADMIN_JS');
} else {
  console.log('REGEX_NOT_FOUND');
}
