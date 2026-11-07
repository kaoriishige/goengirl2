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
        'JSON.stringify({text:document.body.innerText.slice(0,200),loaded:window.testMap?.loaded(),center:window.testMap?.getCenter(),zoom:window.testMap?.getZoom(),data:window.testMap?.getSource("stores")?._data,rendered:window.testMap?.queryRenderedFeatures({layers:["spots","clusters"]}).length,sourceFeatures:window.testMap?.querySourceFeatures("stores"),layers:window.testMap?.getStyle().layers.slice(-5),canvas:[window.testMap?.getCanvas().width,window.testMap?.getCanvas().height],project:window.testMap?.project([139.98,36.96])})',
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
  await wait(
    'document.querySelectorAll("#results button").length > 0',
  );
  await wait('document.querySelector(".maplibregl-canvas")');
  if(await evaluate('document.querySelector("#search-controls").hidden')) await evaluate('document.querySelector("#search-toggle").click()');
  assert.equal(await evaluate('document.querySelector("#search-controls").hidden'),false);
  await evaluate('document.querySelector("#search-toggle").click()');
  assert.equal(await evaluate('document.querySelector("#search-controls").hidden'),true);
  assert.equal(await evaluate('document.querySelector("#search-toggle").getAttribute("aria-expanded")'),"false");
  await evaluate('document.querySelector("#search-toggle").click()');
  assert.equal(await evaluate('document.querySelector("#search-controls").hidden'),false);

  await evaluate('import("/goen-map/map.mjs").then(m=>{window.testMapModule=m})');
  await wait('!!window.testMapModule?.map');
  await evaluate('window.testMap=window.testMapModule.map;true');
  await wait(
    'window.testMap.loaded()&&window.testMap.queryRenderedFeatures({layers:["spots","clusters"]}).length>0',
  );
  assert.ok(
    await evaluate('document.querySelectorAll("#results button:not(.facility-result)").length===3'),
  );
  assert.equal(
    await evaluate('document.querySelectorAll("#region option").length'),
    14,
  );
  await evaluate('document.querySelector("#region").value="宮城県";document.querySelector("#region").dispatchEvent(new Event("change"))');
  assert.ok(await evaluate('Array.from(document.querySelector("#municipality").options).some(o=>o.textContent.includes("仙台市"))'));
  await evaluate('document.querySelector("#region").value="栃木県";document.querySelector("#region").dispatchEvent(new Event("change"))');
  assert.ok(await evaluate('Array.from(document.querySelector("#municipality").options).some(o=>o.value==="那須塩原市")'));
  assert.equal(await evaluate('document.querySelector("#view-mode").getAttribute("aria-pressed")'),"true");
  await evaluate('document.querySelector("#view-mode").click()');
  await wait('window.testMap.getPitch()<1');
  await evaluate('document.querySelector("#view-mode").click()');
  await wait('window.testMap.getPitch()>40');
  await wait('window.testMap.queryRenderedFeatures({layers:["landmark-icons"]}).length>0');
  assert.equal(await evaluate('document.querySelectorAll("#municipality-buttons button").length'),4);
  for (const city of ["那須塩原市","大田原市","那須町"]) {
    await evaluate(`Array.from(document.querySelectorAll("#municipality-buttons button")).find(b=>b.textContent===${JSON.stringify(city)}).click()`);
    await wait('window.testMap.loaded()');
    assert.ok(await evaluate(`window.testMap.getSource("landmarks")._data.features.every(f=>f.properties.municipality===${JSON.stringify(city)})`));
    assert.ok(await evaluate('window.testMap.getSource("landmarks")._data.features.length>100'));
  }
  await evaluate('document.querySelector(".address-search").open=true;document.querySelector("#address").value="栃木県那須塩原市共墾社108-2";document.querySelector("#address-form").dispatchEvent(new Event("submit",{cancelable:true}))');
  await wait('document.querySelector("#address-status").textContent.includes("移動しました")||document.querySelector("#address-results button")');
  if(await evaluate('!!document.querySelector("#address-results button")'))await evaluate('document.querySelector("#address-results button").click()');
  await wait('window.testMap.loaded()');
  assert.ok(await evaluate('Math.abs(window.testMap.getCenter().lat-36.962)<0.03'));
  await shot("address-3d");
  await evaluate('document.querySelector(".address-search").open=false');
  await evaluate('document.querySelector("#municipality-buttons button").click();document.querySelector("#store-type").value="landmark";document.querySelector("#store-type").dispatchEvent(new Event("change"));document.querySelector("#search").value="那須どうぶつ王国";document.querySelector("#search-form").dispatchEvent(new Event("submit",{cancelable:true}))');
  await wait('document.querySelectorAll("#results button").length===1');
  await evaluate('document.querySelector("#results button").click()');
  assert.ok(await evaluate('document.querySelector("#store-preview").textContent.includes("一般施設の案内")'));
  assert.ok(await evaluate('!document.querySelector("#store-preview").textContent.includes("チェックイン対象の表示ではありません。チェックイン")'));
  assert.equal(await evaluate('document.querySelectorAll("#store-preview a").length'),1);
  await shot("landmark-preview");
  await evaluate('document.querySelector("#store-preview button").click();document.querySelector("#search").value="";document.querySelector("#store-type").value="";document.querySelector("#store-type").dispatchEvent(new Event("change"))');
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
    await new Promise((r) => setTimeout(r, 1500));
    assert.ok(
      await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),
    );
    await shot(label + "-map");
    await evaluate(
      'document.querySelector("#store-type").value="referral";document.querySelector("#store-type").dispatchEvent(new Event("change"))',
    );
    await wait('document.querySelectorAll("#results button").length===1');
    await evaluate('document.querySelector("#results button").click()');
    await wait('!document.querySelector("#store-preview").hidden');
    assert.ok(
      await evaluate(
        'document.querySelector("#store-preview").textContent.includes("50P")',
      ),
    );
    await new Promise((r) => setTimeout(r, 1800));
    await shot(label + "-preview");
    await evaluate(
      'document.querySelector("#store-preview button").click();document.querySelector("#store-type").value="";document.querySelector("#store-type").dispatchEvent(new Event("change"))',
    );
  }
  await send("Browser.grantPermissions", {
    origin: "http://127.0.0.1:9337",
    permissions: ["geolocation"],
  });
  await send("Emulation.setGeolocationOverride", {
    latitude: 36.96,
    longitude: 139.98,
    accuracy: 10,
  });
  await evaluate('document.querySelector("#locate").click()');
  await wait(
    'document.querySelector("#gps-status").textContent.includes("±10m")',
  );
  await wait('document.querySelector(".gps-marker")');
  await send("Emulation.setGeolocationOverride", {
    latitude: 36.961,
    longitude: 139.981,
    accuracy: 15,
  });
  await wait(
    'document.querySelector("#gps-status").textContent.includes("±15m")',
  );
  assert.equal(await evaluate('document.querySelector("#locate span").textContent'),"◎ 現在地を表示");
  await wait('Math.abs(window.testMap.getCenter().lat-36.961)<0.001');
  assert.ok(await evaluate('document.querySelector(".map-toolbar").getBoundingClientRect().bottom<=document.querySelector("#map").getBoundingClientRect().top'));
  await shot("mobile-gps");
  await evaluate('document.querySelector("#locate").click()');
  await send("Page.reload");
  await wait('document.querySelector("#gps-status").textContent.includes("±15m")');
  await evaluate('import("/goen-map/map.mjs").then(m=>{window.testMapModule=m})');
  await wait('!!window.testMapModule?.map');
  await evaluate('window.testMap=window.testMapModule.map;true');
  await wait('window.testMap && Math.abs(window.testMap.getCenter().lat-36.961)<0.001 && document.querySelector(".gps-marker")');
  await send("Emulation.setGeolocationOverride", {latitude:36.970422,longitude:140.057165,accuracy:10});
  await wait('Math.abs(window.testMap.getCenter().lat-36.970422)<0.0005');
  await wait('window.testMap.queryRenderedFeatures({layers:["official-facility-names"]}).some(f=>f.properties.name.includes("くるる"))');
  await wait('window.testMap.loaded()');
  await shot("mobile-kururu-gps");
  await send("Emulation.setGeolocationOverride", {latitude:36.93320696,longitude:140.0177304,accuracy:10});
  await wait('Math.abs(window.testMap.getCenter().lat-36.93320696)<0.0005');
  await wait('window.testMap.loaded()');
  await wait('window.testMap.queryRenderedFeatures({layers:["official-facility-names"]}).some(f=>f.properties.name.includes("那須ミッドシティホテル"))');
  await wait('new Set(window.testMap.getSource("goen-colorful-buildings")._data.features.map(f=>f.properties.color)).size>=4');
  await wait('window.testMap.queryRenderedFeatures({layers:["goen-colorful-building-3d"]}).length>=4');
  await shot("mobile-midcity-colorful");
  await send("Page.navigate", {
    url: "http://127.0.0.1:9337/goen-map/store.html?id=DEMO_1",
  });
  await wait('document.querySelector("#store-content h1")');
  assert.ok(
    await evaluate('document.querySelector("#checkin-button").disabled'),
  );
  assert.ok(
    await evaluate('document.body.innerText.includes("紹介動画は最大3本")'),
  );
  await shot("mobile-store");
  await send("Page.navigate", {
    url: "http://127.0.0.1:9337/goen-map/cards.html",
  });
  await wait('document.querySelectorAll(".card-grid button").length===3');
  await evaluate('document.querySelector(".card-grid button").click()');
  await wait('document.querySelector("dialog").open');
  await evaluate('document.querySelector("#close-card").click()');
  await send("Page.navigate", {
    url: "http://127.0.0.1:9337/goen-map/manage.html",
  });
  await wait('typeof document.querySelector("#load-sources")?.onclick === "function"');
  await evaluate('document.querySelector("#load-sources").click()');
  await wait('document.querySelectorAll("#sources button").length===3');
  await evaluate(
    '[...document.querySelectorAll("#sources button")].find(x=>x.textContent.includes("DEMO_1")).click()',
  );
  await wait(
    'document.querySelector("#store-form").elements.storeType.value==="referral"',
  );
  await evaluate('document.querySelector("#store-form").requestSubmit()');
  await wait(
    'document.querySelector("#manage-status").textContent.includes("保存しました")',
  );
  await evaluate(
    'const f=document.querySelector("#video-form");f.elements.title.value="ローカル検証動画";f.elements.videoUrl.value="https://goengirl.com/assets/karino-milk-reference-web.mp4";f.requestSubmit()',
  );
  await wait(
    'document.querySelector("#manage-videos").textContent.includes("ローカル検証動画")',
  );
  await evaluate('document.querySelector("#rotate-qr").click()');
  await wait(
    'document.querySelector("#qr-output").textContent.includes("#qr=")',
  );
  await shot("mobile-management");
  await send("Page.navigate", {
    url: "http://127.0.0.1:9337/goen-map/videos.html?id=DEMO_1",
  });
  await wait('document.querySelector("#video-list button")');
  await evaluate('document.querySelector("#video-list button").click()');
  await wait('document.querySelector("#video-list video")?.readyState>=1');
  await evaluate('document.querySelector("#video-list video").play()');
  await wait('document.querySelector("#video-list video").currentTime>0.1');
  await shot("mobile-video");
  await send("Page.navigate", { url: "http://127.0.0.1:9337/goen-map/" });
  await wait(
    'document.querySelectorAll("#results button").length > 0',
  );
  await send("Network.enable");
  await send("Network.setBlockedURLs", {
    urls: ["*tiles.openfreemap.org/styles/liberty*"],
  });
  await send("Page.reload", { ignoreCache: true });
  await wait(
    'document.querySelector("#status")?.textContent.includes("再読み込み")',
  );
  assert.ok(
    await evaluate('document.querySelectorAll("#results button:not(.facility-result)").length===3'),
  );
  await shot("mobile-outage");
  await send("Network.setBlockedURLs", { urls: [] });
  assert.deepEqual(errors, []);
  console.log(
    "PASS: real OpenFreeMap WebGL map, 13-region filter, panel/referral search, preview/detail, 1440/390/320px, simulated GPS updates, disabled live awards, card previews, map outage with working store list; no runtime errors",
  );
  console.log(artifacts);
} finally {
  if (ws?.readyState === 1) {
    await send("Browser.close").catch(() => {});
    ws.close();
  } else chrome.kill();
  await new Promise((r) => server.close(r));
}
