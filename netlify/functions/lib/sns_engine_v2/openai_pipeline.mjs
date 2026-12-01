// ============================================================================
// Phase 6: OpenAI 半期24本＋24本生成パイプライン接続 & 品質・店舗固有性検証
// ・既存の OpenAI Responses API (MODEL_GENERATE = "gpt-6-luna") と完全整合
// ・店舗確定情報 / 承認済みSNS戦略 / Phase 2配分 / Phase 3希望＆おまかせ /
//   Phase 4保護枠 / 6軸重複回避 / 14工程スタジオ仕様(9:16・40秒・画像4枚)を統合
// ・未確認事実の捏造禁止・同業種画一テンプレート禁止・保護企画の上書き禁止
// ============================================================================

import { validateBlueprintAgainstAllocation } from "./blueprint_builder.mjs";
import {
  DEFAULT_PRODUCTION_SPEC_ID,
  FIELD_VERIFICATION_STATUSES,
  PLAN_STATUSES,
  PROTECTION_REASONS
} from "./constants.mjs";
import { checkSixAxisDuplicates } from "./duplicate_checker.mjs";

export const OPENAI_MODEL_HALF_YEAR = "gpt-6-luna";

const MONTH_SEASONS = Object.freeze({
  1: "新春・初詣・冬のお出かけ",
  2: "バレンタイン・真冬・早春",
  3: "卒業・春休み・春の先取り",
  4: "桜・新生活・春のお出かけ",
  5: "ゴールデンウィーク・新緑・母の日",
  6: "梅雨・初夏・父の日",
  7: "夏休み開始・避暑・夏レジャー",
  8: "お盆・夏祭り・家族旅行",
  9: "初秋・シルバーウィーク・秋の味覚先取り",
  10: "紅葉・ハロウィン・秋の行楽",
  11: "晩秋・紅葉クライマックス・冬支度",
  12: "クリスマス・冬ギフト・年末年始"
});

function norm(s) {
  return String(s || "").toLowerCase().replace(/[\s　・、。！？!?\-ー―「」『』【】()（）]/g, "");
}

/**
 * 店舗の確定済み情報（field_meta で verified の項目を優先）＋承認済み戦略から
 * OpenAI へ渡す安全コンテキストを構築する
 */
export function buildStoreGenerationContext({
  profile = {},
  approvedStrategy = {},
  productionSpec = null
} = {}) {
  const meta = profile?.field_meta || {};
  const verifiedFields = {};
  for (const [k, v] of Object.entries(meta)) {
    if (v?.verification_status === FIELD_VERIFICATION_STATUSES.VERIFIED && profile[k]) {
      verifiedFields[k] = profile[k];
    }
  }

  const strategyPayload = approvedStrategy?.payload || approvedStrategy || {};
  return {
    store_name: verifiedFields.store_name || profile.store_name || "",
    industry: profile.plan_industry || "その他",
    industry_other: profile.plan_industry_other || "",
    address: verifiedFields.address || profile.address || "",
    features: verifiedFields.features || profile.features || "",
    main_products: verifiedFields.main_products || profile.main_products || "",
    price_range: verifiedFields.price_range || profile.price_range || "",
    target_customers: verifiedFields.target_customers || profile.target_customers || "",
    seasonal_events: verifiedFields.seasonal_events || profile.seasonal_events || "",
    verified_field_keys: Object.keys(verifiedFields),
    strategy_version: approvedStrategy?.strategy_version || "v1",
    concept: strategyPayload.concept || "",
    strategy_target_audience: strategyPayload.target_audience || "",
    prohibitions: Array.isArray(strategyPayload.prohibitions) ? strategyPayload.prohibitions : [],
    excluded_entities: Array.isArray(strategyPayload.excluded_entities) ? strategyPayload.excluded_entities : [],
    production_spec_id: productionSpec?.spec_id || approvedStrategy?.production_spec_id || DEFAULT_PRODUCTION_SPEC_ID,
    production_spec_summary: productionSpec
      ? `${productionSpec.name} (${productionSpec.aspect_ratio} / ${productionSpec.duration_sec}秒 / 画像${productionSpec.image_count}枚)`
      : "縦型9:16 / 40秒 / 画像4枚×10秒（14工程スタジオ標準対応）"
  };
}

/**
 * OpenAI Responses API デフォルト呼び出し実装（JSON Object モード）
 */
export async function defaultCallOpenAiJson({
  apiKey,
  model = OPENAI_MODEL_HALF_YEAR,
  prompt,
  timeoutMs = 23000,
  maxOutputTokens = 4500
}) {
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      reasoning: { effort: "none" },
      max_output_tokens: maxOutputTokens,
      input: prompt,
      text: { format: { type: "json_object" } }
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `OpenAI API error (HTTP ${res.status})`);
  }

  let rawText = data?.output_text || "";
  if (!rawText && Array.isArray(data?.output)) {
    for (const item of data.output) {
      if (Array.isArray(item?.content)) {
        for (const c of item.content) {
          if (c?.text) rawText += c.text;
        }
      }
    }
  }
  const trimmed = String(rawText || "").trim();
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  const jsonCandidate = firstBrace >= 0 && lastBrace > firstBrace ? trimmed.slice(firstBrace, lastBrace + 1) : trimmed;
  const parsed = JSON.parse(jsonCandidate);
  return parsed;
}

/**
 * 半期（1〜6月 または 7〜12月）のプロンプトを構築する
 */
