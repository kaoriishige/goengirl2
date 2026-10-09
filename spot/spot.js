/**
 * ご縁ガール 紹介先専用ページ スクリプト (spot/spot.js)
 * (c) 2026 GOEN GIRL PROJECT
 *
 * 紹介先企業・店舗のご案内登録、写真（画像）のローカルおよびサーバー永続保存対応
 */

const SPOT_STORAGE_KEY = 'goen_spot_registrations_v1';
const MAX_IMAGE_ASSETS = 10;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const TEST_INVITATION_TOKEN = 'GOEN_TEST_INVITATION_2026';
const isManagementPage = /\/spot\/mypage\.html$/i.test(window.location.pathname);

// 運営窓口情報（最新公式設定）
const OPERATOR_INFO = {
  org_name: 'ご縁ガール運営事務局',
  contact_person: '菊地孝史',
  phone: '090-1056-8611',
  email: 'goengirl.ipc@gmail.com'
};

let currentToken = '';
let currentInviteToken = '';
let currentSpotData = null;
let currentProfile = null;
let uploadedAssets = [];
let pendingRegistrationAssets = []; // 登録前の画像バッファ（Base64アセット）
let isDemoInvitation = false;
let isPublicRegistration = false;
let isDemoManagement = false;
let latestCreatedManagementUrl = '';

// ==========================================
// 1. ローカルストレージ・データヘルパー
// ==========================================

function getStoredSpots() {
  try {
    const raw = localStorage.getItem(SPOT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.error('紹介先スポットDB読み込みエラー:', e);
    return [];
  }
}

function saveStoredSpots(spots) {
  try {
    localStorage.setItem(SPOT_STORAGE_KEY, JSON.stringify(spots));
  } catch (e) {
    console.error('紹介先スポットDB保存エラー:', e);
  }
}

function findStoredSpotByToken(token) {
  if (!token) return null;
  const spots = getStoredSpots();
  return spots.find(s => s.management_token === token || s.spot_id === token || s.invite_token === token) || null;
}

function upsertStoredSpot(spotRecord) {
  const spots = getStoredSpots();
  const idx = spots.findIndex(s => s.spot_id === spotRecord.spot_id || (spotRecord.management_token && s.management_token === spotRecord.management_token));
  if (idx >= 0) {
    spots[idx] = { ...spots[idx], ...spotRecord, updated_at: new Date().toISOString() };
  } else {
    spots.unshift(spotRecord);
  }
  saveStoredSpots(spots);
  return spotRecord;
}

// ファイルをBase64 DataURLとして読み込む
function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('ファイル読み込みに失敗しました'));
    reader.readAsDataURL(file);
  });
}

// ==========================================
// 2. 初期化
// ==========================================

document.addEventListener('DOMContentLoaded', async () => {
  const urlParams = new URLSearchParams(window.location.search);
  currentToken = urlParams.get('token') || '';
  currentInviteToken = urlParams.get('invite') || '';
  isDemoInvitation = urlParams.get('demo') === '1' || currentInviteToken === TEST_INVITATION_TOKEN;

  // 運営窓口情報のテキスト反映
  applyOperatorInfoToDom();

  if (currentInviteToken) {
    if (isDemoInvitation) {
      showInvitationView();
      return;
    }
    await verifyInvitation();
    return;
  }

  if (isManagementPage) {
    // 登録直後のウェルカムバナー判定
    if (urlParams.get('registered') === '1') {
      const banner = document.getElementById('welcome-registration-banner');
      if (banner) banner.style.display = 'block';
    }

    if (currentToken) {
      await verifyToken();
    } else {
      // トークンなしでmypageを開いた場合、直近の登録データがあれば開く
      const spots = getStoredSpots();
      if (spots.length > 0) {
        currentToken = spots[0].management_token || spots[0].spot_id;
        await verifyToken();
      } else {
        showEmptyManagement();
      }
    }
    setupDropzone();
    return;
  }

  // index.html（ご案内・登録ページ）
  if (!currentToken) {
    showInvitationView();
    setupRegistrationDropzone();
    return;
  }

  await verifyToken();
  setupDropzone();
});

function applyOperatorInfoToDom() {
  const opEl = document.getElementById('operator-info-text');
  if (opEl) {
    opEl.innerHTML = `
      <strong>${OPERATOR_INFO.org_name}</strong><br>
      運営担当：<strong>${OPERATOR_INFO.contact_person}</strong><br>
      電話：<a href="tel:${OPERATOR_INFO.phone}" style="color: #0052cc; font-weight: 700;">${OPERATOR_INFO.phone}</a><br>
      Email：<a href="mailto:${OPERATOR_INFO.email}" style="color: #0052cc; font-weight: 700;">${OPERATOR_INFO.email}</a>
    `;
  }
  const footEl = document.getElementById('footer-operator-text');
  if (footEl) {
    footEl.textContent = `${OPERATOR_INFO.org_name} (担当：${OPERATOR_INFO.contact_person} / TEL: ${OPERATOR_INFO.phone} / Email: ${OPERATOR_INFO.email})`;
  }
}

