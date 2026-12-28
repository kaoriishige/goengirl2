/**
 * 店舗専用Webアプリ 共通バックエンドAPI（マルチテナント設計：店舗ID単位で完全分離）
 * (netlify/functions/store-app.mjs)
 *
 * - 既存の会員認証（GOEN-XXXX-XXXX / LINEセッショントークン / Firebase認証）および
 *   縁musubi共通ポイント（/api/goen-map/history・/api/coupons）を壊さず読み取り連携
 * - 店舗ごとの商品・入荷・お知らせ・独自特典・会員限定割引券・来店スタンプ・動画・FCMトークンを
 *   店舗ID（storeId）キーで完全分離して管理（後工程の店舗管理ページとそのまま接続可能）
 */
import crypto from "node:crypto";
import { getStore, getDeployStore } from "@netlify/blobs";
import { verifyLineSessionToken, formatMemberId } from "../../member_service/domain.mjs";
import { verifyMember } from "../../map_service/auth.mjs";

const ADMIN_EMAIL = "goengirl.ipc@gmail.com";
const ADMIN_COOKIE = "__Secure-goen_admin";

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

function isProductionEnv(request, context) {
  if (context?.deploy?.published === true) return true;
  if (process.env.CONTEXT === "production") return true;
  try {
    const host = new URL(request.url).hostname.toLowerCase();
    return host === "goengirl.com" || host === "www.goengirl.com";
  } catch (_) {
    return false;
  }
}

function getAppStore(request, context) {
  return isProductionEnv(request, context)
    ? getStore({ name: "goen-store-app-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-store-app-preview-v1", consistency: "strong" });
}

function getCouponStore(request, context) {
  return isProductionEnv(request, context)
    ? getStore({ name: "goen-coupons-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-coupons-preview-v1", consistency: "strong" });
}

function getAnnualPlanStore(request, context) {
  return isProductionEnv(request, context)
    ? getStore({ name: "goen-partner-annual-plans-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-partner-annual-plans-preview-v1", consistency: "strong" });
}

function isSafePublicHttpUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || "").trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const h = u.hostname.toLowerCase();
    if (
      h === "localhost" ||
      h === "127.0.0.1" ||
      h === "::1" ||
      h.endsWith(".local") ||
      /^10\./.test(h) ||
      /^192\.168\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
      /^169\.254\./.test(h)
    ) {
      return false;
    }
    return true;
  } catch (_) {
    return false;
  }
}

