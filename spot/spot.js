/**
 * ご縁ガール 紹介先専用ページ スクリプト (spot/spot.js)
 */

let currentToken = '';
let currentInviteToken = '';
let currentSpotData = null;
let currentProfile = null;
let uploadedAssets = [];
let isDemoInvitation = false;
let isPublicRegistration = false;
let isDemoManagement = false;
const MAX_IMAGE_ASSETS = 10;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const TEST_INVITATION_TOKEN = 'GOEN_TEST_INVITATION_2026';
const isManagementPage = /\/spot\/mypage\.html$/i.test(window.location.pathname);

document.addEventListener('DOMContentLoaded', async () => {
  const urlParams = new URLSearchParams(window.location.search);
  currentToken = urlParams.get('token') || '';
  currentInviteToken = urlParams.get('invite') || '';
  isDemoInvitation = urlParams.get('demo') === '1' || currentInviteToken === TEST_INVITATION_TOKEN;

  if (currentInviteToken) {
    if (isDemoInvitation) {
      showDemoInvitation();
      return;
    }
    await verifyInvitation();
    return;
  }

  if (isManagementPage && !currentToken) {
    showDemoManagement();
    return;
  }

  // 課金・Cloud Run接続前でも、紹介先に渡す画面そのものを確認できる固定デモURL。
  // 個人情報や写真は一切送信・保存しない。
  if (isDemoInvitation) {
    showDemoInvitation();
    return;
  }

  if (!currentToken) {
    // PUBLIC SITESから開く紹介先ページは、招待URLの貼り付けを求めず、
    // 最初から説明・参考動画・入力フォームを表示する。
    isDemoInvitation = true;
    isPublicRegistration = true;
    showDemoInvitation();
    return;
  }

  await verifyToken();
  setupDropzone();
});

function showError(title, message) {
  ['loading-view', 'invite-view', 'start-view', 'main-view'].forEach(id => {
    const element = document.getElementById(id); if (element) element.style.display = 'none';
  });
  document.getElementById('error-view').style.display = 'block';
  document.getElementById('error-title').textContent = title;
  document.getElementById('error-message').textContent = message;
}

function showDemoInvitation() {
  document.getElementById('loading-view').style.display = 'none';
  document.getElementById('invite-view').style.display = 'block';
  document.getElementById('invite-source-message').textContent = isPublicRegistration
    ? 'ご縁ガールプロジェクトの紹介先企業・店舗様へ、紹介動画配信のご案内です。'
    : '【テスト用】ご縁ガール提携店舗様から、地域紹介のご招待が届いています。入力内容は保存・送信されません。';
  setupRegistrationDropzone();
}

function showStartView() {
  document.getElementById('loading-view').style.display = 'none';
  document.getElementById('error-view').style.display = 'none';
  document.getElementById('invite-view').style.display = 'none';
  document.getElementById('main-view').style.display = 'none';
  document.getElementById('start-view').style.display = 'block';
}

function openReceivedInvitation() {
  const value = document.getElementById('received-invite-url').value.trim();
  const message = document.getElementById('start-view-message');
  try {
    const target = new URL(value);
    if (target.origin !== window.location.origin || target.pathname !== window.location.pathname || !target.searchParams.get('invite')) {
      throw new Error('invalid invite URL');
    }
    window.location.assign(target.toString());
  } catch (_) {
    message.textContent = 'ご縁ガールから届いた招待URLを、そのまま貼り付けてください。';
    message.style.display = 'block';
  }
}

async function verifyInvitation() {
  const res = await window.goenApi.verifyNetworkInvitation(currentInviteToken);
  if (!res.ok) {
    showError('招待URLにアクセスできません', res.error || 'この招待URLは無効か、有効期限が切れています。');
    return;
  }
  document.getElementById('loading-view').style.display = 'none';
  document.getElementById('invite-view').style.display = 'block';
  document.getElementById('invite-source-message').textContent = `${res.data.invitation.source_store_name} 様から、地域紹介のご招待が届いています。`;
}

