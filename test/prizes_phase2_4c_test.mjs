import test from "node:test";
import assert from "node:assert/strict";
import { createMemberApi } from "../member_service/api.mjs";
import { MemoryRepository, userKey } from "../member_service/store.mjs";
import { spinGacha } from "../member_service/game.mjs";
import {
  PRIZE_RANKS,
  approvePrize,
  drawNewPrizeRank,
  listPublicPrizes,
  publishPrize,
  registerPrize,
  replacePrizeTicketByOperator,
  resolveStoreConfirmCode,
  restockPrize,
  suspendPrize,
} from "../member_service/prizes.mjs";

const NOW_SPRING = Date.UTC(2027, 3, 10, 3, 0, 0);

async function call(api, pathUrl, { method = "GET", body, token = "u1" } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await api(
    new Request(`https://goengirl2.netlify.app/api/member-app${pathUrl}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  );
  return { status: res.status, data: await res.json() };
}

function makeApi(repo, { env = {}, clock = () => NOW_SPRING } = {}) {
  return createMemberApi({
    repo,
    env,
    clock,
    authenticate: async (token) => ({
      sub: token,
      email_verified: true,
      email: `${token}@example.test`,
    }),
  });
}

async function seedGamePoints(repo, uid, points = 1000, legacyHistory = []) {
  await repo.atomic(userKey(uid), (s) => {
    Object.assign(s, {
      memberId: `GG-${uid.toUpperCase()}`,
      game: {
        mode: "local",
        gamePointsEarned: points,
        gamePointsSpent: 0,
        gachaHistory: legacyHistory,
      },
    });
  });
}

test("Phase 2-4C：景品マスター登録・提供元/同意/高額10項目/C賞50P還元禁止・確率区分(4/12/28/56%)・機能フラグOFF非影響", async () => {
  const repo = new MemoryRepository();

  // 1. 確率区分検証（S4% / A12% / B28% / C56%・合計100%）
  assert.deepEqual(
    PRIZE_RANKS.map((r) => [r.rank, r.weight]),
    [
      ["S", 4],
      ["A", 12],
      ["B", 28],
      ["C", 56],
    ]
  );
  assert.equal(drawNewPrizeRank(() => 0).rank, "S");
  assert.equal(drawNewPrizeRank(() => 3).rank, "S");
  assert.equal(drawNewPrizeRank(() => 4).rank, "A");
  assert.equal(drawNewPrizeRank(() => 15).rank, "A");
  assert.equal(drawNewPrizeRank(() => 16).rank, "B");
  assert.equal(drawNewPrizeRank(() => 43).rank, "B");
  assert.equal(drawNewPrizeRank(() => 44).rank, "C");
  assert.equal(drawNewPrizeRank(() => 99).rank, "C");

  // 2. 外部協賛・紹介店・C賞50P還元は登録拒否
  await assert.rejects(
    () =>
      registerPrize(
        repo,
        { prizeName: "外部協賛品", prizeType: "physical", rank: "A", providerType: "external", expiresAt: "2027-06-30", stock: 5 },
        { operatorId: "op1", now: NOW_SPRING }
      ),
    /正式参加設置店/
  );
  await assert.rejects(
    () =>
      registerPrize(
        repo,
        {
          prizeName: "紹介店キャラ景品",
          prizeType: "physical",
          rank: "B",
          providerType: "registered_panel_store",
          storeId: "SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b",
          expiresAt: "2027-06-30",
          stock: 5,
        },
        { operatorId: "op1", now: NOW_SPRING }
      ),
    /正式参加設置店として確認できない/
  );
  await assert.rejects(
    () =>
      registerPrize(
        repo,
        {
          prizeName: "C賞50P還元",
          prizeType: "digital",
          rank: "C",
          providerType: "operator_digital",
          unlimited: true,
          expiresAt: "2027-06-30",
          digitalPayload: { digitalType: "game_points_refund" },
        },
        { operatorId: "op1", now: NOW_SPRING }
      ),
    /C賞50ゲームポイント還元は実装しない/
  );

  // 3. 同意未確認の設置店景品・高額10項目未確認の承認拒否
  const unconsented = await registerPrize(
    repo,
    {
      prizeId: "prz_unconsented",
      prizeName: "のんのん屋 フルーツ",
      prizeType: "physical",
      rank: "A",
      provider: { providerType: "registered_panel_store", storeId: "C007", consentConfirmed: false },
      stock: 5,
      expiresAt: "2027-06-30",
      conditions: "1会計1枚",
    },
    { operatorId: "op1", now: NOW_SPRING }
  );
  await assert.rejects(() => approvePrize(repo, unconsented.prizeId, { operatorId: "op1", now: NOW_SPRING }), /同意が確認されていない/);

  const hvIncomplete = await registerPrize(
    repo,
    {
      prizeId: "prz_hv_inc",
      prizeName: "那須ミッドシティホテル 宿泊券",
      prizeType: "physical",
      rank: "S",
      isHighValue: true,
      highValueTerms: { facilityConsent: true }, // 9項目不足
      provider: { providerType: "registered_panel_store", storeId: "C001", consentConfirmed: true, consentRef: "C001-01" },
      stock: 2,
      expiresAt: "2027-06-30",
      conditions: "事前予約制",
    },
    { operatorId: "op1", now: NOW_SPRING }
  );
  await assert.rejects(() => approvePrize(repo, hvIncomplete.prizeId, { operatorId: "op1", now: NOW_SPRING }), /高額景品の必須確認項目/);

  // 4. 正常登録→承認→公開→一覧取得
  const validPrize = await registerPrize(
    repo,
    {
      prizeId: "prz_c007_ok",
      prizeName: "のんのん屋 完熟いちご引換券",
      prizeType: "physical",
      rank: "A",
      provider: { providerType: "registered_panel_store", storeId: "C007", consentConfirmed: true, consentRef: "C007-2027-01" },
      stock: 5,
      expiresAt: "2027-06-30",
      conditions: "店頭スタッフ立会い確認",
    },
    { operatorId: "op1", now: NOW_SPRING }
  );
  await approvePrize(repo, validPrize.prizeId, { operatorId: "op1", now: NOW_SPRING });
  await publishPrize(repo, validPrize.prizeId, { operatorId: "op1", now: NOW_SPRING });

  const pubList = await listPublicPrizes(repo, { now: NOW_SPRING });
  assert.equal(pubList.length, 1);
  assert.equal(pubList[0].prizeId, "prz_c007_ok");
  assert.equal("consentRef" in pubList[0], false); // 内部情報は非公開

  // 5. 機能フラグ OFF（初期値）では旧ガチャそのまま＆新景品APIは無効応答
  const apiOff = makeApi(repo, { env: {} });
  const prOff = await call(apiOff, "/game/prizes", { token: null });
  assert.equal(prOff.data.enabled, false);
  assert.deepEqual(prOff.data.prizes, []);
});

test("Phase 2-4C：同時抽選の在庫二重消費防止・在庫切れ時自動振替禁止・旧履歴保護・冪等再送・スタッフ立会い受取・二重受取防止・運営代替承認", async () => {
  const repo = new MemoryRepository();
  const envOn = { ENABLE_PRIZE_MASTER: "true", PRIZE_STAFF_CODE_SECRET: "test_secret_2027" };

  // A賞（実物・在庫1）と C賞（運営デジタル・無制限・ポイント還元なし）を登録・承認・公開
  const pA = await registerPrize(
    repo,
    {
      prizeId: "prz_A_stock1",
      prizeName: "のんのん屋 限定ギフト（在庫1）",
      prizeType: "physical",
      rank: "A",
      provider: { providerType: "registered_panel_store", storeId: "C007", consentConfirmed: true, consentRef: "C007-01" },
      stock: 1,
      expiresAt: "2027-06-30",
      conditions: "店頭立会い受取",
    },
    { operatorId: "op1", now: NOW_SPRING }
  );
  await approvePrize(repo, pA.prizeId, { operatorId: "op1", now: NOW_SPRING });
  await publishPrize(repo, pA.prizeId, { operatorId: "op1", now: NOW_SPRING });

  const pC = await registerPrize(
    repo,
    {
      prizeId: "prz_C_digital",
      prizeName: "縁musubi 限定デジタル壁紙",
      prizeType: "digital",
      rank: "C",
      provider: { providerType: "operator_digital" },
      unlimited: true,
      expiresAt: "2027-12-31",
      conditions: "アプリ内付与",
      digitalPayload: { digitalType: "wallpaper", assetUrl: "/assets/wallpaper-spring.jpg" },
    },
    { operatorId: "op1", now: NOW_SPRING }
  );
  await approvePrize(repo, pC.prizeId, { operatorId: "op1", now: NOW_SPRING });
  await publishPrize(repo, pC.prizeId, { operatorId: "op1", now: NOW_SPRING });

  // 旧ガチャ履歴を持つ会員3名にポイント付与
  const legacyRow = { id: "old_1", type: "gacha", tier: "特賞", label: "旧特賞履歴", costGamePoints: 200 };
  await seedGamePoints(repo, "u1", 600, [legacyRow]);
  await seedGamePoints(repo, "u2", 600, []);
  await seedGamePoints(repo, "u3", 600, []);

  // 1. 在庫1のA賞に対し3名が同時抽選 → 1名のみ成功、2名は409（自動別景品振替なし＆ポイント未消費）
  const rolls = await Promise.allSettled([
    spinGacha(repo, "u1", NOW_SPRING, { env: envOn, rollFn: () => 5, requestId: "req-u1-a" }),
    spinGacha(repo, "u2", NOW_SPRING, { env: envOn, rollFn: () => 5, requestId: "req-u2-a" }),
    spinGacha(repo, "u3", NOW_SPRING, { env: envOn, rollFn: () => 5, requestId: "req-u3-a" }),
  ]);
  const fulfilled = rolls.filter((r) => r.status === "fulfilled");
  const rejected = rolls.filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 2);
  for (const rej of rejected) {
    assert.equal(rej.reason.code, "prize_out_of_stock");
  }

  const winnerUid = fulfilled[0].value.ticket.uid;
  const winnerTicket = fulfilled[0].value.ticket;
  assert.equal(winnerTicket.status, "unredeemed");

  // 落選した2名のポイントは消費されていないこと
  for (const uid of ["u1", "u2", "u3"].filter((x) => x !== winnerUid)) {
    const st = await repo.get(userKey(uid));
    assert.equal(st.game.gamePointsSpent, 0);
  }
  // u1の旧ガチャ履歴「特賞」が書き換えられていないこと
  const u1State = await repo.get(userKey("u1"));
  assert.ok(u1State.game.gachaHistory.some((h) => h.id === "old_1" && h.tier === "特賞"));

  // 2. 同一 requestId の再送 → 二重消費せず初回結果を返却
  const winnerReqId = `req-${winnerUid}-a`;
  const replay = await spinGacha(repo, winnerUid, NOW_SPRING, { env: envOn, rollFn: () => 5, requestId: winnerReqId });
  assert.equal(replay.idempotentReplay, true);
  const wState = await repo.get(userKey(winnerUid));
  assert.equal(wState.game.gamePointsSpent, 200); // 二重消費なし

  // 3. C賞抽選：50ゲームP還元なし（きっちり200P消費のまま）＋デジタル景品は即 delivered
  const cSpin = await spinGacha(repo, "u2", NOW_SPRING, { env: envOn, rollFn: () => 80, requestId: "req-u2-c" });
  assert.equal(cSpin.result.tier, "C賞");
  assert.equal(cSpin.result.refundGamePoints, 0);
  assert.equal(cSpin.ticket.status, "delivered");
  const u2AfterC = await repo.get(userKey("u2"));
  assert.equal(u2AfterC.game.gamePointsEarned, 600); // 還元なし
  assert.equal(u2AfterC.game.gamePointsSpent, 200);

  // 4. 在庫切れ後（out_of_stock）＆提供停止後も当選者のチケット権利は消えない
  const prizeAfterOos = await repo.get(`game/prizes/item/${pA.prizeId}`);
  assert.equal(prizeAfterOos.status, "out_of_stock");
  assert.equal(prizeAfterOos.inventory.stock, 0);
  assert.equal(prizeAfterOos.inventory.reserved, 1);

  await suspendPrize(repo, pA.prizeId, { operatorId: "op1", reason: "一時停止テスト", now: NOW_SPRING });

  const apiOn = makeApi(repo, { env: envOn });
  const myTickets = await call(apiOn, "/game/prizes/tickets", { token: winnerUid });
  assert.equal(myTickets.status, 200);
  assert.equal(myTickets.data.tickets.length, 1);
  assert.equal(myTickets.data.tickets[0].ticketId, winnerTicket.ticketId);

  // 5. 店舗スタッフ立会い必須の受取確認（会員単独・コード誤りは拒否、正しい確認コード＋スタッフ名で受取完了、2回目は409）
  const noStaff = await call(apiOn, `/game/prizes/tickets/${winnerTicket.ticketId}/redeem`, {
    method: "POST",
    token: winnerUid,
    body: { staffConfirmed: false },
  });
  assert.equal(noStaff.status, 400);

  const wrongCode = await call(apiOn, `/game/prizes/tickets/${winnerTicket.ticketId}/redeem`, {
    method: "POST",
    token: winnerUid,
    body: { staffConfirmed: true, staffName: "店員A", storeConfirmCode: "0000" },
  });
  assert.equal(wrongCode.status, 403);

  // 他人からの受取操作は404拒否
  const otherUid = winnerUid === "u1" ? "u2" : "u1";
  const otherTry = await call(apiOn, `/game/prizes/tickets/${winnerTicket.ticketId}/redeem`, {
    method: "POST",
    token: otherUid,
    body: { staffConfirmed: true, staffName: "店員A", storeConfirmCode: resolveStoreConfirmCode("C007", envOn) },
  });
  assert.equal(otherTry.status, 404);

  const validCode = resolveStoreConfirmCode("C007", envOn);
  const okRedeem = await call(apiOn, `/game/prizes/tickets/${winnerTicket.ticketId}/redeem`, {
    method: "POST",
    token: winnerUid,
    body: { staffConfirmed: true, staffName: "のんのん屋 佐藤", storeConfirmCode: validCode },
  });
  assert.equal(okRedeem.status, 200);
  assert.equal(okRedeem.data.ticket.status, "redeemed");
  assert.equal(okRedeem.data.ticket.redeemedByStaff, "のんのん屋 佐藤");
  assert.ok(okRedeem.data.ticket.redeemedAt > 0);

  // 二重受取は409拒否
  const dupRedeem = await call(apiOn, `/game/prizes/tickets/${winnerTicket.ticketId}/redeem`, {
    method: "POST",
    token: winnerUid,
    body: { staffConfirmed: true, staffName: "のんのん屋 佐藤", storeConfirmCode: validCode },
  });
  assert.equal(dupRedeem.status, 409);

  // 6. 再入荷で在庫復帰 → 別会員が当選後、店舗提供不能のため運営承認で代替景品へ変更（元景品・新景品・通知・理由・承認者記録）
  await restockPrize(repo, pA.prizeId, { operatorId: "op1", addStock: 1, now: NOW_SPRING });
  await publishPrize(repo, pA.prizeId, { operatorId: "op1", now: NOW_SPRING });
  const spin2 = await spinGacha(repo, "u3", NOW_SPRING, { env: envOn, rollFn: () => 5, requestId: "req-u3-a2" });
  const t2 = spin2.ticket;

  const replaced = await replacePrizeTicketByOperator(repo, t2.ticketId, {
    newPrizeId: pC.prizeId,
    operatorId: "admin_op_01",
    reason: "店舗臨時休業により提供不可",
    now: NOW_SPRING + 1000,
  });
  assert.equal(replaced.originalPrize.prizeId, pA.prizeId);
  assert.equal(replaced.replacedPrize.prizeId, pC.prizeId);
  assert.equal(replaced.replacementNotice.approvedBy, "admin_op_01");
  assert.equal(replaced.replacementNotice.reason, "店舗臨時休業により提供不可");
  assert.ok(replaced.auditHistory.some((h) => h.action === "replaced_by_operator" && h.actor === "admin_op_01"));
});
