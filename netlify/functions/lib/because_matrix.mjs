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
    confirmed: Boolean(raw.confirmed),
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

function buildIndustryEssenceGuide(industryRaw, industryOther) {
  const ind = String(industryRaw || "").trim();
  const guides = {
    "宿泊施設": {
      strongOfMajor: "部屋数の多さ・大型施設・価格の安さ・全国的な知名度",
      perspectives: `
     - **視点A（大型ホテルの画一性・マニュアル接客への疲れ）**：大型ホテルやビジネスホテルは効率的だが味気なく、団体客の騒がしさや流れ作業の対応で心から休まらないモヤモヤ → **スタッフや女将の温もり・落ち着いた空間をキャラが案内する動画**
     - **視点B（予約前のリアルな不安・写真とのギャップ）**：予約サイトのきれいな写真だけでは客室の広さ・清潔感・寝心地・駐車場の使いやすさが分からず失敗したくないモヤモヤ → **客室・設備・アクセスをキャラがリアルに体感案内する動画**
     - **視点C（チェーン宿の画一的な食事への物足りなさ）**：冷凍や業務用のありきたりな食事ではなく、その土地ならではの美味しい朝食・料理を味わいたいモヤモヤ → **こだわり料理や地元食材の魅力・シズルを見せる動画**
     - **視点D（旅行プラン調べ疲れ・周辺観光の迷い）**：宿の周辺でどこをどう回ればいいか調べるのが面倒で、地元の人が知る穴場を知りたいモヤモヤ → **この宿を拠点にした季節の穴場モデル旅を案内する動画**
     - **視点E（「泊まらないと使えない」という地元客の思い込み）**：近所に住んでいるのに、朝食・ランチ・レストラン・日帰り利用などの魅力を知らず通り過ぎているもったいなさ → **地元客が今日すぐ使える魅力を案内する動画**`
    },
    "飲食店": {
      strongOfMajor: "提供の早さ・安さ・店舗数の多さ・いつでも入れる手軽さ",
      perspectives: `
     - **視点A（チェーン店のセントラルキッチン・画一的な味への飽き）**：大手チェーンは早くて安いが冷凍・加工された同じ味ばかりで、本当に心もお腹も満たされる手づくり料理が食べたいモヤモヤ → **開店前の仕込みや料理人の手仕事・こだわりを案内する動画**
     - **視点B（作り手の顔が見えない味気なさ）**：誰がどんな思いで作っているか分からず、ただ空腹を満たすだけの食事になっているモヤモヤ → **店主の人柄や地元食材・生産者とのつながりを案内する動画**
     - **視点C（個人店の「初めて入りづらい・価格や量が分からない」不安）**：気になるけれど外から中が見えず、注文の仕方や価格・席の雰囲気が分からず結局チェーン店に入ってしまうモヤモヤ → **外観・店内・看板メニューをキャラが明るく案内して不安を消す動画**
     - **視点D（年中同じメニューのマンネリ・旬への渇望）**：チェーン店の変わらないメニューに飽きており、今だけの季節限定や旬の食材を味わいたいモヤモヤ → **その時期だけの限定メニューのシズルと感動を見せる動画**
     - **視点E（頼み方が分からず一番美味しい楽しみ方を逃している）**：初めてだと定番しか頼めず、常連が楽しむおすすめの組み合わせや食べ方を知らないモヤモヤ → **店主やキャラが「通な食べ方・裏おすすめ」を教える動画**`
    },
    "農産物直売所": {
      strongOfMajor: "品揃えの多さ・1か所で何でも揃う便利さ・営業時間の長さ・安さ",
      perspectives: `
     - **視点A（作り手の顔が見えない不安・味気なさ）**：スーパーの棚には野菜や食材が並んでいるが、誰がどんな思いで作ったか一切見えず、家族に食べさせるにも背景が分からないモヤモヤ → **地元の生産者さん本人や商品づくりの思いをキャラが案内する動画**
     - **視点B（大量流通・日持ち優先で失われた本来の鮮度と味）**：スーパーの食材は流通優先で早く収穫されるため、朝採れ・完熟ならではの香りや甘みに出会えないモヤモヤ → **朝採れの鮮度やプロ直伝の一番美味しい食べ方を見せる動画**
     - **視点C（大手の規格に乗らない「地元だけの逸品」と出会えない）**：大手スーパーは大量納品できるメーカー品中心のため、地元農家や地元店の本当に美味しい名品が身近にあるのに知られないモヤモヤ → **スーパーには並ばない地元逸品と作り手を紹介する動画**
     - **視点D（買い物が「ただの面倒な家事・作業」になっている疲れ）**：スーパーの買い物は効率的だが無機質で、子どもは退屈・親も作業感ばかりで心が動かないモヤモヤ → **地域の笑顔や親子でワクワクする買い物体験を見せる動画**
     - **視点E（セルフレジで誰にも聞けず食べ方がマンネリ）**：スーパーでは「今日一番の当たりはどれ？」「どう料理すると美味しい？」と聞ける人がおらず、いつも同じ献立になるモヤモヤ → **店主・生産者から今日の当たりと食べ方を教わる動画**`
    },
    "小売店": {
      strongOfMajor: "品揃えの多さ・安さ・大手量販店やネット通販の即日配送",
      perspectives: `
     - **視点A（大量生産品・ネット通販では作り手の思いや質感が見えない）**：通販や量販店は便利だが、誰がどんな思いで作ったか・実物の質感や良さが分からず愛着が湧かないモヤモヤ → **店主の目利きや作り手のこだわり・背景を案内する動画**
     - **視点B（ありきたりな手土産・ギフトで気持ちが伝わらない）**：量販店や定番チェーンの贈り物では無難すぎて印象に残らず、本当に喜ばれる特別な品が見つからないモヤモヤ → **「ストーリーごと贈りたくなる」手土産・ギフトの魅力を見せる動画**
     - **視点C（選択肢が多すぎて自分に本当に合う一品が選べない）**：ネットの膨大なレビューや量販店の棚の前で迷い続け、失敗したくないモヤモヤ → **商品を知り尽くした店主から選び方のコツを直接教わる動画**
     - **視点D（大手流通に乗らない希少品・ここだけの出会いがない）**：どこに行っても同じ定番品ばかりで、ワクワクする発見がないモヤモヤ → **量販店には並ばない少量生産・地域限定の逸品を紹介する動画**
     - **視点E（買って終わりで一番良い使い方・手入れが分からない）**：せっかく良いものを買っても活かしきれず終わってしまうモヤモヤ → **店主直伝の楽しみ方・長く愛用するコツを案内する動画**`
    },
    "観光施設": {
      strongOfMajor: "大規模テーマパークや超定番観光地の派手さ・知名度",
      perspectives: `
     - **視点A（有名観光地の人混み・待ち時間・割高感への疲れ）**：定番スポットは混みすぎて疲れるだけで、ゆったり心から楽しめる休日を過ごしたいモヤモヤ → **ここならではの心地よい過ごし方や穴場の魅力を案内する動画**
     - **視点B（「行って後悔しないか・子連れや雨でも大丈夫か」の不安）**：所要時間・料金・駐車場・子どもが飽きないかが分からず予定を決めきれないモヤモヤ → **リアルな体験の流れと安心ポイントをキャラが体感案内する動画**
     - **視点C（写真映えだけで中身が薄い観光への物足りなさ）**：ただ写真を撮って終わりではなく、その土地の歴史や本物の体験に心を動かされたいモヤモヤ → **スタッフのこだわりや裏側・体験の醍醐味を案内する動画**
     - **視点D（季節ごとの一番美しい瞬間を逃してしまう）**：気づいたときには見頃やイベントが終わっているもったいなさ → **今だけ・来月の季節の見どころを先取り案内する動画**
     - **視点E（周辺グルメやお土産まで含めた1日プラン作りが面倒）**：せっかく行くなら食事や立ち寄り先まで失敗なく楽しみたいモヤモヤ → **施設＋周辺の満喫モデルコースを提案する動画**`
    },
    "神社仏閣": {
      strongOfMajor: "全国的に有名な大社・大規模観光寺社の知名度や規模",
      perspectives: `
     - **視点A（日々の忙しさで心を静めてリセットする場所がない）**：慌ただしい日常の中で、静かに深呼吸して気持ちを整えられる場所を求めている思い → **境内の静寂・季節の自然・心洗われる時間を案内する動画**
     - **視点B（由緒やご利益・参拝の意味を知らないまま通り過ぎている）**：近くにありながら歴史や見どころを知らず、深く味わえていないもったいなさ → **宮司・住職の想いや歴史ストーリーを分かりやすく案内する動画**
     - **視点C（季節の行事・特別参拝・御朱印の機会を逃してしまう）**：大切な節目の行事や季節の見どころを知らずに過ぎてしまう残念さ → **季節行事や見どころ・御朱印の魅力を先取り案内する動画**
     - **視点D（初めて訪れるときの作法・駐車場・所要時間の不安）**：行ってみたいが入り方やアクセスが分からず一歩を踏み出せない気持ち → **初めてでも安心して参拝できる案内動画**
     - **視点E（地域に根ざしたご縁や温もりを感じたい）**：観光地化された人混みではなく、地域に大切に守り継がれている場所とつながりたい思い → **地域とのつながりや守り継ぐ想いを伝える動画**`
    }
  };
  if (guides[ind]) return guides[ind];
  const label = industryOther ? `${industryOther}の` : "";
  return {
    strongOfMajor: `${label}大手チェーン・大手企業・量販店が持つ「規模・安さ・知名度・標準化」`,
    perspectives: `
     - **視点A（大手のマニュアル対応・顔が見えない不安）**：大手は規模や安さで勝つが、担当が毎回変わったり画一的で本当に親身に向き合ってくれるか不安なモヤモヤ → **作り手・プロ本人の人柄や仕事への哲学を案内する動画**
     - **視点B（効率優先で省かれる「本物の品質・丁寧な仕事」）**：大量生産やスピード優先の大手では細部の品質や本来の価値が削ぎ落とされているモヤモヤ → **手間ひまかけた仕事の裏側・プロならではのこだわりを見せる動画**
     - **視点C（自分の事情に合わない画一的な提案への不満）**：規格品やテンプレでは自分の細かな要望に合わず妥協する羽目になるモヤモヤ → **一人ひとりに合わせた柔軟な対応・オーダーメイド価値を案内する動画**
     - **視点D（専門用語が多くて相談しづらい・失敗したくない不安）**：初めて頼むときの勝手や相場が分からず一歩踏み出せないモヤモヤ → **キャラが初心者目線で分かりやすく疑問を解消する動画**
     - **視点E（本当に信頼して長く付き合えるか見極めたい）**：広告の良い言葉だけでは判断できず、リアルな評判や誠実さを知りたいモヤモヤ → **実際に喜ばれている理由や現場のリアルな空気感を伝える動画**`
  };
}

