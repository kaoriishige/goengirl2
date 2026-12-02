#!/usr/bin/env node
/**
 * ご縁ガール 主要4画面（+声優収録）デプロイ前 自動点検・スモークテスト
 *
 * 使い方:
 *   1) ローカルビルド(dist/)の静的・構造・構文チェック:
 *      node test/smoke_4screens_check.mjs
 *   2) プレビューURL / 本番URL への疎通チェックも合わせて実行:
 *      node test/smoke_4screens_check.mjs --url=https://goengirl.com
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const DIST = path.join(ROOT, "dist");

const urlArg = process.argv.find((a) => a.startsWith("--url="));
const LIVE_URL = urlArg ? urlArg.slice("--url=".length).replace(/\/+$/, "") : "";

let passed = 0;
let failed = 0;

function pass(label) {
  passed += 1;
  console.log(`  ✅ PASS: ${label}`);
}

function fail(label, detail = "") {
  failed += 1;
  console.error(`  ❌ FAIL: ${label}${detail ? ` — ${detail}` : ""}`);
}

function assert(cond, label, detail = "") {
  if (cond) pass(label);
  else fail(label, detail);
}

function readDist(relPath) {
  const full = path.join(DIST, relPath);
  if (!fs.existsSync(full)) {
    fail(`${relPath} が dist/ に存在すること`, "ファイルが見つかりません");
    return "";
  }
  return fs.readFileSync(full, "utf8");
}

function checkJsSyntax(relPath) {
  const full = path.join(DIST, relPath);
  if (!fs.existsSync(full)) {
    fail(`JS構文チェック: ${relPath}`, "ファイルが見つかりません");
    return;
  }
  try {
    execFileSync(process.execPath, ["--check", full], { stdio: "pipe" });
    pass(`JS構文チェック: ${relPath}`);
  } catch (err) {
    fail(`JS構文チェック: ${relPath}`, String(err.stderr || err.message).trim());
  }
}

function checkTagBalance(html, relPath, tags) {
  for (const tag of tags) {
    const open = (html.match(new RegExp(`<${tag}(\\s|>)`, "gi")) || []).length;
    const close = (html.match(new RegExp(`</${tag}>`, "gi")) || []).length;
    assert(
      open === close,
      `${relPath}: <${tag}> タグ開閉一致 (${open}/${close})`,
      `open=${open}, close=${close}`
    );
  }
}

console.log("================================================================");
console.log("🛡️  ご縁ガール 主要4画面 デプロイ前 自動点検（スモークテスト）");
console.log("================================================================\n");

// ------------------------------------------------------------------
// 1. 紹介店フォーム (/spot/)
// ------------------------------------------------------------------
console.log("【1】紹介店フォーム (dist/spot/)");
const spotHtml = readDist("spot/index.html");
if (spotHtml) {
  checkTagBalance(spotHtml, "spot/index.html", ["div", "section", "form", "details"]);
  const spotRequiredIds = [
    "reg-map-entrance",
    "reg-map-entrance-portrait",
    "reg-name",
    "reg-address",
    "reg-category",
    "reg-contact-name",
    "reg-contact-email",
    "reg-contact-phone",
    "reg-google-maps-url",
    "reg-instagram-url",
    "reg-official-url",
    "spot-video-omakase",
    "btn-open-video-custom",
    "video-plan-custom-box",
    "reg-url-consent",
  ];
  const missingSpotIds = spotRequiredIds.filter((id) => !spotHtml.includes(`id="${id}"`));
  assert(
    missingSpotIds.length === 0,
    `spot/index.html: 必須入力・操作ID (${spotRequiredIds.length}件) がすべて存在`,
    missingSpotIds.join(", ")
  );
}
checkJsSyntax("spot/spot.js");

// ------------------------------------------------------------------
// 2. 設置店ポータル (/partner/)
// ------------------------------------------------------------------
console.log("\n【2】設置店ポータル (dist/partner/)");
const partnerHtml = readDist("partner/index.html");
if (partnerHtml) {
  const requiredTabs = [
    "dashboard",
    "request",
    "partner-goen-network",
    "partner-spots-list",
    "partner-coupon-manage",
  ];
  for (const tab of requiredTabs) {
    const hasNav = partnerHtml.includes(`data-tab="${tab}"`);
    const hasPane = partnerHtml.includes(`id="tab-${tab}"`);
    assert(hasNav && hasPane, `partner/index.html: タブ「${tab}」のナビボタンと画面ペインが対で存在`);
  }
  assert(
    partnerHtml.includes("js/partner_coupon_manage.js"),
    "partner/index.html: クーポン管理スクリプト (partner_coupon_manage.js) を読み込み済み"
  );
}
const partnerCouponJs = readDist("partner/js/partner_coupon_manage.js");
if (partnerCouponJs) {
  assert(
    partnerCouponJs.includes("window.loadPartnerCouponTab"),
    "partner_coupon_manage.js: タブ起動関数 (window.loadPartnerCouponTab) が公開済み"
  );
}
checkJsSyntax("partner/partner.js");
checkJsSyntax("partner/js/partner_spots_list.js");
checkJsSyntax("partner/js/partner_goen_network.js");
checkJsSyntax("partner/js/partner_coupon_manage.js");
checkJsSyntax("partner/js/partner_token_bootstrap.js");

// ------------------------------------------------------------------
// 3. 運営管理画面 (/admin/)
// ------------------------------------------------------------------
console.log("\n【3】運営管理画面 (dist/admin/)");
const adminHtml = readDist("admin/index.html");
const netMgrJs = readDist("admin/js/goen_network_manager.js");
if (adminHtml) {
  assert(
    adminHtml.includes("map_entrance_photo") && adminHtml.includes("map_entrance_photo_portrait"),
    "admin/index.html: 店舗正面入口写真（横4:3・縦9:16）の表示処理が存在"
  );
}
if (netMgrJs) {
  assert(
    netMgrJs.includes("1. 店舗の正面画像") && netMgrJs.includes("2. 動画の画像"),
    "goen_network_manager.js: 施設カードが「1. 店舗の正面画像」「2. 動画の画像」の2段表示に対応"
  );
  assert(
    netMgrJs.includes("function openSpotDetailModal") || netMgrJs.includes("window.openSpotDetailModal"),
    "goen_network_manager.js: 施設詳細モーダル関数が存在"
  );
}
checkJsSyntax("admin/admin.js");
checkJsSyntax("admin/js/goen_network_manager.js");

// ------------------------------------------------------------------
// 4. 会員アプリ (/member/)
// ------------------------------------------------------------------
console.log("\n【4】会員アプリ (dist/member/)");
const memberHtml = readDist("member/index.html");
const memberAppJs = readDist("member/app.mjs");
if (memberHtml) {
  assert(
    memberHtml.includes("app.mjs"),
    "member/index.html: メインアプリ (app.mjs) を読み込み済み"
  );
  assert(
    memberHtml.includes('id="member-goen-photo-open"') && memberHtml.includes("goen-photo.mjs"),
    "member/index.html: ご縁フォト（AR撮影）ボタンとモジュール (goen-photo.mjs) が存在"
  );
  assert(
    memberHtml.includes('id="stamps-rally-root"') && memberHtml.includes("goen-stamps.mjs"),
    "member/index.html: ご縁スタンプラリーUIとモジュール (goen-stamps.mjs) が存在"
  );
}
if (memberAppJs) {
  assert(
    memberAppJs.includes("/api/tts") && memberAppJs.includes("/api/store-wallpaper"),
    "member/app.mjs: TTS音声APIおよび店舗キャラ画像API連携が存在"
  );
  assert(
    memberAppJs.includes("SpeechRecognition") || memberAppJs.includes("webkitSpeechRecognition"),
    "member/app.mjs: ご縁トークの音声入力機能が存在"
  );
}
checkJsSyntax("member/app.mjs");
checkJsSyntax("member/goen-photo.mjs");
checkJsSyntax("member/goen-stamps.mjs");

// ------------------------------------------------------------------
// 5. 自治体声優収録スタジオ (/voice/)
// ------------------------------------------------------------------
console.log("\n【5】自治体声優収録スタジオ (dist/voice/)");
const voiceHtml = readDist("voice/index.html");
if (voiceHtml) {
  assert(
    voiceHtml.includes('id="check-ai-consent"') && voiceHtml.includes('id="new-talent-consent"'),
    "voice/index.html: AI音声クローン利用許諾チェック（収録前・新規登録の2箇所）が存在"
  );
}
checkJsSyntax("voice/voice.js");

// ------------------------------------------------------------------
// 6. ライブ / プレビューURL 疎通テスト（--url=... 指定時のみ）
// ------------------------------------------------------------------
async function runLiveChecks() {
  if (!LIVE_URL) return;
  console.log(`\n【6】ライブ疎通チェック (${LIVE_URL})`);

  const pagePaths = [
    "/spot/",
    "/partner/",
    "/admin/",
    "/member/",
    "/voice/",
    "/partner/js/partner_coupon_manage.js",
    "/admin/js/goen_network_manager.js",
    "/member/app.mjs",
  ];

  for (const p of pagePaths) {
    try {
      const res = await fetch(`${LIVE_URL}${p}`, { redirect: "follow" });
      assert(res.status === 200, `GET ${p} -> HTTP 200`, `status=${res.status}`);
    } catch (err) {
      fail(`GET ${p}`, err.message);
    }
  }

  // 店舗キャラ・壁紙オーバーライドAPIが正常JSONを返すこと
  try {
    const res = await fetch(`${LIVE_URL}/.netlify/functions/store-wallpaper?type=store-overrides`);
    const data = await res.json().catch(() => ({}));
    assert(
      res.status === 200 && data.ok === true && typeof data.overrides === "object",
      "GET /.netlify/functions/store-wallpaper?type=store-overrides -> HTTP 200 & ok:true",
      `status=${res.status}`
    );
  } catch (err) {
    fail("GET /.netlify/functions/store-wallpaper?type=store-overrides", err.message);
  }

  // クーポン一覧APIが正常JSONを返すこと
  try {
    const res = await fetch(`${LIVE_URL}/api/coupons?action=list`);
    const data = await res.json().catch(() => ({}));
    assert(
      res.status === 200 && data.ok === true,
      "GET /api/coupons?action=list -> HTTP 200 & ok:true",
      `status=${res.status}`
    );
  } catch (err) {
    fail("GET /api/coupons?action=list", err.message);
  }
}

await runLiveChecks();

console.log("\n================================================================");
console.log(`📊 主要4画面 自動点検結果: 成功 ${passed} 件 / 失敗 ${failed} 件`);
console.log("================================================================");

if (failed > 0) {
  process.exit(1);
}
