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

  await waitFor(`Boolean(document.querySelector("#hunt-title-splash:not([hidden])"))`);

  for (const width of [360, 390, 430]) {
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await new Promise((r) => setTimeout(r, 120));
    const splashCheck = await evaluate(`({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      visible: !document.querySelector("#hunt-title-splash").hidden,
      hasImg: Boolean(document.querySelector("img.hunt-title-visual[src*='nasu-hunt-top-visual.jpg']")),
      hasBtn: Boolean(document.querySelector("#hunt-title-start-btn"))
    })`);
    assert.ok(splashCheck.scrollWidth <= splashCheck.innerWidth, `トップ画像 幅${width}pxで横スクロール発生`);
    assert.equal(splashCheck.visible, true);
    assert.equal(splashCheck.hasImg, true);
    assert.equal(splashCheck.hasBtn, true);
    console.log(`✅ PASS [トップ画像 ${width}px]: 全画面表示・冒険をはじめる！ボタン・横スクロール0 OK`);
  }

  // 公式トップ画像の「冒険をはじめる！」をクリック → アプリ本編（第2画面：那須エリア冒険マップ）へ入る
  await evaluate(`document.querySelector("#hunt-title-start-btn").click()`);
  await waitFor(`document.querySelector("#hunt-title-splash").hidden && location.hash === "#adventure-map" && document.body.innerText.includes("那須エリア冒険マップ")`);
  const advCheck = await evaluate(`({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    noGuestName: !document.body.innerText.includes("冒険者ゲスト"),
    hasModeButtons: Boolean(document.querySelector("#adv-mode-local")) && Boolean(document.querySelector("#adv-mode-travel")) && Boolean(document.querySelector("#adv-region-select")),
    hasPointActions: document.body.innerText.includes("支払い5%ポイント") && document.body.innerText.includes("チェックイン") && document.body.innerText.includes("ポイントガチャ"),
    noDiscoveryCardText: !document.body.innerText.includes("発見カード"),
    hasShioriGuide: document.body.innerText.includes("いよいよ那須の冒険が始まります"),
    hasPrefectures: document.body.innerText.includes("地域別ご縁ガール一覧"),
    hasMissions: document.body.innerText.includes("今日のミッション"),
    noRecommended: !document.body.innerText.includes("おすすめスポット"),
    hasNineTiles: document.body.innerText.includes("9つのご縁をタップ！") && document.querySelectorAll("#adv-nine-tiles-root a.content-button").length === 9,
    firstTileIsPhoto: document.querySelector("#adv-nine-tiles-root a.content-button")?.textContent.includes("ご縁フォト") && !document.querySelector("#adv-nine-tiles-root")?.textContent.includes("GO!!縁マップ"),
    navFixed: getComputedStyle(document.querySelector(".app-bottom")).position === "fixed",
    navCount: document.querySelectorAll(".app-bottom a").length
  })`);
  assert.ok(advCheck.scrollWidth <= advCheck.innerWidth, `第2画面で横スクロール発生: ${advCheck.scrollWidth} > ${advCheck.innerWidth}`);
  assert.equal(advCheck.noGuestName, true, "会員名（冒険者ゲスト）が非表示であること");
  assert.equal(advCheck.hasModeButtons, true, "地元/旅行モード選択ボタンがあること");
  assert.equal(advCheck.hasPointActions, true, "マップの上にチェックイン・支払い5%・ガチャがあること");
  assert.equal(advCheck.noDiscoveryCardText, true, "会員向け画面に「発見カード」が表示されないこと");
  assert.equal(advCheck.hasShioriGuide, true);
  assert.equal(advCheck.hasPrefectures, true, "冒険マップの下に地域別ご縁ガール一覧があること");
  assert.equal(advCheck.hasMissions, true);
  assert.equal(advCheck.noRecommended, true, "おすすめスポットが削除されていること");
  assert.equal(advCheck.hasNineTiles, true, "9つのご縁をタップ！が9件表示されていること");
  assert.equal(advCheck.firstTileIsPhoto, true, "GO!!縁マップが削除され、ご縁フォトが入っていること");
  assert.equal(advCheck.navFixed, true);
  assert.equal(advCheck.navCount, 5);
  console.log("✅ PASS [トップ画像→冒険マップ]: 地域別ご縁ガール一覧・9つのご縁(ご縁フォト)・おすすめ削除 OK");

  // 「🧳 旅行モード」を押すとその場で旅行モード（選択中）に切り替わり宿泊日程フォームが出ることを確認
  await evaluate(`document.querySelector("#adv-mode-travel").click()`);
  await waitFor(`document.querySelector("#adv-mode-travel").textContent.includes("選択中") && Boolean(document.querySelector("#adv-travel-inline-form"))`);
  console.log("✅ PASS [旅行モード切替]: 旅行モード（選択中）＋宿泊日程フォーム即表示 OK");

  // 「← トップへ戻る」を押すと公式トップ画像へ戻ることを確認
  await evaluate(`document.querySelector("#adv-back-to-top").click()`);
  await waitFor(`!document.querySelector("#hunt-title-splash").hidden`);
  console.log("✅ PASS [トップへ戻る]: 公式トップ画像へ正常復帰 OK");

  assert.equal(jsErrors.length, 0, "JSエラー発生: " + jsErrors.join("; "));
  console.log("🎉 360px / 390px / 430px 全レスポンシブ＆実ブラウザ操作検証 PASS（JSエラー0件）！");
} finally {
  try { ws?.close(); } catch {}
  try { chrome.kill(); } catch {}
  server.close();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
}
