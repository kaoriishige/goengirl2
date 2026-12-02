import crypto from "node:crypto";
import { getStore } from "@netlify/blobs";
import { normalizeForTts } from "../../member_service/tts_normalizer.mjs";

const VOICEVOX_API_ENDPOINT = "https://api.tts.quest/v3/voicevox/synthesis";
const MAX_TEXT_LENGTH = 400;

function getTtsCacheStore() {
  try {
    return getStore({ name: "goen-tts-cache-v1", consistency: "strong" });
  } catch (_) {
    return null;
  }
}

function resolveVoicevoxSpeaker(characterName = "", mood = "normal") {
  const n = String(characterName || "");
  if (n.includes("つつじ")) {
    return { key: "voicevox-metan-0", speaker: 0, name: "四国めたん（あまあま）" };
  }
  if (n.includes("ちか")) {
    return { key: "voicevox-mochikosan-20", speaker: 20, name: "もち子さん" };
  }
  // 狩野みるく -> WhiteCUL（たのしい: 24）
  return { key: "voicevox-whitecul-24", speaker: 24, name: "WhiteCUL（たのしい）" };
}

function normalizeForVoicevox(text) {
  return String(text || "")
    .replace(/[【】]/g, " ")
    .replace(/ご縁/g, "ごえん")
    .replace(/\s+/g, " ")
    .trim();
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

async function synthesizeWithVoicevox(text, speaker) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const reqUrl = `${VOICEVOX_API_ENDPOINT}?speaker=${encodeURIComponent(String(speaker))}&text=${encodeURIComponent(text)}`;
    const res = await fetch(reqUrl, { signal: AbortSignal.timeout(12000) });
    const data = await res.json().catch(() => null);
    if (res.status === 429 || data?.retryAfter) {
      const waitMs = Math.min(4000, Math.max(800, Number(data?.retryAfter || 1.5) * 1000));
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }
    if (!res.ok || !data?.success || !data?.audioStatusUrl || !data?.mp3DownloadUrl) {
      throw new Error(data?.errorMessage || `VOICEVOX API error (${res.status})`);
    }
    for (let poll = 0; poll < 25; poll += 1) {
      await new Promise((r) => setTimeout(r, 400));
      const stRes = await fetch(data.audioStatusUrl, { signal: AbortSignal.timeout(8000) });
      const st = await stRes.json().catch(() => null);
      if (st?.isAudioReady) {
        const mp3Res = await fetch(data.mp3DownloadUrl, { signal: AbortSignal.timeout(12000) });
        if (!mp3Res.ok) {
          throw new Error(`Failed to fetch VOICEVOX MP3 (${mp3Res.status})`);
        }
        return await mp3Res.arrayBuffer();
      }
      if (st?.audioError) {
        throw new Error(String(st.audioError));
      }
    }
    throw new Error("VOICEVOX audio synthesis timed out");
  }
  throw new Error("VOICEVOX rate limit exceeded");
}

export default async function (request) {
  if (request.method === "GET") {
    return json({
      ok: true,
      enabled: true,
      engine: "voicevox",
      speakers: {
        milk: "WhiteCUL（たのしい: 24）",
        tsutsuji: "四国めたん（あまあま: 0）",
        chika: "もち子さん（20）",
      },
    });
  }

  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed" }, 405);
  }

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ ok: false, error: "Invalid JSON" }, 400);
  }

  const rawText = String(body?.text || "").trim().slice(0, MAX_TEXT_LENGTH);
  if (!rawText) {
    return json({ ok: false, error: "text is required" }, 400);
  }

  const normalizedText = normalizeForTts(rawText);
  if (!normalizedText) {
    return json({ ok: false, error: "normalized text is empty" }, 400);
  }

  const moodRaw = String(body?.mood || "normal").trim().toLowerCase();
  const mood = moodRaw === "happy" || moodRaw === "calm" ? moodRaw : "normal";
  const vv = resolveVoicevoxSpeaker(body?.characterName, mood);
  const vvText = normalizeForVoicevox(normalizedText);
  const cacheStore = getTtsCacheStore();
  const cacheKey = `vv1/${crypto.createHash("sha256").update(`${vv.speaker}::${vvText}`).digest("hex")}.mp3`;

  if (cacheStore) {
    try {
      const cached = await cacheStore.get(cacheKey, { type: "arrayBuffer" });
      if (cached && cached.byteLength > 256) {
        return new Response(cached, {
          status: 200,
          headers: {
            "Content-Type": "audio/mpeg",
            "Cache-Control": "public, max-age=86400",
            "X-Voice-Preset": vv.key,
            "X-TTS-Engine": "voicevox",
            "X-TTS-Cache": "HIT",
          },
        });
      }
    } catch (_) {}
  }

  try {
    const audioBuf = await synthesizeWithVoicevox(vvText, vv.speaker);
    if (cacheStore && audioBuf.byteLength > 256) {
      await cacheStore.set(cacheKey, audioBuf).catch(() => {});
    }
    return new Response(audioBuf, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "public, max-age=86400",
        "X-Voice-Preset": vv.key,
        "X-TTS-Engine": "voicevox",
        "X-TTS-Cache": "MISS",
      },
    });
  } catch (err) {
    return json({ ok: false, error: err?.message || "VOICEVOX request error" }, 502);
  }
}