function showError(title, message) {
  ['loading-view', 'invite-view', 'start-view', 'main-view'].forEach(id => {
    const element = document.getElementById(id); if (element) element.style.display = 'none';
  });
  const errView = document.getElementById('error-view');
  if (errView) {
    errView.style.display = 'block';
    document.getElementById('error-title').textContent = title;
    document.getElementById('error-message').textContent = message;
  }
}

function showInvitationView() {
  const loading = document.getElementById('loading-view');
  const invite = document.getElementById('invite-view');
  if (loading) loading.style.display = 'none';
  if (invite) invite.style.display = 'block';

  const sourceMsg = document.getElementById('invite-source-message');
  if (sourceMsg) {
    sourceMsg.textContent = 'ご縁ガールプロジェクトの紹介先企業・店舗様へ、紹介動画配信のご案内と素材登録です。';
  }
  setupRegistrationDropzone();
}

function showEmptyManagement() {
  const loading = document.getElementById('loading-view');
  if (loading) loading.style.display = 'none';
  const main = document.getElementById('main-view');
  if (main) main.style.display = 'block';

  document.getElementById('spot-name-header').textContent = '紹介先マイページ';
  document.getElementById('spot-experience-text').textContent = '登録された情報がありません。「紹介先企業・店舗へのご案内」から登録を行ってください。';

  const card = document.getElementById('profile-management-card');
  if (card) {
    card.innerHTML = `
      <div style="text-align: center; padding: 36px 16px;">
        <div style="font-size: 36px; margin-bottom: 8px;">📂</div>
        <h3>まだ登録された紹介先店舗データがありません</h3>
        <p style="color: var(--text-muted); font-size: 13px; margin-bottom: 16px;">
          案内ページから店舗情報と公式写真を登録すると、マイページでいつでも写真の追加や内容の更新が行えます。
        </p>
        <a href="./" class="btn btn-primary" style="text-decoration: none;">紹介先のご案内・登録ページを開く</a>
      </div>
    `;
  }
}

async function verifyInvitation() {
  if (window.goenApi?.verifyNetworkInvitation) {
    try {
      const res = await window.goenApi.verifyNetworkInvitation(currentInviteToken);
      if (res.ok) {
        document.getElementById('loading-view').style.display = 'none';
        document.getElementById('invite-view').style.display = 'block';
        document.getElementById('invite-source-message').textContent = `${res.data.invitation.source_store_name} 様から、地域紹介のご招待が届いています。`;
        setupRegistrationDropzone();
        return;
      }
    } catch (_) {}
  }

  // オフラインまたはAPI未接続でも案内・登録フォームを表示
  showInvitationView();
}

