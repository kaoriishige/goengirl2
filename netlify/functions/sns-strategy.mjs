import { loadAiUsageSummary } from "./lib/ai-usage-tracker.mjs";
import {
  getLegacyAnnualPlanStore,
  getSnsStrategyStore,
  isExcludedShop,
  loadVersionedArtifact,
  sanitizeShopId,
  sanitizeYear
} from "./lib/sns_strategy/storage.mjs";
import { runMarketResearch } from "./lib/sns_strategy/market_research.mjs";
import { runCrossWebResearch } from "./lib/sns_strategy/cross_web_research.mjs";
import { runCompetitorResearch } from "./lib/sns_strategy/competitor_research.mjs";
import { runSnsAccountAudit } from "./lib/sns_strategy/sns_audit.mjs";
import { runStrategyIntegration } from "./lib/sns_strategy/strategy_integrator.mjs";
import {
  generatePreviewMonthPlansWithStrategy,
  runPreviewPlanQualityPipeline,
  validateAnnualPlansQuality
} from "./lib/sns_strategy/plan_connector.mjs";
import {
  loadPostMetrics,
  runOptimizationLoop,
  syncPublicPostMetrics,
  upsertPostMetric
} from "./lib/sns_strategy/post_analytics.mjs";

const ADMIN_EMAIL = "goengirl.ipc@gmail.com";
const ADMIN_COOKIE = "__Secure-goen_admin";

const SEEDED_PROFILES = {
  C001: {
    store_name: "那須ミッドシティホテル",
    plan_industry: "宿泊施設",
    address: "栃木県那須塩原市大原間西1-10-6",
    character: "狩野みるく"
  },
  C007: {
    store_name: "のんのん屋",
    plan_industry: "農産物直売所",
    address: "栃木県那須塩原市島方534-3",
    sns_url: "https://www.instagram.com/nonnonwu5/",
    sns_urls: ["https://www.instagram.com/nonnonwu5/"],
    instagram_collab_account: "@nonnonwu5",
    features: "おやさい市場 のんのん屋は、栃木県那須塩原市島方（大原間小学校・那須塩原警察署近く）にある直売所（2025年11月13日開店）。主に地元産の朝採れ野菜や旬の果物、地元農家の米を扱い、稲見商店の卵や懐かしい駄菓子も販売。時間帯によって地域の子どもたちや住民でにぎわう温かい交流拠点。",
    main_products: "地元野菜、旬の果物、地元農家の米、稲見商店の卵、駄菓子",
    target_customers: "那須塩原周辺で地元野菜や旬の果物を探す人、地元農家の米に関心がある家庭、子どもと駄菓子を選びたい家族",
    character: "ご縁ガール"
  }
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function parseCookies(header) {
  return Object.fromEntries(
    String(header || "")
      .split(";")
      .map((part) => {
        const i = part.indexOf("=");
        return i < 0 ? ["", ""] : [part.slice(0, i).trim(), part.slice(i + 1).trim()];
      })
      .filter(([k]) => k)
  );
}

function isValidAdminJwt(token) {
  if (!token) return false;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const payloadJson = Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    const claims = JSON.parse(payloadJson);
    return (
      claims.email_verified === true &&
      typeof claims.email === "string" &&
      claims.email.toLowerCase() === ADMIN_EMAIL &&
      typeof claims.exp === "number" &&
      claims.exp > Math.floor(Date.now() / 1000)
    );
  } catch (_) {
    return false;
  }
}

function hasValidAdminAuth(request) {
  const jar = parseCookies(request.headers.get("cookie"));
  if (isValidAdminJwt(jar[ADMIN_COOKIE])) return true;
  const authHeader = String(request.headers.get("authorization") || "");
  if (/^Bearer\s+/i.test(authHeader)) {
    return isValidAdminJwt(authHeader.replace(/^Bearer\s+/i, "").trim());
  }
  return false;
}

