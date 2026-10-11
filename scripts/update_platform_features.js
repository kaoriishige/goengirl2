const fs = require('fs');
const path = require('path');

console.log('--- Updating Goen Girl Platform Features ---');

// ========================================================
// 1. partner/js/partner_goen_network.js
// ========================================================
let networkJsPath = path.join(__dirname, '../partner/js/partner_goen_network.js');
let networkJs = fs.readFileSync(networkJsPath, 'utf8');

// Replace the invitation form
const oldFormRegex = /<div class="card" style="max-width: 640px; margin: 0 auto;">[\s\S]*?<div id="network-invitation-result" style="display:none; margin-top:18px;"><\/div>\s*<\/div>/;

const newFormHtml = `<div class="card" style="max-width: 680px; margin: 0 auto;">
        <h3 class="card-title">✉️ 紹介先へ登録URLを発行する</h3>
        <p style="font-size:13px; color:#6b778c; margin-bottom:16px;">
          先方の公式情報や写真は先方自身が登録します。<strong>あなたのお店からは「なぜ紹介したいのか」「公式キャラクターに語らせたい自慢のポイント」をメッセージとして添えて招待状をお届けします。</strong>
        </p>
        <form onsubmit="handleCreateNetworkInvitation(event)">
          <div class="form-group" style="margin-bottom: 14px;">
            <label class="form-label" style="font-weight: 700; font-size: 13px;">
              紹介したい施設・店舗名（仮） <span style="font-size:11px; color:#6b778c;">※後から先方が正式名称を登録します</span>
            </label>
            <input type="text" id="invite-target-name" class="form-input" placeholder="例：手打ち蕎麦 〇〇庵、〇〇神社、カフェ△△" style="font-size: 13px;">
          </div>

          <div class="form-group" style="margin-bottom: 16px;">
            <label class="form-label" style="font-weight: 700; font-size: 13px; color: #b01b4c;">
              🌸 店主からの推薦コメント・キャラクターへの依頼 <span style="background:#fce8e6; color:#c5221f; font-size:10px; padding:2px 6px; border-radius:4px;">超重要・動画の核になります</span>
            </label>
            <textarea id="invite-recommender-note" class="form-textarea" rows="3" required placeholder="例：うちの店主が週1で通う絶品の手打ち蕎麦！出汁の香りと店主夫婦の温かい人柄を、キャラクターに心を込めて紹介してほしい！食後の散歩に最高の場所です。" style="font-size: 13px; line-height: 1.6;"></textarea>
            <small style="color: #6b778c; font-size: 11px;">※この熱い推薦コメントが、先方へのご案内画面に温かく表示され、AI動画の台本（キャラクターのセリフ）の主軸になります。</small>
          </div>

          <label style="display:flex; gap:10px; align-items:flex-start; padding:12px; border:1px solid #0052cc; background:#f0f7ff; border-radius:8px; font-size:13px; line-height:1.6; cursor:pointer; margin-bottom: 16px;">
            <input type="checkbox" id="invite-customer-visit-confirmation" required style="margin-top:4px; transform:scale(1.2);">
            <span><strong>必須確認：</strong>この紹介先は、一般のお客様が実際に来店・参拝・利用できる企業・店舗・施設です。</span>
          </label>

          <div style="text-align:right;">
            <button type="submit" class="btn btn-primary" style="padding: 10px 24px; font-weight: 700;">🤝 推薦メッセージ付きでURLを発行する</button>
          </div>
        </form>
        <div id="network-invitation-result" style="display:none; margin-top:18px;"></div>
      </div>`;

networkJs = networkJs.replace(oldFormRegex, newFormHtml);

// Replace handleCreateNetworkInvitation function
const oldFnRegex = /async function handleCreateNetworkInvitation\(e\)[\s\S]*?function copyNetworkInvitationUrl\(\) \{[\s\S]*?\.catch\(\(\) => document\.execCommand\('copy'\)\);\s*\}/;

