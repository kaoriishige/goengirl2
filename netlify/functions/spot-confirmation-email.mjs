/**
 * ご縁ガール 紹介店登録完了 自動メール送信 (Resend REST API)
 *
 * 環境変数:
 *   - RESEND_API_KEY     (必須) Resend の API キー (re_...)
 *   - RESEND_FROM_EMAIL  (任意) 送信元アドレス 例: ご縁ガール運営事務局 <noreply@goengirl.com>
 *
 * 3パターン自動分岐:
 *   1. おまかせ登録 (isOmakase === true):
 *        → クーポン・割引券の管理ページURL のみ送信
 *   2. 動画内容を手動入力し 3本すべて登録 (videoPlanCount >= 3):
 *        → 全3本受付完了 ＋ クーポン・割引券の管理ページURL のみ送信
 *   3. 動画内容を手動入力し 1本〜2本まで登録 (videoPlanCount < 3):
 *        → 残りの動画追加登録URL ＋ クーポン・割引券の管理ページURL を送信
 */

import crypto from "node:crypto";
import { getStore, getDeployStore } from "@netlify/blobs";

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const FIRESTORE_SPOTS_BASE = "https://firestore.googleapis.com/v1/projects/goengirl-95ce6/databases/(default)/documents/shared_network_spots";
const ADMIN_EMAIL = "goengirl.ipc@gmail.com";
const ADMIN_COOKIE = "__Secure-goen_admin";
const EMAIL_LOG_INDEX_KEY = "email-log-index:v1";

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

function hasValidAdminAuth(req) {
  const jar = parseCookies(req.headers.get("cookie"));
  if (isValidAdminJwt(jar[ADMIN_COOKIE])) return true;
  const authHeader = String(req.headers.get("authorization") || "");
  if (/^Bearer\s+/i.test(authHeader)) {
    return isValidAdminJwt(authHeader.replace(/^Bearer\s+/i, "").trim());
  }
  return false;
}

async function readEmailLogIndex(req, context) {
  try {
    const store = getTokenStore(req, context);
    const data = await store.get(EMAIL_LOG_INDEX_KEY, { type: "json" }).catch(() => null);
    return data && typeof data === "object" ? data : {};
  } catch (_) {
    return {};
  }
}

async function recordEmailSendLog({ req, context, spotId, storeName, email, sendType, sentAt, resendId, portalUrl }) {
  if (!spotId) return null;
  try {
    const store = getTokenStore(req, context);
    const index = await readEmailLogIndex(req, context);
    const prev = index[spotId] && typeof index[spotId] === "object" ? index[spotId] : null;
    const prevHistory = Array.isArray(prev?.history) ? prev.history : [];
    const entry = {
      sendType: sendType === "manual" ? "manual" : "auto",
      sentAt,
      email,
      resendId: resendId || null
    };
    const nextRecord = {
      spotId,
      storeName: storeName || prev?.storeName || "",
      email,
      sendType: entry.sendType,
      sentAt,
      resendId: resendId || null,
      portalUrl: portalUrl || prev?.portalUrl || "",
      count: (Number(prev?.count) || 0) + 1,
      hasAutoSent: Boolean(prev?.hasAutoSent) || entry.sendType === "auto",
      hasManualSent: Boolean(prev?.hasManualSent) || entry.sendType === "manual",
      history: [entry, ...prevHistory].slice(0, 10)
    };
    index[spotId] = nextRecord;
    await store.setJSON(EMAIL_LOG_INDEX_KEY, index);
    return nextRecord;
  } catch (_) {
    return null;
  }
}

function isProductionEnv(req, context) {
  if (context?.deploy?.published === true) return true;
  if (process.env.CONTEXT === "production") return true;
  try {
    const host = new URL(req.url).hostname.toLowerCase();
    return host === "goengirl.com" || host === "www.goengirl.com";
  } catch (_) {
    return false;
  }
}

function getTokenStore(req, context) {
  return isProductionEnv(req, context)
    ? getStore({ name: "goen-partner-tokens-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-partner-tokens-preview-v1", consistency: "strong" });
}

