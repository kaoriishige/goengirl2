import { getStore, getDeployStore } from "@netlify/blobs";

const ADMIN_EMAIL = "goengirl.ipc@gmail.com";
const ADMIN_COOKIE = "__Secure-goen_admin";
const MAX_AUDIO_BYTES = 4.5 * 1024 * 1024;

function getVoiceStore() {
  const production = process.env.CONTEXT === "production";
  return production
    ? getStore({ name: "goen-alarm-voices-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-alarm-voices-preview-v1", consistency: "strong" });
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

function sanitizeKey(name) {
  return Buffer.from(String(name || "").trim(), "utf8").toString("base64url");
}

export default async (request) => {
  const url = new URL(request.url);
  const store = getVoiceStore();

  if (request.method === "GET") {
    const audioKey = url.searchParams.get("audio");
    if (audioKey) {
      const meta = (await store.get("meta:voices", { type: "json" }).catch(() => null)) || {};
      const entry = Object.values(meta).find((v) => v && v.key === audioKey);
      const bytes = await store.get(`audio:${audioKey}`, { type: "arrayBuffer" }).catch(() => null);
      if (!bytes) {
        return json({ ok: false, error: "Audio not found" }, 404);
      }
      return new Response(bytes, {
        status: 200,
        headers: {
          "Content-Type": entry?.mimeType || "audio/mpeg",
          "Cache-Control": "no-cache",
          "Accept-Ranges": "bytes"
        }
      });
    }

    const meta = (await store.get("meta:voices", { type: "json" }).catch(() => null)) || {};
    return json({ ok: true, voices: meta }, 200);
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

    const character = String(body?.character || "").trim();
    const scene = ["morning", "notice", "night"].includes(body?.scene) ? body.scene : "morning";
    const voiceActor = String(body?.voiceActor || "").trim().slice(0, 80);
    const title = String(body?.title || "おはようボイス").trim().slice(0, 100);
    const rawData = String(body?.audioDataUrl || "");
    if (!character || !rawData) {
      return json({ ok: false, error: "キャラクターと音声ファイルが必要です。" }, 400);
    }

    const match = rawData.match(/^data:(audio\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      return json({ ok: false, error: "対応していない音声形式です（MP3 / WAV / M4A 等を選択してください）。" }, 400);
    }

    const mimeType = match[1];
    const buffer = Buffer.from(match[2], "base64");
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_AUDIO_BYTES) {
      return json({ ok: false, error: "音声ファイルは 4.5MB 以内にしてください。" }, 400);
    }

    const voiceId = `${character}::${scene}`;
    const key = sanitizeKey(voiceId);
    const updatedAt = new Date().toISOString();
    const entry = {
      key,
      voiceId,
      character,
      scene,
      voiceActor: voiceActor || "担当声優",
      title,
      mimeType,
      fileSize: buffer.byteLength,
      updatedAt,
      audioUrl: `/.netlify/functions/alarm-voices?audio=${encodeURIComponent(key)}&v=${Date.now()}`
    };

    try {
      await store.set(`audio:${key}`, buffer);
      const meta = (await store.get("meta:voices", { type: "json" }).catch(() => null)) || {};
      meta[voiceId] = entry;
      await store.setJSON("meta:voices", meta);
      return json({ ok: true, voice: entry, voices: meta }, 200);
    } catch (err) {
      return json({ ok: false, error: err?.message || "音声の保存に失敗しました。" }, 500);
    }
  }

  if (request.method === "DELETE") {
    const origin = request.headers.get("origin");
    if (origin && origin !== url.origin) {
      return json({ ok: false, error: "Forbidden origin" }, 403);
    }
    if (!hasValidAdminCookie(request)) {
      return json({ ok: false, error: "Admin authentication required" }, 401);
    }
    const voiceId = String(url.searchParams.get("voiceId") || url.searchParams.get("character") || "").trim();
    if (!voiceId) {
      return json({ ok: false, error: "voiceId が必要です。" }, 400);
    }
    const key = sanitizeKey(voiceId);
    try {
      await store.delete(`audio:${key}`).catch(() => {});
      const meta = (await store.get("meta:voices", { type: "json" }).catch(() => null)) || {};
      delete meta[voiceId];
      await store.setJSON("meta:voices", meta);
      return json({ ok: true, voices: meta }, 200);
    } catch (err) {
      return json({ ok: false, error: err?.message || "削除に失敗しました。" }, 500);
    }
  }

  return json({ ok: false, error: "Method not allowed" }, 405);
};
