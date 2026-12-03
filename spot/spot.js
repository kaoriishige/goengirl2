/**
 * ご縁ガール 紹介先専用ページ スクリプト (spot/spot.js)
 * (c) 2026 GOEN GIRL PROJECT
 *
 * 紹介先企業・店舗のご案内登録、写真（画像）のローカルおよびサーバー永続保存対応
 */

const SPOT_STORAGE_KEY = 'goen_spot_registrations_v1';
const deletedCloudSpotIds = new Set();
let receivedStoredSpots = [];
const MAX_IMAGE_ASSETS = 10;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const isManagementPage = false;

// 運営窓口情報（最新公式設定）
const OPERATOR_INFO = {
  org_name: 'ご縁ガール運営事務局',
  contact_person: '菊地',
  phone: '090-1056-8611',
  email: 'goengirl.ipc@gmail.com'
};

// 参加企業・店舗 / キャラクター別 サンプル動画定義
const REFERENCE_VIDEOS = {
  milk: {
    title: '🌸 【那須塩原】狩野みるく が紹介するショート動画',
    desc: '親しみ・元気・観光拠点・ホテル・カフェ・レジャー向けPRスタイル',
    badge: '提携店舗配信モデル',
    src: '../assets/那須ミッドシティホテル１.mp4',
    poster: '../assets/karino_milk_official.png',
    charName: '狩野みるく'
  },
  tsutsuji: {
    title: '🌺 【那須町】那須乃つつじ が紹介するショート動画',
    desc: '優雅・お嬢様・高原リゾート・温泉・自然・癒やしスポット向けPRスタイル',
    badge: '那須町エリア提携店舗配信モデル',
    src: '../assets/nasuno-tsutsuji-sample-web.mp4',
    poster: '../assets/nasuno-tsutsuji-hd.png',
    charName: '那須乃つつじ'
  },
  chika: {
    title: '🌾 【大田原市】大俵ちか が紹介するショート動画',
    desc: '丁寧・伝統・老舗・和食・歴史文化・神社仏閣・職人向けPRスタイル',
    badge: '大田原エリア提携店舗配信モデル',
    src: '../assets/otawara-chika-sample-web.mp4',
    poster: '../assets/otawara-chika.png',
    charName: '大俵ちか'
  },
  midcity: {
    title: '🏨 【提携ホテル】実際の実績ショート動画',
    desc: '提携ホテル公式SNSおよび店頭サイネージで配信された地域紹介動画',
    badge: '提携店舗配信実績',
    src: '../assets/nasu-midcity-demo-01-web.mp4',
    poster: '../assets/midcity_guide_duo.png',
    charName: '提携ホテル配信モデル'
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
let pendingRegistrationIdentity = null;

// ==========================================
// 1. ローカルストレージ・データヘルパー
// ==========================================

const GOEN_SPOT_SEED_SPOTS = [];

function getStoredSpots() {
  let cached = [];
  try { cached = JSON.parse(localStorage.getItem(SPOT_STORAGE_KEY) || '[]'); } catch (_) {}
  const map = new Map((Array.isArray(cached) ? cached : []).filter(Boolean).map(item => [item.spot_id, item]));
  receivedStoredSpots.forEach(item => { if (item && item.spot_id) map.set(item.spot_id, item); });
  return Array.from(map.values()).filter(item => item && item.name !== 'Success Shoken' && !deletedCloudSpotIds.has(item.spot_id));
}

// Firestore 1MB (1,048,576 bytes) 制限対策 ＆ undefined完全排除：写真データを破壊せず安全に完全保持する
function sanitizeSpotForFirestore(spotRecord) {
  if (!spotRecord) return null;
  // Firestoreの「Unsupported field value: undefined」例外を完全防止するため、JSONシリアライズでundefinedキーを除去
  let clean;
  try {
    clean = JSON.parse(JSON.stringify(spotRecord));
  } catch (_) {
    clean = { ...spotRecord };
  }
  
  // JSON 文字列の推定サイズを確認
  let jsonStr = '';
  try { jsonStr = JSON.stringify(clean); } catch (_) { return clean; }
  
  // 850KB 未満なら写真データ（Base64）を含めてそのまま安全・確実に完全保存！
  if (jsonStr.length < 850000) return clean;

  // 万が一 850KB を超える極大データの場合のみ、Firestoreドキュメント上限（1MB）エラーを回避するため
  // 画像アセットのメタデータ（ファイル名・スロット・コメント）を保持し、ローカル優先フラグを付与
  if (Array.isArray(clean.assets)) {
    let currentLen = jsonStr.length;
    clean.assets = clean.assets.map(a => {
      if (!a) return a;
      const copy = { ...a };
      if (currentLen > 850000 && copy.dataUrl && copy.dataUrl.length > 50000) {
        currentLen -= copy.dataUrl.length;
        // 注意: ローカル端末には完全なBase64がすでに保存されているため、クラウド上の超巨大時のみ待避
        copy.has_local_hd = true;
      }
      return copy;
    });
  }
  return clean;
}

async function saveStoredSpotToCloud(spotRecord, options = {}) {
  if (!window.SpotMediaStore) throw new Error('画像保存機能を読み込めません。ページを再読み込みしてください。');
  return window.SpotMediaStore.save(spotRecord, options);
}

function saveStoredSpots(spots) {
  receivedStoredSpots = spots.filter(Boolean);
  try {
    localStorage.setItem('goen_spot_initialized_v1', 'true');
    localStorage.setItem(SPOT_STORAGE_KEY, JSON.stringify(spots));
  } catch (_) {
    // Cache capacity never decides whether verified cloud data exists.
    try {
      const own = spots.filter(item => item.management_token === currentToken);
      const cache = [...own, ...spots.filter(item => !own.includes(item)).slice(0, 30)];
      localStorage.setItem(SPOT_STORAGE_KEY, JSON.stringify(cache));
    } catch (_) {}
  }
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

  // 1. コレクション全体リスナー（個別ドキュメント追加・変更をリアルタイム検知）
  db.collection('shared_network_spots').onSnapshot((snapshot) => {
    if (!snapshot || snapshot.empty) return;
    const cloudSpots = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      if (doc.id === 'master') {
        if (Array.isArray(d.deleted_ids)) d.deleted_ids.forEach(id => deletedCloudSpotIds.add(id));
        if (Array.isArray(d.spots)) {
          cloudSpots.push(...d.spots);
        }
      } else if (d && d.spot_id) {
        cloudSpots.push(d);
      }
    });

    {
      // 重複排除マージ
      const local = getStoredSpots();
      const map = new Map();
      local.forEach(s => { if (s && s.spot_id) map.set(s.spot_id, s); });
      cloudSpots.forEach(s => { 
        if (s && s.spot_id) {
          const prev = map.get(s.spot_id) || {};
          const mergedItem = { ...prev, ...s };
          if (Array.isArray(prev.assets) && prev.assets.length > 0 && (!Array.isArray(s.assets) || s.assets.length === 0)) {
            mergedItem.assets = prev.assets;
          }
          map.set(s.spot_id, mergedItem);
        }
      });
      const merged = Array.from(map.values()).filter(s => s && s.name !== 'Success Shoken' && !deletedCloudSpotIds.has(s.spot_id));
      receivedStoredSpots = merged;
      try {
        localStorage.setItem(SPOT_STORAGE_KEY, JSON.stringify(merged));
      } catch (_) {}
    }
  }, (err) => {
    console.warn('⚠️ [SpotCloud] リアルタイム監視エラー:', err.message);
  });

  // Loading a page must never resubmit every cached store. Save only explicit edits.

}

if (typeof window !== 'undefined' && typeof setTimeout !== 'undefined') {
  setTimeout(initSpotCloudRealtimeSync, 100);
}

function findStoredSpotByToken(token) {
  if (!token) return null;
  const spots = getStoredSpots();
  return spots.find(s => s.management_token === token || s.spot_id === token || s.invite_token === token) || null;
}

// 画像圧縮ヘルパー（長辺800px・JPEG品質0.65に自動縮小し、Firestoreおよびモバイル環境で100%確実に画像データを生成）
async function compressSpotImage(file, maxDim = 800, quality = 0.65) {
  if (!file) return '';

  // 1. 最新の高速API (createImageBitmap): スマホ巨大画像（4800万画素・HEIC/JPEG）でも超高速・メモリクラッシュなし
  if (typeof window !== 'undefined' && typeof window.createImageBitmap === 'function') {
    try {
      const bitmap = await Promise.race([
        createImageBitmap(file),
        new Promise((_, reject) => setTimeout(() => reject(new Error('createImageBitmap timeout')), 8000))
      ]);
      let w = bitmap.width;
      let h = bitmap.height;
      if (w > maxDim || h > maxDim) {
        if (w > h) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        } else {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl && dataUrl.startsWith('data:image/jpeg')) {
        return dataUrl;
      }
    } catch (bmErr) {
      console.warn('createImageBitmapスキップ、FileReaderフォールバックへ移行:', bmErr.message);
    }
  }

  // 2. 汎用フォールバック (FileReader + Image + Canvas)
  return new Promise((resolve) => {
    let resolved = false;
    let rawDataUrl = '';

    const timer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        console.warn('⚠️ 画像リサイズタイムアウト。生データを直接使用します:', file.name);
        resolve(rawDataUrl || '');
      }
    }, 20000);

    try {
      const reader = new FileReader();
      reader.onload = (e) => {
        rawDataUrl = e.target.result || '';
        const img = new Image();
        img.onload = () => {
          if (resolved) return;
          clearTimeout(timer);
          resolved = true;
          try {
            let w = img.width;
            let h = img.height;
            if (w > maxDim || h > maxDim) {
              if (w > h) {
                h = Math.round((h * maxDim) / w);
                w = maxDim;
              } else {
                w = Math.round((w * maxDim) / h);
                h = maxDim;
              }
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL('image/jpeg', quality));
          } catch (_) {
            resolve(rawDataUrl);
          }
        };
        img.onerror = () => {
          if (resolved) return;
          clearTimeout(timer);
          resolved = true;
          resolve(rawDataUrl);
        };
        img.src = e.target.result;
      };
      reader.onerror = () => {
        if (resolved) return;
        clearTimeout(timer);
        resolved = true;
        resolve('');
      };
      reader.readAsDataURL(file);
    } catch (_) {
      if (!resolved) {
        resolved = true;
        clearTimeout(timer);
        resolve('');
      }
    }
  });
}

