/**
 * 運営側・動画制作画面用：AI写真安全性チェックAPI
 * (netlify/functions/admin-photo-safety-check.mjs)
 *
 * - 顔（肖像権リスク）・透かし/他社ロゴ/スクショ・フリー素材/転載リスク・動画向き品質を
 *   OpenAI Vision で自動判定し、safe / caution / ng で返す。
 * - Googleマップからの自動取得は一切行わない（運営が画面上で選んだ店舗写真・公式素材のみ判定）。
 */
import crypto from "node:crypto";
import { recordAiUsageSafe } from "./lib/ai-usage-tracker.mjs";

const ADMIN_EMAIL = "goengirl.ipc@gmail.com";
const ADMIN_COOKIE = "__Secure-goen_admin";
const PROJECT_ID = "goengirl-95ce6";
const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const MODEL_VISION = process.env.OPENAI_VISION_MODEL || "gpt-4o-mini";

let cachedJwks = null;
let cachedJwksUntil = 0;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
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
    const claims = JSON.parse(Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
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

function extractText(data) {
  if (typeof data?.output_text === "string" && data.output_text.trim()) return data.output_text;
  const parts = [];
  for (const item of data?.output || []) {
    if (item?.type === "message") {
      for (const c of item.content || []) {
        if (typeof c?.text === "string") parts.push(c.text);
      }
    }
  }
  return parts.join("\n");
}

function safeParseJson(raw) {
  const s = String(raw || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const m = s.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch (_) { return null; }
}

async function inspectSinglePhoto(apiKey, photo, shopName) {
  const dataUrl = String(photo?.dataUrl || "").trim();
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(dataUrl)) {
    return {
      index: photo?.index ?? 0,
      label: String(photo?.label || "写真").slice(0, 80),
      risk_level: "caution",
      face_risk: "unknown",
      watermark_risk: "unknown",
      stock_risk: "unknown",
      character_duplicate_risk: false,
      quality_score: 3,
      summary: "画像形式を読み取れなかったため、目視で確認してください。"
    };
  }

  const prompt = `あなたはショート動画制作の権利・安全性チェック担当AIです。
店舗「${String(shopName || "提携店舗").slice(0, 60)}」のPR動画（店舗写真の上にキャラクター立ち絵を合成して40秒動画化）にこの写真を使って安全かを判定し、純粋なJSONのみで返してください。

【判定項目】
1. face_risk: "none"（人の顔なし）/ "small_or_owner"（小さく写り込み・または生産者/店主らしき人物）/ "clear_third_party"（一般客や子どもの顔がはっきり写っており肖像権リスク高）
2. watermark_risk: "none"（問題なし）/ "caution"（文字やスタンプが多め）/ "ng"（ストック素材透かし・他社メディアロゴ・SNSスクショ枠あり）
3. stock_risk: "none"（実店舗の料理・商品・外観・内観らしいリアル写真）/ "caution"（やや汎用素材・AI生成っぽい）/ "ng"（明らかなフリー素材・広告バナー・店舗と無関係な素材）
4. character_duplicate_risk: boolean（すでにアニメ/イラストキャラクターが大きく描かれており、キャラ合成すると二重になりそうな場合は true）
5. quality_score: 1〜5（5が最も動画向き・鮮明・魅力的、1がピンボケ/暗すぎ/不向き）
6. risk_level: "safe"（そのまま使用OK）/ "caution"（要確認：店舗への確認または注意が必要）/ "ng"（使用NG・差し替え推奨）
7. summary: 運営スタッフ向けの短い日本語判定コメント（55文字以内）

【出力JSON】
{"risk_level":"safe","face_risk":"none","watermark_risk":"none","stock_risk":"none","character_duplicate_risk":false,"quality_score":4,"summary":"..."}`;

  const startedAt = Date.now();
  let res;
  let data = {};
  try {
    res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: MODEL_VISION,
        max_output_tokens: 350,
        text: { format: { type: "json_object" } },
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: prompt },
              { type: "input_image", image_url: dataUrl, detail: "low" }
            ]
          }
        ]
      }),
      signal: AbortSignal.timeout(18000)
    });
    data = await res.json().catch(() => ({}));
  } catch (err) {
    await recordAiUsageSafe({
      shopName: shopName || "admin",
      stage: "photo_safety_check",
      model: MODEL_VISION,
      data: null,
      durationMs: Date.now() - startedAt,
      success: false,
      httpStatus: 0,
      errorMessage: String(err?.message || "request_failed")
    });
    return {
      index: photo?.index ?? 0,
      label: String(photo?.label || "写真").slice(0, 80),
      risk_level: "caution",
      face_risk: "unknown",
      watermark_risk: "unknown",
      stock_risk: "unknown",
      character_duplicate_risk: false,
      quality_score: 3,
      summary: "AI判定がタイムアウトしたため、目視で確認してください。"
    };
  }

  await recordAiUsageSafe({
    shopName: shopName || "admin",
    stage: "photo_safety_check",
    model: MODEL_VISION,
    data,
    responseHeaders: res.headers,
    durationMs: Date.now() - startedAt,
    success: res.ok,
    httpStatus: res.status,
    errorMessage: res.ok ? "" : (data?.error?.message || `HTTP ${res.status}`)
  });

  if (!res.ok) {
    return {
      index: photo?.index ?? 0,
      label: String(photo?.label || "写真").slice(0, 80),
      risk_level: "caution",
      face_risk: "unknown",
      watermark_risk: "unknown",
      stock_risk: "unknown",
      character_duplicate_risk: false,
      quality_score: 3,
      summary: `AI判定エラー（HTTP ${res.status}）。目視で確認してください。`
    };
  }

  const parsed = safeParseJson(extractText(data)) || {};
  const level = ["safe", "caution", "ng"].includes(parsed.risk_level) ? parsed.risk_level : "caution";
  return {
    index: photo?.index ?? 0,
    label: String(photo?.label || "写真").slice(0, 80),
    risk_level: level,
    face_risk: String(parsed.face_risk || "none"),
    watermark_risk: String(parsed.watermark_risk || "none"),
    stock_risk: String(parsed.stock_risk || "none"),
    character_duplicate_risk: Boolean(parsed.character_duplicate_risk),
    quality_score: Math.min(5, Math.max(1, Number(parsed.quality_score) || 3)),
    summary: String(parsed.summary || "判定完了。最終確認のうえ使用してください。").slice(0, 120)
  };
}

export default async function handler(request) {
  if (request.method !== "POST") {
    return json({ ok: false, error: "Method Not Allowed" }, 405);
  }
  if (!(await hasAdminAuth(request))) {
    return json({ ok: false, error: "運営管理者ログインが必要です。" }, 401);
  }
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return json({ ok: false, error: "サーバー環境変数 OPENAI_API_KEY が未設定です。" }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ ok: false, error: "Invalid JSON" }, 400);
  }

  const photos = Array.isArray(body?.photos) ? body.photos.slice(0, 6) : [];
  if (photos.length === 0) {
    return json({ ok: false, error: "チェック対象の写真がありません。" }, 400);
  }
  const shopName = String(body?.shopName || "").trim().slice(0, 80);

  const results = await Promise.all(
    photos.map((p, i) => inspectSinglePhoto(apiKey, { ...p, index: p.index ?? i }, shopName))
  );

  const summaryCounts = {
    safe: results.filter((r) => r.risk_level === "safe").length,
    caution: results.filter((r) => r.risk_level === "caution").length,
    ng: results.filter((r) => r.risk_level === "ng").length
  };

  return json({
    ok: true,
    checkedAt: new Date().toISOString(),
    model: MODEL_VISION,
    counts: summaryCounts,
    results
  });
}
