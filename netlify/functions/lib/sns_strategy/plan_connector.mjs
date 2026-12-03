import {
  callTrackedOpenAiJson,
  STRATEGY_MODEL_FAST
} from "./openai_client.mjs";
import { saveVersionedArtifact } from "./storage.mjs";

const GENERIC_TRIVIA_PATTERNS = [
  /豆知識/,
  /雑学/,
  /保存のコツだけ/,
  /選び方\s*[0-9０-９]+選/,
  /おすすめ\s*[0-9０-９]+選/,
  /TOP\s*[0-9０-９]+/i,
  /まとめ/,
  /雨の日の過ごし方/,
  /コインランドリー/,
  /未確認なので/
];

function toBigrams(str) {
  const s = String(str || "")
    .replace(/[\s　・、。！？!?,.\-「」『』（）()【】]/g, "")
    .toLowerCase();
  const set = new Set();
  for (let i = 0; i < s.length - 1; i++) {
    set.add(s.slice(i, i + 2));
  }
  return set;
}

function jaccardSimilarity(a, b) {
  const setA = toBigrams(a);
  const setB = toBigrams(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const x of setA) {
    if (setB.has(x)) inter += 1;
  }
  return inter / (setA.size + setB.size - inter);
}

export const GROWTH_STRATEGY_FIELDS = [
  { key: "target_viewer", no: 1, label: "1. 狙う視聴者" },
  { key: "target_interest", no: 2, label: "2. 狙う興味・関心" },
  { key: "ai_algorithm_basis", no: 3, label: "3. SNSのAIに評価されると考える根拠" },
  { key: "engagement_triggers", no: 4, label: "4. 視聴・保存・シェアを促す要素" },
  { key: "store_interest_reason", no: 5, label: "5. 店舗に興味を持たせる理由" },
  { key: "visit_conversion_mechanism", no: 6, label: "6. 来店につなげる仕掛け" },
  { key: "post_verification_metrics", no: 7, label: "7. 投稿後に検証する指標" }
];

export function normalizeGrowthStrategy(raw = null) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    target_viewer: String(src.target_viewer || "").trim().slice(0, 260),
    target_interest: String(src.target_interest || "").trim().slice(0, 260),
    ai_algorithm_basis: String(src.ai_algorithm_basis || "").trim().slice(0, 320),
    engagement_triggers: String(src.engagement_triggers || "").trim().slice(0, 320),
    store_interest_reason: String(src.store_interest_reason || "").trim().slice(0, 320),
    visit_conversion_mechanism: String(src.visit_conversion_mechanism || "").trim().slice(0, 320),
    post_verification_metrics: String(src.post_verification_metrics || "").trim().slice(0, 300)
  };
}

export function validateGrowthStrategy7(growthStrategy) {
  const gs = normalizeGrowthStrategy(growthStrategy);
  const missingFields = [];
  for (const f of GROWTH_STRATEGY_FIELDS) {
    const val = gs[f.key];
    if (!val || val.length < 8) {
      missingFields.push(f.label);
    }
  }
  return {
    ok: missingFields.length === 0,
    completed_count: GROWTH_STRATEGY_FIELDS.length - missingFields.length,
    missing_fields: missingFields
  };
}

/**
 * 承認済み・編集済み・制作中企画の保護判定
 */
export function isProtectedPlanItem(item) {
  if (!item || typeof item !== "object") return false;
  if (item.edited_by_store === true) return true;
  if (item.review_status === "approved" || item.review_status === "revision_requested") return true;
  const prod = String(item.production_status || "").toLowerCase();
  if (prod && !["not_started", "draft", "unreviewed", "none"].includes(prod)) return true;
  return false;
}

/**
 * Phase 6: 年間48本企画の機械的品質検証
 * - 月4本の戦略枠一致
 * - 店舗固有キーワードの反映度
 * - 一般的豆知識・NGパターンへの偏り
 * - 年間48本のテーマ重複検査
 */
