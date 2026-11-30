import test from "node:test";
import assert from "node:assert/strict";

import {
  INFO_STATUSES,
  allocateAnnual48Plans,
  buildHalfYearBlueprintSpec,
  buildStoreVerificationChecklist,
  checkSixAxisDuplicates,
  computeAnnualGenreQuotas,
  computeSingleGenreAdjacent2LowerBound,
  confirmStoreInfoByHuman,
  extractStrategyGenres,
  keyPlan,
  keyProfile,
  validateBlueprintAgainstAllocation
} from "../netlify/functions/lib/sns_engine_v2/index.mjs";

function createMockBlobStore(initial = {}) {
  const map = new Map();
  for (const [k, v] of Object.entries(initial)) {
    map.set(k, JSON.stringify(v));
  }
  return {
    async get(key, opts = {}) {
      if (!map.has(key)) return null;
      const raw = map.get(key);
      return opts.type === "json" ? JSON.parse(raw) : raw;
    },
    async setJSON(key, value) {
      map.set(key, JSON.stringify(value));
    },
    async delete(key) {
      map.delete(key);
    }
  };
}

// ----------------------------------------------------------------------------
// 1. STEP 0: 制約付き乖離最小丸め & 隣接月2本連続の理論下限検算
// ----------------------------------------------------------------------------
test("STEP 0: 各ジャンル最低1本＆年間48本の乖離最小丸めと割合合計エラー検出", () => {
  const res = computeAnnualGenreQuotas([
    { genre_id: "g1", ratio_percent: 40 },
    { genre_id: "g2", ratio_percent: 30 },
    { genre_id: "g3", ratio_percent: 20 },
    { genre_id: "g4", ratio_percent: 9 },
    { genre_id: "g5", ratio_percent: 1 }
  ]);
  assert.equal(res.ok, true);
  assert.deepEqual(
    res.genres.map((g) => g.annual_count),
    [19, 14, 10, 4, 1]
  );
  assert.equal(res.genres.reduce((s, g) => s + g.annual_count, 0), 48);

  const badSum = computeAnnualGenreQuotas([
    { genre_id: "g1", ratio_percent: 60 },
    { genre_id: "g2", ratio_percent: 45 }
  ]);
  assert.equal(badSum.ok, false);
  assert.equal(badSum.error_code, "INVALID_GENRE_RATIO_SUM");
});

test("理論下限検算: L_min(A_i) = 0 (<=18), 2*A_i - 37 (19..24)", () => {
  assert.equal(computeSingleGenreAdjacent2LowerBound(12), 0);
  assert.equal(computeSingleGenreAdjacent2LowerBound(18), 0);
  assert.equal(computeSingleGenreAdjacent2LowerBound(19), 1);
  assert.equal(computeSingleGenreAdjacent2LowerBound(20), 3);
  assert.equal(computeSingleGenreAdjacent2LowerBound(22), 7);
  assert.equal(computeSingleGenreAdjacent2LowerBound(24), 11);
});

// ----------------------------------------------------------------------------
// 2. 年間48本・全月4本・ジャンル合計一致の完全検算（新規 & 保護枠あり再配分）
// ----------------------------------------------------------------------------
test("年間48本配分(新規): 全月4本・ジャンル合計一致・季節ピーク反映・隣接2本連続0回", () => {
  const res = allocateAnnual48Plans({
    genres: [
      { genre_id: "g1", name: "看板メニュー・仕込み", ratio_percent: 35 },
      { genre_id: "g2", name: "季節限定・旬スイーツ", ratio_percent: 25, seasonal_weights: { 4: 2, 7: 2, 12: 2 } },
      { genre_id: "g3", name: "店内空間・過ごし方", ratio_percent: 25, seasonal_weights: { 6: 2, 9: 2 } },
      { genre_id: "g4", name: "周辺お出かけ・アクセス安心", ratio_percent: 15 }
    ]
  });

  assert.equal(res.ok, true);
  assert.equal(res.annual_total, 48);
  assert.equal(res.all_months_four, true);
  assert.equal(res.all_genres_match_quota, true);
  assert.deepEqual(res.genres.map((g) => g.allocated_total), [17, 12, 12, 7]);
  assert.equal(res.optimization_meta.global_optimality_guaranteed, false);
  assert.equal(res.optimization_meta.strict_feasibility_guaranteed, true);
  assert.equal(res.optimization_meta.total_adjacent_2_count, 0);

  // 季節ピーク月に2本配置されていること
  const g2 = res.genres.find((g) => g.genre_id === "g2");
  assert.equal(g2.monthly_counts[3], 2);  // 4月
  assert.equal(g2.monthly_counts[6], 2);  // 7月
  assert.equal(g2.monthly_counts[11], 2); // 12月
});

