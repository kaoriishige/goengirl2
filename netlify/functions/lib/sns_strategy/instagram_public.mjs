/**
 * 運営側 Instagram Graph API (business_discovery) を用いた公開アカウント情報取得ヘルパー
 * - 取得対象は公開プロフィール・公開投稿の反応数（like_count / comments_count）のみ
 * - 非公開インサイト（リーチ・保存数・インプレッション等）は一切取得できないことを前提とする
 */

export function extractInstagramHandle(rawUrlOrHandle = "") {
  const s = String(rawUrlOrHandle || "").trim();
  if (!s) return "";
  if (/^@?[a-zA-Z0-9._]{2,40}$/.test(s)) {
    return s.replace(/^@/, "");
  }
  try {
    const u = new URL(s.startsWith("http") ? s : `https://${s}`);
    if (!u.hostname.toLowerCase().includes("instagram.com")) return "";
    const seg = u.pathname.split("/").filter(Boolean)[0] || "";
    const clean = seg.replace(/^@/, "");
    if (!clean || ["p", "reel", "reels", "stories", "explore", "share"].includes(clean.toLowerCase())) {
      return "";
    }
    return clean.replace(/[^a-zA-Z0-9._]/g, "");
  } catch (_) {
    return "";
  }
}

export async function fetchPublicInstagramProfile(rawUsername, { env = process.env, fetchImpl = fetch, limit = 25 } = {}) {
  const username = extractInstagramHandle(rawUsername);
  const igUserId = String(env.INSTAGRAM_IG_USER_ID || env.IG_USER_ID || "").trim();
  const accessToken = String(env.INSTAGRAM_ACCESS_TOKEN || env.IG_ACCESS_TOKEN || "").trim();
  const fetchedAt = new Date().toISOString();

  if (!username) {
    return {
      ok: false,
      status: "unavailable",
      reason: "Instagramアカウントのユーザー名が未登録またはURLから特定できません。",
      fetched_at: fetchedAt,
      method: "instagram_business_discovery"
    };
  }
  if (!igUserId || !accessToken) {
    return {
      ok: false,
      status: "unavailable",
      username,
      reason: "運営側の Instagram Graph API 環境変数（INSTAGRAM_IG_USER_ID / INSTAGRAM_ACCESS_TOKEN）が未設定のため公開API取得不可（公開Web検索で代替）。",
      fetched_at: fetchedAt,
      method: "instagram_business_discovery"
    };
  }

  const version = String(env.INSTAGRAM_GRAPH_VERSION || "v21.0").trim();
  const safeLimit = Math.min(25, Math.max(1, Number(limit) || 25));
  const fields = `business_discovery.username(${username}){id,name,username,biography,website,followers_count,follows_count,media_count,media.limit(${safeLimit}){id,caption,media_type,timestamp,permalink,like_count,comments_count}}`;
  const endpoint = `https://graph.facebook.com/${version}/${encodeURIComponent(igUserId)}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(accessToken)}`;

  try {
    const res = await fetchImpl(endpoint, { signal: AbortSignal.timeout(8500) });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.business_discovery) {
      return {
        ok: false,
        status: "unavailable",
        username,
        reason: data?.error?.message || `Instagram Graph API HTTP ${res.status}（個人アカウントまたは非公開の場合は取得不可）`,
        fetched_at: fetchedAt,
        method: "instagram_business_discovery"
      };
    }

    const bd = data.business_discovery;
    const rawMedia = Array.isArray(bd.media?.data) ? bd.media.data : [];
    const posts = rawMedia.map((m) => ({
      id: String(m.id || ""),
      permalink: String(m.permalink || ""),
      media_type: String(m.media_type || ""),
      timestamp: String(m.timestamp || ""),
      caption: String(m.caption || "").replace(/\s+/g, " ").trim().slice(0, 320),
      like_count: typeof m.like_count === "number" ? m.like_count : null,
      comments_count: typeof m.comments_count === "number" ? m.comments_count : null
    }));

    // 投稿頻度（直近投稿の日付差から週平均投稿本数を実測計算）
    let postsPerWeek = null;
    if (posts.length >= 2) {
      const times = posts
        .map((p) => Date.parse(p.timestamp))
        .filter((t) => Number.isFinite(t))
        .sort((a, b) => b - a);
      if (times.length >= 2) {
        const spanDays = Math.max(1, (times[0] - times[times.length - 1]) / (1000 * 60 * 60 * 24));
        postsPerWeek = Math.round(((times.length - 1) / (spanDays / 7)) * 100) / 100;
      }
    }

    const likesList = posts.map((p) => p.like_count).filter((v) => typeof v === "number");
    const commentsList = posts.map((p) => p.comments_count).filter((v) => typeof v === "number");
    const avgLikes = likesList.length > 0
      ? Math.round((likesList.reduce((a, b) => a + b, 0) / likesList.length) * 10) / 10
      : null;
    const avgComments = commentsList.length > 0
      ? Math.round((commentsList.reduce((a, b) => a + b, 0) / commentsList.length) * 10) / 10
      : null;

    return {
      ok: true,
      status: "available",
      fetched_at: fetchedAt,
      method: "instagram_business_discovery",
      url: `https://www.instagram.com/${bd.username || username}/`,
      profile: {
        username: bd.username || username,
        name: bd.name || "",
        biography: String(bd.biography || "").trim(),
        website: String(bd.website || "").trim(),
        followers_count: typeof bd.followers_count === "number" ? bd.followers_count : null,
        follows_count: typeof bd.follows_count === "number" ? bd.follows_count : null,
        media_count: typeof bd.media_count === "number" ? bd.media_count : null
      },
      metrics_summary: {
        analyzed_posts_count: posts.length,
        posts_per_week: postsPerWeek,
        avg_likes: avgLikes,
        avg_comments: avgComments
      },
      posts
    };
  } catch (err) {
    return {
      ok: false,
      status: "unavailable",
      username,
      reason: String(err?.message || "Instagram Graph API timeout"),
      fetched_at: fetchedAt,
      method: "instagram_business_discovery"
    };
  }
}