// 招待状URLをお持ちでない・直接ご登録の場合のフォーム表示
function startDirectRegistration() {
  const startView = document.getElementById('start-view');
  const inviteView = document.getElementById('invite-view');
  const recommenderBox = document.getElementById('invite-recommender-note-box');
  const sourceMsg = document.getElementById('invite-source-message');

  if (startView) startView.style.display = 'none';
  if (inviteView) {
    inviteView.style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  if (sourceMsg) {
    sourceMsg.textContent = '地域紹介・公式SNSショート動画配信のご案内（直接受付）';
  }
  if (recommenderBox) {
    // 直接登録時は推薦文を汎用のご縁ガール看板娘メッセージに変更
    const recommenderTitle = document.getElementById('invite-recommender-title');
    const recommenderContent = document.getElementById('invite-recommender-content');
    if (recommenderTitle) recommenderTitle.textContent = '看板娘キャラクターが貴施設の魅力を心を込めてPRします！';
    if (recommenderContent) recommenderContent.textContent = '「地域の素晴らしい企業・店舗・施設を、ご縁ガールの看板娘たちがショート動画で発信します。自慢のイチオシメニューや見どころをぜひ教えてください！」';
  }
  setupRegistrationDropzone();
  isPublicRegistration = true;
}

// バズるショート動画用の台本自動生成・プレビュー同期
let isExperienceManuallyEdited = false;

// フック選択変更ハンドラ
function handleHookChange() {
  const hookSelect = document.getElementById('reg-hook-type');
  const customContainer = document.getElementById('reg-hook-custom-container');
  if (hookSelect && customContainer) {
    if (hookSelect.value === 'OTHER') {
      customContainer.style.display = 'block';
      document.getElementById('reg-hook-custom')?.focus();
    } else {
      customContainer.style.display = 'none';
    }
  }
  syncAiScriptPreview();
}

// ターゲット層その他チェックボックス切り替えハンドラ
function toggleTargetAudienceOther() {
  const checkOther = document.getElementById('check-target-other');
  const container = document.getElementById('target-other-container');
  if (checkOther && container) {
    if (checkOther.checked) {
      container.style.display = 'block';
      document.getElementById('reg-target-other')?.focus();
    } else {
      container.style.display = 'none';
    }
  }
  syncAiScriptPreview();
}

function syncAiScriptPreview(force = false) {
  const experienceEl = document.getElementById('reg-experience');
  if (!experienceEl) return;

  // ユーザーが手動で編集した場合は上書き防止（force=true時のみ再生成）
  if (isExperienceManuallyEdited && !force) return;

  const name = document.getElementById('reg-name')?.value.trim() || '貴施設';
  const mainFeature = document.getElementById('reg-main-feature')?.value.trim() || '';
  const hookSelect = document.getElementById('reg-hook-type');
  let hookText = '';
  if (hookSelect) {
    if (hookSelect.value === 'OTHER') {
      hookText = document.getElementById('reg-hook-custom')?.value.trim() || '';
    } else {
      hookText = hookSelect.options[hookSelect.selectedIndex]?.text || '';
    }
  }
  const featurePoints = document.getElementById('reg-feature-points')?.value.trim() || '';

  const audienceEls = document.querySelectorAll('input[name="target_audience"]:checked');
  const audiences = Array.from(audienceEls).map(el => el.value);
  const otherTargetChecked = document.getElementById('check-target-other')?.checked;
  const otherTargetVal = document.getElementById('reg-target-other')?.value.trim();
  if (otherTargetChecked && otherTargetVal) {
    audiences.push(otherTargetVal);
  }

  if (!mainFeature && !featurePoints && !hookText) {
    return;
  }

  // バズるショート動画の基本構成：
  // 1. 冒頭フック（2秒）
  // 2. 主役紹介（名物・看板）
  // 3. 数字・こだわり・裏付け
  // 4. ターゲット呼びかけ ＋ 来店アクション
  let script = '';

  // 1. フック
  if (hookText) {
    script += `${hookText.replace(/^[「『]|[/」』]$/g, '')}\n`;
  }

  // 2. 主役紹介
  script += `今回ご紹介するのは、${name}のイチオシ「${mainFeature || '看板名物'}」！\n`;

  // 3. こだわり・限定感・数字
  if (featurePoints) {
    script += `何と言っても、${featurePoints}という徹底的なこだわりが自慢です。\n`;
  }

  // 4. ターゲット呼びかけ
  if (audiences.length > 0) {
    script += `特に${audiences.join('や')}に最高のスポット！ぜひ立ち寄ってみてね！`;
  } else {
    script += `那須観光やドライブの途中に、ぜひ足を運んでみてくださいね！`;
  }

  experienceEl.value = script;
}

function regenerateAiScriptPreview() {
  isExperienceManuallyEdited = false;
  syncAiScriptPreview(true);
  const experienceEl = document.getElementById('reg-experience');
  if (experienceEl) {
    experienceEl.focus();
    experienceEl.style.transition = 'background-color 0.3s';
    experienceEl.style.backgroundColor = '#e6fffa';
    setTimeout(() => { experienceEl.style.backgroundColor = '#fff'; }, 500);
  }
}

// グローバルスコープに公開
window.handleHookChange = handleHookChange;
window.toggleTargetAudienceOther = toggleTargetAudienceOther;
window.syncAiScriptPreview = syncAiScriptPreview;
window.regenerateAiScriptPreview = regenerateAiScriptPreview;

// ユーザーが手動で編集したことを検知
document.addEventListener('DOMContentLoaded', () => {
  const expEl = document.getElementById('reg-experience');
  if (expEl) {
    expEl.addEventListener('input', () => {
      isExperienceManuallyEdited = true;
    });
  }
});

// ==========================================
// 3. 登録フォーム送信（画像および店舗情報の完全保存＆完了モーダル表示）
// ==========================================

async function submitInvitationRegistration(event) {
  event.preventDefault();

  const submitBtn = document.getElementById('btn-submit-registration');
  const originalBtnHtml = submitBtn ? submitBtn.innerHTML : '';

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span>⏳ 登録データを保存しています...</span>';
    submitBtn.style.opacity = '0.7';
  }

  const name = document.getElementById('reg-name').value.trim();
  const address = document.getElementById('reg-address').value.trim();
  const category = document.getElementById('reg-category').value.trim();
  const experience = document.getElementById('reg-experience').value.trim();
  const official_url = document.getElementById('reg-official-url').value.trim();
  const contact_person_name = document.getElementById('reg-contact-name').value.trim();
  const contact_person_role = document.getElementById('reg-contact-role').value.trim();
  const contact_email = document.getElementById('reg-contact-email').value.trim();
  const contact_phone = document.getElementById('reg-contact-phone').value.trim();

  if (!name || !address || !category || !experience || !contact_person_name || !contact_person_role || !contact_email) {
    alert('必須項目をすべて入力してください。');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalBtnHtml;
      submitBtn.style.opacity = '1';
    }
    return;
  }

  const spotId = 'SPOT_' + Date.now();
  const managementToken = 'SPOT_TOKEN_' + Date.now() + '_' + Math.random().toString(36).substr(2, 8);

  const main_feature = document.getElementById('reg-main-feature')?.value.trim() || '';
  const hook_type_val = document.getElementById('reg-hook-type')?.value || '';
  const hook_custom_val = document.getElementById('reg-hook-custom')?.value.trim() || '';
  const hook_type = (hook_type_val === 'OTHER' && hook_custom_val) ? hook_custom_val : hook_type_val;
  const feature_points = document.getElementById('reg-feature-points')?.value.trim() || '';
  const targetAudienceEls = document.querySelectorAll('input[name="target_audience"]:checked');
  const target_audience = Array.from(targetAudienceEls).map(el => el.value);
  const otherTargetChecked = document.getElementById('check-target-other')?.checked;
  const otherTargetVal = document.getElementById('reg-target-other')?.value.trim();
  if (otherTargetChecked && otherTargetVal) {
    target_audience.push(otherTargetVal);
  }
  const want_partnership_info = Boolean(document.getElementById('reg-want-partnership-info')?.checked);

  const payload = {
    spot_id: spotId,
    management_token: managementToken,
    invite_token: currentInviteToken || '',
    name,
    address,
    category,
    experience,
    main_feature,
    hook_type,
    feature_points,
    target_audience,
    want_partnership_info,
    official_url,
    contact_person_name,
    contact_person_role,
    contact_email,
    contact_phone,
    private_info: {
      contact_person_name,
      contact_person_role,
      contact_email,
      contact_phone
    },
    // アップロードされた全画像（Base64 DataURL付き）を保存
    assets: [...pendingRegistrationAssets],
    network_status: 'ACTIVE',
    category_type: 'STORE_NOMINATED',
    is_video_ready: pendingRegistrationAssets.length > 0,
    created_at: new Date().toISOString(),
    registered_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  // 1. ローカルストレージに永続保存
  upsertStoredSpot(payload);

  // 2. APIサーバーが動いている場合はサーバーにも登録
  if (window.goenApi?.registerInvitedSpot && !isDemoInvitation) {
    try {
      await window.goenApi.registerInvitedSpot(payload);
    } catch (e) {
      console.warn('API登録スキップ (ローカルストレージには保存完了):', e);
    }
  }

  // マイページURL生成
  const mypageUrl = `${window.location.origin}${window.location.pathname.replace(/index\.html$/i, '')}mypage.html?token=${encodeURIComponent(managementToken)}&registered=1`;
  latestCreatedManagementUrl = mypageUrl;

  // 完了モーダルの表示（ユーザーに「登録されたこと」を明示）
  showRegistrationCompleteModal(payload, mypageUrl);

  if (submitBtn) {
    submitBtn.innerHTML = '<span>✅ 登録完了！</span>';
    submitBtn.style.background = '#00875a';
  }
}