export function buildHalfYearOpenAiPrompt({
  half = "first",
  storeCtx,
  targetDirectives = [],
  priorAvoidPlans = [],
  blueprintByPlanNo = null
}) {
  const halfLabel =
    half === "first" ? "前半（1月〜6月）"
    : half === "second" ? "後半（7月〜12月）"
    : half === "q1" ? "第1四半期（1月〜3月）"
    : half === "q2" ? "第2四半期（4月〜6月）"
    : half === "q3" ? "第3四半期（7月〜9月）"
    : half === "q4" ? "第4四半期（10月〜12月）"
    : "対象期間";
  const bpMap = blueprintByPlanNo instanceof Map
    ? blueprintByPlanNo
    : new Map(Array.isArray(blueprintByPlanNo) ? blueprintByPlanNo.map((b) => [Number(b.plan_no), b]) : []);

  const slotLines = targetDirectives
    .map((sd) => {
      const season = MONTH_SEASONS[sd.month] || "";
      const reqInfo = sd.mode === "owner_input"
        ? `オーナー希望(${sd.applied_scope}): ${sd.directive?.developed_concept || ""}`
        : `AIおまかせ: ${sd.directive?.anti_paraphrase_rule || "店舗固有の強みと季節性から新規切り口を立案"}`;
      const unverifiedNote = (sd.unverified_facts || []).length > 0
        ? ` [※未確認事実あり・断定表現を避ける: ${sd.unverified_facts.map((f) => f.value).join(", ")}]`
        : "";
      const bp = bpMap.get(Number(sd.plan_no));
      const bpNote = bp
        ? ` | 先行設計図[title:${bp.title || ""} / subject:${bp.primary_subject || ""} / angle:${bp.angle_type || ""} / purpose:${bp.purpose || ""} / value:${bp.viewer_value || ""}]`
        : "";
      return `- plan_no=${sd.plan_no} | ${sd.month}月第${sd.slot_in_month}週(${season}) | genre_id=${sd.genre_id}(${sd.genre_name}) | ${reqInfo}${bpNote}${unverifiedNote}`;
    })
    .join("\n");

  const avoidLines = priorAvoidPlans.length > 0
    ? priorAvoidPlans
        .map((p) => `- #${p.plan_no}(${p.month}月): ${p.title} [主役:${p.primary_subject || ""} / 切り口:${p.angle_type || ""}]`)
        .join("\n")
    : "なし";

  return `あなたは地域店舗のSNS動画企画プランナーです。以下の【確定済み店舗情報】と【承認済みSNS戦略】に基づき、${halfLabel}の動画企画（対象 ${targetDirectives.length}本）を JSON オブジェクトのみで出力してください（前置き・解説・コードブロック記号は不要です）。

【作成方針】
1. 同じ業種でも他店と画一的な企画にせず、この店舗固有の強み・商品・立地・顧客価値に根ざした具体的な企画にしてください。
2. 確定済み店舗情報に記載された事実のみを使い、記載のない設備・メニュー・価格・イベントは含めないでください。
3. 未確認事実として注記された項目は断定表現を避けてください。
4. 対象外・控える事項に記載された語句は使用しないでください。
5. 各スロットに指定された plan_no / month / slot_in_month / genre_id をそのまま保持してください。
6. 動画制作仕様（${storeCtx.production_spec_summary}）に合わせ、images は4枚の具体シーン指示、story_40s・narration・subtitles・caption・hashtags を揃えてください。
7. 既出企画とタイトル・主役商品・切り口が重複しないようにしてください。

【確定済み店舗情報】
- 店舗名: ${storeCtx.store_name}
- 業種: ${storeCtx.industry}${storeCtx.industry_other ? `（${storeCtx.industry_other}）` : ""}
- 所在地: ${storeCtx.address}
- 特徴・強み: ${storeCtx.features}
- 主力商品・体験・サービス: ${storeCtx.main_products}
- 価格・利用案内: ${storeCtx.price_range}
- ターゲット顧客: ${storeCtx.target_customers}
- 季節行事・イベント: ${storeCtx.seasonal_events}

【承認済みSNS戦略 (${storeCtx.strategy_version})】
- 発信コンセプト: ${storeCtx.concept}
- 戦略ターゲット: ${storeCtx.strategy_target_audience}
- 控える事項: ${storeCtx.prohibitions.join(" / ") || "なし"}
- 対象外キーワード: ${storeCtx.excluded_entities.join(" / ") || "なし"}

【生成対象スロット一覧（全${targetDirectives.length}本）】
${slotLines}

【既出・保護企画（重複回避リスト）】
${avoidLines}

【出力JSONスキーマ（JSONオブジェクトのみ出力）】
{
  "plans": [
    {
      "plan_no": 1,
      "month": 1,
      "slot_in_month": 1,
      "genre_id": "g1",
      "title": "店舗固有の具体的タイトル（28字以内）",
      "purpose": "この企画の明確な目的（40字以内）",
      "target_audience": "具体的な対象顧客（25字以内）",
      "store_strength_link": "店舗のどの強み・商品と結びつくか（40字以内）",
      "summary": "企画概要（60字以内）",
      "primary_subject": "主役となる商品・体験・テーマ（15字以内・重複判定用）",
      "viewer_value": "視聴者が得る具体価値（30字以内）",
      "angle_type": "切り口・フック種別（15字以内）",
      "desired_action": "保存・来店・予約などの期待行動（25字以内）",
      "story_40s": "0-10s/10-20s/20-30s/30-40sの4段構成（80字以内）",
      "images": ["画像1指示(25字以内)", "画像2指示(25字以内)", "画像3指示(25字以内)", "画像4指示(25字以内)"],
      "required_materials": "必要な撮影素材（30字以内）",
      "narration": "キャラ音声セリフ（90〜120字）",
      "subtitles": "画面テロップ要点（35字以内）",
      "caption": "Instagram投稿キャプション（80字以内）",
      "hashtags": "#地域名 #店舗名 #業種 #ご縁ガール"
    }
  ]
}`;
}

/**
 * 決定論フォールバック（APIキー未設定・テスト時の店舗固有差別化生成）
 */
function filterSafeFragments(rawText, excludedEntities = []) {
  const normExcluded = (excludedEntities || []).map((e) => norm(e)).filter((e) => e.length >= 2);
  // 「〜なし」「〜禁止」などの否定文は丸ごと除外してから細分化する
  const positiveClauses = String(rawText || "")
    .split(/[。\n]+/)
    .map((s) => s.trim())
    .filter((s) => s && !/(なし|ない|禁止|非対応|ありません|ございません)/.test(s));

  const items = positiveClauses
    .join("、")
    .split(/[・、,\/／]+/)
    .map((s) => s.trim())
    .filter((s) => {
      if (!s) return false;
      const ns = norm(s);
      return !normExcluded.some((ex) => ns.includes(ex));
    });
  return items;
}

