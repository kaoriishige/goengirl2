// ============================================================================
// Phase 3: オーナー希望入力・AIおまかせ・構造化・未確認事実検出エンジン
// ・適用範囲: single (優先1) > monthly (優先2) > annual (優先3)
// ・未入力エラー禁止（空欄時は自動で ai_omakase モード）
// ・未確認事実は unverified_facts[] へ分離し、プロフィール自動登録＆事実断定を禁止
// ============================================================================

import crypto from "node:crypto";
import { extractStrategyGenres } from "./blueprint_builder.mjs";
import { keyOwnerRequests } from "./storage_v2.mjs";

export const REQUEST_SCOPES = Object.freeze({
  ANNUAL: "annual",
  MONTHLY: "monthly",
  SINGLE: "single"
});

export const REQUEST_MODES = Object.freeze({
  OWNER_INPUT: "owner_input",
  AI_OMAKASE: "ai_omakase"
});

const SCOPE_PRIORITY = Object.freeze({
  single: 1,
  monthly: 2,
  annual: 3
});

const MONTH_SEASON_HINTS = Object.freeze({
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

function makeRequestId(prefix = "req") {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
}

function norm(s) {
  return String(s || "").toLowerCase().replace(/[\s　・、。！？!?\-ー―「」『』【】()（）]/g, "");
}

/**
 * オーナー希望の自由記述を構造化する (intent / target_items / preferred_genre / timing)
 * ※原文をそのままタイトル転記せず、店舗特性・戦略と掛け合わせた企画方針へ発展させる
 */
export function structureOwnerRequest(rawText = "", { strategy = {}, profile = {}, scope = "annual", targetMonth = null } = {}) {
  const text = String(rawText || "").trim();
  if (!text) {
    return {
      mode: REQUEST_MODES.AI_OMAKASE,
      intent: "店舗の強みと季節性・承認済みSNS戦略に基づく自動価値提案",
      target_items: [],
      preferred_genre: null,
      timing: targetMonth ? { months: [Number(targetMonth)], season_label: MONTH_SEASON_HINTS[targetMonth] || "" } : { months: [], season_label: "" },
      developed_concept: "オーナー希望未入力のため、店舗の確定一次情報と承認済みSNS戦略・季節性・既存企画との差別化を踏まえ、新しい切り口で企画を立案する。"
    };
  }

  // 1. intent（発信意図）の推定
  let intent = "店舗の魅力・価値の認知と来店促進";
  if (/予約|取り置き|宿泊|泊まり|ディナー/.test(text)) intent = "予約・事前申込の促進";
  else if (/新商品|新作|限定|フェア|キャンペーン|イベント|クリスマス|ハロウィン|夏祭り/.test(text)) intent = "季節限定商品・イベントの認知と来店動機創出";
  else if (/地元|地域|近所|子育て|ファミリー|学生|シニア|観光客/.test(text)) intent = "特定ターゲット層へのリーチ拡大と共感獲得";
  else if (/作り方|仕込み|裏側|こだわり|職人|農家|店主/.test(text)) intent = "こだわり・信頼性の訴求によるファン化";
  else if (/アクセス|駐車場|初めて|入りやすい|安心|道順/.test(text)) intent = "初来店前の不安解消による来店ハードル低減";

  // 2. timing（月・季節）の抽出
  const monthsSet = new Set();
  if (Number.isInteger(Number(targetMonth)) && Number(targetMonth) >= 1 && Number(targetMonth) <= 12) {
    monthsSet.add(Number(targetMonth));
  }
  const monthMatches = text.matchAll(/(1[0-2]|[1-9])月/g);
  for (const m of monthMatches) {
    monthsSet.add(Number(m[1]));
  }
  if (/クリスマス|忘年会|年末/.test(text)) monthsSet.add(12);
  if (/正月|初詣|新春/.test(text)) monthsSet.add(1);
  if (/バレンタイン/.test(text)) monthsSet.add(2);
  if (/桜|花見|新生活/.test(text)) monthsSet.add(4);
  if (/GW|ゴールデンウィーク|母の日/.test(text)) monthsSet.add(5);
  if (/梅雨|あじさい|父の日/.test(text)) monthsSet.add(6);
  if (/夏休み|かき氷|避暑/.test(text)) monthsSet.add(7);
  if (/お盆|夏祭り|花火/.test(text)) monthsSet.add(8);
  if (/ハロウィン|紅葉/.test(text)) monthsSet.add(10);

  const months = Array.from(monthsSet).sort((a, b) => a - b);
  const seasonLabel = months.map((m) => MONTH_SEASON_HINTS[m]).filter(Boolean).join(" / ");

  // 3. target_items（言及された商品・イベント・設備・価格・営業時間）の抽出
  const targetItems = [];
  const addItem = (category, value) => {
    const clean = String(value || "").trim();
    if (clean.length < 2) return;
    if (!targetItems.some((x) => x.category === category && norm(x.value) === norm(clean))) {
      targetItems.push({ category, value: clean });
    }
  };

  // カギ括弧・明確な名詞句
  for (const m of text.matchAll(/[「『]([^」』]{2,30})[」』]/g)) {
    addItem("named_item", m[1]);
  }
  // 価格・割引表現
  for (const m of text.matchAll(/(\d{2,6}円(?:〜|～|から|前後|税込|税別)?|半額|\d{1,2}%\s*OFF|\d{1,2}割引き?)/gi)) {
    addItem("price_or_discount", m[1]);
  }
  // 営業時間・時間表現
  for (const m of text.matchAll(/(\d{1,2}時(?:半|\d{1,2}分)?(?:〜|～|から)\d{1,2}時(?:半|\d{1,2}分)?|24時間営業|年中無休)/g)) {
    addItem("business_hours", m[1]);
  }
  // 設備キーワード
  for (const m of text.matchAll(/(天然温泉|露天風呂|大浴場|個室|テラス席|キッズスペース|ドッグラン|無料駐車場\d*台?|駐車場\d+台|貸切風呂|サウナ)/g)) {
    addItem("facility", m[1]);
  }
  // イベント・限定商品キーワード
  for (const m of text.matchAll(/((?:クリスマス|ハロウィン|春|夏|秋|冬|新作|新商品|期間限定|数量限定)[^\s、。！？]{1,16}(?:ケーキ|スイーツ|タルト|パフェ|メニュー|セット|コース|フェア|イベント|セール|プラン|商品)?)/g)) {
    addItem("event_or_product", m[1]);
  }
  // 新商品・新メニューの明示
  for (const m of text.matchAll(/(?:新商品|新メニュー|新作)(?:の)?([^\s、。！？をにがはで]{2,18})/g)) {
    addItem("product", m[1]);
  }

  // 4. preferred_genre（承認済み戦略ジャンルとの照合）
  const genres = extractStrategyGenres(strategy);
  let preferredGenre = null;
  let bestScore = 0;
  const nText = norm(text);
  for (const g of genres) {
    let score = 0;
    const tokens = [g.name, g.angle_guide, g.audience]
      .join(" ")
      .split(/[\s　・、。\/／・]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);
    for (const tk of tokens) {
      if (nText.includes(norm(tk))) score += 2;
    }
    if (/季節|限定|クリスマス|イベント|旬/.test(text) && /季節|イベント|旬/.test(g.name + g.angle_guide)) score += 3;
    if (/アクセス|駐車場|初めて|安心/.test(text) && /アクセス|安心|ガイド|利用/.test(g.name + g.angle_guide)) score += 3;
    if (/商品|メニュー|料理|看板|味/.test(text) && /メニュー|商品|看板|野菜|果物/.test(g.name + g.angle_guide)) score += 2;
    if (score > bestScore) {
      bestScore = score;
      preferredGenre = g.genre_id;
    }
  }

  // 5. 店舗特性と掛け合わせた企画方針への発展（原文丸写し禁止）
  const storeName = profile?.store_name || "貴店";
  const developedConcept = `【${storeName}向け発展方針】オーナー希望（意図: ${intent}）をそのままタイトル転記せず、` +
    `店舗の確定強みとターゲット関心・${seasonLabel || "通年ニーズ"}に結び付け、冒頭3秒フック＋保存したくなる具体価値へ昇華する（適用範囲: ${scope}）。`;

  return {
    mode: REQUEST_MODES.OWNER_INPUT,
    intent,
    target_items: targetItems,
    preferred_genre: preferredGenre,
    timing: { months, season_label: seasonLabel },
    developed_concept: developedConcept
  };
}

/**
 * 未確認事実の検出（店舗の確定済み情報に存在しない商品・価格・設備・イベント・営業時間を抽出）
 * ・店舗プロフィールへ勝手に自動登録しない
 * ・未確認情報を事実として動画企画へ断定出力しない
 */
export function detectUnverifiedFacts(structured, profile = {}, confirmedFactValues = []) {
  const targetItems = Array.isArray(structured?.target_items) ? structured.target_items : [];
  const confirmedCorpus = norm(
    [
      profile?.store_name,
      profile?.address,
      profile?.features,
      profile?.main_products,
      profile?.price_range,
      profile?.target_customers,
      profile?.seasonal_events,
      ...(Array.isArray(confirmedFactValues) ? confirmedFactValues : [])
    ].join(" ")
  );

  const unverifiedFacts = [];
  const verifiedItems = [];

  for (const item of targetItems) {
    const nVal = norm(item.value);
    if (!nVal) continue;
    const isKnown = confirmedCorpus.includes(nVal);
    if (isKnown) {
      verifiedItems.push(item);
    } else {
      const qMap = {
        price_or_discount: `「${item.value}」の正確な税込価格・適用条件・期間をご確認ください。`,
        business_hours: `「${item.value}」が公式の最新営業時間・定休日と一致するかご確認ください。`,
        facility: `「${item.value}」が貴店に実在する確定設備かご確認ください（他店設備との混同防止）。`,
        event_or_product: `「${item.value}」の正式名称・開催/販売期間・提供条件をご確認ください。`,
        product: `「${item.value}」の正式商品名・価格・提供開始時期をご確認ください。`,
        named_item: `「${item.value}」の詳細情報が確定済み事実であるかご確認ください。`
      };
      unverifiedFacts.push({
        fact_id: makeRequestId("fact"),
        category: item.category,
        value: item.value,
        confirmed: false,
        question: qMap[item.category] || `「${item.value}」が確定済みの事実かご確認ください。`
      });
    }
  }

  return {
    requires_fact_confirmation: unverifiedFacts.length > 0,
    unverified_facts: unverifiedFacts,
    verified_items: verifiedItems,
    profile_auto_mutated: false,
    safe_usage_rule: unverifiedFacts.length > 0
      ? "未確認事実は店舗プロフィールへ自動登録せず、動画企画の断定表現にも使用しません。オーナー確認後に利用可能になります。"
      : "未確認事実は検出されませんでした。"
  };
}

/**
 * AIおまかせ用ディレクティブ生成（希望未入力でも動作・既存企画の単なる言い換えを禁止）
 */
export function buildAiOmakaseDirective({ profile = {}, strategy = {}, month = 1, genreId = "", existingPlans = [] } = {}) {
  const existingAngles = (Array.isArray(existingPlans) ? existingPlans : [])
    .map((p) => p.angle_type || p.title)
    .filter(Boolean)
    .slice(0, 12);

  return {
    mode: REQUEST_MODES.AI_OMAKASE,
    month,
    genre_id: genreId || null,
    season_hint: MONTH_SEASON_HINTS[month] || "",
    anti_paraphrase_rule: "既存企画のタイトル言い換え・同テーマ使い回しを厳禁とし、店舗の確定強み・顧客ニーズ・季節性・年間バランスから未開拓の切り口を提案すること。",
    avoid_existing_angles: existingAngles,
    store_context_used: {
      store_name: profile?.store_name || "",
      industry: profile?.plan_industry || "その他",
      has_approved_strategy: Boolean(strategy)
    }
  };
}

/**
 * オーナー希望の保存（owner_requests:${shopId}）
 * ※未入力時はエラーにせず ai_omakase レコードとして安全に扱う
 */
export async function saveOwnerRequest(store, shopId, {
  scope = REQUEST_SCOPES.ANNUAL,
  targetYear,
  targetMonth = null,
  targetPlanId = null,
  rawText = "",
  strategy = {},
  profile = {},
  createdBy = "owner"
} = {}) {
  const validScopes = new Set(Object.values(REQUEST_SCOPES));
  if (!validScopes.has(scope)) {
    return { ok: false, http_status: 400, error_code: "INVALID_REQUEST_SCOPE", message: `不正な適用範囲です: ${scope}` };
  }
  if (scope === REQUEST_SCOPES.MONTHLY && (!Number.isInteger(Number(targetMonth)) || Number(targetMonth) < 1 || Number(targetMonth) > 12)) {
    return { ok: false, http_status: 400, error_code: "TARGET_MONTH_REQUIRED", message: "月間希望には対象月（1〜12）の指定が必要です。" };
  }
  if (scope === REQUEST_SCOPES.SINGLE && !String(targetPlanId || "").trim()) {
    return { ok: false, http_status: 400, error_code: "TARGET_PLAN_ID_REQUIRED", message: "個別企画希望には対象 plan_id の指定が必要です。" };
  }

  const trimmed = String(rawText || "").trim();
  const mode = trimmed ? REQUEST_MODES.OWNER_INPUT : REQUEST_MODES.AI_OMAKASE;
  const structured = structureOwnerRequest(trimmed, { strategy, profile, scope, targetMonth });
  const factCheck = detectUnverifiedFacts(structured, profile);

  const nowIso = new Date().toISOString();
  const entry = {
    request_id: makeRequestId("req"),
    shop_id: shopId,
    scope,
    priority: SCOPE_PRIORITY[scope],
    target_year: Number(targetYear) || new Date().getFullYear(),
    target_month: scope === REQUEST_SCOPES.MONTHLY ? Number(targetMonth) : null,
    target_plan_id: scope === REQUEST_SCOPES.SINGLE ? String(targetPlanId).trim() : null,
    mode,
    raw_text: trimmed,
    structured,
    requires_fact_confirmation: factCheck.requires_fact_confirmation,
    unverified_facts: factCheck.unverified_facts,
    created_by: createdBy,
    created_at: nowIso,
    updated_at: nowIso
  };

  const key = keyOwnerRequests(shopId);
  const existingDoc = (await store.get(key, { type: "json" }).catch(() => null)) || {
    shop_id: shopId,
    requests: []
  };
  existingDoc.requests = [...(Array.isArray(existingDoc.requests) ? existingDoc.requests : []), entry];
  existingDoc.updated_at = nowIso;
  await store.setJSON(key, existingDoc);

  return { ok: true, http_status: 200, request: entry, fact_check: factCheck };
}

export async function listOwnerRequests(store, shopId, { year = null, scope = null } = {}) {
  const doc = await store.get(keyOwnerRequests(shopId), { type: "json" }).catch(() => null);
  let list = Array.isArray(doc?.requests) ? doc.requests : [];
  if (year !== null) list = list.filter((r) => Number(r.target_year) === Number(year));
  if (scope !== null) list = list.filter((r) => r.scope === scope);
  return list;
}

/**
 * オーナーが未確認事実を確認済みにする（確認後にのみ企画で利用可能化）
 */
export async function confirmOwnerRequestFacts(store, shopId, requestId, { confirmedFactIds = [], actorRole = "owner", actorId = "" } = {}) {
  if (actorRole !== "owner" && actorRole !== "admin") {
    return { ok: false, http_status: 403, error_code: "FACT_CONFIRMATION_REQUIRES_HUMAN", message: "未確認事実の確認はオーナーまたは管理者のみ実行できます。" };
  }
  const key = keyOwnerRequests(shopId);
  const doc = await store.get(key, { type: "json" }).catch(() => null);
  if (!doc || !Array.isArray(doc.requests)) {
    return { ok: false, http_status: 404, error_code: "REQUEST_NOT_FOUND", message: "対象の希望が見つかりません。" };
  }
  const idx = doc.requests.findIndex((r) => r.request_id === requestId);
  if (idx < 0) {
    return { ok: false, http_status: 404, error_code: "REQUEST_NOT_FOUND", message: "対象の希望が見つかりません。" };
  }

  const idSet = new Set(confirmedFactIds);
  const nowIso = new Date().toISOString();
  const target = doc.requests[idx];
  target.unverified_facts = (target.unverified_facts || []).map((f) =>
    idSet.size === 0 || idSet.has(f.fact_id)
      ? { ...f, confirmed: true, confirmed_by: `${actorRole}:${actorId}`, confirmed_at: nowIso }
      : f
  );
  target.requires_fact_confirmation = target.unverified_facts.some((f) => !f.confirmed);
  target.updated_at = nowIso;
  doc.updated_at = nowIso;
  await store.setJSON(key, doc);

  return { ok: true, http_status: 200, request: target };
}

/**
 * 優先順位解決: 個別 (single: 1) > 月間 (monthly: 2) > 年間 (annual: 3)
 * 該当スロットに適用される希望を優先順で整列し、階層間の差異があれば通知を返す
 */
export function resolveEffectiveRequestsForSlot(requests = [], { year, month, planId = null } = {}) {
  const matched = [];
  for (const r of Array.isArray(requests) ? requests : []) {
    if (!r || r.mode === REQUEST_MODES.AI_OMAKASE) continue;
    if (year && Number(r.target_year) !== Number(year)) continue;
    if (r.scope === REQUEST_SCOPES.SINGLE && planId && r.target_plan_id === planId) {
      matched.push(r);
    } else if (r.scope === REQUEST_SCOPES.MONTHLY && Number(r.target_month) === Number(month)) {
      matched.push(r);
    } else if (r.scope === REQUEST_SCOPES.ANNUAL) {
      matched.push(r);
    }
  }

  matched.sort((a, b) => (SCOPE_PRIORITY[a.scope] || 9) - (SCOPE_PRIORITY[b.scope] || 9));

  const primary = matched[0] || null;
  const hierarchyConflictNotices = [];
  if (matched.length >= 2) {
    const pGenre = primary?.structured?.preferred_genre;
    for (const lower of matched.slice(1)) {
      const lGenre = lower?.structured?.preferred_genre;
      if (pGenre && lGenre && pGenre !== lGenre) {
        hierarchyConflictNotices.push({
          higher_scope: primary.scope,
          lower_scope: lower.scope,
          higher_genre: pGenre,
          lower_genre: lGenre,
          note: `${primary.scope}希望（優先）と${lower.scope}希望で推奨ジャンルが異なります。より具体的な${primary.scope}希望を優先適用します。`
        });
      }
    }
  }

  return {
    effective_mode: primary ? REQUEST_MODES.OWNER_INPUT : REQUEST_MODES.AI_OMAKASE,
    primary_request: primary,
    ordered_requests: matched,
    hierarchy_conflict_notices: hierarchyConflictNotices
  };
}
