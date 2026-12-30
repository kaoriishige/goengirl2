import crypto from "node:crypto";
import { getStore, getDeployStore } from "@netlify/blobs";
import { verifyLineSessionToken } from "../../member_service/domain.mjs";
import { verifyMember } from "../../map_service/auth.mjs";

const POSTS_KEY = "hiroba/posts.json";
const REPORTS_KEY = "hiroba/reports.json";
const RANKING_INDEX_KEY = "hiroba/rankings_index.json";
const MAX_POSTS = 150;
const MAX_IMAGE_BYTES = 2.5 * 1024 * 1024;
const STAMP_KEYS = ["arigato", "kansha", "okagesama"];

/**
 * ご縁ひろば 感謝ボタン配点設定（テスト段階・未決定のため後から変更可能な構造）
 * - scoringFinalized: false の間は、3種の獲得数個別表示＋合計ベースの仮集計を行う
 * - ゲームポイント・購入ポイントとは完全に別集計。有料会員への優遇は一切なし。
 */
export const HIROBA_SCORE_CONFIG = {
  scoringFinalized: false,
  weights: {
    arigato: 1,
    kansha: 1,
    okagesama: 1,
  },
};

function jstMonthKey(now = Date.now()) {
  return new Date(now + 9 * 3600000).toISOString().slice(0, 7); // YYYY-MM
}

function jstYearKey(now = Date.now()) {
  return new Date(now + 9 * 3600000).toISOString().slice(0, 4); // YYYY
}

function computeRankingScore(counts = {}) {
  const a = Number(counts.arigato) || 0;
  const k = Number(counts.kansha) || 0;
  const o = Number(counts.okagesama) || 0;
  const totalCount = a + k + o;
  const weightedScore =
    a * HIROBA_SCORE_CONFIG.weights.arigato +
    k * HIROBA_SCORE_CONFIG.weights.kansha +
    o * HIROBA_SCORE_CONFIG.weights.okagesama;
  return { arigato: a, kansha: k, okagesama: o, totalCount, score: weightedScore };
}

async function updatePeriodRanking(store, periodType, periodKey, { authorUid, authorName, stampType, delta, now }) {
  if (!authorUid || !delta) return;
  const docKey = `hiroba/rankings/${periodType}/${periodKey}.json`;
  const doc = (await store.get(docKey, { type: "json" }).catch(() => null)) || {
    periodType,
    periodKey,
    members: {},
    awards: [], // 将来の月間・年間上位者特典付与用の拡張枠
    updatedAt: new Date(now).toISOString(),
  };
  const rec = doc.members[authorUid] || {
    uid: authorUid,
    displayName: authorName || "ご縁会員",
    arigato: 0,
    kansha: 0,
    okagesama: 0,
  };
  if (authorName) rec.displayName = authorName;
  rec[stampType] = Math.max(0, (Number(rec[stampType]) || 0) + delta);
  rec.updatedAt = new Date(now).toISOString();
  doc.members[authorUid] = rec;
  doc.updatedAt = new Date(now).toISOString();
  await store.setJSON(docKey, doc);

  const idx = (await store.get(RANKING_INDEX_KEY, { type: "json" }).catch(() => null)) || { monthly: [], yearly: [] };
  const list = Array.isArray(idx[periodType]) ? idx[periodType] : [];
  if (!list.includes(periodKey)) {
    list.push(periodKey);
    list.sort().reverse();
    idx[periodType] = list.slice(0, 60);
    await store.setJSON(RANKING_INDEX_KEY, idx);
  }
}