function buildStoreSpecificFallbackItem(sd, storeCtx, year, nowIso) {
  const excluded = storeCtx.excluded_entities || [];
  const mainItems = filterSafeFragments(storeCtx.main_products || storeCtx.features || storeCtx.store_name || "店舗の魅力", excluded);
  const featItems = filterSafeFragments(storeCtx.features || storeCtx.concept || "こだわり", excluded);
  const safeMain = mainItems.length > 0 ? mainItems : [storeCtx.store_name || "店舗の魅力"];
  const safeFeat = featItems.length > 0 ? featItems : [storeCtx.concept || "こだわり"];

  const angles = [
    "冒頭3秒シズル密着", "初来店の安心ガイド", "店主・スタッフのこだわり", "季節の楽しみ方提案",
    "常連おすすめの活用法", "裏側・仕込み公開", "シーン別モデルコース", "保存版チェックリスト",
    "地元民目線の穴場紹介", "リピーターに選ばれる理由", "時間帯別の楽しみ方", "ギフト・お出かけ提案"
  ];
  const subject = safeMain[(sd.plan_no - 1) % safeMain.length] || storeCtx.store_name;
  const strength = safeFeat[(sd.plan_no - 1) % safeFeat.length] || storeCtx.concept || "こだわり";
  const angle = angles[(sd.plan_no - 1) % angles.length];
  const season = MONTH_SEASONS[sd.month] || `${sd.month}月`;
  const reqTag = sd.mode === "owner_input" ? "希望反映" : "AIおまかせ";

  return {
    plan_id: `pln_${year}_${String(sd.month).padStart(2, "0")}_${String(sd.slot_in_month).padStart(2, "0")}`,
    plan_no: sd.plan_no,
    month: sd.month,
    slot_in_month: sd.slot_in_month,
    genre_id: sd.genre_id,
    genre_name: sd.genre_name,
    strategy_version: storeCtx.strategy_version,
    production_spec_id: storeCtx.production_spec_id,
    plan_status: PLAN_STATUSES.UNREVIEWED,
    is_protected: false,
    protection_reason: PROTECTION_REASONS.NONE,
    is_vacant_slot: false,
    requires_fact_confirmation: Boolean(sd.requires_fact_confirmation),
    unverified_facts: sd.unverified_facts || [],
    title: `${sd.month}月の${storeCtx.store_name}「${subject}」を${angle}で深掘り（#${sd.plan_no}・${reqTag}）`,
    purpose: sd.directive?.intent || `${storeCtx.store_name}の「${subject}」の魅力を伝え保存・来店へ導く`,
    target_audience: storeCtx.target_customers || storeCtx.strategy_target_audience || "商圏内の来店検討層",
    store_strength_link: `${storeCtx.store_name}の強み「${strength}」と直結`,
    summary: `${season}に合わせ、${storeCtx.store_name}ならではの「${subject}」を${angle}の切り口で届ける40秒動画企画。`,
    primary_subject: `${subject}_${sd.month}月_${sd.slot_in_month}`,
    viewer_value: `${season}に失敗せず${storeCtx.store_name}を楽しめる具体情報`,
    angle_type: `${angle}_${sd.genre_id}`,
    desired_action: `投稿を保存して${storeCtx.store_name}へ来店・予約する`,
    story_40s: `0-10s:${subject}の象徴カットでフック / 10-20s:${strength}の具体紹介 / 20-30s:${season}のおすすめ活用法 / 30-40s:保存＆来店案内`,
    images: [
      `【画像1】${storeCtx.store_name}の「${subject}」の象徴的な縦型9:16アップ`,
      `【画像2】「${strength}」が伝わる利用・体験シーン`,
      `【画像3】${season}の楽しみ方・安心ポイントが分かるカット`,
      `【画像4】外観・アクセス案内と保存促進エンドカット`
    ],
    required_materials: `${subject}の写真2枚、店内・施設写真1枚、外観写真1枚`,
    narration: `${season}におすすめ！${storeCtx.store_name}の「${subject}」をご紹介。${strength}が魅力です。気になったら保存してぜひ訪ねてみてね！`,
    subtitles: `${sd.month}月注目｜${storeCtx.store_name}｜${subject}｜${strength}`,
    caption: `${storeCtx.store_name}（${storeCtx.address}）の${season}おすすめ企画！「${subject}」の魅力をお届けします。`,
    hashtags: `#${storeCtx.store_name.replace(/\s+/g, "")} #${storeCtx.industry} #ご縁ガール`,
    generation_source: "fallback",
    replan_draft: null,
    created_at: nowIso,
    updated_at: nowIso
  };
}

function normalizeAiPlanItem(raw, sd, storeCtx, year, nowIso) {
  const fallback = buildStoreSpecificFallbackItem(sd, storeCtx, year, nowIso);
  const imgs = Array.isArray(raw?.images) && raw.images.length >= 4
    ? raw.images.slice(0, 4).map((x, i) => String(x || fallback.images[i]).trim())
    : fallback.images;

  return {
    ...fallback,
    generation_source: "openai",
    title: String(raw?.title || fallback.title).trim().slice(0, 160),
    purpose: String(raw?.purpose || fallback.purpose).trim().slice(0, 300),
    target_audience: String(raw?.target_audience || fallback.target_audience).trim().slice(0, 200),
    store_strength_link: String(raw?.store_strength_link || fallback.store_strength_link).trim().slice(0, 300),
    summary: String(raw?.summary || fallback.summary).trim().slice(0, 600),
    primary_subject: String(raw?.primary_subject || fallback.primary_subject).trim().slice(0, 120),
    viewer_value: String(raw?.viewer_value || fallback.viewer_value).trim().slice(0, 200),
    angle_type: String(raw?.angle_type || fallback.angle_type).trim().slice(0, 120),
    desired_action: String(raw?.desired_action || fallback.desired_action).trim().slice(0, 200),
    story_40s: String(raw?.story_40s || fallback.story_40s).trim().slice(0, 1000),
    images: imgs,
    required_materials: String(raw?.required_materials || fallback.required_materials).trim().slice(0, 500),
    narration: String(raw?.narration || fallback.narration).trim().slice(0, 1000),
    subtitles: String(raw?.subtitles || fallback.subtitles).trim().slice(0, 800),
    caption: String(raw?.caption || fallback.caption).trim().slice(0, 1200),
    hashtags: String(raw?.hashtags || fallback.hashtags).trim().slice(0, 500)
  };
}

/**
 * 生成された48本企画の品質・店舗固有性・14工程スタジオ互換性・禁止事項非混入を評価する
 */
