import crypto from "node:crypto";
import { getStore, getDeployStore } from "@netlify/blobs";
import { verifyLineSessionToken } from "../../member_service/domain.mjs";
import { verifyMember } from "../../map_service/auth.mjs";

const ADMIN_EMAIL = "goengirl.ipc@gmail.com";
const ADMIN_COOKIE = "__Secure-goen_admin";
const COUPONS_KEY = "coupons/all.json";
const TOKENS_KEY = "coupons/manage_tokens.json";
const DELETED_STORES_KEY = "coupons/deleted_stores.json";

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

function getCouponStore(request, context) {
  return isProductionEnv(request, context)
    ? getStore({ name: "goen-coupons-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-coupons-preview-v1", consistency: "strong" });
}

function getPartnerTokenStore(request, context) {
  return isProductionEnv(request, context)
    ? getStore({ name: "goen-partner-tokens-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-partner-tokens-preview-v1", consistency: "strong" });
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function jstToday(now = Date.now()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(new Date(now));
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

async function resolveMemberAuth(request) {
  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return null;
  const lineUser = verifyLineSessionToken(token, process.env);
  const lineUid = lineUser?.sub || lineUser?.uid;
  if (lineUid) return { uid: lineUid, bearer: token };
  try {
    const fbUser = await verifyMember(token);
    const fbUid = fbUser?.sub || fbUser?.uid;
    if (fbUid) return { uid: fbUid, bearer: token };
  } catch (_) {}
  return null;
}

async function fetchEarnedPoints(bearer) {
  const raw = process.env.GOEN_MAP_API_URL || "";
  if (!raw || !bearer) return 0;
  try {
    const u = new URL(raw);
    const res = await fetch(`${u.origin}/api/goen-map/history`, {
      headers: { Authorization: "Bearer " + bearer },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return 0;
    const data = await res.json();
    return Number.isFinite(Number(data?.points)) ? Math.max(0, Number(data.points)) : 0;
  } catch (_) {
    return 0;
  }
}

async function verifyManageAccess(request, context, store, storeId, token) {
  if (hasValidAdminCookie(request)) return { ok: true, isAdmin: true };
  if (!token) return { ok: false };
  const tokens = (await store.get(TOKENS_KEY, { type: "json" }).catch(() => null)) || {};
  if (tokens[storeId] && tokens[storeId].token === token) {
    return { ok: true, meta: tokens[storeId] };
  }
  if (/^tok_(?:shop|spot)_[a-z0-9_]{6,120}$/.test(token)) {
    const partnerRec = await getPartnerTokenStore(request, context).get(`token:${token}`, { type: "json" }).catch(() => null);
    if (partnerRec && partnerRec.shopId === storeId) {
      const isFreeSpot = token.startsWith("tok_spot_") || partnerRec.tier === "free_referral";
      return {
        ok: true,
        tier: isFreeSpot ? "free_referral" : "paid",
        meta: {
          storeName: partnerRec.shop?.info?.name || storeId,
          address: partnerRec.shop?.info?.address || "",
          storeType: isFreeSpot ? "referral" : "panel"
        }
      };
    }
  }
  return { ok: false };
}

export default async function handler(request, context) {
  const url = new URL(request.url);
  const store = getCouponStore(request, context);
  const today = jstToday();

  if (request.method === "GET") {
    const action = url.searchParams.get("action") || "";
    const storeId = (url.searchParams.get("storeId") || "").trim();
    const token = (url.searchParams.get("token") || "").trim();

    if (action === "admin-list") {
      if (!hasValidAdminCookie(request)) {
        return json({ ok: false, error: "管理者権限が必要です。" }, 401);
      }
      const tokens = (await store.get(TOKENS_KEY, { type: "json" }).catch(() => null)) || {};
      const coupons = (await store.get(COUPONS_KEY, { type: "json" }).catch(() => null)) || {};
      const deletedStores = (await store.get(DELETED_STORES_KEY, { type: "json" }).catch(() => null)) || {};
      const allIds = new Set([...Object.keys(tokens), ...Object.keys(coupons)]);
      let cleaned = false;
      const items = [];
      for (const id of allIds) {
        const meta = tokens[id] || {};
        const c = coupons[id] || null;
        const name = meta.storeName || c?.storeName || id;
        if (String(name).includes("那須ミッドシティホテル") || deletedStores[id]) {
          if (tokens[id]) { delete tokens[id]; cleaned = true; }
          if (coupons[id]) { delete coupons[id]; cleaned = true; }
          continue;
        }
        items.push({
          storeId: id,
          storeName: name,
          address: meta.address || "",
          prefecture: meta.prefecture || c?.prefecture || "",
          municipality: meta.municipality || c?.municipality || "",
          storeType: meta.storeType || c?.storeType || "referral",
          token: meta.token || "",
          createdAt: meta.createdAt || c?.updatedAt || "",
          coupon: c,
        });
      }
      if (cleaned) {
        await Promise.all([
          store.setJSON(TOKENS_KEY, tokens),
          store.setJSON(COUPONS_KEY, coupons),
        ]);
      }
      items.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
      return json({ ok: true, items, deletedIds: Object.keys(deletedStores) });
    }

    if (action === "manage-info" && storeId) {
      const access = await verifyManageAccess(request, context, store, storeId, token);
      if (!access.ok) return json({ ok: false, error: "店舗管理トークンが無効です。" }, 401);
      const coupons = (await store.get(COUPONS_KEY, { type: "json" }).catch(() => null)) || {};
      const tokens = (await store.get(TOKENS_KEY, { type: "json" }).catch(() => null)) || {};
      const storeCoupons = Object.entries(coupons)
        .filter(([, c]) => c && c.storeId === storeId)
        .map(([k, c]) => ({ ...c, couponId: c.couponId || k }))
        .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
      return json({
        ok: true,
        store: tokens[storeId] || access.meta || { storeId },
        coupon: storeCoupons[0] || null,
        coupons: storeCoupons,
      });
    }

    const member = await resolveMemberAuth(request);
    let usage = { spentPoints: 0, stores: {} };
    let earnedPoints = 0;
    if (member) {
      usage = (await store.get(`usage/${member.uid}.json`, { type: "json" }).catch(() => null)) || { spentPoints: 0, stores: {} };
      if (action === "my-usage" || url.searchParams.get("withPoints") === "1") {
        earnedPoints = await fetchEarnedPoints(member.bearer);
      }
    }

    if (action === "my-usage") {
      if (!member) return json({ ok: false, error: "ログインが必要です。" }, 401);
      return json({
        ok: true,
        today,
        earnedPoints,
        spentPoints: Number(usage.spentPoints) || 0,
        availablePoints: Math.max(0, earnedPoints - (Number(usage.spentPoints) || 0)),
        stores: usage.stores || {},
      });
    }

    const allCoupons = (await store.get(COUPONS_KEY, { type: "json" }).catch(() => null)) || {};
    const allTokens = (await store.get(TOKENS_KEY, { type: "json" }).catch(() => null)) || {};
    let entries = Object.entries(allCoupons).filter(([, c]) => c && c.enabled !== false);
    if (storeId) {
      entries = entries.filter(([, c]) => c.storeId === storeId);
    }

    // 期限切れを除外し、会員ごとの利用状況（紹介店3回上限・設置店は無制限・本日使用済み）を付与
    const visible = [];
    for (const [key, c] of entries) {
      if (c.expiresAt && c.expiresAt < today) continue;
      const cid = c.couponId || key || c.storeId;
      const isReferral = c.storeType === "referral";
      const st = isReferral
        ? (usage.stores?.[c.storeId] || usage.coupons?.[cid] || { count: 0, lastDay: "" })
        : (usage.coupons?.[cid] || (cid === c.storeId ? usage.stores?.[c.storeId] : null) || { count: 0, lastDay: "" });
      const usedCount = Number(st.count) || 0;
      if (isReferral && usedCount >= 3) continue; // 紹介店は3回超えると非表示（設置店は制限なし）
      const resolvedAddress = c.address || allTokens[c.storeId]?.address || [c.prefecture, c.municipality].filter(Boolean).join(" ");
      visible.push({
        ...c,
        couponId: cid,
        address: resolvedAddress,
        usedToday: st.lastDay === today,
        usedCount,
        remainingCount: isReferral ? Math.max(0, 3 - usedCount) : null,
      });
    }

    return json({
      ok: true,
      today,
      coupons: visible,
      ...(member ? { spentPoints: Number(usage.spentPoints) || 0 } : {}),
    });
  }

  if (request.method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ ok: false, error: "Invalid JSON" }, 400);
    }

    const action = String(body?.action || "");

    if (action === "issue_manage_token") {
      const storeId = String(body?.storeId || "").trim();
      if (!/^[A-Za-z0-9_-]{1,160}$/.test(storeId)) {
        return json({ ok: false, error: "店舗IDが不正です。" }, 400);
      }
      const tokens = (await store.get(TOKENS_KEY, { type: "json" }).catch(() => null)) || {};
      if (tokens[storeId] && body?.forceRegenerate !== true) {
        let updated = false;
        if (!tokens[storeId].storeName && body?.storeName) {
          tokens[storeId].storeName = String(body.storeName).slice(0, 200);
          updated = true;
        }
        if (!tokens[storeId].address && body?.address) {
          tokens[storeId].address = String(body.address).slice(0, 300);
          updated = true;
        }
        if (updated) await store.setJSON(TOKENS_KEY, tokens);
        return json({ ok: true, storeId, token: tokens[storeId].token, alreadyIssued: true });
      }
      const token = "cpn_mgr_" + crypto.randomBytes(12).toString("hex");
      tokens[storeId] = {
        storeId,
        token,
        storeName: String(body?.storeName || "").slice(0, 200),
        address: String(body?.address || "").slice(0, 300),
        prefecture: String(body?.prefecture || "").slice(0, 30),
        municipality: String(body?.municipality || "").slice(0, 60),
        storeType: body?.storeType === "panel" ? "panel" : "referral",
        createdAt: new Date().toISOString(),
      };
      await store.setJSON(TOKENS_KEY, tokens);
      return json({ ok: true, storeId, token });
    }

    if (action === "save_coupon") {
      const storeId = String(body?.storeId || "").trim();
      const token = String(body?.token || "").trim();
      if (!/^[A-Za-z0-9_-]{1,160}$/.test(storeId)) {
        return json({ ok: false, error: "店舗IDが不正です。" }, 400);
      }
      const access = await verifyManageAccess(request, context, store, storeId, token);
      if (!access.ok) return json({ ok: false, error: "店舗管理トークンが無効です。" }, 401);

      const productName = String(body?.productName || "").trim().slice(0, 80);
      const expiresAt = String(body?.expiresAt || "").trim();
      const discountYen = Math.round(Number(body?.discountYen));
      const storeName = String(body?.storeName || access.meta?.storeName || "").trim().slice(0, 200);
      const prefecture = String(body?.prefecture || access.meta?.prefecture || "").trim().slice(0, 30);
      const municipality = String(body?.municipality || access.meta?.municipality || "").trim().slice(0, 60);
      const address = String(body?.address || access.meta?.address || "").trim().slice(0, 300);
      const isFreeReferral = access.tier === "free_referral" || (!access.isAdmin && access.meta?.storeType === "referral");
      const storeType = isFreeReferral
        ? "referral"
        : (body?.storeType === "panel" ? "panel" : (access.meta?.storeType || "referral"));

      if (!productName) return json({ ok: false, error: "商品名を入力してください。" }, 400);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresAt)) return json({ ok: false, error: "有効期限を選択してください。" }, 400);
      if (!Number.isFinite(discountYen) || discountYen < 1 || discountYen > 100000) {
        return json({ ok: false, error: "割引金額は1円〜100,000円で入力してください。" }, 400);
      }
      if (!prefecture || !municipality) {
        return json({ ok: false, error: "都道府県と市町村を入力してください。" }, 400);
      }

      const allCoupons = (await store.get(COUPONS_KEY, { type: "json" }).catch(() => null)) || {};
      const requestedCouponId = String(body?.couponId || "").trim();
      if (isFreeReferral) {
        const existingStoreCoupons = Object.values(allCoupons).filter((c) => c && c.storeId === storeId);
        const isTryingSecond =
          existingStoreCoupons.length >= 1 &&
          (body?.isNew === true || (requestedCouponId && !existingStoreCoupons.some((c) => c.couponId === requestedCouponId)));
        if (isTryingSecond) {
          return json(
            {
              ok: false,
              code: "FREE_REFERRAL_COUPON_LIMIT",
              error: "紹介店（無料プラン）の割引クーポンは1種類までです。複数クーポンの無制限発行は有料登録（設置店プラン）専用です。"
            },
            403
          );
        }
      }
      const targetKey = storeType === "panel"
        ? (requestedCouponId && allCoupons[requestedCouponId]?.storeId === storeId
            ? requestedCouponId
            : `${storeId}__${crypto.randomBytes(4).toString("hex")}`)
        : storeId;
      allCoupons[targetKey] = {
        couponId: targetKey,
        storeId,
        storeName: storeName || storeId,
        storeType,
        prefecture,
        municipality,
        address,
        productName,
        expiresAt,
        discountYen,
        enabled: true,
        updatedAt: new Date().toISOString(),
      };
      await store.setJSON(COUPONS_KEY, allCoupons);
      return json({ ok: true, coupon: allCoupons[targetKey] });
    }

    if (action === "delete_coupon") {
      const storeId = String(body?.storeId || "").trim();
      const token = String(body?.token || "").trim();
      const couponId = String(body?.couponId || "").trim();
      const access = await verifyManageAccess(request, context, store, storeId, token);
      if (!access.ok) return json({ ok: false, error: "店舗管理トークンが無効です。" }, 401);
      const allCoupons = (await store.get(COUPONS_KEY, { type: "json" }).catch(() => null)) || {};
      if (couponId && allCoupons[couponId] && allCoupons[couponId].storeId === storeId) {
        delete allCoupons[couponId];
      } else if (!couponId) {
        delete allCoupons[storeId];
      }
      await store.setJSON(COUPONS_KEY, allCoupons);
      return json({ ok: true });
    }

    if (action === "admin_delete_store") {
      if (!hasValidAdminCookie(request)) {
        return json({ ok: false, error: "管理者権限が必要です。" }, 401);
      }
      const storeId = String(body?.storeId || "").trim();
      if (!storeId) return json({ ok: false, error: "店舗IDが指定されていません。" }, 400);

      const tokens = (await store.get(TOKENS_KEY, { type: "json" }).catch(() => null)) || {};
      const allCoupons = (await store.get(COUPONS_KEY, { type: "json" }).catch(() => null)) || {};
      const deletedStores = (await store.get(DELETED_STORES_KEY, { type: "json" }).catch(() => null)) || {};

      delete tokens[storeId];
      delete allCoupons[storeId];
      deletedStores[storeId] = true;

      await Promise.all([
        store.setJSON(TOKENS_KEY, tokens),
        store.setJSON(COUPONS_KEY, allCoupons),
        store.setJSON(DELETED_STORES_KEY, deletedStores),
      ]);
      return json({ ok: true, storeId });
    }

    if (action === "redeem") {
      const member = await resolveMemberAuth(request);
      if (!member) return json({ ok: false, error: "クーポンを使うにはLINEログインが必要です。" }, 401);
      const storeId = String(body?.storeId || "").trim();
      const requestedCouponId = String(body?.couponId || "").trim();
      if (!storeId && !requestedCouponId) return json({ ok: false, error: "店舗IDが指定されていません。" }, 400);

      const allCoupons = (await store.get(COUPONS_KEY, { type: "json" }).catch(() => null)) || {};
      let couponKey = requestedCouponId && allCoupons[requestedCouponId] ? requestedCouponId : "";
      if (!couponKey && storeId) {
        if (allCoupons[storeId]) {
          couponKey = storeId;
        } else {
          const found = Object.entries(allCoupons).find(([, c]) => c && c.storeId === storeId && c.enabled !== false);
          if (found) couponKey = found[0];
        }
      }
      const coupon = couponKey ? allCoupons[couponKey] : null;
      if (!coupon || coupon.enabled === false) {
        return json({ ok: false, error: "現在利用できる割引クーポンがありません。" }, 404);
      }
      if (coupon.expiresAt && coupon.expiresAt < today) {
        return json({ ok: false, error: "この割引クーポンは有効期限が切れています。" }, 400);
      }

      const cid = coupon.couponId || couponKey;
      const effectiveStoreId = coupon.storeId || storeId;
      const isReferral = coupon.storeType === "referral";

      const usageKey = `usage/${member.uid}.json`;
      const usage = (await store.get(usageKey, { type: "json" }).catch(() => null)) || { spentPoints: 0, stores: {}, coupons: {} };
      const st = isReferral
        ? (usage.stores?.[effectiveStoreId] || usage.coupons?.[cid] || { count: 0, lastDay: "" })
        : (usage.coupons?.[cid] || (cid === effectiveStoreId ? usage.stores?.[effectiveStoreId] : null) || { count: 0, lastDay: "" });
      const usedCount = Number(st.count) || 0;

      if (isReferral && usedCount >= 3) {
        return json({ ok: false, error: "この紹介店の割引クーポンは上限（3回）に達したため利用できません。" }, 403);
      }
      if (st.lastDay === today) {
        return json({ ok: false, error: "本日は使用済みです。翌日になると復活します。" }, 409);
      }

      const earnedPoints = await fetchEarnedPoints(member.bearer);
      const currentSpent = Number(usage.spentPoints) || 0;
      const availablePoints = Math.max(0, earnedPoints - currentSpent);
      if (availablePoints < coupon.discountYen) {
        return json({
          ok: false,
          error: `ポイントが不足しています（必要: ${coupon.discountYen}P / 現在: ${availablePoints}P）。`,
        }, 400);
      }

      const newSpent = currentSpent + coupon.discountYen;
      const newCount = usedCount + 1;
      usage.spentPoints = newSpent;
      usage.coupons = usage.coupons || {};
      usage.coupons[cid] = {
        count: newCount,
        lastDay: today,
        lastUsedAt: new Date().toISOString(),
      };
      if (isReferral) {
        usage.stores = usage.stores || {};
        usage.stores[effectiveStoreId] = usage.coupons[cid];
      }
      await store.setJSON(usageKey, usage);

      const newAvailable = Math.max(0, earnedPoints - newSpent);
      return json({
        ok: true,
        couponId: cid,
        usedPoints: coupon.discountYen,
        availablePoints: newAvailable,
        usedCount: newCount,
        remainingCount: isReferral ? Math.max(0, 3 - newCount) : null,
      });
    }

    if (action === "redeem_card") {
      const member = await resolveMemberAuth(request);
      if (!member) return json({ ok: false, error: "カードと交換するにはLINEログインが必要です。" }, 401);
      const storeId = String(body?.storeId || "").trim();
      const storeName = String(body?.storeName || storeId).trim().slice(0, 200);
      if (!storeId) return json({ ok: false, error: "店舗IDが指定されていません。" }, 400);

      const CARD_COST = 100;
      const usageKey = `usage/${member.uid}.json`;
      const usage = (await store.get(usageKey, { type: "json" }).catch(() => null)) || { spentPoints: 0, stores: {}, coupons: {}, cardRedemptions: [] };

      const earnedPoints = await fetchEarnedPoints(member.bearer);
      const currentSpent = Number(usage.spentPoints) || 0;
      const availablePoints = Math.max(0, earnedPoints - currentSpent);
      if (availablePoints < CARD_COST) {
        return json({
          ok: false,
          error: `ポイントが不足しています（必要: ${CARD_COST}P / 現在: ${availablePoints}P）。`,
        }, 400);
      }

      const newSpent = currentSpent + CARD_COST;
      usage.spentPoints = newSpent;
      usage.cardRedemptions = Array.isArray(usage.cardRedemptions) ? usage.cardRedemptions : [];
      usage.cardRedemptions.unshift({
        storeId,
        storeName,
        points: CARD_COST,
        redeemedAt: new Date().toISOString(),
      });
      if (usage.cardRedemptions.length > 100) usage.cardRedemptions.length = 100;
      await store.setJSON(usageKey, usage);

      const newAvailable = Math.max(0, earnedPoints - newSpent);
      return json({
        ok: true,
        usedPoints: CARD_COST,
        availablePoints: newAvailable,
      });
    }

    return json({ ok: false, error: "Unknown action" }, 400);
  }

  return json({ ok: false, error: "Method not allowed" }, 405);
}
