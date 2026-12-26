#!/usr/bin/env node
/**
 * ご縁ガール Git pre-push 物理ブロックガード
 *
 * 1. ローカルに未コミットの変更（modified / untracked）が1件でも残っていれば git push を強制拒否
 *    （未コミットの本番最新版を置き去りにして Netlify 自動デプロイで先祖返りさせる事故を物理防止）
 * 2. 最適状態ロック（baseline.lock.json）と1バイトでもズレていれば git push を強制拒否
 */

import { execSync, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

console.log("================================================================");
console.log("🛡️  ご縁ガール pre-push 物理保護ガード実行中...");
console.log("================================================================");

// 1. 未コミット変更・未追跡ファイル残存チェック
const statusOut = execSync("git status --porcelain", {
  cwd: ROOT,
  encoding: "utf8"
}).trim();

if (statusOut.length > 0) {
  console.error("\n🚨 【git push 強制停止】ローカルに未コミットの変更が残っています！");
  console.error("未コミットを残したまま部分プッシュすると、Netlify自動デプロイで本番ページが古い版へ先祖返りする危険があります。\n");
  console.error(statusOut);
  console.error("\n対処: 未コミットの変更をすべて確認・整理（コミットまたは取り消し）してから再度プッシュしてください。");
  process.exit(1);
}

console.log("✅ PASS: 未コミット残存なし（作業ツリーはクリーンです）");

// 2. 最適状態ハッシュロック検証
const verify = spawnSync(process.execPath, [path.join(__dirname, "baseline_lock.mjs"), "verify"], {
  cwd: ROOT,
  stdio: "inherit"
});

if (verify.status !== 0) {
  console.error("\n🚨 【git push 強制停止】最適状態ロック違反のためプッシュを中止しました。");
  process.exit(verify.status || 1);
}

// 3. 最新ソースを dist/ へビルドした上で店舗管理ページ（partner/）実ブラウザ全操作検証を実行
const buildRes = spawnSync(process.execPath, [path.join(__dirname, "build_frontend.js")], {
  cwd: ROOT,
  stdio: "ignore"
});

if (buildRes.status !== 0) {
  console.error("\n🚨 【git push 強制停止】フロントエンドビルドに失敗したためプッシュを中止しました。");
  process.exit(buildRes.status || 1);
}

const browserCheck = spawnSync(
  process.execPath,
  [path.join(ROOT, "test", "partner_browser_e2e_test.mjs")],
  { cwd: ROOT, stdio: "inherit" }
);

if (browserCheck.status !== 0) {
  console.error("\n🚨 【git push 強制停止】店舗管理ページ(partner/)の実ブラウザ自動検証でエラーまたはフリーズを検知したためプッシュを中止しました。");
  process.exit(browserCheck.status || 1);
}

console.log("✅ pre-push 物理保護ガード全項目クリア。プッシュを許可します。");
