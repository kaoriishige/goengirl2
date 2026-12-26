import { getStore, getDeployStore } from "@netlify/blobs";
import { handleV2Phase1Action } from "./lib/sns_engine_v2/index.mjs";
import { recordAiUsageSafe, loadAiUsageSummary } from "./lib/ai-usage-tracker.mjs";
import { buildCrossSearchQueries, TARGET_MEDIA_SOURCES } from "./lib/sns_strategy/cross_web_research.mjs";
import { normalizeGrowthStrategy } from "./lib/sns_strategy/plan_connector.mjs";
import {
  sanitizeBecauseMatrix,
  generateBecauseMatrixWithOpenAi,
  buildBecauseMatrixPromptBlock
} from "./lib/because_matrix.mjs";
import {
  isRetailIndustry,
  sanitizeRetailProducts,
  sanitizeRetailAngles,
  buildRetailBlueprintPrompt,
  buildRetailSinglePlanPrompt
} from "./lib/industry_engines/retail_engine.mjs";

const ADMIN_EMAIL = "goengirl.ipc@gmail.com";
const ADMIN_COOKIE = "__Secure-goen_admin";

const SEEDED_TOKENS = {
  "tok_shop_c001_da63x9dmvfxzljd": {
    shopId: "C001",
    shopName: "那須ミッドシティホテル",
    address: "栃木県那須塩原市大原間西1-10-6",
    plan_industry: "宿泊施設",
    plan_industry_other: "",
    character: "狩野みるく"
  },
  "tok_shop_c007_u03df9xmwiz8dc1": {
    shopId: "C007",
    shopName: "のんのん屋",
    address: "栃木県那須塩原市島方534-3",
    plan_industry: "農産物直売所",
    plan_industry_other: "",
    character: "ご縁ガール"
  },
  "tok_shop_c007_cxv7w3gmwzzxibk": {
    shopId: "C007",
    shopName: "のんのん屋",
    address: "栃木県那須塩原市島方534-3",
    plan_industry: "農産物直売所",
    plan_industry_other: "",
    character: "ご縁ガール"
  }
};

// ハイブリッドモデル構成（品質×速度×料金の最適バランス：GPT-6世代 約15円/店舗・年間48本）
const MODEL_RESEARCH = "gpt-6.1-terra";   // 3軸Web調査
const MODEL_STRATEGY = "gpt-6.1-terra";   // オーダーメイドSNS戦略設計＆年間48種類企画設計図（頭脳）
const MODEL_GENERATE = "gpt-6-luna";      // 48本詳細展開＆個別修正（高速・低コスト）

const ALLOWED_INDUSTRIES = [
  "飲食店",
  "小売店",
  "宿泊施設",
  "観光施設",
  "農産物直売所",
  "神社仏閣",
  "その他"
];

const MONTH_SEASONS = {
  1: "新春・新年のスタート・冬の地域観光や年末年始明け",
  2: "バレンタイン・真冬のお出かけ・節分・早春",
  3: "卒業・送別・春休み・春の先取り",
  4: "桜・新生活・歓迎会・春のお出かけ",
  5: "ゴールデンウィーク・新緑・母の日・初夏のドライブ",
  6: "初夏の新緑・あじさい・父の日・爽やかな高原ドライブ",
  7: "夏休み開始・避暑・夏のレジャー・七夕",
  8: "お盆・夏祭り・花火・家族旅行・夏の思い出",
  9: "初秋・敬老の日・シルバーウィーク・秋の先取り",
  10: "紅葉シーズン開始・秋の味覚・ハロウィン・行楽",
  11: "晩秋・紅葉クライマックス・冬の準備・忘年会シーズン前",
  12: "クリスマス・忘年会・冬ギフト・年末年始"
};

// ============================================================================
// 「AIにも選ばれ、人にも選ばれる」業種別SNS投稿戦略エンジン
// ============================================================================
const INDUSTRY_SNS_STRATEGIES = {
  "宿泊施設": {
    headline: "「1〜2ヶ月前に保存・比較する遠方旅行者／出張客」と「今日すぐ行く地元客（朝食・ランチ・宴会）」の2層を完全分離する宿泊特化SNS戦略",
    audience_structure: "宿泊施設は【①遠方旅行者・出張客（予約検討層＝数週間〜2ヶ月前に保存して比較）】と【②地元住民（泊まらなくても使える朝食・ランチ・レストラン・宴会＝今すぐ行く層）】でSNSの役割がまったく異なります。両者を混ぜず、毎月4本で戦略的に配分します。",
    ai_selection_rules: "①冒頭3秒で「誰のどんな旅/悩みか」を明示し離脱を防ぐ ②保存率を上げる具体データ（最寄り駅/ICからの分数・駐車場・ベッド/設備・価格目安・周辺観光との回り方）を字幕とキャプションに構造化 ③『地域名×駅名×ホテル×朝食/観光』の固有名詞を一貫させSNS推薦AIとAI検索(GEO)の両方に推薦させる。",
    human_selection_rules: "予約前の不安（部屋の広さ・清潔感・アクセス・駐車場・食事のリアル）を映像で先回り解消し、『ここなら失敗しない』という安心感と『泊まらなくても行ってみたい』という地元発見を作る。",
    slots: [
      { tag: "遠方旅行者・保存＆予約検討", audience: "旅行検討層（1〜2ヶ月前）", angle: "客室・ベッド・館内設備・アクセス・駐車場など『予約前の不安を解消し保存される』宿の決定打" },
      { tag: "1〜2ヶ月先の季節・周辺観光 先取り", audience: "旅行計画中の遠方客", angle: "1〜2ヶ月先の季節イベント・周辺観光地と組み合わせた『この宿を拠点にするモデル旅（保存必至）』" },
      { tag: "地元利用・すぐ行く来店", audience: "商圏内の地元住民", angle: "泊まらなくても利用できる朝食・ランチ・レストラン・宴会・会議室など『地元の人が今日行きたくなる驚き』" },
      { tag: "出張ビジネス・信頼＆口コミ獲得", audience: "ビジネス客・リピーター", angle: "駅近・睡眠の質・Wi-Fi/作業環境・スタッフの気配り・高評価ポイントで『リピート指名』を生む信頼訴求" }
    ]
  },
  "飲食店": {
    headline: "「今週末・今日すぐ行きたくなる」商圏内リーチ×保存率最大化の飲食店SNS戦略",
    audience_structure: "飲食店は【①商圏内の今すぐ来店層（ランチ・週末ディナー）】と【②観光・お出かけ時のランチ/グルメ検索層】が中心。シズル感で指を止め、価格・駐車場・席の安心感で来店を決断させます。",
    ai_selection_rules: "①冒頭3秒で最も食欲をそそる看板料理のアップ・湯気・断面を見せ視聴維持率を最大化 ②『地域名×ジャンル×看板メニュー名×価格帯×駐車場』を字幕・キャプションに明記しAI検索(GEO)と地図検索に拾わせる ③保存される『おすすめ注文・裏ワザ・ランチ情報』を入れる。",
    human_selection_rules: "初めてでも入りやすい雰囲気（外観・店内・席・駐車場・価格）を先に見せて心理的ハードルを下げ、『ここ行ってみたい』と家族や友人にシェアしたくなる理由を作る。",
    slots: [
      { tag: "看板メニュー・シズル直撃", audience: "商圏内・グルメ検索層", angle: "冒頭3秒で食欲を直撃する看板料理・名物メニューの圧倒的魅力と価格の安心感" },
      { tag: "季節限定・今だけの来店理由", audience: "地元リピーター・新規層", angle: "その月の旬食材・季節限定メニュー・フェアで『今月行かないと損』と思わせる来店動機" },
      { tag: "利用シーン・入りやすさ安心", audience: "ファミリー・初来店層", angle: "駐車場・席の雰囲気・ランチセット・テイクアウトなど『誰とどう使えるか』の不安解消" },
      { tag: "こだわり・店主の想い＆常連推し", audience: "ファン化・口コミ層", angle: "仕込みの裏側・地元食材へのこだわり・常連客に愛される隠れ名物で信頼とファンを作る" }
    ]
  },
  "小売店": {
    headline: "「手土産・ギフト・自分へのご褒美」の想起と保存を狙う小売店SNS戦略",
    audience_structure: "小売店は【①用途別ギフト・手土産を探す層】と【②地元リピーター・観光客のお土産層】に分かれます。『何を買えば間違いないか』の答えを先に出す投稿が保存されます。",
    ai_selection_rules: "①冒頭3秒で『〇〇の手土産に迷ったらこれ』など用途を明言して保存率を高める ②商品名・価格・日持ち・ギフト包装の有無を明記しAI検索(GEO)で『地域名＋お土産/ギフト』に選ばれる構造にする。",
    human_selection_rules: "失敗したくない贈り物選びの不安を解消し、実物のサイズ感・包装・店主の目利きを伝えて来店理由を作る。",
    slots: [
      { tag: "鉄板ギフト・手土産保存枠", audience: "贈り物・お土産検討層", angle: "『迷ったらこれ』と保存される定番売れ筋商品と価格・包装の分かりやすさ" },
      { tag: "季節の歳時記・先取り提案", audience: "季節イベント準備層", angle: "その月のギフト需要（母の日・お中元・季節限定等）に合わせた1ヶ月先取り提案" },
      { tag: "店主の目利き・品質の裏側", audience: "こだわり派・ファン層", angle: "素材・製法・選び方のコツなど専門店ならではの信頼とストーリー" },
      { tag: "シーン別・自分ご褒美＆来店案内", audience: "地元客・観光客", angle: "予算別おすすめ・店内の見どころ・アクセス/駐車場など気軽に立ち寄れる導線" }
    ]
  },
  "観光施設": {
    headline: "「休日のお出かけ先リストに保存される」先取り＆不安解消の観光施設SNS戦略",
    audience_structure: "観光施設は【①休日・連休のお出かけ先を2週間〜1ヶ月前に探すファミリー/カップル】が主戦場。楽しさだけでなく『所要時間・料金・雨天OK・駐車場』の不安解消が保存と来場を決めます。",
    ai_selection_rules: "①冒頭3秒で非日常の絶景や体験のピークを見せ完視聴率を上げる ②『地域名×子連れ/デート/雨の日×体験』などの検索語と料金・アクセス・所要時間を構造化しAI検索(GEO)に推薦される設計にする。",
    human_selection_rules: "『行って後悔しないか・子どもが楽しめるか・混まないか』の不安を先回りして解消し、家族やパートナーにシェアしたくなるモデルコースを見せる。",
    slots: [
      { tag: "代表体験・絶景フック枠", audience: "お出かけ先検索層", angle: "冒頭3秒で心を掴む一番の映えスポット・人気体験とワクワク感" },
      { tag: "1ヶ月先の季節イベント先取り", audience: "連休・季節旅行計画層", angle: "花・紅葉・夏休み・イルミなど『次の休日の予定』として保存される先取り情報" },
      { tag: "不安解消・モデルコース保存枠", audience: "ファミリー・初来場層", angle: "所要時間・料金・駐車場・子連れ/ペット/雨天対応をまとめた実用保存ガイド" },
      { tag: "併設グルメ・お土産＆裏楽しみ方", audience: "満足度重視・リピーター", angle: "施設内カフェ・名物グルメ・限定お土産・スタッフおすすめの穴場時間帯" }
    ]
  },
  "農産物直売所": {
    headline: "「今だけの旬と鮮度＋簡単おいしい食べ方」で週末の買い出しを習慣化する直売所SNS戦略",
    audience_structure: "直売所は【①週末の買い出しをする地元主婦・ファミリー】と【②ドライブで立ち寄る観光客】の2層。旬の速報と『保存したくなる食べ方レシピ』が最強の武器になります。",
    ai_selection_rules: "①冒頭3秒で採れたての鮮やかな旬食材を見せ、保存率の高い『おいしい見分け方・簡単食べ方』をセットにする ②『地域名×旬の野菜/果物×直売所』でAI検索(GEO)に強い情報設計にする。",
    human_selection_rules: "スーパーとの違い（朝採れ鮮度・生産者の顔・価格の魅力）をリアルに伝え、『今週末の朝に行こう』という行動を起こす。",
    slots: [
      { tag: "今月の主役・朝採れ旬速報", audience: "地元買い出し・旬好き層", angle: "その月に最も美味しい旬の野菜・果物の鮮度と魅力・おすすめ時間帯" },
      { tag: "保存必至・おいしい食べ方＆見分け方", audience: "料理をする主婦・ファミリー", angle: "農家さん直伝の『簡単レシピ・鮮度の見分け方』で保存と来店を同時に狙う" },
      { tag: "生産者の顔・産地のこだわり", audience: "安心安全志向・ファン層", angle: "地元農家の想いや畑の風景で『ここで買いたい』という信頼と応援心理を生む" },
      { tag: "ドライブ立ち寄り・加工品＆グルメ", audience: "観光客・週末ドライブ層", angle: "手作り惣菜・地元米・ジェラート・お土産など立ち寄りたくなる楽しさ" }
    ]
  },
  "神社仏閣": {
    headline: "「季節の参拝・御朱印・心整う体験」で保存と共感を生む神社仏閣SNS戦略",
    audience_structure: "神社仏閣は【①御朱印巡り・パワースポット好きの広域参拝者】と【②年中行事・祈願で訪れる地域住民】の2層。品格を保ちつつ、季節の境内と行事の事前案内で参拝動機を作ります。",
    ai_selection_rules: "①冒頭3秒で境内の静謐な美しさや限定御朱印を見せ視聴維持率を高める ②ご利益・御朱印の受付時間・駐車場・アクセス・年中行事を正確に記載しAI検索(GEO)に推薦される設計にする。",
    human_selection_rules: "参拝マナーや初めてでも安心な案内を優しく伝え、心が整う体験・季節の節目に訪れたくなる理由を届ける。",
    slots: [
      { tag: "季節の境内・心整う風景枠", audience: "広域参拝者・写真好き層", angle: "その月ならではの境内の自然・花手水・建築美で静かに心を動かす" },
      { tag: "御朱印・授与品（お守り）案内", audience: "御朱印巡り・縁結び希望層", angle: "月替わり御朱印やお守りの意味・受付案内など保存される実用情報" },
      { tag: "ご由緒・ご利益・参拝マナー解説", audience: "初参拝者・歴史好き層", angle: "分かりやすい由緒・ご利益・参拝の作法で『一度行ってみたい』安心感を作る" },
      { tag: "年中行事・祭事の事前案内", audience: "地域住民・ご家族層", angle: "季節の祭事・祈祷（初詣・七五三・厄除け等）の事前案内と駐車場/アクセス" }
    ]
  },
  "その他": {
    headline: "「AIにも人にも選ばれる」地域密着×保存率最大化のSNS投稿戦略",
    audience_structure: "商圏内の見込み客と広域からの検索層の両方に対し、『何のプロで・誰のどんな悩みを解決できる店か』を明確に伝え、保存と来店・問い合わせにつなげます。",
    ai_selection_rules: "①冒頭3秒の強いフックで視聴維持率を上げる ②『地域名×業種×強み×価格/アクセス』を構造化してSNS推薦AIとAI検索(GEO)に認知させる ③保存される実用情報を必ず入れる。",
    human_selection_rules: "初めての利用に対する不安（料金・雰囲気・利用の流れ）を映像で解消し、信頼感と行動のしやすさを作る。",
    slots: [
      { tag: "強み・代表サービス直撃枠", audience: "新規見込み客", angle: "他店との違いが一瞬で伝わる看板商品・代表サービスの圧倒的価値" },
      { tag: "季節・タイミング別提案枠", audience: "今まさに探している層", angle: "その月の季節ニーズや地域イベントに合わせた『今利用すべき理由』" },
      { tag: "不安解消・利用ガイド保存枠", audience: "初利用検討層", angle: "料金目安・利用の流れ・アクセス・よくある疑問を解消する保存用ガイド" },
      { tag: "こだわり・人柄＆信頼獲得枠", audience: "比較検討・リピーター層", angle: "スタッフの想い・実績・お客様の声で『ここに任せたい』と選ばれる信頼訴求" }
    ]
  }
};

