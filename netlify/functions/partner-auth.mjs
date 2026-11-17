import { getStore, getDeployStore } from "@netlify/blobs";

const ADMIN_EMAIL = "goengirl.ipc@gmail.com";
const ADMIN_COOKIE = "__Secure-goen_admin";

// 既に案内メール等で配布済みの店舗トークン初期台帳（機密情報を含まないポータル識別情報のみ）
const SEEDED_TOKENS = {
  "tok_shop_c001_da63x9dmvfxzljd": {
    shopId: "C001",
    shop: {
      info: {
        id: "C001",
        name: "那須ミッドシティホテル",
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
        character: "",
        characterImg: "",
        status: "契約中",
        token: "tok_shop_c007_u03df9xmwiz8dc1"
      }
    }
  }
};

function getTokenStore() {
  const production = process.env.CONTEXT === "production";
  return production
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
    const token = String(url.searchParams.get("token") || "").trim();
    if (!token || !/^tok_shop_[a-z0-9_]{6,120}$/.test(token)) {
      return json({ ok: false, error: "Invalid token format" }, 400);
    }

    try {
      const store = getTokenStore();
      const record = await store.get(`token:${token}`, { type: "json" });
      if (record && record.shopId && record.shop) {
        return json({ ok: true, shopId: record.shopId, shop: record.shop }, 200);
      }
    } catch (err) {
      console.warn("[partner-auth] Blobs lookup warning:", err?.message || err);
    }

    if (SEEDED_TOKENS[token]) {
      return json({ ok: true, ...SEEDED_TOKENS[token] }, 200);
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
    const token = String(body?.token || "").trim();
    const shopName = String(body?.shopName || shopId).trim();
    if (!shopId || !/^tok_shop_[a-z0-9_]{6,120}$/.test(token)) {
      return json({ ok: false, error: "Invalid shopId or token" }, 400);
    }

    const record = {
      shopId,
      shop: {
        info: {
          id: shopId,
          name: shopName,
          character: String(body?.character || ""),
          characterImg: String(body?.characterImg || ""),
          status: String(body?.status || "契約中"),
          token
        }
      },
      updatedAt: new Date().toISOString()
    };

    try {
      const store = getTokenStore();
      await store.setJSON(`token:${token}`, record);
      await store.setJSON(`shop:${shopId}`, { shopId, token, updatedAt: record.updatedAt });
      return json({ ok: true, shopId, token }, 200);
    } catch (err) {
      return json({ ok: false, error: err?.message || "Failed to store token" }, 500);
    }
  }

  return json({ ok: false, error: "Method not allowed" }, 405);
};
