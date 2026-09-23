'use strict';

/*
 * ご縁ネットワーク Cloud Run API
 *
 * Cloud Run の実行サービスアカウントで Firestore / Cloud Storage にアクセスする。
 * Firebase ID token は firebase-admin の verifyIdToken で署名・audience・有効期限を
 * 検証する。トークンを decode するだけの実装は絶対に使わない。
 */
const http = require('node:http');
const crypto = require('node:crypto');
const admin = require('firebase-admin');

admin.initializeApp();
const db = admin.firestore();
const bucketName = process.env.STORAGE_BUCKET || '';
const bucket = bucketName ? admin.storage().bucket(bucketName) : null;

const PORT = Number(process.env.PORT || 8080);
const PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT || 'goengirl-staging';
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_ASSETS = 10;
const INVITE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MANAGEMENT_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const allowedOrigins = new Set((process.env.ALLOWED_ORIGINS ||
  'https://goen-girl.netlify.app,https://goengirl.com,https://www.goengirl.com')
  .split(',').map(value => value.trim()).filter(Boolean));

function now() { return new Date().toISOString(); }
function randomToken(prefix) { return `${prefix}_${crypto.randomBytes(32).toString('base64url')}`; }
function hash(token) { return crypto.createHash('sha256').update(String(token)).digest('hex'); }
function id(prefix) { return `${prefix}_${crypto.randomUUID()}`; }
function json(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
}
function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('vary', 'Origin');
  }
  res.setHeader('access-control-allow-methods', 'GET,POST,PUT,OPTIONS');
  res.setHeader('access-control-allow-headers', 'Authorization,Content-Type,X-Filename,X-Asset-Caption');
  res.setHeader('access-control-max-age', '600');
}
async function readJson(req) {
  const body = await readBody(req, 1024 * 1024);
  if (!body.length) return {};
  try { return JSON.parse(body.toString('utf8')); }
  catch { const error = new Error('JSONの形式が正しくありません'); error.status = 400; throw error; }
}
async function readBody(req, maxBytes) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) { const error = new Error('ファイルサイズが上限を超えています'); error.status = 413; throw error; }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
function text(value, max = 1000) { return String(value || '').trim().slice(0, max); }
function required(body, fields) {
  const missing = fields.find(field => !text(body[field]));
  if (missing) { const error = new Error('必須項目を入力してください'); error.status = 400; throw error; }
}
function email(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }
function validUrl(value) { if (!value) return true; try { const url = new URL(value); return url.protocol === 'https:' || url.protocol === 'http:'; } catch { return false; } }
function safeFileName(value) { return text(value, 160).replace(/[^a-zA-Z0-9._-]/g, '_') || 'upload'; }

