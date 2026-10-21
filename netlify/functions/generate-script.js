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
    const industryType = payload.industryType || "hotel";
    const shopName = payload.shopName || "店舗名";
    const hpUrl = payload.hpUrl || "";
    const googleUrl = payload.googleUrl || "";
    const snsUrl = payload.snsUrl || "";
    const features = payload.features || "";
    const charName = payload.character || "狩野みるく";
    const duration = payload.duration || 40;

    const promptText = `
あなたはSNSショート動画（TikTok, YouTube Shorts, Instagram Reels）で大ヒットを連発するプロの映像作家・脚本家です。
以下の店舗情報をもとに、地域PRキャラクター「${charName}（明るく元気で親しみやすい）」が店舗を紹介する、合計【${duration}秒】（30秒〜50秒の最適尺・全4〜5シーン）のショート動画台本をJSON形式で作成してください。

【対象店舗情報】
・店舗/施設名: ${shopName}
・業種カテゴリ: ${industryType}
・公式HP: ${hpUrl}
・マップ/所在地: ${googleUrl}
・SNS: ${snsUrl}
・お店の強み・看板商品・特徴: ${features}
・目標総再生時間: 約${duration}秒 (30秒〜50秒)

【構成要件（合計 ${duration}秒）】
1. シーン1 (冒頭0〜3.5秒): 【爆速フック】視聴者を絶対にスクロールさせない強烈な一言・疑問形（例: ここ知ってる！？、衝撃の美味しさ！など）
2. シーン2: 【導入＆店内の雰囲気】${charName}の元気な挨拶とワクワクするお店の紹介
3. シーン3: 【自慢の看板メニュー・体験・空間】一番のおすすめポイントの具体的な魅力
4. シーン4: 【訪れたくなる付加価値】アクセス、特典、スタッフのこだわりなど
5. シーン5 (ラスト〜${duration}秒): 【行動誘導】「詳しくはプロフィールリンク/マップからチェックしてね！」というCTA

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
