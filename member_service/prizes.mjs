/**
 * 縁musubi Phase 2-4C：ガチャ景品マスター・在庫管理・当選〜受取・運営代替管理 (member_service/prizes.mjs)
 * - 機能フラグ ENABLE_PRIZE_MASTER=true の場合のみ有効（初期値 false＝既存ガチャ動作無変更）
 * - 新景品区分：S賞4% / A賞12% / B賞28% / C賞56%（1回200ゲームP・無料/480/980円完全同一確率）
 * - C賞50ゲームP還元は実装しない
 * - 在庫切れ時の自動別景品振替は行わない（明示的エラー返却・ポイント未消費）
 * - 提供元は登録済み設置店（registered_panel_store）または運営デジタル景品（operator_digital）のみ
 * - 外部協賛企業・団体および紹介店キャラクター景品は物理的に拒否
 * - 店舗景品はスタッフ立会い＋確認コード＋担当者記録必須（会員単独での受取済み化を禁止）
 */

import { createHash, randomInt, randomUUID } from "node:crypto";
import { fail, jstDay } from "./domain.mjs";
import { userKey } from "./store.mjs";
import { REGISTERED_PANEL_STORES, resolveRegionMeta } from "./game.mjs";

export const PRIZE_RANKS = Object.freeze([
  { rank: "S", label: "S賞", weight: 4 },
  { rank: "A", label: "A賞", weight: 12 },
  { rank: "B", label: "B賞", weight: 28 },
  { rank: "C", label: "C賞", weight: 56 },
]);

export const PRIZE_STATUSES = Object.freeze([
  "draft",
  "pending_approval",
  "approved",
  "published",
  "out_of_stock",
  "suspended",
  "expired",
  "ended",
]);

const HIGH_VALUE_REQUIRED_KEYS = Object.freeze([
  "facilityConsent",
  "providedQuantity",
  "validPeriod",
  "blackoutDates",
  "reservationMethod",
  "reservationContact",
  "usageConditions",
  "expiresAt",
  "cancellationPolicy",
  "responsibilitySplit",
]);

const REGISTERED_PANEL_MAP = new Map(REGISTERED_PANEL_STORES.map((s) => [s.storeId, s]));

export function isPrizeMasterEnabled(env = {}) {
  return String(env?.ENABLE_PRIZE_MASTER || "").trim().toLowerCase() === "true";
}

/**
 * 店舗ごとの立会い確認コード（サーバー側で決定論的または環境変数で検証・会員APIには絶対に返さない）
 */
export function resolveStoreConfirmCode(storeId, env = {}) {
  const sid = String(storeId || "").trim();
  if (!sid) return "";
  const envMapKey = `PRIZE_STORE_CODE_${sid.toUpperCase()}`;
  if (env && typeof env[envMapKey] === "string" && env[envMapKey].trim()) {
    return env[envMapKey].trim();
  }
  const secret = String(env?.PRIZE_STAFF_CODE_SECRET || "goen_test_staff_confirm_v1");
  const digest = createHash("sha256").update(`${secret}:${sid}`).digest("hex");
  const num = parseInt(digest.slice(0, 8), 16) % 10000;
  return String(num).padStart(4, "0");
}

export function drawNewPrizeRank(rollFn = (max) => randomInt(0, max)) {
  const totalWeight = PRIZE_RANKS.reduce((acc, r) => acc + r.weight, 0); // 100
  let r = rollFn(totalWeight);
  for (const item of PRIZE_RANKS) {
    if (r < item.weight) return item;
    r -= item.weight;
  }
  return PRIZE_RANKS[PRIZE_RANKS.length - 1];
}

function prizeItemKey(prizeId) {
  return `game/prizes/item/${prizeId}`;
}

function prizeTicketKey(ticketId) {
  return `game/prize_tickets/${ticketId}`;
}

const PRIZE_POOL_KEY = "game/prizes/pool";

