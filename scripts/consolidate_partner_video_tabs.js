const fs = require('fs');
const path = require('path');

// 1. partner/index.html の修正
const partnerHtmlPath = path.join(__dirname, '../partner/index.html');
let partnerHtml = fs.readFileSync(partnerHtmlPath, 'utf8');

// ナビゲーションメニューの更新（③を削除し、①を「自店の動画制作（依頼＆受取）」にする）
const oldNavSection = `<div class="nav-section-label">まず行う3つの操作（基本フロー）</div>
      <button class="nav-btn" data-tab="request">
        <span class="nav-icon" style="font-weight: 800; color: #0284c7;">①</span>
        <span>自店の動画を依頼する</span>
      </button>
      <button class="nav-btn" data-tab="partner-goen-network" id="nav-btn-partner-goen-network">
        <span class="nav-icon" style="font-weight: 800; color: #4338ca;">②</span>
        <span>近隣店舗の動画許可をとる</span>
        <span class="nav-badge" style="background: #4f46e5; color: #fff;">動画許可</span>
      </button>
      <button class="nav-btn" data-tab="monthly-videos">
        <span class="nav-icon" style="font-weight: 800; color: #059669;">③</span>
        <span>動画の進捗・確認・納品</span>
        <span class="nav-badge" id="badge-delivery-count" style="background: #059669; color: #fff;">4本</span>
      </button>`;

const newNavSection = `<div class="nav-section-label">提携店舗の基本操作（2ステップ）</div>
      <button class="nav-btn" data-tab="request">
        <span class="nav-icon" style="font-weight: 800; color: #0284c7;">①</span>
        <span>自店の動画制作（依頼＆受取）</span>
        <span class="nav-badge" id="badge-delivery-count" style="background: #0284c7; color: #fff;">今月4本</span>
      </button>
      <button class="nav-btn" data-tab="partner-goen-network" id="nav-btn-partner-goen-network">
        <span class="nav-icon" style="font-weight: 800; color: #4338ca;">②</span>
        <span>近隣店舗の動画許可をとる</span>
        <span class="nav-badge" style="background: #4f46e5; color: #fff;">動画許可</span>
      </button>`;

partnerHtml = partnerHtml.replace(oldNavSection, newNavSection);

// ダッシュボードのアクションカードを2ステップに更新
const oldDashboardCards = `<div class="partner-first-actions-head">
            <div><span class="partner-eyebrow">はじめての方はここから</span><h2>動画制作は、次の3つのステップだけです</h2></div>
            <p>面倒な写真撮影や長文入力は不要！URLを入力するだけでAIが旬の動画を自動生成します。</p>
          </div>
          <div class="partner-action-grid" style="grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));">
            <button class="partner-action-card" onclick="switchTab('request')">
              <span style="background: #0284c7; color: #fff;">①</span>
              <strong>自店の動画を依頼</strong>
              <small>自店のURL（公式HP・Google・SNS）を入れるだけ</small>
            </button>
            <button class="partner-action-card" onclick="switchTab('partner-goen-network')" style="border: 2px solid #4338ca;">
              <span style="background: #4338ca; color: #fff;">②</span>
              <strong>近隣店舗の動画許可をとる</strong>
              <small>添付URL（https://goengirl.com/spot/）とメール例文を相手へ送るだけ</small>
            </button>
            <button class="partner-action-card" onclick="switchTab('monthly-videos')">
              <span style="background: #059669; color: #fff;">③</span>
              <strong>動画を確認・納品</strong>
              <small>完成した動画をチェック・ワンタップ承認・SNS投稿</small>
            </button>
          </div>`;

