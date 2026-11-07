import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { makeServer } from "../map_service/server.mjs";
import { MemoryRepository } from "../map_service/repository.mjs";
import { fixture } from "../map_service/fixtures.mjs";
import { createApi } from "../map_service/api.mjs";
const repo = new MemoryRepository(fixture()),
  handler = createApi({
    repo,
    localDemo: true,
    authenticate: async () => ({
      sub: "local-test-admin",
      email: "goengirl.ipc@gmail.com",
      email_verified: true,
      firebase: { sign_in_provider: "google.com" },
    }),
  }),
  server = makeServer({ repo, handler, serveStatic: true });
await new Promise((r) => server.listen(9337, "127.0.0.1", r));
const artifacts = path.resolve("scratch/goen-map-review");
fs.mkdirSync(artifacts, { recursive: true });
const chrome = spawn(
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  [
    "--headless=new",
    "--enable-unsafe-swiftshader",
    "--use-angle=swiftshader",
    "--remote-debugging-port=9347",
    "--user-data-dir=" + path.join(os.tmpdir(), "goen-map-" + Date.now()),
    "http://127.0.0.1:9337/goen-map/",
  ],
  { windowsHide: true, stdio: "ignore" },
);
let ws,
  seq = 0;
const pending = new Map(),
  errors = [];
async function send(method, params = {}) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Timeout " + method)), 30000);
    pending.set(id, (msg) => {
      clearTimeout(timer);
      msg.error ? reject(Error(msg.error.message)) : resolve(msg.result);
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const r = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true,
  });
  if (r.exceptionDetails)
    throw Error(
      r.exceptionDetails.exception?.description || r.exceptionDetails.text,
    );
  return r.result.value;
}
async function wait(condition) {
  for (let n = 0; n < 150; n++) {
    if (await evaluate(condition)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw Error(
    "UI condition: " +
      condition +
      " / " +
      (await evaluate(
        'JSON.stringify({text:document.body.innerText.slice(0,100),loaded:window.testMap?.loaded(),center:window.testMap?.getCenter(),zoom:window.testMap?.getZoom(),data:window.testMap?.getSource("stores")?._data,rendered:window.testMap?.queryRenderedFeatures({layers:["spots","clusters"]}).length,sourceFeatures:window.testMap?.querySourceFeatures("stores"),layers:window.testMap?.getStyle().layers.slice(-5),canvas:[window.testMap?.getCanvas().width,window.testMap?.getCanvas().height],project:window.testMap?.project([139.98,36.96])})',
      )),
  );
}
async function shot(name) {
  const r = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(
    path.join(artifacts, name + ".png"),
    Buffer.from(r.data, "base64"),
  );
}
try {
  let pages;
  for (let n = 0; n < 50; n++) {
    try {
      pages = await (await fetch("http://127.0.0.1:9347/json")).json();
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  ws = new WebSocket(pages.find((p) => p.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      pending.get(m.id)?.(m);
      pending.delete(m.id);
    }
    if (m.method === "Runtime.exceptionThrown")
      errors.push(m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error")
      console.log(
        "Browser error",
        JSON.stringify(m.params.args.map((x) => x.value || x.description)),
      );
  });
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await wait('document.querySelector("#status")?.textContent.includes("あなたの位置")');
  await evaluate('import("/goen-map/map.mjs").then(m=>{window.testMap=m.map;return true})');
  await wait('window.testMap.loaded()');
  assert.equal(await evaluate('getComputedStyle(document.querySelector("#search-form")).display'),"none");
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".filters")).display'),"none");
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".address-search")).display'),"none");
  await send("Browser.grantPermissions",{origin:"http://127.0.0.1:9337",permissions:["geolocation"]});
  await send("Emulation.setGeolocationOverride",{latitude:36.96,longitude:139.98,accuracy:10});
  await evaluate('document.querySelector("#locate").click()');
  await wait('document.querySelector(".gps-walker")');
  assert.ok(await evaluate('!document.querySelector(".gps-walker").classList.contains("walking")'));
  await new Promise(r=>setTimeout(r,700));
  await send("Emulation.setGeolocationOverride",{latitude:36.961,longitude:139.981,accuracy:10});
  await wait('document.querySelector(".gps-walker.walking")');
  await wait('window.testMap.getCenter().lat>36.9608');
  await shot("gps-walking-mobile");
  await send("Emulation.setGeolocationOverride",{latitude:36.961001,longitude:139.981001,accuracy:10});
  await wait('!document.querySelector(".gps-walker").classList.contains("walking")');
  await evaluate('document.querySelector("#locate").click()');
  assert.ok(await evaluate('!document.querySelector(".gps-walker").classList.contains("walking")'));
  await shot("gps-idle-mobile");
  for(const width of [320,1440]){await send("Emulation.setDeviceMetricsOverride",{width,height:900,deviceScaleFactor:1,mobile:width<600});await new Promise(r=>setTimeout(r,300));assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'));}
  assert.deepEqual(errors,[]);console.log("PASS: searches hidden, GPS idle/walking/stop animation and map following, 320/390/1440px without overflow");
} finally {
  if (ws?.readyState === 1) {
    await send("Browser.close").catch(() => {});
    ws.close();
  } else chrome.kill();
  await new Promise((r) => server.close(r));
}
