#!/usr/bin/env node
/**
 * 縁musubi Phase 2-4A：CLI承認パイプライン (scripts/puzzle_cli.mjs)
 * - コマンド：generate / validate / inspect / revise / list / approve / publish / reject / suspend / archive / revalidate / check-stale / history
 * - 自動審査合格のみでの自動公開は不可（必ず approve → publish の人間操作を要求）
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { REGISTERED_PANEL_STORES, REGISTERED_REFERRAL_STORES } from "../member_service/game.mjs";
import { mapMunicipalityToRegionId } from "../member_service/adventure.mjs";
import { getStore } from "@netlify/blobs";
import { BlobRepository } from "../member_service/store.mjs";
import {
  approvePuzzle,
  archivePuzzle,
  detectStalePuzzles,
  generatePuzzleDraft,
  loadPuzzleStore,
  publishPuzzle,
  rejectPuzzle,
  savePublishedSnapshotFile,
  savePuzzleStore,
  suspendPuzzle,
  syncPublishedToBlobs,
  validatePuzzle,
} from "./puzzle_pipeline/core.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_STORE_FILE = path.resolve(__dirname, "../data/puzzles/store.json");
const DEFAULT_PUBLISHED_FILE = path.resolve(__dirname, "../data/puzzles/published.json");

function getRegisteredStoresCatalog() {
  return [
    ...REGISTERED_PANEL_STORES.map((s) => ({
      storeId: s.storeId,
      storeType: "panel",
      regionId: mapMunicipalityToRegionId(s.municipality),
      storeName: s.storeName,
      prefecture: s.prefecture || "栃木県",
      municipality: s.municipality,
      characterName: s.characterName,
      isMobileStore: Boolean(s.isMobileStore),
      officialDescription: `${s.storeName}（${s.municipality}）のパネル設置店です。担当キャラクターは${s.characterName}です。`,
    })),
    ...REGISTERED_REFERRAL_STORES.map((s) => ({
      storeId: s.storeId,
      storeType: "referral",
      regionId: mapMunicipalityToRegionId(s.municipality),
      storeName: s.storeName,
      prefecture: "栃木県",
      municipality: s.municipality,
      category: s.category,
      officialDescription: `${s.storeName}（${s.municipality}・${s.category}）の紹介店です。`,
    })),
  ];
}

function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    const k = rest[i];
    if (k.startsWith("--")) {
      const key = k.slice(2);
      const next = rest[i + 1];
      if (!next || next.startsWith("--")) {
        opts[key] = true;
      } else {
        opts[key] = next;
        i++;
      }
    }
  }
  return { cmd, opts };
}

async function main() {
  const { cmd, opts } = parseArgs(process.argv.slice(2));
  const storeFile = opts.file ? path.resolve(String(opts.file)) : DEFAULT_STORE_FILE;
  const publishedFile = opts["published-file"]
    ? path.resolve(String(opts["published-file"]))
    : opts.file
    ? path.resolve(path.dirname(storeFile), "published.json")
    : DEFAULT_PUBLISHED_FILE;
  const catalog = getRegisteredStoresCatalog();
  const findStore = (sid) => catalog.find((s) => s.storeId === sid);
  const db = loadPuzzleStore(storeFile);

  if (!cmd || cmd === "help") {
    console.log(
      "使用法: node scripts/puzzle_cli.mjs <generate|validate|inspect|revise|list|approve|publish|reject|suspend|archive|revalidate|check-stale|sync-blobs|history> [options]"
    );
    return;
  }

  if (cmd === "generate") {
    const st = findStore(opts.store);
    if (!st) throw new Error(`登録店舗が見つかりません: ${opts.store}`);
    const res = await generatePuzzleDraft(st, {
      puzzleCategory: opts.category || "store_knowledge",
      difficulty: opts.difficulty || "easy",
      existingPuzzles: db.puzzles,
    });
    if (!res.deduplicated) {
      db.puzzles.push(res.puzzle);
      savePuzzleStore(storeFile, db);
    }
    console.log(JSON.stringify({ deduplicated: res.deduplicated, puzzleId: res.puzzle.puzzleId, status: res.puzzle.status }, null, 2));
    return;
  }

  if (cmd === "validate" || cmd === "revalidate") {
    const targets = opts["all-generated"]
      ? db.puzzles.filter((p) => p.status === "generated")
      : db.puzzles.filter((p) => p.puzzleId === opts.puzzle);
    if (!targets.length) throw new Error("審査対象の謎が見つかりません。");
    const results = [];
    for (const target of targets) {
      const st = findStore(target.primaryStoreId);
      if (!st) throw new Error(`店舗が見つかりません: ${target.primaryStoreId}`);
      const updated = await validatePuzzle(target, st);
      const idx = db.puzzles.findIndex((p) => p.puzzleId === target.puzzleId);
      db.puzzles[idx] = updated;
      results.push({ puzzleId: updated.puzzleId, status: updated.status, score: updated.reviewResult?.totalScore });
    }
    savePuzzleStore(storeFile, db);
    console.log(JSON.stringify(results, null, 2));
    return;
  }

  if (cmd === "list") {
    let list = db.puzzles;
    if (opts.status) list = list.filter((p) => p.status === opts.status);
    if (opts.region) list = list.filter((p) => p.regionId === opts.region);
    console.log(
      JSON.stringify(
        list.map((p) => ({
          puzzleId: p.puzzleId,
          version: p.version,
          storeId: p.primaryStoreId,
          storeType: p.storeType,
          regionId: p.regionId,
          status: p.status,
          score: p.reviewResult?.totalScore ?? null,
          title: p.title,
        })),
        null,
        2
      )
    );
    return;
  }

  if (cmd === "inspect") {
    const p = db.puzzles.find((x) => x.puzzleId === opts.puzzle);
    if (!p) throw new Error(`謎が見つかりません: ${opts.puzzle}`);
    console.log(JSON.stringify(p, null, 2));
    return;
  }

  if (cmd === "history") {
    const p = db.puzzles.find((x) => x.puzzleId === opts.puzzle);
    if (!p) throw new Error(`謎が見つかりません: ${opts.puzzle}`);
    console.log(JSON.stringify({ puzzleId: p.puzzleId, version: p.version, status: p.status, auditHistory: p.auditHistory }, null, 2));
    return;
  }

  if (cmd === "revise") {
    const orig = db.puzzles.find((x) => x.puzzleId === opts.puzzle);
    if (!orig) throw new Error(`謎が見つかりません: ${opts.puzzle}`);
    const st = findStore(orig.primaryStoreId);
    const res = await generatePuzzleDraft(st, {
      puzzleCategory: orig.puzzleCategory,
      difficulty: orig.difficulty,
      version: (orig.version || 1) + 1,
      previousVersionId: orig.puzzleId,
      puzzleLineageId: orig.puzzleLineageId || orig.puzzleId,
      revisionNote: String(opts.note || "再生成"),
    });
    db.puzzles.push(res.puzzle);
    savePuzzleStore(storeFile, db);
    console.log(
      JSON.stringify(
        {
          previousVersionId: orig.puzzleId,
          newPuzzleId: res.puzzle.puzzleId,
          puzzleLineageId: res.puzzle.puzzleLineageId,
          rewardKey: res.puzzle.rewardKey,
          version: res.puzzle.version,
        },
        null,
        2
      )
    );
    return;
  }

  if (cmd === "approve") {
    const idx = db.puzzles.findIndex((x) => x.puzzleId === opts.puzzle);
    if (idx < 0) throw new Error(`謎が見つかりません: ${opts.puzzle}`);
    db.puzzles[idx] = approvePuzzle(db.puzzles[idx], { operatorId: opts.by, note: opts.note || "" });
    savePuzzleStore(storeFile, db);
    console.log(JSON.stringify({ puzzleId: db.puzzles[idx].puzzleId, status: db.puzzles[idx].status, approval: db.puzzles[idx].approval }, null, 2));
    return;
  }

  if (cmd === "publish") {
    const idx = db.puzzles.findIndex((x) => x.puzzleId === opts.puzzle);
    if (idx < 0) throw new Error(`謎が見つかりません: ${opts.puzzle}`);
    db.puzzles[idx] = publishPuzzle(db.puzzles[idx], { operatorId: opts.by });
    savePuzzleStore(storeFile, db);
    const snap = savePublishedSnapshotFile(publishedFile, db.puzzles);
    console.log(JSON.stringify({ puzzleId: db.puzzles[idx].puzzleId, status: db.puzzles[idx].status, totalPublished: snap.totalPublished }, null, 2));
    return;
  }

  if (cmd === "reject") {
    const idx = db.puzzles.findIndex((x) => x.puzzleId === opts.puzzle);
    if (idx < 0) throw new Error(`謎が見つかりません: ${opts.puzzle}`);
    db.puzzles[idx] = rejectPuzzle(db.puzzles[idx], { operatorId: opts.by, reason: opts.reason || "" });
    savePuzzleStore(storeFile, db);
    console.log(JSON.stringify({ puzzleId: db.puzzles[idx].puzzleId, status: db.puzzles[idx].status }, null, 2));
    return;
  }

  if (cmd === "suspend") {
    const idx = db.puzzles.findIndex((x) => x.puzzleId === opts.puzzle);
    if (idx < 0) throw new Error(`謎が見つかりません: ${opts.puzzle}`);
    db.puzzles[idx] = suspendPuzzle(db.puzzles[idx], { operatorId: opts.by, reason: opts.reason || "" });
    savePuzzleStore(storeFile, db);
    const snap = savePublishedSnapshotFile(publishedFile, db.puzzles);
    console.log(JSON.stringify({ puzzleId: db.puzzles[idx].puzzleId, status: db.puzzles[idx].status, totalPublished: snap.totalPublished }, null, 2));
    return;
  }

  if (cmd === "archive") {
    const idx = db.puzzles.findIndex((x) => x.puzzleId === opts.puzzle);
    if (idx < 0) throw new Error(`謎が見つかりません: ${opts.puzzle}`);
    db.puzzles[idx] = archivePuzzle(db.puzzles[idx], { operatorId: opts.by, reason: opts.reason || "" });
    savePuzzleStore(storeFile, db);
    const snap = savePublishedSnapshotFile(publishedFile, db.puzzles);
    console.log(JSON.stringify({ puzzleId: db.puzzles[idx].puzzleId, status: db.puzzles[idx].status, totalPublished: snap.totalPublished }, null, 2));
    return;
  }

  if (cmd === "sync-blobs") {
    const targetEnv = String(opts.env || "").trim().toLowerCase();
    if (targetEnv !== "test") {
      throw new Error("sync-blobs はテスト環境限定（--env test 必須）です。本番環境への同期は禁止されています。");
    }
    const siteID = process.env.NETLIFY_TEST_SITE_ID || "";
    const token = process.env.NETLIFY_AUTH_TOKEN || "";
    if (!siteID || !token) {
      throw new Error("テスト環境Blobs同期には NETLIFY_TEST_SITE_ID と NETLIFY_AUTH_TOKEN の環境変数が必要です。");
    }
    const store = getStore({ name: "member-app", siteID, token });
    const repo = new BlobRepository(store);
    const result = await syncPublishedToBlobs(repo, db.puzzles, { targetEnv: "test", siteId: siteID });
    savePublishedSnapshotFile(publishedFile, db.puzzles);
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (cmd === "check-stale") {
    const stale = detectStalePuzzles(db.puzzles, catalog);
    console.log(JSON.stringify({ staleCount: stale.length, stale }, null, 2));
    return;
  }

  throw new Error(`未対応のコマンドです: ${cmd}`);
}

main().catch((err) => {
  console.error("ERROR:", err.message);
  process.exit(1);
});