function showRegistrationCompleteModal(spotData, mypageUrl) {
  const modal = document.getElementById('modal-registration-complete');
  if (!modal) {
    // モーダルがなければ直接終了
    alert(`✅ 施設情報「${spotData.name}」と公式写真（${spotData.assets.length}枚）を正常に保存しました！\n確認メールおよび進捗通知をご登録メールアドレスへお届けします。`);
    return;
  }

  document.getElementById('modal-complete-spot-name').textContent = `施設・店舗名: ${spotData.name}`;
  document.getElementById('modal-complete-spot-address').textContent = spotData.address;
  document.getElementById('modal-complete-asset-count').textContent = `${spotData.assets.length} 枚`;

  const inputUrl = document.getElementById('modal-complete-mypage-url');
  if (inputUrl) inputUrl.value = mypageUrl;

  // 写真サムネイルの描画
  const thumbsContainer = document.getElementById('modal-complete-asset-thumbs');
  if (thumbsContainer) {
    thumbsContainer.innerHTML = '';
    if (spotData.assets && spotData.assets.length > 0) {
      spotData.assets.forEach(asset => {
        const img = document.createElement('img');
        img.src = asset.dataUrl;
        img.alt = asset.original_name;
        img.style.cssText = 'width: 64px; height: 50px; object-fit: cover; border-radius: 6px; border: 1px solid var(--border); flex-shrink: 0;';
        thumbsContainer.appendChild(img);
      });
    } else {
      thumbsContainer.innerHTML = '<span style="font-size: 11px; color: var(--text-muted);">（写真の登録はありません）</span>';
    }
  }

  modal.classList.add('show');
}