function getIndustrySnsStrategy(planIndustry, planIndustryOther = "") {
  const base = INDUSTRY_SNS_STRATEGIES[planIndustry] || INDUSTRY_SNS_STRATEGIES["その他"];
  const label = planIndustry === "その他" && planIndustryOther
    ? `その他（${planIndustryOther}）`
    : (planIndustry || "その他");
  return { industry_label: label, ...base };
}

function isProductionEnv(request = null) {
  const host = (() => {
    try { return new URL(request?.url || "").hostname; } catch (_) { return ""; }
  })();
  const isPreview = process.env.CONTEXT === "deploy-preview" || process.env.CONTEXT === "branch-deploy";
  const isProdHost = host === "goengirl.com" || host === "www.goengirl.com" || process.env.CONTEXT === "production";
  return isProdHost || !isPreview;
}

function getTokenStore(request = null) {
  return isProductionEnv(request)
    ? getStore({ name: "goen-partner-tokens-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-partner-tokens-preview-v1", consistency: "strong" });
}

function getAnnualPlanStore(request = null) {
  return isProductionEnv(request)
    ? getStore({ name: "goen-partner-annual-plans-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-partner-annual-plans-preview-v1", consistency: "strong" });
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function parseCookies(header) {
  return Object.fromEntries(
    String(header || "")
      .split(";")
      .map((part) => {
        const i = part.indexOf("=");
        return i < 0 ? ["", ""] : [part.slice(0, i).trim(), part.slice(i + 1).trim()];
      })
      .filter(([k]) => k)
  );
}

function isValidAdminJwt(token) {
  if (!token) return false;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const payloadJson = Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    const claims = JSON.parse(payloadJson);
    return (
      claims.email_verified === true &&
      typeof claims.email === "string" &&
      claims.email.toLowerCase() === ADMIN_EMAIL &&
      typeof claims.exp === "number" &&
      claims.exp > Math.floor(Date.now() / 1000)
    );
  } catch (_) {
    return false;
  }
}

function hasValidAdminAuth(request) {
  const jar = parseCookies(request.headers.get("cookie"));
  if (isValidAdminJwt(jar[ADMIN_COOKIE])) return true;
  const authHeader = String(request.headers.get("authorization") || "");
  if (/^Bearer\s+/i.test(authHeader)) {
    return isValidAdminJwt(authHeader.replace(/^Bearer\s+/i, "").trim());
  }
  return false;
}

function mapCategoryToPlanIndustry(rawCat) {
  const s = String(rawCat || "").trim();
  if (!s) return "";
  if (ALLOWED_INDUSTRIES.includes(s)) return s;
  if (/直売|農産|道の駅/.test(s)) return "農産物直売所";
  if (/ホテル|旅館|宿泊|宿|ペンション/.test(s)) return "宿泊施設";
  if (/寺社|神社|仏閣|宗教/.test(s)) return "神社仏閣";
  if (/観光|牧場|体験|レジャー|公園/.test(s)) return "観光施設";
  if (/飲食|レストラン|カフェ|食堂|居酒屋|ラーメン|そば|うどん/.test(s)) return "飲食店";
  if (/小売|物販|ショップ|土産|販売/.test(s)) return "小売店";
  return "その他";
}

async function lookupStoreOverrideMeta(shopId, request = null) {
  try {
    const wpStore = isProductionEnv(request)
      ? getStore({ name: "goen-store-wallpapers-v1", consistency: "strong" })
      : getDeployStore({ name: "goen-store-wallpapers-preview-v1", consistency: "strong" });
    const raw = await wpStore.get("overrides/stores.json", { type: "text" }).catch(() => null);
    if (!raw) return null;
    const ov = JSON.parse(raw);
    return ov?.[shopId] || null;
  } catch (_) {
    return null;
  }
}

async function resolveAdminShopContext(request, rawShopId) {
  if (!hasValidAdminAuth(request)) return null;
  const cleanShopId = String(rawShopId || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  if (!cleanShopId) return null;
  const seededMatch = Object.values(SEEDED_TOKENS).find((s) => s.shopId === cleanShopId) || null;
  const ov = await lookupStoreOverrideMeta(cleanShopId);
  const ovIndustry = mapCategoryToPlanIndustry(ov?.category);
  try {
    const shopRef = await getTokenStore().get(`shop:${cleanShopId}`, { type: "json" }).catch(() => null);
    if (shopRef?.token) {
      const rec = await getTokenStore().get(`token:${shopRef.token}`, { type: "json" }).catch(() => null);
      if (rec?.shopId) {
        const info = rec.shop?.info || {};
        return {
          shopId: String(rec.shopId),
          shopName: String(info.name || ov?.name || rec.shopId),
          address: String(info.address || ov?.address || seededMatch?.address || ""),
          plan_industry: String(info.plan_industry || seededMatch?.plan_industry || ovIndustry || ""),
          plan_industry_other: String(info.plan_industry_other || seededMatch?.plan_industry_other || ""),
          character: String(info.character || ov?.characterName || seededMatch?.character || "ご縁ガール")
        };
      }
    }
  } catch (_) {}
  if (seededMatch) return seededMatch;
  return {
    shopId: cleanShopId,
    shopName: String(ov?.name || cleanShopId),
    address: String(ov?.address || ""),
    plan_industry: ovIndustry || "",
    plan_industry_other: "",
    character: String(ov?.characterName || "ご縁ガール")
  };
}

async function resolvePartnerToken(token) {
  const clean = String(token || "").trim();
  if (!clean || !/^tok_(?:shop|spot)_[a-z0-9_]{6,120}$/.test(clean)) return null;
  const isFreeSpot = clean.startsWith("tok_spot_");
  const seeded = SEEDED_TOKENS[clean] || null;
  try {
    const record = await getTokenStore().get(`token:${clean}`, { type: "json" });
    if (record && record.shopId) {
      const info = record.shop?.info || {};
      const ov = !info.plan_industry ? await lookupStoreOverrideMeta(record.shopId) : null;
      const ovIndustry = mapCategoryToPlanIndustry(ov?.category);
      return {
        shopId: String(record.shopId),
        tier: record.tier || info.tier || (isFreeSpot ? "free_referral" : "paid_install"),
        shopName: String(info.name || ov?.name || record.shopId),
        address: String(info.address || ov?.address || seeded?.address || ""),
        officialUrl: String(info.officialUrl || "").trim(),
        googleMapUrl: String(info.googleMapUrl || "").trim(),
        snsUrl: String(info.snsUrl || "").trim(),
        plan_industry: String(info.plan_industry || seeded?.plan_industry || ovIndustry || ""),
        plan_industry_other: String(info.plan_industry_other || seeded?.plan_industry_other || ""),
        character: String(info.character || ov?.characterName || seeded?.character || "ご縁ガール")
      };
    }
  } catch (_) {}
  return seeded;
}

function sanitizeYear(rawYear) {
  const n = Number(rawYear);
  if (Number.isInteger(n) && n >= 2025 && n <= 2035) return n;
  return new Date().getFullYear();
}

function sanitizeHttpUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    const host = u.hostname.toLowerCase();
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host === "::1" ||
      host === "[::1]"
    ) {
      return "";
    }
    return u.href.slice(0, 500);
  } catch (_) {
    return "";
  }
}

function stripHtmlToText(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchPublicPageExcerpt(rawUrl) {
  const safeUrl = sanitizeHttpUrl(rawUrl);
  if (!safeUrl) return { url: "", ok: false, status: 0, title: "", excerpt: "" };
  try {
    const res = await fetch(safeUrl, {
      method: "GET",
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
        "Accept-Language": "ja,en-US;q=0.9,en;q=0.8"
      },
      signal: AbortSignal.timeout(4500)
    });
    if (!res.ok) {
      return { url: safeUrl, ok: false, status: res.status, title: "", excerpt: "" };
    }
    const contentType = String(res.headers.get("content-type") || "").toLowerCase();
    if (contentType && !contentType.includes("text/html") && !contentType.includes("text/plain") && !contentType.includes("application/xhtml")) {
      return { url: safeUrl, ok: true, status: res.status, title: "", excerpt: "" };
    }
    const html = (await res.text()).slice(0, 120000);
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const metaDescMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
    const title = titleMatch ? stripHtmlToText(titleMatch[1]).slice(0, 160) : "";
    const metaDesc = metaDescMatch ? stripHtmlToText(metaDescMatch[1]).slice(0, 300) : "";
    const bodyText = stripHtmlToText(html).slice(0, 4000);
    return {
      url: safeUrl,
      ok: true,
      status: res.status,
      title,
      excerpt: [title ? `タイトル: ${title}` : "", metaDesc ? `概要: ${metaDesc}` : "", bodyText].filter(Boolean).join("\n").slice(0, 4500)
    };
  } catch (_) {
    return { url: safeUrl, ok: false, status: 0, title: "", excerpt: "" };
  }
}

function sanitizeCustomStrategy(raw, fallbackIndustry, fallbackIndustryOther = "") {
  const fallback = getIndustrySnsStrategy(fallbackIndustry, fallbackIndustryOther);
  if (!raw || typeof raw !== "object") return null;
  const subCategory = String(raw.sub_category || "").trim().slice(0, 80);
  const uniqueStrengths = String(raw.unique_strengths || "").trim().slice(0, 400);
  const customerExpectations = String(raw.customer_expectations || "").trim().slice(0, 400);
  const reasonToChoose = String(raw.reason_to_choose || "").trim().slice(0, 400);
  const reviewPraise = String(raw.review_praise_points || "").trim().slice(0, 400);
  const reviewConcerns = String(raw.review_concerns_to_solve || "").trim().slice(0, 400);
  const headline = String(raw.headline || "").trim().slice(0, 220);
  const audienceStructure = String(raw.audience_structure || "").trim().slice(0, 500);
  const aiRules = String(raw.ai_selection_rules || "").trim().slice(0, 500);
  const humanRules = String(raw.human_selection_rules || "").trim().slice(0, 500);
  const rawSlots = Array.isArray(raw.slots) ? raw.slots : [];
  const slots = [0, 1, 2, 3].map((i) => {
    const s = rawSlots[i] || {};
    const fb = fallback.slots[i] || fallback.slots[0];
    return {
      tag: String(s.tag || fb.tag).trim().slice(0, 50),
      audience: String(s.audience || fb.audience).trim().slice(0, 60),
      angle: String(s.angle || fb.angle).trim().slice(0, 220)
    };
  });
  if (!subCategory && !headline && !uniqueStrengths) return null;
  return {
    is_custom: true,
    industry_label: fallback.industry_label,
    sub_category: subCategory || fallback.industry_label,
    unique_strengths: uniqueStrengths || "",
    customer_expectations: customerExpectations || "",
    reason_to_choose: reasonToChoose || "",
    review_praise_points: reviewPraise || "",
    review_concerns_to_solve: reviewConcerns || "",
    headline: headline || fallback.headline,
    audience_structure: audienceStructure || fallback.audience_structure,
    ai_selection_rules: aiRules || fallback.ai_selection_rules,
    human_selection_rules: humanRules || fallback.human_selection_rules,
    slots
  };
}

function resolveEffectiveStrategy(profile, fallbackIndustry, fallbackIndustryOther = "") {
  const major = profile?.plan_industry || fallbackIndustry || "その他";
  const other = profile?.plan_industry_other || fallbackIndustryOther || "";
  if (profile?.custom_sns_strategy && typeof profile.custom_sns_strategy === "object") {
    const sanitized = sanitizeCustomStrategy(profile.custom_sns_strategy, major, other);
    if (sanitized) return sanitized;
  }
  return {
    is_custom: false,
    sub_category: "",
    unique_strengths: "",
    ...getIndustrySnsStrategy(major, other)
  };
}

async function runSingleWebResearch(apiKey, promptText, timeoutMs = 23500, usageCtx = null) {
  const startedAt = Date.now();
  try {
    const res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: MODEL_GENERATE,
        reasoning: { effort: "none" },
        max_tool_calls: 1,
        max_output_tokens: 1000,
        tools: [{
          type: "web_search",
          search_context_size: "low",
          user_location: { type: "approximate", country: "JP" }
        }],
        tool_choice: "auto",
        input: promptText
      }),
      signal: AbortSignal.timeout(timeoutMs)
    });
    const data = await res.json().catch(() => ({}));
    await recordAiUsageSafe({
      ...(usageCtx || {}),
      stage: "web_research",
      model: MODEL_GENERATE,
      data,
      responseHeaders: res.headers,
      durationMs: Date.now() - startedAt,
      success: res.ok,
      httpStatus: res.status,
      errorMessage: res.ok ? "" : (data?.error?.message || `HTTP ${res.status}`)
    });
    if (!res.ok) return "";
    return extractOpenAiText(data).slice(0, 4800);
  } catch (err) {
    await recordAiUsageSafe({
      ...(usageCtx || {}),
      stage: "web_research",
      model: MODEL_GENERATE,
      data: null,
      durationMs: Date.now() - startedAt,
      success: false,
      httpStatus: 0,
      errorMessage: String(err?.message || "request_failed")
    });
    return "";
  }
}

function sanitizeHttpUrlList(rawList, fallbackSingle = "") {
  const items = [];
  if (Array.isArray(rawList)) {
    for (const v of rawList) items.push(v);
  } else if (typeof rawList === "string" && rawList.trim()) {
    for (const line of rawList.split(/\r?\n/)) items.push(line);
  }
  if (typeof fallbackSingle === "string" && fallbackSingle.trim()) {
    for (const line of fallbackSingle.split(/\r?\n/)) items.push(line);
  }
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const clean = sanitizeHttpUrl(item);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= 6) break;
    }
  }
  return out;
}

function extractSnsHandles(snsUrls = [], collabAccount = "") {
  const handles = [];
  for (const raw of snsUrls || []) {
    try {
      const u = new URL(raw);
      const host = u.hostname.toLowerCase();
      const segs = u.pathname.split("/").filter(Boolean);
      const first = segs[0] ? segs[0].replace(/^@/, "") : "";
      if (!first || ["p", "reel", "reels", "stories", "explore", "share", "watch", "shorts"].includes(first.toLowerCase())) {
        continue;
      }
      if (host.includes("instagram.com")) {
        handles.push({ platform: "Instagram", handle: first, url: raw });
      } else if (host.includes("x.com") || host.includes("twitter.com")) {
        handles.push({ platform: "X", handle: first, url: raw });
      } else if (host.includes("tiktok.com")) {
        handles.push({ platform: "TikTok", handle: first, url: raw });
      } else if (host.includes("youtube.com")) {
        handles.push({ platform: "YouTube", handle: first, url: raw });
      }
    } catch (_) {}
  }
  const cleanCollab = String(collabAccount || "").trim().replace(/^@/, "").replace(/[^a-zA-Z0-9._]/g, "");
  if (cleanCollab && !handles.some((h) => h.platform === "Instagram" && h.handle.toLowerCase() === cleanCollab.toLowerCase())) {
    handles.push({ platform: "Instagram", handle: cleanCollab, url: `https://www.instagram.com/${cleanCollab}/` });
  }
  return handles;
}