function hasDuplicateSlotAngles(slots) {
  if (!Array.isArray(slots) || slots.length < 5) return true;
  // 2-gramの重複率（Jaccard類似度）で同じ内容の言い換えを検知
  const toBigrams = (str) => {
    const clean = String(str || "").replace(/[\s、。・「」『』（）()！!？?]/g, "");
    const set = new Set();
    for (let i = 0; i < clean.length - 1; i++) {
      set.add(clean.slice(i, i + 2));
    }
    return set;
  };
  const jaccard = (a, b) => {
    if (a.size === 0 || b.size === 0) return 0;
    let inter = 0;
    for (const x of a) if (b.has(x)) inter++;
    return inter / (a.size + b.size - inter);
  };

  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const titleSim = jaccard(toBigrams(slots[i].title), toBigrams(slots[j].title));
      const bodyA = toBigrams(`${slots[i].title}${slots[i].friction}${slots[i].evidence}`);
      const bodyB = toBigrams(`${slots[j].title}${slots[j].friction}${slots[j].evidence}`);
      const bodySim = jaccard(bodyA, bodyB);
      if (titleSim >= 0.45 || bodySim >= 0.38) {
        return { dupA: i + 1, dupB: j + 1, titleA: slots[i].title, titleB: slots[j].title };
      }
    }
  }
  return false;
}

