import Stripe from "stripe";

const productionOrigin = "https://goengirl.com";
const reply = (body, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "no-store" },
});

export function createVideoCheckout(stripe, priceId, base = productionOrigin) {
  return async request => {
    if (request.method !== "POST") return reply({ error: "POSTのみ利用できます。" }, 405);
    if (request.headers.get("origin") !== base) return reply({ error: "送信元が不正です。" }, 403);
    if (!stripe || !/^price_[A-Za-z0-9]+$/.test(priceId || ""))
      return reply({ error: "カード決済は設定確認中です。" }, 503);
    try {
      const raw = await request.text();
      if (raw.length > 512) return reply({ error: "申込情報が不正です。" }, 400);
      let input;
      try { input = JSON.parse(raw); } catch { return reply({ error: "申込情報が不正です。" }, 400); }
      const { applicationId, attempt } = input || {};
      if (typeof applicationId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(applicationId) ||
          typeof attempt !== "string" || !/^[a-f0-9-]{36}$/.test(attempt))
        return reply({ error: "申込情報が不正です。" }, 400);
      const price = await stripe.prices.retrieve(priceId);
      if (!price.active || price.currency !== "jpy" || price.unit_amount !== 11000 ||
          price.recurring?.interval !== "month" || price.recurring.interval_count !== 1 ||
          price.recurring.usage_type !== "licensed" || price.tax_behavior === "exclusive")
        return reply({ error: "月額11,000円の継続価格を確認してください。" }, 503);
      const metadata = { applicationId, service: "video_production" };
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        payment_method_types: ["card"],
        line_items: [{ price: priceId, quantity: 1 }],
        client_reference_id: applicationId,
        metadata,
        subscription_data: { metadata },
        success_url: base + "/apply/?video_checkout=returned",
        cancel_url: base + "/apply/?video_checkout=cancelled",
      }, { idempotencyKey: "video-production-" + attempt });
      if (!session.url?.startsWith("https://checkout.stripe.com/"))
        return reply({ error: "決済画面を開けませんでした。" }, 502);
      return reply({ url: session.url });
    } catch (error) {
      console.warn("Video production checkout failed", error.code || error.type || error.name);
      return reply({ error: "Stripe決済画面に接続できませんでした。" }, 502);
    }
  };
}

export default function handler(request, context) {
  const key = process.env.STRIPE_SECRET_KEY || "";
  const production = context.deploy?.published === true;
  const origin = new URL(request.url).origin;
  const preview = !production && /^https:\/\/deploy-preview-[0-9]+--goen-girl\.netlify\.app$/.test(origin);
  const keyMatches = production ? /^(sk|rk)_live_/.test(key) : preview && /^(sk|rk)_test_/.test(key);
  if (!keyMatches)
    return reply({ error: "本番のカード決済は設定確認中です。" }, 503);
  return createVideoCheckout(new Stripe(key, { timeout: 8000, maxNetworkRetries: 0 }),
    process.env.STRIPE_PRICE_VIDEO_PRODUCTION, production ? productionOrigin : origin)(request);
}
