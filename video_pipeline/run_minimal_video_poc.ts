/**
 * 第1段階・技術実証: 最も単純な40秒動画を実際に1本生成する最小限のプログラム
 */

import path from "node:path";
import fs from "node:fs";
import { generateScript } from "./script_generator.ts";
import { synthesizeSceneAudio } from "./audio_generator.ts";
import { renderSceneVideo, concatenateSceneVideos } from "./video_composer.ts";
import { DELIVERABLES_DIR, SCRATCH_DIR, ASSETS_DIR } from "./config.ts";
import type { ShopInput, AudioSceneResult } from "./types.ts";

async function main() {
  console.log("======================================================================");
  console.log("🎬 ご縁ガール 40秒動画 自動制作システム｜第1段階・技術実証 PoC 実行");
  console.log("======================================================================");

  const startTime = Date.now();

  // 1. 入力データ定義（那須ミッドシティホテル）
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
  console.log(`👤 案内キャラクター: 狩野みるく (${shopData.characterId})`);
  console.log(`🖼️ 提供画像: ${shopData.imageUrls.length}枚`);

  // 出力先フォルダの作成
  const timestamp = new Date().toISOString().replace(/[-:T.]/g, "").slice(0, 14);
  const outputPackageDir = path.join(DELIVERABLES_DIR, `PoC_${shopData.shopName}_${timestamp}`);
  fs.mkdirSync(outputPackageDir, { recursive: true });

  // 2. OpenAI API による台本・冒頭2秒文字・SNS文章生成
  console.log("\n【工程 1/4】台本・冒頭2秒文字・SNS投稿文の自動生成 (OpenAI API)...");
  const script = await generateScript(shopData);
  console.log(`   ★ 冒頭2秒フック文字: 『${script.hookTitle}』`);
  script.scenes.forEach((s) => {
    console.log(`   - シーン${s.sceneId}「${s.title}」: ${s.narration} (${s.narration.length}文字)`);
  });

  // 3. VOICEVOX API による音声合成＆秒数測定
  console.log("\n【工程 2/4】ナレーション音声合成 (VOICEVOX 第一候補)...");
  const audioResults: AudioSceneResult[] = [];
  let totalAudioDuration = 0;

  for (let i = 0; i < script.scenes.length; i++) {
    const scene = script.scenes[i];
    const audioPath = path.join(SCRATCH_DIR, `poc_audio_scene_${scene.sceneId}.wav`);
    console.log(`   🎙️ シーン${scene.sceneId} 音声合成中...`);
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

  // 4. 各シーン動画の個別レンダリング
  console.log("\n【工程 3/4】1080×1920 縦型シーン動画レンダリング (画像+キャラ+字幕+音声)...");
  const sceneVideoPaths: string[] = [];

  for (let i = 0; i < script.scenes.length; i++) {
    const scene = script.scenes[i];
    const audioInfo = audioResults[i];
    const imagePath = shopData.imageUrls[scene.targetImageIndex % shopData.imageUrls.length];
    const sceneVideoPath = path.join(SCRATCH_DIR, `poc_video_scene_${scene.sceneId}.mp4`);

    // シーン1のみ冒頭2秒フック文字を渡す
    const hookForScene = scene.sceneId === 1 ? script.hookTitle : null;

    // 4シーン構成で全体40秒ジャスト（1シーン10秒固定）
    const sceneDuration = 10.0;

    console.log(`   🎞️ レンダリング中: シーン${scene.sceneId} (10.0秒 / 音声尺: ${audioInfo.durationSeconds.toFixed(2)}秒)...`);
    renderSceneVideo(
      scene.sceneId,
      imagePath,
      audioInfo.audioPath,
      scene.title,
      scene.narration,
      hookForScene,
      shopData.characterId,
      sceneDuration,
      sceneVideoPath
    );
    sceneVideoPaths.push(sceneVideoPath);
  }

  // 5. シーン動画の結合＆最終パッケージ保存
  console.log("\n【工程 4/4】4シーン動画の結合 ＆ 成果物パッケージ化...");
  const finalVideoPath = path.join(outputPackageDir, "01_完成動画.mp4");
  concatenateSceneVideos(sceneVideoPaths, finalVideoPath);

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

  // 台本保存
  const scriptTextContent = `【ご縁ガール 動画制作台本】
店舗名: ${shopData.shopName}
冒頭2秒フック: 『${script.hookTitle}』

${script.scenes
  .map(
    (s) =>
      `【シーン ${s.sceneId}】見出し: ${s.title}\nナレーション: ${s.narration}\n画像: インデックス${s.targetImageIndex}\n`
  )
  .join("\n")}
`;
  const scriptPath = path.join(outputPackageDir, "04_台本テキスト.txt");
  fs.writeFileSync(scriptPath, scriptTextContent, "utf-8");

  // メタデータJSON保存
  const metadata = {
    shopName: shopData.shopName,
    characterId: shopData.characterId,
    totalAudioDurationSeconds: totalAudioDuration,
    createdAt: new Date().toISOString(),
    script,
    audioResults
  };
  fs.writeFileSync(path.join(outputPackageDir, "metadata.json"), JSON.stringify(metadata, null, 2), "utf-8");

  const totalTimeSeconds = ((Date.now() - startTime) / 1000).toFixed(1);
  const videoFileSize = fs.statSync(finalVideoPath).size;

  console.log("\n======================================================================");
  console.log(`🎉 第1段階・技術実証: 最小限の40秒動画 生成成功！ (所要時間: ${totalTimeSeconds}秒)`);
  console.log(`📁 成果物パッケージフォルダ: ${outputPackageDir}`);
  console.log(`🎬 完成動画: ${finalVideoPath} (${(videoFileSize / 1024 / 1024).toFixed(2)} MB)`);
  console.log(`📝 SNS投稿文: ${snsPath}`);
  console.log(`📄 台本テキスト: ${scriptPath}`);
  console.log("======================================================================");
}

main().catch((err) => {
  console.error("❌ エラー発生:", err);
  process.exit(1);
});