export async function generateBecauseMatrixWithOpenAi(apiKey, profile, modelName = "gpt-6-luna", usageCtx = null, previousTitles = []) {
  const industryLabel = profile.plan_industry === "その他" && profile.plan_industry_other
    ? `その他（${profile.plan_industry_other}）`
    : (profile.plan_industry || "店舗・サービス");
  const essenceGuide = buildIndustryEssenceGuide(profile.plan_industry, profile.plan_industry_other);

  const customStrat = profile.custom_sns_strategy || {};
  const snsUrlsText = Array.isArray(profile.sns_urls) && profile.sns_urls.length > 0
    ? profile.sns_urls.join(" / ")
    : (profile.sns_url || "未登録");

  // Instagramのみ・特徴未入力でも確実に実在情報を拾うため、Web上の公開データを横断調査
  const webEvidence = await fetchWebEvidenceForStore(profile);
  const webEvidenceBlock = webEvidence.text
    ? `\n【★★★ Web横断調査で自動取得した実在データ（ニュース記事・マップ・SNS・紹介記事等） ★★★】\n${webEvidence.text}\n`
    : "";
  const prevClean = Array.isArray(previousTitles)
    ? previousTitles.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 8)
    : [];
  const prevAvoidBlock = prevClean.length > 0
    ? `\n【★★★ 再生成リクエスト：前回とは違う切り口を提案せよ ★★★】\n前回提案済みの切り口：${prevClean.join(" ／ ")}\n上記とまったく同じ表現・同じ切り口名・同じ角度は避け、店舗の実在情報に基づき**新しい角度・別の顧客シーン・別の強み**から5つの切り口を作り直してください。\n`
    : "";

  const prompt = `あなたは書籍『顧客を買う気にさせる ビコーズ・フレームワーク』の専門マーケティング戦略家であり、地域店舗のショート動画SNS戦略のトップコンサルタントです。
下記の【確定済み店舗情報】をもとに、**「この業種（${industryLabel}）の大手競合ではなく、あえてこの店舗・施設を選びたくなる5つの切り口（第1〜第5優先）」**を純粋なJSONのみで設計してください。

【★★★ 絶対厳守ルール（1つでも違反したら即失格） ★★★】
1. **すべての項目を必ず具体的な日本語文章で埋めること（空文字 "" や「〜の確認軸」のようなメタ表現は絶対禁止）**：
   - \`title\`, \`friction\`, \`desired\`, \`target\`, \`outcome\`, \`evidence\`, \`video_angle\` の7項目すべてを、5つの切り口それぞれに必ず具体的な文章で出力すること。1つでも空文字にしてはならない。
2. **【最重要・本質の不満（friction）を深掘りせよ／論理破綻は絶対禁止】**：
   - この業種（${industryLabel}）における大手競合・代替先は **「${essenceGuide.strongOfMajor}」** では圧倒的に強い。この現実を無視して、大手が強い土俵を「大手の不満・弱み」として書く**現実と真逆の嘘や表面的な作業不満は絶対に書くな（即失格）**。
   - 必ず下記「この業種で顧客が心の奥に抱える5つの本質的モヤモヤ」を踏まえ、対象店舗の実在する商品・特徴・強みに100%合わせた5つの別々の切り口と動画演出を設計すること：
${essenceGuide.perspectives}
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
5. **【★★★ 5切り口・完全重複禁止（1対1排他割り当て） ★★★】**：
   - 5つの切り口（priority 1〜5）は、**必ず上の「視点A・視点B・視点C・視点D・視点E」の5つに1つずつ排他的に割り当て**、同じ内容の言い換えを絶対に作らないこと！
   - 切り口1〜5の間で、**同じ主役・同じ不満（friction）・同じターゲット（target）・同じ動画企画（video_angle）の使い回しは即失格**。
   - 5つ並べたときに「①人・作り手」「②品質・鮮度・製法」「③ここだけの希少品・名品」「④空間・体験・居場所」「⑤対話・楽しみ方・ギフト」のように、**誰が見ても完全に異なる5つの独立した切り口**になっていること。
   - 第1優先は「メイン看板」、第2〜5優先はそれぞれ全く異なる顧客シーン・来店動機を狙うサブ切り口にすること。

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
${webEvidenceBlock}${prevAvoidBlock}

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

  // 万一1回目で空欄・メタ表現・または切り口同士の重複があった場合、具体的な指摘を添えて1回だけ自動リトライ
  const dupInfo = sanitized && sanitized.slots.length === 5 ? hasDuplicateSlotAngles(sanitized.slots) : false;
  if (!sanitized || sanitized.slots.length < 5 || dupInfo) {
    const retryReason = dupInfo
      ? `【重要・重複修正指示】前回の出力では、切り口${dupInfo.dupA}（「${dupInfo.titleA}」）と切り口${dupInfo.dupB}（「${dupInfo.titleB}」）が似た内容・同じ言い換えになっていました。5つの切り口は必ず「視点A・視点B・視点C・視点D・視点E」の完全に別の主役・別の悩み・別のターゲット・別の動画企画に振り分け、1つも重複しない5つの切り口を作り直してください。`
      : `【再出力指示】前回は項目が空欄でした。今回は必ず5件すべての slots について、title・friction・desired・target・outcome・evidence・video_angle を1つも空欄にせず、重複ゼロの5つの切り口をすべて具体的な日本語文章で出力してください。`;
    const retryRes = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "gpt-6-luna",
        reasoning: { effort: "none" },
        max_output_tokens: 3400,
        text: { format: { type: "json_object" } },
        input: prompt + "\n\n" + retryReason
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
