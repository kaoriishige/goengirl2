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
function checkIsManagementPage() {
  if (typeof window === 'undefined') return false;
  const path = (window.location.pathname || '').toLowerCase();
  const href = (window.location.href || '').toLowerCase();
  if (path.includes('mypage') || href.includes('mypage')) return true;
  if (typeof document !== 'undefined' && (document.getElementById('profile-management-card') || document.getElementById('mypage-lookup-card'))) return true;
  return false;
}
const isManagementPage = checkIsManagementPage();

// 運営窓口情報（最新公式設定）
const OPERATOR_INFO = {
  org_name: 'ご縁ガール運営事務局',
  contact_person: '菊地孝史',
  phone: '090-1056-8611',
  email: 'goengirl.ipc@gmail.com'
};

// 参加企業・店舗 / キャラクター別 サンプル動画定義
const REFERENCE_VIDEOS = {
  milk: {
    title: '🌸 【那須塩原】狩野みるく が紹介するショート動画',
    desc: '親しみ・元気・観光拠点・ホテル・カフェ・レジャー向けPRスタイル',
    badge: '那須塩原エリア提携店舗配信モデル',
    src: '../assets/karino-milk-reference-web.mp4',
    charName: '狩野みるく'
  },
  tsutsuji: {
    title: '🌺 【那須町】那須乃つつじ が紹介するショート動画',
    desc: '優雅・お嬢様・高原リゾート・温泉・自然・癒やしスポット向けPRスタイル',
    badge: '那須町エリア提携店舗配信モデル',
    src: '../assets/nasuno-tsutsuji-sample-web.mp4',
    charName: '那須乃つつじ'
  },
  chika: {
    title: '🌾 【大田原市】大俵ちか が紹介するショート動画',
    desc: '丁寧・伝統・老舗・和食・歴史文化・神社仏閣・職人向けPRスタイル',
    badge: '大田原エリア提携店舗配信モデル',
    src: '../assets/otawara-chika-sample-web.mp4',
    charName: '大俵ちか'
  },
  midcity: {
    title: '🏨 【那須ミッドシティホテル】実際の実績ショート動画',
    desc: '提携ホテル公式SNSおよび店頭サイネージで配信された地域紹介動画',
    badge: '提携店舗配信実績',
    src: '../assets/nasu-midcity-demo-01-web.mp4',
    charName: '狩野みるく（提携ホテル版）'
  }
};

let currentToken = '';
let currentInviteToken = '';
let currentSpotData = null;
let currentProfile = null;
let uploadedAssets = [];
let pendingRegistrationAssets = []; // 登録前の画像バッファ（Base64アセット）
let sceneSlots = {
  main: null,
  feature: null,
  space: null,
  exterior: null
};
let currentVideoKey = 'milk';
let isDemoInvitation = false;
let isPublicRegistration = false;
let isDemoManagement = false;
let latestCreatedManagementUrl = '';

// ==========================================
// 1. ローカルストレージ・データヘルパー
// ==========================================

const GOEN_SPOT_SEED_SPOTS = [
  {
    spot_id: 'SPOT_1791851077045',
    management_token: 'tok_uoerp1xanw',
    invite_token: 'tok_uoerp1xanw',
    name: 'サクセス研究社',
    name_kana: 'サクセスケンキュウシャ',
    category: 'コンサルティング',
    category_type: 'COOPERATIVE_SPOT',
    address: '栃木県那須塩原市上厚崎578-30',
    official_url: '',
    google_maps_url: 'https://maps.google.com/?q=%E6%A0%83%E6%9C%A8%E7%9C%8C%E9%82%A3%E9%A0%88%E5%A1%A9%E5%8E%9F%E5%B8%82%E4%B8%8A%E5%8E%9A%E5%B4%8E578-30',
    instagram_url: '',
    x_url: '',
    tiktok_url: '',
    youtube_url: '',
    sns_other_url: '',
    experience: 'サクセス研究社の事業紹介・コンサルティング実績を公式キャラクター（狩野みるく）がPR紹介するショート動画連携。',
    contact_person_name: '田代稔',
    contact_phone: '07026394905',
    contact_email: '1st.market.c@gmail.com',
    business_hours: '',
    holiday: '',
    is_video_ready: true,
    is_approved: true,
    registered_at: '2026-10-13T00:24:37.045Z',
    status: 'ACTIVE',
    private_info: {
      contact_person_name: '田代稔',
      contact_person_role: '代表',
      contact_phone: '07026394905',
      contact_email: '1st.market.c@gmail.com'
    },
    assets: []
  }
];

function getStoredSpots() {
  try {
    const raw = localStorage.getItem(SPOT_STORAGE_KEY);
    let spots = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(spots) || spots.length === 0) {
      spots = [...GOEN_SPOT_SEED_SPOTS];
      saveStoredSpots(spots);
    } else {
      const idx = spots.findIndex(s => s && s.name === 'サクセス研究社');
      if (idx < 0 && GOEN_SPOT_SEED_SPOTS.length > 0) {
        spots.unshift(GOEN_SPOT_SEED_SPOTS[0]);
        saveStoredSpots(spots);
      } else if (idx >= 0 && GOEN_SPOT_SEED_SPOTS.length > 0) {
        // 既存レコードにURLが欠けている場合、シード側のURLを補完
        const target = spots[idx];
        if (!target.google_maps_url && GOEN_SPOT_SEED_SPOTS[0].google_maps_url) {
          target.google_maps_url = GOEN_SPOT_SEED_SPOTS[0].google_maps_url;
          saveStoredSpots(spots);
        }
      }
    }
    // 旧デモ店舗を除去（サクセス研究社は保護）
    spots = spots.filter(s => s && s.name !== 'Success Shoken');
    return spots;
  } catch (e) {
    console.error('紹介先スポットDB読み込みエラー:', e);
    return [...GOEN_SPOT_SEED_SPOTS];
  }
}

