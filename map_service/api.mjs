import { randomBytes, timingSafeEqual } from "node:crypto";
import {
  canonical,
  publicStore,
  fail,
  id,
  REGIONS,
  videoInput,
  validateGps,
  distance,
  safeWallpaperUrl,
  safeEntrancePhoto,
  safeUrl,
  award,
} from "./domain.mjs";
import { queueReferralMail } from "./referral-mail.mjs";
import { hash } from "./repository.mjs";
import { verifyMember, isAdmin, canEdit } from "./auth.mjs";
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
function qrMatches(token, digest) {
  if (
    typeof token !== "string" ||
    !/^[a-f0-9]{64}$/.test(token) ||
    typeof digest !== "string"
  )
    return false;
  const a = Buffer.from(hash(token)),
    b = Buffer.from(digest);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function createApi({
  repo,
  authenticate = verifyMember,
  panelVerifier,
  panelWriter,
  productionPhotoStorage,
  referralMailCollection,
  encodeReferralQr,
  checkinsEnabled = false,
  now = Date.now,
  localDemo = false,
  resolveReferralAddress,
} = {}) {
  async function actor(req) {
    const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
    return authenticate(token);
  }
  async function manageable(req, storeId) {
    const c = await actor(req);
    if (!isAdmin(c)) {
      const binding = await repo.get("map_store_owners/" + c.sub);
      if (
        binding?.deniedStoreIds?.includes(storeId) ||
        (!canEdit(c, storeId) && !binding?.storeIds?.includes(storeId))
      )
        fail("この店舗を編集する権限がありません", 403);
    }
    return c;
  }
  async function getStore(storeId) {
    const s = await canonical(repo, storeId);
    if (!s) fail("店舗が見つかりません", 404);
    return s;
  }
  async function allSettings() {
    let after = "",
      result = [];
    do {
      const rows = await repo.list("map_store_settings", { limit: 500, after });
      result.push(...rows);
      if (rows.length < 500) break;
      after = rows.at(-1).id;
      if (result.length > 50000) fail("検索範囲を絞ってください", 503);
    } while (true);
    return result;
  }
  const referralAttempts = new Map();
  async function publishNewReferrals(settings, records, master) {
    if (!resolveReferralAddress) return;
    const byId = new Map(settings.map(setting => [setting.id, setting]));
    const candidates = new Map((master?.spots || []).map(record => [record.spot_id, record]));
    for (const [key, record] of records) {
      if (key.startsWith("shared_network_spots/") && record.id !== "master")
        candidates.set(record.id, record);
    }
    const eligible = (record, setting) =>
      record?.network_status === "ACTIVE" && record.url_usage_consent === true &&
      typeof record.address === "string" && record.address.trim() &&
      (!setting || (setting.storeType === "referral" &&
        setting.sourceCollection === "shared_network_spots" &&
        setting.mapMarkerHidden !== true && setting.status === "published" &&
        !Number.isFinite(setting.latitude) && !Number.isFinite(setting.longitude)));
    for (const [sid, attempt] of referralAttempts)
      if (attempt.until <= now()) referralAttempts.delete(sid);
    const jobs = [];
    for (const [sid, record] of candidates) {
      if (jobs.length >= 16) break;
      if (typeof sid !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(sid) || sid === "master" ||
          sid.startsWith("PARTNER_") ||
          master?.deleted_ids?.includes(sid) || !eligible(record, byId.get(sid))) continue;
      const attempt = referralAttempts.get(sid);
      if (attempt?.address === record.address) continue;
      if (referralAttempts.size >= 4096) referralAttempts.delete(referralAttempts.keys().next().value);
      referralAttempts.set(sid, { address: record.address, until: now() + 600000 });
      jobs.push((async () => {
        try {
          const coordinates = await resolveReferralAddress(record.address);
          if (!coordinates || !Number.isFinite(coordinates.latitude) || !Number.isFinite(coordinates.longitude) ||
              Math.abs(coordinates.latitude) > 90 || Math.abs(coordinates.longitude) > 180) return;
          const path = "map_store_settings/" + sid;
          const setting = await repo.atomic(async tx => {
            const latestMaster = await tx.get("shared_network_spots/master");
            const latest = await tx.get("shared_network_spots/" + sid) ||
              latestMaster?.spots?.find(spot => spot.spot_id === sid);
            const old = await tx.get(path);
            if (latestMaster?.deleted_ids?.includes(sid) || !eligible(latest, old) ||
                latest.address !== record.address) return null;
            const resolvedRegion = (coordinates.region && REGIONS.includes(coordinates.region))
              ? coordinates.region
              : (REGIONS.find(region => latest.address.trim().startsWith(region)) || "");
            const value = {
              ...(old || { sourceCollection: "shared_network_spots", storeType: "referral", videoCount: 0 }),
              latitude: coordinates.latitude,
              longitude: coordinates.longitude,
              region: resolvedRegion,
              status: "published",
              mapMarkerHidden: false,
            };
            tx.set(path, value);
            return { ...value, id: sid };
          });
          if (setting) byId.set(sid, setting);
        } catch (error) {
          console.warn("紹介店の自動掲載を保留しました", sid, error.name);
        }
      })());
    }
    const eligiblePanel = (record, setting) =>
      record && record.deleted !== true &&
      typeof record.address === "string" && record.address.trim() &&
      (!setting || (setting.storeType === "panel" &&
        setting.sourceCollection === "stores" &&
        setting.mapMarkerHidden !== true && setting.status === "published" &&
        !Number.isFinite(setting.latitude) && !Number.isFinite(setting.longitude)));
    for (const [key, record] of records) {
      if (jobs.length >= 16) break;
      if (!key.startsWith("stores/")) continue;
      const sid = record.id;
      if (typeof sid !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(sid) ||
          !eligiblePanel(record, byId.get(sid))) continue;
      const attempt = referralAttempts.get("panel:" + sid);
      if (attempt?.address === record.address) continue;
      if (referralAttempts.size >= 4096) referralAttempts.delete(referralAttempts.keys().next().value);
      referralAttempts.set("panel:" + sid, { address: record.address, until: now() + 600000 });
      jobs.push((async () => {
        try {
          const coordinates = await resolveReferralAddress(record.address);
          if (!coordinates || !Number.isFinite(coordinates.latitude) || !Number.isFinite(coordinates.longitude) ||
              Math.abs(coordinates.latitude) > 90 || Math.abs(coordinates.longitude) > 180) return;
          const path = "map_store_settings/" + sid;
          const setting = await repo.atomic(async tx => {
            const latest = await tx.get("stores/" + sid);
            const old = await tx.get(path);
            if (!eligiblePanel(latest, old) || latest.address !== record.address) return null;
            const resolvedRegion = (coordinates.region && REGIONS.includes(coordinates.region))
              ? coordinates.region
              : (REGIONS.find(region => latest.address.trim().startsWith(region)) || "");
            const value = {
              ...(old || { sourceCollection: "stores", storeType: "panel", videoCount: 0 }),
              latitude: coordinates.latitude,
              longitude: coordinates.longitude,
              region: resolvedRegion,
              status: "published",
            };
            tx.set(path, value);
            return { ...value, id: sid };
          });
          if (setting) byId.set(sid, setting);
        } catch (error) {
          console.warn("設置店の自動掲載を保留しました", sid, error.name);
        }
      })());
    }
    await Promise.all(jobs);
    settings.splice(0, settings.length, ...byId.values());
  }
  async function audit(tx, c, action, storeId, at) {
    tx.set("map_audit/" + randomBytes(16).toString("hex"), {
      actor: c.sub,
      action,
      storeId,
      at,
    });
  }
  return async function (req) {
    try {
      const u = new URL(req.url),
        path = u.pathname
          .replace(/^\/api\/goen-map/, "")
          .split("/")
          .filter(Boolean),
        method = req.method;
      if (method === "GET" && path[0] === "config")
        return json({ checkinsEnabled, regions: REGIONS, demo: localDemo });
      if (method === "GET" && path[0] === "stores" && path.length === 1) {
        const settings = await allSettings(),
          items = [],
          records = new Map();
        let master = null;
        for (const collection of ["stores", "shared_network_spots"]) {
          let cursor = "";
          do {
            const rows = await repo.list(collection, {
              limit: 500,
              after: cursor,
            });
            for (const row of rows) {
              if (collection === "shared_network_spots" && row.id === "master")
                master = row;
              records.set(collection + "/" + row.id, row);
            }
            if (rows.length < 500) break;
            cursor = rows.at(-1).id;
          } while (true);
        }
        await publishNewReferrals(settings, records, master);
        for (const setting of settings) {
          if (
            setting.sourceCollection === "shared_network_spots" &&
            master?.deleted_ids?.includes(setting.id)
          )
            continue;
          const record =
            records.get(setting.sourceCollection + "/" + setting.id) ||
            (setting.sourceCollection === "shared_network_spots"
              ? (master?.spots || []).find((x) => x.spot_id === setting.id)
              : null) || (setting.sourceCollection === "stores" ? await repo.get("stores/" + setting.id) : null);
          if (!record) continue;
          const s = publicStore({
            ...setting,
            storeId: setting.id,
            name: String(record.name || record.store_name || ""),
            address: String(record.address || ""),
            category: String(record.category || ""),
            canonical: record,
          });
          if (
            s &&
            (!u.searchParams.get("type") ||
              s.storeType === u.searchParams.get("type")) &&
            (!u.searchParams.get("region") ||
              s.region === u.searchParams.get("region")) &&
            (!u.searchParams.get("q") ||
              (s.name + s.address + s.category).includes(
                u.searchParams.get("q"),
              ))
          )
            items.push(s);
        }
        return json({ stores: items });
      }
      if (method === "GET" && path[0] === "stores" && path.length === 2) {
        const s = publicStore(await getStore(id(path[1])), { allowQrOnly: true });
        if (!s) fail("店舗は公開されていません", 404);
        return json(s);
      }
      if (method === "GET" && path[0] === "stores" && path[2] === "videos") {
        const sid = id(path[1]),
          s = publicStore(await getStore(sid), { allowQrOnly: true });
        if (!s) fail("店舗は公開されていません", 404);
        const limit = 20,
          after = u.searchParams.get("after") || "";
        if (after) id(after);
        const items = await repo.list("map_store_settings/" + sid + "/videos", {
          limit: limit + 1,
          after,
          order: u.searchParams.get("sort") === "new" ? "new" : "order",
        });
        return json({
          videos: items
            .slice(0, limit)
            .filter((v) => v.status === "published")
            .map((v) => ({
              ...videoInput(v, sid),
              id: v.id,
              publishedAt: v.publishedAt,
            })),
          next: items.length > limit ? items[limit - 1].id : null,
          limitPolicy: s.storeType === "referral" ? 3 : null,
          reviewRequired: s.storeType === "referral" && s.videoCount > 3,
        });
      }
      if (method === "GET" && path[0] === "history") {
        const c = await actor(req),
          after = u.searchParams.get("after") || "";
        if (after) id(after);
        const entries = await repo.list(
            "users/" + c.sub + "/point_transactions",
            { limit: 51, after },
          ),
          stamps = await repo.list("users/" + c.sub + "/stamp_book", {
            limit: 1000,
          });
        const user = await repo.get("users/" + c.sub);
        return json({
          points: user?.points || 0,
          history: entries.slice(0, 50),
          next: entries.length > 50 ? entries[49].id : null,
          stamps,
        });
      }
      if (path[0] === "admin" && path[1] === "sources" && method === "GET") {
        const c = await actor(req);
        if (!isAdmin(c)) fail("運営管理者のみ操作できます", 403);
        const after = u.searchParams.get("after") || "",
          collection =
            u.searchParams.get("type") === "panel"
              ? "stores"
              : "shared_network_spots";
        if (after) id(after);
        let cursor = "",
          records = new Map(),
          master = null;
        do {
          const page = await repo.list(collection, {
            limit: 500,
            after: cursor,
          });
          for (const r of page) {
            if (r.id === "master") master = r;
            else records.set(r.id, r);
          }
          if (page.length < 500) break;
          cursor = page.at(-1).id;
        } while (true);
        if (collection === "shared_network_spots" && !master)
          master = await repo.get(collection + "/master");
        for (const r of master?.spots || [])
          if (r.spot_id && !records.has(r.spot_id))
            records.set(r.spot_id, { ...r, id: r.spot_id });
        if (collection === "stores" && repo.companyStores) {
          for (const record of await repo.companyStores()) {
            if (!records.has(record.id)) records.set(record.id, record);
          }
        }
        const rows = [...records.values()]
          .filter(
            (r) =>
              !master?.deleted_ids?.includes(r.id) && (!after || r.id > after),
          )
          .sort((a, b) => a.id.localeCompare(b.id))
          .slice(0, 101);
        return json({
          sources: rows.slice(0, 100).map((r) => ({
            storeId: r.id,
            name: r.name || r.store_name || "",
            address: r.address || "",
            category: r.category || "",
          })),
          next: rows.length > 100 ? rows[99].id : null,
        });
      }
      if (path[0] === "admin" && path[1] === "production-requests" && path.length === 2 && method === "GET") {
        if (!isAdmin(await actor(req))) fail("運営管理者のみ操作できます", 403);
        const after = u.searchParams.get("after") || "";
        if (after) id(after);
        const rows = await repo.list("map_production_requests", { limit: 101, after });
        return json({ requests: rows.slice(0, 100).filter(row => !row.deleted), next: rows.length > 100 ? rows[99].id : null });
      }
      if (path[0] === "admin" && path[1] === "production-requests" && path.length === 4 && method === "DELETE") {
        if (!isAdmin(await actor(req))) fail("運営管理者のみ操作できます", 403);
        const sid = id(path[2]), requestId = path[3];
        if (!/^REQ_(?:[0-9]{6}|[a-f0-9-]{36})$/.test(requestId)) fail("依頼IDが不正です");
        const key = "map_production_requests/" + sid + "_" + requestId;
        await repo.atomic(async tx => {
          const row = await tx.get(key);
          if (!row) fail("依頼が見つかりません", 404);
          if (!row.deleted) tx.set(key, { deleted: true });
        });
        return json({ ok: true });
      }
      if (path[0] === "admin" && path[1] === "company-ledger") {
        if (!isAdmin(await actor(req))) fail("運営管理者のみ操作できます", 403);
        const collection = "admin_company_ledger";
        if (method === "GET" && path.length === 2) {
          const after = u.searchParams.get("after") || "";
          if (after) id(after);
          const rows = await repo.list(collection, { limit: 21, after });
          return json({ rows: rows.slice(0, 20), next: rows.length > 20 ? rows[19].id : null });
        }
        if (path.length === 3 && ["PUT", "DELETE"].includes(method)) {
          const sid = id(path[2]);
          const row = method === "PUT" ? await req.json() : null;
          if (row && (row.company?.id !== sid || typeof row.company.name !== "string" ||
              !row.company.name.trim() || !Array.isArray(row.panels) || !Array.isArray(row.payments) ||
              !row.panels.every(item => item?.companyId === sid) ||
              !row.payments.every(item => item?.companyId === sid) ||
              Buffer.byteLength(JSON.stringify(row)) > 850000))
            fail("登録情報または画像の容量を確認してください", 422);
          await repo.atomic(async tx => {
            const key = collection + "/" + sid;
            const previous = await tx.get(key);
            if (row && previous?.deleted) fail("削除済みの店舗IDです", 409);
            if (row && previous?.company && previous.company.name !== row.company.name &&
                row.previousName !== previous.company.name)
              fail("別の端末で同じ店舗IDが使用されています。一覧を再読み込みしてください", 409);
            tx.set(key, row ? { company: row.company, panels: row.panels, payments: row.payments } : { deleted: true });
          });
          return json({ ok: true });
        }
      }
      if (path[0] === "admin" && path[1] === "stores" && path[2]) {
        const sid = id(path[2]),
          c = await manageable(req, sid),
          at = new Date(now()).toISOString();
        if (path[3] === "production-requests" && path.length === 7 && path[5] === "photo" &&
            ["GET","PUT"].includes(method)) {
          const requestId = path[4], slot = Number(path[6]);
          if (!/^REQ_(?:[0-9]{6}|[a-f0-9-]{36})$/.test(requestId) ||
              !/^[1-6]$/.test(path[6])) fail("写真の指定が不正です");
          const key = "map_production_requests/" + sid + "_" + requestId;
          const row = await repo.get(key);
          if (!row?.req?.images?.some(image => image.slot === slot)) fail("依頼の写真欄が見つかりません",404);
          if (!productionPhotoStorage) fail("画像保存は準備中です",503);
          const object = "production-requests/" + sid + "/" + requestId + "/" + slot + ".jpg";
          if (method === "GET") {
            const media = await productionPhotoStorage(object);
            if (!media.ok) fail("画像が保存されていません",404);
            return new Response(media.body,{headers:{"Content-Type":"image/jpeg","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
          }
          const bytes = Buffer.from(await req.arrayBuffer());
          if (bytes.length < 4 || bytes.length > 900000 || bytes[0]!==255 || bytes[1]!==216 || bytes[2]!==255)
            fail("JPEG画像を確認してください",422);
          await productionPhotoStorage(object,bytes);
          await repo.atomic(async tx => {
            const current = await tx.get(key);
            if (!current?.req) fail("依頼が見つかりません", 404);
            tx.set(key,{...current,req:{...current.req,images:current.req.images.map(image =>
              image.slot===slot ? {...image,photoSaved:true} : image)}});
          });
          return json({ok:true});
        }
        if (path[3] === "production-requests" && path.length === 5 && method === "PUT") {
          const requestId = path[4];
          if (!/^REQ_(?:[0-9]{6}|[a-f0-9-]{36})$/.test(requestId)) fail("依頼IDが不正です");
          const input = await req.json();
          const record = await repo.get("stores/" + sid);
          if (!record) fail("設置店台帳に店舗がありません", 404);
          const str = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";
          const website = safeUrl(input?.hp_url) || "";
          const google = safeUrl(input?.google_url) || "";
          const sns = str(input?.sns_url, 3000).split(/\r?\n/).map(value => safeUrl(value)).filter(Boolean).join("\n");
          if (!website && !google && !sns) fail("公式サイト・Google・SNSのURLを入力してください");
          const created = new Date(input.created_at);
          const createdAt = Number.isFinite(created.getTime()) ? created.toISOString() : at;
          const request = {
            id: requestId, type: "self", date: createdAt, created_at: createdAt, status: "依頼受付済み",
            hp_url: website, google_url: google, sns_url: sns,
            theme: str(input.theme, 150), video_wish: str(input.video_wish, 3000),
            description: [website, google, sns].filter(Boolean).join("\n"),
            images: (Array.isArray(input.images) ? input.images : []).slice(0, 6).map((image, index) => ({
              slot: Number.isInteger(image?.slot) && image.slot >= 1 && image.slot <= 6 ? image.slot : index + 1, fileName: str(image?.fileName, 200), comment: str(image?.comment, 500),
            })),
          };
          const key = "map_production_requests/" + sid + "_" + requestId;
          const snsList = sns ? sns.split(/\r?\n/).filter(Boolean).slice(0, 20) : [];
          await repo.atomic(async tx => {
            if (await tx.get(key)) return;
            tx.set(key, { shopId: sid, shopName: str(record.name || record.store_name, 200) || sid, req: request });
            const settingKey = "map_store_settings/" + sid;
            const currentSetting = await tx.get(settingKey);
            if (currentSetting && currentSetting.sourceCollection === "stores") {
              tx.set(settingKey, {
                ...currentSetting,
                ...(website ? { profileWebsite: website } : {}),
                ...(google ? { googleMapsUrl: google } : {}),
                ...(snsList.length ? { socialLinks: snsList } : {}),
              });
            }
          });
          return json({ ok: true });
        }
        if (path[3] === "deliveries") {
          const collection = "map_company_deliveries/" + sid + "/items";
          if (method === "GET" && path.length === 4) {
            const after = u.searchParams.get("after") || "";
            if (after) id(after);
            const rows = await repo.list(collection, { limit: 51, after });
            return json({ rows: rows.slice(0, 50), next: rows.length > 50 ? rows[49].id : null });
          }
          if (path.length === 5 && ["PUT", "DELETE"].includes(method)) {
            if (!isAdmin(c)) fail("運営管理者のみ操作できます", 403);
            const deliveryId = id(path[4]);
            if (!/^DELIV_[0-9a-f-]{36}$/.test(deliveryId)) fail("納品IDが不正です");
            const body = method === "PUT" ? await req.json() : null;
            let delivery;
            if (body) {
              let url;
              try { url = new URL(body.videoSrc); } catch { fail("納品動画のURLが不正です"); }
              const object = "stores/" + sid + "/deliveries/" + deliveryId + ".mp4";
              if (url.origin !== "https://firebasestorage.googleapis.com" ||
                  decodeURIComponent(url.pathname) !== "/v0/b/goengirl-95ce6.firebasestorage.app/o/" + object ||
                  !url.searchParams.get("token")) fail("対象店舗の納品MP4を指定してください");
              delivery = Object.fromEntries(["title", "caption", "hashtags", "targetShop", "targetSns", "deliveryDate"]
                .map(key => [key, String(body[key] || "").slice(0, 4000)]));
              delivery.videoSrc = url.href;
              delivery.type = body.type === "neighbor" ? "neighbor" : "self";
              delivery.posted = false;
            }
            await repo.atomic(async tx => {
              const key = collection + "/" + deliveryId;
              const old = await tx.get(key);
              if (delivery && old?.deleted) fail("削除済みの納品です", 409);
              if (!delivery || !old) tx.set(key, delivery || { deleted: true });
            });
            return json({ ok: true });
          }
        }
        if (path.length === 4 && path[3] === "referral-location" &&
            ["GET", "POST"].includes(method)) {
          if (!isAdmin(c)) fail("運営管理者のみ操作できます", 403);
          const settingPath = "map_store_settings/" + sid;
          if (method === "GET") {
            const setting = await repo.get(settingPath);
            return json({
              latitude: setting?.latitude ?? null,
              longitude: setting?.longitude ?? null,
              published: setting?.status === "published" && setting.mapMarkerHidden !== true &&
                Number.isFinite(setting.latitude) && Number.isFinite(setting.longitude),
            });
          }
          const { latitude, longitude, published, resolvedAddress } = await req.json();
          const noCoordinates = latitude == null && longitude == null;
          if (typeof published !== "boolean" || ((published || !noCoordinates) &&
              (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
               !Number.isFinite(longitude) || Math.abs(longitude) > 180))) fail("緯度・経度と公開状態を確認してください", 422);
          await repo.atomic(async tx => {
            const old = await tx.get(settingPath);
            const master = await tx.get("shared_network_spots/master");
            const record = await tx.get("shared_network_spots/" + sid) ||
              master?.spots?.find(spot => spot.spot_id === sid);
            if (!record || master?.deleted_ids?.includes(sid)) fail("紹介先台帳に店舗がありません", 404);
            if (resolvedAddress !== undefined && resolvedAddress !== record.address)
              fail("登録住所が変わりました。台帳を再読み込みしてください", 409);
            if (old && (old.storeType !== "referral" || old.sourceCollection !== "shared_network_spots"))
              fail("紹介店を選択してください", 409);
            if (published && (record.network_status !== "ACTIVE" || record.url_usage_consent !== true ||
                ["paused", "deleted"].includes(old?.status)))
              fail("掲載に同意した有効な紹介店を選択してください", 409);
            tx.set(settingPath, {
              ...(old || { sourceCollection: "shared_network_spots", storeType: "referral", videoCount: 0 }),
              ...(!noCoordinates ? { latitude, longitude } : {}),
              region: REGIONS.find(region => String(record.address || "").startsWith(region)) || old?.region || "",
              status: published ? "published" : old?.status || "draft",
              mapMarkerHidden: !published,
            });
          });
          return json({ ok: true });
        }
        if (method === "GET" && path.length === 3) {
          const s = await getStore(sid);
          return json({
            ...s,
            canonical: undefined,
            qrHash: undefined,
            panelHash: undefined,
            panelObject: undefined,
            qrActive: !!s.qrHash,
            panelReady: !!s.panelHash,
          });
        }
        if (method === "POST" && path.length === 4 && path[3] === "panel-profile") {
          const body = await req.json();
          const entrance = safeEntrancePhoto(body.entrance, sid);
          const portrait = safeEntrancePhoto(body.entrancePortrait, sid);
          const googleMaps = safeUrl(body.googleMaps || body.googleUrl || body.google_url);
          if (body.entrancePortrait && !portrait) fail("縦長の正面入口写真の保存先を確認してください");
          if (body.entrance && !entrance) fail("正面入口写真の保存先を確認してください");
          await repo.atomic(async tx => {
            const settingPath = "map_store_settings/" + sid;
            const old = await tx.get(settingPath);
            const record = await tx.get("stores/" + sid);
            if (!record || (old && old.sourceCollection !== "stores")) fail("設置店台帳に店舗がありません", 404);
            if (!old && !isAdmin(c)) fail("運営による店舗設定が必要です", 403);
            tx.set(settingPath, {
              ...(old || { sourceCollection: "stores", storeType: "panel", status: "draft", videoCount: 0 }),
              ...(entrance ? { entrancePhoto: entrance } : {}),
              ...(portrait ? { entrancePhotoPortrait: portrait } : {}),
              ...(body.description ? { publicDescription: String(body.description).slice(0, 1000) } : {}),
              ...(safeUrl(body.website) ? { profileWebsite: safeUrl(body.website) } : {}),
              ...(googleMaps ? { googleMapsUrl: googleMaps } : {}),
              ...(Array.isArray(body.sns) && body.sns.some(value => safeUrl(value)) ?
                { socialLinks: body.sns.slice(0, 20).map(value => safeUrl(value)).filter(Boolean) } : {}),
            });
          });
          return json({ ok: true });
        }
        if (method === "PUT" && path.length === 3) {
          const body = await req.json(),
            admin = isAdmin(c);
          return json(
            await repo.atomic(async (tx) => {
              const old = await tx.get("map_store_settings/" + sid);
              if (!old && !admin) fail("運営による登録が必要です", 403);
              const source = admin
                ? body.sourceCollection
                : old.sourceCollection;
              if (!["stores", "shared_network_spots"].includes(source))
                fail("既存台帳を選択してください");
              const record = await tx.get(source + "/" + sid),
                master =
                  source === "shared_network_spots"
                    ? await tx.get(source + "/master")
                    : null;
              if (
                master?.deleted_ids?.includes(sid) ||
                (!record &&
                  !(master?.spots || []).find((s) => s.spot_id === sid))
              )
                fail("既存台帳に店舗がありません", 404);
              const value = {
                ...(old || { videoCount: 0 }),
                sourceCollection: source,
                storeType: admin ? body.storeType : old.storeType,
                status: admin ? body.status : old.status,
                latitude: Number(body.latitude),
                longitude: Number(body.longitude),
                region: String(body.region || ""),
                publicDescription: String(body.publicDescription || "").slice(
                  0,
                  4000,
                ),
                publicPhone: String(body.publicPhone || "").slice(0, 50),
                businessHours: String(body.businessHours || "").slice(0, 200),
                closedDays: String(body.closedDays || "").slice(0, 200),
                mainImageUrl: String(body.mainImageUrl || ""),
                characterIconUrl: admin
                  ? String(body.characterIconUrl || "")
                  : old.characterIconUrl,
                characterName: admin
                  ? String(body.characterName || "").slice(0, 80)
                  : old.characterName,
                wallpaperUrl: admin && Object.hasOwn(body, "wallpaperUrl")
                  ? safeWallpaperUrl(body.wallpaperUrl)
                  : old?.wallpaperUrl || "",
                logoUrl: String(body.logoUrl || ""),
                reservationUrl: String(body.reservationUrl || ""),
                galleryImages: Array.isArray(body.galleryImages)
                  ? body.galleryImages.slice(0, 20)
                  : [],
                socialLinks: Array.isArray(body.socialLinks)
                  ? body.socialLinks.slice(0, 8)
                  : [],
                features: Array.isArray(body.features)
                  ? body.features
                      .slice(0, 8)
                      .map((x) => String(x).slice(0, 180))
                  : [],
                access: String(body.access || "").slice(0, 1000),
                updatedAt: at,
              };
              if (
                !["panel", "referral"].includes(value.storeType) ||
                !["draft", "published", "paused"].includes(value.status) ||
                !Number.isFinite(value.latitude) ||
                Math.abs(value.latitude) > 90 ||
                !Number.isFinite(value.longitude) ||
                Math.abs(value.longitude) > 180
              )
                fail("区分・公開状態・座標を確認してください");
              if (admin) {
                if (body.wallpaperUrl && !value.wallpaperUrl) fail("ご縁ガールサイトの画像URLを指定してください");
                value.checkinEnabled = body.checkinEnabled === true;
                value.radius = Math.max(
                  10,
                  Math.min(Number(body.radius) || 100, 250),
                );
                value.maxAccuracy = Math.max(
                  5,
                  Math.min(Number(body.maxAccuracy) || 100, 150),
                );
              }
              if (
                old?.storeType === "panel" &&
                value.storeType === "referral" &&
                old.videoCount > 3 &&
                body.downgradeAcknowledged !== true
              )
                fail(
                  "3本超の動画は削除しません。表示方針を確認してから区分変更してください",
                  409,
                );
              if (
                old?.storeType === "panel" &&
                value.storeType === "referral" &&
                old.videoCount > 3
              ) {
                value.status = "paused";
                value.reviewRequired = true;
              }
              tx.set("map_store_settings/" + sid, value);
              await audit(tx, c, "update_settings", sid, at);
              return { ok: true, storeId: sid, status: value.status };
            }),
          );
        }
        if (method === "GET" && path[3] === "videos") {
          const after = u.searchParams.get("after") || "";
          if (after) id(after);
          const s = await getStore(sid),
            rows = await repo.list("map_store_settings/" + sid + "/videos", {
              limit: 21,
              after,
            });
          return json({
            videos: rows.slice(0, 20).filter((v) => v.status === "published"),
            next: rows.length > 20 ? rows[19].id : null,
            limitPolicy: s.storeType === "referral" ? 3 : null,
          });
        }
        if (method === "POST" && path[3] === "owners") {
          if (!isAdmin(c)) fail("運営管理者のみ操作できます", 403);
          const body = await req.json(),
            uid = id(body.uid);
          await repo.atomic(async (tx) => {
            const setting = await tx.get("map_store_settings/" + sid),
              binding = (await tx.get("map_store_owners/" + uid)) || {
                storeIds: [],
              };
            if (!setting) fail("店舗を先に登録してください", 404);
            const ids = new Set(binding.storeIds),
              denied = new Set(binding.deniedStoreIds || []);
            if (body.enabled === true) {
              ids.add(sid);
              denied.delete(sid);
            } else {
              ids.delete(sid);
              denied.add(sid);
            }
            tx.set("map_store_owners/" + uid, {
              storeIds: [...ids],
              deniedStoreIds: [...denied],
              updatedAt: at,
            });
            await audit(
              tx,
              c,
              body.enabled === true
                ? "grant_store_editor"
                : "revoke_store_editor",
              sid,
              at,
            );
          });
          return json({ ok: true });
        }
        if (method === "POST" && path[3] === "qr-mail") {
          if (!isAdmin(c)) fail("運営管理者のみ操作できます", 403);
          const { confirmedEmail } = await req.json();
          return json(await queueReferralMail(repo, sid, referralMailCollection, confirmedEmail, encodeReferralQr));
        }
        if (method === "POST" && path[3] === "qr") {
          if (!isAdmin(c)) fail("運営管理者のみ操作できます", 403);
          const token = randomBytes(32).toString("hex"),
            body = await req.json();
          await repo.atomic(async (tx) => {
            const s = await tx.get("map_store_settings/" + sid);
            if (!s || s.storeType !== "referral")
              fail("紹介店を指定してください");
            tx.set("map_store_settings/" + sid, {
              ...s,
              qrHash: body.disable ? "" : hash(token),
            });
            await audit(
              tx,
              c,
              body.disable ? "disable_qr" : "rotate_qr",
              sid,
              at,
            );
          });
          return json(
            body.disable
              ? { disabled: true }
              : {
                  url:
                    "https://goengirl.com/goen-map/store.html?id=" +
                    sid +
                    "#qr=" +
                    token,
                },
          );
        }
        if (method === "POST" && path[3] === "panel-image" && path.length === 4) {
          if (!isAdmin(c)) fail("運営管理者のみ操作できます", 403);
          if (!panelWriter) fail("非公開パネル保管先が未設定です", 503);
          const body = await req.json();
          const match = typeof body.image === "string" && body.image.length <= 1200000 &&
            /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/]+={0,2})$/.exec(body.image);
          if (!match) fail("JPEGまたはPNGの画像を選択してください");
          const bytes = Buffer.from(match[2], "base64");
          const magic = match[1] === "image/png" ? "89504e470d0a1a0a" : "ffd8ff";
          if (bytes.length < 32 || !bytes.toString("hex", 0, 8).startsWith(magic))
            fail("画像形式を確認してください");
          const regions = body.logoRegions ?? [];
          if (!Array.isArray(regions) || (regions.length !== 0 && regions.length !== 2) || regions.some(r =>
            !Array.isArray(r) || r.length !== 4 || !r.every(Number.isFinite) ||
            r[0] < 0 || r[1] < 0 || r[2] < .02 || r[3] < .02 ||
            r[0]+r[2] > 1 || r[1]+r[3] > 1))
            fail("店舗ロゴとご縁ガールロゴの範囲を指定してください");
          const [a,b] = regions;
          if (a && b && a[0] < b[0]+b[2] && b[0] < a[0]+a[2] &&
              a[1] < b[1]+b[3] && b[1] < a[1]+a[3])
            fail("二つのロゴ範囲が重ならないよう指定してください");
          const current = await repo.get("map_store_settings/" + sid);
          const registration = body.registration;
          const company = /^C[0-9]+$/.test(sid) && registration &&
            Object.fromEntries(["name", "address", "category"].map(key => [
              key, typeof registration[key] === "string" ? registration[key].trim().slice(0, 300) : "",
            ]));
          async function verifyRegistration(reader, store) {
            const ledger = company ? await reader.get("admin_company_ledger/" + sid) : null;
            if (ledger?.deleted) fail("削除済みの店舗IDです", 409);
            const expectedName = ledger?.company?.name || store?.name;
            if (company?.name && expectedName && expectedName.trim() !== company.name)
              fail("店舗IDと店舗名が一致しません。台帳を再読み込みしてください", 409);
          }
          const record = await repo.get("stores/" + sid);
          if (current && current.storeType !== "panel") fail("設置店を指定してください", 409);
          if (!record && !current && !(company?.name && company.address && company.category))
            fail("店舗情報を入力してから完成パネルを登録してください", 409);
          await verifyRegistration(repo, record);
          const {object,digest} = await panelWriter(sid, bytes, match[1]);
          await repo.atomic(async tx => {
            const settings = await tx.get("map_store_settings/" + sid);
            if (settings && settings.storeType !== "panel") fail("設置店設定が変更されました", 409);
            const savedStore = await tx.get("stores/" + sid);
            await verifyRegistration(tx, savedStore);
            if (!settings && !savedStore) {
              if (!(company?.name && company.address && company.category)) fail("店舗台帳に店舗がありません", 409);
              tx.set("stores/" + sid, company);
            }
            tx.set("map_store_settings/" + sid, {
              ...(settings || { sourceCollection: "stores", storeType: "panel", status: "draft", videoCount: 0 }),
              panelObject: object, panelHash: digest, logoRegions: regions,
            });
            await audit(tx, c, "register_panel_reference", sid, at);
          });
          return json({ok: true, panelReady: true});
        }
        if (method === "POST" && path[3] === "panel") {
          if (!isAdmin(c)) fail("運営管理者のみ操作できます", 403);
          const b = await req.json();
          if (
            !/^panels\/[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/.test(b.object || "") ||
            !b.object.startsWith("panels/" + sid + "/") ||
            !/^[a-f0-9]{64}$/.test(b.sha256 || "") ||
            !Array.isArray(b.logoRegions) ||
            b.logoRegions.length < 2 ||
            b.logoRegions.some(
              (r) =>
                !Array.isArray(r) ||
                r.length !== 4 ||
                !r.every(Number.isFinite) ||
                r.some((v) => v < 0 || v > 1) ||
                r[0] + r[2] > 1 ||
                r[1] + r[3] > 1 ||
                r[2] <= 0 ||
                r[3] <= 0,
            )
          )
            fail(
              "非公開パネルの保存先・SHA256・店舗と公式ロゴの範囲が必要です",
            );
          await repo.atomic(async (tx) => {
            const s = await tx.get("map_store_settings/" + sid);
            if (!s || s.storeType !== "panel")
              fail("ご縁ガール設置店を指定してください");
            tx.set("map_store_settings/" + sid, {
              ...s,
              panelObject: b.object,
              panelHash: b.sha256,
              logoRegions: b.logoRegions,
            });
            await audit(tx, c, "register_panel_reference", sid, at);
          });
          return json({ ok: true });
        }
        if (
          path[3] === "videos" &&
          ["POST", "PUT", "DELETE"].includes(method)
        ) {
          const vid = path[4] ? id(path[4]) : randomBytes(16).toString("hex"),
            body = method === "DELETE" ? null : videoInput(await req.json(), sid);
          return json(
            await repo.atomic(async (tx) => {
              const s = await tx.get("map_store_settings/" + sid),
                vpath = "map_store_settings/" + sid + "/videos/" + vid,
                old = await tx.get(vpath);
              if (!s) fail("店舗を先に登録してください");
              const was = old?.status === "published",
                will = method !== "DELETE",
                count =
                  (s.videoCount || 0) +
                  (will && !was ? 1 : !will && was ? -1 : 0);
              if (s.storeType === "referral" && will && !was && count > 3)
                fail("紹介店の動画は最大3本です", 409);
              if (method === "PUT" && !old) fail("動画がありません", 404);
              tx.set(
                vpath,
                will
                  ? {
                      ...body,
                      publishedAt: old?.publishedAt || at,
                      updatedAt: at,
                    }
                  : { ...old, status: "deleted", updatedAt: at },
              );
              tx.set("map_store_settings/" + sid, { ...s, videoCount: count });
              await audit(tx, c, method.toLowerCase() + "_video", sid, at);
              return { id: vid, videoCount: count };
            }),
          );
        }
      }
      if (method === "POST" && path[0] === "checkin") {
        const c = await actor(req);
        if (!checkinsEnabled)
          fail("チェックインは現地検証が完了するまで停止中です", 503);
        const body = await req.json(),
          directPanel = body.storeId === undefined,
          sid = directPanel ? null : id(body.storeId),
          store = directPanel ? null : await getStore(sid);
        if (!directPanel && !publicStore(store, { allowQrOnly: true })) fail("店舗は公開されていません", 404);
        const at = now(),
          rateId = hash(c.sub + "|" + Math.floor(at / 60000));
        await repo.atomic(async (tx) => {
          const p = "map_rate_limits/" + rateId,
            r = (await tx.get(p)) || { count: 0 };
          if (r.count >= 6) fail("しばらく待ってから操作してください", 429);
          tx.set(p, {
            count: r.count + 1,
            expiresAt: new Date(at + 3600000).toISOString(),
          });
        });
        if (directPanel) {
          if (!panelVerifier) fail("パネル認識は準備中です", 503);
          if (typeof body.image !== "string" || body.image.length > 1200000)
            fail("撮影画像のサイズを確認してください", 413);
          const gps = body.gps;
          validateGps(gps, gps || {}, at);
          const candidates = (await allSettings())
            .filter(setting => setting.storeType === "panel" &&
              setting.status === "published" && setting.checkinEnabled &&
              setting.panelObject && setting.panelHash && safeWallpaperUrl(setting.wallpaperUrl) &&
              Number.isFinite(setting.latitude) && Number.isFinite(setting.longitude) &&
              gps.accuracy <= Math.min(setting.maxAccuracy || 100, 150) &&
              distance(gps, setting) <= Math.min(setting.radius || 100, 250))
            .sort((a, b) => distance(gps, a) - distance(gps, b));
          if (!candidates.length) fail("付近にチェックイン可能な設置店が見つかりません", 422);
          for (const candidate of candidates.slice(0, 3)) {
            const nearby = await canonical(repo, candidate.id);
            if (!publicStore(nearby) || !nearby.checkinEnabled || nearby.panelHash !== candidate.panelHash) continue;
            validateGps(gps, nearby, at);
            if (!(await panelVerifier(body.image, nearby)).verified) continue;
            return json(await award(repo, {
              uid: c.sub, storeId: candidate.id, method: "panel", now: at, expectedHash: nearby.panelHash,
            }));
          }
          fail("パネルを確認できません。店頭で全体とロゴを撮影し直してください", 422);
        }
        if (store.storeType === "referral") {
          if (!qrMatches(body.qrToken, store.qrHash))
            fail("QRコードが無効です。店頭のコードを読み取ってください", 403);
          return json(
            await award(repo, {
              uid: c.sub,
              storeId: sid,
              method: "qr",
              now: at,
              expectedHash: store.qrHash,
            }),
          );
        }
        validateGps(body.gps, store, at);
        if (!safeWallpaperUrl(store.wallpaperUrl)) fail("この店舗のチェックイン特典の壁紙は準備中です", 409);
        if (!panelVerifier || !store.panelObject || !store.panelHash)
          fail("認識用パネルの準備ができていません", 503);
        if (typeof body.image !== "string" || body.image.length > 1200000)
          fail("撮影画像のサイズを確認してください", 413);
        const result = await panelVerifier(body.image, store);
        if (!result.verified)
          fail(
            "パネルを確認できません。明るい場所で全体とロゴを撮影してください",
            422,
          );
        return json(
          await award(repo, {
            uid: c.sub,
            storeId: sid,
            method: "panel",
            now: at,
            expectedHash: store.panelHash,
          }),
        );
      }
      return json({ error: "APIが見つかりません" }, 404);
    } catch (e) {
      return json(
        {
          error: e.status
            ? e.message
            : "処理に失敗しました。時間をおいてお試しください。",
          code: e.status || 500,
        },
        e.status || 500,
      );
    }
  };
}
