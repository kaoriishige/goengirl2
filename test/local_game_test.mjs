import { test } from "node:test";
import assert from "node:assert/strict";
import { MemoryRepository, userKey } from "../member_service/store.mjs";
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

  // 4. パネルチェックインでゲームポイント獲得（設置店初回300P）→ 2店舗目も初回300Pで計600P、購入ポイントは0のまま
  const p1 = await call(api, "/game/panel-encounter", { method: "POST", body: { storeId: "C001" } });
  assert.equal(p1.status, 200);
  assert.equal(p1.data.pointType, "game");
  assert.equal(p1.data.awardedPoints, 300);
  assert.equal(p1.data.game.pointSystem.gamePoints.balance, 300);
  assert.equal(p1.data.game.pointSystem.purchasePoints.balance, 0);

  const p2 = await call(api, "/game/panel-encounter", { method: "POST", body: { storeId: "C003" } });
  assert.equal(p2.status, 200);
  assert.equal(p2.data.awardedPoints, 300);
  assert.equal(p2.data.game.pointSystem.gamePoints.balance, 600);

  // 5. ゲームポイントだけでは商品指定割引券と交換できない（400）
  const badVoucher = await call(api, "/game/voucher/exchange", {
    method: "POST",
    body: { voucherId: "vch_nasu_bread" },
  });
  assert.equal(badVoucher.status, 400);
  assert.equal(badVoucher.data.code, "insufficient_purchase_points");

  // 6. ゲームポイント200Pで協賛品ガチャ参加 → 残高400P
  const gacha = await spinGacha(repo, "alice", NOW_SPRING, { rollFn: () => 0 });
  assert.equal(gacha.result.tier, "特賞");
  assert.match(gacha.result.claimCode, /^GCH-[0-9A-F]{8}$/);
  assert.equal(gacha.game.pointSystem.gamePoints.balance, 400);

  // 7. ポイント台帳の取消処理（返品・不正対応）が正しく残高を戻す
  const p1Ledger = gacha.game.pointLedger.find((e) => e.reason.includes("那須ミッドシティホテル"));
  const voidRes = await voidLedgerEntry(repo, "alice", p1Ledger.id, NOW_SPRING);
  assert.equal(voidRes.voided.voided, true);
  assert.equal(voidRes.game.pointSystem.gamePoints.earned, 300);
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
  assert.equal(p3.data.game.pointSystem.gamePoints.balance, 900); // 初回300P × 3店舗 = 900P
  assert.equal(p3.data.game.nationalEvent.totalActions, 3);
  assert.equal(p3.data.game.leaderboard.length, 1);
  assert.equal(p3.data.game.leaderboard[0].visitedCount, 3);

  const daily3 = p3.data.game.missions.find((m) => m.type === "claimable");
  const claim = await call(api, "/game/mission/claim", { method: "POST", body: { missionId: daily3.id } });
  assert.equal(claim.status, 200);
  assert.equal(claim.data.game.pointSystem.gamePoints.balance, 1200);

  // 翌日（2027-04-11 JST）に同じC001とC003で2回目チェックイン → 店舗ごとに1日1回100Pずつ獲得（計1400P）
  currentNow = NOW_SPRING + 86400000;
  const nextDay1 = await call(api, "/game/panel-encounter", { method: "POST", body: { storeId: "C001" } });
  assert.equal(nextDay1.status, 200);
  assert.equal(nextDay1.data.awardedPoints, 100);
  assert.equal(nextDay1.data.game.pointSystem.gamePoints.balance, 1300);

  const nextDay2 = await call(api, "/game/panel-encounter", { method: "POST", body: { storeId: "C003" } });
  assert.equal(nextDay2.status, 200);
  assert.equal(nextDay2.data.awardedPoints, 100);
  assert.equal(nextDay2.data.game.pointSystem.gamePoints.balance, 1400);
});

