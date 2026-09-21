/**
 * server/communication_adapter.js
 * 
 * 外部連絡チャネル（Amazon SES / LINE Messaging API）のセキュアアダプター
 * 
 * 【重要運用方針】
 * 1. EMAIL_LIVE_SEND=false, LINE_LIVE_SEND=false による外部実送信の物理遮断（Sandbox / Mock動作）
 * 2. Google Secret Manager連携インターフェース（APIキーは画面・ログ・DBへ絶対出力しない）
 * 3. Amazon SES 不達（Bounce）・苦情（Complaint）サプレッション管理
 * 4. LINE未連携施設への送信遮断 ＆ Flex Message検証
 * 5. 宛先情報の伏せ字マスキング
 */

const crypto = require('crypto');

// 機能フラグ（検証中は常にfalse）
const FEATURE_FLAGS = {
  EMAIL_LIVE_SEND: process.env.EMAIL_LIVE_SEND === 'true' || false,
  LINE_LIVE_SEND: process.env.LINE_LIVE_SEND === 'true' || false
};

// 登録済み管理者テスト送信許可アドレス（これ以外へのテスト送信は遮断）
const ALLOWED_ADMIN_TEST_EMAILS = [
  'admin@goengirl.com',
  'test-admin@goengirl.com',
  'system-check@goengirl.com'
];

// サプレッションリスト（不達・苦情アドレス）
const suppressionList = new Set([
  'bounced-user@example.com',
  'complained-user@example.com'
]);

/**
 * 宛先メールアドレスの伏せ字マスキング（例: test@example.com -> t***t@example.com）
 */
function maskEmail(email) {
  if (!email || typeof email !== 'string') return '';
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const name = parts[0];
  const domain = parts[1];
  if (name.length <= 2) {
    return name[0] + '***@' + domain;
  }
  return name[0] + '***' + name[name.length - 1] + '@' + domain;
}

/**
 * 電話番号のマスキング
 */
function maskPhone(phone) {
  if (!phone || typeof phone !== 'string') return '';
  return phone.replace(/(\d{2,4})-\d{2,4}-(\d{2,4})/, '$1-****-$2');
}

/**
 * Google Secret Manager 接続状態シミュレータ
 * ※APIキーそのものは決して返却せず、状態文字列のみを返す
 */
function getSecretManagerStatus() {
  return {
    amazon_ses: {
      status: FEATURE_FLAGS.EMAIL_LIVE_SEND ? '本番設定済み' : 'テスト設定済み (Sandbox)',
      verified_domain: 'goengirl.com (準備中・赤沢温泉旅館流用なし)',
      sender_identity: 'no-reply@goengirl.com',
      last_verified_at: '2026-09-21T10:00:00Z',
      secret_reference: 'projects/goengirl-prod/secrets/ses-api-key/versions/1',
      live_send_enabled: FEATURE_FLAGS.EMAIL_LIVE_SEND
    },
    line_messaging_api: {
      status: FEATURE_FLAGS.LINE_LIVE_SEND ? '本番設定済み' : 'テスト設定済み (Sandbox)',
      bot_account_name: 'ご縁ガール公式 (Sandbox)',
      channel_id: '2000123456',
      last_verified_at: '2026-09-21T10:00:00Z',
      secret_reference: 'projects/goengirl-prod/secrets/line-channel-token/versions/1',
      live_send_enabled: FEATURE_FLAGS.LINE_LIVE_SEND
    }
  };
}

/**
 * Amazon SES 送信シミュレータ（Sandbox）
 */
