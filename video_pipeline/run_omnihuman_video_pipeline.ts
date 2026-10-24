/**
 * ご縁ガール 40秒ショート動画 自動制作システム
 * 【ByteDance OmniHuman 1.5 完全統合パイプライン】
 * 
 * 店舗静止画 ＋ キャラクター立ち絵 ＋ VOICEVOX対話音声を
 * OmniHuman 1.5 に連携し、キャラクターが自然に口パク・表情変化・身振りで喋る
 * 40秒の地上波クオリティ縦型ショート動画（字幕・テロップ・BGM・ロゴ付き）を全自動生成
 */

import path from "node:path";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { generateScript } from "./script_generator.ts";
import { synthesizeSceneAudio } from "./audio_generator.ts";
import { generateOmniHumanSceneVideo } from "./omnihuman_generator.ts";
import { renderSceneWithOmniHumanVideo, concatenateAndAddBgm } from "./video_composer.ts";
import { DELIVERABLES_DIR, SCRATCH_DIR, ASSETS_DIR, getFfmpegPath } from "./config.ts";
import type { ShopInput, AudioSceneResult } from "./types.ts";

async function main() {
  console.log("======================================================================");
  console.log("🌟 ご縁ガール 40秒ショート動画 自動制作システム");
  console.log("🎬 【ByteDance OmniHuman 1.5】完全統合版パイプライン");
  console.log("======================================================================");

  const startTime = Date.now();

  // 1. 店舗入力データ（那須ミッドシティホテル）
  const shopData: ShopInput = {
    shopName: "那須ミッドシティホテル",
    category: "ホテル・宿泊施設",
    location: "栃木県那須塩原市方京1-1-10",
    comment: "JR那須塩原駅西口から徒歩3分。観光にもビジネスにも最適な好立地です。全室Wi-Fi完備で快適にお過ごしいただけます。",
    story: "毎朝地元産の新鮮な野菜をたっぷり使った朝食バイキングが自慢です。お客様の旅のご縁を大切にし、心温まるおもてなしでお迎えします。",
    features: [
      "那須塩原駅西口より徒歩3分",
      "地元野菜のこだわり朝食バイキング",
      "全室無料Wi-Fi・広々デスク完備",
      "無料駐車場完備"
    ],
    imageUrls: [
      path.join(ASSETS_DIR, "nasu_midcity_exterior.jpg"),
      path.join(ASSETS_DIR, "nasu_midcity_real_lobby.jpg"),
      path.join(ASSETS_DIR, "nasu_midcity_room.jpg"),
      path.join(ASSETS_DIR, "nasu_midcity_breakfast.jpg")
    ],
    characterId: "karino-milk"
  };

  console.log(`\n🏢 対象店舗: ${shopData.shopName}`);
  console.log(`👤 案内キャラクター: 狩野みるく (${shopData.characterId}) & モーちゃん`);
  console.log(`🖼️ 提供画像: ${shopData.imageUrls.length}枚`);

  // 出力先フォルダの作成
  const timestamp = new Date().toISOString().replace(/[-:T.]/g, "").slice(0, 14);
  const outputPackageDir = path.join(DELIVERABLES_DIR, `OMNIHUMAN_MOVIE_${shopData.shopName}_${timestamp}`);
  fs.mkdirSync(outputPackageDir, { recursive: true });

  // 2. 台本・フック・SNS投稿文の自動生成
  console.log("\n【工程 1/4】台本・冒頭2秒文字・SNS投稿文の自動生成 (AI Script Generator)...");
  const script = await generateScript(shopData);
  console.log(`   ★ 冒頭2秒フック文字: 『${script.hookTitle}』`);
  script.scenes.forEach((s) => {
    console.log(`   - シーン${s.sceneId}「${s.title}」: ${s.narration} (${s.narration.length}文字)`);
  });

  // 3. ナレーション音声合成 (VOICEVOX)
  console.log("\n【工程 2/4】ナレーション音声合成 (VOICEVOX / Edge TTS)...");
  const audioResults: AudioSceneResult[] = [];
  let totalAudioDuration = 0;

  for (let i = 0; i < script.scenes.length; i++) {
    const scene = script.scenes[i];
    const audioPath = path.join(SCRATCH_DIR, `omni_audio_scene_${scene.sceneId}.wav`);
    console.log(`   🎙️ シーン${scene.sceneId} 音声合成中: 「${scene.narration.slice(0, 20)}...」`);
    const res = await synthesizeSceneAudio(scene.narration, shopData.characterId, audioPath);
    console.log(`      -> 実尺: ${res.durationSeconds.toFixed(2)}秒 (方式: ${res.method})`);
    audioResults.push({
      sceneId: scene.sceneId,
      audioPath,
      durationSeconds: res.durationSeconds
    });
    totalAudioDuration += res.durationSeconds;
  }
  console.log(`   📊 合計音声尺: ${totalAudioDuration.toFixed(2)}秒`);

  // 4. OmniHuman 1.5 による各シーンのキャラクター動画化 ＆ テロップ・字幕合成
  console.log("\n【工程 3/4】OmniHuman 1.5 によるキャラクターリップシンク動画生成 ＆ テロップ合成...");
  const sceneVideoPaths: string[] = [];

  for (let i = 0; i < script.scenes.length; i++) {
    const scene = script.scenes[i];
    const audioInfo = audioResults[i];
    const imagePath = shopData.imageUrls[scene.targetImageIndex % shopData.imageUrls.length];
    const rawOmniVideoPath = path.join(SCRATCH_DIR, `raw_omni_scene_${scene.sceneId}.mp4`);
    const composedSceneVideoPath = path.join(SCRATCH_DIR, `composed_omni_scene_${scene.sceneId}.mp4`);

    console.log(`\n--- [シーン ${scene.sceneId}/4: ${scene.title}] ---`);
    console.log(`   📷 背景店舗画像: ${path.basename(imagePath)}`);
    console.log(`   🎙️ 音声実尺: ${audioInfo.durationSeconds.toFixed(2)}秒`);

    // (A) OmniHuman 1.5 でキャラクターが喋る1080p動画を生成
    console.log(`   🤖 OmniHuman 1.5 リップシンク動画生成中...`);
    const omniVideo = await generateOmniHumanSceneVideo({
      sceneIndex: scene.sceneId,
      bgImagePath: imagePath,
      audioPath: audioInfo.audioPath,
      characterId: shopData.characterId,
      useMooChan: true,
      outputPath: rawOmniVideoPath
    });

    // (B) 1シーンの尺（ナレーション実尺 + 余白、最低約9〜10秒）
    const sceneDuration = Math.max(10.0, Math.ceil(audioInfo.durationSeconds + 0.5));
    const hookForScene = scene.sceneId === 1 ? script.hookTitle : null;

    // (C) テロップ・字幕・見出し・ロゴをオーバーレイ合成
    console.log(`   🎨 テロップ・字幕・見出し・ロゴ合成中 (${sceneDuration}秒)...`);
    renderSceneWithOmniHumanVideo({
      sceneIndex: scene.sceneId,
      omniVideoPath: omniVideo,
      audioPath: audioInfo.audioPath,
      sceneTitle: scene.title,
      narrationText: scene.narration,
      hookTitle: hookForScene,
      durationSeconds: sceneDuration,
      outputPath: composedSceneVideoPath
    });

    sceneVideoPaths.push(composedSceneVideoPath);
  }

  // 5. 4シーン動画の結合 ＆ BGMダッキング合成
  console.log("\n【工程 4/4】全シーンの結合 ＆ BGMダッキング合成...");
  const finalVideoPath = path.join(outputPackageDir, "01_完成動画.mp4");
  const bgmPath = path.join(ASSETS_DIR, "bgm_default.mp3");

  concatenateAndAddBgm(sceneVideoPaths, bgmPath, finalVideoPath);

  // サムネイル画像の抽出（1秒地点）
  const ffmpeg = getFfmpegPath();
  const thumbnailPath = path.join(outputPackageDir, "03_サムネイル画像.jpg");
  spawnSync(ffmpeg, [
    "-y", "-ss", "00:00:01.000",
    "-i", finalVideoPath,
    "-vframes", "1",
    "-q:v", "2",
    thumbnailPath
  ]);

  // SNS投稿文保存
  const snsTextContent = `【ご縁ガール SNS投稿用文章】
店舗名: ${shopData.shopName}
作成日時: ${new Date().toLocaleString("ja-JP")}

■ キャプション:
${script.caption}

■ ハッシュタグ:
${script.hashtags.join(" ")}
`;
  const snsPath = path.join(outputPackageDir, "02_SNS投稿文.txt");
  fs.writeFileSync(snsPath, snsTextContent, "utf-8");

  // 台本テキスト保存
  const scriptTextContent = `【ご縁ガール 動画制作台本】
店舗名: ${shopData.shopName}
冒頭2秒フック文字: 『${script.hookTitle}』

${script.scenes
  .map(
    (s) =>
      `【シーン ${s.sceneId}】見出し: ${s.title}\nナレーション: ${s.narration}\n画像: ${path.basename(
        shopData.imageUrls[s.targetImageIndex % shopData.imageUrls.length]
      )}\n`
  )
  .join("\n")}
`;
  const scriptPath = path.join(outputPackageDir, "04_台本テキスト.txt");
  fs.writeFileSync(scriptPath, scriptTextContent, "utf-8");

  // メタデータJSON保存
  const metadata = {
    pipeline: "ByteDance OmniHuman 1.5",
    shopName: shopData.shopName,
    characterId: shopData.characterId,
    totalAudioDurationSeconds: totalAudioDuration,
    createdAt: new Date().toISOString(),
    script,
    audioResults,
    deliverables: {
      video: path.basename(finalVideoPath),
      snsText: path.basename(snsPath),
      thumbnail: path.basename(thumbnailPath),
      scriptText: path.basename(scriptPath)
    }
  };
  fs.writeFileSync(path.join(outputPackageDir, "metadata.json"), JSON.stringify(metadata, null, 2), "utf-8");

  const totalTimeSeconds = ((Date.now() - startTime) / 1000).toFixed(1);
  const videoFileSize = fs.existsSync(finalVideoPath) ? fs.statSync(finalVideoPath).size : 0;

  console.log("\n======================================================================");
  console.log(`🎉 OmniHuman 1.5 統合ショート動画 生成完了！ (総所要時間: ${totalTimeSeconds}秒)`);
  console.log(`📁 成果物パッケージフォルダ: ${outputPackageDir}`);
  console.log(`🎬 完成動画: ${finalVideoPath} (${(videoFileSize / 1024 / 1024).toFixed(2)} MB)`);
  console.log(`📸 サムネイル: ${thumbnailPath}`);
  console.log(`📝 SNS投稿文: ${snsPath}`);
  console.log(`📄 台本テキスト: ${scriptPath}`);
  console.log("======================================================================");
}

main().catch((err) => {
  console.error("❌ エラー発生:", err);
  process.exit(1);
});
