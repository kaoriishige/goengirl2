/**
 * Netlify Function: generate-script
 * Netlify環境変数 (OPEN_AI_API または OPENAI_API_KEY) を安全に使用して
 * OpenAI GPT-4o mini による30秒ショート動画台本を生成するAPIプロキシ
 */

exports.handler = async function(event, context) {
  // CORSヘッダー
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json"
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }

  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Method Not Allowed" }) };
  }

  const apiKey = process.env.OPEN_AI_API || process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: "Netlify環境変数に OPEN_AI_API または OPENAI_API_KEY が設定されていません。" })
    };
  }

  try {
    const payload = JSON.parse(event.body || "{}");
    const hpUrl = payload.hpUrl || "https://www.nasu-midcity.com/";
    const googleUrl = payload.googleUrl || "https://maps.google.com/?cid=123456789";
    const snsUrl = payload.snsUrl || "https://instagram.com/nasumidcity";

    const promptText = `
あなたはSNSショート動画（TikTok, YouTube Shorts, Instagram Reels）で大ヒットを連発するプロの放送作家です。
以下の店舗情報をもとに、キャラクター「狩野みるく（那須塩原市守護ガール、元気で親しみやすい）」が1人で店舗を紹介する、30秒（5シーン）のショート動画台本をJSON形式で作成してください。

【対象店舗】
・店舗名: 那須ミッドシティホテル
・公式HP: ${hpUrl}
・Googleマップ: ${googleUrl} (駅から徒歩3分、クチコミ★4.6、無料駐車場、広々客室)
・SNS: ${snsUrl}

【構成要件】
1. シーン1 (0〜3.5秒): 【爆速フック】視聴者を逃さない衝撃の一言・疑問形（例: 駅から徒歩3分！？那須観光の最強ホテル見つけた！）
2. シーン2 (3.5〜10秒): 【自己紹介＆導入】狩野みるくの元気な挨拶とワクワクする導入
3. シーン3 (10〜18秒): 【客室・設備の魅力】広々ベッド、清潔なデスク、無料Wi-Fi、駐車場完備など
4. シーン4 (18〜25秒): 【朝食＆パネル】美味しい朝食ビュッフェやロビーの等身大パネル
5. シーン5 (25〜30秒): 【行動誘導】プロフィールリンクからお得に予約してね！という締め

必ず以下のJSON形式のみを出力してください（Markdownコードブロックは不要、純粋なJSONのみ）:
{
  "scenes": [
    {
      "id": 1,
      "start": 0,
      "end": 3.5,
      "tag": "🔥 爆速フック",
      "hookTitle": "画面上部に出す短いタイトル(10〜15文字)",
      "subtitle": "みるくが話すセリフ(20〜30文字)",
      "bgImageSrc": "../assets/nasu_midcity_exterior.jpg",
      "action": "surprise",
      "zoomType": "in"
    }
  ]
}
`;

    const openAiRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey.trim()}`
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [{ role: "user", content: promptText }],
        temperature: 0.7,
        response_format: { type: "json_object" }
      })
    });

    const resData = await openAiRes.json();
    if (resData.error) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: resData.error.message })
      };
    }

    return {
      statusCode: 200,
      headers,
      body: resData.choices[0].message.content
    };

  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: err.message || "Internal Server Error" })
    };
  }
};