function assertValidProvider(input) {
  const providerType = input?.provider?.providerType || input?.providerType;
  if (!["registered_panel_store", "operator_digital"].includes(providerType)) {
    fail("景品提供元は正式参加設置店（registered_panel_store）または運営デジタル景品（operator_digital）のみ許可されます。", 400, "invalid_provider");
  }
  if (input?.isExternalSponsor === true) {
    fail("外部協賛企業・団体の景品は登録できません。", 400, "external_sponsor_forbidden");
  }
  const prizeType = input?.prizeType === "digital" ? "digital" : input?.prizeType === "physical" ? "physical" : null;
  if (!prizeType) fail("景品区分（physical または digital）を指定してください。", 400);

  if (providerType === "registered_panel_store") {
    const storeId = String(input?.provider?.storeId || input?.storeId || "").trim();
    const panel = REGISTERED_PANEL_MAP.get(storeId);
    if (!panel) {
      fail(`正式参加設置店として確認できない店舗IDです（紹介店や外部店舗は不可）: ${storeId}`, 400, "unregistered_panel_store");
    }
    return {
      prizeType,
      provider: {
        providerType: "registered_panel_store",
        storeId: panel.storeId,
        storeName: panel.storeName,
        consentConfirmed: Boolean(input?.provider?.consentConfirmed),
        consentRef: String(input?.provider?.consentRef || "").trim().slice(0, 80),
        consentConfirmedAt: input?.provider?.consentConfirmed ? Number(input?.provider?.consentConfirmedAt) || Date.now() : null,
      },
    };
  }

  // operator_digital（運営デジタル景品：C賞50P還元は禁止）
  if (prizeType !== "digital") {
    fail("運営提供景品はデジタル景品（digital）のみ登録できます。", 400);
  }
  if (input?.digitalPayload?.digitalType === "game_points_refund" || Number(input?.refundGamePoints) > 0) {
    fail("新景品マスターではC賞50ゲームポイント還元は実装しない仕様です。", 400, "point_refund_forbidden");
  }
  return {
    prizeType: "digital",
    provider: {
      providerType: "operator_digital",
      storeId: null,
      storeName: "縁musubi運営事務局",
      consentConfirmed: true,
      consentRef: "OPERATOR_OFFICIAL",
      consentConfirmedAt: Date.now(),
    },
  };
}

/**
 * 1. 景品マスター登録（status: "draft"）
 */
export async function registerPrize(repo, input = {}, { operatorId, now = Date.now() } = {}) {
  if (!operatorId) fail("登録者ID（operatorId）を指定してください。", 400);
  const rankObj = PRIZE_RANKS.find((r) => r.rank === input.rank);
  if (!rankObj) fail("賞区分は S / A / B / C のいずれかを指定してください。", 400);
  const prizeName = String(input.prizeName || "").trim().slice(0, 80);
  if (!prizeName) fail("景品名称を入力してください。", 400);
  const { prizeType, provider } = assertValidProvider(input);

  const unlimited = prizeType === "digital" && input.unlimited === true;
  const totalProvided = unlimited ? 0 : Math.max(0, Math.floor(Number(input.totalProvided ?? input.stock ?? 0)));
  if (!unlimited && totalProvided <= 0) fail("在庫数（提供可能数）は1以上を指定してください。", 400);

  const validFrom = typeof input.validFrom === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.validFrom) ? input.validFrom : jstDay(now);
  const expiresAt = typeof input.expiresAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.expiresAt) ? input.expiresAt : "";
  if (!expiresAt || expiresAt < validFrom) fail("景品の有効期限（YYYY-MM-DD）を正しく指定してください。", 400);

  const prizeId = String(input.prizeId || "").trim() || `prz_${rankObj.rank}_${randomUUID().slice(0, 8)}`;
  const regionId = resolveRegionMeta(input.regionId || "nasushiobara").regionId;
  const referencePriceYen = Math.max(0, Math.floor(Number(input.referencePriceYen ?? input.retailPriceYen ?? 0) || 0));
  const storePageUrl =
    provider.providerType === "registered_panel_store" && provider.storeId
      ? `/goen-map/store.html?id=${encodeURIComponent(provider.storeId)}`
      : "";

  const record = {
    prizeId,
    prizeName,
    imageUrl: String(input.imageUrl || "").trim().slice(0, 240),
    description: String(input.description || "").trim().slice(0, 400),
    referencePriceYen,
    storePageUrl,
    prizeType,
    rank: rankObj.rank,
    rankLabel: rankObj.label,
    provider,
    regionId,
    inventory: {
      totalProvided,
      stock: totalProvided,
      reserved: 0,
      redeemed: 0,
      unlimited,
    },
    validity: {
      validFrom,
      expiresAt,
      claimWindowDays: Math.max(1, Math.min(365, Math.floor(Number(input.claimWindowDays) || 30))),
    },
    exchange: {
      conditions: String(input.conditions || "").trim().slice(0, 300),
      receiveMethod: prizeType === "physical" ? "in_store_staff_confirm" : "digital_instant",
      receiveLocation: String(input.receiveLocation || provider.storeName || "アプリ内").trim().slice(0, 120),
      precautions: String(input.precautions || "").trim().slice(0, 300),
    },
    digitalPayload: prizeType === "digital" ? input.digitalPayload || { digitalType: "digital_reward" } : null,
    highValueTerms: input.isHighValue ? input.highValueTerms || {} : null,
    isHighValue: Boolean(input.isHighValue),
    status: "draft",
    inDrawPool: false,
    meta: {
      createdAt: now,
      updatedAt: now,
      createdBy: String(operatorId),
      approvedBy: null,
      approvedAt: null,
    },
    auditHistory: [{ action: "created", actor: String(operatorId), note: "景品登録", at: now }],
  };

  await repo.atomic(prizeItemKey(prizeId), (doc) => {
    if (doc.prizeId) fail(`すでに同じ景品IDが登録されています: ${prizeId}`, 409);
    Object.assign(doc, record);
    return doc;
  });

  return record;
}

