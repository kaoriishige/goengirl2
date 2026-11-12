import fs from 'node:fs';
import path from 'node:path';
import { verifyAdminToken } from '../edge-functions/admin-access.mjs';

const GRAPH_VERSION = process.env.INSTAGRAM_GRAPH_VERSION || 'v21.0';
const GRAPH_BASE_URL = `https://graph.facebook.com/${GRAPH_VERSION}`;
const HISTORY_FILE_PATH = path.resolve(process.cwd(), 'video_pipeline/registry/instagram_publish_history.json');

let memoryHistoryFallback = [];

function extractAdminToken(request) {
  const auth = request.headers.get('authorization');
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7).trim();
  const cookieHeader = request.headers.get('cookie') || '';
  const match = cookieHeader
    .split(';')
    .map(c => c.trim())
    .find(c => c.startsWith('__Secure-goen_admin='));
  return match ? match.slice('__Secure-goen_admin='.length) : '';
}

function isLocalhostRequest(request) {
  try {
    const u = new URL(request.url);
    return ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  } catch (_) {
    return false;
  }
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

/**
 * Instagram ユーザーネーム（コラボ招待用）を正規化する
 * Graph API の collaborators パラメータは「@なし」のユーザーネーム配列（最大3件）を要求する
 */
export function normalizeInstagramCollaborators(rawInput) {
  const list = Array.isArray(rawInput)
    ? rawInput
    : String(rawInput || '')
        .split(/[\s,、]+/)
        .filter(Boolean);

  const normalized = [];
  for (const item of list) {
    let val = String(item || '').trim();
    if (!val) continue;
    val = val.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '');
    val = val.split(/[/?#]/)[0].trim();
    val = val.replace(/^@+/, '').trim();
    if (!val) continue;
    if (['p', 'reel', 'reels', 'stories', 'explore', 'accounts'].includes(val.toLowerCase())) {
      continue;
    }
    if (/^[a-zA-Z0-9._]{1,30}$/.test(val) && !normalized.includes(val)) {
      normalized.push(val);
    }
  }
  return normalized.slice(0, 3);
}

/**
 * 公開用動画URLを正規化する（相対パスの場合は本番オリジン https://goengirl.com を補完）
 */
function resolvePublicVideoUrl(rawUrl) {
  const val = String(rawUrl || '').trim();
  if (!val) return '';
  if (/^https?:\/\//i.test(val)) return val;
  if (val.startsWith('/')) return `https://goengirl.com${val}`;
  return `https://goengirl.com/${val}`;
}

function readPublishHistory() {
  try {
    if (fs.existsSync(HISTORY_FILE_PATH)) {
      const data = JSON.parse(fs.readFileSync(HISTORY_FILE_PATH, 'utf8'));
      if (Array.isArray(data)) return data;
    }
  } catch (_) {}
  return memoryHistoryFallback;
}

function appendPublishHistory(entry) {
  const current = readPublishHistory();
  const next = [entry, ...current].slice(0, 100);
  memoryHistoryFallback = next;
  try {
    const dir = path.dirname(HISTORY_FILE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(HISTORY_FILE_PATH, JSON.stringify(next, null, 2), 'utf8');
  } catch (_) {
    // Netlify 等の Read-only 環境ではメモリフォールバックで保持
  }
  return entry;
}

function resolveCredentials(payload = {}) {
  const igUserId = String(
    payload.igUserIdOverride ||
      process.env.INSTAGRAM_IG_USER_ID ||
      process.env.IG_USER_ID ||
      ''
  ).trim();
  const accessToken = String(
    payload.accessTokenOverride ||
      process.env.INSTAGRAM_ACCESS_TOKEN ||
      process.env.IG_ACCESS_TOKEN ||
      ''
  ).trim();
  return {
    igUserId,
    accessToken,
    configured: Boolean(igUserId && accessToken),
    fromEnv: Boolean(
      (process.env.INSTAGRAM_IG_USER_ID || process.env.IG_USER_ID) &&
        (process.env.INSTAGRAM_ACCESS_TOKEN || process.env.IG_ACCESS_TOKEN)
    )
  };
}

async function fetchIgAccountProfile(igUserId, accessToken) {
  const endpoint = `${GRAPH_BASE_URL}/${encodeURIComponent(igUserId)}?fields=id,username,name,profile_picture_url,followers_count,media_count&access_token=${encodeURIComponent(accessToken)}`;
  const res = await fetch(endpoint, { method: 'GET' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const errMsg = data.error?.message || `Instagram Graph API エラー (HTTP ${res.status})`;
    const err = new Error(errMsg);
    err.status = res.status || 400;
    err.graphError = data.error || null;
    throw err;
  }
  return data;
}

/**
 * Step 1: リール動画＋共同投稿者（collaborators）メディアコンテナの作成
 */
async function createReelContainer({
  igUserId,
  accessToken,
  videoUrl,
  caption,
  collaborators,
  shareToFeed = true,
  thumbOffsetMs
}) {
  const endpoint = `${GRAPH_BASE_URL}/${encodeURIComponent(igUserId)}/media`;
  const bodyObj = {
    media_type: 'REELS',
    video_url: videoUrl,
    caption: caption || '',
    share_to_feed: shareToFeed !== false,
    access_token: accessToken
  };

  if (Array.isArray(collaborators) && collaborators.length > 0) {
    bodyObj.collaborators = collaborators;
  }
  if (Number.isFinite(Number(thumbOffsetMs)) && Number(thumbOffsetMs) >= 0) {
    bodyObj.thumb_offset = Number(thumbOffsetMs);
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bodyObj)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error || !data.id) {
    const errMsg = data.error?.message || `メディアコンテナの作成に失敗しました (HTTP ${res.status})`;
    const err = new Error(errMsg);
    err.status = res.status || 400;
    err.graphError = data.error || null;
    throw err;
  }
  return { creationId: data.id };
}

/**
 * Step 2: メディアコンテナのエンコードステータス確認
 */
async function checkContainerStatus({ creationId, accessToken }) {
  const endpoint = `${GRAPH_BASE_URL}/${encodeURIComponent(creationId)}?fields=id,status_code,status&access_token=${encodeURIComponent(accessToken)}`;
  const res = await fetch(endpoint, { method: 'GET' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const errMsg = data.error?.message || `コンテナステータスの取得に失敗しました (HTTP ${res.status})`;
    const err = new Error(errMsg);
    err.status = res.status || 400;
    err.graphError = data.error || null;
    throw err;
  }
  return {
    creationId: data.id || creationId,
    statusCode: data.status_code || 'IN_PROGRESS',
    statusDetail: data.status || ''
  };
}

/**
 * Step 3: メディアコンテナの公開（リール動画投稿＋コラボ招待の自動送信）
 */
async function publishReelContainer({ igUserId, accessToken, creationId }) {
  const endpoint = `${GRAPH_BASE_URL}/${encodeURIComponent(igUserId)}/media_publish`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      creation_id: creationId,
      access_token: accessToken
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error || !data.id) {
    const errMsg = data.error?.message || `リール動画の公開処理に失敗しました (HTTP ${res.status})`;
    const err = new Error(errMsg);
    err.status = res.status || 400;
    err.graphError = data.error || null;
    throw err;
  }

  const mediaId = data.id;
  let permalink = '';
  let shortcode = '';
  try {
    const mediaRes = await fetch(
      `${GRAPH_BASE_URL}/${encodeURIComponent(mediaId)}?fields=id,permalink,shortcode,timestamp&access_token=${encodeURIComponent(accessToken)}`
    );
    const mediaData = await mediaRes.json().catch(() => ({}));
    permalink = mediaData.permalink || '';
    shortcode = mediaData.shortcode || '';
  } catch (_) {}

  return { mediaId, permalink, shortcode };
}

export default async function handler(request) {
  const url = new URL(request.url);
  const action = url.searchParams.get('action') || (request.method === 'GET' ? 'status' : '');

  // 管理者認証チェック
  let adminEmail = 'admin@local';
  const token = extractAdminToken(request);
  const localAdminFlag = request.headers.get('x-goen-admin-auth');
  if (token) {
    try {
      const claims = await verifyAdminToken(token);
      adminEmail = claims.email || claims.sub;
    } catch (_) {
      if (!isLocalhostRequest(request) || localAdminFlag !== 'local-verified-admin') {
        return jsonResponse({ error: '認証済み管理者のGoogleログイン権限が必要です。' }, 401);
      }
    }
  } else if (!isLocalhostRequest(request) || localAdminFlag !== 'local-verified-admin') {
    return jsonResponse({ error: '認証済み管理者のGoogleログイン権限が必要です。' }, 401);
  }

  try {
    if (request.method === 'GET') {
      const creds = resolveCredentials();
      let account = null;
      let connectionError = null;
      if (creds.configured) {
        try {
          account = await fetchIgAccountProfile(creds.igUserId, creds.accessToken);
        } catch (err) {
          connectionError = err.message;
        }
      }
      return jsonResponse({
        configured: creds.configured,
        fromEnv: creds.fromEnv,
        igUserId: creds.igUserId ? `${creds.igUserId.slice(0, 6)}...` : '',
        graphVersion: GRAPH_VERSION,
        account,
        connectionError,
        history: readPublishHistory()
      });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method Not Allowed' }, 405);
    }

    const bodyText = await request.text();
    if (bodyText.length > 200000) {
      return jsonResponse({ error: 'リクエストサイズが大きすぎます。' }, 413);
    }
    const payload = bodyText ? JSON.parse(bodyText) : {};
    const postAction = payload.action || action;
    const creds = resolveCredentials(payload);

    // 1. トークン・アカウント接続テスト
    if (postAction === 'verify_token') {
      if (!creds.configured) {
        return jsonResponse(
          {
            error:
              'Instagram ビジネスアカウントID (INSTAGRAM_IG_USER_ID) と アクセストークン (INSTAGRAM_ACCESS_TOKEN) を指定してください。'
          },
          400
        );
      }
      const account = await fetchIgAccountProfile(creds.igUserId, creds.accessToken);
      return jsonResponse({
        ok: true,
        account,
        graphVersion: GRAPH_VERSION
      });
    }

    // 2. コンテナ作成（または ドライラン検証）
    if (postAction === 'create_container' || postAction === 'publish_reel') {
      const resolvedVideoUrl = resolvePublicVideoUrl(payload.videoUrl);
      const collaborators = normalizeInstagramCollaborators(payload.collaborators);
      const caption = String(payload.caption || '').trim();
      const storeName = String(payload.storeName || '対象店舗').trim();
      const spotId = String(payload.spotId || '').trim();
      const shareToFeed = payload.shareToFeed !== false;
      const isDryRun = Boolean(payload.dryRun) || !creds.configured;

      if (!resolvedVideoUrl) {
        return jsonResponse({ error: '公開するリール動画のURL（MP4）を指定してください。' }, 400);
      }

      // ドライラン（または環境変数未設定時のシミュレーション検証モード）
      if (isDryRun) {
        const simulatedCreationId = `SIM_CONTAINER_${Date.now()}`;
        const simulatedMediaId = `SIM_MEDIA_${Date.now()}`;
        const simulatedRecord = appendPublishHistory({
          id: `IGPUB_${Date.now()}`,
          mode: 'DRY_RUN',
          storeName,
          spotId,
          videoUrl: resolvedVideoUrl,
          captionPreview: caption.slice(0, 140),
          collaborators,
          shareToFeed,
          creationId: simulatedCreationId,
          mediaId: simulatedMediaId,
          permalink: collaborators[0]
            ? `https://www.instagram.com/${collaborators[0]}/`
            : 'https://www.instagram.com/',
          status: 'SIMULATED_OK',
          publishedBy: adminEmail,
          createdAt: new Date().toISOString()
        });

        return jsonResponse({
          ok: true,
          mode: 'DRY_RUN',
          configured: creds.configured,
          message: creds.configured
            ? 'ドライラン検証が完了しました（Instagram Graph API 送信ペイロード正常）。'
            : 'APIペイロード検証・共同投稿シミュレーションが完了しました（本番自動投稿を行うには INSTAGRAM_IG_USER_ID と INSTAGRAM_ACCESS_TOKEN を設定してください）。',
          requestPreview: {
            endpoint: `${GRAPH_BASE_URL}/${creds.igUserId || '{IG_USER_ID}'}/media`,
            payload: {
              media_type: 'REELS',
              video_url: resolvedVideoUrl,
              caption,
              share_to_feed: shareToFeed,
              collaborators
            }
          },
          record: simulatedRecord
        });
      }

      // 本番 Graph API: Step 1 コンテナ作成
      const { creationId } = await createReelContainer({
        igUserId: creds.igUserId,
        accessToken: creds.accessToken,
        videoUrl: resolvedVideoUrl,
        caption,
        collaborators,
        shareToFeed,
        thumbOffsetMs: payload.thumbOffsetMs
      });

      if (postAction === 'create_container') {
        return jsonResponse({
          ok: true,
          mode: 'LIVE',
          step: 'CONTAINER_CREATED',
          creationId,
          collaborators,
          videoUrl: resolvedVideoUrl
        });
      }

      // publish_reel 一括実行モード: 短時間ポーリングして FINISHED なら即公開
      let statusResult = { statusCode: 'IN_PROGRESS', statusDetail: '' };
      for (let i = 0; i < 5; i++) {
        await new Promise(r => setTimeout(r, 3000));
        statusResult = await checkContainerStatus({
          creationId,
          accessToken: creds.accessToken
        });
        if (statusResult.statusCode === 'FINISHED' || statusResult.statusCode === 'ERROR' || statusResult.statusCode === 'EXPIRED') {
          break;
        }
      }

      if (statusResult.statusCode !== 'FINISHED') {
        return jsonResponse({
          ok: true,
          mode: 'LIVE',
          step: 'PROCESSING',
          creationId,
          statusCode: statusResult.statusCode,
          statusDetail: statusResult.statusDetail,
          collaborators,
          message: 'Instagramサーバー上で動画エンコード処理中です。続けてステータス確認・公開を実行します。'
        });
      }

      const published = await publishReelContainer({
        igUserId: creds.igUserId,
        accessToken: creds.accessToken,
        creationId
      });

      const record = appendPublishHistory({
        id: `IGPUB_${Date.now()}`,
        mode: 'LIVE',
        storeName,
        spotId,
        videoUrl: resolvedVideoUrl,
        captionPreview: caption.slice(0, 140),
        collaborators,
        shareToFeed,
        creationId,
        mediaId: published.mediaId,
        permalink: published.permalink,
        shortcode: published.shortcode,
        status: 'PUBLISHED',
        publishedBy: adminEmail,
        createdAt: new Date().toISOString()
      });

      return jsonResponse({
        ok: true,
        mode: 'LIVE',
        step: 'PUBLISHED',
        ...published,
        collaborators,
        record
      });
    }

    // 3. コンテナのエンコード進行状況確認
    if (postAction === 'check_container') {
      const creationId = String(payload.creationId || '').trim();
      if (!creationId) {
        return jsonResponse({ error: 'creationId が指定されていません。' }, 400);
      }
      if (!creds.configured) {
        return jsonResponse({ error: 'Instagram API 認証情報が設定されていません。' }, 400);
      }
      const statusResult = await checkContainerStatus({
        creationId,
        accessToken: creds.accessToken
      });
      return jsonResponse({
        ok: true,
        ...statusResult
      });
    }

    // 4. コンテナ完了後の本番公開実行
    if (postAction === 'publish_container') {
      const creationId = String(payload.creationId || '').trim();
      if (!creationId) {
        return jsonResponse({ error: 'creationId が指定されていません。' }, 400);
      }
      if (!creds.configured) {
        return jsonResponse({ error: 'Instagram API 認証情報が設定されていません。' }, 400);
      }
      const collaborators = normalizeInstagramCollaborators(payload.collaborators);
      const published = await publishReelContainer({
        igUserId: creds.igUserId,
        accessToken: creds.accessToken,
        creationId
      });

      const record = appendPublishHistory({
        id: `IGPUB_${Date.now()}`,
        mode: 'LIVE',
        storeName: String(payload.storeName || '対象店舗').trim(),
        spotId: String(payload.spotId || '').trim(),
        videoUrl: resolvePublicVideoUrl(payload.videoUrl),
        captionPreview: String(payload.caption || '').slice(0, 140),
        collaborators,
        shareToFeed: payload.shareToFeed !== false,
        creationId,
        mediaId: published.mediaId,
        permalink: published.permalink,
        shortcode: published.shortcode,
        status: 'PUBLISHED',
        publishedBy: adminEmail,
        createdAt: new Date().toISOString()
      });

      return jsonResponse({
        ok: true,
        mode: 'LIVE',
        step: 'PUBLISHED',
        ...published,
        collaborators,
        record
      });
    }

    return jsonResponse({ error: `不明なアクションです: ${postAction}` }, 400);
  } catch (err) {
    return jsonResponse(
      {
        error: String(err.message || 'Instagram Graph API 連携処理中にエラーが発生しました'),
        graphError: err.graphError || null
      },
      err.status || 400
    );
  }
}

export const config = {
  path: '/api/instagram-publish'
};