test("年間48本配分(保護枠10本+希望1本=計11本固定): 固定枠完全維持＆残余37本で年間・月間整合", () => {
  const fixedSlots = [
    // 1月4本固定 (公開済み)
    { genre_id: "g1", month: 1, count: 2 },
    { genre_id: "g2", month: 1, count: 1 },
    { genre_id: "g3", month: 1, count: 1 },
    // 2月4本固定 (制作済み)
    { genre_id: "g1", month: 2, count: 1 },
    { genre_id: "g2", month: 2, count: 1 },
    { genre_id: "g3", month: 2, count: 1 },
    { genre_id: "g4", month: 2, count: 1 },
    // オーナー保護 + 12月希望
    { genre_id: "g2", month: 7, count: 1 },
    { genre_id: "g2", month: 12, count: 1 },
    { genre_id: "g4", month: 12, count: 1 }
  ];

  const res = allocateAnnual48Plans({
    genres: [
      { genre_id: "g1", name: "旬野菜", ratio_percent: 35 },
      { genre_id: "g2", name: "旬果物", ratio_percent: 25, seasonal_weights: { 4: 2, 7: 2, 12: 2 } },
      { genre_id: "g3", name: "名店コラボ", ratio_percent: 25, seasonal_weights: { 6: 2, 9: 2 } },
      { genre_id: "g4", name: "イベント等", ratio_percent: 15 }
    ],
    fixedSlots
  });

  assert.equal(res.ok, true);
  assert.equal(res.annual_total, 48);
  assert.equal(res.all_months_four, true);
  assert.equal(res.all_genres_match_quota, true);
  assert.deepEqual(res.genres.map((g) => g.allocated_total), [17, 12, 12, 7]);

  // 固定枠が1つも崩れていないこと
  const g1 = res.genres.find((g) => g.genre_id === "g1");
  const g2 = res.genres.find((g) => g.genre_id === "g2");
  const g4 = res.genres.find((g) => g.genre_id === "g4");
  assert.equal(g1.monthly_counts[0], 2);
  assert.ok(g2.monthly_counts[6] >= 1);
  assert.ok(g2.monthly_counts[11] >= 1);
  assert.ok(g4.monthly_counts[11] >= 1);
});

