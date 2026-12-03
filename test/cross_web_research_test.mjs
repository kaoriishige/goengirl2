import assert from "node:assert/strict";
import {
  TARGET_MEDIA_SOURCES,
  INDUSTRY_FIELD_SPECS,
  buildCrossSearchQueries,
  deduplicateSyndicatedFindings,
  mapResearchToIndustryFields,
  runCrossWebResearch
} from "../netlify/functions/lib/sns_strategy/cross_web_research.mjs";

function createMemStore() {
  const map = new Map();
  return {
    async setJSON(k, v) { map.set(k, JSON.parse(JSON.stringify(v))); },
    async get(k) { return map.has(k) ? JSON.parse(JSON.stringify(map.get(k))) : null; },
    async list({ prefix = "" } = {}) {
      return { blobs: [...map.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) };
    }
  };
}

async function runTests() {
  // 1. 14種類の調査対象媒体と全7業種スキーマの確認
  assert.equal(TARGET_MEDIA_SOURCES.length, 14);
  const allIndustries = ["飲食店", "小売店", "宿泊施設", "観光施設", "農産物直売所", "神社仏閣", "その他"];
  for (const ind of allIndustries) {
    assert.ok(Array.isArray(INDUSTRY_FIELD_SPECS[ind]) && INDUSTRY_FIELD_SPECS[ind].length >= 4, `${ind} specs missing`);
    const q = buildCrossSearchQueries({ store_name: "テスト店", plan_industry: ind, address: "栃木県那須塩原市島方534-3" });
    assert.equal(q.industry, ind);
    assert.ok(q.queries.length >= 10, `${ind} queries too few`);
    assert.ok(q.queries.some((s) => s.includes("口コミ")));
    assert.ok(q.queries.some((s) => s.includes("生産者")));
    assert.ok(q.queries.some((s) => s.includes("那須塩原市")));
  }

  // 2. 同一情報の転載重複排除 ＆ E分類（AI仮説）の事実混入防止テスト
  const deduped = deduplicateSyndicatedFindings([
    {
      content: "おやさい市場のんのん屋は2025年11月13日に那須塩原市島方で開店し、地元野菜・米・稲見商店の卵・駄菓子を販売している。",
      source_name: "号外NET 那須塩原",
      source_url: "https://nasushiobara-ohtawara.goguynet.jp/2025/12/09/nonnonya/",
      source_category: "C",
      fact_type: "fact",
      confidence: "high"
    },
    {
      // 同一内容の転載まとめサイト → 独立証拠として重複カウントしないこと！
      content: "おやさい市場のんのん屋は2025年11月13日に那須塩原市島方で開店し、地元野菜・米・稲見商店の卵・駄菓子を販売している。",
      source_name: "転載ニュースまとめ",
      source_url: "https://repost.example.jp/nonnonya",
      source_category: "C",
      fact_type: "fact",
      confidence: "medium"
    },
    {
      // E分類なのに誤って fact_type: "fact" が来ても強制的に hypothesis ＆ low に矯正すること！
      content: "放課後の小学生の立ち寄りが多い可能性がある",
      source_name: "AI分析",
      source_category: "E",
      fact_type: "fact",
      confidence: "high"
    }
  ]);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].syndicated_sources.length, 1);
  assert.equal(deduped[1].source_category, "E");
  assert.equal(deduped[1].fact_type, "hypothesis");
  assert.equal(deduped[1].confidence, "low");

  // 3. 業種別自動反映マッピング（飲食店・宿泊施設・直売所）
  const hotelMapped = mapResearchToIndustryFields("宿泊施設", {
    features: "那須塩原駅近くのビジネスホテル",
    industry_specific_fields: {
      room_and_facility: "全室Wi-Fi完備・清潔なシングル＆ツイン",
      access_and_parking: "那須塩原駅からアクセス良好・無料駐車場あり"
    }
  }, deduped);
  assert.equal(hotelMapped.industry, "宿泊施設");
  assert.equal(hotelMapped.hypotheses_excluded_from_autofill, true);
  assert.equal(hotelMapped.industry_specific_fields.room_and_facility.value, "全室Wi-Fi完備・清潔なシングル＆ツイン");

  // 4. 公式HP・Googleマップが空でも終了せず14媒体横断調査＋検索記録保存すること
  const memStore = createMemStore();
  const res = await runCrossWebResearch({
    apiKey: "test",
    store: memStore,
    shopId: "C007",
    year: 2026,
    profile: {
      store_name: "のんのん屋",
      plan_industry: "農産物直売所",
      address: "栃木県那須塩原市島方534-3",
      official_url: "",
      google_maps_url: "",
      sns_url: ""
    },
    callOpenAi: async () => ({
      parsed: {
        findings: [
          {
            content: "那須塩原市島方534-3に2025年11月13日開店。地元野菜・地元農家の米・稲見商店の卵・駄菓子を扱う。",
            source_name: "号外NET",
            source_url: "https://nasushiobara-ohtawara.goguynet.jp/2025/12/09/nonnonya/",
            source_category: "C",
            source_type: "地域ニュース",
            confidence: "high",
            fact_type: "fact"
          },
          {
            content: "地元住民から新鮮な野菜と駄菓子が一緒に買えて楽しいと好評",
            source_name: "地域口コミ",
            source_url: "https://review.example.jp/nonnonya",
            source_category: "D",
            source_type: "口コミサイト",
            confidence: "medium",
            fact_type: "review"
          },
          {
            content: "週末の親子連れ来店が伸びる可能性",
            source_name: "AI推測",
            source_category: "E",
            source_type: "AI仮説",
            confidence: "low",
            fact_type: "hypothesis"
          }
        ],
        autofill: {
          features: "那須塩原市島方の農産物直売所",
          main_products: "地元野菜、地元農家の米、稲見商店の卵、駄菓子",
          industry_specific_fields: {
            local_produce_and_crops: "朝採れ地元野菜・旬の果物",
            partner_farmers_and_suppliers: "地元農家・稲見商店の卵",
            specialty_and_snacks: "懐かしい駄菓子コーナー",
            community_connection: "大原間小学校近く・地域の子どもたちが立ち寄る"
          }
        }
      },
      citations: []
    })
  });

  assert.equal(res.searched_media_targets.length, 14);
  assert.ok(res.executed_search_queries.length >= 10);
  assert.equal(res.evidence_summary.independent_facts_count, 1);
  assert.equal(res.evidence_summary.reviews_count, 1);
  assert.equal(res.evidence_summary.hypotheses_count, 1);
  assert.equal(res.autofill.industry_specific_fields.partner_farmers_and_suppliers.value, "地元農家・稲見商店の卵");
  assert.ok(res.missing_or_unavailable.some((m) => /公式ホームページ/.test(m.item)));

  console.log("PASS: cross_web_research_test.mjs (all 4 test suites passed)");
}

runTests().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