function decodeHtmlEntities(str) {
  return String(str || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function stripHtmlTags(html) {
  return decodeHtmlEntities(
    String(html || "")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|tr|dd|dt|h[1-6]|section)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  );
}

async function fetchPartnerAnnualProfile(request, context, storeId) {
  try {
    const planStore = getAnnualPlanStore(request, context);
    const prof = await planStore.get(`profile:${storeId}`, { type: "json" }).catch(() => null);
    return prof && typeof prof === "object" ? prof : null;
  } catch (_) {
    return null;
  }
}

async function extractStoreInfoFromUrl(appStore, storeId, targetUrl) {
  if (!isSafePublicHttpUrl(targetUrl)) return null;
  const cacheKey = `store:${storeId}:url_meta_v1`;
  const TTL_MS = 24 * 60 * 60 * 1000;
  try {
    const cached = await appStore.get(cacheKey, { type: "json" }).catch(() => null);
    if (cached && cached.url === targetUrl && cached.fetchedAt && Date.now() - cached.fetchedAt < TTL_MS) {
      return cached.data || null;
    }
  } catch (_) {}

  const out = {
    description: "",
    phone: "",
    hours: "",
    closedDays: "",
    access: "",
    address: "",
    ogImage: ""
  };

  try {
    const res = await fetch(targetUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; GoenGirlStoreBot/1.0; +https://goengirl.com)",
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ja,en-US;q=0.8,en;q=0.7"
      },
      redirect: "follow",
      signal: AbortSignal.timeout(4500)
    });
    if (!res.ok) return null;
    const ct = String(res.headers.get("content-type") || "").toLowerCase();
    if (!ct.includes("text/html") && !ct.includes("application/xhtml")) return null;
    const html = (await res.text()).slice(0, 350000);

    // 1) JSON-LD（Schema.org）から一次情報を優先抽出
    const ldBlocks = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
    for (const block of ldBlocks.slice(0, 8)) {
      const inner = block.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "").trim();
      try {
        const parsed = JSON.parse(inner);
        const nodes = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.["@graph"])
            ? parsed["@graph"]
            : [parsed];
        for (const n of nodes) {
          if (!n || typeof n !== "object") continue;
          if (!out.description && typeof n.description === "string") {
            out.description = decodeHtmlEntities(n.description).slice(0, 320);
          }
          if (!out.phone && typeof n.telephone === "string") {
            out.phone = decodeHtmlEntities(n.telephone).slice(0, 40);
          }
          if (!out.hours) {
            if (typeof n.openingHours === "string") {
              out.hours = decodeHtmlEntities(n.openingHours).slice(0, 120);
            } else if (Array.isArray(n.openingHours) && n.openingHours.length) {
              out.hours = n.openingHours.map((x) => String(x)).join(" / ").slice(0, 140);
            }
          }
          if (!out.address && n.address) {
            if (typeof n.address === "string") {
              out.address = decodeHtmlEntities(n.address).slice(0, 160);
            } else if (typeof n.address === "object") {
              const parts = [
                n.address.addressRegion,
                n.address.addressLocality,
                n.address.streetAddress
              ].filter(Boolean);
              if (parts.length) out.address = decodeHtmlEntities(parts.join("")).slice(0, 160);
            }
          }
          if (!out.ogImage && n.image) {
            const img = typeof n.image === "string"
              ? n.image
              : Array.isArray(n.image)
                ? (typeof n.image[0] === "string" ? n.image[0] : n.image[0]?.url)
                : n.image?.url;
            if (img && isSafePublicHttpUrl(img)) out.ogImage = img;
          }
        }
      } catch (_) {}
    }

    // 2) meta / OGP タグ補完
    const metaDesc =
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']{10,400})["']/i)?.[1] ||
      html.match(/<meta[^>]+content=["']([^"']{10,400})["'][^>]+name=["']description["']/i)?.[1] ||
      html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']{10,400})["']/i)?.[1] ||
      html.match(/<meta[^>]+content=["']([^"']{10,400})["'][^>]+property=["']og:description["']/i)?.[1] ||
      "";
    if (!out.description && metaDesc) {
      out.description = decodeHtmlEntities(metaDesc).slice(0, 320);
    }

    const ogImgRaw =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)?.[1] ||
      "";
    if (!out.ogImage && ogImgRaw) {
      try {
        const absImg = new URL(ogImgRaw, targetUrl).href;
        if (isSafePublicHttpUrl(absImg)) out.ogImage = absImg;
      } catch (_) {}
    }

    // 3) tel: リンク・HTML本文から電話番号・営業時間・定休日・アクセスを抽出
    if (!out.phone) {
      const telMatch = html.match(/href=["']tel:([0-9+\-\s()]{9,20})["']/i);
      if (telMatch) out.phone = telMatch[1].trim();
    }

    const plainLines = stripHtmlTags(html)
      .split(/\n+/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 2 && l.length <= 240);
    const plainJoined = plainLines.join("\n");

    if (!out.phone) {
      const jpPhone = plainJoined.match(/(?:TEL|電話|お問い合わせ|☎|📞)?\s*(0\d{1,4}[-\s‐−–ー]\d{1,4}[-\s‐−–ー]\d{3,4})/i);
      if (jpPhone) out.phone = jpPhone[1].replace(/[‐−–ー\s]+/g, "-").trim();
    }
    if (!out.hours) {
      const hrMatch = plainJoined.match(/(?:営業時間|拝観時間|受付時間|チェックイン)[\s：:／/]*([^\n]{3,90})/);
      if (hrMatch) out.hours = hrMatch[1].trim().slice(0, 100);
    }
    if (!out.closedDays) {
      const clMatch = plainJoined.match(/(?:定休日|休業日|休館日)[\s：:／/]*([^\n]{1,60})/);
      if (clMatch) out.closedDays = clMatch[1].trim().slice(0, 80);
    }
    if (!out.access) {
      const acMatch = plainJoined.match(/(?:アクセス|交通案内|駐車場)[\s：:／/]*([^\n]{4,110})/);
      if (acMatch) out.access = acMatch[1].trim().slice(0, 120);
    }

    await appStore.setJSON(cacheKey, { url: targetUrl, fetchedAt: Date.now(), data: out }).catch(() => null);
    return out;
  } catch (_) {
    return null;
  }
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

function jstToday(now = Date.now()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(new Date(now));
}

function sanitizeStoreId(raw) {
  const s = String(raw || "C007").trim();
  if (!/^[A-Za-z0-9_-]{2,120}$/.test(s)) return "C007";
  return /^c\d+$/i.test(s) ? s.toUpperCase() : s;
}

function sanitizeActorKey(raw) {
  const s = String(raw || "").trim();
  if (!/^[A-Za-z0-9_-]{4,120}$/.test(s)) return "";
  return s;
}

async function resolveMemberAuth(request) {
  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return null;

  const lineUser = verifyLineSessionToken(token, process.env);
  const lineUid = lineUser?.sub || lineUser?.uid;
  if (lineUid) {
    return {
      uid: lineUid,
      memberId: formatMemberId(lineUid),
      authType: "line_session",
      bearer: token
    };
  }
  try {
    const fbUser = await verifyMember(token);
    const fbUid = fbUser?.sub || fbUser?.uid;
    if (fbUid) {
      return {
        uid: fbUid,
        memberId: formatMemberId(fbUid),
        authType: "firebase",
        bearer: token
      };
    }
  } catch (_) {}
  return null;
}

async function fetchGoenCommonPoints(member) {
  if (!member?.bearer) return { available: false, earnedPoints: 0, spentPoints: 0, balance: 0, history: [] };
  let earnedPoints = 0;
  let history = [];
  const rawApi = process.env.GOEN_MAP_API_URL || "";
  if (rawApi) {
    try {
      const u = new URL(rawApi);
      const res = await fetch(`${u.origin}/api/goen-map/history`, {
        headers: { Authorization: "Bearer " + member.bearer },
        signal: AbortSignal.timeout(7000)
      });
      if (res.ok) {
        const data = await res.json();
        earnedPoints = Number.isFinite(Number(data?.points)) ? Math.max(0, Number(data.points)) : 0;
        history = Array.isArray(data?.stamps)
          ? data.stamps.slice(0, 10).map((s) => ({
              date: s.checkedInAt || s.date || "",
              label: s.storeName || s.storeId || "設置店チェックイン",
              delta: Number(s.points || 100)
            }))
          : [];
      }
    } catch (_) {}
  }
  return { available: true, earnedPoints, history };
}

/**
 * 店舗ごとの初期シードデータ（後工程で店舗管理ページから Blobs へ保存したデータが自動で優先される）
 */
function buildDefaultStoreData(storeId) {
  if (storeId === "C007") {
    return {
      storeId: "C007",
      slug: "nonnonya",
      name: "のんのん屋",
      kana: "のんのんや",
      tagline: "那須塩原・地元農家の朝採れ野菜と旬の恵み",
      category: "農産物直売所",
      themeColor: "#2e6b3e",
      accentColor: "#d96b27",
      heroImage: "/store-app/img/hero-nonnonya.svg",
      logoText: "のんのん屋",
      characterImage: "/store-app/img/char-nonnonya.png",
      storeInfo: {
        address: "栃木県那須塩原市島方534-3",
        hours: "9時〜18時",
        closedDays: "毎週水曜日、第一木曜日",
        phone: "090-7068-0917",
        access: "JR那須塩原駅から車で5分・駐車場あり",
        mapUrl: "https://www.google.com/maps/search/?api=1&query=%E6%A0%83%E6%9C%A8%E7%9C%8C%E9%82%A3%E9%A0%88%E5%A1%A9%E5%8E%9F%E5%B8%82%E5%B3%B6%E6%96%B9534-3+%E3%81%AE%E3%82%93%E3%81%AE%E3%82%93%E5%B1%8B",
        sns: [
          { label: "Instagram（@nonnonwu5）", url: "https://www.instagram.com/nonnonwu5/", type: "instagram" }
        ]
      },
      announcements: [
        {
          id: "news_001",
          category: "入荷情報",
          isNew: true,
          date: "2026-12-10",
          title: "【朝採れ】完熟いちご・蜜たっぷり焼き芋が入荷しました！",
          summary: "今朝も地元農家さんから甘い完熟いちごと、ほかほかの蜜とろ焼き芋が届いています。数に限りがありますのでお早めにどうぞ。",
          body: "いつも「のんのん屋」をご利用いただきありがとうございます。\n\n今朝も地元農家さん直送の朝採れ完熟いちごと、じっくり焼き上げた蜜たっぷり焼き芋が店頭に並びました。\n\nお取り置きや最新入荷状況は、アプリのプッシュ通知をONにしていただくとリアルタイムでお知らせが届きます！"
        },
        {
          id: "news_002",
          category: "季節のおすすめ",
          isNew: true,
          date: "2026-12-08",
          title: "那須塩原産の新米コシヒカリ、精米したてで販売中",
          summary: "つやと甘みが自慢の地元産コシヒカリ。5kg・10kgのほか、お試しサイズもご用意しています。",
          body: "地元農家さんが丹精込めて育てた那須塩原産コシヒカリを、農家直送価格で販売しています。\n\n炊き立ての香りとふっくらした甘みを、ぜひ毎日の食卓でお楽しみください。"
        },
        {
          id: "news_003",
          category: "お店からのお知らせ",
          isNew: false,
          date: "2026-12-01",
          title: "のんのん屋 専用Webアプリ＆来店スタンプカードがスタート！",
          summary: "ご来店ごとに貯まる独自スタンプカードが登場！5個貯まるとのんのん屋オリジナル特典をプレゼントします。",
          body: "のんのん屋のお客様専用のWebアプリが誕生しました！\n\n・新着入荷やおすすめ商品をスマホですぐ確認\n・ご来店QRで貯まる「のんのん屋 来店スタンプカード」\n・縁musubi会員様向けの限定割引券＆共通ポイント\n\nぜひホーム画面に追加＆通知を許可してご活用ください。"
        }
      ],
      products: [
        {
          id: "prod_ichigo",
          name: "朝採れ 完熟いちご",
          category: "旬のくだもの",
          priceText: "店頭価格（時価）",
          badge: "NEW・入荷",
          isNew: true,
          isRecommended: true,
          arrivalNote: "毎朝9時ごろ農家さん直送で入荷",
          shortDesc: "摘みたての濃い甘みと華やかな香り。スーパーでは味わえない完熟の鮮度です。",
          description: "那須塩原の地元農家さんが、一番甘い完熟のタイミングで朝摘みした自慢のいちごです。箱入り・パック売りをご用意しており、ご家庭用にも手土産にも大人気です。",
          seasonNote: "12月〜5月限定",
          image: "/store-app/img/prod-ichigo.svg"
        },
        {
          id: "prod_yakiimo",
          name: "蜜とろ 焼き芋",
          category: "店内焼き上げ",
          priceText: "1本 350円〜（仮表示）",
          badge: "おすすめ",
          isNew: true,
          isRecommended: true,
          arrivalNote: "毎日10:00〜順次焼き上がり",
          shortDesc: "じっくり丁寧に焼き上げた、ねっとり濃厚で蜜たっぷりの甘い焼き芋。",
          description: "低温で時間をかけて焼き上げることで、さつまいも本来の甘みを最大限に引き出しました。割ると中から蜜があふれる、冬の定番ご褒美おやつです。",
          seasonNote: "10月〜4月限定",
          image: "/store-app/img/prod-yakiimo.svg"
        },
        {
          id: "prod_rice",
          name: "那須塩原産 コシヒカリ（新米）",
          category: "お米",
          priceText: "5kg 店頭表示価格",
          badge: "定番人気",
          isNew: false,
          isRecommended: true,
          arrivalNote: "通年販売（精米したて）",
          shortDesc: "那須連山の清らかな水で育った地元産コシヒカリ。冷めても美味しい甘み。",
          description: "地元農家から直接仕入れる那須塩原産コシヒカリ。つや・香り・粘りのバランスが抜群で、おにぎりやお弁当にもぴったりです。",
          seasonNote: "通年販売",
          image: "/store-app/img/prod-rice.svg"
        },
        {
          id: "prod_miso",
          name: "地元 手作り無添加味噌",
          category: "加工品・発酵食品",
          priceText: "1パック 550円（仮表示）",
          badge: "こだわり",
          isNew: false,
          isRecommended: false,
          arrivalNote: "入荷中",
          shortDesc: "地元産の大豆と米麹でじっくり熟成させた、深いコクと優しい香りの手作り味噌。",
          description: "添加物を一切使わず、昔ながらの製法でじっくり仕込んだ手作り味噌です。毎日の味噌汁がぐっと美味しくなるとリピーター続出の逸品です。",
          seasonNote: "通年販売",
          image: "/store-app/img/prod-miso.svg"
        }
      ],
      storePerks: [
        {
          id: "perk_001",
          title: "旬の採れたて野菜・おまけ1品プレゼント",
          tag: "アプリ提示特典",
          condition: "1,000円以上お買い上げ時にこの画面をスタッフへご提示ください（値引きではなく商品サービス特典）",
          note: "※内容は当日の入荷状況により変わります（仮表示）"
        },
        {
          id: "perk_002",
          title: "完熟いちご・限定商品の入荷先行お知らせ",
          tag: "通知ON限定",
          condition: "トップページの「新着情報を受け取る」をONにされたお客様へ、限定商品の入荷をいち早くお届けします。",
          note: "※売り切れ次第終了の希少品も優先チェックできます"
        }
      ],
      memberDiscounts: [
        {
          id: "disc_c007_welcome",
          title: "縁musubi会員限定 100円割引券",
          discountText: "100円 OFF",
          condition: "1,000円（税込）以上のお買い上げで1回ご利用いただけます。",
          restrictions: "※縁musubi会員様限定／縁musubi共通ポイントとの併用はできません／お一人様1回限り（使用済みロック）",
          expiresAt: "2027-03-31"
        },
        {
          id: "disc_c007_season",
          title: "縁musubi会員限定 焼き芋・旬果 50円割引券",
          discountText: "50円 OFF",
          condition: "焼き芋または旬のくだものご購入時に1回ご利用いただけます。",
          restrictions: "※縁musubi会員様限定／縁musubi共通ポイントとの併用はできません／他割引券との併用不可",
          expiresAt: "2027-03-31"
        }
      ],
      stampCard: {
        title: "のんのん屋 来店スタンプカード",
        goal: 5,
        rewardTitle: "のんのん屋おすすめ季節の逸品（または手作り味噌ミニ等）1点プレゼント",
        ruleNote: "※縁musubi共通ポイントとは別の、のんのん屋独自スタンプです。1日1回、店頭QRコード読み取りで1個付与されます。（スタンプ数・特典は仮表示）",
        validQrTokens: ["NONNONYA_C007_VISIT_QR", "C007_STAMP_2026"]
      },
      videos: [],
      pushSettings: {
        defaultTitle: "のんのん屋",
        sampleBody: "新商品が入荷しました！"
      }
    };
  }

  // 将来の他設置店向け汎用フォールバック
  return {
    storeId,
    slug: storeId.toLowerCase(),
    name: `縁musubi設置店（${storeId}）`,
    tagline: "地域の魅力をお届けする店舗専用Webアプリ",
    category: "設置店",
    themeColor: "#2e6b3e",
    accentColor: "#d96b27",
    heroImage: "/store-app/img/hero-default.svg",
    logoText: storeId,
    characterImage: `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(storeId)}`,
    storeInfo: { address: "", hours: "", closedDays: "", phone: "", access: "", mapUrl: "", sns: [] },
    announcements: [],
    products: [],
    storePerks: [],
    memberDiscounts: [],
    stampCard: {
      title: "来店スタンプカード",
      goal: 5,
      rewardTitle: "店舗オリジナル特典プレゼント",
      ruleNote: "※1日1回、店頭QRコード読み取りで1個付与されます。",
      validQrTokens: [`${storeId}_VISIT_QR`]
    },
    videos: [],
    pushSettings: { defaultTitle: "縁musubi設置店", sampleBody: "新着情報があります！" }
  };
}

const SEEDED_PARTNER_TOKENS = {
  "tok_shop_c001_da63x9dmvfxzljd": { shopId: "C001", shopName: "那須ミッドシティホテル" },
  "tok_shop_c007_u03df9xmwiz8dc1": { shopId: "C007", shopName: "のんのん屋" },
  "tok_shop_c007_cxv7w3gmwzzxibk": { shopId: "C007", shopName: "のんのん屋" }
};

function getPartnerTokenStore(request, context) {
  return isProductionEnv(request, context)
    ? getStore({ name: "goen-partner-tokens-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-partner-tokens-preview-v1", consistency: "strong" });
}

function getDeliveryStore(request, context) {
  return isProductionEnv(request, context)
    ? getStore({ name: "goen-partner-requests-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-partner-requests-preview-v1", consistency: "strong" });
}

async function resolvePartnerToken(token, request, context) {
  if (!token || !/^tok_(?:shop|spot)_[a-z0-9_]{6,120}$/.test(token)) return null;
  try {
    const rec = await getPartnerTokenStore(request, context).get(`token:${token}`, { type: "json" }).catch(() => null);
    if (rec && rec.shopId) return { shopId: String(rec.shopId).trim(), shopName: rec.shop?.info?.name || rec.shopId };
  } catch (_) {}
  return SEEDED_PARTNER_TOKENS[token] || null;
}

async function fetchStoreDeliveries(request, context, storeId) {
  try {
    const dStore = getDeliveryStore(request, context);
    const { blobs = [] } = await dStore.list({ prefix: `deliv:${storeId}:` }).catch(() => ({ blobs: [] }));
    const items = await Promise.all(blobs.map((b) => dStore.get(b.key, { type: "json" }).catch(() => null)));
    return items
      .filter((x) => x && x.id && !x.deleted && x.videoSrc)
      .sort((a, b) => String(b.deliveryDate || b.updated_at || "").localeCompare(String(a.deliveryDate || a.updated_at || "")))
      .map((x) => ({
        id: x.id,
        title: x.title || "PRショート動画",
        category: x.type === "neighbor" ? "近隣紹介動画" : "自店ショート動画",
        description: x.caption || "",
        videoUrl: x.videoSrc,
        deliveryDate: x.deliveryDate || ""
      }));
  } catch (_) {
    return [];
  }
}

async function fetchStoreCoupons(request, context, storeId) {
  try {
    const cStore = getCouponStore(request, context);
    const list = await cStore.get(`store/${storeId}.json`, { type: "json" }).catch(() => null);
    const items = Array.isArray(list?.coupons) ? list.coupons : Array.isArray(list) ? list : [];
    return items
      .filter((c) => c && c.active !== false && !c.deleted)
      .slice(0, 10)
      .map((c) => ({
        id: c.id || "",
        title: c.title || "縁musubi会員特典",
        description: c.description || c.condition || "",
        requiredPoints: Number(c.requiredPoints || c.points || 0)
      }));
  } catch (_) {
    return [];
  }
}

async function fetchDynamicStoreMeta(storeId) {
  let meta = null;
  // 1. 設置店マスタ（store-overrides）から検索
  try {
    const ovStore = getStore({ name: "goen-store-overrides-v1", consistency: "strong" });
    const ov = await ovStore.get(`override:${storeId}`, { type: "json" }).catch(() => null);
    if (ov && !ov.deleted && ov.name) {
      meta = {
        name: String(ov.name),
        address: String(ov.address || ""),
        category: String(ov.category || ov.industry || "設置店"),
        tagline: String(ov.description || `${ov.name}の店舗専用Webアプリ`).slice(0, 140),
        entrancePhoto: String(ov.entrancePhotoUrl || ov.photoUrl || ""),
        officialUrl: String(ov.url || ov.officialUrl || ""),
        googleMapUrl:
          String(ov.googleMapUrl || ov.googleMapsUrl || "") ||
          (ov.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ov.address + " " + ov.name)}` : ""),
        snsUrl: String(ov.snsUrl || ov.instagramUrl || "")
      };
    }
  } catch (_) {}

  // 2. 紹介店台帳（Firestore shared_network_spots）から検索（storeId直接 または PARTNER_<storeId>）
  const tryDocIds = [storeId];
  if (/^C\d+$/i.test(storeId)) tryDocIds.push(`PARTNER_${storeId}`);
  for (const docId of tryDocIds) {
    try {
      const fsRes = await fetch(
        `https://firestore.googleapis.com/v1/projects/goengirl-95ce6/databases/(default)/documents/shared_network_spots/${encodeURIComponent(docId)}`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (!fsRes.ok) continue;
      const doc = await fsRes.json();
      const f = doc?.fields || {};
      const name = f.name?.stringValue || "";
      if (!name) continue;
      const address = f.address?.stringValue || meta?.address || "";
      const officialUrl = f.official_url?.stringValue || f.hp_url?.stringValue || meta?.officialUrl || "";
      const snsUrl = f.sns_other_url?.stringValue || f.sns_url?.stringValue || meta?.snsUrl || "";
      const mapUrl =
        f.google_maps_url?.stringValue ||
        meta?.googleMapUrl ||
        (address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address + " " + name)}` : "");
      const assets = f.assets?.arrayValue?.values || [];
      const firstAssetUrl = assets
        .map((v) => v?.mapValue?.fields?.url?.stringValue || v?.stringValue || "")
        .find((u) => /^https?:\/\//i.test(u)) || "";
      const entrancePhoto =
        f.entrance_photo_url?.stringValue ||
        f.entrance_16x9_url?.stringValue ||
        meta?.entrancePhoto ||
        firstAssetUrl ||
        "";
      const cleanSpotText = (v) => {
        const s = String(v || "").trim();
        if (!s || s.includes("【AI自動抽出モード】") || s.startsWith("【提携企業・店舗】")) return "";
        return s;
      };
      return {
        name: meta?.name || name,
        address,
        category: f.category?.stringValue || meta?.category || "提携・紹介店舗",
        tagline: (cleanSpotText(f.main_feature?.stringValue) || cleanSpotText(f.experience?.stringValue) || cleanSpotText(meta?.tagline) || `${name}の縁musubi公式ページ`).slice(0, 140),
        description: cleanSpotText(f.experience?.stringValue) || cleanSpotText(f.main_feature?.stringValue) || "",
        hours: f.business_hours?.stringValue || f.hours?.stringValue || "",
        closedDays: f.closed_days?.stringValue || "",
        phone: f.phone?.stringValue || f.tel?.stringValue || "",
        access: f.access?.stringValue || "",
        entrancePhoto,
        officialUrl,
        googleMapUrl: mapUrl,
        snsUrl
      };
    } catch (_) {}
  }

  // 3. C007等の場合、Firestore一覧から store_id == storeId の最新 PARTNER_STORE を補完
  if (/^C\d+$/i.test(storeId) && (!meta?.entrancePhoto || !meta?.googleMapUrl || !meta?.snsUrl)) {
    try {
      const listRes = await fetch(
        "https://firestore.googleapis.com/v1/projects/goengirl-95ce6/databases/(default)/documents/shared_network_spots?pageSize=200",
        { signal: AbortSignal.timeout(5000) }
      );
      if (listRes.ok) {
        const listJson = await listRes.json();
        const hit = (listJson.documents || []).find((d) => d?.fields?.store_id?.stringValue === storeId);
        if (hit) {
          const f = hit.fields || {};
          meta = {
            name: meta?.name || f.name?.stringValue || storeId,
            address: meta?.address || f.address?.stringValue || "",
            category: meta?.category || f.category?.stringValue || "設置店",
            tagline: meta?.tagline || `${f.name?.stringValue || storeId}の店舗専用Webアプリ`,
            entrancePhoto: meta?.entrancePhoto || f.entrance_photo_url?.stringValue || "",
            officialUrl: meta?.officialUrl || f.official_url?.stringValue || "",
            googleMapUrl: meta?.googleMapUrl || f.google_maps_url?.stringValue || "",
            snsUrl: meta?.snsUrl || f.sns_other_url?.stringValue || ""
          };
        }
      }
    } catch (_) {}
  }
  return meta;
}

async function loadStoreConfig(store, storeId, request, context) {
  const saved = await store.get(`store:${storeId}:config`, { type: "json" }).catch(() => null);
  const fallback = buildDefaultStoreData(storeId);
  const [meta, annualProfile, liveVideos, liveCoupons, postsRec] = await Promise.all([
    fetchDynamicStoreMeta(storeId),
    fetchPartnerAnnualProfile(request, context, storeId),
    fetchStoreDeliveries(request, context, storeId),
    fetchStoreCoupons(request, context, storeId),
    store.get(`store:${storeId}:posts`, { type: "json" }).catch(() => null)
  ]);

  const base = saved && typeof saved === "object"
    ? {
        ...fallback,
        ...saved,
        storeId,
        storeInfo: { ...fallback.storeInfo, ...(saved.storeInfo || {}) },
        stampCard: { ...fallback.stampCard, ...(saved.stampCard || {}) }
      }
    : fallback;

  const savedOfficialUrl = String(saved?.links?.officialUrl || "").trim();
  const savedSnsUrl = String(saved?.links?.snsUrl || "").trim();
  const savedGoogleMapUrl = String(saved?.links?.googleMapUrl || "").trim();

  const officialUrl =
    savedOfficialUrl ||
    meta?.officialUrl ||
    annualProfile?.official_url ||
    (base.storeInfo?.sns || []).find((x) => x.type === "web")?.url ||
    "";
  const snsUrl =
    savedSnsUrl ||
    meta?.snsUrl ||
    annualProfile?.sns_url ||
    (Array.isArray(annualProfile?.sns_urls) ? annualProfile.sns_urls[0] : "") ||
    (base.storeInfo?.sns || []).find((x) => x.type === "instagram" || x.type === "sns")?.url ||
    "";
  const googleMapUrl =
    savedGoogleMapUrl ||
    meta?.googleMapUrl ||
    annualProfile?.google_maps_url ||
    base.storeInfo?.mapUrl ||
    "";

  // 登録済み公式HP URLから営業時間・定休日・電話番号・紹介文・アクセスを自動抽出（24時間Blobsキャッシュ）
  const urlExtracted = officialUrl
    ? await extractStoreInfoFromUrl(store, storeId, officialUrl)
    : null;

  const entrancePhoto =
    meta?.entrancePhoto ||
    (storeId === "C007"
      ? "/spot/img/supporter-nonnonya.jpg"
      : storeId === "C001"
        ? "/spot/img/supporter-nasu-midcity-hotel.jpg"
        : storeId === "C003"
          ? "/spot/img/supporter-koufukuji.jpg"
          : storeId === "C004"
            ? "/spot/img/supporter-komarusan.jpg"
            : storeId === "C005"
              ? "/spot/img/supporter-nasuraiger.jpg"
              : storeId === "C006"
                ? "/spot/img/supporter-nasuyama-chiharu.jpg"
                : urlExtracted?.ogImage || base.heroImage);

  // 店舗紹介文（管理ページでの直接保存 ＞ 公式HP抽出 ＞ 台帳の店舗紹介 ＞ 年間企画プロフィール）
  const rawMetaDesc = String(meta?.description || "").trim();
  const cleanMetaDesc = (rawMetaDesc.startsWith("【提携企業・店舗】") || rawMetaDesc.includes("【AI自動抽出モード】"))
    ? ""
    : rawMetaDesc;
  const savedDescription = String(saved?.description || "").trim();
  const description =
    savedDescription ||
    urlExtracted?.description ||
    cleanMetaDesc ||
    String(annualProfile?.features || "").trim() ||
    (storeId === "C007"
      ? "那須塩原市島方の農産物直売所「のんのん屋」。地元農家さんが愛情込めて育てた完熟いちごや新米、低温でじっくり焼き上げた紅はるかの焼き芋など、那須塩原の旬の恵みをお届けしています。"
      : "");

  // おすすめ商品・特徴リスト（管理ページで保存した写真付きおすすめ商品 ＞ 年間企画プロフィール）
  const highlights = [];
  if (Array.isArray(saved?.hpProducts) && saved.hpProducts.length > 0) {
    for (const p of saved.hpProducts) {
      if (!p || !p.title) continue;
      highlights.push({
        id: String(p.id || ""),
        title: String(p.title).trim(),
        badge: String(p.badge || "").trim(),
        summary: String(p.summary || "").trim(),
        producer: String(p.producer || "").trim(),
        ...(p.photoDataUrl ? { photoDataUrl: String(p.photoDataUrl) } : {})
      });
    }
  } else if (Array.isArray(annualProfile?.retail_products)) {
    for (const p of annualProfile.retail_products) {
      if (!p || !p.name) continue;
      const period = p.all_year
        ? "通年販売"
        : (p.sales_start_month && p.sales_end_month ? `${p.sales_start_month}月〜${p.sales_end_month}月頃` : "");
      highlights.push({
        title: String(p.name).trim(),
        badge: period || "おすすめ商品",
        summary: [p.features, p.appeal_points].filter(Boolean).join("\n").trim(),
        producer: p.producer_name ? `${p.producer_location ? p.producer_location + "・" : ""}${p.producer_name}` : ""
      });
    }
  } else if (annualProfile?.main_products) {
    highlights.push({
      title: "おすすめ・主な取扱商品",
      badge: "店舗登録情報",
      summary: String(annualProfile.main_products).trim(),
      producer: ""
    });
  }

  // 仮表示文言は出力せず、実データがある項目だけ返す
  const cleanInfoField = (v) => {
    const s = String(v || "").trim();
    if (!s || s.includes("仮表示") || s.includes("準備中（管理画面")) return "";
    return s;
  };

  const savedInfo = saved?.storeInfo && typeof saved.storeInfo === "object" ? saved.storeInfo : {};
  const resolvedAddress =
    cleanInfoField(savedInfo.address) ||
    cleanInfoField(meta?.address) ||
    cleanInfoField(annualProfile?.address) ||
    cleanInfoField(urlExtracted?.address) ||
    cleanInfoField(base.storeInfo?.address);
  const resolvedHours =
    cleanInfoField(savedInfo.hours) ||
    cleanInfoField(urlExtracted?.hours) ||
    cleanInfoField(meta?.hours) ||
    cleanInfoField(base.storeInfo?.hours);
  const resolvedClosedDays =
    cleanInfoField(savedInfo.closedDays) ||
    cleanInfoField(urlExtracted?.closedDays) ||
    cleanInfoField(meta?.closedDays) ||
    cleanInfoField(base.storeInfo?.closedDays);
  const resolvedPhone =
    cleanInfoField(savedInfo.phone) ||
    cleanInfoField(urlExtracted?.phone) ||
    cleanInfoField(meta?.phone) ||
    cleanInfoField(base.storeInfo?.phone);
  const resolvedAccess =
    cleanInfoField(savedInfo.access) ||
    cleanInfoField(urlExtracted?.access) ||
    cleanInfoField(meta?.access) ||
    cleanInfoField(base.storeInfo?.access);

  const posts = Array.isArray(postsRec?.items) ? postsRec.items.slice(0, 20) : [];
  const videos = liveVideos;
  const savedTagline = String(saved?.tagline || "").trim();
  const hpPage = saved?.hpPage && typeof saved.hpPage === "object" ? saved.hpPage : {};
  const hpBuilder = saved?.hpBuilder && typeof saved.hpBuilder === "object" ? saved.hpBuilder : {};
  const isInstallStore = /^C\d+$/i.test(storeId);
  const resolvedCharacterImage = !isInstallStore
    ? ""
    : storeId === "C001"
      ? "/assets/karino-milk-midcity.png"
      : storeId === "C007"
        ? "/store-app/img/char-nonnonya.png"
        : (base.characterImage || `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(storeId)}`);

  return {
    ...base,
    name: storeId === "C007" ? base.name : (meta?.name || annualProfile?.store_name || base.name),
    category: storeId === "C007" ? base.category : (meta?.category || annualProfile?.plan_industry || base.category),
    tagline: savedTagline || (storeId === "C007" ? base.tagline : (meta?.tagline || (description ? description.slice(0, 90) : base.tagline))),
    description,
    hpPage,
    hpBuilder,
    highlights,
    heroImage: entrancePhoto || base.heroImage,
    characterImage: resolvedCharacterImage,
    links: {
      officialUrl,
      googleMapUrl:
        googleMapUrl ||
        (resolvedAddress ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(resolvedAddress + " " + (meta?.name || base.name))}` : ""),
      snsUrl
    },
    storeInfo: {
      kana: cleanInfoField(savedInfo.kana) || cleanInfoField(base.kana),
      address: resolvedAddress,
      hours: resolvedHours,
      closedDays: resolvedClosedDays,
      phone: resolvedPhone,
      access: resolvedAccess,
      parking: cleanInfoField(savedInfo.parking),
      creditCards: cleanInfoField(savedInfo.creditCards),
      eMoney: cleanInfoField(savedInfo.eMoney),
      smoking: cleanInfoField(savedInfo.smoking),
      kodawari: cleanInfoField(savedInfo.kodawari),
      instagramAccount: annualProfile?.instagram_collab_account || "",
      mapUrl: googleMapUrl
    },
    videos,
    liveCoupons,
    posts,
    goenMapUrl: `/goen-map/store.html?id=${encodeURIComponent(storeId)}`,
    memberAppUrl: "/member/"
  };
}