/**
 * 2. 景品の審査・承認（同意・高額景品10項目ゲート検証）
 */
export async function approvePrize(repo, prizeId, { operatorId, note = "", now = Date.now() } = {}) {
  if (!operatorId) fail("承認者ID（operatorId）を指定してください。", 400);
  return repo.atomic(prizeItemKey(prizeId), (doc) => {
    if (!doc.prizeId) fail("対象の景品が見つかりません。", 404);
    if (doc.provider?.providerType === "registered_panel_store" && !doc.provider?.consentConfirmed) {
      fail("提供設置店の同意が確認されていないため承認できません。", 400, "consent_required");
    }
    if (!doc.exchange?.conditions) {
      fail("交換条件が未設定のため承認できません。", 400, "conditions_required");
    }
    if (doc.isHighValue) {
      const missing = HIGH_VALUE_REQUIRED_KEYS.filter((k) => !doc.highValueTerms || !doc.highValueTerms[k]);
      if (missing.length > 0) {
        fail(`高額景品の必須確認項目が未確認です: ${missing.join(", ")}`, 400, "high_value_terms_incomplete");
      }
    }
    doc.status = "approved";
    doc.meta.approvedBy = String(operatorId);
    doc.meta.approvedAt = now;
    doc.meta.updatedAt = now;
    doc.auditHistory.push({ action: "approved", actor: String(operatorId), note: String(note || ""), at: now });
    return doc;
  });
}

async function syncPrizePoolIndex(repo, prize, now = Date.now()) {
  const isEligible = prize.status === "published" && prize.inDrawPool === true;
  await repo.atomic(PRIZE_POOL_KEY, (pool) => {
    if (!pool.byRank || typeof pool.byRank !== "object") pool.byRank = { S: [], A: [], B: [], C: [] };
    for (const r of ["S", "A", "B", "C"]) {
      const arr = Array.isArray(pool.byRank[r]) ? pool.byRank[r] : [];
      pool.byRank[r] = arr.filter((id) => id !== prize.prizeId);
    }
    if (isEligible && pool.byRank[prize.rank]) {
      pool.byRank[prize.rank].push(prize.prizeId);
    }
    pool.updatedAt = now;
    return pool;
  });
}

/**
 * 3. 景品の公開・抽選対象登録（approved → published）
 */
export async function publishPrize(repo, prizeId, { operatorId, inDrawPool = true, now = Date.now() } = {}) {
  if (!operatorId) fail("実行者ID（operatorId）を指定してください。", 400);
  const updated = await repo.atomic(prizeItemKey(prizeId), (doc) => {
    if (!doc.prizeId) fail("対象の景品が見つかりません。", 404);
    if (!["approved", "suspended"].includes(doc.status) || !doc.meta?.approvedBy) {
      fail("承認済み（approved）の景品のみ公開できます。", 400, "approval_required");
    }
    const today = jstDay(now);
    if (today > doc.validity.expiresAt) {
      doc.status = "expired";
      doc.inDrawPool = false;
      fail("有効期限切れのため公開できません。", 400, "prize_expired");
    }
    if (!doc.inventory.unlimited && doc.inventory.stock <= 0) {
      doc.status = "out_of_stock";
      doc.inDrawPool = false;
      fail("在庫が0のため公開できません。", 400, "prize_out_of_stock");
    }
    doc.status = "published";
    doc.inDrawPool = Boolean(inDrawPool);
    doc.meta.updatedAt = now;
    doc.auditHistory.push({ action: "published", actor: String(operatorId), note: `inDrawPool=${Boolean(inDrawPool)}`, at: now });
    return doc;
  });
  await syncPrizePoolIndex(repo, updated, now);
  return updated;
}

