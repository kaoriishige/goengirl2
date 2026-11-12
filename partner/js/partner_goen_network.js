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

  const audienceText = (shopName.includes('ホテル') || shopName.includes('旅館')) ? '当ホテルの宿泊客の皆様' : '当店のお客様やフォロワーの皆様';

  const mailSubject = `【ご縁ガール】${shopName}の公式SNSで貴店をご紹介させていただけませんか？（制作費・掲載費は無料／事前確認あり）`;
  const mailBody = `◯◯ 様

突然のご連絡で失礼いたします。
${shopName}と申します。
日頃より貴社の素晴らしいお取り組みやご活躍を拝見させていただいております。

自店だけを宣伝するSNSから、地域みんなで紹介し合うSNSへ。
弊社では現在、地域の企業・店舗同士で魅力を紹介し合う「ご縁ガールプロジェクト」に参加しており、自社の公式SNS（Instagramリール、TikTok、YouTube等）でショート動画を発信しております。

この度、日頃からお世話になっている近隣の素敵な店舗様として、ぜひ弊社の公式SNSにて貴店の魅力を地域のお客様や${audienceText}へご紹介させていただきたく、ご連絡いたしました。

貴店にご負担いただく費用は一切ございません。その理由も含め、1分ほどでお読みいただける内容にまとめました。

◆ 貴店の費用が完全無料の理由
弊社が参加している「ご縁ガール」では、毎月4本のSNS動画を制作・発信しています。
内訳は「自店のPR動画 2本」と「近隣のおすすめ店をご紹介する動画 2本」です。

今回はこの「近隣のおすすめ店をご紹介する枠（2本）」を使わせていただき、貴店をご紹介いたします。
動画の制作費・掲載費はすべて弊社が負担している月額費用に含まれているため、ご紹介される側の貴店には費用のご負担やご請求は一切ございません。
また、貴店が当プロジェクトに入会いただく必要も、後から費用が発生することもございません。

ご縁ガールプロジェクトの詳細はこちら
https://goengirl.com/lp/

◆ 貴店にお願いしたいこと（簡単なご入力のみ・取材は不要）
・掲載のご承諾と簡単なご入力だけ（取材は不要）：
  専用フォームから貴店の公式ホームページ・Googleマップ等のURL、作りたい動画内容、画像をご入力いただき、事務局が魅力的なPRショート動画を制作します。取材対応や原稿準備は不要です。

・公開前に必ず貴店へ動画をお送りします：
  完成した動画は、公開前に必ず貴店へお送りし、内容をご確認いただきます。ご了承（承認）をいただいた場合にのみ弊社のSNSで公開いたします。事前に無断で公開されることは絶対にございません。修正やお断りも可能です。

・営業時間や料金が変わっても安心：
  営業時間や定休日、料金などの変動情報は動画内には入れず、投稿時のタグ付けで貴店の公式アカウントへ直接ご案内します。情報のズレの心配なくずっと安心してご活用いただけます。

・掲載の取り消しはいつでも可能：
  公開後であっても、ご連絡いただければ動画の配信停止・取り消しをいつでも承ります。

◆ ご承諾・ご登録の方法
お手数ですが、以下の専用URLを開いていただき、貴店のホームページやGoogleマップ等のURL、作りたい動画内容、画像をご入力ください。

▼ 動画制作・掲載許可のご登録はこちら
${spotUrl}
※このご登録は「動画を制作し、弊社の公式SNSで紹介してよい」という掲載の許諾のみです。入会や費用のご請求は一切ございません。

◆ よくあるご質問
Q. 費用は本当にかかりませんか？
→ かかりません。ご請求も一切ございません。

Q. 貴店のSNSに投稿をお願いすることはありますか？
→ ございません。投稿は弊社の公式SNSで行います。

Q. 断ったらどうなりますか？
→ 一切問題ございません。以後のご連絡も停止いたします。ご不要な場合は本メールへのご返信にて「不要」とお知らせください。

近隣で事業を営む仲間として、お互いのお客様を紹介し合い、新しいお客様とのご縁が生まれるきっかけになれば大変嬉しく存じます。
ご不明な点がございましたら、いつでもお気軽に弊社、または下記運営事務局までお問い合わせください。
何卒よろしくお願い申し上げます。

--------------------------------------------------
【ご紹介元】
${shopName}
担当：◯◯
TEL：◯◯-◯◯◯◯-◯◯◯◯
公式HP：https://...

【プロジェクト企画・制作運営】
ご縁ガール 運営事務局（ティーズデリー 代表 菊地孝史）
所在地：栃木県那須塩原市三島3丁目124-26
Mail: goengirl.ipc@gmail.com
電話番号: 090-1056-8611
--------------------------------------------------`;

  const lineBody = `◯◯ 様、お世話になっております！${shopName}です。
日頃より素晴らしいお取り組みを拝見させていただいております！

自店だけを宣伝するSNSから、地域みんなで紹介し合うSNSへ。
弊社では「ご縁ガールプロジェクト」に参加しており、自社の公式SNS（Instagram・TikTok等）でショート動画を発信しております。
（プロジェクト詳細: https://goengirl.com/lp/ ）

この度、日頃お世話になっている近隣の素敵なお店として、弊社の公式SNSにて貴店の魅力を【完全無料】でショート動画にてご紹介させていただきたくご連絡いたしました！

◆ 完全無料の理由（費用負担ゼロ）
弊社が毎月発信している4本のうち「他店様をご紹介する枠（2本）」を使わせていただくため、費用はすべて弊社が負担しております。貴店への費用負担やご請求は一切ございません（ご入会も不要です）。

◆ 安心のお約束（費用なし）
・ご掲載のご承諾と簡単なご入力だけ（取材不要。専用フォームから公式HP・Googleマップ等のURL、作りたい動画内容、画像をご入力いただき事務局が制作）
・投稿前に必ず貴店へご確認（完成動画を事前にお送りし、ご了承いただいた場合のみ弊社のSNSで公開。修正・お断りも可能）
・掲載の取り消しはいつでも可能
・変動情報なし（営業時間・料金等は動画に入れず、SNSタグ付けで貴店公式へ誘導）

ぜひ地域のお客様に貴店の魅力をPRさせていただければ幸いです！
もしよろしければ、以下のURLより貴店のURL・作りたい動画内容・画像のご入力をお願いできますでしょうか？🙇‍♂️✨

▼ 動画制作・掲載許可のご登録はこちら
${spotUrl}
※掲載許諾のみの登録です。入会や費用請求は一切ございません。

ご不明な点はお気軽に本メッセージにご返信いただくか、下記運営事務局までお問い合わせください。
何卒よろしくお願い申し上げます！

【ご紹介元】
${shopName}
【ご縁ガール 運営事務局】
ティーズデリー 代表 菊地孝史
TEL: 090-1056-8611
Mail: goengirl.ipc@gmail.com`;

  container.innerHTML = `
    <div class="card" style="max-width: 780px; margin: 0 auto; box-shadow: 0 4px 16px rgba(0,0,0,0.06);">
      <div class="card-header" style="border-bottom: 1px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 20px;">
        <h2 class="card-title" style="font-size: 19px; font-weight: 800; color: #0f172a; display: flex; align-items: center; gap: 8px;">
          <span>🤝</span>
          <span>② 紹介先企業・店舗へのご案内・登録</span>
        </h2>
        <div style="background: #eff6ff; border: 2px solid #3b82f6; border-radius: 8px; padding: 14px 18px; margin-top: 14px; font-size: 14px; color: #1e3a8a; line-height: 1.7;">
          <div style="font-weight: 800; color: #1d4ed8; margin-bottom: 6px; font-size: 14.5px;">
            🌸 自店だけを宣伝するSNSから、地域みんなで紹介し合うSNSへ。<br>
            「感謝のご縁をつなぐ」地域SNSネットワークの「ご縁ガールプロジェクト」に参加しております。<br>
            <span style="font-size: 13px; font-weight: 600; color: #2563eb;">プロジェクト詳細: <a href="https://goengirl.com/lp/" target="_blank" rel="noopener noreferrer" style="color: #2563eb; text-decoration: underline;">https://goengirl.com/lp/</a></span>
          </div>
          <div style="border-top: 1px dashed #93c5fd; padding-top: 8px; margin-top: 8px; font-weight: 700;">
            📢 近隣のおすすめ企業・店舗様へ下記のメールまたはLINE例文を送るだけでOKです。<br>
            相手企業・店舗様は届いたURLを開き、公式HP・Googleマップ・SNSのURL、作りたい動画内容、画像を入力するだけで簡単に承諾・登録できます。<br>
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
  const spotUrl = document.getElementById('network-invite-url')?.value || 'https://goengirl.com/spot/';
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
