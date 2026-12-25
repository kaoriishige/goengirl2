/**
 * ご縁ガール 本番主要業務フロー E2E 自動テスト
 * (test/business_flow_e2e_test.mjs)
 *
 * 目的：
 * 1,000店舗運用で絶対に切れてはならない主要業務フローを、
 * 本番Functionsハンドラー実体＋フロント契約の両面からデプロイ前に毎回自動検証する。
 *
 * 検証フロー：
 *  1. 設置店トークン登録・認証の本番永続ストア保証（CONTEXT未設定でもgoengirl.comなら本番ストア）
 *  2. 店舗からの画像付き・改行あり制作依頼 → Blobs保存 → 管理画面取得 → 画像バイナリ取得 → 削除クリーンアップ
 *  3. 運営からの動画納品 → 店舗ポータル受信 → 店舗専用Webアプリ（store-app）自動反映
 *  4. 店舗専用Webアプリ「今日のお知らせ」投稿（認証ガード付き）→ 即反映 → 削除
 *  5. 割引券（/api/coupons）登録 → 店員確認で使用済み＆ポイント引き落とし → 同日2回目409 → 翌日復活
 *  6. 管理画面・店舗画面・スタジオ・Webアプリのフロント連携契約（改行onclick地雷ゼロ含む）
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { register } from "node:module";

// ---- 1) @netlify/blobs インメモリモックをESMローダーとして登録 ----
const memoryBuckets = new Map();
const usedStoreTypes = [];
globalThis.__GOEN_TEST_BLOBS__ = { memoryBuckets, usedStoreTypes };

const mockLoaderSource = `
export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@netlify/blobs") {
    return { url: "goen-mock://netlify-blobs", shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
export async function load(url, context, nextLoad) {
  if (url === "goen-mock://netlify-blobs") {
    return {
      format: "module",
      shortCircuit: true,
      source: \`
        function makeStore(kind, opts) {
          const name = typeof opts === "string" ? opts : (opts?.name || "default");
          const { memoryBuckets, usedStoreTypes } = globalThis.__GOEN_TEST_BLOBS__;
          usedStoreTypes.push({ kind, name });
          const bucketKey = kind + ":" + name;
          if (!memoryBuckets.has(bucketKey)) memoryBuckets.set(bucketKey, new Map());
          const map = memoryBuckets.get(bucketKey);
          return {
            async get(key, options = {}) {
              if (!map.has(key)) return null;
              const raw = map.get(key);
              if (options?.type === "json") return JSON.parse(raw);
              if (options?.type === "text") return raw;
              return raw;
            },
            async getMetadata(key) {
              if (!map.has(key)) return null;
              return { metadata: {} };
            },
            async setJSON(key, value) {
              map.set(key, JSON.stringify(value));
            },
            async set(key, value) {
              map.set(key, typeof value === "string" ? value : JSON.stringify(value));
            },
            async delete(key) {
              map.delete(key);
            },
            async list({ prefix = "" } = {}) {
              const blobs = [];
              for (const key of map.keys()) {
                if (key.startsWith(prefix)) blobs.push({ key });
              }
              return { blobs };
            }
          };
        }
        export function getStore(opts) { return makeStore("prod", opts); }
        export function getDeployStore(opts) { return makeStore("deploy", opts); }
      \`
    };
  }
  return nextLoad(url, context);
}
`;
register("data:text/javascript;base64," + Buffer.from(mockLoaderSource, "utf8").toString("base64"));

// ---- 2) 外部ネットワーク（Firestore / GoenMap履歴API）をローカルモック ----
const MOCK_MEMBER_EARNED_POINTS = 1000;
globalThis.fetch = async (input, init) => {
  const urlStr = typeof input === "string" ? input : input?.url || String(input);
  if (urlStr.includes("firestore.googleapis.com")) {
    return new Response(JSON.stringify({ documents: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  }
  if (urlStr.includes("/api/goen-map/history")) {
    return new Response(
      JSON.stringify({
        points: MOCK_MEMBER_EARNED_POINTS,
        stamps: [{ storeId: "C007", storeName: "のんのん屋", points: 1000, checkedInAt: "2026-12-10" }]
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }
  throw new Error("Unexpected external fetch in E2E test: " + urlStr);
};

// ---- 3) テスト用認証ヘルパー ----
function makeFakeAdminJwt(email = "goengirl.ipc@gmail.com") {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      email,
      email_verified: true,
      exp: Math.floor(Date.now() / 1000) + 3600
    })
  ).toString("base64url");
  return `${header}.${payload}.sig`;
}

// 1x1 有効JPEG（Base64 DataURL）
const TINY_JPEG_DATA_URL =
  "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";

// ---- 4) 本番ハンドラーを動的インポート（ローダー登録後に解決させる） ----
process.env.CONTEXT = ""; // Netlify v2 ランタイムで CONTEXT が未設定でも本番判定できるか検証
process.env.GOEN_MAP_API_URL = "https://goen-map.example.test/api/goen-map";
process.env.LINE_LOGIN_SESSION_SECRET = "test_line_session_secret_for_e2e_123456";

const { default: partnerAuthHandler } = await import("../netlify/functions/partner-auth.mjs");
const { default: partnerRequestsHandler } = await import("../netlify/functions/partner-requests.mjs");
const { default: couponsHandler } = await import("../netlify/functions/coupons.mjs");
const { default: storeAppHandler } = await import("../netlify/functions/store-app.mjs");
const { createLineSessionToken } = await import("../member_service/domain.mjs");

const ADMIN_BEARER = "Bearer " + makeFakeAdminJwt();
const NONNONYA_TOKEN = "tok_shop_c007_u03df9xmwiz8dc1";
const NEW_SHOP_TOKEN = "tok_shop_c999_scale1000test";

test("1. partner-auth: CONTEXT未設定でも本番ホストなら本番永続ストア(goen-partner-tokens-v1)へ保存・取得できる", async () => {
  usedStoreTypes.length = 0;

  const postRes = await partnerAuthHandler(
    new Request("https://goengirl.com/.netlify/functions/partner-auth", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: ADMIN_BEARER },
      body: JSON.stringify({
        shopId: "C999",
        token: NEW_SHOP_TOKEN,
        shopName: "テスト1000号店",
        address: "栃木県那須塩原市テスト1-1"
      })
    }),
    {}
  );
  assert.equal(postRes.status, 200);
  const postJson = await postRes.json();
  assert.equal(postJson.ok, true);
  assert.equal(postJson.token, NEW_SHOP_TOKEN);

  assert.ok(
    usedStoreTypes.some((u) => u.kind === "prod" && u.name === "goen-partner-tokens-v1"),
    "本番ホストでは必ず prod の goen-partner-tokens-v1 を使うこと"
  );
  assert.ok(
    !usedStoreTypes.some((u) => u.kind === "deploy"),
    "本番ホストで誤って deploy ストアへ落ちてはならない"
  );

  const getRes = await partnerAuthHandler(
    new Request(`https://goengirl.com/.netlify/functions/partner-auth?token=${NEW_SHOP_TOKEN}`),
    {}
  );
  assert.equal(getRes.status, 200);
  const getJson = await getRes.json();
  assert.equal(getJson.shopId, "C999");
  assert.equal(getJson.shop.info.name, "テスト1000号店");
});

test("2. 店舗からの画像付き・改行あり制作依頼 → Blobs保存 → 管理画面取得 → 画像バイナリ取得 → 削除クリーンアップ", async () => {
  const multilineWish = "タイトル: 朝採れ完熟いちご'特選'\n1行目アピール\n2行目おすすめ";
  const reqId = "REQ_E2E_PHOTO_001";

  const postRes = await partnerRequestsHandler(
    new Request("https://goengirl.com/.netlify/functions/partner-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: reqId,
        token: NONNONYA_TOKEN,
        store_name: "のんのん屋",
        type: "self",
        theme: "朝採れいちごPR",
        video_wish: multilineWish,
        hp_url: "https://example.com/nonnonya",
        images: [
          { slot: 1, fileName: "ichigo.jpg", comment: "朝採れ完熟いちご", dataUrl: TINY_JPEG_DATA_URL },
          { slot: 2, fileName: "yakiimo.jpg", comment: "蜜とろ焼き芋", dataUrl: TINY_JPEG_DATA_URL }
        ]
      })
    }),
    {}
  );
  assert.equal(postRes.status, 200);
  const postJson = await postRes.json();
  assert.equal(postJson.ok, true);
  assert.equal(postJson.request.images.length, 2);
  assert.ok(postJson.request.images[0].photoUrl.includes("type=request-photo"));

  // 管理画面から Bearer 認証で依頼一覧を取得
  const listRes = await partnerRequestsHandler(
    new Request("https://goengirl.com/.netlify/functions/partner-requests", {
      headers: { Authorization: ADMIN_BEARER }
    }),
    {}
  );
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  const found = listJson.requests.find((r) => r.id === reqId);
  assert.ok(found, "管理画面に店舗からの制作依頼が表示されること");
  assert.equal(found.video_wish, multilineWish);
  assert.equal(found.images.length, 2);
  assert.equal(found.images[0].hasPhoto, true);

  // 正当な photoUrl（キー付き）で画像バイナリ取得できること
  const photoRes = await partnerRequestsHandler(
    new Request("https://goengirl.com" + found.images[0].photoUrl),
    {}
  );
  assert.equal(photoRes.status, 200);
  assert.equal(photoRes.headers.get("content-type"), "image/jpeg");
  const photoBytes = new Uint8Array(await photoRes.arrayBuffer());
  assert.ok(photoBytes.length > 20, "JPEGバイナリが返却されること");

  // キーなし＆無認証では401拒否されること
  const unauthPhotoRes = await partnerRequestsHandler(
    new Request(`https://goengirl.com/.netlify/functions/partner-requests?type=request-photo&reqId=${reqId}&slot=1`),
    {}
  );
  assert.equal(unauthPhotoRes.status, 401);

  // 依頼削除時に画像もクリーンアップされること
  const delRes = await partnerRequestsHandler(
    new Request(`https://goengirl.com/.netlify/functions/partner-requests?id=${reqId}`, {
      method: "DELETE",
      headers: { Authorization: ADMIN_BEARER }
    }),
    {}
  );
  assert.equal(delRes.status, 200);

  const afterDelPhoto = await partnerRequestsHandler(
    new Request("https://goengirl.com" + found.images[0].photoUrl),
    {}
  );
  assert.equal(afterDelPhoto.status, 404);
});

test("3. 運営からの動画納品 → 店舗ポータル受信 → 店舗専用Webアプリ(store-app)へ自動反映", async () => {
  const delivId = "DELIV_E2E_001";
  const putRes = await partnerRequestsHandler(
    new Request("https://goengirl.com/.netlify/functions/partner-requests?type=deliveries", {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: ADMIN_BEARER },
      body: JSON.stringify({
        shopId: "C007",
        delivery: {
          id: delivId,
          type: "self",
          title: "のんのん屋 完熟いちごショート動画",
          caption: "朝採れいちごが入荷しました！",
          videoSrc: "https://example.com/videos/nonnonya-ichigo.mp4",
          deliveryDate: "2026-12-15"
        }
      })
    }),
    {}
  );
  assert.equal(putRes.status, 200);

  // 店舗ポータルがトークンで納品動画を取得できること
  const partnerListRes = await partnerRequestsHandler(
    new Request(`https://goengirl.com/.netlify/functions/partner-requests?type=deliveries&token=${NONNONYA_TOKEN}`),
    {}
  );
  assert.equal(partnerListRes.status, 200);
  const partnerListJson = await partnerListRes.json();
  assert.ok(partnerListJson.deliveries.some((d) => d.id === delivId));

  // 店舗専用Webアプリの bootstrap に納品動画が自動反映されること
  const bootRes = await storeAppHandler(
    new Request("https://goengirl.com/api/store-app?action=bootstrap&storeId=C007"),
    {}
  );
  assert.equal(bootRes.status, 200);
  const bootJson = await bootRes.json();
  assert.ok(
    bootJson.store.videos.some((v) => v.title === "のんのん屋 完熟いちごショート動画"),
    "納品動画が店舗専用Webアプリへ自動集約されること"
  );
});

test("4. 店舗専用Webアプリ「今日のお知らせ」投稿（認証ガード）→ 即反映 → 削除", async () => {
  // 無認証は拒否
  const unauthRes = await storeAppHandler(
    new Request("https://goengirl.com/api/store-app", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_post", storeId: "C007", text: "不正投稿" })
    }),
    {}
  );
  assert.equal(unauthRes.status, 401);

  // 正規店舗トークンで投稿
  const createRes = await storeAppHandler(
    new Request("https://goengirl.com/api/store-app", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_post",
        storeId: "C007",
        partnerToken: NONNONYA_TOKEN,
        text: "今朝も甘い完熟いちごが入荷しました！",
        photoDataUrl: TINY_JPEG_DATA_URL
      })
    }),
    {}
  );
  assert.equal(createRes.status, 200);
  const created = await createRes.json();
  assert.equal(created.ok, true);
  const postId = created.post.id;

  // bootstrap で即反映
  const boot1 = await (await storeAppHandler(new Request("https://goengirl.com/api/store-app?action=bootstrap&storeId=C007"), {})).json();
  assert.ok(boot1.store.posts.some((p) => p.id === postId));

  // 削除
  const delRes = await storeAppHandler(
    new Request("https://goengirl.com/api/store-app", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "delete_post",
        storeId: "C007",
        partnerToken: NONNONYA_TOKEN,
        postId
      })
    }),
    {}
  );
  assert.equal(delRes.status, 200);
  const boot2 = await (await storeAppHandler(new Request("https://goengirl.com/api/store-app?action=bootstrap&storeId=C007"), {})).json();
  assert.ok(!boot2.store.posts.some((p) => p.id === postId));
});

test("5. 割引券（/api/coupons）登録 → 店員確認で使用済み＆ポイント消費 → 同日2回目409 → 翌日復活", async () => {
  // 店舗管理ページからクーポン登録（設置店トークン認証）
  // 先に C007 トークンをトークンストアへ登録しておく
  await partnerAuthHandler(
    new Request("https://goengirl.com/.netlify/functions/partner-auth", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: ADMIN_BEARER },
      body: JSON.stringify({
        shopId: "C007",
        token: NONNONYA_TOKEN,
        shopName: "のんのん屋",
        address: "栃木県那須塩原市島方534-3"
      })
    }),
    {}
  );

  const saveRes = await couponsHandler(
    new Request("https://goengirl.com/api/coupons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_coupon",
        storeId: "C007",
        token: NONNONYA_TOKEN,
        storeName: "のんのん屋",
        storeType: "panel",
        prefecture: "栃木県",
        municipality: "那須塩原市",
        address: "栃木県那須塩原市島方534-3",
        productName: "完熟いちごパック",
        discountYen: 300,
        expiresAt: "2027-12-31"
      })
    }),
    {}
  );
  assert.equal(saveRes.status, 200);
  const saved = await saveRes.json();
  const couponId = saved.coupon.couponId;

  // 会員のLINEセッショントークンを発行
  const memberUid = "line_e2e_member_001";
  const memberToken = createLineSessionToken(
    { sub: memberUid, name: "テスト会員" },
    process.env,
    Date.now()
  );
  const memberHeaders = {
    "Content-Type": "application/json",
    Authorization: "Bearer " + memberToken
  };

  // 1回目使用：300P差し引かれて残高700P
  const redeem1 = await couponsHandler(
    new Request("https://goengirl.com/api/coupons", {
      method: "POST",
      headers: memberHeaders,
      body: JSON.stringify({ action: "redeem", storeId: "C007", couponId })
    }),
    {}
  );
  assert.equal(redeem1.status, 200);
  const out1 = await redeem1.json();
  assert.equal(out1.usedPoints, 300);
  assert.equal(out1.availablePoints, 700);

  // 当日2回目は409でブロック
  const redeem2 = await couponsHandler(
    new Request("https://goengirl.com/api/coupons", {
      method: "POST",
      headers: memberHeaders,
      body: JSON.stringify({ action: "redeem", storeId: "C007", couponId })
    }),
    {}
  );
  assert.equal(redeem2.status, 409);

  // 翌日シミュレート（usage の lastDay を前日に変更）→ 自動復活して再度使えること
  const couponBucket = memoryBuckets.get("prod:goen-coupons-v1");
  const usageKey = Array.from(couponBucket.keys()).find((k) => k.startsWith("usage/"));
  assert.ok(usageKey, "会員のクーポン利用履歴がBlobsへ保存されていること");
  const usageData = JSON.parse(couponBucket.get(usageKey));
  usageData.coupons[couponId].lastDay = "2020-01-01";
  couponBucket.set(usageKey, JSON.stringify(usageData));

  const listNextDay = await (
    await couponsHandler(
      new Request("https://goengirl.com/api/coupons?storeId=C007", {
        headers: { Authorization: "Bearer " + memberToken }
      }),
      {}
    )
  ).json();
  const targetCoupon = listNextDay.coupons.find((c) => c.couponId === couponId);
  assert.equal(targetCoupon.usedToday, false, "翌日になると usedToday が false に自動復活すること");

  const redeemNextDay = await couponsHandler(
    new Request("https://goengirl.com/api/coupons", {
      method: "POST",
      headers: memberHeaders,
      body: JSON.stringify({ action: "redeem", storeId: "C007", couponId })
    }),
    {}
  );
  assert.equal(redeemNextDay.status, 200);
  const outNext = await redeemNextDay.json();
  assert.equal(outNext.availablePoints, 400);
});

test("6. フロントエンド連携契約（改行onclick地雷ゼロ・画像同梱送信・スタジオ自動引継ぎ・Webアプリ割引券）", () => {
  const root = process.cwd();
  const adminJs = fs.readFileSync(path.join(root, "admin/admin.js"), "utf8");
  const prodJs = fs.readFileSync(path.join(root, "admin/production.js"), "utf8");
  const partnerJs = fs.readFileSync(path.join(root, "partner/partner.js"), "utf8");
  const storeAppHtml = fs.readFileSync(path.join(root, "store-app/index.html"), "utf8");
  const storeAppJs = fs.readFileSync(path.join(root, "store-app/app.js"), "utf8");

  // 管理画面の制作実行ボタンに改行で壊れるインライン引数埋め込みが残っていないこと
  assert.ok(
    !/onclick="triggerAutoPipelineForRequest\('\$\{/.test(adminJs),
    "admin.js に改行で壊れる triggerAutoPipelineForRequest インライン埋め込みが残っていてはならない"
  );
  assert.ok(adminJs.includes("openStudioForPartnerRequest(this)"), "安全な data 属性経由の openStudioForPartnerRequest を使うこと");
  assert.ok(prodJs.includes("applyIncomingRequestPrefill"), "production.js が制作依頼の自動引き継ぎに対応していること");

  // 店舗ポータルが画像を圧縮して partner-requests へ同梱送信していること
  assert.ok(partnerJs.includes("cloudImagesPayload"), "partner.js がスロット画像を圧縮して送信すること");

  // 店舗専用Webアプリがトップページで割引券表示＆店員確認redeemに対応していること
  assert.ok(storeAppHtml.includes('id="home-coupons-list"'), "store-app トップページに割引券表示枠があること");
  assert.ok(storeAppJs.includes("data-redeem-coupon") && storeAppJs.includes('action: "redeem"'), "store-app に店員確認の割引券使用処理があること");

  // 管理画面の「店舗からの制作依頼」が1,000店舗対応（未処理優先・県/市町村/店舗検索・ページ分割）を備えていること
  const adminHtml = fs.readFileSync(path.join(root, "admin/index.html"), "utf8");
  assert.ok(adminHtml.includes('id="req-filter-pref"'), "制作依頼に都道府県フィルタがあること");
  assert.ok(adminHtml.includes('id="req-filter-muni"'), "制作依頼に市町村フィルタがあること");
  assert.ok(adminHtml.includes('id="req-filter-query"'), "制作依頼に店舗・キーワード検索があること");
  assert.ok(adminHtml.includes('id="admin-partner-req-pagination"'), "制作依頼にページ分割バーがあること");
  assert.ok(adminJs.includes("toggleBlobPartnerRequestStatus"), "制作依頼の完了/未処理ステータス切替があること");

  // partner_webapp_url.js にフリーズ原因となる document.body MutationObserver が存在しないこと
  const partnerWebappJs = fs.readFileSync(path.join(root, "partner/js/partner_webapp_url.js"), "utf8");
  assert.ok(!partnerWebappJs.includes("new MutationObserver"), "partner_webapp_url.js で無限ループ誘発の MutationObserver を使ってはならない");
});

test("7. 1,000店舗対応：制作依頼の都道府県・市町村・未処理絞り込み・ページ分割・ステータス更新(PATCH)", async () => {
  // 3地域×複数件の依頼を投入
  const samples = [
    { id: "REQ_SCALE_1", address: "栃木県那須塩原市島方534-3", theme: "那須塩原のいちご", type: "self" },
    { id: "REQ_SCALE_2", address: "栃木県大田原市本町1-1", theme: "大田原ランチ", type: "spot", target_spot: "大田原食堂" },
    { id: "REQ_SCALE_3", address: "福島県白河市新白河1-1", theme: "白河ラーメン", type: "self" }
  ];
  for (const s of samples) {
    const r = await partnerRequestsHandler(
      new Request("https://goengirl.com/.netlify/functions/partner-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...s,
          token: NONNONYA_TOKEN,
          store_name: s.theme
        })
      }),
      {}
    );
    assert.equal(r.status, 200);
  }

  // 都道府県＋市町村絞り込み
  const prefRes = await (
    await partnerRequestsHandler(
      new Request("https://goengirl.com/.netlify/functions/partner-requests?prefecture=%E6%A0%83%E6%9C%A8%E7%9C%8C&municipality=%E5%A4%A7%E7%94%B0%E5%8E%9F%E5%B8%82", {
        headers: { Authorization: ADMIN_BEARER }
      }),
      {}
    )
  ).json();
  assert.equal(prefRes.requests.length, 1);
  assert.equal(prefRes.requests[0].id, "REQ_SCALE_2");

  // ページ分割（pageSize=2）
  const page1 = await (
    await partnerRequestsHandler(
      new Request("https://goengirl.com/.netlify/functions/partner-requests?page=1&pageSize=2", {
        headers: { Authorization: ADMIN_BEARER }
      }),
      {}
    )
  ).json();
  assert.equal(page1.requests.length, 2);
  assert.equal(page1.totalPages >= 2, true);

  // PATCH で REQ_SCALE_1 を「納品済み」へ更新 → status=pending からは除外、status=done に出現
  const patchRes = await partnerRequestsHandler(
    new Request("https://goengirl.com/.netlify/functions/partner-requests", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: ADMIN_BEARER },
      body: JSON.stringify({ id: "REQ_SCALE_1", status: "納品済み" })
    }),
    {}
  );
  assert.equal(patchRes.status, 200);

  const pendingOnly = await (
    await partnerRequestsHandler(
      new Request("https://goengirl.com/.netlify/functions/partner-requests?status=pending", {
        headers: { Authorization: ADMIN_BEARER }
      }),
      {}
    )
  ).json();
  assert.ok(!pendingOnly.requests.some((r) => r.id === "REQ_SCALE_1"), "納品済みは未処理フィルタから除外されること");

  const doneOnly = await (
    await partnerRequestsHandler(
      new Request("https://goengirl.com/.netlify/functions/partner-requests?status=done", {
        headers: { Authorization: ADMIN_BEARER }
      }),
      {}
    )
  ).json();
  assert.ok(doneOnly.requests.some((r) => r.id === "REQ_SCALE_1"), "納品済みフィルタで取得できること");
});

test("8. 同一企画の自動合体（文章先送り→後から画像再送で1件に統合）＆運営PATCH画像追記", async () => {
  const wishHeader = "【年間企画 2026年12月 第2本（#46）】\nタイトル: 完熟摘みのとちあいか";
  // 1回目：文章だけ先に送信
  const r1 = await partnerRequestsHandler(
    new Request("https://goengirl.com/.netlify/functions/partner-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: "REQ_MERGE_FIRST",
        token: NONNONYA_TOKEN,
        store_name: "のんのん屋",
        type: "self",
        video_wish: wishHeader
      })
    }),
    {}
  );
  assert.equal(r1.status, 200);
  const d1 = await r1.json();
  assert.equal(d1.merged, false);

  // 2回目：別IDで同じ企画に画像付きで再送信 → 別件にならず REQ_MERGE_FIRST へ自動合体されること
  const r2 = await partnerRequestsHandler(
    new Request("https://goengirl.com/.netlify/functions/partner-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: "REQ_MERGE_SECOND",
        token: NONNONYA_TOKEN,
        store_name: "のんのん屋",
        type: "self",
        video_wish: wishHeader,
        images: [{ slot: 1, fileName: "ichigo1.jpg", comment: "完熟とちあいか", dataUrl: TINY_JPEG_DATA_URL }]
      })
    }),
    {}
  );
  assert.equal(r2.status, 200);
  const d2 = await r2.json();
  assert.equal(d2.merged, true, "同一企画の再送信は既存依頼へ自動合体されること");
  assert.equal(d2.request.id, "REQ_MERGE_FIRST");
  assert.equal(d2.request.images.length, 1);
  assert.equal(d2.request.images[0].hasPhoto, true);

  // 3回目：運営側から PATCH でさらに画像を追記（空きスロット2へ自動割当）
  const r3 = await partnerRequestsHandler(
    new Request("https://goengirl.com/.netlify/functions/partner-requests", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: ADMIN_BEARER },
      body: JSON.stringify({
        id: "REQ_MERGE_FIRST",
        images: [{ fileName: "ichigo2.jpg", comment: "運営追加素材", dataUrl: TINY_JPEG_DATA_URL }]
      })
    }),
    {}
  );
  assert.equal(r3.status, 200);
  const d3 = await r3.json();
  assert.equal(d3.request.images.length, 2, "既存スロット1を保持したままスロット2へ追記されること");
  assert.equal(d3.request.images[0].slot, 1);
  assert.equal(d3.request.images[1].slot, 2);

  // 追記されたスロット2の画像バイナリが取得できること
  const img2Res = await partnerRequestsHandler(
    new Request("https://goengirl.com" + d3.request.images[1].photoUrl),
    {}
  );
  assert.equal(img2Res.status, 200);
  assert.equal(img2Res.headers.get("content-type"), "image/jpeg");
});

test("9. 紹介店（無料プラン）の差別化制限：動画3本まで・クーポン1種類まで・有料機能403（設置店は無制限）", async () => {
  const spotId = "SPOT_FREE_TIER_TEST";
  const spotToken = "tok_spot_freetest123456";

  // 1) 紹介店無料トークン発行
  const issueRes = await partnerAuthHandler(
    new Request("https://goengirl.com/.netlify/functions/partner-auth", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: ADMIN_BEARER },
      body: JSON.stringify({ shopId: spotId, token: spotToken, shopName: "テスト紹介店", address: "栃木県那須塩原市本町1-1" })
    }),
    {}
  );
  assert.equal(issueRes.status, 200);
  const issueData = await issueRes.json();
  assert.equal(issueData.tier, "free_referral");
  assert.equal(issueData.limits.maxFreeVideos, 3);
  assert.equal(issueData.limits.maxCoupons, 1);

  // 2) 他店紹介依頼（有料専用）は 403 でブロック
  const spotTypeRes = await partnerRequestsHandler(
    new Request("https://goengirl.com/.netlify/functions/partner-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "REQ_SPOT_BLOCK", token: spotToken, type: "spot", target_spot: "近隣店" })
    }),
    {}
  );
  assert.equal(spotTypeRes.status, 403);

  // 3) 自店動画依頼：1〜3本目は 200 OK、4本目は 403 ブロック
  for (let i = 1; i <= 3; i++) {
    const r = await partnerRequestsHandler(
      new Request("https://goengirl.com/.netlify/functions/partner-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: `REQ_FREE_${i}`, token: spotToken, type: "self", theme: `無料動画${i}本目`, video_wish: `内容${i}` })
      }),
      {}
    );
    assert.equal(r.status, 200, `${i}本目は受付成功すること`);
  }
  const fourthRes = await partnerRequestsHandler(
    new Request("https://goengirl.com/.netlify/functions/partner-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "REQ_FREE_4", token: spotToken, type: "self", theme: "無料動画4本目", video_wish: "超過" })
    }),
    {}
  );
  assert.equal(fourthRes.status, 403, "4本目は無料枠超過で403拒否されること");

  // 4) 割引クーポン：1種類目は 200 OK、2種類目追加は 403 ブロック
  const c1 = await couponsHandler(
    new Request("https://goengirl.com/.netlify/functions/coupons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_coupon",
        storeId: spotId,
        token: spotToken,
        storeName: "テスト紹介店",
        prefecture: "栃木県",
        municipality: "那須塩原市",
        productName: "看板メニュー割引",
        discountYen: 100,
        expiresAt: "2027-12-31"
      })
    }),
    {}
  );
  assert.equal(c1.status, 200);

  const c2 = await couponsHandler(
    new Request("https://goengirl.com/.netlify/functions/coupons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_coupon",
        storeId: spotId,
        token: spotToken,
        isNew: true,
        storeType: "panel", // クライアント偽装してもサーバー側で referral 固定＆拒否されること
        storeName: "テスト紹介店",
        prefecture: "栃木県",
        municipality: "那須塩原市",
        productName: "2種類目クーポン",
        discountYen: 200,
        expiresAt: "2027-12-31"
      })
    }),
    {}
  );
  assert.equal(c2.status, 403, "紹介店の2種類目クーポンは403拒否されること");
});
