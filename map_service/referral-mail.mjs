import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { promisify } from "node:util";
import { fail } from "./domain.mjs";
import { hash } from "./repository.mjs";

const run = promisify(execFile);

async function qrPng(url) {
  const { stdout } = await run("python3", ["-c", [
    "import sys, cv2",
    "qr = cv2.QRCodeEncoder_create().encode(sys.argv[1])",
    "qr = cv2.copyMakeBorder(qr, 4, 4, 4, 4, cv2.BORDER_CONSTANT, value=255)",
    "qr = cv2.resize(qr, None, fx=10, fy=10, interpolation=cv2.INTER_NEAREST)",
    "sys.stdout.buffer.write(cv2.imencode('.png', qr)[1].tobytes())",
  ].join("\n"), url], { encoding: "buffer", timeout: 5000 });
  return stdout;
}

export async function queueReferralMail(repo, storeId, collection, confirmedEmail, encodeQr = qrPng) {
  if (!/^[A-Za-z0-9_-]+$/.test(collection || "")) {
    fail("QRメールの送信設定が必要です", 503);
  }
  const settingsPath = "map_store_settings/" + storeId;
  const mailPath = collection + "/referral-qr-" + storeId;
  const token = randomBytes(32).toString("hex");
  const url = "https://goengirl.com/goen-map/store.html?id=" + storeId + "#qr=" + token;
  return repo.atomic(async tx => {
    const previous = await tx.get(mailPath);
    const settings = await tx.get(settingsPath);
    const master = await tx.get("shared_network_spots/master");
    const record = await tx.get("shared_network_spots/" + storeId)
      || master?.spots?.find(spot => spot.spot_id === storeId);
    if (!record || master?.deleted_ids?.includes(storeId) || record.network_status !== "ACTIVE" ||
        record.url_usage_consent !== true) {
      fail("掲載に同意した有効な紹介店を選んでください", 409);
    }
    if (settings && settings.storeType !== "referral") fail("紹介店を選んでください", 409);
    if (settings && ["paused", "deleted"].includes(settings.status)) fail("停止中の店舗には発行できません", 409);
    if (previous) return { status: previous.delivery?.state || "QUEUED" };

    const to = String(record.contact_email || record.private_info?.contact_email || "").trim();
    if (to.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) {
      fail("台帳の連絡先メールアドレスを確認してください", 422);
    }
    if (to !== confirmedEmail) fail("台帳のメールアドレスが変わりました。再読み込みしてください", 409);
    if (settings?.qrHash) fail("既存QRが発行済みです。運営で確認してください", 409);
    const png = await encodeQr(url);
    tx.set(settingsPath, {
      ...settings,
      sourceCollection: "shared_network_spots",
      storeType: "referral",
      status: "published",
      checkinEnabled: true,
      referralQrIssued: true,
      qrHash: hash(token),
    });
    tx.set(mailPath, {
      to: [to],
      message: {
        subject: "【ご縁ガール】紹介店の店頭チェックイン用QRコード",
        text: [
          "紹介店へのご登録ありがとうございます。",
          "添付のPNG画像をダウンロードして印刷し、店頭カウンターなどお客様が読み取れる場所に設置してください。",
          "会員はスマートフォンでQRコードを読み取り、会員ログイン後にチェックインできます。ポイントは、各会員につき貴店での初回のみ50Pです。",
          "チェックイン機能の提供開始後にご利用ください。",
        ].join("\n\n"),
        attachments: [{ filename: "goengirl-checkin-qr.png", content: png.toString("base64"), encoding: "base64", contentType: "image/png" }],
      },
    });
    return { status: "QUEUED" };
  });
}