test("店舗訪問必須の謎解き（第1章〜）・手がかり解放・4部門ランキング・地元サポーター・登録者/実訪問者分離管理が動作する", async () => {
  const { api } = setup(NOW_SPRING);

  // 1. まずログインしてステータス取得 → 参加登録者数1・実訪問者数0（別指標で管理）
  const st0 = await call(api, "/game/status", { token: "alice" });
  assert.equal(st0.status, 200);
  assert.equal(st0.data.nationalEvent.registeredChallengers, 1);
  assert.equal(st0.data.nationalEvent.actualVisitors, 0);
  assert.equal(st0.data.mystery.cluesUnlockedCount, 0);

  // 2. 未訪問のまま第1章の謎解きに挑戦 → 実訪問必須のため拒否（400 visit_required）
  const failSolve = await call(api, "/game/mystery/solve", {
    method: "POST",
    token: "alice",
    body: { chapterId: "ch1_first_clue", answer: "はじまり" },
  });
  assert.equal(failSolve.status, 400);
  assert.equal(failSolve.data.code, "visit_required");

  // 3. C001を実訪問 → 手がかり解放・実訪問者数1・地元手がかり1
  const visit1 = await call(api, "/game/panel-encounter", {
    method: "POST",
    token: "alice",
    body: { storeId: "C001" },
  });
  assert.equal(visit1.status, 200);
  assert.equal(visit1.data.clueUnlocked.clueKeyword, "はじまり");
  assert.equal(visit1.data.game.nationalEvent.actualVisitors, 1);
  assert.equal(visit1.data.game.nationalEvent.localCluesCount, 1);
  assert.equal(visit1.data.game.mystery.cluesUnlockedCount, 1);

  // 4. 第1章を正解 → +150ゲームP（初回300P＋150P＝計450P）＆二重クリア防止
  const solve1 = await call(api, "/game/mystery/solve", {
    method: "POST",
    token: "alice",
    body: { chapterId: "ch1_first_clue", answer: "はじまり" },
  });
  assert.equal(solve1.status, 200);
  assert.equal(solve1.data.awardedPoints, 150);
  assert.equal(solve1.data.game.mystery.solvedCount, 1);
  assert.equal(solve1.data.game.pointSystem.gamePoints.balance, 450);

  // 4-2. 設置店だけ2店舗訪問しても、紹介店が0店舗だと第2章は解放されない（両輪構造の検証）
  await call(api, "/game/panel-encounter", { method: "POST", token: "alice", body: { storeId: "C003" } });
  const ch2Blocked = await call(api, "/game/mystery/solve", {
    method: "POST",
    token: "alice",
    body: { chapterId: "ch2_multi_stores", answer: "ご縁" },
  });
  assert.equal(ch2Blocked.status, 400);
  assert.equal(ch2Blocked.data.code, "visit_required");

  // 4-3. 紹介店（Cafe Salon Kiranasu）を初回訪問 → 50P＋訪問履歴＆手がかり獲得 → 2回目付与なし（409）
  const refVisit = await call(api, "/game/referral-visit", {
    method: "POST",
    token: "alice",
    body: { storeId: "SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b" },
  });
  assert.equal(refVisit.status, 200);
  assert.equal(refVisit.data.awardedPoints, 50);
  assert.equal(refVisit.data.visitHistoryEntry.storeName, "Cafe Salon Kiranasu");
  assert.equal(refVisit.data.game.referralVisitedCount, 1);
  assert.equal(refVisit.data.game.discoveryCollectedCount, 1);

  const refDup = await call(api, "/game/referral-visit", {
    method: "POST",
    token: "alice",
    body: { storeId: "SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b" },
  });
  assert.equal(refDup.status, 409);

  // 4-4. 設置店＋紹介店の両方を訪問したため第2章がクリア可能に！
  const solve2 = await call(api, "/game/mystery/solve", {
    method: "POST",
    token: "alice",
    body: { chapterId: "ch2_multi_stores", answer: "ご縁" },
  });
  assert.equal(solve2.status, 200);
  assert.equal(solve2.data.awardedPoints, 200);
  assert.equal(solve2.data.game.mystery.solvedCount, 2);

  const solve1Dup = await call(api, "/game/mystery/solve", {
    method: "POST",
    token: "alice",
    body: { chapterId: "ch1_first_clue", answer: "はじまり" },
  });
  assert.equal(solve1Dup.status, 409);

  // 5. 地元モードの「那須の冒険サポーター」投稿が成功し、ポイント抜け道にならないこと
  const beforeTipBalance = solve2.data.game.pointSystem.gamePoints.balance;
  const tipRes = await call(api, "/game/supporter-tip", {
    method: "POST",
    token: "alice",
    body: { title: "那須塩原ほっこりルート", storeId: "C001", routeNote: "朝からホテル周辺と直売所を巡るのがおすすめです！" },
  });
  assert.equal(tipRes.status, 200);
  assert.equal(tipRes.data.game.supporter.tips.length, 1);
  assert.equal(tipRes.data.game.pointSystem.gamePoints.balance, beforeTipBalance); // 投稿でポイント不正増加なし

  // 6. 遠方旅行者（bob）が旅行モードで登録＆C007訪問 → 登録2・実訪問2・遠方手がかり加算・4部門ランキング反映
  await call(api, "/game/mode", {
    method: "POST",
    token: "bob",
    body: { mode: "travel", checkInDate: "2027-04-09", checkOutDate: "2027-04-11", hotelName: "那須ミッドシティホテル" },
  });
  const bobTipFail = await call(api, "/game/supporter-tip", {
    method: "POST",
    token: "bob",
    body: { title: "テスト", routeNote: "旅行モードは投稿不可" },
  });
  assert.equal(bobTipFail.status, 403);

  const bobTeam = await call(api, "/game/team", {
    method: "POST",
    token: "bob",
    body: { teamName: "東京那須探検隊", invitedByCode: st0.data.social.inviteCode },
  });
  assert.equal(bobTeam.status, 200);
  assert.equal(bobTeam.data.teamName, "東京那須探検隊");

  const bobVisit = await call(api, "/game/panel-encounter", {
    method: "POST",
    token: "bob",
    body: { storeId: "C007" },
  });
  assert.equal(bobVisit.status, 200);
  assert.equal(bobVisit.data.game.nationalEvent.registeredChallengers, 2);
  assert.equal(bobVisit.data.game.nationalEvent.actualVisitors, 2);
  assert.ok(bobVisit.data.game.nationalEvent.travelCluesCount >= 1);
  assert.equal(bobVisit.data.game.rankings.adventure.length, 2);
  assert.equal(bobVisit.data.game.rankings.collection.length, 2);
  assert.equal(bobVisit.data.game.rankings.contribution.length, 2);
  assert.equal(bobVisit.data.game.rankings.national.length, 2);
});

