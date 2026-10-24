/**
 * Google Flow 動画自動検知＆即時プロパッケージ化エンジン
 * 
 * ユーザーがGoogle Flowからダウンロードした最高品質動画（720p/1080p）を自動検知し、
 * VOICEVOX音声、見出しテロップ、字幕、冒頭フック、BGMダッキング、
 * SNS投稿文、台本、サムネイルを全自動で合成・納品パッケージ化する。
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { CHARACTERS_CONFIG, getFfmpegPath, DELIVERABLES_DIR, ASSETS_DIR, SCRATCH_DIR } from "./config.ts";
import { synthesizeSceneAudio } from "./audio_generator.ts";

const ffmpeg = getFfmpegPath();
const downloadsDir = path.join(process.env.USERPROFILE || "C:\\Users\\user", "Downloads");

export interface FlowPackageOptions {
  inputVideoPath: string;
  spotName: string;
  characterId: "karino-milk" | "nasuno-tsutsuji" | "otawara-chika";
  hookTitle: string;
  sceneTitle: string;
  narrationText: string;
}

/**
 * 日本語テキストの自動折り返し
 */
function wrapText(text: string, maxLen: number = 16): string {
  if (text.length <= maxLen) return text;
  const lines: string[] = [];
  let rem = text;
  while (rem.length > 0) {
    if (rem.length <= maxLen) {
      lines.push(rem);
      break;
    }
    lines.push(rem.slice(0, maxLen));
    rem = rem.slice(maxLen);
  }
  return lines.join("\n");
}

/**
 * Google Flow動画をプロクオリティのショート動画パッケージに変換
 */