async function resolveReadOnlyShopContext(legacyStore, shopId, year, profileHint = null) {
  const [legacyProfile, legacyPlan] = await Promise.all([
    legacyStore.get(`profile:${shopId}`, { type: "json" }).catch(() => null),
    legacyStore.get(`plan:${shopId}:${year}`, { type: "json" }).catch(() => null)
  ]);

  const seeded = SEEDED_PROFILES[shopId] || {};
  const mergedProfile = {
    store_name: legacyProfile?.store_name || profileHint?.store_name || seeded.store_name || shopId,
    plan_industry: legacyProfile?.plan_industry || profileHint?.plan_industry || seeded.plan_industry || "その他",
    plan_industry_other: legacyProfile?.plan_industry_other || profileHint?.plan_industry_other || "",
    address: legacyProfile?.address || profileHint?.address || seeded.address || "",
    official_url: legacyProfile?.official_url || profileHint?.official_url || "",
    google_maps_url: legacyProfile?.google_maps_url || profileHint?.google_maps_url || "",
    sns_url: legacyProfile?.sns_url || profileHint?.sns_url || seeded.sns_url || "",
    sns_urls: Array.isArray(legacyProfile?.sns_urls) && legacyProfile.sns_urls.length > 0
      ? legacyProfile.sns_urls
      : (Array.isArray(profileHint?.sns_urls) && profileHint.sns_urls.length > 0 ? profileHint.sns_urls : (seeded.sns_urls || [])),
    instagram_collab_account: legacyProfile?.instagram_collab_account || profileHint?.instagram_collab_account || seeded.instagram_collab_account || "",
    features: legacyProfile?.features || profileHint?.features || seeded.features || "",
    main_products: legacyProfile?.main_products || profileHint?.main_products || seeded.main_products || "",
    target_customers: legacyProfile?.target_customers || profileHint?.target_customers || "",
    seasonal_events: legacyProfile?.seasonal_events || profileHint?.seasonal_events || "",
    character: seeded.character || "ご縁ガール"
  };

  return { profile: mergedProfile, legacyPlan };
}

