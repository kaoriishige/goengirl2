/**
 * server/contact_manager.js
 * 
 * 連絡業務管理・テンプレート生成・重複判定・オプトアウト制御・ご縁履歴連動モジュール
 * 
 * 【重要方針】
 * 1. 連絡の5分類（紹介協力と有料営業案内の完全分離）
 * 2. きめ細かな重複判定（spot_id + store_id + video_project_id + contact_type + event_id）
 * 3. 運営登録・店舗推薦に関わらず選定・公開通知フローをご縁履歴（goen_edges / goen_events）と連動
 * 4. 停止希望（オプトアウト）の区分別制御
 * 5. 追記専用監査ログ（contact_events）の厳格保持
 */

const crypto = require('crypto');
const { db } = require('./db');
const {
  maskEmail,
  maskPhone,
  sendEmailViaSesSandbox,
  sendLineViaApiSandbox
} = require('./communication_adapter');

/**
 * 連絡の5分類
 */
const CONTACT_TYPES = {
  PERMISSION_REQUEST: 'PERMISSION_REQUEST',     // 紹介・素材利用の許可依頼（未許可施設へ）
  SELECTION_NOTICE: 'SELECTION_NOTICE',         // 〇〇店舗が紹介先に選定
  PUBLICATION_NOTICE: 'PUBLICATION_NOTICE',     // SNSに実際に公開されたことを通知
  OPERATIONAL_NOTICE: 'OPERATIONAL_NOTICE',     // 許可期限・修正・掲載停止への対応
  SERVICE_INFORMATION: 'SERVICE_INFORMATION'   // 有料参加のご案内（営業案内希望施設のみ）
};

/**
 * 施設・店舗・動画情報を取得し、動的テンプレートを生成
 */