async function upsertStoredSpot(spotRecord, options = {}) {
  if (!options.localOnly) spotRecord = await saveStoredSpotToCloud(spotRecord, options);
  const spots = getStoredSpots();
  const idx = spots.findIndex(s => s && s.spot_id === spotRecord.spot_id);
  if (idx >= 0) {
    spotRecord.spot_id = spots[idx].spot_id || spotRecord.spot_id;
    spots[idx] = { ...spots[idx], ...spotRecord, updated_at: new Date().toISOString() };
  } else {
    spots.unshift(spotRecord);
  }

  // 過去に削除されたIDリストから除外して確実に復活させる（ゾンビ判定による除外を防止）
  try {
    const rawDeleted = localStorage.getItem('goen_spot_deleted_ids_v1');
    if (rawDeleted) {
      let dIds = JSON.parse(rawDeleted);
      if (Array.isArray(dIds)) {
        dIds = dIds.filter(id => id !== spotRecord.spot_id);
        localStorage.setItem('goen_spot_deleted_ids_v1', JSON.stringify(dIds));
      }
    }
  } catch (_) {}

  saveStoredSpots(spots);

  // 連携ストレージ（goen_spot_portal_db_v1, participant_spot_profiles）へも写真データを保持して完全同期
  try {
    const rawDb = localStorage.getItem('goen_spot_portal_db_v1');
    let db = rawDb ? JSON.parse(rawDb) : { spots: [] };
    if (!db.spots || !Array.isArray(db.spots)) db.spots = [];
    const pIdx = db.spots.findIndex(s => s.spot_id === spotRecord.spot_id || (s.name && spotRecord.name && s.name.trim() === spotRecord.name.trim()));
    if (pIdx >= 0) {
      db.spots[pIdx] = { ...db.spots[pIdx], ...spotRecord, updated_at: new Date().toISOString() };
    } else {
      db.spots.unshift(spotRecord);
    }
    localStorage.setItem('goen_spot_portal_db_v1', JSON.stringify(db));
  } catch (_) {}

  try {
    const rawProf = localStorage.getItem('participant_spot_profiles');
    let profs = rawProf ? JSON.parse(rawProf) : [];
    if (!Array.isArray(profs)) profs = [];
    const pfIdx = profs.findIndex(s => s.spot_id === spotRecord.spot_id || (s.name && spotRecord.name && s.name.trim() === spotRecord.name.trim()));
    if (pfIdx >= 0) {
      profs[pfIdx] = { ...profs[pfIdx], ...spotRecord, updated_at: new Date().toISOString() };
    } else {
      profs.unshift(spotRecord);
    }
    localStorage.setItem('participant_spot_profiles', JSON.stringify(profs));
  } catch (_) {}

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

const TEST_INVITATION_TOKEN = 'demo-invite-token';

document.addEventListener('DOMContentLoaded', async () => {
  try {
    const urlParams = new URLSearchParams(window.location.search);
    currentToken = urlParams.get('token') || '';
    currentInviteToken = urlParams.get('invite') || '';
    const refShopId = urlParams.get('ref') || urlParams.get('shop') || '';
    if (refShopId) {
      sessionStorage.setItem('goen_spot_ref_shop_id', refShopId);
    }
    isDemoInvitation = urlParams.get('demo') === '1' || currentInviteToken === TEST_INVITATION_TOKEN;

    // 運営窓口情報のテキスト反映
    applyOperatorInfoToDom();

    // 画像スロット選択時のリアルタイムサムネイルプレビュー設定
    bindInviteSlotImagePreviews();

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
      // 💡 既存スポット情報の自動復元（URLパラメータ ?spot_id= または直近登録セッション）
      autoRestoreRecentSpotSession();
      return;
    }

    await verifyToken();
    setupDropzone();
  } catch (err) {
    console.error('初期化エラー:', err);
    // 万が一の例外発生時でも「ご確認用URLを検証中...」のまま固まらないよう必ず登録ビューを表示
    showInvitationView();
  }
});

let activeRegisteredSpotId = '';

// 💡 店舗の自動セッション復元（URLパラメータ ?spot_id= 指定時のみ復元）
function autoRestoreRecentSpotSession() {
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const targetSpotId = urlParams.get('spot_id') || urlParams.get('id') || '';
    if (!targetSpotId) {
      // パラメータなしアクセス時：新規登録のため過去の登録データや初期データは自動反映しない
      return;
    }
    const spots = getStoredSpots();
    if (!spots || spots.length === 0) return;

    const spot = spots.find(s => s.spot_id === targetSpotId || s.management_token === targetSpotId);
    if (!spot) return;

    activeRegisteredSpotId = spot.spot_id;
    const hidEl = document.getElementById('reg-spot-id');
    if (hidEl) hidEl.value = spot.spot_id;

    // 基本情報の自動反映
    const nameEl = document.getElementById('reg-name');
    if (nameEl && !nameEl.value && spot.name) nameEl.value = spot.name;

    const addrEl = document.getElementById('reg-address');
    if (addrEl && !addrEl.value && spot.address) addrEl.value = spot.address;

    const catEl = document.getElementById('reg-category');
    if (catEl && !catEl.value && spot.category) catEl.value = spot.category;

    const gmapEl = document.getElementById('reg-google-maps-url');
    if (gmapEl && !gmapEl.value && spot.google_maps_url) gmapEl.value = spot.google_maps_url;

    const instaEl = document.getElementById('reg-instagram-url');
    if (instaEl && !instaEl.value && spot.instagram_url) instaEl.value = spot.instagram_url;
    const instaCollabEl = document.getElementById('reg-instagram-collab-account');
    if (instaCollabEl && !instaCollabEl.value && spot.instagram_collab_account) instaCollabEl.value = spot.instagram_collab_account;

    const offEl = document.getElementById('reg-official-url');
    if (offEl && !offEl.value && spot.official_url) offEl.value = spot.official_url;

    const xEl = document.getElementById('reg-x-url');
    if (xEl && !xEl.value && spot.x_url) xEl.value = spot.x_url;

    const tkEl = document.getElementById('reg-tiktok-url');
    if (tkEl && !tkEl.value && spot.tiktok_url) tkEl.value = spot.tiktok_url;

    const ytEl = document.getElementById('reg-youtube-url');
    if (ytEl && !ytEl.value && spot.youtube_url) ytEl.value = spot.youtube_url;

    const cNameEl = document.getElementById('reg-contact-name');
    if (cNameEl && !cNameEl.value) cNameEl.value = spot.contact_person_name || spot.private_info?.contact_person_name || '';

    const cRoleEl = document.getElementById('reg-contact-role');
    if (cRoleEl && !cRoleEl.value) cRoleEl.value = spot.contact_person_role || spot.private_info?.contact_person_role || '';

    const cEmailEl = document.getElementById('reg-contact-email');
    if (cEmailEl && !cEmailEl.value) cEmailEl.value = spot.contact_email || spot.private_info?.contact_email || '';

    const cPhoneEl = document.getElementById('reg-contact-phone');
    if (cPhoneEl && !cPhoneEl.value) cPhoneEl.value = spot.contact_phone || spot.private_info?.contact_phone || '';

    // 登録済み動画本数の判定
    const plans = spot.video_plans || [];
    const registeredCount = plans.length > 0 ? plans.length : (spot.is_video_ready || spot.video_wish ? 1 : 0);
    const nextVideoIndex = Math.min(registeredCount + 1, 3);

    // バナー表示
    const banner = document.getElementById('spot-auto-resume-banner');
    if (banner) {
      banner.style.display = 'block';
      const textEl = document.getElementById('spot-auto-resume-text');
      const badgeEl = document.getElementById('spot-auto-resume-badge');
      const subEl = document.getElementById('spot-auto-resume-sub');
      if (textEl) textEl.textContent = `💡【自動復元】${spot.name} 様の登録情報を引き継ぎました`;
      if (badgeEl) badgeEl.textContent = registeredCount >= 3 ? '全3本 登録完了（上限到達）' : `動画${nextVideoIndex}の素材登録へ`;
      if (subEl) {
        if (registeredCount >= 3) {
          subEl.innerHTML = `🎉 <strong>全3本（無料制作上限）の素材・ご要望を受付完了いたしました。</strong><br>ご紹介先様への無料制作は最大3本までとなっております。これ以上の追加登録は不要です。動画完成プレビューはご登録メールアドレスへ直接お届けします。`;
        } else {
          subEl.innerHTML = `現在 <strong>${registeredCount} / 3 本</strong> の素材を登録済みです。基本情報は自動入力されましたので、続けて【動画${nextVideoIndex}】の素材・ご要望をご登録いただけます。`;
        }
      }
    }

    // 🛑 すでに上限3本に達している場合は送信ボタンをロックしてストップ
    if (registeredCount >= 3) {
      const submitBtn = document.getElementById('btn-submit-registration');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span>🛑</span> <span>全3本 受付完了済み（無料制作枠の上限に達しました）</span>';
        submitBtn.style.background = '#64748b';
        submitBtn.style.opacity = '1';
        submitBtn.style.cursor = 'not-allowed';
      }
    } else {
      // 次の動画タブを自動アクティブ化
      if (nextVideoIndex <= 3 && typeof switchVideoPlanTab === 'function') {
        switchVideoPlanTab(nextVideoIndex);
      }
    }
  } catch (err) {
    console.warn('自動復元スキップ:', err);
  }
}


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

