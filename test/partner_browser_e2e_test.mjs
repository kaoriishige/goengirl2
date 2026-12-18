/**
 * ご縁ガール 店舗管理ページ（partner/）実ブラウザ自動操作＆フリーズ検知テスト
 * (test/partner_browser_e2e_test.mjs)
 *
 * 目的：
 * 実際のヘッドレス Chrome/Edge でビルド済み dist/partner/ を開き、
 * のんのん屋（C007）および那須ミッドシティホテル（C001）の店舗管理ページで：
 *  1) JS未処理例外（Runtime.exceptionThrown）が 0 件であること
 *  2) メインスレッドがフリーズしていないこと（MutationObserver無限ループ等を即検知）
 *  3) 認証オーバーレイが消え、対象店舗名が表示されること
 *  4) タブ切替・動画制作依頼の入力欄・今日のお知らせ入力欄が実際に表示され文字入力できること
 * を本番反映前に毎回自動で機械検証する。
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, "dist");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2"
};

const MOCK_SHOPS = {
  tok_shop_c007_u03df9xmwiz8dc1: {
    shopId: "C007",
    shop: {
      info: {
        id: "C007",
        name: "のんのん屋",
        address: "栃木県那須塩原市島方534-3",
        plan_industry: "小売店",
        character: "狩野みるく",
        status: "契約中",
        token: "tok_shop_c007_u03df9xmwiz8dc1"
      }
    }
  },
  tok_shop_c001_da63x9dmvfxzljd: {
    shopId: "C001",
    shop: {
      info: {
        id: "C001",
        name: "那須ミッドシティホテル",
        address: "栃木県那須塩原市方京1-1-1",
        plan_industry: "宿泊施設",
        character: "狩野みるく",
        status: "契約中",
        token: "tok_shop_c001_da63x9dmvfxzljd"
      }
    }
  }
};

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium"
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return "";
}

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, "http://127.0.0.1");
      const p = u.pathname;

      // ローカルモックAPI（外部通信なしで決定的に再現）
      if (p === "/.netlify/functions/partner-auth") {
        const tok = u.searchParams.get("token") || "";
        const rec = MOCK_SHOPS[tok];
        res.writeHead(rec ? 200 : 404, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(rec ? { ok: true, ...rec } : { ok: false, error: "Token not found" }));
        return;
      }
      if (p === "/.netlify/functions/partner-requests") {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, requests: [], deliveries: [] }));
        return;
      }
      if (p === "/.netlify/functions/partner-annual-plans") {
        const tok = u.searchParams.get("token") || "";
        const rec = MOCK_SHOPS[tok] || MOCK_SHOPS.tok_shop_c007_u03df9xmwiz8dc1;
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(
          JSON.stringify({
            ok: true,
            shopId: rec.shopId,
            shopName: rec.shop.info.name,
            adminIndustry: rec.shop.info.plan_industry,
            year: 2026,
            profile: { store_name: rec.shop.info.name, plan_industry: rec.shop.info.plan_industry, retail_products: [] },
            plan: { shop_id: rec.shopId, year: 2026, plans: [] }
          })
        );
        return;
      }
      if (p === "/api/store-app" || p === "/.netlify/functions/store-app") {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, store: { storeId: u.searchParams.get("storeId") || "C007", posts: [], videos: [] } }));
        return;
      }
      if (p === "/api/coupons" || p === "/.netlify/functions/coupons") {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, coupons: [] }));
        return;
      }
      if (p.startsWith("/.netlify/functions/") || p.startsWith("/api/")) {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      let rel = decodeURIComponent(p).replace(/^\/+/, "");
      if (!rel || rel.endsWith("/")) rel += "index.html";
      let full = path.join(DIST_DIR, rel);
      if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
        full = path.join(full, "index.html");
      }
      if (!full.startsWith(DIST_DIR) || !fs.existsSync(full)) {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }
      const ext = path.extname(full).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(full).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener("open", () => resolve());
      this.ws.addEventListener("error", (e) => reject(e));
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject, timer } = this.pending.get(msg.id);
        clearTimeout(timer);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }

  send(method, params = {}, timeoutMs = 4500) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout (${timeoutMs}ms) on ${method} — ページがフリーズした可能性があります`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression, timeoutMs = 3500) {
    const res = await this.send(
      "Runtime.evaluate",
      { expression, returnByValue: true, awaitPromise: true },
      timeoutMs
    );
    if (res.exceptionDetails) {
      throw new Error("JS eval error: " + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
    }
    return res.result?.value;
  }

  close() {
    try { this.ws.close(); } catch (_) {}
  }
}

async function launchBrowserAndConnect(chromePath, userDataDir) {
  const debugPort = 9222 + Math.floor(Math.random() * 500);
  const proc = spawn(
    chromePath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      "about:blank"
    ],
    { stdio: "ignore" }
  );

  let targetWs = "";
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 200));
    try {
      const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
      const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (page) {
        targetWs = page.webSocketDebuggerUrl;
        break;
      }
    } catch (_) {}
  }
  if (!targetWs) {
    try { proc.kill(); } catch (_) {}
    throw new Error("ヘッドレスChromeのDevToolsポートへ接続できませんでした");
  }
  const cdp = new CdpClient(targetWs);
  await cdp.ready;
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  return { proc, cdp };
}

async function verifyPartnerStoreInRealBrowser(cdp, baseUrl, { token, expectedName, expectedId }) {
  cdp.events.length = 0;
  const targetUrl = `${baseUrl}/partner/?token=${encodeURIComponent(token)}`;
  await cdp.send("Page.navigate", { url: targetUrl });

  // 初回ロード（partner_token_bootstrap のリロード完了＆店舗名反映まで最大8秒ポーリング）
  let alive = null;
  let dashState = null;
  for (let attempt = 0; attempt < 24; attempt++) {
    await new Promise((r) => setTimeout(r, 350));
    try {
      alive = await cdp.eval(
        `new Promise(resolve => {
          const t0 = performance.now();
          requestAnimationFrame(() => setTimeout(() => resolve({ ok: true, ms: Math.round(performance.now() - t0) }), 30));
        })`,
        2500
      );
      dashState = await cdp.eval(`(() => {
        const ov = document.getElementById("partner-boot-overlay");
        const ovVisible = ov ? getComputedStyle(ov).display !== "none" : false;
        const shopName = (document.getElementById("display-partner-shop-name")?.textContent || document.getElementById("hero-shop-name")?.textContent || "").trim();
        const postInput = document.getElementById("input-store-post-text");
        let postEditable = false;
        if (postInput) {
          postInput.value = "テストお知らせ入力";
          postEditable = postInput.value === "テストお知らせ入力" && !postInput.disabled;
          postInput.value = "";
        }
        return { ovVisible, shopName, hasPostInput: Boolean(postInput), postEditable };
      })()`);
      if (dashState && !dashState.ovVisible && dashState.shopName.includes(expectedName)) {
        break;
      }
    } catch (_) {}
  }

  // 1) メインスレッド応答テスト（無限ループフリーズ検知）
  assert.equal(alive?.ok, true, `${expectedName}(${expectedId}): メインスレッドが応答しません（フリーズ検知）`);
  assert.ok(alive.ms < 2000, `${expectedName}(${expectedId}): メインスレッド応答が極端に遅い (${alive.ms}ms)`);

  // 2) 未処理JS例外チェック（自サイト由来の例外が 0 件であること）
  const ownExceptions = cdp.events
    .filter((ev) => ev.method === "Runtime.exceptionThrown")
    .map((ev) => ({
      text: ev.params?.exceptionDetails?.exception?.description || ev.params?.exceptionDetails?.text || "",
      url: ev.params?.exceptionDetails?.url || ""
    }))
    .filter((ex) => !ex.url || ex.url.startsWith(baseUrl));
  assert.equal(
    ownExceptions.length,
    0,
    `${expectedName}(${expectedId}): ページ読み込み時にJS例外が発生しました: ${JSON.stringify(ownExceptions)}`
  );

  // 3) 認証オーバーレイ解除 ＆ 店舗名・WebアプリURL・お知らせ入力欄の確認
  assert.ok(dashState, `${expectedName}: 画面状態を取得できませんでした`);
  assert.equal(dashState.ovVisible, false, `${expectedName}: 認証ローディングカバーが消えていません`);
  assert.ok(
    dashState.shopName.includes(expectedName),
    `${expectedName}: 店舗名が正しく表示されていません (実際: "${dashState.shopName}")`
  );
  assert.equal(dashState.postEditable, true, `${expectedName}: 「今日のお知らせ」入力欄が操作できません`);

  // 4) 「① 自店の動画を依頼・確認・納品」タブへ切替 → 動画依頼の入力欄が表示・入力できること
  const reqState = await cdp.eval(`(() => {
    const navBtn = document.querySelector('[data-tab="request"]');
    if (navBtn) navBtn.click();
    const pane = document.getElementById("tab-request");
    const paneVisible = pane ? getComputedStyle(pane).display !== "none" : false;
    const wishEl = document.getElementById("req-video-wish") || document.querySelector("#tab-request textarea, #tab-request input[type='text'], #tab-request input[type='url']");
    let wishEditable = false;
    if (wishEl) {
      const prev = wishEl.value;
      wishEl.value = "テスト動画依頼入力";
      wishEditable = wishEl.value === "テスト動画依頼入力" && !wishEl.disabled;
      wishEl.value = prev;
    }
    return { paneVisible, hasWishEl: Boolean(wishEl), wishEditable };
  })()`);
  assert.equal(reqState.paneVisible, true, `${expectedName}: 動画制作依頼タブが開けません`);
  assert.equal(reqState.wishEditable, true, `${expectedName}: 動画制作依頼の入力欄が表示・入力できません`);

  // 5) 「クーポン管理」タブ切替後もフリーズしないこと
  await cdp.eval(`(() => { const b = document.querySelector('[data-tab="partner-coupon-manage"]'); if (b) b.click(); return true; })()`);
  const afterTabAlive = await cdp.eval(`new Promise(r => requestAnimationFrame(() => r(true)))`, 2000);
  assert.equal(afterTabAlive, true, `${expectedName}: タブ切替後にフリーズしました`);

  console.log(`  ✅ PASS [実ブラウザ]: ${expectedName} (${expectedId}) — フリーズなし(${alive.ms}ms)・JSエラー0件・全入力欄操作OK`);
}

async function main() {
  console.log("================================================================");
  console.log("🌐 ご縁ガール 実ブラウザ自動操作＆フリーズ検知テスト (partner/)");
  console.log("================================================================");

  if (!fs.existsSync(path.join(DIST_DIR, "partner", "index.html"))) {
    throw new Error("dist/partner/index.html が見つかりません。先に npm run build を実行してください。");
  }

  const chromePath = findBrowserExecutable();
  if (!chromePath) {
    throw new Error("Chrome または Edge が見つからないため実ブラウザテストを実行できません。");
  }

  const { server, port } = await startStaticServer();
  const baseUrl = `http://127.0.0.1:${port}`;
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "goen-partner-e2e-"));
  let proc = null;
  let cdp = null;

  try {
    ({ proc, cdp } = await launchBrowserAndConnect(chromePath, userDataDir));
    await verifyPartnerStoreInRealBrowser(cdp, baseUrl, {
      token: "tok_shop_c007_u03df9xmwiz8dc1",
      expectedName: "のんのん屋",
      expectedId: "C007"
    });
    await verifyPartnerStoreInRealBrowser(cdp, baseUrl, {
      token: "tok_shop_c001_da63x9dmvfxzljd",
      expectedName: "那須ミッドシティホテル",
      expectedId: "C001"
    });
    console.log("🎉 実ブラウザ自動検証：全店舗でフリーズなし・JSエラー0件・入力欄正常！");
  } finally {
    if (cdp) cdp.close();
    if (proc) {
      try { proc.kill(); } catch (_) {}
    }
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
  }
}

main().catch((err) => {
  console.error("❌ 実ブラウザ自動検証 FAILED:", err?.message || err);
  process.exit(1);
});