function buildContactTemplate({
  spotId,
  contactType,
  storeId = null,
  projectId = null,
  customToken = null,
  postUrl = null,
  videoUrl = null
}) {
  const spot = db.prepare('SELECT * FROM spots_public WHERE spot_id = ?').get(spotId);
  if (!spot) throw new Error(`施設 [${spotId}] が見つかりません`);

  const spotPrivate = db.prepare('SELECT * FROM spots_private WHERE spot_id = ?').get(spotId) || {};
  const settingsRow = db.prepare('SELECT value FROM system_settings WHERE key = ?').get('operator_info');
  const opInfo = settingsRow ? JSON.parse(settingsRow.value) : {
    org_name: 'ご縁ガール運営事務局',
    contact_person: '運営担当',
    phone: '0287-00-0000',
    email: 'info@goengirl.com'
  };

  // 推薦または紹介元店舗情報
  let storeDisplayName = '近隣の提携パートナー様';
  if (storeId) {
    const storeUser = db.prepare('SELECT display_name FROM users WHERE store_id = ?').get(storeId);
    if (storeUser && storeUser.display_name) {
      storeDisplayName = storeUser.display_name;
    }
  }

  // 紹介先専用URL
  const confirmUrl = customToken 
    ? `http://localhost:8089/spot/index.html?token=${customToken}`
    : 'https://goengirl.com/spot/confirm';

  let subject = '';
  let bodyText = '';
  let bodyHtml = '';
  let flexMessage = null;

  switch (contactType) {
    case CONTACT_TYPES.REGISTRATION_COMPLETE:
      subject = `【受付完了】${spot.name} 様 ご縁ガール地域紹介企画・素材登録完了のお知らせ`;
      bodyText = `${spot.name} 様\n\n` +
        `この度は、ご縁ガール地域紹介企画への公式情報および写真素材のご登録をいただき、誠にありがとうございます。\n` +
        `${opInfo.org_name}（担当: ${opInfo.contact_person}）でございます。\n\n` +
        `■ 登録施設名: ${spot.name}\n` +
        `■ ご担当者様: ${spotPrivate.contact_person_name || 'ご担当者'} 様\n\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `【今後のご連絡・進捗について】\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `面倒な管理画面へのログインやURL保存は一切不要です。\n` +
        `・ご紹介ショート動画の制作進捗\n` +
        `・完成動画のプレビュー\n` +
        `・SNS公開完了のご報告および投稿URL\n` +
        `上記はすべて、本メールアドレス宛に直接お届けいたしますのでご安心ください。\n\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `【貴店も「等身大パネル」と「自社衣装キャラ」で正式参加しませんか？】\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `「自店だけを宣伝するSNSから、地域みんなで紹介し合うSNSへ。『感謝のご縁をつなぐ』地域SNSネットワーク」\n\n` +
        `今回の無料紹介枠だけでなく、自店が「紹介する側」となりファンを呼び込む通常導入パッケージもございます：\n` +
        `・自店舗専用の等身大パネル店頭設置（来店客がスマホで撮影するフォトスポット化）\n` +
        `・毎月4本の自社PRショート動画制作・配信（年12万円：月1万円相当／1年契約）\n` +
        `・初回グッズ（アクキー100個＋ご縁印100枚＝販売価格計15万円の売上で初期パネル代15万円は実質回収可能）\n` +
        `・キャラクターライセンス料はずっと永久無料（チラシやPOPに自由活用）\n` +
        `・自分が大好きな近隣店を月替わりで紹介できる地域のハブ店舗へ！\n\n` +
        `「自店でも看板娘を置いてみたい」「詳しい資料を見たい」という場合は、本メールへそのまま「通常導入の資料希望」とご返信ください。\n\n` +
        `----------------------------------------\n` +
        `${opInfo.org_name}\n担当: ${opInfo.contact_person}\n` +
        `Email: ${opInfo.email} / Tel: ${opInfo.phone}\n` +
        `----------------------------------------`;

      bodyHtml = `<div style="font-family: sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">` +
        `<div style="background: linear-gradient(135deg, #0052cc, #0747a6); color: white; padding: 20px; text-align: center;">` +
        `<h2 style="margin: 0; font-size: 18px;">🌸 公式素材の受付が完了いたしました</h2>` +
        `</div><div style="padding: 24px;">` +
        `<p><strong>${spot.name} 様</strong></p>` +
        `<p>ご縁ガール地域紹介企画への公式情報および写真素材のご登録をいただき、誠にありがとうございます。${opInfo.org_name}でございます。</p>` +
        `<div style="background: #f0fdf4; border: 1px solid #86efac; border-radius: 6px; padding: 14px; margin: 16px 0;">` +
        `<strong style="color: #166534; font-size: 14px;">📧 面倒な管理画面へのログインやURL保存は一切不要です</strong>` +
        `<p style="margin: 6px 0 0; font-size: 12.5px; color: #166534;">動画の制作進行・完成動画プレビュー・SNS公開URLは、すべて本メールアドレスへ直接お届けいたします。</p>` +
        `</div>` +
        `<div style="background: #fff5f7; border: 1px solid #fecdd3; border-radius: 6px; padding: 16px; margin: 16px 0;">` +
        `<h3 style="margin: 0 0 8px; font-size: 14px; color: #9f1239;">🎀 貴店も「等身大パネル」と「自社衣装キャラ」で正式参加しませんか？</h3>` +
        `<p style="font-size: 12.5px; color: #4c0519; margin: 0 0 8px; line-height: 1.6;">自店だけを宣伝するSNSから、地域みんなで紹介し合うSNSへ。<br>等身大パネル＋月4本動画＋初回グッズ15万円売上で初期パネル代実質回収モデル。ライセンス料は永久無料です。</p>` +
        `<p style="font-size: 12px; color: #881337; margin: 0;">※資料をご希望の場合は、本メールへ「通常導入の資料希望」とご返信ください。</p>` +
        `</div>` +
        `<hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;">` +
        `<p style="font-size: 12px; color: #64748b;">${opInfo.org_name}<br>TEL: ${opInfo.phone} / MAIL: ${opInfo.email}</p>` +
        `</div></div>`;
      break;

    case CONTACT_TYPES.PERMISSION_REQUEST:
      subject = `【ご縁ガール地域紹介企画】${spot.name} 様 取材・紹介許可に関するご相談`;
      bodyText = `${spot.name} 様\n\n` +
        `突然のご連絡失礼いたします。${opInfo.org_name}（担当: ${opInfo.contact_person}）でございます。\n` +
        `地域の魅力を発信し回遊を生み出す取り組みとして、当地域の提携パートナー様より「ぜひお客様におすすめしたい素晴らしいスポット」として貴施設をご紹介いただきました。\n\n` +
        `つきましては、下記専用ページにて紹介内容のご確認および写真素材等のご提供を賜りたく存じます。\n` +
        `（※無料の紹介協力であり、有料契約やパネル設置等は一切不要です。ご承諾いただいた場合のみ動画制作へ進みます）\n\n` +
        `▼ 詳細・ご回答専用URL\n${confirmUrl}\n\n` +
        `何卒よろしくお願い申し上げます。\n\n` +
        `----------------------------------------\n` +
        `${opInfo.org_name}\n担当: ${opInfo.contact_person}\n` +
        `Email: ${opInfo.email} / Tel: ${opInfo.phone}\n` +
        `----------------------------------------`;

      bodyHtml = `<div style="font-family: sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">` +
        `<div style="background: linear-gradient(135deg, #e91e63, #9c27b0); color: white; padding: 20px; text-align: center;">` +
        `<h2 style="margin: 0; font-size: 18px;">ご縁ガール 地域紹介企画のご案内</h2>` +
        `</div><div style="padding: 24px;">` +
        `<p><strong>${spot.name} 様</strong></p>` +
        `<p>突然のご連絡失礼いたします。${opInfo.org_name}でございます。</p>` +
        `<p>地域の魅力を発信し回遊を生み出す取り組みとして、地域の提携パートナー様より「ぜひお客様におすすめしたいスポット」として貴施設をご紹介いただきました。</p>` +
        `<p style="background: #fdf2f8; border-left: 4px solid #ec4899; padding: 12px; margin: 16px 0; font-size: 13px;">` +
        `※本企画は<strong>無料の紹介協力</strong>です。有料契約やパネル設置の義務はございません。ご承諾いただいた場合のみご紹介動画を制作いたします。` +
        `</p>` +
        `<div style="text-align: center; margin: 28px 0;">` +
        `<a href="${confirmUrl}" style="background: #e91e63; color: white; padding: 12px 28px; text-decoration: none; border-radius: 24px; font-weight: bold; display: inline-block;">紹介内容の確認・素材提出はこちら</a>` +
        `</div>` +
        `<p style="font-size: 12px; color: #64748b;">URLが開けない場合: <br><a href="${confirmUrl}">${confirmUrl}</a></p>` +
        `<hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;">` +
        `<p style="font-size: 12px; color: #64748b;">${opInfo.org_name}<br>TEL: ${opInfo.phone} / MAIL: ${opInfo.email}</p>` +
        `</div></div>`;

      flexMessage = {
        type: 'flex',
        altText: `【地域紹介企画のご相談】${spot.name} 様`,
        contents: {
          type: 'bubble',
          header: {
            type: 'box',
            layout: 'vertical',
            contents: [{ type: 'text', text: '🌸 ご縁ガール 地域紹介', weight: 'bold', color: '#e91e63', size: 'sm' }]
          },
          body: {
            type: 'box',
            layout: 'vertical',
            contents: [
              { type: 'text', text: `${spot.name} 様`, weight: 'bold', size: 'lg' },
              { type: 'text', text: '提携パートナー様よりおすすめ施設としてご紹介いただきました。無料の紹介企画のご確認をお願い申し上げます。', wrap: true, size: 'sm', margin: 'md', color: '#666666' }
            ]
          },
          footer: {
            type: 'box',
            layout: 'vertical',
            contents: [
              { type: 'button', style: 'primary', color: '#e91e63', action: { type: 'uri', label: '詳細・ご回答画面へ', uri: confirmUrl } }
            ]
          }
        }
      };
      break;

    case CONTACT_TYPES.SELECTION_NOTICE:
      subject = `【ご縁がつながりました】${storeDisplayName} 様が地域紹介動画に貴施設を選定されました`;
      bodyText = `${spot.name} 様\n\n` +
        `いつも地域振興への温かいご協力を賜り、誠にありがとうございます。${opInfo.org_name}でございます。\n\n` +
        `この度、${storeDisplayName} 様が今月の地域回遊・紹介ショート動画の紹介先として、貴施設【${spot.name}】を選定されました！\n\n` +
        `■ 紹介元店舗: ${storeDisplayName}\n` +
        `■ 紹介先施設: ${spot.name}\n` +
        `■ 進行状況: キャラクター動画制作中（紹介予定）\n\n` +
        `完成した動画がSNSに公開されましたら、改めて動画URLおよび投稿リンクをご報告いたします。\n` +
        `引き続きよろしくお願い申し上げます。\n\n` +
        `----------------------------------------\n${opInfo.org_name}\n----------------------------------------`;

      bodyHtml = `<div style="font-family: sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px;">` +
        `<div style="background: #4f46e5; color: white; padding: 20px; text-align: center;">` +
        `<h2 style="margin: 0; font-size: 18px;">🌸 新しいご縁がつながりました！</h2>` +
        `</div><div style="padding: 24px;">` +
        `<p><strong>${spot.name} 様</strong></p>` +
        `<p>地域の提携パートナーである <strong>${storeDisplayName} 様</strong> が、今月のショート動画紹介先として貴施設を選定されました！</p>` +
        `<div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 16px; margin: 16px 0;">` +
        `<p style="margin: 4px 0;"><strong>紹介元パートナー:</strong> ${storeDisplayName}</p>` +
        `<p style="margin: 4px 0;"><strong>紹介先スポット:</strong> ${spot.name}</p>` +
        `<p style="margin: 4px 0;"><strong>現在の状況:</strong> 動画制作進行中（※公開前の紹介予定）</p>` +
        `</div>` +
        `<p style="font-size: 13px; color: #64748b;">SNSに動画が本投稿されましたら、改めて視聴URLと成果をお知らせいたします。</p>` +
        `</div></div>`;

      flexMessage = {
        type: 'flex',
        altText: `【選定通知】${storeDisplayName} 様が貴施設を選定されました`,
        contents: {
          type: 'bubble',
          body: {
            type: 'box',
            layout: 'vertical',
            contents: [
              { type: 'text', text: '🌸 新しいご縁がつながりました', weight: 'bold', color: '#4f46e5', size: 'sm' },
              { type: 'text', text: `${spot.name} 様`, weight: 'bold', size: 'lg', margin: 'sm' },
              { type: 'text', text: `${storeDisplayName} 様が、今月の地域紹介動画の紹介先に貴施設を選びました！`, wrap: true, size: 'sm', margin: 'md' }
            ]
          }
        }
      };
      break;

    case CONTACT_TYPES.PUBLICATION_NOTICE:
      subject = `【SNS公開のご報告】${storeDisplayName} 様のSNSで貴施設が紹介されました！`;
      bodyText = `${spot.name} 様\n\n` +
        `いつもご縁ガールへのご協力をいただき、心より感謝申し上げます。${opInfo.org_name}でございます。\n\n` +
        `${storeDisplayName} 様が制作された地域紹介ショート動画が、公式SNSに公開されましたのでご報告申し上げます。\n\n` +
        `■ 紹介元店舗: ${storeDisplayName}\n` +
        `■ 公開されたSNS投稿URL: ${postUrl || '（確認中）'}\n` +
        `■ 動画視聴URL: ${videoUrl || '（納品動画）'}\n\n` +
        `ぜひ貴施設のSNSやスタッフの皆様でもご覧いただき、相互のご縁を深めていただけますと幸いでございます。\n\n` +
        `----------------------------------------\n${opInfo.org_name}\n----------------------------------------`;

      bodyHtml = `<div style="font-family: sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px;">` +
        `<div style="background: #10b981; color: white; padding: 20px; text-align: center;">` +
        `<h2 style="margin: 0; font-size: 18px;">🎬 SNSで紹介動画が公開されました！</h2>` +
        `</div><div style="padding: 24px;">` +
        `<p><strong>${spot.name} 様</strong></p>` +
        `<p><strong>${storeDisplayName} 様</strong> の公式SNSにて、貴施設を紹介するショート動画が公開されました！</p>` +
        `<div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; padding: 16px; margin: 16px 0;">` +
        `<p style="margin: 4px 0;"><strong>投稿URL:</strong> <a href="${postUrl}" target="_blank">${postUrl}</a></p>` +
        `</div>` +
        `<div style="text-align: center; margin: 24px 0;">` +
        `<a href="${postUrl}" style="background: #10b981; color: white; padding: 12px 28px; text-decoration: none; border-radius: 24px; font-weight: bold; display: inline-block;">公開投稿を見る</a>` +
        `</div>` +
        `</div></div>`;

      flexMessage = {
        type: 'flex',
        altText: `【公開通知】${storeDisplayName} 様のSNSで紹介されました`,
        contents: {
          type: 'bubble',
          body: {
            type: 'box',
            layout: 'vertical',
            contents: [
              { type: 'text', text: '🎬 SNS紹介動画が公開されました', weight: 'bold', color: '#10b981', size: 'sm' },
              { type: 'text', text: `${spot.name} 様`, weight: 'bold', size: 'lg', margin: 'sm' },
              { type: 'text', text: `${storeDisplayName} 様のSNSで貴施設が紹介されました。ぜひご覧ください！`, wrap: true, size: 'sm', margin: 'md' }
            ]
          },
          footer: {
            type: 'box',
            layout: 'vertical',
            contents: [
              { type: 'button', style: 'primary', color: '#10b981', action: { type: 'uri', label: 'SNS投稿を見る', uri: postUrl || 'https://instagram.com' } }
            ]
          }
        }
      };
      break;

    case CONTACT_TYPES.OPERATIONAL_NOTICE:
      subject = `【運営事務局より大切なお知らせ】${spot.name} 様 ご縁ガール掲載・手続きに関するご案内`;
      bodyText = `${spot.name} 様\n\n` +
        `平素より大変お世話になっております。${opInfo.org_name}でございます。\n\n` +
        `貴施設の情報確認・掲載手続き等につきまして、運営事務局よりご連絡を差し上げました。\n` +
        `詳細につきましては、本メールまたは専用ポータルよりご確認いただけますようお願い申し上げます。\n\n` +
        `----------------------------------------\n${opInfo.org_name}\n----------------------------------------`;
      bodyHtml = `<p>${spot.name} 様</p><p>運営事務局より大切なお知らせです。</p>`;
      break;

    case CONTACT_TYPES.SERVICE_INFORMATION:
      subject = `【ご縁ガール】貴施設専用キャラクター・本格導入のご案内`;
      bodyText = `${spot.name} 様\n\n` +
        `いつも地域紹介企画にご協力いただき、誠にありがとうございます。\n` +
        `本メールは、ご縁ガールの本格導入や自施設専用キャラクターに関心をお持ちの施設様へお届けしております。\n\n` +
        `（※本案内は営業情報のご希望をいただいた施設様へお送りしております。ご不要な場合はいつでも配信を停止いただけます）\n\n` +
        `▼ 詳細資料・導入相談はこちら\nhttps://goengirl.com/join/\n\n` +
        `----------------------------------------\n${opInfo.org_name}\n----------------------------------------`;
      bodyHtml = `<p>${spot.name} 様</p><p>ご縁ガール本格導入のご案内です。（無料紹介協力は本案内を断っても継続いただけます）</p>`;
      break;
  }

  return {
    subject,
    bodyText,
    bodyHtml,
    flexMessage,
    recipientEmail: spotPrivate.contact_email || 'info@' + spotId.toLowerCase() + '.example.jp',
    recipientEmailMasked: maskEmail(spotPrivate.contact_email || 'info@' + spotId.toLowerCase() + '.example.jp'),
    recipientPhoneMasked: maskPhone(spotPrivate.contact_phone || '0287-00-0000')
  };
}

