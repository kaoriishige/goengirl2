/**
 * 音声合成モジュール（第一候補: VOICEVOX API / フォールバック: OpenAI TTS）
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { VOICEVOX_API_URL, CHARACTERS_CONFIG, getFfmpegPath } from "./config.ts";

/**
 * VOICEVOX Engineの稼働状況をチェック
 */
export async function checkVoicevoxStatus(baseUrl: string = VOICEVOX_API_URL): Promise<{ isOnline: boolean; version?: string }> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1500);

    const res = await fetch(`${baseUrl}/version`, {
      method: "GET",
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (res.ok) {
      const version = await res.text();
      return { isOnline: true, version: version.replace(/"/g, "").trim() };
    }
  } catch {
    // 接続失敗
  }
  return { isOnline: false };
}

/**
 * VOICEVOX API による音声合成 (audio_query -> synthesis)
 */
export async function generateVoicevoxAudio(
  text: string,
  speakerId: number,
  outputPath: string,
  baseUrl: string = VOICEVOX_API_URL
): Promise<void> {
  // 1. audio_query の作成
  const queryUrl = `${baseUrl}/audio_query?text=${encodeURIComponent(text)}&speaker=${speakerId}`;
  const queryRes = await fetch(queryUrl, { method: "POST" });
  if (!queryRes.ok) {
    throw new Error(`VOICEVOX audio_query エラー: ${queryRes.status} ${queryRes.statusText}`);
  }
  const queryJson = await queryRes.json();

  // 2. synthesis で音声合成 (WAVバイナリ)
  const synthUrl = `${baseUrl}/synthesis?speaker=${speakerId}`;
  const synthRes = await fetch(synthUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(queryJson)
  });

  if (!synthRes.ok) {
    throw new Error(`VOICEVOX synthesis エラー: ${synthRes.status} ${synthRes.statusText}`);
  }

  const arrayBuffer = await synthRes.arrayBuffer();
  fs.writeFileSync(outputPath, Buffer.from(arrayBuffer));
}

/**
 * OpenAI TTS による音声合成（フォールバック用）
 */
export async function generateOpenAITTSAudio(
  text: string,
  voice: "nova" | "shimmer" | "alloy" = "nova",
  outputPath: string
): Promise<void> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY が設定されていません");

  const res = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: "tts-1",
      input: text,
      voice: voice,
      response_format: "mp3"
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI TTS エラー (${res.status}): ${errText}`);
  }

  const arrayBuffer = await res.arrayBuffer();
  fs.writeFileSync(outputPath, Buffer.from(arrayBuffer));
}

/**
 * 音声ファイルの再生時間（秒数）をFFmpegで測定
 */
export function getAudioDurationSeconds(audioPath: string): number {
  const ffmpeg = getFfmpegPath();
  try {
    const output = execFileSync(ffmpeg, ["-i", audioPath], {
      encoding: "utf-8",
      stdio: ["pipe", "pipe", "pipe"]
    });
    return parseDurationFromFfmpegOutput(output);
  } catch (err: any) {
    // ffmpeg は -i のみの場合 exit code 1 を返すが、stderr に Duration が含まれる
    const stderr = err.stderr || err.stdout || "";
    return parseDurationFromFfmpegOutput(stderr);
  }
}

function parseDurationFromFfmpegOutput(text: string): number {
  const match = text.match(/Duration:\s*(\d+):(\d+):(\d+\.\d+)/);
  if (match) {
    const hours = parseFloat(match[1]);
    const minutes = parseFloat(match[2]);
    const seconds = parseFloat(match[3]);
    return hours * 3600 + minutes * 60 + seconds;
  }
  return 0;
}

/**
 * 第一候補VOICEVOXで音声を生成。オフライン時はフォールバックを実行。
 */
export async function synthesizeSceneAudio(
  text: string,
  characterId: "karino-milk" | "nasuno-tsutsuji" | "otawara-chika",
  outputPath: string
): Promise<{ method: "voicevox" | "openai-fallback"; durationSeconds: number }> {
  const charConfig = CHARACTERS_CONFIG[characterId] || CHARACTERS_CONFIG["karino-milk"];
  const vvStatus = await checkVoicevoxStatus();

  if (vvStatus.isOnline) {
    console.log(`   [音声合成] 第一候補 VOICEVOX (v${vvStatus.version}) で生成中... [話者ID: ${charConfig.voicevoxSpeakerId}]`);
    await generateVoicevoxAudio(text, charConfig.voicevoxSpeakerId, outputPath);
    const duration = getAudioDurationSeconds(outputPath);
    return { method: "voicevox", durationSeconds: duration };
  } else {
    console.warn(`   ⚠️ [音声合成] VOICEVOX (50021) 未検出のため、フォールバック (OpenAI TTS: ${charConfig.openaiVoice}) で生成します。`);
    await generateOpenAITTSAudio(text, charConfig.openaiVoice, outputPath);
    const duration = getAudioDurationSeconds(outputPath);
    return { method: "openai-fallback", durationSeconds: duration };
  }
}