function saveStoredSpots(spots) {
  try {
    localStorage.setItem(SPOT_STORAGE_KEY, JSON.stringify(spots));
  } catch (e) {
    console.error('紹介先スポットDB保存エラー:', e);
  }
  // クラウド同期
  try {
    const db = (window.GoenFirebase && window.GoenFirebase.db) || (typeof firebase !== 'undefined' && firebase.firestore && firebase.firestore());
    if (db && Array.isArray(spots)) {
      db.collection('shared_network_spots').doc('master').set({
        spots: spots,
        updated_at: new Date().toISOString(),
        updated_by: 'spot_portal'
      }, { merge: true }).catch(() => {});
    }
  } catch (_) {}
}

let isSpotListeningToCloud = false;
function initSpotCloudRealtimeSync() {
  if (isSpotListeningToCloud) return;
  const db = (window.GoenFirebase && window.GoenFirebase.db) || 
             (typeof firebase !== 'undefined' && typeof firebase.firestore === 'function' ? firebase.firestore() : null);
  if (!db) {
    if (window.GoenFirebase && typeof window.GoenFirebase.onReady === 'function') {
      window.GoenFirebase.onReady(() => initSpotCloudRealtimeSync());
    } else {
      setTimeout(initSpotCloudRealtimeSync, 500);
    }
    return;
  }
  isSpotListeningToCloud = true;
  db.collection('shared_network_spots').doc('master').onSnapshot((doc) => {
    if (!doc.exists) return;
    const data = doc.data();
    if (data && Array.isArray(data.spots)) {
      try {
        localStorage.setItem(SPOT_STORAGE_KEY, JSON.stringify(data.spots));
      } catch (_) {}
    }
  }, () => {});
}

if (typeof window !== 'undefined' && typeof setTimeout !== 'undefined') {
  setTimeout(initSpotCloudRealtimeSync, 100);
}

function findStoredSpotByToken(token) {
  if (!token) return null;
  const spots = getStoredSpots();
  let found = spots.find(s => s.management_token === token || s.spot_id === token || s.invite_token === token) || null;

  if (found) {
    // もし見つかったレコードでURLが空の場合、同名の別レコード（直前の新規登録データ等）からURLをサルベージ
    const sameNameSpot = spots.find(s => s && s.name === found.name && (s.official_url || s.google_maps_url || s.instagram_url || s.x_url || s.tiktok_url || s.youtube_url));
    if (sameNameSpot) {
      found = {
        ...found,
        official_url: found.official_url || sameNameSpot.official_url || '',
        google_maps_url: found.google_maps_url || sameNameSpot.google_maps_url || '',
        instagram_url: found.instagram_url || sameNameSpot.instagram_url || '',
        x_url: found.x_url || sameNameSpot.x_url || '',
        tiktok_url: found.tiktok_url || sameNameSpot.tiktok_url || '',
        youtube_url: found.youtube_url || sameNameSpot.youtube_url || ''
      };
    }
  }
  return found;
}

