/**
 * ご縁ガール 動画制作スタジオ 支援API
 * (netlify/functions/studio-media-extract.mjs)
 *
 * - 管理者認証必須（map_service/auth.mjs: verifyMember + isAdmin による RS256 暗号署名検証）
 * - アクション:
 *   1. extract_images: 公式HP・SNS URLから店舗・商品・外観の候補画像を自動抽出（SSRF遮断）
 *   2. fetch_image: 外部画像URLを安全に取得して Data URL 化（ブラウザCORS回避）
 *   3. compose_ai_image: 背景画像＋キャラ画像＋ポーズ指示＋サイズ/位置からAI合成画像を生成
 *   4. generate_script_bundle: 冒頭2〜5秒＋本編10秒×4のセリフ・動きプロンプト・サムネ・テロップ・キャプション・ハッシュタグを一括生成
 */
import { verifyMember, isAdmin } from "../../map_service/auth.mjs";

const ADMIN_COOKIE = "__Secure-goen_admin";
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

function parseCookies(header) {
  return Object.fromEntries(
    String(header || "")
      .split(";")
      .map((p) => {
        const i = p.indexOf("=");
        return i < 0 ? ["", ""] : [p.slice(0, i).trim(), p.slice(i + 1).trim()];
      })
      .filter(([k]) => k)
  );
}

async function verifyAdminRequest(request) {
  const auth = String(request.headers.get("authorization") || "");
  const bearer = /^Bearer\s+/i.test(auth) ? auth.replace(/^Bearer\s+/i, "").trim() : "";
  const jar = parseCookies(request.headers.get("cookie"));
  const candidates = [bearer, jar[ADMIN_COOKIE]].filter(Boolean);
  for (const token of candidates) {
    try {
      const claims = await verifyMember(token);
      if (claims && isAdmin(claims)) return claims;
    } catch (_) {}
  }
  return null;
}

/**
 * SSRF防止：プライベートIP・ローカルホスト・メタデータホストを完全遮断
 */
function assertSafePublicUrl(raw) {
  let u;
  try {
    u = new URL(String(raw || "").trim());
  } catch (_) {
    throw new Error("URLの形式が正しくありません");
  }
  if (!["http:", "https:"].includes(u.protocol)) {
    throw new Error("http / https のURLのみ指定できます");
  }
  const host = u.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "[::1]" ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    throw new Error("内部ネットワークURLにはアクセスできません");
  }
  return u;
}

