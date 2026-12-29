import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createMemberApi } from "../member_service/api.mjs";
import { MemoryRepository } from "../member_service/store.mjs";

const PORT = 9342;
const CDP_PORT = 9352;
const handler = createMemberApi({
  repo: new MemoryRepository(),
  authenticate: async (token) => {
    if (token !== "test-member") throw Object.assign(Error("Unauthorized"), { status: 401 });
    return { sub: "test-user", email_verified: true, email: "test@example.test" };
  },
  env: {},
});

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (u.pathname.startsWith("/api/member-app")) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const r = await handler(
      new Request(u, {
        method: req.method,
        headers: req.headers,
        ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
      })
    );
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(await r.text());
    return;
  }
  if (u.pathname === "/api/goen-map/stores") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        stores: [
          {
            storeId: "C001",
            name: "那須ミッドシティホテル",
            storeType: "panel",
            category: "ホテル・旅館",
            address: "栃木県那須塩原市方京1-1-10",
            latitude: 36.9312,
            longitude: 139.9834,
            characterName: "狩野みるく",
            description: "那須ミッドシティホテル（ホテル・旅館）",
          },
          {
            storeId: "C007",
            name: "のんのん屋",
            storeType: "panel",
            category: "小売・物販",
            address: "栃木県那須塩原市島方534-3",
            latitude: 36.9355,
            longitude: 140.0258,
            characterName: "狩野みるく",
            description: "のんのん屋（小売・物販）",
          },
        ],
      })
    );
    return;
  }
  if (u.pathname.startsWith("/api/goen-map") || u.pathname.startsWith("/.netlify/functions/store-wallpaper")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, overrides: {} }));
    return;
  }
  if (u.pathname === "/js/firebase_config.js") {
    res.writeHead(200, { "Content-Type": "text/javascript" });
    res.end(
      `const testUser={uid:"test-user",displayName:"テスト冒険者",email:"test@example.test",getIdToken:async()=>"test-member"};window.GoenFirebase={auth:{currentUser:testUser,onAuthStateChanged(cb){setTimeout(()=>cb(testUser),0)},async signOut(){}}};`
    );
    return;
  }
  let name = decodeURIComponent(u.pathname);
  if (name.endsWith("/")) name += "index.html";
  const root = process.cwd();
  const file = path.resolve(root, "." + name);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) {
    res.writeHead(404);
    res.end();
    return;
  }
  const type =
    {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".mjs": "text/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".json": "application/json",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".webp": "image/webp",
    }[path.extname(file)] || "application/octet-stream";
  res.writeHead(200, { "Content-Type": type });
  fs.createReadStream(file).pipe(res);
});

await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

const chromePath = fs.existsSync("C:/Program Files/Google/Chrome/Application/chrome.exe")
  ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
  : "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";

const userDataDir = path.join(os.tmpdir(), "nasu-hunt-test-" + Date.now());
const chrome = spawn(
  chromePath,
  [
    "--headless=new",
    "--disable-gpu",
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${userDataDir}`,
    `http://127.0.0.1:${PORT}/member/`,
  ],
  { windowsHide: true, stdio: "ignore" }
);

let ws;
let seq = 0;
const pending = new Map();
const jsErrors = [];

function send(method, params = {}) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("CDP timeout: " + method)), 20000);
    pending.set(id, (msg) => {
      clearTimeout(t);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}

async function waitFor(expr, timeoutMs = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await evaluate(expr)) return;
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error("Timeout waiting for: " + expr);
}

try {
  let targetUrl = null;
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
      const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (page) {
        targetUrl = page.webSocketDebuggerUrl;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!targetUrl) throw new Error("Browser debugger unavailable");

  ws = new WebSocket(targetUrl);
  await new Promise((r, j) => {
    ws.onopen = r;
    ws.onerror = j;
  });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const fn = pending.get(msg.id);
      pending.delete(msg.id);
      fn(msg);
    } else if (msg.method === "Runtime.exceptionThrown") {
      jsErrors.push(msg.params?.exceptionDetails?.text || "JS exception");
    }
  };
  await send("Runtime.enable");
  await send("Page.enable");

  await waitFor(`Boolean(document.querySelector(".hunt-cta-start"))`);

  for (const width of [360, 390, 430]) {
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await new Promise((r) => setTimeout(r, 150));
    const metrics = await evaluate(`({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      hasTitle: document.body.innerText.includes("那須") && document.body.innerText.includes("ご縁ハント"),
      hasStartBtn: Boolean(document.querySelector(".hunt-cta-start")),
      hasTodayCard: Boolean(document.querySelector(".hunt-today-card")),
      hasShiori: Boolean(document.querySelector("img.hunt-shiori-img[src*='tsumugi-shiori.png']")),
      navFixed: getComputedStyle(document.querySelector(".app-bottom")).position === "fixed",
      navCount: document.querySelectorAll(".app-bottom a").length
    })`);
    assert.ok(metrics.scrollWidth <= metrics.innerWidth, `幅${width}pxで横スクロール発生: ${metrics.scrollWidth} > ${metrics.innerWidth}`);
    assert.equal(metrics.hasTitle, true, `幅${width}pxでタイトル表示`);
    assert.equal(metrics.hasStartBtn, true, `幅${width}pxで冒険をはじめるボタン表示`);
    assert.equal(metrics.hasTodayCard, true, `幅${width}pxで今日の冒険表示`);
    assert.equal(metrics.hasShiori, true, `幅${width}pxで紬しおり正規画像表示`);
    assert.equal(metrics.navFixed, true, `幅${width}pxで下部ナビ固定`);
    assert.equal(metrics.navCount, 5, `幅${width}pxで下部ナビ5項目`);
    console.log(`✅ PASS [${width}px]: 横スクロール0 (${metrics.scrollWidth}px <= ${metrics.innerWidth}px) / 紬しおり・冒険開始・今日の冒険・下部ナビOK`);
  }

  // 「冒険をはじめる！」をクリック → 演出 → 第2画面「那須エリア冒険マップ」遷移を確認
  await evaluate(`document.querySelector(".hunt-cta-start").click()`);
  await waitFor(`location.hash === "#adventure-map" && document.body.innerText.includes("那須エリア冒険マップ")`);
  const advCheck = await evaluate(`({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    hasShioriGuide: document.body.innerText.includes("いよいよ那須の冒険が始まります"),
    hasMissions: document.body.innerText.includes("今日のミッション"),
    hasRecommended: document.body.innerText.includes("おすすめスポット")
  })`);
  assert.ok(advCheck.scrollWidth <= advCheck.innerWidth, `第2画面で横スクロール発生: ${advCheck.scrollWidth} > ${advCheck.innerWidth}`);
  assert.equal(advCheck.hasShioriGuide, true);
  assert.equal(advCheck.hasMissions, true);
  assert.equal(advCheck.hasRecommended, true);
  console.log("✅ PASS [第2画面・那須エリア冒険マップ]: 冒険開始→遷移・紬しおり案内・今日のミッション・おすすめスポット・横スクロール0 OK");

  assert.equal(jsErrors.length, 0, "JSエラー発生: " + jsErrors.join("; "));
  console.log("🎉 360px / 390px / 430px 全レスポンシブ＆実ブラウザ操作検証 PASS（JSエラー0件）！");
} finally {
  try { ws?.close(); } catch {}
  try { chrome.kill(); } catch {}
  server.close();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
}
