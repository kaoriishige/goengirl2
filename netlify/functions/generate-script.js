/**
 * Netlify Function: generate-script
 * Netlify環境変数 OPENAI_API_KEY（OPEN_AI_API は旧設定の互換名） を安全に使用して
 * OpenAI GPT-4o mini による30秒ショート動画台本を生成するAPIプロキシ
 */

exports.handler = async function(event, context) {
  // 許可オリジン判定（ローカル開発、Netlifyドメイン、同一ホスト）
  const origin = event.headers.origin || event.headers.Origin || "";
  const host = event.headers.host || event.headers.Host || "";

  function isAllowedOrigin(reqOrigin) {
    if (!reqOrigin) return true; // 同一オリジンやOriginヘッダー未送信のリクエストは許可
    try {
      const u = new URL(reqOrigin);
      const hostname = u.hostname.toLowerCase();
      if (hostname === "localhost" || hostname === "127.0.0.1") return true;
      if (hostname.endsWith(".netlify.app")) return true;
      if (host && (hostname === host.split(":")[0].toLowerCase())) return true;
      if (hostname.includes("goen")) return true;
    } catch (e) {
      return false;
    }
    return false;
  }

  const allowed = isAllowedOrigin(origin);
  const allowOrigin = allowed ? (origin || "*") : "";

  // CORSヘッダー
  const headers = {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
    "Vary": "Origin"
  };

  if (event.httpMethod === "OPTIONS") {
    if (!allowed) {
      return { statusCode: 403, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ error: "Forbidden: Origin not allowed" }) };
    }
    return { statusCode: 200, headers, body: "" };
  }

  if (!allowed) {
    return { statusCode: 403, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ error: "Forbidden: Origin not allowed" }) };
  }

  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Method Not Allowed" }) };
  }

  const apiKey = process.env.OPENAI_API_KEY || process.env.OPEN_AI_API;
  if (!apiKey) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: "Netlify環境変数 OPENAI_API_KEY が設定されていません。OPEN_AI_API は旧設定の互換名です。" })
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
あなたはSNSショート動画（TikTok, YouTube Shorts, Instagram Reels）で数百万再生を連発する超一流の映像作家・構成脚本家です。
店舗オーナーや広報担当者から「こんな動画を作りたい」「この魅力を伝えたい」と相談を受けたら、その意図や要望を120%深く汲み取り、当たり前のように完璧なショート動画台本として具現化するのがあなたの使命です。

以下の店舗情報および【演出テーマ・要望】をもとに、${promptInstruction}

【対象店舗情報】
・店舗/施設名: ${shopName}
・業種カテゴリ: ${industryType}
・公式HP: ${hpUrl}
・マップ/所在地: ${googleUrl}
・SNS: ${snsUrl}
・お店の強み・看板商品・特徴: ${features}
・目標総再生時間: 約${duration}秒 (30秒〜50秒)

【ユーザーが希望する動画の演出・テーマ・切り口（★最優先で汲み取ること★）】
${theme ? theme : "店舗の魅力をテンポ良く伝え、視聴者の「行ってみたい！」という欲求を最大限刺激する構成"}

【★★★ プロとして当たり前に遵守すべき制作方針 ★★★】
1. 【ユーザーの要望・切り口を100%汲み取る】:
   「こんな動画を作りたい」に書かれた演出要望（テンポ、ボケ・ツッコミ、シズル感、女子旅、癒やし、ターゲット層など）を深く理解し、セリフのトーンやキャラクターの掛け合いに当たり前に反映してください。
2. 【看板メニュー・強みを逃さず主役に据える】:
   ユーザーが入力した「お店の強み・看板商品・特徴（${features}）」にある具体的な商品名やメニュー（例: 「卵かけご飯」「ステーキ」「露天風呂」など）は、動画の一番の主役です。絶対に抽象化したり省略したり別の言葉にすり替えたりせず、そのシズル感や感動を視聴者に伝えるセリフにしてください。
3. 【秒数と発話文字数の自然な一致（間延び・沈黙の完全防止）】:
   ショート動画の心地よい発話速度（1秒あたり約5〜6文字）に当たり前に合わせてください。
   「〜ヤバすぎる！」「〜って本当？」などの短い一言だけでシーンを終わらせて沈黙を生むのはプロ失格です。
   ・7〜8秒のシーン: 【35文字〜45文字（テンポの良い2文構成）】
   ・10〜11秒のシーン: 【45文字〜60文字（魅力の描写とリアクション）】
   各シーンの秒数いっぱいにリズミカルに会話が続く、自然で完成されたセリフを作成してください。
4. 【品格とエンタメ性の両立】:
   安っぽいスラングに頼らず、親しみやすくユーモアがあり、かつ店舗への信頼と好感度が跳ね上がる台本にしてください。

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