async function submitInvitationRegistration(event) {
  event.preventDefault();
  const payload = {
    invite_token: currentInviteToken,
    name: document.getElementById('reg-name').value.trim(),
    address: document.getElementById('reg-address').value.trim(),
    category: document.getElementById('reg-category').value.trim(),
    experience: document.getElementById('reg-experience').value.trim(),
    official_url: document.getElementById('reg-official-url').value.trim(),
    contact_person_name: document.getElementById('reg-contact-name').value.trim(),
    contact_person_role: document.getElementById('reg-contact-role').value.trim(),
    contact_email: document.getElementById('reg-contact-email').value.trim(),
    contact_phone: document.getElementById('reg-contact-phone').value.trim()
  };
  if (isDemoInvitation || isDemoManagement) {
    const required = ['name', 'address', 'category', 'experience', 'contact_person_name', 'contact_person_role', 'contact_email'];
    if (required.some(key => !payload[key])) {
      alert('テストとして、必須項目の表示・入力確認までできます。必須項目を入力してください。');
      return;
    }
    openDemoManagementPage(payload);
    return;
  }
  const res = await window.goenApi.registerInvitedSpot(payload);
  if (!res.ok) {
    alert('登録できませんでした: ' + (res.error || '入力内容をご確認ください。'));
    return;
  }
  alert('登録を受け付けました。続けて写真の追加と紹介許諾をお願いします。\n管理用URLはブックマークして保管してください。');
  window.location.replace(`${window.location.pathname.replace(/index\.html$/i, '')}mypage.html?token=${encodeURIComponent(res.data.management_token)}`);
}

// デモでは入力・画像選択の操作感だけを確認する。内容はブラウザを閉じると消え、外部へ送信しない。
function openDemoManagementPage(payload) {
  document.getElementById('invite-view').style.display = 'none';
  currentSpotData = {
    spot: { name: payload.name, experience: payload.experience, network_status: 'DEMO', is_video_ready: false },
    recommender_name: '【テスト用】ご縁ガール提携店舗',
    operator_info: { org_name: 'ご縁ガール運営事務局' },
    allowed_actions: []
  };
  renderSpotView(currentSpotData);
  document.getElementById('profile-management-card').style.display = 'none';
  const notice = document.createElement('div');
  notice.className = 'alert-box alert-info';
  notice.style.marginBottom = '16px';
  notice.textContent = isPublicRegistration
    ? '現在は検証表示です。ここで選んだ画像や入力内容はこのブラウザ内だけで確認でき、外部へ保存・送信されません。実登録はCloud Run接続後に有効になります。'
    : 'テストモードです。ここで選んだ画像や入力内容はこのブラウザ内だけで確認でき、外部へ保存・送信されません。';
  document.getElementById('main-view').prepend(notice);
  setupDropzone();
}

// 共通URLでは他社の実データを出さず、紹介先が操作する管理画面の全体像だけを確認できる。
function showDemoManagement() {
  isDemoManagement = true;
  document.getElementById('loading-view').style.display = 'none';
  currentSpotData = {
    spot: {
      name: 'テスト紹介先ホテル', address: '栃木県那須塩原市 ご縁町1-2-3', category: '宿泊施設',
      experience: '温泉と地元食材を楽しめる、紹介動画用のテスト見どころです。', official_url: 'https://example.com',
      network_status: 'ACTIVE', is_video_ready: true
    },
    recommender_name: 'ご縁ガール提携企業・店舗（テスト表示）',
    operator_info: { org_name: 'ご縁ガール運営事務局', contact_person: '運営担当', phone: '0287-00-0000', email: 'info@goengirl.com' },
    allowed_actions: ['edit_profile']
  };
  currentProfile = { spot: currentSpotData.spot, assets: [{ inspected_status: 'APPROVED' }], private_info: {} };
  renderSpotView(currentSpotData);
  document.getElementById('profile-name').value = currentSpotData.spot.name;
  document.getElementById('profile-address').value = currentSpotData.spot.address;
  document.getElementById('profile-category').value = currentSpotData.spot.category;
  document.getElementById('profile-experience').value = currentSpotData.spot.experience;
  document.getElementById('profile-official-url').value = currentSpotData.spot.official_url;
  renderNetworkStatus(currentProfile);
  renderVideoReviews([{
    job_id: 'DEMO_VIDEO_REVIEW', source_store_id: 'テスト紹介元', status: 'AWAITING_SPOT_REVIEW',
    preview_url: '../assets/karino-milk-reference-web.mp4', spot_review_status: 'PENDING'
  }]);
  const notice = document.createElement('div');
  notice.className = 'alert-box alert-info';
  notice.style.marginBottom = '16px';
  notice.textContent = '画面確認用デモです。実際の紹介先には、登録後に発行される専用URLをお送りします。この画面での変更・回答は保存されません。';
  document.getElementById('main-view').prepend(notice);
  setupDropzone();
}