async function readPeriodRanking(store, periodType, periodKey, viewerUid = "") {
  const docKey = `hiroba/rankings/${periodType}/${periodKey}.json`;
  const doc = (await store.get(docKey, { type: "json" }).catch(() => null)) || {
    periodType,
    periodKey,
    members: {},
    awards: [],
  };
  const rows = Object.values(doc.members || {})
    .map((m) => {
      const calc = computeRankingScore(m);
      return {
        uid: m.uid,
        displayName: m.displayName || "ご縁会員",
        arigato: calc.arigato,
        kansha: calc.kansha,
        okagesama: calc.okagesama,
        totalCount: calc.totalCount,
        score: calc.score,
      };
    })
    .filter((r) => r.totalCount > 0)
    .sort((a, b) => b.score - a.score || b.totalCount - a.totalCount || a.displayName.localeCompare(b.displayName, "ja"));

  const ranked = rows.map((r, i) => ({ ...r, rank: i + 1 }));
  const myEntry = viewerUid ? ranked.find((r) => r.uid === viewerUid) || null : null;
  const idx = (await store.get(RANKING_INDEX_KEY, { type: "json" }).catch(() => null)) || { monthly: [], yearly: [] };
  const availablePeriods = [...new Set([periodKey, ...(Array.isArray(idx[periodType]) ? idx[periodType] : [])])].sort().reverse();

  return {
    periodType,
    periodKey,
    scoringConfig: HIROBA_SCORE_CONFIG,
    entries: ranked.slice(0, 50),
    totalParticipants: ranked.length,
    myRank: myEntry,
    availablePeriods,
    awards: Array.isArray(doc.awards) ? doc.awards : [],
  };
}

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

