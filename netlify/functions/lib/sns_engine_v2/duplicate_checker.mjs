// ============================================================================
// 年間48本 多軸重複チェック（6軸検証） (Phase 2)
// ・検証6軸: title / primary_subject / viewer_value / angle_type / purpose / desired_action
// ・AI意味類似判定は確率的であり数学的な重複ゼロを100%保証しない旨を明記
// ============================================================================

const DEFAULT_TITLE_SIMILARITY_THRESHOLD = 0.65;
const DEFAULT_SUBJECT_ANNUAL_LIMIT = 2;
const DEFAULT_CORE_SUBJECT_ANNUAL_LIMIT = 3;

function normalizeText(raw) {
  return String(raw || "")
    .toLowerCase()
    .replace(/[\s　・、。！？!?\-ー―「」『』【】()（）\/／]/g, "")
    .trim();
}

function charBigrams(str) {
  const s = normalizeText(str);
  const set = new Set();
  if (s.length <= 1) {
    if (s) set.add(s);
    return set;
  }
  for (let i = 0; i < s.length - 1; i++) {
    set.add(s.slice(i, i + 2));
  }
  return set;
}

export function computeBigramJaccard(a, b) {
  const sa = charBigrams(a);
  const sb = charBigrams(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const bg of sa) {
    if (sb.has(bg)) inter += 1;
  }
  const union = sa.size + sb.size - inter;
  return union === 0 ? 0 : inter / union;
}

/**
 * 6軸による決定論的重複・マンネリ検証を実行する。
 * @param {Array<object>} plans - 最大48本の企画配列
 * @param {object} [options]
 * @param {number} [options.titleSimilarityThreshold=0.65]
 * @param {number} [options.subjectAnnualLimit=2]
 * @param {Array<string>} [options.coreSubjects=[]] - 店舗主力商品（切り口変更で最大3回まで許容）
 */