/**
 * きめ細かな重複判定制御
 */
function checkDuplicationAndEligibility({
  spotId,
  contactType,
  storeId,
  projectId,
  postUrl,
  idempotencyKey
}) {
  // 1. idempotency_key チェック（二重クリック・再試行の完全防止）
  if (idempotencyKey) {
    const existingKey = db.prepare('SELECT task_id, delivery_status FROM contact_tasks WHERE idempotency_key = ?').get(idempotencyKey);
    if (existingKey) {
      return {
        allowed: false,
        status: 409,
        reason: `同一の操作キー [${idempotencyKey}] によるリクエストが既に処理されています（タスク: ${existingKey.task_id}, ステータス: ${existingKey.delivery_status}）。`
      };
    }
  }

  // 2. 連絡停止設定（contact_preferences）チェック
  const pref = db.prepare('SELECT * FROM contact_preferences WHERE spot_id = ?').get(spotId);
  if (pref) {
    // 営業案内（SERVICE_INFORMATION）の停止チェック
    if (contactType === CONTACT_TYPES.SERVICE_INFORMATION && pref.sales_information_enabled === 0) {
      return {
        allowed: false,
        status: 409,
        reason: `施設 [${spotId}] は営業案内の配信を停止（オプトアウト）しています。紹介協力と営業案内は分離されており、送信できません。`
      };
    }
    // 選定通知停止チェック
    if (contactType === CONTACT_TYPES.SELECTION_NOTICE && pref.selection_notice_enabled === 0) {
      return {
        allowed: false,
        status: 409,
        reason: `施設 [${spotId}] は選定通知の受信を停止しています。`
      };
    }
    // 公開通知停止チェック
    if (contactType === CONTACT_TYPES.PUBLICATION_NOTICE && pref.publication_notice_enabled === 0) {
      return {
        allowed: false,
        status: 409,
        reason: `施設 [${spotId}] は公開通知の受信を停止しています。`
      };
    }
  }

  // 3. 連絡区分別のきめ細かな重複チェック
  // A. 同じ選定通知の二重送信禁止 (spot_id + store_id + video_project_id + SELECTION_NOTICE)
  if (contactType === CONTACT_TYPES.SELECTION_NOTICE && projectId) {
    const duplicateSelection = db.prepare(`
      SELECT task_id, created_at, delivery_status FROM contact_tasks
      WHERE spot_id = ? AND store_id = ? AND video_project_id = ? AND contact_type = ?
      AND delivery_status NOT IN ('FAILED', 'STOPPED')
    `).get(spotId, storeId, projectId, CONTACT_TYPES.SELECTION_NOTICE);

    if (duplicateSelection) {
      return {
        allowed: false,
        status: 409,
        reason: `同一動画プロジェクト [${projectId}] に対する選定通知は既に作成されています（タスク: ${duplicateSelection.task_id}）。二重送信は禁止されています。`
      };
    }
  }

  // B. 同じ公開動画URLの二重通知禁止 (spot_id + postUrl)
  if (contactType === CONTACT_TYPES.PUBLICATION_NOTICE && postUrl) {
    const duplicatePub = db.prepare(`
      SELECT task_id, created_at FROM contact_tasks
      WHERE spot_id = ? AND contact_type = ? AND metadata LIKE ?
      AND delivery_status NOT IN ('FAILED', 'STOPPED')
    `).get(spotId, CONTACT_TYPES.PUBLICATION_NOTICE, `%${postUrl}%`);

    if (duplicatePub) {
      return {
        allowed: false,
        status: 409,
        reason: `同一の投稿URL [${postUrl}] に対する公開通知は既に送信済みです（タスク: ${duplicatePub.task_id}）。二重通知は禁止されています。`
      };
    }
  }

  // C. 同じ許可依頼の再送: 14日間警告（同一担当者・同一施設への過度な連絡を防止）
  let warningMessage = null;
  if (contactType === CONTACT_TYPES.PERMISSION_REQUEST) {
    const recentRequest = db.prepare(`
      SELECT task_id, created_at FROM contact_tasks
      WHERE spot_id = ? AND contact_type = ?
      ORDER BY created_at DESC LIMIT 1
    `).get(spotId, CONTACT_TYPES.PERMISSION_REQUEST);

    if (recentRequest) {
      const diffDays = (Date.now() - new Date(recentRequest.created_at).getTime()) / (1000 * 60 * 60 * 24);
      if (diffDays < 14) {
        warningMessage = `【注意】施設 [${spotId}] には ${Math.floor(diffDays)} 日前に許可依頼（タスク: ${recentRequest.task_id}）が作成されています。相手先のご負担にご配慮ください。`;
      }
    }
  }

  return {
    allowed: true,
    warning: warningMessage
  };
}