export function validateAnnualPlansQuality(plans = [], strategy = null, profile = null) {
  const list = Array.isArray(plans) ? plans : [];
  const slots = Array.isArray(strategy?.monthly_slots) ? strategy.monthly_slots : [];
  const mustKeywords = Array.isArray(strategy?.must_reflect_keywords) && strategy.must_reflect_keywords.length > 0
    ? strategy.must_reflect_keywords
    : String(profile?.main_products || "").split(/[、,・\/\n]+/).map((s) => s.trim()).filter((s) => s.length >= 2).slice(0, 10);

  const issues = [];
  const seenTitles = [];
  const keywordHits = Object.fromEntries(mustKeywords.map((k) => [k, 0]));
  let slotMatchCount = 0;
  let slotSemanticMatchCount = 0;
  let genericBiasCount = 0;
  let duplicateCount = 0;
  let missing14StepCount = 0;
  let growthStrategy7CompleteCount = 0;

  // 枠名・必須要素から意味一致チェック用のキーワードを抽出
  function extractSlotCoreTerms(slotObj) {
    if (!slotObj) return [];
    const base = [
      String(slotObj.tag || ""),
      ...(Array.isArray(slotObj.required_elements) ? slotObj.required_elements : [])
    ].join(" ");
    const candidates = [
      "野菜", "果物", "フルーツ", "米", "お米", "新米", "卵", "たまご", "稲見商店",
      "駄菓子", "子ども", "子供", "親子", "生産者", "農家", "直売", "惣菜", "漬物",
      "ランチ", "グルメ", "ホテル", "宿", "温泉", "観光", "土産", "ギフト"
    ];
    return candidates.filter((w) => base.includes(w));
  }

  for (const item of list) {
    const planNo = Number(item?.plan_no) || 0;
    const slotIdx = Math.max(0, Math.min(3, (Number(item?.slot_in_month) || ((planNo - 1) % 4) + 1) - 1));
    const expectedSlot = slots[slotIdx] || null;
    const itemIssues = [];
    const combinedText = `${item?.title || ""} ${item?.summary || ""} ${item?.narration || ""}`;

    // 1. 戦略枠タグ一致チェック
    if (expectedSlot?.tag) {
      const actualTag = String(item?.strategy_tag || "").trim();
      if (actualTag === expectedSlot.tag) {
        slotMatchCount += 1;
      } else {
        itemIssues.push({
          code: "SLOT_MISMATCH",
          detail: `戦略枠不一致（期待:「${expectedSlot.tag}」 / 実際:「${actualTag || "未設定"}」）`
        });
      }
      // 1-b. 戦略枠と企画内容の意味整合チェック（枠名と無関係な企画を検知）
      const coreTerms = extractSlotCoreTerms(expectedSlot);
      if (coreTerms.length > 0) {
        const matchedSemantic = coreTerms.some((term) => combinedText.includes(term));
        if (matchedSemantic) {
          slotSemanticMatchCount += 1;
        } else {
          itemIssues.push({
            code: "SLOT_CONTENT_MISMATCH",
            detail: `戦略枠「${expectedSlot.tag}」と企画内容が不一致（関連語 ${coreTerms.join("/")} が本文に未出現）`
          });
        }
      } else {
        slotSemanticMatchCount += 1;
      }
    }

    // 2. 一般的豆知識・NGパターン偏りチェック
    const hitGeneric = GENERIC_TRIVIA_PATTERNS.find((re) => re.test(combinedText));
    if (hitGeneric) {
      genericBiasCount += 1;
      itemIssues.push({
        code: "GENERIC_OR_NG_PATTERN",
        detail: `一般豆知識・禁止パターンを検知 (${hitGeneric.toString()})`
      });
    }

    // 3. 固有キーワード反映カウント
    for (const kw of mustKeywords) {
      if (kw && combinedText.includes(kw)) {
        keywordHits[kw] += 1;
      }
    }

    // 4. タイトル・テーマ重複チェック
    const title = String(item?.title || "").trim();
    const dupMatch = seenTitles.find((prev) => prev.title === title || jaccardSimilarity(prev.title, title) >= 0.55);
    if (dupMatch) {
      duplicateCount += 1;
      itemIssues.push({
        code: "DUPLICATE_THEME",
        detail: `企画 #${dupMatch.plan_no}「${dupMatch.title}」とテーマが重複・酷似しています`
      });
    }
    seenTitles.push({ plan_no: planNo, title });

    // 5. 14工程必須フィールドチェック
    const has4Images = Array.isArray(item?.images) && item.images.filter((x) => String(x || "").trim()).length === 4;
    if (!item?.story_40s || !has4Images || !item?.narration || !item?.subtitles || !item?.caption || !item?.hashtags) {
      missing14StepCount += 1;
      itemIssues.push({
        code: "MISSING_14STEP_FIELDS",
        detail: "14工程必須フィールド（40秒構成・画像4枚・台本・字幕・キャプション・ハッシュタグ）のいずれかが不足"
      });
    }

    // 6. SNS推薦獲得×来店獲得の7項目必須設計チェック
    const gsCheck = validateGrowthStrategy7(item?.growth_strategy);
    if (gsCheck.ok) {
      growthStrategy7CompleteCount += 1;
    } else {
      itemIssues.push({
        code: "MISSING_GROWTH_STRATEGY_7",
        detail: `SNS推薦×来店獲得の7項目設計が不足（未充足: ${gsCheck.missing_fields.join(" / ")}）`
      });
    }

    if (itemIssues.length > 0) {
      issues.push({
        plan_no: planNo,
        month: item?.month || Math.floor((planNo - 1) / 4) + 1,
        slot_in_month: slotIdx + 1,
        title,
        protected: isProtectedPlanItem(item),
        reasons: itemIssues
      });
    }
  }

  const coveredKeywords = Object.entries(keywordHits).filter(([, c]) => c > 0).map(([k]) => k);
  const uncoveredKeywords = Object.entries(keywordHits).filter(([, c]) => c === 0).map(([k]) => k);

  return {
    total_plans: list.length,
    slot_match_count: slotMatchCount,
    slot_semantic_match_count: slotSemanticMatchCount,
    slot_match_rate_pct: list.length > 0 && slots.length === 4 ? Math.round((slotMatchCount / list.length) * 1000) / 10 : null,
    slot_semantic_match_rate_pct: list.length > 0 && slots.length === 4 ? Math.round((slotSemanticMatchCount / list.length) * 1000) / 10 : null,
    duplicate_count: duplicateCount,
    generic_bias_count: genericBiasCount,
    missing_14step_count: missing14StepCount,
    growth_strategy_7_complete_count: growthStrategy7CompleteCount,
    growth_strategy_7_rate_pct: list.length > 0 ? Math.round((growthStrategy7CompleteCount / list.length) * 1000) / 10 : null,
    keyword_coverage: {
      total_keywords: mustKeywords.length,
      covered_count: coveredKeywords.length,
      covered_keywords: coveredKeywords,
      uncovered_keywords: uncoveredKeywords,
      counts: keywordHits
    },
    issue_plan_count: issues.length,
    regeneratable_plan_count: issues.filter((i) => !i.protected).length,
    issues
  };
}