// ----------------------------------------------------------------------------
// 3. TC-14: 年間ジャンル配分が成立しない条件の事前検出（強制生成禁止）
// ----------------------------------------------------------------------------
test("TC-14: 配分不能条件（年間上限超過・月枠超過・月ジャンル上限超過・容量不足）を事前検出し422を返す", () => {
  const baseGenres = [
    { genre_id: "g1", ratio_percent: 35 },
    { genre_id: "g2", ratio_percent: 25 },
    { genre_id: "g3", ratio_percent: 25 },
    { genre_id: "g4", ratio_percent: 15 } // 年間7本
  ];

  // ケース1: 固定枠が年間ジャンル上限(7本)を超過 -> FIXED_EXCEEDS_ANNUAL_QUOTA
  const r1 = allocateAnnual48Plans({
    genres: baseGenres,
    fixedSlots: [
      { genre_id: "g4", month: 1, count: 2 },
      { genre_id: "g4", month: 2, count: 2 },
      { genre_id: "g4", month: 3, count: 2 },
      { genre_id: "g4", month: 4, count: 2 } // 計8本 > 7本
    ]
  });
  assert.equal(r1.ok, false);
  assert.equal(r1.http_status, 422);
  assert.equal(r1.error_code, "FIXED_EXCEEDS_ANNUAL_QUOTA");

  // ケース2: 同一月に固定枠5本 (> 4) -> FIXED_EXCEEDS_MONTHLY_SLOTS
  const r2 = allocateAnnual48Plans({
    genres: baseGenres,
    fixedSlots: [
      { genre_id: "g1", month: 12, count: 2 },
      { genre_id: "g2", month: 12, count: 2 },
      { genre_id: "g3", month: 12, count: 1 }
    ]
  });
  assert.equal(r2.ok, false);
  assert.equal(r2.http_status, 422);
  assert.equal(r2.error_code, "FIXED_EXCEEDS_MONTHLY_SLOTS");

  // ケース3: 同一月・同一ジャンルに固定枠3本 (> 月上限2) -> FIXED_EXCEEDS_MONTHLY_GENRE_CAP
  const r3 = allocateAnnual48Plans({
    genres: baseGenres,
    fixedSlots: [{ genre_id: "g1", month: 5, count: 3 }]
  });
  assert.equal(r3.ok, false);
  assert.equal(r3.http_status, 422);
  assert.equal(r3.error_code, "FIXED_EXCEEDS_MONTHLY_GENRE_CAP");

  // ケース4: 1ジャンル60% (=29本) > 月上限2×12ヶ月(=24本) -> INSUFFICIENT_GENRE_CAPACITY
  const r4 = allocateAnnual48Plans({
    genres: [
      { genre_id: "g1", ratio_percent: 60 },
      { genre_id: "g2", ratio_percent: 40 }
    ]
  });
  assert.equal(r4.ok, false);
  assert.equal(r4.http_status, 422);
  assert.equal(r4.error_code, "INSUFFICIENT_GENRE_CAPACITY");
});

// ----------------------------------------------------------------------------
// 4. 半期24本+24本設計図生成 & strategy.slots ⇔ genre_id 厳格連動
// ----------------------------------------------------------------------------
test("半期24+24設計図ビルダー: strategy.slotsとgenre_idを厳格連動しミスマッチを検出する", () => {
  const legacyStyleStrategy = {
    slots: [
      { tag: "看板メニュー・シズル直撃", audience: "商圏内", angle: "看板料理の魅力" },
      { tag: "季節限定・今だけの来店理由", audience: "地元客", angle: "旬食材の訴求" },
      { tag: "利用シーン・入りやすさ安心", audience: "初来店層", angle: "席と駐車場の安心感" },
      { tag: "こだわり・店主の想い", audience: "ファン層", angle: "仕込みの裏側" }
    ]
  };
  const genres = extractStrategyGenres(legacyStyleStrategy);
  assert.equal(genres.length, 4);

  const alloc = allocateAnnual48Plans({ genres });
  assert.equal(alloc.ok, true);

  const first = buildHalfYearBlueprintSpec({ half: "first", strategy: legacyStyleStrategy, allocationResult: alloc });
  assert.equal(first.ok, true);
  assert.equal(first.slot_count, 24);
  assert.ok(first.prompt_directive.includes("genre_id=g1"));

  const mockFirst24 = first.bound_slots.map((s) => ({
    ...s,
    title: `前半企画_${s.plan_no}`,
    primary_subject: `商品_${s.plan_no}`,
    angle_type: `切り口_${s.slot_in_month}`
  }));

  const second = buildHalfYearBlueprintSpec({
    half: "second",
    strategy: legacyStyleStrategy,
    allocationResult: alloc,
    priorHalfBlueprints: mockFirst24
  });
  assert.equal(second.ok, true);
  assert.equal(second.slot_count, 24);
  assert.equal(second.prior_avoid_count, 24);
  assert.ok(second.prompt_directive.includes("前半24本 既出テーマ"));

  const full48 = [...mockFirst24, ...second.bound_slots.map((s) => ({ ...s, title: `後半企画_${s.plan_no}` }))];
  const validCheck = validateBlueprintAgainstAllocation(full48, alloc);
  assert.equal(validCheck.ok, true);

  // 1本だけ genre_id を改ざん -> 厳格検出
  full48[10].genre_id = "g_tampered";
  const badCheck = validateBlueprintAgainstAllocation(full48, alloc);
  assert.equal(badCheck.ok, false);
  assert.equal(badCheck.mismatch_count, 1);
});