/**
 * 連絡タスク作成（Firestore: contact_tasks 準拠）
 */
function createContactTask({
  spotId,
  contactType,
  channel = 'EMAIL',
  storeId = null,
  edgeId = null,
  projectId = null,
  token = null,
  postUrl = null,
  videoUrl = null,
  createdBy = 'ADMIN',
  idempotencyKey = null
}) {
  // 重複・停止設定チェック
  const check = checkDuplicationAndEligibility({
    spotId,
    contactType,
    storeId,
    projectId,
    postUrl,
    idempotencyKey
  });

  if (!check.allowed) {
    return { error: check.reason, status: check.status };
  }

  // テンプレート生成
  const template = buildContactTemplate({
    spotId,
    contactType,
    storeId,
    projectId,
    customToken: token,
    postUrl,
    videoUrl
  });

  const taskId = 'TASK_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex');
  const now = new Date().toISOString();

  const metadata = {
    warning: check.warning || null,
    post_url: postUrl || null,
    video_url: videoUrl || null,
    flex_message: template.flexMessage || null
  };

  db.prepare(`
    INSERT INTO contact_tasks (
      task_id, spot_id, store_id, goen_edge_id, video_project_id,
      contact_type, channel, template_id, recipient_id, recipient_address_masked,
      delivery_mode, approval_status, delivery_status, created_by,
      created_at, idempotency_key, draft_subject, draft_body, token, metadata
    ) VALUES (
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      'SANDBOX', 'DRAFT', 'DRAFT', ?,
      ?, ?, ?, ?, ?, ?
    )
  `).run(
    taskId, spotId, storeId, edgeId, projectId,
    contactType, channel, 'TPL_' + contactType, spotId, template.recipientEmailMasked,
    createdBy, now, idempotencyKey || ('IDEM_' + taskId), template.subject, template.bodyText, token, JSON.stringify(metadata)
  );

  // 追記専用監査ログ（contact_events）へ記録
  db.prepare(`
    INSERT INTO contact_events (event_id, task_id, spot_id, event_type, details, actor_id, actor_role, created_at)
    VALUES (?, ?, ?, 'REQUESTED', ?, ?, 'OPERATOR', ?)
  `).run(
    'EVT_' + Date.now() + '_' + crypto.randomBytes(2).toString('hex'),
    taskId, spotId, JSON.stringify({ contact_type: contactType, channel, recipient_masked: template.recipientEmailMasked }),
    createdBy, now
  );

  return {
    success: true,
    task_id: taskId,
    token,
    confirm_url: `http://localhost:8089/spot/index.html?token=${token}`,
    warning: check.warning,
    template
  };
}