/**
 * Meta公式 Instagram Graph API (business_discovery) で公開ビジネス/クリエイターアカウントの
 * プロフィール文・公式URL・最新投稿キャプション（最大12件）を直接取得する。
 */
async function fetchInstagramBusinessDiscovery(rawUsername) {
  const username = String(rawUsername || "").trim().replace(/^@/, "").replace(/[^a-zA-Z0-9._]/g, "");
  const igUserId = String(process.env.INSTAGRAM_IG_USER_ID || process.env.IG_USER_ID || "").trim();
  const accessToken = String(process.env.INSTAGRAM_ACCESS_TOKEN || process.env.IG_ACCESS_TOKEN || "").trim();
  if (!username || !igUserId || !accessToken) return null;

  const version = String(process.env.INSTAGRAM_GRAPH_VERSION || "v21.0").trim();
  const fields = `business_discovery.username(${username}){name,username,biography,website,followers_count,media_count,media.limit(12){caption,media_type,timestamp,permalink}}`;
  const endpoint = `https://graph.facebook.com/${version}/${encodeURIComponent(igUserId)}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(accessToken)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7500);
  try {
    const res = await fetch(endpoint, { signal: controller.signal });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.business_discovery) {
      return { ok: false, username, error: data?.error?.message || `HTTP ${res.status}` };
    }
    const bd = data.business_discovery;
    const captions = (Array.isArray(bd.media?.data) ? bd.media.data : [])
      .map((m) => {
        const cap = String(m?.caption || "").replace(/\s+/g, " ").trim();
        if (!cap) return "";
        const dateStr = m?.timestamp ? String(m.timestamp).slice(0, 10) : "";
        return `- ${dateStr ? `[${dateStr}] ` : ""}${cap.slice(0, 220)}`;
      })
      .filter(Boolean)
      .slice(0, 12);

    const lines = [
      `アカウント名: ${bd.name || "(未設定)"} (@${bd.username || username})`,
      bd.biography ? `プロフィール文: ${String(bd.biography).replace(/\s+/g, " ").trim()}` : "",
      bd.website ? `プロフィール記載URL: ${bd.website}` : "",
      typeof bd.followers_count === "number" ? `フォロワー数: ${bd.followers_count} / 投稿数: ${bd.media_count ?? "-"}` : "",
      captions.length > 0 ? `最新投稿キャプション(${captions.length}件):\n${captions.join("\n")}` : ""
    ].filter(Boolean);

    return {
      ok: true,
      username: bd.username || username,
      name: bd.name || "",
      biography: bd.biography || "",
      website: sanitizeHttpUrl(bd.website || ""),
      excerpt: lines.join("\n").slice(0, 3200)
    };
  } catch (err) {
    return { ok: false, username, error: String(err?.message || "timeout") };
  } finally {
    clearTimeout(timer);
  }
}

function isUnconfirmedText(text) {
  const s = String(text || "").trim();
  if (!s || s.length < 8) return true;
  if (/^(未確認|不明|なし|特になし|情報なし|未入力|確認できず|特定できず)$/i.test(s)) return true;
  const negativeHits = (s.match(/未確認|読み取れず|読み取れません|確認できていません|確認できず|特定できず|特定できません|情報がありません|取得できません/g) || []).length;
  return negativeHits >= 2 || (negativeHits >= 1 && s.length < 90);
}

function hasSufficientStoreInfo(profile = {}, extracted = null) {
  if (isRetailIndustry(profile.plan_industry) && Array.isArray(profile.retail_products)) {
    const validRetailProducts = profile.retail_products.filter((p) => p && String(p.name || "").trim());
    if (validRetailProducts.length > 0) return true;
  }
  const manualFeatures = String(profile.features || "").trim();
  const manualProducts = String(profile.main_products || "").trim();
  if ((!isUnconfirmedText(manualFeatures) && manualFeatures.length >= 12) || (!isUnconfirmedText(manualProducts) && manualProducts.length >= 6)) {
    return true;
  }
  if (extracted) {
    const extFeatures = String(extracted.features || "").trim();
    const extProducts = String(extracted.main_products || "").trim();
    const extSub = String(extracted.custom_sns_strategy?.sub_category || "").trim();
    const featuresOk = !isUnconfirmedText(extFeatures) && extFeatures.length >= 20;
    const productsOk = !isUnconfirmedText(extProducts) && extProducts.length >= 6;
    const subOk = !isUnconfirmedText(extSub) && !/未確認|不明/.test(extSub);
    if (featuresOk && (productsOk || subOk)) return true;
  }
  return false;
}

async function researchStoreUrlsOnly(apiKey, input, usageCtx = null) {
  const storeName = String(input.store_name || "").trim();
  const industryLabel = input.plan_industry === "その他" && input.plan_industry_other
    ? `その他（${input.plan_industry_other}）`
    : (input.plan_industry || "");
  const addressHint = String(input.address || "").trim();
  const officialUrl = sanitizeHttpUrl(input.official_url);
  const googleMapsUrl = sanitizeHttpUrl(input.google_maps_url);
  const snsUrls = sanitizeHttpUrlList(input.sns_urls, input.sns_url);
  const snsHandles = extractSnsHandles(snsUrls, input.instagram_collab_account);
  const igHandleObj = snsHandles.find((h) => h.platform === "Instagram") || null;
  const snsSummary = snsUrls.length > 0 ? snsUrls.join(" , ") : "未入力";
  const handleHint = snsHandles.length > 0
    ? snsHandles.map((h) => `${h.platform}: @${h.handle} (${h.url})`).join(" / ")
    : "なし";
  const manualHint = [
    input.features && !isUnconfirmedText(input.features) ? `店舗入力の特徴: ${String(input.features).slice(0, 400)}` : "",
    input.main_products && !isUnconfirmedText(input.main_products) ? `店舗入力の主力商品: ${String(input.main_products).slice(0, 400)}` : ""
  ].filter(Boolean).join(" / ");
  const targetDesc = `店舗名: ${storeName || "未入力"} / 業種大分類: ${industryLabel || "未設定"} / 所在地ヒント: ${addressHint || "未入力"} / 公式HP: ${officialUrl || "未入力"} / Googleマップ: ${googleMapsUrl || "未入力"} / SNS: ${snsSummary} / SNSアカウントID: ${handleHint}${manualHint ? ` / ${manualHint}` : ""}`;

  const igSearchInstruction = snsHandles.length > 0
    ? `\n※SNSアカウントID（${snsHandles.map((h) => `@${h.handle}`).join(" , ")}）や site:instagram.com/${igHandleObj?.handle || ""}、店舗名「${storeName}」・所在地「${addressHint}」でWeb全体を検索し、Instagram公開スニペット・地域ニュース（号外NET等）・Yahoo!マップ・Google検索スニペット・食べログ・じゃらん・テレビ番組紹介・連携店舗サイト等あらゆる公開情報から実態を徹底調査してください。`
    : `\n※公式HPだけでなく、地域ニュース・Yahoo!マップ・Googleマップ・食べログ・じゃらん・楽天トラベル・ブログ・SNS等あらゆる公開情報から実態を徹底調査してください。`;

  const crossQueryPlan = buildCrossSearchQueries(input);
  // URL直接取得＋Instagram公式Graph API (Business Discovery)＋2軸並列の14媒体横断Web徹底調査を並列実行
  const [
    officialFetch,
    mapsFetch,
    snsFetches,
    igDiscovery,
    unifiedResearchPrimary,
    unifiedResearchSecondary
  ] = await Promise.all([
    officialUrl ? fetchPublicPageExcerpt(officialUrl) : Promise.resolve(null),
    googleMapsUrl ? fetchPublicPageExcerpt(googleMapsUrl) : Promise.resolve(null),
    snsUrls.length > 0 ? Promise.all(snsUrls.slice(0, 3).map((u) => fetchPublicPageExcerpt(u))) : Promise.resolve([]),
    igHandleObj ? fetchInstagramBusinessDiscovery(igHandleObj.handle) : Promise.resolve(null),
    runSingleWebResearch(
      apiKey,
      `「${storeName || "対象店舗"}」（業種:${crossQueryPlan.industry_label} / 所在地:${addressHint || "不明"} / SNS:${handleHint !== "なし" ? handleHint : snsSummary}）について、公式HPやGoogleマップに情報がなくても終了せず、地域情報サイト（号外NET等）・地域ニュース・自治体/観光協会・Instagram/Facebook/X/YouTube公開情報・生産者/取引先サイトを横断検索し、確認できた事実と出典URLを箇条書きで簡潔にまとめてください（未確認は創作しない）。
検索軸: ${crossQueryPlan.queries.slice(0, 5).join(" / ")}
1) 正確な店舗名・業種/小分類・住所・開店時期・周辺目印・営業時間
2) 主力商品・人気商品・生産者/取引先・コラボ品・店舗独自の強み`,
      22000,
      usageCtx
    ),
    runSingleWebResearch(
      apiKey,
      `「${storeName || "対象店舗"}」（業種:${crossQueryPlan.industry_label} / 所在地:${addressHint || "不明"}）について、口コミ・レビューサイト・地域活動/イベント紹介ページ・通販/商品紹介ページ・SNS投稿を横断検索し、確認できた評判・来店価値・季節商品・地域との関わりを箇条書きで簡潔にまとめてください（未確認は創作しない）。
検索軸: ${crossQueryPlan.queries.slice(5, 10).join(" / ")}`,
      22000,
      usageCtx
    )
  ]);

  const unifiedResearch = [
    unifiedResearchPrimary ? `【横断Web調査①：地域メディア・公式・商品・取引先】\n${unifiedResearchPrimary}` : "",
    unifiedResearchSecondary ? `【横断Web調査②：口コミ・イベント・季節・来店価値】\n${unifiedResearchSecondary}` : ""
  ].filter(Boolean).join("\n\n");

  // Instagramプロフィールに公式HPが載っていて未入力だった場合は自動で公式HPも取得
  let igLinkedWebsiteFetch = null;
  if (!officialUrl && igDiscovery?.ok && igDiscovery.website) {
    igLinkedWebsiteFetch = await fetchPublicPageExcerpt(igDiscovery.website).catch(() => null);
  }

  const fetchedBlocks = [];
  if (igDiscovery?.ok && igDiscovery.excerpt) {
    fetchedBlocks.push(`【Instagram公式API取得内容 (@${igDiscovery.username}) ※一次情報】\n${igDiscovery.excerpt}`);
  }
  if (officialFetch?.excerpt) {
    fetchedBlocks.push(`【公式ホームページ取得内容 (${officialFetch.url})】\n${officialFetch.excerpt}`);
  } else if (igLinkedWebsiteFetch?.excerpt) {
    fetchedBlocks.push(`【Instagramプロフィール記載の公式HP取得内容 (${igLinkedWebsiteFetch.url})】\n${igLinkedWebsiteFetch.excerpt}`);
  }
  if (mapsFetch?.excerpt) {
    fetchedBlocks.push(`【GoogleマップURL取得内容 (${mapsFetch.url})】\n${mapsFetch.excerpt.slice(0, 1000)}`);
  }
  for (const sf of (snsFetches || [])) {
    if (sf?.excerpt) {
      fetchedBlocks.push(`【SNS URL取得内容 (${sf.url})】\n${sf.excerpt.slice(0, 800)}`);
    }
  }

  const combinedResearch = String(unifiedResearch || "").trim().slice(0, 5800);

  const firstSnsFetch = (snsFetches || [])[0] || null;
  return {
    fetched_text: fetchedBlocks.join("\n\n").slice(0, 5200),
    web_research_notes: combinedResearch,
    searched_media_targets: TARGET_MEDIA_SOURCES,
    executed_search_queries: crossQueryPlan.queries,
    research_axes: {
      official: Boolean(igDiscovery?.ok || combinedResearch || officialFetch?.excerpt || igLinkedWebsiteFetch?.excerpt),
      reviews: Boolean(combinedResearch),
      sns_trends: Boolean(igDiscovery?.ok || combinedResearch)
    },
    url_checks: {
      official_url: officialUrl ? { url: officialUrl, reachable: Boolean(officialFetch?.ok), status: officialFetch?.status || 0 } : null,
      google_maps_url: googleMapsUrl ? { url: googleMapsUrl, reachable: Boolean(mapsFetch?.ok), status: mapsFetch?.status || 0 } : null,
      sns_url: snsUrls.length > 0 ? {
        url: snsUrls[0],
        reachable: Boolean(igDiscovery?.ok || firstSnsFetch?.ok),
        status: igDiscovery?.ok ? 200 : (firstSnsFetch?.status || 0),
        via: igDiscovery?.ok ? "instagram_graph_api" : "http",
        count: snsUrls.length
      } : null
    }
  };
}

async function synthesizeStoreStrategyJson(apiKey, input, research = {}, usageCtx = null) {
  const storeName = String(input.store_name || "").trim();
  const industryLabel = input.plan_industry === "その他" && input.plan_industry_other
    ? `その他（${input.plan_industry_other}）`
    : (input.plan_industry || "");
  const addressHint = String(input.address || "").trim();
  const officialUrl = sanitizeHttpUrl(input.official_url);
  const googleMapsUrl = sanitizeHttpUrl(input.google_maps_url);
  const snsUrls = sanitizeHttpUrlList(input.sns_urls, input.sns_url);
  const snsUrl = snsUrls[0] || "";
  const fetchedText = String(research.fetched_text || "").slice(0, 4200);
  const webResearchNotes = String(research.web_research_notes || "").slice(0, 5800);

  const manualBlocks = [
    input.features && !isUnconfirmedText(input.features) ? `- 店舗本人入力のコンセプト・特徴・プロフィール: ${String(input.features).trim().slice(0, 800)}` : "",
    input.main_products && !isUnconfirmedText(input.main_products) ? `- 店舗本人入力の取扱商品・メニュー・サービス: ${String(input.main_products).trim().slice(0, 800)}` : "",
    input.price_range ? `- 店舗本人入力の価格・料金帯: ${String(input.price_range).trim().slice(0, 300)}` : "",
    input.target_customers ? `- 店舗本人入力の想定顧客: ${String(input.target_customers).trim().slice(0, 300)}` : "",
    input.seasonal_events ? `- 店舗本人入力の季節商品・イベント: ${String(input.seasonal_events).trim().slice(0, 500)}` : ""
  ].filter(Boolean).join("\n");

  const prompt = `あなたは「InstagramのAI検索（発見・キーワード検索）にも選ばれ、人にも選ばれ、興味のある層へ自然に拡散される」本物の地域SNS戦略プロデューサーです。
以下の店舗本人入力・登録URL取得本文・Web調査メモをもとに、まず
【STEP 1】この店舗は「何の業種（小分類）」で「具体的に何を扱っているのか」が一次情報から確実に特定できたかを判定し（特定できていない場合は info_confirmed: false とし、絶対に創作しない）、
【STEP 2】特定できた事実のみをもとに、「何をやったら興味のある人が手を止め、InstagramのAI検索に選ばれ、保存・シェアされて拡散されるのか」を逆算した、この店舗だけの完全オーダーメイドSNS投稿戦略（毎月4本の独自戦略枠）
をJSONのみで返してください。

