// ============================================================================
// 7業種別の情報不足判定 & 項目別 field_meta 管理 (Phase 1)
// ============================================================================

import {
  ALLOWED_INDUSTRIES,
  FIELD_SOURCE_TYPES,
  FIELD_VERIFICATION_STATUSES,
  INFO_STATUSES
} from "./constants.mjs";

/**
 * 業種別 必須項目ルール定義（基本設計書 第7章 7-1 準拠）
 * 各項目は「値が存在するか」＋（requireVerified=true時は）「項目別 verified か」を判定する。
 */
const COMMON_REQUIREMENTS = [
  {
    key: "store_name",
    label: "店舗・施設名",
    checkValue: (p) => hasText(p.store_name, 1),
    guide: "正式な店舗名・施設名をご入力ください。"
  },
  {
    key: "address",
    label: "所在地（エリア）",
    checkValue: (p) => hasText(p.address, 2),
    guide: "市区町村を含む所在地・エリアをご入力ください。"
  }
];

export const INDUSTRY_REQUIREMENTS = Object.freeze({
  "飲食店": [
    {
      key: "features",
      label: "提供料理ジャンル・店舗の特徴",
      checkValue: (p) => hasText(p.features, 4),
      guide: "提供している料理ジャンル（ラーメン・カフェ・和食等）やお店の特徴をご入力ください。"
    },
    {
      key: "main_products",
      label: "看板メニュー・主力商品（最低1件）",
      checkValue: (p) => hasText(p.main_products, 2),
      guide: "看板メニューや主力商品を1件以上（推奨2件以上）ご入力ください。"
    },
    {
      key: "price_or_scene",
      label: "利用シーンまたは来店の安心情報（価格帯・営業時間・ターゲットのいずれか）",
      metaKeys: ["price_range", "target_customers", "features"],
      checkValue: (p) => hasText(p.price_range, 2) || hasText(p.target_customers, 2),
      guide: "価格目安、ランチ/ディナー等の利用シーン、または営業時間・駐車場等の安心情報をご入力ください。"
    }
  ],
  "小売店": [
    {
      key: "main_products",
      label: "取扱商品カテゴリ・主力商品（最低1件）",
      checkValue: (p) => hasText(p.main_products, 2),
      guide: "メインで扱う商品カテゴリと一番おすすめしたい商品をご入力ください。"
    },
    {
      key: "features",
      label: "店舗のこだわり・強み",
      checkValue: (p) => hasText(p.features, 4),
      guide: "品揃えや製法など店舗ならではのこだわり・強みをご入力ください。"
    },
    {
      key: "target_customers",
      label: "主な顧客層または購入方法（店頭・ギフト等）",
      checkValue: (p) => hasText(p.target_customers, 2) || hasText(p.price_range, 2),
      metaKeys: ["target_customers", "price_range"],
      guide: "主な顧客層や購入方法（手土産・ギフト・店頭販売等）をご入力ください。"
    }
  ],
  "宿泊施設": [
    {
      key: "features",
      label: "宿タイプ・確定アクセス情報・周辺観光/宿泊目的",
      checkValue: (p) => hasText(p.features, 6),
      guide: "宿のタイプ（ビジネス/シティ/旅館等）、最寄駅からの公式アクセス、主な宿泊目的をご入力ください。"
    },
    {
      key: "main_products",
      label: "客室・食事・館内設備の確定情報（最低1件）",
      checkValue: (p) => hasText(p.main_products, 3),
      guide: "自慢の客室・朝食・館内設備等の確定情報を1件以上ご入力ください。"
    }
  ],
  "観光施設": [
    {
      key: "main_products",
      label: "体験内容・主な見どころ（最低1件）",
      checkValue: (p) => hasText(p.main_products, 3),
      guide: "施設でできる主な体験や見どころを1件以上ご入力ください。"
    },
    {
      key: "target_customers",
      label: "主な来場者層（ファミリー・カップル等）",
      checkValue: (p) => hasText(p.target_customers, 2),
      guide: "主な来場者層（ファミリー・カップル・シニア等）をご入力ください。"
    },
    {
      key: "seasonal_or_info",
      label: "季節の特徴または営業時間・料金目安",
      metaKeys: ["seasonal_events", "price_range", "features"],
      checkValue: (p) => hasText(p.seasonal_events, 2) || hasText(p.price_range, 2) || hasText(p.features, 6),
      guide: "おすすめの季節やイベント、または営業時間・料金目安をご入力ください。"
    }
  ],
  "農産物直売所": [
    {
      key: "main_products",
      label: "主な取扱品目（旬野菜・果物・特産品等）",
      checkValue: (p) => hasText(p.main_products, 3),
      guide: "主に取り扱う農産物や特産品（2〜3品目またはカテゴリ＋季節変化）をご入力ください。"
    },
    {
      key: "features",
      label: "産地・生産者・鮮度などの地域特徴および営業形態",
      checkValue: (p) => hasText(p.features, 4),
      guide: "地元ならではの強み（朝採れ鮮度・生産者の特徴等）と営業形態をご入力ください。"
    }
  ],
  "神社仏閣": [
    {
      key: "features",
      label: "宗派・由緒・ご利益または歴史的特徴および参拝案内",
      checkValue: (p) => hasText(p.features, 4),
      guide: "お寺・神社の特徴（由緒やご利益）と初めて訪れる参拝者向けの案内情報をご入力ください。"
    },
    {
      key: "main_products",
      label: "参拝・体験・行事内容（御朱印・写経・寺活・季節行事等）",
      metaKeys: ["main_products", "seasonal_events"],
      checkValue: (p) => hasText(p.main_products, 2) || hasText(p.seasonal_events, 2),
      guide: "御朱印・写経・寺活・季節行事などの参拝・体験内容を1件以上ご入力ください。"
    }
  ],
  "その他": [
    {
      key: "plan_industry_other",
      label: "自由入力の業種・事業内容名",
      checkValue: (p) => hasText(p.plan_industry_other, 2),
      guide: "具体的な業種・事業内容名をご入力ください。"
    },
    {
      key: "main_products",
      label: "提供サービス・商品の具体説明（最低1件）",
      checkValue: (p) => hasText(p.main_products, 3) || hasText(p.features, 6),
      metaKeys: ["main_products", "features"],
      guide: "提供しているサービスや商品の具体内容を1件以上ご入力ください。"
    },
    {
      key: "target_customers",
      label: "対象顧客と利用・問い合わせ方法",
      checkValue: (p) => hasText(p.target_customers, 2),
      guide: "どんなお客様にどのように利用してほしいかをご入力ください。"
    }
  ]
});

