import crypto from "node:crypto";
import { getStore, getDeployStore } from "@netlify/blobs";

const ADMIN_EMAIL = "goengirl.ipc@gmail.com";
const ADMIN_COOKIE = "__Secure-goen_admin";

const SEEDED_TOKENS = {
  "tok_shop_c001_da63x9dmvfxzljd": { shopId: "C001", shopName: "那須ミッドシティホテル" },
  "tok_shop_c007_u03df9xmwiz8dc1": { shopId: "C007", shopName: "のんのん屋" }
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

function getRequestStore(request, context) {
  return isProductionEnv(request, context)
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

async function resolvePartnerToken(token, request, context) {
  if (!token || !/^tok_(?:shop|spot)_[a-z0-9_]{6,120}$/.test(token)) return null;
  const isFreeSpot = token.startsWith("tok_spot_");
  try {
    const record = await getTokenStore(request, context).get(`token:${token}`, { type: "json" });
    if (record && record.shopId) {
      const tier = (isFreeSpot || record.tier === "free_referral") ? "free_referral" : "paid";
      return {
        shopId: record.shopId,
        shopName: record.shop?.info?.name || record.shopId,
        industry: record.shop?.info?.industry || "",
        address: record.shop?.info?.address || "",
        tier
      };
    }
  } catch (_) {}
  const seeded = SEEDED_TOKENS[token] || null;
  return seeded ? { ...seeded, tier: "paid" } : null;
}

async function fetchFirestoreFallbackPartnerRequests(store) {
  try {
    const listRes = await fetch(`${FIRESTORE_SPOTS_BASE}?pageSize=200`);
    if (!listRes.ok) return [];
    const listJson = await listRes.json();
    const docs = Array.isArray(listJson.documents) ? listJson.documents : [];
    let deletedIds = [];
    for (const d of docs) {
      if (d.name.split("/").pop() === "master") {
        deletedIds = (d.fields?.deleted_ids?.arrayValue?.values || []).map((v) => v.stringValue).filter(Boolean);
      }
    }
    const out = [];
    for (const d of docs) {
      const docId = d.name.split("/").pop();
      if (docId === "master" || deletedIds.includes(docId)) continue;
      const f = d.fields || {};
      if (f.category_type?.stringValue !== "PARTNER_STORE") continue;
      const videoWish = String(f.video_wish?.stringValue || "").trim();
      if (!videoWish) continue;
      const fallbackId = `REQ_FS_${docId}`;
      const dismissed = await store.get(`dismissed:${fallbackId}`, { type: "json" }).catch(() => null);
      if (dismissed) continue;
      const titleMatch = videoWish.match(/タイトル:\s*([^\n]+)/);
      const theme = titleMatch ? titleMatch[1].trim() : `${f.name?.stringValue || f.store_id?.stringValue || "提携店舗"} 動画制作依頼`;
      out.push({
        id: fallbackId,
        store_id: f.store_id?.stringValue || "",
        store_name: f.name?.stringValue || f.store_id?.stringValue || "提携店舗",
        theme,
        type: "self",
        hp_url: f.official_url?.stringValue || "",
        google_url: f.google_maps_url?.stringValue || "",
        sns_url: f.sns_other_url?.stringValue || "",
        video_wish: videoWish,
        description: videoWish,
        status: "依頼受付済み",
        source: "firestore_partner_sync",
        created_at: f.updated_at?.stringValue || d.updateTime || ""
      });
    }
    return out;
  } catch (_) {
    return [];
  }
}

function parseAreaFromAddress(addr) {
  const s = String(addr || "").trim();
  const pm = s.match(/^(東京都|北海道|(?:京都|大阪)府|.{2,3}県)/);
  const prefecture = pm ? pm[1] : "";
  const rest = prefecture ? s.slice(prefecture.length) : s;
  const mm = rest.match(/^([^0-9０-９\-－\s]+?郡[^0-9０-９\-－\s]+?[町村]|[^0-9０-９\-－\s]+?[市区町村])/);
  let municipality = mm ? mm[1] : "";
  if (municipality.includes("郡")) {
    const sub = municipality.split("郡")[1];
    if (sub) municipality = sub;
  }
  return { prefecture, municipality };
}

function isCompletedStatus(status) {
  const s = String(status || "");
  return s.includes("納品済") || s.includes("完了");
}

function extractPlanMergeKey({ theme = "", video_wish = "", target_spot = "" } = {}) {
  const wish = String(video_wish || "").trim();
  const planHead = wish.match(/【年間企画[^】]{2,80}】/);
  if (planHead) return "plan:" + planHead[0].replace(/\s+/g, " ").trim();
  const titleLine = wish.match(/タイトル:\s*([^\n]{2,100})/);
  if (titleLine) return "title:" + titleLine[1].trim();
  const spot = String(target_spot || "").trim();
  if (spot) return "spot:" + spot;
  const t = String(theme || "").trim();
  if (t && t !== "自店の魅力PR動画制作" && t !== "動画企画リクエスト") {
    return "theme:" + t;
  }
  return "";
}

async function saveAndMergeRequestImages(reqStore, reqId, storeId, existingImages = [], rawImages = []) {
  const slotMap = new Map();
  if (Array.isArray(existingImages)) {
    for (const ex of existingImages) {
      const s = Number(ex?.slot);
      if (Number.isInteger(s) && s >= 1 && s <= 6) {
        slotMap.set(s, { ...ex });
      }
    }
  }
  const photoBlobsToSave = [];
  const incoming = Array.isArray(rawImages) ? rawImages.slice(0, 6) : [];
  for (let i = 0; i < incoming.length; i++) {
    const item = incoming[i];
    if (!item || typeof item !== "object") continue;
    let slotNum = Number.isInteger(Number(item.slot)) && Number(item.slot) >= 1 && Number(item.slot) <= 6
      ? Number(item.slot)
      : 0;
    if (!slotNum) {
      // スロット未指定なら空いている最小スロット（1〜6）へ自動割当
      for (let cand = 1; cand <= 6; cand++) {
        if (!slotMap.has(cand) || !slotMap.get(cand).hasPhoto) {
          slotNum = cand;
          break;
        }
      }
      if (!slotNum) slotNum = (i % 6) + 1;
    }
    const prev = slotMap.get(slotNum) || {};
    const fileName = String(item.fileName || prev.fileName || `画像${slotNum}`).slice(0, 180);
    const comment = String(item.comment || prev.comment || "（コメントなし）").slice(0, 500);
    const rawDataUrl = String(item.dataUrl || "");
    const validDataUrl = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]{1,1800000}$/.test(rawDataUrl)
      ? rawDataUrl
      : "";
    if (validDataUrl) {
      const photoKey = crypto.randomBytes(16).toString("hex");
      photoBlobsToSave.push({
        key: `req-photo:${reqId}:slot${slotNum}`,
        value: {
          reqId,
          storeId,
          slot: slotNum,
          fileName,
          key: photoKey,
          dataUrl: validDataUrl,
          updated_at: new Date().toISOString()
        }
      });
      slotMap.set(slotNum, {
        slot: slotNum,
        fileName,
        comment,
        hasPhoto: true,
        photoUrl: `/.netlify/functions/partner-requests?type=request-photo&reqId=${encodeURIComponent(reqId)}&slot=${slotNum}&k=${photoKey}`
      });
    } else if (prev.hasPhoto && prev.photoUrl) {
      slotMap.set(slotNum, { ...prev, fileName, comment });
    } else {
      slotMap.set(slotNum, { slot: slotNum, fileName, comment, hasPhoto: false });
    }
  }
  if (photoBlobsToSave.length > 0) {
    await Promise.all(photoBlobsToSave.map((p) => reqStore.setJSON(p.key, p.value)));
  }
  return Array.from(slotMap.values()).sort((a, b) => a.slot - b.slot);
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

export default async (request, context) => {
  const url = new URL(request.url);

  if (request.method === "GET") {
    const typeParam = url.searchParams.get("type") || "";
    const tokenParam = String(url.searchParams.get("token") || "").trim();

    // 店舗制作依頼に添付された画像バイナリの取得（管理者認証または推測不能キー一致）
    if (typeParam === "request-photo") {
      const reqId = String(url.searchParams.get("reqId") || "").replace(/[^A-Za-z0-9_-]/g, "");
      const slot = Number(url.searchParams.get("slot") || 0);
      const accessKey = String(url.searchParams.get("k") || "").trim();
      if (!reqId || !Number.isInteger(slot) || slot < 1 || slot > 6) {
        return new Response("Bad Request", { status: 400 });
      }
      try {
        const saved = await getRequestStore(request, context)
          .get(`req-photo:${reqId}:slot${slot}`, { type: "json" })
          .catch(() => null);
        if (!saved || !saved.dataUrl) {
          return new Response("Not Found", { status: 404 });
        }
        const keyOk = Boolean(saved.key && accessKey && saved.key === accessKey);
        if (!keyOk && !hasValidAdminCookie(request)) {
          return new Response("Unauthorized", { status: 401 });
        }
        const m = String(saved.dataUrl).match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
        if (!m) return new Response("Invalid Image", { status: 500 });
        const bytes = Buffer.from(m[2], "base64");
        return new Response(bytes, {
          status: 200,
          headers: {
            "Content-Type": m[1],
            "Cache-Control": "private, max-age=3600"
          }
        });
      } catch (_) {
        return new Response("Error", { status: 500 });
      }
    }

    // 店舗自身の無料動画枠・利用状況照会（紹介店トークン・設置店トークン対応）
    if (typeParam === "my-quota") {
      const verified = await resolvePartnerToken(tokenParam, request, context);
      if (!verified) return json({ ok: false, error: "Invalid partner token" }, 401);
      try {
        const store = getRequestStore(request, context);
        const { blobs } = await store.list({ prefix: "req:" });
        const items = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" }).catch(() => null)));
        const ownReqs = items.filter((x) => x && x.id && x.store_id === verified.shopId && x.type !== "spot");
        const limit = verified.tier === "free_referral" ? 3 : 48;
        return json({
          ok: true,
          shopId: verified.shopId,
          tier: verified.tier,
          usedVideos: ownReqs.length,
          maxFreeVideos: limit,
          remainingVideos: Math.max(0, limit - ownReqs.length)
        }, 200);
      } catch (err) {
        return json({ ok: false, error: err?.message || "Failed to load quota" }, 500);
      }
    }

    // 設置店ポータルからの納品動画一覧取得（設置店トークンまたは管理者Cookieで認証）
    if (typeParam === "deliveries") {
      let targetShopId = "";
      if (tokenParam) {
        const verified = await resolvePartnerToken(tokenParam, request, context);
        if (!verified) return json({ ok: false, error: "Invalid partner token" }, 401);
        targetShopId = verified.shopId;
      } else if (hasValidAdminCookie(request)) {
        targetShopId = String(url.searchParams.get("shopId") || "").replace(/[^A-Za-z0-9_-]/g, "");
      } else {
        return json({ ok: false, error: "Authentication required" }, 401);
      }
      try {
        const store = getRequestStore(request, context);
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
        const data = await getRequestStore(request, context).get(`portrait:${storeIdParam}`, { type: "json" }).catch(() => null);
        return json({ ok: true, dataUrl: data?.dataUrl || "" }, 200);
      } catch (_) {
        return json({ ok: true, dataUrl: "" }, 200);
      }
    }
    try {
      const store = getRequestStore(request, context);
      const { blobs } = await store.list({ prefix: "req:" });
      const items = await Promise.all(
        blobs.map((b) => store.get(b.key, { type: "json" }).catch(() => null))
      );
      const blobRequests = items.filter((x) => x && x.id);
      const fsFallback = await fetchFirestoreFallbackPartnerRequests(store);
      const existingSig = new Set(blobRequests.map((r) => `${r.store_id}::${String(r.video_wish || "").slice(0, 80)}`));
      const merged = [...blobRequests];
      for (const fr of fsFallback) {
        const sig = `${fr.store_id}::${String(fr.video_wish || "").slice(0, 80)}`;
        if (!existingSig.has(sig)) {
          existingSig.add(sig);
          merged.push(fr);
        }
      }
      const requestsAll = merged
        .map((r) => {
          const area = parseAreaFromAddress(r.address || "");
          return {
            ...r,
            prefecture: r.prefecture || area.prefecture || "",
            municipality: r.municipality || area.municipality || ""
          };
        })
        .sort((a, b) => {
          const aDone = isCompletedStatus(a.status) ? 1 : 0;
          const bDone = isCompletedStatus(b.status) ? 1 : 0;
          if (aDone !== bDone) return aDone - bDone;
          return String(b.created_at || "").localeCompare(String(a.created_at || ""));
        });

      const pendingCount = requestsAll.filter((r) => !isCompletedStatus(r.status)).length;
      const prefFilter = String(url.searchParams.get("prefecture") || "").trim();
      const muniFilter = String(url.searchParams.get("municipality") || "").trim();
      const storeFilter = String(url.searchParams.get("storeId") || "").trim();
      const kindFilter = String(url.searchParams.get("kind") || "").trim();
      const statusFilter = String(url.searchParams.get("status") || "").trim();
      const qFilter = String(url.searchParams.get("q") || "").trim().toLowerCase();

      const filtered = requestsAll.filter((r) => {
        if (prefFilter && r.prefecture !== prefFilter) return false;
        if (muniFilter && r.municipality !== muniFilter) return false;
        if (storeFilter && String(r.store_id || "") !== storeFilter) return false;
        if (kindFilter === "self" && r.type !== "self") return false;
        if (kindFilter === "spot" && r.type !== "spot") return false;
        if (statusFilter === "pending" && isCompletedStatus(r.status)) return false;
        if (statusFilter === "done" && !isCompletedStatus(r.status)) return false;
        if (qFilter) {
          const hay = `${r.store_id || ""} ${r.store_name || ""} ${r.theme || ""} ${r.video_wish || ""} ${r.target_spot || ""} ${r.address || ""}`.toLowerCase();
          if (!hay.includes(qFilter)) return false;
        }
        return true;
      });

      const pageParam = Number(url.searchParams.get("page") || 0);
      const pageSizeParam = Number(url.searchParams.get("pageSize") || 0);
      const total = filtered.length;
      if (pageSizeParam > 0) {
        const pageSize = Math.min(100, Math.max(1, Math.floor(pageSizeParam)));
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        const page = Math.min(totalPages, Math.max(1, Math.floor(pageParam || 1)));
        const start = (page - 1) * pageSize;
        const paged = filtered.slice(start, start + pageSize);
        return json({
          ok: true,
          requests: paged,
          total,
          totalAll: requestsAll.length,
          pendingCount,
          page,
          pageSize,
          totalPages
        }, 200);
      }

      return json({ ok: true, requests: filtered, total, totalAll: requestsAll.length, pendingCount }, 200);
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
    const verified = await resolvePartnerToken(token, request, context);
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
    if (verified.tier === "free_referral" && type === "spot") {
      return json(
        {
          ok: false,
          code: "PAID_ONLY_FEATURE",
          error: "他店紹介動画の制作依頼は有料登録（設置店プラン）専用機能です。"
        },
        403
      );
    }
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

    const rawImages = Array.isArray(body?.images) ? body.images.slice(0, 6) : [];
    const resolvedAddress = String(body?.address || verified.address || "").slice(0, 300);
    const resolvedArea = parseAreaFromAddress(resolvedAddress);

    try {
      const reqStore = getRequestStore(request, context);
      // 同一店舗・同一企画の未完了依頼がすでにあれば別件にせず自動で1件に合体する
      const incomingMergeKey = extractPlanMergeKey({ theme, video_wish: videoWish, target_spot: targetSpot });
      let existingRecord = null;
      let existingOwnCount = 0;
      if (incomingMergeKey || verified.tier === "free_referral") {
        const { blobs } = await reqStore.list({ prefix: "req:" });
        const existingItems = await Promise.all(
          blobs.map((b) => reqStore.get(b.key, { type: "json" }).catch(() => null))
        );
        const ownItems = existingItems.filter((r) => r && r.id && r.store_id === verified.shopId && r.type !== "spot");
        existingOwnCount = ownItems.length;
        if (incomingMergeKey) {
          existingRecord = ownItems.find(
            (r) => !isCompletedStatus(r.status) && extractPlanMergeKey(r) === incomingMergeKey
          ) || null;
        }
      }
      if (verified.tier === "free_referral" && !existingRecord && existingOwnCount >= 3) {
        return json(
          {
            ok: false,
            code: "FREE_REFERRAL_VIDEO_LIMIT",
            error: "紹介店（無料プラン）の動画制作無料枠は3本までです。4本目以降の継続制作（毎月4本・年間48本）は有料登録（設置店プラン）専用です。",
            usedVideos: existingOwnCount,
            maxFreeVideos: 3
          },
          403
        );
      }

      const targetReqId = existingRecord ? existingRecord.id : reqId;
      const savedImagesMeta = await saveAndMergeRequestImages(
        reqStore,
        targetReqId,
        verified.shopId,
        existingRecord?.images || [],
        rawImages
      );

      const finalHpUrl = hpUrl || existingRecord?.hp_url || "";
      const finalGoogleUrl = googleUrl || existingRecord?.google_url || "";
      const finalSnsUrl = snsUrl || existingRecord?.sns_url || "";
      const finalVideoWish = videoWish || existingRecord?.video_wish || "";
      const finalTheme =
        (theme && theme !== "自店の魅力PR動画制作")
          ? theme
          : (existingRecord?.theme || theme);
      const finalDesc =
        String(body?.description || "").slice(0, 3000) ||
        existingRecord?.description ||
        `【URL連携依頼】公式HP: ${finalHpUrl || "なし"} / Google: ${finalGoogleUrl || "なし"} / SNS: ${finalSnsUrl || "なし"}${finalVideoWish ? `\n【動画内容のご希望】: ${finalVideoWish}` : ""}`;

      const record = {
        ...(existingRecord || {}),
        id: targetReqId,
        store_id: verified.shopId,
        store_name: String(body?.store_name || existingRecord?.store_name || verified.shopName).slice(0, 200),
        ...(resolvedAddress || existingRecord?.address ? { address: resolvedAddress || existingRecord.address } : {}),
        ...(resolvedArea.prefecture || existingRecord?.prefecture ? { prefecture: resolvedArea.prefecture || existingRecord.prefecture } : {}),
        ...(resolvedArea.municipality || existingRecord?.municipality ? { municipality: resolvedArea.municipality || existingRecord.municipality } : {}),
        theme: finalTheme,
        type,
        target_spot: targetSpot || existingRecord?.target_spot || undefined,
        hp_url: finalHpUrl,
        google_url: finalGoogleUrl,
        sns_url: finalSnsUrl,
        video_wish: finalVideoWish,
        ...(savedImagesMeta.length > 0 ? { images: savedImagesMeta } : {}),
        ...(mapDesc || existingRecord?.map_description ? { map_description: mapDesc || existingRecord.map_description } : {}),
        ...(portraitDataUrl || existingRecord?.has_entrance_portrait ? { has_entrance_portrait: true } : {}),
        ...(entranceDataUrl || existingRecord?.has_entrance_photo ? { has_entrance_photo: true } : {}),
        description: finalDesc,
        status: existingRecord?.status || "依頼受付済み",
        source: existingRecord?.source || "partner_cloud",
        created_at: existingRecord?.created_at || String(body?.created_at || new Date().toISOString()),
        updated_at: new Date().toISOString()
      };

      await reqStore.setJSON(`req:${targetReqId}`, record);
      if (portraitDataUrl) {
        await reqStore.setJSON(`portrait:${verified.shopId}`, {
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
      return json({ ok: true, merged: Boolean(existingRecord), request: record, networkSpotSync }, 200);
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
      await getRequestStore(request, context).setJSON(`deliv:${shopId}:${delivId}`, record);
      return json({ ok: true, delivery: record }, 200);
    } catch (err) {
      return json({ ok: false, error: err?.message || "Failed to save delivery" }, 500);
    }
  }

  if (request.method === "PATCH") {
    if (!hasValidAdminCookie(request)) {
      return json({ ok: false, error: "Admin authentication required" }, 401);
    }
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ ok: false, error: "Invalid JSON" }, 400);
    }
    const reqId = String(body?.id || "").replace(/[^A-Za-z0-9_-]/g, "");
    const nextStatus = String(body?.status || "").trim().slice(0, 40);
    const clearImages = body?.clearImages === true;
    const deleteSlotRaw = Number(body?.deleteSlot || 0);
    const deleteSlot = Number.isInteger(deleteSlotRaw) && deleteSlotRaw >= 1 && deleteSlotRaw <= 6 ? deleteSlotRaw : 0;
    const incomingImages = Array.isArray(body?.images) ? body.images.slice(0, 6) : [];
    if (!reqId || (!nextStatus && !clearImages && !deleteSlot && incomingImages.length === 0)) {
      return json({ ok: false, error: "id and (status, images, clearImages, or deleteSlot) are required" }, 400);
    }
    try {
      const reqStore = getRequestStore(request, context);
      let existing = await reqStore.get(`req:${reqId}`, { type: "json" }).catch(() => null);
      if (!existing && body?.fallbackRecord && typeof body.fallbackRecord === "object") {
        const fb = body.fallbackRecord;
        existing = {
          id: reqId,
          store_id: String(fb.store_id || "").slice(0, 80),
          store_name: String(fb.store_name || fb.store_id || "提携店舗").slice(0, 200),
          address: String(fb.address || "").slice(0, 300),
          theme: String(fb.theme || "動画企画リクエスト").slice(0, 300),
          type: fb.type === "spot" ? "spot" : "self",
          target_spot: String(fb.target_spot || "").slice(0, 200) || undefined,
          hp_url: String(fb.hp_url || "").slice(0, 500),
          google_url: String(fb.google_url || "").slice(0, 500),
          sns_url: String(fb.sns_url || "").slice(0, 1000),
          video_wish: String(fb.video_wish || "").slice(0, 2000),
          description: String(fb.description || "").slice(0, 3000),
          status: String(fb.status || "依頼受付済み").slice(0, 40),
          source: "admin_promoted",
          created_at: String(fb.created_at || new Date().toISOString())
        };
      }
      if (!existing) {
        return json({ ok: false, error: "Request not found" }, 404);
      }
      let mergedImages = existing.images || [];
      if (clearImages) {
        await Promise.all([1, 2, 3, 4, 5, 6].map((slot) => reqStore.delete(`req-photo:${reqId}:slot${slot}`).catch(() => null)));
        mergedImages = [];
      } else if (deleteSlot) {
        await reqStore.delete(`req-photo:${reqId}:slot${deleteSlot}`).catch(() => null);
        mergedImages = (existing.images || []).filter((im) => Number(im?.slot) !== deleteSlot);
      } else if (incomingImages.length > 0) {
        mergedImages = await saveAndMergeRequestImages(reqStore, reqId, existing.store_id || "", existing.images || [], incomingImages);
      }
      const updated = {
        ...existing,
        ...(nextStatus ? { status: nextStatus } : {}),
        images: mergedImages,
        updated_at: new Date().toISOString()
      };
      await reqStore.setJSON(`req:${reqId}`, updated);
      return json({ ok: true, request: updated }, 200);
    } catch (err) {
      return json({ ok: false, error: err?.message || "Failed to update request" }, 500);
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
        await getRequestStore(request, context).delete(`deliv:${shopId}:${delivId}`);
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
      const reqStore = getRequestStore(request, context);
      await reqStore.delete(`req:${reqId}`);
      await Promise.all([1, 2, 3, 4, 5, 6].map((slot) => reqStore.delete(`req-photo:${reqId}:slot${slot}`).catch(() => null)));
      if (reqId.startsWith("REQ_FS_")) {
        await reqStore.setJSON(`dismissed:${reqId}`, { dismissedAt: new Date().toISOString() });
      }
      return json({ ok: true, id: reqId }, 200);
    } catch (err) {
      return json({ ok: false, error: err?.message || "Failed to delete request" }, 500);
    }
  }

  return json({ ok: false, error: "Method not allowed" }, 405);
};
