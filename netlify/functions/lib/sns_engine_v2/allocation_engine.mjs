// ============================================================================
// 年間48本・毎月4本 2段階制約最適化 ジャンル配分エンジン (Phase 2)
// ・STEP 0: 制約付き乖離最小丸め (各ジャンル >= 1, 合計 48)
// ・STEP 1: 保護枠・固定希望枠の差し引き＆事前可能性判定 (競合時エラー停止)
// ・STEP 2: 二部グラフ最小費用最大流 (SPFA) による厳密整数解 (年間48・毎月4・上限厳守を100%保証)
// ・STEP 3: 2×2交代サイクルスワップ局所探索 (探索上限・決定論タイブレーク・全体最適非保証明記)
//           ＋ 月内4スロット(第1週〜第4週)順序最適化
// ============================================================================

const ANNUAL_TOTAL = 48;
const MONTHS = 12;
const SLOTS_PER_MONTH = 4;
const DEFAULT_MONTH_GENRE_CAP = 2;
const DEFAULT_MAX_ITER = 200;
const DEFAULT_MAX_EVALS = 5000;

/**
 * 単一ジャンルにおける隣接月2本連続ペア数の数学的理論下限（参考指標）
 * L_min(A_i) = max(0, 2 * max(0, A_i - 12) - 13)
 *  - A_i <= 18: 0
 *  - 19 <= A_i <= 24: 2*A_i - 37  (例: 19->1, 20->3, 22->7, 24->11)
 */
export function computeSingleGenreAdjacent2LowerBound(annualCount) {
  const k2Min = Math.max(0, annualCount - MONTHS);
  return Math.max(0, 2 * k2Min - 13);
}

/**
 * STEP 0: 年間ジャンル本数 A_i の厳密整数化
 * 制約: sum(A_i) = 48, A_i >= 1 (整数)
 * 目的: sum((A_i - r_i)^2) を厳密最小化（凸分離可能関数の貪欲法）
 */
