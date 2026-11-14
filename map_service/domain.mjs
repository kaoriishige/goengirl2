import { hash } from "./repository.mjs";
export const REGIONS = [
  "東京都",
  "神奈川県",
  "千葉県",
  "埼玉県",
  "茨城県",
  "栃木県",
  "群馬県",
  "青森県",
  "岩手県",
  "宮城県",
  "秋田県",
  "山形県",
  "福島県",
];
export function fail(message, status = 400) {
  throw Object.assign(Error(message), { status });
}
export function id(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(value))
    fail("IDが不正です");
  return value;
}
export function safeUrl(value, { media = false } = {}) {
  if (!value) return "";
  try {
    const u = new URL(value, "https://goengirl.com");
    if (u.protocol !== "https:" || u.username || u.password) return "";
    if (
      media &&
      ![
        "goengirl.com",
        "www.youtube.com",
        "youtu.be",
        "www.youtube-nocookie.com",
        "i.ytimg.com",
      ].includes(u.hostname)
    )
      return "";
    return u.href;
  } catch {
    return "";
  }
}
export function safeEntrancePhoto(value, storeId) {
  if (!value || !storeId) return "";
  try {
    const url = new URL(value);
    const path = url.searchParams.get("path") || "";
    return url.origin === "https://goengirl.com" && !url.username && !url.password &&
      url.pathname === "/api/spot-media" && url.searchParams.has("token") &&
      path.slice(0, path.lastIndexOf("/") + 1) === "spots/" + storeId + "/assets/" &&
      /^[a-f0-9]{64}\.(jpeg|png|webp)$/.test(path.split("/").at(-1)) ? url.href : "";
  } catch {
    return "";
  }
}
export function safeWallpaperUrl(value) {
  const url = safeUrl(value, {media: true});
  if (!url) return "";
  const parsed = new URL(url);
  return parsed.origin === "https://goengirl.com" &&
    /^\/assets\/.+\.(?:png|jpe?g|webp)$/i.test(parsed.pathname) ? url : "";
}
function deliveryVideoUrl(value, storeId) {
  if (!storeId) return "";
  try {
    const url = new URL(value);
    const path = decodeURIComponent(url.pathname);
    const prefix = "/v0/b/goengirl-95ce6.firebasestorage.app/o/stores/" + storeId + "/deliveries/";
    return url.origin === "https://firebasestorage.googleapis.com" && !url.username && !url.password &&
      path.startsWith(prefix) && /^DELIV_[a-f0-9-]{36}[.]mp4$/.test(path.slice(prefix.length)) &&
      url.searchParams.get("alt") === "media" && url.searchParams.get("token") ? url.href : "";
  } catch {
    return "";
  }
}
export function videoInput(input, storeId) {
  const delivery = deliveryVideoUrl(input.videoUrl, storeId);
  const u = delivery || safeUrl(input.videoUrl, { media: true });
  if (!u) fail("動画の配信元はご縁ガールまたはYouTubeを指定してください");
  const url = new URL(u);
  let provider = "file",
    videoUrl = u;
  if (
    ["youtu.be", "www.youtube.com", "www.youtube-nocookie.com"].includes(
      url.hostname,
    )
  ) {
    const code =
      url.hostname === "youtu.be"
        ? url.pathname.slice(1)
        : url.searchParams.get("v") || url.pathname.split("/").at(-1);
    if (!/^[\w-]{11}$/.test(code)) fail("YouTube URLが不正です");
    videoUrl = "https://www.youtube-nocookie.com/embed/" + code;
    provider = "youtube";
  } else if (
    !delivery && (!url.pathname.startsWith("/assets/") || !url.pathname.endsWith(".mp4"))
  )
    fail("公開承認済みの動画URLを指定してください");
  const title = String(input.title || "").trim();
  if (!title || title.length > 120)
    fail("動画タイトルを1〜120文字で入力してください");
  return {
    title,
    description: String(input.description || "").slice(0, 2000),
    videoUrl,
    provider,
    thumbnailUrl: safeUrl(input.thumbnailUrl, { media: true }),
    displayOrder: Number.isFinite(Number(input.displayOrder))
      ? Number(input.displayOrder)
      : 0,
    status: "published",
  };
}
export function jstDate(now) {
  return new Date(now + 9 * 3600000).toISOString().slice(0, 10);
}
export function distance(a, b) {
  const rad = (x) => (x * Math.PI) / 180,
    dLat = rad(a.latitude - b.latitude),
    dLng = rad(a.longitude - b.longitude),
    v =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(rad(a.latitude)) *
        Math.cos(rad(b.latitude)) *
        Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(v), Math.sqrt(1 - v));
}
export function validateGps(gps, store, now) {
  if (
    !gps ||
    ![gps.latitude, gps.longitude, gps.accuracy, gps.timestamp].every(
      Number.isFinite,
    ) ||
    Math.abs(gps.latitude) > 90 ||
    Math.abs(gps.longitude) > 180 ||
    gps.accuracy < 0 ||
    gps.accuracy > Math.min(store.maxAccuracy || 100, 150) ||
    Math.abs(now - gps.timestamp) > 60000
  )
    fail("GPSの精度または測位時刻を確認してください", 422);
  if (distance(gps, store) > Math.min(store.radius || 100, 250))
    fail("店舗の近くでチェックインしてください", 422);
}
export async function canonical(repo, storeId) {
  const settings = await repo.get("map_store_settings/" + id(storeId));
  if (!settings) return null;
  const source = settings.sourceCollection;
  if (!["stores", "shared_network_spots"].includes(source)) return null;
  let record = await repo.get(source + "/" + storeId);
  if (source === "shared_network_spots") {
    const master = await repo.get(source + "/master");
    if (master?.deleted_ids?.includes(storeId)) return null;
    record = record || (master?.spots || []).find((s) => s.spot_id === storeId);
  }
  if (!record) return null;
  return {
    ...settings,
    storeId,
    name: String(record.name || record.store_name || ""),
    address: String(record.address || ""),
    category: String(record.category || ""),
    canonical: record,
  };
}
export function publicStore(store, { allowQrOnly = false } = {}) {
  const issued = store?.storeType === "referral" && store.referralQrIssued === true;
  if (issued && (store.canonical?.network_status !== "ACTIVE" || store.canonical?.url_usage_consent !== true)) return null;
  const qrOnly = allowQrOnly && (issued || !!store?.qrHash && store.storeType === "referral");
  if (store?.mapMarkerHidden === true && !qrOnly) return null;
  if (store?.mapMarkerHidden === false &&
      (store.canonical?.network_status !== "ACTIVE" || store.canonical?.url_usage_consent !== true)) return null;
  if (
    !store ||
    store.status !== "published" ||
    (!qrOnly && (
      !Number.isFinite(store.latitude) ||
      !Number.isFinite(store.longitude) ||
      Math.abs(store.latitude) > 90 ||
      Math.abs(store.longitude) > 180
    ))
  )
    return null;
  const r = store.canonical;
  return {
    storeId: store.storeId,
    storeType: store.storeType,
    name: store.name,
    address: store.address,
    category: store.category,
    latitude: store.latitude,
    longitude: store.longitude,
    region: store.region,
    description: String(store.publicDescription ||
      (store.storeType === "referral" ? r.map_public_description || "" : "")).slice(0, 4000),
    features: store.features || [],
    access: store.access || "",
    logoUrl: safeUrl(store.logoUrl, { media: true }),
    phone: String(store.publicPhone || ""),
    businessHours: String(store.businessHours || ""),
    closedDays: String(store.closedDays || ""),
    websiteUrl: safeUrl(store.profileWebsite || r.official_url || r.websiteUrl || r.hp_url),
    googleMapsUrl: safeUrl(store.googleMapsUrl || r.google_maps_url || r.googleMapsUrl || r.google_url),
    reservationUrl: safeUrl(store.reservationUrl),
    socialLinks: [...new Set((store.socialLinks?.length ? store.socialLinks : store.storeType === "referral"
      ? [
          r.instagram_url,
          r.instagram_collab_account ? "https://www.instagram.com/" + String(r.instagram_collab_account).trim().replace(/^@+/, "") + "/" : "",
          r.x_url,
          r.tiktok_url,
          r.youtube_url,
          r.sns_other_url,
          ...(Array.isArray(r.other_sns_urls) ? r.other_sns_urls : []),
        ]
      : [])
      .map((x) => safeUrl(x))
      .filter(Boolean))],
    mainImageUrl: safeEntrancePhoto(store.entrancePhoto ||
      (store.storeType === "referral" ? r.map_entrance_photo?.url : ""), store.storeId) ||
      safeUrl(store.mainImageUrl, { media: true }),
    entrancePortraitUrl: safeEntrancePhoto(store.entrancePhotoPortrait ||
      (store.storeType === "referral" ? r.map_entrance_photo_portrait?.url : ""), store.storeId),
    galleryImages: (store.galleryImages || []).map(x => safeUrl(x, { media: true })).filter(Boolean),
    characterIconUrl:
      store.storeType === "panel"
        ? safeUrl(store.characterIconUrl || r.characterIconUrl, { media: true })
        : "",
    characterName: store.characterName || "",
    videoCount: store.videoCount || 0,
    checkinEnabled: store.checkinEnabled === true,
    panelReady: store.storeType === "panel" && Boolean(store.panelObject && store.panelHash && store.logoRegions?.length >= 2),
    wallpaperReady: store.storeType === "panel" && !!safeWallpaperUrl(store.wallpaperUrl),
    cardIds: store.cardIds || [],
  };
}
export async function award(
  repo,
  { uid, storeId, method, now = Date.now(), expectedHash },
) {
  return repo.atomic(async (tx) => {
    const setting = await tx.get("map_store_settings/" + storeId);
    if (!setting || setting.status !== "published" || !setting.checkinEnabled)
      fail("チェックインは停止中です", 409);
    if (
      method === "qr" &&
      (setting.storeType !== "referral" || setting.qrHash !== expectedHash)
    )
      fail("QRは更新または無効化されています", 409);
    if (
      method === "panel" &&
      (setting.storeType !== "panel" || setting.panelHash !== expectedHash)
    )
      fail("パネル設定が更新されています", 409);
    const source = await tx.get(setting.sourceCollection + "/" + storeId),
      master =
        setting.sourceCollection === "shared_network_spots"
          ? await tx.get("shared_network_spots/master")
          : null;
    if (
      master?.deleted_ids?.includes(storeId) ||
      (!source && !(master?.spots || []).some((s) => s.spot_id === storeId))
    )
      fail("店舗が削除されています", 409);
    const registration = source || master?.spots?.find(spot => spot.spot_id === storeId);
    if (method === "qr" && setting.referralQrIssued === true &&
        (registration?.network_status !== "ACTIVE" || registration?.url_usage_consent !== true)) {
      fail("この紹介店のチェックインは停止中です", 409);
    }
    const userPath = "users/" + uid,
      user = (await tx.get(userPath)) || {},
      date = jstDate(now),
      key = hash(
        uid + "|" + storeId + "|" + (method === "panel" ? date : "once"),
      ),
      history = "daily_checkins/" + key,
      previous = await tx.get(history),
      stampPath = "users/" + uid + "/stamp_book/" + storeId,
      stamp = await tx.get(stampPath);
    const wallpaperUrl = method === "panel" ? safeWallpaperUrl(setting.wallpaperUrl) : "";
    if (method === "panel" && !wallpaperUrl) fail("この店舗のチェックイン特典の壁紙は準備中です", 409);
    const wallpaperAwarded = !!wallpaperUrl && !stamp?.wallpaper;
    const wallpaper = wallpaperAwarded ? {
      url: wallpaperUrl,
      name: setting.characterName || "店舗キャラクター",
      earnedAt: new Date(now).toISOString(),
    } : null;
    if (previous) {
      if (stamp && wallpaper) tx.set(stampPath, { ...stamp, wallpaper });
      return { ...previous, awardedPoints: 0, duplicate: true, wallpaperAwarded: !!stamp && wallpaperAwarded };
    }
    const first = method === "panel" && !user.goenMapFirstPanelAt,
      points = method === "qr" ? 50 : first ? 300 : 100;
    const result = {
      uid,
      storeId,
      storeType: setting.storeType,
      checkinMethod: method,
      checkinDateJST: date,
      verifiedAt: new Date(now).toISOString(),
      awardedPoints: points,
      reason:
        method === "qr"
          ? "referral_first"
          : first
            ? "panel_first"
            : "panel_daily",
      verificationResult: "verified",
    };
    tx.patch(userPath, {
      points: (Number(user.points) || 0) + points,
      ...(first ? { goenMapFirstPanelAt: result.verifiedAt } : {}),
    });
    tx.set(history, result);
    tx.set("users/" + uid + "/point_transactions/" + key, {
      ...result,
      amount: points,
    });
    if (!stamp || wallpaper)
      tx.set(stampPath, {
        ...stamp,
        uid,
        storeId,
        region: setting.region,
        firstVisitedAt: stamp?.firstVisitedAt || result.verifiedAt,
        ...(wallpaper ? { wallpaper } : {}),
      });
    return { ...result, wallpaperAwarded };
  });
}
