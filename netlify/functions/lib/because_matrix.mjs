/**
 * 選ばれる理由AI（ビコーズ・フレームワーク）統合モジュール
 * ご縁ガール「①-0 年間48本動画企画」の上流で、大手競合では真似できない
 * 「この店舗固有の5つの切り口（第1〜第5優先）」を生成・正規化し、
 * 年間48本設計図および個別40秒動画台本プロンプトへ直結させる。
 */

import { recordAiUsageSafe } from "./ai-usage-tracker.mjs";

export const BECAUSE_PRIORITY_ROLES = {
  1: "毎月の主力動画（第1枠）・プロフィール固定・メイン看板",
  2: "季節・旬と掛け合わせる主力サブ動画（第2枠）・保存狙い",
  3: "特定ニーズ・こだわり層向け動画（第3枠）・新規開拓",
  4: "口コミ・AI検索(GEO)・よくある疑問解消動画（第4枠）",
  5: "作り手の想い・紹介/手土産・ファン化動画（第4枠ローテーション）"
};

export function sanitizeBecauseMatrix(raw) {
  if (!raw || typeof raw !== "object") return null;
  const rawSlots = Array.isArray(raw.slots) ? raw.slots : [];
  const slots = rawSlots
    .map((s, idx) => {
      if (!s || typeof s !== "object") return null;
      const priority = Math.min(5, Math.max(1, Number(s.priority) || (idx + 1)));
      const title = String(s.title || "").trim().slice(0, 60);
      const friction = String(s.friction || "").trim().slice(0, 260);
      const desired = String(s.desired || "").trim().slice(0, 260);
      const target = String(s.target || "").trim().slice(0, 220);
      const outcome = String(s.outcome || "").trim().slice(0, 260);
      const evidence = String(s.evidence || "").trim().slice(0, 300);
      const video_angle = String(s.video_angle || "").trim().slice(0, 220);
      // タイトルだけ・空欄・メタ表現（「〜の確認軸」）は無効扱いにして空データを保存させない
      if (!title || /確認軸$/.test(title)) return null;
      if (friction.length < 8 || target.length < 8 || outcome.length < 8 || evidence.length < 8) return null;
      return {
        id: String(s.id || `slot_${idx + 1}`).slice(0, 32),
        priority,
        title: title || `切り口${idx + 1}`,
        marketingRole: String(s.marketingRole || BECAUSE_PRIORITY_ROLES[priority] || "").trim().slice(0, 140),
        friction,
        desired,
        target,
        outcome,
        evidence,
        video_angle
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.priority - b.priority)
    .slice(0, 5)
    .map((s, idx) => ({ ...s, priority: idx + 1 }));

  if (slots.length === 0) return null;

  const unique_strengths = Array.isArray(raw.unique_strengths)
    ? raw.unique_strengths.map((x) => String(x || "").trim().slice(0, 180)).filter(Boolean).slice(0, 6)
    : [];

  return {
    major_competitor: String(raw.major_competitor || "").trim().slice(0, 180),
    unique_strengths,
    slots,
    updated_at: String(raw.updated_at || new Date().toISOString())
  };
}

function extractResponseText(data) {
  if (!data || typeof data !== "object") return "";
  if (typeof data.output_text === "string" && data.output_text.trim()) return data.output_text.trim();
  const outputs = Array.isArray(data.output) ? data.output : [];
  for (const item of outputs) {
    const contents = Array.isArray(item?.content) ? item.content : [];
    for (const c of contents) {
      if (typeof c?.text === "string" && c.text.trim()) return c.text.trim();
    }
  }
  return "";
}

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function searchBingRssQuick(query) {
  const url = `https://www.bing.com/search?format=rss&mkt=ja-JP&setlang=ja&q=${encodeURIComponent(query)}`;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(5500),
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "ja,en-US;q=0.9"
      }
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = [];
    for (const match of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
      const b = match[1];
      const title = decodeXmlEntities((b.match(/<title>([\s\S]*?)<\/title>/i) || [])[1]);
      const link = decodeXmlEntities((b.match(/<link>([\s\S]*?)<\/link>/i) || [])[1]);
      const snippet = decodeXmlEntities((b.match(/<description>([\s\S]*?)<\/description>/i) || [])[1]);
      if (title && link && !/login\.gov|accounts\.google|\/login/i.test(link)) {
        items.push({ title, url: link, snippet });
      }
    }
    return items;
  } catch (_) {
    return [];
  }
}

