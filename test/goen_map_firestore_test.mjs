import assert from "node:assert/strict";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { FirestoreRepository } from "../map_service/repository.mjs";
import { award } from "../map_service/domain.mjs";
import { fixture } from "../map_service/fixtures.mjs";
const port = 8187,
  host = "http://127.0.0.1:" + port,
  project = "demo-goen-map",
  java = ".tools/jre/jdk-21.0.12.1+1-jre/bin/java.exe",
  jar =
    "C:/Users/user/.cache/firebase/emulators/cloud-firestore-emulator-v1.19.8.jar";
if (!fs.existsSync(java) || !fs.existsSync(jar))
  throw Error("Local Firestore emulator/JRE not found");
const child = spawn(
  java,
  [
    "-jar",
    jar,
    "--host",
    "127.0.0.1",
    "--port",
    String(port),
    "--project_id",
    project,
    "--single_project_mode",
    "true",
    "--single_project_mode_error",
    "true",
  ],
  { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
);
let ready = false,
  output = "";
child.stdout.on("data", (d) => (output = (output + d).slice(-2000)));
child.stderr.on("data", (d) => (output = (output + d).slice(-2000)));
async function fetcher(url, options = {}) {
  if (url.startsWith("http://metadata.google.internal/"))
    return Response.json({ access_token: "owner" });
  if (
    !url.startsWith(
      "https://firestore.googleapis.com/v1/projects/goengirl-95ce6/",
    )
  )
    throw Error("Non-emulator endpoint blocked");
  const rewritten = url
    .replace("https://firestore.googleapis.com", host)
    .replaceAll("projects/goengirl-95ce6/", "projects/" + project + "/");
  return fetch(rewritten, {
    ...options,
    signal: AbortSignal.timeout(65000),
    headers: { ...options.headers, Authorization: "Bearer owner" },
    ...(options.body
      ? {
          body: options.body.replaceAll(
            "projects/goengirl-95ce6/",
            "projects/" + project + "/",
          ),
        }
      : {}),
  }).catch((e) => {
    console.error("Emulator request failed:", new URL(rewritten).pathname);
    throw e;
  });
}
try {
  for (let n = 0; n < 100; n++) {
    if (child.exitCode !== null) throw Error("Emulator exited: " + output);
    try {
      await fetch(host);
      ready = true;
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  if (!ready) throw Error("Emulator startup failed");
  const repo = new FirestoreRepository({ fetcher }),
    seed = fixture();
  for (const id of ["DEMO_0", "DEMO_2"]) {
    seed["map_store_settings/" + id].checkinEnabled = true;
    seed["map_store_settings/" + id].panelHash = "ref";
  }
  await repo.atomic(async (tx) => {
    for (const [path, data] of Object.entries(seed)) tx.set(path, data);
  });
  const at = Date.parse("2026-11-04T01:00:00Z"),
    invoke = (uid, storeId) =>
      award(repo, {
        uid,
        storeId,
        method: "panel",
        now: at,
        expectedHash: "ref",
      });
  console.log("Emulator seeded; testing single award");
  await invoke("single", "DEMO_0");
  console.log("Single award passed; testing concurrency");
  const results = await Promise.all(
    Array.from({ length: 5 }, () => invoke("u", "DEMO_0")),
  );
  assert.equal(
    results.reduce((s, r) => s + r.awardedPoints, 0),
    300,
  );
  console.log("Same-store concurrency passed");
  const cross = await Promise.all(
    ["DEMO_0", "DEMO_2"].map((id) => invoke("cross", id)),
  );
  assert.equal(
    cross.reduce((s, r) => s + r.awardedPoints, 0),
    400,
  );
  assert.equal((await repo.get("users/cross")).points, 400);
  console.log("Cross-store concurrency passed");
  const userPath =
    host +
    "/v1/projects/" +
    project +
    "/databases/(default)/documents/users/profile";
  await fetch(userPath, {
    method: "PATCH",
    headers: {
      Authorization: "Bearer owner",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      fields: {
        nickname: { stringValue: "keep-me" },
        createdAt: { timestampValue: "2020-01-01T00:00:00Z" },
        points: { integerValue: "5" },
      },
    }),
  });
  await invoke("profile", "DEMO_0");
  const raw = await (
    await fetch(userPath, { headers: { Authorization: "Bearer owner" } })
  ).json();
  assert.equal(raw.fields.nickname.stringValue, "keep-me");
  assert.equal(raw.fields.createdAt.timestampValue, "2020-01-01T00:00:00Z");
  assert.equal(Number(raw.fields.points.integerValue), 305);
  await repo.atomic(async (tx) => {
    for (let n = 0; n < 25; n++)
      tx.set(
        "map_store_settings/DEMO_0/videos/V" + String(n).padStart(2, "0"),
        {
          title: "v" + n,
          displayOrder: 24 - n,
          publishedAt: "2026-11-" + String(n + 1).padStart(2, "0"),
        },
      );
  });
  const first = await repo.list("map_store_settings/DEMO_0/videos", {
      limit: 20,
      order: "order",
    }),
    next = await repo.list("map_store_settings/DEMO_0/videos", {
      limit: 20,
      order: "order",
      after: first.at(-1).id,
    });
  assert.equal(first.length, 20);
  assert.equal(first[0].title, "v24");
  assert.equal(next.length, 5);
  assert.equal(next.at(-1).title, "v0");
  assert.equal(
    (
      await repo.list("map_store_settings/DEMO_0/videos", {
        limit: 1,
        order: "new",
      })
    )[0].title,
    "v24",
  );
  console.log(
    "PASS: isolated Firestore emulator, real REST transactions with concurrent requests, one initial award, cross-store atomicity, profile/timestamp preservation and sorted cursor pagination; no production connections",
  );
} catch (e) {
  console.log(output);
  throw e;
} finally {
  if (child.exitCode === null) {
    const stopped = new Promise((r) => child.once("exit", r));
    child.kill();
    await stopped;
  }
}
