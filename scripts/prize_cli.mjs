#!/usr/bin/env node
/**
 * 縁musubi Phase 2-4C：景品マスター運営管理CLI (scripts/prize_cli.mjs)
 * - テスト環境限定（--env test 必須・本番サイトIDへの接続を物理的に拒否）
 * - コマンド：create / approve / publish / suspend / end / restock / list / replace-ticket
 */

import { getStore } from "@netlify/blobs";
import { BlobRepository } from "../member_service/store.mjs";
import {
  approvePrize,
  endPrize,
  listPublicPrizes,
  publishPrize,
  registerPrize,
  replacePrizeTicketByOperator,
  restockPrize,
  suspendPrize,
} from "../member_service/prizes.mjs";

const PROD_SITE_ID_FORBIDDEN = "bca2fbf1-1252-4e32-9f87-befee1942fd2";

function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    const k = rest[i];
    if (k.startsWith("--")) {
      const key = k.slice(2);
      const next = rest[i + 1];
      if (!next || next.startsWith("--")) opts[key] = true;
      else {
        opts[key] = next;
        i++;
      }
    }
  }
  return { cmd, opts };
}

function createTestBlobsRepo(opts) {
  const envName = String(opts.env || "").trim().toLowerCase();
  if (envName !== "test") {
    throw new Error("prize_cli はテスト環境限定（--env test 必須）です。本番環境への操作は物理的に禁止されています。");
  }
  const siteID = process.env.NETLIFY_TEST_SITE_ID || "";
  const token = process.env.NETLIFY_AUTH_TOKEN || "";
  if (!siteID || !token) {
    throw new Error("テスト環境Blobs接続には NETLIFY_TEST_SITE_ID と NETLIFY_AUTH_TOKEN が必要です。");
  }
  if (siteID.trim() === PROD_SITE_ID_FORBIDDEN) {
    throw new Error("本番サイトIDへの操作は物理的に禁止されています。");
  }
  return new BlobRepository(getStore({ name: "member-app", siteID, token }));
}

async function main() {
  const { cmd, opts } = parseArgs(process.argv.slice(2));
  if (!cmd || cmd === "help") {
    console.log("使用法: node scripts/prize_cli.mjs <create|approve|publish|suspend|end|restock|list|replace-ticket> --env test [options]");
    return;
  }
  const repo = createTestBlobsRepo(opts);

  if (cmd === "create") {
    const prize = await registerPrize(
      repo,
      {
        prizeId: opts.id,
        prizeName: opts.name,
        imageUrl: opts.image || "",
        description: opts.desc || "",
        referencePriceYen: Number(opts.price || 0),
        prizeType: opts.type || "physical",
        rank: opts.rank || "C",
        providerType: opts["provider-type"] || "registered_panel_store",
        storeId: opts.store,
        regionId: opts.region || "nasushiobara",
        totalProvided: Number(opts.stock || 0),
        unlimited: opts.unlimited === true,
        expiresAt: opts.expires,
        conditions: opts.conditions || "",
        receiveLocation: opts.location || "",
        precautions: opts.precautions || "",
        provider: {
          providerType: opts["provider-type"] || "registered_panel_store",
          storeId: opts.store,
          consentConfirmed: opts.consent === true,
          consentRef: opts["consent-ref"] || "",
        },
      },
      { operatorId: opts.by }
    );
    console.log(JSON.stringify(prize, null, 2));
    return;
  }
  if (cmd === "approve") {
    console.log(JSON.stringify(await approvePrize(repo, opts.id, { operatorId: opts.by, note: opts.note || "" }), null, 2));
    return;
  }
  if (cmd === "publish") {
    console.log(JSON.stringify(await publishPrize(repo, opts.id, { operatorId: opts.by }), null, 2));
    return;
  }
  if (cmd === "suspend") {
    console.log(JSON.stringify(await suspendPrize(repo, opts.id, { operatorId: opts.by, reason: opts.reason || "" }), null, 2));
    return;
  }
  if (cmd === "end") {
    console.log(JSON.stringify(await endPrize(repo, opts.id, { operatorId: opts.by, reason: opts.reason || "" }), null, 2));
    return;
  }
  if (cmd === "restock") {
    console.log(JSON.stringify(await restockPrize(repo, opts.id, { operatorId: opts.by, addStock: Number(opts.add) }), null, 2));
    return;
  }
  if (cmd === "list") {
    console.log(JSON.stringify(await listPublicPrizes(repo), null, 2));
    return;
  }
  if (cmd === "replace-ticket") {
    console.log(
      JSON.stringify(
        await replacePrizeTicketByOperator(repo, opts.ticket, {
          newPrizeId: opts["new-prize"],
          operatorId: opts.by,
          reason: opts.reason || "",
          noticeMessage: opts.notice || "",
        }),
        null,
        2
      )
    );
    return;
  }
  throw new Error(`未対応のコマンドです: ${cmd}`);
}

main().catch((err) => {
  console.error("ERROR:", err.message);
  process.exit(1);
});
