import { test } from "node:test";
import assert from "node:assert/strict";
import { MemoryRepository } from "../member_service/store.mjs";
import { createMemberApi } from "../member_service/api.mjs";
import { getCurrentSeason, spinGacha, voidLedgerEntry } from "../member_service/game.mjs";

const NOW_SPRING = Date.UTC(2027, 3, 10, 3, 0, 0); // 2027-04-10 12:00 JST (春編)
const NOW_WINTER_JAN = Date.UTC(2027, 0, 15, 3, 0, 0); // 2027-01-15 12:00 JST (冬編)

function setup(now = NOW_SPRING) {
  const repo = new MemoryRepository();
  const api = createMemberApi({
    repo,
    env: {},
    clock: () => now,
    authenticate: async (token) => {
      if (!["alice", "bob"].includes(token)) {
        throw Object.assign(Error("Unauthorized"), { status: 401 });
      }
      return { sub: token, email_verified: true, email: `${token}@example.test` };
    },
  });
  return { repo, api };
}

async function call(api, path, { method = "GET", body, token = "alice" } = {}) {
  const r = await api(
    new Request("https://example.test/api/member-app" + path, {
      method,
      headers: {
        ...(token ? { Authorization: "Bearer " + token } : {}),
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  );
  return { status: r.status, data: await r.json() };
}

test("年4シーズン（春夏秋冬）を正しく判定し、1〜2月は前年冬編として連続管理される", () => {
  assert.equal(getCurrentSeason(Date.UTC(2027, 2, 1, 0, 0)).key, "spring");
  assert.equal(getCurrentSeason(Date.UTC(2027, 5, 1, 0, 0)).key, "summer");
  assert.equal(getCurrentSeason(Date.UTC(2027, 8, 1, 0, 0)).key, "autumn");
  assert.equal(getCurrentSeason(Date.UTC(2026, 11, 20, 0, 0)).seasonId, "nasu-2026-winter");
  assert.equal(getCurrentSeason(NOW_WINTER_JAN).seasonId, "nasu-2026-winter");
});

test("公開エンドポイント /game/public で2ポイント分離構造・商品指定割引券・実登録店舗を取得できる", async () => {
  const { api } = setup();
  const res = await call(api, "/game/public", { token: null });
  assert.equal(res.status, 200);
  assert.equal(res.data.pointSystem.separated, true);
  assert.equal(res.data.pointSystem.interchangeAllowed, false);
  assert.ok(res.data.storeVouchers.length >= 3);
  assert.equal(res.data.characterDex[0].storeId, "C001");
  assert.ok(res.data.adventure.seasonalEvent.id);
  assert.ok(res.data.adventure.missions.length >= 4);
  assert.equal(res.data.adventure.progress.level, 1);
});

test("購入ポイントとゲームポイントが完全分離され、用途外利用は拒否される", async () => {
  const { repo, api } = setup(NOW_SPRING);

  // 1. レシート登録（10,000円 → 5% = 500 購入ポイント）
  const rec = await call(api, "/game/receipt", {
    method: "POST",
    body: { storeName: "のんのん屋", amount: 10000, receiptDate: "2027-04-10", hasPhoto: true },
  });
  assert.equal(rec.status, 200);
  assert.equal(rec.data.pointType, "purchase");
  assert.equal(rec.data.awardedPoints, 500);
  assert.equal(rec.data.game.pointSystem.purchasePoints.balance, 500);
  assert.equal(rec.data.game.pointSystem.gamePoints.balance, 0);

  // 2. 購入ポイントだけでは協賛品ガチャに参加できない（400）
  const badGacha = await call(api, "/game/gacha", { method: "POST", body: {} });
  assert.equal(badGacha.status, 400);
  assert.equal(badGacha.data.code, "insufficient_game_points");

  // 3. 購入ポイント500Pで商品指定割引券（いちごパフェ500円引き）と交換 → 利用済み処理 → 二重利用拒否
  const vch = await call(api, "/game/voucher/exchange", {
    method: "POST",
    body: { voucherId: "vch_nonnonya_parfait" },
  });
  assert.equal(vch.status, 200);
  assert.match(vch.data.voucher.claimCode, /^VCH-[0-9A-F]{8}$/);
  assert.equal(vch.data.game.pointSystem.purchasePoints.balance, 0);

  const redeem1 = await call(api, "/game/voucher/redeem", {
    method: "POST",
    body: { issuedId: vch.data.voucher.id },
  });
  assert.equal(redeem1.status, 200);
  assert.equal(redeem1.data.voucher.status, "used");

  const redeem2 = await call(api, "/game/voucher/redeem", {
    method: "POST",
    body: { issuedId: vch.data.voucher.id },
  });
  assert.equal(redeem2.status, 409);

  // 4. パネルチェックインでゲームポイント獲得（1日1回100P）→ 2店舗目も100Pで計200P、購入ポイントは0のまま
  const p1 = await call(api, "/game/panel-encounter", { method: "POST", body: { storeId: "C001" } });
  assert.equal(p1.status, 200);
  assert.equal(p1.data.pointType, "game");
  assert.equal(p1.data.awardedPoints, 100);
  assert.equal(p1.data.game.pointSystem.gamePoints.balance, 100);
  assert.equal(p1.data.game.pointSystem.purchasePoints.balance, 0);

  const p2 = await call(api, "/game/panel-encounter", { method: "POST", body: { storeId: "C003" } });
  assert.equal(p2.status, 200);
  assert.equal(p2.data.awardedPoints, 100);
  assert.equal(p2.data.game.pointSystem.gamePoints.balance, 200);

  // 5. ゲームポイントだけでは商品指定割引券と交換できない（400）
  const badVoucher = await call(api, "/game/voucher/exchange", {
    method: "POST",
    body: { voucherId: "vch_nasu_bread" },
  });
  assert.equal(badVoucher.status, 400);
  assert.equal(badVoucher.data.code, "insufficient_purchase_points");

  // 6. ゲームポイント200Pで協賛品ガチャ参加 → 残高0P
  const gacha = await spinGacha(repo, "alice", NOW_SPRING, { rollFn: () => 0 });
  assert.equal(gacha.result.tier, "特賞");
  assert.match(gacha.result.claimCode, /^GCH-[0-9A-F]{8}$/);
  assert.equal(gacha.game.pointSystem.gamePoints.balance, 0);

  // 7. ポイント台帳の取消処理（返品・不正対応）が正しく残高を戻す
  const p1Ledger = gacha.game.pointLedger.find((e) => e.reason.includes("パネルチェックイン（那須ミッドシティホテル）"));
  const voidRes = await voidLedgerEntry(repo, "alice", p1Ledger.id, NOW_SPRING);
  assert.equal(voidRes.voided.voided, true);
  assert.equal(voidRes.game.pointSystem.gamePoints.earned, 100);
});

test("旅行モード（チェックイン日〜チェックアウト日・連泊対応）・翌日再チェックイン100P・1日3キャラ300ゲームPミッションが動作する", async () => {
  let currentNow = NOW_SPRING; // 2027-04-10 JST
  const repo = new MemoryRepository();
  const api = createMemberApi({
    repo,
    env: {},
    clock: () => currentNow,
    authenticate: async () => ({ sub: "alice", email_verified: true, email: "alice@example.test" }),
  });

  const multiNight = await call(api, "/game/mode", {
    method: "POST",
    body: { mode: "travel", checkInDate: "2027-04-08", checkOutDate: "2027-04-12", arrivalDate: "2027-04-08", hotelName: "那須ミッドシティホテル" },
  });
  assert.equal(multiNight.status, 200);
  assert.equal(multiNight.data.travelStay.active, true);
  assert.equal(multiNight.data.travelStay.stayDays, 5);
  assert.equal(multiNight.data.travelStay.phase, "during");

  await call(api, "/game/panel-encounter", { method: "POST", body: { storeId: "C001" } });
  await call(api, "/game/panel-encounter", { method: "POST", body: { storeId: "C003" } });
  const p3 = await call(api, "/game/panel-encounter", { method: "POST", body: { storeId: "C007" } });
  assert.equal(p3.data.game.pointSystem.gamePoints.balance, 300);
  assert.equal(p3.data.game.nationalEvent.totalActions, 3);
  assert.equal(p3.data.game.leaderboard.length, 1);
  assert.equal(p3.data.game.leaderboard[0].visitedCount, 3);

  const daily3 = p3.data.game.missions.find((m) => m.type === "claimable");
  const claim = await call(api, "/game/mission/claim", { method: "POST", body: { missionId: daily3.id } });
  assert.equal(claim.status, 200);
  assert.equal(claim.data.game.pointSystem.gamePoints.balance, 600);

  // 翌日（2027-04-11 JST）に同じC001で再チェックイン → 100P獲得（計700P）
  currentNow = NOW_SPRING + 86400000;
  const nextDay = await call(api, "/game/panel-encounter", { method: "POST", body: { storeId: "C001" } });
  assert.equal(nextDay.status, 200);
  assert.equal(nextDay.data.awardedPoints, 100);
  assert.equal(nextDay.data.game.pointSystem.gamePoints.balance, 700);
});