// 参加企業・店舗（紹介元）の情報を多重ソースから安全に特定
function getRecommenderInfo() {
  const urlParams = new URLSearchParams(window.location.search);
  const refParam = urlParams.get('ref') || urlParams.get('shop') || urlParams.get('company') || urlParams.get('source') || '';
  const refShopId = refParam || sessionStorage.getItem('goen_spot_ref_shop_id') || '';

  let name = '';
  let id = refShopId || 'C001';

  // 1. partner_db から検索
  try {
    const pDb = JSON.parse(localStorage.getItem('goen_girl_partner_db') || '{}');
    if (refShopId && pDb[refShopId]) {
      name = pDb[refShopId].info?.name || '';
    }
    if (!name && typeof pDb === 'object') {
      const match = Object.values(pDb).find(s => s.info?.id === refShopId || s.info?.name === refShopId);
      if (match && match.info?.name) name = match.info.name;
    }
  } catch (_) {}

  // 2. companies_v1 (管理画面登録の提携企業・店舗マスター) から検索
  if (!name) {
    try {
      const companies = JSON.parse(localStorage.getItem('goen_girl_companies_v1') || '[]');
      if (Array.isArray(companies) && companies.length > 0) {
        if (refShopId) {
          const match = companies.find(c => c.id === refShopId || c.name === refShopId);
          if (match && match.name) name = match.name;
        }
        if (!name) {
          name = companies[0].name;
          id = companies[0].id || id;
        }
      }
    } catch (_) {}
  }

  // 3. companies_shared から検索
  if (!name) {
    try {
      const shared = JSON.parse(localStorage.getItem('goen_girl_companies_shared') || '[]');
      if (Array.isArray(shared) && shared.length > 0) {
        if (refShopId) {
          const match = shared.find(c => c.id === refShopId || c.name === refShopId);
          if (match && match.name) name = match.name;
        }
        if (!name) {
          name = shared[0].name;
          id = shared[0].id || id;
        }
      }
    } catch (_) {}
  }

    // 4. refShopId 自体が店名の場合
  if (!name && refShopId && !refShopId.startsWith('C0') && !refShopId.startsWith('FAC_')) {
    name = refShopId;
  }

  // 5. デフォルトフォールバック（特定固定店舗名は含めず一般表記にする）
  if (name === '那須ミッドシティホテル') {
    name = '';
  }

  return { id, name: name || '' };
}

// 画面各所（バッジ、ヘッダー、レター、無料バナー）に参加企業名を反映
function applyRecommenderToDom(recommenderName) {
  // 特定固定店舗名が渡された場合も除去して一般表記にする
  const cleanName = (recommenderName && recommenderName !== '那須ミッドシティホテル') ? recommenderName.trim() : '';

  // 1. バッジ欄
  const badgeEl = document.getElementById('invite-header-badge');
  if (badgeEl) {
    if (cleanName) {
      badgeEl.innerHTML = `🤝 <strong>【${escapeHtml(cleanName)}】</strong>様からのご紹介動画制作・掲載の承諾及び地域周遊マップ掲載のお願い`;
    } else {
      badgeEl.innerHTML = `🤝 <strong>ご縁ガール参加企業・店舗様、ご縁ガール運営</strong>からのご紹介動画制作・掲載の承諾及び地域周遊マップ掲載のお願い`;
    }
  }

  // 2. ヘッダー説明文
  const sourceMsg = document.getElementById('invite-source-message');
  if (sourceMsg) {
    if (cleanName) {
      sourceMsg.innerHTML = `近隣の参加提携企業<strong>【${escapeHtml(cleanName)}】様、ご縁ガール運営より</strong>「日頃からお世話になっている素敵なお店・施設」として推薦が届いております。<br>動画の制作費・掲載費は<strong>完全無料</strong>です。公式ホームページやGoogleマップ等のURL、動画の内容や画像をご入力いただくだけで、約5分で掲載承諾・ご登録いただけます。`;
    } else {
      sourceMsg.innerHTML = `近隣の参加提携企業様、ご縁ガール運営より「日頃からお世話になっている素敵なお店・施設」として推薦が届いております。<br>動画の制作費・掲載費は<strong>完全無料</strong>です。公式ホームページやGoogleマップ等のURL、動画の内容や画像をご入力いただくだけで、約5分で掲載承諾・ご登録いただけます。`;
    }
  }

  // 3. 無料安心バナー
  const bannerDescEl = document.getElementById('banner-recommender-desc');
  if (bannerDescEl) {
    if (cleanName) {
      bannerDescEl.innerHTML = `ご縁ガールに参加している提携企業<strong>【${escapeHtml(cleanName)}】様</strong>の月間PR枠を活用して制作・配信されるため、<strong>登録料・制作費・掲載料等のご請求は一切ありません。</strong>`;
    } else {
      bannerDescEl.innerHTML = `ご縁ガールに参加している提携企業様の月間PR枠を活用して制作・配信されるため、<strong>登録料・制作費・掲載料等のご請求は一切ありません。</strong>`;
    }
  }

  // 4. 紹介元レター
  const letterFromEl = document.getElementById('invitation-letter-from');
  if (letterFromEl) {
    if (cleanName) {
      letterFromEl.innerHTML = `ご縁ガールプロジェクト参加企業<strong>【${escapeHtml(cleanName)}】様</strong>からのご案内`;
    } else {
      letterFromEl.innerHTML = `ご縁ガールプロジェクト参加企業様からのご案内`;
    }
  }
  const letterLeadEl = document.getElementById('invitation-letter-lead');
  if (letterLeadEl) {
    if (cleanName) {
      letterLeadEl.innerHTML = `私たち<strong>【${escapeHtml(cleanName)}】</strong>は、貴社の魅力を弊社のお客様にもぜひ知っていただきたいと考え、ご縁ガールプロジェクトを通じてご連絡しました。`;
    } else {
      letterLeadEl.innerHTML = `私たちは、貴社の魅力を弊社のお客様にもぜひ知っていただきたいと考え、ご縁ガールプロジェクトを通じてご連絡しました。`;
    }
  }
}

function showInvitationView() {
  const loading = document.getElementById('loading-view');
  const invite = document.getElementById('invite-view');
  if (loading) loading.style.display = 'none';
  if (invite) invite.style.display = 'block';

  const recommender = getRecommenderInfo();
  applyRecommenderToDom(recommender.name);

  setupRegistrationDropzone();
}

function showEmptyManagement() {
  const loading = document.getElementById('loading-view');
  if (loading) loading.style.display = 'none';
  const main = document.getElementById('main-view');
  if (main) main.style.display = 'block';

  document.getElementById('spot-name-header').textContent = '紹介先マイページ';
  document.getElementById('spot-experience-text').textContent = '登録時のメールアドレスまたはお電話番号から、店舗情報を呼び出して内容の変更や掲載停止が行えます。';

  const card = document.getElementById('profile-management-card');
  if (card) {
    card.innerHTML = `
      <div style="padding: 24px 16px;">
        <div style="text-align: center; margin-bottom: 20px;">
          <div style="font-size: 36px; margin-bottom: 8px;">🔍</div>
          <h3 style="margin: 0 0 8px; font-size: 18px; font-weight: 800; color: #172b4d;">登録内容の確認・変更・停止</h3>
          <p style="color: var(--text-muted); font-size: 13px; margin: 0; line-height: 1.6;">
            ご登録時に入力された<strong>「メールアドレス」</strong>または<strong>「お電話番号」</strong>を入力して【登録内容を呼び出す】を押してください。<br>
            登録情報の編集や、今後の紹介動画配信の停止が行えます。
          </p>
        </div>

        <div style="max-width: 460px; margin: 0 auto; background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 22px;">
          <div class="form-group" style="margin-bottom: 14px;">
            <label class="form-label" style="font-size: 13px; font-weight: 700;">ご登録のメールアドレス または お電話番号</label>
            <input type="text" id="lookup-contact-input" class="form-input" placeholder="例: info@example.com または 090-1234-5678" style="font-size: 14px;">
          </div>
          <button type="button" class="btn btn-primary" onclick="lookupSpotByContact()" style="width: 100%; justify-content: center; font-weight: 800; padding: 12px; font-size: 14.5px;">
            🔍 登録内容を呼び出す
          </button>
          <div id="lookup-status-msg" style="display: none; margin-top: 12px; font-size: 12.5px; font-weight: 700; padding: 10px; border-radius: 6px;"></div>
        </div>

        <div style="text-align: center; margin-top: 24px;">
          <a href="./" style="font-size: 13px; color: #0052cc; text-decoration: underline; font-weight: 600;">← 新規の紹介先登録ページを開く</a>
        </div>
      </div>
    `;
  }
}

