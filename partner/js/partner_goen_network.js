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

  const mailSubject = `【貴店を公式SNSでご紹介させてください】${shopName}より動画制作・掲載のお願い`;
  const mailBody = `◯◯ 様
（店主様 / ご担当者様）

突然のご連絡を失礼いたします。
近隣で店舗を営んでおります、${shopName}と申します。
いつも素晴らしいお店だなと拝見（利用）させていただいております。

自店だけを宣伝するSNSから、地域みんなで紹介し合うSNSへ。
「感謝のご縁をつなぐ」地域SNSネットワーク
ご縁ガールは、参加企業・店舗をつなぐ地域SNSネットワークです。

この度、当方の公式SNSに投稿させていただいて、貴店をご紹介したいと思います。

当店のアカウント（Instagramリール、TikTok、YouTubeショート等）にて、
地域のお客様や当店のフォロワーに向けて、ぜひ日頃からおすすめしたい素敵なお店として、
貴店の魅力や看板メニューをPRするショート動画を制作・投稿させていただきたくご連絡いたしました。

━━━━━━━━━━━━━━━━━━━━━━━━━━
◆ 本企画の安心ポイント
1. 【完全無料】：動画の制作費・掲載費用は一切かかりません（当店の紹介枠を活用して制作するため、貴店への費用負担は一切ございません）。
2. 【投稿前に事前確認】：投稿前に、制作動画の確認のために、動画をお送りして、承認後に投稿させていただきます。勝手に公開される心配は一切ございません。
3. 【手間なし・簡単】：面倒な原稿執筆や取材対応、写真撮影の準備は不要です。
━━━━━━━━━━━━━━━━━━━━━━━━━━

つきましては、動画制作にあたり掲載の許可（承諾）をいただきたく存じます。

相手店舗に動画許可のURLを送って、そのURLを開いて、公式ホームページ、Googleマップ、SNSのURLを入力するだけで、簡単に登録できるようになってます。

投稿前に、制作動画の確認のために、動画をお送りして、承認後に投稿させていただきますので、どうぞご安心ください。

大変お手数をおかけいたしますが、以下のURLよりご登録・掲載のご承諾をいただけますと幸いです。

▼ 動画制作・掲載許可のご登録はこちら（1分で完了します）
${spotUrl}

日頃から当店が自信を持っておすすめしたい大切なお店として、ぜひ地域の皆様へ魅力を広く発信させていただければ幸いです。
「ぜひ紹介してほしい！」と思っていただけましたら、上記URLよりご登録いただけますと大変嬉しく思います。

何かご不明な点などがございましたら、お気軽に当店までご連絡ください。
今後とも地域を一緒に盛り上げていければ幸いです。何卒よろしくお願い申し上げます。

--------------------------------------------------
${shopName}
--------------------------------------------------`;

  const lineBody = `◯◯様、突然のご連絡失礼します！${shopName}です。
いつも素敵なお店だなと拝見しております！

自店だけを宣伝するSNSから、地域みんなで紹介し合うSNSへ。
「感謝のご縁をつなぐ」地域SNSネットワーク
ご縁ガールは、参加企業・店舗をつなぐ地域SNSネットワークです。

この度、当方の公式SNSに投稿させていただいて、ぜひ貴店をご紹介したいと思います！

当店のSNS（InstagramやTikTok等）で、地域のお客様やフォロワーに向けて貴店の魅力をショート動画でPRさせていただきます。
制作費や掲載費用などは一切かかりません（完全無料です）。

もちろん、投稿前に、制作動画の確認のために、動画をお送りして、承認後に投稿させていただきますのでご安心ください！

URLを開いて、公式ホームページ、Googleマップ、SNSのURLを入力するだけで、簡単に登録できるようになってます。
ぜひ当店のお客様や地域の皆様に貴店をご紹介したいので、もしよろしければ以下のURLから「ぜひ！」とご登録いただけますと嬉しいです🙇‍♂️✨

▼ 動画制作・掲載許可はこちらから（1分で完了）
${spotUrl}`;

  container.innerHTML = `
    <div class="card" style="max-width: 780px; margin: 0 auto; box-shadow: 0 4px 16px rgba(0,0,0,0.06);">
      <div class="card-header" style="border-bottom: 1px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 20px;">
        <h2 class="card-title" style="font-size: 19px; font-weight: 800; color: #0f172a; display: flex; align-items: center; gap: 8px;">
          <span>🤝</span>
          <span>② 近隣のおすすめ店舗の動画制作の許可をとる</span>
        </h2>
        <div style="background: #eff6ff; border: 2px solid #3b82f6; border-radius: 8px; padding: 14px 18px; margin-top: 14px; font-size: 14px; color: #1e3a8a; line-height: 1.7;">
          <div style="font-weight: 800; color: #1d4ed8; margin-bottom: 6px; font-size: 14.5px;">
            🌸 自店だけを宣伝するSNSから、地域みんなで紹介し合うSNSへ。<br>
            「感謝のご縁をつなぐ」地域SNSネットワーク<br>
            <span style="font-size: 13px; font-weight: 600; color: #2563eb;">ご縁ガールは、参加企業・店舗をつなぐ地域SNSネットワークです。</span>
          </div>
          <div style="border-top: 1px dashed #93c5fd; padding-top: 8px; margin-top: 8px; font-weight: 700;">
            📢 当方の公式SNSに投稿させていただいて、貴店をご紹介したいと思います。<br>
            相手店舗に動画許可のURLを送って、そのURLを開いて、公式ホームページ、Googleマップ、SNSのURLを入力するだけで、簡単に登録できるようになってます。<br>
            <span style="color: #0369a1; display: inline-block; margin-top: 4px;">※投稿前に、制作動画の確認のために、動画をお送りして、承認後に投稿させていただきます。（勝手に公開される心配がないため、相手店舗様も100%安心して登録できます）</span>
          </div>
        </div>
      </div>

      <!-- 1. 相手店舗への添付URL（クリックで直接見れるリンク） -->
      <div style="background: #f0fdf4; border: 2px solid #22c55e; border-radius: 10px; padding: 18px; margin-bottom: 24px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; flex-wrap: wrap; gap: 8px;">
          <label style="font-weight: 800; font-size: 14.5px; color: #15803d; display: flex; align-items: center; gap: 6px;">
            <span>🔗</span>
            <span>相手店舗への添付URL（動画制作の許可・承諾ページ）</span>
          </label>
          <span style="font-size: 12px; color: #15803d; font-weight: 700;">※URLをクリックして実際のページを確認できます</span>
        </div>
        <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center;">
          <a href="${spotUrl}" target="_blank" rel="noopener noreferrer" id="network-invite-url-link" style="flex: 1; min-width: 260px; font-size: 14px; font-weight: 700; color: #0284c7; background: #fff; height: 44px; border: 1.5px solid #86efac; padding: 0 14px; border-radius: 6px; display: flex; align-items: center; text-decoration: underline; word-break: break-all;" title="クリックしてページを開く">
            ${spotUrl} <span style="font-size: 11.5px; margin-left: 8px; color: #64748b; text-decoration: none;">↗ クリックして開く</span>
          </a>
          <input type="hidden" id="network-invite-url" value="${spotUrl}">
          <button type="button" class="btn btn-primary" onclick="copyNetworkInvitationUrl()" style="white-space: nowrap; font-weight: 800; font-size: 14px; background: #16a34a; border: none; padding: 0 20px; height: 44px; border-radius: 6px; cursor: pointer; box-shadow: 0 2px 6px rgba(22,163,74,0.3);">📋 URLをコピー</button>
          <a href="${spotUrl}" target="_blank" rel="noopener noreferrer" style="white-space: nowrap; font-weight: 800; font-size: 14px; background: #0284c7; color: #fff; border: none; padding: 0 20px; height: 44px; border-radius: 6px; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; box-shadow: 0 2px 6px rgba(2,132,199,0.3);">↗ ページを見る</a>
        </div>
        <small style="color: #166534; font-size: 12px; margin-top: 8px; display: block;">※上記のURLをクリックすると、相手店舗が実際にアクセスする公式承諾ページが開きます</small>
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
          <textarea id="network-invite-email-body" class="form-textarea" rows="22" readonly style="font-size: 12.5px; line-height: 1.65; background: #f8fafc; margin-top: 4px; font-family: monospace; border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px; width: 100%; resize: vertical;">${escapeHtml(mailBody)}</textarea>
        </div>
      </div>

      <!-- 3. LINE用ショートメッセージ例題 -->
      <div style="background: #fff; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 18px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; flex-wrap: wrap; gap: 10px;">
          <strong style="color: #059669; font-size: 13.5px; display: flex; align-items: center; gap: 6px;">💬 LINE・チャット用 メッセージ例題</strong>
          <button type="button" class="btn btn-secondary btn-sm" onclick="copyNetworkInvitationLine()" style="font-size: 12px; padding: 6px 14px; background: #059669; color: #fff; border: none; border-radius: 6px; font-weight: 700; cursor: pointer;">📋 LINE文面をコピー</button>
        </div>
        <textarea id="network-invite-line-body" class="form-textarea" rows="8" readonly style="font-size: 12px; line-height: 1.55; background: #f8fafc; font-family: monospace; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; width: 100%;">${escapeHtml(lineBody)}</textarea>
      </div>
    </div>
  `;
}

function copyNetworkInvitationUrl() {
  const spotUrl = 'https://goengirl.com/spot/';
  navigator.clipboard?.writeText(spotUrl)
    .then(() => alert('✅ 添付URL（https://goengirl.com/spot/）をコピーしました！'))
    .catch(() => {
      const input = document.getElementById('network-invite-url');
      if (input) {
        input.type = 'text';
        input.select();
        document.execCommand('copy');
        input.type = 'hidden';
        alert('✅ 添付URLをコピーしました！');
      }
    });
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