function extractSpotIdFromUrls(body) {
  const direct = String(body?.spotId || body?.storeId || "").trim();
  if (/^[A-Za-z0-9_-]{3,160}$/.test(direct)) return direct;
  for (const raw of [body?.manageUrl, body?.dedicatedUrl, body?.stopUrl]) {
    try {
      const u = new URL(String(raw || ""));
      const cand = u.searchParams.get("store") || u.searchParams.get("spot_id") || u.searchParams.get("id") || "";
      if (/^[A-Za-z0-9_-]{3,160}$/.test(cand)) return cand;
    } catch (_) {}
  }
  return "";
}

async function ensureReferralPortalUrl({ req, context, spotId, storeName, address }) {
  if (!spotId) return "";
  try {
    const store = getTokenStore(req, context);
    const existingRef = await store.get(`shop:${spotId}`, { type: "json" }).catch(() => null);
    let token = existingRef?.token && /^tok_(?:shop|spot)_[a-z0-9_]{6,120}$/.test(existingRef.token)
      ? existingRef.token
      : `tok_spot_${crypto.randomBytes(10).toString("hex")}`;
    const existingRec = await store.get(`token:${token}`, { type: "json" }).catch(() => null);
    if (!existingRec) {
      const record = {
        shopId: spotId,
        tier: "free_referral",
        limits: { maxFreeVideos: 3, maxCoupons: 1, annualPlanEnabled: false, networkInviteEnabled: false, spotsListEnabled: false },
        shop: {
          info: {
            id: spotId,
            name: storeName || spotId,
            address: address || "",
            status: "紹介店（無料プラン）",
            tier: "free_referral",
            token
          }
        },
        updatedAt: new Date().toISOString()
      };
      await store.setJSON(`token:${token}`, record);
      await store.setJSON(`shop:${spotId}`, { shopId: spotId, token, tier: "free_referral", updatedAt: record.updatedAt });
    }
    return `https://goengirl.com/partner/?token=${encodeURIComponent(token)}`;
  } catch (_) {
    return "";
  }
}

async function countAutoExtractableImages(urls = []) {
  const cleanUrls = urls.filter((u) => isSafeHttpUrl(u)).slice(0, 3);
  if (!cleanUrls.length) return 0;
  const found = new Set();
  for (const target of cleanUrls) {
    try {
      const res = await fetch(target, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; GoenGirlBot/1.0)" },
        signal: AbortSignal.timeout(3500)
      });
      if (!res.ok) continue;
      const html = (await res.text()).slice(0, 180000);
      const ogMatches = html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]+content=["']([^"']+)["']/gi);
      for (const m of ogMatches) {
        if (m[1] && !/logo|icon|favicon|avatar|sprite/i.test(m[1])) found.add(m[1]);
      }
      const imgMatches = html.matchAll(/<img[^>]+src=["']([^"']+\.(?:jpg|jpeg|png|webp)(?:\?[^"']*)?)["']/gi);
      for (const m of imgMatches) {
        if (m[1] && !/logo|icon|favicon|avatar|sprite|banner|btn|button|arrow|blank|spacer/i.test(m[1])) {
          found.add(m[1]);
          if (found.size >= 4) return 4;
        }
      }
    } catch (_) {}
  }
  return found.size;
}

function jsonResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isValidEmail(email) {
  const s = String(email || "").trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 254;
}

function isSafeHttpUrl(url) {
  try {
    const u = new URL(String(url || "").trim());
    return u.protocol === "https:" || u.protocol === "http:";
  } catch (_) {
    return false;
  }
}

