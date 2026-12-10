#!/usr/bin/env node
/**
 * 店舗専用Webアプリ：テスト用Webプッシュ通知送信CLI（管理画面を一切変更せずに実機テスト可能）
 * (scripts/send_store_test_push.mjs)
 *
 * 使い方：
 *   1. 単一FCMトークンへテスト送信（トークン直接指定）:
 *      node scripts/send_store_test_push.mjs --token="<FCMトークン>" --title="のんのん屋" --body="完熟いちごが入荷しました！" --url="/store-app/?store=C007&product=prod_ichigo"
 *
 *   2. 店舗に登録済みの全端末へテスト送信（管理者IDトークンまたは --token 指定）:
 *      node scripts/send_store_test_push.mjs --store=C007 --title="のんのん屋" --body="新商品が入荷しました！" --url="/store-app/?store=C007&news=news_001"
 */
import { createRequire } from "node:module";
import crypto from "node:crypto";

const require = createRequire(import.meta.url);
const auth = require("C:/Users/user/AppData/Roaming/npm/node_modules/firebase-tools/lib/auth.js");

const PROJECT_ID = "goengirl-95ce6";
const FCM_ENDPOINT = `https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`;

function parseArgs(argv) {
  const out = {
    store: "C007",
    title: "のんのん屋",
    body: "新商品が入荷しました！",
    url: "/store-app/?store=C007&product=prod_ichigo",
    token: "",
    notificationId: "test_" + Date.now()
  };
  for (const arg of argv) {
    const m = arg.match(/^--([a-zA-Z0-9_-]+)=(.*)$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

async function getGoogleAccessToken() {
  const identity = auth.getAllAccounts().find((x) => x.user?.email === "goengirl.ipc@gmail.com");
  if (!identity) {
    throw new Error("firebase-tools で goengirl.ipc@gmail.com のログインが確認できません。");
  }
  const t = await auth.getAccessToken(identity.tokens.refresh_token, []);
  if (!t?.access_token) throw new Error("Google OAuth アクセストークンの取得に失敗しました。");
  return t.access_token;
}

async function sendOneFcmMessage(accessToken, { fcmToken, storeId, title, body, url, notificationId }) {
  const fullLink = url.startsWith("http") ? url : `https://goengirl.com${url.startsWith("/") ? "" : "/"}${url}`;
  const tag = `goen-store-${storeId}-${crypto.createHash("sha256").update(notificationId).digest("hex").slice(0, 12)}`;

  const payload = {
    message: {
      token: fcmToken,
      notification: {
        title,
        body
      },
      data: {
        storeId,
        title,
        body,
        url,
        notificationId,
        tag
      },
      webpush: {
        headers: {
          Urgency: "high",
          TTL: "86400"
        },
        notification: {
          title,
          body,
          icon: "https://goengirl.com/store-app/img/app-icon.svg",
          badge: "https://goengirl.com/store-app/img/app-icon.svg",
          tag,
          renotify: false
        },
        fcm_options: {
          link: fullLink
        }
      }
    }
  };

  const res = await fetch(FCM_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errCode = data?.error?.details?.[0]?.errorCode || data?.error?.status || `HTTP_${res.status}`;
    return { ok: false, status: res.status, errorCode: errCode, message: data?.error?.message || "送信失敗" };
  }
  return { ok: true, name: data.name };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const accessToken = await getGoogleAccessToken();

  if (!args.token) {
    console.log("使い方: node scripts/send_store_test_push.mjs --token=\"<端末のFCMトークン>\" --title=\"のんのん屋\" --body=\"新商品が入荷しました！\" --url=\"/store-app/?store=C007&product=prod_ichigo\"");
    console.log("※スマホでWebアプリの「🔔 新着情報を受け取る」を押すと、端末のFCMトークンがサーバーへ登録されます。");
    process.exit(1);
  }

  const result = await sendOneFcmMessage(accessToken, {
    fcmToken: args.token.trim(),
    storeId: args.store,
    title: args.title,
    body: args.body,
    url: args.url,
    notificationId: args.notificationId
  });

  if (result.ok) {
    console.log("✅ テストプッシュ通知を送信しました！ messageId:", result.name);
  } else {
    console.error("❌ 送信失敗:", result);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("❌ エラー:", err.message);
  process.exit(1);
});