async function verifyToken() {
  const res = await window.goenApi.verifySpotPortal(currentToken);
  if (!res.ok) {
    showError('アクセスできません', res.error || 'この確認URLは無効か、有効期限が切れています。');
    return;
  }

  currentSpotData = res.data;
  renderSpotView(res.data);
  if (res.data.allowed_actions?.includes('edit_profile')) {
    await loadSpotProfile();
  } else {
    document.getElementById('profile-management-card').style.display = 'none';
  }
}

function renderSpotView(data) {
  const spot = data.spot;
  document.getElementById('loading-view').style.display = 'none';
  document.getElementById('error-view').style.display = 'none';
  document.getElementById('main-view').style.display = 'block';

  document.getElementById('spot-name-header').textContent = `${spot.name} 様`;
  document.getElementById('recommender-name').textContent = data.recommender_name || '近隣の提携パートナー様';
  document.getElementById('spot-experience-text').textContent = spot.experience || '地域の魅力・体験のご紹介';

  if (data.operator_info) {
    const info = data.operator_info;
    document.getElementById('operator-info-text').innerHTML = `
      <strong>${info.org_name || 'ご縁ガール運営事務局'}</strong><br>
      担当: ${info.contact_person || '運営担当'}<br>
      TEL: ${info.phone || '0287-00-0000'} / Email: ${info.email || 'info@goengirl.com'}
    `;
    document.getElementById('footer-operator-text').textContent = `${info.org_name} (TEL: ${info.phone})`;
  }
}

async function loadSpotProfile() {
  const res = await window.goenApi.getSpotProfile(currentToken);
  if (!res.ok) {
    alert('紹介先マイページを読み込めませんでした: ' + res.error);
    return;
  }
  currentProfile = res.data;
  const spot = res.data.spot;
  const priv = res.data.private_info || {};
  document.getElementById('profile-name').value = spot.name || '';
  document.getElementById('profile-address').value = spot.address || '';
  document.getElementById('profile-category').value = spot.category || '';
  document.getElementById('profile-experience').value = spot.experience || '';
  document.getElementById('profile-official-url').value = spot.official_url || '';
  document.getElementById('profile-contact-name').value = priv.contact_person_name || '';
  document.getElementById('profile-contact-role').value = priv.contact_person_role || '';
  document.getElementById('profile-contact-email').value = priv.contact_email || '';
  renderNetworkStatus(res.data);
  renderExistingSpotAssets(res.data.assets || []);
  renderVideoReviews(res.data.video_reviews || []);
}

