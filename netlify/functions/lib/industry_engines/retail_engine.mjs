/**
 * 小売店・農産物直売所 専用の動画企画エンジン
 * (netlify/functions/lib/industry_engines/retail_engine.mjs)
 *
 * - 店舗が登録した「SNS動画の制作商品（商品名・特徴・アピールポイント・生産者・販売期間）」と
 *   「商品をアピールする切り口（複数）」をもとに、販売期間に合った重複ゼロの年間48本（12本×4回）を設計する。
 */

export const DEFAULT_RETAIL_ANGLES = [
  {
    id: "angle_product",
    name: "商品そのものの魅力",
    description: "旬の味・香り・食感・おすすめの食べ方や料理アレンジなど、商品そのものを食べたくなる切り口",
    enabled: true
  },
  {
    id: "angle_producer",
    name: "生産者・作り手紹介",
    description: "誰がどんな想いで育て・作っているか、地元の生産者や作り手の顔の見える安心感・ストーリー",
    enabled: true
  },
  {
    id: "angle_craft",
    name: "こだわり・製法",
    description: "育て方・朝採れの鮮度・手作り・無添加・地元食材へのこだわりなど品質の理由",
    enabled: true
  },
  {
    id: "angle_vs_supermarket",
    name: "スーパーとの違い",
    description: "大手スーパーでは味わえない鮮度・品種・価格・品揃え・直売所や専門店ならではの体験価値",
    enabled: true
  },
  {
    id: "angle_scene",
    name: "家族・地域の楽しみ方",
    description: "週末のお出かけ・親子での買い物・手土産・季節行事や今夜の食卓シーンでの楽しみ方",
    enabled: true
  }
];

export function isRetailIndustry(planIndustry) {
  const s = String(planIndustry || "").trim();
  return s === "農産物直売所" || s === "小売店";
}

export function sanitizeRetailProducts(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  for (let i = 0; i < rawList.length && out.length < 30; i++) {
    const item = rawList[i];
    if (!item || typeof item !== "object") continue;
    const name = String(item.name || "").trim().slice(0, 80);
    const features = String(item.features || "").trim().slice(0, 300);
    const appeal_points = String(item.appeal_points || "").trim().slice(0, 300);
    const has_producer_photo = Boolean(item.has_producer_photo);
    const producer_name = String(item.producer_name || item.producer || "").trim().slice(0, 80);
    const producer_location = String(item.producer_location || "").trim().slice(0, 120);
    const rawPhotoUrl = String(item.producer_photo_data_url || "").trim();
    const producer_photo_data_url =
      has_producer_photo && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]{1,900000}$/.test(rawPhotoUrl)
        ? rawPhotoUrl
        : "";
    const producer_photo_name = has_producer_photo && producer_photo_data_url
      ? String(item.producer_photo_name || "生産者写真.jpg").trim().slice(0, 120)
      : "";
    const producer = producer_name || String(item.producer || "").trim().slice(0, 120);
    const sales_period_note = String(item.sales_period_note || "").trim().slice(0, 80);
    if (!name && !features && !appeal_points && !producer) continue;

    const all_year = item.all_year !== false && (item.all_year === true || (!item.sales_start_month && !item.sales_end_month));
    const rawStart = Number(item.sales_start_month);
    const rawEnd = Number(item.sales_end_month);
    const sales_start_month = Number.isInteger(rawStart) && rawStart >= 1 && rawStart <= 12 ? rawStart : 1;
    const sales_end_month = Number.isInteger(rawEnd) && rawEnd >= 1 && rawEnd <= 12 ? rawEnd : 12;

    out.push({
      id: String(item.id || `prod_${i + 1}`).trim().slice(0, 48),
      name,
      features,
      appeal_points,
      producer,
      has_producer_photo,
      producer_name: has_producer_photo ? producer_name : "",
      producer_location: has_producer_photo ? producer_location : "",
      ...(producer_photo_data_url ? { producer_photo_data_url, producer_photo_name } : {}),
      all_year,
      sales_start_month: all_year ? 1 : sales_start_month,
      sales_end_month: all_year ? 12 : sales_end_month,
      sales_period_note
    });
  }
  return out;
}

