/**
 * 既存Chromeを閉じずに独立起動する Google Flow 自動化専用ランナー
 */

const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");

const chromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const profileDir = path.resolve(process.cwd(), ".google_flow_env");

if (!fs.existsSync(profileDir)) {
  fs.mkdirSync(profileDir, { recursive: true });
}

const targetUrl = "https://flow.google.com/u/2/project/b6c641c8-fb12-4c67-a340-5158fa77f5f4/edit/d694b6c8-0116-4c45-a4d1-1955d6d7b562";

console.log("======================================================================");
console.log("🚀 Google Flow 専用独立ウィンドウを起動します（既存Chromeはそのまま保持）");
console.log("======================================================================");
console.log("📁 専用プロファイル保存先:", profileDir);
console.log("🌐 対象URL:", targetUrl);
console.log("🔌 デバッグ接続ポート: 9222");
console.log("======================================================================");

const args = [
  `--user-data-dir=${profileDir}`,
  "--remote-debugging-port=9222",
  "--no-first-run",
  "--no-default-browser-check",
  "--start-maximized",
  targetUrl
];

const chromeProcess = spawn(chromePath, args, {
  detached: true,
  stdio: "ignore"
});

chromeProcess.unref();
console.log("✅ 専用ウィンドウを画面に起動しました。");
