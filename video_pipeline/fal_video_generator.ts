/**
 * fal.ai Kling Video / MiniMax を使用した店舗静止画の実写動画化モジュール
 * 静止画を揺らすのではなく、3次元カメラワークと自然な光の反射を伴う本物の動画を生成
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fal } from "@fal-ai/client";
import { getFfmpegPath, SCRATCH_DIR } from "./config.ts";

const apiKey = process.env.FAL_API_KEY || process.env.FAL_KEY;
if (apiKey) {
  fal.config({ credentials: apiKey });
}

export interface VideoGenOptions {
  imagePath: string;
  sceneType?: "exterior" | "lobby" | "room" | "food" | "general";
  customPrompt?: string;
  duration?: "5" | "10";
}

/**
 * 画像の内容に応じたシネマティックカメラワークプロンプトを生成
 */
function getPromptForScene(sceneType: string, customPrompt?: string): string {
  if (customPrompt) return customPrompt;

  switch (sceneType) {
    case "exterior":
      return "Cinematic slow zoom in and smooth forward tracking shot of hotel building, sunny blue sky, natural light, realistic architectural film footage, 4k ultra realistic";
    case "lobby":
      return "Smooth gentle camera pan across luxury hotel reception lobby, warm ambient interior lighting, modern cozy interior design, cinematic 4k";
    case "room":
      return "Slow cinematic dolly forward into comfortable hotel guest room, soft clean lighting, inviting atmosphere, realistic interior videography";
    case "food":
      return "Appetizing slow zoom and subtle camera drift around delicious buffet breakfast dishes, gentle steam rising, vibrant natural colors, food documentary style";
    default:
      return "Cinematic smooth forward camera drift, natural lighting, professional high quality 4k videography";
  }
}

/**
 * 店舗静止画を 9:16 (1080x1920) に規格化し、fal.ai Kling Video で実写動画を生成
 */
export async function generateRealSceneVideo(options: VideoGenOptions): Promise<string> {
  const { imagePath, sceneType = "general", customPrompt, duration = "5" } = options;
  const ffmpeg = getFfmpegPath();

  if (!fs.existsSync(imagePath)) {
    throw new Error(`画像が見つかりません: ${imagePath}`);
  }

  // キャッシュ判定（画像とプロンプトのハッシュ）
  const imageBuffer = fs.readFileSync(imagePath);
  const prompt = getPromptForScene(sceneType, customPrompt);
  const cacheKey = crypto.createHash("md5").update(imageBuffer).update(prompt).update(duration).digest("hex");
  const cacheDir = path.join(SCRATCH_DIR, "ai_video_cache");
  if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });

  const cachedVideoPath = path.join(cacheDir, `video_${cacheKey}.mp4`);
  if (fs.existsSync(cachedVideoPath) && fs.statSync(cachedVideoPath).size > 100000) {
    console.log(`   ⚡ [キャッシュ検出] 既存のKling AI実写動画を再利用: ${path.basename(cachedVideoPath)}`);
    return cachedVideoPath;
  }

  // 1. 画像を 9:16 (1080x1920) に事前規格化
  const prepImagePath = path.join(cacheDir, `prep_${cacheKey}.jpg`);
  const prepRes = spawnSync(ffmpeg, [
    "-y", "-i", path.resolve(imagePath),
    "-vf", "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920",
    prepImagePath
  ], { encoding: "utf-8" });

  if (prepRes.status !== 0) {
    throw new Error(`画像前処理失敗: ${prepRes.stderr}`);
  }

  // 2. fal.ai ストレージにアップロード
  console.log(`   ☁️ [fal.ai] 店舗画像をクラウドストレージへアップロード中...`);
  const prepBuffer = fs.readFileSync(prepImagePath);
  const blob = new Blob([prepBuffer], { type: "image/jpeg" });
  const uploadedUrl = await fal.storage.upload(blob);
  console.log(`   ✅ アップロード完了: ${uploadedUrl}`);

  // 3. Kling Video 呼び出し
  console.log(`   🎬 [fal.ai Kling Video] 実写動画を生成中 (プロンプト: "${prompt.slice(0, 40)}...")...`);
  const startTime = Date.now();

  const result: any = await fal.subscribe("fal-ai/kling-video/v1/standard/image-to-video", {
    input: {
      prompt: prompt,
      image_url: uploadedUrl,
      duration: duration,
      aspect_ratio: "9:16"
    },
    logs: true,
    onQueueUpdate: (update) => {
      if (update.status) {
        // 進捗ログ
      }
    }
  });

  const videoUrl = result.data?.video?.url;
  if (!videoUrl) {
    throw new Error("fal.ai レスポンスに動画URLが含まれていません。");
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`   🎉 Kling 実写動画生成完了 (${elapsed}秒) -> ダウンロード中...`);

  // 4. ダウンロードして保存
  const res = await fetch(videoUrl);
  const arrayBuf = await res.arrayBuffer();
  fs.writeFileSync(cachedVideoPath, Buffer.from(arrayBuf));

  return cachedVideoPath;
}