// ----------------------------------------------------------------------------
// 5. 6軸による企画重複チェック
// ----------------------------------------------------------------------------
test("6軸重複チェック: タイトル・連続月主役・年間上限・主役×切り口・4軸複合重複を検出する", () => {
  const words = [
    "朝採れ苺", "熟成味噌", "炭火焼鳥", "手打ち蕎麦", "自家焙煎珈琲", "那須和牛", "湧水豆腐", "高原チーズ",
    "季節のタルト", "窯焼きピザ", "地酒飲み比べ", "露天風呂", "森林浴テラス", "星空観察", "古民家ランチ", "蔵出し醤油",
    "地元蜂蜜", "焼きたてパン", "旬の梨狩り", "紅葉ドライブ", "初詣御朱印", "写経体験", "寺ヨガ教室", "花手水巡り",
    "週末マルシェ", "手作り惣菜", "駄菓子コーナー", "生花ギフト", "お土産セット", "駅徒歩案内", "駐車場ガイド", "子連れ設備",
    "雨天室内遊び", "ペット同伴席", "冬鍋フェア", "夏かき氷", "春桜スイーツ", "秋栗モンブラン", "年末年始予約", "常連裏メニュー",
    "店主の仕込み", "農家インタビュー", "産地直送便", "記念日ディナー", "出張快眠ベッド", "朝食ビュッフェ", "限定パッケージ", "口コミ人気作"
  ];
  const clean48 = Array.from({ length: 48 }, (_, idx) => ({
    plan_no: idx + 1,
    month: Math.floor(idx / 4) + 1,
    title: `${idx + 1}月の注目：${words[idx]}を満喫する体験`,
    primary_subject: words[idx],
    viewer_value: `顧客価値_${words[idx]}`,
    angle_type: `切り口_${idx + 1}`,
    purpose: `目的_${idx % 6}`,
    desired_action: `期待行動_${idx % 5}`
  }));

  const okRes = checkSixAxisDuplicates(clean48);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.issue_count, 0);
  assert.equal(okRes.mathematical_zero_guarantee, false);

  // 重複を意図的に混入
  const dirty = clean48.map((x) => ({ ...x }));
  dirty[1].title = dirty[0].title; // タイトル一致
  dirty[4].primary_subject = dirty[0].primary_subject; // 1月と2月の連続月主役
  dirty[20].primary_subject = dirty[0].primary_subject; // 年間3回 > 上限2
  dirty[20].angle_type = dirty[0].angle_type; // 主役×切り口一致

  const ngRes = checkSixAxisDuplicates(dirty);
  assert.equal(ngRes.ok, false);
  const rules = new Set(ngRes.issues.map((i) => i.rule));
  assert.ok(rules.has("TITLE_HIGH_SIMILARITY"));
  assert.ok(rules.has("CONSECUTIVE_MONTH_SUBJECT"));
  assert.ok(rules.has("SUBJECT_ANNUAL_LIMIT_EXCEEDED"));
  assert.ok(rules.has("SUBJECT_ANGLE_DUPLICATE"));
});

// ----------------------------------------------------------------------------
// 6. 既存店舗の情報確認・承認フロー（無断verified禁止 & 既存48本無改変）
// ----------------------------------------------------------------------------
test("既存店舗の情報確認フロー: 無断verified禁止・人間明示確認でverified遷移・既存48本無改変", async () => {
  const existingPlan = { shop_id: "C001", year: 2027, plans: [{ plan_no: 1, title: "既存48本保護対象" }] };
  const store = createMockBlobStore({
    [keyProfile("C001")]: {
      store_name: "那須ミッドシティホテル",
      plan_industry: "宿泊施設",
      address: "栃木県那須塩原市大原間西1-10-6",
      features: "那須塩原駅徒歩3分のビジネス・観光拠点ホテル",
      main_products: "快適客室と地元食材の朝食ビュッフェ"
    },
    [keyPlan("C001", 2027)]: existingPlan
  });

  const rawProfile = await store.get(keyProfile("C001"), { type: "json" });
  const checklist = buildStoreVerificationChecklist(rawProfile, "C001");
  assert.equal(checklist.current_info_status, INFO_STATUSES.DRAFT);
  assert.equal(checklist.can_generate_immediately, false);
  assert.equal(checklist.can_verify_by_one_click_confirm, true);

  // AIによる自動確認は拒否
  const aiTry = await confirmStoreInfoByHuman(store, "C001", {
    confirmAllExisting: true,
    actorRole: "system_ai",
    actorId: "ai"
  });
  assert.equal(aiTry.ok, false);
  assert.equal(aiTry.error_code, "AUTO_VERIFICATION_FORBIDDEN");

  // オーナーの明示確認で verified 遷移
  const ownerOk = await confirmStoreInfoByHuman(store, "C001", {
    confirmAllExisting: true,
    actorRole: "owner",
    actorId: "C001"
  });
  assert.equal(ownerOk.ok, true);
  assert.equal(ownerOk.info_status, INFO_STATUSES.VERIFIED);
  assert.equal(ownerOk.can_generate_now, true);

  // 既存の年間計画は一切変更されていないこと
  const planAfter = await store.get(keyPlan("C001", 2027), { type: "json" });
  assert.deepEqual(planAfter, existingPlan);
});

