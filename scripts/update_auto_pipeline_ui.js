const fs = require('fs');
const path = require('path');

// 1. partner/js/partner_monthly_video.js の更新
const partnerVideoPath = path.join(__dirname, '../partner/js/partner_monthly_video.js');
let partnerVideo = fs.readFileSync(partnerVideoPath, 'utf8');

// アクションバーに「⚡ 全自動パイプライン実行（企画相談〜SAMPLE提示）」ボタンと「⏱️ 72h自動承認を即時シミュレート」ボタンを追加
const oldActionBar = `<button class="btn btn-primary" style="font-weight: 800; font-size: 13px; padding: 10px 20px; display: flex; align-items: center; gap: 6px; box-shadow: 0 4px 12px rgba(2,132,199,0.3); border-radius: 8px;" onclick="openPartnerVideoRequestModal('\${escapeHtml(storeId)}', '\${escapeHtml(storeName)}')">
        <span>➕ 自店の動画制作を依頼する</span>
      </button>`;

const newActionBar = `<div style="display: flex; gap: 8px; flex-wrap: wrap;">
        <button class="btn btn-primary" style="font-weight: 800; font-size: 13px; padding: 10px 18px; display: flex; align-items: center; gap: 6px; box-shadow: 0 4px 12px rgba(2,132,199,0.3); border-radius: 8px;" onclick="openPartnerVideoRequestModal('\${escapeHtml(storeId)}', '\${escapeHtml(storeName)}')">
          <span>➕ 自店の動画制作を依頼する</span>
        </button>
        <button class="btn btn-warning" style="font-weight: 800; font-size: 13px; padding: 10px 18px; display: flex; align-items: center; gap: 6px; background: #f59e0b; color: #fff; border: none; box-shadow: 0 4px 12px rgba(245,158,11,0.3); border-radius: 8px;" onclick="triggerFullAutoPipeline('\${escapeHtml(storeId)}', '\${escapeHtml(storeName)}')">
          <span>⚡ 今月4本を全自動生成（企画相談〜AI動画）</span>
        </button>
        <button class="btn btn-secondary" style="font-weight: 700; font-size: 12px; padding: 10px 14px; display: flex; align-items: center; gap: 4px; border-radius: 8px;" onclick="triggerAutoApprovalSimulation('\${escapeHtml(storeId)}')">
          <span>⏱️ 72h自動承認をシミュレート実行</span>
        </button>
      </div>`;

if (partnerVideo.includes(oldActionBar)) {
  partnerVideo = partnerVideo.replace(oldActionBar, newActionBar);
}

// 依頼送信時に自動でパイプラインを起動して生成する処理
const oldSubmitAlert = `alert(\`✅ 自店動画の制作リクエストを受け付けました！\\n\\n【登録URL】\\n\${summaryList}\\n\\n運営事務局にてURLの公開情報・写真をもとにショート動画を制作いたします。\\n進行状況は当画面でご確認いただけます。\`);`;
const newSubmitAlert = `if (window.videoStore && typeof window.videoStore.generateAutoMonthlyPipeline === 'function') {
    window.videoStore.generateAutoMonthlyPipeline(storeId, storeName);
  }
  alert(\`✅ 自店動画の制作リクエストを受け付けました！\\n\\n【登録URL】\\n\${summaryList}\\n\\n🚀 AIエンジンがURLの情報を解析し、今月分の企画立案・台本作成・確認用SAMPLE動画を全自動で生成しました！\\n画面下の「今月の動画4本」にてプレビューをご確認いただけます。\`);`;

if (partnerVideo.includes(oldSubmitAlert)) {
  partnerVideo = partnerVideo.replace(oldSubmitAlert, newSubmitAlert);
}

// ヘルパー関数の追加
const helperFunctions = `
// 1クリックで今月4本の全自動サイクルを実行（相談〜企画〜AI生成〜SAMPLE提示）
function triggerFullAutoPipeline(storeId = "C001", storeName = "那須ミッドシティホテル") {
  if (!confirm(\`⚡ 【全自動パイプライン実行】\\n\\n登録された公式URL・立地・業種情報から、AIが以下の工程を一気に自動処理します：\\n\\n1. 企画相談・テーマ立案（自店2本 ＋ 近隣紹介2本）\\n2. 冒頭3秒フック＆台本自動作成\\n3. 店舗専用衣装キャラクターの公式音声・映像合成\\n4. 【確認用SAMPLE動画】として店舗へ自動通知\\n\\n実行しますか？\`)) return;

  if (window.videoStore && typeof window.videoStore.generateAutoMonthlyPipeline === "function") {
    window.videoStore.generateAutoMonthlyPipeline(storeId, storeName);
  }
  alert("✅ 全自動パイプラインが完了しました！\\n\\n今月の4本（自店2本・近隣紹介2本）がAIにより自動生成され、画面に【確認用SAMPLE動画】が届きました。\\n\\n「✔ この動画で承認する」を押すか、「⏱️ 72h自動承認をシミュレート実行」を押して本納品への切り替えをテストしてください。");
  renderPartnerMonthlyVideoSection();
}

// 72時間自動承認のシミュレート実行
function triggerAutoApprovalSimulation(storeId = "C001") {
  if (!confirm("⏱️ 【72時間サイレント自動承認シミュレーション】\\n\\n店舗からの修正依頼がないまま72時間が経過したとして、すべての確認待ち動画を自動で【本納品（SAMPLEなし）】へ切り替えますか？")) return;

  if (window.videoStore && typeof window.videoStore.simulateAutoApprove72h === "function") {
    const count = window.videoStore.simulateAutoApprove72h(storeId);
    alert(\`✅ 72時間のタイムアウトが判定されました！\\n\\n\${count}件の動画が自動承認され、【本納品（SAMPLEなし）】になりました。\\n動画ダウンロードおよび公式SNS配信予約が完了しています。\`);
    renderPartnerMonthlyVideoSection();
  }
}
`;