/**
 * 4. 提供停止・景品終了・再入荷
 */
export async function suspendPrize(repo, prizeId, { operatorId, reason = "", now = Date.now() } = {}) {
  if (!operatorId) fail("実行者ID（operatorId）を指定してください。", 400);
  const updated = await repo.atomic(prizeItemKey(prizeId), (doc) => {
    if (!doc.prizeId) fail("対象の景品が見つかりません。", 404);
    doc.status = "suspended";
    doc.inDrawPool = false;
    doc.meta.updatedAt = now;
    doc.auditHistory.push({ action: "suspended", actor: String(operatorId), note: String(reason || ""), at: now });
    return doc;
  });
  await syncPrizePoolIndex(repo, updated, now);
  return updated;
}

export async function endPrize(repo, prizeId, { operatorId, reason = "", now = Date.now() } = {}) {
  if (!operatorId) fail("実行者ID（operatorId）を指定してください。", 400);
  const updated = await repo.atomic(prizeItemKey(prizeId), (doc) => {
    if (!doc.prizeId) fail("対象の景品が見つかりません。", 404);
    doc.status = "ended";
    doc.inDrawPool = false;
    doc.meta.updatedAt = now;
    doc.auditHistory.push({ action: "ended", actor: String(operatorId), note: String(reason || ""), at: now });
    return doc;
  });
  await syncPrizePoolIndex(repo, updated, now);
  return updated;
}

export async function restockPrize(repo, prizeId, { operatorId, addStock, now = Date.now() } = {}) {
  if (!operatorId) fail("実行者ID（operatorId）を指定してください。", 400);
  const qty = Math.floor(Number(addStock));
  if (!Number.isFinite(qty) || qty <= 0) fail("再入荷数量は1以上を指定してください。", 400);
  const updated = await repo.atomic(prizeItemKey(prizeId), (doc) => {
    if (!doc.prizeId) fail("対象の景品が見つかりません。", 404);
    if (doc.inventory.unlimited) fail("無制限デジタル景品は再入荷対象外です。", 400);
    doc.inventory.stock += qty;
    doc.inventory.totalProvided += qty;
    const today = jstDay(now);
    if (doc.status === "out_of_stock" && today <= doc.validity.expiresAt) {
      doc.status = "published";
      doc.inDrawPool = true;
    }
    doc.meta.updatedAt = now;
    doc.auditHistory.push({ action: "restocked", actor: String(operatorId), note: `+${qty}`, at: now });
    return doc;
  });
  await syncPrizePoolIndex(repo, updated, now);
  return updated;
}

/**
 * 5. 公開中景品一覧取得（ホワイトリスト項目のみ返却・内部同意番号や確認コードは非公開）
 */
export async function listPublicPrizes(repo, { now = Date.now() } = {}) {
  const pool = (await repo.get(PRIZE_POOL_KEY).catch(() => null)) || { byRank: { S: [], A: [], B: [], C: [] } };
  const today = jstDay(now);
  const allIds = ["S", "A", "B", "C"].flatMap((r) => (Array.isArray(pool.byRank?.[r]) ? pool.byRank[r] : []));
  const items = await Promise.all(allIds.map((id) => repo.get(prizeItemKey(id)).catch(() => null)));
  return items
    .filter((p) => {
      if (!p || p.status !== "published" || !p.inDrawPool || !p.meta?.approvedBy) return false;
      if (today < p.validity.validFrom || today > p.validity.expiresAt) return false;
      if (!p.inventory.unlimited && p.inventory.stock <= 0) return false;
      return true;
    })
    .map((p) => {
      const refPrice = Math.max(0, Math.floor(Number(p.referencePriceYen) || 0));
      const storeUrl =
        p.storePageUrl ||
        (p.provider?.providerType === "registered_panel_store" && p.provider?.storeId
          ? `/goen-map/store.html?id=${encodeURIComponent(p.provider.storeId)}`
          : "");
      return {
        prizeId: p.prizeId,
        prizeName: p.prizeName,
        imageUrl: p.imageUrl,
        description: p.description,
        referencePriceYen: refPrice,
        referencePriceLabel: refPrice > 0 ? `通常 ${refPrice.toLocaleString("ja-JP")}円相当` : "",
        prizeType: p.prizeType,
        rank: p.rank,
        rankLabel: p.rankLabel,
        providerStoreId: p.provider.storeId || "",
        providerName: p.provider.storeName,
        providerType: p.provider.providerType,
        storePageUrl: storeUrl,
        regionId: p.regionId,
        stockBadge: p.inventory.unlimited ? "デジタル景品" : p.inventory.stock <= 5 ? "残りわずか" : "在庫あり",
        expiresAt: p.validity.expiresAt,
        conditions: p.exchange.conditions,
        receiveMethod: p.exchange.receiveMethod,
        receiveLocation: p.exchange.receiveLocation,
        precautions: p.exchange.precautions,
      };
    });
}