async function searchYahooQuick(query) {
  const url = `https://search.yahoo.co.jp/search?p=${encodeURIComponent(query)}&ei=UTF-8`;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(5500),
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "ja-JP,ja;q=0.9"
      }
    });
    if (!res.ok) return [];
    const html = await res.text();
    const items = [];
    const blocks = html.split(/class="sw-CardBase/i).slice(1, 10);
    for (const b of blocks) {
      const hrefMatch = b.match(/href="(https?:\/\/[^"]+)"/i);
      const titleMatch = b.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
      const descMatch = b.match(/class="[^"]*sw-Card__summary[^"]*"[^>]*>([\s\S]*?)<\/p>/i)
        || b.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
      const link = hrefMatch ? decodeXmlEntities(hrefMatch[1]) : "";
      const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : "";
      const snippet = descMatch ? decodeXmlEntities(descMatch[1]) : "";
      if (title && link && !link.includes("yahoo.co.jp/search") && !/login\.gov|\/login/i.test(link)) {
        items.push({ title, url: link, snippet });
      }
    }
    return items;
  } catch (_) {
    return [];
  }
}

async function fetchPublicPageTextQuick(targetUrl) {
  if (!targetUrl || !targetUrl.startsWith("https://")) return "";
  if (/instagram\.com|facebook\.com|x\.com|twitter\.com|google\.com\/maps|maps\.app\.goo\.gl|login\.gov/i.test(targetUrl)) return "";
  try {
    const res = await fetch(targetUrl, {
      signal: AbortSignal.timeout(5000),
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "ja,en;q=0.8"
      }
    });
    if (!res.ok) return "";
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (!ct.includes("text/html") && !ct.includes("text/plain")) return "";
    const html = (await res.text()).slice(0, 200_000);
    return decodeXmlEntities(
      html
        .replace(/<(script|style|noscript|nav|header|footer|svg|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
        .replace(/<[^>]+>/g, " ")
    ).slice(0, 900);
  } catch (_) {
    return "";
  }
}

// 店舗名・住所・InstagramアカウントID等からWeb上の公開情報を横断収集する
export async function fetchWebEvidenceForStore(profile) {
  const storeName = String(profile?.store_name || "").trim();
  const address = String(profile?.address || "").trim();
  const shortAddr = address.replace(/[0-9０-９\-－丁目番地号].*$/, "").trim();
  const snsList = Array.isArray(profile?.sns_urls) && profile.sns_urls.length > 0
    ? profile.sns_urls
    : (profile?.sns_url ? [profile.sns_url] : []);

  const snsHandles = snsList.map((u) => {
    try {
      const parsed = new URL(u);
      const seg = parsed.pathname.split("/").filter(Boolean)[0] || "";
      return seg.replace(/^@/, "");
    } catch (_) {
      return "";
    }
  }).filter((h) => h && !/^(p|reel|stories|explore|accounts|login|watch|channel|home)$/i.test(h));

  if (!storeName && snsHandles.length === 0) return { text: "", sources: [] };

  const q1 = shortAddr ? `${storeName} ${shortAddr}` : storeName;
  const q2 = shortAddr ? `${storeName} ${shortAddr} 口コミ 特徴` : `${storeName} 口コミ 特徴`;
  const q3 = snsHandles.length > 0 ? `${storeName} ${snsHandles[0]}` : `${storeName} Instagram`;

  const [y1, b1, b2, b3] = await Promise.all([
    searchYahooQuick(q1),
    searchBingRssQuick(q1),
    searchBingRssQuick(q2),
    searchBingRssQuick(q3)
  ]);

  const nameToken = storeName.replace(/株式会社|有限会社|合同会社|\s+/g, "").slice(0, 6);
  const seen = new Set();
  const merged = [];

  for (const item of [...y1, ...b1, ...b2, ...b3]) {
    if (!item.url || seen.has(item.url)) continue;
    const combined = `${item.title} ${item.snippet}`;
    const relevant = (nameToken && combined.includes(nameToken))
      || (snsHandles.length > 0 && combined.toLowerCase().includes(snsHandles[0].toLowerCase()));
    if (relevant) {
      seen.add(item.url);
      merged.push(item);
      if (merged.length >= 8) break;
    }
  }

  // 公式HPまたは上位の紹介記事（最大2件）の本文も取得
  const pageUrls = [];
  if (profile?.official_url) pageUrls.push(profile.official_url);
  for (const m of merged) {
    if (pageUrls.length >= 2) break;
    if (!pageUrls.includes(m.url) && !/instagram\.com|facebook\.com|x\.com|twitter\.com|map\.yahoo/i.test(m.url)) {
      pageUrls.push(m.url);
    }
  }

  const excerpts = await Promise.all(pageUrls.map(async (u) => ({ url: u, text: await fetchPublicPageTextQuick(u) })));

  const snippetBlock = merged
    .map((m, i) => `[${i + 1}] ${m.title}\nURL: ${m.url}\n概要: ${m.snippet}`)
    .join("\n\n");
  const pageBlock = excerpts
    .filter((e) => e.text)
    .map((e) => `【Webページ抜粋: ${e.url}】\n${e.text}`)
    .join("\n\n");

  const combinedText = [snippetBlock, pageBlock].filter(Boolean).join("\n\n").slice(0, 3200);
  return {
    text: combinedText,
    sources: merged.slice(0, 6).map((m) => ({ title: m.title, url: m.url }))
  };
}

export async function generateBecauseMatrixWithOpenAi(apiKey, profile, modelName = "gpt-6-luna", usageCtx = null) {
  const industryLabel = profile.plan_industry === "その他" && profile.plan_industry_other
    ? `その他（${profile.plan_industry_other}）`
    : (profile.plan_industry || "店舗・サービス");

  const customStrat = profile.custom_sns_strategy || {};
  const snsUrlsText = Array.isArray(profile.sns_urls) && profile.sns_urls.length > 0
    ? profile.sns_urls.join(" / ")
    : (profile.sns_url || "未登録");

  // Instagramのみ・特徴未入力でも確実に実在情報を拾うため、Web上の公開データを横断調査
  const webEvidence = await fetchWebEvidenceForStore(profile);
  const webEvidenceBlock = webEvidence.text
    ? `\n【★★★ Web横断調査で自動取得した実在データ（ニュース記事・マップ・SNS・紹介記事等） ★★★】\n${webEvidence.text}\n`
    : "";

  const prompt = `あなたは書籍『顧客を買う気にさせる ビコーズ・フレームワーク』の専門マーケティング戦略家であり、地域店舗のショート動画SNS戦略のトップコンサルタントです。
下記の【確定済み店舗情報】をもとに、**「大手競合（スーパー・量販店・大手チェーン・大型ホテル等）ではなく、あえてこのお店を選びたくなる5つの切り口（第1〜第5優先）」**を純粋なJSONのみで設計してください。

【★★★ 絶対厳守ルール（1つでも違反したら即失格） ★★★】
1. **すべての項目を必ず具体的な日本語文章で埋めること（空文字 "" や「〜の確認軸」のようなメタ表現は絶対禁止）**：
   - \`title\`, \`friction\`, \`desired\`, \`target\`, \`outcome\`, \`evidence\` の6項目すべてを、5つの切り口それぞれに必ず40〜95文字の具体的な文章で出力すること。1つでも空文字にしてはならない。
2. **【最重要・本質の不満（friction）を深掘りせよ／論理破綻は絶対禁止】**：
   - 大手競合（スーパー・量販店・チェーン店・大型ホテル等）は「品揃えの多さ」「1か所で何でも揃う利便性」「安さ」「営業時間の長さ」では圧倒的に強い。この現実を無視して「スーパーでは野菜と米と味噌を別々に探す羽目になる」のような**表面的な作業の不満や現実と真逆の嘘は絶対に書くな（即失格）**。
   - お客様が心の奥で本当に感じている**「大手競合の構造的な欠陥から生まれる本質のモヤモヤ」**を5つの別々の視点から突くこと：
     - **視点A（作り手の顔が見えない不安・味気なさ）**：大手の棚やチェーン店では誰がどんな思いで作ったか一切見えず、工業製品みたいで味気ない・子どもや家族に本当に安心して食べさせたいのに背景が分からないモヤモヤ → **地元の生産者・作り手本人や商品づくりの思いをご縁ガールが案内する動画**で違いをはっきり見せる！
     - **視点B（大量流通・効率化で失われた「本来の味・鮮度・質」）**：大手の流通やセントラルキッチンは日持ち・効率・規格優先のため、朝採れや作りたての本来の香り・甘み・感動が失われているモヤモヤ → **採れたて・作りたてのリアルな違いと一番美味しい楽しみ方を見せる動画**！
     - **視点C（大手の規格に乗らない「地元だけの本当に良いもの」と出会えない）**：大量納品できる大手メーカー品ばかりが並び、地元農家や地元店の本当に美味しい隠れた逸品が身近にあるのに知られないまま埋もれているモヤモヤ → **大手には絶対並ばない地元ならではの逸品と背景を紹介する動画**！
     - **視点D（買い物が「ただの面倒な作業・消費」になっている疲れ）**：大手の買い物は効率的だが無機質で、子どもは退屈・大人も作業感ばかりで心が動かないモヤモヤ → **地域の人との温かい交流や、親子でワクワクする体験（駄菓子・焼き芋・店頭の笑顔等）を見せる動画**！
     - **視点E（誰にも聞けない孤立感・いつものマンネリ）**：セルフレジやマニュアル接客では「今日一番の当たりはどれ？」「どう食べると一番美味しい？」と聞ける相手がおらず、いつも同じ選択でマンネリするモヤモヤ → **店主や作り手から「今日の本当のおすすめ・プロ直伝の楽しみ方」を教わる動画**！
   - ※上記の5視点をそのままコピペするのではなく、対象店舗の業種（${industryLabel}）と実在する商品・特徴に100%合わせて具体的に書き起こすこと。
   - 「安さ」「品揃え」「便利さ」「1か所で揃う」「安心と信頼」など、大手の方が勝つ一般論を切り口にすることも絶対禁止。
3. **この店舗固有の強みと業種特性から逆算すること**：
   - 下記の店舗情報（特徴・主力商品・口コミの強み等）にある具体的な強み（例：朝採れ地元野菜、旬の果物、地元農家の米、卵、駄菓子、生産者の思い、商品づくりの手間ひま、店主やキャラとの距離感、地域の交流拠点など）を5つの別々の切り口に昇華させること。
   - 存在しない架空の大型設備（書いていないのに温泉・個室等）や嘘の価格・駅名は作らないこと。ただし、店舗情報に書かれた商品・業種（${industryLabel}）・地域性から自然に導かれる「お客様の悩み（friction）」「理想状態（desired）」「理想顧客（target）」「約束できる成果（outcome）」「選ばれる根拠（evidence）」は必ず具体的かつ魅力的に言語化すること。
4. **ショート動画の台本にそのまま使える構造にすること**：
   - \`friction\`（顧客の洞察）：大手競合を利用していて感じるモヤモヤ・不満（ショート動画の冒頭3秒フックになる）。
   - \`desired\`（理想状態）：だからこそ手に入れたい、このお店ならではの体験。
   - \`target\`（誰に）：大手ではなく、あえてこのお店を選びたくなる具体的な理想の顧客像。
   - \`outcome\`（約束できる成果）：このお店を選ぶことで得られる嬉しい変化（「〜できる。」「〜を味わえる。」で終わる）。
   - \`evidence\`（信頼のビコーズ）：大手には真似できない、このお店固有の具体的な根拠（「〜ているから。」「〜があるから。」で終わる）。
5. **優先順位（1〜5位）の明確な役割分担**：
   - 第1優先：このお店の「メイン看板（フラッグシップ）」となる最も強い選ばれる理由。
   - 第2〜5優先：それぞれ異なる顧客の悩み・来店シーンを狙うサブの切り口。

【確定済み店舗情報】
- 店舗名: ${profile.store_name || "未入力"}
- 業種: ${industryLabel}
- 所在地: ${profile.address || "未入力"}
- 公式HP: ${profile.official_url || "未入力"}
- Googleマップ: ${profile.google_maps_url || "未入力"}
- SNS: ${snsUrlsText}
- コンセプト・特徴: ${profile.features || "未入力"}
- 主力商品・サービス: ${profile.main_products || "未入力"}
- 価格帯: ${profile.price_range || "未入力"}
- 想定顧客: ${profile.target_customers || "未入力"}
- 季節・イベント: ${profile.seasonal_events || "未入力"}
${customStrat.unique_strengths ? `- 既存調査の独自強み: ${customStrat.unique_strengths}` : ""}
${customStrat.review_praise_points ? `- 口コミで評価されている点: ${customStrat.review_praise_points}` : ""}
${webEvidenceBlock}

【出力JSONスキーマ（純粋なJSONのみ・slotsは必ずちょうど5件）】
{
  "extracted_features": "Web横断調査と店舗情報から分かった、このお店の特徴・強み・雰囲気の簡潔なまとめ（120〜260文字）",
  "extracted_main_products": "Web横断調査と店舗情報から分かった、主な取扱商品・メニュー・サービス（読点区切り・60〜180文字）",
  "major_competitor": "この店舗にとっての最大の大手競合・代替手段（例：大手スーパーや食品量販店 等）",
  "unique_strengths": [
    "大手競合には真似できない、この店舗固有の強み（ビコーズの種）1",
    "強み2",
    "強み3",
    "強み4",
    "強み5"
  ],
  "slots": [
    {
      "priority": 1,
      "title": "この店舗固有の強みを活かした切り口名（10〜22文字・末尾に『軸』）",
      "friction": "大手競合を利用していて感じるモヤモヤ・不満（40〜85文字）",
      "desired": "だからこそ手に入れたい、この店舗ならではの理想状態（40〜85文字）",
      "target": "大手ではなく、あえてこの店舗を選びたくなる理想の顧客像（35〜75文字）",
      "outcome": "この店舗を選ぶことで手に入る具体的な嬉しい変化・成果（45〜90文字）",
      "evidence": "大手競合には真似できない、この店舗固有の具体的な根拠（45〜95文字）",
      "video_angle": "大手競合との違いが一目で伝わるショート動画の具体企画案（例：地元生産者の思いや畑を案内する動画、朝採れ鮮度と食べ方を店主と紹介する動画など・35〜80文字）"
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
        model: modelName,
        reasoning: { effort: "none" },
        max_output_tokens: 3200,
        text: { format: { type: "json_object" } },
        input: prompt
      }),
      signal: AbortSignal.timeout(24000)
    });
    data = await res.json().catch(() => ({}));
  } catch (err) {
    await recordAiUsageSafe({
      ...(usageCtx || {}),
      stage: "because_matrix_generate",
      model: modelName,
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
    stage: "because_matrix_generate",
    model: modelName,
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

  const text = extractResponseText(data);
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) {
    throw new Error("選ばれる理由AI（5つの切り口）のJSON解析に失敗しました。");
  }
  const parsed = JSON.parse(match[0]);
  let extractedFeatures = String(parsed.extracted_features || "").trim().slice(0, 600);
  let extractedMainProducts = String(parsed.extracted_main_products || "").trim().slice(0, 500);
  let sanitized = sanitizeBecauseMatrix({
    ...parsed,
    updated_at: new Date().toISOString()
  });

  // 万一1回目で空欄やメタ表現が含まれて5件に満たなかった場合、別モデル/強めの指示で1回だけ自動リトライ
  if (!sanitized || sanitized.slots.length < 5) {
    const retryRes = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "gpt-6-luna",
        reasoning: { effort: "none" },
        max_output_tokens: 3200,
        text: { format: { type: "json_object" } },
        input: prompt + "\n\n【再出力指示】前回は項目が空欄でした。今回は必ず5件すべての slots について、title・friction・desired・target・outcome・evidence を1つも空欄にせず、すべて40文字以上の具体的な日本語文章で出力してください。"
      }),
      signal: AbortSignal.timeout(22000)
    });
    if (retryRes.ok) {
      const retryData = await retryRes.json().catch(() => ({}));
      const retryText = extractResponseText(retryData);
      const retryMatch = retryText.match(/\{[\s\S]*\}/);
      if (retryMatch) {
        const retryParsed = JSON.parse(retryMatch[0]);
        if (!extractedFeatures && retryParsed.extracted_features) {
          extractedFeatures = String(retryParsed.extracted_features).trim().slice(0, 600);
        }
        if (!extractedMainProducts && retryParsed.extracted_main_products) {
          extractedMainProducts = String(retryParsed.extracted_main_products).trim().slice(0, 500);
        }
        sanitized = sanitizeBecauseMatrix({
          ...retryParsed,
          updated_at: new Date().toISOString()
        });
      }
    }
  }

  if (!sanitized || sanitized.slots.length < 5) {
    throw new Error("5つの切り口を十分に生成できませんでした。店舗情報をご確認のうえ再度お試しください。");
  }
  return {
    because_matrix: sanitized,
    extracted_features: extractedFeatures,
    extracted_main_products: extractedMainProducts,
    web_sources: webEvidence.sources
  };
}

/**
 * 年間48本設計図・個別動画生成プロンプトへ注入する「選ばれる理由AI（ビコーズ）」ブロックを生成
 * @param {object} profile
 * @param {number|null} slotIndex 0〜3（個別動画生成時に指定）、nullなら年間設計図用の全5軸出力
 * @param {number|null} month 1〜12（第4枠で優先4位と5位を月ごとに交互活用するため）
 */
export function buildBecauseMatrixPromptBlock(profile, slotIndex = null, month = null) {
  const matrix = sanitizeBecauseMatrix(profile?.because_matrix);
  if (!matrix || matrix.slots.length === 0) return "";

  if (slotIndex === null || slotIndex === undefined) {
    // 年間48本設計図用：5つの切り口すべてを最優先の戦略軸として渡す
    const lines = matrix.slots.map((s) =>
      `- 第${s.priority}優先【${s.title}】｜顧客の本質の不満:${s.friction}｜狙う顧客:${s.target}｜約束する成果:${s.outcome}｜信頼のビコーズ:${s.evidence}${s.video_angle ? `｜撮るべき動画の切り口:${s.video_angle}` : ""}`
    ).join("\n");

    return `
【★★★ 最優先連動：確定済み「選ばれる理由AI（5つの切り口・ビコーズ）」 ★★★】
- 想定される大手競合（品揃えや便利さで大手が勝つ土俵で戦わず、構造的な違いを明確に伝えること）: ${matrix.major_competitor || "この業種の大手競合"}
- 毎月第1枠には「★第1優先」、第2枠には「第2優先」、第3枠には「第3優先」、第4枠には「第4・第5優先」の切り口と「撮るべき動画の切り口（生産者案内・作り手の思い・大手との明確な違い等）」を必ず連動させ、48本すべてが「大手競合ではなくあえてこの店舗を選ぶ理由（ビコーズ）」がはっきり分かる企画にすること：
${lines}
`;
  }

  // 個別動画生成用：毎月第1〜4枠に対応する切り口を1つピンポイントで割り当て
  let targetSlotIdx = Number(slotIndex) || 0;
  if (targetSlotIdx >= 3 && matrix.slots.length >= 5 && month && Number(month) % 2 === 0) {
    targetSlotIdx = 4; // 偶数月の第4枠は第5優先を活用して5軸すべてを年間で網羅
  }
  const chosen = matrix.slots[Math.min(targetSlotIdx, matrix.slots.length - 1)] || matrix.slots[0];

  return `
【★★★ 最優先連動：この動画で貫く「選ばれる理由AI（第${chosen.priority}優先ビコーズ）」 ★★★】
- 想定される大手競合: ${matrix.major_competitor || "この業種の大手競合"}
- 採用する切り口テーマ: 第${chosen.priority}優先【${chosen.title}】
- ① 顧客の本質の不満（冒頭0〜10秒のフックに活かす大手競合への本音のモヤモヤ）: ${chosen.friction}
- ② 狙う理想顧客（誰に）: ${chosen.target}
- ③ 約束できる成果（10〜20秒で示す嬉しい変化）: ${chosen.outcome}
- ④ 信頼に足るビコーズ（20〜30秒でキャラが語るこの店固有の根拠）: ${chosen.evidence}
${chosen.video_angle ? `- ⑤ 大手との違いをはっきり見せる動画演出の方向性: ${chosen.video_angle}` : ""}
※ 必ずこの「本質の不満 → 大手との違いを見せる体験/生産者・作り手の物語 → ビコーズ（根拠）」の流れを、キャラクターの40秒セリフ（narration）と growth_strategy.store_interest_reason の核に据えること！
`;
}