export default async (request) => {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }

  if (!hasValidAdminAuth(request)) {
    return json({ ok: false, error: "運営管理者認証が必要です。" }, 401);
  }

  let body = null;
  if (request.method === "POST") {
    const origin = request.headers.get("origin");
    if (origin && origin !== url.origin) {
      return json({ ok: false, error: "Forbidden origin" }, 403);
    }
    try {
      body = await request.json();
    } catch (_) {
      return json({ ok: false, error: "Invalid JSON" }, 400);
    }
  }

  const shopId = sanitizeShopId(url.searchParams.get("shopId") || body?.shopId || body?.shop_id || "");
  const year = sanitizeYear(url.searchParams.get("year") || body?.year);

  if (!shopId) {
    return json({ ok: false, error: "店舗ID（shopId）を指定してください。" }, 400);
  }

  // 最重要条件8: C005・C006 は通常店舗向け自動企画の対象外
  if (isExcludedShop(shopId)) {
    return json({
      ok: false,
      error_code: "SPECIAL_SHOP_EXCLUDED",
      shop_id: shopId,
      error: `${shopId} は特別枠のため、通常店舗向けSNS戦略・自動企画システムの対象外です。`
    }, 403);
  }

  const strategyStore = getSnsStrategyStore();
  const legacyStore = getLegacyAnnualPlanStore();

  // GET: 店舗ごとの全調査・戦略・48本比較・投稿実績・改善提案・AI利用料金を一括返却
  if (request.method === "GET") {
    try {
      const [
        ctx,
        crossResearch,
        market,
        competitors,
        snsAudit,
        strategy,
        previewPlan,
        postMetrics,
        optimization,
        aiUsage
      ] = await Promise.all([
        resolveReadOnlyShopContext(legacyStore, shopId, year),
        loadVersionedArtifact(strategyStore, "cross_research", shopId),
        loadVersionedArtifact(strategyStore, "market", shopId),
        loadVersionedArtifact(strategyStore, "competitors", shopId),
        loadVersionedArtifact(strategyStore, "sns_audit", shopId),
        loadVersionedArtifact(strategyStore, "strategy", shopId, { year }),
        loadVersionedArtifact(strategyStore, "preview_plan", shopId, { year }),
        loadPostMetrics(strategyStore, shopId, year),
        loadVersionedArtifact(strategyStore, "optimization", shopId, { year }),
        loadAiUsageSummary({ shopId, year }).catch(() => null)
      ]);

      const legacyPlans = Array.isArray(ctx.legacyPlan?.plans) ? ctx.legacyPlan.plans : [];
      const legacyQualityReport = legacyPlans.length > 0
        ? validateAnnualPlansQuality(legacyPlans, strategy.latest, ctx.profile)
        : null;

      const missingAll = [
        ...(crossResearch.latest?.missing_or_unavailable || []).map((x) => ({ phase: "横断Webリサーチ", ...x })),
        ...(market.latest?.missing_or_unavailable || []).map((x) => ({ phase: "市場調査", ...x })),
        ...(competitors.latest?.missing_or_unavailable || []).map((x) => ({ phase: "競合調査", ...x })),
        ...(snsAudit.latest?.missing_or_unavailable || []).map((x) => ({ phase: "SNS診断", ...x })),
        ...(strategy.latest?.missing_or_unavailable || []).map((x) => ({ phase: "SNS戦略", ...x })),
        ...(optimization.latest?.missing_or_unavailable || []).map((x) => ({ phase: "効果測定", ...x }))
      ];

      return json({
        ok: true,
        shop_id: shopId,
        year,
        profile: ctx.profile,
        last_executed: {
          cross_research: crossResearch.latest?.executed_at || null,
          market: market.latest?.executed_at || null,
          competitors: competitors.latest?.executed_at || null,
          sns_audit: snsAudit.latest?.executed_at || null,
          strategy: strategy.latest?.executed_at || null,
          preview_plan: previewPlan.latest?.executed_at || null,
          posts_updated: postMetrics?.updated_at || null,
          optimization: optimization.latest?.executed_at || null
        },
        history_counts: {
          cross_research: crossResearch.history_count,
          market: market.history_count,
          competitors: competitors.history_count,
          sns_audit: snsAudit.history_count,
          strategy: strategy.history_count,
          preview_plan: previewPlan.history_count,
          optimization: optimization.history_count
        },
        cross_web_research: crossResearch.latest,
        market_research: market.latest,
        competitor_research: competitors.latest,
        sns_audit: snsAudit.latest,
        strategy: strategy.latest,
        legacy_plan_summary: {
          exists: legacyPlans.length > 0,
          total_count: legacyPlans.length,
          updated_at: ctx.legacyPlan?.updated_at || null,
          quality_report: legacyQualityReport
        },
        preview_plan: previewPlan.latest,
        post_metrics: postMetrics,
        optimization: optimization.latest,
        missing_or_unavailable: missingAll,
        ai_usage: aiUsage?.shops?.[0] || null
      }, 200);
    } catch (err) {
      return json({ ok: false, error: err?.message || "SNS戦略データの取得に失敗しました。" }, 500);
    }
  }

  // POST: 各Phaseの実行（すべて運営側完結・既存年間企画データは変更しない）
  if (request.method === "POST") {
    const action = String(body?.action || "").trim();
    const apiKey = process.env.OPENAI_API_KEY;
    const ctx = await resolveReadOnlyShopContext(legacyStore, shopId, year, body?.profile_hint || null);

    try {
      if (action === "run_cross_web_research") {
        const result = await runCrossWebResearch({
          apiKey,
          store: strategyStore,
          shopId,
          year,
          profile: ctx.profile
        });
        return json({ ok: true, action, result }, 200);
      }

      if (action === "run_market_research") {
        const result = await runMarketResearch({
          apiKey,
          store: strategyStore,
          shopId,
          year,
          profile: ctx.profile
        });
        return json({ ok: true, action, result }, 200);
      }

      if (action === "run_competitor_research") {
        const result = await runCompetitorResearch({
          apiKey,
          store: strategyStore,
          shopId,
          year,
          profile: ctx.profile
        });
        return json({ ok: true, action, result }, 200);
      }

      if (action === "run_sns_audit") {
        const result = await runSnsAccountAudit({
          apiKey,
          store: strategyStore,
          shopId,
          year,
          profile: ctx.profile
        });
        return json({ ok: true, action, result }, 200);
      }

      if (action === "run_strategy") {
        const [crossRes, market, competitors, snsAudit, prevOpt] = await Promise.all([
          loadVersionedArtifact(strategyStore, "cross_research", shopId),
          loadVersionedArtifact(strategyStore, "market", shopId),
          loadVersionedArtifact(strategyStore, "competitors", shopId),
          loadVersionedArtifact(strategyStore, "sns_audit", shopId),
          loadVersionedArtifact(strategyStore, "optimization", shopId, { year })
        ]);
        const af = crossRes.latest?.autofill?.common_fields || {};
        const enrichedProfile = {
          ...ctx.profile,
          features: ctx.profile.features || af.features || "",
          main_products: ctx.profile.main_products || af.main_products || "",
          target_customers: ctx.profile.target_customers || af.target_customers || "",
          seasonal_events: ctx.profile.seasonal_events || af.seasonal_events || ""
        };
        const result = await runStrategyIntegration({
          apiKey,
          store: strategyStore,
          shopId,
          year,
          profile: enrichedProfile,
          marketResearch: market.latest,
          competitorResearch: competitors.latest,
          snsAudit: snsAudit.latest,
          previousOptimization: prevOpt.latest
        });
        return json({ ok: true, action, result }, 200);
      }

      if (action === "generate_preview_month") {
        const [market, competitors, snsAudit, strategy] = await Promise.all([
          loadVersionedArtifact(strategyStore, "market", shopId),
          loadVersionedArtifact(strategyStore, "competitors", shopId),
          loadVersionedArtifact(strategyStore, "sns_audit", shopId),
          loadVersionedArtifact(strategyStore, "strategy", shopId, { year })
        ]);
        if (!strategy.latest) {
          return json({ ok: false, error: "先に「店舗別SNS戦略」を策定してください。" }, 400);
        }
        const result = await generatePreviewMonthPlansWithStrategy({
          apiKey,
          strategyStore,
          shopId,
          year,
          month: Number(body?.month || 1),
          profile: ctx.profile,
          legacyPlanDoc: ctx.legacyPlan,
          strategy: strategy.latest,
          marketResearch: market.latest,
          competitorResearch: competitors.latest,
          snsAudit: snsAudit.latest,
          resetPreview: Boolean(body?.reset_preview),
          characterName: ctx.profile.character || "ご縁ガール"
        });
        return json({ ok: true, action, result }, 200);
      }

      if (action === "run_preview_plan_quality") {
        const [market, competitors, snsAudit, strategy] = await Promise.all([
          loadVersionedArtifact(strategyStore, "market", shopId),
          loadVersionedArtifact(strategyStore, "competitors", shopId),
          loadVersionedArtifact(strategyStore, "sns_audit", shopId),
          loadVersionedArtifact(strategyStore, "strategy", shopId, { year })
        ]);
        if (!strategy.latest) {
          return json({ ok: false, error: "先に「店舗別SNS戦略」を策定してください。" }, 400);
        }
        const result = await runPreviewPlanQualityPipeline({
          apiKey,
          strategyStore,
          shopId,
          year,
          profile: ctx.profile,
          legacyPlanDoc: ctx.legacyPlan,
          strategy: strategy.latest,
          marketResearch: market.latest,
          competitorResearch: competitors.latest,
          snsAudit: snsAudit.latest,
          maxRegenCount: Number(body?.max_regen_count || 4),
          characterName: ctx.profile.character || "ご縁ガール"
        });
        return json({ ok: true, action, result }, 200);
      }

      if (action === "record_post_metric") {
        const saved = await upsertPostMetric(strategyStore, {
          shopId,
          year,
          planNo: body?.plan_no,
          postUrl: body?.post_url,
          postedAt: body?.posted_at,
          mediaId: body?.media_id,
          platform: body?.platform || "instagram",
          strategyTag: body?.strategy_tag || "",
          metrics: body?.metrics || {},
          sourceType: body?.source_type || "public_fallback"
        });
        return json({ ok: true, action, ...saved }, 200);
      }

      if (action === "sync_public_post_metrics") {
        const synced = await syncPublicPostMetrics({
          store: strategyStore,
          shopId,
          year,
          profile: ctx.profile
        });
        return json({ ok: true, action, ...synced }, 200);
      }

      if (action === "run_optimization_loop") {
        const [strategy, postMetrics, previewPlan] = await Promise.all([
          loadVersionedArtifact(strategyStore, "strategy", shopId, { year }),
          loadPostMetrics(strategyStore, shopId, year),
          loadVersionedArtifact(strategyStore, "preview_plan", shopId, { year })
        ]);
        const targetPlans = Array.isArray(previewPlan.latest?.plans) && previewPlan.latest.plans.length > 0
          ? previewPlan.latest.plans
          : (Array.isArray(ctx.legacyPlan?.plans) ? ctx.legacyPlan.plans : []);
        const result = await runOptimizationLoop({
          apiKey,
          store: strategyStore,
          shopId,
          year,
          profile: ctx.profile,
          strategy: strategy.latest,
          postMetricsDoc: postMetrics,
          plans: targetPlans
        });
        return json({ ok: true, action, result }, 200);
      }

      return json({ ok: false, error: `未対応のアクションです: ${action}` }, 400);
    } catch (err) {
      return json({ ok: false, action, error: err?.message || "処理に失敗しました。" }, 502);
    }
  }

  return json({ ok: false, error: "Method not allowed" }, 405);
};