【重要な原則（厳守）】
1. 【最優先：一次情報絶対優先・捏造の完全禁止】
   - 下記の【店舗本人からの直接入力】および【取得済みページ本文（公式HP一次情報）】に記載された **業種・取扱商品・メニュー・駅名・徒歩分数・住所・設備・料金** を最優先の正解とすること。
   - 公式HP本文が空（Instagramのみ登録など）であっても、下記の【Web調査メモ】（地域ニュース・Yahoo!マップ・Google検索・食べログ・じゃらん・テレビ紹介・連携店舗サイト・SNSスニペット等）に店舗の業種・取扱商品・所在地が確認できている場合は、**それらを確定事実として全面的に採用し info_confirmed: true で戦略と店舗情報をしっかり出力すること**。
   - 運営登録の業種大分類（参考値）と、公式情報・地域ニュース・Yahoo!マップ等の調査結果で判明した実際の業態が異なる場合（例：登録は飲食店だが実態は農産物直売所等）は、**必ず調査で判明した実態の業種・小分類を最優先して戦略を設計すること**。
   - Web検索メモ（二次情報）に公式HPや本人入力と矛盾する数字や他施設の設備（温泉等）が混ざっていた場合のみ、公式HP・本人入力の事実を優先すること。
   - info_confirmed: false にするのは、【本人入力】【取得済みページ本文】【Web調査メモ】の**すべてに店舗の業種も取扱商品も一切載っていない完全情報ゼロの場合のみ**とすること。
2. 【InstagramのAI検索＆拡散アルゴリズムに選ばれ、人にも選ばれる企画の設計軸】
   - すべての企画は次の3つの問いから逆算すること：
     (A) この店舗は**何の業種で、具体的に何を扱っているか**？（曖昧な一般論禁止）
     (B) その商品・体験に強い興味を持つ人は誰で、**InstagramのAI検索や発見タブでどんな言葉・興味クラスタで出会うか**？（地域名×小分類×具体商品名×利用シーンの一貫設計）
     (C) タイムラインで流れてきた瞬間に手を止め（冒頭2秒フック）、**「知れてよかった！行ってみたい！買ってみたい！食べてみたい！」と保存・友達へのシェアが起きて興味層へ拡散される1本の切り口**は何か？
3. 【全業種共通：1動画＝1テーマ深掘り＆無価値な事務案内・NG企画の完全禁止】
   - **「〇〇4選」「TOP5」「まとめ」の完全禁止**：必ず1動画＝1つの具体的な価値・体験を深掘りすること。
   - **「店頭で表示を確認しよう」「陳列を見てみよう」「葉と束を見てみよう」「撮影時の入荷を確認」「紹介時〇〇円」のような視聴者に何のメリットもない事務案内・メタ表現を完全禁止**。視聴者が「美味しそう！得する！作ってみたい！今度行ってみたい！」と心が動く具体的なベネフィット（味・鮮度・時短・お得感・親子体験・地域の穴場感）を設計すること。
   - **後ろ向き・退屈な設備スペック企画の完全禁止**：「雨の日の過ごし方」「コインランドリー」「自販機」「Wi-Fi単体」「駐車場単体」「フロント手続き」「清掃作業」「〇〇プラン紹介」は完全禁止。
4. 【★★★ 月4本の戦略枠（slots）設計の絶対ルール：特定商品名での枠固定を完全禁止 ★★★】
   - slots[0..3] の枠名（tag）に**特定の1商品名（例：「小松菜」「ぐんま名月」等）や特定価格を固定して入れてはならない**（12ヶ月ずっと同じ商品しか出せなくなるため厳禁）。
   - slots[0..3] は必ず、この店舗で **①SNS推薦獲得（アルゴリズム評価）** と **②来店獲得（実際の来客）** を両立させる **4つの異なるマーケティング役割** として設計すること：
     - 1本目：発見タブ・新規リーチ獲得枠（旬・鮮度・驚き・季節感で冒頭2秒の手を止めさせ新規層へ届く）
     - 2本目：保存・実用ベネフィット獲得枠（食べ方・活用法・選び方・楽しみ方など「後で見返す理由」で保存率を最大化する）
     - 3本目：ファン化・信頼＆こだわり訴求枠（生産者・取引先・お店のこだわり・他店にない品質で「この店で買いたい/行きたい」と思わせる）
     - 4本目：家族・シェア＆来店動機づけ枠（親子体験・手土産・寄り道・週末のお出かけ・地域密着の魅力で「今度一緒に行こう」とシェア・来店させる）
   - official_url / google_maps_url / sns_url は既登録を維持し、未入力で確実な公式URLがある場合のみ埋めること。
   - 純粋なJSONのみ出力すること。

【対象店舗】
- 店舗名: ${storeName || "未入力"}
- 運営登録の業種大分類: ${industryLabel || "未設定"}
- 現在の所在地ヒント: ${addressHint || "未入力"}
- 登録済み公式ホームページURL: ${officialUrl || "未入力"}
- 登録済みGoogleマップURL: ${googleMapsUrl || "未入力"}
- 登録済み公式SNS URL: ${snsUrls.join(" , ") || "未入力"}

${manualBlocks ? `【★★★ 店舗本人からの直接入力（最優先の確定一次情報） ★★★】\n${manualBlocks}\n` : ""}
${fetchedText ? `【取得済みページ本文】\n${fetchedText}\n` : ""}
${webResearchNotes ? `【Web調査メモ】\n${webResearchNotes}\n` : ""}

【出力JSONスキーマ】
{
  "info_confirmed": true,
  "missing_reason": "info_confirmedがfalseの場合のみ、何が読み取れなかったか（例：Instagramのログイン制限によりプロフィール・取扱商品が確認できませんでした）",
  "official_url": "公式ホームページURL（未確認なら空文字）",
  "google_maps_url": "GoogleマップURL（未確認なら空文字）",
  "sns_url": "公式SNS URL（未確認なら空文字）",
  "address": "正確な所在地（都道府県から番地まで。未確認なら空文字）",
  "features": "このお店は何の業種でどんなコンセプト・立地・こだわりがあるか（確認できた事実のみ100〜220文字。未確認なら空文字）",
  "main_products": "具体的に扱っている主力商品・看板メニュー・サービス名（確認できた事実のみ列挙。未確認なら空文字）",
  "price_range": "価格・料金帯の目安（未確認なら空文字）",
  "target_customers": "この店舗の商品・体験に強い興味を持つ具体的なターゲット層",
  "seasonal_events": "季節商品・季節の見どころ・年間イベント（春夏秋冬の具体例）",
  "summary_note": "どのURL/情報源から調査したかの短いメモ（50文字以内）",
  "custom_sns_strategy": {
    "sub_category": "この店舗の正確な小分類（例: 手作り焼き菓子カフェ / 旅の拠点型・駅近シティホテル / ハンドメイド雑貨店 等。未確認なら空文字）",
    "unique_strengths": "他店にはないこの店舗だけの独自性・強み（120文字以内）",
    "customer_expectations": "興味のある人がこのSNSを見て『知れてよかった！保存したい！誰かに教えたい！』と感じる具体情報（150文字以内）",
    "reason_to_choose": "他店ではなくこの店舗が最終的に選ばれる本当の理由（150文字以内）",
    "review_praise_points": "口コミ・ファンから実際に高く評価されている具体的な強み（150文字以内）",
    "review_concerns_to_solve": "初利用時の疑問をポジティブに安心案内へ変換したポイント（例：迷わない道順・買い方・おすすめの楽しみ方等。※欠点・苦情・ネガティブワード記載は厳禁・150文字以内）",
    "headline": "『InstagramのAI検索に選ばれ、人にも選ばれて拡散される』この店舗だけのSNS戦略の核心（80文字以内）",
    "audience_structure": "ターゲット層ごとの興味関心・Instagramでの検索行動・来店/購入タイミングの違い（180文字以内）",
    "ai_selection_rules": "InstagramのAI検索・発見タブ・AI検索(GEO)に選ばれるための具体キーワード群（地域名×小分類×商品名×シーン）と保存・シェア設計（160文字以内）",
    "human_selection_rules": "人が思わず手を止め、保存し、友達へシェアしたくなる冒頭フックと心理設計（160文字以内）",
    "slots": [
      { "tag": "1本目の独自戦略枠名", "audience": "狙う興味層", "angle": "Instagram検索＆拡散を狙う具体的な切り口" },
      { "tag": "2本目の独自戦略枠名", "audience": "狙う興味層", "angle": "Instagram検索＆拡散を狙う具体的な切り口" },
      { "tag": "3本目の独自戦略枠名", "audience": "狙う興味層", "angle": "Instagram検索＆拡散を狙う具体的な切り口" },
      { "tag": "4本目の独自戦略枠名", "audience": "狙う興味層", "angle": "Instagram検索＆拡散を狙う具体的な切り口" }
    ]
  }
}`;

  const startedAt = Date.now();
  let res;
  let data = {};
  try {
    res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: MODEL_GENERATE,
        reasoning: { effort: "none" },
        max_output_tokens: 2400,
        text: { format: { type: "json_object" } },
        input: prompt
      }),
      signal: AbortSignal.timeout(24000)
    });
    data = await res.json().catch(() => ({}));
  } catch (err) {
    await recordAiUsageSafe({
      ...(usageCtx || {}),
      stage: "strategy_synthesize",
      model: MODEL_GENERATE,
      data: null,
      durationMs: Date.now() - startedAt,
      success: false,
      httpStatus: 0,
      errorMessage: String(err?.message || "request_failed")
    });
    throw err;
  }

  await recordAiUsageSafe({
    ...(usageCtx || {}),
    stage: "strategy_synthesize",
    model: MODEL_GENERATE,
    data,
    responseHeaders: res.headers,
    durationMs: Date.now() - startedAt,
    success: res.ok,
    httpStatus: res.status,
    errorMessage: res.ok ? "" : (data?.error?.message || `HTTP ${res.status}`)
  });

  if (!res.ok) {
    throw new Error(data?.error?.message || `OpenAI API error (HTTP ${res.status})`);
  }
  const text = extractOpenAiText(data);
  const parsed = safeParseJsonObject(text);
  if (!parsed) {
    throw new Error("URLからの店舗情報抽出結果（JSON）を解析できませんでした。");
  }
  const cleanField = (val, maxLen) => {
    const s = String(val || "").trim().slice(0, maxLen);
    return isUnconfirmedText(s) ? "" : s;
  };
  const customStrategy = sanitizeCustomStrategy(
    parsed.custom_sns_strategy,
    input.plan_industry || "その他",
    input.plan_industry_other || ""
  );
  const extracted = {
    official_url: officialUrl || sanitizeHttpUrl(parsed.official_url),
    google_maps_url: googleMapsUrl || sanitizeHttpUrl(parsed.google_maps_url),
    sns_url: snsUrl || sanitizeHttpUrl(parsed.sns_url),
    address: cleanField(parsed.address, 200),
    features: cleanField(parsed.features, 1000),
    main_products: cleanField(parsed.main_products, 1000),
    price_range: cleanField(parsed.price_range, 400),
    target_customers: cleanField(parsed.target_customers, 400),
    seasonal_events: cleanField(parsed.seasonal_events, 1000),
    custom_sns_strategy: customStrategy
  };
  const sufficient = hasSufficientStoreInfo(input, extracted) && parsed.info_confirmed !== false;
  const insufficientInfo = !sufficient;
  const missingReason = insufficientInfo
    ? String(parsed.missing_reason || "Instagram等のログイン制限により、お店の業種・取扱商品・特徴を自動取得できませんでした。").trim().slice(0, 240)
    : "";

  return {
    insufficient_info: insufficientInfo,
    missing_reason: missingReason,
    extracted,
    snsStrategy: insufficientInfo
      ? resolveEffectiveStrategy(input, input.plan_industry, input.plan_industry_other)
      : (customStrategy || resolveEffectiveStrategy(input, input.plan_industry, input.plan_industry_other)),
    summary_note: String(parsed.summary_note || "").trim().slice(0, 160),
    url_checks: research.url_checks || {
      official_url: null,
      google_maps_url: null,
      sns_url: null
    }
  };
}

async function lookupStoreProfileFromUrls(apiKey, input, stage = "all", researchInput = null, usageCtx = null) {
  if (stage === "research") {
    return researchStoreUrlsOnly(apiKey, input, usageCtx);
  }
  if (stage === "synthesize") {
    return synthesizeStoreStrategyJson(apiKey, input, researchInput || {}, usageCtx);
  }
  const research = await researchStoreUrlsOnly(apiKey, input, usageCtx);
  return synthesizeStoreStrategyJson(apiKey, input, research, usageCtx);
}

function sanitizeProfile(raw = {}, fallbackName = "") {
  const industryRaw = String(raw.plan_industry || raw.industry || "").trim();
  const plan_industry = ALLOWED_INDUSTRIES.includes(industryRaw) ? industryRaw : "その他";
  const plan_industry_other = plan_industry === "その他"
    ? String(raw.plan_industry_other || (ALLOWED_INDUSTRIES.includes(industryRaw) ? "" : industryRaw) || "").trim().slice(0, 80)
    : "";
  const photos = Array.isArray(raw.registered_photos)
    ? raw.registered_photos.map((p) => String(p || "").trim().slice(0, 300)).filter(Boolean).slice(0, 20)
    : [];

  const snsUrls = sanitizeHttpUrlList(raw.sns_urls, raw.sns_url);
  const rawCollab = String(raw.instagram_collab_account || "").trim().replace(/\s+/g, "").slice(0, 100);
  const instagram_collab_account = rawCollab
    ? (rawCollab.startsWith("@") ? rawCollab : `@${rawCollab.replace(/^@+/, "")}`)
    : "";
  const rawStartMonth = Number(raw.start_month);
  const start_month = Number.isInteger(rawStartMonth) && rawStartMonth >= 1 && rawStartMonth <= 12
    ? rawStartMonth
    : null;
  const retail_products = sanitizeRetailProducts(raw.retail_products);
  const retail_angles = Array.isArray(raw.retail_angles) && raw.retail_angles.length > 0
    ? sanitizeRetailAngles(raw.retail_angles)
    : (isRetailIndustry(plan_industry) ? sanitizeRetailAngles([]) : []);
  return {
    store_name: String(raw.store_name || fallbackName || "").trim().slice(0, 120),
    plan_industry,
    plan_industry_other,
    start_month,
    retail_products,
    retail_angles,
    official_url: sanitizeHttpUrl(raw.official_url),
    google_maps_url: sanitizeHttpUrl(raw.google_maps_url),
    sns_url: snsUrls[0] || "",
    sns_urls: snsUrls,
    instagram_collab_account,
    address: String(raw.address || "").trim().slice(0, 200),
    features: String(raw.features || "").trim().slice(0, 1000),
    main_products: String(raw.main_products || "").trim().slice(0, 1000),
    price_range: String(raw.price_range || "").trim().slice(0, 400),
    target_customers: String(raw.target_customers || "").trim().slice(0, 400),
    seasonal_events: String(raw.seasonal_events || "").trim().slice(0, 1000),
    registered_photos: photos,
    custom_sns_strategy: sanitizeCustomStrategy(raw.custom_sns_strategy, plan_industry, plan_industry_other),
    because_matrix: sanitizeBecauseMatrix(raw.because_matrix),
    updated_at: new Date().toISOString()
  };
}

function normalizePlanItem(raw, month, indexInMonth, strategySlot = null) {
  const planNo = (month - 1) * 4 + (indexInMonth + 1);
  const rawImages = Array.isArray(raw?.images) ? raw.images : [];
  const images = [0, 1, 2, 3].map((i) => {
    const val = rawImages[i];
    if (typeof val === "string") return val.trim().slice(0, 300);
    if (val && typeof val === "object") {
      return String(val.description || val.desc || val.scene || "").trim().slice(0, 300);
    }
    return `画像${i + 1}（${i * 10}〜${(i + 1) * 10}秒）：店舗の魅力が伝わるカット`;
  });

  const hashtagsRaw = Array.isArray(raw?.hashtags)
    ? raw.hashtags.map((h) => String(h || "").trim()).filter(Boolean).join(" ")
    : String(raw?.hashtags || "").trim();

  return {
    plan_no: planNo,
    month,
    slot_in_month: indexInMonth + 1,
    strategy_tag: String(raw?.strategy_tag || strategySlot?.tag || "").trim().slice(0, 60),
    target_audience: String(raw?.target_audience || strategySlot?.audience || "").trim().slice(0, 60),
    title: String(raw?.title || `${month}月 企画#${indexInMonth + 1}`).trim().slice(0, 160),
    purpose: String(raw?.purpose || "").trim().slice(0, 300),
    summary: String(raw?.summary || "").trim().slice(0, 600),
    story_40s: String(raw?.story_40s || "").trim().slice(0, 1000),
    images,
    required_materials: String(raw?.required_materials || "").trim().slice(0, 500),
    narration: String(raw?.narration || "").trim().slice(0, 1000),
    subtitles: String(raw?.subtitles || "").trim().slice(0, 800),
    caption: String(raw?.caption || "").trim().slice(0, 1200),
    hashtags: hashtagsRaw.slice(0, 500),
    growth_strategy: normalizeGrowthStrategy(raw?.growth_strategy),
    review_status: "unreviewed",
    revision_note: "",
    edited_by_store: false,
    updated_at: new Date().toISOString()
  };
}

