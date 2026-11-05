import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
const root = process.cwd(),
  art = path.join(root, "scratch/touch-review");
fs.mkdirSync(art, { recursive: true });
const after = fs.readFileSync("touch/index.html", "utf8");
assert.equal((after.match(/data-card-preview/g) || []).length, 3);
assert.ok(!after.includes("モーちゃん"));
assert.ok(after.includes("※カード画像はイメージです。"));
assert.ok(after.includes("https://lin.ee/qWDW1wz"));
assert.ok(!after.includes('href="/member/'));
const signupLinks = [...after.matchAll(/<a class="cta" href="([^"]+)"/g)];
assert.equal(signupLinks.length, 6);
assert.ok(signupLinks.every((m) => m[1] === "https://lin.ee/qWDW1wz"));
assert.ok(after.includes("500"));
assert.ok(after.includes("アプリオープンはLINEでお知らせします。"));
assert.ok(
  !/localStorage|sessionStorage|fetch\(|XMLHttpRequest/.test(
    fs.readFileSync("touch/touch.js", "utf8"),
  ),
);
assert.ok(!/100pt|100ポイント|600P/.test(after));
assert.ok(after.includes("只今アプリは準備中"));
assert.ok(after.includes("無料会員は参加できません"));
const logoManifest = JSON.parse(
  fs.readFileSync("touch/logo-source.json", "utf8"),
);
const { createHash } = await import("node:crypto");
assert.equal(
  createHash("sha256")
    .update(fs.readFileSync("assets/touch/goen-app-logo-source.jpg"))
    .digest("hex"),
  logoManifest.sourceSha256,
);
assert.ok(after.includes("goen-app-logo.webp"));
assert.ok(!after.includes("goen-girl-logo.png"));
assert.ok(!after.includes("hero-characters"));
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
};
const server = http.createServer((req, res) => {
  try {
    let pathname = decodeURIComponent(
      new URL(req.url, "http://localhost").pathname,
    );
    if (pathname === "/touch/") pathname += "index.html";
    const file = path.resolve(root, "." + pathname);
    if (
      !file.startsWith(root + path.sep) ||
      !["/touch/", "/assets/"].some((p) => pathname.startsWith(p)) ||
      !fs.existsSync(file) ||
      !fs.statSync(file).isFile()
    ) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": types[path.extname(file)] || "application/octet-stream",
    });
    res.end(fs.readFileSync(file));
  } catch {
    res.writeHead(500);
    res.end();
  }
});
await new Promise((r) => server.listen(9331, "127.0.0.1", r));
const chrome = spawn(
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  [
    "--headless=new",
    "--disable-gpu",
    "--remote-debugging-port=9341",
    "--user-data-dir=" + path.join(os.tmpdir(), "goen-touch-" + Date.now()),
    "http://localhost:9331/touch/",
  ],
  { windowsHide: true, stdio: "ignore" },
);
let socket,
  seq = 0;
const pending = new Map(),
  errors = [];
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq,
      t = setTimeout(() => reject(Error("CDP timeout " + method)), 20000);
    pending.set(id, (msg) => {
      clearTimeout(t);
      msg.error ? reject(Error(msg.error.message)) : resolve(msg.result);
    });
    socket.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => {
  const r = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (r.exceptionDetails) throw Error(r.exceptionDetails.text);
  return r.result.value;
};
const wait = async (condition) => {
  for (let i = 0; i < 100; i++) {
    if (await evaluate(condition)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw Error("Missing UI: " + condition);
};
const shot = async (name) => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(
    path.join(art, name + ".png"),
    Buffer.from(r.data, "base64"),
  );
};
try {
  let pages;
  for (let n = 0; n < 50; n++) {
    try {
      pages = await (await fetch("http://127.0.0.1:9341/json")).json();
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  socket = new WebSocket(
    pages.find((p) => p.type === "page").webSocketDebuggerUrl,
  );
  await new Promise((r) => socket.addEventListener("open", r, { once: true }));
  socket.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      pending.get(m.id)?.(m);
      pending.delete(m.id);
    }
    if (m.method === "Runtime.exceptionThrown")
      errors.push(m.params.exceptionDetails.text);
  });
  await send("Runtime.enable");
  await send("Page.enable");
  await wait(
    'document.querySelector("[data-card-preview]")&&document.querySelector(".hero-art img").complete',
  );
  await evaluate(
    "Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,5000))])",
  );
  for (const [width, height, label] of [
    [1440, 1000, "desktop"],
    [390, 844, "mobile"],
    [320, 740, "narrow"],
  ]) {
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width < 600,
    });
    await evaluate('window.scrollTo({top:0,behavior:"instant"})');
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(
      await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),
      "Page overflow at " + width,
    );
    assert.equal(
      await evaluate('document.querySelectorAll(".hero-art img").length'),
      1,
    );
    await shot(label + "-hero");
    await evaluate(
      'document.querySelector("#cards").scrollIntoView({behavior:"instant",block:"start"})',
    );
    await wait(
      '[...document.querySelectorAll(".card-art img")].every(i=>i.complete&&i.naturalWidth>0)',
    );
    await evaluate(
      'Promise.all([...document.querySelectorAll(".card-art img")].map(i=>i.decode())).then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))',
    );
    await shot(label + "-cards");
    const ratios = await evaluate(
      '[...document.querySelectorAll(".card-art img")].map(i=>({natural:i.naturalWidth/i.naturalHeight,declared:Number(i.getAttribute("width"))/Number(i.getAttribute("height")),fit:getComputedStyle(i).objectFit}))',
    );
    assert.ok(
      ratios.every(
        (x) => x.fit === "contain" && Math.abs(x.natural - x.declared) < 0.003,
      ),
    );
    for (let i = 0; i < 3; i++) {
      await evaluate(
        'document.querySelectorAll("[data-card-preview]")[' + i + "].click()",
      );
      await wait(
        'document.querySelector("#card-preview").open&&document.querySelector("#preview-content img")?.complete',
      );
      assert.ok(await evaluate('document.activeElement.id==="preview-close"'));
      await evaluate(
        'document.querySelector("#preview-content img").decode().then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))',
      );
      if (i === 0 || i === 2) await shot(label + "-preview-" + i);
      await send("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: "Escape",
        code: "Escape",
        windowsVirtualKeyCode: 27,
      });
      await send("Input.dispatchKeyEvent", {
        type: "keyUp",
        key: "Escape",
        code: "Escape",
        windowsVirtualKeyCode: 27,
      });
      await wait('!document.querySelector("#card-preview").open');
      await wait(
        'document.activeElement===document.querySelectorAll("[data-card-preview]")[' +
          i +
          "]",
      );
    }
    if (width < 600) {
      await evaluate(
        'document.querySelector("#card-gallery").scrollLeft=0;document.querySelector("#cards-next").click()',
      );
      await new Promise((r) => setTimeout(r, 600));
      assert.ok(
        await evaluate('document.querySelector("#card-gallery").scrollLeft>0'),
      );
    }
    await evaluate(
      'document.querySelector("#goen-map").scrollIntoView({behavior:"instant",block:"start"})',
    );
    await wait('document.querySelector(".map-poster img").complete');
    await shot(label + "-map");
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS: all six signup CTAs lead to official LINE; preregistration and 500P messaging; three illustrative read-only cards; 1440/390/320px layouts without page overflow; contain proportions, horizontal navigation, all three modal previews, Escape and focus restore; no runtime errors",
  );
  console.log(art);
} finally {
  if (socket?.readyState === 1) {
    await send("Browser.close").catch(() => {});
    socket.close();
  } else chrome.kill();
  await new Promise((r) => server.close(r));
}
