/**
 * OpenAI API を使用した台本・冒頭2秒フック・SNS文章生成モジュール
 */

import type { ShopInput, VideoScript } from "./types.ts";

export async function generateScript(input: ShopInput): Promise<VideoScript> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY が設定されていません。");
  }

  const characterPrompts: Record<string, string> = {
    "karino-milk": "名前: 狩野みるく。一人称は『みるく』または『私』。明るく元気で親しみやすい那須塩原の看板娘。語尾は『〜だよ！』『〜ね！』など活発で温かい口調。",
    "nasuno-tsutsuji": "名前: 那須乃つつじ。一人称は『私』。落ち着いた清楚で丁寧な口調。語尾は『〜です』『〜ですね』など優雅なトーン。",
    "otawara-chika": "名前: 大俵ちか。一人称は『ちか』。勝気でハキハキとした頼もしい口調。語尾は『〜だぞ！』『〜行ってみてね！』など元気なトーン。"
  };

  const characterInfo = characterPrompts[input.characterId] || characterPrompts["karino-milk"];

  const systemPrompt = `あなたは地域PRショート動画「ご縁ガール」の専属クリエイティブディレクターです。
提供された店舗情報のみを厳密に使用し、約40秒（4シーン構成）のショート動画（TikTok/Instagram/YouTube Shorts向け）の台本と演出データを生成してください。

【重要制約・厳守事項】
1. 【創作・推測の禁止】提供された情報（店舗名、所在地、コメント、ストーリー、特徴）に明記されていない事実・メニュー・設備・価格などを勝手に創作・推測してはいけません。
2. 【尺の厳守】動画全体で約40秒、合計4シーン（1シーンあたり10秒）です。各シーン10秒間を間延びさせずに埋めるため、各シーンのナレーションは「必ず38文字〜46文字」にしてください（20〜30文字は短すぎるため不可）。短すぎると沈黙ができてしまいます。
3. 【冒頭2秒フック】スクロールするユーザーの手を止める、強烈で興味を引くフック文字（12〜16文字程度）を作成してください。
4. 【キャラクター性】${characterInfo}

【出力形式】
必ず以下のJSONフォーマットのみを出力してください：
{
  "hookTitle": "冒頭2秒の強力なフック（12〜16文字）",
  "subHook": "サブ見出し（任意、8〜12文字）",
  "scenes": [
    {
      "sceneId": 1,
      "title": "画面上部テロップ見出し（10文字以内）",
      "narration": "発話ナレーション（35〜45文字）",
      "targetImageIndex": 0,
      "characterPose": "greeting",
      "characterPosition": "bottom-right"
    },
    ...計4シーン
  ],
  "caption": "Instagram/TikTok投稿用キャプション文章（店舗の魅力・アクセス・来店促進）",
  "hashtags": ["#ご縁ガール", "#那須塩原", ...]
}`;

  const userPrompt = `【店舗情報】
・店舗名: ${input.shopName}
・カテゴリー: ${input.category}
・所在地: ${input.location}
・特徴・アピールポイント: ${input.features.join(" / ")}
・オーナーコメント: ${input.comment}
・店舗ストーリー・こだわり: ${input.story}
・登録画像枚数: ${input.imageUrls.length}枚 (インデックス: 0 〜 ${input.imageUrls.length - 1})

上記情報のみに基づいて、高品質な40秒台本JSONを生成してください。`;

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ],
      response_format: { type: "json_object" },
      temperature: 0.6
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenAI API エラー (${response.status}): ${errorText}`);
  }

  const result = await response.json();
  const content = result.choices[0].message.content;
  const script: VideoScript = JSON.parse(content);

  return script;
}