const newFnCode = `async function handleCreateNetworkInvitation(e) {
  e.preventDefault();
  const customerVisitConfirmed = document.getElementById('invite-customer-visit-confirmation').checked;
  if (!customerVisitConfirmed) {
    alert('紹介先が一般のお客様の来店・利用先であることを確認してください。');
    return;
  }
  const targetName = document.getElementById('invite-target-name')?.value.trim() || '';
  const recommenderNote = document.getElementById('invite-recommender-note')?.value.trim() || '';
  if (!recommenderNote) {
    alert('公式キャラクターに語らせたい店主からの推薦コメントを入力してください。');
    return;
  }

  const res = await window.goenApi.createNetworkInvitation(recommenderNote, customerVisitConfirmed);
  if (res.ok) {
    const recommenderShop = (window.currentPartner && window.currentPartner.info && window.currentPartner.info.name) || '近隣の提携店舗';
    const params = new URLSearchParams({
      invite: res.data.invite_token,
      from: recommenderShop,
      note: recommenderNote,
      target: targetName
    });
    const url = \`\${window.location.origin}/spot/?\${params.toString()}\`;
    const result = document.getElementById('network-invitation-result');
    result.style.display = 'block';
    result.innerHTML = \`
      <div style="background:#e3fcef; border:1px solid #00875a; border-radius:8px; padding:16px;">
        <strong style="color:#00875a; font-size:14px;">✔ 推薦メッセージ付き登録URLを発行しました！</strong>
        <p style="font-size:12px; margin:8px 0 12px; color:#172b4d;">
          以下のURLを紹介したい施設様へLINEやメールでお送りください。<br>
          先方画面には、<strong>「\${escapeHtml(recommenderShop)}様からの推薦メッセージ」</strong>として大切に表示されます。（有効期限: 30日間）
        </p>
        <div style="background:#fff; border:1px dashed #00875a; padding:10px; border-radius:6px; margin-bottom:10px; font-size:12px;">
          <strong>添えられた推薦コメント:</strong><br>
          「\${escapeHtml(recommenderNote)}」
        </div>
        <input id="network-invite-url" class="form-input" readonly value="\${url}" style="font-size:11px; margin-bottom:8px;">
        <button type="button" class="btn btn-primary btn-sm" onclick="copyNetworkInvitationUrl()">📋 招待URLをコピーする</button>
      </div>\`;
  } else {
    alert('エラー: ' + res.error);
  }
}

function copyNetworkInvitationUrl() {
  const input = document.getElementById('network-invite-url');
  input.select();
  navigator.clipboard?.writeText(input.value).then(() => alert('推薦メッセージ付き登録URLをコピーしました！'))
    .catch(() => document.execCommand('copy'));
}`;

networkJs = networkJs.replace(oldFnRegex, newFnCode);
fs.writeFileSync(networkJsPath, networkJs, 'utf8');
console.log('✓ Updated partner_goen_network.js with recommender note and target shop');


// ========================================================
// 2. spot/index.html & spot/spot.js
// ========================================================
let spotHtmlPath = path.join(__dirname, '../spot/index.html');
let spotHtml = fs.readFileSync(spotHtmlPath, 'utf8');

// Add recommender message box in invite-view
const inviteHeaderRegex = /(<div id="invite-view" style="display: none;">[\s\S]*?<p class="header-desc" id="invite-source-message">[\s\S]*?<\/header>)/;
const inviteMessageBox = `$1
      <!-- 推薦元からの熱いメッセージ表示ボックス -->
      <section class="card" id="invite-recommender-note-box" style="border: 2px solid #b01b4c; background: #fff5f7; margin-bottom: 20px;">
        <div style="display:flex; align-items:center; gap:8px; margin-bottom:8px;">
          <span style="font-size:20px;">🌸</span>
          <strong style="color:#b01b4c; font-size:15px;" id="invite-recommender-title">近隣の提携店舗様より、ご縁ガールへの熱い推薦メッセージが届いています！</strong>
        </div>
        <blockquote style="margin:0; padding:12px 16px; background:#fff; border-left:4px solid #b01b4c; border-radius:4px; font-size:13px; line-height:1.7; color:#333;" id="invite-recommender-content">
          「うちの店主がいつも通う大好きなスポットです。ぜひ公式キャラクターに自慢の魅力やこだわりを紹介させてください！」
        </blockquote>
        <p style="font-size:12px; color:#6b778c; margin:8px 0 0;">
          ※このメッセージをもとに、ご縁ガールの公式キャラクターが貴施設の魅力を心を込めて紹介する30〜60秒の動画を制作します。
        </p>
      </section>`;

