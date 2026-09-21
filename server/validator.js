/**
 * ご縁ガール 制作可能判定・多重バリデーションモジュール
 * 店舗・対象SNS・素材・キャラクター衣装・許可期間・掲載停止の総合判定
 */

const { db } = require('./db');

// 店舗×キャラクター×専用衣装 不可変バインディング台帳
const CHARACTER_BINDINGS = {
  'C001': {
    store_id: 'C001',
    store_name: '那須ミッドシティホテル',
    character_id: 'CHAR_MILK',
    costume_id: 'COST_C001_HOTEL'
  },
  'C002': {
    store_id: 'C002',
    store_name: '高野山真言宗 高福寺',
    character_id: 'CHAR_TSUTSUJI',
    costume_id: 'COST_C002_TEMPLE'
  },
  'C003': {
    store_id: 'C003',
    store_name: '光丸山法輪寺',
    character_id: 'CHAR_CHIKA',
    costume_id: 'COST_C003_TOURIS'
  }
};

/**
 * 動画制作適格性判定（選定時・制作開始時・納品前にサーバー側で実行）
 * @param {Object} params
 * @param {string} params.store_id - 依頼元店舗ID (例: "C001")
 * @param {string} params.spot_id - 紹介先施設ID (例: "SPOT_01")
 * @param {string} params.target_sns - 投稿対象SNS (例: "instagram")
 * @param {Array<string>} params.asset_ids - 利用する素材ID一覧
 * @param {string} params.character_id - 登場キャラクターID
 * @param {string} params.costume_id - 着用衣装ID
 */
function validateVideoProductionEligibility({
  store_id,
  spot_id,
  target_sns = 'instagram',
  asset_ids = [],
  character_id,
  costume_id
}) {
  const errors = [];

  // 1. キャラクター＆衣装バインディング厳格照合 (character_binding)
  // 他施設紹介動画であっても、必ず「依頼元店舗」専用衣装のキャラクターでなければならない
  const binding = CHARACTER_BINDINGS[store_id];
  if (!binding) {
    errors.push(`店舗 [${store_id}] に紐づく character_binding が存在しません`);
  } else {
    if (character_id !== binding.character_id) {
      errors.push(`キャラクターID不一致: 店舗 [${store_id}] は [${binding.character_id}] のみ指定可能です (要求: ${character_id})`);
    }
    if (costume_id !== binding.costume_id) {
      errors.push(`店舗専用衣装不一致: 店舗 [${store_id}] は [${binding.costume_id}] のみ指定可能です (要求: ${costume_id})`);
    }
  }

  // 2. 自店舗紹介（自店舗自身のPR、スロット1や3など）の場合は他施設許可判定をスキップ
  if (spot_id === store_id || !spot_id) {
    return {
      eligible: errors.length === 0,
      errors,
      binding_verified: errors.length === 0,
      visual_inspection_status: 'PENDING_ADMIN_VISUAL_CHECK',
      checked_at: new Date().toISOString()
    };
  }

  // 3. 紹介先施設公開情報の確認
  const spot = db.prepare('SELECT * FROM spots_public WHERE spot_id = ?').get(spot_id);
  if (!spot) {
    errors.push(`紹介先施設 [${spot_id}] がマスターに存在しません`);
    return { eligible: false, errors };
  }

  // 4. 許可証跡（Permission）の照合
  const permissions = db.prepare(`
    SELECT * FROM spot_permissions
    WHERE spot_id = ? AND status = 'ACTIVE'
    ORDER BY created_at DESC
  `).all(spot_id);

  if (!permissions || permissions.length === 0) {
    errors.push(`施設 [${spot.name}] (${spot_id}) の有効な紹介許可証跡が存在しません (未許可)`);
  } else {
    const now = new Date().toISOString();
    let matchedPermission = null;

    for (const perm of permissions) {
      // 期間チェック
      if (perm.valid_from > now || perm.valid_until < now) {
        continue;
      }

      // SNSチェック
      const allowedSnsList = JSON.parse(perm.allowed_sns || '[]');
      if (!allowedSnsList.includes(target_sns.toLowerCase())) {
        continue;
      }

      // 共通許可 vs 個別許可 チェック
      if (perm.permission_type === 'COMMON') {
        // ネットワーク共通許可: 参加店舗すべて利用可能
        matchedPermission = perm;
        break;
      } else if (perm.permission_type === 'INDIVIDUAL') {
        // 個別許可: 指定店舗のみ利用可能
        const targetStoreIds = JSON.parse(perm.target_store_ids || '[]');
        if (targetStoreIds.includes(store_id)) {
          matchedPermission = perm;
          break;
        }
      }
    }

    if (!matchedPermission) {
      errors.push(`店舗 [${store_id}] または 対象SNS [${target_sns}] に対する有効期限内の許可証跡が見つかりません (個別許可対象外または期間外)`);
    } else {
      // 4. 素材チェック（利用素材が承認済みであり、許可範囲内か）
      if (asset_ids && asset_ids.length > 0) {
        const licensedAssetIds = JSON.parse(matchedPermission.licensed_asset_ids || '[]');
        for (const aid of asset_ids) {
          const asset = db.prepare('SELECT * FROM spot_assets WHERE asset_id = ?').get(aid);
          if (!asset) {
            errors.push(`指定された素材 [${aid}] が存在しません`);
          } else if (asset.spot_id !== spot_id) {
            errors.push(`指定された素材 [${aid}] は施設 [${spot_id}] の素材ではありません`);
          } else if (asset.inspected_status !== 'APPROVED') {
            errors.push(`指定された素材 [${aid}] は運営確認前です (${asset.inspected_status})。制作に使用できません`);
          } else if (licensedAssetIds.length > 0 && !licensedAssetIds.includes(aid)) {
            errors.push(`指定された素材 [${aid}] は承諾された素材リストに含まれていません`);
          }
        }
      }
    }
  }

  return {
    eligible: errors.length === 0,
    errors,
    binding_verified: errors.length === 0,
    visual_inspection_status: 'PENDING_ADMIN_VISUAL_CHECK', // AI生成映像の目視検査は別
    checked_at: new Date().toISOString()
  };
}

module.exports = {
  validateVideoProductionEligibility,
  CHARACTER_BINDINGS
};
