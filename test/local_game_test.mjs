import { test } from "node:test";
import assert from "node:assert/strict";
import { MemoryRepository } from "../member_service/store.mjs";
import { createMemberApi } from "../member_service/api.mjs";
import { getCurrentSeason, spinGacha } from "../member_service/game.mjs";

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

test("公開エンドポイント /game/public で実登録店舗キャラ図鑑・協賛広告・協賛品を取得でき、XPやレイドは含まない", async () => {
  const { api } = setup();
  const res = await call(api, "/game/public", { token: null });
  assert.equal(res.status, 200);
  assert.equal(res.data.area.id, "nasu");
  assert.equal(res.data.characterDex[0].storeId, "C001");
  assert.equal(res.data.characterDex[0].storeName, "那須ミッドシティホテル");
  assert.equal(res.data.raid, undefined);
  assert.equal(res.data.rank.xp, undefined);
});

test("旅行モード（チェックイン日〜チェックアウト日・連泊対応）と1日3キャラ300Pミッションが正しく動作する", async () => {
  const { api } = setup(NOW_SPRING); // 2027-04-10 JST

  // チェックアウト日がチェックイン日より前ならエラー
  const badDates = await call(api, "/game/mode", {
    method: "POST",
    body: { mode: "travel", checkInDate: "2027-04-12", checkOutDate: "2027-04-10" },
  });
  assert.equal(badDates.status, 400);

  // 期間外の宿泊日程（04-05〜04-07）→ ブロック
  const outOfRange = await call(api, "/game/mode", {
    method: "POST",
    body: { mode: "travel", checkInDate: "2027-04-05", checkOutDate: "2027-04-07", hotelName: "那須ミッドシティホテル" },
  });
  assert.equal(outOfRange.status, 200);
  assert.equal(outOfRange.data.travelStay.active, false);

  const blocked = await call(api, "/game/panel-encounter", {
    method: "POST",
    body: { storeId: "C001" },
  });
  assert.equal(blocked.status, 400);
  assert.equal(blocked.data.code, "travel_stay_inactive");

  // 連泊（04-08〜04-12 の4泊5日）を設定 → 04-10は有効！
  const multiNight = await call(api, "/game/mode", {
    method: "POST",
    body: { mode: "travel", checkInDate: "2027-04-08", checkOutDate: "2027-04-12", hotelName: "那須ミッドシティホテル" },
  });
  assert.equal(multiNight.status, 200);
  assert.equal(multiNight.data.travelStay.active, true);
  assert.equal(multiNight.data.travelStay.checkInDate, "2027-04-08");
  assert.equal(multiNight.data.travelStay.checkOutDate, "2027-04-12");

  // 1店舗目 C001（初回300P）
  const p1 = await call(api, "/game/panel-encounter", { method: "POST", body: { storeId: "C001" } });
  assert.equal(p1.status, 200);
  assert.equal(p1.data.awardedPoints, 300);

  // 同日同店舗重複は409
  const dup = await call(api, "/game/panel-encounter", { method: "POST", body: { storeId: "C001" } });
  assert.equal(dup.status, 409);

  // 2店舗目 C003（100P）、3店舗目 C007（100P） → 合計500P、1日3キャラ達成！
  const p2 = await call(api, "/game/panel-encounter", { method: "POST", body: { storeId: "C003" } });
  assert.equal(p2.data.awardedPoints, 100);
  const p3 = await call(api, "/game/panel-encounter", { method: "POST", body: { storeId: "C007" } });
  assert.equal(p3.data.awardedPoints, 100);
  assert.equal(p3.data.game.collectedCount, 3);

  // 1日3キャラチェックインボーナス（300P）を受取 → 累計800P
  const daily3 = p3.data.game.missions.find((m) => m.type === "claimable");
  assert.equal(daily3.claimable, true);
  assert.equal(daily3.rewardPoints, 300);
  const claim = await call(api, "/game/mission/claim", { method: "POST", body: { missionId: daily3.id } });
  assert.equal(claim.status, 200);
  assert.equal(claim.data.game.points.netGamePoints, 800);
});

test("レシート撮影ポイント付与・重複防止・ガチャ抽選・確定交換が一連で動作する", async () => {
  const { repo, api } = setup(NOW_SPRING);

  const r1 = await call(api, "/game/receipt", {
    method: "POST",
    body: { storeName: "のんのん屋", amount: 4000, receiptDate: "2027-04-10", hasPhoto: true },
  });
  assert.equal(r1.status, 200);
  assert.equal(r1.data.awardedPoints, 200);

  const dup = await call(api, "/game/receipt", {
    method: "POST",
    body: { storeName: "のんのん屋", amount: 4000, receiptDate: "2027-04-10", hasPhoto: true },
  });
  assert.equal(dup.status, 409);

  // ご縁ガチャ（200P消費 → 残高0P）
  const gacha = await spinGacha(repo, "alice", NOW_SPRING, { rollFn: () => 0 });
  assert.equal(gacha.result.tier, "特賞");
  assert.match(gacha.result.claimCode, /^GCH-[0-9A-F]{8}$/);
  assert.equal(gacha.game.points.netGamePoints, 0);

  // 追加レシート（8,000円 → 400P）で確定交換（400P → 残高0P）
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
  assert.equal(ex.data.game.points.netGamePoints, 0);
});