async function actor(req) {
  const header = String(req.headers.authorization || '');
  if (!header.startsWith('Bearer ')) { const error = new Error('ログインが必要です'); error.status = 401; throw error; }
  // verifyIdToken は Google の公開鍵で署名を検証する。decodeIdToken は使用禁止。
  const decoded = await admin.auth().verifyIdToken(header.slice(7), true);
  return {
    uid: decoded.uid,
    role: String(decoded.role || decoded.goen_role || ''),
    storeId: String(decoded.store_id || decoded.storeId || '')
  };
}
async function requirePartner(req) {
  const value = await actor(req);
  if (!['store_owner', 'partner_admin'].includes(value.role) || !value.storeId) {
    const error = new Error('提携企業・店舗の権限が必要です'); error.status = 403; throw error;
  }
  return value;
}
async function requireAdmin(req) {
  const value = await actor(req);
  if (value.role !== 'super_admin') { const error = new Error('運営管理者権限が必要です'); error.status = 403; throw error; }
  return value;
}
async function inviteByToken(rawToken) {
  const token = text(rawToken, 300);
  if (!token.startsWith('INV_')) return null;
  const snapshot = await db.collection('networkInvitations').doc(hash(token)).get();
  if (!snapshot.exists) return null;
  const invitation = snapshot.data();
  if (invitation.status !== 'PENDING' || Date.parse(invitation.expiresAt) <= Date.now()) return null;
  return { ref: snapshot.ref, data: invitation };
}
async function portalByToken(rawToken, action) {
  const token = text(rawToken, 300);
  if (!token.startsWith('MGT_')) return null;
  const snapshot = await db.collection('networkManagementTokens').doc(hash(token)).get();
  if (!snapshot.exists) return null;
  const credential = snapshot.data();
  if (credential.revoked || Date.parse(credential.expiresAt) <= Date.now() || !credential.actions.includes(action)) return null;
  return { ref: snapshot.ref, data: credential };
}
function publicSpot(data) {
  return {
    spot_id: data.spotId, name: data.name, address: data.address, category: data.category,
    experience: data.experience, official_url: data.officialUrl || '', network_status: data.networkStatus,
    is_video_ready: Boolean(data.isVideoReady), source_store_id: data.sourceStoreId, updated_at: data.updatedAt
  };
}
async function portalProfile(credential) {
  const spotRef = db.collection('networkPublicSpots').doc(credential.spotId);
  const [spotSnapshot, privateSnapshot, assetsSnapshot, permissionSnapshot] = await Promise.all([
    spotRef.get(), db.collection('networkPrivateSpots').doc(credential.spotId).get(),
    db.collection('networkAssets').where('spotId', '==', credential.spotId).orderBy('createdAt', 'desc').limit(100).get(),
    db.collection('networkPermissions').doc(credential.spotId).get()
  ]);
  if (!spotSnapshot.exists) return null;
  return {
    spot: publicSpot(spotSnapshot.data()),
    private_info: privateSnapshot.exists ? privateSnapshot.data() : {},
    assets: assetsSnapshot.docs.map(doc => ({ asset_id: doc.id, ...doc.data() })),
    permission: permissionSnapshot.exists ? permissionSnapshot.data() : null
  };
}
async function recomputeAvailability(spotId) {
  const spotRef = db.collection('networkPublicSpots').doc(spotId);
  const [spotSnapshot, permissionSnapshot, approvedAssets] = await Promise.all([
    spotRef.get(), db.collection('networkPermissions').doc(spotId).get(),
    db.collection('networkAssets').where('spotId', '==', spotId).where('inspected_status', '==', 'APPROVED').limit(1).get()
  ]);
  if (!spotSnapshot.exists) return;
  const spot = spotSnapshot.data();
  if (spot.networkStatus === 'PAUSED') return;
  const permission = permissionSnapshot.exists ? permissionSnapshot.data() : null;
  const ready = Boolean(permission && permission.status === 'ACTIVE' && Date.parse(permission.valid_until) > Date.now() && !approvedAssets.empty);
  await spotRef.update({ networkStatus: ready ? 'ACTIVE' : (permission ? 'PENDING_REVIEW' : 'DRAFT'), isVideoReady: ready, updatedAt: now() });
}

