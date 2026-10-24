/**
 * ByteDance OmniHuman 1.5 によるキャラクターリップシンク動画生成モジュール
 * 店舗画像＋キャラクター立ち絵＋VOICEVOX音声を入力とし、
 * 音声に合わせて自然に口パク・表情変化・身振りが動く1080p動画を生成
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fal } from "@fal-ai/client";
import { SCRATCH_DIR, CHARACTERS_CONFIG, ASSETS_DIR } from "./config.ts";

const apiKey = process.env.FAL_API_KEY || process.env.FAL_KEY;
if (apiKey) {
  fal.config({ credentials: apiKey });
}

export interface OmniHumanSceneOptions {
  sceneIndex: number;
  bgImagePath: string;      // 店舗画像パス
  audioPath: string;        // ナレーション音声ファイルパス (wav/mp3)
  characterId: "karino-milk" | "nasuno-tsutsuji" | "otawara-chika";
  prompt?: string;          // 動作プロンプト
  useMooChan?: boolean;     // モーちゃんを同伴させるか
  outputPath?: string;      // 出力動画パス
}

/**
 * 店舗画像とキャラクターを1080x1920で合成した静止画を作成
 */
export function createCompositeImage(
  bgImagePath: string,
  characterId: string,
  useMooChan: boolean,
  outputCompositePath: string
): string {
  const charConfig = CHARACTERS_CONFIG[characterId] || CHARACTERS_CONFIG["karino-milk"];
  const charImgPath = path.resolve(charConfig.imagePath);
  const mooImgPath = path.resolve(path.join(ASSETS_DIR, "moo_chan_clean_transparent.png"));
  const compositePy = path.resolve(path.join(process.cwd(), "video_pipeline", "image_composite.py"));

  const pyArgs = [
    compositePy,
    "--bg", path.resolve(bgImagePath),
    "--char", charImgPath,
    "--output", path.resolve(outputCompositePath)
  ];

  if (useMooChan && fs.existsSync(mooImgPath)) {
    pyArgs.push("--moo", mooImgPath);
  }

  const res = spawnSync("python", pyArgs, { encoding: "utf-8" });
  if (res.status !== 0) {
    throw new Error(`画像合成失敗: ${res.stderr || res.stdout}`);
  }

  return outputCompositePath;
}

/**
 * OmniHuman 1.5 でシーンのリップシンク動画を生成
 */
export async function generateOmniHumanSceneVideo(options: OmniHumanSceneOptions): Promise<string> {
  const {
    sceneIndex,
    bgImagePath,
    audioPath,
    characterId,
    prompt: customPrompt,
    useMooChan = true,
    outputPath: specifiedOutputPath
  } = options;

  if (!fs.existsSync(bgImagePath)) {
    throw new Error(`店舗画像が見つかりません: ${bgImagePath}`);
  }
  if (!fs.existsSync(audioPath)) {
    throw new Error(`音声ファイルが見つかりません: ${audioPath}`);
  }

  // 1. キャッシュ判定
  const bgBuf = fs.readFileSync(bgImagePath);
  const audioBuf = fs.readFileSync(audioPath);
  const cacheKey = crypto
    .createHash("md5")
    .update(bgBuf)
    .update(audioBuf)
    .update(characterId)
    .update(useMooChan ? "moo" : "single")
    .digest("hex");

  const cacheDir = path.join(SCRATCH_DIR, "omnihuman_cache");
  if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });

  const cachedVideoPath = path.join(cacheDir, `omni_${cacheKey}.mp4`);
  const finalVideoPath = specifiedOutputPath || path.join(SCRATCH_DIR, `omni_scene_${sceneIndex}.mp4`);

  if (fs.existsSync(cachedVideoPath) && fs.statSync(cachedVideoPath).size > 100000) {
    console.log(`   ⚡ [キャッシュ検出] 既存のOmniHuman動画を再利用: ${path.basename(cachedVideoPath)}`);
    fs.copyFileSync(cachedVideoPath, finalVideoPath);
    return finalVideoPath;
  }

  // 2. 店舗画像＋キャラクター合成画像の作成
  const compositeImagePath = path.join(cacheDir, `comp_${cacheKey}.png`);
  if (!fs.existsSync(compositeImagePath)) {
    console.log(`   🎨 [画像合成] 店舗写真に ${characterId} を合成中...`);
    createCompositeImage(bgImagePath, characterId, useMooChan, compositeImagePath);
  }

  // 3. fal.ai ストレージに画像と音声をアップロード
  console.log(`   ☁️ [fal.ai] 合成画像と音声をアップロード中...`);
  const compBuf = fs.readFileSync(compositeImagePath);
  const imgBlob = new Blob([compBuf], { type: "image/png" });
  const imageUrl = await fal.storage.upload(imgBlob);

  const audioUploadBuf = fs.readFileSync(audioPath);
  const isMp3 = audioPath.endsWith(".mp3");
  const audioBlob = new Blob([audioUploadBuf], { type: isMp3 ? "audio/mpeg" : "audio/wav" });
  const audioUrl = await fal.storage.upload(audioBlob);

  console.log(`   ✅ アップロード完了 (画像: ${imageUrl.slice(0, 30)}..., 音声: ${audioUrl.slice(0, 30)}...)`);

  // 4. プロンプト生成
  const prompt = customPrompt || (
    useMooChan
      ? "The cute anime girl Karino Milk speaks energetically to the camera, precise natural lip-sync with Japanese speech, expressive cheerful smile, head tilting slightly, while the cute cow mascot Moo-chan next to her is cute and lively in the hotel atmosphere."
      : "The cute anime girl speaks warmly to the camera, precise natural lip-sync with Japanese speech, lively facial expressions and subtle head and body motion."
  );

  // 5. OmniHuman 1.5 呼び出し
  console.log(`   🎬 [OmniHuman 1.5] リップシンク動画生成リクエスト送信中...`);
  const startTime = Date.now();

  const result: any = await fal.subscribe("fal-ai/bytedance/omnihuman/v1.5", {
    input: {
      image_url: imageUrl,
      audio_url: audioUrl,
      prompt: prompt,
      resolution: "1080p",
      turbo_mode: false
    },
    logs: true,
    onQueueUpdate: (update) => {
      if (update.status === "IN_PROGRESS" && update.logs?.length) {
        const lastLog = update.logs[update.logs.length - 1];
        if (lastLog?.message) {
          console.log(`      [OmniHuman] ${lastLog.message}`);
        }
      }
    }
  });

  const videoUrl = result.data?.video?.url || result.data?.url;
  if (!videoUrl) {
    throw new Error(`OmniHuman 動画生成失敗: ${JSON.stringify(result.data)}`);
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`   🎉 OmniHuman 動画生成完了 (${elapsed}秒) -> ダウンロード中...`);

  // 6. ダウンロードと保存
  const res = await fetch(videoUrl);
  const arrayBuf = await res.arrayBuffer();
  fs.writeFileSync(cachedVideoPath, Buffer.from(arrayBuf));
  fs.copyFileSync(cachedVideoPath, finalVideoPath);

  return finalVideoPath;
}