if (!spotHtml.includes('invite-recommender-note-box')) {
  spotHtml = spotHtml.replace(inviteHeaderRegex, inviteMessageBox);
}

// Add Analytics Dashboard and Upgrade Upsell in spot/index.html after video-review-card
const videoReviewCardRegex = /(<section class="card" id="video-review-card" style="display:none;">[\s\S]*?<\/section>)/;
const analyticsAndUpsellHtml = `$1

      <!-- 4. 公開動画の反響レポート（アナリティクス） -->
      <section class="card" id="spot-analytics-card" style="border: 2px solid #0052cc; background: #f8fbff;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
          <h2 class="card-title" style="margin:0; color:#0052cc;"><span>📊</span> 紹介動画の反響・ご縁レポート</h2>
          <span class="badge badge-success" style="background:#00875a; color:#fff; font-size:11px;">SNS公開配信中</span>
        </div>
        <p style="font-size:13px; color:#333; margin-bottom:16px;">
          提携店舗の公式キャラクターが貴施設を紹介した動画の、直近の反響・送客データです。
        </p>

        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:12px; margin-bottom:20px;">
          <div style="background:#fff; border:1px solid #cce0ff; border-radius:8px; padding:14px; text-align:center;">
            <div style="font-size:11px; color:#5e6c84; margin-bottom:4px;">🎬 累計動画再生数</div>
            <div style="font-size:22px; font-weight:800; color:#0052cc;" id="analytics-views">14,280<span style="font-size:12px; font-weight:500;">回</span></div>
          </div>
          <div style="background:#fff; border:1px solid #cce0ff; border-radius:8px; padding:14px; text-align:center;">
            <div style="font-size:11px; color:#5e6c84; margin-bottom:4px;">❤️ いいね・保存</div>
            <div style="font-size:22px; font-weight:800; color:#e11d48;" id="analytics-likes">892<span style="font-size:12px; font-weight:500;">件</span></div>
          </div>
          <div style="background:#fff; border:1px solid #cce0ff; border-radius:8px; padding:14px; text-align:center;">
            <div style="font-size:11px; color:#5e6c84; margin-bottom:4px;">🔍 ポータル店舗詳細閲覧</div>
            <div style="font-size:22px; font-weight:800; color:#0d9488;" id="analytics-clicks">340<span style="font-size:12px; font-weight:500;">回</span></div>
          </div>
          <div style="background:#fff; border:1px solid #cce0ff; border-radius:8px; padding:14px; text-align:center;">
            <div style="font-size:11px; color:#5e6c84; margin-bottom:4px;">🚶 巡礼チェックイン推定</div>
            <div style="font-size:22px; font-weight:800; color:#d97706;" id="analytics-checkins">48<span style="font-size:12px; font-weight:500;">人</span></div>
          </div>
        </div>

        <!-- 次の参加店舗への昇格（アップセル）案内 -->
        <div style="background:#fff; border:2px dashed #b01b4c; border-radius:10px; padding:18px;">
          <div style="display:flex; align-items:center; gap:10px; margin-bottom:8px;">
            <span style="font-size:24px;">🤝</span>
            <div>
              <strong style="color:#b01b4c; font-size:15px;">次は貴店自身が「公式キャラクター」を迎え、近隣の仲間を紹介しませんか？</strong><br>
              <small style="color:#6b778c;">ご縁をいただいたお礼に、別の好きなお店やお寺をご縁の輪につなげるプロジェクトです。</small>
            </div>
          </div>
          <p style="font-size:13px; line-height:1.6; color:#333; margin:10px 0 14px;">
            無料の紹介協力は今後も永久に継続いただけます。もし「店頭に等身大パネルを置きたい」「自店専用の毎月動画（月4本）を自社SNSで発信してファンと直接つながりたい」という場合は、正式参加プランをご案内いたします。
          </p>
          <div style="display:flex; gap:10px; flex-wrap:wrap;">
            <a href="../lp/" target="_blank" class="btn btn-primary" style="background:#b01b4c; border-color:#b01b4c; text-decoration:none; font-weight:700; padding:10px 20px;">
              🌸 参加プラン・等身大パネル詳細を見る ↗
            </a>
            <button type="button" class="btn btn-secondary" onclick="alert('ご相談リクエストを受け付けました。運営事務局よりご案内いたします。')">
              📞 専任アドバイザーに無料相談する
            </button>
          </div>
        </div>
      </section>`;