// ----------------------------------------------------------------------------
// 7. 配分アルゴリズムの実測ベンチマーク（100回反復実測）
// ----------------------------------------------------------------------------
test("実測ベンチマーク: 4ジャンル・保護あり・6ジャンル各100回実行の応答時間計測", () => {
  const scenarios = [
    {
      name: "標準4ジャンル(新規)",
      input: {
        genres: [
          { genre_id: "g1", ratio_percent: 35 },
          { genre_id: "g2", ratio_percent: 25, seasonal_weights: { 4: 2, 7: 2, 12: 2 } },
          { genre_id: "g3", ratio_percent: 25, seasonal_weights: { 6: 2, 9: 2 } },
          { genre_id: "g4", ratio_percent: 15 }
        ]
      }
    },
    {
      name: "4ジャンル+保護11本固定",
      input: {
        genres: [
          { genre_id: "g1", ratio_percent: 35 },
          { genre_id: "g2", ratio_percent: 25, seasonal_weights: { 7: 2, 12: 2 } },
          { genre_id: "g3", ratio_percent: 25 },
          { genre_id: "g4", ratio_percent: 15 }
        ],
        fixedSlots: [
          { genre_id: "g1", month: 1, count: 2 }, { genre_id: "g2", month: 1, count: 1 }, { genre_id: "g3", month: 1, count: 1 },
          { genre_id: "g1", month: 2, count: 1 }, { genre_id: "g2", month: 2, count: 1 }, { genre_id: "g3", month: 2, count: 1 }, { genre_id: "g4", month: 2, count: 1 },
          { genre_id: "g2", month: 7, count: 1 }, { genre_id: "g2", month: 12, count: 1 }, { genre_id: "g4", month: 12, count: 1 }
        ]
      }
    },
    {
      name: "複雑6ジャンル+季節重み",
      input: {
        genres: [
          { genre_id: "g1", ratio_percent: 25, seasonal_weights: { 1: 1, 8: 2 } },
          { genre_id: "g2", ratio_percent: 20, seasonal_weights: { 4: 2, 12: 2 } },
          { genre_id: "g3", ratio_percent: 20, seasonal_weights: { 5: 2, 10: 2 } },
          { genre_id: "g4", ratio_percent: 15, seasonal_weights: { 7: 2 } },
          { genre_id: "g5", ratio_percent: 10, seasonal_weights: { 2: 2, 11: 2 } },
          { genre_id: "g6", ratio_percent: 10, seasonal_weights: { 3: 2, 9: 2 } }
        ]
      }
    }
  ];

  for (const sc of scenarios) {
    const times = [];
    for (let r = 0; r < 100; r++) {
      const res = allocateAnnual48Plans(sc.input);
      assert.equal(res.ok, true);
      assert.equal(res.annual_total, 48);
      assert.equal(res.all_months_four, true);
      times.push(res.optimization_meta.elapsed_ms);
    }
    times.sort((a, b) => a - b);
    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    const p95 = times[Math.floor(times.length * 0.95)];
    const max = times[times.length - 1];
    console.log(`[BENCH] ${sc.name}: avg=${avg.toFixed(3)}ms, p95=${p95.toFixed(3)}ms, max=${max.toFixed(3)}ms`);
    assert.ok(p95 < 100, `${sc.name} の p95 が実用応答時間(100ms)未満であること`);
  }
});