export function sanitizeRetailAngles(rawList) {
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return DEFAULT_RETAIL_ANGLES.map((a) => ({ ...a }));
  }
  const out = [];
  for (let i = 0; i < rawList.length && out.length < 12; i++) {
    const item = rawList[i];
    if (!item || typeof item !== "object") continue;
    const name = String(item.name || "").trim().slice(0, 60);
    if (!name) continue;
    out.push({
      id: String(item.id || `angle_${i + 1}`).trim().slice(0, 48),
      name,
      description: String(item.description || "").trim().slice(0, 200),
      enabled: item.enabled !== false
    });
  }
  return out.length > 0 ? out : DEFAULT_RETAIL_ANGLES.map((a) => ({ ...a }));
}

export function isProductAvailableInMonth(product, month) {
  const m = Number(month);
  if (!product || !Number.isInteger(m) || m < 1 || m > 12) return false;
  if (product.all_year) return true;
  const start = Number(product.sales_start_month) || 1;
  const end = Number(product.sales_end_month) || 12;
  if (start <= end) {
    return m >= start && m <= end;
  }
  // 年またぎ（例：12月〜5月）
  return m >= start || m <= end;
}

export function formatProductPeriodLabel(product) {
  if (!product) return "";
  const base = product.all_year
    ? "通年"
    : `${product.sales_start_month || 1}月〜${product.sales_end_month || 12}月`;
  return product.sales_period_note ? `${base}（${product.sales_period_note}）` : base;
}

export function getAvailableProductsForMonth(products, month) {
  const valid = (Array.isArray(products) ? products : []).filter((p) => p && String(p.name || "").trim());
  const matched = valid.filter((p) => isProductAvailableInMonth(p, month));
  return matched.length > 0 ? matched : valid;
}

export function getActiveRetailAngles(angles) {
  const list = sanitizeRetailAngles(angles);
  const active = list.filter((a) => a.enabled);
  return active.length > 0 ? active : list;
}

function formatProductDetailLine(p, idx) {
  const parts = [
    `${idx + 1}. 【${p.name}】（販売期間: ${formatProductPeriodLabel(p)}）`
  ];
  if (p.has_producer_photo) {
    const pInfo = [
      p.producer_name ? `氏名:${p.producer_name}` : "",
      p.producer_location ? `産地・製造場所:${p.producer_location}` : ""
    ].filter(Boolean).join(" / ");
    parts.push(`生産者画像:【有り・生産者紹介動画OK】${pInfo ? `(${pInfo})` : ""}`);
  } else {
    parts.push("生産者画像:【無し・生産者紹介動画は禁止（商品/こだわり/スーパー比較等で企画）】");
  }
  if (p.features) parts.push(`特徴: ${p.features}`);
  if (p.appeal_points) parts.push(`アピールポイント: ${p.appeal_points}`);
  return parts.join(" ／ ");
}