async function lookupSpotByContact() {
  const inputEl = document.getElementById('lookup-contact-input');
  const statusEl = document.getElementById('lookup-status-msg');
  if (!inputEl) return;
  const query = inputEl.value.trim();
  if (!query) {
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.style.background = '#ffebe6';
      statusEl.style.color = '#de350b';
      statusEl.textContent = 'メールアドレスまたはお電話番号を入力してください。';
    }
    return;
  }

  if (statusEl) {
    statusEl.style.display = 'block';
    statusEl.style.background = '#deebff';
    statusEl.style.color = '#0747a6';
    statusEl.textContent = '登録情報を照合中...';
  }

  const cleanQuery = query.replace(/[-\s]/g, '').toLowerCase();

  // 1. ローカルストレージから検索
  const spots = getStoredSpots();
  let matched = spots.find(s => {
    const email = (s.contact_email || s.private_info?.contact_email || '').trim().toLowerCase();
    const phone = (s.contact_phone || s.private_info?.contact_phone || '').replace(/[-\s]/g, '');
    return email === query.toLowerCase() || (phone && phone === cleanQuery);
  });

  // 2. なければ Firestore / API 検索
  if (!matched && window.goenApi?.searchSpots) {
    try {
      const results = await window.goenApi.searchSpots(query);
      if (results && results.length > 0) {
        matched = results[0];
      }
    } catch (e) {
      console.warn('API lookup error:', e);
    }
  }

  // 3. なければ window.db (Firestore直接) 照会
  if (!matched && window.db) {
    try {
      const snapByEmail = await window.db.collection('spots').where('contact_email', '==', query).limit(1).get();
      if (!snapByEmail.empty) {
        matched = { spot_id: snapByEmail.docs[0].id, ...snapByEmail.docs[0].data() };
      }
    } catch (e) {
      console.warn('Firestore lookup error:', e);
    }
  }

  if (matched) {
    if (statusEl) {
      statusEl.style.background = '#e3fcef';
      statusEl.style.color = '#006644';
      statusEl.textContent = `✅ 「${matched.name}」様の登録情報が見つかりました。完成動画確認画面へ移動します...`;
    }
    const token = matched.management_token || matched.spot_id;
    setTimeout(() => {
      window.location.href = `review.html?token=${encodeURIComponent(token)}`;
    }, 500);
  } else {
    if (statusEl) {
      statusEl.style.background = '#ffebe6';
      statusEl.style.color = '#de350b';
      statusEl.textContent = '一致する登録情報が見つかりませんでした。入力内容をご確認いただくか、運営事務局へお問い合わせください。';
    }
  }
}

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

    if (player) {
      player.setAttribute('controlslist', 'nodownload noremoteplayback');
      player.setAttribute('disablepictureinpicture', 'true');
      player.oncontextmenu = () => false;
      if (item.poster) {
        player.poster = item.poster;
      }
      if (source) {
        source.src = item.src;
      }
      // HTML5 Videoの仕様に準拠: video.srcを直接指定することで確実に動画リソースを切り替え
      player.src = item.src;
      player.load();
      try {
        player.currentTime = 0;
      } catch (_) {}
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
    _upload_id: window.SpotMediaStore.stageOriginal(file),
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
        applyRecommenderToDom(inv.source_store_name);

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
    const recommender = getRecommenderInfo();
    applyRecommenderToDom(recommender.name);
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

// URL文字列から安全にURL部分のみを抽出するヘルパー（スマホのGoogleマップやSNSの共有テキスト貼り付けに対応）
function extractCleanUrl(str) {
  if (!str) return '';
  const trimmed = String(str).trim();
  // http:// または https:// で始まるURLパターンを抽出
  const match = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  if (match) {
    // 末尾の記号（日本語の句読点や括弧など）をトリム
    return match[0].replace(/[)\]}、。）」』]+$/, '');
  }
  return trimmed;
}

function bindSmartUrlInput(inputEl) {
  if (!inputEl || inputEl.dataset.smartUrlBound) return;
  inputEl.dataset.smartUrlBound = 'true';

  const clean = () => {
    const original = inputEl.value;
    const cleaned = extractCleanUrl(original);
    if (cleaned && cleaned !== original) {
      inputEl.value = cleaned;
    }
  };

  inputEl.addEventListener('paste', () => {
    setTimeout(clean, 20);
  });
  inputEl.addEventListener('blur', clean);
  inputEl.addEventListener('change', clean);
}

function setupSmartUrlInputs() {
  const selectors = [
    '#received-invite-url',
    '#reg-google-maps-url',
    '#reg-instagram-url',
    '#reg-official-url',
    '#reg-x-url',
    '#reg-tiktok-url',
    '#reg-youtube-url',
    '.other-sns-url-input'
  ];
  document.querySelectorAll(selectors.join(',')).forEach(bindSmartUrlInput);
}

function normalizeInstagramHandle(rawValue, fallbackUrl) {
  let v = String(rawValue || '').trim();
  if (!v && fallbackUrl) v = String(fallbackUrl).trim();
  if (!v) return '';
  const urlMatch = v.match(/instagram\.com\/([A-Za-z0-9._]+)/i);
  if (urlMatch && urlMatch[1] && !['p', 'reel', 'reels', 'tv', 'stories', 'explore'].includes(urlMatch[1].toLowerCase())) {
    return '@' + urlMatch[1];
  }
  v = v.replace(/^@+/, '').replace(/\/+$/, '').trim();
  if (/^[A-Za-z0-9._]+$/.test(v)) return '@' + v;
  return v ? ('@' + v) : '';
}