export function createHirobaHandler({
  getStoreFn = getHirobaStore,
  resolveAuthFn = resolveMemberAuth,
  nowFn = () => Date.now(),
  aiRefereeFn = checkAiReferee,
} = {}) {
 return async function handler(request, context) {
  const url = new URL(request.url);
  const store = getStoreFn(context);
  const now = nowFn();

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

    const member = await resolveAuthFn(request);
    if (action === "rankings") {
      const periodType = url.searchParams.get("period") === "yearly" ? "yearly" : "monthly";
      const defaultKey = periodType === "yearly" ? jstYearKey(now) : jstMonthKey(now);
      const rawKey = String(url.searchParams.get("key") || "").trim();
      const validKey =
        periodType === "yearly"
          ? /^\d{4}$/.test(rawKey) ? rawKey : defaultKey
          : /^\d{4}-\d{2}$/.test(rawKey) ? rawKey : defaultKey;
      const ranking = await readPeriodRanking(store, periodType, validKey, member?.uid || "");
      return json({ ok: true, ranking });
    }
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
    const member = await resolveAuthFn(request);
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

      const refCheck = await aiRefereeFn(text, body?.imageDataUrl || "");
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

      const refCheck = await aiRefereeFn(text, "");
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

      // 不正な連続連打を検知（1秒以内の連続操作を制限）
      const lastStampMs = myStats.lastStampAt ? Date.parse(myStats.lastStampAt) : 0;
      if (lastStampMs && now - lastStampMs < 800) {
        return json({ ok: false, error: "操作が早すぎます。少し待ってからもう一度お試しください。", code: "rate_limited" }, 429);
      }

      const posts = (await store.get(POSTS_KEY, { type: "json" }).catch(() => null)) || [];
      const post = posts.find((p) => p && p.id === postId);
      if (!post) return json({ ok: false, error: "対象の投稿が見つかりません。" }, 404);

      // 不正対策：自分の投稿への自己投票を禁止
      if (post.authorUid && post.authorUid === member.uid) {
        return json({ ok: false, error: "ご自身の投稿には感謝ボタンを押せません。", code: "self_stamp_forbidden" }, 403);
      }

      post.stamps = post.stamps || { arigato: [], kansha: [], okagesama: [] };
      for (const k of STAMP_KEYS) {
        post.stamps[k] = Array.isArray(post.stamps[k]) ? post.stamps[k] : [];
      }
      post.stampMeta = post.stampMeta && typeof post.stampMeta === "object" ? post.stampMeta : {};

      const prevType = STAMP_KEYS.find((k) => post.stamps[k].includes(member.uid)) || null;
      const monthKey = jstMonthKey(now);
      const yearKey = jstYearKey(now);
      let toggledOff = false;
      const adjustments = []; // [{ type, delta, mKey, yKey }]

      if (prevType === stampType) {
        // 同じボタンをもう一度押した場合は「取り消し」＋集計減算
        post.stamps[stampType] = post.stamps[stampType].filter((u) => u !== member.uid);
        const meta = post.stampMeta[member.uid] || { monthKey, yearKey };
        delete post.stampMeta[member.uid];
        adjustments.push({ type: stampType, delta: -1, mKey: meta.monthKey || monthKey, yKey: meta.yearKey || yearKey });
        toggledOff = true;
      } else {
        if (prevType) {
          post.stamps[prevType] = post.stamps[prevType].filter((u) => u !== member.uid);
          const meta = post.stampMeta[member.uid] || { monthKey, yearKey };
          adjustments.push({ type: prevType, delta: -1, mKey: meta.monthKey || monthKey, yKey: meta.yearKey || yearKey });
        }
        post.stamps[stampType].push(member.uid);
        post.stampMeta[member.uid] = { type: stampType, monthKey, yearKey, at: new Date(now).toISOString() };
        adjustments.push({ type: stampType, delta: 1, mKey: monthKey, yKey: yearKey });
      }

      await store.setJSON(POSTS_KEY, posts);

      // 押下者の最終操作時刻を記録
      myStats.lastStampAt = new Date(now).toISOString();
      await saveMemberStats(store, myStats);

      // 投稿者の累計・月間・年間ランキングを正確に増減
      if (post.authorUid) {
        const authorStats = await getMemberStats(store, post.authorUid);
        for (const adj of adjustments) {
          authorStats.receivedStamps[adj.type] = Math.max(0, (authorStats.receivedStamps[adj.type] || 0) + adj.delta);
          await updatePeriodRanking(store, "monthly", adj.mKey, {
            authorUid: post.authorUid,
            authorName: post.authorName,
            stampType: adj.type,
            delta: adj.delta,
            now,
          });
          await updatePeriodRanking(store, "yearly", adj.yKey, {
            authorUid: post.authorUid,
            authorName: post.authorName,
            stampType: adj.type,
            delta: adj.delta,
            now,
          });
        }
        authorStats.receivedStamps.total =
          authorStats.receivedStamps.arigato +
          authorStats.receivedStamps.kansha +
          authorStats.receivedStamps.okagesama;
        authorStats.medal = computeMedal(authorStats.receivedStamps.total);
        authorStats.updatedAt = new Date(now).toISOString();
        await saveMemberStats(store, authorStats);
      }

      return json({
        ok: true,
        added: !toggledOff,
        removed: toggledOff,
        activeStamp: toggledOff ? null : stampType,
        stampCounts: {
          arigato: post.stamps.arigato.length,
          kansha: post.stamps.kansha.length,
          okagesama: post.stamps.okagesama.length,
        },
      });
    }

    if (action === "report_post") {
      const postId = String(body?.postId || "").trim();
      const reason = String(body?.reason || "不適切な内容の通報").trim().slice(0, 120);
      if (!postId) return json({ ok: false, error: "対象の投稿IDが必要です。" }, 400);
      const reports = (await store.get(REPORTS_KEY, { type: "json" }).catch(() => null)) || [];
      if (reports.some((r) => r.postId === postId && r.reporterUid === member.uid)) {
        return json({ ok: false, error: "この投稿はすでに通報済みです。" }, 409);
      }
      reports.unshift({
        id: "rep_" + crypto.randomBytes(4).toString("hex"),
        postId,
        reporterUid: member.uid,
        reason,
        createdAt: new Date(now).toISOString(),
      });
      await store.setJSON(REPORTS_KEY, reports.slice(0, 500));
      return json({ ok: true, reported: true });
    }

    return json({ ok: false, error: "Unknown action" }, 400);
  }

  return json({ ok: false, error: "Method not allowed" }, 405);
 };
}

export default createHirobaHandler();