export function buildRetailBlueprintPrompt({ profile, year, monthsList, avoidTopics = [], seasonTable = {} }) {
  const products = sanitizeRetailProducts(profile.retail_products).filter((p) => p.name);
  const angles = getActiveRetailAngles(profile.retail_angles);
  const monthCount = monthsList.length;
  const expectedCount = monthCount * 4;
  const periodLabel = monthsList.map((m) => `${m}月`).join("・");
  const noMappingGuide = monthsList.map((m) => `${m}月=no:${(m - 1) * 4 + 1}〜${m * 4}`).join(" / ");
  const firstMonth = monthsList[0] || 1;
  const firstNo = (firstMonth - 1) * 4 + 1;

  const perMonthCatalog = monthsList.map((m) => {
    const avail = getAvailableProductsForMonth(products, m);
    const seasonLabel = seasonTable[m] || `${m}月`;
    return `■ ${m}月（${seasonLabel}｜no:${(m - 1) * 4 + 1}〜${m * 4}）に動画化できる販売中商品：\n` +
      avail.map((p, i) => `  ${formatProductDetailLine(p, i)}`).join("\n");
  }).join("\n\n");

  const angleLines = angles.map((a, i) =>
    `${i + 1}. 【${a.name}】${a.description ? `：${a.description}` : ""}`
  ).join("\n");

  const avoidBlock = Array.isArray(avoidTopics) && avoidTopics.length > 0
    ? `\n【★★★ 絶対重複禁止リスト（他月で既に採用済みの企画：同じ商品×同じ切り口の再利用は絶対禁止） ★★★】\n${avoidTopics.map((x) => `・(${x.main_subject || x.s || ""}) ${x.theme_title || x.t || x.title || ""}`).join("\n")}\n`
    : "";

  return `あなたは小売店・農産物直売所 専門の **SNSグロース戦略AI（SNS推薦獲得＋来店獲得）** です。
店舗が実際に販売・動画制作を予定している【登録商品（販売期間つき）】と【商品アピール切り口】を掛け合わせ、${periodLabel}（毎月4本×${monthCount}ヶ月＝計${expectedCount}本｜${noMappingGuide}）の**販売期間厳守・重複ゼロの戦略設計図**をJSONのみで出力してください。

【★★★ 小売店専用・絶対厳守ルール ★★★】
1. **必ず各月の「販売中商品」の中から主役商品を選ぶこと**：
   - 販売期間外の商品をその月に割り当てることは**絶対禁止**。
   - 登録商品リストに存在しない架空の商品を勝手に創作することも**絶対禁止**。
2. **「商品 × 切り口」の掛け合わせ ＆ 生産者画像の有無の厳守**：
   - 登録商品（例：米・いちご・焼き芋・駄菓子・味噌・弁当）をバランスよく配分し、同じ商品が別月に再登場する場合も**必ず異なる切り口**に変え、同じ切り口・同じタイトルを二度と繰り返さないこと。
   - **生産者画像【有り】の商品**は、氏名・産地/製造場所を活かした**「生産者・作り手紹介」動画**を積極的に企画に含めること。
   - **生産者画像【無し】の商品**は、生産者の顔写真がないため**「生産者・作り手紹介」動画は絶対に企画しないこと**（商品そのものの魅力・こだわり/製法・スーパーとの違い・家族の楽しみ方など商品写真で制作できる切り口のみを使うこと）。
   - 同じ月（4本）の中で同じ商品を連続させず、できる限り多様な商品と切り口を組み合わせること。
3. **無価値な事務表現の完全禁止**：
   - 「店頭で表示を確認」「陳列を見てみよう」「葉と束を見てみよう」「袋の表示をチェック」「〇〇4選」「TOP5」「まとめ」は絶対禁止。
   - 必ず視聴者が「美味しそう！得する！買ってみたい！今度行ってみたい！」と感じる具体的なベネフィットをタイトルに込めること。

【★ この店舗で採用するアピール切り口（複数） ★】
${angleLines}

【★ 各月の販売中・動画制作対象商品（店舗登録済み一次情報） ★】
${perMonthCatalog}
${avoidBlock}
【店舗情報】
店名: ${profile.store_name}（${profile.plan_industry || "小売店"} / ${profile.address || ""}）
補足特徴: ${(profile.features || "").slice(0, 260)}

【出力JSON（必ず ${noMappingGuide} の計${expectedCount}件）】
{"topics":[{"no":${firstNo},"m":${firstMonth},"s":"主役商品名×切り口名(16字以内)","t":"視聴者が得して行きたくなる具体タイトル(28字以内)","a":"狙う視聴者(12字以内)"}]}`;
}

