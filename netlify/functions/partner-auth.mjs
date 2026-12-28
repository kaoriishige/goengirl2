import crypto from "node:crypto";
import { getStore, getDeployStore } from "@netlify/blobs";

const ADMIN_EMAIL = "goengirl.ipc@gmail.com";
const ADMIN_COOKIE = "__Secure-goen_admin";

const ALLOWED_PLAN_INDUSTRIES = [
  "飲食店",
  "小売店",
  "宿泊施設",
  "観光施設",
  "農産物直売所",
  "神社仏閣",
  "その他"
];

// 既に案内メール等で配布済みの店舗トークン初期台帳（機密情報を含まないポータル識別情報のみ）
const SEEDED_TOKENS = {
  "tok_shop_c001_da63x9dmvfxzljd": {
    shopId: "C001",
    shop: {
      info: {
        id: "C001",
        name: "那須ミッドシティホテル",
        address: "栃木県那須塩原市大原間西1-10-6",
        plan_industry: "宿泊施設",
        plan_industry_other: "",
        character: "狩野みるく",
        characterImg: "../assets/karino-milk.png",
        status: "契約中",
        token: "tok_shop_c001_da63x9dmvfxzljd"
      }
    }
  },
  "tok_shop_c007_u03df9xmwiz8dc1": {
    shopId: "C007",
    shop: {
      info: {
        id: "C007",
        name: "のんのん屋",
        address: "栃木県那須塩原市島方534-3",
        plan_industry: "農産物直売所",
        plan_industry_other: "",
        character: "",
        characterImg: "",
        videoStartMonth: "2026-12",
        status: "契約中",
        token: "tok_shop_c007_u03df9xmwiz8dc1"
      }
    }
  },
  "tok_shop_c007_cxv7w3gmwzzxibk": {
    shopId: "C007",
    shop: {
      info: {
        id: "C007",
        name: "のんのん屋",
        address: "栃木県那須塩原市島方534-3",
        plan_industry: "農産物直売所",
        plan_industry_other: "",
        character: "",
        characterImg: "",
        videoStartMonth: "2026-12",
        status: "契約中",
        token: "tok_shop_c007_cxv7w3gmwzzxibk"
      }
    }
  }
};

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