async function renderExistingSpotAssets(assets) {
  const list = document.getElementById('uploaded-files-list');
  if (!list || !isManagementPage) return;
  uploadedAssets = assets.map(asset => asset.asset_id);
  if (!assets.length) {
    list.innerHTML = '<small style="color:var(--text-muted);">登録済みの写真はありません。</small>';
    return;
  }
  list.innerHTML = '';
  for (const asset of assets) {
    const item = document.createElement('div');
    item.style.cssText = 'background:#fafbfc; border:1px solid var(--border); border-radius:6px; padding:10px 14px; font-size:13px; display:flex; justify-content:space-between; gap:10px; align-items:center;';
    const pending = asset.inspected_status !== 'APPROVED';
    item.innerHTML = `<div style="display:flex;gap:10px;align-items:center;"><div class="spot-saved-image" style="width:76px;height:58px;background:#eef2f7;border-radius:5px;display:flex;align-items:center;justify-content:center;font-size:11px;">読込中</div><div><strong>📷 ${escapeHtml(asset.original_name)}</strong><br><small>内容：${escapeHtml(asset.caption)}</small><br><small>${pending ? '運営確認中' : '運営承認済み'}</small></div></div>${pending ? '<button type="button" class="btn btn-secondary" style="padding:4px 8px;font-size:11px;">削除</button>' : '<small style="color:var(--text-muted);">承認後の削除は運営へ依頼</small>'}`;
    if (pending) item.querySelector('button').addEventListener('click', async () => {
      if (!confirm('この画像と内容を削除しますか？')) return;
      const baseUrl = (typeof getNetworkApiBaseUrl === 'function' && getNetworkApiBaseUrl()) || window.goenApi?.baseUrl || 'http://localhost:8090';
      const response = await fetch(`${baseUrl}/api/spot-portal/assets/${encodeURIComponent(asset.asset_id)}?token=${encodeURIComponent(currentToken)}`, { method: 'DELETE' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) return alert(`削除できません：${result.error || '通信エラー'}`);
      await loadSpotProfile();
    });
    list.appendChild(item);
    if (window.goenApi?.getSpotAssetImage) {
      const preview = await window.goenApi.getSpotAssetImage(currentToken, asset.asset_id);
      if (preview.ok) {
        const holder = item.querySelector('.spot-saved-image');
        holder.innerHTML = `<img src="${preview.data.url}" alt="${escapeHtml(asset.original_name)}" style="width:76px;height:58px;object-fit:cover;border-radius:5px;">`;
      }
    }
  }
}

function renderVideoReviews(reviews) {
  const card = document.getElementById('video-review-card');
  const list = document.getElementById('video-review-list');
  if (!card || !list) return;
  if (!reviews.length) { card.style.display = 'none'; return; }
  card.style.display = 'block';
  list.innerHTML = reviews.map(review => {
    const pending = review.status === 'AWAITING_SPOT_REVIEW';
    const statusText = pending ? '確認をお願いします' : review.status === 'REVISION_REQUESTED' ? '修正中です' : '公開可を登録済みです';
    const preview = review.preview_url
      ? `<video controls preload="metadata" playsinline style="width:100%; max-width:560px; border-radius:8px; background:#111; margin:8px 0;"><source src="${escapeHtml(review.preview_url)}"></video>`
      : '';
    const actions = pending ? `
      <div class="form-group" style="margin-top:10px;"><label class="form-label">修正したい内容（修正依頼の場合は必須）</label><textarea class="form-textarea" id="review-notes-${escapeHtml(review.job_id)}" rows="2" placeholder="例：2秒目の写真を別のものにしてください"></textarea></div>
      <div class="btn-group"><button class="btn btn-primary" onclick="decideVideoReview('${escapeHtml(review.job_id)}', 'APPROVE')">内容を確認し、公開を許可する</button><button class="btn btn-secondary" onclick="decideVideoReview('${escapeHtml(review.job_id)}', 'REQUEST_REVISION')">修正を依頼する</button><button class="btn btn-danger" onclick="decideVideoReview('${escapeHtml(review.job_id)}', 'STOP')">この動画の掲載を停止する</button></div>`
      : `<p style="font-size:13px; margin:8px 0 0;">${review.status === 'REVISION_REQUESTED' ? '修正内容：' + escapeHtml(review.review_notes || '') : '紹介先による公開可を登録済みです。'} </p>`;
    return `<div style="border:1px solid var(--border); border-radius:8px; padding:14px; margin-bottom:12px; background:#fafbfc;"><strong>${statusText}</strong><br><small>紹介元：${escapeHtml(review.source_store_id || 'ご縁ガール提携企業・店舗')}</small>${preview}${actions}</div>`;
  }).join('');
}

async function decideVideoReview(jobId, action) {
  const notesElement = document.getElementById(`review-notes-${jobId}`);
  const notes = notesElement ? notesElement.value.trim() : '';
  const labels = { APPROVE: '公開可', REQUEST_REVISION: '修正依頼', STOP: '掲載停止' };
  if (isDemoManagement) return alert(`画面確認用デモです。「${labels[action]}」は実際の紹介先専用URLで保存されます。`);
  if (!confirm(`この動画を「${labels[action]}」として送信します。よろしいですか？`)) return;
  const res = await window.goenApi.decideSpotVideoReview({ token: currentToken, job_id: jobId, action, notes });
  if (!res.ok) return alert('送信できませんでした: ' + (res.error || '確認してください'));
  alert(res.data.message);
  await loadSpotProfile();
}

function renderNetworkStatus(profile) {
  const spot = profile.spot;
  const approvedAssets = (profile.assets || []).filter(asset => asset.inspected_status === 'APPROVED').length;
  const pendingAssets = (profile.assets || []).filter(asset => asset.inspected_status === 'PENDING').length;
  const isActive = spot.network_status === 'ACTIVE';
  const box = document.getElementById('profile-network-status');
  box.className = `alert-box ${isActive ? 'alert-success' : 'alert-info'}`;
  box.innerHTML = isActive
    ? `✔ <strong>紹介先リストに掲載中です。</strong> 許諾済み・承認済み素材 ${approvedAssets} 件を、今後の紹介動画に利用できます。`
    : `⏳ <strong>現在は紹介動画に利用されません。</strong> 状態: ${spot.network_status || 'DRAFT'} ／ 承認済み素材 ${approvedAssets} 件・確認中素材 ${pendingAssets} 件。素材の登録・許諾・運営確認がそろうと掲載されます。`;
  const button = document.getElementById('profile-publication-button');
  button.textContent = isActive ? '紹介を停止する' : '紹介を再開する';
  button.className = isActive ? 'btn btn-danger' : 'btn btn-primary';
}

async function saveSpotProfile() {
  if (isDemoManagement) return alert('画面確認用デモのため保存されません。実際は紹介先ごとの専用URLで保存できます。');
  const res = await window.goenApi.updateSpotProfile({
    token: currentToken,
    name: document.getElementById('profile-name').value.trim(),
    address: document.getElementById('profile-address').value.trim(),
    category: document.getElementById('profile-category').value.trim(),
    experience: document.getElementById('profile-experience').value.trim(),
    official_url: document.getElementById('profile-official-url').value.trim(),
    contact_person_name: document.getElementById('profile-contact-name').value.trim(),
    contact_person_role: document.getElementById('profile-contact-role').value.trim(),
    contact_email: document.getElementById('profile-contact-email').value.trim()
  });
  if (!res.ok) return alert('保存できませんでした: ' + res.error);
  alert('紹介用プロフィールを保存しました。');
  await verifyToken();
}

async function toggleSpotPublication() {
  if (isDemoManagement) return alert('画面確認用デモのため変更されません。実際は紹介先ごとの専用URLで停止できます。');
  const action = currentProfile?.spot?.network_status === 'ACTIVE' ? 'PAUSE' : 'ACTIVATE';
  const message = action === 'PAUSE'
    ? '新しい紹介動画への利用を停止します。よろしいですか？'
    : '紹介先リストへの掲載を再開します。よろしいですか？';
  if (!confirm(message)) return;
  const res = await window.goenApi.setSpotPublication(currentToken, action);
  if (!res.ok) return alert('更新できませんでした: ' + res.error);
  alert(res.data.message);
  await verifyToken();
}

function handlePermTypeChange(type) {
  const cardCommon = document.getElementById('card-perm-common');
  const cardIndiv = document.getElementById('card-perm-individual');
  if (type === 'COMMON') {
    cardCommon.classList.add('selected');
    cardIndiv.classList.remove('selected');
  } else {
    cardCommon.classList.remove('selected');
    cardIndiv.classList.add('selected');
  }
}

function setupDropzone() {
  const dropzone = document.getElementById('dropzone');
  if (!dropzone) return;
  ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
    dropzone.addEventListener(eventName, preventDefaults, false);
  });
  function preventDefaults(e) {
    e.preventDefault();
    e.stopPropagation();
  }

  dropzone.addEventListener('drop', (e) => {
    const dt = e.dataTransfer;
    const files = dt.files;
    handleFileSelect(files);
  });
}

