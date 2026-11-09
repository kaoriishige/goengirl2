const profiles = { walking: "foot-walking", driving: "driving-car" };
function point(value) {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite) &&
    value[0] >= 122 && value[0] <= 154 && value[1] >= 20 && value[1] <= 46;
}
function reply(body, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
export default async function handler(request) {
  if (request.method !== "POST") return reply({ error: "POSTのみ利用できます。" }, 405);
  let input;
  try {
    const body = await request.text();
    if (body.length > 1024) return reply({ error: "経路の指定が長すぎます。" }, 413);
    input = JSON.parse(body);
  } catch {
    return reply({ error: "経路の指定を確認してください。" }, 400);
  }
  const { mode, origin, destination } = input || {};
  if (!Object.hasOwn(profiles, mode) || !point(origin) || !point(destination))
    return reply({ error: "出発地と目的地を確認してください。" }, 400);
  const key = process.env.OPENROUTESERVICE_API_KEY;
  if (!key) return reply({ error: "地図内ナビは接続準備中です。" }, 503);
  try {
    const response = await fetch("https://api.openrouteservice.org/v2/directions/" + profiles[mode] + "/geojson", {
      method: "POST",
      headers: { Authorization: key, "Content-Type": "application/json" },
      body: JSON.stringify({ coordinates: [origin, destination], instructions: false }),
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) {
      const feature = (await response.json()).features?.[0];
      const coordinates = feature?.geometry?.coordinates;
      const summary = feature?.properties?.summary;
      if (feature?.geometry?.type === "LineString" && coordinates?.length >= 2 &&
          coordinates.every(point) && Number.isFinite(summary?.distance) && Number.isFinite(summary?.duration))
        return reply({ geometry: feature.geometry, distance: summary.distance, duration: summary.duration });
    }
  } catch {
    return reply({ error: "経路検索に接続できませんでした。" }, 502);
  }
  return reply({ error: "経路を取得できませんでした。" }, 502);
}