const newDashboardCards = `<div class="partner-first-actions-head">
            <div><span class="partner-eyebrow">はじめての方はここから</span><h2>提携店舗の操作は、シンプルな2つのステップです</h2></div>
            <p>面倒な写真撮影や長文入力は不要！URLを入力するだけでAIが動画を制作し、この画面で受け取れます。</p>
          </div>
          <div class="partner-action-grid" style="grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));">
            <button class="partner-action-card" onclick="switchTab('request')" style="border: 2px solid #0284c7;">
              <span style="background: #0284c7; color: #fff;">①</span>
              <strong>自店の動画制作（依頼 ＆ 受取）</strong>
              <small>公式HP・Google・SNSのURLを入れて依頼 ➔ 完成動画の確認・納品受取までここで完結</small>
            </button>
            <button class="partner-action-card" onclick="switchTab('partner-goen-network')" style="border: 2px solid #4338ca;">
              <span style="background: #4338ca; color: #fff;">②</span>
              <strong>近隣店舗の動画許可をとる</strong>
              <small>近隣のおすすめ店舗へ案内URLを送って、相互送客ショート動画の許可を取得</small>
            </button>
          </div>`;

partnerHtml = partnerHtml.replace(oldDashboardCards, newDashboardCards);

// ダッシュボード下部のステップ説明も2ステップに更新
const oldStepOl = `<ol style="margin: 0; padding-left: 20px; font-size: 13px; line-height: 1.8;">
              <li style="margin-bottom: 8px;">
                <strong style="color: #0284c7;">【ステップ①】自店の公式URL（HP・Google・SNS）を登録する</strong><br>
                <small style="color: var(--text-muted);">「自店の動画を依頼する」タブでURLを入力すると、運営事務局が魅力的なショート動画を制作します。</small>
              </li>
              <li style="margin-bottom: 8px;">
                <strong style="color: #4338ca;">【ステップ②】近隣のおすすめ店舗へ動画許可をとる</strong><br>
                <small style="color: var(--text-muted);">紹介したい近隣スポットへ専用案内URL（https://goengirl.com/spot/）とメール例文を送るだけで簡単に声かけができます。</small>
              </li>
              <li>
                <strong style="color: #059669;">【ステップ③】完成した動画を確認・SNSへ投稿</strong><br>
                <small style="color: var(--text-muted);">「動画の進捗・確認・納品」タブで動画をチェック。ワンクリックでキャプションをコピーして自社SNSへ投稿できます。</small>
              </li>
            </ol>
            <div style="margin-top: 18px; display: flex; gap: 10px; flex-wrap: wrap;">
              <button class="btn btn-primary btn-sm" onclick="switchTab('request')">① 自店の動画を依頼する</button>
              <button class="btn btn-secondary btn-sm" onclick="switchTab('partner-goen-network')">② 近隣店舗の動画許可をとる</button>
              <button class="btn btn-secondary btn-sm" onclick="switchTab('monthly-videos')">③ 完成動画を確認・納品する</button>
            </div>`;

const newStepOl = `<ol style="margin: 0; padding-left: 20px; font-size: 13px; line-height: 1.8;">
              <li style="margin-bottom: 12px;">
                <strong style="color: #0284c7;">【ステップ①】自店の動画制作（依頼 ＆ 受取）</strong><br>
                <small style="color: var(--text-muted);">公式HP・Google・SNSのURLを入力して動画制作を依頼。完成した確認用動画のチェック・承認・ダウンロード（受取）まで同じ画面でワンストップで完結します。</small>
              </li>
              <li>
                <strong style="color: #4338ca;">【ステップ②】近隣のおすすめ店舗へ動画許可をとる</strong><br>
                <small style="color: var(--text-muted);">紹介したい近隣スポットへ専用案内URL（https://goengirl.com/spot/）とメール例文を送るだけで簡単に声かけができます。</small>
              </li>
            </ol>
            <div style="margin-top: 18px; display: flex; gap: 10px; flex-wrap: wrap;">
              <button class="btn btn-primary btn-sm" onclick="switchTab('request')">① 自店の動画制作（依頼＆受取）へ</button>
              <button class="btn btn-secondary btn-sm" onclick="switchTab('partner-goen-network')">② 近隣店舗の動画許可をとるへ</button>
            </div>`;

partnerHtml = partnerHtml.replace(oldStepOl, newStepOl);

