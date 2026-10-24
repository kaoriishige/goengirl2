/**
 * ご縁ガール40秒動画 自動制作システム - 設定モジュール
 */

import path from "node:path";
import fs from "node:fs";

// .env環境変数の自動読み込み
if (fs.existsSync(".env")) {
  process.loadEnvFile(".env");
}

export const PROJECT_ROOT = process.cwd();

export const ASSETS_DIR = path.join(PROJECT_ROOT, "assets");
export const DELIVERABLES_DIR = path.join(PROJECT_ROOT, "deliverables");
export const SCRATCH_DIR = path.join(PROJECT_ROOT, "scratch", "video_pipeline");

// 出力ディレクトリ作成
if (!fs.existsSync(DELIVERABLES_DIR)) fs.mkdirSync(DELIVERABLES_DIR, { recursive: true });
if (!fs.existsSync(SCRATCH_DIR)) fs.mkdirSync(SCRATCH_DIR, { recursive: true });

// VOICEVOX設定
export const VOICEVOX_API_URL = process.env.VOICEVOX_API_URL || "http://127.0.0.1:50021";
export const VOICEVOX_SPEAKER_ID = parseInt(process.env.VOICEVOX_SPEAKER_ID || "2", 10); // 2: 四国めたん ノーマル

// FFmpeg パス検出
const candidateFfmpegPaths = [
  "ffmpeg",
  "C:\\Users\\user\\AppData\\Local\\Programs\\Python\\Python313\\Lib\\site-packages\\imageio_ffmpeg\\binaries\\ffmpeg-win-x86_64-v7.1.exe",
];

export function getFfmpegPath(): string {
  for (const p of candidateFfmpegPaths) {
    if (p === "ffmpeg") {
      try {
        const { execSync } = require("child_process");
        execSync("ffmpeg -version", { stdio: "ignore" });
        return "ffmpeg";
      } catch {
        // continue
      }
    } else if (fs.existsSync(p)) {
      return p;
    }
  }
  return "ffmpeg";
}

// キャラクター設定
export const CHARACTERS_CONFIG = {
  "karino-milk": {
    name: "狩野みるく",
    imagePath: fs.existsSync(path.join(ASSETS_DIR, "karino_milk_clean_transparent.png"))
      ? path.join(ASSETS_DIR, "karino_milk_clean_transparent.png")
      : path.join(ASSETS_DIR, "karino-milk.png"),
    voicevoxSpeakerId: 2, // 四国めたん（ノーマル）
    openaiVoice: "nova" as const,
    themeColor: "#ff3388"
  },
  "nasuno-tsutsuji": {
    name: "那須乃つつじ",
    imagePath: path.join(ASSETS_DIR, "nasuno-tsutsuji-hd.png"),
    voicevoxSpeakerId: 46, // 小夜/SAYO
    openaiVoice: "shimmer" as const,
    themeColor: "#7c3aed"
  },
  "otawara-chika": {
    name: "大俵ちか",
    imagePath: path.join(ASSETS_DIR, "otawara-chika.png"),
    voicevoxSpeakerId: 8, // 春日部つむぎ
    openaiVoice: "alloy" as const,
    themeColor: "#d97706"
  }
};