async function route(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const path = url.pathname;
  if (path === '/healthz' && req.method === 'GET') return json(res, 200, { ok: true, service: 'goengirl-network-api', project: PROJECT_ID });

  if (path === '/api/network/invitations' && req.method === 'POST') {
    const partner = await requirePartner(req);
    const body = await readJson(req);
    const inviteToken = randomToken('INV');
    const invitationId = id('INV');
    const createdAt = now();
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString();
    await db.collection('networkInvitations').doc(hash(inviteToken)).set({
      invitationId, sourceStoreId: partner.storeId, createdBy: partner.uid,
      recipientNote: text(body.recipient_note, 200), status: 'PENDING', createdAt, expiresAt
    });
    return json(res, 201, { success: true, invitation_id: invitationId, invite_token: inviteToken, expires_at: expiresAt });
  }

  if (path === '/api/network/invitations' && req.method === 'GET') {
    await requireAdmin(req);
    const snapshot = await db.collection('networkInvitations').orderBy('createdAt', 'desc').limit(100).get();
    return json(res, 200, { invitations: snapshot.docs.map(doc => ({ invitation_id: doc.data().invitationId, source_store_id: doc.data().sourceStoreId, recipient_note: doc.data().recipientNote, status: doc.data().status, spot_id: doc.data().spotId || null, expires_at: doc.data().expiresAt, created_at: doc.data().createdAt, registered_at: doc.data().registeredAt || null })) });
  }

  if (path === '/api/spot-portal/invitation/verify' && req.method === 'POST') {
    const item = await inviteByToken((await readJson(req)).invite_token);
    if (!item) return json(res, 403, { error: 'この招待URLは無効、使用済み、または有効期限切れです' });
    return json(res, 200, { valid: true, invitation: { source_store_id: item.data.sourceStoreId, source_store_name: 'ご縁ガール提携店舗', expires_at: item.data.expiresAt } });
  }

  if (path === '/api/spot-portal/register' && req.method === 'POST') {
    const body = await readJson(req);
    required(body, ['invite_token', 'name', 'address', 'category', 'experience', 'contact_person_name', 'contact_person_role', 'contact_email']);
    if (!email(text(body.contact_email))) return json(res, 400, { error: '連絡先メールアドレスの形式を確認してください' });
    if (!validUrl(text(body.official_url))) return json(res, 400, { error: '公式URLの形式を確認してください' });
    const tokenHash = hash(text(body.invite_token));
    const invitationRef = db.collection('networkInvitations').doc(tokenHash);
    const spotId = id('SPOT');
    const managementToken = randomToken('MGT');
    const managementExpiresAt = new Date(Date.now() + MANAGEMENT_TTL_MS).toISOString();
    const createdAt = now();
    await db.runTransaction(async tx => {
      const invitationSnapshot = await tx.get(invitationRef);
      const invitation = invitationSnapshot.exists ? invitationSnapshot.data() : null;
      if (!invitation || invitation.status !== 'PENDING' || Date.parse(invitation.expiresAt) <= Date.now()) {
        const error = new Error('この招待URLは無効、使用済み、または有効期限切れです'); error.status = 403; throw error;
      }
      tx.set(db.collection('networkPublicSpots').doc(spotId), {
        spotId, sourceStoreId: invitation.sourceStoreId, name: text(body.name, 200), address: text(body.address, 500),
        category: text(body.category, 100), experience: text(body.experience, 2000), officialUrl: text(body.official_url, 500),
        networkStatus: 'DRAFT', isVideoReady: false, createdAt, updatedAt: createdAt
      });
      tx.set(db.collection('networkPrivateSpots').doc(spotId), {
        contact_person_name: text(body.contact_person_name, 120), contact_person_role: text(body.contact_person_role, 120),
        contact_email: text(body.contact_email, 320), contact_phone: text(body.contact_phone, 80), updatedAt: createdAt
      });
      tx.set(db.collection('networkEdges').doc(`${invitation.sourceStoreId}_${spotId}`), { sourceStoreId: invitation.sourceStoreId, targetSpotId: spotId, status: 'NOMINATED', createdAt });
      tx.set(db.collection('networkManagementTokens').doc(hash(managementToken)), { spotId, actions: ['view', 'submit_assets', 'consent', 'decline', 'edit_profile', 'pause'], expiresAt: managementExpiresAt, revoked: false, createdAt });
      tx.update(invitationRef, { status: 'REGISTERED', spotId, registeredAt: createdAt });
    });
    return json(res, 201, { success: true, spot_id: spotId, management_token: managementToken, expires_at: managementExpiresAt });
  }

  if (path === '/api/spot-portal/verify' && req.method === 'POST') {
    const credential = await portalByToken((await readJson(req)).token, 'view');
    if (!credential) return json(res, 401, { error: 'この管理URLは無効か、有効期限が切れています' });
    const profile = await portalProfile(credential.data);
    if (!profile) return json(res, 404, { error: '施設情報が見つかりません' });
    return json(res, 200, { valid: true, spot: profile.spot, recommender_name: 'ご縁ガール提携店舗', operator_info: { org_name: 'ご縁ガール運営事務局' }, allowed_actions: credential.data.actions });
  }

  if (path === '/api/spot-portal/profile' && req.method === 'POST') {
    const credential = await portalByToken((await readJson(req)).token, 'view');
    if (!credential) return json(res, 401, { error: 'この管理URLは無効か、有効期限が切れています' });
    const profile = await portalProfile(credential.data);
    return profile ? json(res, 200, profile) : json(res, 404, { error: '施設情報が見つかりません' });
  }

  if (path === '/api/spot-portal/profile' && req.method === 'PUT') {
    const body = await readJson(req); const credential = await portalByToken(body.token, 'edit_profile');
    if (!credential) return json(res, 401, { error: 'この管理URLは無効か、有効期限が切れています' });
    required(body, ['name', 'address', 'category', 'experience', 'contact_person_name', 'contact_person_role', 'contact_email']);
    if (!email(text(body.contact_email)) || !validUrl(text(body.official_url))) return json(res, 400, { error: '入力内容を確認してください' });
    const updatedAt = now();
    await Promise.all([
      db.collection('networkPublicSpots').doc(credential.data.spotId).update({ name: text(body.name, 200), address: text(body.address, 500), category: text(body.category, 100), experience: text(body.experience, 2000), officialUrl: text(body.official_url, 500), updatedAt }),
      db.collection('networkPrivateSpots').doc(credential.data.spotId).update({ contact_person_name: text(body.contact_person_name, 120), contact_person_role: text(body.contact_person_role, 120), contact_email: text(body.contact_email, 320), contact_phone: text(body.contact_phone, 80), updatedAt })
    ]);
    return json(res, 200, { success: true, message: '紹介用プロフィールを更新しました' });
  }

  if (path === '/api/spot-portal/publication' && req.method === 'POST') {
    const body = await readJson(req); const credential = await portalByToken(body.token, 'pause');
    if (!credential) return json(res, 401, { error: 'この管理URLは無効か、有効期限が切れています' });
    if (!['PAUSE', 'ACTIVATE'].includes(body.action)) return json(res, 400, { error: '操作が不正です' });
    const ref = db.collection('networkPublicSpots').doc(credential.data.spotId);
    if (body.action === 'PAUSE') { await ref.update({ networkStatus: 'PAUSED', isVideoReady: false, updatedAt: now() }); return json(res, 200, { success: true, network_status: 'PAUSED', message: '新しい紹介動画への利用を停止しました' }); }
    await ref.update({ networkStatus: 'PENDING_REVIEW', isVideoReady: false, updatedAt: now() });
    await recomputeAvailability(credential.data.spotId);
    const spot = (await ref.get()).data();
    if (spot.networkStatus !== 'ACTIVE') return json(res, 409, { error: '再開には有効な紹介許諾と承認済み素材が必要です' });
    return json(res, 200, { success: true, network_status: 'ACTIVE', message: '紹介先リストへの掲載を再開しました' });
  }

  if (path === '/api/spot-portal/consent' && req.method === 'POST') {
    const body = await readJson(req); const action = text(body.action, 30);
    const credential = await portalByToken(body.token, action === 'DECLINE' ? 'decline' : 'consent');
    if (!credential) return json(res, 401, { error: 'この管理URLは無効か、有効期限が切れています' });
    const spotRef = db.collection('networkPublicSpots').doc(credential.data.spotId);
    if (action === 'DECLINE') { await spotRef.update({ networkStatus: 'DECLINED', isVideoReady: false, updatedAt: now() }); await credential.ref.update({ revoked: true }); return json(res, 200, { success: true, message: '辞退のご連絡を受け付けました。' }); }
    if (action !== 'CONSENT') return json(res, 400, { error: '操作が不正です' });
    required(body, ['granter_name', 'granter_role']);
    const validUntil = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    await db.collection('networkPermissions').doc(credential.data.spotId).set({ permission_type: ['COMMON', 'INDIVIDUAL'].includes(body.permission_type) ? body.permission_type : 'COMMON', granter_name: text(body.granter_name, 120), granter_role: text(body.granter_role, 120), allowed_sns: ['instagram', 'tiktok', 'youtube'], notes: text(body.notes, 2000), status: 'ACTIVE', valid_from: now(), valid_until: validUntil });
    await recomputeAvailability(credential.data.spotId);
    return json(res, 200, { success: true, message: '承諾を安全に登録しました。素材の運営確認後に掲載されます。' });
  }

  if (path === '/api/spot-portal/upload-asset' && req.method === 'POST') {
    const credential = await portalByToken(url.searchParams.get('token'), 'submit_assets');
    if (!credential) return json(res, 401, { error: 'この管理URLは無効か、有効期限が切れています' });
    if (!bucket) return json(res, 503, { error: 'Storageが設定されていません' });
    const existingAssets = await db.collection('networkAssets').where('spotId', '==', credential.data.spotId).limit(MAX_IMAGE_ASSETS).get();
    if (existingAssets.size >= MAX_IMAGE_ASSETS) return json(res, 409, { error: `写真は最大${MAX_IMAGE_ASSETS}枚までです` });
    const contentType = text(req.headers['content-type'], 100).toLowerCase();
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(contentType)) return json(res, 400, { error: 'JPEG、PNG、WebP画像のみアップロードできます' });
    let caption = '';
    try { caption = decodeURIComponent(String(req.headers['x-asset-caption'] || '')).trim(); } catch (_) { /* validation below */ }
    if (!caption || caption.length > 300) return json(res, 400, { error: '画像ごとに、動画で紹介してよい内容を1〜300文字で入力してください' });
    const bytes = await readBody(req, MAX_UPLOAD_BYTES); if (!bytes.length) return json(res, 400, { error: '画像ファイルを選択してください' });
    const assetId = id('ASSET'); const filename = safeFileName(decodeURIComponent(String(req.headers['x-filename'] || 'upload')));
    const objectName = `network-assets/${credential.data.spotId}/${assetId}/${filename}`;
    await bucket.file(objectName).save(bytes, { contentType, resumable: false, metadata: { cacheControl: 'private, max-age=0' } });
    await db.collection('networkAssets').doc(assetId).set({ spotId: credential.data.spotId, asset_type: 'PHOTO', original_name: filename, caption, mime_type: contentType, file_size: bytes.length, storage_path: objectName, inspected_status: 'PENDING', createdAt: now() });
    return json(res, 201, { success: true, asset_id: assetId });
  }

  if (path === '/api/admin/network-operations' && req.method === 'GET') {
    await requireAdmin(req);
    const [assets, invitations, paused] = await Promise.all([
      db.collection('networkAssets').where('inspected_status', '==', 'PENDING').orderBy('createdAt', 'asc').limit(100).get(),
      db.collection('networkInvitations').orderBy('createdAt', 'desc').limit(100).get(),
      db.collection('networkPublicSpots').where('networkStatus', '==', 'PAUSED').limit(100).get()
    ]);
    return json(res, 200, { pending_assets: assets.docs.map(doc => ({ asset_id: doc.id, ...doc.data() })), invitations: invitations.docs.map(doc => ({ invitation_id: doc.data().invitationId, source_store_id: doc.data().sourceStoreId, recipient_note: doc.data().recipientNote, status: doc.data().status, spot_id: doc.data().spotId || null, expires_at: doc.data().expiresAt, created_at: doc.data().createdAt, registered_at: doc.data().registeredAt || null })), paused_spots: paused.docs.map(doc => publicSpot(doc.data())) });
  }

  const approval = path.match(/^\/api\/admin\/assets\/([^/]+)\/approve$/);
  if (approval && req.method === 'POST') {
    const operator = await requireAdmin(req); const ref = db.collection('networkAssets').doc(decodeURIComponent(approval[1])); const snapshot = await ref.get();
    if (!snapshot.exists) return json(res, 404, { error: '素材が見つかりません' });
    await ref.update({ inspected_status: 'APPROVED', inspected_at: now(), inspected_by: operator.uid }); await recomputeAvailability(snapshot.data().spotId);
    return json(res, 200, { success: true, spot_id: snapshot.data().spotId, message: '素材を承認しました' });
  }
  return json(res, 404, { error: 'APIが見つかりません' });
}

const server = http.createServer((req, res) => route(req, res).catch(error => {
  console.error('[network-api]', error);
  json(res, error.status || 500, { error: error.status ? error.message : 'サーバーエラーが発生しました' });
}));
if (require.main === module) server.listen(PORT, () => console.log(`network API listening on ${PORT}`));
module.exports = { server };
