import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { MemoryRepository, hash } from "../map_service/repository.mjs";
import {
  award,
  canonical,
  publicStore,
  jstDate,
  validateGps,
  videoInput,
} from "../map_service/domain.mjs";
import { createApi } from "../map_service/api.mjs";
import { verifyMember } from "../map_service/auth.mjs";
import { fixture } from "../map_service/fixtures.mjs";
import { providerStyle, loadStyle } from "../goen-map/provider.mjs";
const admin = {
    sub: "admin",
    email: "goengirl.ipc@gmail.com",
    email_verified: true,
    firebase: { sign_in_provider: "google.com" },
  },
  member = { sub: "member", role: "member" },
  owner = { sub: "owner", role: "store_owner", store_id: "DEMO_1" };
function setup(options = {}) {
  const repo = new MemoryRepository(fixture()),
    authenticate = async (t) => {
      if (t === "admin") return admin;
      if (t === "member") return member;
      if (t === "owner") return owner;
      throw Object.assign(Error("Login required"), { status: 401 });
    };
  const call = async (path, { method = "GET", token, body } = {}) => {
    const handler = createApi({ repo, authenticate, checkinsEnabled: true, ...options });
    const r = await handler(
      new Request("http://localhost/api/goen-map" + path, {
        method,
        headers: {
          ...(token ? { Authorization: "Bearer " + token } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
    );
    return { status: r.status, body: await r.json() };
  };
  return { repo, call };
}
const now = Date.parse("2026-11-04T01:00:00Z");
async function ready(repo, id = "DEMO_0") {
  const s = await repo.get("map_store_settings/" + id);
  repo.docs.set("map_store_settings/" + id, {
    ...s,
    checkinEnabled: true,
    panelHash: "ref",
    qrHash: hash("a".repeat(64)),
  });
}
test("JST midnight boundaries", () => {
  assert.equal(jstDate(Date.parse("2026-11-03T14:59:59Z")), "2026-11-03");
  assert.equal(jstDate(Date.parse("2026-11-03T15:00:00Z")), "2026-11-04");
});
test("concurrent first panel request: 300 only once; daily revisit and other shop 100", async () => {
  const { repo } = setup();
  await ready(repo);
  await ready(repo, "DEMO_2");
  const invoke = (storeId) =>
    award(repo, {
      uid: "u",
      storeId,
      method: "panel",
      now,
      expectedHash: "ref",
    });
  const results = await Promise.all(
    Array.from({ length: 20 }, () => invoke("DEMO_0")),
  );
  assert.equal(
    results.reduce((s, x) => s + x.awardedPoints, 0),
    300,
  );
  assert.equal((await invoke("DEMO_2")).awardedPoints, 100);
  assert.equal(
    (
      await award(repo, {
        uid: "u",
        storeId: "DEMO_0",
        method: "panel",
        now: now + 86400000,
        expectedHash: "ref",
      })
    ).awardedPoints,
    100,
  );
  assert.equal((await repo.get("users/u")).points, 500);
  assert.equal((await repo.list("users/u/stamp_book")).length, 2);
});
test("concurrent initial visits across distinct shops: one 300 and one 100", async () => {
  const { repo } = setup();
  await ready(repo);
  await ready(repo, "DEMO_2");
  const values = await Promise.all(
    ["DEMO_0", "DEMO_2"].map((storeId) =>
      award(repo, {
        uid: "u",
        storeId,
        method: "panel",
        now,
        expectedHash: "ref",
      }),
    ),
  );
  assert.deepEqual(values.map((x) => x.awardedPoints).sort(), [100, 300]);
});
test("referral QR requires login and token, 50 once, rotate disables old token", async () => {
  const { repo, call } = setup();
  await ready(repo, "DEMO_1");
  assert.equal(
    (
      await call("/checkin", {
        method: "POST",
        body: { storeId: "DEMO_1", qrToken: "a".repeat(64) },
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await call("/checkin", {
        method: "POST",
        token: "member",
        body: { storeId: "DEMO_1", qrToken: "bad" },
      })
    ).status,
    403,
  );
  const values = await Promise.all(
    Array.from({ length: 4 }, () =>
      call("/checkin", {
        method: "POST",
        token: "member",
        body: { storeId: "DEMO_1", qrToken: "a".repeat(64) },
      }),
    ),
  );
  assert.equal(
    values.reduce((s, x) => s + x.body.awardedPoints, 0),
    50,
  );
  const rotated = await call("/admin/stores/DEMO_1/qr", {
    method: "POST",
    token: "admin",
    body: {},
  });
  assert.equal(rotated.status, 200);
  assert.equal(
    (
      await call("/checkin", {
        method: "POST",
        token: "owner",
        body: { storeId: "DEMO_1", qrToken: "a".repeat(64) },
      })
    ).status,
    403,
  );
});
test("referral video cap is atomic, edit/delete/re-add; panel has no 3-video cap", async () => {
  const { call } = setup();
  const add = (sid, title = "紹介") =>
    call("/admin/stores/" + sid + "/videos", {
      method: "POST",
      token: "admin",
      body: { title, videoUrl: "https://www.youtube.com/watch?v=abcdefghijk" },
    });
  const results = await Promise.all(
    Array.from({ length: 4 }, () => add("DEMO_1")),
  );
  assert.equal(results.filter((x) => x.status === 200).length, 3);
  assert.equal(results.filter((x) => x.status === 409).length, 1);
  const first = results.find((x) => x.status === 200).body.id;
  assert.equal(
    (
      await call("/admin/stores/DEMO_1/videos/" + first, {
        method: "DELETE",
        token: "admin",
      })
    ).status,
    200,
  );
  assert.equal((await add("DEMO_1")).status, 200);
  for (let n = 0; n < 25; n++)
    assert.equal((await add("DEMO_0", "紹介" + n)).status, 200);
  const one = await call("/stores/DEMO_0/videos"),
    two = await call("/stores/DEMO_0/videos?after=" + one.body.next);
  assert.equal(one.body.videos.length, 20);
  assert.equal(two.body.videos.length, 5);
  assert.equal(one.body.limitPolicy, null);
});
test("unauthorized store edit and secret/private fields do not leak", async () => {
  const { repo, call } = setup();
  repo.docs.set("stores/DEMO_0", {
    name: "safe",
    email: "private@example.com",
    contact_name: "PRIVATE",
    assets: ["SECRET"],
  });
  const x = await call("/stores/DEMO_0");
  assert.equal(x.status, 200);
  assert.ok(!JSON.stringify(x.body).includes("PRIVATE"));
  assert.ok(!JSON.stringify(x.body).includes("private@example"));
  assert.equal(
    (
      await call("/admin/stores/DEMO_0/videos", {
        method: "POST",
        token: "owner",
        body: { title: "x", videoUrl: "https://youtu.be/abcdefghijk" },
      })
    ).status,
    403,
  );
  assert.equal((await call("/admin/sources", { token: "member" })).status, 403);
  assert.equal((await call("/history")).status, 401);
});
test("deleted canonical records and tombstones prevent publication and award", async () => {
  const { repo } = setup();
  await ready(repo);
  const setting = await repo.get("map_store_settings/DEMO_0");
  repo.docs.set("map_store_settings/DEMO_0", {
    ...setting,
    sourceCollection: "shared_network_spots",
  });
  repo.docs.set("shared_network_spots/DEMO_0", { name: "deleted" });
  repo.docs.set("shared_network_spots/master", { deleted_ids: ["DEMO_0"] });
  assert.equal(await canonical(repo, "DEMO_0"), null);
  await assert.rejects(
    award(repo, {
      uid: "u",
      storeId: "DEMO_0",
      method: "panel",
      now,
      expectedHash: "ref",
    }),
  );
  assert.equal(await repo.get("users/u"), null);
});
test("GPS stale/inaccurate/outside rejected; both verification modes fail closed", async () => {
  const { repo } = setup();
  const gps = {
      latitude: 36.96,
      longitude: 139.98,
      accuracy: 10,
      timestamp: now,
    },
    s = { latitude: 36.96, longitude: 139.98 };
  validateGps(gps, s, now);
  for (const bad of [
    { accuracy: 200 },
    { timestamp: now - 70000 },
    { latitude: 36 },
    { accuracy: -1 },
  ])
    assert.throws(() => validateGps({ ...gps, ...bad }, s, now));
  await ready(repo);
  const auth = async () => member,
    api = createApi({
      repo,
      authenticate: auth,
      checkinsEnabled: true,
      panelVerifier: async () => ({ verified: false }),
    });
  const r = await api(
    new Request("http://local/api/goen-map/checkin", {
      method: "POST",
      body: JSON.stringify({ storeId: "DEMO_0", gps, image: "anything" }),
    }),
  );
  assert.ok(r.status >= 400);
  assert.equal(await repo.get("users/member"), null);
});
test("safe media URLs reject script/html, credentials and attacker domains", () => {
  for (const url of [
    "javascript:alert(1)",
    "https://evil.com/video.mp4",
    "https://www.youtube.com.evil.com/embed/abcdefghijk",
    "https://user:pass@www.youtube.com/watch?v=abcdefghijk",
  ])
    assert.throws(() => videoInput({ title: "bad", videoUrl: url }));
  assert.equal(
    videoInput({ title: "ok", videoUrl: "https://youtu.be/abcdefghijk" })
      .provider,
    "youtube",
  );
  assert.equal(publicStore(null), null);
});
test("OpenFreeMap/MapTiler provider switch and theme preserve IDs/coordinates/attribution", async () => {
  const s = { provider: "openfreemap", style: "theme" };
  assert.equal(
    providerStyle(s),
    "https://tiles.openfreemap.org/styles/liberty",
  );
  assert.throws(() => providerStyle({ provider: "maptiler" }));
  assert.match(
    providerStyle({ provider: "maptiler", maptilerKey: "test-key" }),
    /api.maptiler.com/,
  );
  const original = {
    version: 8,
    sources: { osm: { attribution: "OpenStreetMap" } },
    layers: [
      { id: "water", type: "fill", "source-layer": "water", paint: {} },
      { id: "label", type: "symbol", layout: { "text-field": "{name}" } },
    ],
  };
  const style = await loadStyle(
    s,
    async (url) =>
      new Response(
        JSON.stringify(url === "theme" ? { water: "#abcdef" } : original),
      ),
  );
  assert.equal(style.layers[0].paint["fill-color"], "#abcdef");
  assert.equal(style.sources.osm.attribution, "OpenStreetMap");
  assert.equal(style.layers[1].layout["text-field"][0], "coalesce");
});
test("valid Firebase signature required; forged role, expiry and wrong audience fail", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
    }),
    keys = [{ ...publicKey.export({ format: "jwk" }), kid: "test" }],
    time = Date.now(),
    claims = {
      sub: "u",
      aud: "goengirl-95ce6",
      iss: "https://securetoken.google.com/goengirl-95ce6",
      iat: Math.floor(time / 1000) - 1,
      auth_time: Math.floor(time / 1000) - 2,
      exp: Math.floor(time / 1000) + 600,
    };
  const token = (c) => {
    const data =
      Buffer.from(JSON.stringify({ alg: "RS256", kid: "test" })).toString(
        "base64url",
      ) +
      "." +
      Buffer.from(JSON.stringify(c)).toString("base64url");
    return (
      data +
      "." +
      sign("RSA-SHA256", Buffer.from(data), privateKey).toString("base64url")
    );
  };
  assert.equal(
    (await verifyMember(token(claims), { keys, now: time })).sub,
    "u",
  );
  await assert.rejects(
    verifyMember(token({ ...claims, exp: 0 }), { keys, now: time }),
  );
  await assert.rejects(
    verifyMember(token({ ...claims, aud: "bad" }), { keys, now: time }),
  );
  const parts = token(claims).split(".");
  parts[1] = Buffer.from(
    JSON.stringify({ ...claims, role: "super_admin" }),
  ).toString("base64url");
  await assert.rejects(verifyMember(parts.join("."), { keys, now: time }));
});
test("check-in disabled by default; history isolated by verified UID", async () => {
  const { repo } = setup();
  const api = createApi({ repo, authenticate: async () => member });
  const r = await api(
    new Request("http://local/api/goen-map/checkin", {
      method: "POST",
      body: "{}",
    }),
  );
  assert.equal(r.status, 503);
  repo.docs.set("users/other/point_transactions/private", { amount: 999 });
  const history = await api(new Request("http://local/api/goen-map/history"));
  assert.deepEqual((await history.json()).history, []);
});

test("1000-store public projection includes both types with no private fields", async () => {
  const { repo, call } = setup();
  for (let n = 0; n < 1000; n++) {
    const id = "S" + String(n).padStart(4, "0");
    repo.docs.set("stores/" + id, {
      name: "検証店舗" + n,
      address: "栃木県",
      category: "検証",
      contact_email: "PRIVATE",
    });
    repo.docs.set("map_store_settings/" + id, {
      sourceCollection: "stores",
      storeType: n % 2 ? "referral" : "panel",
      status: "published",
      latitude: 36.9 + n * 0.00001,
      longitude: 139.9 + n * 0.00001,
      region: "栃木県",
    });
  }
  const start = performance.now(),
    r = await call("/stores");
  assert.equal(r.status, 200);
  assert.equal(r.body.stores.length, 1003);
  assert.ok(r.body.stores.some((x) => x.storeType === "referral"));
  assert.ok(!JSON.stringify(r.body).includes("PRIVATE"));
  console.log(
    "1003-store projection (local memory): " +
      Math.round(performance.now() - start) +
      "ms",
  );
});

test("Firestore adapter retries conflicts and masks member point updates", async () => {
  const { FirestoreRepository } = await import("../map_service/repository.mjs");
  let commits = 0,
    lastWrite;
  const repo = new FirestoreRepository({
    fetcher: async (url, options = {}) => {
      if (url.includes("metadata.google"))
        return Response.json({ access_token: "local-fixture-only" });
      if (url.endsWith(":beginTransaction"))
        return Response.json({ transaction: "tx" });
      if (url.endsWith(":batchGet"))
        return Response.json([
          {
            found: {
              fields: {
                points: { integerValue: "7" },
                createdAt: { timestampValue: "2020-01-01T00:00:00Z" },
              },
            },
          },
        ]);
      if (url.endsWith(":rollback")) return Response.json({});
      if (url.endsWith(":commit")) {
        commits++;
        lastWrite = JSON.parse(options.body).writes[0];
        return commits === 1
          ? Response.json({ error: "ABORTED" }, { status: 409 })
          : Response.json({});
      }
      throw Error("Unexpected test URL");
    },
  });
  await repo.atomic(async (tx) => {
    const user = await tx.get("users/u");
    tx.patch("users/u", { points: user.points + 3 });
  });
  assert.equal(commits, 2);
  assert.deepEqual(lastWrite.updateMask.fieldPaths, ["points"]);
  assert.deepEqual(Object.keys(lastWrite.update.fields), ["points"]);
});
test("server-side video order applies before pagination", async () => {
  const { repo, call } = setup();
  for (let n = 0; n < 25; n++)
    repo.docs.set(
      "map_store_settings/DEMO_0/videos/V" + String(n).padStart(2, "0"),
      {
        title: "v" + n,
        videoUrl: "https://youtu.be/abcdefghijk",
        publishedAt: "2026-11-" + String(n + 1).padStart(2, "0"),
        status: "published",
        displayOrder: 24 - n,
      },
    );
  const first = await call("/stores/DEMO_0/videos?sort=order"),
    second = await call(
      "/stores/DEMO_0/videos?sort=order&after=" + first.body.next,
    ),
    newest = await call("/stores/DEMO_0/videos?sort=new");
  assert.equal(first.body.videos[0].title, "v24");
  assert.equal(second.body.videos.length, 5);
  assert.equal(second.body.videos.at(-1).title, "v0");
  assert.equal(newest.body.videos[0].title, "v24");
});
test("Netlify proxy disabled without endpoint; OGP escapes store-controlled HTML", async () => {
  const { default: edge } = await import(
    "../netlify/edge-functions/goen-map.mjs"
  );
  const savedNetlify = globalThis.Netlify,
    savedFetch = globalThis.fetch;
  try {
    globalThis.Netlify = { env: { get: () => "" } };
    assert.equal(
      (await edge(new Request("https://goengirl.com/api/goen-map/stores"), {}))
        .status,
      503,
    );
    globalThis.Netlify = { env: { get: () => "https://example.run.app/" } };
    globalThis.fetch = async () =>
      Response.json({
        name: "<script>evil</script>",
        description: '" onclick="bad',
        mainImageUrl: "",
      });
    const r = await edge(
      new Request("https://goengirl.com/goen-map/store.html?id=DEMO_0"),
      {
        next: async () =>
          new Response(
            '<title>x</title><meta property="og:title" content="x"><meta property="og:description" content="x"><meta property="og:image" content="x">',
          ),
      },
    );
    const html = await r.text();
    assert.ok(html.includes("&lt;script&gt;"));
    assert.ok(!html.includes("<script>evil"));
    assert.ok(html.includes("&quot; onclick=&quot;bad"));
  } finally {
    globalThis.Netlify = savedNetlify;
    globalThis.fetch = savedFetch;
  }
});

test("legacy master-only referral sources remain available and tombstones win", async () => {
  const { repo, call } = setup();
  repo.docs.set("shared_network_spots/master", {
    spots: [
      { spot_id: "LEGACY", name: "legacy" },
      { spot_id: "DELETED", name: "gone" },
    ],
    deleted_ids: ["DELETED"],
  });
  const r = await call("/admin/sources?type=referral", { token: "admin" });
  assert.equal(r.status, 200);
  assert.deepEqual(
    r.body.sources.map((x) => x.storeId),
    ["LEGACY"],
  );
});

test("admin can grant and revoke one-store editor access without elevating membership", async () => {
  const { call } = setup();
  const video = { title: "test", videoUrl: "https://youtu.be/abcdefghijk" };
  assert.equal(
    (
      await call("/admin/stores/DEMO_1/owners", {
        method: "POST",
        token: "member",
        body: { uid: "member", enabled: true },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await call("/admin/stores/DEMO_1/owners", {
        method: "POST",
        token: "admin",
        body: { uid: "member", enabled: true },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await call("/admin/stores/DEMO_1/videos", {
        method: "POST",
        token: "member",
        body: video,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await call("/admin/stores/DEMO_0/videos", {
        method: "POST",
        token: "member",
        body: video,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await call("/admin/stores/DEMO_1/owners", {
        method: "POST",
        token: "admin",
        body: { uid: "member", enabled: false },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await call("/admin/stores/DEMO_1/videos", {
        method: "POST",
        token: "member",
        body: video,
      })
    ).status,
    403,
  );
});

test("revocation also overrides an old signed store_owner claim", async () => {
  const { call } = setup();
  const body = { title: "x", videoUrl: "https://youtu.be/abcdefghijk" };
  assert.equal(
    (
      await call("/admin/stores/DEMO_1/owners", {
        method: "POST",
        token: "admin",
        body: { uid: "owner", enabled: false },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await call("/admin/stores/DEMO_1/videos", {
        method: "POST",
        token: "owner",
        body,
      })
    ).status,
    403,
  );
});

test("panel image uploads require admin rights and distinct logo regions", async () => {
  let writes = 0;
  const {repo, call} = setup({
    panelWriter: async (id, bytes) => {
      writes++;
      return {object: "panels/" + id + "/reference.png", digest: hash(bytes)};
    },
  });
  const image = "data:image/png;base64," + Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(32),
  ]).toString("base64");
  const regions = [[.1,.1,.2,.2], [.5,.5,.2,.2]];
  const path = "/admin/stores/DEMO_0/panel-image";
  const upload = (token, logoRegions) => call(path, {
    method: "POST", token, body: {image, logoRegions},
  });
  assert.equal((await upload("member", regions)).status, 403);
  assert.equal((await upload("admin", [regions[0], regions[0]])).status, 400);
  assert.equal(writes, 0);
  assert.equal((await upload("admin", regions)).status, 200);
  const saved = await repo.get("map_store_settings/DEMO_0");
  assert.deepEqual(saved.logoRegions, regions);
  assert.equal(saved.panelHash.length, 64);
  assert.equal(writes, 1);
});

test("referral ledger QR email is admin-only, atomic and usable without a map pin", async () => {
  let url;
  const { repo, call } = setup({
    referralMailCollection: "goen_referral_mail",
    encodeReferralQr: async value => {
      url = value;
      return Buffer.from("test image");
    },
  });
  const storeId = "SPOT_NEW";
  const email = "shop@example.com";
  repo.docs.set("shared_network_spots/" + storeId, {
    name: "Example Store", contact_email: email,
    network_status: "ACTIVE", url_usage_consent: true,
  });
  const path = "/admin/stores/" + storeId + "/qr-mail";
  const send = (token, confirmedEmail = email) => call(path, {
    method: "POST", token, body: { confirmedEmail },
  });
  assert.equal((await send("member")).status, 403);
  assert.equal((await send("admin", "other@example.com")).status, 409);
  const requests = await Promise.all([send("admin"), send("admin")]);
  assert.deepEqual(requests.map(result => result.status), [200, 200]);
  const [mail] = await repo.list("goen_referral_mail", { limit: 10 });
  assert.deepEqual(mail.to, [email]);
  assert.equal(mail.message.attachments[0].filename, "goengirl-checkin-qr.png");
  assert.equal((await repo.list("goen_referral_mail", { limit: 10 })).length, 1);
  assert.equal((await call("/stores/" + storeId)).status, 200);
  assert.equal((await call("/stores")).body.stores.some(store => store.storeId === storeId), false);
  const qrToken = new URL(url).hash.slice(4);
  const checkin = () => call("/checkin", { method: "POST", token: "member", body: { storeId, qrToken } });
  assert.equal((await checkin()).body.awardedPoints, 50);
  assert.equal((await checkin()).body.awardedPoints, 0);
});

test("direct panel check-in requires both nearby GPS and a matched panel", async () => {
  const { repo, call } = setup({
    now: () => now,
    panelVerifier: async image => ({ verified: image === "matched" }),
  });
  await ready(repo);
  const path = "map_store_settings/DEMO_0";
  const setting = await repo.get(path);
  repo.docs.set(path, { ...setting, panelObject: "test-panel" });
  const gps = { latitude: setting.latitude, longitude: setting.longitude, accuracy: 10, timestamp: now };
  const checkin = (image, position = gps) => call("/checkin", {
    method: "POST", token: "member", body: { gps: position, image },
  });
  assert.equal((await checkin("matched", { ...gps, latitude: 0 })).status, 422);
  assert.equal((await checkin("wrong")).status, 422);
  assert.equal((await checkin("matched")).body.awardedPoints, 300);
  assert.equal((await checkin("matched")).body.awardedPoints, 0);
});

test("map profile uses the designated entrance image and only authorized panel edits", async () => {
  const { repo, call } = setup();
  const photo = id => "https://goengirl.com/api/spot-media?path=" +
    encodeURIComponent("spots/" + id + "/assets/" + "a".repeat(64) + ".jpeg") + "&token=test";
  const submit = (token, entrance) => call("/admin/stores/DEMO_0/panel-profile", {
    method: "POST", token,
    body: { entrance, description: "Welcome", website: "https://example.com", sns: ["https://example.com/social"] },
  });
  assert.equal((await submit("member", photo("DEMO_0"))).status, 403);
  assert.equal((await submit("admin", photo("DEMO_1"))).status, 400);
  assert.equal((await submit("admin", photo("DEMO_0"))).status, 200);
  const panel = (await call("/stores/DEMO_0")).body;
  assert.equal(panel.mainImageUrl, photo("DEMO_0"));
  assert.equal(panel.description, "Welcome");
  assert.equal(panel.websiteUrl, "https://example.com/");
  const id = "SPOT_PROFILE";
  repo.docs.set("shared_network_spots/" + id, {
    name: "Referral", network_status: "ACTIVE", url_usage_consent: true,
    map_entrance_photo: { url: photo(id) }, map_public_description: "Public intro",
    instagram_url: "https://instagram.com/example", assets: [{ url: photo("OTHER") }],
  });
  repo.docs.set("map_store_settings/" + id, {
    sourceCollection: "shared_network_spots", storeType: "referral", status: "published",
    referralQrIssued: true,
  });
  const referral = (await call("/stores/" + id)).body;
  assert.equal(referral.mainImageUrl, photo(id));
  assert.equal(referral.description, "Public intro");
  assert.deepEqual(referral.socialLinks, ["https://instagram.com/example"]);
});

test("referral ledger publishes a map pin and hides it independently of the issued QR", async () => {
  const { repo, call } = setup();
  const id = "SPOT_LOCATION";
  repo.docs.set("shared_network_spots/" + id, {
    name: "Example", address: "栃木県那須塩原市", network_status: "ACTIVE", url_usage_consent: true,
  });
  const endpoint = "/admin/stores/" + id + "/referral-location";
  const save = (published, token = "admin", latitude = 36.96) => call(endpoint, {
    method: "POST", token, body: { latitude, longitude: 139.98, published },
  });
  const onMap = async () => (await call("/stores")).body.stores.some(store => store.storeId === id);
  assert.equal((await save(true, "member")).status, 403);
  assert.equal((await save(true, "admin", 91)).status, 422);
  assert.equal((await save(true)).status, 200);
  assert.equal(await onMap(), true);
  const path = "map_store_settings/" + id;
  const old = await repo.get(path);
  const qrHash = hash("a".repeat(64));
  repo.docs.set(path, { ...old, checkinEnabled: true, qrHash, referralQrIssued: true });
  assert.equal((await save(false)).status, 200);
  assert.equal(await onMap(), false);
  assert.equal((await repo.get(path)).qrHash, qrHash);
  assert.equal((await call("/stores/" + id)).status, 200);
});

test("company ledger supplies panel stores by their existing C-prefixed ID", async () => {
  const { FirestoreRepository } = await import("../map_service/repository.mjs");
  const repo = new FirestoreRepository({ fetcher: async url => {
    assert.equal(url, "https://goengirl.com/data/companies.json");
    return Response.json([{ id: "C001", name: "Hotel", industry: "ホテル", email: "private@example.test" }]);
  }});
  repo.getDocument = async () => null;
  const store = await repo.get("stores/C001");
  assert.equal(store.name, "Hotel");
  assert.equal(store.category, "ホテル");
  assert.equal(store.email, undefined);
  assert.equal(await repo.get("stores/C999"), null);
  assert.equal(await repo.get("users/C001"), null);
});

test("admin can register a complete panel before the company ledger is published", async () => {
  const { repo, call } = setup({
    panelWriter: async (id, bytes) => ({ object: "panels/" + id + "/reference.png", digest: hash(bytes) }),
  });
  const image = "data:image/png;base64," + Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(32),
  ]).toString("base64");
  const registration = { name: "New Store", address: "栃木県", category: "ホテル" };
  const save = (token, company) => call("/admin/stores/C999/panel-image", {
    method: "POST", token, body: { image, registration: company },
  });
  assert.equal((await save("member", registration)).status, 403);
  assert.equal((await save("admin", registration)).status, 200);
  assert.equal((await repo.get("stores/C999")).name, registration.name);
  const settings = await repo.get("map_store_settings/C999");
  assert.equal(settings.status, "draft");
  assert.deepEqual(settings.logoRegions, []);
  assert.equal((await save("admin", { ...registration, name: "Different Store" })).status, 409);
  const renamed = { ...registration, name: "Updated Store" };
  repo.docs.set("admin_company_ledger/C999", { company: { id: "C999", ...renamed } });
  assert.equal((await save("admin", renamed)).status, 200);
  assert.equal((await save("admin", registration)).status, 409);
  repo.docs.set("admin_company_ledger/C999", { deleted: true });
  assert.equal((await save("admin", renamed)).status, 409);
});

test("company ledger shares saved registrations only with admins and keeps deletion markers", async () => {
  const { call } = setup();
  const path = "/admin/company-ledger";
  const record = { company: { id: "C999", name: "Phone registration" }, panels: [], payments: [] };
  const save = (token, body = record) => call(path + "/C999", { method: "PUT", token, body });
  assert.equal((await save("member")).status, 403);
  assert.equal((await save("admin")).status, 200);
  assert.equal((await call(path, { token: "member" })).status, 403);
  assert.deepEqual((await call(path, { token: "admin" })).body.rows[0].company, record.company);
  assert.equal((await save("admin", { ...record, company: { ...record.company, name: "Conflicting store" } })).status, 409);
  assert.equal((await call(path + "/C999", { method: "DELETE", token: "admin" })).status, 200);
  assert.equal((await call(path, { token: "admin" })).body.rows[0].deleted, true);
  assert.equal((await save("admin")).status, 409);
});

test("eligible referral registration gets a map pin and public detail automatically", async () => {
  const { repo, call } = setup({
    resolveReferralAddress: async address => address === "栃木県那須塩原市方京1-1-10"
      ? { latitude: 36.93, longitude: 140.01 } : null,
  });
  const entry = {
    name: "Referral Store", address: "栃木県那須塩原市方京1-1-10",
    network_status: "ACTIVE", url_usage_consent: true,
  };
  const source = "shared_network_spots/";
  repo.docs.set(source + "AUTO_REF", entry);
  repo.docs.set(source + "NO_CONSENT", { ...entry, url_usage_consent: false });
  repo.docs.set(source + "HIDDEN", entry);
  repo.docs.set(source + "DELETED", entry);
  repo.docs.set(source + "UNKNOWN", { ...entry, address: "不明" });
  repo.docs.set(source + "master", { deleted_ids: ["DELETED"] });
  repo.docs.set("map_store_settings/HIDDEN", {
    sourceCollection: "shared_network_spots", storeType: "referral",
    status: "draft", mapMarkerHidden: true,
  });

  const map = await call("/stores?type=referral");
  assert.equal(map.status, 200);
  assert.ok(map.body.stores.some(store => store.storeId === "AUTO_REF" && store.latitude === 36.93));
  assert.equal((await call("/stores/AUTO_REF")).body.name, entry.name);
  for (const id of ["NO_CONSENT", "HIDDEN", "DELETED", "UNKNOWN"]) {
    assert.ok(!map.body.stores.some(store => store.storeId === id));
    assert.equal((await call("/stores/" + id)).status, 404);
  }
});

test("new panel stores auto-publish, PARTNER_ duplicate referrals are skipped, and region is inferred", async () => {
  const { repo, call } = setup({
    resolveReferralAddress: async address => {
      if (address === "佐野市若松町179") return { latitude: 36.315, longitude: 139.579, region: "栃木県" };
      if (address === "栃木県那須塩原市島方534-3") return { latitude: 36.93, longitude: 140.02, region: "栃木県" };
      return null;
    },
  });
  repo.docs.set("stores/C900", { name: "New Panel Store", address: "栃木県那須塩原市島方534-3", category: "物産店" });
  repo.docs.set("shared_network_spots/AUTO_SANO", {
    name: "Sano Ramen", address: "佐野市若松町179",
    network_status: "ACTIVE", url_usage_consent: true,
  });
  repo.docs.set("shared_network_spots/PARTNER_C900_12345", {
    name: "New Panel Store", address: "栃木県那須塩原市島方534-3",
    network_status: "ACTIVE", url_usage_consent: true,
  });

  const all = await call("/stores");
  assert.equal(all.status, 200);
  const panel = all.body.stores.find(s => s.storeId === "C900");
  assert.ok(panel && panel.storeType === "panel" && panel.region === "栃木県");
  const ref = all.body.stores.find(s => s.storeId === "AUTO_SANO");
  assert.ok(ref && ref.storeType === "referral" && ref.region === "栃木県");
  assert.ok(!all.body.stores.some(s => s.storeId === "PARTNER_C900_12345"));
});