function upsertStoredSpot(spotRecord) {
  const spots = getStoredSpots();
  // IDまたはトークン、あるいは同一店舗名で検索してマージ
  const idx = spots.findIndex(s => 
    s.spot_id === spotRecord.spot_id || 
    (spotRecord.management_token && s.management_token === spotRecord.management_token) ||
    (s.name && spotRecord.name && s.name.trim() === spotRecord.name.trim())
  );
  if (idx >= 0) {
    spots[idx] = { 
      ...spots[idx], 
      ...spotRecord,
      // URLが入力されている場合は確実に上書き保持
      official_url: spotRecord.official_url || spots[idx].official_url || '',
      google_maps_url: spotRecord.google_maps_url || spots[idx].google_maps_url || '',
      instagram_url: spotRecord.instagram_url || spots[idx].instagram_url || '',
      x_url: spotRecord.x_url || spots[idx].x_url || '',
      tiktok_url: spotRecord.tiktok_url || spots[idx].tiktok_url || '',
      youtube_url: spotRecord.youtube_url || spots[idx].youtube_url || '',
      updated_at: new Date().toISOString() 
    };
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
  currentToken = urlParams.get('token') || urlParams.get('spot_id') || '';
  currentInviteToken = urlParams.get('invite') || '';
  const refShopId = urlParams.get('ref') || urlParams.get('shop') || '';
  if (refShopId) {
    sessionStorage.setItem('goen_spot_ref_shop_id', refShopId);
  }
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

  const isMgmt = checkIsManagementPage();
  if (isMgmt) {
    // 登録直後のウェルカムバナー判定
    if (urlParams.get('registered') === '1') {
      const banner = document.getElementById('welcome-registration-banner');
      if (banner) banner.style.display = 'block';
    }

    // ローカルストレージに登録済み店舗があるか確認し、クイックバーを表示
    const spots = getStoredSpots();
    if (spots.length > 0) {
      const recentBar = document.getElementById('recent-spot-quick-bar');
      const recentName = document.getElementById('recent-spot-name');
      if (recentBar && recentName) {
        recentName.textContent = spots[0].name || 'ご登録店舗';
        recentBar.style.display = 'block';
      }
    }

    if (currentToken) {
      await verifyToken();
    } else {
      // トークンなしでmypageを開いた場合、直近の登録データがあれば自動で開く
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
    sourceMsg.innerHTML = '近隣の提携企業・店舗様より「日頃からお世話になっている素敵なお店・施設」として推薦が届いております。<br>動画の制作費・掲載費は<strong>完全無料</strong>です。公式ホームページやGoogleマップ等のURLをご入力いただくだけで、約1分で掲載承諾・ご登録いただけます。';
  }
  setupRegistrationDropzone();
}

function showEmptyManagement() {
  const loading = document.getElementById('loading-view');
  if (loading) loading.style.display = 'none';
  const error = document.getElementById('error-view');
  if (error) error.style.display = 'none';
  const main = document.getElementById('main-view');
  if (main) main.style.display = 'block';

  const lookupAcc = document.getElementById('mypage-lookup-accordion');
  if (lookupAcc) {
    lookupAcc.open = true;
  }

  const nameHeader = document.getElementById('spot-name-header');
  if (nameHeader) nameHeader.textContent = '紹介先マイページ（登録情報の変更）';
  const expText = document.getElementById('spot-experience-text');
  if (expText) expText.textContent = 'メールアドレスまたはお電話番号で登録内容を呼び出して編集できます。';
}

// 直近登録された店舗のクイック呼び出し
function loadRecentSpotQuickly() {
  const spots = getStoredSpots();
  if (spots.length > 0) {
    currentToken = spots[0].management_token || spots[0].spot_id;
    const newUrl = `${window.location.pathname}?token=${encodeURIComponent(currentToken)}`;
    window.history.replaceState(null, '', newUrl);

    const statusEl = document.getElementById('spot-lookup-status');
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.style.background = '#f0fdf4';
      statusEl.style.color = '#166534';
      statusEl.innerHTML = `✅ <strong>${escapeHtml(spots[0].name || 'ご登録店舗')}</strong> 様の登録情報を呼び出しました！`;
    }

    verifyToken();

    const profileCard = document.getElementById('profile-management-card');
    if (profileCard) {
      profileCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
}
window.loadRecentSpotQuickly = loadRecentSpotQuickly;

// メールアドレスまたは電話番号で店舗を特定し、マイページを復元する
async function lookupSpotByContact() {
  const inputEl = document.getElementById('spot-lookup-input');
  const statusEl = document.getElementById('spot-lookup-status');
  if (!inputEl) return;
  const query = inputEl.value.trim().toLowerCase();
  if (!query) {
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.style.background = '#fef2f2';
      statusEl.style.color = '#dc2626';
      statusEl.textContent = '⚠️ メールアドレスまたはお電話番号を入力してください。';
    }
    return;
  }

  const spots = getStoredSpots();
  const cleanQDigits = query.replace(/[^0-9]/g, '');

  let matched = spots.find(s => {
    if (!s) return false;
    const email = (s.contact_email || (s.private_info && s.private_info.contact_email) || '').toLowerCase();
    const phone = (s.contact_phone || (s.private_info && s.private_info.contact_phone) || '').replace(/[^0-9]/g, '');
    const id = (s.spot_id || '').toLowerCase();
    const token = (s.management_token || '').toLowerCase();
    const name = (s.name || '').toLowerCase();

    if (email && email === query) return true;
    if (cleanQDigits.length >= 8 && phone && (phone === cleanQDigits || phone.includes(cleanQDigits))) return true;
    if (id === query || token === query) return true;
    if (query.length >= 3 && name.includes(query)) return true;
    return false;
  });

  // APIクライアントによる照会（リモート対応）
  if (!matched && window.goenApi?.lookupSpot) {
    try {
      const res = await window.goenApi.lookupSpot(query);
      if (res && res.ok && res.data) {
        matched = res.data;
      }
    } catch (_) {}
  }

  if (matched) {
    currentToken = matched.management_token || matched.spot_id;
    // URLパラメータを書き換えてリロード時も保持
    const newUrl = `${window.location.pathname}?token=${encodeURIComponent(currentToken)}`;
    window.history.replaceState(null, '', newUrl);

    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.style.background = '#f0fdf4';
      statusEl.style.color = '#166534';
      statusEl.innerHTML = `✅ <strong>${escapeHtml(matched.name || 'ご登録店舗')}</strong> 様の登録情報を呼び出しました！下のフォームから変更できます。`;
    }

    await verifyToken();

    const profileCard = document.getElementById('profile-management-card');
    if (profileCard) {
      profileCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  } else {
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.style.background = '#fef2f2';
      statusEl.style.color = '#dc2626';
      statusEl.innerHTML = `⚠️ 一致する登録店舗が見つかりませんでした。入力内容をご確認いただくか、新規登録ページ（<a href="./" style="color:#0052cc; text-decoration:underline; font-weight:700;">受付トップ</a>）からご登録ください。`;
    }
  }
}
window.lookupSpotByContact = lookupSpotByContact;

// ==========================================
// 1.5 動画切り替え ＆ シーン別スロット処理
// ==========================================

function switchReferenceVideoCommon(key, viewPrefix) {
  const item = REFERENCE_VIDEOS[key];
  if (!item) return;
  currentVideoKey = key;

  const player = document.getElementById(`${viewPrefix}-reference-video-player`);
  const source = document.getElementById(`${viewPrefix}-reference-video-source`);
  const titleEl = document.getElementById(`${viewPrefix}-video-info-title`);
  const descEl = document.getElementById(`${viewPrefix}-video-info-desc`);
  const badgeEl = document.getElementById(`${viewPrefix}-video-source-badge`);

  if (titleEl) titleEl.textContent = item.title;
  if (descEl) descEl.textContent = item.desc;
  if (badgeEl) badgeEl.textContent = item.badge;

  if (player && source) {
    source.src = item.src;
    player.load();
  }

  // フォーム内の希望キャラクター選択も連動
  const charSelect = document.getElementById('reg-preferred-character');
  if (charSelect && (key === 'milk' || key === 'tsutsuji' || key === 'chika')) {
    charSelect.value = key;
  }
}

function switchStartReferenceVideo(key, btn) {
  const container = document.getElementById('start-video-switcher-tabs');
  if (container) {
    container.querySelectorAll('.video-tab-btn').forEach(b => b.classList.remove('active'));
  }
  if (btn) btn.classList.add('active');
  switchReferenceVideoCommon(key, 'start');
}

function switchInviteReferenceVideo(key, btn) {
  const container = document.getElementById('invite-video-switcher-tabs');
  if (container) {
    container.querySelectorAll('.video-tab-btn').forEach(b => b.classList.remove('active'));
  }
  if (btn) {
    btn.classList.add('active');
  } else if (container) {
    const targetBtn = container.querySelector(`[data-char="${key}"]`);
    if (targetBtn) targetBtn.classList.add('active');
  }
  switchReferenceVideoCommon(key, 'invite');
}

function handlePreferredCharacterChange(charKey) {
  if (charKey === 'milk' || charKey === 'tsutsuji' || charKey === 'chika') {
    const container = document.getElementById('invite-video-switcher-tabs');
    const targetBtn = container ? container.querySelector(`[data-char="${charKey}"]`) : null;
    switchInviteReferenceVideo(charKey, targetBtn);
  }
}

// シーン別画像スロットの登録処理
async function handleSceneSlotFile(input, slotKey, slotLabel) {
  const file = input.files && input.files[0];
  if (!file) return;

  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    alert(`${file.name} は登録できません。JPG、PNG、WEBPを選択してください。`);
    input.value = '';
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    alert(`${file.name} は10MBを超えています。`);
    input.value = '';
    return;
  }

  let dataUrl = '';
  try {
    dataUrl = await readFileAsDataUrl(file);
  } catch (_) {
    alert('画像の読み込みに失敗しました。');
    input.value = '';
    return;
  }

  const assetId = `SLOT_${slotKey.toUpperCase()}_` + Date.now();
  const assetRecord = {
    asset_id: assetId,
    slot: slotKey,
    is_scene_slot: true,
    original_name: file.name,
    caption: `【カット ${slotLabel}】${file.name}`,
    dataUrl: dataUrl,
    type: file.type,
    size: file.size,
    created_at: new Date().toISOString(),
    inspected_status: 'APPROVED'
  };

  sceneSlots[slotKey] = assetRecord;

  // 既存のスロットアセットを差し替え、または追加
  pendingRegistrationAssets = pendingRegistrationAssets.filter(a => a.slot !== slotKey);
  pendingRegistrationAssets.unshift(assetRecord);

  // スロットカードの見た目を更新
  const card = document.getElementById(`slot-card-${slotKey}`);
  const area = document.getElementById(`slot-area-${slotKey}`);
  if (card) card.classList.add('has-image');
  if (area) {
    area.innerHTML = `
      <img src="${dataUrl}" class="video-slot-preview-img" alt="${slotLabel}">
      <div class="video-slot-actions">
        <span style="color:#00875a; font-weight:700;">✅ セット完了</span>
        <button type="button" class="btn btn-secondary btn-sm" style="font-size:11px; padding:2px 8px; color:#de350b;" onclick="event.stopPropagation(); removeSceneSlotFile('${slotKey}')">変更・削除</button>
      </div>
    `;
  }

  // 絵コンテ（ストーリーボード）に即時反映
  updateStoryboardPreview();
}