test("常連ランク(5回ブロンズ/10回シルバー/30回ゴールド)・シーズン番外編(本編クリア地元限定)・全国エリア展開パスが動作する", async () => {
  let currentNow = NOW_SPRING; // 2027-04-10 JST (春編)
  const repo = new MemoryRepository();
  const api = createMemberApi({
    repo,
    env: {},
    clock: () => currentNow,
    authenticate: async () => ({ sub: "local_u", email_verified: true, email: "local@example.test" }),
  });

  // 1. 同じ設置店C001に5日連続チェックイン → 5回目で常連ブロンズ（loyaltyRankUp）解放
  let lastRes = null;
  for (let d = 0; d < 5; d++) {
    currentNow = NOW_SPRING + d * 86400000;
    lastRes = await call(api, "/game/panel-encounter", { method: "POST", body: { storeId: "C001" } });
    assert.equal(lastRes.status, 200);
  }
  assert.equal(lastRes.data.loyalty.tier, "bronze");
  assert.equal(lastRes.data.loyaltyRankUp.tier, "bronze");

  // 2. 本編未クリアのまま春編番外編へ挑戦 → 400 (main_story_required)
  const blockedExtra = await call(api, "/game/mystery/solve-extra", {
    method: "POST",
    body: { extraId: "extra_spring", answer: "桜" },
  });
  assert.equal(blockedExtra.status, 400);
  assert.equal(blockedExtra.data.code, "main_story_required");

  // 3. 設置店4店舗＋紹介店4店舗を訪問し、第1章〜最終章までクリア → 那須マスター遠征パス＆全国エリア確認
  for (const sid of ["C003", "C004", "C007"]) {
    await call(api, "/game/panel-encounter", { method: "POST", body: { storeId: sid } });
  }
  for (const rid of [
    "SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b",
    "SPOT_df28b556-2ef6-4268-8b37-85aac112f9c2",
    "SPOT_ea515f71-5f8a-41c1-afb0-7e6cd93ee8d0",
    "SPOT_ad6a6e58-5c7c-4927-9e45-00a4c1e37b9e",
  ]) {
    await call(api, "/game/referral-visit", { method: "POST", body: { storeId: rid } });
  }
  await call(api, "/game/mystery/solve", { method: "POST", body: { chapterId: "ch1_first_clue", answer: "はじまり" } });
  await call(api, "/game/mystery/solve", { method: "POST", body: { chapterId: "ch2_multi_stores", answer: "ご縁" } });
  await call(api, "/game/mystery/solve", { method: "POST", body: { chapterId: "ch3_limited_card", answer: "紬しおり" } });
  await call(api, "/game/mystery/solve", { method: "POST", body: { chapterId: "ch4_nasu_all", answer: "那須" } });
  const ch5 = await call(api, "/game/mystery/solve", { method: "POST", body: { chapterId: "ch5_national_finale", answer: "縁musubi" } });
  assert.equal(ch5.status, 200);
  assert.equal(ch5.data.game.nationalAreas.hasNasuMasterPassport, true);
  assert.ok(ch5.data.game.nationalAreas.areas.length >= 4);

  // 4. 春編番外編をクリア → +200ゲームP＆二重クリア409拒否
  const exOk = await call(api, "/game/mystery/solve-extra", {
    method: "POST",
    body: { extraId: "extra_spring", answer: "桜" },
  });
  assert.equal(exOk.status, 200);
  assert.equal(exOk.data.awardedPoints, 200);
  const exDup = await call(api, "/game/mystery/solve-extra", {
    method: "POST",
    body: { extraId: "extra_spring", answer: "桜" },
  });
  assert.equal(exDup.status, 409);
});

