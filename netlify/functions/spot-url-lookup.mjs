function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

function cleanHttpUrl(raw) {
  const s = String(raw || "").trim().replace(/[),.;]+$/, "");
  if (!/^https?:\/\//i.test(s)) return "";
  try {
    const u = new URL(s);
    if (!["http:", "https:"].includes(u.protocol)) return "";
    if (/example\.com|abc123|1234567890|your_account|sample/i.test(u.href)) return "";
    u.searchParams.delete("utm_source");
    return u.href;
  } catch (_) {
    return "";
  }
}

function getHostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch (_) {
    return "";
  }
}

function isPortalOrSns(url) {
  const host = getHostname(url);
  if (/\.pdf($|\?)/i.test(url)) return true;
  return /(google\.|yahoo\.co\.jp|instagram\.com|x\.com|twitter\.com|tiktok\.com|youtube\.com|youtu\.be|facebook\.com|tabelog\.com|retty\.me|hotpepper\.|jalan\.net|travel\.rakuten|booking\.com|expedia\.|agoda\.|ikyu\.com|tripadvisor\.|mapion\.co\.jp|navitime\.|ekiten\.jp|wikipedia\.org|yelp\.|tochigibank\.co\.jp)/i.test(
    host
  );
}

function normalizeSnsProfile(url, kind) {
  const u = cleanHttpUrl(url);
  if (!u) return "";
  try {
    const parsed = new URL(u);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (kind === "instagram" && host === "instagram.com") {
      if (!parts[0] || /^(p|reel|reels|stories|explore|accounts|share|tags|developer|about|legal)$/i.test(parts[0])) return "";
      return `https://www.instagram.com/${parts[0]}/`;
    }
    if (kind === "x" && (host === "x.com" || host === "twitter.com")) {
      if (!parts[0] || /^(home|explore|search|hashtag|intent|share|i|settings|login|tos|privacy)$/i.test(parts[0])) return "";
      return `https://x.com/${parts[0]}`;
    }
    if (kind === "tiktok" && host === "tiktok.com") {
      if (!parts[0] || !parts[0].startsWith("@") || parts[1] === "video") return "";
      return `https://www.tiktok.com/${parts[0]}`;
    }
    if (kind === "youtube" && (host === "youtube.com" || host === "m.youtube.com")) {
      if (parts[0]?.startsWith("@") || parts[0] === "channel" || parts[0] === "c") {
        return `https://www.youtube.com/${parts.slice(0, 2).join("/")}`;
      }
      return "";
    }
  } catch (_) {}
  return "";
}

function extractSnsFromUrls(urls) {
  const found = { instagramUrl: "", xUrl: "", tiktokUrl: "", youtubeUrl: "" };
  for (const raw of urls) {
    const cleaned = cleanHttpUrl(raw);
    if (!cleaned) continue;
    if (!found.instagramUrl) found.instagramUrl = normalizeSnsProfile(cleaned, "instagram");
    if (!found.xUrl) found.xUrl = normalizeSnsProfile(cleaned, "x");
    if (!found.tiktokUrl) found.tiktokUrl = normalizeSnsProfile(cleaned, "tiktok");
    if (!found.youtubeUrl) found.youtubeUrl = normalizeSnsProfile(cleaned, "youtube");
  }
  return found;
}

function extractResponseData(data) {
  const parts = [];
  const citedUrls = [];
  if (typeof data?.output_text === "string" && data.output_text.trim()) {
    parts.push(data.output_text);
  }
  for (const item of data?.output || []) {
    if (item?.type === "message") {
      for (const c of item.content || []) {
        if (typeof c?.text === "string") parts.push(c.text);
        for (const ann of c?.annotations || []) {
          const u = cleanHttpUrl(ann?.url);
          if (u) citedUrls.push(u);
        }
      }
    } else if (item?.type === "web_search_call" && Array.isArray(item?.action?.sources)) {
      for (const src of item.action.sources) {
        const u = cleanHttpUrl(src?.url);
        if (u) citedUrls.push(u);
      }
    }
  }
  return { text: parts.join("\n"), citedUrls: [...new Set(citedUrls)] };
}

async function runOpenAiOfficialSearch(apiKey, name, address) {
  const query = `${name} 公式ホームページ`.trim();
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4.1-mini",
      instructions:
        "web_search ツールを使って公式ホームページを検索し、ポータルサイトではない公式ホームページのURLのみを {\"url\":\"\"} のJSONで返してください。",
      tools: [{ type: "web_search", search_context_size: "medium" }],
      tool_choice: "auto",
      input: query,
    }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { url: "", citedUrls: [] };
  const { text, citedUrls } = extractResponseData(data);
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  let parsedUrl = "";
  if (jsonMatch) {
    try {
      parsedUrl = cleanHttpUrl(JSON.parse(jsonMatch[0]).url);
    } catch (_) {}
  }
  return { url: parsedUrl, citedUrls };
}