function getTokenStore(request, context) {
  return isProductionEnv(request, context)
    ? getStore({ name: "goen-partner-tokens-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-partner-tokens-preview-v1", consistency: "strong" });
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

function hasValidAdminCookie(request) {
  const jar = parseCookies(request.headers.get("cookie"));
  if (isValidAdminJwt(jar[ADMIN_COOKIE])) return true;
  const authHeader = String(request.headers.get("authorization") || "");
  if (/^Bearer\s+/i.test(authHeader)) {
    return isValidAdminJwt(authHeader.replace(/^Bearer\s+/i, "").trim());
  }
  return false;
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

function getWallpaperStoreForAuth(request, context) {
  return isProductionEnv(request, context)
    ? getStore({ name: "goen-store-wallpapers-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-store-wallpapers-preview-v1", consistency: "strong" });
}

async function resolveFallbackCharacterImg(shopId, currentImg, request, context) {
  const clean = String(currentImg || "").trim();
  if (clean && !(shopId !== "C001" && clean.includes("karino-milk.png"))) {
    return clean;
  }
  try {
    const wpStore = getWallpaperStoreForAuth(request, context);
    const meta = await wpStore.getMetadata(`stores/${shopId}/character`).catch(() => null);
    if (meta && meta.metadata) {
      return `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(shopId)}`;
    }
    const rawOv = await wpStore.get("overrides/stores.json", { type: "text" }).catch(() => null);
    if (rawOv) {
      const ov = JSON.parse(rawOv);
      const iconUrl = String(ov?.[shopId]?.characterIconUrl || "").trim();
      if (iconUrl && !(shopId !== "C001" && iconUrl.includes("karino-milk.png"))) {
        return iconUrl;
      }
    }
  } catch (_) {}
  return clean;
}

const TOKEN_RE = /^tok_(?:shop|spot)_[a-z0-9_]{6,120}$/;

function generateSecurePartnerToken(shopId, tier) {
  const prefix = tier === "free_referral" ? "tok_spot" : "tok_shop";
  const cleanId = String(shopId || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20) || "store";
  const rand = crypto.randomBytes(9).toString("hex");
  return `${prefix}_${cleanId}_${rand}`;
}

function buildTierPayload(token, record) {
  const isFreeReferral = String(token || "").startsWith("tok_spot_") || record?.tier === "free_referral" || record?.shop?.info?.tier === "free_referral";
  const tier = isFreeReferral ? "free_referral" : "paid";
  const limits = isFreeReferral
    ? {
        maxFreeVideos: 3,
        maxCoupons: 1,
        annualPlanEnabled: false,
        networkInviteEnabled: false,
        spotsListEnabled: false
      }
    : {
        maxFreeVideos: 48,
        maxCoupons: null,
        annualPlanEnabled: true,
        networkInviteEnabled: true,
        spotsListEnabled: true
      };
  return { tier, limits };
}

async function fetchSpotUrlsFromFirestore(shopId) {
  const out = { officialUrl: "", googleMapUrl: "", snsUrl: "" };
  const safeId = String(shopId || "").replace(/[^A-Za-z0-9_-]/g, "");
  if (!safeId) return out;
  try {
    const fsUrl = `https://firestore.googleapis.com/v1/projects/goengirl-95ce6/databases/(default)/documents/shared_network_spots/${encodeURIComponent(safeId)}`;
    const res = await fetch(fsUrl, { signal: AbortSignal.timeout(3500) });
    if (!res.ok) return out;
    const doc = await res.json();
    const f = doc?.fields || {};
    const str = (k) => String(f?.[k]?.stringValue || "").trim();
    out.officialUrl = str("official_url") || str("website") || str("hp_url");
    out.googleMapUrl = str("google_maps_url") || str("google_map_url") || str("google_url");
    const snsParts = [str("instagram_url"), str("sns_url"), str("x_url"), str("tiktok_url")].filter(Boolean);
    const uniqueSns = Array.from(new Set(snsParts));
    out.snsUrl = uniqueSns.join("\n");
  } catch (_) {}
  return out;
}

export default async (request, context) => {
  const url = new URL(request.url);

  if (request.method === "GET") {
    const token = String(url.searchParams.get("token") || "").trim();
    if (!token || !TOKEN_RE.test(token)) {
      return json({ ok: false, error: "Invalid token format" }, 400);
    }

    let store = null;
    try {
      store = getTokenStore(request, context);
      const revoked = await store.get(`revoked:${token}`, { type: "json" }).catch(() => null);
      if (revoked) {
        return json({
          ok: false,
          revoked: true,
          error: "この管理ページURLは無効化されました。運営事務局から発行された新しいURLをご利用ください。"
        }, 401);
      }

      const record = await store.get(`token:${token}`, { type: "json" });
      if (record && record.shopId && record.shop) {
        const latestRef = await store.get(`shop:${record.shopId}`, { type: "json" }).catch(() => null);
        if (latestRef?.token && String(latestRef.token).trim() !== token) {
          return json({
            ok: false,
            revoked: true,
            error: "この管理ページURLは無効化されました。運営事務局から発行された新しいURLをご利用ください。"
          }, 401);
        }
        const { tier, limits } = buildTierPayload(token, record);
        const resolvedImg = tier === "free_referral"
          ? ""
          : await resolveFallbackCharacterImg(record.shopId, record.shop?.info?.characterImg, request, context);
        const infoBase = record.shop.info || {};
        let officialUrl = String(infoBase.officialUrl || "").trim();
        let googleMapUrl = String(infoBase.googleMapUrl || "").trim();
        let snsUrl = String(infoBase.snsUrl || "").trim();
        if (tier === "free_referral" && (!officialUrl || !googleMapUrl || !snsUrl)) {
          const fsUrls = await fetchSpotUrlsFromFirestore(record.shopId);
          if (!officialUrl && fsUrls.officialUrl) officialUrl = fsUrls.officialUrl;
          if (!googleMapUrl && fsUrls.googleMapUrl) googleMapUrl = fsUrls.googleMapUrl;
          if (!snsUrl && fsUrls.snsUrl) snsUrl = fsUrls.snsUrl;
        }
        const shopOut = {
          ...record.shop,
          info: {
            ...infoBase,
            tier,
            limits,
            characterImg: resolvedImg,
            ...(officialUrl ? { officialUrl } : {}),
            ...(googleMapUrl ? { googleMapUrl } : {}),
            ...(snsUrl ? { snsUrl } : {})
          }
        };
        return json({ ok: true, shopId: record.shopId, tier, limits, shop: shopOut }, 200);
      }
    } catch (err) {
      console.warn("[partner-auth] Blobs lookup warning:", err?.message || err);
    }

    if (SEEDED_TOKENS[token]) {
      const seeded = SEEDED_TOKENS[token];
      if (store) {
        const latestRef = await store.get(`shop:${seeded.shopId}`, { type: "json" }).catch(() => null);
        if (latestRef?.token && String(latestRef.token).trim() !== token) {
          return json({
            ok: false,
            revoked: true,
            error: "この管理ページURLは無効化されました。運営事務局から発行された新しいURLをご利用ください。"
          }, 401);
        }
      }
      const { tier, limits } = buildTierPayload(token, seeded);
      const resolvedImg = await resolveFallbackCharacterImg(seeded.shopId, seeded.shop?.info?.characterImg, request, context);
      return json({
        ok: true,
        shopId: seeded.shopId,
        tier,
        limits,
        shop: {
          ...seeded.shop,
          info: {
            ...(seeded.shop.info || {}),
            tier,
            limits,
            characterImg: resolvedImg
          }
        }
      }, 200);
    }

    return json({ ok: false, error: "Token not found" }, 404);
  }

  if (request.method === "POST") {
    const origin = request.headers.get("origin");
    if (origin && origin !== url.origin) {
      return json({ ok: false, error: "Forbidden origin" }, 403);
    }
    if (!hasValidAdminCookie(request)) {
      return json({ ok: false, error: "Admin authentication required" }, 401);
    }

    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ ok: false, error: "Invalid JSON" }, 400);
    }

    const shopId = String(body?.shopId || "").trim();
    let token = String(body?.token || "").trim();
    const shopName = String(body?.shopName || shopId).trim();
    if (!shopId) {
      return json({ ok: false, error: "Invalid shopId" }, 400);
    }
    const store = getTokenStore(request, context);
    const forceRotate = Boolean(body?.forceRotate);

    // すでにサーバー台帳またはSEEDEDに正規トークンがある場合は絶対に上書きせず、既存トークンを維持する
    // forceRotate: true の場合のみ、安全な新トークンを即時発行して旧トークンを完全無効化する
    let canonicalToken = "";
    try {
      const shopRef = await store.get(`shop:${shopId}`, { type: "json" }).catch(() => null);
      if (shopRef?.token) canonicalToken = String(shopRef.token).trim();
    } catch (_) {}
    const seededTokensForShop = Object.entries(SEEDED_TOKENS)
      .filter(([, v]) => v.shopId === shopId)
      .map(([k]) => k);
    if (!canonicalToken && seededTokensForShop.length > 0) {
      canonicalToken = seededTokensForShop[0];
    }

    const baseLookupToken = canonicalToken || token;
    const existingRec = baseLookupToken
      ? await store.get(`token:${baseLookupToken}`, { type: "json" }).catch(() => null)
      : null;
    const existingInfo = existingRec?.shop?.info || SEEDED_TOKENS[baseLookupToken]?.shop?.info || {};

    if (forceRotate) {
      const inferredTier =
        body?.tier === "free_referral" ||
        String(token || canonicalToken).startsWith("tok_spot_") ||
        existingRec?.tier === "free_referral" ||
        existingInfo?.tier === "free_referral"
          ? "free_referral"
          : "paid";
      token = generateSecurePartnerToken(shopId, inferredTier);
    } else if (canonicalToken) {
      token = canonicalToken;
    }

    if (!TOKEN_RE.test(token)) {
      return json({ ok: false, error: "Invalid shopId or token" }, 400);
    }
    const { tier, limits } = buildTierPayload(token, { tier: body?.tier || existingRec?.tier });
    const rawPlanIndustry = String(body?.plan_industry || existingInfo.plan_industry || "").trim();
    const planIndustry = ALLOWED_PLAN_INDUSTRIES.includes(rawPlanIndustry) ? rawPlanIndustry : "";
    const planIndustryOther = planIndustry === "その他" ? String(body?.plan_industry_other || existingInfo.plan_industry_other || "").trim().slice(0, 80) : "";

    const record = {
      shopId,
      tier,
      limits,
      shop: {
        info: {
          ...existingInfo,
          id: shopId,
          name: shopName || existingInfo.name || shopId,
          address: String(body?.address ?? existingInfo.address ?? "").trim().slice(0, 200),
          plan_industry: planIndustry,
          plan_industry_other: planIndustryOther,
          character: String(body?.character ?? existingInfo.character ?? ""),
          characterImg: String(body?.characterImg ?? existingInfo.characterImg ?? ""),
          officialUrl: String(body?.officialUrl ?? existingInfo.officialUrl ?? "").trim().slice(0, 500),
          googleMapUrl: String(body?.googleMapUrl ?? existingInfo.googleMapUrl ?? "").trim().slice(0, 500),
          snsUrl: String(body?.snsUrl ?? existingInfo.snsUrl ?? "").trim().slice(0, 1000),
          status: String(body?.status || existingInfo.status || (tier === "free_referral" ? "紹介店（無料プラン）" : "契約中")),
          tier,
          limits,
          token
        }
      },
      updatedAt: new Date().toISOString()
    };

    try {
      await store.setJSON(`token:${token}`, record);
      await store.setJSON(`shop:${shopId}`, { shopId, token, tier, updatedAt: record.updatedAt });

      let revokedCount = 0;
      if (forceRotate) {
        const revokeSet = new Set();
        if (canonicalToken && canonicalToken !== token) revokeSet.add(canonicalToken);
        const bodyOldToken = String(body?.oldToken || "").trim();
        if (bodyOldToken && bodyOldToken !== token && TOKEN_RE.test(bodyOldToken)) revokeSet.add(bodyOldToken);
        for (const st of seededTokensForShop) {
          if (st !== token) revokeSet.add(st);
        }
        for (const oldTok of revokeSet) {
          await store.delete(`token:${oldTok}`).catch(() => {});
          await store.setJSON(`revoked:${oldTok}`, {
            shopId,
            revokedAt: record.updatedAt,
            replacedBy: token
          }).catch(() => {});
          revokedCount += 1;
        }
      }

      return json({ ok: true, shopId, token, tier, limits, rotated: forceRotate, revokedCount }, 200);
    } catch (err) {
      return json({ ok: false, error: err?.message || "Failed to store token" }, 500);
    }
  }

  return json({ ok: false, error: "Method not allowed" }, 405);
};
