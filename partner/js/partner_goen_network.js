// ==========================================================================
// ご縁ネットワーク（近隣のおすすめ店舗の動画制作の許可をとる）
// 添付URL（https://goengirl.com/spot/）とメール例題をそのままコピーして送るだけのシンプル設計
// ==========================================================================

function renderPartnerGoenNetworkTab() {
  const container = document.getElementById('tab-partner-goen-network');
  if (!container) return;

  const currentShop = (typeof partnerStore !== 'undefined' && partnerStore.getCurrentShop) ? partnerStore.getCurrentShop() : {};
  const shopName = currentShop.info?.name || '自店';
  const spotUrl = 'https://goengirl.com/spot/';

  const mailSubject = `【動画紹介のご相談】${shopName}より動画制作・掲載許可のお願い`;
  const mailBody = `◯◯ 様

いつも大変お世話になっております。${shopName}です。

この度、地域の店舗や魅力をPRするショート動画企画「ご縁ガール」において、
ぜひ日頃からおすすめしている貴店舗様をショート動画でご紹介させていただきたくご連絡いたしました。

動画制作にあたり簡単な掲載許可（承諾）をいただきたく存じます。
※掲載費や制作費用などは一切かかりません（当店の紹介枠にて運営事務局が制作いたします）。

URLを開いて、公式ホームページ、Googleマップ、SNSのURLを入力するだけで、簡単に登録できるようになってます。
大変お手数をおかけいたしますが、以下のURLよりご登録・掲載のご承諾をいただけますと幸いです。

▼ 動画制作・掲載許可のご確認URL
${spotUrl}

何かご不明な点がございましたらお気軽にお知らせください。
どうぞよろしくお願い申し上げます。

--------------------------------------------------
${shopName}
--------------------------------------------------`;

  const lineBody = `いつもお世話になっております！${shopName}です。
この度、地域のPRショート動画にて、ぜひ貴店をご紹介したくご連絡しました！
掲載費用は一切かかりません。URLを開いて、公式ホームページ、Googleマップ、SNSのURLを入力するだけで簡単に登録できるようになってますので、もしよろしければ以下のURLからご協力いただけますと嬉しいです🙇‍♂️✨

▼ 動画制作・掲載許可はこちらから
${spotUrl}`;

  container.innerHTML = `
    <div class="card" style="max-width: 760px; margin: 0 auto; box-shadow: 0 4px 16px rgba(0,0,0,0.06);">
      <div class="card-header" style="border-bottom: 1px solid #e2e8f0; padding-bottom: 14px; margin-bottom: 20px;">
        <h2 class="card-title" style="font-size: 18px; font-weight: 800; color: #0f172a; display: flex; align-items: center; gap: 8px;">
          <span>🤝</span>
          <span>② 近隣のおすすめ店舗の動画制作の許可をとる</span>
        </h2>
        <div style="background: #eff6ff; border: 1.5px solid #93c5fd; border-radius: 8px; padding: 12px 16px; margin-top: 12px; font-size: 13.5px; color: #1e40af; line-height: 1.6; font-weight: 700;">
          💡 相手店舗に動画許可のURLを送って、そのURLを開いて、公式ホームページ、Googleマップ、SNSのURLを入力するだけで、簡単に登録できるようになってます。
        </div>
      </div>

      <!-- 1. 相手店舗への添付URL -->
      <div style="background: #f0fdf4; border: 2px solid #22c55e; border-radius: 10px; padding: 18px; margin-bottom: 24px;">
        <label style="display: block; font-weight: 800; font-size: 14px; color: #15803d; margin-bottom: 8px;">
          🔗 相手店舗への添付URL（動画制作の許可・承諾ページ）
        </label>
        <div style="display: flex; gap: 10px; flex-wrap: wrap;">
          <input id="network-invite-url" class="form-input" readonly value="${spotUrl}" style="flex: 1; min-width: 260px; font-size: 14px; font-weight: 700; color: #0284c7; background: #fff; height: 44px; border: 1.5px solid #86efac; padding: 0 14px; border-radius: 6px;">
          <button type="button" class="btn btn-primary" onclick="copyNetworkInvitationUrl()" style="white-space: nowrap; font-weight: 800; font-size: 14px; background: #16a34a; border: none; padding: 0 24px; height: 44px; border-radius: 6px; cursor: pointer; box-shadow: 0 2px 6px rgba(22,163,74,0.3);">📋 URLをコピー</button>
        </div>
        <small style="color: #166534; font-size: 12px; margin-top: 8px; display: block;">※相手店舗がアクセスしてワンタップで動画制作の許可ができる公式ページです</small>
      </div>

      <!-- 2. メール送信用の例題（そのまま使える例文テンプレート） -->
      <div style="background: #fff; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 20px; margin-bottom: 24px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; flex-wrap: wrap; gap: 10px;">
          <label style="font-weight: 800; font-size: 14.5px; color: #1e293b; display: flex; align-items: center; gap: 6px;">
            ✉️ メール送信用の例題（そのまま使える例文テンプレート）
          </label>
          <button type="button" class="btn btn-primary" onclick="copyNetworkInvitationEmail()" style="font-size: 13px; font-weight: 800; background: #0284c7; border: none; padding: 8px 18px; border-radius: 6px; cursor: pointer; box-shadow: 0 2px 8px rgba(2,132,199,0.3);">
            📋 メール本文を丸ごとコピー
          </button>
        </div>
        <div style="margin-bottom: 12px;">
          <small style="color: #64748b; font-weight: 700; font-size: 12px;">件名:</small>
          <input id="network-invite-email-subject" class="form-input" readonly value="${escapeHtml(mailSubject)}" style="font-size: 13px; font-weight: 600; background: #f8fafc; margin-top: 4px; height: 38px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 12px; width: 100%;">
        </div>
        <div>
          <small style="color: #64748b; font-weight: 700; font-size: 12px;">本文（添付URL付き）:</small>
          <textarea id="network-invite-email-body" class="form-textarea" rows="16" readonly style="font-size: 12.5px; line-height: 1.6; background: #f8fafc; margin-top: 4px; font-family: monospace; border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px; width: 100%; resize: vertical;">${escapeHtml(mailBody)}</textarea>
        </div>
      </div>

      <!-- 3. LINE用ショートメッセージ例題 -->
      <div style="background: #fff; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 18px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; flex-wrap: wrap; gap: 10px;">
          <strong style="color: #059669; font-size: 13.5px; display: flex; align-items: center; gap: 6px;">💬 LINE・チャット用 メッセージ例題</strong>
          <button type="button" class="btn btn-secondary btn-sm" onclick="copyNetworkInvitationLine()" style="font-size: 12px; padding: 6px 14px; background: #059669; color: #fff; border: none; border-radius: 6px; font-weight: 700; cursor: pointer;">📋 LINE文面をコピー</button>
        </div>
        <textarea id="network-invite-line-body" class="form-textarea" rows="5" readonly style="font-size: 12px; line-height: 1.5; background: #f8fafc; font-family: monospace; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; width: 100%;">${escapeHtml(lineBody)}</textarea>
      </div>
    </div>
  `;
}

