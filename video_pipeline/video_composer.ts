/**
 * 本格動画合成エンジン (1080x1920 9:16)
 * AI生成の実写動画背景 + 固定キャラクター画像 + 冒頭2秒文字 + 字幕テロップ + 音声 + BGMダッキング
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { getFfmpegPath, CHARACTERS_CONFIG, ASSETS_DIR, SCRATCH_DIR } from "./config.ts";

/**
 * 日本語テキストを動画画面の幅（1行16文字）に合わせて自動折り返し
 */
function wrapJapaneseText(text: string, maxCharsPerLine: number = 16): string {
  if (text.length <= maxCharsPerLine) return text;
  const lines: string[] = [];
  let remaining = text;
  while (remaining.length > 0) {
    if (remaining.length <= maxCharsPerLine) {
      lines.push(remaining);
      break;
    }
    let splitIdx = maxCharsPerLine;
    const punctuationMatch = remaining.slice(0, maxCharsPerLine + 3).search(/[！!？?、。]/);
    if (punctuationMatch > 10 && punctuationMatch <= maxCharsPerLine + 2) {
      splitIdx = punctuationMatch + 1;
    }
    lines.push(remaining.slice(0, splitIdx));
    remaining = remaining.slice(splitIdx);
  }
  return lines.join("\n");
}

export interface ComposeSceneOptions {
  sceneIndex: number;
  bgVideoPath: string; // Kling AIが生成した本物の実写動画MP4
  audioPath: string;   // ナレーション音声ファイル
  sceneTitle: string;
  narrationText: string;
  hookTitle: string | null;
  characterId: "karino-milk" | "nasuno-tsutsuji" | "otawara-chika";
  durationSeconds: number;
  outputPath: string;
}

/**
 * 1シーンの動画（実写AI背景 + キャラクター + 字幕 + 音声）を生成
 */
export function renderSceneWithRealVideo(options: ComposeSceneOptions): void {
  const {
    sceneIndex,
    bgVideoPath,
    audioPath,
    sceneTitle,
    narrationText,
    hookTitle,
    characterId,
    durationSeconds,
    outputPath
  } = options;

  const ffmpeg = getFfmpegPath();
  const charConfig = CHARACTERS_CONFIG[characterId] || CHARACTERS_CONFIG["karino-milk"];
  const charImgPath = path.resolve(charConfig.imagePath);
  const logoPath = path.resolve(path.join(ASSETS_DIR, "goen-girl-logo-transparent.png"));
  const relScratchDir = path.relative(process.cwd(), SCRATCH_DIR).replace(/\\/g, "/");

  // 1. 字幕・見出し・フックのテキストファイルを生成
  const wrappedNarration = wrapJapaneseText(narrationText, 16);
  const narrTextFile = path.join(SCRATCH_DIR, `sub_scene_${sceneIndex}.txt`);
  fs.writeFileSync(narrTextFile, wrappedNarration, "utf-8");
  const relNarrTextFile = `${relScratchDir}/sub_scene_${sceneIndex}.txt`;

  const titleTextFile = path.join(SCRATCH_DIR, `title_scene_${sceneIndex}.txt`);
  fs.writeFileSync(titleTextFile, `📍 ${sceneTitle}`, "utf-8");
  const relTitleTextFile = `${relScratchDir}/title_scene_${sceneIndex}.txt`;

  let relHookTextFile = "";
  if (hookTitle) {
    const hookFile = path.join(SCRATCH_DIR, `hook_scene_${sceneIndex}.txt`);
    fs.writeFileSync(hookFile, wrapJapaneseText(hookTitle, 12), "utf-8");
    relHookTextFile = `${relScratchDir}/hook_scene_${sceneIndex}.txt`;
  }

  // フィルタグラフ構築:
  // [0:v] Kling実写動画 (1080x1920にスケール & 必要に応じてループまたは尺延長)
  // [1:v] キャラクター画像 (高さ1150px)
  // [2:v] 公式ロゴ (幅460px)
  let filterGraph = [
    `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1[bg]`,
    `[1:v]scale=-1:1150[char]`,
    `[bg][char]overlay=330:770[bg_char]`
  ];

  let currentLayer = "bg_char";

  if (fs.existsSync(logoPath)) {
    filterGraph.push(
      `[2:v]scale=460:-1[logo]`,
      `[${currentLayer}][logo]overlay=W-w-50:60[bg_logo]`
    );
    currentLayer = "bg_logo";
  }

  const textFilters: string[] = [];

  // (A) 冒頭2秒フック文字（シーン1のみ）
  if (hookTitle && relHookTextFile) {
    textFilters.push(
      `drawtext=fontfile=/Windows/Fonts/meiryo.ttc:textfile='${relHookTextFile}':` +
      `fontcolor=yellow:fontsize=64:line_spacing=14:bordercolor=black:borderw=6:` +
      `box=1:boxcolor=black@0.7:boxborderw=20:` +
      `x=(w-text_w)/2:y=420:` +
      `enable='between(t,0,2)'`
    );
  }

  // (B) 見出しテロップ
  textFilters.push(
    `drawtext=fontfile=/Windows/Fonts/meiryo.ttc:textfile='${relTitleTextFile}':` +
    `fontcolor=white:fontsize=46:bordercolor=black:borderw=5:` +
    `box=1:boxcolor=black@0.65:boxborderw=15:` +
    `x=(w-text_w)/2:y=240`
  );

  // (C) ナレーション字幕（画面下部セーフゾーン Y=1450）
  textFilters.push(
    `drawtext=fontfile=/Windows/Fonts/meiryo.ttc:textfile='${relNarrTextFile}':` +
    `fontcolor=white:fontsize=42:line_spacing=16:bordercolor=black:borderw=5:` +
    `box=1:boxcolor=black@0.75:boxborderw=22:` +
    `x=(w-text_w)/2:y=1450`
  );

  const fullFilter = `${filterGraph.join(";")};[${currentLayer}]${textFilters.join(",")}[vout]`;

  const inputArgs = [
    "-stream_loop", "-1", "-t", durationSeconds.toFixed(3), "-i", path.resolve(bgVideoPath),
    "-loop", "1", "-t", durationSeconds.toFixed(3), "-i", charImgPath
  ];

  if (fs.existsSync(logoPath)) {
    inputArgs.push("-loop", "1", "-t", durationSeconds.toFixed(3), "-i", logoPath);
  }

  inputArgs.push("-i", path.resolve(audioPath));

  const audioInputIndex = fs.existsSync(logoPath) ? "3:a" : "2:a";

  const cmdArgs = [
    "-y",
    ...inputArgs,
    "-filter_complex", fullFilter,
    "-map", "[vout]",
    "-map", audioInputIndex,
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-crf", "20",
    "-pix_fmt", "yuv420p",
    "-r", "30",
    "-c:a", "aac",
    "-b:a", "192k",
    "-af", `apad=whole_dur=${durationSeconds.toFixed(3)}`,
    "-shortest",
    outputPath
  ];

  const res = spawnSync(ffmpeg, cmdArgs, { encoding: "utf-8" });
  if (res.status !== 0) {
    throw new Error(`FFmpeg シーン動画合成失敗: ${res.stderr}`);
  }
}