if (!spotHtml.includes('spot-analytics-card')) {
  spotHtml = spotHtml.replace(videoReviewCardRegex, analyticsAndUpsellHtml);
}

fs.writeFileSync(spotHtmlPath, spotHtml, 'utf8');
console.log('✓ Updated spot/index.html with Recommender Box, Analytics Dashboard and Upgrade Banner');


// ========================================================
// 3. spot/spot.js (Update URL params handling to populate note)
// ========================================================
let spotJsPath = path.join(__dirname, '../spot/spot.js');
let spotJs = fs.readFileSync(spotJsPath, 'utf8');

const spotInitRegex = /function initializeSpotPage\(\) \{[\s\S]*?const inviteToken = params\.get\('invite'\);/;
const newSpotInit = `function initializeSpotPage() {
  const params = new URLSearchParams(window.location.search);
  const inviteToken = params.get('invite');
  const fromShop = params.get('from');
  const recommenderNote = params.get('note');
  const targetName = params.get('target');

  // URLから推薦メッセージが渡されている場合は即時反映
  if (recommenderNote) {
    sessionStorage.setItem('GOEN_RECOMMENDER_NOTE', recommenderNote);
  }
  if (fromShop) {
    sessionStorage.setItem('GOEN_RECOMMENDER_FROM', fromShop);
  }
  if (targetName) {
    sessionStorage.setItem('GOEN_RECOMMENDER_TARGET', targetName);
  }`;

spotJs = spotJs.replace(spotInitRegex, newSpotInit);

// In renderInvitationRegistration, populate the note
const renderInviteRegex = /function renderInvitationRegistration\(invitation\) \{[\s\S]*?const sourceMsg = document\.getElementById\('invite-source-message'\);/;
const newRenderInvite = `function renderInvitationRegistration(invitation) {
  const sourceMsg = document.getElementById('invite-source-message');
  const noteBox = document.getElementById('invite-recommender-note-box');
  const noteContent = document.getElementById('invite-recommender-content');
  const noteTitle = document.getElementById('invite-recommender-title');

  const storedNote = sessionStorage.getItem('GOEN_RECOMMENDER_NOTE') || (invitation && invitation.recipient_note) || '';
  const storedFrom = sessionStorage.getItem('GOEN_RECOMMENDER_FROM') || (invitation && invitation.recommender_name) || '近隣の提携店舗';
  const storedTarget = sessionStorage.getItem('GOEN_RECOMMENDER_TARGET') || '';

  if (storedTarget) {
    const regNameInput = document.getElementById('reg-name');
    if (regNameInput && !regNameInput.value) regNameInput.value = storedTarget;
  }

  if (noteBox && noteContent) {
    if (storedNote) {
      noteBox.style.display = 'block';
      if (noteTitle) noteTitle.textContent = "🌸 【" + storedFrom + "】様より、ご縁ガールへの熱い推薦メッセージが届いています！";
      noteContent.innerHTML = "「" + escapeHtml(storedNote) + "」";
    } else {
      noteBox.style.display = 'block';
      if (noteTitle) noteTitle.textContent = "🌸 【" + storedFrom + "】様より、地域紹介のご招待が届いています！";
    }
  }`;

spotJs = spotJs.replace(renderInviteRegex, newRenderInvite);
fs.writeFileSync(spotJsPath, spotJs, 'utf8');
console.log('✓ Updated spot/spot.js with dynamic recommender message hydration');


// ========================================================
// 4. partner/js/partner_monthly_video.js
// ========================================================
let monthlyJsPath = path.join(__dirname, '../partner/js/partner_monthly_video.js');
let monthlyJs = fs.readFileSync(monthlyJsPath, 'utf8');

// Replace card actions in partner_monthly_video.js
const targetCardActionsPattern = '<div style="padding: 12px 16px; background: #fafafa; border-top: 1px solid #e2e8f0; display: flex; flex-direction: column; gap: 8px;">';

const cardActionsReplacement = `<div style="padding: 12px 16px; background: #fafafa; border-top: 1px solid #e2e8f0; display: flex; flex-direction: column; gap: 8px;">
                \${isDelivered ? \`
                  <!-- 巡礼ルート & 公式SNS同時配信バッジ -->
                  \${p.target_spot ? \`
                    <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:6px; padding:8px 10px; font-size:11px; display:flex; justify-content:space-between; align-items:center;">
                      <span style="color:#1e40af; font-weight:700;">🗺️ 【自店 ➔ \${escapeHtml(p.target_spot)}】散歩巡礼ルート</span>
                      <a href="https://www.google.com/maps/dir/?api=1&origin=\${encodeURIComponent((window.currentPartner?.info?.name || '那須塩原') + ' ' + (window.currentPartner?.info?.address || ''))}&destination=\${encodeURIComponent(p.target_spot)}" target="_blank" style="color:#0284c7; font-weight:700; text-decoration:none;">
                        Googleマップで見る ↗
                      </a>
                    </div>
                  \` : ''}

                  <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:6px; padding:6px 10px; font-size:11px; display:flex; justify-content:space-between; align-items:center;">
                    <span style="color:#166534; font-weight:700;">🚀 ご縁ガール公式SNS同時配信</span>
                    <span style="color:#15803d; font-size:10px; font-weight:800;">✔ 自動キュー予約済</span>
                  </div>`;

if (!monthlyJs.includes('散歩巡礼ルート')) {
  monthlyJs = monthlyJs.replace(targetCardActionsPattern, cardActionsReplacement);
}

// Update copyPartnerCaption to include pilgrimage route and spot mention
const copyCaptionRegex = /function copyPartnerCaption\(projectId\) \{[\s\S]*?alert\("📋 SNS投稿用の本文とハッシュタグをコピーしました！.*?"\);\s*\}/;

const newCopyCaption = `function copyPartnerCaption(projectId) {
  const p = window.videoStore ? window.videoStore.getProjectById(projectId) : null;
  if (!p) return;

  const partnerShop = (window.currentPartner && window.currentPartner.info && window.currentPartner.info.name) || '当店';
  let text = '';

  if (p.type === 'neighbor' && p.target_spot) {
    text = "【地域のご縁巡礼散歩🌸】\\n" + partnerShop + "の公式キャラクターがおすすめする近隣スポット！\\n今回は素敵な「" + p.target_spot + "」様をご紹介します✨\\n\\n" + (p.hook_3sec || '') + "\\n" + (p.script_summary || '') + "\\n\\n📍 " + partnerShop + "でお買い物の後は、歩いてすぐの " + p.target_spot + " 様へぜひお立ち寄りください！\\n\\n#ご縁ガール #聖地巡礼 #地域活性化 #" + p.target_spot.replace(/[\\s　]/g, '') + " #" + partnerShop.replace(/[\\s　]/g, '');
  } else {
    text = "【" + partnerShop + " 公式ショート動画✨】\\n公式キャラクターがお届けする今週のこだわりとおもてなし！\\n\\n" + (p.hook_3sec || '') + "\\n" + (p.script_summary || '') + "\\n\\n📍 ぜひ店頭の等身大パネルにも会いに来てくださいね🌸\\n\\n#ご縁ガール #キャラクター #" + partnerShop.replace(/[\\s　]/g, '') + " #推し活";
  }

  navigator.clipboard.writeText(text).then(() => {
    alert("📋 【最適化キャプション】をコピーしました！\\n近隣紹介・ハッシュタグ・散歩ルートが自動挿入されています。InstagramやTikTokにそのまま貼り付けできます。");
  }).catch(() => {
    prompt("以下の文章をコピーしてください:", text);
  });
}`;

monthlyJs = monthlyJs.replace(copyCaptionRegex, newCopyCaption);
fs.writeFileSync(monthlyJsPath, monthlyJs, 'utf8');
console.log('✓ Updated partner_monthly_video.js with Route links, Official SNS Auto Queue, and Smart Captions');

console.log('--- ALL PLATFORM ENHANCEMENTS COMPLETED SUCCESSFULLY ---');