test("Phase 1：複数地域の地元・旅行モード設定・切替時の会員ID/ポイント共通維持・既存単一mode後方互換が動作する", async () => {
  const repo = new MemoryRepository();
  const api = createMemberApi({
    repo,
    env: {},
    clock: () => NOW_SPRING,
    authenticate: async () => ({ sub: "multi_u", email_verified: true, email: "multi@example.test" }),
  });

  // 1. 会員プロフィール作成して会員IDを取得
  const me0 = await call(api, "/me");
  assert.equal(me0.status, 200);
  const memberId = me0.data.memberId;
  assert.ok(memberId);

  // 2. 那須塩原市＝地元（居住地）、宇都宮市＝地元（勤務先）、日光市＝旅行（宿泊）を独立登録
  const r1 = await call(api, "/game/mode", {
    method: "POST",
    body: { regionId: "nasushiobara", mode: "local", reason: "居住地" },
  });
  assert.equal(r1.status, 200);
  const r2 = await call(api, "/game/mode", {
    method: "POST",
    body: { regionId: "utsunomiya", mode: "local", reason: "勤務先・通学先" },
  });
  assert.equal(r2.status, 200);
  const r3 = await call(api, "/game/mode", {
    method: "POST",
    body: {
      regionId: "nikko",
      mode: "travel",
      reason: "観光・旅行",
      checkInDate: "2027-05-01",
      checkOutDate: "2027-05-03",
      hotelName: "日光ホテルテスト",
    },
  });
  assert.equal(r3.status, 200);
  assert.equal(r3.data.localRegionsCount, 2);
  assert.equal(r3.data.travelRegionsCount, 1);
  assert.equal(r3.data.regionSettings.nasushiobara.mode, "local");
  assert.equal(r3.data.regionSettings.utsunomiya.mode, "local");
  assert.equal(r3.data.regionSettings.nikko.mode, "travel");
  assert.equal(r3.data.regionSettings.nikko.travelStay.hotelName, "日光ホテルテスト");

  // 3. 日光市がアクティブ(旅行・期間外)でも、那須塩原市は地元モードなので那須塩原の設置店C001にチェックイン可能＆300P獲得
  const checkinNasu = await call(api, "/game/panel-encounter", {
    method: "POST",
    body: { storeId: "C001" },
  });
  assert.equal(checkinNasu.status, 200);
  assert.equal(checkinNasu.data.awardedPoints, 300);

  // 4. 地域を那須塩原市へ切り替えても会員ID・ポイント・訪問履歴が共通維持される
  const sw = await call(api, "/game/mode", {
    method: "POST",
    body: { action: "switch_region", regionId: "nasushiobara" },
  });
  assert.equal(sw.status, 200);
  assert.equal(sw.data.activeRegionId, "nasushiobara");
  assert.equal(sw.data.mode, "local");
  assert.equal(sw.data.pointSystem.gamePoints.balance, 300);
  assert.equal(sw.data.collectedCount, 1);

  const me1 = await call(api, "/me");
  assert.equal(me1.data.memberId, memberId);

  // 5. 既存の単一 mode / travelStay のみを持つ旧データからの非破壊後方互換読み込み
  const legacyRepo = new MemoryRepository();
  await legacyRepo.atomic(userKey("legacy_u"), (s) => {
    Object.assign(s, {
      memberId: "GG-LEGACY-01",
      game: {
        mode: "travel",
        travelStay: { checkInDate: "2027-04-09", checkOutDate: "2027-04-12", hotelName: "旧テスト宿" },
        gamePointsEarned: 150,
        gamePointsSpent: 0,
        collectedDiscoveryCards: [
          {
            storeId: "SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b",
            storeName: "Cafe Salon Kiranasu",
            municipality: "那須塩原市",
            category: "飲食店",
            firstMetAt: NOW_SPRING - 86400000,
            firstMetDay: "2027-04-09",
          },
        ],
      },
    });
  });
  const legacyApi = createMemberApi({
    repo: legacyRepo,
    env: {},
    clock: () => NOW_SPRING,
    authenticate: async () => ({ sub: "legacy_u", email_verified: true, email: "legacy@example.test" }),
  });

  const legacySt = await call(legacyApi, "/game/status");
  assert.equal(legacySt.status, 200);
  assert.equal(legacySt.data.mode, "travel");
  assert.equal(legacySt.data.regionSettings.nasushiobara.mode, "travel");
  assert.equal(legacySt.data.referralVisitedCount, 1);
  assert.equal(
    legacySt.data.referralVisitHistory.find((r) => r.storeId === "SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b")?.visited,
    true
  );

  // 6. 旧データで初回50P付与済みの紹介店へ再訪問 → 409拒否（二重50P付与なし）
  const legacyDup = await call(legacyApi, "/game/referral-visit", {
    method: "POST",
    body: { storeId: "SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b" },
  });
  assert.equal(legacyDup.status, 409);
  assert.equal(legacyDup.data.code, "already_visited_referral");
  const legacyRaw = await legacyRepo.get(userKey("legacy_u"));
  assert.equal(legacyRaw.game.collectedDiscoveryCards.length, 1); // 旧データは削除されない
  assert.equal(legacyRaw.game.gamePointsEarned, 150); // 二重付与なし

  // 7. 外部協賛整理＆ガチャ設定保護の確認（200P/回・重み合計100・未確認提供元の書き換えなし）
  assert.equal(legacySt.data.gachaCost, 200);
  const totalWeight = legacySt.data.gachaCatalogMeta.reduce((acc, x) => acc + x.weight, 0);
  assert.equal(totalWeight, 100);
  assert.equal(legacySt.data.gachaCatalogMeta.find((x) => x.tier === "特賞")?.providerVerified, true);
  assert.equal(legacySt.data.gachaCatalogMeta.find((x) => x.tier === "S賞")?.providerVerified, false);
  assert.equal(legacySt.data.gachaCatalogMeta.find((x) => x.tier === "A賞")?.providerVerified, false);
  assert.ok(legacySt.data.sponsorAds.every((ad) => ad.providerType === "registered_panel_store"));
});
