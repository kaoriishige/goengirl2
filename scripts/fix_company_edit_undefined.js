const fs = require('fs');
const path = require('path');

const adminJsPath = path.join(__dirname, '../admin/admin.js');
let adminJs = fs.readFileSync(adminJsPath, 'utf8');

// 1. cleanAndSanitizeCompany 関数の追加
const sanitizeFunction = `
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
`;

// 2. editCompany 関数の安全化
const oldEditCompany = `function editCompany(id) {
  const c = store.data.companies.find(item => item.id === id);
  if (!c) return;

  document.getElementById("company-edit-id").value = c.id;
  document.getElementById("form-company-name").value = c.name;
  document.getElementById("form-company-industry").value = c.industry;
  document.getElementById("form-company-rep").value = c.representative;
  document.getElementById("form-company-phone").value = c.phone;
  document.getElementById("form-company-email").value = c.email;
  document.getElementById("form-company-address").value = c.address;`;

const newEditCompany = `function editCompany(id) {
  const c = store.data.companies.find(item => item.id === id);
  if (!c) return;
  cleanAndSanitizeCompany(c);

  document.getElementById("company-edit-id").value = c.id;
  document.getElementById("form-company-name").value = c.name || "";
  document.getElementById("form-company-industry").value = c.industry || "";
  document.getElementById("form-company-rep").value = c.representative || "";
  document.getElementById("form-company-phone").value = c.phone || "";
  document.getElementById("form-company-email").value = c.email || "";
  document.getElementById("form-company-address").value = c.address || "";`;

// 3. store.load() 時に cleanAndSanitizeCompany を適用
const oldLoadReturn = `this.save(parsed);
          return parsed;`;
const newLoadReturn = `parsed.companies = parsed.companies.map(cleanAndSanitizeCompany);
          this.save(parsed);
          return parsed;`;

// 4. formData 生成時のサニタイズ（"undefined" 文字列が保存されないようにする）
const oldFormData = `representative: document.getElementById("form-company-rep").value.trim(),
        phone: document.getElementById("form-company-phone").value.trim(),
        email: document.getElementById("form-company-email").value.trim(),
        address: document.getElementById("form-company-address").value.trim(),`;

const newFormData = `representative: (document.getElementById("form-company-rep").value.trim() === "undefined" ? "" : document.getElementById("form-company-rep").value.trim()),
        phone: (document.getElementById("form-company-phone").value.trim() === "undefined" ? "" : document.getElementById("form-company-phone").value.trim()),
        email: (document.getElementById("form-company-email").value.trim() === "undefined" ? "" : document.getElementById("form-company-email").value.trim()),
        address: (document.getElementById("form-company-address").value.trim() === "undefined" ? "" : document.getElementById("form-company-address").value.trim()),`;

if (!adminJs.includes('function cleanAndSanitizeCompany')) {
  adminJs = sanitizeFunction + '\n' + adminJs;
}

if (adminJs.includes(oldEditCompany)) {
  adminJs = adminJs.replace(oldEditCompany, newEditCompany);
}

if (adminJs.includes(oldLoadReturn)) {
  adminJs = adminJs.replace(oldLoadReturn, newLoadReturn);
}

if (adminJs.includes(oldFormData)) {
  adminJs = adminJs.replace(oldFormData, newFormData);
}

fs.writeFileSync(adminJsPath, adminJs, 'utf8');
console.log('Successfully fixed admin.js');