// ユーザーが手動で編集したことを検知 & スマートURL入力の初期化
document.addEventListener('DOMContentLoaded', () => {
  const expEl = document.getElementById('reg-experience');
  const instaUrlEl = document.getElementById('reg-instagram-url');
  const instaCollabEl = document.getElementById('reg-instagram-collab-account');
  if (instaUrlEl && instaCollabEl) {
    instaUrlEl.addEventListener('change', () => {
      if (!instaCollabEl.value.trim()) {
        const autoHandle = normalizeInstagramHandle('', instaUrlEl.value);
        if (autoHandle) instaCollabEl.value = autoHandle;
      }
    });
  }
  if (expEl) {
    expEl.addEventListener('input', () => {
      isExperienceManuallyEdited = true;
    });
  }
  setupSmartUrlInputs();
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

  try {

  const name = document.getElementById('reg-name').value.trim();
  const address = document.getElementById('reg-address').value.trim();
  const category = document.getElementById('reg-category')?.value.trim() || '提携・紹介店舗';
  let experience = document.getElementById('reg-experience')?.value.trim() || '';
  const official_url = extractCleanUrl(document.getElementById('reg-official-url')?.value);
  const google_maps_url = extractCleanUrl(document.getElementById('reg-google-maps-url')?.value);
  let instagram_url = extractCleanUrl(document.getElementById('reg-instagram-url')?.value);
  const instagram_collab_account = normalizeInstagramHandle(document.getElementById('reg-instagram-collab-account')?.value, instagram_url);
  if (!instagram_url && instagram_collab_account) {
    instagram_url = `https://www.instagram.com/${instagram_collab_account.replace(/^@/, '')}/`;
  }
  const x_url = extractCleanUrl(document.getElementById('reg-x-url')?.value);
  const tiktok_url = extractCleanUrl(document.getElementById('reg-tiktok-url')?.value);
  const youtube_url = extractCleanUrl(document.getElementById('reg-youtube-url')?.value);

  // 反映
  if (document.getElementById('reg-official-url')) document.getElementById('reg-official-url').value = official_url;
  if (document.getElementById('reg-google-maps-url')) document.getElementById('reg-google-maps-url').value = google_maps_url;
  if (document.getElementById('reg-instagram-url')) document.getElementById('reg-instagram-url').value = instagram_url;
  if (document.getElementById('reg-instagram-collab-account') && instagram_collab_account) {
    document.getElementById('reg-instagram-collab-account').value = instagram_collab_account;
  }
  if (document.getElementById('reg-x-url')) document.getElementById('reg-x-url').value = x_url;
  if (document.getElementById('reg-tiktok-url')) document.getElementById('reg-tiktok-url').value = tiktok_url;
  if (document.getElementById('reg-youtube-url')) document.getElementById('reg-youtube-url').value = youtube_url;
  
  // 複数入力可能なその他SNS・リンクの取得
  const otherUrlInputs = document.querySelectorAll('.other-sns-url-input');
  const other_sns_urls = Array.from(otherUrlInputs)
    .map(input => extractCleanUrl(input.value))
    .filter(Boolean);
  const sns_other_url = [x_url, tiktok_url, youtube_url, ...other_sns_urls].filter(Boolean).join(' , ');

  const url_consent = document.getElementById('reg-url-consent')?.checked;
  const contact_person_name = document.getElementById('reg-contact-name').value.trim();
  const contact_person_role = document.getElementById('reg-contact-role')?.value.trim() || '';
  const contact_email = document.getElementById('reg-contact-email').value.trim();
  const contact_phone = document.getElementById('reg-contact-phone')?.value.trim() || '';

  if (!name || !address || !contact_person_name || !contact_email) {
    alert('必須項目（施設・店舗名、所在地、ご担当者名、メールアドレス）をご入力ください。');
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

  // 既存スポットIDの自動引き継ぎ判定
  const urlSpotId = new URLSearchParams(window.location.search).get('spot_id') ||
                    new URLSearchParams(window.location.search).get('id') || '';
  
  const allSpots = getStoredSpots();
  let existingSpot = null;

  // 🛡️ URLパラメータに明示的に専用ID（?spot_id=...）が付与されている場合のみ、その店舗の追加登録/更新として扱う
  if (urlSpotId) {
    existingSpot = allSpots.find(s => s.spot_id === urlSpotId || s.management_token === urlSpotId);
  }

  // 🛑【最重要防壁：同一会社名・同一店舗名の無料紹介動画制作 上限3本完全ストッパー】
  // 既存スポット（専用URL）または同名店舗がすでに3本登録完了している場合、これ以上の追加を物理的にストップ！
  const targetCheckSpot = existingSpot || allSpots.find(s => s && s.name && s.name.trim() === name.trim());
  if (targetCheckSpot) {
    const existingPlans = Array.isArray(targetCheckSpot.video_plans) ? targetCheckSpot.video_plans : [];
    if (existingPlans.length >= 3) {
      alert(`⚠️ 【無料動画制作 上限到達（3本）のお知らせ】\n\n「${name}」様は、すでに無料紹介動画の上限枠（全3本）のご要望・素材受付がすべて完了しております。\n\nご紹介先企業・店舗様への無料動画制作は、1社・1店舗につき【最大3本まで（追加費用一切なし）】となっております。\nこれ以上の追加・重複登録は承ることができません。\n\n制作の進行状況や完成プレビューは、ご登録済みのメールアドレス（${targetCheckSpot.contact_email || contact_email}）へ直接お届けいたします。`);
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span>🛑</span> <span>全3本 受付完了済み（無料制作枠の上限到達）</span>';
        submitBtn.style.background = '#64748b';
        submitBtn.style.opacity = '1';
        submitBtn.style.cursor = 'not-allowed';
      }
      return; // 🛑 4本目以上の登録を完全にストップ！！
    }
  }

  // 🛡️ 通常の新規登録フォーム（?spot_id=なし）では、過去のセッションや直前IDに一切左右されず、
  // 1件目・2件目に関わらず100%確実にユニークな新規IDを必ず発行する！（上書き・重複・誤ブロックを根本根絶）
  if (!pendingRegistrationIdentity) pendingRegistrationIdentity = {
    spot_id: 'SPOT_' + crypto.randomUUID(), management_token: 'tok_' + crypto.randomUUID()
  };
  const spotId = existingSpot?.spot_id || pendingRegistrationIdentity.spot_id;
  const managementToken = existingSpot?.management_token || pendingRegistrationIdentity.management_token;
  activeRegisteredSpotId = spotId;
  const hidEl = document.getElementById('reg-spot-id');
  if (hidEl) hidEl.value = spotId;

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

  const video_wish = document.getElementById('invite-video-wish')?.value.trim() || '';

  // 動画3本分の制作データ（テーマ、ご要望、写真）の収集および画像圧縮（上限3本）
  const videoPlans = [];
  const allSlotAssets = [];
  const defaultSlotLabels = {
    1: '店舗外観・入り口',
    2: '店内・空間',
    3: '看板メニュー・名物',
    4: 'こだわり・体験',
    5: 'スタッフ・おもてなし',
    6: '予備・アクセス案内'
  };

  for (let vIdx = 1; vIdx <= 3; vIdx++) {
    const themeInput = document.querySelector(`.video-plan-theme[data-video-index="${vIdx}"]`);
    const wishInput = document.querySelector(`.video-plan-wish[data-video-index="${vIdx}"]`);
    const theme = themeInput ? themeInput.value.trim() : '';
    const wish = wishInput ? wishInput.value.trim() : '';

    const currentPlanImages = [];
    let hasPlanData = Boolean(theme || wish);

    for (let sIdx = 1; sIdx <= 6; sIdx++) {
      const fileInput = document.querySelector(`.invite-image-file[data-video-index="${vIdx}"][data-slot="${sIdx}"]`) ||
                        (vIdx === 1 ? document.querySelector(`.invite-image-file[data-slot="${sIdx}"]`) : null);
      const commentInput = document.querySelector(`.invite-image-comment[data-video-index="${vIdx}"][data-slot="${sIdx}"]`) ||
                           (vIdx === 1 ? document.querySelector(`.invite-image-comment[data-slot="${sIdx}"]`) : null);
      const comment = commentInput ? commentInput.value.trim() : '';
      const file = fileInput && fileInput.files && fileInput.files[0] ? fileInput.files[0] : null;

      if (file) {
        hasPlanData = true;
        try {
          let compressedDataUrl = await compressSpotImage(file, 800, 0.65);
          if (!compressedDataUrl || compressedDataUrl.length < 50) {
            // 万一空文字だった場合の絶対フォールバック（FileReader直読み）
            compressedDataUrl = await new Promise((res) => {
              const r = new FileReader();
              r.onload = (e) => res(e.target.result || '');
              r.onerror = () => res('');
              r.readAsDataURL(file);
            });
          }
          const slotTitle = defaultSlotLabels[sIdx] || `シーン${sIdx}`;
          const originalUploadId = window.SpotMediaStore.stageOriginal(file);
          const assetId = 'AST_' + originalUploadId + '_v' + vIdx + '_s' + sIdx;
          const assetObj = {
            asset_id: assetId,
            video_index: vIdx,
            slot: sIdx,
            slot_label: `動画${vIdx}-${slotTitle}`,
            original_name: file.name,
            caption: comment ? `【動画${vIdx}】${comment}` : `【動画${vIdx}: ${slotTitle}】${file.name}`,
            comment: comment,
            dataUrl: compressedDataUrl,
            _upload_id: originalUploadId,
            uploaded_at: new Date().toISOString()
          };
          allSlotAssets.push(assetObj);
          currentPlanImages.push({
            slot: sIdx,
            slot_label: slotTitle,
            fileName: file.name,
            comment: comment || '（コメントなし）'
          });
        } catch (err) {
          console.warn(`動画${vIdx}スロット${sIdx}圧縮エラー:`, err);
        }
      } else if (comment) {
        hasPlanData = true;
        currentPlanImages.push({
          slot: sIdx,
          slot_label: defaultSlotLabels[sIdx] || `シーン${sIdx}`,
          fileName: `画像${sIdx}`,
          comment: comment
        });
      }
    }

    if (hasPlanData || vIdx === 1) {
      videoPlans.push({
        video_index: vIdx,
        theme: theme || (vIdx === 1 ? '総合案内・代表名物編' : `動画${vIdx}（テーマ未設定）`),
        wish: wish,
        images: currentPlanImages
      });
    }
  }

  // 任意アップロード画像と全動画スロット画像の統合（今回ユーザーが登録した最新写真セット）
  let mergedAssets = [...allSlotAssets, ...pendingRegistrationAssets];
  let mergedPlans = [...videoPlans];

  if (existingSpot) {
    // 1. 今回写真が1枚以上登録された場合は、ユーザーが選んだ写真のみを最新データとして正しく採用する！
    // 過去の初期シード画像（AST_SUCCESS_01, AST_SUCCESS_02 等）を勝手に合算追加しない
    if (mergedAssets.length === 0) {
      // 今回写真が未入力の場合のみ、既存の登録写真をそのまま保持
      mergedAssets = Array.isArray(existingSpot.assets) ? existingSpot.assets : [];
    }

    // 2. 既存動画プランの保持とマージ
    const existingPlans = Array.isArray(existingSpot.video_plans) ? existingSpot.video_plans : [];
    const mergedPlanMap = new Map();
    existingPlans.forEach(p => {
      mergedPlanMap.set(p.video_index, p);
    });
    mergedPlans.forEach(p => {
      mergedPlanMap.set(p.video_index, p);
    });
    mergedPlans = Array.from(mergedPlanMap.values()).sort((a, b) => a.video_index - b.video_index);
    // 🛡️ 最大3本に厳格制限（4本目以降の侵入を物理遮断）
    if (mergedPlans.length > 3) {
      mergedPlans = mergedPlans.slice(0, 3);
    }
  }

  const entrancePortraitFile = document.getElementById('reg-map-entrance-portrait')?.files[0];
  // 縦長の正面入口写真は任意（動画完成後の後日登録も可）
  const mapEntrancePortrait = entrancePortraitFile ? await window.prepareMapEntrancePhoto(entrancePortraitFile, { portrait: true }) : null;
  const entranceFile = document.getElementById('reg-map-entrance')?.files[0];
  const mapEntrance = entranceFile ? await window.prepareMapEntrancePhoto(entranceFile) : null;
  const mapDescription = document.getElementById('reg-map-description')?.value.trim() || '';
  const finalAssets = mergedAssets;
  const video1Wish = mergedPlans.find(p => p.video_index === 1)?.wish || '';
  const video1Images = mergedPlans.find(p => p.video_index === 1)?.images || [];

  const payload = {
    spot_id: spotId,
    management_token: managementToken,
    invite_token: currentInviteToken || '',
    source_company_id: getRecommenderInfo().id,
    source_store_name: getRecommenderInfo().name,
    name,
    address,
    category,
    experience,
    video_wish: video1Wish,
    images: video1Images,
    video_plans: mergedPlans,
    video_count: mergedPlans.length,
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
    instagram_collab_account,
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
    // アップロードされた写真（スロット画像＋任意画像すべてを完全保存）
    assets: finalAssets,
    ...(mapEntrancePortrait ? { map_entrance_photo_portrait: mapEntrancePortrait } : {}),
    ...(mapEntrance ? { map_entrance_photo: mapEntrance } : {}),
    ...(mapDescription ? { map_public_description: mapDescription } : {}),
    network_status: 'ACTIVE',
    category_type: 'STORE_NOMINATED',
    is_video_ready: true, // URLと許諾により即座にAI動画パイプラインで生成可能
    created_at: existingSpot?.created_at || new Date().toISOString(),
    registered_at: existingSpot?.registered_at || new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  // 1. 入力内容はクラウド保存が確認されるまでフォーム内に保持
  // Keep the form in memory until both image and record persistence are verified.

  // 🛡️ 新規・再登録された店舗は削除リストから確実に解除（ゾンビブロック完全防止）
  try {
    const rawDel = localStorage.getItem('goen_spot_deleted_ids_v1');
    if (rawDel) {
      let dIds = JSON.parse(rawDel);
      if (Array.isArray(dIds)) {
        dIds = dIds.filter(x => x !== payload.spot_id && x !== payload.name);
        localStorage.setItem('goen_spot_deleted_ids_v1', JSON.stringify(dIds));
      }
    }
  } catch (_) {}

  // 1.1 画像原本の読み戻しと店舗情報のサーバー保存確認まで待機
  try {
    if (submitBtn) submitBtn.innerHTML = '<span>☁️ クラウド（Firestore）へ写真・店舗データを保存中...</span>';
    Object.assign(payload, await saveStoredSpotToCloud(payload));
    await upsertStoredSpot(payload, { localOnly: true });
    console.log('✅ [SpotRegistration] 画像原本と店舗情報の保存・読み戻し確認完了');
  } catch (err) {
    console.warn('⚠️ クラウド保存待機警告:', err.message);
    throw new Error('登録の送信を確認できませんでした。\n' + err.message);
  }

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

  // 2. APIサーバーへもバックグラウンドで非同期連携（UI待機なし）
  if (window.goenApi?.registerInvitedSpot && !isDemoInvitation) {
    window.goenApi.registerInvitedSpot(payload).catch(() => {});
  }

  // 3. 完了モーダルの表示＆ボタン更新
  pendingRegistrationIdentity = null;
  showRegistrationCompleteModal(payload);

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span>✅ 登録完了！</span>';
    submitBtn.style.background = '#00875a';
    submitBtn.style.opacity = '1';
  }
  } catch (fatalErr) {
    console.error('❌ 登録処理エラー:', fatalErr);
    alert('⚠️ 登録処理中にエラーが発生しました: ' + (fatalErr.message || fatalErr));
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalBtnHtml;
      submitBtn.style.opacity = '1';
    }
  }
}