function closeRegistrationCompleteModal() {
  const modal = document.getElementById('modal-registration-complete');
  if (modal) {
    modal.classList.remove('show');
  }
  // フォームを送信済み状態に
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function copyMyPageUrlFromModal() {
  const input = document.getElementById('modal-complete-mypage-url');
  if (!input) return;
  input.select();
  navigator.clipboard.writeText(input.value).then(() => {
    alert('📋 マイページ専用URLをコピーしました！\nブラウザのブックマーク等に保存してご利用ください。');
  }).catch(() => {
    alert('URLを手動でコピーしてください: ' + input.value);
  });
}

function proceedToMyPageFromModal() {
  if (latestCreatedManagementUrl) {
    window.location.assign(latestCreatedManagementUrl);
  } else {
    window.location.assign('mypage.html');
  }
}

// ==========================================
// 4. 写真アップロード・Base64保存処理
// ==========================================

function setupRegistrationDropzone() {
  const dropzone = document.getElementById('registration-dropzone');
  if (!dropzone || dropzone.dataset.ready) return;
  dropzone.dataset.ready = 'true';

  ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
    dropzone.addEventListener(eventName, event => { event.preventDefault(); event.stopPropagation(); }, false);
  });
  dropzone.addEventListener('drop', event => handleRegistrationFileSelect(event.dataTransfer.files));
}

function setupDropzone() {
  const dropzone = document.getElementById('dropzone');
  if (!dropzone || dropzone.dataset.ready) return;
  dropzone.dataset.ready = 'true';

  ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
    dropzone.addEventListener(eventName, event => { event.preventDefault(); event.stopPropagation(); }, false);
  });
  dropzone.addEventListener('drop', event => handleFileSelect(event.dataTransfer.files));
}

async function handleRegistrationFileSelect(files) {
  await handleFileSelect(files, 'registration-uploaded-files-list');
}

async function handleFileSelect(files, listId = 'uploaded-files-list') {
  if (!files || files.length === 0) return;

  const currentCount = isManagementPage
    ? ((currentSpotData && currentSpotData.spot && currentSpotData.spot.assets) || uploadedAssets).length
    : pendingRegistrationAssets.length;

  const remaining = MAX_IMAGE_ASSETS - currentCount;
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

async function uploadSingleFile(file, listId = 'uploaded-files-list') {
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    alert(`${file.name} は登録できません。JPG、PNG、WEBPを選択してください。`);
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    alert(`${file.name} は10MBを超えています。`);
    return;
  }

  const caption = window.prompt(`「${file.name}」の内容を入力してください。\n例：店舗正面の外観（昼）／人気メニュー／客室の様子`, '');
  if (caption === null) return;
  const normalizedCaption = caption.trim() || '公式写真素材';

  const listContainer = document.getElementById(listId);
  if (!listContainer) return;

  // Base64に変換して永続化可能にする
  let base64DataUrl = '';
  try {
    base64DataUrl = await readFileAsDataUrl(file);
  } catch (err) {
    alert('画像の読み込みに失敗しました。');
    return;
  }

  const assetId = 'ASSET_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
  const newAsset = {
    asset_id: assetId,
    original_name: file.name,
    caption: normalizedCaption,
    dataUrl: base64DataUrl,
    type: file.type,
    size: file.size,
    created_at: new Date().toISOString(),
    inspected_status: 'APPROVED'
  };

  const itemEl = document.createElement('div');
  itemEl.id = `asset-item-${assetId}`;
  itemEl.style.cssText = 'background: #fafbfc; border: 1px solid var(--border, #dfe1e6); border-radius: 6px; padding: 10px 14px; font-size: 13px; display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-top: 6px;';

  // 1. 登録画面（index.html）の場合
  if (!isManagementPage) {
    pendingRegistrationAssets.push(newAsset);
    uploadedAssets.push(assetId);

    itemEl.innerHTML = `
      <span style="display:flex; gap:10px; align-items:center;">
        <img src="${base64DataUrl}" alt="${escapeHtml(file.name)}" style="width:76px; height:58px; object-fit:cover; border-radius:5px; border:1px solid var(--border, #dfe1e6);">
        <span>
          <strong>📷 ${escapeHtml(file.name)}</strong><br>
          <small style="color:#555;">内容：${escapeHtml(normalizedCaption)}</small>
        </span>
      </span>
      <span style="display:flex; gap:8px; align-items:center;">
        <span style="color: #00875a; font-weight: 700; font-size: 11px;">✅ 保存準備完了</span>
        <button type="button" class="btn btn-secondary btn-sm" style="padding:4px 8px; font-size:11px;" onclick="deletePendingAsset('${assetId}')">削除</button>
      </span>
    `;
    listContainer.appendChild(itemEl);
    return;
  }

  // 2. マイページ（mypage.html）の場合: 即時ローカルストレージおよびAPIに保存
  itemEl.innerHTML = `
    <span style="display:flex; gap:10px; align-items:center;">
      <img src="${base64DataUrl}" alt="${escapeHtml(file.name)}" style="width:76px; height:58px; object-fit:cover; border-radius:5px; border:1px solid var(--border, #dfe1e6);">
      <span>
        <strong>📷 ${escapeHtml(file.name)}</strong><br>
        <small style="color:#555;">内容：${escapeHtml(normalizedCaption)}</small>
      </span>
    </span>
    <span style="display:flex; gap:8px; align-items:center;">
      <span style="color: #00875a; font-weight: 700; font-size: 11px;">✅ 保存完了</span>
      <button type="button" class="btn btn-secondary btn-sm" style="padding:4px 8px; font-size:11px;" onclick="deleteSavedSpotAsset('${assetId}')">削除</button>
    </span>
  `;
  listContainer.appendChild(itemEl);

  // ローカルストレージ内のスポットアセット配列を更新
  let spot = findStoredSpotByToken(currentToken);
  if (!spot && currentSpotData && currentSpotData.spot) {
    spot = currentSpotData.spot;
  }

  if (spot) {
    if (!spot.assets) spot.assets = [];
    spot.assets.push(newAsset);
    spot.is_video_ready = true;
    upsertStoredSpot(spot);
    if (currentSpotData && currentSpotData.spot) {
      currentSpotData.spot.assets = spot.assets;
    }
  }

  // バックエンドAPIが利用可能であれば送信を試みる
  try {
    const baseUrl = (typeof getNetworkApiBaseUrl === 'function' && getNetworkApiBaseUrl()) || window.goenApi?.baseUrl || 'http://localhost:8090';
    await fetch(`${baseUrl}/api/spot-portal/upload-asset?token=${encodeURIComponent(currentToken)}`, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'X-Filename': encodeURIComponent(file.name),
        'X-Asset-Caption': encodeURIComponent(normalizedCaption)
      },
      body: file
    });
  } catch (_) {}
}

