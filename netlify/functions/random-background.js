/**
 * Netlify Function: /api/random-background
 * Unsplash / Pexels API を安全にサーバーサイドから呼び出し、
 * クライアントに API キーを露出させることなく高画質ランダム背景画像を返却する。
 */

// フォールバック用の厳選・高画質写真リスト（APIキー未設定時やレート制限時に使用）
const FALLBACK_PHOTOS = [
  {
    url: "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1920&q=80",
    thumb: "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=400&q=80",
    photographer: "Sora Sagano",
    photographer_url: "https://unsplash.com/@sorasagano",
    description: "Autumn foliage in Kyoto, Japan",
    source: "Unsplash (Curated Fallback)"
  },
  {
    url: "https://images.unsplash.com/photo-1503899036084-c55cdd92da26?auto=format&fit=crop&w=1920&q=80",
    thumb: "https://images.unsplash.com/photo-1503899036084-c55cdd92da26?auto=format&fit=crop&w=400&q=80",
    photographer: "Manuel Cosentino",
    photographer_url: "https://unsplash.com/@manuelcosentino",
    description: "Mount Fuji with cherry blossoms, Japan",
    source: "Unsplash (Curated Fallback)"
  },
  {
    url: "https://images.unsplash.com/photo-1542051841857-5f90071e7989?auto=format&fit=crop&w=1920&q=80",
    thumb: "https://images.unsplash.com/photo-1542051841857-5f90071e7989?auto=format&fit=crop&w=400&q=80",
    photographer: "Clay Banks",
    photographer_url: "https://unsplash.com/@claybanks",
    description: "Shibuya crossing neon lights, Tokyo, Japan",
    source: "Unsplash (Curated Fallback)"
  },
  {
    url: "https://images.unsplash.com/photo-1528164344705-475426879c0d?auto=format&fit=crop&w=1920&q=80",
    thumb: "https://images.unsplash.com/photo-1528164344705-475426879c0d?auto=format&fit=crop&w=400&q=80",
    photographer: "Su San Lee",
    photographer_url: "https://unsplash.com/@susan_lee",
    description: "Traditional Japanese garden and temple",
    source: "Unsplash (Curated Fallback)"
  },
  {
    url: "https://images.unsplash.com/photo-1578632767115-351597cf2477?auto=format&fit=crop&w=1920&q=80",
    thumb: "https://images.unsplash.com/photo-1578632767115-351597cf2477?auto=format&fit=crop&w=400&q=80",
    photographer: "Jonas Jacobsson",
    photographer_url: "https://unsplash.com/@jonasjacobsson",
    description: "Snowy forest and hot springs in Japan",
    source: "Unsplash (Curated Fallback)"
  }
];

exports.handler = async (event) => {
  // CORSヘッダー
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Content-Type": "application/json"
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }

  // クエリパラメータ（キーワードやオリエンテーション）
  const params = event.queryStringParameters || {};
  const query = params.query || "japan,nature,temple,travel";
  const orientation = params.orientation || "landscape"; // landscape | portrait | squarish

  // 環境変数からアクセスキーを取得
  const unsplashAccessKey = process.env.UNSPLASH_ACCESS_KEY || process.env.VITE_UNSPLASH_ACCESS_KEY;
  const pexelsApiKey = process.env.PEXELS_API_KEY;

  // 1. Unsplash API へのリクエスト
  if (unsplashAccessKey) {
    try {
      const unsplashUrl = new URL("https://api.unsplash.com/photos/random");
      unsplashUrl.searchParams.set("query", query);
      unsplashUrl.searchParams.set("orientation", orientation);

      const resp = await fetch(unsplashUrl.toString(), {
        headers: {
          "Authorization": `Client-ID ${unsplashAccessKey}`,
          "Accept-Version": "v1"
        }
      });

      if (resp.ok) {
        const data = await resp.json();
        const photoInfo = {
          success: true,
          provider: "unsplash",
          id: data.id,
          url: data.urls.regular,
          full_url: data.urls.full,
          thumb: data.urls.thumb,
          description: data.description || data.alt_description || "Unsplash Photo",
          photographer: data.user.name,
          photographer_url: `${data.user.links.html}?utm_source=goengirl&utm_medium=referral`,
          unsplash_url: `${data.links.html}?utm_source=goengirl&utm_medium=referral`,
          color: data.color || "#090d16"
        };

        return {
          statusCode: 200,
          headers,
          body: JSON.stringify(photoInfo)
        };
      } else {
        console.warn(`Unsplash API error: ${resp.status} ${resp.statusText}`);
      }
    } catch (err) {
      console.error("Unsplash fetch exception:", err);
    }
  }

  // 2. Pexels API へのリクエスト（Unsplashキーが無い、またはエラー時のフォールバック）
  if (pexelsApiKey) {
    try {
      const pexelsUrl = new URL("https://api.pexels.com/v1/search");
      pexelsUrl.searchParams.set("query", query);
      pexelsUrl.searchParams.set("orientation", orientation);
      pexelsUrl.searchParams.set("per_page", "15");
      pexelsUrl.searchParams.set("page", Math.floor(Math.random() * 5) + 1);

      const resp = await fetch(pexelsUrl.toString(), {
        headers: {
          "Authorization": pexelsApiKey
        }
      });

      if (resp.ok) {
        const data = await resp.json();
        if (data.photos && data.photos.length > 0) {
          const randomIndex = Math.floor(Math.random() * data.photos.length);
          const photo = data.photos[randomIndex];

          return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
              success: true,
              provider: "pexels",
              id: photo.id,
              url: photo.src.large2x || photo.src.large,
              full_url: photo.src.original,
              thumb: photo.src.small,
              description: photo.alt || "Pexels Photo",
              photographer: photo.photographer,
              photographer_url: photo.photographer_url,
              color: photo.avg_color || "#090d16"
            })
          };
        }
      }
    } catch (err) {
      console.error("Pexels fetch exception:", err);
    }
  }

  // 3. APIキー未設定時またはエラー時の安全なフォールバック
  const randomFallback = FALLBACK_PHOTOS[Math.floor(Math.random() * FALLBACK_PHOTOS.length)];
  return {
    statusCode: 200,
    headers,
    body: JSON.stringify({
      success: true,
      provider: "curated_fallback",
      message: "APIキー未設定または制限のため、高品質厳選サンプル背景を返却しました。",
      url: randomFallback.url,
      full_url: randomFallback.url,
      thumb: randomFallback.thumb,
      description: randomFallback.description,
      photographer: randomFallback.photographer,
      photographer_url: randomFallback.photographer_url,
      color: "#090d16"
    })
  };
};