// tab-request の中に tab-monthly-videos コンテナを統合
const oldTabRequest = `<section class="tab-pane" id="tab-request">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title"><span class="icon">🎬</span> 自店の動画を運営へ依頼する</h2>
              <p class="card-subtitle">公式ホームページ・Googleページ・SNSのURLを入力するだけで、運営事務局が店舗の魅力を活かしたショート動画を制作いたします。</p>
            </div>
          </div>

          <div class="alert-box alert-info" style="margin-bottom:20px; font-size:13.5px; line-height:1.7;">
            <strong>【URLを入力するだけで、動画制作を運営へお任せ！】</strong><br>
            自店の「公式ホームページ」「Googleページ」「SNS」のURLをご入力ください。<br>
            運営事務局がURL内の写真・メニュー・魅力を確認し、店舗PRショート動画を制作いたします。<br>
            <span style="color: #0369a1; font-weight:700;">※細かな要望の記入は不要です。要望を書き込みすぎず、URLを共有いただくだけでスピーディーに制作が進みます。</span>
          </div>

          <form id="form-video-request">
            <!-- 1. 公式ホームページのURL -->
            <div class="form-group" style="margin-bottom: 18px;">
              <label class="form-label" style="font-weight: 700; font-size: 14px; color: #1e293b; display: flex; align-items: center; gap: 6px;">
                <span>🌐</span> 1. 公式ホームページのURL
              </label>
              <input type="url" class="form-input" id="req-hp-url" placeholder="例: https://your-shop.com" style="font-size: 13.5px; padding: 10px 12px;">
              <small style="color: #64748b; font-size: 11.5px;">貴店の公式サイトやオンラインショップのURL</small>
            </div>

            <!-- 2. GoogleページのURL -->
            <div class="form-group" style="margin-bottom: 18px;">
              <label class="form-label" style="font-weight: 700; font-size: 14px; color: #1e293b; display: flex; align-items: center; gap: 6px;">
                <span>📍</span> 2. GoogleページのURL（Googleマップ / ビジネスプロフィール）
              </label>
              <input type="url" class="form-input" id="req-google-url" placeholder="例: https://maps.app.goo.gl/... または Google検索の店舗ページURL" style="font-size: 13.5px; padding: 10px 12px;">
              <small style="color: #64748b; font-size: 11.5px;">GoogleマップやGoogleビジネスプロフィールの店舗ページURL</small>
            </div>

            <!-- 3. SNSのURL -->
            <div class="form-group" style="margin-bottom: 22px;">
              <label class="form-label" style="font-weight: 700; font-size: 14px; color: #1e293b; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px;">
                <span style="display: flex; align-items: center; gap: 6px;"><span>📱</span> 3. SNSのURL（Instagram / X / TikTok / Facebook等）</span>
                <span style="font-size: 11px; background: #e0f2fe; color: #0369a1; padding: 2px 8px; border-radius: 4px; font-weight: 700;">複数入力可能（改行で入力）</span>
              </label>
              <textarea class="form-input" id="req-sns-url" rows="2" placeholder="例:&#10;https://instagram.com/your_shop&#10;https://x.com/your_shop" style="font-size: 13.5px; padding: 10px 12px; line-height: 1.5; resize: vertical;"></textarea>
              <small style="color: #64748b; font-size: 11.5px;">※複数ある場合は改行してご入力いただけます（Instagram、X、TikTok、Facebook等）</small>
            </div>

            <!-- 利用許諾チェック -->
            <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 14px; margin-bottom: 20px;">
              <label style="font-size: 13px; display: flex; align-items: center; gap: 8px; cursor: pointer; color: #334155; font-weight: 700;">
                <input id="req-consent" type="checkbox" required checked style="transform: scale(1.2); accent-color: #0284c7;">
                <span>入力したURLの公開情報・写真をもとに、運営事務局へ動画制作を依頼することに同意します。</span>
              </label>
            </div>

            <div style="text-align: right;">
              <button type="submit" class="btn btn-primary" style="padding: 12px 28px; font-size: 15px; font-weight: 800; border-radius: 8px; background: #0284c7; color: #fff; border: none; cursor: pointer; box-shadow: 0 4px 14px rgba(2, 132, 199, 0.3);">
                <span>🎬 上記URLで運営へ動画制作を依頼する</span>
              </button>
            </div>
            <p id="video-request-submit-status" style="display:none; margin-top:12px; font-size:13px;"></p>
          </form>
        </div>
      </section>`;

