const fs = require('fs');
const path = require('path');

const partnerJsPath = path.join(__dirname, '../partner/partner.js');
let partnerJs = fs.readFileSync(partnerJsPath, 'utf8');

const oldAlertCode = `alert(\`✅ 自店動画の制作リクエストを受け付けました！\\n\\n【登録URL】\\n\${summaryList}\\n\\n運営事務局にてURLの公開情報・写真をもとにショート動画を制作いたします。\\n制作状況は「③ 動画の進捗・確認・納品」タブよりご確認いただけます。\`);

      if (statusEl) {
        statusEl.style.display = "block";
        statusEl.style.color = "var(--success)";
        statusEl.textContent = "制作リクエストを受け付けました。運営事務局にてURLをもとに動画制作を開始します。";
      }

      formRequest.reset();`;

const newAlertCode = `if (window.videoStore && typeof window.videoStore.generateAutoMonthlyPipeline === 'function') {
        window.videoStore.generateAutoMonthlyPipeline(partnerStore.currentShopId, shop.info?.name || "自店");
      }

      alert(\`✅ 自店動画の制作リクエストを受け付けました！\\n\\n【登録URL】\\n\${summaryList}\\n\\n🚀 AIエンジンが入力URLの公開情報・写真をもとに、今月の動画4本を自動生成しました！\\n画面下の「今月の動画4本」にて確認用SAMPLE動画をプレビューし、承認いただけます。\`);

      if (statusEl) {
        statusEl.style.display = "block";
        statusEl.style.color = "var(--success)";
        statusEl.textContent = "✔ 依頼完了：URLをもとにAIが動画4本を自動生成しました。画面下をご確認ください。";
      }

      if (typeof renderPartnerMonthlyVideoSection === 'function') {
        renderPartnerMonthlyVideoSection();
      }

      formRequest.reset();`;

if (partnerJs.includes(oldAlertCode)) {
  partnerJs = partnerJs.replace(oldAlertCode, newAlertCode);
  fs.writeFileSync(partnerJsPath, partnerJs, 'utf8');
  console.log('Successfully updated partner.js form submit');
} else {
  console.log('Could not find oldAlertCode in partner.js');
}
