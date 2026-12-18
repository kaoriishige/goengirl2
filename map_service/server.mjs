import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createApi } from "./api.mjs";
import { MemoryRepository, FirestoreRepository } from "./repository.mjs";
import { fixture } from "./fixtures.mjs";
import { createPanelVerifier, savePanelReference, productionPhoto } from "./panel.mjs";
export function makeServer({ repo, handler, serveStatic = false } = {}) {
  const root = path.resolve(fileURLToPath(new URL("../", import.meta.url)));
  return http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, "http://localhost");
      if (!u.pathname.startsWith("/api/goen-map/")) {
        if (!serveStatic) {
          res.writeHead(404);
          res.end();
          return;
        }
        let name = decodeURIComponent(u.pathname);
        if (
          !["/goen-map/", "/assets/", "/js/"].some((p) => name.startsWith(p))
        ) {
          res.writeHead(404);
          res.end();
          return;
        }
        if (name.endsWith("/")) name += "index.html";
        const target = path.resolve(root, "." + name);
        if (
          !target.startsWith(root + path.sep) ||
          !fs.existsSync(target) ||
          !fs.statSync(target).isFile()
        ) {
          res.writeHead(404);
          res.end();
          return;
        }
        const type =
          {
            ".html": "text/html; charset=utf-8",
            ".js": "text/javascript",
            ".mjs": "text/javascript",
            ".css": "text/css",
            ".json": "application/json",
            ".png": "image/png",
            ".webp": "image/webp",
            ".mp4": "video/mp4",
          }[path.extname(target)] || "application/octet-stream";
        res.writeHead(200, {
          "Content-Type": type,
          "Permissions-Policy":
            "geolocation=(self), camera=(self), microphone=()",
        });
        fs.createReadStream(target).pipe(res);
        return;
      }
      let size = 0,
        chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 1400000) {
          res.writeHead(413);
          res.end();
          return;
        }
        chunks.push(chunk);
      }
      const response = await handler(
        new Request(u, {
          method: req.method,
          headers: req.headers,
          ...(!["GET", "HEAD"].includes(req.method)
            ? { body: Buffer.concat(chunks) }
            : {}),
        }),
      );
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      res.writeHead(500);
      res.end("Service unavailable");
    }
  });
}
const PREFECTURE_RE = /^(北海道|(?:東京|京都|大阪)府|.{2,3}県)/;
const KANJI_DIGITS = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function kanjiNumToAscii(str) {
  return String(str).replace(/([一二三四五六七八九]?十[一二三四五六七八九]?|[一二三四五六七八九])(?=丁目|番地?|号)/g, (m) => {
    if (m.includes("十")) {
      const [hi, lo] = m.split("十");
      return String((hi ? KANJI_DIGITS[hi] : 1) * 10 + (lo ? KANJI_DIGITS[lo] : 0));
    }
    return String(KANJI_DIGITS[m] || m);
  });
}
function normalizeAddress(value) {
  return kanjiNumToAscii(String(value || "").normalize("NFKC"))
    .replace(/^〒?\d{3}-?\d{4}/, "")
    .replace(/\s+/g, "")
    .replace(/丁目|番地?|号/g, "-")
    .replace(/[‐−ー－―]/g, "-")
    .replace(/-+/g, "-")
    .replace(/-+$/g, "");
}
function stripBuildingSuffix(address) {
  const s = String(address || "").normalize("NFKC").replace(/^〒?\d{3}-?\d{4}\s*/, "").trim();
  const m = s.match(/^(.+?\d+(?:[-‐−ー－―]\d+)*)(?:\s+.*|[^\d\-‐−ー－―丁目番地号].*)$/);
  return m ? m[1].trim() : s;
}
function hasSubLocality(normTitle) {
  const withoutPref = normTitle.replace(PREFECTURE_RE, "");
  return /[市区町村].+/.test(withoutPref);
}
export async function resolveReferralAddress(address) {
  const raw = String(address || "").trim();
  if (!raw) return null;
  const queries = [raw];
  const stripped = stripBuildingSuffix(raw);
  if (stripped && stripped !== raw) queries.push(stripped);
  const normInput = normalizeAddress(raw);
  const normStripped = normalizeAddress(stripped);

  for (const q of queries) {
    const url = new URL("https://msearch.gsi.go.jp/address-search/AddressSearch");
    url.searchParams.set("q", q);
    const response = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (!response.ok) continue;
    const rows = await response.json();
    if (!Array.isArray(rows) || rows.length === 0) continue;

    let bestLen = -1;
    const bestPoints = new Map();
    for (const row of rows) {
      if (row?.geometry?.type !== "Point" || typeof row.properties?.title !== "string") continue;
      const [longitude, latitude] = row.geometry.coordinates || [];
      if (!Number.isFinite(longitude) || longitude < 122 || longitude > 154 ||
          !Number.isFinite(latitude) || latitude < 20 || latitude > 46) continue;
      const title = row.properties.title.trim();
      const normTitle = normalizeAddress(title);
      if (!normTitle || !hasSubLocality(normTitle)) continue;
      const titleNoPref = normTitle.replace(PREFECTURE_RE, "");
      const prefMatch = title.match(PREFECTURE_RE);
      const region = prefMatch ? prefMatch[1] : "";

      const matched =
        normTitle === normInput ||
        normTitle === normStripped ||
        normInput.startsWith(normTitle) ||
        normStripped.startsWith(normTitle) ||
        (!PREFECTURE_RE.test(normInput) && (
          titleNoPref === normInput ||
          titleNoPref === normStripped ||
          normInput.startsWith(titleNoPref) ||
          normStripped.startsWith(titleNoPref)
        ));
      if (!matched) continue;

      const scoreLen = normTitle.length;
      if (scoreLen > bestLen) {
        bestLen = scoreLen;
        bestPoints.clear();
        bestPoints.set(longitude + ":" + latitude, { longitude, latitude, region });
      } else if (scoreLen === bestLen) {
        bestPoints.set(longitude + ":" + latitude, { longitude, latitude, region });
      }
    }
    if (bestPoints.size === 1) return bestPoints.values().next().value;
  }
  return null;
}

export function main() {
  const cloud = !!process.env.K_SERVICE,
    demo = process.env.GOEN_MAP_DEMO === "1";
  if (cloud && demo) throw Error("Demo cannot run in Cloud Run");
  if (!cloud && !demo)
    throw Error("Set GOEN_MAP_DEMO=1 for isolated local testing");
  const repo = cloud
      ? new FirestoreRepository()
      : new MemoryRepository(fixture()),
    handler = createApi({
      repo,
      localDemo: demo,
      resolveReferralAddress: cloud ? resolveReferralAddress : undefined,
      panelVerifier: createPanelVerifier(),
      productionPhotoStorage: cloud ? productionPhoto : undefined,
      panelWriter: cloud ? savePanelReference : undefined,
      referralMailCollection: cloud ? process.env.GOEN_REFERRAL_MAIL_COLLECTION : undefined,
      checkinsEnabled: cloud && process.env.GOEN_MAP_CHECKINS === "enabled",
    });
  const server = makeServer({ repo, handler, serveStatic: demo });
  server.listen(
    Number(process.env.PORT || 9335),
    cloud ? "0.0.0.0" : "127.0.0.1",
    () =>
      console.log(
        "GOen map ready: http://localhost:" +
          server.address().port +
          "/goen-map/",
      ),
  );
  return server;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
)
  main();