function extractOpenAiText(data) {
  if (typeof data?.output_text === "string" && data.output_text.trim()) {
    return data.output_text;
  }
  const parts = [];
  for (const item of data?.output || []) {
    if (item?.type === "message") {
      for (const c of item.content || []) {
        if (typeof c?.text === "string") parts.push(c.text);
      }
    }
  }
  return parts.join("\n");
}

function safeParseJsonObject(rawText) {
  const cleaned = String(rawText || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) return null;
  const candidate = match[0];
  try {
    return JSON.parse(candidate);
  } catch (_) {
    // 1. 文字列内の生改行・制御文字・末尾カンマを修復
    const repaired = candidate
      .replace(/,\s*([}\]])/g, "$1")
      .replace(/[\u0000-\u001F]+/g, " ");
    try {
      return JSON.parse(repaired);
    } catch (_) {
      return null;
    }
  }
}

async function generateHalfYearBlueprintWithOpenAi(apiKey, profile, year, characterName, startMonth, endMonth, avoidTopics = [], usageCtx = null, customMonths = null) {
  const strategy = resolveEffectiveStrategy(profile, profile.plan_industry, profile.plan_industry_other);
  const industryLabel = strategy.sub_category
    ? `${strategy.industry_label} ＞ ${strategy.sub_category}`
    : strategy.industry_label;
  const monthsList = Array.isArray(customMonths) && customMonths.length > 0
    ? customMonths.map(Number).filter((m) => Number.isInteger(m) && m >= 1 && m <= 12)
    : Array.from({ length: endMonth - startMonth + 1 }, (_, i) => startMonth + i);
  const orderedNos = monthsList.flatMap((m) => [1, 2, 3, 4].map((slot) => (m - 1) * 4 + slot));
  const allowedNoSet = new Set(orderedNos);
  const monthCount = monthsList.length;
  const expectedCount = monthCount * 4;
  const periodLabel = monthsList.map((m) => `${m}月`).join("・");
  const noMappingGuide = monthsList.map((m) => `${m}月=no:${(m - 1) * 4 + 1}〜${m * 4}`).join(" / ");
  const firstMonth = monthsList[0] || startMonth;
  const firstNo = (firstMonth - 1) * 4 + 1;
  const seasonTable = {
    1: "1月(新春・真冬)", 2: "2月(節分・バレンタイン・真冬)", 3: "3月(卒業・早春・春休み)",
    4: "4月(新生活・桜・春)", 5: "5月(GW・新緑・母の日)", 6: "6月(初夏・梅雨・父の日)",
    7: "7月(夏休み・盛夏)", 8: "8月(お盆・真夏・花火)", 9: "9月(初秋・敬老の日・秋の味覚始まり)",
    10: "10月(紅葉・秋本番・新米・ハロウィン)", 11: "11月(晩秋・冬の準備)", 12: "12月(冬至・クリスマス・年末年始)"
  };
  const seasonNote = monthsList.map((m) => seasonTable[m] || `${m}月`).join("〜");
  const avoidBlock = Array.isArray(avoidTopics) && avoidTopics.length > 0
    ? `\n【★★★ 絶対重複禁止リスト（他月で既に採用済みの企画：同じ主役・同じ商品名・同じコラボ店名・同じ切り口の再利用は絶対禁止） ★★★】\n${avoidTopics.map((x) => `・(${x.main_subject || x.s || ""}) ${x.theme_title || x.t || x.title || ""}`).join("\n")}\n`
    : "";

  const slotGuideLines = (strategy.slots || []).map((s, idx) =>
    `- 毎月第${idx + 1}枠（${s.tag}）｜狙う視聴者:${s.audience}｜役割・切り口:${s.angle}`
  ).join("\n");

  const becauseBlock = buildBecauseMatrixPromptBlock(profile, null, null);
  const useRetailEngine = isRetailIndustry(profile.plan_industry) &&
    Array.isArray(profile.retail_products) &&
    profile.retail_products.some((p) => p && String(p.name || "").trim());

  const prompt = useRetailEngine
    ? buildRetailBlueprintPrompt({ profile, year, monthsList, avoidTopics, seasonTable })
    : `あなたは「動画を48本考える作家」ではなく、**店舗ごとにSNSの推薦を獲得し、来店客を増やすための年間戦略を設計するSNSグロース戦略AI**です。
企画の面白さを競うのではなく、**①SNS推薦獲得（発見タブ・おすすめ・AI検索で届く設計）**と**②来店獲得（店舗に興味を持ち実際の来店行動につながる設計）**の2つだけを目的として、${periodLabel}（毎月4本×${monthCount}ヶ月＝計${expectedCount}本｜${noMappingGuide}）の**完全重複ゼロ・毎月異なる主役＆来店動機の戦略設計図**をJSONのみで出力してください。

【★★★ 絶対厳守ルール（1つでも違反したら即失格） ★★★】
1. **毎月の第1〜第4枠を下記「4つのマーケティング役割枠」に割り当てつつ、主役は毎月すべて変えること**：
${slotGuideLines}
${becauseBlock}
2. **同じ商品・同じ主役の毎月使い回しを完全禁止**：
   - 特定の1商品（例：小松菜、りんご、新米、特定の卵、駄菓子など）を主役にするのは **この期間（${expectedCount}本）の中で最大1回まで・連続月での再登場は絶対禁止**。
   - 記事に載っていた数品だけを繰り返さず、その業種・地域・季節（${seasonNote}）で実際に来店客が求める旬の食材・季節行事・食卓シーン・親子体験・手土産・生産者ストーリーへ広げ、**${expectedCount}本すべて別の主役・別の切り口**にすること（存在しない設備や嘘の価格・駅名の捏造は禁止だが、季節の旬や食べ方・楽しみ方・来店体験は豊かに企画すること）。
   - 下記「既出リスト」と同じ主役・切り口の再利用も絶対禁止。
3. **無価値な事務表現・メタ表現の完全禁止**：
   - 「店頭で表示を確認」「陳列を見てみよう」「葉と束を見てみよう」「袋の表示をチェック」「撮影時の入荷を確認」「紹介時〇〇円」「〇〇4選」「TOP5」「まとめ」は絶対禁止。
   - 必ず視聴者が「美味しそう！得する！作ってみたい！今度行ってみたい！」と感じる**具体的なベネフィット（味・時短・お得感・親子体験・ここだけの価値）**をタイトルに込めること。
${avoidBlock}
【店舗情報】
店名: ${profile.store_name}（${industryLabel} / ${profile.address || ""}）
特徴: ${(profile.features || "").slice(0, 320)}
主力・取扱: ${(profile.main_products || "").slice(0, 320)}
顧客期待: ${(strategy.customer_expectations || "").slice(0, 160)}
選ばれる理由: ${(strategy.reason_to_choose || "").slice(0, 160)}

【出力JSON（必ず ${noMappingGuide} の計${expectedCount}件）】
{"topics":[{"no":${firstNo},"m":${firstMonth},"s":"主役(10字以内・重複禁止)","t":"視聴者が得して行きたくなる具体タイトル(28字以内)","a":"狙う視聴者(12字以内)"}]}`;

  const bpStage = firstMonth <= 6 ? "blueprint_half1" : "blueprint_half2";
  const startedAt = Date.now();
  let res;
  let data = {};
  try {
    res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: MODEL_GENERATE,
        reasoning: { effort: "none" },
        max_output_tokens: 2000,
        text: { format: { type: "json_object" } },
        input: prompt
      }),
      signal: AbortSignal.timeout(22000)
    });
    data = await res.json().catch(() => ({}));
  } catch (err) {
    await recordAiUsageSafe({
      ...(usageCtx || {}),
      stage: bpStage,
      model: MODEL_GENERATE,
      data: null,
      durationMs: Date.now() - startedAt,
      success: false,
      httpStatus: 0,
      errorMessage: String(err?.message || "request_failed")
    });
    throw err;
  }

  await recordAiUsageSafe({
    ...(usageCtx || {}),
    stage: bpStage,
    model: MODEL_GENERATE,
    data,
    responseHeaders: res.headers,
    durationMs: Date.now() - startedAt,
    success: res.ok,
    httpStatus: res.status,
    errorMessage: res.ok ? "" : (data?.error?.message || `HTTP ${res.status}`)
  });

  if (!res.ok) {
    throw new Error(data?.error?.message || `OpenAI API error (HTTP ${res.status})`);
  }
  const text = extractOpenAiText(data);
  const parsed = safeParseJsonObject(text);
  if (!parsed) {
    throw new Error(`${periodLabel}の企画設計図JSONを解析できませんでした。`);
  }
  const rawTopics = Array.isArray(parsed.topics) ? parsed.topics : [];
  const byNo = {};
  for (let i = 0; i < rawTopics.length; i++) {
    const item = rawTopics[i] || {};
    const parsedNo = Number(item.no || item.plan_no);
    const no = allowedNoSet.has(parsedNo) ? parsedNo : orderedNos[i];
    if (no && allowedNoSet.has(no)) {
      byNo[no] = {
        plan_no: no,
        month: Math.floor((no - 1) / 4) + 1,
        slot: ((no - 1) % 4) + 1,
        theme_title: String(item.t || item.theme_title || "").trim().slice(0, 80),
        main_subject: String(item.s || item.main_subject || "").trim().slice(0, 80),
        audience: String(item.a || item.audience || "").trim().slice(0, 60),
        angle: String(item.t || item.theme_title || "").trim().slice(0, 120)
      };
    }
  }
  return byNo;
}

async function generateAnnual48BlueprintWithOpenAi(apiKey, profile, year, characterName = "ご縁ガール", half = 0, avoidTopics = [], usageCtx = null, quarter = 0, customMonths = null) {
  if (Array.isArray(customMonths) && customMonths.length > 0) {
    const cleanMonths = [...new Set(customMonths.map(Number).filter((m) => Number.isInteger(m) && m >= 1 && m <= 12))];
    if (cleanMonths.length > 0) {
      return generateHalfYearBlueprintWithOpenAi(apiKey, profile, year, characterName, cleanMonths[0], cleanMonths[cleanMonths.length - 1], avoidTopics, usageCtx, cleanMonths);
    }
  }
  if (quarter >= 1 && quarter <= 4) {
    const startM = (quarter - 1) * 3 + 1;
    const endM = startM + 2;
    return generateHalfYearBlueprintWithOpenAi(apiKey, profile, year, characterName, startM, endM, avoidTopics, usageCtx);
  }
  if (half === 1) {
    return generateHalfYearBlueprintWithOpenAi(apiKey, profile, year, characterName, 1, 6, [], usageCtx);
  }
  if (half === 2) {
    return generateHalfYearBlueprintWithOpenAi(apiKey, profile, year, characterName, 7, 12, avoidTopics, usageCtx);
  }
  const firstHalf = await generateHalfYearBlueprintWithOpenAi(apiKey, profile, year, characterName, 1, 6, [], usageCtx);
  const secondHalf = await generateHalfYearBlueprintWithOpenAi(apiKey, profile, year, characterName, 7, 12, Object.values(firstHalf), usageCtx);
  return Object.assign({}, firstHalf, secondHalf);
}

