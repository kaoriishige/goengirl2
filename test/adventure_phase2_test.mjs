import test from "node:test";
import assert from "node:assert/strict";
import { createMemberApi } from "../member_service/api.mjs";
import { MemoryRepository, userKey } from "../member_service/store.mjs";
import { addContributionScore, evaluateRequiredGroups } from "../member_service/adventure.mjs";

const NOW_SPRING = Date.UTC(2027, 3, 10, 3, 0, 0); // 2027-04-10 12:00 JST

async function call(api, path, { method = "GET", body, token = "u1" } = {}) {
  const headers = { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await api(
    new Request(`https://goengirl2.netlify.app/api/member-app${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  );
  return { status: res.status, data: await res.json() };
}

function makeMultiUserApi(repo, getClock = () => NOW_SPRING) {
  return createMemberApi({
    repo,
    env: {},
    clock: getClock,
    authenticate: async (token) => ({
      sub: token,
      email_verified: true,
      email: `${token}@example.test`,
    }),
  });
}

test("Phase 2-1：既存会員データの読み込み維持・複数地域参加時の進行状態分離・2ポイント分離維持", async () => {
  const repo = new MemoryRepository();
  await repo.atomic(userKey("legacy_member"), (s) => {
    Object.assign(s, {
      memberId: "GG-KEEP-001",
      game: {
        mode: "local",
        gamePointsEarned: 500,
        gamePointsSpent: 100,
        purchasePointsEarned: 250,
        purchasePointsSpent: 50,
        collectedCharacters: [
          { storeId: "C001", storeName: "那須ミッドシティホテル", municipality: "那須塩原市", metCount: 2, lastMetDay: "2027-04-09" },
        ],
        referralVisits: [
          { storeId: "SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b", storeName: "Cafe Salon Kiranasu", municipality: "那須塩原市", firstVisitedDay: "2027-04-09", visitCount: 1, firstBonusAwarded: true },
        ],
        solvedChapters: ["ch1_first_clue"],
        gachaHistory: [{ id: "g1", tier: "B賞", label: "既存履歴", costGamePoints: 200 }],
      },
    });
  });

  const api = makeMultiUserApi(repo);
  // 複数地域設定（那須塩原市＝地元、大田原市＝地元、日光市＝旅行）
  await call(api, "/game/mode", { method: "POST", token: "legacy_member", body: { regionId: "nasushiobara", mode: "local" } });
  await call(api, "/game/mode", { method: "POST", token: "legacy_member", body: { regionId: "otawara", mode: "local" } });
  await call(api, "/game/mode", {
    method: "POST",
    token: "legacy_member",
    body: { regionId: "nikko", mode: "travel", checkInDate: "2027-05-01", checkOutDate: "2027-05-03" },
  });

  // 那須塩原市の個人謎をクリアしても、大田原市の進捗には影響しない
  const solveNasu = await call(api, "/game/adventure/solve", {
    method: "POST",
    token: "legacy_member",
    body: { tier: "individual", mysteryId: "ind_nasu_single_01", answer: "狩野みるく" },
  });
  assert.equal(solveNasu.status, 200);
  assert.equal(solveNasu.data.awardedGamePoints, 0);

  const stOta = await call(api, "/game/adventure/state?regionId=otawara", { token: "legacy_member" });
  assert.equal(stOta.status, 200);
  assert.equal(stOta.data.tiers.individual.solvedCount, 0); // 地域別に独立管理

  // 既存データ（会員ID・ゲームP・購入P・ガチャ履歴・既存章進捗）が一切壊れていない
  const me = await call(api, "/me", { token: "legacy_member" });
  assert.equal(me.data.memberId, "GG-KEEP-001");
  const gs = await call(api, "/game/status", { token: "legacy_member" });
  assert.equal(gs.data.pointSystem.gamePoints.balance, 400); // 500 - 100（地域貢献スコアは加算されない）
  assert.equal(gs.data.pointSystem.purchasePoints.balance, 200); // 250 - 50
  assert.equal(gs.data.gachaCost, 200);
  assert.equal(gs.data.gachaHistory.length, 1);
  assert.equal(gs.data.mystery.solvedCount, 1);
});

test("Phase 2-1：旅行前（before）はプロローグ・ルート予習のみ可能でポイント・現地手がかり付与禁止、現地訪問後に解放", async () => {
  let now = Date.UTC(2027, 3, 10, 3, 0, 0); // 2027-04-10 JST（到着前）
  const repo = new MemoryRepository();
  const api = makeMultiUserApi(repo, () => now);

  // 宿泊日程のみ登録（2027-04-15〜2027-04-17）
  const setTr = await call(api, "/game/mode", {
    method: "POST",
    token: "traveler",
    body: { regionId: "nasushiobara", mode: "travel", checkInDate: "2027-04-15", checkOutDate: "2027-04-17", hotelName: "那須ミッドシティホテル" },
  });
  assert.equal(setTr.status, 200);

  // 旅行前：プロローグ・ルート予習は閲覧可能だが、ポイント・現地手がかりは不可
  const stBefore = await call(api, "/game/adventure/state?regionId=nasushiobara", { token: "traveler" });
  assert.equal(stBefore.status, 200);
  assert.equal(stBefore.data.isTravelBefore, true);
  assert.equal(stBefore.data.canEarnOnSitePoints, false);
  assert.equal(stBefore.data.canUnlockOnSiteClues, false);
  assert.ok(stBefore.data.travelPreview.prologueTitle.includes("プロローグ"));
  assert.ok(stBefore.data.travelPreview.suggestedRoute.panelCandidates.length >= 1);

  // 旅行前のチェックイン・謎解答・地域提出はすべて拒否される
  const checkinBefore = await call(api, "/game/panel-encounter", {
    method: "POST",
    token: "traveler",
    body: { storeId: "C001" },
  });
  assert.equal(checkinBefore.status, 400);

  const solveBefore = await call(api, "/game/adventure/solve", {
    method: "POST",
    token: "traveler",
    body: { tier: "individual", mysteryId: "ind_nasu_single_01", answer: "狩野みるく" },
  });
  assert.equal(solveBefore.status, 400);
  assert.equal(solveBefore.data.code, "travel_before_blocked");

  // 現地到着日（2027-04-15 JST）に進む → 実店舗訪問でポイント＆手がかり解放 → 謎解答可能
  now = Date.UTC(2027, 3, 15, 3, 0, 0);
  const checkinDuring = await call(api, "/game/panel-encounter", {
    method: "POST",
    token: "traveler",
    body: { storeId: "C001" },
  });
  assert.equal(checkinDuring.status, 200);
  assert.equal(checkinDuring.data.awardedPoints, 300);

  const solveDuring = await call(api, "/game/adventure/solve", {
    method: "POST",
    token: "traveler",
    body: { tier: "individual", mysteryId: "ind_nasu_single_01", answer: "狩野みるく" },
  });
  assert.equal(solveDuring.status, 200);
  assert.equal(solveDuring.data.solved, true);
});

test("Phase 2-1：代替店舗ルート（休業・閉店除外・外部協賛ゼロ）と店舗間合成謎の進行", async () => {
  const repo = new MemoryRepository();
  const api = makeMultiUserApi(repo);

  // C001 と SPOT_42ea... が定休日・休業（unavailable）でも、代替店舗（C007, SPOT_df28...）が案内される
  const st0 = await call(
    api,
    "/game/adventure/state?regionId=nasushiobara&unavailable=C001,SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b",
    { token: "alt_u" }
  );
  const cross = st0.data.tiers.individual.mysteries.find((m) => m.mysteryId === "cross_nasu_01");
  assert.equal(cross.unlocked, false);
  const panelAlts = cross.groups[0].alternativeStores.map((s) => s.storeId);
  const refAlts = cross.groups[1].alternativeStores.map((s) => s.storeId);
  assert.ok(!panelAlts.includes("C001"));
  assert.ok(panelAlts.includes("C007"));
  assert.ok(!refAlts.includes("SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b"));
  assert.ok(refAlts.includes("SPOT_df28b556-2ef6-4268-8b37-85aac112f9c2"));

  // 外部協賛IDを混入しても参加登録店舗のみにフィルタされる
  const evalCheck = evaluateRequiredGroups(
    [{ groupId: "g", label: "test", storeType: "any", candidateStoreIds: ["EXTERNAL_SPONSOR_999", "C007"], minVisits: 1 }],
    new Set(),
    []
  );
  assert.deepEqual(evalCheck.groups[0].alternativeStores.map((s) => s.storeId), ["C007"]);

  // 代替店舗（C007 設置店 ＋ SPOT_df28... 紹介店）を訪問して店舗間合成謎をクリア
  await call(api, "/game/panel-encounter", { method: "POST", token: "alt_u", body: { storeId: "C007" } });
  await call(api, "/game/referral-visit", { method: "POST", token: "alt_u", body: { storeId: "SPOT_df28b556-2ef6-4268-8b37-85aac112f9c2" } });

  const solveCross = await call(api, "/game/adventure/solve", {
    method: "POST",
    token: "alt_u",
    body: { tier: "individual_cross_store", mysteryId: "cross_nasu_01", answer: "ご縁" },
  });
  assert.equal(solveCross.status, 200);
  assert.equal(solveCross.data.solved, true);

  // 二重解答は409で拒否
  const solveDup = await call(api, "/game/adventure/solve", {
    method: "POST",
    token: "alt_u",
    body: { tier: "individual_cross_store", mysteryId: "cross_nasu_01", answer: "ご縁" },
  });
  assert.equal(solveDup.status, 409);
});

test("Phase 2-1：個人・地域・全国の3階層分離（1人では地域・全国へ到達不可、複数人・複数地域協力で解放）", async () => {
  const repo = new MemoryRepository();
  const api = makeMultiUserApi(repo);

  // 会員1（alice）が設置店＋紹介店を訪問し、那須塩原の2スロットへ提出
  await call(api, "/game/panel-encounter", { method: "POST", token: "alice", body: { storeId: "C001" } });
  await call(api, "/game/referral-visit", { method: "POST", token: "alice", body: { storeId: "SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b" } });
  const c1 = await call(api, "/game/adventure/contribute-region", {
    method: "POST",
    token: "alice",
    body: { regionId: "nasushiobara", slotId: "slot_local_panel" },
  });
  assert.equal(c1.status, 200);
  assert.equal(c1.data.regionalMysteryUnlocked, false); // 1人だけでは未解放

  // aliceが同じスロットを連打提出 → 409拒否
  const c1Dup = await call(api, "/game/adventure/contribute-region", {
    method: "POST",
    token: "alice",
    body: { regionId: "nasushiobara", slotId: "slot_local_panel" },
  });
  assert.equal(c1Dup.status, 409);

  await call(api, "/game/adventure/contribute-region", {
    method: "POST",
    token: "alice",
    body: { regionId: "nasushiobara", slotId: "slot_referral_clue" },
  });

  // 未解放の地域謎へ解答 → 400拒否
  const regLocked = await call(api, "/game/adventure/solve", {
    method: "POST",
    token: "alice",
    body: { tier: "regional", regionId: "nasushiobara", answer: "紬しおり" },
  });
  assert.equal(regLocked.status, 400);
  assert.equal(regLocked.data.code, "regional_locked");

  // 会員2（bob）も訪問＆提出 → 那須塩原の「地域の宝」謎が解放！
  await call(api, "/game/panel-encounter", { method: "POST", token: "bob", body: { storeId: "C007" } });
  await call(api, "/game/referral-visit", { method: "POST", token: "bob", body: { storeId: "SPOT_df28b556-2ef6-4268-8b37-85aac112f9c2" } });
  await call(api, "/game/adventure/contribute-region", {
    method: "POST",
    token: "bob",
    body: { regionId: "nasushiobara", slotId: "slot_local_panel" },
  });
  const c2 = await call(api, "/game/adventure/contribute-region", {
    method: "POST",
    token: "bob",
    body: { regionId: "nasushiobara", slotId: "slot_referral_clue" },
  });
  assert.equal(c2.data.regionalMysteryUnlocked, true);

  const regSolveNasu = await call(api, "/game/adventure/solve", {
    method: "POST",
    token: "alice",
    body: { tier: "regional", regionId: "nasushiobara", answer: "紬しおり" },
  });
  assert.equal(regSolveNasu.status, 200);

  // 那須塩原1地域だけでは第3階層「全国の伝説の宝」はまだ未解放（大田原キーが必要）
  const natLocked = await call(api, "/game/adventure/solve", {
    method: "POST",
    token: "alice",
    body: { tier: "national", answer: "縁musubi" },
  });
  assert.equal(natLocked.status, 400);
  assert.equal(natLocked.data.code, "national_locked");

  // 大田原でも複数人協力して地域の宝を達成 → 全国最終謎が解放！
  await call(api, "/game/adventure/contribute-region", { method: "POST", token: "alice", body: { regionId: "otawara", slotId: "slot_otawara_any" } });
  await call(api, "/game/adventure/contribute-region", { method: "POST", token: "bob", body: { regionId: "otawara", slotId: "slot_otawara_any" } });
  const regSolveOta = await call(api, "/game/adventure/solve", {
    method: "POST",
    token: "bob",
    body: { tier: "regional", regionId: "otawara", answer: "栃木県" },
  });
  assert.equal(regSolveOta.status, 200);

  const natSolve = await call(api, "/game/adventure/solve", {
    method: "POST",
    token: "alice",
    body: { tier: "national", answer: "縁musubi" },
  });
  assert.equal(natSolve.status, 200);
  assert.equal(natSolve.data.solved, true);
  assert.equal(natSolve.data.awardedGamePoints, 0);
});

test("Phase 2-1：人から人・店舗から店舗の紹介縁（ゲームP付与なし・二重成立防止・不正対策・地域貢献スコア二重計上防止）", async () => {
  const repo = new MemoryRepository();
  const api = makeMultiUserApi(repo);

  // 1. 紹介者（referrer）が招待コード発行
  const codeRes = await call(api, "/game/adventure/my-invite-code?deviceFingerprint=dev-A", { token: "referrer" });
  const inviteCode = codeRes.data.inviteCode;
  assert.match(inviteCode, /^NASU-[A-Z0-9]{6}$/);

  // 自己紹介は400拒否
  const selfBind = await call(api, "/game/adventure/referral-bind", {
    method: "POST",
    token: "referrer",
    body: { inviteCode },
  });
  assert.equal(selfBind.status, 400);
  assert.equal(selfBind.data.code, "self_referral_not_allowed");

  // 同一端末からの連続紹介登録は400拒否
  const dupDev = await call(api, "/game/adventure/referral-bind", {
    method: "POST",
    token: "referee",
    body: { inviteCode, deviceFingerprint: "dev-A" },
  });
  assert.equal(dupDev.status, 400);
  assert.equal(dupDev.data.code, "suspicious_duplicate_device");

  // 正常な別端末で登録 → 登録時点では未成立・地域貢献スコア0・隠し手がかり0
  const bindOk = await call(api, "/game/adventure/referral-bind", {
    method: "POST",
    token: "referee",
    body: { inviteCode, deviceFingerprint: "dev-B" },
  });
  assert.equal(bindOk.status, 200);
  assert.equal(bindOk.data.completed, false);

  // 相互紹介ループ（referrerがrefereeのコードを登録）は400拒否
  const refCodeB = (await call(api, "/game/adventure/my-invite-code?deviceFingerprint=dev-B", { token: "referee" })).data.inviteCode;
  const mutualFail = await call(api, "/game/adventure/referral-bind", {
    method: "POST",
    token: "referrer",
    body: { inviteCode: refCodeB, deviceFingerprint: "dev-C" },
  });
  assert.equal(mutualFail.status, 400);
  assert.equal(mutualFail.data.code, "mutual_referral_not_allowed");

  // 2. 被紹介者が実店舗へ初回チェックイン → 紹介縁成立（ゲームPは通常300Pのみ、紹介による追加ゲームPは0）
  const firstVisit = await call(api, "/game/panel-encounter", {
    method: "POST",
    token: "referee",
    body: { storeId: "C001" },
  });
  assert.equal(firstVisit.status, 200);
  assert.equal(firstVisit.data.personReferralCompleted, true);

  // 紹介者のゲームPは0のまま、地域貢献スコアと隠し手がかりのみ付与
  const refGame = await call(api, "/game/status", { token: "referrer" });
  assert.equal(refGame.data.pointSystem.gamePoints.balance, 0);
  const refAdv = await call(api, "/game/adventure/state?regionId=nasushiobara", { token: "referrer" });
  assert.equal(refAdv.data.contribution.totalScore, 25);
  assert.equal(refAdv.data.contribution.exchangeableToPoints, false);
  assert.equal(refAdv.data.tiers.individual.hiddenClues.length, 1);
  assert.equal(refAdv.data.referrals.completedCount, 1);

  // 被紹介者が2店舗目へ訪問しても紹介縁は二重成立しない
  const secondVisit = await call(api, "/game/panel-encounter", {
    method: "POST",
    token: "referee",
    body: { storeId: "C007" },
  });
  assert.equal(secondVisit.data.personReferralCompleted, undefined);
  const refAdvAfter = await call(api, "/game/adventure/state?regionId=nasushiobara", { token: "referrer" });
  assert.equal(refAdvAfter.data.contribution.totalScore, 25); // 二重計上なし

  // 3. 店舗から店舗への紹介縁（営業中・参加登録店舗のみ推薦 → 両店舗訪問後に成立・ゲームP0加算・二重成立409拒否）
  const relayRecs = await call(api, "/game/adventure/store-relays?fromStoreId=C001", { token: "referee" });
  assert.equal(relayRecs.status, 200);
  assert.ok(relayRecs.data.recommendedStores.length >= 1);
  const toStoreId = relayRecs.data.recommendedStores[0].storeId;

  // 紹介先未訪問のまま成立しようとすると400拒否
  const relayBlocked = await call(api, "/game/adventure/store-relay", {
    method: "POST",
    token: "referee",
    body: { fromStoreId: "C001", toStoreId },
  });
  assert.equal(relayBlocked.status, 400);

  // 紹介先を訪問してから成立 → ゲームP追加0、地域貢献スコア加算＆隠し手がかり解放
  await call(api, "/game/referral-visit", { method: "POST", token: "referee", body: { storeId: toStoreId } });
  const gpBeforeRelay = (await call(api, "/game/status", { token: "referee" })).data.pointSystem.gamePoints.balance;
  const relayOk = await call(api, "/game/adventure/store-relay", {
    method: "POST",
    token: "referee",
    body: { fromStoreId: "C001", toStoreId },
  });
  assert.equal(relayOk.status, 200);
  assert.equal(relayOk.data.awardedGamePoints, 0);
  const gpAfterRelay = (await call(api, "/game/status", { token: "referee" })).data.pointSystem.gamePoints.balance;
  assert.equal(gpAfterRelay, gpBeforeRelay);

  // 同一店舗ペアの二重成立は409拒否
  const relayDup = await call(api, "/game/adventure/store-relay", {
    method: "POST",
    token: "referee",
    body: { fromStoreId: "C001", toStoreId },
  });
  assert.equal(relayDup.status, 409);

  // 4. 地域貢献スコアの同一eventKey二重計上防止（単体チェック）
  const dummyGame = { contributionScore: 0, contributionLedger: [], regionProgress: {} };
  assert.equal(addContributionScore(dummyGame, { eventKey: "ev:1", regionId: "nasushiobara", points: 10, reason: "test" }), true);
  assert.equal(addContributionScore(dummyGame, { eventKey: "ev:1", regionId: "nasushiobara", points: 10, reason: "test" }), false);
  assert.equal(dummyGame.contributionScore, 10);
});