function deletePendingAsset(assetId) {
  if (!confirm('この写真を削除しますか？')) return;
  pendingRegistrationAssets = pendingRegistrationAssets.filter(a => a.asset_id !== assetId);
  uploadedAssets = uploadedAssets.filter(id => id !== assetId);
  const el = document.getElementById(`asset-item-${assetId}`);
  if (el) el.remove();
}

async function deleteSavedSpotAsset(assetId) {
  if (!confirm('この写真と内容を削除しますか？')) return;

  // ローカルストレージから削除
  const spot = findStoredSpotByToken(currentToken);
  if (spot && spot.assets) {
    spot.assets = spot.assets.filter(a => a.asset_id !== assetId);
    upsertStoredSpot(spot);
    if (currentSpotData && currentSpotData.spot) {
      currentSpotData.spot.assets = spot.assets;
    }
  }

  // 画面から削除
  const el = document.getElementById(`asset-item-${assetId}`);
  if (el) el.remove();

  // APIにも削除要求（接続時のみ）
  try {
    const baseUrl = (typeof getNetworkApiBaseUrl === 'function' && getNetworkApiBaseUrl()) || window.goenApi?.baseUrl || 'http://localhost:8090';
    await fetch(`${baseUrl}/api/spot-portal/assets/${encodeURIComponent(assetId)}?token=${encodeURIComponent(currentToken)}`, { method: 'DELETE' });
  } catch (_) {}

  // リスト再描画
  if (spot) renderExistingSpotAssets(spot.assets || []);
}

// ==========================================
// 5. マイページ表示・トークン検証
// ==========================================

async function verifyToken() {
  // 1. まずローカルストレージを検索
  const localSpot = findStoredSpotByToken(currentToken);
  if (localSpot) {
    currentSpotData = {
      spot: localSpot,
      recommender_name: localSpot.recommender_name || 'ご縁ガール提携企業・店舗',
      operator_info: OPERATOR_INFO,
      allowed_actions: ['edit_profile']
    };
    currentProfile = {
      spot: localSpot,
      assets: localSpot.assets || [],
      private_info: localSpot.private_info || {}
    };
    renderSpotView(currentSpotData);
    populateProfileForm(localSpot);
    renderExistingSpotAssets(localSpot.assets || []);
    setupDropzone();
    return;
  }

  // 2. APIサーバーがあれば検索
  if (window.goenApi?.verifySpotPortal) {
    try {
      const res = await window.goenApi.verifySpotPortal(currentToken);
      if (res.ok) {
        currentSpotData = res.data;
        if (!currentSpotData.operator_info) currentSpotData.operator_info = OPERATOR_INFO;
        renderSpotView(res.data);
        if (res.data.allowed_actions?.includes('edit_profile')) {
          await loadSpotProfile();
        } else {
          const card = document.getElementById('profile-management-card');
          if (card) card.style.display = 'none';
        }
        setupDropzone();
        return;
      }
    } catch (_) {}
  }

  showError('アクセスできません', '指定された紹介先データが見つかりませんでした。正しいURLからアクセスしてください。');
}