export function evaluateGeneratedPlansQuality({ plans48 = [], allocationResult, storeCtx }) {
  const slotCheck = validateBlueprintAgainstAllocation(plans48, allocationResult);
  const dupCheck = checkSixAxisDuplicates(plans48);

  const studioCompleteCount = plans48.filter(
    (p) =>
      Boolean(p.title) &&
      Boolean(p.purpose) &&
      Boolean(p.target_audience) &&
      Boolean(p.store_strength_link) &&
      Boolean(p.story_40s) &&
      Array.isArray(p.images) &&
      p.images.length === 4 &&
      Boolean(p.narration) &&
      Boolean(p.subtitles) &&
      Boolean(p.caption) &&
      Boolean(p.hashtags)
  ).length;

  // 禁止事項・除外エンティティ混入チェック
  const forbiddenHits = [];
  const excluded = storeCtx?.excluded_entities || [];
  for (const p of plans48) {
    const corpus = norm([p.title, p.summary, p.narration, p.subtitles, p.caption].join(" "));
    for (const ex of excluded) {
      const nEx = norm(ex);
      if (nEx.length >= 2 && corpus.includes(nEx)) {
        forbiddenHits.push({ plan_no: p.plan_no, entity: ex });
      }
    }
  }

  // 店舗固有キーワード反映率チェック
  const storeTokens = [storeCtx?.store_name, storeCtx?.main_products, storeCtx?.features]
    .join(" ")
    .split(/[\s　・、。,\n\/／「」『』()（）]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .slice(0, 12);

  let storeSpecificCount = 0;
  for (const p of plans48) {
    const corpus = norm([p.title, p.summary, p.store_strength_link, p.narration, p.caption].join(" "));
    if (storeTokens.some((tk) => corpus.includes(norm(tk)))) {
      storeSpecificCount += 1;
    }
  }

  return {
    ok: slotCheck.ok && studioCompleteCount === 48 && forbiddenHits.length === 0,
    slot_and_genre_strict_match: slotCheck.ok,
    slot_mismatch_count: slotCheck.mismatch_count,
    studio_14step_complete_count: studioCompleteCount,
    duplicate_issue_count: dupCheck.issue_count,
    forbidden_entity_hits: forbiddenHits,
    store_specificity_ratio: plans48.length > 0 ? Number((storeSpecificCount / plans48.length).toFixed(3)) : 0,
    duplicate_report: dupCheck
  };
}

/**
 * メイン: Phase 6 OpenAI 半期24本＋24本生成パイプライン
 * - half = "first" (1-6月のみ生成) / "second" (7-12月のみ生成) / "both" (48本一括)
 * - 保護企画 (preserved_existing_plan: true) は1文字も上書きしない
 */
export async function generateAnnual48WithOpenAiPipeline({
  year,
  profile = {},
  approvedStrategy = {},
  productionSpec = null,
  orchestrated,
  existingPlans = [],
  half = "both",
  priorFirstHalfPlans = [],
  apiKey = "",
  useOpenAi = true,
  callOpenAiJson = defaultCallOpenAiJson
}) {
  const storeCtx = buildStoreGenerationContext({ profile, approvedStrategy, productionSpec });
  const nowIso = new Date().toISOString();
  const existingById = new Map((existingPlans || []).map((p) => [p.plan_id, p]));
  const canCallOpenAi = Boolean(useOpenAi && apiKey);

  const runHalf = async (halfName, avoidPlans) => {
    const months = halfName === "first" ? [1, 2, 3, 4, 5, 6] : [7, 8, 9, 10, 11, 12];
    const halfDirectives = orchestrated.slot_directives.filter((sd) => months.includes(sd.month));

    const preservedItems = [];
    const needGenerate = [];
    for (const sd of halfDirectives) {
      if (sd.preserved_existing_plan && existingById.has(sd.plan_id)) {
        preservedItems.push(existingById.get(sd.plan_id));
      } else {
        needGenerate.push(sd);
      }
    }

    let aiPlansByNo = new Map();
    let usedEngine = "deterministic_fallback";
    let aiError = null;

    if (canCallOpenAi && needGenerate.length > 0) {
      // Netlify 26秒枠内で安定完走させるため、半期24本を月別（最大4本）×最大6ヶ月並列で生成
      const batches = months
        .map((m) => needGenerate.filter((sd) => Number(sd.month) === m))
        .filter((b) => b.length > 0);
      const errors = [];

      await Promise.all(
        batches.map(async (batch) => {
          const prompt = buildHalfYearOpenAiPrompt({
            half: halfName,
            storeCtx,
            targetDirectives: batch,
            priorAvoidPlans: [...avoidPlans, ...preservedItems]
          });
          try {
            const resp = await callOpenAiJson({ apiKey, model: OPENAI_MODEL_HALF_YEAR, prompt });
            if (Array.isArray(resp?.plans)) {
              for (const item of resp.plans) {
                if (Number.isInteger(Number(item?.plan_no))) {
                  aiPlansByNo.set(Number(item.plan_no), item);
                }
              }
            }
          } catch (err) {
            errors.push(err?.message || "OpenAI generation error");
          }
        })
      );

      if (aiPlansByNo.size === needGenerate.length) {
        usedEngine = "openai";
      } else if (aiPlansByNo.size > 0) {
        usedEngine = "openai_partial_fallback";
      }
      if (errors.length > 0) aiError = errors.join(" / ");
    }

    const generated = needGenerate.map((sd) => {
      const raw = aiPlansByNo.get(sd.plan_no);
      return raw
        ? normalizeAiPlanItem(raw, sd, storeCtx, year, nowIso)
        : buildStoreSpecificFallbackItem(sd, storeCtx, year, nowIso);
    });

    const combined = [...preservedItems, ...generated].sort((a, b) => Number(a.plan_no) - Number(b.plan_no));
    return { plans: combined, usedEngine, aiError };
  };

  if (half === "first") {
    const r1 = await runHalf("first", []);
    return {
      ok: true,
      half: "first",
      generation_engine: r1.usedEngine,
      ai_error: r1.aiError,
      plans: r1.plans
    };
  }

  if (half === "second") {
    const r2 = await runHalf("second", priorFirstHalfPlans);
    const full48 = [...priorFirstHalfPlans, ...r2.plans].sort((a, b) => Number(a.plan_no) - Number(b.plan_no));
    const quality = full48.length === 48
      ? evaluateGeneratedPlansQuality({ plans48: full48, allocationResult: orchestrated.allocation, storeCtx })
      : null;
    return {
      ok: true,
      half: "second",
      generation_engine: r2.usedEngine,
      ai_error: r2.aiError,
      plans: r2.plans,
      full_48: full48.length === 48 ? full48 : null,
      quality_report: quality
    };
  }

  // half === "both": 前半24本 -> 後半24本 直列生成
  const firstRes = await runHalf("first", []);
  const secondRes = await runHalf("second", firstRes.plans);
  const full48 = [...firstRes.plans, ...secondRes.plans].sort((a, b) => Number(a.plan_no) - Number(b.plan_no));
  const quality = evaluateGeneratedPlansQuality({
    plans48: full48,
    allocationResult: orchestrated.allocation,
    storeCtx
  });

  return {
    ok: true,
    half: "both",
    generation_engine:
      firstRes.usedEngine === "openai" && secondRes.usedEngine === "openai"
        ? "openai"
        : (firstRes.usedEngine === "openai" || secondRes.usedEngine === "openai" ? "openai_partial_fallback" : "deterministic_fallback"),
    ai_errors: [firstRes.aiError, secondRes.aiError].filter(Boolean),
    plans: full48,
    quality_report: quality,
    generation_metrics: computeGenerationMetrics(full48)
  };
}

// ============================================================================
// Phase 6.1: 設計図先行一括生成 + 四半期12本(月別3並列・軽量リトライ) + 6軸重複自動再生成
// ============================================================================

export const QUARTER_MONTHS = Object.freeze({
  q1: [1, 2, 3],
  q2: [4, 5, 6],
  q3: [7, 8, 9],
  q4: [10, 11, 12]
});

const PROTECTED_REPAIR_STATUSES = new Set([
  PLAN_STATUSES.ADOPTED,
  PLAN_STATUSES.IN_PRODUCTION,
  PLAN_STATUSES.PRODUCED,
  PLAN_STATUSES.PUBLISHED
]);

export function isProtectedFromAutoRepair(plan) {
  if (!plan) return false;
  if (Boolean(plan.is_protected)) return true;
  if (PROTECTED_REPAIR_STATUSES.has(plan.plan_status)) return true;
  return false;
}

/**
 * 正味の OpenAI 生成成功率・フォールバック率を厳密分離して集計する
 * （フォールバック企画を OpenAI 成功数へ絶対に数えない）
 */
export function computeGenerationMetrics(plans48 = [], dedupReport = null) {
  let openaiCount = 0;
  let fallbackCount = 0;
  let preservedCount = 0;

  for (const p of plans48 || []) {
    if (p?.generation_source === "openai") openaiCount += 1;
    else if (p?.generation_source === "preserved") preservedCount += 1;
    else fallbackCount += 1;
  }

  const targetCount = Math.max(0, (plans48?.length || 0) - preservedCount);
  const openaiSuccessRate = targetCount > 0 ? Number((openaiCount / targetCount).toFixed(4)) : 1;
  const fallbackRate = targetCount > 0 ? Number((fallbackCount / targetCount).toFixed(4)) : 0;

  return {
    total_plans: plans48?.length || 0,
    target_generated_count: targetCount,
    openai_generated_count: openaiCount,
    fallback_count: fallbackCount,
    preserved_count: preservedCount,
    openai_success_rate: openaiSuccessRate,
    fallback_rate: fallbackRate,
    ...(dedupReport
      ? {
          dedup_before_count: dedupReport.before_issue_count,
          dedup_after_count: dedupReport.after_issue_count,
          dedup_resolved_count: dedupReport.resolved_issue_count,
          dedup_repaired_plan_nos: dedupReport.repaired_plan_nos,
          dedup_skipped_protected_plan_nos: dedupReport.skipped_protected_plan_nos
        }
      : {})
  };
}

/**
 * Phase 6.1 Step 0: 年間48本タイトル・企画設計図の先行生成プロンプト
 * 全48本を1コンテキストで見渡し、同月重複・隣接月重複・年間目的偏りを構造的に抑止する
 */
export function buildAnnualBlueprintPrompt({
  storeCtx,
  slotDirectives = [],
  existingById = new Map()
}) {
  const fixedLines = [];
  const targetLines = [];

  for (const sd of slotDirectives) {
    const existing = existingById.get(sd.plan_id);
    if (sd.preserved_existing_plan && existing) {
      fixedLines.push(
        `- plan_no=${sd.plan_no} (${sd.month}月第${sd.slot_in_month}週/${sd.genre_id}) [固定・変更不可]: title「${existing.title || ""}」 / subject「${existing.primary_subject || ""}」 / angle「${existing.angle_type || ""}」`
      );
    } else {
      const season = MONTH_SEASONS[sd.month] || "";
      const req = sd.mode === "owner_input"
        ? `希望(${sd.applied_scope}):${(sd.directive?.developed_concept || "").slice(0, 40)}`
        : "AIおまかせ";
      targetLines.push(
        `- plan_no=${sd.plan_no} | ${sd.month}月第${sd.slot_in_month}週(${season}) | genre_id=${sd.genre_id}(${sd.genre_name}) | ${req}`
      );
    }
  }

  return `あなたは地域店舗のSNS年間編集長です。以下の確定済み店舗情報と承認済みSNS戦略をもとに、年間48本の「軽量企画設計図」を JSON オブジェクトのみで出力してください（前置き・解説・コードブロック不要）。

【重複ゼロ設計ルール】
1. 同じ月の4本では primary_subject（主役テーマ）と angle_type（切り口）を必ず4本すべて異なるものにする。
2. 隣接する月（例: 1月と2月、2月と3月）で同じ primary_subject を連続登場させない。
3. 同じ primary_subject は年間最大2回までとし、店舗の強み・商品・利用シーン・周辺情報・季節を切り分けて24種類以上の異なる主役テーマを展開する。
4. 年間48本の purpose（認知拡大 / 保存狙い / 初来店安心 / 予約比較 / 季節提案 / リピート促進 / 地元発見 など）を偏らせずバランスよく分散させる。
5. 固定（保護・採用済み）企画とタイトル・主役・切り口が重複しないようにする。
6. 確定済み店舗情報にない設備・メニュー・価格は含めず、対象外キーワードは一切使わない。

【確定済み店舗情報】
- 店舗名: ${storeCtx.store_name}
- 業種: ${storeCtx.industry}${storeCtx.industry_other ? `（${storeCtx.industry_other}）` : ""}
- 所在地: ${storeCtx.address}
- 特徴・強み: ${storeCtx.features}
- 主力商品・体験・サービス: ${storeCtx.main_products}
- 価格・利用案内: ${storeCtx.price_range}
- ターゲット顧客: ${storeCtx.target_customers}

【承認済みSNS戦略 (${storeCtx.strategy_version})】
- 発信コンセプト: ${storeCtx.concept}
- 戦略ターゲット: ${storeCtx.strategy_target_audience}
- 控える事項: ${storeCtx.prohibitions.join(" / ") || "なし"}
- 対象外キーワード: ${storeCtx.excluded_entities.join(" / ") || "なし"}

【固定済み（保護・採用済み）スロット（重複回避対象）】
${fixedLines.length > 0 ? fixedLines.join("\n") : "なし"}

【設計対象スロット（全${targetLines.length}本）】
${targetLines.join("\n")}

【出力JSONスキーマ（短縮キーで簡潔に・JSONオブジェクトのみ）】
{
  "blueprint": [
    {
      "no": 1,
      "t": "店舗固有の具体タイトル（22字以内）",
      "s": "主役テーマ（10字以内・年間最大2回・隣接月禁止）",
      "a": "切り口（8字以内・同月4本すべて別）",
      "p": "企画目的（18字以内・年間で分散）",
      "v": "視聴者価値（18字以内）"
    }
  ]
}`;
}

export async function generateAnnual48BlueprintWithOpenAi({
  profile = {},
  approvedStrategy = {},
  productionSpec = null,
  orchestrated,
  existingPlans = [],
  apiKey = "",
  useOpenAi = true,
  callOpenAiJson = defaultCallOpenAiJson
}) {
  const storeCtx = buildStoreGenerationContext({ profile, approvedStrategy, productionSpec });
  const existingById = new Map((existingPlans || []).map((p) => [p.plan_id, p]));
  const canCallOpenAi = Boolean(useOpenAi && apiKey);
  const slotDirectives = orchestrated?.slot_directives || [];

  const blueprintByNo = new Map();
  let usedEngine = "deterministic_fallback";
  let aiError = null;

  if (canCallOpenAi && slotDirectives.length > 0) {
    const prompt = buildAnnualBlueprintPrompt({ storeCtx, slotDirectives, existingById });
    try {
      const resp = await callOpenAiJson({
        apiKey,
        model: OPENAI_MODEL_HALF_YEAR,
        prompt,
        timeoutMs: 22000,
        maxOutputTokens: 5200
      });
      const list = Array.isArray(resp?.blueprint) ? resp.blueprint : (Array.isArray(resp?.plans) ? resp.plans : []);
      for (const item of list) {
        const pNo = Number(item?.no ?? item?.plan_no);
        if (Number.isInteger(pNo) && pNo > 0) {
          blueprintByNo.set(pNo, {
            plan_no: pNo,
            title: String(item.t ?? item.title ?? "").trim().slice(0, 80),
            primary_subject: String(item.s ?? item.primary_subject ?? "").trim().slice(0, 60),
            angle_type: String(item.a ?? item.angle_type ?? "").trim().slice(0, 40),
            purpose: String(item.p ?? item.purpose ?? "").trim().slice(0, 120),
            viewer_value: String(item.v ?? item.viewer_value ?? "").trim().slice(0, 120)
          });
        }
      }
      if (blueprintByNo.size > 0) usedEngine = "openai";
    } catch (err) {
      aiError = err?.message || "Blueprint OpenAI error";
    }
  }

  const blueprintItems = slotDirectives.map((sd) => {
    const existing = existingById.get(sd.plan_id);
    if (sd.preserved_existing_plan && existing) {
      return {
        plan_no: sd.plan_no,
        month: sd.month,
        slot_in_month: sd.slot_in_month,
        genre_id: sd.genre_id,
        title: existing.title || "",
        primary_subject: existing.primary_subject || "",
        angle_type: existing.angle_type || "",
        purpose: existing.purpose || "",
        viewer_value: existing.viewer_value || "",
        preserved: true
      };
    }
    const aiBp = blueprintByNo.get(sd.plan_no);
    return {
      plan_no: sd.plan_no,
      month: sd.month,
      slot_in_month: sd.slot_in_month,
      genre_id: sd.genre_id,
      title: aiBp?.title || "",
      primary_subject: aiBp?.primary_subject || "",
      angle_type: aiBp?.angle_type || "",
      purpose: aiBp?.purpose || "",
      viewer_value: aiBp?.viewer_value || "",
      preserved: false
    };
  });

  const dupPreview = checkSixAxisDuplicates(blueprintItems.filter((b) => b.title));
  return {
    ok: true,
    generation_engine: usedEngine,
    ai_error: aiError,
    blueprint_count: blueprintByNo.size,
    blueprint_items: blueprintItems,
    blueprint_duplicate_issue_count: dupPreview.issue_count
  };
}

/**
 * 1回リトライ付きの月別4本 OpenAI 呼び出し（Netlify 26秒枠内で安定完走させる）
 */
async function callMonthBatchWithRetry({
  callOpenAiJson,
  apiKey,
  prompt,
  firstTimeoutMs = 14000,
  retryTimeoutMs = 8500
}) {
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const resp = await callOpenAiJson({
        apiKey,
        model: OPENAI_MODEL_HALF_YEAR,
        prompt,
        timeoutMs: attempt === 0 ? firstTimeoutMs : retryTimeoutMs,
        maxOutputTokens: 3200
      });
      if (Array.isArray(resp?.plans) && resp.plans.length > 0) {
        return { ok: true, plans: resp.plans, attempts: attempt + 1 };
      }
      lastErr = new Error("Empty plans array from OpenAI");
    } catch (err) {
      lastErr = err;
    }
  }
  return { ok: false, plans: [], error: lastErr?.message || "OpenAI month batch error" };
}