async function generateSinglePlanWithOpenAi(apiKey, profile, year, month, slotIndex, characterName = "ご縁ガール", assignedTopic = null, existingTitles = [], usageCtx = null) {
  const strategy = resolveEffectiveStrategy(profile, profile.plan_industry, profile.plan_industry_other);
  const industryLabel = strategy.sub_category
    ? `${strategy.industry_label} ＞ ${strategy.sub_category}`
    : strategy.industry_label;
  const charLabel = String(characterName || "ご縁ガール").trim();

  const photoInfo = profile.registered_photos.length > 0
    ? profile.registered_photos.join(" / ")
    : "店舗登録の縦型9:16写真（外観・内観・看板商品・利用シーン）";

  const seasonHint = MONTH_SEASONS[month] || `${month}月の季節感`;
  const spec = strategy.slots[slotIndex] || strategy.slots[0];
  const topicBlock = assignedTopic && assignedTopic.theme_title
    ? `\n【★★★ この1本に割り当てられた固有テーマ（年間48種類・重複ゼロ設計図より・必ずこの主役と引きのあるタイトル方向性で作ること。定型文『〇〇で出会う〜』の使い回し禁止） ★★★】\n- 固有テーマ: ${assignedTopic.theme_title}\n- この動画の主役: ${assignedTopic.main_subject}\n- 狙う相手: ${assignedTopic.audience || spec.audience}\n- 切り口: ${assignedTopic.angle || spec.angle}\n`
    : "";
  const dedupeBlock = Array.isArray(existingTitles) && existingTitles.length > 0
    ? `\n【重複禁止：すでに他月・他枠で採用済みの企画タイトル（これらと同じ主役・同じ設備・同じ切り口の使い回しは絶対禁止）】\n${existingTitles.slice(-28).map((t) => `・${t}`).join("\n")}\n`
    : "";

  const becauseSingleBlock = buildBecauseMatrixPromptBlock(profile, slotIndex, month);
  const useRetailEngine = isRetailIndustry(profile.plan_industry) &&
    Array.isArray(profile.retail_products) &&
    profile.retail_products.some((p) => p && String(p.name || "").trim());

  const prompt = useRetailEngine
    ? buildRetailSinglePlanPrompt({
        profile,
        year,
        month,
        slotIndex,
        characterName: charLabel,
        assignedTopic,
        existingTitles,
        seasonHint
      })
    : `あなたは「動画を48本考える作家」ではなく、**店舗ごとにSNS推薦を獲得し、来店客を増やすための戦略を考え続けるSNSグロース戦略AI**です。
企画の面白さを評価するのではなく、**①SNS推薦獲得（発見タブ・おすすめ・AI検索で届く設計）**と**②来店獲得（店舗に興味を持ち実際の来店行動につながる設計）**の2つだけを目的として、${year}年${month}月・第${slotIndex + 1}本の戦略と14工程動画構成を純粋なJSONのみで設計してください。
${becauseSingleBlock}

【★★★ 最重要：全48本すべてに必ず設計する7項目（growth_strategy） ★★★】
まず以下の7項目を具体的・検証可能に設計し、その7項目を実現する手段として40秒構成・画像4枚・台本・字幕・キャプション・ハッシュタグを作ること：
1. target_viewer（狙う視聴者：属性・生活シーン・居住/移動エリアまで具体化）
2. target_interest（狙う興味・関心：視聴者がSNSで普段見ている・検索している関心クラスタ）
3. ai_algorithm_basis（SNSのAIに評価されると考える根拠：地域×業種×具体商品×行動シグナルの一貫性など）
4. engagement_triggers（視聴・保存・シェアを促す要素：冒頭2秒維持・保存理由・誰へシェアしたくなるか）
5. store_interest_reason（店舗に興味を持たせる理由：スーパーや他店ではなくこの店ならではの具体価値）
6. visit_conversion_mechanism（来店につなげる仕掛け：迷わない目印・来店タイミング・店頭での具体行動）
7. post_verification_metrics（投稿後に検証する指標：公開データで確認できるいいね/コメント/反応傾向と次回の判断基準）

【ご縁ガール動画の制作仕様（運営側14工程へそのまま連携）】
- 店舗が登録した **縦型 9:16 の静止画像4枚** に、担当ご縁ガールキャラクター **「${charLabel}」** の画像を合体（合成）し、動画化（Seedance 1.5 Pro）＋ 1本結合（40秒・各10秒）＋ テロップ ＋ 2秒サムネイル ＋ BGM ＋ **${charLabel}のキャラクター音声** ＋ キャプション ＋ ハッシュタグ を生成する仕組みです。
- したがって：
  1) **images（画像1〜4）** は、縦型9:16の店舗写真の上にキャラクター「${charLabel}」を合体して案内しやすい具体的な写真指定にすること。
  2) **narration** は、運営側の音声生成工程で「${charLabel}」がそのまま読み上げる **キャラクター語りかけセリフ（40秒・約180〜220文字）** にすること（事務的な宣伝文や免責文言を入れない）。
  3) **subtitles** は、冒頭2秒サムネイル＆テロップ工程にそのまま使える見やすい4シーン分テロップにすること。
  4) **caption / hashtags** は、AI検索(GEO)＆SNS推薦に選ばれる構成にし、#ご縁ガール および #${charLabel.replace(/\s+/g, "")} を自然に含めること。

【★★★ 最重要：無価値な事務表現・嘘情報・一般豆知識の完全禁止 ★★★】
- **「店頭で表示を確認しよう」「陳列を見てみよう」「葉と束を見てみよう」「袋の表示をチェック」「撮影時の入荷を確認」「紹介時〇〇円」のような視聴者に何のベネフィットもない事務案内・メタ表現を絶対禁止**。
- 視聴者が思わず手を止め「美味しそう！得する！今すぐ試したい！週末に行きたい！」と感じる**具体的な体験・食べ方・選び方・親子や家族の笑顔・地域の穴場価値**を中心に構成すること。
- 下記の【確定済み店舗情報】にない **架空の設備（温泉・大浴場等）・嘘の駅名/徒歩分数・嘘の価格** は創作しないこと（一方で、季節の旬・美味しい食べ方・買い物の楽しみ方・来店シーンは積極的に具体的に提案すること）。
- **「〇選」「TOP5」「まとめ」・スーパーでも通用する一般豆知識・ネガティブ口コミの直接言及** は完全禁止。必ず **1動画＝1つの店舗固有体験** を深掘りし、来店価値へつなげること。

【この店舗専用のオーダーメイドSNS戦略（${industryLabel}）】
- 店舗の独自性・強み: ${strategy.unique_strengths || profile.features || "店舗固有の強み"}
- お客様がこのSNSに期待すること: ${strategy.customer_expectations || "見て役に立ち保存・来店したくなる店舗固有のリアル情報"}
- 他店ではなくこの店舗が選ばれる理由: ${strategy.reason_to_choose || "立地・商品・体験の明確な優位性"}
- 口コミで実際に褒められているリアルな強み: ${strategy.review_praise_points || "利用者の満足度が高い具体的なポイント"}
- 口コミや検索で見られる不安・疑問（動画で先回り解消）: ${strategy.review_concerns_to_solve || "初利用時のアクセス・料金・雰囲気の不安"}
- 戦略の核心: ${strategy.headline}
- ターゲット・興味・商圏構造: ${strategy.audience_structure}
- AI（SNS推薦アルゴリズム＆AI検索/GEO）に選ばれる鉄則: ${strategy.ai_selection_rules}
- 人（視聴者）に選ばれる鉄則: ${strategy.human_selection_rules}

【この動画の役割（厳守）】
- 戦略枠: ${spec.tag}
- 狙う相手: ${assignedTopic?.audience || spec.audience}
- 切り口: ${assignedTopic?.angle || spec.angle}
- 対象月の季節性（${month}月）: ${seasonHint}
${topicBlock}${dedupeBlock}

【確定済み店舗情報（ここに記載された事実のみを使用すること）】
店舗名: ${profile.store_name} / 業種: ${industryLabel} / 所在地: ${profile.address || "未入力"} / 担当キャラ: ${charLabel}
公式HP: ${profile.official_url || "未入力"} / Googleマップ: ${profile.google_maps_url || "未入力"} / SNS: ${(Array.isArray(profile.sns_urls) && profile.sns_urls.length > 0 ? profile.sns_urls.join(" , ") : profile.sns_url) || "未入力"}
特徴・設備・アクセス: ${profile.features || "未入力"}
主力商品・サービス: ${profile.main_products || "未入力"}
価格・料金帯: ${profile.price_range || "未入力"}
想定顧客: ${profile.target_customers || "未入力"}
季節・イベント: ${profile.seasonal_events || "未入力"}
登録写真メモ: ${photoInfo}

【出力JSONスキーマ（純粋なJSONのみ）】
{
  "strategy_tag": "${spec.tag}",
  "target_audience": "${spec.audience}",
  "growth_strategy": {
    "target_viewer": "1. 狙う視聴者（属性・生活シーン・エリアまで具体化）",
    "target_interest": "2. 狙う興味・関心（SNS上の関心クラスタ・検索語）",
    "ai_algorithm_basis": "3. SNSのAIに評価されると考える根拠",
    "engagement_triggers": "4. 視聴・保存・シェアを促す要素（冒頭2秒維持・保存理由・シェア動機）",
    "store_interest_reason": "5. 店舗に興味を持たせる理由（他店にはない具体価値）",
    "visit_conversion_mechanism": "6. 来店につなげる仕掛け（目印・来店タイミング・行動喚起）",
    "post_verification_metrics": "7. 投稿後に検証する指標（公開反応指標と判断基準）"
  },
  "title": "冒頭2秒サムネイル＆フックが効いた具体的な動画タイトル（事実のみ）",
  "purpose": "SNS推薦獲得と来店獲得の狙い（1文）",
  "summary": "企画の概要（${charLabel}がどう案内するか含め2文）",
  "story_40s": "0-10秒(視聴維持フック):... / 10-20秒(興味喚起):... / 20-30秒(店舗固有価値):... / 30-40秒(保存・シェア・来店仕掛け):...",
  "images": ["画像1(縦9:16・0-10秒・${charLabel}合体用構図)", "画像2(縦9:16・10-20秒・${charLabel}合体用構図)", "画像3(縦9:16・20-30秒・${charLabel}合体用構図)", "画像4(縦9:16・30-40秒・${charLabel}合体用構図)"],
  "required_materials": "店舗に用意してもらう縦型9:16写真4枚の具体的リスト",
  "narration": "${charLabel}が視聴者に明るく話しかけて案内する40秒音声セリフ原稿（約180〜210文字・事実のみ）",
  "subtitles": "テロップ工程用の画面字幕（4シーン分・保存したくなる事実情報入り）",
  "caption": "SNS投稿用キャプション（AI検索/GEO対応＋保存・来店行動喚起・事実のみ）",
  "hashtags": "#${profile.store_name.replace(/\s+/g, "")} #ご縁ガール #${charLabel.replace(/\s+/g, "")} など5〜6個"
}`;

  const planNo = (month - 1) * 4 + (slotIndex + 1);
  const startedAt = Date.now();
  let res;
  let data = {};
  try {
    res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: MODEL_GENERATE,
        reasoning: { effort: "none" },
        max_output_tokens: 2800,
        input: prompt,
        text: { format: { type: "json_object" } }
      }),
      signal: AbortSignal.timeout(20000)
    });
    data = await res.json().catch(() => ({}));
  } catch (err) {
    await recordAiUsageSafe({
      ...(usageCtx || {}),
      stage: "plan_generate",
      model: MODEL_GENERATE,
      data: null,
      durationMs: Date.now() - startedAt,
      success: false,
      httpStatus: 0,
      month,
      planNo,
      errorMessage: String(err?.message || "request_failed")
    });
    throw err;
  }

  await recordAiUsageSafe({
    ...(usageCtx || {}),
    stage: "plan_generate",
    model: MODEL_GENERATE,
    data,
    responseHeaders: res.headers,
    durationMs: Date.now() - startedAt,
    success: res.ok,
    httpStatus: res.status,
    month,
    planNo,
    errorMessage: res.ok ? "" : (data?.error?.message || `HTTP ${res.status}`)
  });

  if (!res.ok) {
    throw new Error(data?.error?.message || `OpenAI API error (HTTP ${res.status})`);
  }

  const text = extractOpenAiText(data);
  const parsed = safeParseJsonObject(text);
  if (!parsed) {
    throw new Error(`${month}月#${slotIndex + 1}の企画JSONを解析できませんでした。`);
  }
  return normalizePlanItem(parsed || {}, month, slotIndex, spec);
}

async function generateSinglePlanWithRetry(apiKey, profile, year, month, slotIndex, characterName = "ご縁ガール", assignedTopic = null, existingTitles = [], usageCtx = null) {
  const baseRetry = Math.max(0, Number(usageCtx?.retryCount || 0));
  try {
    return await generateSinglePlanWithOpenAi(
      apiKey,
      profile,
      year,
      month,
      slotIndex,
      characterName,
      assignedTopic,
      existingTitles,
      usageCtx ? { ...usageCtx, retryCount: baseRetry } : null
    );
  } catch (err) {
    // 稀なOpenAI遅延・一時タイムアウト時はサーバー内で即1回再試行（リトライも別リクエストとして記録）
    return await generateSinglePlanWithOpenAi(
      apiKey,
      profile,
      year,
      month,
      slotIndex,
      characterName,
      assignedTopic,
      existingTitles,
      usageCtx ? { ...usageCtx, retryCount: baseRetry + 1 } : null
    );
  }
}

async function generateMonthPlansWithOpenAi(apiKey, profile, year, month, characterName = "ご縁ガール", blueprintByNo = null, existingTitles = [], usageCtx = null) {
  return Promise.all(
    [0, 1, 2, 3].map((slotIdx) => {
      const planNo = (month - 1) * 4 + (slotIdx + 1);
      const assigned = blueprintByNo ? blueprintByNo[planNo] || null : null;
      return generateSinglePlanWithRetry(apiKey, profile, year, month, slotIdx, characterName, assigned, existingTitles, usageCtx);
    })
  );
}

async function reviseSinglePlanWithOpenAi(apiKey, profile, existingItem, revisionNote, usageCtx = null) {
  const industryLabel = profile.plan_industry === "その他" && profile.plan_industry_other
    ? `その他（${profile.plan_industry_other}）`
    : profile.plan_industry;

  const prompt = `あなたはショート動画（40秒・画像4枚×10秒）の企画構成作家です。
店舗様から以下の「修正希望」が届きました。現在の企画をベースに、修正希望を100%反映した新しい企画1本をJSONで出力してください。

【店舗情報】
- 店舗名: ${profile.store_name}
- 業種分類: ${industryLabel}
- 所在地: ${profile.address || "未入力"}
- 店舗の特徴: ${profile.features || "未入力"}
- 主力商品・サービス: ${profile.main_products || "未入力"}
- 価格・料金: ${profile.price_range || "未入力"}

【現在の企画（企画番号 #${existingItem.plan_no} / ${existingItem.month}月）】
- タイトル: ${existingItem.title}
- 目的: ${existingItem.purpose}
- 概要: ${existingItem.summary}
- 40秒構成: ${existingItem.story_40s}
- 画像1〜4: ${JSON.stringify(existingItem.images)}
- 必要素材: ${existingItem.required_materials}
- ナレーション: ${existingItem.narration}
- 画面字幕: ${existingItem.subtitles}
- SNSキャプション: ${existingItem.caption}
- ハッシュタグ: ${existingItem.hashtags}

【店舗様からの修正希望】
${revisionNote}

【出力JSONスキーマ（純粋なJSONのみ）】
{
  "growth_strategy": {
    "target_viewer": "1. 狙う視聴者",
    "target_interest": "2. 狙う興味・関心",
    "ai_algorithm_basis": "3. SNSのAIに評価されると考える根拠",
    "engagement_triggers": "4. 視聴・保存・シェアを促す要素",
    "store_interest_reason": "5. 店舗に興味を持たせる理由",
    "visit_conversion_mechanism": "6. 来店につなげる仕掛け",
    "post_verification_metrics": "7. 投稿後に検証する指標"
  },
  "title": "",
  "purpose": "",
  "summary": "",
  "story_40s": "",
  "images": ["画像1", "画像2", "画像3", "画像4"],
  "required_materials": "",
  "narration": "",
  "subtitles": "",
  "caption": "",
  "hashtags": ""
}`;

  const startedAt = Date.now();
  let res;
  let data = {};
  try {
    res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: MODEL_GENERATE,
        reasoning: { effort: "none" },
        input: prompt,
        text: { format: { type: "json_object" } }
      }),
      signal: AbortSignal.timeout(20000)
    });
    data = await res.json().catch(() => ({}));
  } catch (err) {
    await recordAiUsageSafe({
      ...(usageCtx || {}),
      stage: "plan_revise",
      model: MODEL_GENERATE,
      data: null,
      durationMs: Date.now() - startedAt,
      success: false,
      httpStatus: 0,
      month: existingItem?.month ?? null,
      planNo: existingItem?.plan_no ?? null,
      errorMessage: String(err?.message || "request_failed")
    });
    throw err;
  }

  await recordAiUsageSafe({
    ...(usageCtx || {}),
    stage: "plan_revise",
    model: MODEL_GENERATE,
    data,
    responseHeaders: res.headers,
    durationMs: Date.now() - startedAt,
    success: res.ok,
    httpStatus: res.status,
    month: existingItem?.month ?? null,
    planNo: existingItem?.plan_no ?? null,
    errorMessage: res.ok ? "" : (data?.error?.message || `HTTP ${res.status}`)
  });

  if (!res.ok) {
    throw new Error(data?.error?.message || `OpenAI API error (HTTP ${res.status})`);
  }
  const text = extractOpenAiText(data);
  const parsed = safeParseJsonObject(text);
  if (!parsed) throw new Error("修正案のJSONを解析できませんでした。");
  const updated = normalizePlanItem(parsed, existingItem.month, (existingItem.slot_in_month || 1) - 1);
  updated.plan_no = existingItem.plan_no;
  updated.review_status = "unreviewed";
  updated.revision_note = "";
  updated.last_revision_request = revisionNote;
  updated.edited_by_store = true;
  return updated;
}