async function sendEmailViaSesSandbox({ to, subject, bodyText, bodyHtml, isTestSend = false, idempotencyKey }) {
  const maskedTo = maskEmail(to);

  // 1. サプレッションリスト（Bounce/Complaint）チェック
  if (suppressionList.has(to.toLowerCase())) {
    return {
      success: false,
      delivery_status: 'BOUNCED',
      error_code: 'SES_SUPPRESSED_ADDRESS',
      error_message: `指定の宛先 [${maskedTo}] は過去の不達または苦情により配信停止リストに登録されています。`,
      message_id: null
    };
  }

  // 2. 実送信フラグがOFFの場合
  if (!FEATURE_FLAGS.EMAIL_LIVE_SEND) {
    // 管理者テスト送信の場合のバリデーション
    if (isTestSend) {
      const isAdminAllowed = ALLOWED_ADMIN_TEST_EMAILS.some(a => a.toLowerCase() === to.toLowerCase());
      if (!isAdminAllowed) {
        return {
          success: false,
          delivery_status: 'FAILED',
          error_code: 'TEST_RECIPIENT_NOT_ALLOWED',
          error_message: `テスト送信は登録済み管理者アドレス（${ALLOWED_ADMIN_TEST_EMAILS.join(', ')}）にのみ許可されています。`,
          message_id: null
        };
      }
      return {
        success: true,
        delivery_mode: 'TEST_SEND',
        delivery_status: 'SENT',
        provider_message_id: 'ses-test-' + crypto.randomBytes(8).toString('hex'),
        recipient_masked: maskedTo,
        details: '管理者宛テストメール送信（Sandbox受付完了）'
      };
    }

    // 通常の施設連絡（Sandbox記録）
    return {
      success: true,
      delivery_mode: 'SANDBOX',
      delivery_status: 'SENT', // Sandbox内受付
      provider_message_id: 'ses-sbx-' + crypto.randomBytes(8).toString('hex'),
      recipient_masked: maskedTo,
      details: 'Amazon SES Sandbox 受付完了（外部実送信は機能フラグにより遮断中）'
    };
  }

  // 3. 将来の本番送信処理（EMAIL_LIVE_SEND=true時のみ実行）
  return {
    success: false,
    delivery_status: 'FAILED',
    error_code: 'SES_LIVE_UNAUTHORIZED',
    error_message: '本番送信には別途明示的な本番承認が必要です。'
  };
}

/**
 * Amazon SES イベント（Bounce / Complaint / Delivery）通知ハンドラ
 */
function recordSesEvent(email, eventType) {
  if (eventType === 'Bounce' || eventType === 'Complaint') {
    suppressionList.add(email.toLowerCase());
    return { suppressed: true, email: maskEmail(email), reason: eventType };
  }
  return { suppressed: false, email: maskEmail(email), event: eventType };
}

/**
 * LINE Messaging API 送信シミュレータ（Sandbox）
 */
async function sendLineViaApiSandbox({ lineUserId, flexMessage, textMessage, isLinked = false }) {
  // 1. LINE未連携チェック
  if (!isLinked || !lineUserId) {
    return {
      success: false,
      delivery_status: 'FAILED',
      error_code: 'LINE_NOT_LINKED',
      error_message: '対象施設はご縁ガールLINE公式アカウントに未連携です。初回開拓でのLINE送信は禁止されています。'
    };
  }

  // 2. Flex Message の基本構文チェック
  if (flexMessage) {
    if (!flexMessage.type || flexMessage.type !== 'flex' || !flexMessage.contents) {
      return {
        success: false,
        delivery_status: 'FAILED',
        error_code: 'INVALID_FLEX_FORMAT',
        error_message: 'LINE Flex Message のJSONフォーマットが不正です。'
      };
    }
  }

  // 3. 実送信フラグがOFFの場合（Sandbox記録）
  if (!FEATURE_FLAGS.LINE_LIVE_SEND) {
    return {
      success: true,
      delivery_mode: 'SANDBOX',
      delivery_status: 'SENT',
      provider_message_id: 'line-sbx-' + crypto.randomBytes(8).toString('hex'),
      recipient_masked: 'U_LINE_***' + lineUserId.slice(-4),
      details: 'LINE Messaging API Sandbox 受付完了（外部実送信は機能フラグにより遮断中）'
    };
  }

  return {
    success: false,
    delivery_status: 'FAILED',
    error_code: 'LINE_LIVE_UNAUTHORIZED',
    error_message: 'LINE本番送信には別途明示的な本番承認が必要です。'
  };
}

module.exports = {
  FEATURE_FLAGS,
  ALLOWED_ADMIN_TEST_EMAILS,
  maskEmail,
  maskPhone,
  getSecretManagerStatus,
  sendEmailViaSesSandbox,
  recordSesEvent,
  sendLineViaApiSandbox,
  suppressionList
};