export default async (req, context) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }
  if (req.method === "GET") {
    if (!hasValidAdminAuth(req)) {
      return jsonResponse(401, { ok: false, error: "管理者認証が必要です。" });
    }
    const logs = await readEmailLogIndex(req, context);
    return jsonResponse(200, { ok: true, logs });
  }
  if (req.method === "PATCH") {
    if (!hasValidAdminAuth(req)) {
      return jsonResponse(401, { ok: false, error: "管理者認証が必要です。" });
    }
    let patchBody;
    try {
      patchBody = await req.json();
    } catch (_) {
      return jsonResponse(400, { ok: false, error: "Invalid JSON body" });
    }
    const targetSpotId = String(patchBody?.spotId || "").trim();
    if (!/^[A-Za-z0-9_-]{3,160}$/.test(targetSpotId)) {
      return jsonResponse(400, { ok: false, error: "有効なspotIdが指定されていません。" });
    }
    const store = getTokenStore(req, context);
    if (patchBody?.sent === false) {
      const index = await readEmailLogIndex(req, context);
      delete index[targetSpotId];
      await store.setJSON(EMAIL_LOG_INDEX_KEY, index);
      return jsonResponse(200, { ok: true, spotId: targetSpotId, sent: false, emailLog: null });
    }
    const sentAt = new Date().toISOString();
    const emailLog = await recordEmailSendLog({
      req,
      context,
      spotId: targetSpotId,
      storeName: String(patchBody?.storeName || "").trim().slice(0, 120),
      email: String(patchBody?.email || "手動送信済").trim().slice(0, 120),
      sendType: "manual",
      sentAt,
      resendId: null,
      portalUrl: ""
    });
    return jsonResponse(200, { ok: true, spotId: targetSpotId, sent: true, sentAt, emailLog });
  }
  if (req.method !== "POST") {
    return jsonResponse(405, { ok: false, error: "Method Not Allowed" });
  }

  const apiKey = String(process.env.RESEND_API_KEY || "").trim();
  if (!apiKey) {
    return jsonResponse(503, {
      ok: false,
      skipped: true,
      error: "RESEND_API_KEY が未設定のため自動メール送信をスキップしました。"
    });
  }

  let body;
  try {
    body = await req.json();
  } catch (_) {
    return jsonResponse(400, { ok: false, error: "Invalid JSON body" });
  }

  const toEmail = String(body?.email || "").trim();
  if (!isValidEmail(toEmail)) {
    return jsonResponse(400, { ok: false, error: "有効なメールアドレスが指定されていません。" });
  }

  const storeName = String(body?.storeName || "ご登録店舗").trim().slice(0, 120);
  const address = String(body?.address || "").trim().slice(0, 200);
  const isOmakase = Boolean(body?.isOmakase);
  const rawPlanCount = Number(body?.videoPlanCount);
  const videoPlanCount = Number.isFinite(rawPlanCount) && rawPlanCount > 0 ? Math.min(3, Math.floor(rawPlanCount)) : 1;
  const manageUrl = isSafeHttpUrl(body?.manageUrl) ? String(body.manageUrl).trim() : "";
  const dedicatedUrl = isSafeHttpUrl(body?.dedicatedUrl) ? String(body.dedicatedUrl).trim() : "";
  const stopUrl = isSafeHttpUrl(body?.stopUrl) ? String(body.stopUrl).trim() : "";
  const spotId = extractSpotIdFromUrls(body);

  // 紹介店専用の無料管理ページURL（tok_spot_...）を自動発行
  const portalUrl = await ensureReferralPortalUrl({ req, context, spotId, storeName, address });

  // 3パターン分岐判定
  // - おまかせ: 残り動画登録URLなし（クーポン・割引URLのみ）
  // - 手動入力 3本登録済み: 残り動画登録URLなし（クーポン・割引URLのみ）
  // - 手動入力 1〜2本登録: 残り動画登録URL ＋ クーポン・割引URL
  const includeRemainingVideoUrl = !isOmakase && videoPlanCount < 3 && Boolean(dedicatedUrl);
  const remainingCount = Math.max(0, 3 - videoPlanCount);

  const modeSummaryText = isOmakase
    ? "紹介動画3本（おまかせ制作）の受付が完了しました。"
    : videoPlanCount >= 3
      ? "紹介動画 全3本分の内容・素材の受付が完了しました。"
      : `紹介動画 ${videoPlanCount}本目の受付が完了しました（無料枠は残り${remainingCount}本分ございます）。`;

  const subject = `【ご縁ガール】${storeName} 様 ご登録完了のお知らせ`;
  const targetPortalUrl = portalUrl || manageUrl || dedicatedUrl;
  const requestedSendType = String(body?.sendType || "").trim().toLowerCase();
  const isManualSend = requestedSendType === "manual" || requestedSendType === "manual_admin";
  if (isManualSend && !hasValidAdminAuth(req)) {
    return jsonResponse(401, { ok: false, error: "手動送信には管理者認証が必要です。" });
  }
  const sendType = isManualSend ? "manual" : "auto";

  const textLines = [
    `${storeName} 様`,
    "",
    "ご縁ガールへのご登録ありがとうございます。",
    "下記の貴店専用 管理ページよりお手続きください。",
    "",
    "【貴店専用 管理ページURL】",
    targetPortalUrl,
    "",
    "※このURLはブックマークしてご利用ください。",
    "※このURLは貴店専用です。第三者への共有・公開はお控えください。",
    "",
    "また、ご不明な点がございましたら、管理ページの「運営へのお問い合わせ」より、メールまたはお電話でご連絡ください。",
    "",
    "よろしくお願いいたします。",
    "----------------------------------------",
    "ご縁ガール運営事務局",
    "Email: goengirl.ipc@gmail.com",
    "----------------------------------------"
  ];

  const textBody = textLines.filter((v) => v !== null && v !== undefined).join("\n");

  const htmlBody = `
    <div style="font-family:'Hiragino Sans','Meiryo',sans-serif;max-width:560px;margin:0 auto;color:#1e293b;line-height:1.7;">
      <div style="background:#0052cc;color:#ffffff;padding:16px 20px;border-radius:10px 10px 0 0;">
        <div style="font-size:12px;opacity:0.9;">ご縁ガール運営事務局</div>
        <h1 style="margin:4px 0 0;font-size:17px;">ご登録完了のお知らせ</h1>
      </div>
      <div style="border:1px solid #e2e8f0;border-top:none;padding:20px;border-radius:0 0 10px 10px;background:#ffffff;">
        <p style="margin-top:0;"><strong>${escapeHtml(storeName)}</strong> 様</p>
        <p>ご縁ガールへのご登録ありがとうございます。<br>下記の貴店専用 管理ページよりお手続きください。</p>
        ${targetPortalUrl ? `
          <div style="background:#ecfdf5;border:2px solid #10b981;border-radius:10px;padding:16px;margin:16px 0;text-align:center;">
            <div style="font-size:13px;font-weight:800;color:#065f46;margin-bottom:10px;">貴店専用 管理ページURL</div>
            <p style="margin:0 0 10px;">
              <a href="${escapeHtml(targetPortalUrl)}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:800;padding:11px 22px;border-radius:8px;font-size:14px;">
                管理ページを開く ↗
              </a>
            </p>
            <div style="font-size:11px;color:#475569;word-break:break-all;">${escapeHtml(targetPortalUrl)}</div>
          </div>
          <p style="font-size:12px;color:#64748b;margin:0 0 14px;">※このURLはブックマークしてご利用ください。<br>※このURLは貴店専用です。第三者への共有・公開はお控えください。</p>
        ` : ""}
        <p style="margin:0 0 12px;font-size:13.5px;color:#334155;">また、ご不明な点がございましたら、管理ページの「運営へのお問い合わせ」より、メールまたはお電話でご連絡ください。</p>
        <p style="margin:0;font-size:13.5px;color:#334155;">よろしくお願いいたします。</p>
        <hr style="border:none;border-top:1px solid #e2e8f0;margin:18px 0;">
        <p style="font-size:12px;color:#64748b;margin:0;">
          ご縁ガール運営事務局<br>
          Email: goengirl.ipc@gmail.com
        </p>
      </div>
    </div>
  `;

  const fromEmail = String(process.env.RESEND_FROM_EMAIL || "ご縁ガール運営事務局 <noreply@goengirl.com>").trim();

  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        reply_to: "goengirl.ipc@gmail.com",
        subject,
        text: textBody,
        html: htmlBody
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return jsonResponse(res.status, {
        ok: false,
        error: data?.message || data?.name || `Resend HTTP ${res.status}`
      });
    }

    const sentAt = new Date().toISOString();
    const emailLog = await recordEmailSendLog({
      req,
      context,
      spotId,
      storeName,
      email: toEmail,
      sendType,
      sentAt,
      resendId: data?.id || null,
      portalUrl: targetPortalUrl
    });

    return jsonResponse(200, {
      ok: true,
      id: data?.id || null,
      mode: isOmakase ? "omakase" : (videoPlanCount >= 3 ? "manual_complete_3" : "manual_remaining"),
      includeRemainingVideoUrl,
      portalUrl: targetPortalUrl,
      sendType,
      sentAt,
      emailLog
    });
  } catch (err) {
    return jsonResponse(502, {
      ok: false,
      error: String(err?.message || "メール送信リクエストに失敗しました。")
    });
  }
};
