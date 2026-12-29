import crypto from "node:crypto";
import { getStore, getDeployStore } from "@netlify/blobs";

const ADMIN_EMAIL = "goengirl.ipc@gmail.com";
const ADMIN_COOKIE = "__Secure-goen_admin";
const PROJECT_ID = "goengirl-95ce6";
const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let cachedJwks = null;
let cachedJwksUntil = 0;
const MAX_IMAGE_BYTES = 4.5 * 1024 * 1024;
const FRAME_META_KEY = "frame/default/meta.json";
const FRAME_IMAGE_KEY = "frame/default/image";
const OVERRIDES_KEY = "overrides/stores.json";

function getWallpaperStore(request) {
  const host = (() => {
    try { return new URL(request?.url || "").hostname; } catch (_) { return ""; }
  })();
  const isPreview = process.env.CONTEXT === "deploy-preview" || process.env.CONTEXT === "branch-deploy";
  const isProdHost = host === "goengirl.com" || host === "www.goengirl.com" || process.env.CONTEXT === "production";
  if (isProdHost || !isPreview) {
    return getStore({ name: "goen-store-wallpapers-v1", consistency: "strong" });
  }
  return getDeployStore({ name: "goen-store-wallpapers-preview-v1", consistency: "strong" });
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

async function verifyAdminBearerToken(request) {
  const auth = String(request.headers.get("authorization") || "");
  if (!auth.startsWith("Bearer ")) return false;
  const token = auth.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  try {
    const header = JSON.parse(Buffer.from(parts[0].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    const claims = JSON.parse(Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (
      header.alg !== "RS256" ||
      !header.kid ||
      claims.aud !== PROJECT_ID ||
      claims.iss !== `https://securetoken.google.com/${PROJECT_ID}` ||
      !claims.sub ||
      claims.exp <= now ||
      claims.email_verified !== true ||
      typeof claims.email !== "string" ||
      claims.email.toLowerCase() !== ADMIN_EMAIL
    ) {
      return false;
    }
    if (!cachedJwks || Date.now() >= cachedJwksUntil) {
      const res = await fetch(JWKS_URL);
      if (!res.ok) return false;
      const jwks = await res.json();
      if (!Array.isArray(jwks.keys)) return false;
      cachedJwks = jwks.keys;
      cachedJwksUntil = Date.now() + 30 * 60 * 1000;
    }
    const jwk = cachedJwks.find((k) => k.kid === header.kid && k.kty === "RSA");
    if (!jwk) return false;
    const keyObj = crypto.createPublicKey({ key: jwk, format: "jwk" });
    return crypto.verify(
      "RSA-SHA256",
      Buffer.from(`${parts[0]}.${parts[1]}`),
      keyObj,
      Buffer.from(parts[2].replace(/-/g, "+").replace(/_/g, "/"), "base64")
    );
  } catch (_) {
    return false;
  }
}

async function hasAdminAuth(request) {
  if (hasValidAdminCookie(request)) return true;
  return await verifyAdminBearerToken(request);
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

function parseDataUrl(dataUrl) {
  const match = String(dataUrl || "").match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const buf = Buffer.from(match[2], "base64");
  if (!buf.length || buf.length > MAX_IMAGE_BYTES) return null;
  return { mime: match[1], buf };
}

export default async function (request) {
  const url = new URL(request.url);
  const store = getWallpaperStore(request);

  if (request.method === "GET") {
    const type = url.searchParams.get("type") || "";
    const storeId = (url.searchParams.get("storeId") || "").trim();

    if (type === "store-overrides") {
      const raw = await store.get(OVERRIDES_KEY, { type: "text" }).catch(() => null);
      let overrides = raw ? JSON.parse(raw) : {};
      if (url.hostname !== "goengirl.com" && url.hostname !== "www.goengirl.com") {
        try {
          const upstream = await fetch("https://goengirl.com/.netlify/functions/store-wallpaper?type=store-overrides", {
            signal: AbortSignal.timeout(8000),
          });
          if (upstream.ok) {
            const upData = await upstream.json().catch(() => ({}));
            if (upData && upData.overrides && typeof upData.overrides === "object") {
              overrides = { ...upData.overrides, ...overrides };
            }
          }
        } catch (_) {}
      }
      return json({ ok: true, overrides });
    }

    if (type === "frame") {
      const metaRaw = await store.get(FRAME_META_KEY, { type: "text" });
      const meta = metaRaw ? JSON.parse(metaRaw) : {
        accentColor: "#d97706",
        headerText: "GO!!縁マップ チェックイン特典",
        footerText: "ご来店ありがとうございます！",
        hasFrameImage: false,
      };
      return json({ ok: true, frame: meta });
    }

    if (type === "frame-image") {
      const blob = await store.getWithMetadata(FRAME_IMAGE_KEY, { type: "arrayBuffer" });
      if (!blob || !blob.data) return new Response("Not Found", { status: 404 });
      return new Response(blob.data, {
        status: 200,
        headers: {
          "Content-Type": blob.metadata?.mime || "image/png",
          "Cache-Control": "no-store",
        },
      });
    }

    if (type === "panel-preview" && storeId && /^[A-Za-z0-9_-]{1,160}$/.test(storeId)) {
      if (!(await hasAdminAuth(request))) return new Response("Unauthorized", { status: 401 });
      const blob = await store.getWithMetadata(`stores/${storeId}/panel-preview`, { type: "arrayBuffer" });
      if (!blob || !blob.data) return new Response("Not Found", { status: 404 });
      return new Response(blob.data, {
        status: 200,
        headers: {
          "Content-Type": blob.metadata?.mime || "image/jpeg",
          "Cache-Control": "no-store",
        },
      });
    }

    if (type === "character" && storeId && /^[A-Za-z0-9_-]{1,160}$/.test(storeId)) {
      const blob = await store.getWithMetadata(`stores/${storeId}/character`, { type: "arrayBuffer" });
      if (blob && blob.data) {
        return new Response(blob.data, {
          status: 200,
          headers: {
            "Content-Type": blob.metadata?.mime || "image/png",
            "Cache-Control": "public, max-age=300",
          },
        });
      }
      if (url.hostname !== "goengirl.com" && url.hostname !== "www.goengirl.com") {
        try {
          const upstream = await fetch(
            `https://goengirl.com/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(storeId)}`,
            { signal: AbortSignal.timeout(8000) }
          );
          if (upstream.ok) {
            const buf = await upstream.arrayBuffer();
            return new Response(buf, {
              status: 200,
              headers: {
                "Content-Type": upstream.headers.get("content-type") || "image/png",
                "Cache-Control": "public, max-age=300",
              },
            });
          }
        } catch (_) {}
      }
      return new Response("Not Found", { status: 404 });
    }

    if (storeId && /^[A-Za-z0-9_-]{1,160}$/.test(storeId)) {
      const blob = await store.getWithMetadata(`stores/${storeId}/wallpaper`, { type: "arrayBuffer" });
      if (blob && blob.data) {
        return new Response(blob.data, {
          status: 200,
          headers: {
            "Content-Type": blob.metadata?.mime || "image/jpeg",
            "Cache-Control": "public, max-age=300",
          },
        });
      }
      if (url.hostname !== "goengirl.com" && url.hostname !== "www.goengirl.com") {
        try {
          const upstream = await fetch(
            `https://goengirl.com/.netlify/functions/store-wallpaper?storeId=${encodeURIComponent(storeId)}`,
            { signal: AbortSignal.timeout(8000) }
          );
          if (upstream.ok) {
            const buf = await upstream.arrayBuffer();
            return new Response(buf, {
              status: 200,
              headers: {
                "Content-Type": upstream.headers.get("content-type") || "image/jpeg",
                "Cache-Control": "public, max-age=300",
              },
            });
          }
        } catch (_) {}
      }
      return new Response("Not Found", { status: 404 });
    }

    return json({ ok: false, error: "Invalid query" }, 400);
  }

  if (!(await hasAdminAuth(request))) {
    return json({ ok: false, error: "運営ログインが必要です。" }, 401);
  }

  if (request.method === "POST") {
    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ ok: false, error: "Invalid JSON" }, 400);
    }

    if (body.action === "save_frame") {
      const existingRaw = await store.get(FRAME_META_KEY, { type: "text" });
      const existing = existingRaw ? JSON.parse(existingRaw) : {};
      let hasFrameImage = Boolean(existing.hasFrameImage);

      if (body.clearFrameImage) {
        await store.delete(FRAME_IMAGE_KEY);
        hasFrameImage = false;
      } else if (body.frameImageDataUrl) {
        const parsed = parseDataUrl(body.frameImageDataUrl);
        if (!parsed) return json({ ok: false, error: "枠画像は4.5MB以下のPNG/JPEG/WebPで指定してください。" }, 400);
        await store.set(FRAME_IMAGE_KEY, parsed.buf, { metadata: { mime: parsed.mime } });
        hasFrameImage = true;
      }

      const meta = {
        accentColor: /^#[0-9a-fA-F]{6}$/.test(body.accentColor || "") ? body.accentColor : "#d97706",
        headerText: String(body.headerText || "GO!!縁マップ チェックイン特典").slice(0, 40),
        footerText: String(body.footerText || "ご来店ありがとうございます！").slice(0, 50),
        hasFrameImage,
        updatedAt: new Date().toISOString(),
      };
      await store.set(FRAME_META_KEY, JSON.stringify(meta));
      return json({ ok: true, frame: meta });
    }

    if (body.action === "save_wallpaper") {
      const storeId = String(body.storeId || "").trim();
      if (!/^[A-Za-z0-9_-]{1,160}$/.test(storeId)) {
        return json({ ok: false, error: "店舗IDが不正です。" }, 400);
      }
      const parsed = parseDataUrl(body.imageDataUrl);
      if (!parsed) {
        return json({ ok: false, error: "壁紙画像は4.5MB以下のJPEG/PNG/WebPで指定してください。" }, 400);
      }
      await store.set(`stores/${storeId}/wallpaper`, parsed.buf, {
        metadata: { mime: parsed.mime, updatedAt: new Date().toISOString() },
      });
      const wallpaperUrl = `${url.origin}/api/store-wallpaper?storeId=${encodeURIComponent(storeId)}&v=${Date.now()}`;
      return json({ ok: true, wallpaperUrl });
    }

    if (body.action === "save_store_override") {
      const storeId = String(body.storeId || "").trim();
      if (!/^[A-Za-z0-9_-]{1,160}$/.test(storeId)) {
        return json({ ok: false, error: "店舗IDが不正です。" }, 400);
      }
      const raw = await store.get(OVERRIDES_KEY, { type: "text" }).catch(() => null);
      const overrides = raw ? JSON.parse(raw) : {};
      let characterIconUrl = typeof body.characterIconUrl === "string" ? body.characterIconUrl.trim().slice(0, 500) : "";
      if (body.characterImageDataUrl) {
        const parsedChar = parseDataUrl(body.characterImageDataUrl);
        if (parsedChar) {
          await store.set(`stores/${storeId}/character`, parsedChar.buf, {
            metadata: { mime: parsedChar.mime, updatedAt: new Date().toISOString() },
          });
          characterIconUrl = `${url.origin}/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(storeId)}&v=${Date.now()}`;
        }
      }
      overrides[storeId] = {
        ...(overrides[storeId] || {}),
        ...(body.name ? { name: String(body.name).slice(0, 200) } : {}),
        ...(body.panelReady === true ? { panelReady: true } : {}),
        ...(body.address ? { address: String(body.address).slice(0, 300) } : {}),
        ...(body.category ? { category: String(body.category).slice(0, 100) } : {}),
        ...(body.characterName ? { characterName: String(body.characterName).slice(0, 100) } : {}),
        ...(characterIconUrl ? { characterIconUrl } : {}),
        ...(body.description ? { description: String(body.description).slice(0, 500) } : {}),
        ...(Number.isFinite(Number(body.latitude)) ? { latitude: Number(body.latitude) } : {}),
        ...(Number.isFinite(Number(body.longitude)) ? { longitude: Number(body.longitude) } : {}),
        deleted: body.deleted === true,
        updatedAt: new Date().toISOString(),
      };
      await store.set(OVERRIDES_KEY, JSON.stringify(overrides));
      return json({ ok: true, override: overrides[storeId] });
    }

    if (body.action === "save_panel_preview") {
      const storeId = String(body.storeId || "").trim();
      if (!/^[A-Za-z0-9_-]{1,160}$/.test(storeId)) {
        return json({ ok: false, error: "店舗IDが不正です。" }, 400);
      }
      const parsed = parseDataUrl(body.imageDataUrl);
      if (!parsed) {
        return json({ ok: false, error: "画像は4.5MB以下のJPEG/PNG/WebPで指定してください。" }, 400);
      }
      await store.set(`stores/${storeId}/panel-preview`, parsed.buf, {
        metadata: { mime: parsed.mime, updatedAt: new Date().toISOString() },
      });
      return json({ ok: true });
    }

    return json({ ok: false, error: "Unknown action" }, 400);
  }

  return json({ ok: false, error: "Method not allowed" }, 405);
}