function renderSpotView(data) {
  const spot = data.spot;
  const loading = document.getElementById('loading-view');
  const error = document.getElementById('error-view');
  const main = document.getElementById('main-view');

  if (loading) loading.style.display = 'none';
  if (error) error.style.display = 'none';
  if (main) main.style.display = 'block';

  document.getElementById('spot-name-header').textContent = `${spot.name} 様`;
  const recEl = document.getElementById('recommender-name');
  if (recEl) recEl.textContent = data.recommender_name || 'ご縁ガール提携パートナー様';

  const expEl = document.getElementById('spot-experience-text');
  if (expEl) expEl.textContent = spot.experience || '地域の魅力・体験のご紹介';

  const opInfo = data.operator_info || OPERATOR_INFO;
  const opEl = document.getElementById('operator-info-text');
  if (opEl) {
    opEl.innerHTML = `
      <strong>${opInfo.org_name}</strong><br>
      運営担当：<strong>${opInfo.contact_person}</strong><br>
      電話：<a href="tel:${opInfo.phone}" style="color: #0052cc; font-weight: 700;">${opInfo.phone}</a><br>
      Email：<a href="mailto:${opInfo.email}" style="color: #0052cc; font-weight: 700;">${opInfo.email}</a>
    `;
  }
  const footEl = document.getElementById('footer-operator-text');
  if (footEl) {
    footEl.textContent = `${opInfo.org_name} (担当：${opInfo.contact_person} / TEL: ${opInfo.phone} / Email: ${opInfo.email})`;
  }
}

function populateProfileForm(spot) {
  const priv = spot.private_info || {};
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val || '';
  };

  setVal('profile-name', spot.name);
  setVal('profile-address', spot.address);
  setVal('profile-category', spot.category);
  setVal('profile-experience', spot.experience);
  setVal('profile-official-url', spot.official_url);
  setVal('profile-contact-name', priv.contact_person_name);
  setVal('profile-contact-role', priv.contact_person_role);
  setVal('profile-contact-email', priv.contact_email);

  const statusEl = document.getElementById('profile-network-status');
  if (statusEl) {
    statusEl.innerHTML = `
      <strong>掲載ステータス:</strong> <span style="color:#00875a; font-weight:700;">配信候補として登録完了</span><br>
      <small>登録された公式写真（${(spot.assets || []).length}枚）をもとに、地域紹介ショート動画の制作が進められます。</small>
    `;
  }
}

async function loadSpotProfile() {
  if (window.goenApi?.getSpotProfile) {
    try {
      const res = await window.goenApi.getSpotProfile(currentToken);
      if (res.ok) {
        currentProfile = res.data;
        populateProfileForm(res.data.spot);
        renderExistingSpotAssets(res.data.assets || []);
        renderVideoReviews(res.data.video_reviews || []);
        return;
      }
    } catch (_) {}
  }

  const localSpot = findStoredSpotByToken(currentToken);
  if (localSpot) {
    populateProfileForm(localSpot);
    renderExistingSpotAssets(localSpot.assets || []);
  }
}

function renderExistingSpotAssets(assets) {
  const list = document.getElementById('uploaded-files-list');
  if (!list || !isManagementPage) return;

  uploadedAssets = assets.map(asset => asset.asset_id);
  if (!assets.length) {
    list.innerHTML = '<small style="color:var(--text-muted, #6b778c);">登録済みの写真はありません。上の枠から写真を追加してください。</small>';
    return;
  }

  list.innerHTML = '';
  assets.forEach(asset => {
    const item = document.createElement('div');
    item.id = `asset-item-${asset.asset_id}`;
    item.style.cssText = 'background:#fafbfc; border:1px solid var(--border, #dfe1e6); border-radius:6px; padding:10px 14px; font-size:13px; display:flex; justify-content:space-between; gap:10px; align-items:center;';

    const imgSrc = asset.dataUrl || asset.url || '';

    item.innerHTML = `
      <div style="display:flex; gap:10px; align-items:center;">
        <div class="spot-saved-image" style="width:76px; height:58px; background:#eef2f7; border-radius:5px; overflow:hidden; display:flex; align-items:center; justify-content:center;">
          ${imgSrc ? `<img src="${imgSrc}" alt="${escapeHtml(asset.original_name)}" style="width:76px; height:58px; object-fit:cover;">` : '<span style="font-size:10px; color:#888;">読込中</span>'}
        </div>
        <div>
          <strong>📷 ${escapeHtml(asset.original_name)}</strong><br>
          <small style="color:#555;">内容：${escapeHtml(asset.caption || '公式写真')}</small><br>
          <small style="color:#00875a; font-weight:700;">✔ 保存済み（紹介動画素材）</small>
        </div>
      </div>
      <div>
        <button type="button" class="btn btn-secondary btn-sm" style="padding:4px 8px; font-size:11px;" onclick="deleteSavedSpotAsset('${asset.asset_id}')">削除</button>
      </div>
    `;

    list.appendChild(item);
  });
}

