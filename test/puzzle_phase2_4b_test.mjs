import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createMemberApi } from "../member_service/api.mjs";
import { MemoryRepository, userKey } from "../member_service/store.mjs";
import {
  approvePuzzle,
  archivePuzzle,
  generatePuzzleDraft,
  publishPuzzle,
  suspendPuzzle,
  syncPublishedToBlobs,
  validatePuzzle,
} from "../scripts/puzzle_pipeline/core.mjs";

const NOW_SPRING = Date.UTC(2027, 3, 10, 3, 0, 0);

const STORE_C007 = {
  storeId: "C007",
  storeType: "panel",
  regionId: "nasushiobara",
  storeName: "のんのん屋",
  prefecture: "栃木県",
  municipality: "那須塩原市",
  characterName: "狩野みるく",
  productsOrServices: ["蜜とろ焼き芋", "完熟いちご"],
  officialDescription: "朝採れ完熟いちご・蜜とろ焼き芋など旬が勢ぞろい",
};

async function call(api, pathUrl, { method = "GET", body, token = "u1" } = {}) {
  const headers = { Authorization: `Bearer ${token}` };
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

test("Phase 2-4B：Blobs同期の本番環境物理拒否・機能フラグfalse/true・非公開謎遮断・正解非公開・公開ディレクトリ非配置", async () => {
  const repo = new MemoryRepository();

  // 1. 本番環境・本番サイトIDへのBlobs同期は物理拒否
  await assert.rejects(() => syncPublishedToBlobs(repo, [], { targetEnv: "production" }), /テスト環境/);
  await assert.rejects(
    () => syncPublishedToBlobs(repo, [], { targetEnv: "test", siteId: "bca2fbf1-1252-4e32-9f87-befee1942fd2" }),
    /本番サイトID/
  );

  // 2. published謎1件 ＋ approved止まり（未公開）謎1件を作成してテスト環境Blobsへ同期
  const gPub = await generatePuzzleDraft(STORE_C007, { puzzleCategory: "product_service" });
  const vPub = await validatePuzzle(gPub.puzzle, STORE_C007);
  const aPub = approvePuzzle(vPub, { operatorId: "op1" });
  const pPub = publishPuzzle(aPub, { operatorId: "op1" });

  const gUnpub = await generatePuzzleDraft(STORE_C007, { puzzleCategory: "store_knowledge" });
  const vUnpub = await validatePuzzle(gUnpub.puzzle, STORE_C007);
  const aUnpub = approvePuzzle(vUnpub, { operatorId: "op1" }); // approvedのみ（未公開）

  const syncRes = await syncPublishedToBlobs(repo, [pPub, aUnpub], { targetEnv: "test", now: NOW_SPRING });
  assert.equal(syncRes.synced, true);
  assert.equal(syncRes.totalPublished, 1);

  // 3. 機能フラグ false（初期値）では published 謎は取得されず既存動作そのまま
  const apiOff = makeApi(repo, { env: {} });
  const stOff = await call(apiOff, "/game/adventure/state?regionId=nasushiobara", { token: "u1" });
  assert.equal(stOff.data.publishedPuzzlesEnabled, false);
  assert.equal(stOff.data.availablePublishedCount, 0);
  assert.ok(!stOff.data.tiers.individual.mysteries.some((m) => m.puzzleId === pPub.puzzleId));

  // 4. 機能フラグ true では published のみ取得され、approved のみ・未公開IDは一切取得不可
  const apiOn = makeApi(repo, { env: { ENABLE_PUBLISHED_PUZZLES: "true" } });
  const stOn = await call(apiOn, "/game/adventure/state?regionId=nasushiobara", { token: "u1" });
  assert.equal(stOn.data.publishedPuzzlesEnabled, true);
  assert.equal(stOn.data.availablePublishedCount, 1);
  const foundPub = stOn.data.tiers.individual.mysteries.find((m) => m.puzzleId === pPub.puzzleId);
  assert.ok(foundPub);
  assert.equal(stOn.data.tiers.individual.mysteries.some((m) => m.puzzleId === aUnpub.puzzleId), false);

  // 5. 正解（answer）・sourceFacts・auditHistory・reviewResult が会員APIレスポンスに一切漏れないこと
  const serialized = JSON.stringify(stOn.data);
  assert.equal("answer" in foundPub, false);
  assert.equal("sourceFacts" in foundPub, false);
  assert.equal("auditHistory" in foundPub, false);
  assert.equal("reviewResult" in foundPub, false);
  assert.equal(serialized.includes("蜜とろ焼き芋"), false); // 正解テキストが漏れていない

  // 6. 未公開謎（approved）のIDを直接指定しても 404 で存在を漏らさない
  const guessHint = await call(apiOn, "/game/adventure/hint", { method: "POST", token: "u1", body: { puzzleId: aUnpub.puzzleId } });
  assert.equal(guessHint.status, 404);
  const guessSolve = await call(apiOn, "/game/adventure/solve", { method: "POST", token: "u1", body: { tier: "individual", puzzleId: aUnpub.puzzleId, answer: "狩野みるく" } });
  assert.equal(guessSolve.status, 404);

  // 7. dist/data/puzzles/published.json が公開ディレクトリに存在しないこと
  assert.equal(fs.existsSync(path.resolve("dist/data/puzzles/published.json")), false);
});

test("Phase 2-4B：旅行前・未訪問制限、段階ヒント順序、表記揺れ判定、不正解履歴、報酬0固定、AI呼出0回、同時実行二重クリア防止", async () => {
  let now = Date.UTC(2027, 3, 10, 3, 0, 0);
  const repo = new MemoryRepository();
  const gPub = await generatePuzzleDraft(STORE_C007, {
    puzzleCategory: "product_service",
    aiGenerateFn: async () => ({
      title: "焼き芋の秘密",
      story: "のんのん屋の名物に関する謎",
      question: "のんのん屋の名物は？",
      answer: {
        canonical: "焼き芋",
        acceptedVariants: ["焼き芋", "やきいも"],
        matchRule: { normalizeWidth: true, ignoreSpaces: true, caseInsensitive: true, hiraganaKatakanaEquiv: true },
      },
      hints: [
        { step: 1, text: "ヒント1本文：秋の味覚です" },
        { step: 2, text: "ヒント2本文：やき〇〇" },
      ],
      difficulty: "easy",
      sourceFacts: [{ storeId: "C007", field: "productsOrServices", excerpt: "蜜とろ焼き芋" }],
    }),
  });
  const pPub = publishPuzzle(approvePuzzle(await validatePuzzle(gPub.puzzle, STORE_C007), { operatorId: "op1" }), { operatorId: "op1" });
  await syncPublishedToBlobs(repo, [pPub], { targetEnv: "test", now });

  const api = makeApi(repo, { env: { ENABLE_PUBLISHED_PUZZLES: "true" }, clock: () => now });

  // 1. 旅行前（before）はヒント取得・解答とも拒否
  await call(api, "/game/mode", { method: "POST", token: "tr_u", body: { regionId: "nasushiobara", mode: "travel", checkInDate: "2027-04-20", checkOutDate: "2027-04-22" } });
  const hBefore = await call(api, "/game/adventure/hint", { method: "POST", token: "tr_u", body: { puzzleId: pPub.puzzleId } });
  assert.equal(hBefore.status, 400);
  assert.equal(hBefore.data.code, "travel_before_blocked");

  // 2. 未訪問の地元会員もヒント取得・解答とも拒否
  const hUnvis = await call(api, "/game/adventure/hint", { method: "POST", token: "local_u", body: { puzzleId: pPub.puzzleId } });
  assert.equal(hUnvis.status, 400);
  assert.equal(hUnvis.data.code, "visit_required");

  // 3. C007を訪問 → 段階ヒントがステップ1→ステップ2の順で解放（未解放ヒント本文は漏れない）
  await call(api, "/game/panel-encounter", { method: "POST", token: "local_u", body: { storeId: "C007" } });
  const stBeforeHint = await call(api, "/game/adventure/state?regionId=nasushiobara", { token: "local_u" });
  assert.equal(JSON.stringify(stBeforeHint.data).includes("ヒント1本文"), false);
  assert.equal(JSON.stringify(stBeforeHint.data).includes("ヒント2本文"), false);

  const h1 = await call(api, "/game/adventure/hint", { method: "POST", token: "local_u", body: { puzzleId: pPub.puzzleId } });
  assert.equal(h1.status, 200);
  assert.equal(h1.data.unlockedHintStep, 1);
  assert.equal(h1.data.hints.length, 1);
  assert.equal(JSON.stringify(h1.data).includes("ヒント2本文"), false);

  const h2 = await call(api, "/game/adventure/hint", { method: "POST", token: "local_u", body: { puzzleId: pPub.puzzleId } });
  assert.equal(h2.status, 200);
  assert.equal(h2.data.unlockedHintStep, 2);
  assert.equal(h2.data.hints.length, 2);

  // 4. 不正解が挑戦履歴に記録されること
  const wrongRes = await call(api, "/game/adventure/solve", { method: "POST", token: "local_u", body: { tier: "individual", puzzleId: pPub.puzzleId, answer: "りんご" } });
  assert.equal(wrongRes.status, 400);
  assert.equal(wrongRes.data.code, "wrong_answer");
  const rawAfterWrong = await repo.get(userKey("local_u"));
  assert.equal(rawAfterWrong.game.puzzleAttempts[pPub.puzzleId].wrongCount, 1);

  // 5. AI API 呼び出し0回監視＋表記揺れ（カタカナ＋全角スペース）＋並列同時リクエスト二重クリア防止＋報酬0固定
  let externalFetchCalls = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (...args) => { externalFetchCalls++; return origFetch(...args); };
  try {
    const gpBefore = (await call(api, "/game/status", { token: "local_u" })).data.pointSystem.gamePoints.balance;
    const contribBefore = (await call(api, "/game/adventure/state?regionId=nasushiobara", { token: "local_u" })).data.contribution.totalScore;

    const [r1, r2, r3] = await Promise.all([
      call(api, "/game/adventure/solve", { method: "POST", token: "local_u", body: { tier: "individual", puzzleId: pPub.puzzleId, answer: "　ヤキイモ " } }),
      call(api, "/game/adventure/solve", { method: "POST", token: "local_u", body: { tier: "individual", puzzleId: pPub.puzzleId, answer: "やきいも" } }),
      call(api, "/game/adventure/solve", { method: "POST", token: "local_u", body: { tier: "individual", puzzleId: pPub.puzzleId, answer: "焼き芋" } }),
    ]);
    const okCount = [r1, r2, r3].filter((r) => r.status === 200).length;
    const conflictCount = [r1, r2, r3].filter((r) => r.status === 409).length;
    assert.equal(okCount, 1);
    assert.equal(conflictCount, 2);
    assert.equal(externalFetchCalls, 0); // プレイヤー挑戦時のAI API呼び出し0回

    const winner = [r1, r2, r3].find((r) => r.status === 200);
    assert.equal(winner.data.awardedGamePoints, 0);
    assert.equal(winner.data.awardedPurchasePoints, 0);
    assert.equal(winner.data.awardedContributionScore, 0);

    const gpAfter = (await call(api, "/game/status", { token: "local_u" })).data.pointSystem.gamePoints.balance;
    const contribAfter = (await call(api, "/game/adventure/state?regionId=nasushiobara", { token: "local_u" })).data.contribution.totalScore;
    assert.equal(gpAfter, gpBefore); // ゲームP 0P
    assert.equal(contribAfter, contribBefore); // 地域貢献スコア 0pt
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Phase 2-4B：公開停止（suspended）後のアクセス拒否・既クリア履歴保護・新版（同一lineage）二重クリア防止", async () => {
  const repo = new MemoryRepository();
  const api = makeApi(repo, { env: { ENABLE_PUBLISHED_PUZZLES: "true" } });

  // v1 を公開
  const g1 = await generatePuzzleDraft(STORE_C007, { puzzleCategory: "product_service" });
  const p1 = publishPuzzle(approvePuzzle(await validatePuzzle(g1.puzzle, STORE_C007), { operatorId: "op1" }), { operatorId: "op1" });
  await syncPublishedToBlobs(repo, [p1], { targetEnv: "test" });

  // 会員Aがv1をクリア
  await call(api, "/game/panel-encounter", { method: "POST", token: "memberA", body: { storeId: "C007" } });
  const s1 = await call(api, "/game/adventure/solve", { method: "POST", token: "memberA", body: { tier: "individual", puzzleId: p1.puzzleId, answer: "蜜とろ焼き芋" } });
  assert.equal(s1.status, 200);

  // v1 を公開停止（suspended）して同期 → 未クリア会員Bはヒントも解答も404拒否、既クリア会員Aの記録は保護
  const p1Sus = suspendPuzzle(p1, { operatorId: "op1", reason: "改訂中" });
  await syncPublishedToBlobs(repo, [p1Sus], { targetEnv: "test" });

  await call(api, "/game/panel-encounter", { method: "POST", token: "memberB", body: { storeId: "C007" } });
  const bSusSolve = await call(api, "/game/adventure/solve", { method: "POST", token: "memberB", body: { tier: "individual", puzzleId: p1.puzzleId, answer: "蜜とろ焼き芋" } });
  assert.equal(bSusSolve.status, 404);
  const aAfterSus = await repo.get(userKey("memberA"));
  assert.ok(aAfterSus.game.treasures.individual.some((t) => t.mysteryId === p1.puzzleId)); // 既クリア履歴保持

  // 同一 puzzleLineageId の新版 v2 を生成・承認・公開（旧版はarchived）
  const p1Arc = archivePuzzle(p1Sus, { operatorId: "op1", reason: "v2へ移行" });
  const g2 = await generatePuzzleDraft(STORE_C007, {
    puzzleCategory: "product_service",
    version: 2,
    previousVersionId: p1.puzzleId,
    puzzleLineageId: p1.puzzleLineageId,
  });
  const p2 = publishPuzzle(approvePuzzle(await validatePuzzle(g2.puzzle, STORE_C007), { operatorId: "op1" }), { operatorId: "op1" });
  assert.equal(p2.puzzleLineageId, p1.puzzleLineageId);
  assert.equal(p2.rewardKey, p1.rewardKey);
  await syncPublishedToBlobs(repo, [p1Arc, p2], { targetEnv: "test" });

  // 旧版クリア済みの会員Aが新版v2を再解答 → 同一 rewardKey により 409 already_solved で二重クリア防止！
  const aDupV2 = await call(api, "/game/adventure/solve", { method: "POST", token: "memberA", body: { tier: "individual", puzzleId: p2.puzzleId, answer: "蜜とろ焼き芋" } });
  assert.equal(aDupV2.status, 409);
  assert.equal(aDupV2.data.code, "already_solved");

  // 未クリア会員Bは新版v2へスムーズに移行してクリア可能！
  const bOkV2 = await call(api, "/game/adventure/solve", { method: "POST", token: "memberB", body: { tier: "individual", puzzleId: p2.puzzleId, answer: "蜜とろ焼き芋" } });
  assert.equal(bOkV2.status, 200);
});