function setupRegistrationDropzone() {
  const dropzone = document.getElementById('registration-dropzone');
  if (!dropzone || dropzone.dataset.ready) return;
  dropzone.dataset.ready = 'true';
  ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
    dropzone.addEventListener(eventName, event => { event.preventDefault(); event.stopPropagation(); }, false);
  });
  dropzone.addEventListener('drop', event => handleRegistrationFileSelect(event.dataTransfer.files));
}

async function handleFileSelect(files, listId = 'uploaded-files-list') {
  if (!files || files.length === 0) return;
  const remaining = MAX_IMAGE_ASSETS - uploadedAssets.length;
  if (remaining <= 0) {
    alert(`写真は最大${MAX_IMAGE_ASSETS}枚までです。`);
    return;
  }
  const selected = Array.from(files);
  if (selected.length > remaining) {
    alert(`あと${remaining}枚登録できます。最初の${remaining}枚だけ追加します。`);
  }
  for (const file of selected.slice(0, remaining)) {
    await uploadSingleFile(file, listId);
  }
}

async function handleRegistrationFileSelect(files) {
  await handleFileSelect(files, 'registration-uploaded-files-list');
}

async function uploadSingleFile(file, listId = 'uploaded-files-list') {
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    alert(`${file.name} は登録できません。JPG、PNG、WEBPを選択してください。`);
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    alert(`${file.name} は10MBを超えています。`);
    return;
  }
  const caption = window.prompt(`「${file.name}」の内容を入力してください。\n例：店舗正面の外観（昼）／人気ランチ／客室の様子`, '');
  if (caption === null) return;
  const normalizedCaption = caption.trim();
  if (!normalizedCaption || normalizedCaption.length > 300) {
    alert('画像の内容を1〜300文字で入力してください。');
    return;
  }
  const listContainer = document.getElementById(listId);
  if (!listContainer) return;
  const previewUrl = URL.createObjectURL(file);
  const itemEl = document.createElement('div');
  itemEl.style.cssText = 'background: #fafbfc; border: 1px solid var(--border); border-radius: 6px; padding: 10px 14px; font-size: 13px; display: flex; justify-content: space-between; align-items: center;';
  itemEl.innerHTML = `
    <span style="display:flex;gap:10px;align-items:center;"><img src="${previewUrl}" alt="${escapeHtml(file.name)}" style="width:76px;height:58px;object-fit:cover;border-radius:5px;border:1px solid var(--border);"><span>📄 ${escapeHtml(file.name)}<br><small>内容：${escapeHtml(normalizedCaption)}</small></span></span>
    <span style="color: var(--primary); font-weight: 700;">アップロード中...</span>
  `;
  listContainer.appendChild(itemEl);

  if (isDemoInvitation || isDemoManagement) {
    const assetId = `DEMO_${uploadedAssets.length + 1}`;
    uploadedAssets.push(assetId);
    itemEl.innerHTML = `
      <span style="display:flex;gap:10px;align-items:center;"><img src="${previewUrl}" alt="${escapeHtml(file.name)}" style="width:76px;height:58px;object-fit:cover;border-radius:5px;border:1px solid var(--border);"><span>✔ <strong>${escapeHtml(file.name)}</strong><br><small>内容：${escapeHtml(normalizedCaption)}</small></span></span>
      <span style="display:flex;gap:8px;align-items:center;"><span style="color: var(--success); font-weight: 700;">テスト登録済み（保存なし）</span><button type="button" class="btn btn-secondary" style="padding:4px 8px;font-size:11px;">削除</button></span>
    `;
    itemEl.querySelector('button').addEventListener('click', () => deleteUploadedSpotAsset(assetId, itemEl, previewUrl));
    return;
  }

  try {
    const baseUrl = (typeof getNetworkApiBaseUrl === 'function' && getNetworkApiBaseUrl()) || window.goenApi?.baseUrl || 'http://localhost:8090';
    const res = await fetch(`${baseUrl}/api/spot-portal/upload-asset?token=${encodeURIComponent(currentToken)}`, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'X-Filename': encodeURIComponent(file.name),
        'X-Asset-Caption': encodeURIComponent(normalizedCaption)
      },
      body: file
    });

    const json = await res.json().catch(() => ({}));
    if (res.ok && json.success) {
      uploadedAssets.push(json.asset_id);
      itemEl.innerHTML = `
        <span style="display:flex;gap:10px;align-items:center;"><img src="${previewUrl}" alt="${escapeHtml(file.name)}" style="width:76px;height:58px;object-fit:cover;border-radius:5px;border:1px solid var(--border);"><span>✔ <strong>${escapeHtml(file.name)}</strong><br><small>内容：${escapeHtml(normalizedCaption)}</small></span></span>
        <span style="display:flex;gap:8px;align-items:center;"><span style="color: var(--success); font-weight: 700;">アップロード完了 (検査中)</span><button type="button" class="btn btn-secondary" style="padding:4px 8px;font-size:11px;">削除</button></span>
      `;
      itemEl.querySelector('button').addEventListener('click', () => deleteUploadedSpotAsset(json.asset_id, itemEl, previewUrl));
    } else {
      itemEl.innerHTML = `
        <span style="color: var(--danger);">✕ ${escapeHtml(file.name)}</span>
        <span style="color: var(--danger); font-size: 11px;">${json.error || '検査エラー'}</span>
      `;
    }
  } catch (err) {
    itemEl.innerHTML = `
        <span style="color: var(--danger);">✕ ${escapeHtml(file.name)}</span>
      <span style="color: var(--danger); font-size: 11px;">通信エラー</span>
    `;
  }
}