/**
 * Phase 6.1 Step 1-4: 四半期12本（3ヶ月分）を月別4本×3並列＋1回リトライで詳細展開
 */
export async function generateQuarterWithOpenAi({
  year,
  quarter = "q1",
  profile = {},
  approvedStrategy = {},
  productionSpec = null,
  orchestrated,
  existingPlans = [],
  blueprintItems = [],
  priorAvoidPlans = [],
  apiKey = "",
  useOpenAi = true,
  callOpenAiJson = defaultCallOpenAiJson
}) {
  const months = QUARTER_MONTHS[quarter];
  if (!months) {
    throw new Error(`Invalid quarter: ${quarter}`);
  }
  const storeCtx = buildStoreGenerationContext({ profile, approvedStrategy, productionSpec });
  const nowIso = new Date().toISOString();
  const existingById = new Map((existingPlans || []).map((p) => [p.plan_id, p]));
  const blueprintByNo = new Map((blueprintItems || []).map((b) => [Number(b.plan_no), b]));
  const canCallOpenAi = Boolean(useOpenAi && apiKey);

  const quarterDirectives = (orchestrated?.slot_directives || []).filter((sd) => months.includes(sd.month));
  const preservedItems = [];
  const needGenerate = [];
  for (const sd of quarterDirectives) {
    if (sd.preserved_existing_plan && existingById.has(sd.plan_id)) {
      preservedItems.push({ ...existingById.get(sd.plan_id), generation_source: "preserved" });
    } else {
      needGenerate.push(sd);
    }
  }

  const aiPlansByNo = new Map();
  const errors = [];

  if (canCallOpenAi && needGenerate.length > 0) {
    // 1コール2本ずつ（四半期12本 -> 最大6並列・各約700トークンで6〜9秒完走＋1回リトライ救済）
    const batches = [];
    for (const m of months) {
      const mItems = needGenerate.filter((sd) => Number(sd.month) === m);
      for (let i = 0; i < mItems.length; i += 2) {
        batches.push(mItems.slice(i, i + 2));
      }
    }

    await Promise.all(
      batches.map(async (batch) => {
        const prompt = buildHalfYearOpenAiPrompt({
          half: quarter,
          storeCtx,
          targetDirectives: batch,
          priorAvoidPlans: [...priorAvoidPlans, ...preservedItems],
          blueprintByPlanNo: blueprintByNo
        });
        const r = await callMonthBatchWithRetry({
          callOpenAiJson,
          apiKey,
          prompt,
          firstTimeoutMs: 13500,
          retryTimeoutMs: 9000
        });
        if (r.ok) {
          for (const item of r.plans) {
            if (Number.isInteger(Number(item?.plan_no))) {
              aiPlansByNo.set(Number(item.plan_no), item);
            }
          }
        } else if (r.error) {
          errors.push(r.error);
        }
      })
    );
  }

  const generated = needGenerate.map((sd) => {
    const raw = aiPlansByNo.get(sd.plan_no);
    return raw
      ? normalizeAiPlanItem(raw, sd, storeCtx, year, nowIso)
      : buildStoreSpecificFallbackItem(sd, storeCtx, year, nowIso);
  });

  const combined = [...preservedItems, ...generated].sort((a, b) => Number(a.plan_no) - Number(b.plan_no));
  const openaiCount = generated.filter((p) => p.generation_source === "openai").length;
  const fallbackCount = generated.filter((p) => p.generation_source === "fallback").length;
  const usedEngine =
    needGenerate.length === 0 || openaiCount === needGenerate.length
      ? "openai"
      : (openaiCount > 0 ? "openai_partial_fallback" : "deterministic_fallback");

  return {
    ok: true,
    quarter,
    generation_engine: usedEngine,
    ai_error: errors.length > 0 ? errors.join(" / ") : null,
    openai_generated_count: openaiCount,
    fallback_count: fallbackCount,
    preserved_count: preservedItems.length,
    plans: combined
  };
}