// 紹介店（無料プラン：3本枠）向け：選ばれる理由（5つの切り口）から40秒・画像4枚構成の動画台本3本をAI生成
async function generateFreeScriptsWithOpenAi(apiKey, profile, usageCtx = null) {
  const becauseBlock = buildBecauseMatrixPromptBlock(profile?.because_matrix);
  const storeName = String(profile?.store_name || "").trim() || "当店";
  const industry = String(profile?.plan_industry || "その他").trim();
  const address = String(profile?.address || "").trim();
  const features = String(profile?.features || "").trim();
  const mainProducts = String(profile?.main_products || "").trim();

  const prompt = `あなたは地域密着型ショート動画（TikTok・Instagramリール・YouTubeショート）の専門ディレクターです。
以下の施設・店舗について、「AIにも選ばれ、人にも選ばれる」40秒ショート動画（縦型9:16の写真4枚 × 各10秒、ご縁ガールキャラクターが紹介）の**動画台本を3本分**作成してください。

【厳守ルール】
1. チラシ的・宣伝臭い売り込み連発を禁止し、視聴者が「知れてよかった！行ってみたい！保存したい！」と思う1動画＝1テーマの深掘り構成にすること。
2. 確認できていない設備・メニュー・駅名・徒歩分数・料金などの嘘情報（ハルシネーション）は絶対に創作しないこと。
3. ネガティブ表現（混雑・狭い・古い等）は使わず、ポジティブな安心案内へ変換すること。
4. 業種（${industry}）にふさわしい自然な言葉遣いにすること（例：神社仏閣で「商品」と言わず「見どころ・御朱印・授与品・ご利益」とする）。
5. 3本すべて異なる切り口（下の「選ばれる理由 5つの切り口」の上位3つを優先活用）にすること。

【店舗・施設情報】
- 名称: ${storeName}
- 業種: ${industry}
- 所在地: ${address || "未設定"}
- 特徴・強み: ${features || "未設定"}
- 代表メニュー・見どころ: ${mainProducts || "未設定"}
${becauseBlock ? `\n${becauseBlock}\n` : ""}

【出力JSONスキーマ（純粋なJSONのみ）】
{
  "scripts": [
    {
      "index": 1,
      "slot_title": "元にした選ばれる理由の切り口名",
      "title": "動画タイトル（25文字以内）",
      "purpose": "狙い・誰にどう喜ばれるか（60文字以内）",
      "hook_3sec": "冒頭3秒の引きつけフレーズ（25文字以内）",
      "scenes": [
        { "time": "0〜10秒", "photo_guide": "用意してほしい縦9:16写真①の具体指示", "narration": "キャラのセリフ（35〜50文字）", "telop": "画面テロップ（16文字以内）" },
        { "time": "10〜20秒", "photo_guide": "用意してほしい縦9:16写真②の具体指示", "narration": "キャラのセリフ（35〜50文字）", "telop": "画面テロップ（16文字以内）" },
        { "time": "20〜30秒", "photo_guide": "用意してほしい縦9:16写真③の具体指示", "narration": "キャラのセリフ（35〜50文字）", "telop": "画面テロップ（16文字以内）" },
        { "time": "30〜40秒", "photo_guide": "用意してほしい縦9:16写真④の具体指示", "narration": "キャラのセリフ（35〜50文字）", "telop": "画面テロップ（16文字以内）" }
      ],
      "caption": "SNS投稿用キャプション（120文字前後）",
      "hashtags": "#地域名 #施設名 #ご縁ガール など5〜8個"
    }
  ]
}`;

  const startedAt = Date.now();
  let res;
  let data = {};
  try {
    res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: MODEL_GENERATE,
        reasoning: { effort: "none" },
        input: prompt,
        text: { format: { type: "json_object" } }
      }),
      signal: AbortSignal.timeout(24000)
    });
    data = await res.json().catch(() => ({}));
  } catch (err) {
    await recordAiUsageSafe({
      ...(usageCtx || {}),
      stage: "free_scripts_3",
      model: MODEL_GENERATE,
      data: null,
      durationMs: Date.now() - startedAt,
      success: false,
      httpStatus: 0,
      errorMessage: String(err?.message || "request_failed")
    });
    throw err;
  }

  await recordAiUsageSafe({
    ...(usageCtx || {}),
    stage: "free_scripts_3",
    model: MODEL_GENERATE,
    data,
    responseHeaders: res.headers,
    durationMs: Date.now() - startedAt,
    success: res.ok,
    httpStatus: res.status,
    errorMessage: res.ok ? "" : (data?.error?.message || `HTTP ${res.status}`)
  });

  if (!res.ok) {
    throw new Error(data?.error?.message || `OpenAI API error (HTTP ${res.status})`);
  }
  const text = extractOpenAiText(data);
  const parsed = safeParseJsonObject(text);
  const rawList = Array.isArray(parsed?.scripts) ? parsed.scripts : [];
  if (rawList.length === 0) {
    throw new Error("動画台本のJSONを解析できませんでした。");
  }
  const defaultTimes = ["0〜10秒", "10〜20秒", "20〜30秒", "30〜40秒"];
  return rawList.slice(0, 3).map((item, idx) => {
    const rawScenes = Array.isArray(item?.scenes) ? item.scenes : [];
    const scenes = [0, 1, 2, 3].map((si) => {
      const sc = rawScenes[si] || {};
      return {
        time: String(sc.time || defaultTimes[si]).trim().slice(0, 20),
        photo_guide: String(sc.photo_guide || `縦型9:16写真 #${si + 1}`).trim().slice(0, 180),
        narration: String(sc.narration || "").trim().slice(0, 200),
        telop: String(sc.telop || "").trim().slice(0, 60)
      };
    });
    return {
      index: idx + 1,
      slot_title: String(item?.slot_title || `切り口 #${idx + 1}`).trim().slice(0, 80),
      title: String(item?.title || `${storeName} 紹介動画 #${idx + 1}`).trim().slice(0, 80),
      purpose: String(item?.purpose || "").trim().slice(0, 200),
      hook_3sec: String(item?.hook_3sec || "").trim().slice(0, 100),
      scenes,
      caption: String(item?.caption || "").trim().slice(0, 500),
      hashtags: String(item?.hashtags || "").trim().slice(0, 240)
    };
  });
}

function applyAdminIndustry(profile, verified) {
  if (!verified?.plan_industry) return profile;
  const ind = ALLOWED_INDUSTRIES.includes(verified.plan_industry) ? verified.plan_industry : "その他";
  return {
    ...profile,
    plan_industry: ind,
    plan_industry_other: ind === "その他" ? String(verified.plan_industry_other || "").trim().slice(0, 80) : ""
  };
}

