/**
 * 工程1 検証テスト: OpenAI APIによる台本・冒頭2秒フック・SNS投稿文の生成
 */

import { generateScript } from "./script_generator.ts";
import type { ShopInput } from "./types.ts";

async function runStep1Test() {
  console.log("==================================================");
  console.log("🧪 工程1: OpenAI API 台本＆演出データ生成テスト");
  console.log("==================================================");

  const testInput: ShopInput = {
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
      "assets/nasu_midcity_exterior.jpg",
      "assets/nasu_midcity_real_lobby.jpg",
      "assets/nasu_midcity_room.jpg",
      "assets/nasu_midcity_breakfast.jpg"
    ],
    characterId: "karino-milk"
  };

  try {
    const startTime = Date.now();
    const script = await generateScript(testInput);
    const duration = ((Date.now() - startTime) / 1000).toFixed(2);

    console.log(`\n✅ 台本生成完了 (${duration}秒)`);
    console.log(`\n🎯 冒頭2秒フック文字: 『${script.hookTitle}』`);
    if (script.subHook) {
      console.log(`   サブフック: ${script.subHook}`);
    }

    console.log("\n🎬 シーン別構成（全4シーン）:");
    let totalChars = 0;
    script.scenes.forEach((scene, index) => {
      const charCount = scene.narration.length;
      totalChars += charCount;
      console.log(`   [シーン${scene.sceneId}] 見出し: 「${scene.title}」 (割当画像: インデックス${scene.targetImageIndex})`);
      console.log(`     - ナレーション (${charCount}文字): "${scene.narration}"`);
      console.log(`     - キャラ位置: ${scene.characterPosition} / ポーズ: ${scene.characterPose}`);
    });

    console.log(`\n📊 ナレーション総文字数: ${totalChars}文字 (40秒目安: 約160〜180文字)`);
    console.log("\n📱 SNS投稿用キャプション:");
    console.log(script.caption);
    console.log("\n🏷️ ハッシュタグ:");
    console.log(script.hashtags.join(" "));

    console.log("\n==================================================");
    console.log("🎉 工程1: テスト合格！店舗情報からの台本・演出生成を確認しました。");
    console.log("==================================================");
  } catch (error) {
    console.error("❌ 工程1テスト失敗:", error);
    process.exit(1);
  }
}

runStep1Test();
