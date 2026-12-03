import { getStore, getDeployStore } from "@netlify/blobs";

export const EXCLUDED_SPECIAL_SHOPS = new Set(["C005", "C006"]);

export function isExcludedShop(shopId) {
  return EXCLUDED_SPECIAL_SHOPS.has(String(shopId || "").trim().toUpperCase());
}

export function sanitizeShopId(raw) {
  return String(raw || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 64);
}

export function sanitizeYear(raw) {
  const n = Number(raw);
  if (Number.isInteger(n) && n >= 2024 && n <= 2035) return n;
  return new Date().getFullYear();
}

export function getSnsStrategyStore() {
  const production = process.env.CONTEXT === "production";
  return production
    ? getStore({ name: "goen-sns-strategy-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-sns-strategy-preview-v1", consistency: "strong" });
}

export function getLegacyAnnualPlanStore() {
  const production = process.env.CONTEXT === "production";
  return production
    ? getStore({ name: "goen-partner-annual-plans-v1", consistency: "strong" })
    : getDeployStore({ name: "goen-partner-annual-plans-preview-v1", consistency: "strong" });
}

/**
 * 独立キーのパス定義（既存 profile:{shopId} / plan:{shopId}:{year} とは完全分離）
 */
export function buildArtifactKeys(domain, shopId, year = null) {
  const sid = sanitizeShopId(shopId);
  const base = year ? `${domain}/${sid}/${sanitizeYear(year)}` : `${domain}/${sid}`;
  return {
    latest: `${base}/latest.json`,
    historyPrefix: `${base}/history/`,
    historyAt: (tsIso) => `${base}/history/${String(tsIso).replace(/[:.]/g, "-")}.json`
  };
}

/**
 * 前回保存データとの簡易差分サマリーを生成
 */
export function computeSummaryDiff(previousDoc, nextDoc, summaryKeys = []) {
  if (!previousDoc || typeof previousDoc !== "object") {
    return {
      has_previous: false,
      previous_executed_at: null,
      changed_fields: [],
      note: "初回実行のため前回差分はありません。"
    };
  }
  const changed = [];
  for (const key of summaryKeys) {
    const prevVal = JSON.stringify(previousDoc[key] ?? null);
    const nextVal = JSON.stringify(nextDoc[key] ?? null);
    if (prevVal !== nextVal) {
      changed.push(key);
    }
  }
  return {
    has_previous: true,
    previous_executed_at: previousDoc.executed_at || previousDoc.updated_at || null,
    changed_fields: changed,
    note: changed.length > 0
      ? `前回（${previousDoc.executed_at || "不明"}）から ${changed.length} 項目が更新されました。`
      : "前回実行から主要項目に変化はありません。"
  };
}

/**
 * 履歴を保持しつつ latest.json と history/{ts}.json を保存
 */
export async function saveVersionedArtifact(store, domain, shopId, payload, { year = null, diffKeys = [] } = {}) {
  const keys = buildArtifactKeys(domain, shopId, year);
  const previous = await store.get(keys.latest, { type: "json" }).catch(() => null);
  const executedAt = payload.executed_at || new Date().toISOString();
  const diff = computeSummaryDiff(previous, payload, diffKeys);

  const docToSave = {
    ...payload,
    shop_id: sanitizeShopId(shopId),
    ...(year ? { year: sanitizeYear(year) } : {}),
    executed_at: executedAt,
    diff_from_previous: diff
  };

  await Promise.all([
    store.setJSON(keys.latest, docToSave),
    store.setJSON(keys.historyAt(executedAt), docToSave)
  ]);

  return docToSave;
}

export async function loadVersionedArtifact(store, domain, shopId, { year = null } = {}) {
  const keys = buildArtifactKeys(domain, shopId, year);
  const latest = await store.get(keys.latest, { type: "json" }).catch(() => null);
  const listed = await store.list({ prefix: keys.historyPrefix }).catch(() => ({ blobs: [] }));
  const historyCount = Array.isArray(listed?.blobs) ? listed.blobs.length : 0;
  return { latest, history_count: historyCount };
}

/**
 * 出典URL・取得日時・取得方法・確度の正規化
 */
export function normalizeSources(rawSources = [], defaultMethod = "openai_web_search", defaultFetchedAt = null) {
  const fetchedAt = defaultFetchedAt || new Date().toISOString();
  const seen = new Set();
  const out = [];
  for (const s of (Array.isArray(rawSources) ? rawSources : [])) {
    if (!s) continue;
    const url = typeof s === "string" ? s.trim() : String(s.url || "").trim();
    if (!url || !/^https?:\/\//i.test(url)) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    const conf = typeof s === "object" && ["high", "medium", "low"].includes(s.confidence)
      ? s.confidence
      : "medium";
    out.push({
      url: url.slice(0, 500),
      title: typeof s === "object" ? String(s.title || "").trim().slice(0, 160) : "",
      fetched_at: (typeof s === "object" && s.fetched_at) ? String(s.fetched_at) : fetchedAt,
      method: (typeof s === "object" && s.method) ? String(s.method) : defaultMethod,
      confidence: conf
    });
    if (out.length >= 25) break;
  }
  return out;
}

/**
 * 未取得・取得不可・代替・推定項目の正規化
 */
export function normalizeMissingItems(items = []) {
  return (Array.isArray(items) ? items : [])
    .filter((x) => x && typeof x === "object" && x.item)
    .map((x) => ({
      item: String(x.item).trim().slice(0, 120),
      status: ["unavailable", "fallback", "estimated"].includes(x.status) ? x.status : "unavailable",
      reason: String(x.reason || "").trim().slice(0, 300)
    }))
    .slice(0, 30);
}