if (!partnerVideo.includes('function triggerFullAutoPipeline')) {
  partnerVideo = partnerVideo.replace(/if \(typeof window !== "undefined"\) \{/, helperFunctions + '\nif (typeof window !== "undefined") {');
  partnerVideo = partnerVideo.replace('window.handlePartnerVideoRequestSubmit = handlePartnerVideoRequestSubmit;', 'window.handlePartnerVideoRequestSubmit = handlePartnerVideoRequestSubmit;\n  window.triggerFullAutoPipeline = triggerFullAutoPipeline;\n  window.triggerAutoApprovalSimulation = triggerAutoApprovalSimulation;');
}

fs.writeFileSync(partnerVideoPath, partnerVideo, 'utf8');
console.log('✓ partner/js/partner_monthly_video.js updated');

// 2. admin/js/video_manager.js の更新
const adminVideoPath = path.join(__dirname, '../admin/js/video_manager.js');
let adminVideo = fs.readFileSync(adminVideoPath, 'utf8');

const oldAdminBtn = `<button class="btn btn-warning btn-sm" style="font-weight: 800; background: #ffab00; color: #172b4d; border: none; height: 36px; padding: 0 16px; display: flex; align-items: center; gap: 6px;" onclick="runBatchAIGeneration()">
          <span>⚡</span>
          <span>今月分AIバッチ生成実行</span>
        </button>`;

const newAdminBtn = `<button class="btn btn-warning btn-sm" style="font-weight: 800; background: #ffab00; color: #172b4d; border: none; height: 36px; padding: 0 14px; display: flex; align-items: center; gap: 6px;" onclick="runFullAutoMonthlyPipelineAdmin()">
          <span>🚀</span>
          <span>全自動パイプライン実行 (企画〜SAMPLE)</span>
        </button>
        <button class="btn btn-secondary btn-sm" style="font-weight: 700; height: 36px; padding: 0 12px; display: flex; align-items: center; gap: 4px;" onclick="runAutoApprovalSimulationAdmin()">
          <span>⏱️</span>
          <span>72h自動承認シミュレート</span>
        </button>`;

if (adminVideo.includes(oldAdminBtn)) {
  adminVideo = adminVideo.replace(oldAdminBtn, newAdminBtn);
}

const adminHelperFunctions = `
// 運営側：全自動パイプライン実行
function runFullAutoMonthlyPipelineAdmin() {
  const storeId = currentVideoFilterStore === "ALL" ? "C001" : currentVideoFilterStore;
  const storeName = storeId === "C001" ? "那須ミッドシティホテル" : storeId;

  if (!confirm(\`🚀 【全自動パイプライン実行 (管理者用)】\\n\\n[\${storeName}] の月4本動画について、以下のプロセスを一気に全自動実行します：\\n\\n1. AI企画相談・テーマ立案 (自店2本 + 近隣紹介2本)\\n2. 冒頭3秒フック＆台本自動生成\\n3. 公式キャラクター・店舗専用衣装の音声＆動画合成\\n4. 【確認用SAMPLE動画】として店舗確認キューへ登録\\n\\n実行しますか？\`)) return;

  if (window.videoStore && typeof window.videoStore.generateAutoMonthlyPipeline === "function") {
    window.videoStore.generateAutoMonthlyPipeline(storeId, storeName);
    alert(\`✅ 全自動パイプラインが完了しました！\\n[\${storeName}] の今月4本がAI生成され、店舗確認待ち（SAMPLE付き）として登録されました。\\n\\n店舗マイページ（partner/）または下の「🤝 店舗確認」サブタブよりご確認いただけます。\`);
    renderCurrentVideoSubtab();
  }
}

// 運営側：72時間自動承認シミュレート
function runAutoApprovalSimulationAdmin() {
  if (!confirm("⏱️ 【72時間自動承認シミュレーション】\\n\\n店舗確認待ちとなっている動画について、72時間経過による自動承認・本納品への切り替えを実行しますか？")) return;

  if (window.videoStore && typeof window.videoStore.simulateAutoApprove72h === "function") {
    const storeId = currentVideoFilterStore === "ALL" ? "ALL" : currentVideoFilterStore;
    const count = window.videoStore.simulateAutoApprove72h(storeId);
    alert(\`✅ 72時間のサイレント承認が完了しました！\\n\${count}件の動画が「納品済み（本納品・SAMPLEなし）」へ自動昇格し、公式SNS配信キューへ投入されました。\`);
    renderCurrentVideoSubtab();
  }
}
`;

if (!adminVideo.includes('function runFullAutoMonthlyPipelineAdmin')) {
  adminVideo += '\n' + adminHelperFunctions + '\nwindow.runFullAutoMonthlyPipelineAdmin = runFullAutoMonthlyPipelineAdmin;\nwindow.runAutoApprovalSimulationAdmin = runAutoApprovalSimulationAdmin;\n';
}

fs.writeFileSync(adminVideoPath, adminVideo, 'utf8');
console.log('✓ admin/js/video_manager.js updated');
