import { getStore, getDeployStore } from "@netlify/blobs";

const ADMIN_EMAIL = "goengirl.ipc@gmail.com";
const ADMIN_COOKIE = "__Secure-goen_admin";

const SEEDED_TOKENS = {
  "tok_shop_c001_da63x9dmvfxzljd": { shopId: "C001", shopName: "那須ミッドシティホテル" },
  "tok_shop_c007_u03df9xmwiz8dc1": { shopId: "C007", shopName: "のんのん屋" }
};

function getTokenStore() {
  const production = process.env.CONTEXT === "production";
  return production
    ? getStore({ name: "goen-partner-tokens-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-partner-tokens-preview-v1", consistency: "strong" });
}

function getRequestStore() {
  const production = process.env.CONTEXT === "production";
  return production
    ? getStore({ name: "goen-partner-requests-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-partner-requests-preview-v1", consistency: "strong" });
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

function hasValidAdminCookie(request) {
  const jar = parseCookies(request.headers.get("cookie"));
  const token = jar[ADMIN_COOKIE];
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

async function resolvePartnerToken(token) {
  if (!token || !/^tok_shop_[a-z0-9_]{6,120}$/.test(token)) return null;
  try {
    const record = await getTokenStore().get(`token:${token}`, { type: "json" });
    if (record && record.shopId) {
      return { shopId: record.shopId, shopName: record.shop?.info?.name || record.shopId };
    }
  } catch (_) {}
  return SEEDED_TOKENS[token] || null;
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

export default async (request) => {
  const url = new URL(request.url);

  if (request.method === "GET") {
    if (!hasValidAdminCookie(request)) {
      return json({ ok: false, error: "Admin authentication required" }, 401);
    }
    try {
      const store = getRequestStore();
      const { blobs } = await store.list({ prefix: "req:" });
      const items = await Promise.all(
        blobs.map((b) => store.get(b.key, { type: "json" }).catch(() => null))
      );
      const requests = items
        .filter((x) => x && x.id)
        .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
      return json({ ok: true, requests }, 200);
    } catch (err) {
      return json({ ok: false, error: err?.message || "Failed to list requests" }, 500);
    }
  }

  if (request.method === "POST") {
    const origin = request.headers.get("origin");
    if (origin && origin !== url.origin) {
      return json({ ok: false, error: "Forbidden origin" }, 403);
    }

    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ ok: false, error: "Invalid JSON" }, 400);
    }

    const token = String(body?.token || "").trim();
    const verified = await resolvePartnerToken(token);
    if (!verified) {
      return json({ ok: false, error: "Invalid partner token" }, 401);
    }

    const reqId = String(body?.id || `REQ_CLOUD_${Date.now()}`).replace(/[^A-Za-z0-9_-]/g, "");
    const hpUrl = String(body?.hp_url || "").slice(0, 500);
    const googleUrl = String(body?.google_url || "").slice(0, 500);
    const snsUrl = String(body?.sns_url || "").slice(0, 1000);
    const videoWish = String(body?.video_wish || "").slice(0, 2000);
    const targetSpot = String(body?.target_spot || "").slice(0, 200);
    const type = body?.type === "spot" ? "spot" : "self";
    const theme = String(
      body?.theme ||
        (type === "spot" && targetSpot
          ? `【近隣紹介】${targetSpot} 様の紹介動画制作`
          : "自店の魅力PR動画制作")
    ).slice(0, 300);

    const record = {
      id: reqId,
      store_id: verified.shopId,
      store_name: String(body?.store_name || verified.shopName).slice(0, 200),
      theme,
      type,
      target_spot: targetSpot || undefined,
      hp_url: hpUrl,
      google_url: googleUrl,
      sns_url: snsUrl,
      video_wish: videoWish,
      description:
        String(body?.description || "").slice(0, 3000) ||
        `【URL連携依頼】公式HP: ${hpUrl || "なし"} / Google: ${googleUrl || "なし"} / SNS: ${snsUrl || "なし"}${videoWish ? `\n【動画内容のご希望】: ${videoWish}` : ""}`,
      status: "依頼受付済み",
      source: "partner_cloud",
      created_at: String(body?.created_at || new Date().toISOString())
    };

    try {
      await getRequestStore().setJSON(`req:${reqId}`, record);
      return json({ ok: true, request: record }, 200);
    } catch (err) {
      return json({ ok: false, error: err?.message || "Failed to save request" }, 500);
    }
  }

  return json({ ok: false, error: "Method not allowed" }, 405);
};