function resolveAbsUrl(candidate, baseUrl) {
  if (!candidate) return "";
  const s = String(candidate).trim().replace(/^['"]|['"]$/g, "");
  if (!s || s.startsWith("data:") || s.startsWith("javascript:") || s.startsWith("blob:")) return "";
  try {
    const abs = new URL(s, baseUrl);
    if (!["http:", "https:"].includes(abs.protocol)) return "";
    return abs.href;
  } catch (_) {
    return "";
  }
}

function isLikelyUsefulPhotoUrl(urlStr) {
  const lower = String(urlStr || "").toLowerCase();
  if (!lower) return false;
  if (/\.svg($|\?)|\.ico($|\?)|\.gif($|\?)/.test(lower)) return false;
  if (/(favicon|apple-touch|sprite|spacer|pixel|tracking|analytics|doubleclick|gravatar|emoji|arrow|chevron|hamburger|btn_|button_|icon[_-]|logo[_-]small|line_add|share_btn)/i.test(lower)) {
    return false;
  }
  return true;
}

function extractImageCandidatesFromHtml(html, baseUrl, sourceLabel) {
  const results = [];
  const seen = new Set();
  const push = (raw, title = "", priority = 1) => {
    const abs = resolveAbsUrl(raw, baseUrl);
    if (!abs || seen.has(abs) || !isLikelyUsefulPhotoUrl(abs)) return;
    seen.add(abs);
    results.push({ url: abs, title: String(title || "").slice(0, 80), source: sourceLabel, priority });
  };

  // 1. OGP / Twitter card images（高優先）
  const metaRe = /<meta\s+[^>]*?(?:property|name)=["'](?:og:image|og:image:secure_url|twitter:image)["'][^>]*?content=["']([^"']+)["'][^>]*>/gi;
  const metaRe2 = /<meta\s+[^>]*?content=["']([^"']+)["'][^>]*?(?:property|name)=["'](?:og:image|og:image:secure_url|twitter:image)["'][^>]*>/gi;
  for (const re of [metaRe, metaRe2]) {
    let m;
    while ((m = re.exec(html))) push(m[1], `${sourceLabel} メイン画像`, 3);
  }

  // 2. JSON-LD image
  const ldRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldm;
  while ((ldm = ldRe.exec(html))) {
    try {
      const parsed = JSON.parse(ldm[1]);
      const walk = (node) => {
        if (!node || typeof node !== "object") return;
        if (typeof node.image === "string") push(node.image, `${sourceLabel} 公式画像`, 3);
        else if (Array.isArray(node.image)) {
          for (const it of node.image) {
            if (typeof it === "string") push(it, `${sourceLabel} 公式画像`, 3);
            else if (it?.url) push(it.url, `${sourceLabel} 公式画像`, 3);
          }
        } else if (node.image?.url) push(node.image.url, `${sourceLabel} 公式画像`, 3);
        if (Array.isArray(node)) node.forEach(walk);
        else if (Array.isArray(node["@graph"])) node["@graph"].forEach(walk);
      };
      walk(parsed);
    } catch (_) {}
  }

  // 3. <img> tags（src / data-src / data-lazy-src / srcset）
  const imgRe = /<img\s+([^>]+)>/gi;
  let im;
  while ((im = imgRe.exec(html))) {
    const attrs = im[1];
    const widthM = attrs.match(/\bwidth=["']?(\d+)/i);
    const heightM = attrs.match(/\bheight=["']?(\d+)/i);
    if ((widthM && Number(widthM[1]) < 120) || (heightM && Number(heightM[1]) < 120)) continue;
    const altM = attrs.match(/\balt=["']([^"']*)["']/i);
    const alt = altM ? altM[1].trim() : "";

    const srcSetM = attrs.match(/\b(?:data-)?srcset=["']([^"']+)["']/i);
    if (srcSetM) {
      const parts = srcSetM[1]
        .split(",")
        .map((s) => s.trim().split(/\s+/)[0])
        .filter(Boolean);
      if (parts.length) push(parts[parts.length - 1], alt || sourceLabel, 2);
    }
    for (const attrName of ["data-src", "data-lazy-src", "data-original", "src"]) {
      const m = attrs.match(new RegExp(`\\b${attrName}=["']([^"']+)["']`, "i"));
      if (m) {
        push(m[1], alt || sourceLabel, 2);
        break;
      }
    }
  }

  // 4. CSS background-image: url(...)
  const bgRe = /background(?:-image)?\s*:\s*[^;]*url\((['"]?)([^)'"]+)\1\)/gi;
  let bm;
  while ((bm = bgRe.exec(html))) {
    push(bm[2], `${sourceLabel} 背景写真`, 1);
  }

  return results;
}

function findInterestingSubLinks(html, baseUrl) {
  const base = new URL(baseUrl);
  const links = [];
  const seen = new Set([base.href]);
  const aRe = /<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = aRe.exec(html))) {
    const abs = resolveAbsUrl(m[1], baseUrl);
    if (!abs || seen.has(abs)) continue;
    try {
      const u = new URL(abs);
      if (u.hostname !== base.hostname) continue;
      if (/\.(pdf|zip|mp4|jpg|png|webp)$/i.test(u.pathname)) continue;
      const label = m[2].replace(/<[^>]+>/g, " ").trim();
      const target = (u.pathname + " " + label).toLowerCase();
      if (/(menu|food|dish|room|gallery|photo|facility|shop|product|item|about|access|メニュー|料理|客室|施設|商品|写真|ギャラリー|案内|温泉|食事)/i.test(target)) {
        seen.add(abs);
        links.push(abs);
        if (links.length >= 3) break;
      }
    } catch (_) {}
  }
  return links;
}

async function fetchHtmlSafe(urlStr) {
  const u = assertSafePublicUrl(urlStr);
  const res = await fetch(u.href, {
    headers: {
      "User-Agent": BROWSER_UA,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "ja,en-US;q=0.9,en;q=0.8"
    },
    redirect: "follow",
    signal: AbortSignal.timeout(9000)
  });
  if (!res.ok) return { ok: false, html: "", finalUrl: u.href, status: res.status };
  const ct = String(res.headers.get("content-type") || "");
  if (!ct.includes("text/html") && !ct.includes("application/xhtml")) {
    return { ok: false, html: "", finalUrl: res.url || u.href, status: res.status };
  }
  const html = (await res.text()).slice(0, 600000);
  return { ok: true, html, finalUrl: res.url || u.href, status: res.status };
}

async function extractImagesFromUrls(urls) {
  const all = [];
  const warnings = [];
  const cleanUrls = urls
    .map((u) => String(u || "").trim())
    .filter((u) => /^https?:\/\//i.test(u))
    .slice(0, 5);

  for (const rawUrl of cleanUrls) {
    let parsed;
    try {
      parsed = assertSafePublicUrl(rawUrl);
    } catch (e) {
      warnings.push(`${rawUrl}: ${e.message}`);
      continue;
    }

    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();

    // YouTube動画/チャンネルURLならサムネイルを直接生成
    if (host === "youtu.be" || host === "youtube.com" || host === "m.youtube.com") {
      const vid =
        host === "youtu.be"
          ? parsed.pathname.replace(/^\//, "").split("/")[0]
          : parsed.searchParams.get("v") || (parsed.pathname.startsWith("/shorts/") ? parsed.pathname.split("/")[2] : "");
      if (vid && /^[A-Za-z0-9_-]{6,20}$/.test(vid)) {
        all.push({
          url: `https://i.ytimg.com/vi/${vid}/maxresdefault.jpg`,
          title: "YouTube サムネイル",
          source: "YouTube",
          priority: 3
        });
      }
    }

    const label = host.includes("instagram.com")
      ? "Instagram"
      : host.includes("x.com") || host.includes("twitter.com")
        ? "X (Twitter)"
        : host.includes("facebook.com")
          ? "Facebook"
          : "公式HP";

    try {
      const page = await fetchHtmlSafe(parsed.href);
      if (!page.ok) {
        if (label !== "公式HP") {
          warnings.push(`${label} はログイン制限等により直接取得できませんでした（手元写真アップロードまたは画像URL貼付をご利用ください）`);
        } else {
          warnings.push(`${parsed.hostname} からページを取得できませんでした (HTTP ${page.status})`);
        }
        continue;
      }

      const foundMain = extractImageCandidatesFromHtml(page.html, page.finalUrl, label);
      all.push(...foundMain);

      // 公式HPの場合は下層ページ（メニュー・施設・写真等）も最大3ページ巡回
      if (label === "公式HP") {
        const subLinks = findInterestingSubLinks(page.html, page.finalUrl);
        const subPages = await Promise.all(subLinks.map((lnk) => fetchHtmlSafe(lnk).catch(() => ({ ok: false }))));
        for (const sp of subPages) {
          if (sp.ok) {
            all.push(...extractImageCandidatesFromHtml(sp.html, sp.finalUrl, "公式HP(下層)"));
          }
        }
      } else if (foundMain.length === 0) {
        warnings.push(`${label} の公開画像が見つかりませんでした（公式HPのURLを追加するか、手元から写真をアップロードしてください）`);
      }
    } catch (e) {
      warnings.push(`${label} (${parsed.hostname}): 取得タイムアウトまたは接続エラー`);
    }
  }

  // 重複排除＆優先度ソート（最大24枚）
  const dedup = new Map();
  for (const item of all) {
    if (!dedup.has(item.url) || dedup.get(item.url).priority < item.priority) {
      dedup.set(item.url, item);
    }
  }
  const images = Array.from(dedup.values())
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 24);

  return { images, warnings };
}

async function fetchImageAsDataUrl(imageUrl) {
  const u = assertSafePublicUrl(imageUrl);
  const res = await fetch(u.href, {
    headers: { "User-Agent": BROWSER_UA, Accept: "image/*,*/*;q=0.8" },
    redirect: "follow",
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) throw new Error(`画像取得に失敗しました (HTTP ${res.status})`);
  const ct = String(res.headers.get("content-type") || "image/jpeg").split(";")[0].trim();
  if (!ct.startsWith("image/")) throw new Error("指定URLは画像ファイルではありません");
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 8 * 1024 * 1024) throw new Error("画像サイズが8MBを超えています");
  return `data:${ct};base64,${buf.toString("base64")}`;
}

/**
 * AIポーズ変更＆背景合成（fal.ai Nano Banana Pro Edit）
 */
async function composeWithAi({
  backgroundDataUrl,
  characterDataUrl,
  posePrompt,
  sizePercent,
  position,
  shopName,
  dialogue,
  telop,
  motion,
  sceneLabel
}) {
  const falKey = String(process.env.FAL_API_KEY || process.env.FAL_KEY || "").trim();
  if (!falKey) {
    throw new Error("サーバー側に FAL_API_KEY が設定されていません（「そのまま配置合成」モードをご利用ください）");
  }
  const posText =
    position === "left"
      ? "prominently on the lower-left foreground (leaving the right side open for the store/product)"
      : position === "right"
        ? "prominently on the lower-right foreground (leaving the left side open for the store/product, while staying below the top-right logo area)"
        : position === "center"
          ? "prominently centered in the mid-lower foreground"
          : "in the optimal empty foreground side (choose left or right automatically so the main subject/food/product/storefront in Image 1 is NEVER blocked; prefer lower-left if both sides are equally open so the top-right logo area stays completely clear)";
  const sizeNum = Math.min(85, Math.max(52, Number(sizePercent || 65)));
  const rawPose = String(posePrompt || "").trim();
  const isAutoPose = !rawPose || rawPose.includes("AUTO_BY_BG_AND_SCRIPT");
  const cleanCustomPose = rawPose.replace(/AUTO_BY_BG_AND_SCRIPT/g, "").replace(/^\.\s*|\s*\.$/g, "").trim();
  const scriptDialogue = String(dialogue || "").trim();
  const scriptTelop = String(telop || "").trim();
  const scriptMotion = String(motion || "").trim();
  const sceneCtx = String(sceneLabel || "").trim();

  const poseInstruction = isAutoPose
    ? [
        "DYNAMIC POSE & EXPRESSION ADAPTATION (MANDATORY): Inspect Image 1 (the actual background scene: food, produce, storefront, interior, shrine/temple, hotel room, or scenery) AND the scene script below, then choose a fresh, natural, expressive pose and facial expression tailored specifically to this scene (do NOT reuse the stiff standing pose from Image 2).",
        "Examples: if Image 1 shows food/products, gesture enthusiastically toward the item with sparkling eyes and a warm smile; if Image 1 is a storefront/entrance, welcome visitors with an open inviting hand wave; if the script is an opening hook, lean slightly forward with an excited friendly smile; if the script is a closing invite, wave warmly.",
        cleanCustomPose ? `Additional manual pose note: ${cleanCustomPose}.` : ""
      ].filter(Boolean).join(" ")
    : `Character pose and expression instruction: ${rawPose} (naturally adapted to match the subject of Image 1 and the scene script).`;

  const scriptContextParts = [
    sceneCtx ? `Scene slot: "${sceneCtx}".` : "",
    scriptDialogue ? `Character spoken line in this scene: "${scriptDialogue}".` : "",
    scriptTelop ? `On-screen topic/telop: "${scriptTelop}".` : "",
    scriptMotion && !scriptMotion.includes("AUTO_BY_BG_AND_SCRIPT") ? `Intended action/motion: "${scriptMotion}".` : ""
  ].filter(Boolean);

  const prompt = [
    "Create a single vertical 9:16 promotional photograph combining Image 1 (the real store/background photo) and Image 2 (the anime character).",
    "Keep the real background from Image 1 intact, sharp, and natural (do NOT alter store signs, food, products, or architecture).",
    `Place the anime character from Image 2 ${posText}, LARGE and prominent — occupying approximately ${sizeNum}% of the vertical frame height (never tiny or distant), with realistic lighting and subtle shadow matching Image 1.`,
    "LAYOUT SAFETY ZONES (MANDATORY):",
    "1) Reserve the bottom 20% of the frame for Japanese subtitle telops: NEVER place the character's face, upper chest, or key hand gestures inside the bottom 20% strip (legs/lower torso may extend downward cleanly, or frame as knee-up/waist-up above the subtitle band).",
    "2) Reserve the top-right 45% width x top 18% height corner for the official brand logo: keep the character's head, hair, and hands completely OUTSIDE that top-right logo zone.",
    poseInstruction,
    ...scriptContextParts,
    "CRITICAL: Preserve the exact face, hairstyle, hair colors, eyes, outfit, accessories, and identity of the character from Image 2.",
    shopName ? `Context: promotional shot for "${shopName}".` : "",
    "Do NOT draw any text, logos, captions, watermarks, or extra characters."
  ]
    .filter(Boolean)
    .join(" ");

  const res = await fetch("https://fal.run/fal-ai/nano-banana-pro/edit", {
    method: "POST",
    headers: {
      Authorization: `Key ${falKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      prompt,
      image_urls: [backgroundDataUrl, characterDataUrl],
      aspect_ratio: "9:16",
      num_images: 1,
      output_format: "png"
    }),
    signal: AbortSignal.timeout(55000)
  });

  const data = await res.json().catch(() => ({}));
  const outUrl = data?.images?.[0]?.url || data?.image?.url || "";
  if (!res.ok || !outUrl) {
    throw new Error(data?.detail || data?.error || `AI合成に失敗しました (HTTP ${res.status})`);
  }
  const dataUrl = await fetchImageAsDataUrl(outUrl);
  return { dataUrl, sourceUrl: outUrl, model: "fal-ai/nano-banana-pro/edit" };
}

/**
 * 冒頭(2〜5秒)＋本編(10秒×4)のセリフ・動きプロンプト・サムネ・テロップ・キャプション・ハッシュタグ一括生成
 */
async function generateScriptBundle({ shopName, category, address, features, wish, introSeconds, sceneHints }) {
  const apiKey = String(process.env.OPENAI_API_KEY || "").trim();
  const introSec = Math.min(5, Math.max(2, Number(introSeconds || 3)));
  const name = String(shopName || "こちらのお店").trim();

  if (!apiKey) {
    return {
      fallback: true,
      thumbnailTitle: `${name}のおすすめ！`,
      thumbnailSub: category || "地元で見つけた素敵なご縁",
      scenes: [
        {
          role: "intro",
          duration: introSec,
          dialogue: `ねえねえ、${name}って知ってる？`,
          motion: "笑顔でカメラに向かって手を振り、視聴者の興味を引く",
          telop: `${name}って知ってる？`
        },
        {
          role: "main",
          duration: 10,
          dialogue: `${name}は地元で愛される素敵なお店だよ！おすすめの魅力をたっぷり紹介するね。`,
          motion: "明るい笑顔で片手を広げてお店全体を紹介する",
          telop: `${name}の魅力をご紹介`
        },
        {
          role: "main",
          duration: 10,
          dialogue: `見て見て、こだわりの逸品がずらり！一度体験したら忘れられないよ。`,
          motion: "商品・見どころを指差しながら嬉しそうに頷く",
          telop: "こだわりの逸品がずらり！"
        },
        {
          role: "main",
          duration: 10,
          dialogue: `初めての方でも入りやすくて安心。休日のちょっとしたお出かけにもぴったり！`,
          motion: "優しい笑顔で自然な身振り手振りを交えて話す",
          telop: "初めてでも安心＆お出かけに最適"
        },
        {
          role: "main",
          duration: 10,
          dialogue: `気になったら保存してね！ぜひ${name}へ遊びに来てね、待ってるよ！`,
          motion: "両手を振って笑顔でまたねと挨拶する",
          telop: `保存して${name}へ行こう！`
        }
      ],
      caption: `${name}の魅力をショート動画でご紹介！${features || ""}\n${address ? `📍 ${address}` : ""}`.trim(),
      hashtags: `#ご縁ガール #${name.replace(/\s+/g, "")} #栃木観光 #地域応援`
    };
  }

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: process.env.STUDIO_SCRIPT_MODEL || "gpt-4o-mini",
      temperature: 0.5,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: [
            "あなたは日本の地域PRショート動画（縦型9:16・SNSリール/TikTok/YouTubeショート）専門の構成作家です。",
            "入力された店舗情報のみを根拠に（確認できない設備やメニューを創作せず）、視聴者が最後まで見たくなる5シーン構成のJSONを出力してください。",
            "構成：",
            `- scenes[0]: 冒頭メッセージ動画（${introSec}秒・フック重視・文字数目安 ${introSec * 5}〜${introSec * 7}文字）`,
            "- scenes[1]〜scenes[4]: 本編各10秒（1シーンあたり40〜55文字程度、自然な話し言葉）",
            "出力JSON形式（キー厳守）：",
            '{"thumbnailTitle":"12文字以内の強いサムネ見出し","thumbnailSub":"18文字以内のサブ見出し","scenes":[{"role":"intro","duration":3,"dialogue":"...","motion":"英語または日本語の動き指示","telop":"18文字以内のテロップ"}, ...計5件],"caption":"SNS投稿本文（改行あり・絵文字適度）","hashtags":"#ご縁ガール #店舗名 ...（8〜10個）"}'
          ].join("\n")
        },
        {
          role: "user",
          content: JSON.stringify({
            shopName: name,
            category: category || "",
            address: address || "",
            features: features || "",
            wish: wish || "",
            introSeconds: introSec,
            sceneHints: Array.isArray(sceneHints) ? sceneHints : []
          })
        }
      ]
    }),
    signal: AbortSignal.timeout(25000)
  });

  const data = await res.json().catch(() => ({}));
  const rawContent = data?.choices?.[0]?.message?.content || "";
  if (!res.ok || !rawContent) {
    throw new Error(data?.error?.message || `台本生成エラー (HTTP ${res.status})`);
  }
  const parsed = JSON.parse(rawContent);
  return { fallback: false, ...parsed };
}

export default async (request) => {
  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed" }, 405);
  }

  const admin = await verifyAdminRequest(request);
  if (!admin) {
    return json({ ok: false, error: "運営管理者ログインが必要です。" }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ ok: false, error: "Invalid JSON" }, 400);
  }

  const action = String(body?.action || "").trim();

  try {
    if (action === "extract_images") {
      const urls = Array.isArray(body?.urls) ? body.urls : [body?.url].filter(Boolean);
      if (!urls.length) return json({ ok: false, error: "公式HPまたはSNSのURLを入力してください。" }, 400);
      const result = await extractImagesFromUrls(urls);
      return json({ ok: true, ...result });
    }

    if (action === "fetch_image") {
      const dataUrl = await fetchImageAsDataUrl(body?.url);
      return json({ ok: true, dataUrl });
    }

    if (action === "compose_ai_image") {
      const bg = String(body?.backgroundDataUrl || "");
      const ch = String(body?.characterDataUrl || "");
      if (!bg.startsWith("data:image/") || !ch.startsWith("data:image/")) {
        return json({ ok: false, error: "背景画像とキャラクター画像の両方が必要です。" }, 400);
      }
      const out = await composeWithAi({
        backgroundDataUrl: bg,
        characterDataUrl: ch,
        posePrompt: body?.posePrompt,
        sizePercent: body?.sizePercent,
        position: body?.position,
        shopName: body?.shopName,
        dialogue: body?.dialogue,
        telop: body?.telop,
        motion: body?.motion,
        sceneLabel: body?.sceneLabel
      });
      return json({ ok: true, ...out });
    }

    if (action === "generate_script_bundle") {
      const out = await generateScriptBundle({
        shopName: body?.shopName,
        category: body?.category,
        address: body?.address,
        features: body?.features,
        wish: body?.wish,
        introSeconds: body?.introSeconds,
        sceneHints: body?.sceneHints
      });
      return json({ ok: true, ...out });
    }

    return json({ ok: false, error: "Unsupported action" }, 400);
  } catch (err) {
    return json({ ok: false, error: err?.message || "処理に失敗しました" }, 500);
  }
};
