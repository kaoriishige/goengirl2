/**
 * Google Veo 3.1 による店舗画像の高品質AI実写動画生成モジュール
 */

import { fal } from "@fal-ai/client";
import fs from "node:fs";
import path from "node:path";

export interface VeoScenePrompt {
  sceneId: string;
  imagePath: string;
  prompt: string;
  aspectRatio?: "9:16" | "16:9";
}

export class GoogleVeoVideoGenerator {
  private isConfigured = false;

  constructor() {
    const apiKey = process.env.FAL_KEY || process.env.FAL_API_KEY;
    if (apiKey) {
      fal.config({ credentials: apiKey });
      this.isConfigured = true;
    }
  }

  /**
   * ローカル画像をアップロードして Veo 3.1 で動画クリップを生成する
   */
  async generateSceneVideo(scene: VeoScenePrompt, outputDir: string): Promise<string> {
    if (!this.isConfigured) {
      throw new Error("FAL_API_KEY (Google Veo 3.1) が設定されていません。");
    }

    if (!fs.existsSync(scene.imagePath)) {
      throw new Error(`入力画像が見つかりません: ${scene.imagePath}`);
    }

    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const outputPath = path.join(outputDir, `veo_${scene.sceneId}.mp4`);
    if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 100000) {
      console.log(`⏩ 既存のVeo 3.1生成動画を利用します: ${outputPath}`);
      return outputPath;
    }

    console.log(`\n🎬 [Google Veo 3.1] シーン生成開始: ${scene.sceneId}`);
    console.log(`📸 入力画像: ${scene.imagePath}`);
    console.log(`📝 プロンプト: ${scene.prompt}`);

    // 1. 画像アップロード
    const imgBuffer = fs.readFileSync(scene.imagePath);
    const mimeType = scene.imagePath.endsWith(".png") ? "image/png" : "image/jpeg";
    const file = new File([imgBuffer], path.basename(scene.imagePath), { type: mimeType });
    
    console.log("⬆️ 画像アップロード中...");
    const uploadedUrl = await fal.storage.upload(file);
    console.log(`✅ アップロード完了: ${uploadedUrl}`);

    // 2. Google Veo 3.1 リクエスト送信
    console.log("⏳ Google Veo 3.1 (fal-ai/veo3.1/image-to-video) で動画生成中...");
    const result: any = await fal.subscribe("fal-ai/veo3.1/image-to-video", {
      input: {
        prompt: scene.prompt,
        image_url: uploadedUrl,
        aspect_ratio: scene.aspectRatio || "9:16"
      },
      logs: true,
      onQueueUpdate: (update) => {
        if (update.status === "IN_PROGRESS") {
          update.logs?.forEach((l: any) => console.log(`   [Veo 3.1] ${l.message}`));
        }
      }
    });

    const videoUrl = result.data?.video?.url || result.data?.url;
    if (!videoUrl) {
      throw new Error(`Veo 3.1 から動画URLが返されませんでした: ${JSON.stringify(result.data)}`);
    }

    console.log(`📥 生成動画ダウンロード中: ${videoUrl}`);
    const res = await fetch(videoUrl);
    const arrayBuffer = await res.arrayBuffer();
    fs.writeFileSync(outputPath, Buffer.from(arrayBuffer));
    console.log(`💾 保存完了: ${outputPath} (${(Buffer.from(arrayBuffer).length / 1024 / 1024).toFixed(2)} MB)`);

    return outputPath;
  }
}
