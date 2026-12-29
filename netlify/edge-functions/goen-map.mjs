function endpoint() {
  const raw = Netlify.env.get("GOEN_MAP_API_URL");
  if (!raw) return null;
  const u = new URL(raw);
  if (
    u.protocol !== "https:" ||
    !u.hostname.endsWith(".run.app") ||
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    u.pathname !== "/"
  )
    throw Error("Invalid map API endpoint");
  return u.origin;
}
const escape = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export default async function (request, context) {
  const u = new URL(request.url);
  try {
    const base = endpoint();
    if (u.pathname.startsWith("/api/goen-map/")) {
      // テストサイト（GOEN_MAP_API_URL未設定）でも、公開店舗一覧・店舗詳細・動画・設定の読み取りGETのみ本番公開APIから安全に参照する
      const isPublicReadGet =
        request.method === "GET" &&
        (u.pathname === "/api/goen-map/stores" ||
          u.pathname === "/api/goen-map/config" ||
          /^\/api\/goen-map\/stores\/[A-Za-z0-9_-]{1,160}(\/videos)?$/.test(u.pathname));
      const targetBase =
        base ||
        (isPublicReadGet && u.hostname !== "goengirl.com" && u.hostname !== "www.goengirl.com"
          ? "https://goengirl.com"
          : null);
      if (!targetBase)
        return Response.json(
          { error: "ご縁でGO!!APIは準備中です。" },
          { status: 503 },
        );
      if (!["GET", "POST", "PUT", "DELETE"].includes(request.method))
        return new Response(null, { status: 405 });
      if (!["GET", "HEAD"].includes(request.method)) {
        if (request.headers.get("origin") !== u.origin)
          return new Response("Forbidden", { status: 403 });
        if (Number(request.headers.get("content-length")) > 1400000)
          return new Response("Too large", { status: 413 });
      }
      const photoPath = /^\/api\/goen-map\/admin\/stores\/[A-Za-z0-9_-]+\/production-requests\/REQ_[A-Za-z0-9-]+\/photo\/[1-6]$/.test(u.pathname);
      const headers = new Headers({ "Content-Type": photoPath && request.method === "PUT" ? "image/jpeg" : "application/json" }),
        auth = request.headers.get("authorization");
      if (auth && base) headers.set("Authorization", auth);
      const response = await fetch(targetBase + u.pathname + u.search, {
        method: request.method,
        headers,
        ...(request.method !== "GET"
          ? { body: request.body, duplex: "half" }
          : {}),
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      });
      return new Response(response.body, {
        status: response.status,
        headers: {
          "Content-Type": photoPath && request.method === "GET" && response.ok && response.headers.get("content-type") === "image/jpeg" ? "image/jpeg" : "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (!base || !u.searchParams.get("id")) return context.next();
    const id = u.searchParams.get("id");
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(id)) return context.next();
    const [html, storeResponse] = await Promise.all([
      context.next(),
      fetch(base + "/api/goen-map/stores/" + encodeURIComponent(id), {
        signal: AbortSignal.timeout(8000),
        redirect: "error",
      }),
    ]);
    if (!storeResponse.ok) return html;
    const s = await storeResponse.json();
    let text = await html.text();
    text = text
      .replace(
        /<title>.*?<\/title>/,
        "<title>" + escape(s.name) + "｜ご縁でGO!!</title>",
      )
      .replace(
        /<meta property="og:title"[^>]*>/,
        '<meta property="og:title" content="' +
          escape(s.name) +
          '｜ご縁でGO!!">',
      )
      .replace(
        /<meta property="og:description"[^>]*>/,
        '<meta property="og:description" content="' +
          escape(s.description.slice(0, 160)) +
          '">',
      )
      .replace(
        /<meta property="og:image"[^>]*>/,
        '<meta property="og:image" content="' +
          escape(
            s.mainImageUrl || "https://goengirl.com/assets/goen-girl-logo.png",
          ) +
          '">',
      );
    const headers = new Headers(html.headers);
    headers.delete("content-length");
    headers.set("Cache-Control", "no-store");
    return new Response(text, { status: html.status, headers });
  } catch {
    return Response.json(
      { error: "ご縁でGO!!に接続できません。時間をおいてお試しください。" },
      { status: 503 },
    );
  }
}