export function computeAnnualGenreQuotas(genres = []) {
  if (!Array.isArray(genres) || genres.length < 1 || genres.length > ANNUAL_TOTAL) {
    return {
      ok: false,
      http_status: 400,
      error_code: "INVALID_GENRE_COUNT",
      message: `ジャンル数は1〜${ANNUAL_TOTAL}個の範囲で指定してください。`
    };
  }

  const seenIds = new Set();
  let ratioSum = 0;
  const normalized = [];

  for (const g of genres) {
    const id = String(g?.genre_id || "").trim();
    const ratio = Number(g?.ratio_percent);
    if (!id || seenIds.has(id)) {
      return {
        ok: false,
        http_status: 400,
        error_code: "INVALID_GENRE_ID",
        message: `重複または空の genre_id が含まれています: "${id}"`
      };
    }
    if (!Number.isFinite(ratio) || ratio <= 0) {
      return {
        ok: false,
        http_status: 400,
        error_code: "INVALID_GENRE_RATIO",
        message: `ジャンル ${id} の割合は正の数値で指定してください。`
      };
    }
    seenIds.add(id);
    ratioSum += ratio;
    normalized.push({
      genre_id: id,
      name: String(g?.name || id).trim(),
      ratio_percent: ratio,
      seasonal_weights: g?.seasonal_weights || {},
      monthly_cap: g?.monthly_cap
    });
  }

  if (Math.abs(ratioSum - 100) > 1.0) {
    return {
      ok: false,
      http_status: 400,
      error_code: "INVALID_GENRE_RATIO_SUM",
      ratio_sum: ratioSum,
      message: `ジャンル割合の合計が ${ratioSum}% です。合計100%（許容誤差±1%）になるよう調整してください。`
    };
  }

  const items = normalized.map((g) => {
    const ideal = ANNUAL_TOTAL * (g.ratio_percent / ratioSum);
    const initial = Math.max(1, Math.floor(ideal));
    return { ...g, ideal, annual_count: initial };
  });

  let sum = items.reduce((acc, x) => acc + x.annual_count, 0);

  // 不足時: r_i - a_i が最大のジャンルへ +1（同点: ratio降順 -> genre_id昇順）
  while (sum < ANNUAL_TOTAL) {
    let bestIdx = -1;
    let bestGain = -Infinity;
    for (let i = 0; i < items.length; i++) {
      const gain = items[i].ideal - items[i].annual_count;
      if (
        gain > bestGain + 1e-12 ||
        (Math.abs(gain - bestGain) <= 1e-12 &&
          bestIdx >= 0 &&
          (items[i].ratio_percent > items[bestIdx].ratio_percent ||
            (items[i].ratio_percent === items[bestIdx].ratio_percent &&
              items[i].genre_id < items[bestIdx].genre_id)))
      ) {
        bestGain = gain;
        bestIdx = i;
      }
    }
    items[bestIdx].annual_count += 1;
    sum += 1;
  }

  // 過剰時: a_i > 1 の中から a_i - r_i が最大のジャンルを -1（同点: ratio昇順 -> genre_id昇順）
  while (sum > ANNUAL_TOTAL) {
    let bestIdx = -1;
    let bestExcess = -Infinity;
    for (let i = 0; i < items.length; i++) {
      if (items[i].annual_count <= 1) continue;
      const excess = items[i].annual_count - items[i].ideal;
      if (
        excess > bestExcess + 1e-12 ||
        (Math.abs(excess - bestExcess) <= 1e-12 &&
          bestIdx >= 0 &&
          (items[i].ratio_percent < items[bestIdx].ratio_percent ||
            (items[i].ratio_percent === items[bestIdx].ratio_percent &&
              items[i].genre_id < items[bestIdx].genre_id)))
      ) {
        bestExcess = excess;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) {
      return {
        ok: false,
        http_status: 400,
        error_code: "QUOTA_ROUNDING_INFEASIBLE",
        message: "年間48本の整数配分を算出できませんでした。"
      };
    }
    items[bestIdx].annual_count -= 1;
    sum -= 1;
  }

  return { ok: true, genres: items };
}

// ----------------------------------------------------------------------------
// 最小費用最大流 (Successive Shortest Path / SPFA)
// ----------------------------------------------------------------------------
function runMinCostMaxFlow(nodeCount, source, sink, edgeList) {
  const graph = Array.from({ length: nodeCount }, () => []);
  const addEdge = (u, v, cap, cost, meta = null) => {
    const fwd = { to: v, rev: graph[v].length, cap, initCap: cap, cost, meta };
    const bwd = { to: u, rev: graph[u].length, cap: 0, initCap: 0, cost: -cost, meta: null };
    graph[u].push(fwd);
    graph[v].push(bwd);
    return fwd;
  };

  const tracked = [];
  for (const e of edgeList) {
    const ref = addEdge(e.u, e.v, e.cap, e.cost, e.meta || null);
    if (e.meta) tracked.push(ref);
  }

  let totalFlow = 0;
  let totalCost = 0;
  const INF = 1e15;

  while (true) {
    const dist = new Array(nodeCount).fill(INF);
    const inQueue = new Array(nodeCount).fill(false);
    const prevNode = new Array(nodeCount).fill(-1);
    const prevEdge = new Array(nodeCount).fill(-1);

    dist[source] = 0;
    const queue = [source];
    inQueue[source] = true;

    for (let head = 0; head < queue.length; head++) {
      const u = queue[head];
      inQueue[u] = false;
      for (let ei = 0; ei < graph[u].length; ei++) {
        const e = graph[u][ei];
        if (e.cap > 0 && dist[u] + e.cost < dist[e.to] - 1e-9) {
          dist[e.to] = dist[u] + e.cost;
          prevNode[e.to] = u;
          prevEdge[e.to] = ei;
          if (!inQueue[e.to]) {
            queue.push(e.to);
            inQueue[e.to] = true;
          }
        }
      }
    }

    if (dist[sink] >= INF / 2) break;

    let addFlow = Infinity;
    for (let v = sink; v !== source; v = prevNode[v]) {
      const e = graph[prevNode[v]][prevEdge[v]];
      if (e.cap < addFlow) addFlow = e.cap;
    }

    for (let v = sink; v !== source; v = prevNode[v]) {
      const u = prevNode[v];
      const e = graph[u][prevEdge[v]];
      e.cap -= addFlow;
      graph[v][e.rev].cap += addFlow;
    }

    totalFlow += addFlow;
    totalCost += addFlow * dist[sink];
  }

  return { totalFlow, totalCost, tracked };
}

function evaluateObjective(X, costMatrix, lambda1 = 1000, lambda2 = 80) {
  const K = X.length;
  let adj2Count = 0;
  let run4Count = 0;
  let baseCost = 0;

  for (let i = 0; i < K; i++) {
    for (let m = 0; m < MONTHS; m++) {
      baseCost += costMatrix[i][m] * X[i][m];
      if (m < MONTHS - 1 && X[i][m] >= 2 && X[i][m + 1] >= 2) {
        adj2Count += 1;
      }
      if (m <= MONTHS - 4 && X[i][m] >= 1 && X[i][m + 1] >= 1 && X[i][m + 2] >= 1 && X[i][m + 3] >= 1) {
        run4Count += 1;
      }
    }
  }
  return {
    objective: lambda1 * adj2Count + lambda2 * run4Count + baseCost,
    adj2Count,
    run4Count,
    baseCost
  };
}

/**
 * 月内4スロット(第1週〜第4週)の順序最適化:
 * ①月内で同一ジャンルが隣接しない ②前月第4週と今月第1週が同一ジャンルにならない
 */
function orderMonthlySlots(X, genres) {
  const K = genres.length;
  const slots = [];
  let prevLastGenre = null;

  for (let m = 0; m < MONTHS; m++) {
    const pool = [];
    for (let i = 0; i < K; i++) {
      for (let c = 0; c < X[i][m]; c++) {
        pool.push(genres[i]);
      }
    }

    // 4要素の全順列（最大24通り）からペナルティ最小を決定論的に選択
    const perms = [];
    const used = new Array(pool.length).fill(false);
    const cur = [];
    const dfs = () => {
      if (cur.length === pool.length) {
        perms.push(cur.slice());
        return;
      }
      for (let idx = 0; idx < pool.length; idx++) {
        if (used[idx]) continue;
        used[idx] = true;
        cur.push(pool[idx]);
        dfs();
        cur.pop();
        used[idx] = false;
      }
    };
    dfs();

    let bestPerm = perms[0] || pool;
    let bestPen = Infinity;
    for (const perm of perms) {
      let pen = 0;
      if (prevLastGenre && perm[0]?.genre_id === prevLastGenre) pen += 10;
      for (let s = 0; s < perm.length - 1; s++) {
        if (perm[s].genre_id === perm[s + 1].genre_id) pen += 100;
      }
      if (pen < bestPen) {
        bestPen = pen;
        bestPerm = perm;
      }
    }

    for (let s = 0; s < SLOTS_PER_MONTH; s++) {
      const g = bestPerm[s];
      slots.push({
        plan_no: m * SLOTS_PER_MONTH + s + 1,
        month: m + 1,
        slot_in_month: s + 1,
        genre_id: g.genre_id,
        genre_name: g.name
      });
    }
    prevLastGenre = bestPerm[SLOTS_PER_MONTH - 1]?.genre_id || null;
  }

  return slots;
}

/**
 * メインエントリ: 年間48本・毎月4本 2段階制約最適化配分を実行する
 * @param {object} params
 * @param {Array<{genre_id:string, name?:string, ratio_percent:number, seasonal_weights?:object, monthly_cap?:number|object}>} params.genres
 * @param {Array<{genre_id:string, month:number, count?:number, reason?:string}>} [params.fixedSlots] - 保護枠・固定希望枠
 * @param {Array<{genre_id:string, month:number, weight?:number}>} [params.ownerPreferences] - オーナー希望重み（ソフト制約）
 * @param {number} [params.defaultMonthlyCap=2]
 * @param {number} [params.maxIter=200]
 * @param {number} [params.maxEvals=5000]
 */
export function allocateAnnual48Plans({
  genres = [],
  fixedSlots = [],
  ownerPreferences = [],
  defaultMonthlyCap = DEFAULT_MONTH_GENRE_CAP,
  maxIter = DEFAULT_MAX_ITER,
  maxEvals = DEFAULT_MAX_EVALS
} = {}) {
  const startNs = process.hrtime.bigint();

  // STEP 0: 年間ジャンル本数の厳密整数化
  const quotaRes = computeAnnualGenreQuotas(genres);
  if (!quotaRes.ok) return quotaRes;

  const G = quotaRes.genres;
  const K = G.length;
  const genreIdxById = new Map(G.map((g, idx) => [g.genre_id, idx]));

  // 固定枠行列 F[i][m] および月別上限行列 U[i][m] の構築
  const F = Array.from({ length: K }, () => new Array(MONTHS).fill(0));
  const U = Array.from({ length: K }, (_, i) =>
    Array.from({ length: MONTHS }, (__, m) => {
      const capCfg = G[i].monthly_cap;
      if (typeof capCfg === "number") return capCfg;
      if (capCfg && typeof capCfg === "object" && Number.isInteger(capCfg[m + 1])) {
        return capCfg[m + 1];
      }
      return defaultMonthlyCap;
    })
  );

  for (const fx of Array.isArray(fixedSlots) ? fixedSlots : []) {
    const gi = genreIdxById.get(String(fx?.genre_id || "").trim());
    const mIdx = Number(fx?.month) - 1;
    const cnt = fx?.count === undefined ? 1 : Number(fx.count);
    if (gi === undefined || !Number.isInteger(mIdx) || mIdx < 0 || mIdx >= MONTHS || !Number.isInteger(cnt) || cnt < 0) {
      return {
        ok: false,
        http_status: 400,
        error_code: "INVALID_FIXED_SLOT",
        detail: fx,
        message: "固定枠（保護企画・希望固定枠）のジャンルまたは月指定が不正です。"
      };
    }
    F[gi][mIdx] += cnt;
  }

  // STEP 1: 保護枠差し引き＆事前可能性判定（競合検出）
  const remA = new Array(K).fill(0);
  const remB = new Array(MONTHS).fill(0);
  const remU = Array.from({ length: K }, () => new Array(MONTHS).fill(0));
  const conflicts = [];

  for (let i = 0; i < K; i++) {
    const fixedSumI = F[i].reduce((a, b) => a + b, 0);
    remA[i] = G[i].annual_count - fixedSumI;
    if (remA[i] < 0) {
      conflicts.push({
        error_code: "FIXED_EXCEEDS_ANNUAL_QUOTA",
        genre_id: G[i].genre_id,
        annual_quota: G[i].annual_count,
        fixed_count: fixedSumI,
        overflow: -remA[i]
      });
    }
  }

  for (let m = 0; m < MONTHS; m++) {
    let fixedSumM = 0;
    for (let i = 0; i < K; i++) fixedSumM += F[i][m];
    remB[m] = SLOTS_PER_MONTH - fixedSumM;
    if (remB[m] < 0) {
      conflicts.push({
        error_code: "FIXED_EXCEEDS_MONTHLY_SLOTS",
        month: m + 1,
        monthly_limit: SLOTS_PER_MONTH,
        fixed_count: fixedSumM,
        overflow: -remB[m]
      });
    }
  }

  for (let i = 0; i < K; i++) {
    let capSumI = 0;
    for (let m = 0; m < MONTHS; m++) {
      remU[i][m] = U[i][m] - F[i][m];
      if (remU[i][m] < 0) {
        conflicts.push({
          error_code: "FIXED_EXCEEDS_MONTHLY_GENRE_CAP",
          genre_id: G[i].genre_id,
          month: m + 1,
          monthly_cap: U[i][m],
          fixed_count: F[i][m]
        });
      }
      capSumI += Math.max(0, remU[i][m]);
    }
    if (remA[i] > capSumI) {
      conflicts.push({
        error_code: "INSUFFICIENT_GENRE_CAPACITY",
        genre_id: G[i].genre_id,
        required_remaining: remA[i],
        max_remaining_capacity: capSumI
      });
    }
  }

  const sumRemA = remA.reduce((a, b) => a + b, 0);
  const sumRemB = remB.reduce((a, b) => a + b, 0);
  if (sumRemA !== sumRemB) {
    conflicts.push({
      error_code: "TOTAL_MISMATCH",
      sum_remaining_annual: sumRemA,
      sum_remaining_monthly: sumRemB
    });
  }

  if (conflicts.length > 0) {
    return {
      ok: false,
      http_status: 422,
      error_code: conflicts[0].error_code,
      conflicts,
      message: "指定された保護枠・オーナー希望・ジャンル割合・月別上限を同時に満たす年間48本配分が成立しません。競合条件を調整してください。"
    };
  }

  // 季節重み・オーナー希望重みコスト行列の構築
  const ownerW = Array.from({ length: K }, () => new Array(MONTHS).fill(0));
  for (const pref of Array.isArray(ownerPreferences) ? ownerPreferences : []) {
    const gi = genreIdxById.get(String(pref?.genre_id || "").trim());
    const mIdx = Number(pref?.month) - 1;
    const w = Number(pref?.weight ?? 1);
    if (gi !== undefined && Number.isInteger(mIdx) && mIdx >= 0 && mIdx < MONTHS && Number.isFinite(w)) {
      ownerW[gi][mIdx] += w;
    }
  }

  const costMatrix = Array.from({ length: K }, (_, i) =>
    Array.from({ length: MONTHS }, (__, m) => {
      const sW = Number(G[i].seasonal_weights?.[m + 1] ?? G[i].seasonal_weights?.[String(m + 1)] ?? 0);
      return -100 * sW - 200 * ownerW[i][m];
    })
  );

  // STEP 2: 二部グラフ最小費用最大流
  const SOURCE = 0;
  const GENRE_OFFSET = 1;
  const MONTH_OFFSET = 1 + K;
  const SINK = 1 + K + MONTHS;
  const edgeList = [];

  for (let i = 0; i < K; i++) {
    if (remA[i] > 0) {
      edgeList.push({ u: SOURCE, v: GENRE_OFFSET + i, cap: remA[i], cost: 0 });
    }
  }
  for (let m = 0; m < MONTHS; m++) {
    if (remB[m] > 0) {
      edgeList.push({ u: MONTH_OFFSET + m, v: SINK, cap: remB[m], cost: 0 });
    }
  }
  for (let i = 0; i < K; i++) {
    for (let m = 0; m < MONTHS; m++) {
      const cap = remU[i][m];
      if (cap <= 0) continue;
      // 1本目（または既に固定1本ありなら2本目扱い）でエッジ分割し、2本目に微小ペナルティ+15
      if (F[i][m] === 0) {
        edgeList.push({ u: GENRE_OFFSET + i, v: MONTH_OFFSET + m, cap: 1, cost: costMatrix[i][m], meta: { i, m } });
        if (cap > 1) {
          edgeList.push({ u: GENRE_OFFSET + i, v: MONTH_OFFSET + m, cap: cap - 1, cost: costMatrix[i][m] + 15, meta: { i, m } });
        }
      } else {
        edgeList.push({ u: GENRE_OFFSET + i, v: MONTH_OFFSET + m, cap, cost: costMatrix[i][m] + 15, meta: { i, m } });
      }
    }
  }

  const flowRes = runMinCostMaxFlow(SINK + 1, SOURCE, SINK, edgeList);
  if (flowRes.totalFlow < sumRemA) {
    return {
      ok: false,
      http_status: 422,
      error_code: "ALLOCATION_INFEASIBLE",
      required_flow: sumRemA,
      achieved_flow: flowRes.totalFlow,
      conflicts: [{ error_code: "ALLOCATION_INFEASIBLE", shortage: sumRemA - flowRes.totalFlow }],
      message: "制約条件を満たす年間48本の整数配分が存在しません（強制生成を中止しました）。"
    };
  }

  // 自由変数解 x'[i][m] と最終解 X[i][m] = F[i][m] + x'[i][m]
  const xFree = Array.from({ length: K }, () => new Array(MONTHS).fill(0));
  for (const e of flowRes.tracked) {
    const used = e.initCap - e.cap;
    if (used > 0) xFree[e.meta.i][e.meta.m] += used;
  }
  const X = Array.from({ length: K }, (_, i) =>
    Array.from({ length: MONTHS }, (__, m) => F[i][m] + xFree[i][m])
  );

  // STEP 3: 2×2交代サイクルスワップ局所探索（探索上限・決定論タイブレーク・全体最適非保証）
  let curEval = evaluateObjective(X, costMatrix);
  let iterations = 0;
  let evaluations = 0;
  let stoppedReason = "local_optimum";

  for (let iter = 0; iter < maxIter; iter++) {
    let bestSwap = null;
    let bestObj = curEval.objective;
    let bestBaseCost = curEval.baseCost;

    outer: for (let i1 = 0; i1 < K; i1++) {
      for (let i2 = 0; i2 < K; i2++) {
        if (i1 === i2) continue;
        for (let m1 = 0; m1 < MONTHS; m1++) {
          if (xFree[i1][m1] <= 0) continue;
          for (let m2 = 0; m2 < MONTHS; m2++) {
            if (m1 === m2) continue;
            if (xFree[i2][m2] <= 0) continue;
            if (xFree[i1][m2] + 1 > remU[i1][m2]) continue;
            if (xFree[i2][m1] + 1 > remU[i2][m1]) continue;

            evaluations += 1;
            if (evaluations > maxEvals) {
              stoppedReason = "max_evals_reached";
              break outer;
            }

            // 仮適用
            X[i1][m1] -= 1; X[i2][m2] -= 1; X[i1][m2] += 1; X[i2][m1] += 1;
            const candEval = evaluateObjective(X, costMatrix);
            // 元に戻す
            X[i1][m1] += 1; X[i2][m2] += 1; X[i1][m2] -= 1; X[i2][m1] -= 1;

            const isStrictlyBetter = candEval.objective < bestObj - 1e-9;
            const isTieBetterBase =
              Math.abs(candEval.objective - bestObj) <= 1e-9 &&
              bestSwap !== null &&
              candEval.baseCost < bestBaseCost - 1e-9;

            if (isStrictlyBetter || isTieBetterBase) {
              bestObj = candEval.objective;
              bestBaseCost = candEval.baseCost;
              bestSwap = { i1, m1, i2, m2, eval: candEval };
            }
          }
        }
      }
    }

    if (!bestSwap) {
      if (stoppedReason !== "max_evals_reached") stoppedReason = "local_optimum";
      break;
    }

    const { i1, m1, i2, m2 } = bestSwap;
    xFree[i1][m1] -= 1; xFree[i2][m2] -= 1; xFree[i1][m2] += 1; xFree[i2][m1] += 1;
    X[i1][m1] -= 1; X[i2][m2] -= 1; X[i1][m2] += 1; X[i2][m1] += 1;
    curEval = bestSwap.eval;
    iterations += 1;

    if (iterations >= maxIter) {
      stoppedReason = "max_iter_reached";
    }
  }

  // 検算 & 理論下限比較 & 警告収集
  const genreSummaries = [];
  const allocationWarnings = [];
  for (let i = 0; i < K; i++) {
    const rowSum = X[i].reduce((a, b) => a + b, 0);
    let adj2 = 0;
    for (let m = 0; m < MONTHS - 1; m++) {
      if (X[i][m] >= 2 && X[i][m + 1] >= 2) adj2 += 1;
    }
    const lowerBound = computeSingleGenreAdjacent2LowerBound(G[i].annual_count);
    genreSummaries.push({
      genre_id: G[i].genre_id,
      name: G[i].name,
      ratio_percent: G[i].ratio_percent,
      annual_quota: G[i].annual_count,
      allocated_total: rowSum,
      monthly_counts: X[i].slice(),
      fixed_counts: F[i].slice(),
      adjacent_2_count: adj2,
      single_genre_theoretical_lower_bound: lowerBound
    });
    if (adj2 > lowerBound) {
      allocationWarnings.push({
        code: "ADJACENT_MONTH_2_REMAINING",
        genre_id: G[i].genre_id,
        adjacent_2_count: adj2,
        theoretical_lower_bound: lowerBound,
        note: "保護枠・他ジャンル制約または局所探索の制約により隣接月2本連続が残存しています。"
      });
    }
  }

  const monthlyTotals = Array.from({ length: MONTHS }, (_, m) => {
    let s = 0;
    for (let i = 0; i < K; i++) s += X[i][m];
    return s;
  });

  const slots = orderMonthlySlots(X, G);
  const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;

  return {
    ok: true,
    http_status: 200,
    annual_total: slots.length,
    monthly_totals: monthlyTotals,
    all_months_four: monthlyTotals.every((c) => c === SLOTS_PER_MONTH),
    all_genres_match_quota: genreSummaries.every((g) => g.allocated_total === g.annual_quota),
    genres: genreSummaries,
    matrix: X,
    slots,
    allocation_warnings: allocationWarnings,
    optimization_meta: {
      algorithm: "two_stage_mcmf_and_2x2_local_search",
      global_optimality_guaranteed: false,
      strict_feasibility_guaranteed: true,
      iterations,
      evaluations,
      stopped_reason: stoppedReason,
      total_adjacent_2_count: curEval.adj2Count,
      elapsed_ms: Number(elapsedMs.toFixed(3))
    }
  };
}
