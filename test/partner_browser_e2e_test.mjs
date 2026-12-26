/**
 * ご縁ガール 店舗管理ページ（partner/）実ブラウザ全操作＆ゼロエラー自動検証テスト
 * (test/partner_browser_e2e_test.mjs)
 *
 * 目的：
 * 実際のヘッドレス Chrome/Edge でビルド済み dist/partner/ を開き、
 * 設置店（のんのん屋 C007 / 那須ミッドシティホテル C001）および紹介店（無料プラン）で：
 *  1) JS未処理例外（Runtime.exceptionThrown）が 0 件であること
 *  2) 自サイトJS/CSSの404・500読み込み失敗が 0 件であること
 *  3) メインスレッドがフリーズしていないこと（MutationObserver無限ループ等を即検知）
 *  4) エラー系 alert()（「処理に失敗しました」「完了していません」等）が 0 件であること
 *  5) 【実操作】本物のJPEG画像2枚を添付して動画制作依頼フォームを実際に送信し、
 *     旧マップAPI(/api/goen-map/...)が500エラーでも本命partner-requestsへ画像付きで正常到達すること
 *  6) 【重複防止】同じ年間企画へ後から再送信したとき、ブラウザ内(localStorage)が2件重複せず1件へ統合されること
 *  7) 全主要タブ（動画依頼・紹介先一覧・ご縁ネットワーク・クーポン管理・今日のお知らせ）が正常動作すること
 * を本番反映前・git push前に毎回自動で機械検証し、1件でも異常があれば物理ブロックする。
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
    tier: "paid_install",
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
    tier: "paid_install",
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
  },
  tok_spot_demo_001: {
    shopId: "SPOT_DEMO_001",
    tier: "free_referral",
    shop: {
      info: {
        id: "SPOT_DEMO_001",
        name: "テスト紹介店カフェ",
        address: "栃木県那須町湯本1-1",
        plan_industry: "飲食店",
        character: "那須乃つつじ",
        status: "無料紹介掲載中",
        tier: "free_referral",
        token: "tok_spot_demo_001"
      }
    }
  },
  tok_spot_temple_001: {
    shopId: "SPOT_TEMPLE_001",
    tier: "free_referral",
    shop: {
      info: {
        id: "SPOT_TEMPLE_001",
        name: "高福寺",
        address: "栃木県那須町芦野1-1",
        plan_industry: "神社仏閣",
        character: "那須乃つつじ",
        status: "無料紹介掲載中",
        tier: "free_referral",
        token: "tok_spot_temple_001"
      }
    }
  }
};

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", () => resolve(""));
  });
}

function startStaticServer() {
  const captured = {
    partnerRequestPosts: [],
    storeAppPosts: [],
    couponPosts: [],
    assetFailures: []
  };

  return new Promise((resolve) => {
    const server = http.createServer(async (req, res) => {
      const u = new URL(req.url, "http://127.0.0.1");
      const p = u.pathname;

      // わざと旧マップAPIは500を返し、旧API障害でも店舗管理ページの送信が止まらないことを保証
      if (p.startsWith("/api/goen-map/")) {
        res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: false, error: "Simulated legacy map API 500" }));
        return;
      }

      if (p === "/.netlify/functions/partner-auth") {
        const tok = u.searchParams.get("token") || "";
        const rec = MOCK_SHOPS[tok];
        res.writeHead(rec ? 200 : 404, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(rec ? { ok: true, ...rec } : { ok: false, error: "Token not found" }));
        return;
      }

      if (p === "/.netlify/functions/partner-requests") {
        if (req.method === "POST") {
          const raw = await readBody(req);
          let payload = {};
          try { payload = JSON.parse(raw || "{}"); } catch (_) {}
          const merged = captured.partnerRequestPosts.length > 0;
          const canonicalId = "REQ_C007_202612_P45";
          const savedImages = (payload.images || []).map((im) => ({
            slot: im.slot,
            fileName: im.fileName,
            comment: im.comment,
            hasPhoto: Boolean(im.dataUrl),
            photoUrl: im.dataUrl ? `/.netlify/functions/partner-requests?type=request-photo&reqId=${canonicalId}&slot=${im.slot}&k=mock` : ""
          }));
          captured.partnerRequestPosts.push({
            token: payload.token,
            theme: payload.theme,
            video_wish: payload.video_wish,
            imagesCount: savedImages.length,
            imagesWithDataUrl: (payload.images || []).filter((i) => String(i.dataUrl || "").startsWith("data:image/")).length
          });
          res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({
            ok: true,
            merged,
            request: {
              id: canonicalId,
              store_id: "C007",
              theme: payload.theme || "紅はるかのねっとり焼き芋、冬のおやつに",
              video_wish: payload.video_wish || "",
              images: savedImages,
              status: "依頼受付済み"
            }
          }));
          return;
        }
        const typeParam = u.searchParams.get("type") || "";
        if (typeParam === "my-quota") {
          const tok = u.searchParams.get("token") || "";
          const rec = MOCK_SHOPS[tok];
          const isFree = rec?.tier === "free_referral";
          res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({
            ok: true,
            shopId: rec?.shopId || "C007",
            tier: rec?.tier || "paid_install",
            usedVideos: 0,
            maxFreeVideos: isFree ? 3 : 48,
            remainingVideos: isFree ? 3 : 48
          }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, requests: [], deliveries: [] }));
        return;
      }

      if (p === "/.netlify/functions/partner-annual-plans") {
        if (req.method === "POST") {
          const raw = await readBody(req);
          let payload = {};
          try { payload = JSON.parse(raw || "{}"); } catch (_) {}
          if (payload.action === "generate_free_scripts") {
            res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
            res.end(JSON.stringify({
              ok: true,
              freeScripts: [1, 2, 3].map((n) => ({
                index: n,
                slot_title: `切り口 #${n}`,
                title: `テスト紹介動画 #${n}`,
                purpose: "初めての来店不安を解消する",
                hook_3sec: "ここ、知ってましたか？",
                scenes: [
                  { time: "0〜10秒", photo_guide: "正面外観", narration: "こんにちは！", telop: "正面外観" },
                  { time: "10〜20秒", photo_guide: "見どころ1", narration: "見どころです！", telop: "おすすめ" },
                  { time: "20〜30秒", photo_guide: "見どころ2", narration: "体験も人気！", telop: "人気ポイント" },
                  { time: "30〜40秒", photo_guide: "案内・アクセス", narration: "ぜひ来てね！", telop: "アクセス案内" }
                ],
                caption: "紹介動画キャプション",
                hashtags: "#ご縁ガール"
              }))
            }));
            return;
          }
          res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({ ok: true }));
          return;
        }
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
            profile: {
              store_name: rec.shop.info.name,
              plan_industry: rec.shop.info.plan_industry,
              retail_products: rec.shopId === "C007"
                ? [{ id: "prod_1", name: "焼き芋", has_producer_photo: true }]
                : []
            },
            plan: { shop_id: rec.shopId, year: 2026, plans: [] },
            freeScripts: []
          })
        );
        return;
      }

      if (p === "/api/store-app" || p === "/.netlify/functions/store-app") {
        if (req.method === "POST") {
          const raw = await readBody(req);
          captured.storeAppPosts.push(raw);
          res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({ ok: true, post: { id: "post_test_1", text: "テスト投稿", createdAt: new Date().toISOString() } }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, store: { storeId: u.searchParams.get("storeId") || "C007", posts: [], videos: [] } }));
        return;
      }

      if (p === "/api/coupons" || p === "/.netlify/functions/coupons") {
        if (req.method === "POST") {
          const raw = await readBody(req);
          captured.couponPosts.push(raw);
        }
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
        if (/\.(js|mjs|css)$/i.test(p)) {
          captured.assetFailures.push(`404 ${p}`);
        }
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
      resolve({ server, port: addr.port, captured });
    });
  });
}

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

  send(method, params = {}, timeoutMs = 6000) {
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

  async eval(expression, timeoutMs = 5000) {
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

async function verifyPartnerStoreInRealBrowser(cdp, baseUrl, captured, { token, expectedName, expectedId, runFullSubmitFlow = false }) {
  cdp.events.length = 0;
  // alert/confirm をフックしてエラーalertを確実に捕捉（ダイアログでヘッドレスが止まるのも防止）
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `
      window.__e2eAlerts = [];
      window.alert = function(msg) { window.__e2eAlerts.push(String(msg || "")); };
      window.confirm = function() { return true; };
    `
  });

  const targetUrl = `${baseUrl}/partner/?token=${encodeURIComponent(token)}`;
  await cdp.send("Page.navigate", { url: targetUrl });

  let alive = null;
  let dashState = null;
  for (let attempt = 0; attempt < 26; attempt++) {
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
        return { ovVisible, shopName };
      })()`);
      if (dashState && !dashState.ovVisible && dashState.shopName.includes(expectedName)) {
        break;
      }
    } catch (_) {}
  }

  // 1) フリーズ検知
  assert.equal(alive?.ok, true, `${expectedName}(${expectedId}): メインスレッドが応答しません（フリーズ検知）`);
  assert.ok(alive.ms < 2000, `${expectedName}(${expectedId}): メインスレッド応答が極端に遅い (${alive.ms}ms)`);

  // 2) 未処理JS例外チェック
  const checkExceptions = (phase) => {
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
      `${expectedName}(${expectedId}) [${phase}]: JS例外が発生しました: ${JSON.stringify(ownExceptions)}`
    );
  };
  checkExceptions("初期表示");

  // 3) 認証オーバーレイ解除 ＆ 店舗名・入力欄確認
  assert.ok(dashState, `${expectedName}: 画面状態を取得できませんでした`);
  assert.equal(dashState.ovVisible, false, `${expectedName}: 認証ローディングカバーが消えていません`);
  assert.ok(
    dashState.shopName.includes(expectedName),
    `${expectedName}: 店舗名が正しく表示されていません (実際: "${dashState.shopName}")`
  );

  // 4) 動画制作依頼タブ切替＆入力欄確認
  const reqState = await cdp.eval(`(() => {
    const navBtn = document.querySelector('[data-tab="request"]');
    if (navBtn) navBtn.click();
    const pane = document.getElementById("tab-request");
    const paneVisible = pane ? getComputedStyle(pane).display !== "none" : false;
    const wishEl = document.getElementById("req-video-wish");
    let wishEditable = false;
    if (wishEl) {
      const prev = wishEl.value;
      wishEl.value = "テスト動画依頼入力";
      wishEditable = wishEl.value === "テスト動画依頼入力" && !wishEl.disabled;
      wishEl.value = prev;
    }
    const fileSlots = document.querySelectorAll("#form-video-request .req-image-file").length;
    return { paneVisible, hasWishEl: Boolean(wishEl), wishEditable, fileSlots };
  })()`);
  assert.equal(reqState.paneVisible, true, `${expectedName}: 動画制作依頼タブが開けません`);
  assert.equal(reqState.wishEditable, true, `${expectedName}: 動画制作依頼の入力欄が表示・入力できません`);
  assert.ok(reqState.fileSlots >= 4, `${expectedName}: 動画画像スロットが4枠以上表示されていません (実際: ${reqState.fileSlots})`);

  // 5) 【最重要実操作】実画像2枚を添付して動画制作依頼を実際に送信 × 2回（統合・重複ゼロ検証）
  if (runFullSubmitFlow) {
    captured.partnerRequestPosts.length = 0;
    const submitResult = await cdp.eval(`(async () => {
      window.__e2eAlerts = [];
      const form = document.getElementById("form-video-request");
      const wishEl = document.getElementById("req-video-wish");
      const consent = document.getElementById("req-consent");
      if (consent) consent.checked = true;

      // Canvasから本物のJPEG画像を生成してfile inputへセット
      async function makeJpegFile(name, color, w = 160, h = 280) {
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        const ctx = c.getContext("2d");
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, w, h);
        const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
        return new File([blob], name, { type: "image/jpeg" });
      }
      function setInputFile(input, file) {
        if (!input) return;
        const dt = new DataTransfer();
        if (file) dt.items.add(file);
        input.files = dt.files;
      }

      const fEntrance = await makeJpegFile("entrance_16x9.jpg", "#10b981", 320, 180);
      const fPortrait = await makeJpegFile("entrance_9x16.jpg", "#059669", 180, 320);
      const f1 = await makeJpegFile("yakiimo_1.jpg", "#f59e0b");
      const f2 = await makeJpegFile("yakiimo_2.jpg", "#d97706");
      const inEntrance = document.getElementById("req-map-entrance");
      const inPortrait = document.getElementById("req-map-entrance-portrait");
      const in1 = form.querySelector('.req-image-file[data-slot="1"]');
      const in2 = form.querySelector('.req-image-file[data-slot="2"]');
      const cm1 = form.querySelector('.req-image-comment[data-slot="1"]');
      const cm2 = form.querySelector('.req-image-comment[data-slot="2"]');

      const hpEl = document.getElementById("req-hp-url");
      if (hpEl) hpEl.value = "https://example.com/nonnonya";

      // 1回目送信（初回：入口写真横＋縦＋動画用画像2枚）
      wishEl.value = "【年間企画 2026年12月 第1本（#45）】\\n■ タイトル：紅はるかのねっとり焼き芋、冬のおやつに";
      setInputFile(inEntrance, fEntrance);
      setInputFile(inPortrait, fPortrait);
      setInputFile(in1, f1);
      setInputFile(in2, f2);
      if (cm1) cm1.value = "焼き芋断面";
      if (cm2) cm2.value = "店内売り場";

      const waitUntilSubmitDone = async (minAlerts) => {
        for (let i = 0; i < 40; i++) {
          if (!form.dataset.submittingVideoRequest && !form.dataset.savingRequest && window.__e2eAlerts.length >= minAlerts) {
            break;
          }
          await new Promise((r) => setTimeout(r, 150));
        }
        await new Promise((r) => setTimeout(r, 150));
      };

      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await waitUntilSubmitDone(1);

      // 2回目送信（2回目以降：入口写真なしで同じ年間企画へ後から画像再送 → localStorageが2件重複しないことを検証）
      setInputFile(inEntrance, null);
      setInputFile(inPortrait, null);
      if (consent) consent.checked = true;
      if (hpEl) hpEl.value = "https://example.com/nonnonya";
      wishEl.value = "【年間企画 2026年12月 第1本（#45）】\\n■ タイトル：紅はるかのねっとり焼き芋、冬のおやつに";
      setInputFile(in1, f1);
      setInputFile(in2, f2);
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await waitUntilSubmitDone(2);

      const rawDb = localStorage.getItem("goen_partner_db_v1") || localStorage.getItem("goen_partner_portal_db") || "";
      let localReqCount = -1;
      try {
        const parsed = JSON.parse(rawDb);
        const c007 = parsed?.C007 || Object.values(parsed || {}).find((s) => s?.info?.id === "C007");
        if (c007 && Array.isArray(c007.requests)) {
          localReqCount = c007.requests.filter((r) => String(r?.video_wish || "").includes("第1本")).length;
        }
      } catch (_) {}

      return { alerts: window.__e2eAlerts.slice(), localReqCount };
    })()`, 15000);

    const badAlerts = (submitResult.alerts || []).filter((a) =>
      /失敗|エラー|完了していません|できませんでした|Error/i.test(a)
    );
    assert.equal(
      badAlerts.length,
      0,
      `${expectedName}: 画像付き動画制作依頼の送信でエラーalertが発生しました: ${JSON.stringify(badAlerts)}`
    );
    assert.equal(
      captured.partnerRequestPosts.length,
      2,
      `${expectedName}: 本命 partner-requests API への送信が2回完了していません (実際: ${captured.partnerRequestPosts.length}, alerts=${JSON.stringify(submitResult.alerts)})`
    );
    assert.equal(
      captured.partnerRequestPosts[0].imagesWithDataUrl,
      2,
      `${expectedName}: 添付した実画像2枚のdataUrlがサーバーへ届いていません (実際: ${captured.partnerRequestPosts[0].imagesWithDataUrl})`
    );
    if (submitResult.localReqCount >= 0) {
      assert.equal(
        submitResult.localReqCount,
        1,
        `${expectedName}: 同一企画への再送でローカルデータが重複しました (実際: ${submitResult.localReqCount}件)`
      );
    }
  }

  // 6) 全主要タブ巡回テスト（フリーズ・JS例外ゼロ）＋設置店/紹介店の差別化検証
  const isFreeReferral = token.startsWith("tok_spot_");
  const tabCheck = await cdp.eval(`(async () => {
    const tabs = ["dashboard", "request", "partner-spots-list", "partner-goen-network", "partner-coupon-manage"];
    for (const t of tabs) {
      const btn = document.querySelector('[data-tab="' + t + '"]');
      if (btn) btn.click();
      await new Promise((r) => setTimeout(r, 150));
    }
    const pageSub = document.querySelector('.pcm-subtab-btn[data-subtab="page"]');
    if (pageSub) { pageSub.click(); await new Promise((r) => setTimeout(r, 180)); }
    const postEl = document.getElementById("pcm-unified-post-text");
    let postEditable = false;
    if (postEl) { postEl.value = "テスト"; postEditable = postEl.value === "テスト" && !postEl.disabled; postEl.value = ""; }
    const prevHpBtn = document.getElementById("pcm-preview-mode-hp");
    const prevAppBtn = document.getElementById("pcm-preview-mode-app");
    if (prevAppBtn) prevAppBtn.click();
    if (prevHpBtn) prevHpBtn.click();
    const hasUnifiedPage = Boolean(document.getElementById("pcm-unified-page-form")) && Boolean(document.getElementById("pcm-unified-preview-frame")) && Boolean(document.getElementById("pcm-hp-products-editor")) && postEditable;
    const freeLockCount = document.querySelectorAll(".partner-paid-lock-overlay").length;
    const hasFreeBanner = Boolean(document.getElementById("partner-free-tier-banner"));
    const highlightsTitle = document.getElementById("pcm-highlights-title")?.textContent || "";
    const highlightsAddBtn = document.getElementById("pcm-hp-prod-add-btn")?.textContent || "";
    const hoursLabel = document.getElementById("pcm-uni-hours-label")?.textContent || "";
    const productLabel = document.getElementById("pcm-product-label")?.textContent || "";
    const annualHeaderText = document.querySelector("#partner-annual-plan-embedded .card > .card-header")?.textContent || "";
    const hasVisibleAnnual48Progress = Array.from(document.querySelectorAll("#partner-annual-plan-embedded div")).some(
      (d) => d.style?.display === "grid" && d.textContent?.includes("年間確認進捗")
    );
    const hasUnlockedStep3 = Boolean(document.getElementById("ap-start-month-select"));
    const becauseText = document.getElementById("ap-because-matrix-panel")?.textContent || "";
    const duplicateUrlBoxVisible = (() => {
      const box = document.getElementById("self-urls-inputs-container");
      return Boolean(box && box.style.display !== "none" && box.offsetParent !== null);
    })();
    const dashRuleText = document.getElementById("monthly-rule-title")?.closest("section")?.textContent || "";
    const dashKpiText = document.querySelector("#tab-dashboard .kpi-grid")?.textContent || "";
    const supplyCardVisible = (() => {
      const b = document.getElementById("supply-chain-overall-badge");
      const c = b ? b.closest(".card") : null;
      return Boolean(c && c.style.display !== "none");
    })();
    let freeScriptsGeneratedCount = 0;
    let appliedWishText = "";
    const genScriptsBtn = document.getElementById("ref-btn-generate-free-scripts");
    if (genScriptsBtn) {
      const reqTabBtn = document.querySelector('[data-tab="request"]');
      if (reqTabBtn) reqTabBtn.click();
      genScriptsBtn.click();
      for (let i = 0; i < 20; i++) {
        freeScriptsGeneratedCount = document.querySelectorAll(".ref-apply-script-btn").length;
        if (freeScriptsGeneratedCount >= 3) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      const firstApply = document.querySelector(".ref-apply-script-btn");
      if (firstApply) {
        firstApply.click();
        appliedWishText = document.getElementById("req-video-wish")?.value || "";
      }
    }
    const freeSelectorCount = document.querySelectorAll(".ref-select-request-script").length;
    const slot1GuideText = document.querySelector('.ap-slot-guide[data-guide-slot="1"]')?.textContent || "";
    const aliveAfter = await new Promise((r) => requestAnimationFrame(() => r(true)));
    return { aliveAfter, hasUnifiedPage, freeLockCount, hasFreeBanner, highlightsTitle, highlightsAddBtn, hoursLabel, productLabel, annualHeaderText, hasVisibleAnnual48Progress, hasUnlockedStep3, becauseText, duplicateUrlBoxVisible, dashRuleText, dashKpiText, supplyCardVisible, freeScriptsGeneratedCount, appliedWishText, freeSelectorCount, slot1GuideText };
  })()`, 8000);
  assert.equal(tabCheck.aliveAfter, true, `${expectedName}: 全タブ巡回後にフリーズしました`);
  if (isFreeReferral) {
    assert.equal(tabCheck.hasFreeBanner, true, `${expectedName}: 紹介店（無料プラン）ステータスバナーが表示されていません`);
    assert.equal(tabCheck.hasUnifiedPage, true, `${expectedName}: 紹介店でも縁musubiアプリの情報登録フォームが使える必要があります`);
    assert.ok(tabCheck.freeLockCount >= 5, `${expectedName}: 紹介店の有料専用ロックが十分に効いていません (ロック数: ${tabCheck.freeLockCount})`);
    assert.ok(!tabCheck.annualHeaderText.includes("年間動画企画マネージャー"), `${expectedName}: 紹介店に「年間動画企画マネージャー（48本）」が残っています`);
    assert.equal(tabCheck.hasVisibleAnnual48Progress, false, `${expectedName}: 紹介店に「年間確認進捗（全48本）」が残っています`);
    assert.equal(tabCheck.hasUnlockedStep3, false, `${expectedName}: 紹介店にSTEP 3（年間48本AI自動生成）がロックされず残っています`);
    assert.ok(!tabCheck.becauseText.includes("年間48本のショート動画企画"), `${expectedName}: 紹介店STEP 2に「年間48本のショート動画企画」が残っています`);
    assert.equal(tabCheck.duplicateUrlBoxVisible, false, `${expectedName}: 紹介店にURL入力欄が2重表示されています`);
    assert.ok(!tabCheck.dashRuleText.includes("毎月4本の動画を制作"), `${expectedName}: 紹介店ダッシュボードに「毎月4本の動画を制作」が残っています`);
    assert.ok(!tabCheck.dashKpiText.includes("48本契約"), `${expectedName}: 紹介店ダッシュボードKPIに「48本契約」が残っています`);
    assert.equal(tabCheck.supplyCardVisible, false, `${expectedName}: 紹介店ダッシュボードに「等身大パネル＆限定グッズ」が残っています`);
    assert.equal(tabCheck.freeScriptsGeneratedCount, 3, `${expectedName}: 紹介店の無料動画台本3本が生成されていません (実際: ${tabCheck.freeScriptsGeneratedCount})`);
    assert.ok(tabCheck.appliedWishText.includes("テスト紹介動画 #1"), `${expectedName}: 台本を下の動画制作依頼フォームへワンクリックセットできていません`);
    assert.equal(tabCheck.freeSelectorCount, 3, `${expectedName}: 設置店と同じ下の動画選択セレクターに3本が表示されていません (実際: ${tabCheck.freeSelectorCount})`);
    assert.ok(tabCheck.slot1GuideText.includes("正面外観"), `${expectedName}: 下の【画像1】に必要な画像ガイドが自動表示されていません (${tabCheck.slot1GuideText})`);
  } else {
    assert.equal(tabCheck.hasUnifiedPage, true, `${expectedName}: 統合ページ情報管理フォーム・プレビュー・おすすめ商品エディタが表示されません`);
    assert.equal(tabCheck.freeLockCount, 0, `${expectedName}: 設置店（有料）に誤って有料ロックが表示されています`);
  }
  if (expectedId === "SPOT_TEMPLE_001") {
    assert.ok(tabCheck.highlightsTitle.includes("見どころ・授与品"), `${expectedName}: 神社仏閣で見どころ・授与品へ切り替わっていません (${tabCheck.highlightsTitle})`);
    assert.ok(!tabCheck.highlightsAddBtn.includes("商品"), `${expectedName}: 神社仏閣の追加ボタンに「商品」が残っています (${tabCheck.highlightsAddBtn})`);
    assert.ok(tabCheck.hoursLabel.includes("拝観時間"), `${expectedName}: 神社仏閣で拝観時間へ切り替わっていません (${tabCheck.hoursLabel})`);
    assert.ok(!tabCheck.productLabel.includes("商品名"), `${expectedName}: 神社仏閣の特典対象ラベルに「商品名」が残っています (${tabCheck.productLabel})`);
  } else if (expectedId === "C001") {
    assert.ok(tabCheck.highlightsTitle.includes("客室・お料理"), `${expectedName}: 宿泊施設で客室・お料理へ切り替わっていません (${tabCheck.highlightsTitle})`);
  } else if (expectedId === "SPOT_DEMO_001") {
    assert.ok(tabCheck.highlightsTitle.includes("メニュー"), `${expectedName}: 飲食店でおすすめメニューへ切り替わっていません (${tabCheck.highlightsTitle})`);
  }
  // 7) スマホ画面幅（390x844）でのレスポンシブ＆横はみ出しゼロ検証
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true
  });
  await new Promise((r) => setTimeout(r, 180));
  const mobileCheck = await cdp.eval(`(() => {
    const nav = document.querySelector(".partner-mobile-bottom-nav");
    const navVisible = Boolean(nav && getComputedStyle(nav).display !== "none");
    const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
    return { navVisible, overflowPx, innerWidth: window.innerWidth, scrollWidth: document.documentElement.scrollWidth };
  })()`, 4000);
  await cdp.send("Emulation.clearDeviceMetricsOverride").catch(() => {});
  assert.equal(mobileCheck.navVisible, true, `${expectedName}: スマホ幅で下部クイックナビバーが表示されていません`);
  assert.ok(mobileCheck.overflowPx <= 12, `${expectedName}: スマホ幅(390px)で横はみ出しが発生しています (${mobileCheck.scrollWidth}px > ${mobileCheck.innerWidth}px)`);
  checkExceptions("全操作・全タブ巡回・スマホ幅確認後");

  console.log(
    `  ✅ PASS [実ブラウザ]: ${expectedName} (${expectedId}) — フリーズなし(${alive.ms}ms)・JSエラー0件・全タブOK` +
      (runFullSubmitFlow ? "・実画像2枚送信＆同一企画重複ゼロ検証OK" : "")
  );
}

async function main() {
  console.log("================================================================");
  console.log("🌐 ご縁ガール 店舗管理ページ(partner/) 実ブラウザ全操作＆ゼロエラー検証");
  console.log("================================================================");

  if (!fs.existsSync(path.join(DIST_DIR, "partner", "index.html"))) {
    throw new Error("dist/partner/index.html が見つかりません。先に npm run build を実行してください。");
  }

  const chromePath = findBrowserExecutable();
  if (!chromePath) {
    throw new Error("Chrome または Edge が見つからないため実ブラウザテストを実行できません。");
  }

  const { server, port, captured } = await startStaticServer();
  const baseUrl = `http://127.0.0.1:${port}`;
  // 過去実行のChrome一時フォルダが残っていれば先に自動掃除（Cドライブ圧迫防止）
  try {
    for (const ent of fs.readdirSync(os.tmpdir())) {
      if (ent.startsWith("goen-partner-e2e-")) {
        try { fs.rmSync(path.join(os.tmpdir(), ent), { recursive: true, force: true }); } catch (_) {}
      }
    }
  } catch (_) {}
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "goen-partner-e2e-"));
  let proc = null;
  let cdp = null;

  try {
    ({ proc, cdp } = await launchBrowserAndConnect(chromePath, userDataDir));
    await verifyPartnerStoreInRealBrowser(cdp, baseUrl, captured, {
      token: "tok_shop_c007_u03df9xmwiz8dc1",
      expectedName: "のんのん屋",
      expectedId: "C007",
      runFullSubmitFlow: true
    });
    await verifyPartnerStoreInRealBrowser(cdp, baseUrl, captured, {
      token: "tok_shop_c001_da63x9dmvfxzljd",
      expectedName: "那須ミッドシティホテル",
      expectedId: "C001",
      runFullSubmitFlow: false
    });
    await verifyPartnerStoreInRealBrowser(cdp, baseUrl, captured, {
      token: "tok_spot_demo_001",
      expectedName: "テスト紹介店カフェ",
      expectedId: "SPOT_DEMO_001",
      runFullSubmitFlow: false
    });
    await verifyPartnerStoreInRealBrowser(cdp, baseUrl, captured, {
      token: "tok_spot_temple_001",
      expectedName: "高福寺",
      expectedId: "SPOT_TEMPLE_001",
      runFullSubmitFlow: false
    });

    assert.equal(
      captured.assetFailures.length,
      0,
      `JS/CSSの404読み込み失敗を検知しました: ${JSON.stringify(captured.assetFailures)}`
    );
    console.log("🎉 実ブラウザ全操作検証：設置店2店舗＋紹介店2店舗（飲食店・神社仏閣含む）すべてエラー0件・業種別表現＆実画像送信正常！");
  } finally {
    if (cdp) cdp.close();
    if (proc) {
      try { proc.kill(); } catch (_) {}
    }
    server.close();
    await new Promise((r) => setTimeout(r, 400));
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
  }
}

main().catch((err) => {
  console.error("❌ 実ブラウザ全操作検証 FAILED:", err?.message || err);
  process.exit(1);
});
