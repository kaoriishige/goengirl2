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

  // 紹介店専用の無料管理ページURL（tok_spot_...）を自動発行＆URL画像自動抽出チェック
  const portalUrl = await ensureReferralPortalUrl({ req, context, spotId, storeName, address });
  const candidateUrls = [body?.officialUrl, body?.hpUrl, body?.snsUrl, body?.instagramUrl].filter(Boolean);
  if (candidateUrls.length === 0 && spotId) {
    try {
      const fsRes = await fetch(`${FIRESTORE_SPOTS_BASE}/${encodeURIComponent(spotId)}`, { signal: AbortSignal.timeout(2500) });
      if (fsRes.ok) {
        const fsDoc = await fsRes.json();
        const f = fsDoc?.fields || {};
        for (const k of ["official_url", "instagram_url", "sns_other_url"]) {
          if (f[k]?.stringValue) candidateUrls.push(f[k].stringValue);
        }
      }
    } catch (_) {}
  }
  const extractedImageCount = body?.uploadedImageCount >= 4
    ? 4
    : await countAutoExtractableImages(candidateUrls);
  const needsVerticalPhotos = extractedImageCount < 4;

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

  const textLines = [
    `${storeName} 様`,
    "",
    "この度はご縁ガール地域PR企画へご登録いただき、誠にありがとうございます。",
    modeSummaryText,
    "制作した動画の確認は、こちらの登録メールアドレスにお送りします。",
    "",
    "━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
    "【ご登録情報】",
    `・店舗・施設名: ${storeName}`,
    address ? `・所在地: ${address}` : "",
    "━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
    ""
  ];

  if (includeRemainingVideoUrl) {
    textLines.push(
      `【🎬 残りの動画（あと${remainingCount}本分）の追加登録URL】`,
      "基本情報は自動で引き継がれます。こちらのURLからいつでも追加登録いただけます。",
      dedicatedUrl,
      ""
    );
  }

  if (portalUrl) {
    textLines.push(
      "【🏪 貴店専用 管理ページURL（紹介店・無料プラン）】",
      "以下の専用管理ページから、公式ホームページ・Googleマップ・SNSのURL登録、動画用写真の登録（無料枠3本まで）、選ばれる理由AI、割引クーポン発行（1種類まで）、縁musubiアプリ内の店舗ページ管理を行ってください。",
      portalUrl,
      ""
    );
  }

  if (needsVerticalPhotos && (portalUrl || dedicatedUrl)) {
    textLines.push(
      "【📸 動画用の縦型（9:16）写真を4枚ご登録ください】",
      "ご登録いただいたURLから動画制作に十分な画像を自動取得できませんでした。",
      "スマホを縦に持って撮影した「縦長（9:16）」の写真を4枚、専用管理ページよりご登録いただけますと、より魅力的なPR動画を制作できます。",
      "▼ おすすめの4枚構成例：",
      "  1枚目：お店の外観・入口・看板がわかる写真",
      "  2枚目：一番おすすめの商品・料理・サービスのアップ写真",
      "  3枚目：店内の雰囲気や売り場が伝わる写真",
      "  4枚目：こだわりのポイント・季節のおすすめ・スタッフ笑顔など",
      `▼ 写真の登録はこちら：${portalUrl || dedicatedUrl}`,
      ""
    );
  }

  if (manageUrl) {
    textLines.push(
      "【🎫 クーポン・割引券 ＆ 店舗正面入口写真の登録／管理ページURL】",
      "ご縁アプリに表示する割引券・クーポンと、GO!!縁マップ店舗ページ・まちうけ用の正面入口写真（横16:9・縦9:16）を登録・編集できる貴店専用ページです。",
      "このメールを保存してお使いください。",
      manageUrl,
      ""
    );
  }

  if (stopUrl) {
    textLines.push(
      "【掲載の停止・取り消し】",
      stopUrl,
      ""
    );
  }

  textLines.push(
    "----------------------------------------",
    "ご縁ガール運営事務局",
    "Email: goengirl.ipc@gmail.com",
    "公式サイト: https://goengirl.com/lp/",
    "----------------------------------------"
  );

  const textBody = textLines.filter((v) => v !== null && v !== undefined).join("\n");

  const htmlRemainingBlock = includeRemainingVideoUrl
    ? `
      <div style="background:#eff6ff;border:2px solid #2563eb;border-radius:10px;padding:16px;margin:16px 0;">
        <div style="font-size:14px;font-weight:800;color:#1e3a8a;margin-bottom:6px;">
          🎬 残りの動画（あと${remainingCount}本分）の追加登録URL
        </div>
        <p style="margin:0 0 10px;font-size:13px;color:#1e40af;line-height:1.6;">
          基本情報は自動で引き継がれます。下記リンクからいつでも残りの動画内容・画像をご登録いただけます。
        </p>
        <p style="margin:0 0 8px;">
          <a href="${escapeHtml(dedicatedUrl)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:800;padding:10px 18px;border-radius:6px;font-size:13px;">
            残りの動画を追加登録する ↗
          </a>
        </p>
        <div style="font-size:11px;color:#475569;word-break:break-all;">${escapeHtml(dedicatedUrl)}</div>
      </div>
    `
    : "";

  const htmlPortalBlock = portalUrl
    ? `
      <div style="background:#ecfdf5;border:2px solid #10b981;border-radius:10px;padding:16px;margin:16px 0;">
        <div style="font-size:14px;font-weight:800;color:#065f46;margin-bottom:6px;">
          🏪 貴店専用 管理ページURL（紹介店・無料プラン）
        </div>
        <p style="margin:0 0 10px;font-size:13px;color:#064e3b;line-height:1.6;">
          以下の専用管理ページから、<strong>公式ホームページ・Googleマップ・SNSのURL登録、動画用写真の登録（無料枠3本まで）、選ばれる理由AI、割引クーポン発行（1種類まで）、縁musubiアプリ内の店舗ページ管理</strong>を行ってください。このメールを保存してご利用ください。
        </p>
        <p style="margin:0 0 8px;">
          <a href="${escapeHtml(portalUrl)}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:800;padding:10px 18px;border-radius:6px;font-size:13px;">
            貴店専用 管理ページを開く ↗
          </a>
        </p>
        <div style="font-size:11px;color:#475569;word-break:break-all;">${escapeHtml(portalUrl)}</div>
      </div>
    `
    : "";

  const htmlPhotoRequestBlock = needsVerticalPhotos && (portalUrl || dedicatedUrl)
    ? `
      <div style="background:#fef2f2;border:2px solid #ef4444;border-radius:10px;padding:16px;margin:16px 0;">
        <div style="font-size:14px;font-weight:800;color:#991b1b;margin-bottom:6px;">
          📸 動画用の縦型（9:16）写真を4枚ご登録ください
        </div>
        <p style="margin:0 0 8px;font-size:13px;color:#7f1d1d;line-height:1.6;">
          ご登録いただいたURLから動画制作に十分な画像を自動抽出できませんでした。<br>
          スマホを縦に持って撮影した<strong>縦長（9:16）の写真4枚</strong>を専用管理ページからご登録ください。
        </p>
        <ul style="margin:0 0 12px;padding-left:18px;font-size:12.5px;color:#7f1d1d;line-height:1.65;">
          <li><strong>1枚目：</strong>お店の外観・入口・看板がわかる写真</li>
          <li><strong>2枚目：</strong>一番おすすめの商品・料理・サービスのアップ写真</li>
          <li><strong>3枚目：</strong>店内の雰囲気や売り場が伝わる写真</li>
          <li><strong>4枚目：</strong>こだわりのポイント・季節のおすすめ・スタッフ笑顔など</li>
        </ul>
        <p style="margin:0;">
          <a href="${escapeHtml(portalUrl || dedicatedUrl)}" style="display:inline-block;background:#dc2626;color:#ffffff;text-decoration:none;font-weight:800;padding:10px 18px;border-radius:6px;font-size:13px;">
            縦型（9:16）写真4枚を登録する ↗
          </a>
        </p>
      </div>
    `
    : "";

  const htmlCouponBlock = manageUrl
    ? `
      <div style="background:#fff7ed;border:2px solid #ea580c;border-radius:10px;padding:16px;margin:16px 0;">
        <div style="font-size:14px;font-weight:800;color:#9a3412;margin-bottom:6px;">
          🎫 クーポン・割引券 ＆ 店舗正面入口写真の登録／管理ページURL
        </div>
        <p style="margin:0 0 10px;font-size:13px;color:#7c2d12;line-height:1.6;">
          ご縁アプリに表示する割引券・クーポンと、GO!!縁マップ店舗ページ・まちうけ用の正面入口写真（横16:9・縦9:16）を登録・編集できる貴店専用の管理ページです。このメールを保存してご利用ください。
        </p>
        <p style="margin:0 0 8px;">
          <a href="${escapeHtml(manageUrl)}" style="display:inline-block;background:#ea580c;color:#ffffff;text-decoration:none;font-weight:800;padding:10px 18px;border-radius:6px;font-size:13px;">
            クーポン・正面入口写真を登録する ↗
          </a>
        </p>
        <div style="font-size:11px;color:#475569;word-break:break-all;">${escapeHtml(manageUrl)}</div>
      </div>
    `
    : "";

  const htmlBody = `
    <div style="font-family:'Hiragino Sans','Meiryo',sans-serif;max-width:600px;margin:0 auto;color:#1e293b;line-height:1.7;">
      <div style="background:#0052cc;color:#ffffff;padding:18px 20px;border-radius:10px 10px 0 0;">
        <div style="font-size:12px;opacity:0.9;">ご縁ガール運営事務局</div>
        <h1 style="margin:4px 0 0;font-size:18px;">ご登録完了のお知らせ</h1>
      </div>
      <div style="border:1px solid #e2e8f0;border-top:none;padding:20px;border-radius:0 0 10px 10px;background:#ffffff;">
        <p style="margin-top:0;"><strong>${escapeHtml(storeName)}</strong> 様</p>
        <p>${escapeHtml(modeSummaryText)}<br><strong>制作した動画の確認は、登録のメールアドレスにお送りします。</strong></p>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;font-size:13px;margin:14px 0;">
          <div><strong>店舗・施設名:</strong> ${escapeHtml(storeName)}</div>
          ${address ? `<div><strong>所在地:</strong> ${escapeHtml(address)}</div>` : ""}
        </div>
        ${htmlPortalBlock}
        ${htmlPhotoRequestBlock}
        ${htmlRemainingBlock}
        ${htmlCouponBlock}
        ${stopUrl ? `<p style="font-size:12px;color:#64748b;margin-top:18px;">掲載の停止・取り消しをご希望の場合は<a href="${escapeHtml(stopUrl)}" style="color:#dc2626;">こちら</a>からいつでもお手続きいただけます。</p>` : ""}
        <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;">
        <p style="font-size:12px;color:#64748b;margin:0;">
          ご縁ガール運営事務局<br>
          Email: goengirl.ipc@gmail.com<br>
          <a href="https://goengirl.com/lp/" style="color:#0052cc;">https://goengirl.com/lp/</a>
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

    return jsonResponse(200, {
      ok: true,
      id: data?.id || null,
      mode: isOmakase ? "omakase" : (videoPlanCount >= 3 ? "manual_complete_3" : "manual_remaining"),
      includeRemainingVideoUrl,
      portalUrl,
      extractedImageCount,
      needsVerticalPhotos
    });
  } catch (err) {
    return jsonResponse(502, {
      ok: false,
      error: String(err?.message || "メール送信リクエストに失敗しました。")
    });
  }
};
