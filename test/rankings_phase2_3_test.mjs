import test from "node:test";
import assert from "node:assert/strict";
import { createMemberApi } from "../member_service/api.mjs";
import { MemoryRepository, userKey } from "../member_service/store.mjs";
import { syncMemberRankings } from "../member_service/rankings.mjs";

async function call(api, path, { method = "GET", body, token = "u1" } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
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

function makeApi(repo, getClock) {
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

test("Phase 2-3：4部門ランキング（キャラ収集から紹介店除外・地域貢献と全国協力でゲームP/購入P完全不使用）", async () => {
  const now = Date.UTC(2027, 3, 10, 3, 0, 0); // 2027-04-10 JST
  const repo = new MemoryRepository();
  const api = makeApi(repo, () => now);

  // 1. 紹介店のみ訪問した会員（ref_only）：キャラ収集ランキングには含まれない
  await call(api, "/game/referral-visit", {
    method: "POST",
    token: "ref_only",
    body: { storeId: "SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b" },
  });

  // 2. 設置店訪問＋レシート購入P＋個人謎クリア＋地域スロット提出を行った会員（panel_u）
  await call(api, "/game/panel-encounter", { method: "POST", token: "panel_u", body: { storeId: "C001" } });
  await call(api, "/game/receipt", { method: "POST", token: "panel_u", body: { storeName: "那須ミッドシティホテル", amount: 10000, receiptDate: "2027-04-10" } });
  await call(api, "/game/adventure/solve", { method: "POST", token: "panel_u", body: { tier: "individual", mysteryId: "ind_nasu_single_01", answer: "狩野みるく" } });
  await call(api, "/game/adventure/contribute-region", { method: "POST", token: "panel_u", body: { regionId: "nasushiobara", slotId: "slot_local_panel" } });

  // 3. 大量のゲームP・購入Pだけ直接保有している会員（rich_u）：地域貢献も全国協力も0でランキングに出ない
  await repo.atomic(userKey("rich_u"), (s) => {
    Object.assign(s, {
      memberId: "GG-RICH",
      game: { gamePointsEarned: 99999, purchasePointsEarned: 99999, regionSettings: { nasushiobara: { regionId: "nasushiobara", mode: "local" } } },
    });
  });
  await syncMemberRankings(repo, "rich_u", now);

  // ② キャラ収集：panel_uのみ（1体）、ref_onlyは紹介店のみのため0で除外
  const colRes = await call(api, "/game/rankings?category=collection&scope=region&regionId=nasushiobara&periodType=monthly&periodKey=2027-04", { token: "panel_u" });
  assert.equal(colRes.status, 200);
  assert.equal(colRes.data.entries.length, 1);
  assert.equal(colRes.data.entries[0].uid, "panel_u");
  assert.equal(colRes.data.entries[0].collectionCount, 1);
  assert.equal(colRes.data.myRank.rank, 1);

  // ③ 地域貢献：panel_u（謎10pt + スロット20pt = 30pt）、rich_uは0ptで除外
  const conRes = await call(api, "/game/rankings?category=contribution&scope=region&regionId=nasushiobara&periodType=monthly&periodKey=2027-04", { token: "panel_u" });
  assert.equal(conRes.data.entries.length, 1);
  assert.equal(conRes.data.entries[0].contributionScore, 30);

  // ④ 全国協力：panel_u（スロット30pt）、rich_uはゲームP99999でも0ptで除外
  const natRes = await call(api, "/game/rankings?category=national&scope=national&periodType=monthly&periodKey=2027-04", { token: "panel_u" });
  assert.equal(natRes.data.entries.length, 1);
  assert.equal(natRes.data.entries[0].nationalScore, 30);

  // ① 冒険進行：panel_u（個人謎30pt）
  const advRes = await call(api, "/game/rankings?category=adventure&scope=region&regionId=nasushiobara&periodType=monthly&periodKey=2027-04", { token: "panel_u" });
  assert.equal(advRes.data.entries.length, 1);
  assert.equal(advRes.data.entries[0].adventureScore, 30);
});

test("Phase 2-3：複数地域独立参加（那須塩原=地元・宇都宮=地元・日光=旅行）と月間/年間アーカイブ保持", async () => {
  let now = Date.UTC(2027, 3, 20, 3, 0, 0); // 2027-04-20 JST
  const repo = new MemoryRepository();
  const api = makeApi(repo, () => now);

  // 那須塩原=地元、宇都宮=地元、日光=旅行を同一会員に設定
  await call(api, "/game/mode", { method: "POST", token: "multi_rank", body: { regionId: "nasushiobara", mode: "local" } });
  await call(api, "/game/mode", { method: "POST", token: "multi_rank", body: { regionId: "utsunomiya", mode: "local" } });
  await call(api, "/game/mode", { method: "POST", token: "multi_rank", body: { regionId: "nikko", mode: "travel", checkInDate: "2027-05-01", checkOutDate: "2027-05-03" } });

  // 4月に那須塩原で設置店チェックイン＋個人謎クリア
  await call(api, "/game/panel-encounter", { method: "POST", token: "multi_rank", body: { storeId: "C001" } });
  await call(api, "/game/adventure/solve", { method: "POST", token: "multi_rank", body: { tier: "individual", mysteryId: "ind_nasu_single_01", answer: "狩野みるく" } });

  // 表示地域を日光（旅行）へ切り替えても、那須塩原の「地元」ランキング実績は上書き・消失しない
  await call(api, "/game/mode", { method: "POST", token: "multi_rank", body: { action: "switch_region", regionId: "nikko" } });

  const nasuLocalApril = await call(api, "/game/rankings?category=adventure&scope=region&regionId=nasushiobara&mode=local&periodType=monthly&periodKey=2027-04", { token: "multi_rank" });
  assert.equal(nasuLocalApril.data.entries.length, 1);
  assert.equal(nasuLocalApril.data.entries[0].mode, "local");
  assert.equal(nasuLocalApril.data.entries[0].adventureScore, 30);

  // 5月（2027-05-10 JST）へ月替わり → 5月に那須塩原で紹介店訪問＋店舗間謎クリア
  now = Date.UTC(2027, 4, 10, 3, 0, 0);
  await call(api, "/game/mode", { method: "POST", token: "multi_rank", body: { action: "switch_region", regionId: "nasushiobara" } });
  await call(api, "/game/referral-visit", { method: "POST", token: "multi_rank", body: { storeId: "SPOT_42ea71ea-b193-4234-b4a4-311cb8f33b5b" } });
  await call(api, "/game/adventure/solve", { method: "POST", token: "multi_rank", body: { tier: "individual_cross_store", mysteryId: "cross_nasu_01", answer: "ご縁" } });

  // 4月アーカイブは30ptのまま保持、5月は50pt、年間（2027）は合算80pt！
  const aprilArchive = await call(api, "/game/rankings?category=adventure&scope=region&regionId=nasushiobara&periodType=monthly&periodKey=2027-04");
  const mayCurrent = await call(api, "/game/rankings?category=adventure&scope=region&regionId=nasushiobara&periodType=monthly&periodKey=2027-05");
  const annual2027 = await call(api, "/game/rankings?category=adventure&scope=region&regionId=nasushiobara&periodType=annual&periodKey=2027");

  assert.equal(aprilArchive.data.entries[0].adventureScore, 30);
  assert.equal(mayCurrent.data.entries[0].adventureScore, 50);
  assert.equal(annual2027.data.entries[0].adventureScore, 80);
  assert.ok(mayCurrent.data.availablePeriods.includes("2027-04"));
  assert.ok(mayCurrent.data.availablePeriods.includes("2027-05"));

  // 冪等再同期を何度呼んでも二重計上されない
  await syncMemberRankings(repo, "multi_rank", now);
  await syncMemberRankings(repo, "multi_rank", now);
  const annualAgain = await call(api, "/game/rankings?category=adventure&scope=region&regionId=nasushiobara&periodType=annual&periodKey=2027");
  assert.equal(annualAgain.data.entries[0].adventureScore, 80);
});
