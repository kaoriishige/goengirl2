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
    const charName = payload.character || "案内役";
    const charNameB = payload.characterB || "相方キャラクター";
    const mode = payload.mode || "duo";
    const duration = payload.duration || 40;
    const theme = payload.theme || "";

    const isDuo = (mode === "duo");
    const promptInstruction = isDuo
      ? `地域PRキャラクター「${charName}（メイン案内役・明るく親しみやすい）」と、相方「${charNameB}（質問役・リアクション・ツッコミ・元気）」の【2人によるテンポの良い掛け合い・対話形式】で、合計【${duration}秒】（30秒〜50秒の最適尺・全4〜5シーン）のショート動画台本をJSON形式で作成してください。
【2人掛け合いのルール】
・シーンごとに speaker を "A" (${charName}) または "B" (${charNameB}) に交互に指定し、テンポ良く掛け合いを行わせてください。
・シーン1: 【爆速フック】Aが強烈なフックを投げかけ、Bがリアクション
・シーン2: 【お店の魅力】Bが気になるポイントを質問し、Aが答える
・シーン3: 【自慢の看板メニュー/体験】Aが絶賛し、Bがワクワクして突っ込む
・シーン4: 【付加価値・アクセス】Bがお得情報や利用しやすさに驚く
・シーン5: 【行動誘導】AとBで「詳しくはプロフのリンクをチェックしてね！」と締める`
      : `地域PRキャラクター「${charName}（明るく元気で親しみやすい）」が店舗を紹介する、合計【${duration}秒】（30秒〜50秒の最適尺・全4〜5シーン）のショート動画台本をJSON形式で作成してください。全シーン speaker は "A" としてください。`;

    const promptText = `
あなたはSNSショート動画（TikTok, YouTube Shorts, Instagram Reels）で大ヒットを連発するプロの映像作家・脚本家です。
以下の店舗情報および【演出テーマ・要望】をもとに、${promptInstruction}

【対象店舗情報】
・店舗/施設名: ${shopName}
・業種カテゴリ: ${industryType}
・公式HP: ${hpUrl}
・マップ/所在地: ${googleUrl}
・SNS: ${snsUrl}
・お店の強み・看板商品・特徴: ${features}
・目標総再生時間: 約${duration}秒 (30秒〜50秒)

【ユーザーが希望する動画の演出・テーマ・切り口】
${theme ? theme : "店舗の魅力をテンポ良く伝え、視聴者の「行ってみたい！」という欲求を最大限刺激する構成"}

【★★★ 厳格に遵守すべき制作ルール ★★★】
1. 【入力された看板メニュー・特徴の確実な反映】:
   ユーザーが入力した「お店の強み・看板商品・特徴（${features}）」にある具体的な商品名や看板メニュー（例: 「卵かけご飯」や指定の看板料理など）は絶対に省略したり勝手に別の言葉に変えたりせず、必ずそのままセリフの主役として魅力的に盛り込んでください！
   ※入力にない全く無関係なメニューを勝手に捏造することは禁止です。入力されたこだわりメニューの美味しさを最大限に引き立ててください。
2. 【セリフの文字数と秒数の完全一致（間延び・沈黙の防止）】:
   ショート動画の発話速度は「1秒あたり約5〜6文字」です。
   「〜ヤバすぎる！」「〜って本当？」のような15文字以下の短い一言で1シーンを終わらせることは厳禁です！映像に対して沈黙が続き間延びしてしまいます。
   ・7〜8秒のシーン: 必ず【35文字〜45文字（しっかり2文で話す内容）】
   ・10〜11秒のシーン: 必ず【45文字〜60文字（詳細な魅力とリアクション）】
3. 【品格と親しみやすさの両立】:
   「ヤバすぎる！」などの安っぽすぎるスラングは避け、明るくテンポが良く、かつ店舗の信頼感を高める生き生きとした言葉遣いにしてください。

必ず以下のJSON形式のみを出力してください（Markdownコードブロックは不要、純粋なJSONのみ）:
{
  "scenes": [
    {
      "id": 1,
      "start": 0,
      "end": ${(duration * 0.18).toFixed(1)},
      "speaker": "A",
      "tag": "🔥 注目フック",
      "subtitle": "駅西口から歩いてすぐ！観光にもビジネスにも超おすすめの${shopName}をご紹介！"
    },
    {
      "id": 2,
      "start": ${(duration * 0.18).toFixed(1)},
      "end": ${(duration * 0.4).toFixed(1)},
      "speaker": "${isDuo ? 'B' : 'A'}",
      "tag": "✨ 魅力・アクセス",
      "subtitle": "駅から徒歩3分で立地最高だね！お部屋も清潔でベッドが広々、旅の疲れをしっかり癒やせるよ！"
    },
    {
      "id": 3,
      "start": ${(duration * 0.4).toFixed(1)},
      "end": ${(duration * 0.65).toFixed(1)},
      "speaker": "A",
      "tag": "🍳 看板メニューの魅力",
      "subtitle": "そして一番の自慢はこだわり卵の絶品卵かけご飯！濃厚な黄身と炊きたてご飯が相性抜群で箸が止まらないよ！"
    },
    {
      "id": 4,
      "start": ${(duration * 0.65).toFixed(1)},
      "end": ${(duration * 0.85).toFixed(1)},
      "speaker": "${isDuo ? 'B' : 'A'}",
      "tag": "💡 付加価値",
      "subtitle": "無料駐車場も完備だから車での旅行にも安心だね！至れり尽くせりで快適すぎる〜！"
    },
    {
      "id": 5,
      "start": ${(duration * 0.85).toFixed(1)},
      "end": ${duration},
      "speaker": "A",
      "tag": "📍 アクション誘導",
      "subtitle": "お出かけやご旅行の拠点にぴったり！詳しくはプロフィールのリンクから今すぐチェックしてね！"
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