export async function packageFlowVideo(options: FlowPackageOptions): Promise<string> {
  const {
    inputVideoPath,
    spotName,
    characterId,
    hookTitle,
    sceneTitle,
    narrationText
  } = options;

  if (!fs.existsSync(inputVideoPath)) {
    throw new Error(`動画ファイルが見つかりません: ${inputVideoPath}`);
  }

  const timestamp = new Date().toISOString().replace(/[-:T.]/g, "").slice(0, 14);
  const packageDir = path.join(DELIVERABLES_DIR, `完成パッケージ_${spotName}_${characterId}_${timestamp}`);
  fs.mkdirSync(packageDir, { recursive: true });

  console.log("======================================================================");
  console.log(`🎬 【Google Flow動画 プロパッケージ化】 開始`);
  console.log(`🏢 対象スポット: ${spotName}`);
  console.log(`👤 案内キャラクター: ${characterId}`);
  console.log(`📹 元動画: ${inputVideoPath}`);
  console.log(`📁 納品先: ${packageDir}`);
  console.log("======================================================================");

  // 1. 動画の尺とスペックを取得
  const probe = spawnSync(ffmpeg, ["-i", path.resolve(inputVideoPath)], { encoding: "utf-8" });
  const durMatch = probe.stderr.match(/Duration: ([0-9:.]+)/);
  let duration = 30.0;
  if (durMatch) {
    const parts = durMatch[1].split(":");
    duration = parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2]);
  }
  console.log(`⏱️ 動画実尺: ${duration.toFixed(2)}秒`);

  // 2. VOICEVOXでキャラクター音声を合成
  console.log(`🎙️ キャラクター音声合成中 (VOICEVOX)...`);
  const audioPath = path.join(SCRATCH_DIR, `flow_audio_${characterId}.wav`);
  const audioRes = await synthesizeSceneAudio(narrationText, characterId, audioPath);
  console.log(`   ✅ 音声生成完了 (実尺: ${audioRes.durationSeconds.toFixed(2)}秒)`);

  // 3. テキスト素材準備
  const hookFile = path.join(SCRATCH_DIR, "flow_hook.txt");
  fs.writeFileSync(hookFile, wrapText(hookTitle, 12), "utf-8");
  const relHookFile = path.relative(process.cwd(), hookFile).replace(/\\/g, "/");

  const titleFile = path.join(SCRATCH_DIR, "flow_title.txt");
  fs.writeFileSync(titleFile, `📍 ${sceneTitle}`, "utf-8");
  const relTitleFile = path.relative(process.cwd(), titleFile).replace(/\\/g, "/");

  const narrFile = path.join(SCRATCH_DIR, "flow_narr.txt");
  fs.writeFileSync(narrFile, wrapText(narrationText, 16), "utf-8");
  const relNarrFile = path.relative(process.cwd(), narrFile).replace(/\\/g, "/");

  const logoPath = path.resolve(path.join(ASSETS_DIR, "goen-girl-logo-transparent.png"));
  const hasLogo = fs.existsSync(logoPath);

  // 4. フィルタグラフ構築 (1080x1920 縦型ショート動画・プロ装飾)
  let filterGraph = [
    `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1[vbase]`
  ];
  let cur = "vbase";

  if (hasLogo) {
    filterGraph.push(
      `[1:v]scale=460:-1[logo]`,
      `[${cur}][logo]overlay=W-w-50:60[vlogo]`
    );
    cur = "vlogo";
  }

  // 冒頭2秒フック、見出しテロップ、字幕
  const txtFilters = [
    // フック文字 (冒頭2.5秒間、黄色太字)
    `drawtext=fontfile=/Windows/Fonts/meiryo.ttc:textfile='${relHookFile}':fontcolor=yellow:fontsize=64:line_spacing=14:bordercolor=black:borderw=6:box=1:boxcolor=black@0.75:boxborderw=20:x=(w-text_w)/2:y=380:enable='between(t,0,2.5)'`,
    // 見出しテロップ
    `drawtext=fontfile=/Windows/Fonts/meiryo.ttc:textfile='${relTitleFile}':fontcolor=white:fontsize=46:bordercolor=black:borderw=5:box=1:boxcolor=black@0.65:boxborderw=15:x=(w-text_w)/2:y=240`,
    // 下部字幕
    `drawtext=fontfile=/Windows/Fonts/meiryo.ttc:textfile='${relNarrFile}':fontcolor=white:fontsize=42:line_spacing=16:bordercolor=black:borderw=5:box=1:boxcolor=black@0.75:boxborderw=22:x=(w-text_w)/2:y=1450`
  ];

  const fullFilter = `${filterGraph.join(";")};[${cur}]${txtFilters.join(",")}[vout]`;

  const inputArgs = [
    "-i", path.resolve(inputVideoPath)
  ];
  if (hasLogo) {
    inputArgs.push("-loop", "1", "-i", logoPath);
  }
  inputArgs.push("-i", path.resolve(audioPath));

  const bgmPath = path.resolve(path.join(ASSETS_DIR, "bgm_default.mp3"));
  const hasBgm = fs.existsSync(bgmPath);
  if (hasBgm) {
    inputArgs.push("-stream_loop", "-1", "-i", bgmPath);
  }

  // 音声ミックス設定 (ナレーション + BGMダッキング0.15)
  const narrIndex = hasLogo ? "2:a" : "1:a";
  const bgmIndex = hasLogo ? "3:a" : "2:a";
  const audioFilter = hasBgm
    ? `[${bgmIndex}]volume=0.15[bgm];[${narrIndex}][bgm]amix=inputs=2:duration=first:dropout_transition=2[aout]`
    : `[${narrIndex}]volume=1.0[aout]`;

  const combinedFilter = `${fullFilter};${audioFilter}`;

  const finalVideoPath = path.join(packageDir, "01_完成ショート動画.mp4");

  console.log(`🎨 映像・音声・テロップ・BGMの統合レンダリング中...`);
  const renderRes = spawnSync(ffmpeg, [
    "-y",
    ...inputArgs,
    "-filter_complex", combinedFilter,
    "-map", "[vout]",
    "-map", "[aout]",
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-crf", "19",
    "-pix_fmt", "yuv420p",
    "-r", "30",
    "-c:a", "aac",
    "-b:a", "192k",
    "-t", duration.toFixed(3),
    finalVideoPath
  ], { encoding: "utf-8" });

  if (renderRes.status !== 0) {
    throw new Error(`レンダリング失敗: ${renderRes.stderr}`);
  }

  // 5. サムネイル画像抽出 (1.5秒地点)
  const thumbnailPath = path.join(packageDir, "03_公式サムネイル画像.jpg");
  spawnSync(ffmpeg, [
    "-y", "-ss", "00:00:01.500",
    "-i", finalVideoPath,
    "-vframes", "1",
    "-q:v", "2",
    thumbnailPath
  ]);

  // 6. SNS投稿文作成
  const snsText = `【ご縁ガール 地域店舗PRショート動画】
紹介スポット: ${spotName}
案内役: ${CHARACTERS_CONFIG[characterId]?.name || characterId}
動画尺: ${Math.round(duration)}秒（縦型 1080×1920 9:16）

━━━━━━━━━━━━━━━━━━━━━━━━━━
■ Instagram / TikTok / YouTube Shorts 投稿用キャプション
━━━━━━━━━━━━━━━━━━━━━━━━━━
${hookTitle}！✨
今回は歴史と自然が息づく注目のスポット「${spotName}」をご紹介🌸

${narrationText}

ぜひ足を運んで、素敵なご縁を感じてみてね！💫

━━━━━━━━━━━━━━━━━━━━━━━━━━
■ ハッシュタグ
━━━━━━━━━━━━━━━━━━━━━━━━━━
#ご縁ガール #${spotName.replace(/\s+/g, "")} #那須塩原 #地域PR #ショート動画 #ご縁を繋ぐ #看板娘
`;
  fs.writeFileSync(path.join(packageDir, "02_SNS投稿文.txt"), snsText, "utf-8");

  // 7. 台本保存
  const scriptText = `【動画制作台本】
スポット名: ${spotName}
キャラクター: ${CHARACTERS_CONFIG[characterId]?.name || characterId}
冒頭フック: 『${hookTitle}』
見出し: 📍 ${sceneTitle}
ナレーション: 「${narrationText}」
動画尺: ${duration.toFixed(2)}秒
`;
  fs.writeFileSync(path.join(packageDir, "04_台本テキスト.txt"), scriptText, "utf-8");

  const sizeMb = (fs.statSync(finalVideoPath).size / 1024 / 1024).toFixed(2);
  console.log("======================================================================");
  console.log(`🎉 【プロパッケージ完成！】`);
  console.log(`🎬 完成動画: ${finalVideoPath} (${sizeMb} MB)`);
  console.log(`📸 サムネイル: ${thumbnailPath}`);
  console.log(`📝 SNS投稿文: ${path.join(packageDir, "02_SNS投稿文.txt")}`);
  console.log(`📄 台本テキスト: ${path.join(packageDir, "04_台本テキスト.txt")}`);
  console.log("======================================================================");

  return finalVideoPath;
}

// コマンドライン実行時のエントリーポイント
if (require.main === module) {
  const args = process.argv.slice(2);
  const targetFile = args[0] || path.join(downloadsDir, "那須乃つつじ動画.mp4");
  
  packageFlowVideo({
    inputVideoPath: targetFile,
    spotName: "高福寺",
    characterId: "nasuno-tsutsuji",
    hookTitle: "那須の由緒ある名刹へ！",
    sceneTitle: "高野山真言宗 高福寺",
    narrationText: "高野山真言宗の名刹、高福寺に参りました。緑豊かな杉木立に囲まれ、心洗われる穏やかな時間が流れています。"
  }).catch(err => {
    console.error("❌ エラー:", err);
  });
}
