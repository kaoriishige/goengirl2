/**
 * Downloads フォルダ常時監視＆Google Flow動画即時自動パッケージ化ランナー
 * 
 * ユーザーがGoogle Flowで「720pダウンロード」を押すだけで、
 * システムが自動で検知し、プロのショート動画パッケージを全自動生成する。
 */

import fs from "node:fs";
import path from "node:path";
import { packageFlowVideo } from "../video_pipeline/flow_video_auto_packager.ts";

const downloadsDir = path.join(process.env.USERPROFILE || "C:\\Users\\user", "Downloads");
const processedFiles = new Set<string>();

// 既存のファイルを記録（起動前のファイルはスキップ）
if (fs.existsSync(downloadsDir)) {
  fs.readdirSync(downloadsDir).forEach(f => {
    if (f.endsWith(".mp4")) processedFiles.add(f);
  });
}

console.log("======================================================================");
console.log("👀 【Google Flow ダウンロード自動検知ランナー】 監視開始");
console.log("======================================================================");
console.log(`📂 監視フォルダ: ${downloadsDir}`);
console.log("💡 Google Flow 画面でいつも通り「720pダウンロード」を押してください。");
console.log("   ダウンロードを検知した瞬間、自動でプロ動画パッケージを仕上げます！");
console.log("======================================================================");

// 3秒ごとに監視
setInterval(async () => {
  try {
    if (!fs.existsSync(downloadsDir)) return;
    const files = fs.readdirSync(downloadsDir).filter(f => f.endsWith(".mp4"));

    for (const file of files) {
      if (!processedFiles.has(file)) {
        processedFiles.add(file);
        const fullPath = path.join(downloadsDir, file);

        // ダウンロード中（サイズ変化中）の可能性を考慮して少し待機
        console.log(`\n🔔 新しい動画を検知しました: ${file}`);
        console.log("⏳ ファイル書き込み完了を待機中 (3秒)...");
        await new Promise(r => setTimeout(r, 3000));

        // ファイル名からスポットやキャラクターを自動推定
        let characterId: "karino-milk" | "nasuno-tsutsuji" | "otawara-chika" = "karino-milk";
        if (file.includes("つつじ") || file.includes("tsutsuji")) {
          characterId = "nasuno-tsutsuji";
        } else if (file.includes("ちか") || file.includes("chika")) {
          characterId = "otawara-chika";
        }

        let spotName = file.replace(/\.mp4$/i, "").replace(/[0-9_]/g, "").trim() || "紹介スポット";
        if (file.includes("ホテル")) spotName = "那須ミッドシティホテル";
        if (file.includes("高福寺")) spotName = "高野山真言宗 高福寺";

        console.log(`🚀 自動パッケージ化を実行します: [${spotName}] by ${characterId}`);
        await packageFlowVideo({
          inputVideoPath: fullPath,
          spotName,
          characterId,
          hookTitle: `${spotName}へようこそ！`,
          sceneTitle: spotName,
          narrationText: `${spotName}の素晴らしい魅力をご紹介します。ぜひ素敵なご縁を感じてみてくださいね！`
        });
        console.log(`✨ パッケージ化が完了しました！次の動画を待機中...\n`);
      }
    }
  } catch (err: any) {
    console.error("監視ループ内エラー:", err.message || err);
  }
}, 3000);
