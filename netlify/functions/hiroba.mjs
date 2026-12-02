import crypto from "node:crypto";
import { getStore, getDeployStore } from "@netlify/blobs";
import { verifyLineSessionToken } from "../../member_service/domain.mjs";
import { verifyMember } from "../../map_service/auth.mjs";

const POSTS_KEY = "hiroba/posts.json";
const MAX_POSTS = 150;
const MAX_IMAGE_BYTES = 2.5 * 1024 * 1024;
const STAMP_KEYS = ["arigato", "kansha", "okagesama"];

function getHirobaStore(context) {
  const production = context?.deploy?.published === true || process.env.CONTEXT === "production";
  return production
    ? getStore({ name: "goen-hiroba-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-hiroba-preview-v1", consistency: "strong" });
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

async function resolveMemberAuth(request) {
  const authHeader = String(request.headers.get("authorization") || "");
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!bearer) return null;

  try {
    const payload = verifyLineSessionToken(bearer, process.env);
    if (payload?.sub) {
      return {
        uid: String(payload.sub),
        name: String(payload.name || payload.memberId || "ご縁会員"),
      };
    }
  } catch (_) {}

  try {
    const claims = await verifyMember(bearer);
    if (claims?.sub) {
      return {
        uid: String(claims.sub),
        name: String(claims.name || claims.email || "ご縁会員"),
      };
    }
  } catch (_) {}

  return null;
}

function computeMedal(totalStamps) {
  const n = Number(totalStamps) || 0;
  if (n >= 500) return { tier: "gold", label: "Gold Medal", emoji: "🥇", threshold: 500 };
  if (n >= 300) return { tier: "silver", label: "Silver Medal", emoji: "🥈", threshold: 300 };
  if (n >= 100) return { tier: "bronze", label: "Bronze Medal", emoji: "🥉", threshold: 100 };
  return { tier: "none", label: "未獲得", emoji: "", threshold: 0 };
}

function parseDataUrl(dataUrl) {
  const match = String(dataUrl || "").match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const buf = Buffer.from(match[2], "base64");
  if (!buf.length || buf.length > MAX_IMAGE_BYTES) return null;
  return { mime: match[1], buf };
}

async function getMemberStats(store, uid) {
  const key = `members/${uid}.json`;
  const rec = (await store.get(key, { type: "json" }).catch(() => null)) || {};
  const stamps = {
    arigato: Number(rec?.receivedStamps?.arigato) || 0,
    kansha: Number(rec?.receivedStamps?.kansha) || 0,
    okagesama: Number(rec?.receivedStamps?.okagesama) || 0,
  };
  stamps.total = stamps.arigato + stamps.kansha + stamps.okagesama;
  const warnings = Number(rec?.warnings) || 0;
  const redCount = Number(rec?.redCount) || 0;
  return {
    uid,
    receivedStamps: stamps,
    medal: computeMedal(stamps.total),
    warnings,
    redCount,
    banned: rec?.banned === true,
    bannedAt: rec?.bannedAt || null,
    updatedAt: rec?.updatedAt || null,
  };
}

async function saveMemberStats(store, stats) {
  await store.setJSON(`members/${stats.uid}.json`, stats);
}