export function checkSixAxisDuplicates(plans = [], options = {}) {
  const threshold = Number(options.titleSimilarityThreshold ?? DEFAULT_TITLE_SIMILARITY_THRESHOLD);
  const defaultLimit = Number(options.subjectAnnualLimit ?? DEFAULT_SUBJECT_ANNUAL_LIMIT);
  const coreSet = new Set((options.coreSubjects || []).map(normalizeText).filter(Boolean));

  const issues = [];
  const flaggedPlanNos = new Set();
  const substantiveFlaggedPlanNos = new Set();
  const overusedSubjects = new Set();
  const planByNo = new Map();

  const subjectOccurrences = new Map(); // normSubject -> [{ plan_no, month, angle_type }]
  const subjectAngleMap = new Map(); // normSubject::normAngle -> [plan_no]
  const fourAxisMap = new Map(); // viewer_value::angle_type::purpose::desired_action -> [plan_no]
  const monthAngleMap = new Map(); // month::normAngle -> [plan_no]
  const purposeMap = new Map(); // normPurpose -> [{ plan_no, raw }]

  for (let i = 0; i < plans.length; i++) {
    const p = plans[i] || {};
    const pNo = Number(p.plan_no) || i + 1;
    planByNo.set(pNo, p);
    const month = Number(p.month) || Math.ceil(pNo / 4);

    // 1. タイトル類似度チェック (全ペア)
    for (let j = i + 1; j < plans.length; j++) {
      const q = plans[j] || {};
      const qNo = Number(q.plan_no) || j + 1;
      const sim = computeBigramJaccard(p.title, q.title);
      if (sim >= threshold) {
        issues.push({
          rule: "TITLE_HIGH_SIMILARITY",
          severity: "high",
          plan_nos: [pNo, qNo],
          similarity: Number(sim.toFixed(3)),
          titles: [p.title || "", q.title || ""],
          message: `企画 #${pNo} と #${qNo} のタイトル類似度が高すぎます (${(sim * 100).toFixed(1)}%)。`
        });
        flaggedPlanNos.add(qNo);
      }
    }

    // 2. 主役商品・体験・設備 (primary_subject) の追跡
    const normSubj = normalizeText(p.primary_subject);
    const normAngle = normalizeText(p.angle_type);
    if (normSubj) {
      if (!subjectOccurrences.has(normSubj)) subjectOccurrences.set(normSubj, []);
      subjectOccurrences.get(normSubj).push({ plan_no: pNo, month, raw: p.primary_subject });

      if (normAngle) {
        const key = `${normSubj}::${normAngle}`;
        if (!subjectAngleMap.has(key)) subjectAngleMap.set(key, []);
        subjectAngleMap.get(key).push(pNo);
      }
    }

    // 3. 顧客価値 × 切り口 × 目的 × 期待行動 の4軸複合重複
    const nVal = normalizeText(p.viewer_value);
    const nPurp = normalizeText(p.purpose);
    const nAct = normalizeText(p.desired_action);
    if (nVal && normAngle && nPurp && nAct) {
      const key4 = `${nVal}::${normAngle}::${nPurp}::${nAct}`;
      if (!fourAxisMap.has(key4)) fourAxisMap.set(key4, []);
      fourAxisMap.get(key4).push(pNo);
    }

    // 4. 同月4本内の切り口重複追跡
    if (normAngle) {
      const mKey = `${month}::${normAngle}`;
      if (!monthAngleMap.has(mKey)) monthAngleMap.set(mKey, { month, raw: p.angle_type, plan_nos: [] });
      monthAngleMap.get(mKey).plan_nos.push(pNo);
    }

    // 5. 年間48本の目的偏り追跡
    if (nPurp) {
      if (!purposeMap.has(nPurp)) purposeMap.set(nPurp, { raw: p.purpose, plan_nos: [] });
      purposeMap.get(nPurp).plan_nos.push(pNo);
    }
  }

  // 主役商品: 連続月登場＆年間上限超過チェック
  for (const [normSubj, occs] of subjectOccurrences.entries()) {
    const sorted = occs.slice().sort((a, b) => a.month - b.month || a.plan_no - b.plan_no);
    for (let k = 1; k < sorted.length; k++) {
      if (sorted[k].month - sorted[k - 1].month <= 1) {
        issues.push({
          rule: "CONSECUTIVE_MONTH_SUBJECT",
          severity: "high",
          subject: sorted[k].raw,
          plan_nos: [sorted[k - 1].plan_no, sorted[k].plan_no],
          months: [sorted[k - 1].month, sorted[k].month],
          message: `主役テーマ「${sorted[k].raw}」が連続月（${sorted[k - 1].month}月・${sorted[k].month}月）で再登場しています。`
        });
        flaggedPlanNos.add(sorted[k].plan_no);
      }
    }

    const limit = coreSet.has(normSubj) ? DEFAULT_CORE_SUBJECT_ANNUAL_LIMIT : defaultLimit;
    if (sorted.length >= limit) {
      overusedSubjects.add(sorted[0].raw);
    }
    if (sorted.length > limit) {
      // 視聴者から見た実質重複 vs 別価値（非重複）を判定：
      // 登場回数が3回かつ連続月なし＆切り口・目的・視聴者価値が全ペアで明確に異なる場合は「別価値（非重複）」と分類
      let hasConsecutive = false;
      let hasSimilarValue = false;
      for (let a = 0; a < sorted.length; a++) {
        for (let b = a + 1; b < sorted.length; b++) {
          if (Math.abs(sorted[b].month - sorted[a].month) <= 1) hasConsecutive = true;
          const pa = planByNo.get(sorted[a].plan_no) || {};
          const pb = planByNo.get(sorted[b].plan_no) || {};
          const angleSim = computeBigramJaccard(pa.angle_type, pb.angle_type);
          const purposeSim = computeBigramJaccard(pa.purpose, pb.purpose);
          const valueSim = computeBigramJaccard(pa.viewer_value, pb.viewer_value);
          if (angleSim >= 0.45 || purposeSim >= 0.5 || valueSim >= 0.5) {
            hasSimilarValue = true;
          }
        }
      }
      const isDistinctValue = sorted.length === 3 && !hasConsecutive && !hasSimilarValue;

      issues.push({
        rule: "SUBJECT_ANNUAL_LIMIT_EXCEEDED",
        severity: isDistinctValue ? "low" : "medium",
        is_substantive_duplicate: !isDistinctValue,
        classification: isDistinctValue ? "distinct_value_non_duplicate" : "substantive_duplicate",
        subject: sorted[0].raw,
        count: sorted.length,
        limit,
        plan_nos: sorted.map((x) => x.plan_no),
        message: isDistinctValue
          ? `主役テーマ「${sorted[0].raw}」は年間${sorted.length}回登場しますが、季節・切り口・目的・視聴者価値が異なる別価値企画です。`
          : `主役テーマ「${sorted[0].raw}」の年間登場回数(${sorted.length}回)が上限(${limit}回)を超えています。`
      });
      for (const extra of sorted.slice(limit)) {
        flaggedPlanNos.add(extra.plan_no);
        if (!isDistinctValue) substantiveFlaggedPlanNos.add(extra.plan_no);
      }
    }
  }

  // 主役 × 切り口 の完全一致チェック
  for (const [key, planNos] of subjectAngleMap.entries()) {
    if (planNos.length > 1) {
      issues.push({
        rule: "SUBJECT_ANGLE_DUPLICATE",
        severity: "high",
        key,
        plan_nos: planNos,
        message: `同一の主役×切り口の組み合わせが複数企画（#${planNos.join(", #")}）で重複しています。`
      });
      for (const extra of planNos.slice(1)) flaggedPlanNos.add(extra);
    }
  }

  // 4軸複合重複チェック
  for (const [key4, planNos] of fourAxisMap.entries()) {
    if (planNos.length > 1) {
      issues.push({
        rule: "MULTI_AXIS_COLLISION",
        severity: "medium",
        plan_nos: planNos,
        message: `顧客価値・切り口・目的・期待行動の4軸すべてが同一の企画（#${planNos.join(", #")}）があります。`
      });
      for (const extra of planNos.slice(1)) flaggedPlanNos.add(extra);
    }
  }

  // 同月内の切り口重複チェック
  for (const [, info] of monthAngleMap.entries()) {
    if (info.plan_nos.length > 1) {
      issues.push({
        rule: "SAME_MONTH_ANGLE_DUPLICATE",
        severity: "high",
        month: info.month,
        angle_type: info.raw,
        plan_nos: info.plan_nos,
        message: `${info.month}月内で同じ切り口「${info.raw}」が重複しています（#${info.plan_nos.join(", #")}）。`
      });
      for (const extra of info.plan_nos.slice(1)) flaggedPlanNos.add(extra);
    }
  }

  // 年間目的の過剰集中チェック（同一目的が全体の1/3=16本超）
  const purposeLimit = Number(options.purposeAnnualLimit ?? 16);
  if (plans.length >= 24) {
    for (const [, info] of purposeMap.entries()) {
      if (info.plan_nos.length > purposeLimit) {
        issues.push({
          rule: "PURPOSE_CONCENTRATION",
          severity: "medium",
          purpose: info.raw,
          count: info.plan_nos.length,
          limit: purposeLimit,
          plan_nos: info.plan_nos,
          message: `企画目的「${info.raw}」が年間${info.plan_nos.length}本に集中しています（上限目安${purposeLimit}本）。`
        });
        for (const extra of info.plan_nos.slice(purposeLimit)) flaggedPlanNos.add(extra);
      }
    }
  }

  // その他ルール（タイトル高類似・連続月・主役×切り口・4軸・同月切り口・目的集中）は実質重複としてマーク
  for (const iss of issues) {
    if (iss.is_substantive_duplicate === undefined) {
      iss.is_substantive_duplicate = true;
      iss.classification = "substantive_duplicate";
    }
    if (iss.is_substantive_duplicate) {
      const nos = iss.plan_nos || [];
      if (iss.rule === "TITLE_HIGH_SIMILARITY" || iss.rule === "CONSECUTIVE_MONTH_SUBJECT") {
        if (nos[1]) substantiveFlaggedPlanNos.add(nos[1]);
      } else if (iss.rule !== "SUBJECT_ANNUAL_LIMIT_EXCEEDED") {
        for (const extra of nos.slice(1)) substantiveFlaggedPlanNos.add(extra);
      }
    }
  }

  const substantiveIssues = issues.filter((i) => i.is_substantive_duplicate);
  const distinctValueIssues = issues.filter((i) => !i.is_substantive_duplicate);

  return {
    ok: issues.length === 0,
    substantive_ok: substantiveIssues.length === 0,
    checked_count: plans.length,
    axes_checked: ["title", "primary_subject", "viewer_value", "angle_type", "purpose", "desired_action"],
    mathematical_zero_guarantee: false,
    guarantee_note: "本検証は6軸の決定論的ルール判定により重複リスクを極小化します。言い換えを含む意味的重複ゼロを数学的に100%保証するものではなく、検出スロットは再生成または人間レビューへ誘導します。",
    issue_count: issues.length,
    substantive_issue_count: substantiveIssues.length,
    non_duplicate_distinct_value_count: distinctValueIssues.length,
    flagged_plan_nos: Array.from(flaggedPlanNos).sort((a, b) => a - b),
    substantive_flagged_plan_nos: Array.from(substantiveFlaggedPlanNos).sort((a, b) => a - b),
    overused_subjects: Array.from(overusedSubjects),
    issues
  };
}