function hasText(val, minLen = 1) {
  return String(val || "").trim().length >= minLen;
}

export function normalizeIndustry(rawIndustry) {
  const s = String(rawIndustry || "").trim();
  return ALLOWED_INDUSTRIES.includes(s) ? s : "その他";
}

/**
 * 項目別 field_meta の1要素を正規化（AIによる自動 verified は禁止）
 */
export function buildFieldMetaEntry({
  source_type = FIELD_SOURCE_TYPES.LEGACY_MIGRATED,
  verified_by = null,
  verified_at = null,
  verification_status = FIELD_VERIFICATION_STATUSES.UNVERIFIED
} = {}) {
  const allowedSources = new Set(Object.values(FIELD_SOURCE_TYPES));
  const allowedStatuses = new Set(Object.values(FIELD_VERIFICATION_STATUSES));

  const safeSource = allowedSources.has(source_type)
    ? source_type
    : FIELD_SOURCE_TYPES.LEGACY_MIGRATED;

  let safeStatus = allowedStatuses.has(verification_status)
    ? verification_status
    : FIELD_VERIFICATION_STATUSES.UNVERIFIED;

  // 人間の確認者記録がない場合は絶対に verified を許可しない
  const safeVerifiedBy = verified_by && String(verified_by).trim() && !String(verified_by).startsWith("system_ai")
    ? String(verified_by).trim()
    : null;
  const safeVerifiedAt = safeVerifiedBy && verified_at ? String(verified_at) : null;

  if (safeStatus === FIELD_VERIFICATION_STATUSES.VERIFIED && !safeVerifiedBy) {
    safeStatus = FIELD_VERIFICATION_STATUSES.UNVERIFIED;
  }

  return {
    source_type: safeSource,
    verified_by: safeVerifiedBy,
    verified_at: safeVerifiedAt,
    verification_status: safeStatus
  };
}

/**
 * 7業種別の情報不足・未確認判定を実行する。
 * 「AIにおまかせ」モードであっても情報不足時は必ず ok: false (HTTP 422 / INSUFFICIENT_STORE_INFO) を返す。
 */
export function validateStoreInfoByIndustry(profile = {}, fieldMeta = {}, options = {}) {
  const {
    requireVerified = true,
    mode = "ai_omakase"
  } = options;

  const industry = normalizeIndustry(profile.plan_industry);
  const rules = [...COMMON_REQUIREMENTS, ...(INDUSTRY_REQUIREMENTS[industry] || INDUSTRY_REQUIREMENTS["その他"])];

  const missingFields = [];
  const unverifiedFields = [];

  for (const rule of rules) {
    const valueOk = Boolean(rule.checkValue(profile));
    if (!valueOk) {
      missingFields.push({
        field: rule.key,
        label: rule.label,
        guide: rule.guide,
        reason: "missing_value"
      });
      continue;
    }

    if (requireVerified) {
      const candidateKeys = Array.isArray(rule.metaKeys) ? rule.metaKeys : [rule.key];
      const isAnyVerified = candidateKeys.some((k) => {
        const m = fieldMeta?.[k];
        return m && m.verification_status === FIELD_VERIFICATION_STATUSES.VERIFIED && Boolean(m.verified_by);
      });
      if (!isAnyVerified) {
        unverifiedFields.push({
          field: rule.key,
          label: rule.label,
          guide: `${rule.label}の内容を確認し、確認済みにしてください。`,
          reason: "unverified_by_human"
        });
      }
    }
  }

  const ok = missingFields.length === 0 && unverifiedFields.length === 0;
  const computedInfoStatus = missingFields.length > 0
    ? INFO_STATUSES.NEEDS_INPUT
    : (unverifiedFields.length === 0 ? INFO_STATUSES.VERIFIED : INFO_STATUSES.DRAFT);

  return {
    ok,
    http_status: ok ? 200 : 422,
    error_code: ok ? null : "INSUFFICIENT_STORE_INFO",
    industry,
    mode,
    computed_info_status: computedInfoStatus,
    missing_fields: missingFields,
    unverified_fields: unverifiedFields,
    message: ok
      ? "業種別の必須店舗情報が確認済みです。"
      : (missingFields.length > 0
          ? `【${industry}】年間48本企画の作成に必要な店舗情報が不足しています（おまかせ選択時も推測生成は行いません）。不足項目を入力してください。`
          : `【${industry}】店舗情報の項目確認が未完了です。各項目を確認済みにしたうえで実行してください。`)
  };
}