export interface ComposeOmniHumanOptions {
  sceneIndex: number;
  omniVideoPath: string; // OmniHumanが生成した1080p動画
  audioPath: string;     // 高品質ナレーション音声ファイル
  sceneTitle: string;
  narrationText: string;
  hookTitle: string | null;
  durationSeconds: number;
  outputPath: string;
}

/**
 * OmniHuman 1.5 動画にテロップ・字幕・公式ロゴを合成
 */
export function renderSceneWithOmniHumanVideo(options: ComposeOmniHumanOptions): void {
  const {
    sceneIndex,
    omniVideoPath,
    audioPath,
    sceneTitle,
    narrationText,
    hookTitle,
    durationSeconds,
    outputPath
  } = options;

  const ffmpeg = getFfmpegPath();
  const logoPath = path.resolve(path.join(ASSETS_DIR, "goen-girl-logo-transparent.png"));
  const relScratchDir = path.relative(process.cwd(), SCRATCH_DIR).replace(/\\/g, "/");

  // 1. テキストファイルの作成
  const wrappedNarration = wrapJapaneseText(narrationText, 16);
  const narrTextFile = path.join(SCRATCH_DIR, `sub_omni_${sceneIndex}.txt`);
  fs.writeFileSync(narrTextFile, wrappedNarration, "utf-8");
  const relNarrTextFile = `${relScratchDir}/sub_omni_${sceneIndex}.txt`;

  const titleTextFile = path.join(SCRATCH_DIR, `title_omni_${sceneIndex}.txt`);
  fs.writeFileSync(titleTextFile, `📍 ${sceneTitle}`, "utf-8");
  const relTitleTextFile = `${relScratchDir}/title_omni_${sceneIndex}.txt`;

  let relHookTextFile = "";
  if (hookTitle) {
    const hookFile = path.join(SCRATCH_DIR, `hook_omni_${sceneIndex}.txt`);
    fs.writeFileSync(hookFile, wrapJapaneseText(hookTitle, 12), "utf-8");
    relHookTextFile = `${relScratchDir}/hook_omni_${sceneIndex}.txt`;
  }

  // 2. フィルタグラフ構築
  let filterGraph = [
    `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1[base]`
  ];
  let currentLayer = "base";

  if (fs.existsSync(logoPath)) {
    filterGraph.push(
      `[1:v]scale=460:-1[logo]`,
      `[${currentLayer}][logo]overlay=W-w-50:60[base_logo]`
    );
    currentLayer = "base_logo";
  }

  const textFilters: string[] = [];

  // (A) 冒頭2秒フック文字（シーン1のみ）
  if (hookTitle && relHookTextFile) {
    textFilters.push(
      `drawtext=fontfile=/Windows/Fonts/meiryo.ttc:textfile='${relHookTextFile}':` +
      `fontcolor=yellow:fontsize=64:line_spacing=14:bordercolor=black:borderw=6:` +
      `box=1:boxcolor=black@0.7:boxborderw=20:` +
      `x=(w-text_w)/2:y=420:` +
      `enable='between(t,0,2)'`
    );
  }

  // (B) 見出しテロップ
  textFilters.push(
    `drawtext=fontfile=/Windows/Fonts/meiryo.ttc:textfile='${relTitleTextFile}':` +
    `fontcolor=white:fontsize=46:bordercolor=black:borderw=5:` +
    `box=1:boxcolor=black@0.65:boxborderw=15:` +
    `x=(w-text_w)/2:y=240`
  );

  // (C) ナレーション字幕（画面下部セーフゾーン Y=1450）
  textFilters.push(
    `drawtext=fontfile=/Windows/Fonts/meiryo.ttc:textfile='${relNarrTextFile}':` +
    `fontcolor=white:fontsize=42:line_spacing=16:bordercolor=black:borderw=5:` +
    `box=1:boxcolor=black@0.75:boxborderw=22:` +
    `x=(w-text_w)/2:y=1450`
  );

  const fullFilter = `${filterGraph.join(";")};[${currentLayer}]${textFilters.join(",")}[vout]`;

  const inputArgs = [
    "-i", path.resolve(omniVideoPath)
  ];

  if (fs.existsSync(logoPath)) {
    inputArgs.push("-loop", "1", "-t", durationSeconds.toFixed(3), "-i", logoPath);
  }

  // 音声は高品質なオリジナルナレーション音声を使用
  inputArgs.push("-i", path.resolve(audioPath));
  const audioInputIndex = fs.existsSync(logoPath) ? "2:a" : "1:a";

  const cmdArgs = [
    "-y",
    ...inputArgs,
    "-filter_complex", fullFilter,
    "-map", "[vout]",
    "-map", audioInputIndex,
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-crf", "20",
    "-pix_fmt", "yuv420p",
    "-r", "30",
    "-c:a", "aac",
    "-b:a", "192k",
    "-t", durationSeconds.toFixed(3),
    outputPath
  ];

  const res = spawnSync(ffmpeg, cmdArgs, { encoding: "utf-8" });
  if (res.status !== 0) {
    throw new Error(`FFmpeg OmniHumanシーン合成失敗: ${res.stderr}`);
  }
}


