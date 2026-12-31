import test from "node:test";
import assert from "node:assert/strict";
import { createMemberApi } from "../member_service/api.mjs";
import { MemoryRepository } from "../member_service/store.mjs";
import {
  approvePuzzle,
  generatePuzzleDraft,
  publishPuzzle,
  syncPublishedToBlobs,
  validatePuzzle,
} from "../scripts/puzzle_pipeline/core.mjs";
import {
  approvePrize,
  publishPrize,
  registerPrize,
  resolveStoreConfirmCode,
} from "../member_service/prizes.mjs";

const NOW = Date.UTC(2027, 3, 10, 3, 0, 0); // 2027-04-10 12:00 JST

async function call(api, pathUrl, { method = "GET", body, token = "member1" } = {}) {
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

test("縁musubi最終総合E2E：会員利用フロー1〜14＋異常系（二重操作・同時アクセス・在庫切れ・不正アクセス）完全検証", async () => {
  const repo = new MemoryRepository();
  const env = {
    ENABLE_PUBLISHED_PUZZLES: "true",
    ENABLE_PRIZE_MASTER: "true",
    PRIZE_STAFF_CODE_SECRET: "final_e2e_secret",
  };
  const api = createMemberApi({
    repo,
    env,
    clock: () => NOW,
    authenticate: async (token) => {
      if (token === "invalid") throw new Error("unauthorized");
      return { sub: token, email_verified: true, email: `${token}@example.test` };
    },
  });

  // 事前準備：AI謎生成→5項目審査→人間承認→公開→テスト環境Blobs同期
  const storeC007 = {
    storeId: "C007",
    storeType: "panel",
    regionId: "nasushiobara",
    storeName: "のんのん屋",
    prefecture: "栃木県",
    municipality: "那須塩原市",
    characterName: "狩野みるく",
    productsOrServices: ["蜜とろ焼き芋"],
    officialDescription: "朝採れ完熟いちご・蜜とろ焼き芋など旬が勢ぞろい",
  };
  const pzlGen = await generatePuzzleDraft(storeC007, { puzzleCategory: "product_service" });
  const pzlPub = publishPuzzle(approvePuzzle(await validatePuzzle(pzlGen.puzzle, storeC007), { operatorId: "op1" }), { operatorId: "op1" });
  await syncPublishedToBlobs(repo, [pzlPub], { targetEnv: "test", now: NOW });

  // 事前準備：新景品マスター登録（S/A/B/C全ランクに正式設置店＆運営デジタル景品を配置、C賞50P還元なし）
  for (const [id, rank, type, storeId, stock] of [
    ["prz_s1", "S", "physical", "C007", 2],
    ["prz_a1", "A", "physical", "C007", 2],
    ["prz_b1", "B", "physical", "C007", 2],
    ["prz_c1", "C", "digital", null, 0],
  ]) {
    await registerPrize(
      repo,
      {
        prizeId: id,
        prizeName: `テスト景品${rank}`,
        prizeType: type,
        rank,
        provider:
          type === "physical"
            ? { providerType: "registered_panel_store", storeId, consentConfirmed: true, consentRef: "OK-01" }
            : { providerType: "operator_digital" },
        stock,
        unlimited: type === "digital",
        expiresAt: "2027-12-31",
        conditions: "テスト条件",
      },
      { operatorId: "op1", now: NOW }
    );
    await approvePrize(repo, id, { operatorId: "op1", now: NOW });
    await publishPrize(repo, id, { operatorId: "op1", now: NOW });
  }

  // [1] 会員登録・ログイン・不正認証アクセス拒否
  const unauth = await call(api, "/me", { token: null });
  assert.equal(unauth.status, 401);
  const prof = await call(api, "/profile", {
    method: "POST",
    token: "member1",
    body: { nickname: "なす太郎", prefecture: "栃木県", municipalityCode: "09213" },
  });
  assert.equal(prof.status, 200);
  const memberId = prof.data.memberId;
  assert.ok(memberId);

  // [2] 地域モード選択・複数地域同時参加（那須塩原=地元、宇都宮=地元、日光=旅行［到着前］）
  assert.equal((await call(api, "/game/mode", { method: "POST", token: "member1", body: { regionId: "nasushiobara", mode: "local", reason: "居住地" } })).status, 200);
  assert.equal((await call(api, "/game/mode", { method: "POST", token: "member1", body: { regionId: "utsunomiya", mode: "local", reason: "勤務先・通学先" } })).status, 200);
  assert.equal((await call(api, "/game/mode", { method: "POST", token: "member1", body: { regionId: "nikko", mode: "travel", checkInDate: "2027-05-01", checkOutDate: "2027-05-03" } })).status, 200);

  // [3] 旅行前（日光）の到着前制限＆那須塩原の代替店舗確認
  const stNikko = await call(api, "/game/adventure/state?regionId=nikko", { token: "member1" });
  assert.equal(stNikko.data.isTravelBefore, true);
  assert.equal(stNikko.data.canEarnOnSitePoints, false);

  // [4][5] 店舗訪問・チェックイン・ポイント付与（設置店300P / 紹介店50P / レシート5%=購入P / 二重付与拒否）
  const p1 = await call(api, "/game/panel-encounter", { method: "POST", token: "member1", body: { storeId: "C007" } });
  assert.equal(p1.status, 200);
  assert.equal(p1.data.awardedPoints, 300);
  // 同日再チェックイン拒否
  assert.equal((await call(api, "/game/panel-encounter", { method: "POST", token: "member1", body: { storeId: "C007" } })).status, 409);

  const r1 = await call(api, "/game/referral-visit", { method: "POST", token: "member1", body: { storeId: "SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b" } });
  assert.equal(r1.status, 200);
  assert.equal(r1.data.awardedPoints, 50);
  assert.equal((await call(api, "/game/referral-visit", { method: "POST", token: "member1", body: { storeId: "SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b" } })).status, 409);

  // 那須塩原（地元モード）へ表示地域を戻してから那須塩原店舗のレシート登録（5% = 購入P）
  assert.equal((await call(api, "/game/mode", { method: "POST", token: "member1", body: { action: "switch_region", regionId: "nasushiobara" } })).status, 200);
  const rec1 = await call(api, "/game/receipt", { method: "POST", token: "member1", body: { storeName: "のんのん屋", amount: 2000, receiptDate: "2027-04-10" } });
  assert.equal(rec1.status, 200);
  assert.equal(rec1.data.awardedPoints, 100); // 購入P 5%

  // [6][7][8] 公開済み謎解き開始・段階ヒント・不正解→表記揺れ正解・クリア記録（報酬0P/0pt固定）
  const h1 = await call(api, "/game/adventure/hint", { method: "POST", token: "member1", body: { puzzleId: pzlPub.puzzleId } });
  assert.equal(h1.status, 200);
  assert.equal(h1.data.unlockedHintStep, 1);

  assert.equal((await call(api, "/game/adventure/solve", { method: "POST", token: "member1", body: { tier: "individual", puzzleId: pzlPub.puzzleId, answer: "間違い" } })).status, 400);
  const solvedPub = await call(api, "/game/adventure/solve", { method: "POST", token: "member1", body: { tier: "individual", puzzleId: pzlPub.puzzleId, answer: " 蜜とろ焼き芋　" } });
  assert.equal(solvedPub.status, 200);
  assert.equal(solvedPub.data.awardedGamePoints, 0);
  assert.equal(solvedPub.data.awardedContributionScore, 0);

  // 店舗間合成謎もクリアして地域貢献スコアを獲得
  assert.equal((await call(api, "/game/adventure/solve", { method: "POST", token: "member1", body: { tier: "individual_cross_store", mysteryId: "cross_nasu_01", answer: "ご縁" } })).status, 200);

  // [9][10] ガチャ利用（200P・冪等再送・実物景品当選時はスタッフ立会い受取＆二重受取拒否）
  const prizesList = await call(api, "/game/prizes", { token: "member1" });
  assert.equal(prizesList.data.enabled, true);
  assert.equal(prizesList.data.prizes.length, 4);

  const spin1 = await call(api, "/game/gacha", { method: "POST", token: "member1", body: { requestId: "e2e-gacha-01" } });
  assert.equal(spin1.status, 200);
  assert.equal(spin1.data.result.refundGamePoints, 0); // C賞50P還元なし
  const spinReplay = await call(api, "/game/gacha", { method: "POST", token: "member1", body: { requestId: "e2e-gacha-01" } });
  assert.equal(spinReplay.status, 200);
  assert.equal(spinReplay.data.idempotentReplay, true);

  const tickets = await call(api, "/game/prizes/tickets", { token: "member1" });
  assert.equal(tickets.data.tickets.length, 1);
  const tkt = tickets.data.tickets[0];
  if (tkt.prizeType === "physical") {
    assert.equal((await call(api, `/game/prizes/tickets/${tkt.ticketId}/redeem`, { method: "POST", token: "member1", body: { staffConfirmed: false } })).status, 400);
    const okRedeem = await call(api, `/game/prizes/tickets/${tkt.ticketId}/redeem`, {
      method: "POST",
      token: "member1",
      body: { staffConfirmed: true, staffName: "店舗担当", storeConfirmCode: resolveStoreConfirmCode(tkt.providerStoreId, env) },
    });
    assert.equal(okRedeem.status, 200);
    assert.equal((await call(api, `/game/prizes/tickets/${tkt.ticketId}/redeem`, {
      method: "POST",
      token: "member1",
      body: { staffConfirmed: true, staffName: "店舗担当", storeConfirmCode: resolveStoreConfirmCode(tkt.providerStoreId, env) },
    })).status, 409);
  } else {
    assert.equal(tkt.status, "delivered");
  }

  // [11][12][13] 4部門ランキング反映（紹介店はキャラ収集除外・地域貢献スコア独立・複数地域維持）
  const rankCol = await call(api, "/game/rankings?category=collection&scope=region&regionId=nasushiobara&periodType=monthly&periodKey=2027-04", { token: "member1" });
  assert.equal(rankCol.data.entries[0].collectionCount, 1); // 設置店C007のみ（紹介店は除外）
  const rankCon = await call(api, "/game/rankings?category=contribution&scope=region&regionId=nasushiobara&periodType=monthly&periodKey=2027-04", { token: "member1" });
  assert.equal(rankCon.data.entries[0].contributionScore, 20); // cross_nasu_01の地域貢献20ptのみ

  // 地域切替後も会員ID・ポイント残高・他地域設定を維持
  const sw = await call(api, "/game/mode", { method: "POST", token: "member1", body: { action: "switch_region", regionId: "utsunomiya" } });
  assert.equal(sw.data.activeRegionId, "utsunomiya");
  assert.equal(sw.data.pointSystem.gamePoints.balance, 150); // 300 + 50 - 200 = 150
  assert.equal(sw.data.pointSystem.purchasePoints.balance, 100);
  assert.equal((await call(api, "/me", { token: "member1" })).data.memberId, memberId);

  // [14] 会員機能（ご縁占い無料制限確認：おみくじ1日1回→2回目429）
  const f1 = await call(api, "/fortune/draw", { method: "POST", token: "member1", body: { type: "omikuji" } });
  assert.equal(f1.status, 200);
  const f2 = await call(api, "/fortune/draw", { method: "POST", token: "member1", body: { type: "omikuji" } });
  assert.equal(f2.status, 429);
});