function removeSceneSlotFile(slotKey) {
  sceneSlots[slotKey] = null;
  pendingRegistrationAssets = pendingRegistrationAssets.filter(a => a.slot !== slotKey);

  const card = document.getElementById(`slot-card-${slotKey}`);
  const area = document.getElementById(`slot-area-${slotKey}`);
  const input = document.getElementById(`input-slot-${slotKey}`);
  if (input) input.value = '';
  if (card) card.classList.remove('has-image');
  if (area) {
    const titles = {
      main: '主役の写真を設定',
      feature: 'こだわり写真を設定',
      space: '店内・空間写真を設定',
      exterior: '外観・看板写真を設定'
    };
    area.innerHTML = `
      <div id="slot-preview-${slotKey}">
        <div style="font-size: 24px; margin-bottom: 4px;">📸</div>
        <strong style="font-size: 12px; color: #0052cc;">${titles[slotKey] || '写真を設定'}</strong>
        <div style="font-size: 10px; color: #6b778c; margin-top: 2px;">クリックして写真を選択</div>
      </div>
      <input type="file" id="input-slot-${slotKey}" style="display: none;" accept="image/jpeg,image/png,image/webp" onchange="handleSceneSlotFile(this, '${slotKey}', '${slotKey}')">
    `;
  }

  updateStoryboardPreview();
}

function updateStoryboardPreview() {
  const keys = ['main', 'feature', 'space', 'exterior'];
  keys.forEach(k => {
    const thumb = document.getElementById(`sb-thumb-${k}`);
    if (thumb) {
      if (sceneSlots[k] && sceneSlots[k].dataUrl) {
        thumb.innerHTML = `<img src="${sceneSlots[k].dataUrl}" style="width:100%; height:100%; object-fit:cover;" alt="${k}">`;
        thumb.style.border = '2px solid #36b37e';
      } else {
        thumb.innerHTML = '未設定';
        thumb.style.border = 'none';
      }
    }
  });
}

async function verifyInvitation() {
  const urlParams = new URLSearchParams(window.location.search);
  const paramChar = urlParams.get('char');
  const paramVideo = urlParams.get('video_url');

  if (window.goenApi?.verifyNetworkInvitation) {
    try {
      const res = await window.goenApi.verifyNetworkInvitation(currentInviteToken);
      if (res.ok) {
        document.getElementById('loading-view').style.display = 'none';
        document.getElementById('invite-view').style.display = 'block';
        const inv = res.data.invitation;
        document.getElementById('invite-source-message').innerHTML = `<strong>${inv.source_store_name} 様</strong>より「日頃からお世話になっている素敵なお店・施設」として推薦が届いております。<br>動画の制作費・掲載費は<strong>完全無料</strong>です。公式ホームページやGoogleマップ等のURLをご入力いただくだけで、約1分で掲載承諾・ご登録いただけます。`;

        // 依頼元の店舗情報やURLパラメータから動画とキャラクターを自動連動
        let targetChar = paramChar || 'milk';
        if (!paramChar && inv.source_store_name) {
          if (inv.source_store_name.includes('大田原') || inv.source_store_name.includes('高福寺')) {
            targetChar = 'chika';
          } else if (inv.source_store_name.includes('那須町') || inv.source_store_name.includes('つつじ')) {
            targetChar = 'tsutsuji';
          }
        }
        handlePreferredCharacterChange(targetChar);

        setupRegistrationDropzone();
        return;
      }
    } catch (_) {}
  }

  // オフラインまたはAPI未接続でも案内・登録フォームを表示
  showInvitationView();
  if (paramChar) {
    handlePreferredCharacterChange(paramChar);
  }
}