/**
 * 6. 抽選時の原子的在庫確保（在庫切れ時は自動で別景品に振り替えない！）
 */
export async function reservePrizeForRank(repo, rank, { now = Date.now() } = {}) {
  const pool = (await repo.get(PRIZE_POOL_KEY).catch(() => null)) || { byRank: {} };
  const ids = Array.isArray(pool.byRank?.[rank]) ? pool.byRank[rank] : [];
  const today = jstDay(now);

  for (const prizeId of ids) {
    let reservedPrize = null;
    await repo.atomic(prizeItemKey(prizeId), (doc) => {
      if (!doc || !doc.prizeId) return doc;
      if (doc.status !== "published" || !doc.inDrawPool || !doc.meta?.approvedBy) return doc;
      if (today < doc.validity.validFrom || today > doc.validity.expiresAt) {
        if (today > doc.validity.expiresAt) {
          doc.status = "expired";
          doc.inDrawPool = false;
        }
        return doc;
      }
      if (!doc.inventory.unlimited) {
        if (doc.inventory.stock <= 0) {
          doc.status = "out_of_stock";
          doc.inDrawPool = false;
          return doc;
        }
        doc.inventory.stock -= 1;
        doc.inventory.reserved += 1;
        if (doc.inventory.stock === 0) {
          doc.status = "out_of_stock";
          doc.inDrawPool = false;
        }
      } else {
        doc.inventory.reserved += 1;
      }
      doc.meta.updatedAt = now;
      reservedPrize = structuredClone(doc);
      return doc;
    });

    if (reservedPrize) {
      if (reservedPrize.status === "out_of_stock" || reservedPrize.status === "expired") {
        await syncPrizePoolIndex(repo, reservedPrize, now);
      }
      return reservedPrize;
    }
  }

  // 在庫切れ・有効景品なし：自動で別景品へ振り替えず、明示的にエラー返却（ポイント未消費を保証）
  fail(
    `現在、${rank}賞の抽選可能な景品在庫がありません。自動振替は行わず、ポイントも消費されていません。`,
    409,
    "prize_out_of_stock"
  );
}

/**
 * 補償ロールバック：在庫確保後に会員ポイント消費が失敗した場合に在庫を戻す
 */
export async function releaseReservedPrize(repo, prizeId, { now = Date.now() } = {}) {
  if (!prizeId) return;
  const restored = await repo.atomic(prizeItemKey(prizeId), (doc) => {
    if (!doc || !doc.prizeId) return doc;
    if (!doc.inventory.unlimited) {
      doc.inventory.stock += 1;
      doc.inventory.reserved = Math.max(0, (Number(doc.inventory.reserved) || 0) - 1);
      if (doc.status === "out_of_stock" && jstDay(now) <= doc.validity.expiresAt) {
        doc.status = "published";
        doc.inDrawPool = true;
      }
    } else {
      doc.inventory.reserved = Math.max(0, (Number(doc.inventory.reserved) || 0) - 1);
    }
    doc.meta.updatedAt = now;
    return doc;
  });
  await syncPrizePoolIndex(repo, restored, now);
}

/**
 * 7. 当選チケット発行（実物：unredeemed / デジタル：delivered）
 */