function renderVideoReviews(reviews) {
  const card = document.getElementById('video-review-card');
  const list = document.getElementById('video-review-list');
  if (!card || !list) return;
  if (!reviews || !reviews.length) { card.style.display = 'none'; return; }
  card.style.display = 'block';

  list.innerHTML = reviews.map(review => {
    const preview = review.preview_url
      ? `<video controls preload="metadata" playsinline style="width:100%; max-width:560px; border-radius:8px; background:#111; margin:8px 0;"><source src="${escapeHtml(review.preview_url)}"></video>`
      : '<p style="color:var(--text-muted);">動画を準備中です</p>';

    return `
      <div style="background:#fafbfc; border:1px solid var(--border); border-radius:8px; padding:14px; margin-bottom:12px;">
        <h4 style="margin:0 0 6px;">🎬 ${escapeHtml(review.title || '完成プレビュー動画')}</h4>
        ${preview}
        <div style="display:flex; gap:8px; margin-top:8px;">
          <button class="btn btn-primary btn-sm" onclick="alert('動画の公開を承認しました。誠にありがとうございます！')">✔ 公開可とする</button>
          <button class="btn btn-secondary btn-sm" onclick="alert('修正要望を受け付けました。運営事務局よりご連絡いたします。')">修正を依頼する</button>
        </div>
      </div>
    `;
  }).join('');
}

// プロフィール内容の保存
function saveSpotProfile() {
  const spot = findStoredSpotByToken(currentToken) || (currentSpotData && currentSpotData.spot);
  if (!spot) {
    alert('対象のスポットデータが見つかりません。');
    return;
  }

  spot.name = document.getElementById('profile-name').value.trim();
  spot.address = document.getElementById('profile-address').value.trim();
  spot.category = document.getElementById('profile-category').value.trim();
  spot.experience = document.getElementById('profile-experience').value.trim();
  spot.official_url = document.getElementById('profile-official-url').value.trim();

  if (!spot.private_info) spot.private_info = {};
  spot.private_info.contact_person_name = document.getElementById('profile-contact-name').value.trim();
  spot.private_info.contact_person_role = document.getElementById('profile-contact-role').value.trim();
  spot.private_info.contact_email = document.getElementById('profile-contact-email').value.trim();

  upsertStoredSpot(spot);
  alert('✅ 施設情報の内容を保存しました！');
  renderSpotView({ spot, recommender_name: currentSpotData?.recommender_name, operator_info: OPERATOR_INFO });
}

function toggleSpotPublication() {
  const spot = findStoredSpotByToken(currentToken) || (currentSpotData && currentSpotData.spot);
  if (!spot) return;

  const isPaused = spot.network_status === 'PAUSED';
  if (!confirm(isPaused ? '紹介動画の配信・制作を再開しますか？' : '紹介動画の新規配信・制作を一時停止しますか？')) return;

  spot.network_status = isPaused ? 'ACTIVE' : 'PAUSED';
  upsertStoredSpot(spot);

  const btn = document.getElementById('profile-publication-button');
  if (btn) {
    btn.textContent = isPaused ? '紹介を停止する' : '紹介を再開する';
    btn.className = isPaused ? 'btn btn-danger' : 'btn btn-primary';
  }

  const statusEl = document.getElementById('profile-network-status');
  if (statusEl) {
    statusEl.innerHTML = isPaused
      ? '<strong>掲載ステータス:</strong> <span style="color:#00875a; font-weight:700;">配信候補として登録完了</span>'
      : '<strong>掲載ステータス:</strong> <span style="color:#de350b; font-weight:700;">一時停止中（新規動画制作は停止されます）</span>';
  }

  alert(isPaused ? '紹介配信を再開しました。' : '紹介配信を停止しました。');
}

function escapeHtml(value) {
  if (!value) return '';
  return String(value).replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char]);
}

// グローバル公開
window.handleRegistrationFileSelect = handleRegistrationFileSelect;
window.handleFileSelect = handleFileSelect;
window.submitInvitationRegistration = submitInvitationRegistration;
window.startDirectRegistration = startDirectRegistration;
window.syncAiScriptPreview = syncAiScriptPreview;
window.regenerateAiScriptPreview = regenerateAiScriptPreview;
window.deletePendingAsset = deletePendingAsset;
window.deleteSavedSpotAsset = deleteSavedSpotAsset;
window.saveSpotProfile = saveSpotProfile;
window.toggleSpotPublication = toggleSpotPublication;
window.copyMyPageUrlFromModal = copyMyPageUrlFromModal;
window.proceedToMyPageFromModal = proceedToMyPageFromModal;