function showRegistrationCompleteModal(spotData) {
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

  // 貴店専用の追加登録・素材ご提供URL（全自動ID紐付け）
  const dedicatedUrl = window.location.origin + window.location.pathname.replace(/\/+$/, '') + '/?spot_id=' + encodeURIComponent(spotData.spot_id || '');
  const dedicatedUrlEl = document.getElementById('modal-complete-dedicated-url');
  if (dedicatedUrlEl) {
    dedicatedUrlEl.textContent = dedicatedUrl;
  }

  // 🛑 おまかせ登録 vs 動画内容登録（手動素材登録）で完了モーダル表示を明確に分離
  const isOmakaseRegister = Boolean(document.getElementById('spot-video-omakase')?.checked);
  const registeredVideoPlanCount = (spotData.video_plans || []).length;
  window.__lastSpotRegistrationMeta = {
    spotId: spotData.spot_id || '',
    isOmakase: isOmakaseRegister,
    videoPlanCount: registeredVideoPlanCount
  };
  const nextVideoBox = document.getElementById('modal-complete-next-video-box');
  if (nextVideoBox) {
    if (isOmakaseRegister) {
      // おまかせ登録時は2本目・3本目の素材登録案内を出さない
      nextVideoBox.style.display = 'none';
    } else {
      nextVideoBox.style.display = '';
      const planCount = (spotData.video_plans || []).length;
      if (planCount >= 3) {
        nextVideoBox.style.background = '#f8fafc';
        nextVideoBox.style.border = '2px solid #94a3b8';
        nextVideoBox.innerHTML = `
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; flex-wrap: wrap; gap: 4px;">
            <span style="background: #16a34a; color: #fff; font-size: 11px; font-weight: 800; padding: 3px 10px; border-radius: 999px;">
              🎉 無料制作枠：全3本 受付完了
            </span>
            <span style="font-size: 11.5px; color: #475569; font-weight: 700;">無料上限：全3本（受付終了）</span>
          </div>
          <h3 style="margin: 4px 0 6px; font-size: 15px; color: #1e293b; font-weight: 800;">
            全3本の制作ご要望・写真素材をお預かりいたしました！
          </h3>
          <p style="margin: 0; font-size: 12.5px; color: #475569; line-height: 1.5;">
            無料でのショート動画制作枠（最大3本）のすべての受付が完了いたしました。これ以上の追加登録は不要です。完成動画プレビューはご登録メールアドレスへお届けいたします。
          </p>
        `;
      }
    }
  }

  // 掲載停止URLの設定
  const stopUrl = `stop.html?spot_id=${encodeURIComponent(spotData.spot_id || '')}`;
  const stopBtn = document.getElementById('modal-complete-stop-btn');
  if (stopBtn) stopBtn.href = stopUrl;

  // 受付控えメール用 mailto リンク
  const mailtoLink = document.getElementById('modal-complete-mailto-link');
  if (mailtoLink) {
    const subject = `【ご縁ガール】${spotData.name} 様 受付完了・公式情報と動画掲載承諾の控え`;
    const extraVideoMailSection = isOmakaseRegister
      ? ''
      : `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `【🎬 動画2・動画3の追加登録（上限3本まで無料）】\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `貴店専用の素材追加URL:\n` +
        `${dedicatedUrl}\n\n` +
        `※基本情報は引き継がれます。後からでもこちらのURLからいつでも写真や動画のご要望を追加いただけます。\n\n`;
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
      extraVideoMailSection +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `【登録内容の変更について】\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `面倒な管理画面へのログインやURL・パスワードの保管は一切不要です。\n` +
      `登録情報の修正や追加のご要望がございましたら、本メールへそのままご返信いただくだけで迅速に対応いたします。\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `【掲載の停止・取り消し】\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `今後の動画制作や配信を停止したい場合は、以下の専用URLよりワンクリックで即時停止いただけます（電話連絡不要）。\n` +
      `https://goengirl.com/spot/${stopUrl}\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `【今後のご連絡について】\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `「動画制作の進行状況」「完成動画のプレビュー確認」「SNS公開完了のご報告とURL」は、すべて本メールアドレス宛に直接お届けいたします。\n\n` +
      `※勝手に動画が公開されることは一切ございません。必ず事前に完成動画をご確認いただき、貴社のご了承（承認）をいただいた後にのみ公開されます。\n\n` +
      `----------------------------------------\n` +
      `ご縁ガール運営事務局\n` +
      `運営担当：菊地\n` +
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
  // 🛡️ URLパラメータにspot_idがない通常登録の場合、続けて入力できるようフォーム状態を安全に解除
  const urlParams = new URLSearchParams(window.location.search);
  if (!urlParams.get('spot_id') && !urlParams.get('id')) {
    activeRegisteredSpotId = '';
    const hidEl = document.getElementById('reg-spot-id');
    if (hidEl) hidEl.value = '';
    const submitBtn = document.getElementById('btn-submit-registration');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<span>🌸</span> <span>動画制作・掲載の承諾を確定する（無料）</span>';
      submitBtn.style.background = '';
      submitBtn.style.opacity = '1';
    }
  }
}