export async function issuePrizeTicket(repo, { uid, memberId, prize, claimCode, now = Date.now() }) {
  const ticketId = `tkt_${randomUUID().slice(0, 12)}`;
  const isDigital = prize.prizeType === "digital";
  const ticket = {
    ticketId,
    uid,
    memberId: memberId || "",
    prizeId: prize.prizeId,
    prizeName: prize.prizeName,
    imageUrl: prize.imageUrl || "",
    referencePriceYen: Math.max(0, Math.floor(Number(prize.referencePriceYen) || 0)),
    prizeType: prize.prizeType,
    rank: prize.rank,
    rankLabel: prize.rankLabel,
    providerStoreId: prize.provider.storeId,
    providerName: prize.provider.storeName,
    storePageUrl:
      prize.storePageUrl ||
      (prize.provider?.providerType === "registered_panel_store" && prize.provider?.storeId
        ? `/goen-map/store.html?id=${encodeURIComponent(prize.provider.storeId)}`
        : ""),
    receiveMethod: prize.exchange.receiveMethod,
    receiveLocation: prize.exchange.receiveLocation,
    conditions: prize.exchange.conditions,
    claimCode,
    expiresAt: prize.validity.expiresAt,
    status: isDigital ? "delivered" : "unredeemed",
    createdAt: now,
    deliveredAt: isDigital ? now : null,
    redeemedAt: null,
    redeemedByStaff: null,
    originalPrize: null,
    replacedPrize: null,
    replacementNotice: null,
    auditHistory: [
      {
        action: isDigital ? "issued_and_delivered_digital" : "issued_physical",
        actor: "system:gacha",
        note: `${prize.rankLabel} ${prize.prizeName}`,
        at: now,
      },
    ],
  };

  await repo.atomic(prizeTicketKey(ticketId), (doc) => {
    Object.assign(doc, ticket);
    return doc;
  });
  return ticket;
}

/**
 * 8. 会員本人の当選チケット一覧取得（本人以外は閲覧不可）
 */
export async function listMemberPrizeTickets(repo, uid, { now = Date.now() } = {}) {
  const state = (await repo.get(userKey(uid))) || {};
  const ids = Array.isArray(state.game?.prizeTicketIds) ? state.game.prizeTicketIds : [];
  const today = jstDay(now);
  const tickets = await Promise.all(ids.map((id) => repo.get(prizeTicketKey(id)).catch(() => null)));
  return tickets
    .filter((t) => t && t.uid === uid)
    .map((t) => ({
      ...t,
      effectiveStatus: t.status === "unredeemed" && today > t.expiresAt ? "expired" : t.status,
    }));
}

/**
 * 9. 店舗景品の受取確認（スタッフ立会い必須・会員単独での受取済み化を禁止・二重受取409防止）
 */
export async function redeemPrizeTicketWithStaff(repo, uid, ticketId, input = {}, { env = {}, now = Date.now() } = {}) {
  if (!ticketId) fail("チケットIDを指定してください。", 400);
  const staffName = String(input.staffName || "").trim().slice(0, 40);
  const staffConfirmed = input.staffConfirmed === true;
  const storeConfirmCode = String(input.storeConfirmCode || "").trim();

  if (!staffConfirmed || !staffName) {
    fail("店舗スタッフ立会いの確認と担当者名の記録が必要です（会員のみでは受取完了にできません）。", 400, "staff_confirmation_required");
  }

  let updatedTicket = null;
  await repo.atomic(prizeTicketKey(ticketId), (doc) => {
    if (!doc || !doc.ticketId || doc.uid !== uid) {
      fail("対象の当選チケットが見つかりません。", 404, "ticket_not_found");
    }
    if (doc.prizeType !== "physical") {
      fail("デジタル景品はすでに付与済みのため店頭受取操作は不要です。", 400, "not_physical_prize");
    }
    if (doc.status === "redeemed") {
      fail("この景品はすでに受取済みです（二重受取不可）。", 409, "already_redeemed");
    }
    if (doc.status !== "unredeemed") {
      fail(`このチケットは現在受取できません（状態：${doc.status}）。`, 400, "ticket_not_redeemable");
    }
    const today = jstDay(now);
    if (today > doc.expiresAt) {
      doc.status = "expired";
      fail("受取有効期限を過ぎています。", 400, "ticket_expired");
    }

    // 対象景品・店舗確認コード検証（会員単独操作を物理的に防止）
    if (input.prizeId && input.prizeId !== doc.prizeId) {
      fail("対象景品IDが一致しません。", 400, "prize_mismatch");
    }
    const expectedCode = resolveStoreConfirmCode(doc.providerStoreId, env);
    if (!storeConfirmCode || storeConfirmCode !== expectedCode) {
      fail("店舗スタッフの確認コードが一致しません。店頭スタッフ立会いのもと確認コードを入力してください。", 403, "invalid_store_confirm_code");
    }

    doc.status = "redeemed";
    doc.redeemedAt = now;
    doc.redeemedByStaff = staffName;
    doc.auditHistory.push({
      action: "redeemed_in_store",
      actor: `staff:${staffName}`,
      note: `storeId=${doc.providerStoreId}`,
      at: now,
    });
    updatedTicket = structuredClone(doc);
    return doc;
  });

  // 景品マスター側の reserved → redeemed 整合更新
  if (updatedTicket?.prizeId) {
    await repo.atomic(prizeItemKey(updatedTicket.prizeId), (p) => {
      if (p && p.inventory) {
        p.inventory.reserved = Math.max(0, (Number(p.inventory.reserved) || 0) - 1);
        p.inventory.redeemed = (Number(p.inventory.redeemed) || 0) + 1;
        p.meta.updatedAt = now;
      }
      return p;
    });
  }

  return updatedTicket;
}