/**
 * 手動送信済みの記録（MANUALLY_SENT）
 * ※相手への到達確認（DELIVERED）とは厳格に区別
 */
function recordManualSent({
  taskId,
  sentBy,
  channel,
  evidenceNote,
  sentUrl
}) {
  const task = db.prepare('SELECT * FROM contact_tasks WHERE task_id = ?').get(taskId);
  if (!task) return { error: 'タスクが見つかりません', status: 404 };

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE contact_tasks
    SET delivery_status = 'MANUALLY_SENT',
        approval_status = 'APPROVED',
        sent_by = ?,
        sent_at = ?,
        channel = ?
    WHERE task_id = ?
  `).run(sentBy, now, channel || task.channel, taskId);

  // 監査ログ追記
  db.prepare(`
    INSERT INTO contact_events (event_id, task_id, spot_id, event_type, details, actor_id, actor_role, created_at)
    VALUES (?, ?, ?, 'MANUALLY_SENT', ?, ?, 'OPERATOR', ?)
  `).run(
    'EVT_' + Date.now() + '_' + crypto.randomBytes(2).toString('hex'),
    taskId, task.spot_id, JSON.stringify({ evidence_note: evidenceNote, sent_url: sentUrl }),
    sentBy, now
  );

  return { success: true, message: '手動送信済みとして記録しました（※到達確認ではありません）' };
}

/**
 * 掲載停止・許可撤回時の連動処理
 */
function handleSpotSuspension({ spotId, reason, actorId }) {
  const now = new Date().toISOString();

  // 1. 連絡設定の更新（停止理由・停止日時）
  db.prepare(`
    UPDATE contact_preferences
    SET sales_information_enabled = 0,
        permission_request_enabled = 0,
        selection_notice_enabled = 0,
        publication_notice_enabled = 0,
        stop_reason = ?,
        stopped_at = ?,
        updated_at = ?
    WHERE spot_id = ?
  `).run(reason, now, now, spotId);

  // 2. 施設自体の停止
  db.prepare('UPDATE spots_public SET is_video_ready = 0 WHERE spot_id = ?').run(spotId);
  db.prepare(`
    UPDATE spots_private
    SET internal_memo = internal_memo || ' [掲載停止: ' || ? || ']'
    WHERE spot_id = ?
  `).run(reason, spotId);

  // 3. 素材の利用停止
  db.prepare("UPDATE spot_assets SET inspected_status = 'SUSPENDED' WHERE spot_id = ?").run(spotId);

  // 4. 許可の停止
  db.prepare("UPDATE spot_permissions SET status = 'REVOKED' WHERE spot_id = ?").run(spotId);

  // 5. 進行中動画プロジェクトの停止（未納品・制作中）
  db.prepare(`
    UPDATE video_projects
    SET status = 'SUSPENDED_BY_SPOT'
    WHERE target_spot_id = ? AND sns_posted = 0
  `).run(spotId);

  // 6. 公開済み動画の確認タスク作成（notifications）
  const postedProjects = db.prepare('SELECT project_id, store_id FROM video_projects WHERE target_spot_id = ? AND sns_posted = 1').all(spotId);
  db.prepare(`
    INSERT INTO notifications (notif_id, category, recipient_type, recipient_id, title, body, metadata, is_read, created_at)
    VALUES (?, 'IN_APP_NOTIFICATION', 'ADMIN', 'ADMIN', ?, ?, ?, 0, ?)
  `).run(
    'NOTIF_SUSPEND_' + Date.now(),
    `【重要】施設 [${spotId}] の掲載停止に伴う既存動画確認タスク`,
    `施設 [${spotId}] が掲載停止されました。公開済み動画（${postedProjects.length}件）のSNS投稿確認・関係店舗への連絡を行ってください。`,
    JSON.stringify({ spot_id: spotId, reason, posted_projects: postedProjects }),
    now
  );

  return {
    success: true,
    affected_posted_videos: postedProjects.length,
    message: '掲載停止連動処理を完了しました'
  };
}

module.exports = {
  CONTACT_TYPES,
  buildContactTemplate,
  checkDuplicationAndEligibility,
  createContactTask,
  recordManualSent,
  handleSpotSuspension
};