function stripTags(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function searchYahooSnsCandidates(query, kind) {
  try {
    const res = await fetch("https://search.yahoo.co.jp/search?p=" + encodeURIComponent(query), {
      headers: {
        "User-Agent": BROWSER_UA,
        "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const candidates = [];
    const seen = new Set();
    const anchorRe = /<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = anchorRe.exec(html)) !== null) {
      const norm = normalizeSnsProfile(m[1].replace(/&amp;/g, "&"), kind);
      if (!norm || seen.has(norm)) continue;
      const title = stripTags(m[2]).slice(0, 140);
      if (!title || /yahoo/i.test(title)) continue;
      seen.add(norm);
      candidates.push({ url: norm, title });
      if (candidates.length >= 4) break;
    }
    return candidates;
  } catch (_) {
    return [];
  }
}

async function searchYahooWebCandidates(query) {
  try {
    const res = await fetch("https://search.yahoo.co.jp/search?p=" + encodeURIComponent(query), {
      headers: {
        "User-Agent": BROWSER_UA,
        "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const candidates = [];
    const seen = new Set();
    const anchorRe = /<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = anchorRe.exec(html)) !== null) {
      const u = cleanHttpUrl(m[1].replace(/&amp;/g, "&"));
      if (!u || isPortalOrSns(u)) continue;
      const host = getHostname(u);
      if (!host || seen.has(host)) continue;
      const title = stripTags(m[2]).slice(0, 140);
      if (!title || /yahoo/i.test(title)) continue;
      seen.add(host);
      candidates.push({ url: u, title });
      if (candidates.length >= 5) break;
    }
    return candidates;
  } catch (_) {
    return [];
  }
}

async function selectOfficialUrlsWithOpenAi(apiKey, name, address, candidatesByKind) {
  const hasAny = Object.values(candidatesByKind).some((arr) => arr.length > 0);
  if (!hasAny) {
    return { officialUrl: "", instagramUrl: "", xUrl: "", tiktokUrl: "", youtubeUrl: "" };
  }
  const prompt = [
    `対象店舗・施設: ${name}` + (address ? ` (${address})` : ""),
    "以下の検索結果候補リストの中から、対象店舗・施設『本人』が運営する公式ホームページおよび公式SNSアカウントのURLだけを選んでください。",
    "【厳格な除外ルール】",
    "- 公式ホームページ(officialUrl)には、予約サイト・ポータル・ニュース記事・第三者紹介ページ・銀行PDF等は絶対に選ばず、店舗・施設本人の公式サイトURLだけを選んでください。",
    "- 公式SNS(instagramUrl/xUrl/tiktokUrl/youtubeUrl)には、アカウントIDやタイトルが店舗名と無関係な一般客・インフルエンサーの個人アカウントは絶対に選ばず空文字 \"\" にしてください。",
    "- リストにないURLを新しく作ることは厳禁です。",
    JSON.stringify(candidatesByKind, null, 2),
    '以下のJSONのみ出力: {"officialUrl":"","instagramUrl":"","xUrl":"","tiktokUrl":"","youtubeUrl":""}',
  ].join("\n");

  try {
    const res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        input: prompt,
      }),
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { officialUrl: "", instagramUrl: "", xUrl: "", tiktokUrl: "", youtubeUrl: "" };
    const { text } = extractResponseData(data);
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return { officialUrl: "", instagramUrl: "", xUrl: "", tiktokUrl: "", youtubeUrl: "" };
    const parsed = JSON.parse(jsonMatch[0]);
    const allowOfficial = (val) => {
      const u = cleanHttpUrl(val);
      if (!u) return "";
      const host = getHostname(u);
      return candidatesByKind.official.some((c) => c.url === u || (host && getHostname(c.url) === host)) ? u : "";
    };
    const allowIfInCandidates = (val, kind, list) => {
      const norm = normalizeSnsProfile(val, kind);
      if (!norm) return "";
      return list.some((c) => c.url === norm) ? norm : "";
    };
    return {
      officialUrl: allowOfficial(parsed.officialUrl),
      instagramUrl: allowIfInCandidates(parsed.instagramUrl, "instagram", candidatesByKind.instagram),
      xUrl: allowIfInCandidates(parsed.xUrl, "x", candidatesByKind.x),
      tiktokUrl: allowIfInCandidates(parsed.tiktokUrl, "tiktok", candidatesByKind.tiktok),
      youtubeUrl: allowIfInCandidates(parsed.youtubeUrl, "youtube", candidatesByKind.youtube),
    };
  } catch (_) {
    return { officialUrl: "", instagramUrl: "", xUrl: "", tiktokUrl: "", youtubeUrl: "" };
  }
}

async function fetchHtmlIfAllowed(url) {
  if (!url) return { notFound: false, html: "" };
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
      },
      signal: AbortSignal.timeout(4500),
      redirect: "follow",
    });
    if (res.status === 404 || res.status === 410) return { notFound: true, html: "" };
    if (!res.ok) return { notFound: false, html: "" };
    const html = await res.text().catch(() => "");
    return { notFound: false, html };
  } catch (_) {
    return { notFound: false, html: "" };
  }
}