/**
 * 調査根拠（evidence）オブジェクトを企画アイテムに紐付ける
 */
export function buildPlanEvidence({ strategy, marketResearch, competitorResearch, snsAudit, slotIndex }) {
  const slot = strategy?.monthly_slots?.[slotIndex] || null;
  const topSources = [
    ...(marketResearch?.sources || []).slice(0, 2),
    ...(competitorResearch?.sources || []).slice(0, 1),
    ...(snsAudit?.sources || []).slice(0, 1)
  ].map((s) => ({
    url: s.url,
    title: s.title || "",
    method: s.method || "openai_web_search",
    confidence: s.confidence || "medium"
  }));

  return {
    strategy_slot_tag: slot?.tag || "",
    strategy_executed_at: strategy?.executed_at || null,
    market_executed_at: marketResearch?.executed_at || null,
    competitor_executed_at: competitorResearch?.executed_at || null,
    sns_audit_executed_at: snsAudit?.executed_at || null,
    basis_summary: [
      slot?.angle ? `戦略枠: ${slot.angle}` : "",
      marketResearch?.region_summary ? `市場: ${marketResearch.region_summary.slice(0, 80)}` : "",
      competitorResearch?.differentiation_summary ? `差別化: ${competitorResearch.differentiation_summary.slice(0, 80)}` : ""
    ].filter(Boolean).join(" / "),
    sources: topSources
  };
}

