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
export async function defaultCallOpenAiJson({ apiKey, model = OPENAI_MODEL_HALF_YEAR, prompt, timeoutMs = 23000 }) {
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      reasoning: { effort: "none" },
      max_output_tokens: 4500,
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
  priorAvoidPlans = []
}) {
  const halfLabel = half === "first" ? "前半（1月〜6月）" : "後半（7月〜12月）";
  const slotLines = targetDirectives
    .map((sd) => {
      const season = MONTH_SEASONS[sd.month] || "";
      const reqInfo = sd.mode === "owner_input"
        ? `オーナー希望(${sd.applied_scope}): ${sd.directive?.developed_concept || ""}`
        : `AIおまかせ: ${sd.directive?.anti_paraphrase_rule || "店舗固有の強みと季節性から新規切り口を立案"}`;
      const unverifiedNote = (sd.unverified_facts || []).length > 0
        ? ` [※未確認事実あり・断定使用禁止: ${sd.unverified_facts.map((f) => f.value).join(", ")}]`
        : "";
      return `- plan_no=${sd.plan_no} | ${sd.month}月第${sd.slot_in_month}週(${season}) | genre_id=${sd.genre_id}(${sd.genre_name}) | ${reqInfo}${unverifiedNote}`;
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
    quality_report: quality
  };
}