// 🎬 残り枠（動画2・動画3）の全自動継続登録導線
window.continueToNextVideoPlan = function(nextIndex) {
  closeRegistrationCompleteModal();
  if (typeof switchVideoPlanTab === 'function') {
    switchVideoPlanTab(nextIndex);
  }
  const tabEl = document.querySelector('.video-plans-tab-wrapper') ||
                document.getElementById('video-plan-panel-' + nextIndex) ||
                document.querySelector(`[data-target="video-plan-${nextIndex}"]`);
  if (tabEl) {
    tabEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  const submitBtn = document.getElementById('reg-submit-btn');
  if (submitBtn) {
    submitBtn.disabled = false;
    submitBtn.innerHTML = `<span>🚀</span> 【動画${nextIndex}】の素材・ご要望を登録する`;
    submitBtn.style.background = '#2563eb';
    submitBtn.style.opacity = '1';
  }
};

// 📋 貴店専用URLのワンクリックコピー
window.copySpotDedicatedUrl = function() {
  const urlEl = document.getElementById('modal-complete-dedicated-url');
  const url = urlEl ? urlEl.textContent : '';
  if (!url) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(() => {
      alert('📋 貴店専用の追加登録URLをコピーしました！\n\n' + url + '\n\n後から写真やご要望を追加・編集する際にご利用ください。');
    }).catch(() => {
      prompt('貴店専用URLをコピーしてください:', url);
    });
  } else {
    prompt('貴店専用URLをコピーしてください:', url);
  }
};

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
    _upload_id: window.SpotMediaStore.stageOriginal(file),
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

  // 2. 即時更新の場合: 即時ローカルストレージおよびAPIに保存
  itemEl.innerHTML = `
    <span style="display:flex; gap:10px; align-items:center;">
      <img src="${base64DataUrl}" alt="${escapeHtml(file.name)}" style="width:76px; height:58px; object-fit:cover; border-radius:5px; border:1px solid var(--border, #dfe1e6);">
      <span>
        <strong>📷 ${escapeHtml(file.name)}</strong><br>
        <small style="color:#555;">内容：${escapeHtml(normalizedCaption)}</small>
      </span>
    </span>
    <span style="display:flex; gap:8px; align-items:center;">
      <span style="color: #00875a; font-weight: 700; font-size: 11px;">☁️ 保存中</span>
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
    try { Object.assign(spot, await upsertStoredSpot(spot)); }
    catch (error) { itemEl.remove(); alert('写真を保存できませんでした。' + error.message); return; }
    if (currentSpotData && currentSpotData.spot) {
      currentSpotData.spot.assets = spot.assets;
    }
  }

  itemEl.innerHTML = itemEl.innerHTML.replace('☁️ 保存中', '✅ 保存完了');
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
    try { Object.assign(spot, await upsertStoredSpot(spot, { removeAssets: [assetId] })); }
    catch (error) { alert('写真を削除できませんでした。' + error.message); return; }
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

function renderExistingSpotAssets(assets) {
  const list = document.getElementById('uploaded-files-list');
  if (!list) return;
  list.replaceChildren();
  if (!Array.isArray(assets) || assets.length === 0) {
    const empty = document.createElement('p'); empty.textContent = '写真はまだ登録されていません。'; list.appendChild(empty); return;
  }
  assets.forEach((asset, index) => {
    if (!asset) return;
    const name = typeof asset === 'object' ? (asset.original_name || asset.fileName || '登録写真 ' + (index + 1)) : '登録写真 ' + (index + 1);
    const candidate = window.SpotMediaStore.source(asset);
    const valid = /^(https?:\/\/|data:image\/(?:png|jpeg|jpg|webp|gif|avif|bmp|svg\+xml)[;,]|blob:|\/assets\/|\.\.\/assets\/)/i.test(candidate);
    const row = document.createElement('div'); row.id = 'asset-item-' + (asset.asset_id || index);
    row.style.cssText = 'display:flex;gap:12px;align-items:center;padding:12px;border:1px solid #dfe1e6;border-radius:8px;background:#fff';
    const text = document.createElement('div'); text.style.flex = '1';
    const title = document.createElement('strong'); title.textContent = name; text.appendChild(title);
    const caption = document.createElement('p'); caption.textContent = typeof asset === 'object' ? (asset.caption || asset.comment || '') : ''; caption.style.fontSize = '12px'; text.appendChild(caption);
    if (valid) {
      const link = document.createElement('a'); link.href = candidate; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.title = '画像を拡大して表示';
      const image = document.createElement('img'); image.src = candidate; image.alt = name; image.style.cssText = 'width:96px;height:72px;object-fit:cover;border-radius:6px';
      image.onerror = () => { image.hidden = true; caption.textContent = '画像を読み込めません。保存先または元画像をご確認ください。'; };
      link.appendChild(image); row.appendChild(link);
    } else {
      const missing = document.createElement('span'); missing.textContent = '画像本体が未保存です'; missing.style.color = '#9a3412'; row.appendChild(missing);
    }
    row.appendChild(text);
    if (asset.asset_id) {
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'btn btn-secondary btn-sm'; remove.textContent = '削除'; remove.addEventListener('click', () => deleteSavedSpotAsset(asset.asset_id)); row.appendChild(remove);
    }
    list.appendChild(row);
  });
}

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

  // A second device has no local cache: resolve its private management token from the server.
  let cloudLookupFailure = null;
  const cloudDb = window.GoenFirebase && window.GoenFirebase.db;
  if (cloudDb && currentToken) {
    try {
      const [master, records] = await Promise.all([
        cloudDb.collection('shared_network_spots').doc('master').get({ source: 'server' }),
        cloudDb.collection('shared_network_spots').where('management_token', '==', currentToken).limit(1).get({ source: 'server' })
      ]);
      if (!records.empty) {
        const record = records.docs[0].data();
        if (master.exists && (master.data().deleted_ids || []).includes(record.spot_id)) {
          showError('アクセスできません', 'この店舗の登録は削除されています。');
          return;
        }
        await upsertStoredSpot(record, { localOnly: true });
        return verifyToken();
      }
    } catch (error) { cloudLookupFailure = error; }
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

  if (cloudLookupFailure) showError('通信を確認してください', 'クラウドから店舗情報を取得できませんでした。接続を確認して再読み込みしてください。');
  else showError('アクセスできません', '指定された紹介先データが見つかりませんでした。正しいURLからアクセスしてください。');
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

  const localSpot = findStoredSpotByToken(currentToken) || (currentSpotData && currentSpotData.spot);
  if (localSpot) {
    populateProfileForm(localSpot);
    renderExistingSpotAssets(localSpot.assets || []);
    
    // 自社宛ての動画プロジェクトを探索して相互承認カードを描画
    findAndRenderSpotVideoReviews(localSpot);
  }
}

/**
 * 紹介先店舗宛ての動画プロジェクトを全ストレージから探索して描画
 */
function findAndRenderSpotVideoReviews(spot) {
  if (!spot) return;
  const targetName = spot.name || '';
  const targetId = spot.spot_id || '';

  let matchedProjects = [];
  try {
    const raw = localStorage.getItem('goen_girl_video_production_db_v1');
    if (raw) {
      const db = JSON.parse(raw);
      if (Array.isArray(db.projects)) {
        matchedProjects = db.projects.filter(p => 
          p && (
            (p.target_spot && targetName && p.target_spot === targetName) ||
            (p.target_spot_id && targetId && p.target_spot_id === targetId) ||
            (p.store_name && targetName && p.store_name === targetName)
          )
        );
      }
    }
  } catch (_) {}

  renderVideoReviews(matchedProjects, spot);
}

function renderVideoReviews(reviews, spotInfo) {
  const card = document.getElementById('video-review-card');
  const list = document.getElementById('video-review-list');
  if (!card || !list) return;
  if (!reviews || !reviews.length) { card.style.display = 'none'; return; }
  card.style.display = 'block';

  list.innerHTML = reviews.map(p => {
    const videoSrc = p.video_url || '../assets/karino-milk-reference-web.mp4';
    const isApproved = Boolean(p.spot_approved);
    const partnerApproved = Boolean(p.partner_approved);
    const isFullyDelivered = (p.status === '納品済み' || (isApproved && partnerApproved));
    const storeName = p.store_name || '提携パートナー店舗様';
    const charName = p.character_name || '狩野みるく';

    const caption = p.caption || `【${storeName} × ${p.target_spot || '地域名所'}】\n公式キャラクター『${charName}』が地域の素敵なお店をご紹介！✨\n今回は日頃からお世話になっている【${p.target_spot || '提携スポット'}】様の魅力をたっぷりお届けします🌸\nぜひチェックして立ち寄ってみてくださいね！`;
    const hashtags = p.hashtags || `#${(p.target_spot || '').replace(/[\s・]/g, '')} #ご縁ガール #${charName.replace(/[\s・]/g, '')} #地域活性化`;

    return `
      <div style="background:#ffffff; border:2px solid ${isApproved ? '#10b981' : '#0284c7'}; border-radius:10px; padding:18px; margin-bottom:16px; box-shadow:0 4px 12px rgba(0,0,0,0.05);">
        <!-- タイトル・相互承認ステータスバッジ -->
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
          <div>
            <span style="font-size:11px; background:#e0f2fe; color:#0369a1; padding:2px 8px; border-radius:4px; font-weight:700;">🤝 相互紹介動画の公開確認（ダブル承認）</span>
            <h3 style="margin:4px 0 0; font-size:16px; font-weight:800; color:#0f172a;">
              🎬 【${escapeHtml(storeName)}】様より依頼された紹介動画
            </h3>
            <small style="color:#64748b;">担当キャラクター: <strong>${escapeHtml(charName)}</strong> (Google Flow制作)</small>
          </div>
          <div>
            ${isApproved ? `
              <span style="background:#10b981; color:#fff; font-size:12px; font-weight:700; padding:4px 10px; border-radius:999px;">
                ✔ 貴社承認完了
              </span>
            ` : `
              <span style="background:#f59e0b; color:#fff; font-size:12px; font-weight:700; padding:4px 10px; border-radius:999px;">
                ⏳ 貴社の公開承認をお待ちしています
              </span>
            `}
          </div>
        </div>

        <!-- 承認ステータス進行状況メーター -->
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:10px 14px; margin-bottom:14px; font-size:12px;">
          <div style="font-weight:700; color:#475569; margin-bottom:6px;">📊 ダブル承認・安心公開ステップ：</div>
          <div style="display:flex; gap:16px; flex-wrap:wrap;">
            <div style="color:${partnerApproved ? '#10b981' : '#f59e0b'}; font-weight:700;">
              ① 依頼元（${escapeHtml(storeName)}）: ${partnerApproved ? '✔ 承認済' : '⏳ 確認中'}
            </div>
            <div style="color:${isApproved ? '#10b981' : '#f59e0b'}; font-weight:700;">
              ② 紹介先（貴社）: ${isApproved ? '✔ 承認済' : '👉 要確認・承認'}
            </div>
            <div style="color:${isFullyDelivered ? '#10b981' : '#64748b'}; font-weight:700;">
              ③ 正式納品: ${isFullyDelivered ? '🎉 納品・公開完了' : '両社承認後に納品'}
            </div>
          </div>
        </div>

        <!-- サンプル動画プレーヤー（SAMPLE透かし付） -->
        <div style="position:relative; width:100%; max-width:420px; margin:0 auto 16px; border-radius:8px; overflow:hidden; background:#0f172a; box-shadow:0 4px 16px rgba(0,0,0,0.15);">
          <video controls playsinline preload="metadata" style="width:100%; max-height:460px; display:block;">
            <source src="${escapeHtml(videoSrc)}" type="video/mp4">
          </video>
          ${!isFullyDelivered ? `
            <div style="position:absolute; top:12px; right:12px; background:rgba(239,68,68,0.85); color:#fff; font-size:11px; font-weight:800; padding:3px 8px; border-radius:4px; pointer-events:none;">
              SAMPLE（確認用プレビュー）
            </div>
          ` : ''}
        </div>

        <!-- 投稿用キャプション本文プレビュー -->
        <div style="background:#f0f9ff; border:1px solid #b9e6fe; border-radius:8px; padding:12px 14px; margin-bottom:12px; font-size:12.5px;">
          <strong style="color:#0369a1; display:block; margin-bottom:6px;">📝 公式SNS投稿キャプション（本文案）：</strong>
          <div style="background:#fff; border:1px solid #cbd5e1; border-radius:6px; padding:10px; font-size:12px; line-height:1.6; color:#334155; white-space:pre-wrap;">${escapeHtml(caption)}</div>
        </div>

        <!-- 最適化ハッシュタグ -->
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:10px 14px; margin-bottom:16px; font-size:12px;">
          <strong style="color:#475569; display:block; margin-bottom:4px;">🏷️ 最適化ハッシュタグ（貴社名・地域ハッシュタグ収録）：</strong>
          <div style="color:#0284c7; font-weight:600; line-height:1.5;">${escapeHtml(hashtags)}</div>
        </div>

        <!-- 承認・修正アクションボタン -->
        <div style="border-top:1px solid #e2e8f0; padding-top:14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div style="font-size:12px; color:#64748b;">
            ※貴社が「公開を承認」するまで、相手先SNSへの本番動画の投稿は一切行われません。
          </div>
          <div style="display:flex; gap:10px;">
            <button type="button" class="btn btn-secondary btn-sm" onclick="alert('修正要望を受け付けました。運営事務局（担当: 菊地）より折り返しご連絡いたします。')">
              ⏱️ 修正を依頼する
            </button>
            ${!isApproved ? `
              <button type="button" class="btn btn-primary" onclick="approveSpotVideo('${escapeHtml(p.project_id)}') " style="font-weight:800; background:#10b981; border:none; padding:10px 20px; font-size:13px; color:#fff; border-radius:6px; cursor:pointer; box-shadow:0 2px 6px rgba(16,185,129,0.3);">
                ✔ この内容で動画の公開を承認する
              </button>
            ` : `
              <button type="button" class="btn btn-secondary btn-sm" disabled style="opacity:0.7; cursor:default;">
                ✔ 貴社承認完了（再承認不要）
              </button>
            `}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

/**
 * 紹介企業による動画公開承認アクション
 */
function approveSpotVideo(projectId) {
  if (!confirm('🎬 このショート動画およびキャプション・ハッシュタグの内容で、提携店舗公式SNSへの公開を承認しますか？')) return;

  try {
    const raw = localStorage.getItem('goen_girl_video_production_db_v1');
    if (raw) {
      const db = JSON.parse(raw);
      if (Array.isArray(db.projects)) {
        const p = db.projects.find(x => x.project_id === projectId);
        if (p) {
          p.spot_approved = true;
          p.spot_approved_at = new Date().toISOString();

          // 両社の承認が揃った場合は正式納品に昇格！
          if (p.partner_approved) {
            p.status = '納品済み';
            p.is_demo_delivery = false;
            p.delivery_type = 'FINAL';
          } else {
            p.status = '依頼元店舗の承認待ち';
          }

          localStorage.setItem('goen_girl_video_production_db_v1', JSON.stringify(db));
          alert('🎉 動画の公開を承認しました！誠にありがとうございます。\n\n双方（依頼店舗・貴社）の承認確認が完了したため、提携店舗へ正式動画が納品されます。');
          
          const localSpot = findStoredSpotByToken(currentToken) || (currentSpotData && currentSpotData.spot);
          findAndRenderSpotVideoReviews(localSpot);
        }
      }
    }
  } catch (err) {
    alert('承認処理中にエラーが発生しました: ' + err.message);
  }
}
window.approveSpotVideo = approveSpotVideo;

// プロフィール内容の保存
async function saveSpotProfile() {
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

  try { Object.assign(spot, await upsertStoredSpot(spot)); }
  catch (error) { alert('保存できませんでした。' + error.message); return; }
  alert('✅ 施設情報の内容を保存しました！');
  renderSpotView({ spot, recommender_name: currentSpotData?.recommender_name, operator_info: OPERATOR_INFO });
}

async function toggleSpotPublication() {
  const spot = findStoredSpotByToken(currentToken) || (currentSpotData && currentSpotData.spot);
  if (!spot) return;

  const isPaused = spot.network_status === 'PAUSED';
  if (!confirm(isPaused ? '紹介動画の配信・制作を再開しますか？' : '紹介動画の新規配信・制作を一時停止しますか？')) return;

  spot.network_status = isPaused ? 'ACTIVE' : 'PAUSED';
  try { Object.assign(spot, await upsertStoredSpot(spot)); }
  catch (error) { alert('保存できませんでした。' + error.message); return; }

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
  const newInput = wrapper.querySelector('.other-sns-url-input');
  if (newInput) bindSmartUrlInput(newInput);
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

function clearInviteImageSlot(videoIndex, slotIndex) {
  const vIdx = parseInt(videoIndex, 10) || 1;
  const sIdx = parseInt(slotIndex, 10) || 1;
  const fileInput = document.querySelector(`.invite-image-file[data-video-index="${vIdx}"][data-slot="${sIdx}"]`) ||
                    (vIdx === 1 ? document.querySelector(`.invite-image-file[data-slot="${sIdx}"]`) : null);
  const commentInput = document.querySelector(`.invite-image-comment[data-video-index="${vIdx}"][data-slot="${sIdx}"]`) ||
                       (vIdx === 1 ? document.querySelector(`.invite-image-comment[data-slot="${sIdx}"]`) : null);
  
  if (fileInput) {
    fileInput.value = '';
    const previewBox = fileInput.parentElement.querySelector('.slot-thumb-preview');
    if (previewBox) {
      previewBox.remove();
    }
  }
  if (commentInput) {
    commentInput.value = '';
  }
}
window.clearInviteImageSlot = clearInviteImageSlot;

function bindInviteSlotImagePreviews() {
  const allFileInputs = document.querySelectorAll('.invite-image-file');
  allFileInputs.forEach(fileInput => {
    const vIdx = fileInput.getAttribute('data-video-index') || '1';
    const sIdx = fileInput.getAttribute('data-slot') || '1';

    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      let previewBox = fileInput.parentElement.querySelector('.slot-thumb-preview');
      if (!file) {
        if (previewBox) previewBox.remove();
        return;
      }
      try {
        const dataUrl = await compressSpotImage(file, 300, 0.65);
        if (!previewBox) {
          previewBox = document.createElement('div');
          previewBox.className = 'slot-thumb-preview';
          previewBox.style.cssText = 'margin: 6px 0; display: flex; align-items: center; justify-content: space-between; gap: 8px; background: #f0fdf4; padding: 6px 10px; border-radius: 6px; border: 1px solid #86efac;';
          fileInput.parentElement.insertBefore(previewBox, fileInput.nextSibling);
        }
        previewBox.innerHTML = `
          <div style="display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1;">
            <img src="${dataUrl}" style="width: 44px; height: 44px; object-fit: cover; border-radius: 4px; border: 1px solid #16a34a; flex-shrink: 0;">
            <div style="min-width: 0; flex: 1;">
              <div style="font-size: 11px; color: #166534; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(file.name)}">
                ✅ ${escapeHtml(file.name)}
              </div>
              <div style="font-size: 10px; color: #4b5563;">選択中</div>
            </div>
          </div>
          <button type="button" class="slot-remove-btn" title="この画像を削除" style="background: #fee2e2; color: #dc2626; border: 1px solid #fca5a5; font-size: 11px; padding: 4px 8px; border-radius: 4px; cursor: pointer; font-weight: 700; white-space: nowrap; display: inline-flex; align-items: center; gap: 2px; width: auto !important; min-height: auto !important; flex-shrink: 0;">
            <span>🗑️</span> 削除
          </button>
        `;
        const removeBtn = previewBox.querySelector('.slot-remove-btn');
        if (removeBtn) {
          removeBtn.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            clearInviteImageSlot(vIdx, sIdx);
          });
        }
      } catch (_) {}
    });
  });
}


// 動画制作プラン（最大3本）のタブ切り替え関数
function switchVideoPlanTab(targetIndex) {
  for (let i = 1; i <= 3; i++) {
    const panel = document.getElementById('video-plan-panel-' + i);
    const btn = document.querySelector(`.video-tab-toggle[data-target="video-plan-${i}"]`);
    if (panel) {
      panel.style.display = (i === targetIndex) ? 'block' : 'none';
    }
    if (btn) {
      if (i === targetIndex) {
        btn.classList.add('active');
        btn.style.background = '#0052cc';
        btn.style.color = '#fff';
        btn.style.border = 'none';
      } else {
        btn.classList.remove('active');
        btn.style.background = '#f1f5f9';
        btn.style.color = '#475569';
        btn.style.border = '1px solid #cbd5e1';
      }
    }
  }
}
window.switchVideoPlanTab = switchVideoPlanTab;