/**
 * 10. 運営承認による当選チケットの代替景品変更（自動代替禁止・権利保護・通知・変更履歴必須）
 */
export async function replacePrizeTicketByOperator(
  repo,
  ticketId,
  { newPrizeId, operatorId, reason, noticeMessage = "", now = Date.now() } = {}
) {
  if (!operatorId) fail("承認者（運営者ID）を指定してください。", 400);
  if (!reason || !String(reason).trim()) fail("景品変更の理由を入力してください。", 400);
  if (!newPrizeId) fail("代替先の承認済み景品IDを指定してください。", 400);

  const newPrize = await repo.get(prizeItemKey(newPrizeId));
  if (!newPrize || !newPrize.prizeId) fail("代替先の景品が見つかりません。", 404);
  if (!["approved", "published"].includes(newPrize.status) || !newPrize.meta?.approvedBy) {
    fail("代替景品は運営が承認済みの景品のみ指定できます。", 400, "replacement_prize_not_approved");
  }

  let updatedTicket = null;
  await repo.atomic(prizeTicketKey(ticketId), (doc) => {
    if (!doc || !doc.ticketId) fail("対象の当選チケットが見つかりません。", 404);
    if (doc.status === "redeemed") fail("すでに受取済みのチケットは代替変更できません。", 409);

    const origSnapshot = doc.originalPrize || {
      prizeId: doc.prizeId,
      prizeName: doc.prizeName,
      prizeType: doc.prizeType,
      rank: doc.rank,
      providerStoreId: doc.providerStoreId,
      providerName: doc.providerName,
    };
    const nextSnapshot = {
      prizeId: newPrize.prizeId,
      prizeName: newPrize.prizeName,
      prizeType: newPrize.prizeType,
      rank: newPrize.rank,
      providerStoreId: newPrize.provider.storeId,
      providerName: newPrize.provider.storeName,
    };

    doc.originalPrize = origSnapshot;
    doc.replacedPrize = nextSnapshot;
    doc.prizeId = newPrize.prizeId;
    doc.prizeName = newPrize.prizeName;
    doc.prizeType = newPrize.prizeType;
    doc.providerStoreId = newPrize.provider.storeId;
    doc.providerName = newPrize.provider.storeName;
    doc.receiveLocation = newPrize.exchange.receiveLocation;
    doc.conditions = newPrize.exchange.conditions;
    doc.status = newPrize.prizeType === "digital" ? "delivered" : "unredeemed";
    if (newPrize.prizeType === "digital") doc.deliveredAt = now;
    doc.replacementNotice = {
      notifiedAt: now,
      approvedBy: String(operatorId),
      reason: String(reason).trim(),
      message:
        String(noticeMessage || "").trim() ||
        `「${origSnapshot.prizeName}」の提供変更に伴い、運営承認のうえ代替景品「${nextSnapshot.prizeName}」へ変更いたしました。`,
    };
    doc.auditHistory.push({
      action: "replaced_by_operator",
      actor: String(operatorId),
      note: `${origSnapshot.prizeId} -> ${nextSnapshot.prizeId} (${String(reason).trim()})`,
      at: now,
    });
    updatedTicket = structuredClone(doc);
    return doc;
  });

  return updatedTicket;
}