const newTabRequest = `<section class="tab-pane" id="tab-request">
        <!-- 1. 上部：URL入力フォーム（動画制作の依頼） -->
        <div class="card" style="margin-bottom: 24px;">
          <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
            <div>
              <h2 class="card-title"><span class="icon">🎬</span> ① 自店の動画を運営へ依頼する</h2>
              <p class="card-subtitle">公式ホームページ・Googleマップ・SNSのURLを入力するだけで、運営事務局が店舗の魅力を活かしたショート動画を制作いたします。</p>
            </div>
          </div>

          <div class="alert-box alert-info" style="margin-bottom:20px; font-size:13.5px; line-height:1.7;">
            <strong>【URLを入力するだけで、動画制作を運営へお任せ！】</strong><br>
            自店の「公式ホームページ」「Googleページ」「SNS」のURLをご入力ください。<br>
            運営事務局がURL内の写真・メニュー・魅力を確認し、店舗PRショート動画を制作いたします。<br>
            <span style="color: #0369a1; font-weight:700;">※細かな要望の記入は不要です。URLを共有いただくだけでスピーディーに制作が進みます。</span>
          </div>

          <form id="form-video-request">
            <!-- 1. 公式ホームページのURL -->
            <div class="form-group" style="margin-bottom: 18px;">
              <label class="form-label" style="font-weight: 700; font-size: 14px; color: #1e293b; display: flex; align-items: center; gap: 6px;">
                <span>🌐</span> 1. 公式ホームページのURL
              </label>
              <input type="url" class="form-input" id="req-hp-url" placeholder="例: https://your-shop.com" style="font-size: 13.5px; padding: 10px 12px;">
              <small style="color: #64748b; font-size: 11.5px;">貴店の公式サイトやオンラインショップのURL</small>
            </div>

            <!-- 2. GoogleページのURL -->
            <div class="form-group" style="margin-bottom: 18px;">
              <label class="form-label" style="font-weight: 700; font-size: 14px; color: #1e293b; display: flex; align-items: center; gap: 6px;">
                <span>📍</span> 2. GoogleページのURL（Googleマップ / ビジネスプロフィール）
              </label>
              <input type="url" class="form-input" id="req-google-url" placeholder="例: https://maps.app.goo.gl/... または Google検索の店舗ページURL" style="font-size: 13.5px; padding: 10px 12px;">
              <small style="color: #64748b; font-size: 11.5px;">GoogleマップやGoogleビジネスプロフィールの店舗ページURL</small>
            </div>

            <!-- 3. SNSのURL -->
            <div class="form-group" style="margin-bottom: 22px;">
              <label class="form-label" style="font-weight: 700; font-size: 14px; color: #1e293b; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px;">
                <span style="display: flex; align-items: center; gap: 6px;"><span>📱</span> 3. SNSのURL（Instagram / X / TikTok / Facebook等）</span>
                <span style="font-size: 11px; background: #e0f2fe; color: #0369a1; padding: 2px 8px; border-radius: 4px; font-weight: 700;">複数入力可能（改行で入力）</span>
              </label>
              <textarea class="form-input" id="req-sns-url" rows="2" placeholder="例:&#10;https://instagram.com/your_shop&#10;https://x.com/your_shop" style="font-size: 13.5px; padding: 10px 12px; line-height: 1.5; resize: vertical;"></textarea>
              <small style="color: #64748b; font-size: 11.5px;">※複数ある場合は改行してご入力いただけます（Instagram、X、TikTok、Facebook等）</small>
            </div>

            <!-- 利用許諾チェック -->
            <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 14px; margin-bottom: 20px;">
              <label style="font-size: 13px; display: flex; align-items: center; gap: 8px; cursor: pointer; color: #334155; font-weight: 700;">
                <input id="req-consent" type="checkbox" required checked style="transform: scale(1.2); accent-color: #0284c7;">
                <span>入力したURLの公開情報・写真をもとに、運営事務局へ動画制作を依頼することに同意します。</span>
              </label>
            </div>

            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
              <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                <button type="button" class="btn btn-warning" style="font-weight: 800; font-size: 12.5px; padding: 10px 14px; background: #f59e0b; color: #fff; border: none; border-radius: 8px;" onclick="triggerFullAutoPipeline('C001', '那須ミッドシティホテル')">
                  <span>⚡ 今月4本を全自動生成（企画〜AI動画）</span>
                </button>
                <button type="button" class="btn btn-secondary" style="font-weight: 700; font-size: 12px; padding: 10px 12px; border-radius: 8px;" onclick="triggerAutoApprovalSimulation('C001')">
                  <span>⏱️ 72h自動承認をシミュレート</span>
                </button>
              </div>
              <button type="submit" class="btn btn-primary" style="padding: 12px 28px; font-size: 15px; font-weight: 800; border-radius: 8px; background: #0284c7; color: #fff; border: none; cursor: pointer; box-shadow: 0 4px 14px rgba(2, 132, 199, 0.3);">
                <span>🎬 上記URLで動画制作を依頼する</span>
              </button>
            </div>
            <p id="video-request-submit-status" style="display:none; margin-top:12px; font-size:13px;"></p>
          </form>
        </div>

        <!-- 2. 下部：動画の進捗・確認・納品（受け取り）コンテナ -->
        <div id="partner-monthly-video-container"></div>
      </section>`;