export default async function (request) {
  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed" }, 405);
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return json({ ok: false, error: "サーバーに OPENAI_API_KEY が未設定です。" }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ ok: false, error: "Invalid JSON" }, 400);
  }

  const name = String(body?.name || "").trim().slice(0, 120);
  const address = String(body?.address || "").trim().slice(0, 160);
  if (name.length < 2) {
    return json({ ok: false, error: "「施設・店舗名」を入力してからお試しください。" }, 400);
  }

  try {
    const [officialWebCands, officialRes, igCands, xCands, tiktokCands, ytCands] = await Promise.all([
      searchYahooWebCandidates(`${name} 公式`),
      runOpenAiOfficialSearch(apiKey, name, address),
      searchYahooSnsCandidates(`site:instagram.com ${name}`, "instagram"),
      searchYahooSnsCandidates(`site:x.com ${name}`, "x"),
      searchYahooSnsCandidates(`site:tiktok.com ${name}`, "tiktok"),
      searchYahooSnsCandidates(`site:youtube.com ${name}`, "youtube"),
    ]);

    const mergedOfficialMap = new Map();
    for (const c of officialWebCands) mergedOfficialMap.set(getHostname(c.url), c);
    for (const u of officialRes.citedUrls) {
      if (isPortalOrSns(u)) continue;
      const h = getHostname(u);
      if (h && !mergedOfficialMap.has(h)) mergedOfficialMap.set(h, { url: u, title: h });
    }
    if (officialRes.url && !isPortalOrSns(officialRes.url)) {
      const h = getHostname(officialRes.url);
      if (h && !mergedOfficialMap.has(h)) mergedOfficialMap.set(h, { url: officialRes.url, title: h });
    }

    const selected = await selectOfficialUrlsWithOpenAi(apiKey, name, address, {
      official: Array.from(mergedOfficialMap.values()),
      instagram: igCands,
      x: xCands,
      tiktok: tiktokCands,
      youtube: ytCands,
    });

    const safeMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((name + " " + address).trim())}`;

    const urls = {
      officialUrl: selected.officialUrl,
      googleMapsUrl: safeMapsUrl,
      instagramUrl: selected.instagramUrl,
      xUrl: selected.xUrl,
      tiktokUrl: selected.tiktokUrl,
      youtubeUrl: selected.youtubeUrl,
    };

    if (urls.officialUrl) {
      const site = await fetchHtmlIfAllowed(urls.officialUrl);
      if (site.notFound) {
        urls.officialUrl = "";
      } else if (site.html) {
        const htmlMatches = site.html.match(/https?:\/\/[^\s"'<>()]+/gi) || [];
        const sns = extractSnsFromUrls(htmlMatches);
        if (!urls.instagramUrl && sns.instagramUrl) urls.instagramUrl = sns.instagramUrl;
        if (!urls.xUrl && sns.xUrl) urls.xUrl = sns.xUrl;
        if (!urls.tiktokUrl && sns.tiktokUrl) urls.tiktokUrl = sns.tiktokUrl;
        if (!urls.youtubeUrl && sns.youtubeUrl) urls.youtubeUrl = sns.youtubeUrl;
      }
    }

    let instagramCollabAccount = "";
    if (urls.instagramUrl) {
      try {
        const igParts = new URL(urls.instagramUrl).pathname.split("/").filter(Boolean);
        if (igParts[0] && /^[A-Za-z0-9._]+$/.test(igParts[0])) {
          instagramCollabAccount = `@${igParts[0]}`;
        }
      } catch (_) {}
    }
    urls.instagramCollabAccount = instagramCollabAccount;

    return json({ ok: true, urls });
  } catch (err) {
    return json({ ok: false, error: err?.message || "URL調査がタイムアウトしました。" }, 504);
  }
}
