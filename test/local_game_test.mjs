import { test } from "node:test";
import assert from "node:assert/strict";
import { MemoryRepository } from "../member_service/store.mjs";
import { createMemberApi } from "../member_service/api.mjs";
import { getCurrentSeason, spinGacha } from "../member_service/game.mjs";

const NOW_SPRING = Date.UTC(2027, 3, 10, 3, 0, 0); // 2027-04-10 12:00 JST (土曜・春編)
const NOW_WINTER_JAN = Date.UTC(2027, 0, 15, 3, 0, 0); // 2027-01-15 12:00 JST (金曜・冬編)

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

test("公開エンドポイント /game/public で店舗専用キャラ図鑑・協賛広告・協賛品・シーズン情報を取得できる", async () => {
  const { api } = setup();
  const res = await call(api, "/game/public", { token: null });
  assert.equal(res.status, 200);
  assert.equal(res.data.area.id, "nasu");
  assert.equal(res.data.season.key, "spring");
  assert.ok(res.data.characterDex.length >= 6);
  assert.equal(res.data.characterDex[0].unlocked, false);
  assert.ok(res.data.sponsorAds.length >= 3);
  assert.ok(res.data.sponsorPrizes.length >= 4);
  assert.equal(res.data.annualSeasons.length, 4);
});

test("パネルチェックインで店舗専用キャラ図鑑が解放され、初回300P・2店舗目100P・同日重複409・旅行モード2日間制限が機能する", async () => {
  const { api } = setup(NOW_SPRING); // 2027-04-10 JST

  // 宿泊日を期間外に設定 → 旅行モードではブロックされる
  const expiredMode = await call(api, "/game/mode", {
    method: "POST",
    body: { mode: "travel", stayDate: "2027-04-05", hotelName: "那須ミッドシティホテル" },
  });
  assert.equal(expiredMode.status, 200);
  assert.equal(expiredMode.data.travelPass.active, false);

  const blocked = await call(api, "/game/panel-encounter", {
    method: "POST",
    body: { panelId: "panel_c001_midcity" },
  });
  assert.equal(blocked.status, 400);
  assert.equal(blocked.data.code, "travel_pass_inactive");

  // 宿泊日を昨日に設定 → 宿泊前後2日間（04-09〜04-10）有効
  const activeMode = await call(api, "/game/mode", {
    method: "POST",
    body: { mode: "travel", stayDate: "2027-04-09", hotelName: "那須ミッドシティホテル" },
  });
  assert.equal(activeMode.status, 200);
  assert.equal(activeMode.data.travelPass.active, true);

  // 1店舗目パネル出会い（初回300P＋週末XP1.5倍＋図鑑解放）
  const first = await call(api, "/game/panel-encounter", {
    method: "POST",
    body: { panelId: "panel_c001_midcity" },
  });
  assert.equal(first.status, 200);
  assert.equal(first.data.isFirstEverPanel, true);
  assert.equal(first.data.isNewDexEntry, true);
  assert.equal(first.data.awardedPoints, 300);
  assert.equal(first.data.awardedXp, 120); // 80 * 1.5
  assert.equal(first.data.game.collectedCount, 1);

  // 同日・同店舗パネルの重複チェックインは409で拒否
  const sameDayDup = await call(api, "/game/panel-encounter", {
    method: "POST",
    body: { panelId: "panel_c001_midcity" },
  });
  assert.equal(sameDayDup.status, 409);

  // 2店舗目パネル出会い（2回目以降は100P＋図鑑2体目解放）
  const second = await call(api, "/game/panel-encounter", {
    method: "POST",
    body: { panelId: "panel_c007_nonnonya" },
  });
  assert.equal(second.status, 200);
  assert.equal(second.data.isFirstEverPanel, false);
  assert.equal(second.data.awardedPoints, 100);
  assert.equal(second.data.game.collectedCount, 2);
});

test("レシート撮影ポイント付与・重複防止・ミッション達成・ガチャ抽選・確定交換が一連で動作する", async () => {
  const { repo, api } = setup(NOW_SPRING);

  // レシート登録（4,000円 → 5% = 200P）
  const r1 = await call(api, "/game/receipt", {
    method: "POST",
    body: { storeName: "のんのん屋", amount: 4000, receiptDate: "2027-04-10", hasPhoto: true },
  });
  assert.equal(r1.status, 200);
  assert.equal(r1.data.awardedPoints, 200);

  // 同一レシートの二重登録は409
  const dup = await call(api, "/game/receipt", {
    method: "POST",
    body: { storeName: "のんのん屋", amount: 4000, receiptDate: "2027-04-10", hasPhoto: true },
  });
  assert.equal(dup.status, 409);

  // ミッション達成受取 (+80P → 280P)
  const missionId = r1.data.game.missions.find((m) => m.id.endsWith("_m_receipt1")).id;
  const claimRes = await call(api, "/game/mission/claim", {
    method: "POST",
    body: { missionId },
  });
  assert.equal(claimRes.status, 200);
  assert.equal(claimRes.data.game.points.netGamePoints, 280);

  // ご縁ガチャ（200P消費）
  const gacha = await spinGacha(repo, "alice", NOW_SPRING, { rollFn: () => 0 });
  assert.equal(gacha.result.tier, "特賞");
  assert.match(gacha.result.claimCode, /^GCH-[0-9A-F]{8}$/);
  assert.equal(gacha.game.points.netGamePoints, 80);

  // 追加レシート（8,000円 → 400P、残高480P）で確定交換
  const r2 = await call(api, "/game/receipt", {
    method: "POST",
    body: { storeName: "那須ミッドシティホテル", amount: 8000, receiptDate: "2027-04-10", hasPhoto: true },
  });
  assert.equal(r2.status, 200);

  const ex = await call(api, "/game/exchange", {
    method: "POST",
    body: { prizeId: "prize_local_drink" },
  });
  assert.equal(ex.status, 200);
  assert.match(ex.data.exchange.claimCode, /^EXC-[0-9A-F]{8}$/);
  assert.equal(ex.data.game.points.netGamePoints, 80);
});