export function buildRetailSinglePlanPrompt({
  profile,
  year,
  month,
  slotIndex,
  characterName = "ご縁ガール",
  assignedTopic = null,
  existingTitles = [],
  seasonHint = ""
}) {
  const products = sanitizeRetailProducts(profile.retail_products).filter((p) => p.name);
  const availProducts = getAvailableProductsForMonth(products, month);
  const angles = getActiveRetailAngles(profile.retail_angles);
  const charLabel = String(characterName || "ご縁ガール").trim();

  // assignedTopic の主役から該当商品を優先特定
  const topicText = `${assignedTopic?.main_subject || ""} ${assignedTopic?.theme_title || ""}`;
  const matchedProduct = availProducts.find((p) => topicText.includes(p.name)) || availProducts[slotIndex % Math.max(1, availProducts.length)] || products[0];
  const allowedAngles = matchedProduct && !matchedProduct.has_producer_photo
    ? angles.filter((a) => !/生産者|作り手/.test(a.name))
    : angles;
  const effectiveAngles = allowedAngles.length > 0 ? allowedAngles : angles;
  const matchedAngle = effectiveAngles.find((a) => topicText.includes(a.name)) || effectiveAngles[slotIndex % Math.max(1, effectiveAngles.length)];

  const productBlock = availProducts.map((p, i) => formatProductDetailLine(p, i)).join("\n");
  const angleBlock = effectiveAngles.map((a, i) => `${i + 1}. 【${a.name}】${a.description ? `：${a.description}` : ""}`).join("\n");

  const producerDetailLine = matchedProduct?.has_producer_photo
    ? `- 生産者画像: 【有り】生産者紹介動画の制作可能（氏名: ${matchedProduct.producer_name || "地元生産者"} ／ 産地・製造場所: ${matchedProduct.producer_location || profile.address || "地元"}）`
    : `- 生産者画像: 【無し】（生産者の顔写真を使うカット・生産者紹介企画は禁止。商品・売り場・食べ方の写真4枚で構成すること）`;

  const focusProductBlock = matchedProduct
    ? `\n【★★★ この動画の主役商品（販売期間確認済み） ★★★】\n` +
      `- 商品名: ${matchedProduct.name}\n` +
      `- 販売期間: ${formatProductPeriodLabel(matchedProduct)}\n` +
      `${producerDetailLine}\n` +
      `- 特徴: ${matchedProduct.features || "店舗自慢の看板商品"}\n` +
      `- アピールポイント: ${matchedProduct.appeal_points || "鮮度・味・ここだけの価値"}\n` +
      `- 今回の切り口: 【${matchedAngle?.name || "商品そのものの魅力"}】${matchedAngle?.description ? `（${matchedAngle.description}）` : ""}\n`
    : "";

  const topicBlock = assignedTopic && assignedTopic.theme_title
    ? `\n【割り当てられた固有テーマ（重複ゼロ設計図より）】\n- 固有テーマ: ${assignedTopic.theme_title}\n- 主役×切り口: ${assignedTopic.main_subject}\n- 狙う視聴者: ${assignedTopic.audience || "地域の買い物客・ファミリー層"}\n`
    : "";

  const dedupeBlock = Array.isArray(existingTitles) && existingTitles.length > 0
    ? `\n【重複禁止：他月・他枠で採用済みのタイトル（同じ切り口・表現の使い回し禁止）】\n${existingTitles.slice(-24).map((t) => `・${t}`).join("\n")}\n`
    : "";

  return `あなたは小売店・農産物直売所 専門の **SNSグロース戦略AI** です。
**①SNS推薦獲得（発見タブ・おすすめ・AI検索で届く設計）**と**②来店獲得（店舗に興味を持ち実際の来店行動につながる設計）**の2つを目的として、${year}年${month}月・第${slotIndex + 1}本のショート動画企画（40秒・14工程連携＋7項目戦略）を純粋なJSONのみで設計してください。
${focusProductBlock}${topicBlock}
【★★★ 絶対厳守：全企画に必ず設計する7項目（growth_strategy） ★★★】
1. target_viewer（狙う視聴者：属性・生活シーン・エリアまで具体化）
2. target_interest（狙う興味・関心：普段SNSで見ている・検索している関心クラスタ）
3. ai_algorithm_basis（SNSのAIに評価されると考える根拠：地域名×小売/直売所×具体商品名×切り口の一貫性）
4. engagement_triggers（視聴・保存・シェアを促す要素：冒頭2秒フック・保存したくなる理由・シェア動機）
5. store_interest_reason（店舗に興味を持たせる理由：大手スーパーではなくこの店で買うべき根拠）
6. visit_conversion_mechanism（来店につなげる仕掛け：販売期間・買い時の目安・来店タイミング・店頭での楽しみ方）
7. post_verification_metrics（投稿後に検証する指標：公開データで確認する反応傾向と次回改善の判断基準）

【ご縁ガール動画の制作仕様（運営14工程へそのまま連携）】
- 店舗の **縦型 9:16 の静止画像4枚** に担当ご縁ガールキャラクター **「${charLabel}」** を合体し、40秒動画（各10秒）＋ テロップ ＋ 2秒サムネイル ＋ BGM ＋ **${charLabel}のキャラクター音声** ＋ キャプション ＋ ハッシュタグ を制作します。
- 登録されていない架空の商品・嘘の価格・嘘の設備は絶対に創作しないこと。
- 「店頭で表示を確認」「陳列を見てみよう」「葉と束を見てみよう」「〇〇4選」「まとめ」などの無価値な事務表現は絶対禁止。
- 主役商品の **特徴・アピールポイント・生産者・販売期間** と **今回の切り口** を、台本（narration）・画像4枚（images）・字幕（subtitles）へ具体的に落とし込むこと。

【${month}月に販売中の登録商品一覧（参考）】
${productBlock}

【店舗が選んだ切り口一覧】
${angleBlock}

【店舗情報】
- 店名: ${profile.store_name}（${profile.plan_industry || "小売店"}）
- 所在地: ${profile.address || "未設定"}
- 季節感: ${seasonHint || `${month}月`}
- 補足特徴: ${(profile.features || "").slice(0, 260)}
${dedupeBlock}
【出力JSON形式（純粋なJSONオブジェクト1件のみ・余計な前置き禁止）】
{
  "strategy_tag": "切り口名または主役商品×切り口（16字以内）",
  "target_audience": "狙う視聴者（20字以内）",
  "title": "視聴者が保存・来店したくなる具体タイトル（32字以内）",
  "purpose": "この動画でSNS推薦と来店を生む狙い（80字以内）",
  "summary": "40秒動画の全体概要（120字以内）",
  "story_40s": "0-10秒(フック): ... / 10-20秒(切り口深掘り): ... / 20-30秒(特徴・生産者・違い): ... / 30-40秒(来店行動): ...",
  "images": [
    "画像1（0〜10秒）：主役商品の魅力が一瞬で伝わる縦型9:16写真指定",
    "画像2（10〜20秒）：今回の切り口を伝える縦型9:16写真指定",
    "画像3（20〜30秒）：特徴・生産者・こだわりが伝わる縦型9:16写真指定",
    "画像4（30〜40秒）：店舗外観・売り場・来店したくなる縦型9:16写真指定"
  ],
  "required_materials": "店舗に準備してほしい写真・素材（具体的に）",
  "narration": "${charLabel}が40秒でそのまま読み上げる自然で親しみやすいセリフ（180〜220字・事務文言禁止）",
  "subtitles": "1: 冒頭2秒サムネ用インパクト字幕 / 2: 中盤字幕 / 3: 後半字幕 / 4: 来店案内字幕",
  "caption": "SNS投稿キャプション（販売期間・お店の魅力・来店案内・AI検索用キーワードを自然に含める）",
  "hashtags": "#ご縁ガール #${charLabel.replace(/\s+/g, "")} #地域名 #商品名 #直売所 ほか計8〜10個",
  "growth_strategy": {
    "target_viewer": "狙う視聴者",
    "target_interest": "狙う興味・関心",
    "ai_algorithm_basis": "SNSのAIに評価されると考える根拠",
    "engagement_triggers": "視聴・保存・シェアを促す要素",
    "store_interest_reason": "店舗に興味を持たせる理由",
    "visit_conversion_mechanism": "来店につなげる仕掛け",
    "post_verification_metrics": "投稿後に検証する指標"
  }
}`;
}
