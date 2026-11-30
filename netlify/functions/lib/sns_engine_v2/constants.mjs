// ============================================================================
// 通常店舗向けSNS自動企画エンジン v2 (Phase 1) 定数・Feature Flag・制作仕様定義
// ============================================================================

export const ALLOWED_INDUSTRIES = Object.freeze([
  "飲食店",
  "小売店",
  "宿泊施設",
  "観光施設",
  "農産物直売所",
  "神社仏閣",
  "その他"
]);

// 通常店舗向け自動企画エンジンの対象外（特別枠）
export const EXCLUDED_SPECIAL_SHOPS = Object.freeze(["C005", "C006"]);

// 店舗情報の確認状態（独立管理）
export const INFO_STATUSES = Object.freeze({
  DRAFT: "draft",
  NEEDS_INPUT: "needs_input",
  VERIFIED: "verified"
});

// 項目別確認状態（field_meta.verification_status）
export const FIELD_VERIFICATION_STATUSES = Object.freeze({
  UNVERIFIED: "unverified",
  NEEDS_INPUT: "needs_input",
  VERIFIED: "verified"
});

// 情報出所（field_meta.source_type）
export const FIELD_SOURCE_TYPES = Object.freeze({
  OWNER_INPUT: "owner_input",
  OFFICIAL_SITE: "official_site",
  GOOGLE_MAPS: "google_maps",
  WEB_SEARCH: "web_search",
  LEGACY_MIGRATED: "legacy_migrated"
});

// SNS戦略の承認状態（独立管理）
export const STRATEGY_STATUSES = Object.freeze({
  DRAFT: "draft",
  PENDING_APPROVAL: "pending_approval",
  APPROVED: "approved",
  REJECTED: "rejected"
});

// 動画企画の採用・制作状態（7ステータス・保護状態とは独立管理）
export const PLAN_STATUSES = Object.freeze({
  UNREVIEWED: "unreviewed",
  ADOPTED: "adopted",
  IN_PRODUCTION: "in_production",
  PRODUCED: "produced",
  PUBLISHED: "published",
  DELETED: "deleted",
  REPLAN_DRAFT: "replan_draft"
});

// 保護理由（is_protected とペアで管理）
export const PROTECTION_REASONS = Object.freeze({
  NONE: null,
  OWNER_LOCKED: "owner_locked",
  LEGACY_EDITED_OR_APPROVED: "legacy_edited_or_approved",
  UNCONFIRMED_PRODUCTION_CANDIDATE: "unconfirmed_production_candidate",
  PRODUCTION_IN_PROGRESS: "production_in_progress",
  PRODUCED_LOCKED: "produced_locked",
  PUBLISHED_LOCKED: "published_locked"
});

// 変更履歴イベント種別
export const HISTORY_EVENT_TYPES = Object.freeze({
  CREATED: "created",
  EDITED: "edited",
  REPLAN_GENERATED: "replan_generated",
  ADOPTED_REPLACE: "adopted_replace",
  REPLAN_REJECTED: "replan_rejected",
  DELETED: "deleted",
  ADMIN_ARCHIVED: "admin_archived",
  PRODUCTION_LOCK_OVERRIDDEN: "production_lock_overridden",
  RESTORED: "restored",
  STATUS_CHANGED: "status_changed",
  PROTECTION_CHANGED: "protection_changed"
});

// 動画制作仕様プロファイル（SNS戦略とは分離管理）
export const DEFAULT_PRODUCTION_SPEC_ID = "default_v1";

export const BUILTIN_PRODUCTION_SPECS = Object.freeze({
  default_v1: Object.freeze({
    spec_id: "default_v1",
    name: "標準ショート動画仕様（縦型9:16・40秒・画像4枚）",
    is_default: true,
    aspect_ratio: "9:16",
    duration_sec: 40,
    image_count: 4,
    seconds_per_image: 10,
    story_segments: ["0-10s フック", "10-20s 展開", "20-30s 深掘り", "30-40s 保存・来店喚起"],
    studio_14step_support: "full_auto",
    studio_14step_note: "現行の運営14工程スタジオに完全自動対応しています。"
  }),
  short_20s_3images: Object.freeze({
    spec_id: "short_20s_3images",
    name: "超短尺ショート仕様（縦型9:16・20秒・画像3枚）",
    is_default: false,
    aspect_ratio: "9:16",
    duration_sec: 20,
    image_count: 3,
    seconds_per_image: 6.5,
    story_segments: ["0-5s フック", "5-14s 核心紹介", "14-20s 行動喚起"],
    studio_14step_support: "manual_assist",
    studio_14step_note: "一部尺・枚数調整の手動編集が必要です。"
  }),
  clip_video_mix: Object.freeze({
    spec_id: "clip_video_mix",
    name: "実写クリップ併用仕様（縦型9:16・30〜45秒）",
    is_default: false,
    aspect_ratio: "9:16",
    duration_sec: 40,
    image_count: 0,
    seconds_per_image: 0,
    story_segments: ["0-8s 実写フック", "8-28s 実写・体験紹介", "28-40s まとめ・誘導"],
    studio_14step_support: "future_extension",
    studio_14step_note: "現行14工程スタジオ自動合成対象外のため手動制作フローとなります。"
  })
});

// Netlify Blobs における排他制御の保証範囲と制約（誠実な明示用メタデータ）
export const CONCURRENCY_GUARANTEE_META = Object.freeze({
  mechanism: "best_effort_optimistic_revision_and_ttl_lock",
  atomic_cas_supported: false,
  cross_key_transaction_supported: false,
  guaranteed: [
    "expected_revision 不一致時の HTTP 409 CONFLICT 検出（順次・非ミリ秒競合）",
    "generation_lock (TTL付き) による通常操作での重複再企画抑止",
    "Write-Ahead History による差し替え前スナップショット保全と Step C 失敗時の読込時自動整合復旧"
  ],
  limitations: [
    "Netlify Blobs は原子的 Compare-And-Swap (CAS) および複数キー間の ACID トランザクションをネイティブ提供しません。",
    "そのため、同一店舗・同一年度へのミリ秒単位の完全同時書き込み競合（TOCTOU）は 100% 排他保証できません。",
    "完全な原子排他が必要な高並行フェーズでは、外部トランザクションストア（Firestore 等）のロック併用が別途必要です。"
  ]
});

export function isExcludedSpecialShop(shopId) {
  return EXCLUDED_SPECIAL_SHOPS.includes(String(shopId || "").trim().toUpperCase());
}

/**
 * Feature Flag 判定:
 * - ENABLE_SNS_ENGINE_V2 === "true"  -> 有効
 * - ENABLE_SNS_ENGINE_V2 === "false" -> 無効
 * - 未設定時: 本番 (CONTEXT === "production") は安全側デフォルトで無効、
 *             プレビュー / 開発環境 (deploy-preview / branch-deploy / dev / test) は有効
 */
export function isSnsEngineV2Enabled(env = process.env) {
  const raw = String(env?.ENABLE_SNS_ENGINE_V2 ?? "").trim().toLowerCase();
  if (raw === "true" || raw === "1") return true;
  if (raw === "false" || raw === "0") return false;
  return String(env?.CONTEXT || "").trim().toLowerCase() !== "production";
}