/**
 * 不一致・重複が検知された単一企画をピンポイント再生成（14工程仕様完全維持）
 */
export async function regeneratePlanItemWithStrategy({
  apiKey,
  shopId,
  year,
  profile,
  strategy,
  marketResearch = null,
  competitorResearch = null,
  snsAudit = null,
  targetItem,
  issueReasons = [],
  existingTitles = [],
  characterName = "ご縁ガール",
  callOpenAi = callTrackedOpenAiJson,
  usageStoreOverride = null
}) {
  const planNo = Number(targetItem?.plan_no) || 1;
  const month = Number(targetItem?.month) || Math.floor((planNo - 1) / 4) + 1;
  const slotIdx = Math.max(0, Math.min(3, (Number(targetItem?.slot_in_month) || ((planNo - 1) % 4) + 1) - 1));
  const slot = strategy?.monthly_slots?.[slotIdx] || {
    tag: targetItem?.strategy_tag || `戦略枠#${slotIdx + 1}`,
    audience: targetItem?.target_audience || "対象顧客層",
    angle: "店舗固有の魅力を深掘りする切り口"
  };

  const prompt = `あなたは「動画を48本考える作家」ではなく、**店舗ごとにSNS推薦を獲得し、来店客を増やすための戦略を設計するSNSグロース戦略AI**です。
企画の面白さではなく、**①SNS推薦獲得（発見タブ・おすすめ・AI検索で届く設計）**と**②来店獲得（店舗に興味を持ち実際の来店行動につながる設計）**の2つだけを目的として、以下の1本を純粋なJSONのみで設計してください。

【解消・達成すべき要件】
${issueReasons.map((r) => `- ${r.code}: ${r.detail}`).join("\n")}

【絶対厳守ルール】
1. まず最初に「growth_strategy（7つの必須設計項目）」を具体的・検証可能に設計し、その7項目を実現する手段として40秒構成・画像4枚・台本・字幕・キャプション・ハッシュタグを作ること。
   - 1. target_viewer（狙う視聴者：属性・生活シーン・居住/移動エリアまで具体化）
   - 2. target_interest（狙う興味・関心：視聴者がSNSで普段見ている/検索している関心クラスタ）
   - 3. ai_algorithm_basis（SNSのAIに評価されると考える根拠：地域×業種×具体商品×行動シグナルの一貫性など）
   - 4. engagement_triggers（視聴・保存・シェアを促す要素：冒頭2秒維持・保存理由・誰にシェアしたくなるか）
   - 5. store_interest_reason（店舗に興味を持たせる理由：スーパーや他店ではなくこの店ならではの具体価値）
   - 6. visit_conversion_mechanism（来店につなげる仕掛け：迷わない目印・来店タイミング・店頭での具体行動）
   - 7. post_verification_metrics（投稿後に検証する指標：いいね・コメント・公開反応傾向・次回の判断基準 ※非公開インサイト取得不可の前提で現実的な検証指標を記載）
2. strategy_tag は必ず「${slot.tag}」と完全一致させること。
3. 店舗固有の強み・具体商品名（${(strategy?.must_reflect_keywords || []).join("、") || profile?.main_products || ""}）を必ず来店価値として具体名で織り込み、全国どこでも通用する一般豆知識にしないこと。
4. 以下の既出タイトルと重複・酷似させないこと：
${existingTitles.slice(-24).map((t) => `・${t}`).join("\n")}
5. 14工程仕様（40秒構成、縦型9:16画像4枚指示、${characterName}の40秒語りかけ台本180〜220字、4シーン字幕、GEO対応キャプション、ハッシュタグ）を完全維持すること。
6. 未確認事実や免責文言を台本・キャプションに入れないこと。

【店舗情報】
- 店舗名: ${profile?.store_name} / 所在地: ${profile?.address || ""}
- 特徴: ${(profile?.features || "").slice(0, 500)}
- 主力商品: ${(profile?.main_products || "").slice(0, 500)}
- 担当キャラクター: ${characterName}
- 対象月: ${year}年${month}月（企画番号 #${planNo} / 月第${slotIdx + 1}枠）

【適用する戦略枠】
- 戦略枠名: ${slot.tag}
- 狙う顧客層: ${slot.audience}
- 切り口: ${slot.angle}
- 差別化方針: ${strategy?.competitor_differentiation || ""}

【出力JSONスキーマ】
{
  "strategy_tag": "${slot.tag}",
  "target_audience": "${slot.audience}",
  "growth_strategy": {
    "target_viewer": "1. 狙う視聴者（具体像）",
    "target_interest": "2. 狙う興味・関心（SNS上の関心クラスタ）",
    "ai_algorithm_basis": "3. SNSのAIに評価されると考える根拠",
    "engagement_triggers": "4. 視聴・保存・シェアを促す要素",
    "store_interest_reason": "5. 店舗に興味を持たせる理由",
    "visit_conversion_mechanism": "6. 来店につなげる仕掛け",
    "post_verification_metrics": "7. 投稿後に検証する指標"
  },
  "title": "冒頭2秒でターゲットが手を止める具体的な動画タイトル",
  "purpose": "SNS推薦獲得と来店獲得の狙い（1文）",
  "summary": "企画概要（2文）",
  "story_40s": "0-10秒(視聴維持フック):... / 10-20秒(興味喚起):... / 20-30秒(店舗固有価値):... / 30-40秒(保存・シェア・来店仕掛け):...",
  "images": ["画像1(縦9:16)", "画像2(縦9:16)", "画像3(縦9:16)", "画像4(縦9:16)"],
  "required_materials": "必要な縦型9:16写真4枚の具体リスト",
  "narration": "${characterName}の40秒音声セリフ原稿（180〜220字）",
  "subtitles": "4シーン分テロップ",
  "caption": "SNS投稿キャプション（AI検索/GEO＋来店導線）",
  "hashtags": "#ご縁ガール 等5〜6個"
}`;

  const { parsed } = await callOpenAi({
    apiKey,
    model: STRATEGY_MODEL_FAST,
    prompt,
    stage: "plan_quality_regen",
    shopId,
    shopName: profile?.store_name || "",
    year,
    useWebSearch: false,
    reasoningEffort: "none",
    maxOutputTokens: 2200,
    timeoutMs: 22000,
    month,
    planNo,
    usageStoreOverride
  });

  const evidence = buildPlanEvidence({ strategy, marketResearch, competitorResearch, snsAudit, slotIndex: slotIdx });
  const images = Array.isArray(parsed?.images) && parsed.images.length === 4
    ? parsed.images.map((x) => String(x || "").trim().slice(0, 300))
    : (Array.isArray(targetItem?.images) ? targetItem.images : ["画像1", "画像2", "画像3", "画像4"]);

  return {
    ...targetItem,
    plan_no: planNo,
    month,
    slot_in_month: slotIdx + 1,
    strategy_tag: slot.tag,
    target_audience: String(parsed?.target_audience || slot.audience).trim().slice(0, 80),
    title: String(parsed?.title || targetItem?.title || "").trim().slice(0, 160),
    purpose: String(parsed?.purpose || "").trim().slice(0, 300),
    summary: String(parsed?.summary || "").trim().slice(0, 600),
    story_40s: String(parsed?.story_40s || "").trim().slice(0, 1000),
    images,
    required_materials: String(parsed?.required_materials || "").trim().slice(0, 500),
    narration: String(parsed?.narration || "").trim().slice(0, 1000),
    subtitles: String(parsed?.subtitles || "").trim().slice(0, 800),
    caption: String(parsed?.caption || "").trim().slice(0, 1200),
    hashtags: Array.isArray(parsed?.hashtags) ? parsed.hashtags.join(" ") : String(parsed?.hashtags || "").trim().slice(0, 500),
    growth_strategy: normalizeGrowthStrategy(parsed?.growth_strategy),
    evidence,
    quality_regenerated_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
}

/**
 * 既存48本を一切書き換えずに、プレビュー領域へ品質改善＆根拠紐付け済み48本を生成・比較保存
 */
export async function runPreviewPlanQualityPipeline({
  apiKey,
  strategyStore,
  shopId,
  year,
  profile,
  legacyPlanDoc,
  strategy,
  marketResearch = null,
  competitorResearch = null,
  snsAudit = null,
  maxRegenCount = 4,
  characterName = "ご縁ガール",
  callOpenAi = callTrackedOpenAiJson,
  usageStoreOverride = null
}) {
  const legacyPlans = Array.isArray(legacyPlanDoc?.plans) ? legacyPlanDoc.plans : [];
  const beforeReport = validateAnnualPlansQuality(legacyPlans, strategy, profile);

  // 既存企画をベースコピー（既存 plan:{shopId}:{year} には一切書き込まない）
  const nextPlans = legacyPlans.map((item) => {
    const slotIdx = Math.max(0, Math.min(3, (Number(item?.slot_in_month) || ((Number(item?.plan_no) - 1) % 4) + 1) - 1));
    return {
      ...item,
      evidence: item.evidence || buildPlanEvidence({ strategy, marketResearch, competitorResearch, snsAudit, slotIndex: slotIdx })
    };
  });

  const targets = beforeReport.issues
    .filter((iss) => !iss.protected)
    .slice(0, Math.max(0, Math.min(12, Number(maxRegenCount) || 4)));

  const regeneratedPlanNos = [];
  const existingTitles = nextPlans.map((p) => p.title).filter(Boolean);

  for (const target of targets) {
    const idx = nextPlans.findIndex((p) => Number(p.plan_no) === Number(target.plan_no));
    if (idx < 0) continue;
    const updated = await regeneratePlanItemWithStrategy({
      apiKey,
      shopId,
      year,
      profile,
      strategy,
      marketResearch,
      competitorResearch,
      snsAudit,
      targetItem: nextPlans[idx],
      issueReasons: target.reasons,
      existingTitles,
      characterName,
      callOpenAi,
      usageStoreOverride
    });
    nextPlans[idx] = updated;
    existingTitles.push(updated.title);
    regeneratedPlanNos.push(updated.plan_no);
  }

  const afterReport = validateAnnualPlansQuality(nextPlans, strategy, profile);
  const payload = {
    schema_version: 1,
    executed_at: new Date().toISOString(),
    preview_only: true,
    legacy_plan_untouched: true,
    regenerated_plan_nos: regeneratedPlanNos,
    comparison_with_legacy: {
      before: beforeReport,
      after: afterReport,
      slot_match_delta: (afterReport.slot_match_count || 0) - (beforeReport.slot_match_count || 0),
      issue_count_delta: (afterReport.issue_plan_count || 0) - (beforeReport.issue_plan_count || 0),
      keyword_covered_delta: (afterReport.keyword_coverage?.covered_count || 0) - (beforeReport.keyword_coverage?.covered_count || 0)
    },
    plans: nextPlans
  };

  if (strategyStore) {
    return saveVersionedArtifact(strategyStore, "preview_plan", shopId, payload, {
      year,
      diffKeys: ["regenerated_plan_nos", "comparison_with_legacy"]
    });
  }
  return payload;
}

/**
 * 戦略・市場・競合・SNS診断をもとに、既存48本を一切変更せずプレビュー独立領域へ月単位（4本並列）で新企画を生成・蓄積
 */
export async function generatePreviewMonthPlansWithStrategy({
  apiKey,
  strategyStore,
  shopId,
  year,
  month,
  profile,
  legacyPlanDoc = null,
  strategy,
  marketResearch = null,
  competitorResearch = null,
  snsAudit = null,
  resetPreview = false,
  characterName = "ご縁ガール",
  callOpenAi = callTrackedOpenAiJson,
  usageStoreOverride = null
}) {
  const m = Math.max(1, Math.min(12, Number(month) || 1));
  const existingPreview = resetPreview
    ? null
    : (strategyStore ? await strategyStore.get(`preview_plan/${shopId}/${year}/latest.json`, { type: "json" }).catch(() => null) : null);

  const prevPlans = Array.isArray(existingPreview?.plans) ? existingPreview.plans : [];
  const otherMonthPlans = prevPlans.filter((p) => Number(p.month) !== m);
  const existingTitles = otherMonthPlans.map((p) => p.title).filter(Boolean);

  const monthItems = await Promise.all(
    [0, 1, 2, 3].map(async (slotIdx) => {
      const planNo = (m - 1) * 4 + (slotIdx + 1);
      const slot = strategy?.monthly_slots?.[slotIdx] || {
        tag: `戦略枠#${slotIdx + 1}`,
        audience: "対象顧客層",
        angle: "店舗固有の魅力を深掘りする切り口"
      };
      const baseTarget = {
        plan_no: planNo,
        month: m,
        slot_in_month: slotIdx + 1,
        strategy_tag: slot.tag,
        target_audience: slot.audience,
        title: ""
      };
      const item = await regeneratePlanItemWithStrategy({
        apiKey,
        shopId,
        year,
        profile,
        strategy,
        marketResearch,
        competitorResearch,
        snsAudit,
        targetItem: baseTarget,
        issueReasons: [
          {
            code: "STRATEGY_DRIVEN_GENERATION",
            detail: `${m}月の第${slotIdx + 1}枠「${slot.tag}」に100%合致し、店舗固有の商品・体験が来店価値として伝わるオリジナル企画を新規作成すること（スーパーでも通用する一般的な食材豆知識は禁止）`
          }
        ],
        existingTitles,
        characterName,
        callOpenAi,
        usageStoreOverride
      });
      return item;
    })
  );

  const mergedPlans = [...otherMonthPlans, ...monthItems].sort((a, b) => Number(a.plan_no) - Number(b.plan_no));
  const legacyPlans = Array.isArray(legacyPlanDoc?.plans) ? legacyPlanDoc.plans : [];
  const beforeReport = validateAnnualPlansQuality(legacyPlans, strategy, profile);
  const afterReport = validateAnnualPlansQuality(mergedPlans, strategy, profile);

  const payload = {
    schema_version: 1,
    executed_at: new Date().toISOString(),
    preview_only: true,
    legacy_plan_untouched: true,
    generated_months: [...new Set(mergedPlans.map((p) => Number(p.month)))].sort((a, b) => a - b),
    regenerated_plan_nos: monthItems.map((p) => p.plan_no),
    comparison_with_legacy: {
      before: beforeReport,
      after: afterReport,
      slot_match_delta: (afterReport.slot_match_count || 0) - (beforeReport.slot_match_count || 0),
      slot_semantic_delta: (afterReport.slot_semantic_match_count || 0) - (beforeReport.slot_semantic_match_count || 0),
      issue_count_delta: (afterReport.issue_plan_count || 0) - (beforeReport.issue_plan_count || 0),
      keyword_covered_delta: (afterReport.keyword_coverage?.covered_count || 0) - (beforeReport.keyword_coverage?.covered_count || 0)
    },
    plans: mergedPlans
  };

  if (strategyStore) {
    return saveVersionedArtifact(strategyStore, "preview_plan", shopId, payload, {
      year,
      diffKeys: ["generated_months", "comparison_with_legacy"]
    });
  }
  return payload;
}
