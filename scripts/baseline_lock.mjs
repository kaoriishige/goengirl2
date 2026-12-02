#!/usr/bin/env node
/**
 * ご縁ガール 最適状態ロック（Baseline Lock）検証・更新ツール
 *
 * 目的:
 * - 現在の最適状態（全主要ページ・API・アセット）の SHA-256 指紋を baseline.lock.json に固定。
 * - 変更許可外のエリア（spot/, partner/, admin/, member/ 等）が1バイトでも変更・削除・追加された場合、
 *   check:release / deploy:prod / git push を強制停止（exit 1）し、巻き添え破壊・先祖返りを物理防止する。
 *
 * 使い方:
 * - 検証:       node scripts/baseline_lock.mjs verify
 * - 特定領域のみ許容して検証: ALLOW_MODIFY=lp,docs node scripts/baseline_lock.mjs verify
 * - 初期ロック作成: node scripts/baseline_lock.mjs init
 * - 特定領域のみロック更新: node scripts/baseline_lock.mjs update --scope=lp,docs
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const LOCK_FILE = path.join(ROOT, "baseline.lock.json");

// 最適状態として保護・監視する対象エリア（すべて相対パス・POSIX区切り）
const PROTECTED_DIRS = [
  "spot",
  "lp",
  "apply",
  "docs",
  "partner",
  "admin",
  "member",
  "goen-map",
  "voice",
  "touch",
  "assets",
  "js",
  "netlify/functions",
  "netlify/edge-functions"
];

const PROTECTED_ROOT_FILES = [
  "index.html",
  "netlify.toml"
];

const TEXT_EXTENSIONS = new Set([
  ".html", ".htm", ".css", ".js", ".mjs", ".cjs", ".ts", ".tsx",
  ".json", ".toml", ".md", ".txt", ".svg", ".xml", ".yml", ".yaml"
]);

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function getAreaOf(relPath) {
  for (const dir of PROTECTED_DIRS) {
    if (relPath === dir || relPath.startsWith(dir + "/")) {
      return dir;
    }
  }
  return relPath;
}

function hashFile(absPath) {
  const ext = path.extname(absPath).toLowerCase();
  const raw = fs.readFileSync(absPath);
  const hash = crypto.createHash("sha256");
  if (TEXT_EXTENSIONS.has(ext)) {
    // Windows(CRLF) / Linux(LF) 改行差による誤検知を防止
    const normalized = raw.toString("utf8").replace(/\r\n/g, "\n");
    hash.update(Buffer.from(normalized, "utf8"));
  } else {
    hash.update(raw);
  }
  return hash.digest("hex");
}

function walkDir(dirAbs, outFiles) {
  if (!fs.existsSync(dirAbs)) return;
  const entries = fs.readdirSync(dirAbs, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === ".DS_Store" || entry.name === "Thumbs.db") continue;
    const full = path.join(dirAbs, entry.name);
    if (entry.isDirectory()) {
      walkDir(full, outFiles);
    } else if (entry.isFile()) {
      const rel = toPosix(path.relative(ROOT, full));
      outFiles.push(rel);
    }
  }
}

function collectCurrentHashes() {
  const files = [];
  for (const rf of PROTECTED_ROOT_FILES) {
    const abs = path.join(ROOT, rf);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      files.push(rf);
    }
  }
  for (const dir of PROTECTED_DIRS) {
    walkDir(path.join(ROOT, dir), files);
  }
  files.sort();
  const map = {};
  for (const rel of files) {
    map[rel] = hashFile(path.join(ROOT, rel));
  }
  return map;
}

function parseScopes(raw) {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(",")
    .map((s) => s.trim().replace(/^\/+|\/+$/g, ""))
    .filter(Boolean);
}

function isPathAllowed(relPath, scopes) {
  if (!scopes.length) return false;
  return scopes.some((scope) => relPath === scope || relPath.startsWith(scope + "/"));
}

function diffHashes(locked, current) {
  const modified = [];
  const deleted = [];
  const added = [];
  for (const [rel, oldHash] of Object.entries(locked)) {
    if (!(rel in current)) {
      deleted.push(rel);
    } else if (current[rel] !== oldHash) {
      modified.push(rel);
    }
  }
  for (const rel of Object.keys(current)) {
    if (!(rel in locked)) {
      added.push(rel);
    }
  }
  return { modified, deleted, added };
}

function readLock() {
  if (!fs.existsSync(LOCK_FILE)) {
    console.error("❌ baseline.lock.json が存在しません。先に `node scripts/baseline_lock.mjs init` を実行してください。");
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(LOCK_FILE, "utf8"));
}

function writeLock(filesMap, note = "") {
  const payload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    note,
    protectedDirs: PROTECTED_DIRS,
    protectedRootFiles: PROTECTED_ROOT_FILES,
    fileCount: Object.keys(filesMap).length,
    files: filesMap
  };
  fs.writeFileSync(LOCK_FILE, JSON.stringify(payload, null, 2) + "\n", "utf8");
}

function cmdInit() {
  const current = collectCurrentHashes();
  writeLock(current, "Initial optimal-state baseline lock");
  console.log(`🔒 最適状態ベースラインロックを作成しました: baseline.lock.json (${Object.keys(current).length} ファイル保護)`);
}

function cmdVerify() {
  const lock = readLock();
  const current = collectCurrentHashes();
  const allowScopes = parseScopes(process.env.ALLOW_MODIFY || "");
  const { modified, deleted, added } = diffHashes(lock.files || {}, current);

  const violations = {
    modified: modified.filter((p) => !isPathAllowed(p, allowScopes)),
    deleted: deleted.filter((p) => !isPathAllowed(p, allowScopes)),
    added: added.filter((p) => !isPathAllowed(p, allowScopes))
  };

  const allowedChanges = {
    modified: modified.filter((p) => isPathAllowed(p, allowScopes)),
    deleted: deleted.filter((p) => isPathAllowed(p, allowScopes)),
    added: added.filter((p) => isPathAllowed(p, allowScopes))
  };

  const totalViolations =
    violations.modified.length + violations.deleted.length + violations.added.length;

  console.log("================================================================");
  console.log("🔒 ご縁ガール 最適状態ロック（Baseline Lock）1バイト差分検査");
  console.log("================================================================");
  console.log(`保護対象ファイル数: ${Object.keys(lock.files || {}).length} 件`);
  if (allowScopes.length) {
    console.log(`一時許可スコープ (ALLOW_MODIFY): ${allowScopes.join(", ")}`);
  }

  const totalAllowed =
    allowedChanges.modified.length + allowedChanges.deleted.length + allowedChanges.added.length;
  if (totalAllowed > 0) {
    console.log(`\nℹ️  許可スコープ内の変更 (${totalAllowed} 件):`);
    for (const p of allowedChanges.modified) console.log(`   [変更] ${p}`);
    for (const p of allowedChanges.added) console.log(`   [追加] ${p}`);
    for (const p of allowedChanges.deleted) console.log(`   [削除] ${p}`);
  }

  if (totalViolations > 0) {
    const affectedAreas = new Set([
      ...violations.modified.map(getAreaOf),
      ...violations.deleted.map(getAreaOf),
      ...violations.added.map(getAreaOf)
    ]);
    console.error("\n🚨 【強制停止】最適状態ロック違反を検出しました！変更許可外のファイルが変わっています。");
    console.error(`影響エリア: ${[...affectedAreas].join(", ")}\n`);
    for (const p of violations.modified) console.error(`  ❌ [無断変更] ${p}`);
    for (const p of violations.deleted) console.error(`  ❌ [無断削除] ${p}`);
    for (const p of violations.added) console.error(`  ❌ [無断追加] ${p}`);
    console.error("\n対処:");
    console.error("  - 意図しない変更（巻き添え・先祖返り）の場合は即座に元へ戻してください。");
    console.error("  - ユーザーから明示指示されたエリアのみ更新した場合は、以下で該当エリアだけロック更新してください:");
    console.error(`    node scripts/baseline_lock.mjs update --scope=${[...affectedAreas].join(",")}`);
    process.exit(1);
  }

  console.log("✅ PASS: 保護対象の全ファイルが最適状態ロックと100%一致しています（他ページへの影響ゼロ）。\n");
}

function cmdUpdate(args) {
  const scopeArg = args.find((a) => a.startsWith("--scope="));
  if (!scopeArg) {
    console.error("❌ エラー: 更新対象エリアを --scope=<area> で明示指定してください（例: --scope=lp,docs）。全自動上書きは禁止されています。");
    process.exit(1);
  }
  const scopes = parseScopes(scopeArg.slice("--scope=".length));
  if (!scopes.length) {
    console.error("❌ エラー: --scope に有効なエリアを指定してください。");
    process.exit(1);
  }

  const lock = readLock();
  const current = collectCurrentHashes();
  const { modified, deleted, added } = diffHashes(lock.files || {}, current);

  // 指定スコープ外に1件でも変更があれば更新を拒否する
  const outOfScope = [
    ...modified.filter((p) => !isPathAllowed(p, scopes)).map((p) => `[変更] ${p}`),
    ...deleted.filter((p) => !isPathAllowed(p, scopes)).map((p) => `[削除] ${p}`),
    ...added.filter((p) => !isPathAllowed(p, scopes)).map((p) => `[追加] ${p}`)
  ];

  if (outOfScope.length > 0) {
    console.error("🚨 【更新拒否】指定スコープ外に変更が検出されたため、ロック更新を中止しました:");
    for (const item of outOfScope) console.error(`  ❌ ${item}`);
    console.error("まずスコープ外の変更を元へ戻してから再実行してください。");
    process.exit(1);
  }

  const nextFiles = { ...(lock.files || {}) };
  for (const rel of Object.keys(nextFiles)) {
    if (isPathAllowed(rel, scopes) && !(rel in current)) {
      delete nextFiles[rel];
    }
  }
  for (const [rel, hash] of Object.entries(current)) {
    if (isPathAllowed(rel, scopes)) {
      nextFiles[rel] = hash;
    }
  }

  const sorted = {};
  for (const key of Object.keys(nextFiles).sort()) {
    sorted[key] = nextFiles[key];
  }

  writeLock(sorted, `Scoped lock update: ${scopes.join(",")}`);
  console.log(`🔒 指定スコープ (${scopes.join(", ")}) のみ最適状態ロックを更新しました（他エリアは一切未変更）。`);
}

const [cmd = "verify", ...rest] = process.argv.slice(2);
if (cmd === "init") {
  cmdInit();
} else if (cmd === "verify") {
  cmdVerify();
} else if (cmd === "update") {
  cmdUpdate(rest);
} else {
  console.error(`❌ 不明なコマンド: ${cmd} (init | verify | update --scope=...)`);
  process.exit(1);
}