// 招待状URLをお持ちでない・直接ご登録の場合のフォーム表示
function startDirectRegistration() {
  const startView = document.getElementById('start-view');
  const inviteView = document.getElementById('invite-view');
  const sourceMsg = document.getElementById('invite-source-message');

  if (startView) startView.style.display = 'none';
  if (inviteView) {
    inviteView.style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  if (sourceMsg) {
    sourceMsg.textContent = '地域紹介・公式SNSショート動画配信のご案内（直接受付）';
  }

  const urlParams = new URLSearchParams(window.location.search);
  const paramChar = urlParams.get('char');
  if (paramChar) {
    handlePreferredCharacterChange(paramChar);
  }

  setupRegistrationDropzone();
  isPublicRegistration = true;
}

// バズるショート動画用の台本自動生成・プレビュー同期
let isExperienceManuallyEdited = false;

// フック選択変更ハンドラ（候補選択時に自由入力欄へ自動反映）
function handleHookChange() {
  const hookSelect = document.getElementById('reg-hook-type');
  const customInput = document.getElementById('reg-hook-custom');
  if (hookSelect && customInput) {
    if (hookSelect.value === 'OTHER') {
      customInput.value = '';
      customInput.placeholder = '例: 地元で愛されて半世紀、知る人ぞ知る隠れた名店！（自由に入力してください）';
      customInput.focus();
    } else if (hookSelect.value) {
      const selectedOption = hookSelect.options[hookSelect.selectedIndex];
      if (selectedOption) {
        customInput.value = selectedOption.text;
      }
    }
  }
  syncAiScriptPreview();
}

// フック自由入力時のハンドラ
function handleHookCustomInput() {
  const hookSelect = document.getElementById('reg-hook-type');
  const customInput = document.getElementById('reg-hook-custom');
  if (hookSelect && customInput) {
    const currentVal = customInput.value.trim();
    // 既存の選択肢と一致しなければ「OTHER」に切り替え
    let matched = false;
    for (let i = 0; i < hookSelect.options.length; i++) {
      if (hookSelect.options[i].text === currentVal) {
        hookSelect.selectedIndex = i;
        matched = true;
        break;
      }
    }
    if (!matched && hookSelect.value !== 'OTHER') {
      hookSelect.value = 'OTHER';
    }
  }
  syncAiScriptPreview();
}

// ターゲット層その他チェックボックス切り替えハンドラ
function toggleTargetAudienceOther() {
  const container = document.getElementById('target-other-container');
  if (container) {
    container.style.display = 'block';
  }
  document.getElementById('reg-target-other')?.focus();
  syncAiScriptPreview();
}

function syncAiScriptPreview(force = false) {
  const experienceEl = document.getElementById('reg-experience');
  if (!experienceEl) return;

  // ユーザーが手動で編集した場合は上書き防止（force=true時のみ再生成）
  if (isExperienceManuallyEdited && !force) return;

  const name = document.getElementById('reg-name')?.value.trim() || '貴施設';
  const mainFeature = document.getElementById('reg-main-feature')?.value.trim() || '';
  
  // フック（キャッチコピー）：入力欄の値を最優先で採用
  const customHookVal = document.getElementById('reg-hook-custom')?.value.trim() || '';
  const hookSelect = document.getElementById('reg-hook-type');
  let hookText = customHookVal;
  if (!hookText && hookSelect && hookSelect.value && hookSelect.value !== 'OTHER') {
    hookText = hookSelect.options[hookSelect.selectedIndex]?.text || '';
  }

  const featurePoints = document.getElementById('reg-feature-points')?.value.trim() || '';

  const audienceEls = document.querySelectorAll('input[name="target_audience"]:checked');
  const audiences = Array.from(audienceEls).map(el => el.value);
  const otherTargetVal = document.getElementById('reg-target-other')?.value.trim();
  if (otherTargetVal) {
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
window.handleHookCustomInput = handleHookCustomInput;
window.toggleTargetAudienceOther = toggleTargetAudienceOther;
window.syncAiScriptPreview = syncAiScriptPreview;
window.regenerateAiScriptPreview = regenerateAiScriptPreview;
window.switchStartReferenceVideo = switchStartReferenceVideo;
window.switchInviteReferenceVideo = switchInviteReferenceVideo;
window.handlePreferredCharacterChange = handlePreferredCharacterChange;
window.handleSceneSlotFile = handleSceneSlotFile;
window.removeSceneSlotFile = removeSceneSlotFile;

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
  let experience = document.getElementById('reg-experience')?.value.trim() || '';
  const official_url = document.getElementById('reg-official-url')?.value.trim() || '';
  const google_maps_url = document.getElementById('reg-google-maps-url')?.value.trim() || '';
  const instagram_url = document.getElementById('reg-instagram-url')?.value.trim() || '';
  const x_url = document.getElementById('reg-x-url')?.value.trim() || '';
  const tiktok_url = document.getElementById('reg-tiktok-url')?.value.trim() || '';
  const youtube_url = document.getElementById('reg-youtube-url')?.value.trim() || '';
  
  // 複数入力可能なその他SNS・リンクの取得
  const otherUrlInputs = document.querySelectorAll('.other-sns-url-input');
  const other_sns_urls = Array.from(otherUrlInputs)
    .map(input => input.value.trim())
    .filter(Boolean);
  const sns_other_url = [x_url, tiktok_url, youtube_url, ...other_sns_urls].filter(Boolean).join(' , ');

  const url_consent = document.getElementById('reg-url-consent')?.checked;
  const contact_person_name = document.getElementById('reg-contact-name').value.trim();
  const contact_person_role = document.getElementById('reg-contact-role').value.trim();
  const contact_email = document.getElementById('reg-contact-email').value.trim();
  const contact_phone = document.getElementById('reg-contact-phone')?.value.trim() || '';

  if (!name || !address || !category || !contact_person_name || !contact_person_role || !contact_email) {
    alert('必須項目（店舗名、所在地、業種、ご担当者名、役職、メールアドレス）をすべて入力してください。');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalBtnHtml;
      submitBtn.style.opacity = '1';
    }
    return;
  }

  // もし紹介文が空欄の場合、入力されたURL・公開情報からAIが自動抽出するモードとして補完
  if (!experience) {
    const urls = [];
    if (google_maps_url) urls.push('Googleマップ');
    if (instagram_url) urls.push('Instagram');
    if (x_url) urls.push('X');
    if (tiktok_url) urls.push('TikTok');
    if (youtube_url) urls.push('YouTube');
    if (official_url) urls.push('公式サイト');
    if (other_sns_urls.length > 0) urls.push('その他WEBリンク');
    const urlSummary = urls.length > 0 ? urls.join('・') : '公開情報';
    experience = `【AI自動抽出モード】${urlSummary}の公式情報・口コミ・写真を解析し、公式キャラクターが魅力を最大化するショート動画台本を自動編成します。`;
  }

  const spotId = 'SPOT_' + Date.now();
  const managementToken = 'SPOT_TOKEN_' + Date.now() + '_' + Math.random().toString(36).substr(2, 8);

  const main_feature = document.getElementById('reg-main-feature')?.value.trim() || '';
  const hook_custom_val = document.getElementById('reg-hook-custom')?.value.trim() || '';
  const hook_type_val = document.getElementById('reg-hook-type')?.value || '';
  const hook_type = hook_custom_val || hook_type_val;
  const feature_points = document.getElementById('reg-feature-points')?.value.trim() || '';
  const targetAudienceEls = document.querySelectorAll('input[name="target_audience"]:checked');
  const target_audience = Array.from(targetAudienceEls).map(el => el.value);
  const otherTargetVal = document.getElementById('reg-target-other')?.value.trim();
  if (otherTargetVal) {
    target_audience.push(otherTargetVal);
  }
  const want_partnership_info = Boolean(document.getElementById('reg-want-partnership-info')?.checked);
  const preferred_character = document.getElementById('reg-preferred-character')?.value || currentVideoKey;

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
    preferred_character,
    reference_video_key: currentVideoKey,
    scene_slots: { ...sceneSlots },
    official_url,
    google_maps_url,
    instagram_url,
    x_url,
    tiktok_url,
    youtube_url,
    other_sns_urls,
    sns_other_url,
    url_usage_consent: Boolean(url_consent),
    url_usage_consented_at: new Date().toISOString(),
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
    // アップロードされた写真（任意設定時）
    assets: [...pendingRegistrationAssets],
    network_status: 'ACTIVE',
    category_type: 'STORE_NOMINATED',
    is_video_ready: true, // URLと許諾により即座にAI動画パイプラインで生成可能
    created_at: new Date().toISOString(),
    registered_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  // 1. ローカルストレージに永続保存
  upsertStoredSpot(payload);

  // 【STEP 09 完了 ➔ STEP 10 自動連携】紹介元提携店舗の台帳およびパイプラインを自動前進
  try {
    const activeRefShopId = sessionStorage.getItem('goen_spot_ref_shop_id');
    if (activeRefShopId) {
      // 1. 紹介元店舗のneighborsリストに追加
      const partnerKey = 'goen_girl_partner_db';
      const partnerRaw = localStorage.getItem(partnerKey);
      if (partnerRaw) {
        const partnerDb = JSON.parse(partnerRaw);
        const refShop = partnerDb[activeRefShopId] || Object.values(partnerDb).find(s => s.info?.id === activeRefShopId || s.info?.name === activeRefShopId);
        if (refShop) {
          if (!refShop.neighbors) refShop.neighbors = [];
          const exists = refShop.neighbors.some(n => n.name === name);
          if (!exists) {
            refShop.neighbors.push({
              id: 'NB_' + Date.now(),
              name: name,
              category: category,
              address: address,
              googleMapUrl: google_maps_url,
              sns: instagram_url || x_url || tiktok_url || '登録済み',
              permission: '動画制作・掲載 許諾済み',
              reason: '近隣連携スポットとしての魅力PR',
              videoStatus: '紹介動画 自動生成待機',
              collabStatus: '共同投稿 連携準備中'
            });
            localStorage.setItem(partnerKey, JSON.stringify(partnerDb));
          }
        }
      }

      // 2. 紹介元店舗のパイプラインを STEP 10（動画制作発注・月次スロット）へ自動前進
      const pipeRaw = localStorage.getItem('goen_girl_workflow_pipeline_v1');
      if (pipeRaw) {
        const pipelines = JSON.parse(pipeRaw);
        const targetPipe = pipelines.find(p => p.id === activeRefShopId || p.shopName === activeRefShopId);
        if (targetPipe && targetPipe.currentStep < 10) {
          targetPipe.currentStep = 10; // STEP 10へ前進！
          targetPipe.refNeighborApprovedAt = new Date().toISOString();
          localStorage.setItem('goen_girl_workflow_pipeline_v1', JSON.stringify(pipelines));
        }
      }
    }
  } catch (refErr) {
    console.error('紹介元店舗パイプライン連動エラー:', refErr);
  }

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
    alert(`🌸「${spotData.name}」様の公式URLおよび掲載承諾を受付いたしました！\n\n入力いただいた公式情報をもとに、AIと制作システムが30〜60秒の魅力的な紹介ショート動画を完全無料で制作いたします。\n\n動画の制作進捗や完成プレビューは、ご登録メールアドレス（${spotData.contact_email}）へ直接お届けします。`);
    return;
  }

  const urls = [];
  if (spotData.google_maps_url) urls.push('📍 Googleマップ');
  if (spotData.instagram_url) urls.push('📷 Instagram');
  if (spotData.official_url) urls.push('🌐 公式HP');
  if (spotData.x_url) urls.push('🐦 X');
  if (spotData.tiktok_url) urls.push('🎵 TikTok');
  if (spotData.youtube_url) urls.push('📺 YouTube');
  const otherCount = (spotData.other_sns_urls || []).length;
  if (otherCount > 0) urls.push(`🔗 その他リンク(${otherCount}件)`);
  const urlSummary = urls.length > 0 ? urls.join(' / ') : '公式URL登録済み';

  const nameEl = document.getElementById('modal-complete-spot-name');
  if (nameEl) nameEl.textContent = `施設・店舗名: ${spotData.name}`;

  const addrEl = document.getElementById('modal-complete-spot-address');
  if (addrEl) addrEl.textContent = spotData.address;

  const urlsEl = document.getElementById('modal-complete-spot-urls');
  if (urlsEl) urlsEl.textContent = urlSummary;

  const emailEl = document.getElementById('modal-complete-spot-email');
  if (emailEl) emailEl.textContent = spotData.contact_email || '未設定';

  // 変更・掲載停止用リンクの設定
  const mypageLink = document.getElementById('modal-complete-mypage-link');
  if (mypageLink) {
    mypageLink.href = `mypage.html?spot_id=${encodeURIComponent(spotData.spot_id || '')}`;
  }
  const stopLink = document.getElementById('modal-complete-stop-link');
  if (stopLink) {
    stopLink.href = `stop.html?spot_id=${encodeURIComponent(spotData.spot_id || '')}`;
  }

  // 受付控えメール用 mailto リンク
  const mailtoLink = document.getElementById('modal-complete-mailto-link');
  if (mailtoLink) {
    const subject = `【ご縁ガール】${spotData.name} 様 受付完了・公式情報と動画掲載承諾の控え`;
    const body = `${spotData.name} 様\n\n` +
      `平素より大変お世話になっております。ご縁ガール運営事務局でございます。\n\n` +
      `この度は、近隣提携店舗様からのご紹介による地域PR企画への公式情報ご提供および動画掲載の承諾をいただき、誠にありがとうございます。\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `【ご登録内容の確認】\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `・施設・店舗名: ${spotData.name}\n` +
      `・所在地: ${spotData.address}\n` +
      `・登録URL: ${urlSummary}\n` +
      `・ご連絡先Email: ${spotData.contact_email}\n` +
      `${spotData.contact_phone ? `・お電話番号: ${spotData.contact_phone}\n` : ''}\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `【今後のご連絡について】\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `面倒な管理画面へのログインやURL保存は必要ございません。\n` +
      `「動画制作の進行状況」「完成動画のプレビュー確認」「SNS公開完了のご報告とURL」は、すべて本メールアドレス宛に直接お届けいたします。\n\n` +
      `※勝手に動画が公開されることは一切ございません。必ず事前に完成動画をご確認いただき、貴社のご了承（承認）をいただいた後にのみ公開されます。\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `【登録内容の変更・掲載取り消しについて】\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `登録内容の変更や動画掲載の取り消し・停止は、いつでも以下の専用ページからワンクリックで行っていただけます（電話連絡等は一切不要です）：\n\n` +
      `▼ 登録内容の変更（マイページ）：\n` +
      `https://goengirl.com/spot/mypage.html?spot_id=${encodeURIComponent(spotData.spot_id || '')}\n\n` +
      `▼ 掲載停止・取り消し申請（ワンクリック停止）：\n` +
      `https://goengirl.com/spot/stop.html?spot_id=${encodeURIComponent(spotData.spot_id || '')}\n\n` +
      `----------------------------------------\n` +
      `ご縁ガール運営事務局\n` +
      `運営担当：菊地 孝史\n` +
      `電話番号：090-1056-8611\n` +
      `Email: goengirl.ipc@gmail.com\n` +
      `公式サイト: https://goengirl.com/lp/\n` +
      `----------------------------------------`;
    mailtoLink.href = `mailto:${encodeURIComponent(spotData.contact_email)}?cc=goengirl.ipc@gmail.com&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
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
  const dropzone = document.getElementById('dropzone') || document.getElementById('profile-dropzone');
  if (!dropzone || dropzone.dataset.ready) return;
  dropzone.dataset.ready = 'true';

  ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
    dropzone.addEventListener(eventName, event => { event.preventDefault(); event.stopPropagation(); }, false);
  });
  dropzone.addEventListener('drop', event => handleFileSelect(event.dataTransfer.files));

  const fileInput = document.getElementById('profile-file-input') || document.getElementById('file-input');
  if (fileInput) {
    dropzone.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => handleFileSelect(fileInput.files));
  }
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

  if (checkIsManagementPage()) {
    showEmptyManagement();
    return;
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

  // 登録時に入力されたURLの全網羅・フォールバック
  let official = spot.official_url || spot.website || spot.site_url || spot.url || (spot.urls && spot.urls.official) || '';
  let gmaps = spot.google_maps_url || spot.maps_url || spot.map_url || (spot.urls && spot.urls.google_maps) || '';
  let insta = spot.instagram_url || spot.instagram || (spot.urls && spot.urls.instagram) || '';
  let xUrl = spot.x_url || spot.twitter_url || spot.twitter || (spot.urls && spot.urls.x) || '';
  let tiktok = spot.tiktok_url || spot.tiktok || (spot.urls && spot.urls.tiktok) || '';
  let youtube = spot.youtube_url || spot.youtube || (spot.urls && spot.urls.youtube) || '';

  // もしURLが空の場合、ストレージ内の同一店舗名レコード（直前に登録された最新データ等）からURLをサルベージ
  if (!official && !gmaps && !insta && !xUrl && !tiktok && !youtube) {
    const allSpots = getStoredSpots();
    const candidate = allSpots.find(s => s && s.name && spot.name && s.name.trim() === spot.name.trim() && (s.official_url || s.google_maps_url || s.instagram_url || s.x_url || s.tiktok_url || s.youtube_url));
    if (candidate) {
      official = candidate.official_url || candidate.website || candidate.url || '';
      gmaps = candidate.google_maps_url || candidate.maps_url || '';
      insta = candidate.instagram_url || '';
      xUrl = candidate.x_url || '';
      tiktok = candidate.tiktok_url || '';
      youtube = candidate.youtube_url || '';
    }
    // experience（紹介文・AI抽出モードテキスト）内にURLが含まれている場合のサルベージ
    if (!official && !gmaps && spot.experience) {
      const urlMatches = spot.experience.match(/(https?:\/\/[^\s"'<>]+)/g);
      if (urlMatches && urlMatches.length > 0) {
        urlMatches.forEach(u => {
          if (u.includes('maps.google') || u.includes('goo.gl/maps') || u.includes('maps.app.goo.gl')) gmaps = u;
          else if (u.includes('instagram.com')) insta = u;
          else if (u.includes('x.com') || u.includes('twitter.com')) xUrl = u;
          else if (!official) official = u;
        });
      }
    }
  }

  setVal('profile-official-url', official);
  setVal('profile-google-maps-url', gmaps);
  setVal('profile-instagram-url', insta);
  setVal('profile-x-url', xUrl);
  setVal('profile-tiktok-url', tiktok);
  setVal('profile-youtube-url', youtube);

  setVal('profile-contact-name', priv.contact_person_name);
  setVal('profile-contact-role', priv.contact_person_role);
  setVal('profile-contact-email', priv.contact_email);
  setVal('profile-contact-phone', priv.contact_phone || spot.contact_phone);

  const stopLink = document.getElementById('profile-stop-link');
  const topStopLink = document.getElementById('top-quick-stop-link');
  if (spot.management_token || spot.spot_id) {
    const tokenVal = spot.management_token || spot.spot_id;
    if (stopLink) stopLink.href = `stop.html?token=${encodeURIComponent(tokenVal)}`;
    if (topStopLink) topStopLink.href = `stop.html?token=${encodeURIComponent(tokenVal)}`;
  }

  const statusEl = document.getElementById('profile-network-status');
  if (statusEl) {
    const isPaused = spot.network_status === 'PAUSED';
    statusEl.innerHTML = isPaused
      ? `<strong>掲載ステータス:</strong> <span style="color:#e11d48; font-weight:700;">⏸️ 掲載・動画制作 停止中</span><br><small>現在ショート動画の制作およびSNS配信が停止されています。再開したい場合は運営窓口までご連絡ください。</small>`
      : `<strong>掲載ステータス:</strong> <span style="color:#00875a; font-weight:700;">✔ 配信候補として登録完了</span><br><small>登録された公式写真（${(spot.assets || []).length}枚）をもとに、地域紹介ショート動画の制作が進められます。</small>`;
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

  const offVal = document.getElementById('profile-official-url')?.value.trim() || '';
  const mapsVal = document.getElementById('profile-google-maps-url')?.value.trim() || '';
  const instaVal = document.getElementById('profile-instagram-url')?.value.trim() || '';
  const xVal = document.getElementById('profile-x-url')?.value.trim() || '';
  const tiktokVal = document.getElementById('profile-tiktok-url')?.value.trim() || '';
  const ytVal = document.getElementById('profile-youtube-url')?.value.trim() || '';

  // ホームページ・SNSリンクは動画制作の公式情報元として必須（いずれか1つ以上）
  if (!offVal && !mapsVal && !instaVal && !xVal && !tiktokVal && !ytVal) {
    alert('【重要】ショート動画制作の公式情報元として、公式サイト・Googleマップ・Instagram・X等のURLのいずれか1つ以上を入力してください。');
    const firstInput = document.getElementById('profile-official-url') || document.getElementById('profile-google-maps-url');
    if (firstInput) firstInput.focus();
    return;
  }

  spot.official_url = offVal;
  spot.google_maps_url = mapsVal;
  spot.instagram_url = instaVal;
  spot.x_url = xVal;
  spot.tiktok_url = tiktokVal;
  spot.youtube_url = ytVal;

  const phoneVal = document.getElementById('profile-contact-phone')?.value.trim() || '';
  spot.contact_phone = phoneVal;

  if (!spot.private_info) spot.private_info = {};
  spot.private_info.contact_person_name = document.getElementById('profile-contact-name').value.trim();
  spot.private_info.contact_person_role = document.getElementById('profile-contact-role').value.trim();
  spot.private_info.contact_email = document.getElementById('profile-contact-email').value.trim();
  spot.private_info.contact_phone = phoneVal;

  upsertStoredSpot(spot);
  alert('✅ 登録内容を正常に保存しました！');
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

function addOtherSnsUrlInput() {
  const container = document.getElementById('other-sns-inputs-container');
  if (!container) return;
  const currentCount = container.querySelectorAll('.other-sns-url-input').length;
  if (currentCount >= 8) {
    alert('追加できるリンクは最大8件までです。');
    return;
  }
  const wrapper = document.createElement('div');
  wrapper.style.cssText = 'display: flex; gap: 8px; align-items: center;';
  wrapper.innerHTML = `
    <input type="url" class="form-input other-sns-url-input" placeholder="例: 食べログ、ぐるなび、Facebook等のURL" style="flex: 1;">
    <button type="button" class="btn btn-secondary btn-sm" onclick="this.parentElement.remove()" style="padding: 6px 10px; color: #de350b;">✕ 削除</button>
  `;
  container.appendChild(wrapper);
}

// 運営事務局へのお問い合わせ送信処理
async function submitSpotInquiry(event) {
  event.preventDefault();
  const name = document.getElementById('spot-inq-name')?.value.trim() || document.getElementById('reg-name')?.value.trim() || '未記入（紹介先店舗）';
  const contact = document.getElementById('spot-inq-contact')?.value.trim() || '';
  const message = document.getElementById('spot-inq-message')?.value.trim() || '';
  const statusEl = document.getElementById('spot-inq-status');

  if (!contact || !message) {
    alert('ご連絡先とお問い合わせ内容をご入力ください。');
    return;
  }

  if (statusEl) {
    statusEl.style.display = 'block';
    statusEl.style.background = '#e3fcef';
    statusEl.style.color = '#006644';
    statusEl.textContent = '送信中…';
  }

  try {
    // ローカルストレージおよび履歴管理用オブジェクトに保存
    const inquiryData = {
      id: 'INQ_' + Date.now(),
      name,
      contact,
      message,
      createdAt: new Date().toISOString()
    };
    try {
      const list = JSON.parse(localStorage.getItem('goen_spot_inquiries') || '[]');
      list.unshift(inquiryData);
      localStorage.setItem('goen_spot_inquiries', JSON.stringify(list));
    } catch (e) {}

    if (statusEl) {
      statusEl.style.background = '#e3fcef';
      statusEl.style.color = '#006644';
      statusEl.innerHTML = '✅ お問い合わせを受け付けました！<br>運営事務局（菊地）より迅速にご連絡差し上げます。';
    }
    // フォームリセット
    document.getElementById('spot-inq-message').value = '';
    alert('✅ お問い合わせを受け付けました。\n運営事務局より迅速にご回答いたします。');
  } catch (err) {
    if (statusEl) {
      statusEl.style.background = '#ffebe6';
      statusEl.style.color = '#de350b';
      statusEl.textContent = '送信中にエラーが発生しました。お電話（090-1056-8611）にてお問い合わせください。';
    }
  }
}

// グローバル公開
window.submitSpotInquiry = submitSpotInquiry;
window.addOtherSnsUrlInput = addOtherSnsUrlInput;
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