// ご縁ひろばAIレフリー：誹謗中傷・性的表現・侮辱・脅迫等を判定
async function checkAiReferee(text, imageDataUrl) {
  const s = String(text || "").trim();
  // 基本NGワード・明確な性的/誹謗中傷パターンの即時検出
  const ngPattern =
    /(死ね|殺す|殺せ|きもい|キモい|ブス|デブ|クズ|ゴミ|氏ね|消えろ|頭おかしい|障害者|ガイジ|レイプ|強姦|セックス|ちんこ|まんこ|おっぱい|エロ|風俗|援交|パパ活|AV女優|裸|セフレ|フェラ|オナニー)/i;
  if (ngPattern.test(s)) {
    return { flagged: true, reason: "誹謗中傷・攻撃的表現または性的表現が検出されました。" };
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return { flagged: false, reason: "" };
  }

  try {
    // 1. OpenAI Moderation API（テキスト＆画像対応 omni-moderation-latest）
    const modInputs = [];
    if (s) modInputs.push({ type: "text", text: s });
    if (imageDataUrl) modInputs.push({ type: "image_url", image_url: { url: imageDataUrl } });
    if (modInputs.length) {
      const modRes = await fetch("https://api.openai.com/v1/moderations", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "omni-moderation-latest",
          input: modInputs,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (modRes.ok) {
        const modData = await modRes.json().catch(() => null);
        const result = modData?.results?.[0];
        if (result?.flagged) {
          return { flagged: true, reason: "不適切な表現または画像（性的表現・攻撃的内容等）が検出されました。" };
        }
      }
    }

    // 2. 日本語ニュアンスの誹謗中傷・嫌がらせ判定（gpt-4.1-mini）
    if (s.length >= 2) {
      const llmRes = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-4.1-mini",
          instructions:
            "あなたは「ご縁ひろばAIレフリー」です。投稿文が、誹謗中傷・人格否定・侮辱・脅迫・差別・性的表現・わいせつ表現・出会い系勧誘に該当するかを判定し、JSON {\"flagged\":true|false,\"reason\":\"\"} のみを返してください。通常の挨拶・お店や観光の感想・日常の話題・感謝の言葉は必ず flagged:false にしてください。",
          input: s,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (llmRes.ok) {
        const llmData = await llmRes.json().catch(() => null);
        const outText = String(llmData?.output_text || "");
        const m = outText.match(/\{[\s\S]*\}/);
        if (m) {
          const parsed = JSON.parse(m[0]);
          if (parsed?.flagged === true) {
            return {
              flagged: true,
              reason: String(parsed.reason || "誹謗中傷または不適切な表現が検出されました。").slice(0, 120),
            };
          }
        }
      }
    }
  } catch (_) {
    // API一時障害時は投稿体験を止めない
  }

  return { flagged: false, reason: "" };
}

async function applyRefereeViolation(store, memberStats, reason) {
  const nextWarnings = memberStats.warnings + 1;
  let card = "yellow";
  let nextRed = memberStats.redCount;
  let banned = memberStats.banned;
  let bannedAt = memberStats.bannedAt;

  if (nextWarnings >= 2) {
    card = "red";
    nextRed += 1;
    if (nextRed >= 2) {
      banned = true;
      bannedAt = new Date().toISOString();
    }
  }

  const updated = {
    ...memberStats,
    warnings: nextWarnings,
    redCount: nextRed,
    banned,
    bannedAt,
    updatedAt: new Date().toISOString(),
  };
  await saveMemberStats(store, updated);

  return { card, reason, stats: updated };
}

export default async function handler(request, context) {
  const url = new URL(request.url);
  const store = getHirobaStore(context);

  if (request.method === "GET") {
    const action = url.searchParams.get("action") || "";

    if (action === "image") {
      const id = String(url.searchParams.get("id") || "").trim();
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) {
        return new Response("Not found", { status: 404 });
      }
      const entry = await store.getWithMetadata(`images/${id}`, { type: "arrayBuffer" }).catch(() => null);
      if (!entry || !entry.data) return new Response("Not found", { status: 404 });
      return new Response(entry.data, {
        status: 200,
        headers: {
          "Content-Type": entry.metadata?.mime || "image/jpeg",
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      });
    }

    const member = await resolveMemberAuth(request);
    if (member) {
      const myStats = await getMemberStats(store, member.uid);
      if (myStats.banned) {
        return json({
          ok: false,
          banned: true,
          myStats,
          error: "ご縁ひろばのルール違反（レッドカード2回目）により退会処理となりました。",
        }, 403);
      }
      if (action === "my-stats") {
        return json({ ok: true, myStats });
      }
    } else if (action === "my-stats") {
      return json({ ok: false, error: "ログインが必要です。" }, 401);
    }

    const posts = (await store.get(POSTS_KEY, { type: "json" }).catch(() => null)) || [];
    const uid = member?.uid || "";
    const myStats = uid ? await getMemberStats(store, uid) : null;

    // 各投稿者の最新メダル情報を付与
    const authorMedalCache = new Map();
    const enriched = [];
    for (const p of posts) {
      if (!p) continue;
      let authorMedal = p.authorMedal || { tier: "none", label: "未獲得", emoji: "" };
      if (p.authorUid) {
        if (!authorMedalCache.has(p.authorUid)) {
          const st = await getMemberStats(store, p.authorUid);
          authorMedalCache.set(p.authorUid, st.medal);
        }
        authorMedal = authorMedalCache.get(p.authorUid);
      }
      const stampCounts = {
        arigato: Array.isArray(p.stamps?.arigato) ? p.stamps.arigato.length : 0,
        kansha: Array.isArray(p.stamps?.kansha) ? p.stamps.kansha.length : 0,
        okagesama: Array.isArray(p.stamps?.okagesama) ? p.stamps.okagesama.length : 0,
      };
      const myStamps = {
        arigato: uid ? (p.stamps?.arigato || []).includes(uid) : false,
        kansha: uid ? (p.stamps?.kansha || []).includes(uid) : false,
        okagesama: uid ? (p.stamps?.okagesama || []).includes(uid) : false,
      };
      enriched.push({
        id: p.id,
        authorUid: p.authorUid,
        authorName: p.authorName,
        authorMedal,
        text: p.text,
        imageUrl: p.hasImage ? `/api/hiroba?action=image&id=${encodeURIComponent(p.id)}` : "",
        referee: p.referee || null,
        stampCounts,
        myStamps,
        replies: Array.isArray(p.replies) ? p.replies : [],
        createdAt: p.createdAt,
      });
    }

    return json({ ok: true, posts: enriched, myStats });
  }

  if (request.method === "POST") {
    const member = await resolveMemberAuth(request);
    if (!member) {
      return json({ ok: false, error: "ご利用にはログインが必要です。" }, 401);
    }

    const myStats = await getMemberStats(store, member.uid);
    if (myStats.banned) {
      return json({
        ok: false,
        banned: true,
        myStats,
        error: "ご縁ひろばのルール違反（レッドカード2回目）により退会処理となりました。",
      }, 403);
    }

    let body;
    try {
      body = await request.json();
    } catch (_) {
      return json({ ok: false, error: "Invalid JSON" }, 400);
    }

    const action = String(body?.action || "create_post");

    if (action === "create_post") {
      const text = String(body?.text || "").trim().slice(0, 500);
      const authorName = String(body?.authorName || member.name || "ご縁会員").trim().slice(0, 40) || "ご縁会員";
      const parsedImg = body?.imageDataUrl ? parseDataUrl(body.imageDataUrl) : null;
      if (body?.imageDataUrl && !parsedImg) {
        return json({ ok: false, error: "画像は2.5MB以下のJPEG/PNG/WebPを選択してください。" }, 400);
      }
      if (!text && !parsedImg) {
        return json({ ok: false, error: "メッセージまたは画像を入力してください。" }, 400);
      }
      if (!body?.agreed) {
        return json({ ok: false, error: "ご縁ひろばのルールへの同意が必要です。" }, 400);
      }

      const refCheck = await checkAiReferee(text, body?.imageDataUrl || "");
      let refereeInfo = null;
      let latestStats = myStats;
      if (refCheck.flagged) {
        const res = await applyRefereeViolation(store, myStats, refCheck.reason);
        refereeInfo = {
          card: res.card,
          reason: res.reason,
          warnings: res.stats.warnings,
          redCount: res.stats.redCount,
          banned: res.stats.banned,
        };
        latestStats = res.stats;
      }

      const postId = "post_" + Date.now() + "_" + crypto.randomBytes(4).toString("hex");
      if (parsedImg && !refCheck.flagged) {
        await store.set(`images/${postId}`, parsedImg.buf, {
          metadata: { mime: parsedImg.mime },
        });
      }

      const posts = (await store.get(POSTS_KEY, { type: "json" }).catch(() => null)) || [];
      posts.unshift({
        id: postId,
        authorUid: member.uid,
        authorName,
        text: refCheck.flagged ? "（※ご縁ひろばAIレフリーによりルール違反判定された投稿です）" : text,
        hasImage: Boolean(parsedImg && !refCheck.flagged),
        referee: refereeInfo,
        stamps: { arigato: [], kansha: [], okagesama: [] },
        replies: [],
        createdAt: new Date().toISOString(),
      });
      await store.setJSON(POSTS_KEY, posts.slice(0, MAX_POSTS));

      return json({
        ok: true,
        referee: refereeInfo,
        myStats: latestStats,
        banned: latestStats.banned,
      });
    }

    if (action === "add_reply") {
      const postId = String(body?.postId || "").trim();
      const text = String(body?.text || "").trim().slice(0, 300);
      const authorName = String(body?.authorName || member.name || "ご縁会員").trim().slice(0, 40) || "ご縁会員";
      if (!postId || !text) {
        return json({ ok: false, error: "メッセージを入力してください。" }, 400);
      }

      const refCheck = await checkAiReferee(text, "");
      let refereeInfo = null;
      let latestStats = myStats;
      if (refCheck.flagged) {
        const res = await applyRefereeViolation(store, myStats, refCheck.reason);
        refereeInfo = {
          card: res.card,
          reason: res.reason,
          warnings: res.stats.warnings,
          redCount: res.stats.redCount,
          banned: res.stats.banned,
        };
        latestStats = res.stats;
      }

      const posts = (await store.get(POSTS_KEY, { type: "json" }).catch(() => null)) || [];
      const post = posts.find((p) => p && p.id === postId);
      if (!post) return json({ ok: false, error: "対象の投稿が見つかりません。" }, 404);

      post.replies = Array.isArray(post.replies) ? post.replies : [];
      post.replies.push({
        id: "rep_" + crypto.randomBytes(4).toString("hex"),
        authorUid: member.uid,
        authorName,
        text: refCheck.flagged ? "（※ご縁ひろばAIレフリーによりルール違反判定されたメッセージです）" : text,
        referee: refereeInfo,
        createdAt: new Date().toISOString(),
      });
      await store.setJSON(POSTS_KEY, posts);

      return json({
        ok: true,
        referee: refereeInfo,
        myStats: latestStats,
        banned: latestStats.banned,
      });
    }

    if (action === "send_stamp") {
      const postId = String(body?.postId || "").trim();
      const stampType = String(body?.stampType || "").trim();
      if (!postId || !STAMP_KEYS.includes(stampType)) {
        return json({ ok: false, error: "スタンプの種類が不正です。" }, 400);
      }

      const posts = (await store.get(POSTS_KEY, { type: "json" }).catch(() => null)) || [];
      const post = posts.find((p) => p && p.id === postId);
      if (!post) return json({ ok: false, error: "対象の投稿が見つかりません。" }, 404);

      post.stamps = post.stamps || { arigato: [], kansha: [], okagesama: [] };
      for (const k of STAMP_KEYS) {
        post.stamps[k] = Array.isArray(post.stamps[k]) ? post.stamps[k] : [];
      }

      const alreadyStampedType = STAMP_KEYS.find((k) => post.stamps[k].includes(member.uid));
      if (alreadyStampedType) {
        return json({ ok: false, error: "1つの投稿につき、3種類のうちどれか1個に1回のみスタンプを送れます。" }, 409);
      }

      let added = false;
      post.stamps[stampType].push(member.uid);
      added = true;

      if (added) {
        await store.setJSON(POSTS_KEY, posts);
        if (post.authorUid) {
          const authorStats = await getMemberStats(store, post.authorUid);
          authorStats.receivedStamps[stampType] = (authorStats.receivedStamps[stampType] || 0) + 1;
          authorStats.receivedStamps.total =
            authorStats.receivedStamps.arigato +
            authorStats.receivedStamps.kansha +
            authorStats.receivedStamps.okagesama;
          authorStats.medal = computeMedal(authorStats.receivedStamps.total);
          authorStats.updatedAt = new Date().toISOString();
          await saveMemberStats(store, authorStats);
        }
      }

      return json({
        ok: true,
        added,
        stampCounts: {
          arigato: post.stamps.arigato.length,
          kansha: post.stamps.kansha.length,
          okagesama: post.stamps.okagesama.length,
        },
      });
    }

    return json({ ok: false, error: "Unknown action" }, 400);
  }

  return json({ ok: false, error: "Method not allowed" }, 405);
}