/**
 * OpenAI エラー原因の厳密4分類（timeout / safety_policy / json_parse / other）
 */
export function classifyOpenAiError(errMsg = "") {
  const s = String(errMsg || "").toLowerCase();
  if (!s) return "none";
  if (s.includes("timeout") || s.includes("aborted")) return "timeout";
  if (s.includes("usage policy") || s.includes("flagged") || s.includes("safety") || s.includes("invalid prompt")) return "safety_policy";
  if (s.includes("json") || s.includes("unexpected token") || s.includes("unterminated")) return "json_parse";
  return "other";
}

/**
 * Phase 6.2: フォールバック企画の自動救済再生成（セーフティ誤判定回避のクリーン軽量プロンプト）
 * ・保護/採用/制作済/公開済は1文字も変更しない
 * ・OpenAI成功時のみ generation_source = "openai" とし、失敗時は "fallback" のまま厳密記録
 */
export async function repairFallbackPlansWithOpenAi({
  year,
  plans48 = [],
  profile = {},
  approvedStrategy = {},
  productionSpec = null,
  orchestrated,
  apiKey = "",
  useOpenAi = true,
  callOpenAiJson = defaultCallOpenAiJson
}) {
  const storeCtx = buildStoreGenerationContext({ profile, approvedStrategy, productionSpec });
  const nowIso = new Date().toISOString();
  const canCallOpenAi = Boolean(useOpenAi && apiKey);
  const directivesByNo = new Map((orchestrated?.slot_directives || []).map((sd) => [Number(sd.plan_no), sd]));

  const working = plans48.map((p) => ({ ...p }));
  const skippedProtected = [];
  const targets = [];

  for (const p of working) {
    if (p.generation_source === "fallback") {
      if (isProtectedFromAutoRepair(p)) skippedProtected.push(Number(p.plan_no));
      else targets.push(p);
    }
  }

  if (!canCallOpenAi || targets.length === 0) {
    return {
      ok: true,
      plans: working,
      before_fallback_count: targets.length,
      after_fallback_count: targets.length,
      recovered_plan_nos: [],
      still_fallback_plan_nos: targets.map((t) => Number(t.plan_no)),
      skipped_protected_plan_nos: skippedProtected,
      error_categories: {},
      ai_error: null
    };
  }

  const recoveredNos = [];
  const stillFailedNos = [];
  const errorCategories = {};
  const errors = [];

  // 1本ずつ（最大8本並列）クリーン・軽量プロンプトで救済再生成（セーフティ誤判定・タイムアウト両方を回避）
  const limited = targets.slice(0, 8);
  await Promise.all(
    limited.map(async (target) => {
      const pNo = Number(target.plan_no);
      const sd = directivesByNo.get(pNo) || {
        plan_no: pNo,
        month: Number(target.month),
        slot_in_month: Number(target.slot_in_month),
        genre_id: target.genre_id,
        genre_name: target.genre_name || target.genre_id,
        mode: "ai_omakase"
      };
      const season = MONTH_SEASONS[sd.month] || `${sd.month}月`;
      const existingTitles = working
        .filter((x) => Number(x.plan_no) !== pNo && x.generation_source === "openai")
        .slice(0, 20)
        .map((x) => `${x.month}月:${x.title}`)
        .join(" / ");

      // 否定・禁止の強い語を避けた肯定的なクリーンプロンプト
      const cleanPrompt = `地域店舗のショート動画企画（1本分）をJSONオブジェクトのみで出力してください。
店舗名: ${storeCtx.store_name}（${storeCtx.industry} / ${storeCtx.address}）
お店の特徴: ${storeCtx.features}
主力商品・体験: ${storeCtx.main_products}
対象お客様: ${storeCtx.target_customers}
発信方針: ${storeCtx.concept}
対象枠: plan_no=${sd.plan_no} / ${sd.month}月第${sd.slot_in_month}週（${season}） / ジャンル=${sd.genre_id}(${sd.genre_name})
${sd.mode === "owner_input" && sd.directive?.developed_concept ? `オーナー希望: ${sd.directive.developed_concept}` : ""}
既出タイトル例（これらと異なる切り口にする）: ${existingTitles || "なし"}

出力JSON形式:
{"plans":[{"plan_no":${sd.plan_no},"month":${sd.month},"slot_in_month":${sd.slot_in_month},"genre_id":"${sd.genre_id}","title":"24字以内の具体タイトル","purpose":"35字以内の目的","target_audience":"20字以内","store_strength_link":"35字以内","summary":"55字以内","primary_subject":"12字以内の主役テーマ","viewer_value":"28字以内の視聴者価値","angle_type":"12字以内の切り口","desired_action":"22字以内","story_40s":"4段構成80字以内","images":["画像1","画像2","画像3","画像4"],"required_materials":"必要素材","narration":"90〜110字のセリフ","subtitles":"30字以内のテロップ","caption":"70字以内の投稿文","hashtags":"#地域 #店舗 #ご縁ガール"}]}`;

      const r = await callMonthBatchWithRetry({
        callOpenAiJson,
        apiKey,
        prompt: cleanPrompt,
        firstTimeoutMs: 13000,
        retryTimeoutMs: 8500
      });

      if (r.ok && r.plans[0]) {
        const idx = working.findIndex((x) => Number(x.plan_no) === pNo);
        if (idx >= 0 && !isProtectedFromAutoRepair(working[idx])) {
          working[idx] = normalizeAiPlanItem(r.plans[0], sd, storeCtx, year, nowIso);
          recoveredNos.push(pNo);
          return;
        }
      }
      stillFailedNos.push(pNo);
      const cat = classifyOpenAiError(r.error);
      errorCategories[cat] = (errorCategories[cat] || 0) + 1;
      if (r.error) errors.push(`#${pNo}:${r.error}`);
    })
  );

  const afterFallbackCount = working.filter((p) => p.generation_source === "fallback").length;
  return {
    ok: true,
    plans: working,
    before_fallback_count: targets.length,
    after_fallback_count: afterFallbackCount,
    recovered_plan_nos: recoveredNos.sort((a, b) => a - b),
    still_fallback_plan_nos: stillFailedNos.sort((a, b) => a - b),
    skipped_protected_plan_nos: skippedProtected.sort((a, b) => a - b),
    error_categories: errorCategories,
    ai_error: errors.length > 0 ? errors.join(" / ") : null
  };
}