partnerHtml = partnerHtml.replace(oldTabRequest, newTabRequest);

// 古い tab-monthly-videos セクションは空にするか削除
partnerHtml = partnerHtml.replace(/<section class="tab-pane" id="tab-monthly-videos">[\s\S]*?<\/section>/, '<!-- tab-monthly-videos は tab-request へ統合されました -->');

fs.writeFileSync(partnerHtmlPath, partnerHtml, 'utf8');
console.log('✓ partner/index.html updated (consolidated tabs)');

// 2. partner/partner.js の修正（switchTab 内で request タブ時に動画一覧を描画）
const partnerJsPath = path.join(__dirname, '../partner/partner.js');
let partnerJs = fs.readFileSync(partnerJsPath, 'utf8');

partnerJs = partnerJs.replace(
  'request: "① 自店の動画を運営へ依頼する",',
  'request: "① 自店の動画制作（依頼＆受け取り）",'
);

// switchTab 内で request または monthly-videos 時に renderPartnerMonthlyVideoSection を呼ぶ
partnerJs = partnerJs.replace(
  'if (tabId === "monthly-videos" && window.renderPartnerMonthlyVideoSection) {',
  'if ((tabId === "request" || tabId === "monthly-videos") && window.renderPartnerMonthlyVideoSection) {'
);

fs.writeFileSync(partnerJsPath, partnerJs, 'utf8');
console.log('✓ partner/partner.js updated');

// 3. partner/js/partner_monthly_video.js の修正
// コンテナ内の重複していた「自店の動画を運営へ依頼する」カードやボタンを削除し、
// 「今月の動画4本（進捗・確認・受取）」とキャラクターバナーに特化する
const partnerMonthlyJsPath = path.join(__dirname, '../partner/js/partner_monthly_video.js');
let partnerMonthlyJs = fs.readFileSync(partnerMonthlyJsPath, 'utf8');

// 重複していた依頼バーを削除
const redundantBarRegex = /<!-- 店舗からの動画制作リクエスト・アクションバー -->[\s\S]*?<!-- 依頼中・進行中リクエスト一覧 -->/;
if (partnerMonthlyJs.match(redundantBarRegex)) {
  partnerMonthlyJs = partnerMonthlyJs.replace(redundantBarRegex, '<!-- 依頼中・進行中リクエスト一覧 -->');
}

fs.writeFileSync(partnerMonthlyJsPath, partnerMonthlyJs, 'utf8');
console.log('✓ partner/js/partner_monthly_video.js updated');