export default async (request, context) => {
  const url = new URL(request.url);
  const store = getAppStore(request, context);
  const today = jstToday();

  if (request.method === "GET") {
    const action = String(url.searchParams.get("action") || "bootstrap").trim();
    const storeId = sanitizeStoreId(url.searchParams.get("storeId") || url.searchParams.get("store") || "C007");

    if (action === "bootstrap") {
      const config = await loadStoreConfig(store, storeId, request, context);
      const vapidPublicKey = String(process.env.FCM_WEB_VAPID_KEY || "").trim();
      // validQrTokens はクライアントへ生の秘密一覧を出さず、検証はサーバーで行う
      const safeConfig = {
        ...config,
        stampCard: {
          title: config.stampCard.title,
          goal: config.stampCard.goal,
          rewardTitle: config.stampCard.rewardTitle,
          ruleNote: config.stampCard.ruleNote
        }
      };
      return json({
        ok: true,
        today,
        store: safeConfig,
        pushConfig: {
          fcmEnabled: Boolean(vapidPublicKey),
          vapidPublicKey: vapidPublicKey || ""
        }
      });
    }

    if (action === "member_state") {
      const member = await resolveMemberAuth(request);
      const visitorId = sanitizeActorKey(url.searchParams.get("visitorId") || "");
      const actorKey = member ? `member_${member.memberId}` : (visitorId ? `guest_${visitorId}` : "");

      let stampState = { count: 0, totalEarned: 0, lastStampDay: "", history: [], rewardHistory: [] };
      if (actorKey) {
        const savedStamp = await store.get(`stamp:${storeId}:${actorKey}`, { type: "json" }).catch(() => null);
        if (savedStamp) stampState = savedStamp;
      }

      let usedDiscounts = {};
      let commonPoints = { available: false, earnedPoints: 0, spentPoints: 0, balance: 0, history: [] };
      if (member) {
        const discRec = await store.get(`discounts:${storeId}:${member.memberId}`, { type: "json" }).catch(() => null);
        usedDiscounts = discRec?.used || {};

        const earned = await fetchGoenCommonPoints(member);
        const couponStore = getCouponStore(request, context);
        const usageRec = await couponStore.get(`usage/${member.uid}.json`, { type: "json" }).catch(() => null);
        const spentPoints = Number(usageRec?.spentPoints) || 0;
        commonPoints = {
          available: true,
          earnedPoints: earned.earnedPoints,
          spentPoints,
          balance: Math.max(0, earned.earnedPoints - spentPoints),
          history: earned.history
        };
      }

      return json({
        ok: true,
        today,
        authenticated: Boolean(member),
        member: member ? { memberId: member.memberId, authType: member.authType } : null,
        stampState,
        usedDiscounts,
        commonPoints
      });
    }

    if (action === "list_push_tokens") {
      if (!hasValidAdminAuth(request)) {
        return json({ ok: false, error: "Admin authentication required" }, 401);
      }
      const { blobs } = await store.list({ prefix: `push:${storeId}:` });
      const items = await Promise.all(
        blobs.map((b) => store.get(b.key, { type: "json" }).catch(() => null))
      );
      const tokens = items.filter((x) => x && x.token && x.enabled !== false);
      return json({ ok: true, storeId, count: tokens.length, tokens });
    }

    return json({ ok: false, error: "Unsupported GET action" }, 400);
  }

  if (request.method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ ok: false, error: "Invalid JSON" }, 400);
    }

    const action = String(body?.action || "").trim();
    const storeId = sanitizeStoreId(body?.storeId || "C007");
    const config = await loadStoreConfig(store, storeId, request, context);

    // 0-b. 設置店からの「縁musubiアプリ ページ情報 / 公式ホームページ情報」の保存
    if (action === "save_page_settings") {
      const partnerToken = String(body?.partnerToken || "").trim();
      const verified = partnerToken ? await resolvePartnerToken(partnerToken, request, context) : null;
      const isAdminOk = hasValidAdminAuth(request);
      if (!isAdminOk && (!verified || verified.shopId.toUpperCase() !== storeId.toUpperCase())) {
        return json({ ok: false, error: "店舗の認証が必要です。" }, 401);
      }
      const section = String(body?.section || "app").trim();
      const cfgKey = `store:${storeId}:config`;
      const curCfg = (await store.get(cfgKey, { type: "json" }).catch(() => null)) || {};
      const nextCfg = {
        ...curCfg,
        storeInfo: { ...(curCfg.storeInfo || {}) },
        links: { ...(curCfg.links || {}) },
        hpPage: { ...(curCfg.hpPage || {}) },
        updatedAt: new Date().toISOString()
      };

      const cleanStr = (v, maxLen = 400) => String(v ?? "").trim().slice(0, maxLen);
      const cleanUrl = (v) => {
        const s = String(v ?? "").trim().slice(0, 600);
        if (!s) return "";
        return /^https?:\/\//i.test(s) ? s : "";
      };

      if (section === "unified") {
        const d = body?.data || {};
        const desc = cleanStr(d.description, 1000);
        const kana = cleanStr(d.kana, 120);
        const addr = cleanStr(d.address, 300);
        const hrs = cleanStr(d.hours, 200);
        const closed = cleanStr(d.closedDays, 200);
        const phone = cleanStr(d.phone, 60);
        const acc = cleanStr(d.access, 300);
        const parking = cleanStr(d.parking, 160);
        const creditCards = cleanStr(d.creditCards, 160);
        const eMoney = cleanStr(d.eMoney, 160);
        const smoking = cleanStr(d.smoking, 160);
        const kodawari = cleanStr(d.kodawari, 300);
        const official = cleanUrl(d.officialUrl);
        const gmap = cleanUrl(d.googleMapUrl);
        const sns = cleanUrl(d.snsUrl);
        const heroTitle = cleanStr(d.heroTitle, 140);
        nextCfg.tagline = cleanStr(d.tagline || heroTitle.replace(/\s+/g, " "), 160);
        nextCfg.description = desc;
        nextCfg.storeInfo.kana = kana;
        nextCfg.storeInfo.address = addr;
        nextCfg.storeInfo.hours = hrs;
        nextCfg.storeInfo.closedDays = closed;
        nextCfg.storeInfo.phone = phone;
        nextCfg.storeInfo.access = acc;
        nextCfg.storeInfo.parking = parking;
        nextCfg.storeInfo.creditCards = creditCards;
        nextCfg.storeInfo.eMoney = eMoney;
        nextCfg.storeInfo.smoking = smoking;
        nextCfg.storeInfo.kodawari = kodawari;
        if (d.officialUrl !== undefined) nextCfg.links.officialUrl = official;
        nextCfg.links.googleMapUrl = gmap;
        nextCfg.links.snsUrl = sns;
        nextCfg.hpPage = {
          heroTitle,
          heroLead: desc,
          kana,
          hours: hrs,
          closedDays: closed,
          phone,
          address: addr,
          access: acc,
          parking,
          creditCards,
          eMoney,
          smoking,
          kodawari,
          officialUrl: official,
          googleMapUrl: gmap,
          snsUrl: sns,
          updatedAt: new Date().toISOString()
        };
      } else if (section === "app") {
        const d = body?.data || {};
        nextCfg.tagline = cleanStr(d.tagline, 160);
        nextCfg.description = cleanStr(d.description, 1000);
        nextCfg.storeInfo.address = cleanStr(d.address, 300);
        nextCfg.storeInfo.hours = cleanStr(d.hours, 200);
        nextCfg.storeInfo.closedDays = cleanStr(d.closedDays, 200);
        nextCfg.storeInfo.phone = cleanStr(d.phone, 60);
        nextCfg.storeInfo.access = cleanStr(d.access, 300);
        nextCfg.links.officialUrl = cleanUrl(d.officialUrl);
        nextCfg.links.googleMapUrl = cleanUrl(d.googleMapUrl);
        nextCfg.links.snsUrl = cleanUrl(d.snsUrl);
      } else if (section === "hp") {
        const d = body?.data || {};
        nextCfg.hpPage = {
          heroTitle: cleanStr(d.heroTitle, 140),
          heroLead: cleanStr(d.heroLead, 1000),
          hours: cleanStr(d.hours, 200),
          closedDays: cleanStr(d.closedDays, 200),
          phone: cleanStr(d.phone, 60),
          address: cleanStr(d.address, 300),
          access: cleanStr(d.access, 300),
          googleMapUrl: cleanUrl(d.googleMapUrl),
          snsUrl: cleanUrl(d.snsUrl),
          updatedAt: new Date().toISOString()
        };
      } else if (section === "hp_products") {
        const rawList = Array.isArray(body?.products) ? body.products.slice(0, 8) : [];
        nextCfg.hpProducts = rawList
          .map((p, idx) => {
            const title = cleanStr(p?.title, 100);
            if (!title) return null;
            const photoRaw = String(p?.photoDataUrl || "").trim();
            const photoDataUrl = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]{1,700000}$/.test(photoRaw) ? photoRaw : "";
            return {
              id: cleanStr(p?.id || `hp_prod_${idx + 1}`, 60),
              title,
              badge: cleanStr(p?.badge, 40),
              summary: cleanStr(p?.summary, 400),
              producer: cleanStr(p?.producer, 80),
              ...(photoDataUrl ? { photoDataUrl } : {})
            };
          })
          .filter(Boolean);
      } else if (section === "hp_builder") {
        const d = body?.data || {};
        const tpl = ["standard", "modern", "visual"].includes(String(d.templateId || "")) ? String(d.templateId) : "standard";
        const heroPhotoRaw = String(d.heroPhotoDataUrl || "").trim();
        const heroPhotoDataUrl = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]{1,900000}$/.test(heroPhotoRaw)
          ? heroPhotoRaw
          : (heroPhotoRaw === "" ? "" : String(curCfg?.hpBuilder?.heroPhotoDataUrl || ""));
        const rawVideos = Array.isArray(d.customVideos) ? d.customVideos.slice(0, 6) : [];
        const customVideos = rawVideos
          .map((v) => {
            const urlStr = cleanUrl(v?.url);
            if (!urlStr) return null;
            return {
              title: cleanStr(v?.title || "紹介動画", 100),
              url: urlStr
            };
          })
          .filter(Boolean);
        const rawGa4 = String(d.ga4MeasurementId || "").trim().toUpperCase();
        const ga4MeasurementId = /^G-[A-Z0-9]{6,16}$/.test(rawGa4) ? rawGa4 : "";
        const rawDomain = String(d.customDomain || "")
          .trim()
          .replace(/^https?:\/\//i, "")
          .replace(/\/.*$/, "")
          .slice(0, 120);
        nextCfg.hpBuilder = {
          enabled: d.enabled !== false,
          templateId: tpl,
          industry: cleanStr(d.industry, 40),
          heroCatch: cleanStr(d.heroCatch, 120),
          heroSub: cleanStr(d.heroSub, 600),
          heroPhotoDataUrl,
          freeSectionTitle: cleanStr(d.freeSectionTitle, 80),
          freeSectionBody: cleanStr(d.freeSectionBody, 2000),
          customVideos,
          customDomain: rawDomain,
          ga4MeasurementId,
          updatedAt: new Date().toISOString()
        };
      } else {
        return json({ ok: false, error: "Invalid section" }, 400);
      }

      await store.setJSON(cfgKey, nextCfg);
      const reloaded = await loadStoreConfig(store, storeId, request, context);
      return json({ ok: true, store: reloaded });
    }

    // 0. 設置店からの「今日のお知らせ（写真1枚＋ひとこと）」投稿・削除（設置店トークンまたは運営管理者認証必須）
    if (action === "create_post" || action === "delete_post") {
      const partnerToken = String(body?.partnerToken || "").trim();
      const verified = partnerToken ? await resolvePartnerToken(partnerToken, request, context) : null;
      const isAdminOk = hasValidAdminAuth(request);
      if (!isAdminOk && (!verified || verified.shopId.toUpperCase() !== storeId.toUpperCase())) {
        return json({ ok: false, error: "店舗の認証が必要です。" }, 401);
      }
      const postsKey = `store:${storeId}:posts`;
      const cur = (await store.get(postsKey, { type: "json" }).catch(() => null)) || { items: [] };
      let items = Array.isArray(cur.items) ? cur.items : [];

      if (action === "delete_post") {
        const postId = String(body?.postId || "").trim();
        items = items.filter((x) => x && x.id !== postId);
        await store.setJSON(postsKey, { items, updatedAt: new Date().toISOString() });
        return json({ ok: true, posts: items });
      }

      const text = String(body?.text || "").trim().slice(0, 400);
      if (!text) return json({ ok: false, error: "お知らせのひとことを入力してください。" }, 400);
      const photoRaw = String(body?.photoDataUrl || "").trim();
      const photoDataUrl = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]{1,900000}$/.test(photoRaw) ? photoRaw : "";
      const newPost = {
        id: "POST_" + Date.now(),
        date: today,
        createdAt: new Date().toISOString(),
        text,
        ...(photoDataUrl ? { photoDataUrl } : {})
      };
      items = [newPost, ...items].slice(0, 20);
      await store.setJSON(postsKey, { items, updatedAt: new Date().toISOString() });
      return json({ ok: true, post: newPost, posts: items });
    }

    // 1. 縁musubi会員限定割引券の使用済み確定（サーバー側二重利用防止）
    if (action === "redeem_discount") {
      const member = await resolveMemberAuth(request);
      if (!member) {
        return json({ ok: false, error: "縁musubi会員の認証が必要です。" }, 401);
      }
      const couponId = String(body?.couponId || "").trim();
      const target = (config.memberDiscounts || []).find((d) => d.id === couponId);
      if (!target) {
        return json({ ok: false, error: "指定された割引券が見つかりません。" }, 404);
      }
      if (target.expiresAt && target.expiresAt < today) {
        return json({ ok: false, error: "この割引券は有効期限が切れています。" }, 400);
      }

      const key = `discounts:${storeId}:${member.memberId}`;
      const rec = (await store.get(key, { type: "json" }).catch(() => null)) || { used: {} };
      if (rec.used[couponId]) {
        return json({ ok: false, error: "この割引券はすでに使用済みです（不正な複数利用は防止されています）。", alreadyUsed: true }, 409);
      }

      const usedAt = new Date().toISOString();
      rec.used[couponId] = {
        couponId,
        title: target.title,
        usedAt,
        usedDay: today,
        memberId: member.memberId
      };
      await store.setJSON(key, rec);
      return json({ ok: true, couponId, usedAt, usedDiscounts: rec.used });
    }

    // 2. 店舗独自の来店スタンプ付与（QRトークン検証＋同一日重複防止）
    if (action === "collect_stamp") {
      const member = await resolveMemberAuth(request);
      const visitorId = sanitizeActorKey(body?.visitorId || "");
      const actorKey = member ? `member_${member.memberId}` : (visitorId ? `guest_${visitorId}` : "");
      if (!actorKey) {
        return json({ ok: false, error: "端末識別IDを確認できませんでした。" }, 400);
      }

      const qrToken = String(body?.qrToken || "").trim();
      const validTokens = Array.isArray(config.stampCard?.validQrTokens) ? config.stampCard.validQrTokens : [];
      if (!qrToken || !validTokens.includes(qrToken)) {
        return json({ ok: false, error: "店頭の正規QRコードを読み取ってください（自己申告や無効コードでは付与できません）。" }, 403);
      }

      const key = `stamp:${storeId}:${actorKey}`;
      const cur = (await store.get(key, { type: "json" }).catch(() => null)) || {
        count: 0,
        totalEarned: 0,
        lastStampDay: "",
        history: [],
        rewardHistory: []
      };

      if (cur.lastStampDay === today) {
        return json({ ok: false, error: "本日の来店スタンプはすでに付与済みです（同一来店での重複付与防止）。", alreadyStampedToday: true, stampState: cur }, 409);
      }

      const goal = Number(config.stampCard?.goal || 5);
      const nextCount = Math.min(goal, Number(cur.count || 0) + 1);
      const nowIso = new Date().toISOString();
      const updated = {
        count: nextCount,
        totalEarned: Number(cur.totalEarned || 0) + 1,
        lastStampDay: today,
        history: [{ id: "ST_" + Date.now(), date: today, at: nowIso, delta: 1, note: "店頭QR来店スタンプ" }, ...(cur.history || [])].slice(0, 30),
        rewardHistory: cur.rewardHistory || []
      };
      await store.setJSON(key, updated);
      return json({ ok: true, stampState: updated });
    }

    // 3. スタンプ達成特典の交換（5個到達時のみ）
    if (action === "exchange_stamp_reward") {
      const member = await resolveMemberAuth(request);
      const visitorId = sanitizeActorKey(body?.visitorId || "");
      const actorKey = member ? `member_${member.memberId}` : (visitorId ? `guest_${visitorId}` : "");
      if (!actorKey) {
        return json({ ok: false, error: "端末識別IDを確認できませんでした。" }, 400);
      }

      const key = `stamp:${storeId}:${actorKey}`;
      const cur = (await store.get(key, { type: "json" }).catch(() => null)) || {
        count: 0,
        totalEarned: 0,
        lastStampDay: "",
        history: [],
        rewardHistory: []
      };
      const goal = Number(config.stampCard?.goal || 5);
      if (Number(cur.count || 0) < goal) {
        return json({ ok: false, error: `特典交換にはスタンプが${goal}個必要です（現在 ${cur.count || 0}個）。` }, 400);
      }

      const nowIso = new Date().toISOString();
      const updated = {
        ...cur,
        count: Number(cur.count || 0) - goal,
        rewardHistory: [
          {
            id: "RW_" + Date.now(),
            date: today,
            at: nowIso,
            rewardTitle: config.stampCard?.rewardTitle || "店舗独自特典",
            usedStamps: goal
          },
          ...(cur.rewardHistory || [])
        ].slice(0, 30)
      };
      await store.setJSON(key, updated);
      return json({ ok: true, stampState: updated });
    }

    // 4. FCM Webプッシュ通知トークンの安全登録（重複排除・店舗ID別管理）
    if (action === "register_push_token") {
      const fcmToken = String(body?.token || "").trim();
      if (!fcmToken || fcmToken.length < 20 || fcmToken.length > 4096) {
        return json({ ok: false, error: "有効な通知トークンではありません。" }, 400);
      }
      const member = await resolveMemberAuth(request);
      const tokenHash = crypto.createHash("sha256").update(fcmToken).digest("hex").slice(0, 24);
      const key = `push:${storeId}:${tokenHash}`;
      const record = {
        storeId,
        tokenHash,
        token: fcmToken,
        memberId: member?.memberId || null,
        visitorId: sanitizeActorKey(body?.visitorId || "") || null,
        platform: String(body?.platform || "").slice(0, 60),
        enabled: true,
        updatedAt: new Date().toISOString()
      };
      await store.setJSON(key, record);
      return json({ ok: true, registered: true, tokenHash });
    }

    // 5. 不要になったFCMトークンの解除・整理
    if (action === "unregister_push_token") {
      const fcmToken = String(body?.token || "").trim();
      if (!fcmToken) return json({ ok: true, unregistered: true });
      const tokenHash = crypto.createHash("sha256").update(fcmToken).digest("hex").slice(0, 24);
      await store.delete(`push:${storeId}:${tokenHash}`).catch(() => {});
      return json({ ok: true, unregistered: true });
    }

    return json({ ok: false, error: "Unsupported POST action" }, 400);
  }

  return json({ ok: false, error: "Method not allowed" }, 405);
};
