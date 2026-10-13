// ==========================================================================
// ご縁ネットワーク（近隣のおすすめ店舗の動画制作の許可をとる）
// 添付URL（https://goengirl.com/spot/）とメール例題をそのままコピーして送るだけのシンプル設計
// ==========================================================================

function renderPartnerGoenNetworkTab() {
  const container = document.getElementById('tab-partner-goen-network');
  if (!container) return;

  const currentShop = (typeof partnerStore !== 'undefined' && partnerStore.getCurrentShop) ? partnerStore.getCurrentShop() : {};
  const shopName = currentShop.info?.name || '自店';
  const currentShopId = (typeof partnerStore !== 'undefined' && partnerStore.currentShopId) ? partnerStore.currentShopId : (currentShop.info?.id || 'C001');
  const spotUrl = 'https://goengirl.com/spot/?ref=' + encodeURIComponent(currentShopId);

  const mailSubject = `【貴社をSNSでご紹介させてください】${shopName}より動画制作・掲載のお願い`;
  const mailBody = `◯◯ 様

お世話になっております、${shopName}と申します。
日頃より貴社の素晴らしいお取り組みやご活躍を拝見（利用）させていただいております。

自店だけを宣伝するSNSから、地域みんなで紹介し合うSNSへ。
「感謝のご縁をつなぐ」地域SNSネットワークの
ご縁ガールプロジェクトに参加しております。

ご縁ガールプロジェクトはこちら
https://goengirl.com/lp/

弊社では、日頃からお世話になっている近隣の素敵な企業・店舗様として、
ぜひ貴社の魅力やおすすめポイントを、弊社の公式SNS（Instagramリール、TikTok、YouTubeショート等）にて地域のお客様やフォロワーの皆様へ広くご紹介させていただきたいと考えております。

つきましては、貴社のPRショート動画を制作・投稿させていただきたく、掲載のご承諾をお願い申し上げます。

━━━━━━━━━━━━━━━━━━━━━━━━━━
◆ 貴社にとっての安心ポイント（費用や手間は一切かかりません）
━━━━━━━━━━━━━━━━━━━━━━━━━━
1. 【完全無料】：制作費・掲載費などは一切かかりません。
   （弊社が参加しているプロジェクトの紹介枠を活用するため、貴社への費用負担やご請求は一切ございません）

2. 【投稿前に事前確認】：完成した動画は、公開前に必ず貴社へお送りいたします。
   内容をご確認いただき、ご了承（承認）をいただいた後にのみ公開いたしますので、勝手に投稿される心配は一切ございません。

3. 【手間なし・写真準備も不要】：取材対応や原稿作成、特別な写真撮影などのご準備は不要です。
   貴社の公式ホームページ、Googleマップ、SNSなどの公開URLをお知らせいただくだけで、当プロジェクト側で魅力的なPR動画を制作いたします。

4. 【営業時間や料金の変更も安心】：営業時間・定休日・料金などの変動する情報は動画内には入れず、SNS投稿時のタグ付けにより貴社の公式アカウントへ直接誘導いたします。情報のズレや変更の心配なくずっと安心してご活用いただけます。
━━━━━━━━━━━━━━━━━━━━━━━━━━

動画制作・掲載のご承諾は、以下の専用URLより簡単にお手続きいただけます。
画面を開いていただき、貴社のホームページやGoogleマップ等のURLを入力するだけで、1〜2分程度で完了いたします。

▼ 動画制作・掲載許可のご登録はこちら（約1分で完了）
${spotUrl}

近隣で事業・商売を営む仲間として、地域のみんなでお互いを紹介し合い、地域の活性化や新しいお客様とのご縁づくりにつながればと願っております。

突然のご案内となり大変恐縮ではございますが、本企画の趣旨にご賛同いただき、「ぜひ紹介してほしい」と思っていただけましたら、上記URLよりご登録いただけますと大変嬉しく存じます。

ご不明な点やご質問などがございましたら、いつでも弊社までお気軽にお問い合わせください。
今後とも地域を一緒に盛り上げていければ幸いでございます。何卒よろしくお願い申し上げます。

--------------------------------------------------
${shopName}
--------------------------------------------------`;

  const lineBody = `◯◯様、お世話になっております！${shopName}です。
日頃より素晴らしいお取り組みを拝見しております！

自店だけを宣伝するSNSから、地域みんなで紹介し合うSNSへ。
「感謝のご縁をつなぐ」地域SNSネットワークの
ご縁ガールプロジェクトに参加しております。
（プロジェクト詳細: https://goengirl.com/lp/ ）

この度、近隣の大切なおすすめ先として、弊社の公式SNS（InstagramやTikTok等）でぜひ貴社の魅力をショート動画でご紹介したくご連絡いたしました！

【安心ポイント】
・完全無料（弊社の紹介枠のため、貴社への費用負担は一切ありません）
・事前確認あり（完成した動画を事前にお送りし、ご確認・OKをいただいてから公開します）
・手間なし（貴社のホームページやGoogleマップ、SNSのURLをお知らせいただくだけでOKです）
・変動情報なし（営業時間・料金等は動画に入れず、SNSのタグ付けで貴社アカウントへ誘導するため情報変更があっても安心です）

ぜひ地域のお客様に貴社の魅力をPRさせていただければ嬉しいです！
もしよろしければ、以下のURLよりご承諾・ご登録をお願いできますでしょうか？🙇‍♂️✨

▼ 動画制作・掲載許可はこちら（1分で完了）
${spotUrl}`;

  setTimeout(renderPartnerMailSendHistory, 50);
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
            「感謝のご縁をつなぐ」地域SNSネットワークの「ご縁ガールプロジェクト」に参加しております。<br>
            <span style="font-size: 13px; font-weight: 600; color: #2563eb;">プロジェクト詳細: <a href="https://goengirl.com/lp/" target="_blank" rel="noopener noreferrer" style="color: #2563eb; text-decoration: underline;">https://goengirl.com/lp/</a></span>
          </div>
          <div style="border-top: 1px dashed #93c5fd; padding-top: 8px; margin-top: 8px; font-weight: 700;">
            📢 近隣のおすすめ企業・店舗様へ下記のメールまたはLINE例文を送るだけでOKです。<br>
            相手企業・店舗様は届いたURLを開き、公式HP・Googleマップ・SNSのURLを入力するだけで簡単に承諾・登録できます。<br>
            <span style="color: #0369a1; display: inline-block; margin-top: 4px;">※制作した動画は必ず事前に相手企業・店舗様へ確認をお送りし、承認後に公開されるため、相手様も100%安心してご登録いただけます。</span>
          </div>
        </div>
      </div>

      <!-- 1. 相手店舗への添付URL（クリックで直接見れるリンク） -->
      <div style="background: #f0fdf4; border: 2px solid #22c55e; border-radius: 10px; padding: 18px; margin-bottom: 24px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; flex-wrap: wrap; gap: 8px;">
          <div>
            <div style="font-weight: 800; font-size: 15px; color: #e11d48; margin-bottom: 4px; display: flex; align-items: center; gap: 6px;">
              <span>▼</span> <span>動画制作・掲載許可のご登録はこちら（約1分で完了）</span>
            </div>
            <label style="font-weight: 800; font-size: 13px; color: #15803d; display: flex; align-items: center; gap: 6px;">
              <span>🔗</span>
              <span>相手店舗への添付URL（動画制作の許可・承諾ページ）</span>
            </label>
          </div>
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

      <!-- ⚡ 相手のメールアドレスを入れるだけで簡単メール送信 -->
      <div style="background: linear-gradient(135deg, #fff1f2, #ffe4e6); border: 2px solid #f43f5e; border-radius: 10px; padding: 18px 20px; margin-bottom: 24px; box-shadow: 0 4px 14px rgba(244,63,94,0.12);">
        <div style="font-size: 15px; font-weight: 800; color: #be123c; margin-bottom: 4px; display: flex; align-items: center; gap: 8px;">
          <span>⚡</span> <span>相手のメールアドレスを入力して、ワンクリックで簡単メール送信！</span>
        </div>
        <p style="margin: 0 0 12px; font-size: 12.5px; color: #881337; line-height: 1.5;">
          本文を手動でコピー＆ペーストする手間なし！相手店舗のメールアドレスを入力して送信ボタンを押すだけで、宛先・件名・本文（承諾URL付き）が自動セットされた状態でメールソフトが起動し、すぐに送信できます。
        </p>
        <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center;">
          <input type="email" id="partner-direct-send-email" placeholder="相手店舗のメールアドレスを入力 (例: info@partner-shop.jp)" style="flex: 1; min-width: 260px; height: 44px; padding: 0 14px; border: 1.5px solid #fb7185; border-radius: 6px; font-size: 13.5px; background: #fff; box-sizing: border-box;">
          <button type="button" onclick="sendPartnerDirectInvitationEmail()" style="white-space: nowrap; font-weight: 800; font-size: 14px; background: #e11d48; color: #fff; border: none; padding: 0 22px; height: 44px; border-radius: 6px; cursor: pointer; display: flex; align-items: center; gap: 6px; box-shadow: 0 3px 10px rgba(225, 29, 72, 0.3);">
            <span>✉️</span> <span>メールソフトを開いて送信</span>
          </button>
        </div>
        <div id="partner-mail-send-history" style="margin-top: 10px; font-size: 11.5px; color: #9f1239;"></div>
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


function renderPartnerMailSendHistory() {
  const container = document.getElementById('partner-mail-send-history');
  if (!container) return;
  try {
    const logs = JSON.parse(localStorage.getItem('goen_partner_invitation_mail_logs') || '[]');
    if (logs.length > 0) {
      container.innerHTML = '📨 <strong>直近の送信履歴:</strong> ' + logs.slice(0, 3).map(l => `${escapeHtml(l.email)} (${escapeHtml(l.date)})`).join(' ｜ ');
    }
  } catch (_) {}
}

function sendPartnerDirectInvitationEmail() {
  const emailInput = document.getElementById('partner-direct-send-email');
  const email = (emailInput?.value || '').trim();
  if (!email || !email.includes('@')) {
    alert('相手店舗のメールアドレスを正しく入力してください。');
    if (emailInput) emailInput.focus();
    return;
  }

  const subject = document.getElementById('network-invite-email-subject')?.value || '';
  const body = document.getElementById('network-invite-email-body')?.value || '';

  const mailtoUrl = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  // 送信ログを記録
  try {
    const logs = JSON.parse(localStorage.getItem('goen_partner_invitation_mail_logs') || '[]');
    logs.unshift({
      email,
      date: new Date().toLocaleString('ja-JP'),
      subject
    });
    localStorage.setItem('goen_partner_invitation_mail_logs', JSON.stringify(logs.slice(0, 20)));
    renderPartnerMailSendHistory();
  } catch (_) {}

  // メーラーを起動
  window.location.href = mailtoUrl;

  alert(`✅ メールソフトを起動しました！\n\n【宛先】: ${email}\n【件名】: ${subject}\n\n宛先・件名・承諾URL入り本文が自動入力されていますので、内容をご確認のうえ送信してください。`);
}

if (typeof window !== 'undefined') {
  window.renderPartnerGoenNetworkTab = renderPartnerGoenNetworkTab;
  window.copyNetworkInvitationUrl = copyNetworkInvitationUrl;
  window.copyNetworkInvitationEmail = copyNetworkInvitationEmail;
  window.copyNetworkInvitationLine = copyNetworkInvitationLine;
  window.sendPartnerDirectInvitationEmail = sendPartnerDirectInvitationEmail;
  window.renderPartnerMailSendHistory = renderPartnerMailSendHistory;
}
