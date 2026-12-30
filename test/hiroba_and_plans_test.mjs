import { test } from "node:test";
import assert from "node:assert/strict";
import { MemoryRepository } from "../member_service/store.mjs";
import { createMemberApi } from "../member_service/api.mjs";
import { createHirobaHandler } from "../netlify/functions/hiroba.mjs";

function createMemoryBlobStore() {
  const map = new Map();
  return {
    async get(key, opts = {}) {
      const entry = map.get(key);
      if (!entry) return null;
      return opts.type === "json" ? structuredClone(entry.data) : entry.data;
    },
    async getWithMetadata(key) {
      return map.get(key) || null;
    },
    async set(key, data, opts = {}) {
      map.set(key, { data, metadata: opts.metadata || {} });
    },
    async setJSON(key, data) {
      map.set(key, { data: structuredClone(data), metadata: {} });
    },
  };
}

test("会員プラン別の権限（トークC案・980円全文ボイス5回・占い2/4/5種と回数・ご縁フォト階層）がサーバー側で正しく動作する", async () => {
  const now = Date.UTC(2026, 11, 30, 3, 0, 0);
  const repo = new MemoryRepository();
  const api = createMemberApi({
    repo,
    env: { MEMBER_TALK_ENABLED: "true", OPENAI_API_KEY: "test-key" },
    clock: () => now,
    talk: async ({ message }) => ({ emotion: "happy", reply: `返答:${message}` }),
    authenticate: async (token) => ({ sub: token, email_verified: true, email: `${token}@example.test` }),
  });
  const call = async (path, { method = "GET", body, token = "free_u" } = {}) => {
    const r = await api(
      new Request("https://example.test/api/member-app" + path, {
        method,
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
    );
    return { status: r.status, data: await r.json() };
  };

  // 無料会員：おみくじ1回OK、2回目429、タロット403
  const f1 = await call("/fortune/draw", { method: "POST", body: { type: "omikuji" }, token: "free_u" });
  assert.equal(f1.status, 200);
  assert.equal(f1.data.photoFrameTier, "basic");
  const f2 = await call("/fortune/draw", { method: "POST", body: { type: "omikuji" }, token: "free_u" });
  assert.equal(f2.status, 429);
  const fLocked = await call("/fortune/draw", { method: "POST", body: { type: "tarot" }, token: "free_u" });
  assert.equal(fLocked.status, 403);
  assert.equal(fLocked.data.code, "fortune_upgrade_required");

  // 480円会員へ昇格：タロットOK（1日3回）、パワーストーン403、photoFrameTier=plus
  await call("/checkout-complete", { method: "POST", body: { plan: "supporter", sessionId: "cs_test_480" }, token: "mate_u" });
  const m1 = await call("/fortune/draw", { method: "POST", body: { type: "tarot" }, token: "mate_u" });
  assert.equal(m1.status, 200);
  assert.equal(m1.data.photoFrameTier, "plus");
  const mStone = await call("/fortune/draw", { method: "POST", body: { type: "stone" }, token: "mate_u" });
  assert.equal(mStone.status, 403);

  // 980円会員へ昇格：パワーストーンOK、photoFrameTier=premium、全文AIボイス5回まで
  await call("/checkout-complete", { method: "POST", body: { plan: "cocreation", sessionId: "cs_test_980" }, token: "amb_u" });
  const aStone = await call("/fortune/draw", { method: "POST", body: { type: "stone" }, token: "amb_u" });
  assert.equal(aStone.status, 200);
  assert.equal(aStone.data.photoFrameTier, "premium");

  for (let i = 1; i <= 5; i++) {
    const t = await call("/talk", {
      method: "POST",
      token: "amb_u",
      body: { message: `こんにちは${i}`, character: "狩野みるく", wantFullVoice: true, requestId: `req-amb-fv-${i}-0000` },
    });
    assert.equal(t.status, 200);
    assert.equal(t.data.useFullVoice, true);
    assert.equal(t.data.emotion, "happy");
  }
  const t6 = await call("/talk", {
    method: "POST",
    token: "amb_u",
    body: { message: "6回目", character: "狩野みるく", wantFullVoice: true, requestId: "req-amb-fv-6-0000" },
  });
  assert.equal(t6.status, 200);
  assert.equal(t6.data.useFullVoice, false); // 6回目は全文AIボイス枠切れで自動的に相づちモード
  assert.equal(t6.data.talk.fullVoiceRemaining, 0);
});

test("ご縁ひろば：自己投票禁止・取り消し減算・月間/年間分離集計・月替わり/年替わりアーカイブ・通報が正しく動作する", async () => {
  const blobStore = createMemoryBlobStore();
  let currentNow = Date.UTC(2026, 11, 30, 3, 0, 0); // 2026-12-30 JST
  const handler = createHirobaHandler({
    getStoreFn: () => blobStore,
    nowFn: () => currentNow,
    aiRefereeFn: async () => ({ flagged: false, reason: "" }),
    resolveAuthFn: async (req) => {
      const tok = String(req.headers.get("authorization") || "").replace("Bearer ", "").trim();
      if (!tok) return null;
      return { uid: tok, name: tok === "u_alice" ? "アリス" : "ボブ" };
    },
  });

  const req = async (path, { method = "GET", body, token = "u_alice" } = {}) => {
    const r = await handler(
      new Request("https://example.test/api/hiroba" + path, {
        method,
        headers: { ...(token ? { Authorization: "Bearer " + token } : {}), "Content-Type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
      {}
    );
    return { status: r.status, data: await r.json() };
  };

  // 1. アリスが投稿
  const create = await req("", {
    method: "POST",
    token: "u_alice",
    body: { action: "create_post", text: "那須の旅が楽しかった！", authorName: "アリス", agreed: true },
  });
  assert.equal(create.status, 200);
  const feed = await req("", { token: "u_alice" });
  const postId = feed.data.posts[0].id;

  // 2. 自分の投稿に自分で感謝ボタンを押す → 403禁止
  const selfStamp = await req("", {
    method: "POST",
    token: "u_alice",
    body: { action: "send_stamp", postId, stampType: "arigato" },
  });
  assert.equal(selfStamp.status, 403);
  assert.equal(selfStamp.data.code, "self_stamp_forbidden");

  // 3. ボブが「ありがとう」を押す → 2026-12月間・2026年間ランキング1位に反映
  const s1 = await req("", {
    method: "POST",
    token: "u_bob",
    body: { action: "send_stamp", postId, stampType: "arigato" },
  });
  assert.equal(s1.status, 200);
  assert.equal(s1.data.added, true);

  const m202612 = await req("?action=rankings&period=monthly&key=2026-12", { token: "u_alice" });
  assert.equal(m202612.data.ranking.entries[0].uid, "u_alice");
  assert.equal(m202612.data.ranking.entries[0].arigato, 1);
  assert.equal(m202612.data.ranking.myRank.rank, 1);

  // 4. 同じボタンを再タップで取り消し → 集計から正確に減算（0件）
  currentNow += 2000;
  const sUndo = await req("", {
    method: "POST",
    token: "u_bob",
    body: { action: "send_stamp", postId, stampType: "arigato" },
  });
  assert.equal(sUndo.status, 200);
  assert.equal(sUndo.data.removed, true);
  const mAfterUndo = await req("?action=rankings&period=monthly&key=2026-12", { token: "u_alice" });
  assert.equal(mAfterUndo.data.ranking.entries.length, 0);

  // 5. 再度2026-12に「感謝」を付与 → 翌月・翌年（2027-01-05）に「おかげ様」を別投稿へ付与し、月/年が混在しないことを検証
  currentNow += 2000;
  await req("", { method: "POST", token: "u_bob", body: { action: "send_stamp", postId, stampType: "kansha" } });

  currentNow = Date.UTC(2027, 0, 5, 3, 0, 0); // 2027-01-05 JST
  await req("", { method: "POST", token: "u_alice", body: { action: "create_post", text: "あけましておめでとう！", authorName: "アリス", agreed: true } });
  const feed2027 = await req("", { token: "u_bob" });
  const postId2027 = feed2027.data.posts[0].id;
  await req("", { method: "POST", token: "u_bob", body: { action: "send_stamp", postId: postId2027, stampType: "okagesama" } });

  const r2026Dec = await req("?action=rankings&period=monthly&key=2026-12", { token: "u_alice" });
  const r2027Jan = await req("?action=rankings&period=monthly&key=2027-01", { token: "u_alice" });
  const r2026Yr = await req("?action=rankings&period=yearly&key=2026", { token: "u_alice" });
  const r2027Yr = await req("?action=rankings&period=yearly&key=2027", { token: "u_alice" });

  assert.equal(r2026Dec.data.ranking.entries[0].kansha, 1);
  assert.equal(r2026Dec.data.ranking.entries[0].okagesama, 0);
  assert.equal(r2027Jan.data.ranking.entries[0].okagesama, 1);
  assert.equal(r2027Jan.data.ranking.entries[0].kansha, 0);
  assert.equal(r2026Yr.data.ranking.entries[0].totalCount, 1);
  assert.equal(r2027Yr.data.ranking.entries[0].totalCount, 1);

  // 6. 通報機能（1回目OK、重複通報409）
  const rep1 = await req("", { method: "POST", token: "u_bob", body: { action: "report_post", postId } });
  assert.equal(rep1.status, 200);
  const rep2 = await req("", { method: "POST", token: "u_bob", body: { action: "report_post", postId } });
  assert.equal(rep2.status, 409);
});