async function deleteUploadedSpotAsset(assetId, itemEl, previewUrl) {
  if (!assetId || !confirm('この画像と入力した内容を削除しますか？')) return;
  if (isDemoInvitation || isDemoManagement) {
    uploadedAssets = uploadedAssets.filter(id => id !== assetId);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    itemEl.remove();
    return;
  }
  const baseUrl = (typeof getNetworkApiBaseUrl === 'function' && getNetworkApiBaseUrl()) || window.goenApi?.baseUrl || 'http://localhost:8090';
  try {
    const res = await fetch(`${baseUrl}/api/spot-portal/assets/${encodeURIComponent(assetId)}?token=${encodeURIComponent(currentToken)}`, { method: 'DELETE' });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success) { alert(`削除できません：${json.error || '通信エラー'}`); return; }
    uploadedAssets = uploadedAssets.filter(id => id !== assetId);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    itemEl.remove();
  } catch (_) {
    alert('削除できません。通信状態を確認してください。');
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char]);
}

async function submitConsent(action) {
  const granterName = document.getElementById('granter-name').value.trim();
  const granterRole = document.getElementById('granter-role').value.trim();
  const notes = document.getElementById('notes').value.trim();
  const partnershipIntent = document.getElementById('partnership-intent').value;

  const permTypeRadio = document.querySelector('input[name="permission_type"]:checked');
  const permissionType = permTypeRadio ? permTypeRadio.value : 'COMMON';

  if (action === 'CONSENT') {
    if (!granterName || !granterRole) {
      alert('ご回答者様のお名前と役職を入力してください。');
      return;
    }
  } else if (action === 'DECLINE') {
    if (!confirm('本当に今回の紹介企画を辞退されますか？')) {
      return;
    }
  }

  const payload = {
    token: currentToken,
    action,
    permission_type: permissionType,
    granter_name: granterName,
    granter_role: granterRole,
    notes,
    partnership_intent: partnershipIntent,
    allowed_sns: ['instagram', 'tiktok', 'youtube']
  };

  if (isDemoInvitation) {
    alert('テストモードでは、許諾内容も保存・送信されません。写真の登録操作と画面確認だけを行えます。');
    return;
  }

  const res = await window.goenApi.submitSpotConsent(payload);
  if (res.ok) {
    alert(action === 'CONSENT' ? 'ご承諾を安全に受け付けました。誠にありがとうございます！' : '辞退のご連絡を受け付けました。ご協力ありがとうございました。');
    await verifyToken();
  } else {
    alert('エラー: ' + (res.error || '送信に失敗しました'));
  }
}