/**
 * Phase 6.1 / 6.2 Step 5: 6軸重複チェッカーで検出された「実質重複」のみを4軸刷新で自動再生成
 * ・別価値（非重複）企画は無駄に書き換えない
 * ・保護済み / 採用済み / 制作進行中 / 制作済み / 公開済みの企画は1文字も変更しない
 */
export async function repairDuplicatePlansWithOpenAi({
  year,
  plans48 = [],
  profile = {},
  approvedStrategy = {},
  productionSpec = null,
  orchestrated,
  apiKey = "",
  useOpenAi = true,
  callOpenAiJson = defaultCallOpenAiJson
}) {
  const storeCtx = buildStoreGenerationContext({ profile, approvedStrategy, productionSpec });
  const nowIso = new Date().toISOString();
  const canCallOpenAi = Boolean(useOpenAi && apiKey);
  const directivesByNo = new Map((orchestrated?.slot_directives || []).map((sd) => [Number(sd.plan_no), sd]));

  const coreSubjects = filterSafeFragments(storeCtx.main_products || "", storeCtx.excluded_entities).slice(0, 6);
  const beforeCheck = checkSixAxisDuplicates(plans48, { coreSubjects });
  const skippedProtected = [];
  const repairTargets = [];

  // 本当に重複している「実質重複」のみを対象とする（別価値の非重複は残す）
  const targetNos = beforeCheck.substantive_flagged_plan_nos || beforeCheck.flagged_plan_nos || [];
  for (const planNo of targetNos) {
    const targetPlan = plans48.find((p) => Number(p.plan_no) === Number(planNo));
    if (!targetPlan) continue;
    if (isProtectedFromAutoRepair(targetPlan)) {
      skippedProtected.push(Number(planNo));
    } else {
      repairTargets.push(targetPlan);
    }
  }

  if (!canCallOpenAi || repairTargets.length === 0) {
    return {
      ok: true,
      plans: plans48,
      before_issue_count: beforeCheck.issue_count,
      after_issue_count: beforeCheck.issue_count,
      resolved_issue_count: 0,
      before_substantive_issue_count: beforeCheck.substantive_issue_count ?? beforeCheck.issue_count,
      after_substantive_issue_count: beforeCheck.substantive_issue_count ?? beforeCheck.issue_count,
      resolved_substantive_issue_count: 0,
      distinct_value_non_duplicate_count: beforeCheck.non_duplicate_distinct_value_count ?? 0,
      repaired_plan_nos: [],
      skipped_protected_plan_nos: skippedProtected,
      ai_error: null
    };
  }

  const working = plans48.map((p) => ({ ...p }));
  const repairedNos = [];
  const errors = [];

  // 1回の再生成で最大12本を2本×最大6並列で4軸（主役・目的・切り口・視聴者価値）刷新再生成
  const limitedTargets = repairTargets.slice(0, 12);
  const chunks = [];
  for (let i = 0; i < limitedTargets.length; i += 2) {
    chunks.push(limitedTargets.slice(i, i + 2));
  }

  const allAvoidPlans = working.map((p) => ({
    plan_no: p.plan_no,
    month: p.month,
    title: p.title,
    primary_subject: p.primary_subject,
    angle_type: p.angle_type
  }));
  const overusedList = (beforeCheck.overused_subjects || []).join(" / ") || "なし";

  await Promise.all(
    chunks.map(async (chunk) => {
      const targetDirectives = chunk
        .map((p) => directivesByNo.get(Number(p.plan_no)))
        .filter(Boolean);
      if (targetDirectives.length === 0) return;

      const issueSummary = (beforeCheck.issues || [])
        .filter((iss) => iss.is_substantive_duplicate !== false && (iss.plan_nos || []).some((n) => chunk.some((c) => Number(c.plan_no) === Number(n))))
        .slice(0, 10)
        .map((iss) => `- ${iss.rule}: ${iss.message}`)
        .join("\n");

      const basePrompt = buildHalfYearOpenAiPrompt({
        half: "repair",
        storeCtx,
        targetDirectives,
        priorAvoidPlans: allAvoidPlans
      });
      const prompt = `${basePrompt}\n\n【今回解消すべき重複指摘（実質重複のみ：単なるタイトル言い換えではなく、主役・目的・切り口・視聴者価値の4軸すべてを新規案へ刷新すること）】\n- 使用回数が上限に達した過密主役（今回は使わず別の主役テーマを選ぶこと）: ${overusedList}\n${issueSummary || "- 既出企画と主役・目的・切り口・視聴者価値がすべて異なる新規案へ刷新してください。"}`;

      const r = await callMonthBatchWithRetry({
        callOpenAiJson,
        apiKey,
        prompt,
        firstTimeoutMs: 14000,
        retryTimeoutMs: 8000
      });
      if (r.ok) {
        for (const raw of r.plans) {
          const pNo = Number(raw?.plan_no);
          const idx = working.findIndex((x) => Number(x.plan_no) === pNo);
          const sd = directivesByNo.get(pNo);
          if (idx >= 0 && sd && !isProtectedFromAutoRepair(working[idx])) {
            working[idx] = normalizeAiPlanItem(raw, sd, storeCtx, year, nowIso);
            repairedNos.push(pNo);
          }
        }
      } else if (r.error) {
        errors.push(r.error);
      }
    })
  );

  const afterCheck = checkSixAxisDuplicates(working, { coreSubjects });
  const beforeSub = beforeCheck.substantive_issue_count ?? beforeCheck.issue_count;
  const afterSub = afterCheck.substantive_issue_count ?? afterCheck.issue_count;
  return {
    ok: true,
    plans: working,
    before_issue_count: beforeCheck.issue_count,
    after_issue_count: afterCheck.issue_count,
    resolved_issue_count: Math.max(0, beforeCheck.issue_count - afterCheck.issue_count),
    before_substantive_issue_count: beforeSub,
    after_substantive_issue_count: afterSub,
    resolved_substantive_issue_count: Math.max(0, beforeSub - afterSub),
    distinct_value_non_duplicate_count: afterCheck.non_duplicate_distinct_value_count ?? 0,
    repaired_plan_nos: repairedNos.sort((a, b) => a - b),
    skipped_protected_plan_nos: skippedProtected.sort((a, b) => a - b),
    ai_error: errors.length > 0 ? errors.join(" / ") : null
  };
}