function copyNetworkInvitationUrl() {
  const input = document.getElementById('network-invite-url');
  if (!input) return;
  input.select();
  navigator.clipboard?.writeText(input.value)
    .then(() => alert('✅ 添付URL（https://goengirl.com/spot/）をコピーしました！'))
    .catch(() => document.execCommand('copy'));
}

function copyNetworkInvitationEmail() {
  const subject = document.getElementById('network-invite-email-subject')?.value || '';
  const body = document.getElementById('network-invite-email-body')?.value || '';
  const text = `件名: ${subject}\n\n${body}`;
  navigator.clipboard?.writeText(text)
    .then(() => alert('✅ メール例文（件名・本文・添付URL）を丸ごとコピーしました！\nメールソフトに貼り付けてそのままお使いいただけます。'))
    .catch(() => alert('コピーに失敗しました。テキストエリアから直接コピーしてください。'));
}

function copyNetworkInvitationLine() {
  const body = document.getElementById('network-invite-line-body')?.value || '';
  navigator.clipboard?.writeText(body)
    .then(() => alert('✅ LINE用メッセージをコピーしました！'))
    .catch(() => alert('コピーに失敗しました。'));
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

if (typeof window !== 'undefined') {
  window.renderPartnerGoenNetworkTab = renderPartnerGoenNetworkTab;
  window.copyNetworkInvitationUrl = copyNetworkInvitationUrl;
  window.copyNetworkInvitationEmail = copyNetworkInvitationEmail;
  window.copyNetworkInvitationLine = copyNetworkInvitationLine;
}
