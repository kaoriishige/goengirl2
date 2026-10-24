/**
 * fal.ai を使用した本物のAI動画生成（Image-to-Video）実証テスト
 * 静止画を揺らすのではなく、店舗写真からカメラワーク・空気感・光の反射を伴う実写動画を生成
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fal } from "@fal-ai/client";
import { getFfmpegPath } from "./config.ts";

const apiKey = process.env.FAL_API_KEY || process.env.FAL_KEY;
if (!apiKey) {
  console.error("❌ FAL_API_KEY が設定されていません。");
  process.exit(1);
}

fal.config({
  credentials: apiKey
});

async function runFalRealVideoTest() {
  console.log("======================================================================");
  console.log("🚀 fal.ai 本格動画生成AI（Image-to-Video）実写化テスト開始");
  console.log("======================================================================");

  const rawImagePath = path.resolve("assets/nasu_midcity_exterior.jpg");
  const prepImagePath = path.resolve("scratch/exterior_9_16_for_kling.jpg");

  // 1. 店舗静止画を 9:16 (1080x1920, アスペクト比 0.5625) に事前クロップ
  console.log("📐 [Step 1] 店舗画像を 9:16 (1080x1920) に規格化中...");
  const ffmpeg = getFfmpegPath();
  const prepRes = spawnSync(ffmpeg, [
    "-y", "-i", rawImagePath,
    "-vf", "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920",
    prepImagePath
  ], { encoding: "utf-8" });

  if (prepRes.status !== 0) {
    throw new Error(`FFmpeg 画像前処理失敗: ${prepRes.stderr}`);
  }
  console.log(`✅ 9:16 前処理完了: ${prepImagePath}`);

  // 2. fal.ai ストレージへアップロード
  console.log("☁️ [Step 2] fal.ai クラウドストレージへ画像をアップロード中...");
  const imageBuffer = fs.readFileSync(prepImagePath);
  const imageBlob = new Blob([imageBuffer], { type: "image/jpeg" });
  const uploadedUrl = await fal.storage.upload(imageBlob);
  console.log(`✅ アップロード完了: ${uploadedUrl}`);

  // 3. 動画生成AIの呼び出し (Kling 1.5 または Kling v1 / Luma)
  const prompt = "Cinematic slow zoom in and smooth forward tracking shot of the hotel exterior building, sunny day, clear blue sky, natural light, realistic architectural film footage, 4k ultra high definition";

  console.log("\n🎬 [Step 3] fal.ai Kling Video (Image-to-Video) 呼び出し開始...");
  console.log(`   プロンプト: "${prompt}"`);

  const startTime = Date.now();

  // Kling Video (v1/standard/image-to-video)
  const result: any = await fal.subscribe("fal-ai/kling-video/v1/standard/image-to-video", {
    input: {
      prompt: prompt,
      image_url: uploadedUrl,
      duration: "5",
      aspect_ratio: "9:16"
    },
    logs: true,
    onQueueUpdate: (update) => {
      if (update.status === "IN_PROGRESS" && update.logs) {
        update.logs.map((log: any) => log.message).forEach((msg: string) => console.log(`   [Kling AI] ${msg}`));
      } else if (update.status) {
        console.log(`   [fal.ai ステータス] ${update.status}`);
      }
    }
  });

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n🎉 fal.ai 本格動画生成 成功！ (所要時間: ${elapsed}秒)`);
  console.log("📦 レスポンスデータ:", JSON.stringify(result.data, null, 2));

  const videoUrl = result.data?.video?.url;
  if (!videoUrl) {
    throw new Error("動画URLがレスポンスに含まれていません。");
  }

  // 4. 生成されたMP4をローカルにダウンロード
  console.log("\n⬇️ [Step 4] 生成された実写動画MP4をダウンロード中...");
  const videoRes = await fetch(videoUrl);
  const videoArrayBuffer = await videoRes.arrayBuffer();

  const outputDir = path.resolve("scratch/fal_videos");
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

  const outputPath = path.join(outputDir, "kling_real_hotel_exterior.mp4");
  fs.writeFileSync(outputPath, Buffer.from(videoArrayBuffer));

  const fileSize = fs.statSync(outputPath).size;
  console.log(`\n======================================================================`);
  console.log(`✨ 本物のAI生成動画の保存完了！`);
  console.log(`📁 保存場所: ${outputPath}`);
  console.log(`📊 ファイルサイズ: ${(fileSize / 1024 / 1024).toFixed(2)} MB`);
  console.log(`🌐 元URL: ${videoUrl}`);
  console.log(`======================================================================`);
}

runFalRealVideoTest().catch((err) => {
  console.error("❌ エラー発生:", err);
  process.exit(1);
});