/**
 * 複数シーン動画を1本に結合し、BGMを追加
 */
export function concatenateAndAddBgm(
  sceneVideoPaths: string[],
  bgmPath: string | null,
  finalOutputPath: string
): void {
  const ffmpeg = getFfmpegPath();
  const concatListPath = path.join(SCRATCH_DIR, "concat_list.txt");
  const tempCombinedVideo = path.join(SCRATCH_DIR, "temp_combined_no_bgm.mp4");

  const lines = sceneVideoPaths.map((p) => `file '${path.resolve(p).replace(/\\/g, "/")}'`).join("\n");
  fs.writeFileSync(concatListPath, lines, "utf-8");

  // 1. 各シーンをまず結合
  const concatRes = spawnSync(ffmpeg, [
    "-y", "-f", "concat", "-safe", "0",
    "-i", concatListPath,
    "-c", "copy",
    tempCombinedVideo
  ], { encoding: "utf-8" });

  if (concatRes.status !== 0) {
    throw new Error(`結合失敗: ${concatRes.stderr}`);
  }

  // 2. BGMが存在すれば音量調整（0.18）してナレーションとミックス
  if (bgmPath && fs.existsSync(bgmPath)) {
    const mixRes = spawnSync(ffmpeg, [
      "-y",
      "-i", tempCombinedVideo,
      "-stream_loop", "-1", "-i", path.resolve(bgmPath),
      "-filter_complex", "[1:a]volume=0.18[bgm];[0:a][bgm]amix=inputs=2:duration=first:dropout_transition=2[aout]",
      "-map", "0:v",
      "-map", "[aout]",
      "-c:v", "copy",
      "-c:a", "aac",
      "-b:a", "192k",
      finalOutputPath
    ], { encoding: "utf-8" });

    if (mixRes.status !== 0) {
      console.warn("BGM合成に失敗したため、BGMなし動画を保存します:", mixRes.stderr);
      fs.copyFileSync(tempCombinedVideo, finalOutputPath);
    }
  } else {
    fs.copyFileSync(tempCombinedVideo, finalOutputPath);
  }
}