export default async (request) => {
  const url = new URL(request.url);

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }

  // 運営管理画面向け：OpenAI API 利用実績・コスト集計（読み取り専用・管理者認証必須）
  if (request.method === "GET" && url.searchParams.get("mode") === "ai_usage_summary") {
    if (!hasValidAdminAuth(request)) {
      return json({ ok: false, error: "管理者認証が必要です。" }, 401);
    }
    try {
      const targetShopId = url.searchParams.get("shopId") || "";
      const rawYear = url.searchParams.get("year");
      const targetYear = rawYear && /^\d{4}$/.test(rawYear) ? Number(rawYear) : null;
      const summary = await loadAiUsageSummary({ shopId: targetShopId, year: targetYear });
      return json({ ok: true, ...summary }, 200);
    } catch (err) {
      return json({ ok: false, error: err?.message || "AI利用実績の取得に失敗しました。" }, 500);
    }
  }

  let body = null;
  if (request.method === "POST" || request.method === "PATCH") {
    const origin = request.headers.get("origin");
    if (origin && origin !== url.origin) {
      return json({ ok: false, error: "Forbidden origin" }, 403);
    }
    try {
      body = await request.json();
    } catch (_) {
      return json({ ok: false, error: "Invalid JSON" }, 400);
    }
  }

  // 店舗IDはクライアント入力を信用せず、認証済み店舗トークン（または正規の運営管理者プレビュー認証）からのみ特定する
  const token =
    request.headers.get("x-partner-token") ||
    url.searchParams.get("token") ||
    body?.token ||
    "";
  let verified = await resolvePartnerToken(token);
  if (!verified) {
    let adminShopId = request.headers.get("x-admin-shop-id") || url.searchParams.get("shopId") || "";
    if (!adminShopId && token) {
      const m = String(token).match(/^tok_shop_([a-z0-9]+)_/i);
      if (m) adminShopId = m[1].toUpperCase();
    }
    verified = await resolveAdminShopContext(request, adminShopId);
  }
  if (!verified) {
    return json({ ok: false, error: "店舗認証トークンが無効です。専用ログインURLから開き直してください。" }, 401);
  }

  const shopId = verified.shopId;
  const year = sanitizeYear(url.searchParams.get("year") || body?.year);
  const store = getAnnualPlanStore(request);
  const planKey = `plan:${shopId}:${year}`;
  const profileKey = `profile:${shopId}`;
  const freeScriptsKey = `free_scripts:${shopId}`;

  if (request.method === "GET") {
    try {
      const [planDoc, profileDoc, freeScriptsDoc] = await Promise.all([
        store.get(planKey, { type: "json" }).catch(() => null),
        store.get(profileKey, { type: "json" }).catch(() => null),
        store.get(freeScriptsKey, { type: "json" }).catch(() => null)
      ]);
      const baseAutoProfile = sanitizeProfile({
        store_name: verified.shopName,
        address: verified.address,
        official_url: verified.officialUrl || "",
        google_maps_url: verified.googleMapUrl || "",
        sns_url: verified.snsUrl || ""
      }, verified.shopName);
      const mergedProfile = profileDoc
        ? applyAdminIndustry({
            ...baseAutoProfile,
            ...profileDoc,
            official_url: profileDoc.official_url || baseAutoProfile.official_url,
            google_maps_url: profileDoc.google_maps_url || baseAutoProfile.google_maps_url,
            sns_url: profileDoc.sns_url || baseAutoProfile.sns_url
          }, verified)
        : applyAdminIndustry(baseAutoProfile, verified);
      const activeIndustry = mergedProfile?.plan_industry || verified.plan_industry || "その他";
      const activeIndustryOther = mergedProfile?.plan_industry_other || verified.plan_industry_other || "";
      const snsStrategy = resolveEffectiveStrategy(mergedProfile, activeIndustry, activeIndustryOther);
      return json({
        ok: true,
        shopId,
        shopName: verified.shopName,
        adminIndustry: {
          plan_industry: verified.plan_industry || "",
          plan_industry_other: verified.plan_industry_other || ""
        },
        snsStrategy,
        year,
        profile: mergedProfile,
        plan: planDoc || null,
        freeScripts: Array.isArray(freeScriptsDoc?.scripts) ? freeScriptsDoc.scripts : []
      }, 200);
    } catch (err) {
      return json({ ok: false, error: err?.message || "年間企画の取得に失敗しました。" }, 500);
    }
  }

  if (request.method === "POST") {
    const action = String(body?.action || "").trim();

    // 紹介店（無料プラン）は「STEP 2：選ばれる理由AI（5つの切り口）」「無料枠3本分の動画台本AI生成」と基本プロフィール/URL読取のみ利用可（年間48本企画生成は有料専用403）
    if (verified.tier === "free_referral") {
      const FREE_ALLOWED_ACTIONS = new Set([
        "save_profile",
        "lookup_urls",
        "generate_because_matrix",
        "save_because_matrix",
        "generate_free_scripts"
      ]);
      if (!FREE_ALLOWED_ACTIONS.has(action)) {
        return json({
          ok: false,
          code: "PAID_PLAN_REQUIRED",
          error: "年間48本AI動画企画の自動生成は有料登録（設置店プラン）専用です。紹介店（無料プラン）では「選ばれる理由AI（5つの切り口）」と無料動画3本分の台本生成をご利用いただけます。"
        }, 403);
      }
    }

    // SNS自動企画エンジン v2 (Phase 1): Feature Flag 制御下の独立アクション群
    if (action.startsWith("v2_")) {
      const v2Res = await handleV2Phase1Action({
        action,
        body,
        shopId,
        year,
        store,
        env: process.env,
        monthlyVideoRequests: Array.isArray(body?.monthly_video_requests) ? body.monthly_video_requests : []
      });
      if (v2Res) {
        return json(v2Res.payload, v2Res.status);
      }
    }

    if (action === "save_profile") {
      const savedProfile = await store.get(profileKey, { type: "json" }).catch(() => null);
      const mergedRaw = {
        ...(body?.profile || {}),
        because_matrix: body?.profile?.because_matrix !== undefined
          ? body.profile.because_matrix
          : (savedProfile?.because_matrix || null)
      };
      const profile = applyAdminIndustry(sanitizeProfile(mergedRaw, verified.shopName), verified);
      if (!profile.store_name) {
        return json({ ok: false, error: "店舗名を入力してください。" }, 400);
      }
      try {
        await store.setJSON(profileKey, profile);
        return json({ ok: true, shopId, profile }, 200);
      } catch (err) {
        return json({ ok: false, error: err?.message || "店舗情報の保存に失敗しました。" }, 500);
      }
    }

    if (action === "clear_plan") {
      if (body?.confirm !== true) {
        return json({ ok: false, error: "削除確認フラグ（confirm: true）が必要です。" }, 400);
      }
      try {
        await store.delete(planKey);
        return json({ ok: true, shopId, year, cleared: true }, 200);
      } catch (err) {
        return json({ ok: false, error: err?.message || "年間企画の削除に失敗しました。" }, 500);
      }
    }

    // 選ばれる理由AI（5つの切り口・ビコーズ）を自動生成して店舗プロファイルへ保存
    // ※ Instagramのみ・特徴未入力でも、店舗名・住所・SNSアカウントからWeb上の公開情報を横断調査して生成する
    if (action === "generate_because_matrix") {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) {
        return json({ ok: false, error: "サーバー環境変数 OPENAI_API_KEY が未設定です。" }, 503);
      }
      const savedProfile = await store.get(profileKey, { type: "json" }).catch(() => null);
      const mergedInput = applyAdminIndustry(
        sanitizeProfile({ ...(savedProfile || {}), ...(body?.profile || {}) }, verified.shopName),
        verified
      );
      if (!mergedInput.store_name && !mergedInput.official_url && !mergedInput.google_maps_url && !mergedInput.sns_url) {
        return json({
          ok: false,
          error: "店舗名またはURL（公式HP・Googleマップ・SNS）を1つ以上入力してください。"
        }, 400);
      }
      try {
        const usageCtx = {
          shopId,
          shopName: mergedInput.store_name || verified.shopName,
          year,
          retryCount: Math.max(0, Number(body?.retry_count || 0))
        };
        const prevTitles = Array.isArray(body?.previous_titles) && body.previous_titles.length > 0
          ? body.previous_titles
          : (Array.isArray(savedProfile?.because_matrix?.slots) ? savedProfile.because_matrix.slots.map((s) => s.title) : []);
        const genResult = await generateBecauseMatrixWithOpenAi(apiKey, mergedInput, MODEL_GENERATE, usageCtx, prevTitles);
        const becauseMatrix = genResult.because_matrix;
        const updatedProfile = {
          ...mergedInput,
          features: mergedInput.features || genResult.extracted_features || "",
          main_products: mergedInput.main_products || genResult.extracted_main_products || "",
          because_matrix: becauseMatrix,
          updated_at: new Date().toISOString()
        };
        await store.setJSON(profileKey, updatedProfile);
        return json({
          ok: true,
          shopId,
          profile: updatedProfile,
          because_matrix: becauseMatrix,
          web_sources: genResult.web_sources || []
        }, 200);
      } catch (err) {
        return json({ ok: false, error: err?.message || "選ばれる理由AI（5つの切り口）の生成に失敗しました。" }, 502);
      }
    }

    // 紹介店（無料プラン：3本枠）向け：5つの切り口から40秒・画像4枚構成の動画台本3本をAI生成
    if (action === "generate_free_scripts") {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) {
        return json({ ok: false, error: "サーバー環境変数 OPENAI_API_KEY が未設定です。" }, 503);
      }
      const savedProfile = await store.get(profileKey, { type: "json" }).catch(() => null);
      const mergedInput = applyAdminIndustry(
        sanitizeProfile({ ...(savedProfile || {}), ...(body?.profile || {}) }, verified.shopName),
        verified
      );
      try {
        const usageCtx = {
          shopId,
          shopName: mergedInput.store_name || verified.shopName,
          year,
          retryCount: Math.max(0, Number(body?.retry_count || 0))
        };
        const scripts = await generateFreeScriptsWithOpenAi(apiKey, mergedInput, usageCtx);
        await store.setJSON(freeScriptsKey, {
          shopId,
          scripts,
          updated_at: new Date().toISOString()
        });
        return json({ ok: true, shopId, freeScripts: scripts }, 200);
      } catch (err) {
        return json({ ok: false, error: err?.message || "無料動画台本（3本分）の生成に失敗しました。" }, 502);
      }
    }

    // 選ばれる理由AI（5つの切り口・優先順位・手直し内容）を保存
    if (action === "save_because_matrix") {
      const savedProfile = await store.get(profileKey, { type: "json" }).catch(() => null);
      const baseProfile = applyAdminIndustry(
        sanitizeProfile({ ...(savedProfile || {}), ...(body?.profile || {}) }, verified.shopName),
        verified
      );
      const sanitizedMatrix = sanitizeBecauseMatrix(body?.because_matrix);
      if (!sanitizedMatrix) {
        return json({ ok: false, error: "保存する5つの切り口データが不正です。" }, 400);
      }
      try {
        const updatedProfile = { ...baseProfile, because_matrix: sanitizedMatrix, updated_at: new Date().toISOString() };
        await store.setJSON(profileKey, updatedProfile);
        return json({ ok: true, shopId, profile: updatedProfile, because_matrix: sanitizedMatrix }, 200);
      } catch (err) {
        return json({ ok: false, error: err?.message || "選ばれる理由（5つの切り口）の保存に失敗しました。" }, 500);
      }
    }

    if (action === "lookup_urls") {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) {
        return json({ ok: false, error: "サーバー環境変数 OPENAI_API_KEY が未設定です。" }, 503);
      }
      const savedProfile = await store.get(profileKey, { type: "json" }).catch(() => null);
      const mergedInput = applyAdminIndustry(
        sanitizeProfile({ ...(savedProfile || {}), ...(body?.profile || {}) }, verified.shopName),
        verified
      );
      if (!mergedInput.store_name && !mergedInput.official_url && !mergedInput.google_maps_url && !mergedInput.sns_url) {
        return json({ ok: false, error: "店舗名またはURL（公式HP・Googleマップ・SNS）を1つ以上入力してください。" }, 400);
      }
      try {
        const stage = String(body?.stage || "all").trim();
        const usageCtx = {
          shopId,
          shopName: mergedInput.store_name || verified.shopName,
          year,
          retryCount: Math.max(0, Number(body?.retry_count || 0))
        };
        const result = await lookupStoreProfileFromUrls(apiKey, mergedInput, stage, body?.research || null, usageCtx);
        return json({ ok: true, shopId, ...result }, 200);
      } catch (err) {
        return json({ ok: false, error: err?.message || "URLからの店舗情報自動取得に失敗しました。" }, 502);
      }
    }

    if (action === "generate_blueprint") {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) {
        return json({ ok: false, error: "サーバー環境変数 OPENAI_API_KEY が未設定です。" }, 503);
      }
      const savedProfile = await store.get(profileKey, { type: "json" }).catch(() => null);
      const baseProfile = body?.profile
        ? sanitizeProfile({
            ...body.profile,
            because_matrix: body.profile.because_matrix !== undefined ? body.profile.because_matrix : (savedProfile?.because_matrix || null)
          }, verified.shopName)
        : (savedProfile || sanitizeProfile({ store_name: verified.shopName, address: verified.address }, verified.shopName));
      const profile = applyAdminIndustry(baseProfile, verified);
      if (!hasSufficientStoreInfo(profile)) {
        return json({
          ok: false,
          code: "INSUFFICIENT_INFO",
          error: "お店の業種・取扱商品・特徴が未確認のため、年間48本の企画設計を停止しました。Instagramのプロフィール文や取扱商品を「店舗情報を手動で補足」欄へ2〜3行コピペするか、公式HP／GoogleマップURLを登録して再度お試しください。"
        }, 422);
      }
      try {
        await store.setJSON(profileKey, profile);
        const half = Number(body?.half || 0);
        const quarter = Number(body?.quarter || 0);
        const requestedMonths = Array.isArray(body?.months)
          ? [...new Set(body.months.map(Number).filter((m) => Number.isInteger(m) && m >= 1 && m <= 12))]
          : null;
        const avoidTopics = Array.isArray(body?.avoid_topics) ? body.avoid_topics : [];
        const usageCtx = {
          shopId,
          shopName: profile.store_name || verified.shopName,
          year,
          retryCount: Math.max(0, Number(body?.retry_count || 0))
        };
        const blueprint = await generateAnnual48BlueprintWithOpenAi(apiKey, profile, year, verified.character || "ご縁ガール", half, avoidTopics, usageCtx, quarter, requestedMonths);
        return json({ ok: true, shopId, year, half, quarter, months: requestedMonths, blueprint }, 200);
      } catch (err) {
        return json({ ok: false, error: err?.message || "年間48種類の企画設計図の作成に失敗しました。" }, 502);
      }
    }

    if (action === "generate") {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) {
        return json({ ok: false, error: "サーバー環境変数 OPENAI_API_KEY が未設定です。" }, 503);
      }

      const existingPlan = await store.get(planKey, { type: "json" }).catch(() => null);
      const forceRegenerate = Boolean(body?.force_regenerate);
      const preserveEdited = body?.preserve_edited !== false;
      const requestedMonths = Array.isArray(body?.months)
        ? [...new Set(body.months.map(Number).filter((m) => Number.isInteger(m) && m >= 1 && m <= 12))].sort((a, b) => a - b)
        : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
      const isBatchCall = Array.isArray(body?.months) && requestedMonths.length < 12;

      if (
        !isBatchCall &&
        existingPlan &&
        Array.isArray(existingPlan.plans) &&
        existingPlan.plans.length === 48 &&
        !forceRegenerate
      ) {
        return json({
          ok: false,
          code: "ALREADY_EXISTS",
          error: `${year}年度の年間48本企画はすでに作成済みです。既存の編集内容を保護するため、上書き再生成は明示的な確認が必要です。`,
          plan: existingPlan
        }, 409);
      }

      const savedProfile = await store.get(profileKey, { type: "json" }).catch(() => null);
      const baseProfile = body?.profile
        ? sanitizeProfile({
            ...body.profile,
            because_matrix: body.profile.because_matrix !== undefined ? body.profile.because_matrix : (savedProfile?.because_matrix || null)
          }, verified.shopName)
        : (savedProfile || sanitizeProfile({ store_name: verified.shopName, address: verified.address }, verified.shopName));
      const profile = applyAdminIndustry(baseProfile, verified);

      if (!profile.store_name) {
        return json({ ok: false, error: "企画生成には店舗名が必要です。" }, 400);
      }
      if (!hasSufficientStoreInfo(profile)) {
        return json({
          ok: false,
          code: "INSUFFICIENT_INFO",
          error: "お店の業種・取扱商品・特徴が未確認のままでは質の高い企画が作れないため停止しました。Instagramのプロフィール文や取扱商品を「店舗情報を手動で補足」欄へ2〜3行コピペするか、公式HP／GoogleマップURLを登録して再度お試しください。"
        }, 422);
      }

      try {
        await store.setJSON(profileKey, profile);
        const blueprintByNo = body?.blueprint && typeof body.blueprint === "object" ? body.blueprint : null;
        const existingTitles = (existingPlan?.plans || [])
          .filter((p) => !requestedMonths.includes(Number(p.month)))
          .map((p) => `${p.month}月: ${p.title}`)
          .filter(Boolean);
        const usageCtx = {
          shopId,
          shopName: profile.store_name || verified.shopName,
          year,
          retryCount: Math.max(0, Number(body?.retry_count || 0))
        };
        const monthResults = await Promise.all(
          requestedMonths.map((m) =>
            generateMonthPlansWithOpenAi(apiKey, profile, year, m, verified.character || "ご縁ガール", blueprintByNo, existingTitles, usageCtx)
          )
        );
        const freshByNo = new Map(monthResults.flat().map((p) => [Number(p.plan_no), p]));
        const existingByNo = new Map((existingPlan?.plans || []).map((p) => [Number(p.plan_no), p]));

        // 既存企画とマージしつつ、店舗が編集・確認済み・修正希望を出した企画は絶対に無断上書きしない
        const mergedByNo = new Map(existingByNo);
        for (const [planNo, fresh] of freshByNo.entries()) {
          const old = existingByNo.get(planNo);
          if (
            old &&
            preserveEdited &&
            (old.edited_by_store || old.review_status === "approved" || old.review_status === "revision_requested")
          ) {
            mergedByNo.set(planNo, old);
          } else {
            mergedByNo.set(planNo, fresh);
          }
        }
        const generatedPlans = Array.from(mergedByNo.values()).sort((a, b) => a.plan_no - b.plan_no);

        const nowIso = new Date().toISOString();
        const snsStrategy = resolveEffectiveStrategy(profile, profile.plan_industry, profile.plan_industry_other);
        const planDoc = {
          shop_id: shopId,
          shop_name: profile.store_name,
          year,
          total_count: generatedPlans.length,
          sns_strategy: snsStrategy,
          profile_snapshot: profile,
          plans: generatedPlans,
          created_at: existingPlan?.created_at || nowIso,
          updated_at: nowIso
        };

        await store.setJSON(planKey, planDoc);
        return json({ ok: true, shopId, year, snsStrategy, plan: planDoc }, 200);
      } catch (err) {
        return json({ ok: false, error: err?.message || "AI年間企画の生成に失敗しました。" }, 502);
      }
    }

    if (action === "ai_revise_item") {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) {
        return json({ ok: false, error: "サーバー環境変数 OPENAI_API_KEY が未設定です。" }, 503);
      }
      const planNo = Number(body?.plan_no);
      const revisionNote = String(body?.revision_note || "").trim().slice(0, 1000);
      if (!Number.isInteger(planNo) || planNo < 1 || planNo > 48 || !revisionNote) {
        return json({ ok: false, error: "企画番号と修正内容を入力してください。" }, 400);
      }
      const existingPlan = await store.get(planKey, { type: "json" }).catch(() => null);
      if (!existingPlan || !Array.isArray(existingPlan.plans)) {
        return json({ ok: false, error: "対象の年間企画が見つかりません。" }, 404);
      }
      const idx = existingPlan.plans.findIndex((p) => Number(p.plan_no) === planNo);
      if (idx < 0) {
        return json({ ok: false, error: "指定された企画番号が見つかりません。" }, 404);
      }
      const profile = (await store.get(profileKey, { type: "json" }).catch(() => null)) ||
        existingPlan.profile_snapshot ||
        sanitizeProfile({ store_name: verified.shopName }, verified.shopName);

      try {
        const usageCtx = {
          shopId,
          shopName: profile.store_name || verified.shopName,
          year,
          retryCount: Math.max(0, Number(body?.retry_count || 0))
        };
        const revised = await reviseSinglePlanWithOpenAi(apiKey, profile, existingPlan.plans[idx], revisionNote, usageCtx);
        existingPlan.plans[idx] = revised;
        existingPlan.updated_at = new Date().toISOString();
        await store.setJSON(planKey, existingPlan);
        return json({ ok: true, shopId, year, item: revised, plan: existingPlan }, 200);
      } catch (err) {
        return json({ ok: false, error: err?.message || "AIによる企画修正に失敗しました。" }, 502);
      }
    }

    return json({ ok: false, error: "Unsupported action" }, 400);
  }

  if (request.method === "PATCH") {
    const planNo = Number(body?.plan_no);
    if (!Number.isInteger(planNo) || planNo < 1 || planNo > 48) {
      return json({ ok: false, error: "有効な企画番号（1〜48）を指定してください。" }, 400);
    }

    const existingPlan = await store.get(planKey, { type: "json" }).catch(() => null);
    if (!existingPlan || !Array.isArray(existingPlan.plans)) {
      return json({ ok: false, error: "年間企画がまだ作成されていません。" }, 404);
    }
    const idx = existingPlan.plans.findIndex((p) => Number(p.plan_no) === planNo);
    if (idx < 0) {
      return json({ ok: false, error: "指定された企画が見つかりません。" }, 404);
    }

    const current = existingPlan.plans[idx];
    const allowedStatus = new Set(["unreviewed", "approved", "revision_requested"]);
    const nextStatus = allowedStatus.has(body?.review_status) ? body.review_status : current.review_status;

    const updated = {
      ...current,
      review_status: nextStatus,
      revision_note: body?.revision_note !== undefined
        ? String(body.revision_note || "").trim().slice(0, 1000)
        : (current.revision_note || ""),
      edited_by_store: true,
      updated_at: new Date().toISOString()
    };

    const editableTextFields = [
      ["title", 160],
      ["purpose", 300],
      ["summary", 600],
      ["story_40s", 1000],
      ["required_materials", 500],
      ["narration", 1000],
      ["subtitles", 800],
      ["caption", 1200],
      ["hashtags", 500]
    ];
    for (const [field, maxLen] of editableTextFields) {
      if (body?.fields && body.fields[field] !== undefined) {
        updated[field] = String(body.fields[field] || "").trim().slice(0, maxLen);
      }
    }
    if (body?.fields && Array.isArray(body.fields.images)) {
      updated.images = [0, 1, 2, 3].map((i) =>
        String(body.fields.images[i] ?? current.images?.[i] ?? "").trim().slice(0, 300)
      );
    }

    existingPlan.plans[idx] = updated;
    existingPlan.updated_at = updated.updated_at;
    try {
      await store.setJSON(planKey, existingPlan);
      return json({ ok: true, shopId, year, item: updated, plan: existingPlan }, 200);
    } catch (err) {
      return json({ ok: false, error: err?.message || "企画の更新に失敗しました。" }, 500);
    }
  }

  return json({ ok: false, error: "Method not allowed" }, 405);
};
