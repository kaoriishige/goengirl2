/**
 * 工程2 検証テスト: 音声合成モジュール（第一候補: VOICEVOX / フォールバック）の検証
 */

import path from "node:path";
import fs from "node:fs";
import { checkVoicevoxStatus, synthesizeSceneAudio } from "./audio_generator.ts";
import { SCRATCH_DIR } from "./config.ts";

async function runStep2Test() {
  console.log("==================================================");
  console.log("🧪 工程2: 音声合成モジュール（第一候補: VOICEVOX API）検証テスト");
  console.log("==================================================");

  // 1. VOICEVOX エンジン死活確認
  const vvStatus = await checkVoicevoxStatus();
  console.log(`📡 VOICEVOX エンジン接続状態: ${vvStatus.isOnline ? `✅ オンライン (v${vvStatus.version})` : "❌ 未検出 (ローカル50021未起動)"}`);

  const sampleTexts = [
    "那須ミッドシティホテルは、那須塩原駅から徒歩3分だよ！観光やビジネスにぴったりね！",
    "地元野菜たっぷりの朝食バイキングが自慢なんだ！新鮮な味を楽しんでね！"
  ];

  for (let i = 0; i < sampleTexts.length; i++) {
    const text = sampleTexts[i];
    const outPath = path.join(SCRATCH_DIR, `test_scene_${i + 1}.wav`);
    console.log(`\n🎙️ シーン${i + 1} ナレーション音声生成開始:`);
    console.log(`   テキスト: "${text}"`);

    const startTime = Date.now();
    const result = await synthesizeSceneAudio(text, "karino-milk", outPath);
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);

    const fileSize = fs.statSync(outPath).size;
    console.log(`   ✅ 生成完了 (${elapsed}秒) [合成方式: ${result.method}]`);
    console.log(`   📁 保存先: ${outPath} (${fileSize.toLocaleString()} bytes)`);
    console.log(`   ⏱️ 実測再生時間: ${result.durationSeconds.toFixed(2)} 秒`);

    if (result.durationSeconds <= 0 || fileSize < 1000) {
      throw new Error("音声ファイルが正しく生成されていません。");
    }
  }

  console.log("\n==================================================");
  console.log("🎉 工程2: テスト合格！音声生成と実尺秒数測定を確認しました。");
  console.log("==================================================");
}

runStep2Test().catch((err) => {
  console.error("❌ 工程2テスト失敗:", err);
  process.exit(1);
});
