import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { makeServer } from "../map_service/server.mjs";
import { MemoryRepository } from "../map_service/repository.mjs";
import { fixture } from "../map_service/fixtures.mjs";
import { createApi } from "../map_service/api.mjs";
import http from "node:http";
import {createMemberApi} from "../member_service/api.mjs";
import {MemoryRepository as MemberRepository} from "../member_service/store.mjs";
const handler=createMemberApi({repo:new MemberRepository(),authenticate:async token=>{if(token!=="test-member")throw Object.assign(Error("Unauthorized"),{status:401});return {sub:"test-user",email_verified:true,email:"test@example.test"};},env:{MEMBER_TALK_ENABLED:"true",OPENAI_API_KEY:"test-only"},talk:async()=>"今日も素敵なご縁を探そう！"});
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,"http://127.0.0.1:9338");
 if(u.pathname.startsWith("/api/member-app")){const chunks=[];for await(const c of req)chunks.push(c);const r=await handler(new Request(u,{method:req.method,headers:req.headers,...(chunks.length?{body:Buffer.concat(chunks)}:{})}));res.writeHead(r.status,Object.fromEntries(r.headers));res.end(await r.text());return;}
 if(u.pathname.startsWith("/api/goen-map")){res.writeHead(503,{"Content-Type":"application/json"});res.end(JSON.stringify({error:"準備中"}));return;}
 if(u.pathname==="/js/firebase_config.js"){res.writeHead(200,{"Content-Type":"text/javascript"});res.end(`let testAuthCallback;const testUser={uid:"test-user",displayName:"テスト会員",email:"test@example.test",getIdToken:async()=>"test-member"};window.GoenFirebase={auth:{onAuthStateChanged(cb){testAuthCallback=cb;setTimeout(()=>cb(testUser),0)},async signOut(){testAuthCallback(null)}}};`);return;}
 let name=decodeURIComponent(u.pathname);if(name.endsWith("/"))name+="index.html";const root=process.cwd(),file=path.resolve(root,"."+name);
 if(!file.startsWith(root+path.sep)||!["/member/","/goen-map/","/assets/","/js/"].some(p=>name.startsWith(p))||!fs.existsSync(file)){res.writeHead(404);res.end();return;}
 const type={".html":"text/html",".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".json":"application/json",".png":"image/png",".jpg":"image/jpeg",".webp":"image/webp"}[path.extname(file)]||"application/octet-stream";res.writeHead(200,{"Content-Type":type});fs.createReadStream(file).pipe(res);
});
await new Promise(r=>server.listen(9338,"127.0.0.1",r));
const artifacts = path.resolve("scratch/goen-map-review");
fs.mkdirSync(artifacts, { recursive: true });
const chrome = spawn(
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  [
    "--headless=new",
    "--enable-unsafe-swiftshader",
    "--use-angle=swiftshader",
    "--remote-debugging-port=9348",
    "--user-data-dir=" + path.join(os.tmpdir(), "goen-map-" + Date.now()),
    "http://127.0.0.1:9338/member/",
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
async function evaluate(expression){const r=await send("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
async function wait(condition){for(let n=0;n<180;n++){if(await evaluate(condition))return;await new Promise(r=>setTimeout(r,150));}throw Error("UI condition: "+condition+" / "+await evaluate("document.body.innerText.slice(0,1000)"));}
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
      pages = await (await fetch("http://127.0.0.1:9348/json")).json();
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
  await wait('document.body.dataset.appReady==="true"');
  await wait('document.querySelector("#home-user").textContent.includes("テスト会員")');
  assert.equal(await evaluate('document.querySelectorAll(".content-button").length'),9);
  for(const [width,height,label]of [[1440,1000,"desktop"],[390,844,"mobile"],[320,740,"narrow"]]){
   await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});await evaluate('location.hash="home"');await new Promise(r=>setTimeout(r,300));
   assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'));await shot("member-home-"+label);
  }
  for(const id of ["map","cards","stamps","hiroba","talk","alarm","wallpaper","gacha","drama"]){
   await evaluate(`document.querySelector('a[data-content="${id}"]').click()`);await wait(`!document.querySelector("#view-${id}").hidden`);
   if(id==="map")await wait('document.querySelector("#member-map-frame").contentDocument?.querySelector(".maplibregl-canvas")');
  }
  await evaluate('location.hash="cards"');await wait('!document.querySelector("#view-cards").hidden');await evaluate('document.querySelector("#card-gallery button").click()');await wait('document.querySelector("#image-dialog").open');await evaluate('document.querySelector("#image-close").click()');
  await evaluate('location.hash="talk"');await wait('!document.querySelector("#view-talk").hidden');
  for(let i=0;i<5;i++){await evaluate(`document.querySelector("#talk-message").value="こんにちは${i}";document.querySelector("#talk-form").dispatchEvent(new Event("submit",{cancelable:true}))`);await wait(`document.querySelectorAll(".chat-bubble.assistant").length===${i+1}`);}
  assert.ok(await evaluate('!document.querySelector("#talk-upgrade").hidden'));
  await evaluate('document.querySelector("#talk-message").value="6回目";document.querySelector("#talk-form").dispatchEvent(new Event("submit",{cancelable:true}))');await wait('document.querySelector("#app-notice").textContent.includes("使い切")');assert.equal(await evaluate('document.querySelectorAll(".chat-bubble.assistant").length'),5);await shot("member-talk-limit");
  await evaluate('location.hash="alarm"');await wait('!document.querySelector("#view-alarm").hidden');
  for(let i=0;i<3;i++){await evaluate(`document.querySelector("#alarm-time").value="07:0${i}";document.querySelector("#alarm-form").dispatchEvent(new Event("submit",{cancelable:true}))`);await wait(`document.querySelectorAll(".alarm-row").length===${i+1}`);}
  await evaluate('document.querySelector("#alarm-form").dispatchEvent(new Event("submit",{cancelable:true}))');await wait('document.querySelector("#app-notice").textContent.includes("登録上限")');assert.equal(await evaluate('document.querySelectorAll(".alarm-row").length'),3);await shot("member-alarm-limit");
  await evaluate('location.hash="plans"');await wait('!document.querySelector("#view-plans").hidden');assert.equal(await evaluate('document.querySelectorAll(".plan-card").length'),3);await shot("member-plans-mobile");
  await evaluate('document.querySelectorAll(".plan-card button")[1].click()');await wait('document.querySelector("#app-notice").textContent.includes("接続準備中")');assert.equal(await evaluate('document.querySelector("#header-plan").textContent'),"無料会員");
  await evaluate('document.querySelector("#login").click()');await wait('document.querySelector("#login").textContent.includes("Google")');assert.equal(await evaluate('document.querySelectorAll(".alarm-row").length'),0);
  assert.deepEqual(errors,[]);console.log("PASS: nine routes, 3 screen widths, image preview, five free talks + blocked sixth, three alarms + blocked fourth, upgrade CTA, no local paid grant, logout clears data; no runtime errors");
} finally {
  if (ws?.readyState === 1) {
    await send("Browser.close").catch(() => {});
    ws.close();
  } else chrome.kill();
  await new Promise((r) => server.close(r));
}
