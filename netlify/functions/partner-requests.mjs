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

const FIRESTORE_SPOTS_BASE =
  "https://firestore.googleapis.com/v1/projects/goengirl-95ce6/databases/(default)/documents/shared_network_spots";

function toFsValue(val) {
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number" && Number.isFinite(val)) {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  return { stringValue: String(val ?? "") };
}

async function syncPartnerSelfSpotToFirestore(record, shopMeta = {}) {
  if (!record || record.type !== "self" || !record.store_id) return { synced: false };
  const storeId = String(record.store_id).replace(/[^A-Za-z0-9_-]/g, "");
  if (!storeId) return { synced: false };
  const storeName = String(record.store_name || storeId);
  const nowIso = new Date().toISOString();

  let deletedIds = [];
  let existingActiveId = "";
  try {
    const listRes = await fetch(`${FIRESTORE_SPOTS_BASE}?pageSize=200`);
    if (listRes.ok) {
      const listJson = await listRes.json();
      const docs = Array.isArray(listJson.documents) ? listJson.documents : [];
      for (const d of docs) {
        const id = d.name.split("/").pop();
        if (id === "master") {
          deletedIds = (d.fields?.deleted_ids?.arrayValue?.values || [])
            .map((v) => v.stringValue)
            .filter(Boolean);
        }
      }
      for (const d of docs) {
        const id = d.name.split("/").pop();
        if (id === "master" || deletedIds.includes(id)) continue;
        const f = d.fields || {};
        if (f.store_id?.stringValue === storeId && f.category_type?.stringValue === "PARTNER_STORE") {
          existingActiveId = id;
          break;
        }
      }
    }
  } catch (_) {}

  let targetSpotId = existingActiveId || `PARTNER_${storeId}`;
  if (deletedIds.includes(targetSpotId)) {
    targetSpotId = `PARTNER_${storeId}_${Date.now()}`;
  }

  const fields = {
    spot_id: toFsValue(targetSpotId),
    store_id: toFsValue(storeId),
    name: toFsValue(storeName),
    category: toFsValue(shopMeta.industry || "提携企業・店舗"),
    address: toFsValue(shopMeta.address || "那須塩原市"),
    official_url: toFsValue(record.hp_url || ""),
    google_maps_url: toFsValue(record.google_url || ""),
    sns_other_url: toFsValue(record.sns_url || ""),
    experience: toFsValue(
      record.map_description ||
        `【提携企業・店舗】${storeName}の公式情報・口コミ・写真を解析し、全国の参加企業・店舗の紹介ショート動画候補として連携されます。`
    ),
    category_type: toFsValue("PARTNER_STORE"),
    is_approved: toFsValue(true),
    network_status: toFsValue("ACTIVE"),
    is_video_ready: toFsValue(true),
    listing_consent: toFsValue(true),
    registered_at: toFsValue(record.created_at || nowIso),
    updated_at: toFsValue(nowIso)
  };
  if (record.video_wish) {
    fields.video_wish = toFsValue(record.video_wish);
  }

  const maskParams = Object.keys(fields)
    .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
    .join("&");
  const patchRes = await fetch(
    `${FIRESTORE_SPOTS_BASE}/${encodeURIComponent(targetSpotId)}?${maskParams}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fields })
    }
  );
  return { synced: patchRes.ok, spotId: targetSpotId, status: patchRes.status };
}

async function resolvePartnerToken(token) {
  if (!token || !/^tok_shop_[a-z0-9_]{6,120}$/.test(token)) return null;
  try {
    const record = await getTokenStore().get(`token:${token}`, { type: "json" });
    if (record && record.shopId) {
      return {
        shopId: record.shopId,
        shopName: record.shop?.info?.name || record.shopId,
        industry: record.shop?.info?.industry || "",
        address: record.shop?.info?.address || ""
      };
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
    const typeParam = url.searchParams.get("type") || "";
    const tokenParam = String(url.searchParams.get("token") || "").trim();

    // 設置店ポータルからの納品動画一覧取得（設置店トークンまたは管理者Cookieで認証）
    if (typeParam === "deliveries") {
      let targetShopId = "";
      if (tokenParam) {
        const verified = await resolvePartnerToken(tokenParam);
        if (!verified) return json({ ok: false, error: "Invalid partner token" }, 401);
        targetShopId = verified.shopId;
      } else if (hasValidAdminCookie(request)) {
        targetShopId = String(url.searchParams.get("shopId") || "").replace(/[^A-Za-z0-9_-]/g, "");
      } else {
        return json({ ok: false, error: "Authentication required" }, 401);
      }
      try {
        const store = getRequestStore();
        const prefix = targetShopId ? `deliv:${targetShopId}:` : "deliv:";
        const { blobs } = await store.list({ prefix });
        const items = await Promise.all(
          blobs.map((b) => store.get(b.key, { type: "json" }).catch(() => null))
        );
        const deliveries = items
          .filter((x) => x && x.id && !x.deleted)
          .sort((a, b) => String(b.deliveryDate || b.updated_at || "").localeCompare(String(a.deliveryDate || a.updated_at || "")));
        return json({ ok: true, deliveries }, 200);
      } catch (err) {
        return json({ ok: false, error: err?.message || "Failed to list deliveries" }, 500);
      }
    }

    if (!hasValidAdminCookie(request)) {
      return json({ ok: false, error: "Admin authentication required" }, 401);
    }
    const storeIdParam = (url.searchParams.get("storeId") || "").trim();
    if (typeParam === "entrance-portrait" && /^[A-Za-z0-9_-]{1,160}$/.test(storeIdParam)) {
      try {
        const data = await getRequestStore().get(`portrait:${storeIdParam}`, { type: "json" }).catch(() => null);
        return json({ ok: true, dataUrl: data?.dataUrl || "" }, 200);
      } catch (_) {
        return json({ ok: true, dataUrl: "" }, 200);
      }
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

    const mapDesc = String(body?.map_description || "").slice(0, 2000);
    const portraitDataUrl = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]{1,1800000}$/.test(String(body?.entrance_portrait_data_url || ""))
      ? String(body.entrance_portrait_data_url)
      : "";
    const entranceDataUrl = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]{1,1800000}$/.test(String(body?.entrance_data_url || ""))
      ? String(body.entrance_data_url)
      : "";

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
      ...(mapDesc ? { map_description: mapDesc } : {}),
      ...(portraitDataUrl ? { has_entrance_portrait: true } : {}),
      ...(entranceDataUrl ? { has_entrance_photo: true } : {}),
      description:
        String(body?.description || "").slice(0, 3000) ||
        `【URL連携依頼】公式HP: ${hpUrl || "なし"} / Google: ${googleUrl || "なし"} / SNS: ${snsUrl || "なし"}${videoWish ? `\n【動画内容のご希望】: ${videoWish}` : ""}`,
      status: "依頼受付済み",
      source: "partner_cloud",
      created_at: String(body?.created_at || new Date().toISOString())
    };

    try {
      await getRequestStore().setJSON(`req:${reqId}`, record);
      if (portraitDataUrl) {
        await getRequestStore().setJSON(`portrait:${verified.shopId}`, {
          dataUrl: portraitDataUrl,
          updated_at: new Date().toISOString()
        });
      }
      let networkSpotSync = { synced: false };
      if (type === "self") {
        try {
          networkSpotSync = await syncPartnerSelfSpotToFirestore(record, verified);
        } catch (syncErr) {
          networkSpotSync = { synced: false, error: syncErr?.message || "sync failed" };
        }
      }
      return json({ ok: true, request: record, networkSpotSync }, 200);
    } catch (err) {
      return json({ ok: false, error: err?.message || "Failed to save request" }, 500);
    }
  }

  if (request.method === "PUT") {
    if (!hasValidAdminCookie(request)) {
      return json({ ok: false, error: "Admin authentication required" }, 401);
    }
    const typeParam = url.searchParams.get("type") || "";
    if (typeParam !== "deliveries") {
      return json({ ok: false, error: "Unsupported PUT type" }, 400);
    }
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ ok: false, error: "Invalid JSON" }, 400);
    }
    const shopId = String(body?.shopId || "").replace(/[^A-Za-z0-9_-]/g, "");
    const item = body?.delivery || body;
    const delivId = String(item?.id || "").replace(/[^A-Za-z0-9_-]/g, "");
    if (!shopId || !delivId) {
      return json({ ok: false, error: "shopId and delivery id required" }, 400);
    }
    const record = {
      id: delivId,
      shopId,
      type: item.type === "neighbor" || item.type === "spot" ? "neighbor" : "self",
      targetShop: String(item.targetShop || "").slice(0, 200),
      targetSns: String(item.targetSns || "").slice(0, 200),
      title: String(item.title || "納品ショート動画").slice(0, 300),
      caption: String(item.caption || "").slice(0, 4000),
      hashtags: String(item.hashtags || "").slice(0, 1000),
      videoSrc: String(item.videoSrc || "").slice(0, 2000),
      deliveryDate: String(item.deliveryDate || "").slice(0, 40),
      posted: Boolean(item.posted),
      updated_at: new Date().toISOString()
    };
    try {
      await getRequestStore().setJSON(`deliv:${shopId}:${delivId}`, record);
      return json({ ok: true, delivery: record }, 200);
    } catch (err) {
      return json({ ok: false, error: err?.message || "Failed to save delivery" }, 500);
    }
  }

  if (request.method === "DELETE") {
    if (!hasValidAdminCookie(request)) {
      return json({ ok: false, error: "Admin authentication required" }, 401);
    }
    const typeParam = url.searchParams.get("type") || "";
    if (typeParam === "deliveries") {
      const shopId = String(url.searchParams.get("shopId") || "").replace(/[^A-Za-z0-9_-]/g, "");
      const delivId = String(url.searchParams.get("id") || "").replace(/[^A-Za-z0-9_-]/g, "");
      if (!shopId || !delivId) return json({ ok: false, error: "shopId and id required" }, 400);
      try {
        await getRequestStore().delete(`deliv:${shopId}:${delivId}`);
        return json({ ok: true, id: delivId }, 200);
      } catch (err) {
        return json({ ok: false, error: err?.message || "Failed to delete delivery" }, 500);
      }
    }
    const reqId = String(url.searchParams.get("id") || "").replace(/[^A-Za-z0-9_-]/g, "");
    if (!reqId) {
      return json({ ok: false, error: "Request ID required" }, 400);
    }
    try {
      await getRequestStore().delete(`req:${reqId}`);
      return json({ ok: true, id: reqId }, 200);
    } catch (err) {
      return json({ ok: false, error: err?.message || "Failed to delete request" }, 500);
    }
  }

  return json({ ok: false, error: "Method not allowed" }, 405);
};
