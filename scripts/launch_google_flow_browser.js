/**
 * Google Flow 自動化用：永続ログインセッション設定スクリプト
 * 
 * ユーザーが一度だけログインを完了し、そのセッション（Cookie・ログイン情報）を
 * .google_flow_profile フォルダに永続保存するためのブラウザ起動ランナー
 */

const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");

const chromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const profileDir = path.resolve(process.cwd(), ".google_flow_profile");

if (!fs.existsSync(profileDir)) {
  fs.mkdirSync(profileDir, { recursive: true });
}

// ユーザーから提示された Google Flow プロジェクトURL
const targetUrl = "https://flow.google.com/u/2/project/b6c641c8-fb12-4c67-a340-5158fa77f5f4/edit/d694b6c8-0116-4c45-a4d1-1955d6d7b562";

console.log("======================================================================");
console.log("🚀 Google Flow 専用ブラウザ（セッション永続化モード）を起動します");
console.log("======================================================================");
console.log("📁 保存先プロファイル:", profileDir);
console.log("🌐 接続先URL:", targetUrl);
console.log("👤 対象アカウント: tasirommf@gmail.com");
console.log("----------------------------------------------------------------------");
console.log("💡 【ログイン手順】");
console.log("1. 開いたChromeウィンドウで tasirommf@gmail.com でログインしてください。");
console.log("2. Google Flow のプロジェクト画面が表示されれば準備完了です！");
console.log("3. ログイン完了後は、このウィンドウを開いたままにするか、閉じていただいて構いません。");
console.log("   （ログイン状態は .google_flow_profile に自動保存されます）");
console.log("======================================================================");

const args = [
  `--user-data-dir=${profileDir}`,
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
console.log("✅ Chromeブラウザを起動しました。画面をご確認ください。");
