/**
 * ご縁ガール 運営管理コンソール：ご縁ネットワーク・紹介可能施設管理マネージャー
 * (admin/js/goen_network_manager.js)
 */

let currentGoenFilterCategory = 'ALL';
let currentGoenFilterReady = 'ALL';
let currentGoenFilterPref = 'ALL';
let allSpotsCache = [];
// 容量不足でも受信済みの店舗・写真を画面へ反映するためのメモリ正本。
let receivedCloudSpots = [];
const cloudDeletedSpotIds = new Set();

const GOEN_GLOBAL_SEED_SPOTS = [];

function isObsoleteDemoSpot(s) {
  if (!s) return true;
  const id = String(s.spot_id || '');
  
  // 過去の廃止された固定デモIDのみを除外
  if (['SPOT_01', 'SPOT_02', 'SPOT_03', 'SPOT_DEMO_01', 'SPOT_DEMO_02', 'FAC_C001', 'SPOT_KOFUKUJI_OFFICIAL'].includes(id)) return true;
  if (String(s.name || '') === 'Success Shoken') return true;

  // 🛡️ ユーザーが削除した店舗IDのみを厳格に除外（ゾンビ復活を完全防止）
  // ※ 店舗名（name）で判定しない！ID（spot_id）のみで判定することで、同名での新規登録が誤除外される事故を完全防止
  const deletedIds = getDeletedSpotIds();
  if (id && deletedIds.includes(id)) return true;

  return false;
}

// ユーザーが意図的に削除したスポットIDリスト（ゾンビ復活防止）
function getDeletedSpotIds() {
  try {
    const raw = localStorage.getItem('goen_spot_deleted_ids_v1');
    const ids = raw ? JSON.parse(raw) : [];
    // 🛡️ 店舗名ではなく、固有IDのみを厳格に削除対象として扱う（同名店舗の巻き添え非表示を完全排除）
    return [...new Set([...(Array.isArray(ids) ? ids : []), ...cloudDeletedSpotIds])].filter(x => typeof x === 'string' && x.length > 0);
  } catch (_) {
    return [...cloudDeletedSpotIds];
  }
}

function recordDeletedSpotId(spotId) {
  if (!spotId) return;
  cloudDeletedSpotIds.add(spotId);
  try {
    const ids = getDeletedSpotIds();
    localStorage.setItem('goen_spot_deleted_ids_v1', JSON.stringify(ids));
  } catch (_) {}
}

function getLocalSpotRegistrations() {
  try {
    const raw = localStorage.getItem('goen_spot_registrations_v1');
    const isInitialized = localStorage.getItem('goen_spot_initialized_v1');

    // まだ一度も初期化されていない初回起動時のみ、シードデータを初期投入
    if (raw === null && !isInitialized && receivedCloudSpots.length === 0) {
      const initialSpots = JSON.parse(JSON.stringify(GOEN_GLOBAL_SEED_SPOTS));
      localStorage.setItem('goen_spot_initialized_v1', 'true');
      saveLocalSpotRegistrations(initialSpots);
      return initialSpots;
    }

    let spots = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(spots)) {
      spots = [];
    }

    const receivedMap = new Map(spots.filter(Boolean).map(spot => [spot.spot_id, spot]));
    receivedCloudSpots.forEach(spot => {
      if (spot && spot.spot_id) receivedMap.set(spot.spot_id, mergeSpotRecords(receivedMap.get(spot.spot_id), spot));
    });
    spots = Array.from(receivedMap.values());

    // 🛡️ サクセス研究社：初期シードダミー画像（AST_SUCCESS_01, AST_SUCCESS_02）を完全に排除し、images/photosからの写真昇格を保証
    let needsSave = false;
    spots.forEach(s => {
      if (!s) return;
      if ((!Array.isArray(s.assets) || s.assets.length === 0) && Array.isArray(s.images) && s.images.length > 0) {
        s.assets = s.images.map((img, idx) => ({
          asset_id: `AST_${s.spot_id || 'IMG'}_${idx + 1}`,
          original_name: img.fileName || img.original_name || `写真_${idx + 1}.jpg`,
          fileName: img.fileName || img.original_name || `写真_${idx + 1}.jpg`,
          name: img.fileName || img.original_name || `写真_${idx + 1}.jpg`,
          caption: img.slot_label || img.caption || '',
          comment: img.comment || '',
          dataUrl: img.dataUrl || img.url || ''
        }));
        needsSave = true;
      }
      if (Array.isArray(s.assets)) {
        const clean = s.assets.filter(a => {
          if (!a) return false;
          const aid = String(a.asset_id || '');
          const aname = String(a.original_name || a.fileName || a.name || a.caption || '');
          const asrc = String(a.dataUrl || a.url || (typeof a === 'string' ? a : ''));
          if (aid === 'AST_SUCCESS_01' || aid === 'AST_SUCCESS_02') return false;
          if (aname.includes('サクセス研究社_オフィス') || aname.includes('サクセス研究社_コンサルティング') || aname.includes('サクセス研究社_コンサ')) return false;
          if (asrc.includes('サクセス研究社') || asrc.includes('個別ビジネス相談・伴走支援')) return false;
          return true;
        });
        if (clean.length !== s.assets.length) {
          s.assets = clean;
          needsSave = true;
        }

      }
    });
    if (needsSave) {
      try { localStorage.setItem('goen_spot_registrations_v1', JSON.stringify(spots)); } catch (_) {}
    }

    // 削除済みスポットIDを確実に除外（再注入・キャッシュからのゾンビ復活を完全防止）
    const deletedIds = getDeletedSpotIds();
    if (deletedIds.length > 0) {
      spots = spots.filter(s => s && !deletedIds.includes(s.spot_id));
    }

    const filtered = spots.filter(s => !isObsoleteDemoSpot(s));
    return filtered;
  } catch (_) {
    return [];
  }
}

let isSavingToCloud = false;

function saveLocalSpotRegistrations(spots) {
  try {
    localStorage.setItem('goen_spot_initialized_v1', 'true');
    localStorage.setItem('goen_spot_registrations_v1', JSON.stringify(spots));
  } catch (e) {
    try {
      localStorage.removeItem('goen_spot_portal_db_v1');
      localStorage.removeItem('participant_spot_profiles');
      localStorage.setItem('goen_spot_registrations_v1', JSON.stringify(spots));
    } catch (_) {}
  }
  // PC・スマホ間で全自動リアルタイム同期するため、Firestoreへも即座に自動保存
  saveSpotRegistrationsToCloud(spots);
}

/**
 * ☁️ クラウド共有マスター（Firestore shared_network_spots）への個別ドキュメント保存
 * 🛡️ 既存の写真データ（Base64）を絶対に上書き消去させない完全防御付き
 */
async function saveSpotToCloud(spot, options = {}) {
  if (!window.SpotMediaStore) throw new Error('画像保存機能を読み込めません。再読み込みしてください。');
  const saved = await window.SpotMediaStore.save(spot, options);
  Object.assign(spot, saved);
  const index = receivedCloudSpots.findIndex(item => item.spot_id === saved.spot_id);
  if (index >= 0) receivedCloudSpots[index] = saved; else receivedCloudSpots.push(saved);
  try { localStorage.setItem('goen_spot_registrations_v1', JSON.stringify(getLocalSpotRegistrations())); } catch (_) {}
  return saved;
}

window.saveSpotToCloud = saveSpotToCloud;

/**
 * ☁️ クラウド共有マスターへの軽量インデックス保存（masterドキュメントのみ）
 * 🛡️ 個別ドキュメントの巻き添え上書きループは完全撤去。既存の写真素材を100%保護
 */
async function saveSpotRegistrationsToCloud(spots) {
  if (!Array.isArray(spots)) return;
  try {
    const db = (window.GoenFirebase && window.GoenFirebase.db) || 
               (typeof firebase !== 'undefined' && typeof firebase.firestore === 'function' ? firebase.firestore() : null);
    if (!db) return;
    isSavingToCloud = true;

    // Store changed records individually; never pack 1,000 complete stores into master.
    const indexState = await db.collection('shared_network_spots').doc('master').get();
    const blocked = new Set([...(indexState.exists ? indexState.data().deleted_ids || [] : []), ...getDeletedSpotIds()]);
    if (window.SpotMediaStore) await window.SpotMediaStore.syncChanged(spots.filter(spot => spot && !blocked.has(spot.spot_id)));
    await db.runTransaction(async transaction => {
      const masterRef = db.collection('shared_network_spots').doc('master');
      const master = await transaction.get(masterRef);
      const data = master.exists ? master.data() : {};
      const deleted = [...new Set([...(data.deleted_ids || []), ...getDeletedSpotIds()])];
      transaction.set(masterRef, {
        index_mode: 'individual_documents', deleted_ids: deleted,
        updated_at: new Date().toISOString(), updated_by: 'goen_network_manager'
      }, { merge: true });
    });
    console.log('☁️ [CloudSync] Firestore shared_network_spots/master へ保存完了 (' + spots.length + ' 件)');
  } catch (err) {
    console.warn('⚠️ [CloudSync] Firestore保存スキップ/オフライン:', err.message);
  } finally {
    setTimeout(() => { isSavingToCloud = false; }, 800);
  }
}
window.saveSpotRegistrationsToCloud = saveSpotRegistrationsToCloud;

/**
 * 🛡️ スポットデータ合成ヘルパー：写真データ（Base64）を最優先で保護
 * クラウドから軽量化版や空データが届いても、ローカルの高解像度写真を絶対に上書き消去しない
 */
function mergeSpotRecords(prev, curr) {
  if (!prev) return curr;
  if (!curr) return prev;
  const merged = { ...prev, ...curr };
  // Verified cloud media references supersede older Base64 device caches.
  if (curr.media_storage_version === 1 && curr.media_revision) return merged;

  const isValidSrc = (str) => Boolean(str && typeof str === 'string' && (str.startsWith('data:image') || str.startsWith('http') || str.startsWith('/assets/') || str.startsWith('blob:')));

  const getAssetsList = (obj) => {
    if (!obj) return [];
    if (Array.isArray(obj.assets) && obj.assets.length > 0) return obj.assets;
    if (Array.isArray(obj.photos) && obj.photos.length > 0) return obj.photos;
    if (Array.isArray(obj.images) && obj.images.length > 0) return obj.images;
    return [];
  };

  const prevAssets = getAssetsList(prev);
  const currAssets = getAssetsList(curr);

  const prevHasPhoto = prevAssets.some(a => a && isValidSrc(a.dataUrl || a.url || a.data_url || a.src));
  const currHasPhoto = currAssets.some(a => a && isValidSrc(a.dataUrl || a.url || a.data_url || a.src));

  // 🛡️【写真絶対保護】prevに写真がありcurrに写真がない場合、prevの写真を最優先で温存
  if (prevHasPhoto && !currHasPhoto) {
    merged.assets = prev.assets || prevAssets;
    if (prev.video_plans && prev.video_plans.length > 0) merged.video_plans = prev.video_plans;
    if (prev.images && prev.images.length > 0) merged.images = prev.images;
    return merged;
  }

  // currにのみ写真がある場合
  if (currHasPhoto && !prevHasPhoto) {
    merged.assets = curr.assets || currAssets;
    return merged;
  }

  // 両方に写真が存在する場合、または両方空の場合：写真を丁寧に合成
  const baseAssets = prevAssets.length >= currAssets.length ? [...prevAssets] : [...currAssets];
  const compareAssets = prevAssets.length >= currAssets.length ? currAssets : prevAssets;

  merged.assets = baseAssets.map((ast, idx) => {
    if (!ast) return ast;
    const other = compareAssets.find(ca => 
      ca && (
        (ca.asset_id && ast.asset_id && ca.asset_id === ast.asset_id) || 
        (ca.original_name && ast.original_name && ca.original_name === ast.original_name) ||
        (ca.slot !== undefined && ast.slot !== undefined && ca.slot === ast.slot)
      )
    ) || compareAssets[idx];
    
    const astSrc = (ast && (ast.dataUrl || ast.url || ast.src)) || '';
    const otherSrc = (other && (other.dataUrl || other.url || other.src)) || '';
    const bestDataUrl = isValidSrc(astSrc) ? astSrc : (isValidSrc(otherSrc) ? otherSrc : (astSrc || otherSrc || ''));
    return { ...ast, ...(other || {}), dataUrl: bestDataUrl };
  });

  return merged;
}

/**
 * 🔄 クラウド（Firestore）から最新データを直接フェッチして画面に即時反映
 */
async function fetchSpotsFromCloud() {
  try {
    const db = (window.GoenFirebase && window.GoenFirebase.db) || 
               (typeof firebase !== 'undefined' && typeof firebase.firestore === 'function' ? firebase.firestore() : null);
    if (!db) return [];
    console.log('🔄 [CloudSync] Firestore shared_network_spots 全ドキュメント直接取得中...');
    const snapshot = await db.collection('shared_network_spots').get();
    
    // 個別ドキュメント（フル写真データ保持正本）と master ドキュメントの分離
    const individualMap = new Map();
    const masterSpots = [];

    snapshot.forEach(doc => {
      if (doc.id === 'master') {
        const d = doc.data();
        if (Array.isArray(d.deleted_ids)) d.deleted_ids.forEach(recordDeletedSpotId);
        if (Array.isArray(d.spots)) masterSpots.push(...d.spots);
      } else {
        const d = doc.data();
        if (d && d.spot_id) { individualMap.set(d.spot_id, d); window.SpotMediaStore?.track(d); }
      }
    });

    // 🛡️ 個別ドキュメント（写真保持）を最優先。個別が存在する店舗は master の写真なしで希釈させない
    const cloudSpots = [];
    masterSpots.forEach(ms => {
      if (!ms || !ms.spot_id) return;
      if (individualMap.has(ms.spot_id)) {
        cloudSpots.push(individualMap.get(ms.spot_id));
        individualMap.delete(ms.spot_id);
      } else {
        cloudSpots.push(ms);
      }
    });
    // 残りの個別ドキュメント（新着登録など）を追加
    individualMap.forEach(d => cloudSpots.push(d));

    {
      // 重複排除＆写真保護マージ
      const local = getLocalSpotRegistrations();
      const map = new Map();
      local.forEach(s => { if (s && s.spot_id) map.set(s.spot_id, s); });
      cloudSpots.forEach(s => { 
        if (s && s.spot_id && !isObsoleteDemoSpot(s)) {
          const prev = map.get(s.spot_id);
          map.set(s.spot_id, mergeSpotRecords(prev, s));
        }
      });
      const merged = Array.from(map.values()).filter(s => !isObsoleteDemoSpot(s));
      receivedCloudSpots = merged;
      try {
        localStorage.setItem('goen_spot_initialized_v1', 'true');
        localStorage.setItem('goen_spot_registrations_v1', JSON.stringify(merged));
      } catch (err) {
        console.warn('⚠️ [CloudSync] 端末キャッシュへ保存できないため、受信データをメモリから表示します:', err.message);
      }
      if (typeof renderLocalRegisteredSpotsSection === 'function') {
        renderLocalRegisteredSpotsSection();
      }
      if (typeof loadGoenSpotsFromApi === 'function') {
        loadGoenSpotsFromApi();
      }
      if (typeof renderCompanySpotSubtab === 'function') {
        try { renderCompanySpotSubtab(); } catch (_) {}
      }
      if (typeof renderCompanies === 'function') {
        try { renderCompanies(); } catch (_) {}
      }
      const spotKpi = document.getElementById('kpi-spot-registration-count');
      const spotBadge = document.getElementById('badge-spot-registrations');
      const badgeSubtab = document.getElementById('badge-spot-subtab');
      if (spotKpi) spotKpi.textContent = `${merged.length} 件`;
      if (spotBadge) spotBadge.textContent = merged.length.toString();
      if (badgeSubtab) badgeSubtab.textContent = merged.length.toString();
      console.log(`✅ [CloudSync] クラウドから全 ${merged.length} 件を反映完了（写真保護済）`);
      return merged;
    }
  } catch (err) {
    console.warn('⚠️ [CloudSync] クラウド取得エラー:', err.message);
  }
  return [];
}
window.fetchSpotsFromCloud = fetchSpotsFromCloud;

/**
 * 🔄 クラウド共有マスターからのリアルタイム受信リスナー（onSnapshot）
 * スマホで登録されたデータが、PC側で何もしなくても即座に画面へ反映されます
 */
let isListeningToCloud = false;
function initCloudRealtimeSync() {
  if (isListeningToCloud) return;
  const db = (window.GoenFirebase && window.GoenFirebase.db) || 
             (typeof firebase !== 'undefined' && typeof firebase.firestore === 'function' ? firebase.firestore() : null);
  if (!db) {
    if (window.GoenFirebase && typeof window.GoenFirebase.onReady === 'function') {
      window.GoenFirebase.onReady(() => initCloudRealtimeSync());
    } else {
      setTimeout(initCloudRealtimeSync, 500);
    }
    return;
  }
  isListeningToCloud = true;
  console.log('🔄 [CloudSync] Firestore shared_network_spots 全体リアルタイム同期リスナー接続中...');

  // コレクション全体のリアルタイム監視（個別ドキュメント追加・変更・削除を完全検知）
  db.collection('shared_network_spots').onSnapshot((snapshot) => {
    if (!snapshot || snapshot.empty) return;

    // 個別ドキュメント（フル写真データ保持正本）と master ドキュメントの分離
    const individualMap = new Map();
    const masterSpots = [];

    snapshot.forEach(doc => {
      if (doc.id === 'master') {
        const d = doc.data();
        if (Array.isArray(d.deleted_ids)) d.deleted_ids.forEach(recordDeletedSpotId);
        if (Array.isArray(d.spots)) masterSpots.push(...d.spots);
      } else {
        const d = doc.data();
        if (d && d.spot_id) { individualMap.set(d.spot_id, d); window.SpotMediaStore?.track(d); }
      }
    });

    // 🛡️ 個別ドキュメント（写真保持正本）を最優先採用
    const cloudSpots = [];
    masterSpots.forEach(ms => {
      if (!ms || !ms.spot_id) return;
      if (individualMap.has(ms.spot_id)) {
        cloudSpots.push(individualMap.get(ms.spot_id));
        individualMap.delete(ms.spot_id);
      } else {
        cloudSpots.push(ms);
      }
    });
    individualMap.forEach(d => cloudSpots.push(d));

    {
      const local = getLocalSpotRegistrations();
      const map = new Map();
      local.forEach(s => { if (s && s.spot_id) map.set(s.spot_id, s); });
      cloudSpots.forEach(s => { 
        if (s && s.spot_id && !isObsoleteDemoSpot(s)) {
          const prev = map.get(s.spot_id);
          map.set(s.spot_id, mergeSpotRecords(prev, s));
        }
      });
      const merged = Array.from(map.values()).filter(s => !isObsoleteDemoSpot(s));
      receivedCloudSpots = merged;
      const incomingStr = JSON.stringify(merged);
      const localRaw = localStorage.getItem('goen_spot_registrations_v1');

      if (incomingStr !== localRaw) {
        console.log('⚡ [CloudSync] クラウドから新着・更新データを受信！自動反映します (' + merged.length + ' 件)');
        try {
          localStorage.setItem('goen_spot_initialized_v1', 'true');
          localStorage.setItem('goen_spot_registrations_v1', incomingStr);
        } catch (_) {}
        if (typeof renderLocalRegisteredSpotsSection === 'function') {
          renderLocalRegisteredSpotsSection();
        }
        if (typeof loadGoenSpotsFromApi === 'function') {
          loadGoenSpotsFromApi();
        }
        if (typeof renderCompanySpotSubtab === 'function') {
          try { renderCompanySpotSubtab(); } catch (_) {}
        }
        if (typeof renderCompanies === 'function') {
          try { renderCompanies(); } catch (_) {}
        }
        const spotKpi = document.getElementById('kpi-spot-registration-count');
        const spotBadge = document.getElementById('badge-spot-registrations');
        const badgeSubtab = document.getElementById('badge-spot-subtab');
        if (spotKpi) spotKpi.textContent = `${merged.length} 件`;
        if (spotBadge) spotBadge.textContent = merged.length.toString();
        if (badgeSubtab) badgeSubtab.textContent = merged.length.toString();
      }
    }
  }, (err) => {
    console.warn('⚠️ [CloudSync] リアルタイム同期リスナー警告:', err.message);
  });
}
window.initCloudRealtimeSync = initCloudRealtimeSync;

// 他タブ・別画面での紹介先スポット登録を即座に検知して画面更新
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!e.key || e.key === 'goen_spot_registrations_v1') {
      console.log('⚡ [GoenNetwork] 他画面でのスポット登録・更新を検知！即時再描画します');
      if (typeof renderLocalRegisteredSpotsSection === 'function') renderLocalRegisteredSpotsSection();
      if (typeof loadGoenSpotsFromApi === 'function') loadGoenSpotsFromApi();
      const local = typeof getLocalSpotRegistrations === 'function' ? getLocalSpotRegistrations() : [];
      const spotKpi = document.getElementById('kpi-spot-registration-count');
      const spotBadge = document.getElementById('badge-spot-registrations');
      if (spotKpi) spotKpi.textContent = `${local.length} 件`;
      if (spotBadge) spotBadge.textContent = local.length.toString();
    }
  });

  // 1.5秒ごとの軽量変更ポーリング（別タブでの登録を確実に検知）
  let lastSpotLen = -1;
  setInterval(() => {
    const raw = localStorage.getItem('goen_spot_registrations_v1');
    const len = raw ? raw.length : 0;
    if (lastSpotLen !== -1 && lastSpotLen !== len) {
      if (typeof renderLocalRegisteredSpotsSection === 'function') renderLocalRegisteredSpotsSection();
      if (typeof loadGoenSpotsFromApi === 'function') loadGoenSpotsFromApi();
      const local = typeof getLocalSpotRegistrations === 'function' ? getLocalSpotRegistrations() : [];
      const spotKpi = document.getElementById('kpi-spot-registration-count');
      const spotBadge = document.getElementById('badge-spot-registrations');
      if (spotKpi) spotKpi.textContent = `${local.length} 件`;
      if (spotBadge) spotBadge.textContent = local.length.toString();
    }
    lastSpotLen = len;
  }, 1500);
}


/**
 * サーバー正本（data/network_spots.json）との完全一致同期
 */
let hasSyncedSpotsFromServer = false;
async function syncGoenSpotsFromMasterServer(force = false) {
  if (hasSyncedSpotsFromServer && !force) return;
  hasSyncedSpotsFromServer = true;
  try {
    // 既存のローカル・クラウドデータを保護（破壊防止）
    const existing = getLocalSpotRegistrations();
    if (!force && existing.length > 0) {
      console.log('ℹ️ [Sync] 既存データが存在するため、静的マスターファイルでの上書きをスキップします');
      return;
    }

    // 複数の相対/絶対パスで堅牢にフェッチを試行
    const candidatePaths = [
      '../data/network_spots.json',
      '/data/network_spots.json',
      './data/network_spots.json',
      'data/network_spots.json'
    ];
    let serverSpots = null;
    for (const p of candidatePaths) {
      try {
        const res = await fetch(`${p}?v=${Date.now()}`);
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json) && json.length > 0) {
            serverSpots = json;
            break;
          }
        }
      } catch (_) {}
    }

    if (Array.isArray(serverSpots)) {
      // 既存データとマージ（スマホからの登録データを絶対に消さない）
      const map = new Map();
      existing.forEach(s => { if (s && s.spot_id) map.set(s.spot_id, s); });
      serverSpots.forEach(s => {
        if (s && s.spot_id && !isObsoleteDemoSpot(s)) {
          if (!map.has(s.spot_id)) {
            map.set(s.spot_id, s);
          }
        }
      });
      const validServerSpots = Array.from(map.values()).filter(s => !isObsoleteDemoSpot(s));
      
      // ローカルストレージを安全に更新
      try {
        localStorage.setItem('goen_spot_initialized_v1', 'true');
        localStorage.setItem('goen_spot_registrations_v1', JSON.stringify(validServerSpots));
      } catch (_) {}

      if (typeof renderLocalRegisteredSpotsSection === 'function') {
        renderLocalRegisteredSpotsSection();
      }
      if (typeof loadGoenSpotsFromApi === 'function') {
        loadGoenSpotsFromApi();
      }
      const spotKpi = document.getElementById('kpi-spot-registration-count');
      const spotBadge = document.getElementById('badge-spot-registrations');
      if (spotKpi) spotKpi.textContent = `${validServerSpots.length} 件`;
      if (spotBadge) spotBadge.textContent = validServerSpots.length.toString();
      console.log('✅ サーバーマスター同期完了: 近隣店舗台帳をPC正式値に同期しました (全 ' + validServerSpots.length + ' 件)');
    }
  } catch (e) {
    console.warn("ご縁ネットワーク サーバー同期警告:", e);
  }
}
window.syncGoenSpotsFromMasterServer = syncGoenSpotsFromMasterServer;

/**
 * 📲 スマホ端末データをPCと一発完全同期（ゴミ完全消去＆PCマスター注入）
 */
function forceFullSyncWithPcMaster() {
  try {
    // 1. 近隣店舗マスターをPC正本（サクセス研究社）に安全同期
    const current = getLocalSpotRegistrations();
    if (current.length === 0) {
      saveLocalSpotRegistrations(JSON.parse(JSON.stringify(GOEN_GLOBAL_SEED_SPOTS)));
    } else {
      fetchSpotsFromCloud();
    }

    // 2. 売上・提携企業マスター（AdminStore）を那須ミッドシティホテル（PC正式値）に完全リセット
    if (typeof AdminStore !== 'undefined' && typeof DEFAULT_DATA !== 'undefined') {
      AdminStore.save(JSON.parse(JSON.stringify(DEFAULT_DATA)));
    }

    // 3. 古いキャッシュやゴミキーを完全一掃
    const obsoleteKeys = [
      'goen_spot_portal_db_v1',
      'participant_spot_profiles',
      'goen_spots_cache',
      'goen_girl_admin_db_v7',
      'goen_girl_admin_db_v6',
      'goen_girl_admin_db_v5',
      'goen_girl_admin_db_v4',
      'goen_girl_admin_db_v3',
      'goen_girl_admin_db_v2'
    ];
    obsoleteKeys.forEach(k => {
      try { localStorage.removeItem(k); } catch (_) {}
    });

    // 4. 画面再描画
    if (typeof renderLocalRegisteredSpotsSection === 'function') {
      renderLocalRegisteredSpotsSection();
    }
    if (typeof loadGoenSpotsFromApi === 'function') {
      loadGoenSpotsFromApi();
    }
    if (typeof renderDashboard === 'function') {
      renderDashboard();
    }
    if (typeof renderCompaniesTable === 'function') {
      renderCompaniesTable();
    }

    alert('🎉 PCとの完全同期が完了しました！\nクラウド最新データとマージ反映されました。');
  } catch (err) {
    alert('同期処理でエラーが発生しました: ' + err.message);
  }
}
window.forceFullSyncWithPcMaster = forceFullSyncWithPcMaster;

if (typeof window !== 'undefined' && typeof setTimeout !== 'undefined') {
  setTimeout(() => { 
    initCloudRealtimeSync();
    fetchSpotsFromCloud();
  }, 50);
}

function isGoenNetworkDemo() {
  return new URLSearchParams(window.location.search).get('demo') === '1';
}

// 課金・Cloud Run接続前に、運営側の確認フローを画面で検証するためだけの固定データ。
// 本番データ、紹介先が入力した内容、個人情報とは接続しない。
const GOEN_NETWORK_DEMO = {
  invitations: [],
  pending_assets: [],
  paused_spots: [],
  spots: []
};

function renderGoenNetworkTab() {
  const container = document.getElementById('tab-goen-network');
  if (!container) return;

  currentDrillPref = null;
  currentDrillArea = null;
  currentDrillSpotId = null;
  const demo = isGoenNetworkDemo();
  container.innerHTML = `
    <!-- ヘッダーバナー -->
    <div style="background: linear-gradient(135deg, #0747a6, #0052cc); border-radius: 12px; padding: 20px 24px; color: #fff; margin-bottom: 20px; box-shadow: 0 4px 12px rgba(7,71,166,0.25); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px;">
      <div>
        <div style="display: flex; align-items: center; gap: 10px;">
          <span style="font-size: 24px;">🌸</span>
          <h2 style="margin: 0; font-size: 18px; font-weight: 800; letter-spacing: -0.5px;">近隣店舗の新規登録・動画許可（ご縁ネットワーク基盤）</h2>
          <span style="background: rgba(255,255,255,0.2); border: 1px solid rgba(255,255,255,0.3); padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700;">${demo ? 'テストデータ表示（保存なし）' : 'ローカル検証API連動中'}</span>
        </div>
        <p style="margin: 6px 0 0; font-size: 12px; opacity: 0.9;">
          4区分管理（参加店 / 協力施設 / 運営候補 / 店舗推薦） | 公開・非公開情報の物理分離 | ネットワーク共通許可・個別許可判定 | 手動送信記録
        </p>
      </div>

      <div style="display: flex; gap: 8px; flex-wrap: wrap;">
        <button class="btn btn-primary btn-sm" style="background:#10b981; color:#fff; font-weight:800; border:none; box-shadow: 0 2px 6px rgba(16,185,129,0.3);" onclick="forceFullSyncWithPcMaster()" title="スマホの古いキャッシュを完全消去し、PCと同一のデータに完全同期">
          📲 PCと完全同期
        </button>
        <button class="btn btn-secondary btn-sm" style="background:#fff; color:#0747a6; font-weight:700;" onclick="fetchSpotsFromCloud()" title="クラウド(Firestore)からスマホ・別端末の最新登録データを即時取得">
          🔄 クラウド最新取得
        </button>
        <button class="btn btn-secondary btn-sm" style="background:#fff; color:#0747a6; font-weight:700;" onclick="openSystemSettingsModal()">
          ⚙️ 運営者・担当者設定
        </button>
        <button class="btn btn-warning btn-sm" style="background:#ffab00; color:#172b4d; font-weight:700; border:none;" onclick="openNewSpotModal()">
          ＋ 新規施設を登録
        </button>
        <button class="btn btn-danger btn-sm" style="font-weight:700; font-size:12px; background:#de350b; border:none;" onclick="clearAllGoenNetworkData()" title="サーバーDBおよびローカル登録データをすべて0件にリセット">
          🗑️ 全データを0件にリセット
        </button>
      </div>
    </div>

    <!-- ===================================================================
         🤝 近隣店舗の新規登録 ＆ 動画制作の許可をとる（送信キット）
         =================================================================== -->
    <div class="card" style="margin-bottom: 24px; border: 2.5px solid #0052cc; border-radius: 12px; box-shadow: 0 4px 18px rgba(0,82,204,0.12); overflow: hidden; background: #ffffff;">
      <div class="card-header" style="background: linear-gradient(135deg, #f0f7ff, #e6f0ff); padding: 18px 22px; border-bottom: 2px solid #b3d4ff; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
        <div>
          <span style="font-size: 11px; background: #0052cc; color: #fff; font-weight: 800; padding: 2px 8px; border-radius: 4px;">運営公式 ＆ 店舗推薦 共通ツール</span>
          <h3 style="margin: 4px 0 2px; font-size: 18px; font-weight: 800; color: #0747a6; display: flex; align-items: center; gap: 8px;">
            <span>🤝</span> 近隣店舗の新規登録・動画制作の許可をとる
          </h3>
          <p style="margin: 0; font-size: 12.5px; color: #334155;">
            近隣のおすすめ企業・店舗様へ動画掲載のお願いを送り、公式URL（HP・Google・SNS）・作りたい動画内容・画像からPR動画を制作するための許諾獲得キットです。
          </p>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button type="button" class="btn btn-warning" onclick="openNewSpotModal()" style="font-weight: 800; background: #ffab00; color: #172b4d; border: none; padding: 10px 18px; border-radius: 6px; box-shadow: 0 2px 6px rgba(0,0,0,0.12); cursor: pointer; display: flex; align-items: center; gap: 6px;">
            <span>＋</span> <span>近隣店舗を直接新規登録</span>
          </button>
          <a href="../spot/" target="_blank" class="btn btn-primary" style="font-weight: 800; background: #0052cc; text-decoration: none; padding: 10px 16px; border-radius: 6px; display: inline-flex; align-items: center; gap: 6px;">
            <span>↗</span> <span>承諾・登録フォームを開く</span>
          </a>
        </div>
      </div>

      <div style="padding: 20px 22px;">
        <!-- 発行先モード選択（公式案内 / 提携店舗推薦） -->
        <div style="background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 12px 16px; margin-bottom: 20px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;">
          <div style="display: flex; align-items: center; gap: 10px; font-size: 13px;">
            <strong style="color: #1e293b;">📌 案内送信元の設定:</strong>
            <select id="admin-goen-sender-select" onchange="updateAdminGoenTemplates()" style="padding: 6px 12px; font-size: 13px; font-weight: 700; border: 1.5px solid #0052cc; border-radius: 6px; background: #fff; color: #0052cc; cursor: pointer;">
              <option value="official">ご縁ガール 運営事務局（公式案内）</option>
            </select>
          </div>
          <div style="font-size: 12px; color: #64748b;">
            ※選択した送信元名と専用refコードがメール・LINE文面およびURLへ即座に反映されます
          </div>
        </div>

        <!-- 1. 相手店舗への添付URL（動画制作の許可・承諾ページ） -->
        <div style="background: #f0fdf4; border: 2px solid #22c55e; border-radius: 10px; padding: 16px 18px; margin-bottom: 20px;">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px; flex-wrap: wrap; gap: 8px;">
            <div>
              <div style="font-weight: 800; font-size: 15px; color: #e11d48; margin-bottom: 4px; display: flex; align-items: center; gap: 6px;">
                <span>▼</span> <span>動画制作・掲載許可のご登録はこちら（約1分で完了）</span>
              </div>
              <label style="font-weight: 800; font-size: 13px; color: #15803d; display: flex; align-items: center; gap: 6px;">
                <span>🔗</span>
                <span>相手店舗への添付URL（動画制作の許可・承諾ページ）</span>
              </label>
            </div>
            <span style="font-size: 12px; color: #15803d; font-weight: 700;">※相手店舗がアクセスする実際の公式承諾ページ</span>
          </div>
          <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center;">
            <a href="https://goengirl.com/spot/" target="_blank" rel="noopener noreferrer" id="admin-network-invite-url-link" style="flex: 1; min-width: 260px; font-size: 14px; font-weight: 700; color: #0284c7; background: #fff; height: 42px; border: 1.5px solid #86efac; padding: 0 14px; border-radius: 6px; display: flex; align-items: center; text-decoration: underline; word-break: break-all;" title="クリックしてページを開く">
              https://goengirl.com/spot/ <span style="font-size: 11.5px; margin-left: 8px; color: #64748b; text-decoration: none;">↗ クリックして開く</span>
            </a>
            <input type="hidden" id="admin-network-invite-url" value="https://goengirl.com/spot/">
            <button type="button" class="btn btn-primary" onclick="copyAdminNetworkInvitationUrl()" style="white-space: nowrap; font-weight: 800; font-size: 13.5px; background: #16a34a; border: none; padding: 0 18px; height: 42px; border-radius: 6px; cursor: pointer; box-shadow: 0 2px 6px rgba(22,163,74,0.3);">📋 URLをコピー</button>
            <a href="https://goengirl.com/spot/" id="admin-network-invite-url-btn" target="_blank" rel="noopener noreferrer" style="white-space: nowrap; font-weight: 800; font-size: 13.5px; background: #0284c7; color: #fff; border: none; padding: 0 18px; height: 42px; border-radius: 6px; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; box-shadow: 0 2px 6px rgba(2,132,199,0.3);">↗ ページを見る</a>
          </div>
          <small style="color: #166534; font-size: 12px; margin-top: 8px; display: block;">
            ※相手店舗様はこのページを開き、公式HP・Googleマップ・SNSのURL、作りたい動画内容、画像を入力するだけで承諾・素材登録が完了します。
          </small>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px;">
          <!-- 2. メール送信用 例文テンプレート -->
          <div style="background: #fff; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 16px; display: flex; flex-direction: column; justify-content: space-between;">
            <div>
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; flex-wrap: wrap; gap: 6px;">
                <label style="font-weight: 800; font-size: 14px; color: #1e293b; display: flex; align-items: center; gap: 6px;">
                  <span>✉️</span> <span>メール送信用の例題（そのまま使える例文）</span>
                </label>
                <button type="button" class="btn btn-primary btn-sm" onclick="copyAdminNetworkInvitationEmail()" style="font-size: 12px; font-weight: 800; background: #0052cc; border: none; padding: 6px 14px; border-radius: 6px; cursor: pointer;">
                  📋 メール本文を丸ごとコピー
                </button>
              </div>
              <div style="margin-bottom: 8px;">
                <small style="color: #64748b; font-weight: 700; font-size: 11.5px;">件名:</small>
                <input id="admin-network-invite-email-subject" class="form-input" readonly style="font-size: 12.5px; font-weight: 600; background: #f8fafc; margin-top: 4px; height: 36px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 10px; width: 100%; box-sizing: border-box;">
              </div>
              <div>
                <small style="color: #64748b; font-weight: 700; font-size: 11.5px;">本文（添付URL付き）:</small>
                <textarea id="admin-network-invite-email-body" class="form-textarea" rows="18" readonly style="font-size: 12px; line-height: 1.6; background: #f8fafc; margin-top: 4px; font-family: monospace; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; width: 100%; box-sizing: border-box; resize: vertical;"></textarea>
              </div>
            </div>
          </div>

          <!-- 3. LINE・チャット用 メッセージ例題 -->
          <div style="background: #fff; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 16px; display: flex; flex-direction: column; justify-content: space-between;">
            <div>
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; flex-wrap: wrap; gap: 6px;">
                <strong style="color: #059669; font-size: 14px; display: flex; align-items: center; gap: 6px;">
                  <span>💬</span> <span>LINE・チャット用 メッセージ例題</span>
                </strong>
                <button type="button" class="btn btn-secondary btn-sm" onclick="copyAdminNetworkInvitationLine()" style="font-size: 12px; padding: 6px 14px; background: #059669; color: #fff; border: none; border-radius: 6px; font-weight: 700; cursor: pointer;">
                  📋 LINE文面をコピー
                </button>
              </div>
              <div>
                <small style="color: #64748b; font-weight: 700; font-size: 11.5px;">メッセージ文面（URL付き）:</small>
                <textarea id="admin-network-invite-line-body" class="form-textarea" rows="20" readonly style="font-size: 12px; line-height: 1.6; background: #f8fafc; font-family: monospace; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; width: 100%; box-sizing: border-box; resize: vertical;"></textarea>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 🌸 「感謝のご縁をつなぐ」地域SNSネットワーク コンセプトカード -->
    <div class="card" style="background: linear-gradient(135deg, #fff9fa 0%, #fff5f6 100%); border: 2px solid #e89ba9; border-radius: 12px; padding: 18px 22px; margin-bottom: 22px; box-shadow: 0 4px 16px rgba(176, 27, 76, 0.08);">
      <div style="display: flex; align-items: flex-start; gap: 12px; margin-bottom: 10px;">
        <span style="font-size: 26px; line-height: 1;">🌸</span>
        <div>
          <span style="font-size: 11px; font-weight: 800; color: #b01b4c; letter-spacing: 0.05em; background: rgba(176,27,76,0.1); padding: 2px 10px; border-radius: 999px;">ご縁ガール プロジェクトコンセプト</span>
          <h3 style="margin: 4px 0 0; font-size: 16px; font-weight: 800; color: #90113c; line-height: 1.45;">
            自店だけを宣伝するSNSから、地域みんなで紹介し合うSNSへ。<br>
            「感謝のご縁をつなぐ」地域SNSネットワーク
          </h3>
        </div>
      </div>
      <div style="font-size: 13px; color: #333; line-height: 1.8; border-top: 1px dashed #f0b2bc; padding-top: 12px;">
        <p style="margin: 0 0 8px; font-weight: 700; color: #172b4d;">
          ご縁ガールは、参加企業・店舗をつなぐ地域SNSネットワークです。
        </p>
        <p style="margin: 0 0 10px;">
          ご縁ガールプロジェクトの基本コンセプトは、<strong>「感謝のご縁をつなぐ」</strong>こと。<br>
          各企業・店舗が自社だけを宣伝するのではなく、参加企業・店舗同士がお互いを紹介し合うことで、地域全体に新しい出会いとつながりを生み出します。
        </p>
        <div style="background: #ffffff; border-left: 4px solid #b01b4c; padding: 10px 14px; border-radius: 4px; color: #731131; font-weight: 700; box-shadow: 0 1px 3px rgba(0,0,0,0.04);">
          「紹介されたお店から、また次のお店へ。」<br>
          <span style="font-weight: 500; font-size: 12.5px; color: #555;">ご縁がつながるほど、地域内で情報が循環し、新しいお客様との出会いが広がっていきます。</span>
        </div>
      </div>
    </div>

    <!-- 📩 紹介先企業・店舗の案内登録一覧（最優先表示） -->
    <div class="card" style="margin-bottom: 24px; border: 2px solid #0052cc; box-shadow: 0 4px 16px rgba(0,82,204,0.12); border-radius: 10px; overflow: hidden;">
      <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; background: #f0f7ff; margin: 0; padding: 16px 20px; border-bottom: 1px solid #cce0ff; flex-wrap: wrap; gap: 10px;">
        <div>
          <h3 class="card-title" style="color: #0747a6; display: flex; align-items: center; gap: 8px; margin: 0; font-size: 17px; font-weight: 800;">
            <span style="font-size: 20px;">🗾</span> 全国ご縁ネットワーク：紹介先企業・店舗 階層検索＆登録管理
          </h3>
          <p class="card-subtitle" style="color: #42526e; margin-top: 4px; font-size: 12px;">
            【全国対応】都道府県 ＞ 自治体（市区町村） ＞ 店舗名をクリックすると、提供された各種公式URL（HP・マップ・SNS）およびAI自動素材抽出ステータスを確認できます。
          </p>
        </div>
        <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
          <a href="../spot/" target="_blank" class="btn btn-primary btn-sm" style="text-decoration:none; font-weight:700; background: #0052cc; border-color: #0052cc;">
            ＋ 紹介先ご案内・登録フォームを開く ↗
          </a>
          <button class="btn btn-secondary btn-sm" onclick="fetchSpotsFromCloud()" title="クラウドから最新データを直接取得">🔄 クラウド最新取得</button>
          <button class="btn btn-secondary btn-sm" style="color: #de350b; font-size: 11px;" onclick="clearAllGoenNetworkData()" title="全紹介先登録データをクリア">🗑️ 全データ初期化 (0件)</button>
        </div>
      </div>
      <div style="padding: 16px 20px;">
        <div id="local-spot-registrations-container"></div>
      </div>
    </div>

    <!-- 運営が例外だけを確認するキュー。紹介元・紹介先に素材収集をさせない。 -->
    <div class="card" id="network-operations-panel" style="margin-bottom: 16px; padding: 16px 18px;">
      <div class="card-header" style="display:flex; justify-content:space-between; align-items:center;">
        <div>
          <h3 class="card-title">🛡️ 運営確認キュー</h3>
          <p class="card-subtitle">招待URLの進捗、紹介先が登録した素材の確認、掲載停止を一か所で管理します。</p>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="loadNetworkOperations()">更新</button>
      </div>

      ${demo ? '<div style="margin-top:12px; width:100%; background:rgba(255,255,255,0.16); padding:8px 10px; border-radius:6px; font-size:12px;">これは画面確認専用の固定テストデータです。紹介先の実データ・画像・個人情報は表示していません。</div>' : ''}
      <div id="network-operations-content" style="font-size:13px; color:#6b778c; padding:8px 0;">運営キューを読み込み中...</div>
    </div>

    <!-- 互換用の台帳DOM。画面表示は上の自治体別階層検索に一本化する。 -->
    <div id="goen-legacy-flat-list" hidden>
    <!-- 検索フィルターバー -->
    <div class="card" style="margin-bottom: 16px; padding: 14px 18px;">
      <div style="display: flex; gap: 12px; flex-wrap: wrap; align-items: center;">
        <div style="flex: 1; min-width: 200px;">
          <input type="text" id="goen-search-query" class="form-input" placeholder="🔍 施設名・所在地・体験内容で検索..." onkeyup="filterGoenSpots()">
        </div>
        <div>
          <select id="goen-filter-type" class="form-select" onchange="filterGoenSpots()">
            <option value="ALL">🏢 全ての区分 (4区分)</option>
            <option value="PARTNER_STORE">提携パートナー参加店</option>
            <option value="COOPERATIVE_SPOT">紹介協力施設 (承諾済)</option>
            <option value="ADMIN_CANDIDATE">運営登録候補</option>
            <option value="STORE_NOMINATED">参加店舗からの推薦候補</option>
          </select>
        </div>
        <div>
          <select id="goen-filter-ready" class="form-select" onchange="filterGoenSpots()">
            <option value="ALL">🎬 制作可否: 全て</option>
            <option value="READY">制作可能のみ (許可・素材済)</option>
            <option value="UNREADY">制作不可 (未許可・素材待ち)</option>
          </select>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="fetchSpotsFromCloud()">🔄 クラウド最新取得</button>
      </div>
    </div>

    <!-- 施設一覧テーブル -->
    <div class="card">
      <div class="card-header" style="display: flex; justify-content: space-between; align-items: center;">
        <div>
          <h3 class="card-title">📍 地域施設マスター台帳（公開/非公開 分離管理）</h3>
          <p class="card-subtitle">紹介先が入力した公式URL・各種SNSリンクからAIが安全に素材を自動抽出し、許諾証跡とともに一元管理。</p>
        </div>
        <span class="badge badge-info" id="spots-count-badge">取得中...</span>
      </div>

      <div class="table-container">
        <table class="data-table" id="goen-spots-table">
          <thead>
            <tr>
              <th>施設ID / 名称</th>
              <th>区分</th>
              <th>所在地 / エリア</th>
              <th>体験・見どころ</th>
              <th>制作適格性 (サーバー判定)</th>
              <th>連絡・手動送信タスク</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody id="goen-spots-tbody">
            <tr><td colspan="7" style="text-align:center; padding: 24px;">データを読み込み中...</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    </div>

    <!-- モーダル用プレースホルダー -->
    <div id="goen-modal-area"></div>
  `;

  initAdminGoenSenderSelect();
  updateAdminGoenTemplates();
  renderLocalRegisteredSpotsSection();
  loadGoenSpotsFromApi();
  loadNetworkOperations();
  fetchSpotsFromCloud(); // タブ表示時にクラウド最新データを即座に取得して反映
}

async function loadNetworkOperations() {
  const content = document.getElementById('network-operations-content');
  if (!content) return;
  if (isGoenNetworkDemo()) {
    renderNetworkOperations(GOEN_NETWORK_DEMO);
    return;
  }

  const localSpots = getLocalSpotRegistrations();
  let opsData = {
    pending_assets: [],
    invitations: [],
    paused_spots: [],
    video_jobs: [],
    published_jobs: [],
    production_requests: []
  };

  if (window.goenApi?.getNetworkOperations) {
    try {
      const res = await window.goenApi.getNetworkOperations();
      if (res.ok && res.data) {
        opsData = res.data;
      }
    } catch (_) {}
  }

  // ローカル登録されたアセット（写真）をキューにマージ
  localSpots.forEach(s => {
    if (s.assets && s.assets.length > 0) {
      s.assets.forEach(a => {
        if (!opsData.pending_assets.some(pa => pa.asset_id === a.asset_id)) {
          opsData.pending_assets.push({
            asset_id: a.asset_id,
            spot_id: s.spot_id,
            spot_name: s.name,
            original_name: a.original_name,
            dataUrl: a.dataUrl,
            caption: a.caption,
            asset_type: 'PHOTO',
            inspected_status: a.inspected_status || 'PENDING',
            created_at: a.created_at || s.registered_at
          });
        }
      });
    }
  });

  renderNetworkOperations(opsData);
}

function renderNetworkOperations(data) {
  const content = document.getElementById('network-operations-content');
  if (!content) return;
  const pending = data.pending_assets || [];
  const invites = data.invitations || [];
  const paused = data.paused_spots || [];
  const videoJobs = data.video_jobs || [];
  const publishedJobs = data.published_jobs || [];
  const productionRequests = data.production_requests || [];
  content.innerHTML = `
    <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:10px; margin-bottom:14px;">
      <div style="background:#fff0b3; padding:12px; border-radius:8px;"><strong>${pending.length}件</strong><br><small>素材の確認待ち</small></div>
      <div style="background:#deebff; padding:12px; border-radius:8px;"><strong>${invites.filter(i => i.status === 'PENDING').length}件</strong><br><small>登録待ちの招待URL</small></div>
      <div style="background:#ffebe6; padding:12px; border-radius:8px;"><strong>${paused.length}件</strong><br><small>掲載停止中</small></div>
      <div style="background:#e3fcef; padding:12px; border-radius:8px;"><strong>${videoJobs.length}件</strong><br><small>動画制作待ち</small></div>
      <div style="background:#e6f6fb; padding:12px; border-radius:8px;"><strong>${productionRequests.length}件</strong><br><small>企業・店舗からの制作依頼</small></div>
      <div style="background:#f4f5f7; padding:12px; border-radius:8px;"><strong>${publishedJobs.length}件</strong><br><small>SNS公開済み（停止対象外）</small></div>
    </div>
    ${pending.length ? `<div style="border-top:1px solid #dfe1e6; padding-top:10px;"><strong>素材確認待ち</strong>${pending.map(asset => `
      <div style="display:flex; justify-content:space-between; gap:8px; align-items:center; padding:8px 0; border-bottom:1px solid #f0f1f3;">
        <span style="display:flex; gap:10px; align-items:center;">
          ${asset.dataUrl ? `<img src="${asset.dataUrl}" style="width:50px; height:38px; object-fit:cover; border-radius:4px; cursor:pointer;" onclick="window.open('${asset.dataUrl}')" title="クリックして拡大">` : ''}
          <span>${escapeHtml(asset.spot_name)} — ${escapeHtml(asset.original_name)}<br><small>画像の内容：${escapeHtml(asset.caption || '未入力')}</small></span>
        </span>
        <button class="btn btn-primary btn-sm" onclick="approveNetworkAsset('${asset.asset_id}')">承認して掲載可能にする</button>
      </div>`).join('')}</div>` : '<span>現在、確認待ちの素材はありません。</span>'}
    ${videoJobs.length ? `<div style="border-top:1px solid #dfe1e6; padding-top:10px; margin-top:14px;"><strong>自動動画制作・紹介先確認キュー</strong>${videoJobs.map(job => {
      const canSendToSpot = ['READY_FOR_SCRIPT', 'SCRIPT_READY', 'RENDERING', 'REVISION_REQUESTED'].includes(job.status);
      const canMarkPublished = job.status === 'APPROVED_FOR_PUBLICATION';
      const reviewInfo = job.status === 'AWAITING_SPOT_REVIEW' ? '紹介先の確認待ち' : job.status === 'APPROVED_FOR_PUBLICATION' ? '紹介先が公開可を登録済み' : job.status === 'REVISION_REQUESTED' ? `紹介先から修正依頼：${escapeHtml(job.review_notes || '')}` : '';
      return `
      <div style="padding:8px 0; border-bottom:1px solid #f0f1f3;">
        <strong>${escapeHtml(job.spot_name)}</strong> <span class="badge badge-success">${escapeHtml(job.status)}</span><br>
        <small>紹介元：${escapeHtml(job.source_store_id || '運営')} ／ ${escapeHtml(job.trigger_reason || '')}</small>
        ${reviewInfo ? `<br><small style="color:#42526e;">${reviewInfo}</small>` : ''}
        ${canSendToSpot ? `<div style="display:flex; gap:6px; margin-top:8px;"><input class="form-control" id="video-preview-${job.job_id}" type="url" placeholder="完成動画の https:// URL" style="max-width:360px;"><button class="btn btn-primary btn-sm" onclick="sendVideoPreviewToSpot('${job.job_id}')">紹介先へ確認を送る</button></div>` : ''}
        ${canMarkPublished ? `<div style="display:flex; gap:6px; margin-top:8px;"><input class="form-control" id="sns-post-${job.job_id}" type="url" placeholder="紹介元SNSの公開済み https:// URL" style="max-width:360px;"><button class="btn btn-primary btn-sm" onclick="markVideoPublished('${job.job_id}')">SNS公開済みにする</button></div>` : ''}
      </div>`;
    }).join('')}</div>` : ''}
    ${productionRequests.length ? `<div style="border-top:1px solid #dfe1e6; padding-top:10px; margin-top:14px;"><strong>企業・店舗からの動画制作依頼</strong>${productionRequests.map(request => `
      <div style="padding:8px 0; border-bottom:1px solid #f0f1f3;">
        <strong>${escapeHtml(request.theme_title)}</strong> <span class="badge badge-success">${escapeHtml(request.status)}</span><br>
        <small>紹介元: ${escapeHtml(request.store_id)} ／ ${request.request_type === 'SELF' ? '自店動画' : '紹介先動画'} ／ 写真 ${request.asset_count}枚</small><br>
        <small>${escapeHtml(request.description)}</small>
      </div>`).join('')}</div>` : ''}
  `;
}

async function markVideoPublished(jobId) {
  const field = document.getElementById(`sns-post-${jobId}`);
  const snsPostUrl = field ? field.value.trim() : '';
  if (!/^https:\/\/.+/i.test(snsPostUrl)) return alert('紹介元SNSの公開済み https:// URL を入力してください。');
  if (!confirm('紹介先が公開可を登録したことを確認し、SNS公開済みとして記録します。公開済み動画は紹介先の掲載停止の対象外です。よろしいですか？')) return;
  const res = await window.goenApi.markVideoPublished(jobId, snsPostUrl);
  if (!res.ok) return alert('公開済みとして記録できませんでした: ' + res.error);
  alert(res.data.message);
  loadNetworkOperations();
}

async function sendVideoPreviewToSpot(jobId) {
  const field = document.getElementById(`video-preview-${jobId}`);
  const previewUrl = field ? field.value.trim() : '';
  if (!/^https:\/\/.+/i.test(previewUrl)) return alert('完成動画の https:// URL を入力してください。');
  if (!confirm('この完成動画を紹介先の確認ページへ送り、公開可・修正依頼・掲載停止の回答を受け付けます。よろしいですか？')) return;
  const res = await window.goenApi.submitVideoPreview(jobId, previewUrl);
  if (!res.ok) return alert('確認依頼を送れませんでした: ' + res.error);
  alert('紹介先へ完成動画の確認を送りました。紹介先が「公開可」を選ぶまでSNS公開はできません。');
  loadNetworkOperations();
}

async function approveNetworkAsset(assetId) {
  if (isGoenNetworkDemo()) {
    const asset = GOEN_NETWORK_DEMO.pending_assets.find(item => item.asset_id === assetId);
    if (!asset) return;
    GOEN_NETWORK_DEMO.pending_assets = GOEN_NETWORK_DEMO.pending_assets.filter(item => item.asset_id !== assetId);
    const spot = GOEN_NETWORK_DEMO.spots.find(item => item.spot_id === asset.spot_id);
    if (spot) { spot.category_type = 'COOPERATIVE_SPOT'; spot.network_status = 'ACTIVE'; spot.is_video_ready = true; }
    renderNetworkOperations(GOEN_NETWORK_DEMO);
    renderSpotsTable(GOEN_NETWORK_DEMO.spots);
    alert('テスト承認を画面上で反映しました。実データは保存されません。');
    return;
  }
  if (!confirm('この素材を紹介動画に使用できる公式素材として承認しますか？')) return;
  const res = await window.goenApi.approveSpotAsset(assetId);
  if (!res.ok) return alert('承認できませんでした: ' + res.error);
  alert('素材を承認しました。許諾済みの施設は紹介先リストへ自動掲載されます。');
  loadNetworkOperations();
  loadGoenSpotsFromApi();
}

async function loadGoenSpotsFromApi() {
  const tbody = document.getElementById('goen-spots-tbody');
  if (!tbody) return;

  let spots = [];
  const localSpots = getLocalSpotRegistrations();

  if (window.goenApi?.getPublicSpots && !isGoenNetworkDemo()) {
    try {
      const res = await window.goenApi.getPublicSpots();
      if (res.ok && res.data?.spots) {
        spots = res.data.spots;
      }
    } catch (_) {}
  } else if (isGoenNetworkDemo()) {
    spots = [...GOEN_NETWORK_DEMO.spots];
  }

  // ローカル登録スポットをマージ（公式URL・SNS・担当者情報も完全保持）
  localSpots.forEach(ls => {
    if (!ls || isObsoleteDemoSpot(ls)) return;
    if (!spots.some(s => s.spot_id === ls.spot_id || s.name === ls.name)) {
      spots.unshift({
        ...ls,
        spot_id: ls.spot_id,
        name: ls.name,
        name_kana: ls.name_kana || '',
        category_type: ls.category_type || 'STORE_NOMINATED',
        address: ls.address,
        experience: ls.experience,
        network_status: ls.network_status || 'ACTIVE',
        is_video_ready: (ls.assets && ls.assets.length > 0) || Boolean(ls.official_url || ls.google_maps_url || ls.sns_other_url),
        assets: ls.assets || []
      });
    }
  });

  spots = spots.filter(s => !isObsoleteDemoSpot(s));
  allSpotsCache = spots;
  window.allSpotsCache = spots;
  renderSpotsTable(allSpotsCache);
}

function renderSpotsTable(spots) {
  const tbody = document.getElementById('goen-spots-tbody');
  const badge = document.getElementById('spots-count-badge');
  if (!tbody) return;
  if (document.getElementById('goen-legacy-flat-list')?.hidden) {
    tbody.innerHTML = '';
    return;
  }

  if (badge) badge.textContent = `全 ${spots.length} 施設`;

  if (spots.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 24px;">該当する施設が見つかりません</td></tr>';
    return;
  }

  tbody.innerHTML = spots.map(s => {
    let typeBadge = '';
    if (s.category_type === 'PARTNER_STORE') typeBadge = '<span class="badge badge-primary">参加店舗</span>';
    else if (s.category_type === 'COOPERATIVE_SPOT') typeBadge = '<span class="badge badge-success">紹介協力施設</span>';
    else if (s.category_type === 'STORE_NOMINATED') typeBadge = '<span class="badge badge-warning">店舗推薦候補</span>';
    else typeBadge = '<span class="badge badge-secondary">運営登録候補</span>';

    const readyBadge = s.is_video_ready
      ? '<span class="badge badge-success">✔ 制作可能 (許諾・素材済)</span>'
      : '<span class="badge badge-danger">✕ 制作不可 (未許可/素材待ち)</span>';

    return `
      <tr>
        <td>
          <strong>${escapeHtml(s.name)}</strong><br>
          <small style="color:#6b778c;"><code>${s.spot_id}</code> (${escapeHtml(s.name_kana)})</small>
        </td>
        <td>${typeBadge}</td>
        <td>
          ${escapeHtml(s.address)}<br>
          <small style="color:#6b778c;">地域: ${s.region_id}</small>
        </td>
        <td style="max-width:240px; font-size:12px;">
          ${escapeHtml(s.experience)}
        </td>
        <td>${readyBadge}</td>
        <td>
          <button class="btn btn-secondary btn-sm" style="font-size:11px;" onclick="openContactTaskModal('${s.spot_id}')">
            ✉️ 連絡URL発行・記録
          </button>
        </td>
        <td>
          <div style="display:flex; gap:4px;">
            <button class="btn btn-secondary btn-sm" style="font-size:11px;" onclick="openSpotDetailModal('${s.spot_id}')">
              詳細・非公開情報
            </button>
            <button type="button" class="btn btn-secondary btn-sm" data-referral-location="${escapeHtml(s.spot_id)}" data-referral-address="${escapeHtml(s.address)}">マップ掲載設定</button>
            <button type="button" class="btn btn-secondary btn-sm" data-referral-qr-mail="${escapeHtml(s.spot_id)}" data-referral-email="${escapeHtml(String(s.contact_email || s.private_info?.contact_email || '').trim())}">店頭QRをメール送信</button>
            <button class="btn btn-secondary btn-sm" style="font-size:11px; color:var(--danger);" onclick="handleSuspendSpot('${s.spot_id}')">
              掲載停止
            </button>
            <button class="btn btn-danger btn-sm" style="font-size:11px; font-weight:700; margin-left:4px;" onclick="handleDeleteSpot('${s.spot_id}', '${escapeHtml(s.name)}')">
              🗑️ 削除
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function filterGoenSpots() {
  const q = (document.getElementById('goen-search-query')?.value || '').toLowerCase();
  const type = document.getElementById('goen-filter-type')?.value || 'ALL';
  const ready = document.getElementById('goen-filter-ready')?.value || 'ALL';

  const filtered = allSpotsCache.filter(s => {
    if (type !== 'ALL' && s.category_type !== type) return false;
    if (ready === 'READY' && !s.is_video_ready) return false;
    if (ready === 'UNREADY' && s.is_video_ready) return false;
    if (q) {
      const matchName = (s.name || '').toLowerCase().includes(q);
      const matchAddr = (s.address || '').toLowerCase().includes(q);
      const matchExp = (s.experience || '').toLowerCase().includes(q);
      if (!matchName && !matchAddr && !matchExp) return false;
    }
    return true;
  });

  renderSpotsTable(filtered);
}

// 施設詳細＆非公開情報モーダル
// 施設詳細＆非公開情報モーダル本体のHTML生成
function renderModalSpotBody(s, p, permissions, spotId) {
  if (!s) {
    return `<p style="color:red; padding:20px; text-align:center;">施設情報が見つかりませんでした (ID/店名: ${escapeHtml(spotId || '')})</p>`;
  }

  return `
    <!-- 🌐 公式URL・各種SNSリンク連携（AI自動抽出モデル） -->
    <div style="background: #f0f7ff; border: 1px solid #b3d4ff; border-radius: 8px; padding: 14px; margin-bottom: 16px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; flex-wrap: wrap; gap: 4px;">
        <strong style="color: #0747a6; font-size: 13.5px; display: flex; align-items: center; gap: 6px;">
          <span>🌐</span> 登録された公式URL・SNS（AI自動抽出モデル）
        </strong>
        <span style="font-size: 11px; background: #e3fcef; color: #006644; padding: 2px 8px; border-radius: 999px; font-weight: 700;">動画素材ソース</span>
      </div>
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px; font-size: 12px;">
        <div style="background: #fff; padding: 6px 10px; border-radius: 6px; border: 1px solid #dfe1e6;">
          <strong>🌐 公式HP:</strong><br>
          ${s.official_url ? `<a href="${escapeHtml(s.official_url)}" target="_blank" style="color: #0052cc; word-break: break-all;">${escapeHtml(s.official_url)} ↗</a>` : '<span style="color:#8993a4;">未登録</span>'}
        </div>
        <div style="background: #fff; padding: 6px 10px; border-radius: 6px; border: 1px solid #dfe1e6;">
          <strong>🗺️ Googleマップ:</strong><br>
          ${s.google_maps_url ? `<a href="${escapeHtml(s.google_maps_url)}" target="_blank" style="color: #0052cc; word-break: break-all;">${escapeHtml(s.google_maps_url)} ↗</a>` : '<span style="color:#8993a4;">未登録</span>'}
        </div>
        <div style="background: #fff; padding: 6px 10px; border-radius: 6px; border: 1px solid #dfe1e6;">
          <strong>📷 Instagram:</strong><br>
          ${s.instagram_url ? `<a href="${escapeHtml(s.instagram_url)}" target="_blank" style="color: #0052cc; word-break: break-all;">${escapeHtml(s.instagram_url)} ↗</a>` : '<span style="color:#8993a4;">未登録</span>'}
        </div>
        <div style="background: #fff; padding: 6px 10px; border-radius: 6px; border: 1px solid #dfe1e6;">
          <strong>🐦 X (Twitter):</strong><br>
          ${s.x_url ? `<a href="${escapeHtml(s.x_url)}" target="_blank" style="color: #0052cc; word-break: break-all;">${escapeHtml(s.x_url)} ↗</a>` : '<span style="color:#8993a4;">未登録</span>'}
        </div>
        <div style="background: #fff; padding: 6px 10px; border-radius: 6px; border: 1px solid #dfe1e6;">
          <strong>🎵 TikTok:</strong><br>
          ${s.tiktok_url ? `<a href="${escapeHtml(s.tiktok_url)}" target="_blank" style="color: #0052cc; word-break: break-all;">${escapeHtml(s.tiktok_url)} ↗</a>` : '<span style="color:#8993a4;">未登録</span>'}
        </div>
        <div style="background: #fff; padding: 6px 10px; border-radius: 6px; border: 1px solid #dfe1e6;">
          <strong>📺 YouTube:</strong><br>
          ${s.youtube_url ? `<a href="${escapeHtml(s.youtube_url)}" target="_blank" style="color: #0052cc; word-break: break-all;">${escapeHtml(s.youtube_url)} ↗</a>` : '<span style="color:#8993a4;">未登録</span>'}
        </div>
      </div>
    </div>

    <!-- ✨ こんな紹介動画にしたい（紹介の切り口・PRご希望） -->
    ${(s.video_wish || s.main_feature || s.hook_type || s.feature_points || (s.target_audience && s.target_audience.length > 0)) ? `
      <div style="background: #fffdf5; border: 1.5px solid #d97706; border-radius: 8px; padding: 14px; margin-bottom: 16px;">
        <h4 style="margin: 0 0 10px; color: #92400e; font-size: 14px; display: flex; align-items: center; justify-content: space-between;">
          <span style="display: flex; align-items: center; gap: 6px;">
            <span>✨</span> 動画制作のご希望・PRの切り口・名物こだわり
          </span>
          <span style="font-size: 11px; background: #d97706; color: #fff; padding: 2px 8px; border-radius: 999px; font-weight: 700;">店舗ご指定内容</span>
        </h4>
        <!-- 動画制作プラン（最大3本）の表示 -->
        ${(s.video_plans && s.video_plans.length > 0) ? `
          <div style="margin-bottom: 12px;">
            <strong style="color: #0747a6; font-size: 13px; display: block; margin-bottom: 6px;">🎬 制作予定の紹介動画（全 ${s.video_plans.length} 本・上限3本）:</strong>
            <div style="display: flex; flex-direction: column; gap: 8px;">
              ${s.video_plans.map((vp, vIdx) => `
                <div style="background: #fff; border: 1.5px solid #bfdbfe; border-radius: 6px; padding: 10px 12px;">
                  <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                    <span style="font-size: 11.5px; background: #0052cc; color: #fff; font-weight: 800; padding: 2px 8px; border-radius: 4px;">🎬 動画${vp.video_index || (vIdx+1)}</span>
                    <strong style="color: #1e40af; font-size: 13px;">${escapeHtml(vp.theme || 'テーマ未設定')}</strong>
                  </div>
                  ${vp.wish ? `<p style="margin: 4px 0 0; font-size: 12.5px; color: #374151; line-height: 1.5; white-space: pre-wrap;"><strong>ご要望:</strong> ${escapeHtml(vp.wish)}</p>` : '<span style="font-size: 11.5px; color: #64748b;">（自由要望なし・公式情報より自動構成）</span>'}
                </div>
              `).join('')}
            </div>
          </div>
        ` : (s.video_wish ? `
          <div style="background: #fff; border: 1px solid #fde68a; border-radius: 6px; padding: 10px 12px; margin-bottom: 10px;">
            <strong style="color: #b45309; font-size: 12px; display: block; margin-bottom: 4px;">🎬 こんな紹介動画にしたい（自由記入・ご要望）:</strong>
            <p style="margin: 0; font-size: 13px; color: #1e293b; line-height: 1.6; white-space: pre-wrap;">${escapeHtml(s.video_wish)}</p>
          </div>
        ` : '')}
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px; font-size: 12px;">
          ${s.main_feature ? `
            <div style="background: #fff; padding: 8px 10px; border-radius: 6px; border: 1px solid #fed7aa;">
              <strong style="color: #c2410c;">🌟 看板メニュー・名物:</strong><br>
              <span style="color: #1e293b; font-weight: 700;">${escapeHtml(s.main_feature)}</span>
            </div>
          ` : ''}
          ${s.hook_type ? `
            <div style="background: #fff; padding: 8px 10px; border-radius: 6px; border: 1px solid #fed7aa;">
              <strong style="color: #c2410c;">📣 冒頭キャッチコピー:</strong><br>
              <span style="color: #1e293b; font-weight: 700;">${escapeHtml(s.hook_type)}</span>
            </div>
          ` : ''}
          ${s.feature_points ? `
            <div style="background: #fff; padding: 8px 10px; border-radius: 6px; border: 1px solid #fed7aa;">
              <strong style="color: #c2410c;">💎 ここだけのこだわり・限定感:</strong><br>
              <span style="color: #1e293b; font-weight: 700;">${escapeHtml(s.feature_points)}</span>
            </div>
          ` : ''}
          ${(s.target_audience && s.target_audience.length > 0) ? `
            <div style="background: #fff; padding: 8px 10px; border-radius: 6px; border: 1px solid #fed7aa;">
              <strong style="color: #c2410c;">🎯 おすすめターゲット層:</strong><br>
              <span style="color: #1e293b; font-weight: 700;">${escapeHtml(Array.isArray(s.target_audience) ? s.target_audience.join(', ') : s.target_audience)}</span>
            </div>
          ` : ''}
        </div>
      </div>
    ` : ''}

    <!-- 🤝 ご紹介元・動画掲載許諾 -->
    <div style="background: #f0fdf4; border: 1px solid #86efac; border-radius: 8px; padding: 12px 14px; margin-bottom: 16px; font-size: 12.5px;">
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px;">
        <div>
          <strong style="color: #15803d; font-size: 13px;">🤝 ご紹介元提携店舗:</strong>
          <span style="color: #166534; font-weight: 700; margin-left: 6px;">${escapeHtml(s.source_store_name || s.recommender_name || '近隣の提携企業・店舗様')}</span>
        </div>
        <div style="display: flex; align-items: center; gap: 6px;">
          <span style="background: #dcfce7; color: #15803d; font-weight: 800; padding: 2px 8px; border-radius: 4px; font-size: 11px;">✔ 素材利用・動画配信 承諾済</span>
          ${s.url_usage_consented_at ? `<span style="color: #64748b; font-size: 11px;">(${new Date(s.url_usage_consented_at).toLocaleString('ja-JP')})</span>` : ''}
        </div>
      </div>
    </div>

    <!-- 公開情報セクション -->
    <div style="background:#f4f5f7; border:1px solid #dfe1e6; border-radius:8px; padding:14px; margin-bottom:16px;">
      <h4 style="margin:0 0 8px; color:#0747a6;">🏢 基本公開情報</h4>
      <table style="width:100%; font-size:13px; border-collapse:collapse;">
        <tr><th style="text-align:left; width:25%;">施設名</th><td><strong>${escapeHtml(s.name)}</strong> (${escapeHtml(s.name_kana || s.name)})</td></tr>
        <tr><th style="text-align:left;">所在地</th><td>${escapeHtml(s.address)}</td></tr>
        <tr><th style="text-align:left;">カテゴリー</th><td>${escapeHtml(s.category || '未設定')}</td></tr>
        <tr><th style="text-align:left;">体験内容</th><td>${escapeHtml(s.experience || '未設定')}</td></tr>
        <tr><th style="text-align:left;">営業時間/定休</th><td>${escapeHtml(s.business_hours || '未設定')} / ${escapeHtml(s.holiday || '未設定')}</td></tr>
        <tr><th style="text-align:left;">制作適格性</th><td>${s.is_video_ready ? '<span style="color:green; font-weight:700;">制作可能</span>' : '<span style="color:red; font-weight:700;">制作不可</span>'}</td></tr>
      </table>
    </div>

    <!-- 📸 施設・店舗の写真素材（ショート動画制作用） -->
    ${(() => {
      const rawList = [];
      if (Array.isArray(s.assets)) rawList.push(...s.assets);
      if (Array.isArray(s.images)) rawList.push(...s.images);
      if (Array.isArray(s.photos)) rawList.push(...s.photos);
      if (Array.isArray(s.video_plans)) {
        s.video_plans.forEach(vp => {
          if (Array.isArray(vp.images)) rawList.push(...vp.images);
          if (Array.isArray(vp.assets)) rawList.push(...vp.assets);
        });
      }
      const cleanModalAssets = rawList.filter(a => {
        if (!a) return false;
        const aid = String(a.asset_id || '');
        const aname = String(a.original_name || a.fileName || a.name || a.caption || '');
        if (aid === 'AST_SUCCESS_01' || aid === 'AST_SUCCESS_02') return false;
        if (aname === 'サクセス研究社_オフィス' || aname === 'サクセス研究社_コンサルティング' || aname === 'サクセス研究社_コンサ') return false;
        return true;
      });
      return `
        <div style="background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 14px; margin-bottom: 16px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; flex-wrap: wrap; gap: 6px;">
            <strong style="color: #1e293b; font-size: 13.5px; display: flex; align-items: center; gap: 6px;">
              <span>📸</span> 施設・店舗の写真素材
              <span style="font-size: 11px; background: ${(cleanModalAssets.length > 0) ? '#e3fcef' : '#fff1f2'}; color: ${(cleanModalAssets.length > 0) ? '#006644' : '#be123c'}; padding: 2px 8px; border-radius: 999px; font-weight: 700;">
                ${(cleanModalAssets.length > 0) ? `登録済: ${cleanModalAssets.length} 枚` : '画像未登録'}
              </span>
            </strong>
            <label style="background: #0052cc; color: #fff; font-size: 11.5px; font-weight: 700; padding: 5px 12px; border-radius: 6px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; margin: 0; box-shadow: 0 1px 3px rgba(0,82,204,0.3);">
              <span>➕ 写真を追加・登録</span>
              <input type="file" accept="image/*" multiple style="display: none;" onchange="window.handleSpotPhotoUpload('${escapeHtml(s.spot_id || spotId)}', event)">
            </label>
          </div>

          ${(cleanModalAssets.length === 0) ? `
            <div style="background: #fff7ed; border: 1.5px dashed #f97316; border-radius: 6px; padding: 14px; text-align: center;">
              <p style="margin: 0 0 6px; font-size: 13px; color: #c2410c; font-weight: 800;">⚠️ 画像が登録されていません</p>
              <p style="margin: 0 0 10px; font-size: 12px; color: #7c2d12;">紹介ショート動画の制作やAI魅力解析に使用する店舗外観・内観・料理・商品などの写真素材を登録してください。</p>
              <label style="background: #ea580c; color: #fff; font-weight: 800; font-size: 12px; padding: 7px 18px; border-radius: 6px; cursor: pointer; display: inline-block; box-shadow: 0 2px 6px rgba(234,88,12,0.3);">
                📁 画像ファイルを選択して登録
                <input type="file" accept="image/*" multiple style="display: none;" onchange="window.handleSpotPhotoUpload('${escapeHtml(s.spot_id || spotId)}', event)">
              </label>
            </div>
          ` : `
            <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(115px, 1fr)); gap: 10px;">
              ${cleanModalAssets.map((ast, idx) => {
            const src = typeof ast === 'string' ? ast : (ast.dataUrl || ast.url || ast.data_url || ast.src || ast.image || '');
            const name = typeof ast === 'string' ? `写真 ${idx+1}` : (ast.original_name || ast.fileName || ast.name || `写真 ${idx+1}`);
            const astId = (typeof ast === 'object' && ast.asset_id) ? ast.asset_id : idx;
            const hasImage = Boolean(src && (src.startsWith('data:image') || src.startsWith('http') || src.startsWith('/assets/') || src.startsWith('blob:')));
            return `
              <div style="background: #fff; border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px; text-align: center; position: relative; box-shadow: 0 1px 3px rgba(0,0,0,0.06);">
                <div style="width: 100%; height: 78px; overflow: hidden; border-radius: 4px; background: #f1f5f9; display: flex; align-items: center; justify-content: center; position: relative;">
                  ${hasImage ? `
                    <img src="${escapeHtml(src)}" alt="${escapeHtml(name)}" style="width: 100%; height: 100%; object-fit: cover; cursor: pointer; transition: transform 0.15s ease;" onmouseover="this.style.transform='scale(1.05)';" onmouseout="this.style.transform='scale(1)';" onclick="window.previewSpotPhotoModal(this.src, '${escapeHtml(name)}', '${escapeHtml(ast.comment || ast.caption || '')}')" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';" title="クリックで写真・画像を拡大表示">
                    <div style="display:none; width:100%; height:100%; flex-direction:column; align-items:center; justify-content:center; background:#f8fafc; color:#64748b; font-size:10px; padding:4px;">
                      <span style="font-size:18px;">📷</span>
                      <span style="font-size:9px; font-weight:700;">画像ロード中</span>
                    </div>
                  ` : `
                    <div style="width:100%; height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; background:#f0fdf4; color:#166534; padding:4px; border: 1px solid #86efac; border-radius: 4px;" title="登録済み写真素材">
                      <span style="font-size:18px;">🖼️</span>
                      <span style="font-size:9.5px; font-weight:800; line-height:1.2; color:#15803d;">登録済み写真</span>
                      <label style="margin:2px 0 0; font-size:8.5px; color:#0369a1; background:#e0f2fe; padding:1px 5px; border-radius:3px; cursor:pointer; font-weight:700;">
                        写真変更
                        <input type="file" accept="image/*" style="display:none;" onchange="window.handleSpotPhotoReplace('${escapeHtml(s.spot_id || spotId)}', '${escapeHtml(String(astId))}', event)">
                      </label>
                    </div>
                  `}
                </div>
                <div style="font-size: 10.5px; font-weight: 700; color: #1e293b; margin-top: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHtml(name)}">${escapeHtml(name)}</div>
${(ast.comment || ast.caption) ? `<div style="font-size: 9.5px; color: #166534; background: #f0fdf4; border-radius: 3px; padding: 2px 4px; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHtml(ast.comment || ast.caption)}">${escapeHtml(ast.comment || ast.caption)}</div>` : ''}
                <button type="button" onclick="window.handleSpotPhotoDelete('${escapeHtml(s.spot_id || spotId)}', '${escapeHtml(String(astId))}')" style="position: absolute; top: 3px; right: 3px; background: rgba(0,0,0,0.65); color: #fff; border: none; border-radius: 50%; width: 18px; height: 18px; font-size: 10px; line-height: 18px; text-align: center; cursor: pointer; padding: 0;" title="この写真を削除">✕</button>
              </div>
            `;
          }).join('')}
            </div>
          `}
        </div>
      `;
    })()}

    <!-- 非公開情報セクション（管理者のみ閲覧可能） -->
    <div style="background:#fff0b3; border:1px solid #ffe380; border-radius:8px; padding:14px; margin-bottom:16px;">
      <h4 style="margin:0 0 8px; color:#7c5c00;">🔒 非公開情報（担当者連絡先・内部メモ：Web公開外）</h4>
      ${p ? `
        <table style="width:100%; font-size:13px; border-collapse:collapse;">
          <tr><th style="text-align:left; width:25%;">担当者氏名/役職</th><td>${escapeHtml(p.contact_person_name || '未登録')} (${escapeHtml(p.contact_person_role || '役職なし')})</td></tr>
          <tr><th style="text-align:left;">電話番号</th><td>${escapeHtml(p.contact_phone || '未登録')}</td></tr>
          <tr><th style="text-align:left;">メールアドレス</th><td><a href="mailto:${escapeHtml(p.contact_email || '')}" style="color:#0052cc; font-weight:700;">${escapeHtml(p.contact_email || '未登録')}</a> ${p.contact_email ? `<button class="btn btn-sm btn-primary" style="margin-left:8px; font-size:11px; padding:2px 8px;" onclick="sendEmailToSpot('${s.spot_id}', 'REGISTRATION_COMPLETE')">✉️ メール作成</button>` : `<button class="btn btn-sm btn-secondary" style="margin-left:8px; font-size:11px; padding:2px 8px;" onclick="promptEditSpotEmail('${s.spot_id}')">✏️ 登録</button>`}</td></tr>
          <tr><th style="text-align:left;">情報確認日</th><td>${escapeHtml(p.source_info_verified_at || '未確認')}</td></tr>
          <tr><th style="text-align:left;">内部メモ</th><td>${escapeHtml(p.internal_memo || 'なし')}</td></tr>
        </table>
      ` : '<p style="color:#5e6c84; font-size:12px;">非公開情報（担当者・電話番号等）は未登録です</p>'}
    </div>

    <!-- 許可証跡セクション -->
    <div style="background:#e3fcef; border:1px solid #abf5d1; border-radius:8px; padding:14px;">
      <h4 style="margin:0 0 8px; color:#006644;">📜 許可証跡（Permission Records）</h4>
      ${permissions.length === 0 ? '<p style="font-size:12px; color:#555;">現在有効な許可証跡はありません（未承諾・未許可）</p>' : `
        <table style="width:100%; font-size:12px; border-collapse:collapse;">
          <thead>
            <tr style="background:#c0f2d8;">
              <th style="padding:4px 8px; text-align:left;">許可ID</th>
              <th style="padding:4px 8px; text-align:left;">方式</th>
              <th style="padding:4px 8px; text-align:left;">許可者</th>
              <th style="padding:4px 8px; text-align:left;">対象SNS</th>
              <th style="padding:4px 8px; text-align:left;">有効期間</th>
              <th style="padding:4px 8px; text-align:left;">状態</th>
            </tr>
          </thead>
          <tbody>
            ${permissions.map(perm => `
              <tr>
                <td style="padding:4px 8px;"><code>${perm.permission_id}</code></td>
                <td style="padding:4px 8px;"><strong>${perm.permission_type === 'COMMON' ? '🌸 ネットワーク共通' : '🏢 個別許可'}</strong></td>
                <td style="padding:4px 8px;">${escapeHtml(perm.granter_name)} (${escapeHtml(perm.granter_role)})</td>
                <td style="padding:4px 8px;">${perm.allowed_sns}</td>
                <td style="padding:4px 8px;"><small>${escapeHtml(perm.valid_from ? String(perm.valid_from).split('T')[0] : '未設定')} 〜 ${escapeHtml(perm.valid_until ? String(perm.valid_until).split('T')[0] : '無期限')}</small></td>
                <td style="padding:4px 8px;"><span class="badge ${perm.status === 'ACTIVE' ? 'badge-success' : 'badge-danger'}">${perm.status}</span></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `}
    </div>

    <!-- 施設データ完全消去（管理者） -->
    <div style="margin-top:16px; padding:14px; background:#fff1f0; border:1px solid #ffa39e; border-radius:8px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
      <div>
        <strong style="color:#cf1322; font-size:13px;">⚠️ 施設データの完全消去</strong>
        <p style="margin:3px 0 0; font-size:11px; color:#666;">この施設に関連する写真素材、許諾情報、連絡タスク等の全データを完全に消去します。</p>
      </div>
      <button class="btn btn-danger btn-sm" style="font-weight:700; font-size:12px;" onclick="handleDeleteSpot('${s.spot_id}', '${escapeHtml(s.name)}')">
        🗑️ この施設データを完全に削除
      </button>
    </div>
  `;
}

// 施設詳細＆非公開情報モーダル
async function openSpotDetailModal(spotId) {
  let modalArea = document.getElementById('goen-modal-area');
  if (!modalArea) {
    modalArea = document.createElement('div');
    modalArea.id = 'goen-modal-area';
    document.body.appendChild(modalArea);
  }
  modalArea.style.display = 'block';
  modalArea.style.position = 'relative';
  modalArea.style.zIndex = '999999';

  // 1. まずローカルデータから即座に施設データを取得（0ミリ秒・フリーズ完全防止）
  const allLocal = [
    ...(typeof getLocalSpotRegistrations === 'function' ? getLocalSpotRegistrations() : []),
    ...(function() {
      try { return JSON.parse(localStorage.getItem('goen_spot_registrations_v1') || '[]'); } catch (_) { return []; }
    })(),
    ...(function() {
      try { return JSON.parse(localStorage.getItem('goen_spot_portal_db_v1') || '{}').spots || []; } catch (_) { return []; }
    })(),
    ...(function() {
      try { return JSON.parse(localStorage.getItem('participant_spot_profiles') || '[]'); } catch (_) { return []; }
    })(),
    ...(function() {
      try { return JSON.parse(localStorage.getItem('goen_girl_partner_db') || '[]'); } catch (_) { return []; }
    })(),
    ...(Array.isArray(allSpotsCache) ? allSpotsCache : [])
  ];

  let s = allLocal.find(x => x && (
    x.spot_id === spotId || 
    x.id === spotId || 
    x.name === spotId || 
    (spotId && x.name && x.name.includes(spotId)) || 
    (spotId && x.spot_id && spotId.includes(x.spot_id))
  ));

  let p = null;
  let permissions = [];

  if (s) {
    const priv = s.private_info || {};
    p = {
      contact_person_name: priv.contact_person_name || s.contact_person_name || '未登録',
      contact_person_role: priv.contact_person_role || s.contact_person_role || '役職なし',
      contact_phone: priv.contact_phone || s.contact_phone || '未登録',
      contact_email: priv.contact_email || s.contact_email || ''
    };
  }

  // 2. モーダルを即座に描画（ローカルデータがあれば待たずに0秒で表示完了）
  modalArea.innerHTML = `
    <div id="goen-spot-modal-backdrop" style="position:fixed; inset:0; top:0; left:0; width:100vw; height:100vh; background:rgba(9,30,66,0.7); backdrop-filter:blur(3px); z-index:999999; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;" onclick="if(event.target === this) closeGoenModal();">
      <div class="modal-dialog" style="background:#ffffff; border-radius:12px; width:100%; max-width:820px; max-height:88vh; overflow-y:auto; box-shadow:0 16px 48px rgba(0,0,0,0.3); padding:24px; position:relative; z-index:1000000;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:1px solid #ebecf0; padding-bottom:12px; margin-bottom:16px;">
          <div>
            <span style="font-size:11px; background:#e0f2fe; color:#0369a1; padding:2px 8px; border-radius:4px; font-weight:700;">🏢 施設詳細・権利許諾・公式URL</span>
            <h3 style="margin:4px 0 0; font-size:19px; font-weight:800; color:#0f172a;">施設詳細・権利許諾・非公開情報</h3>
            <small style="color:#6b778c; font-size:11px;">ID: <code>${escapeHtml(spotId || (s ? s.spot_id : ''))}</code></small>
          </div>
          <button style="border:none; background:none; font-size:26px; cursor:pointer; color:#64748b; line-height:1;" onclick="closeGoenModal()">×</button>
        </div>
        <div id="modal-spot-detail-content">
          ${s ? renderModalSpotBody(s, p, permissions, spotId) : '<p style="text-align:center; padding:30px; font-size:14px; color:#5e6c84;">詳細情報を取得中...</p>'}
        </div>
      </div>
    </div>
  `;

  // 3. ローカルデータに無い場合のみ、または補完として最大300msのタイムアウト付きでAPIから取得
  if (!s && window.goenApi) {
    try {
      const timeoutPromise = new Promise(resolve => setTimeout(() => resolve({ ok: false }), 300));
      const [pubRes, privRes] = await Promise.all([
        Promise.race([window.goenApi.getPublicSpotDetail(spotId), timeoutPromise]),
        Promise.race([window.goenApi.getPrivateSpotDetail(spotId), timeoutPromise])
      ]);
      if (pubRes && pubRes.ok && pubRes.data && pubRes.data.spot) {
        s = pubRes.data.spot;
        p = privRes && privRes.ok ? privRes.data.private_info : null;
        permissions = privRes && privRes.ok ? (privRes.data.permissions || []) : [];
      }
    } catch (_) {}

    const content = document.getElementById('modal-spot-detail-content');
    if (content) {
      content.innerHTML = renderModalSpotBody(s, p, permissions, spotId);
    }
  }
}

// 外部連絡チャネル（Amazon SES / LINE）連携モーダル
let currentContactSpotId = null;
let currentContactType = 'PERMISSION_REQUEST';
let currentContactChannel = 'EMAIL';
let currentContactTaskId = null;
let currentContactTemplateCache = null;

async function openContactTaskModal(spotId) {
  currentContactSpotId = spotId;
  const modalArea = document.getElementById('goen-modal-area');
  modalArea.innerHTML = `
    <div class="modal-backdrop" onclick="closeGoenModal()"></div>
    <div class="modal-dialog" style="max-width: 720px;">
      <div class="modal-header" style="display:flex; justify-content:space-between; align-items:flex-start;">
        <div>
          <h3 class="modal-title" style="margin:0;">✉️ 外部連絡チャネル管理（Amazon SES / LINE）</h3>
          <p style="margin:4px 0 0; font-size:12px; color:#6b778c;">
            施設ID: <code>${spotId}</code> | 5分類連絡・重複判定・オプトアウト制御・Sandboxシミュレーション
          </p>
        </div>
        <button class="modal-close" onclick="closeGoenModal()">×</button>
      </div>

      <div class="modal-body" id="modal-contact-task-content" style="max-height: 75vh; overflow-y: auto;">
        <p style="text-align:center; padding: 20px;">通信設定および施設プレビューを取得中...</p>
      </div>
    </div>
  `;

  await loadContactTaskModalContent();
}

async function loadContactTaskModalContent() {
  const content = document.getElementById('modal-contact-task-content');
  if (!content) return;

  // 1. Secret Manager 状態取得
  const secRes = await window.goenApi.getSecretsStatus();
  const secData = secRes.ok ? secRes.data : { amazon_ses: {}, line_messaging_api: {} };

  // 2. プレビュー取得
  const prevRes = await window.goenApi.previewContact({
    spot_id: currentContactSpotId,
    contact_type: currentContactType
  });

  if (!prevRes.ok) {
    content.innerHTML = `<div class="alert-box alert-danger">プレビュー取得失敗: ${prevRes.error}</div>`;
    return;
  }

  const pData = prevRes.data;
  currentContactTemplateCache = pData.template;
  const pref = pData.preferences || {};

  // 3. タスク作成または取得
  const taskRes = await window.goenApi.createContactTaskAdvanced({
    spot_id: currentContactSpotId,
    contact_type: currentContactType,
    channel: currentContactChannel
  });

  if (taskRes.ok) {
    currentContactTaskId = taskRes.data.task_id;
  }

  const isLineLinked = Boolean(pref.line_enabled && pref.line_user_id);

  content.innerHTML = `
    <!-- Secret Manager 接続状態バッジ（キー値は完全非表示） -->
    <div style="background:#f4f5f7; border:1px solid #dfe1e6; border-radius:6px; padding:10px 14px; margin-bottom:14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
      <div style="font-size:12px;">
        <span style="font-weight:700; color:#172b4d;">🔐 Google Secret Manager:</span>
        <span class="badge" style="background:#0747a6; color:#fff; font-size:10px; margin-left:6px;">Amazon SES: ${secData.amazon_ses.status || 'テスト設定済み'}</span>
        <span class="badge" style="background:#00b900; color:#fff; font-size:10px; margin-left:4px;">LINE API: ${secData.line_messaging_api.status || 'テスト設定済み'}</span>
      </div>
      <span style="font-size:11px; color:#6554c0; font-weight:700;">※ LIVE_SEND=false (実送信遮断中・Sandbox安全運用)</span>
    </div>

    <!-- 重複警告または停止希望バナー -->
    ${pData.warning ? `
      <div class="alert-box alert-warning" style="font-size:12px; margin-bottom:12px;">
        ⚠️ ${escapeHtml(pData.warning)}
      </div>
    ` : ''}

    ${pref.sales_information_enabled === 0 && currentContactType === 'SERVICE_INFORMATION' ? `
      <div class="alert-box alert-danger" style="font-size:12px; margin-bottom:12px;">
        🚫 <strong>営業案内停止（オプトアウト済み）:</strong> この施設は有料参加のご案内を停止しています。紹介協力と営業案内は分離されており、送信できません。
      </div>
    ` : ''}

    <!-- 連絡設定コントロール -->
    <div style="display:grid; grid-template-columns: 1fr 1fr; gap:12px; margin-bottom:14px;">
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-weight:700;">1. 連絡区分（5分類）</label>
        <select id="contact-type-select" class="form-select" onchange="changeContactType(this.value)">
          <option value="PERMISSION_REQUEST" ${currentContactType === 'PERMISSION_REQUEST' ? 'selected' : ''}>📋 許可依頼 (未許可施設へ)</option>
          <option value="SELECTION_NOTICE" ${currentContactType === 'SELECTION_NOTICE' ? 'selected' : ''}>🌸 選定通知 (店舗が紹介先に決定)</option>
          <option value="PUBLICATION_NOTICE" ${currentContactType === 'PUBLICATION_NOTICE' ? 'selected' : ''}>🎬 公開通知 (SNS投稿確認後)</option>
          <option value="OPERATIONAL_NOTICE" ${currentContactType === 'OPERATIONAL_NOTICE' ? 'selected' : ''}>⚙️ 運営通知 (掲載停止・手続き)</option>
          <option value="SERVICE_INFORMATION" ${currentContactType === 'SERVICE_INFORMATION' ? 'selected' : ''}>💼 営業案内 (有料導入希望施設のみ)</option>
        </select>
      </div>

      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-weight:700;">2. 送信チャネル</label>
        <div style="display:flex; gap:6px;">
          <button type="button" class="btn btn-sm ${currentContactChannel === 'EMAIL' ? 'btn-primary' : 'btn-secondary'}" style="flex:1;" onclick="changeContactChannel('EMAIL')">
            📧 メール (SES)
          </button>
          <button type="button" class="btn btn-sm ${currentContactChannel === 'LINE' ? 'btn-primary' : 'btn-secondary'}" style="flex:1;" onclick="changeContactChannel('LINE')">
            💬 LINE (Flex)
          </button>
        </div>
      </div>
    </div>

    <!-- プレビュー領域 -->
    <div class="form-group">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <label class="form-label" style="margin:0; font-weight:700;">
          3. リアルタイムプレビュー 
          <span style="font-size:11px; font-weight:normal; color:#6b778c;">(宛先: ${currentContactTemplateCache.recipientEmailMasked})</span>
        </label>
        <button class="btn btn-secondary btn-sm" style="font-size:11px;" onclick="openContactPreferencesModal('${currentContactSpotId}')">
          ⚙️ 連絡希望設定（オプトアウト）
        </button>
      </div>

      ${currentContactChannel === 'EMAIL' ? `
        <!-- メールプレビュー -->
        <div style="border:1px solid #dfe1e6; border-radius:6px; overflow:hidden;">
          <div style="background:#ebecf0; padding:8px 12px; font-size:12px; border-bottom:1px solid #dfe1e6;">
            <strong>件名:</strong> ${escapeHtml(currentContactTemplateCache.subject)}
          </div>
          <div style="padding:12px; background:#fff; max-height:260px; overflow-y:auto; font-size:12px; line-height:1.6; white-space:pre-wrap; font-family:monospace;" id="email-preview-text">${escapeHtml(currentContactTemplateCache.bodyText)}</div>
        </div>
      ` : `
        <!-- LINEプレビュー -->
        ${!isLineLinked ? `
          <div class="alert-box alert-warning" style="margin-bottom:10px;">
            ⚠️ <strong>LINE未連携:</strong> この施設はご縁ガールLINE公式アカウントを友だち追加していないか、LINE User IDが未連携です。初回開拓でのLINE送信は禁止されています（メールまたは手動案内をご利用ください）。
          </div>
        ` : ''}

        <div style="background:#7494c0; border-radius:8px; padding:16px; max-width:380px; margin:0 auto; box-shadow:0 4px 12px rgba(0,0,0,0.15);">
          <div style="background:#fff; border-radius:12px; overflow:hidden; box-shadow:0 2px 6px rgba(0,0,0,0.1);">
            <div style="background:linear-gradient(135deg, #e91e63, #9c27b0); color:#fff; padding:12px; font-weight:700; font-size:13px;">
              ${currentContactTemplateCache.flexMessage ? escapeHtml(currentContactTemplateCache.flexMessage.altText) : '🌸 ご縁ガール'}
            </div>
            <div style="padding:14px; font-size:12px; line-height:1.5;">
              <p style="margin:0 0 8px; font-weight:700; font-size:14px;">${escapeHtml(currentContactSpotId)} 様</p>
              <p style="margin:0; color:#555;">${escapeHtml(currentContactTemplateCache.subject)}</p>
              <div style="margin-top:14px; text-align:center;">
                <span style="display:inline-block; background:#e91e63; color:#fff; padding:8px 20px; border-radius:20px; font-size:11px; font-weight:700;">詳細・ご回答画面へ</span>
              </div>
            </div>
          </div>
        </div>
      `}
    </div>

    <!-- アクションフッター -->
    <div style="border-top:1px solid #dfe1e6; padding-top:14px; margin-top:14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
      <div style="display:flex; gap:6px;">
        <button class="btn btn-secondary btn-sm" onclick="copyContactText()">
          📋 文面をコピー
        </button>
        <button class="btn btn-secondary btn-sm" onclick="handleAdminTestSend()" ${currentContactChannel === 'LINE' && !isLineLinked ? 'disabled' : ''}>
          🧪 管理者宛テスト送信 (Sandbox)
        </button>
      </div>

      <div style="display:flex; gap:6px;">
        <button class="btn btn-secondary" onclick="closeGoenModal()">閉じる</button>
        <button class="btn btn-primary" onclick="openRecordManualDialog('${currentContactTaskId}')">
          📝 手動送信完了を記録
        </button>
      </div>
    </div>
  `;
}

function changeContactType(newType) {
  currentContactType = newType;
  loadContactTaskModalContent();
}

function changeContactChannel(newChannel) {
  currentContactChannel = newChannel;
  loadContactTaskModalContent();
}

function copyContactText() {
  if (!currentContactTemplateCache) return;
  navigator.clipboard.writeText(currentContactTemplateCache.bodyText);
  alert('連絡文面をクリップボードにコピーしました！手動送信（メール・フォーム等）にご利用ください。');
}

async function handleAdminTestSend() {
  if (!currentContactTaskId) {
    alert('タスクが初期化されていません');
    return;
  }
  const targetEmail = prompt('テスト送信先の管理者メールアドレスを入力してください:', 'admin@goengirl.com');
  if (!targetEmail) return;

  const res = await window.goenApi.testSendContact(currentContactTaskId, targetEmail, currentContactChannel);
  if (res.ok) {
    alert(`【テスト送信成功】\nステータス: ${res.data.delivery_status}\nモード: ${res.data.delivery_mode}\nMessage ID: ${res.data.provider_message_id}\n宛先: ${res.data.recipient_masked}\n※外部施設へは送信されていません (Sandbox)`);
  } else {
    alert('テスト送信エラー: ' + res.error);
  }
}

// 手動送信記録ダイアログ
function openRecordManualDialog(taskId) {
  const note = prompt('手動送信の証跡・備考を入力してください（例: 担当者○○宛に公式メールより手動送信済）:', '公式メールより手動送信済');
  if (!note) return;

  window.goenApi.recordManualSentAdvanced({
    task_id: taskId,
    channel: currentContactChannel,
    evidence_note: note,
    sent_url: 'https://goengirl.com/spot/confirm'
  }).then(res => {
    if (res.ok) {
      alert('手動送信済みとして安全に記録しました！（※相手への到達確認ではありません）');
      closeGoenModal();
      loadGoenSpotsFromApi();
    } else {
      alert('エラー: ' + res.error);
    }
  });
}

// 連絡停止・希望設定（オプトアウト）モーダル
async function openContactPreferencesModal(spotId) {
  const res = await window.goenApi.getContactPreferences(spotId);
  const pref = res.ok ? res.data.preferences : {};

  const modalArea = document.getElementById('goen-modal-area');
  modalArea.innerHTML = `
    <div class="modal-backdrop" onclick="openContactTaskModal('${spotId}')"></div>
    <div class="modal-dialog" style="max-width: 520px;">
      <div class="modal-header">
        <h3 class="modal-title">⚙️ 連絡希望・停止設定 (オプトアウト)</h3>
        <button class="modal-close" onclick="openContactTaskModal('${spotId}')">×</button>
      </div>
      <div class="modal-body">
        <p style="font-size:12px; color:#6b778c; margin-top:0;">
          施設 [<code>${spotId}</code>] の連絡受信希望およびオプトアウト設定です。有料参加案内と紹介協力通知は分離して管理されます。
        </p>

        <div style="background:#f4f5f7; border-radius:6px; padding:12px; margin-bottom:12px;">
          <div style="margin-bottom:8px;">
            <label style="font-weight:700; font-size:13px;">
              <input type="checkbox" id="pref-sales-info" ${pref.sales_information_enabled ? 'checked' : ''}>
              💼 ご縁ガール有料導入の営業案内を受信する
            </label>
            <p style="margin:2px 0 0 20px; font-size:11px; color:#6b778c;">※OFFにしても、紹介協力に関する選定・公開通知は継続されます。</p>
          </div>

          <div style="margin-bottom:8px;">
            <label style="font-weight:700; font-size:13px;">
              <input type="checkbox" id="pref-email-enabled" ${pref.email_enabled !== 0 ? 'checked' : ''}>
              📧 メール通知を受信する
            </label>
          </div>

          <div style="margin-bottom:8px;">
            <label style="font-weight:700; font-size:13px;">
              <input type="checkbox" id="pref-line-enabled" ${pref.line_enabled ? 'checked' : ''}>
              💬 LINE通知を受信する (友だち追加済み)
            </label>
          </div>
        </div>

        <div style="text-align:right;">
          <button class="btn btn-secondary" onclick="openContactTaskModal('${spotId}')">戻る</button>
          <button class="btn btn-primary" onclick="handleSavePreferences('${spotId}')">設定を保存</button>
        </div>
      </div>
    </div>
  `;
}

async function handleSavePreferences(spotId) {
  const payload = {
    spot_id: spotId,
    sales_information_enabled: document.getElementById('pref-sales-info').checked,
    email_enabled: document.getElementById('pref-email-enabled').checked,
    line_enabled: document.getElementById('pref-line-enabled').checked
  };

  const res = await window.goenApi.updateContactPreferences(payload);
  if (res.ok) {
    alert('連絡希望設定を更新しました！');
    openContactTaskModal(spotId);
  } else {
    alert('エラー: ' + res.error);
  }
}

// 掲載停止
async function handleSuspendSpot(spotId) {
  const reason = prompt('掲載停止の理由を入力してください（施設側からの辞退要請、等）:');
  if (!reason) return;

  const res = await window.goenApi.suspendSpot(spotId, reason);
  if (res.ok) {
    alert(`施設 [${spotId}] の掲載を即時停止しました。\n既存紹介動画の確認タスク（${res.data.affected_projects_count}件）が作成されました。`);
    loadGoenSpotsFromApi();
  } else {
    alert('エラー: ' + res.error);
  }
}

// 両管理画面で共通の削除処理。削除記録を先に確定し、全個別ドキュメントも削除する。
async function deleteNetworkSpotsFromCloud(spotIds = null) {
  const db = (window.GoenFirebase && window.GoenFirebase.db) ||
    (typeof firebase !== 'undefined' && typeof firebase.firestore === 'function' ? firebase.firestore() : null);
  if (!db) throw new Error('クラウドに接続されていません。削除は完了していません。');
  const collection = db.collection('shared_network_spots');
  const ids = new Set(spotIds || []);
  const documentIds = new Set(spotIds || []);
  if (spotIds === null) {
    const snapshot = await collection.get();
    snapshot.forEach(doc => {
      if (doc.id === 'master') return;
      documentIds.add(doc.id);
      ids.add(doc.id);
      if (doc.data().spot_id) ids.add(doc.data().spot_id);
    });
    getLocalSpotRegistrations().forEach(spot => ids.add(spot.spot_id));
  }
  const deleted = await db.runTransaction(async transaction => {
    const masterRef = collection.doc('master');
    const master = await transaction.get(masterRef);
    const data = master.exists ? master.data() : {};
    if (spotIds === null) (data.spots || []).forEach(spot => { if (spot && spot.spot_id) ids.add(spot.spot_id); });
    const deletedIds = [...new Set([...(data.deleted_ids || []), ...getDeletedSpotIds(), ...ids])];
    transaction.set(masterRef, {
      spots: (data.spots || []).filter(spot => spot && !deletedIds.includes(spot.spot_id)),
      deleted_ids: deletedIds, updated_at: new Date().toISOString(), updated_by: 'admin_delete'
    }, { merge: true });
    return deletedIds;
  });
  deleted.forEach(recordDeletedSpotId);
  receivedCloudSpots = receivedCloudSpots.filter(spot => !deleted.includes(spot.spot_id));
  allSpotsCache = allSpotsCache.filter(spot => !deleted.includes(spot.spot_id));
  window.allSpotsCache = allSpotsCache;
  try {
    localStorage.setItem('goen_spot_initialized_v1', 'true');
    localStorage.setItem('goen_spot_registrations_v1', JSON.stringify(getLocalSpotRegistrations()));
    ['goen_spot_portal_db_v1', 'participant_spot_profiles', 'goen_spots_cache'].forEach(key => {
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const value = JSON.parse(raw);
      const keep = spot => spot && !deleted.includes(spot.spot_id || spot.id);
      if (Array.isArray(value)) localStorage.setItem(key, JSON.stringify(value.filter(keep)));
      else if (value && Array.isArray(value.spots)) localStorage.setItem(key, JSON.stringify({ ...value, spots: value.spots.filter(keep) }));
      else if (value && typeof value === 'object') {
        Object.keys(value).forEach(id => { if (deleted.includes(id) || !keep(value[id])) delete value[id]; });
        localStorage.setItem(key, JSON.stringify(value));
      }
    });
  } catch (_) {}
  const targets = [...documentIds].filter(id => id && id !== 'master');
  for (let index = 0; index < targets.length; index += 400) {
    const batch = db.batch();
    targets.slice(index, index + 400).forEach(id => batch.delete(collection.doc(id)));
    await batch.commit();
  }
  if (window.CloudDataManager) {
    window.CloudDataManager.data.networkSpots = window.CloudDataManager.data.networkSpots.filter(spot => !deleted.includes(spot.spot_id || spot.docId));
    window.CloudDataManager.updateViews();
  }
  return targets.length;
}
window.deleteNetworkSpotsFromCloud = deleteNetworkSpotsFromCloud;

// 施設データ完全削除（サーバーDB + ローカルストレージ同期）
async function handleDeleteSpot(spotId, spotName = '') {
  const displayName = spotName || spotId;
  if (!confirm(`⚠️ 施設【${displayName}】（ID: ${spotId}）を完全に削除しますか？\n\n※この操作は取り消せません。\n※登録された基本情報、写真素材、許諾情報、連絡タスク等の関連データがすべて完全に消去されます。`)) {
    return;
  }

  try {
    await deleteNetworkSpotsFromCloud([spotId]);
  } catch (error) {
    alert('削除を完了できませんでした。再度削除してください。\n' + error.message);
    return;
  }
  let apiError = null;
  if (window.goenApi?.deleteSpot) {
    try {
      const result = await window.goenApi.deleteSpot(spotId);
      if (!result.ok && result.status !== 404) apiError = result.error;
    } catch (error) { console.warn('API delete error:', error); }
  }
  const spots = getLocalSpotRegistrations();

  if (currentDrillSpotId === spotId) {
    currentDrillSpotId = null;
  }

  // 5. UI再描画
  closeGoenModal();
  if (typeof renderLocalRegisteredSpotsSection === 'function') {
    renderLocalRegisteredSpotsSection();
  }
  if (typeof loadGoenSpotsFromApi === 'function') {
    await loadGoenSpotsFromApi();
  }
  if (typeof renderCompanySpotSubtab === 'function') {
    renderCompanySpotSubtab();
  }

  const spotKpi = document.getElementById('kpi-spot-registration-count');
  const spotBadge = document.getElementById('badge-spot-registrations');
  if (spotKpi) spotKpi.textContent = `${spots.length} 件`;
  if (spotBadge) spotBadge.textContent = spots.length.toString();

  if (apiError) {
    alert(`ローカルおよびクラウド共有データを削除しましたが、サーバー側で警告が発生しました: ${apiError}`);
  } else {
    alert(`施設【${displayName}】の登録データを完全に削除しました。`);
  }
}
window.handleDeleteSpot = handleDeleteSpot;

// ご縁ネットワーク全データのリセット（サーバーDBおよびローカルストレージのデータを完全0件化）
async function clearAllGoenNetworkData() {
  if (!confirm('⚠️ 【警告】ご縁ネットワークの全登録データ（紹介先企業・店舗、施設マスター、写真素材、許諾情報）を完全に0件にリセットしますか？\n\n※この操作は取り消せません。\n※サーバーDBおよびローカルストレージに保存された全施設データが完全に消去されます。')) {
    return;
  }

  try {
    await deleteNetworkSpotsFromCloud();
  } catch (error) {
    alert('全件削除を完了できませんでした。再度削除してください。\n' + error.message);
    return;
  }

  // 2. サーバーAPI呼出
  if (window.goenApi && window.goenApi.clearAllSpots) {
    try {
      const res = await window.goenApi.clearAllSpots();
      if (!res.ok && !String(res.error).includes('localhost:8090')) {
        console.warn('Server clear failed:', res.error);
      }
    } catch (e) {
      console.warn('API error:', e);
    }
  }

  // 3. ローカルストレージを0件（空配列）で確定保存
  receivedCloudSpots = [];
  try {
    localStorage.setItem('goen_spot_initialized_v1', 'true');
    localStorage.setItem('goen_spot_registrations_v1', '[]');
    localStorage.removeItem('goen_spot_tokens_v1');
    localStorage.removeItem('goen_spot_portal_db_v1');
    localStorage.removeItem('participant_spot_profiles');
    localStorage.removeItem('goen_spots_cache');
  } catch (_) {}

  // 4. クラウド共有マスター（Firestore）も0件で完全に上書き同期
  await saveSpotRegistrationsToCloud([]);

  // 5. ドリルダウン状態リセット
  currentDrillPref = null;
  currentDrillArea = null;
  currentDrillSpotId = null;
  allSpotsCache = [];

  // 6. 再描画
  if (typeof renderLocalRegisteredSpotsSection === 'function') {
    renderLocalRegisteredSpotsSection();
  }
  if (typeof loadGoenSpotsFromApi === 'function') {
    await loadGoenSpotsFromApi();
  }
  if (typeof loadNetworkOperations === 'function') {
    loadNetworkOperations();
  }
  if (typeof renderCompanySpotSubtab === 'function') {
    renderCompanySpotSubtab();
  }

  const spotKpi = document.getElementById('kpi-spot-registration-count');
  const spotBadge = document.getElementById('badge-spot-registrations');
  if (spotKpi) spotKpi.textContent = '0 件';
  if (spotBadge) spotBadge.textContent = '0';

  alert('ご縁ネットワークの登録データを完全に0件にリセットしました。');
}
window.clearAllGoenNetworkData = clearAllGoenNetworkData;


// 写真素材の個別削除
async function deleteSpotPhotoAsset(spotId, assetIdentifier) {
  if (!confirm('この写真素材を削除しますか？')) return;

  if (window.goenApi && window.goenApi.deleteSpotAsset) {
    try {
      await window.goenApi.deleteSpotAsset(spotId, assetIdentifier);
    } catch (e) {
      console.warn('Asset API delete error:', e);
    }
  }

  let spots = getLocalSpotRegistrations();
  const spot = spots.find(s => s.spot_id === spotId);
  if (spot && spot.assets) {
    spot.assets = spot.assets.filter(a => {
      const id = a.asset_id || a.file_path || a.original_name;
      return id !== assetIdentifier && a.original_name !== assetIdentifier;
    });
    saveLocalSpotRegistrations(spots);
  }

  renderLocalRegisteredSpotsSection();
  alert('写真素材を削除しました。');
}
window.deleteSpotPhotoAsset = deleteSpotPhotoAsset;

// システム設定モーダル（運営者名・担当者名の動的設定）
async function openSystemSettingsModal() {
  const modalArea = document.getElementById('goen-modal-area');
  modalArea.innerHTML = `
    <div class="modal-backdrop" onclick="closeGoenModal()"></div>
    <div class="modal-dialog" style="max-width: 540px;">
      <div class="modal-header">
        <h3 class="modal-title">⚙️ 運営者・担当者情報 設定</h3>
        <button class="modal-close" onclick="closeGoenModal()">×</button>
      </div>
      <div class="modal-body" id="modal-settings-content">
        <p style="text-align:center; padding: 20px;">設定を取得中...</p>
      </div>
    </div>
  `;

  const res = await window.goenApi.getSystemSettings();
  const settings = res.ok ? res.data.settings : {};
  const content = document.getElementById('modal-settings-content');

  content.innerHTML = `
    <div class="form-group">
      <label class="form-label">運営組織名</label>
      <input type="text" id="setting-org-name" class="form-input" value="${escapeHtml(settings.org_name || 'ご縁ガール運営事務局')}">
    </div>
    <div class="form-group">
      <label class="form-label">担当者氏名</label>
      <input type="text" id="setting-contact-person" class="form-input" value="${escapeHtml(settings.contact_person || '菊地')}">
    </div>
    <div class="form-group">
      <label class="form-label">連絡先電話番号</label>
      <input type="text" id="setting-phone" class="form-input" value="${escapeHtml(settings.phone || '090-1056-8611')}">
    </div>
    <div class="form-group">
      <label class="form-label">連絡先メールアドレス</label>
      <input type="text" id="setting-email" class="form-input" value="${escapeHtml(settings.email || 'goengirl.ipc@gmail.com')}">
    </div>
    <div style="text-align:right; margin-top:16px;">
      <button class="btn btn-primary" onclick="handleSaveSettings()">保存する</button>
    </div>
  `;
}

async function handleSaveSettings() {
  const payload = {
    org_name: document.getElementById('setting-org-name').value.trim(),
    contact_person: document.getElementById('setting-contact-person').value.trim(),
    phone: document.getElementById('setting-phone').value.trim(),
    email: document.getElementById('setting-email').value.trim()
  };
  const res = await window.goenApi.updateSystemSettings(payload);
  if (res.ok) {
    alert('運営者・担当者情報を更新しました！');
    closeGoenModal();
  } else {
    alert('エラー: ' + res.error);
  }
}

function closeGoenModal() {
  const modalArea = document.getElementById('goen-modal-area');
  if (modalArea) modalArea.innerHTML = '';
}
window.closeGoenModal = closeGoenModal;
window.openSpotDetailModal = openSpotDetailModal;

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ==========================================
// 紹介先企業・店舗 階層ドリルダウン管理ロジック
// (日本全国 ＞ 都道府県 ＞ 地域・エリア ＞ 施設名 ＞ 詳細データ)
// ==========================================

const JAPAN_PREFECTURES_TREE = [
  {
    region: '北海道・東北',
    prefs: ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県']
  },
  {
    region: '関東',
    prefs: ['茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県']
  },
  {
    region: '甲信越・北陸',
    prefs: ['新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県']
  },
  {
    region: '東海',
    prefs: ['岐阜県', '静岡県', '愛知県', '三重県']
  },
  {
    region: '近畿',
    prefs: ['滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県']
  },
  {
    region: '中国・四国',
    prefs: ['鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県']
  },
  {
    region: '九州・沖縄',
    prefs: ['福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県']
  }
];

// ドリルダウンナビゲーション状態
let currentDrillPref = null;   // 選択中の都道府県名 (例: "栃木県")
let currentDrillArea = null;   // 選択中の地域名 (例: "那須町", "全域")
let currentDrillSpotId = null; // 選択中の施設ID (例: "SPOT_xxx")

// 住所から都道府県と地域エリアを抽出（県名省略時のフォールバック推定付き）
function extractPrefAndArea(address) {
  if (!address) return { pref: 'その他・未分類', area: '全域・その他' };
  let foundPref = '';

  // 1. 完全一致・前方一致チェック
  for (const r of JAPAN_PREFECTURES_TREE) {
    for (const p of r.prefs) {
      if (address.includes(p) || address.startsWith(p.replace(/[都府県]/, ''))) {
        foundPref = p;
        break;
      }
    }
    if (foundPref) break;
  }

  // 2. 県名省略時の主要市区町村からの自動推定フォールバック
  if (!foundPref) {
    const tochigiKeywords = ['那須', '塩原', '大田原', '日光', '宇都宮', '足利', '佐野', '鹿沼', '小山', '真岡', '矢板', 'さくら', '烏山', '下野', '益子', '茂木', '市貝', '芳賀', '壬生', '野木', '塩谷', '高根沢'];
    if (tochigiKeywords.some(kw => address.includes(kw))) {
      foundPref = '栃木県';
    } else if (['新宿', '渋谷', '港区', '中央区', '千代田区', '世田谷', '品川', '八王子', '立川'].some(kw => address.includes(kw))) {
      foundPref = '東京都';
    } else if (['横浜', '川崎', '鎌倉', '箱根', '相模原', '藤沢', '小田原'].some(kw => address.includes(kw))) {
      foundPref = '神奈川県';
    } else if (['さいたま', '川越', '熊谷', '川口', '所沢', '秩父'].some(kw => address.includes(kw))) {
      foundPref = '埼玉県';
    } else if (['千葉', '市川', '船橋', '松戸', '柏', '成田'].some(kw => address.includes(kw))) {
      foundPref = '千葉県';
    } else if (['大阪', '堺', '梅田', '難波'].some(kw => address.includes(kw))) {
      foundPref = '大阪府';
    } else if (['京都', '宇治', '祇園', '嵐山'].some(kw => address.includes(kw))) {
      foundPref = '京都府';
    } else {
      foundPref = 'その他・未分類';
    }
  }

  let rest = address;
  if (foundPref !== 'その他・未分類') {
    rest = rest.replace(foundPref, '').trim();
  }

  // 市区町村を抽出
  const match = rest.match(/^([^0-9０-９\s]+?(市|区|町|村|郡[^0-9０-９\s]+?(町|村)))/);
  let area = '全域・その他';
  if (match) {
    area = match[1];
  } else {
    const parts = rest.split(/[\s0-9０-９-]/);
    if (parts[0] && parts[0].length >= 2) {
      area = parts[0];
    }
  }

  return { pref: foundPref, area };
}

// ドリルダウンの選択アクション（名前空間衝突完全防止：selectGoenDrillPref）
function selectGoenDrillPref(pref) {
  currentDrillPref = pref;
  currentDrillArea = null;
  currentDrillSpotId = null;
  renderLocalRegisteredSpotsSection();
}
window.selectGoenDrillPref = selectGoenDrillPref;
window.selectDrillPref = selectGoenDrillPref;

function selectGoenDrillArea(area) {
  currentDrillArea = area;
  currentDrillSpotId = null;
  renderLocalRegisteredSpotsSection();
}
window.selectGoenDrillArea = selectGoenDrillArea;
window.selectDrillArea = selectGoenDrillArea;

function selectGoenDrillSpot(spotId) {
  currentDrillSpotId = spotId;
  renderLocalRegisteredSpotsSection();
}
window.selectGoenDrillSpot = selectGoenDrillSpot;
window.selectDrillSpot = selectGoenDrillSpot;

// 任意の場所から1クリックで該当スポットの詳細を開く関数
function openDrillSpotDirect(spotId) {
  try {
    if (typeof openSpotDetailModal === 'function') {
      openSpotDetailModal(spotId);
    }
  } catch (err) {
    console.error('モーダル起動エラー:', err);
  }
}
window.openDrillSpotDirect = openDrillSpotDirect;

function resetGoenDrilldown(level) {
  if (level === 'all') {
    currentDrillPref = null;
    currentDrillArea = null;
    currentDrillSpotId = null;
  } else if (level === 'pref') {
    currentDrillArea = null;
    currentDrillSpotId = null;
  } else if (level === 'area') {
    currentDrillSpotId = null;
  }
  renderLocalRegisteredSpotsSection();
}
window.resetGoenDrilldown = resetGoenDrilldown;
window.resetDrilldown = resetGoenDrilldown;


// サンプル登録機能
function addDemoSpotRegistration() {
  const demoSpot = {
    spot_id: 'SPOT_' + Date.now().toString(36),
    management_token: 'tok_' + Math.random().toString(36).substring(2, 10),
    name: '那須ハイランド温泉リゾート（サンプル登録）',
    category: '温泉リゾート・ホテル',
    address: '栃木県那須郡那須町高久乙3375',
    experience: '源泉掛け流しの露天風呂と、地元那須の採れたて野菜を使った極上ディナーが楽しめるリゾートです。',
    official_url: 'https://example.com/nasu-resort',
    registered_at: new Date().toISOString(),
    network_status: 'ACTIVE',
    category_type: 'STORE_NOMINATED',
    is_video_ready: true,
    private_info: {
      contact_person_name: '佐藤 健一',
      contact_person_role: '総支配人',
      contact_email: 'sato@example.com',
      contact_phone: '0287-78-0000'
    },
    assets: [
      {
        asset_id: 'AST_' + Math.random().toString(36).substring(2, 8),
        original_name: '露天風呂_展望.jpg',
        caption: '夕暮れ時の露天風呂からの絶景パノラマビュー',
        dataUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200"><rect width="300" height="200" fill="%230052cc"/><text x="150" y="95" font-size="16" fill="%23ffffff" font-family="sans-serif" text-anchor="middle" font-weight="bold">露天風呂 展望写真</text><text x="150" y="125" font-size="12" fill="%23b3d4ff" font-family="sans-serif" text-anchor="middle">公式提供写真 (高解像度)</text></svg>'
      },
      {
        asset_id: 'AST_' + Math.random().toString(36).substring(2, 8),
        original_name: 'レストラン料理.jpg',
        caption: '地元那須和牛と旬の高原野菜コース',
        dataUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200"><rect width="300" height="200" fill="%23ff5630"/><text x="150" y="95" font-size="16" fill="%23ffffff" font-family="sans-serif" text-anchor="middle" font-weight="bold">那須和牛ディナー</text><text x="150" y="125" font-size="12" fill="%23ffebe6" font-family="sans-serif" text-anchor="middle">料理写真 (高解像度)</text></svg>'
      }
    ]
  };

  const spots = getLocalSpotRegistrations();
  spots.unshift(demoSpot);
  saveLocalSpotRegistrations(spots);

  // 自動的にそのスポットの県とエリアを選択して表示
  currentDrillPref = '栃木県';
  currentDrillArea = '那須郡那須町';
  currentDrillSpotId = demoSpot.spot_id;

  renderLocalRegisteredSpotsSection();
  loadGoenSpotsFromApi();
  alert('サンプル紹介先店舗「' + demoSpot.name + '」を栃木県那須郡那須町に登録しました！');
}
window.addDemoSpotRegistration = addDemoSpotRegistration;

function approveLocalSpot(spotId) {
  let spots = getLocalSpotRegistrations();
  const target = spots.find(s => s.spot_id === spotId);
  if (!target) return;
  if (!confirm('「' + target.name + '」を紹介協力施設として本登録・承認しますか？\n承認すると、提携店舗が選定できる紹介可能施設一覧に正式反映されます。')) return;

  target.category_type = 'COOPERATIVE_SPOT';
  target.network_status = 'ACTIVE';
  target.is_video_ready = true;
  target.is_approved = true;
  target.approved_at = new Date().toISOString();
  saveLocalSpotRegistrations(spots);

  // 承認完了後、必ず全件一覧トップが見えるようにドリルダウンをリセット
  currentDrillPref = null;
  currentDrillArea = null;
  currentDrillSpotId = null;

  renderLocalRegisteredSpotsSection();
  if (typeof loadGoenSpotsFromApi === 'function') {
    loadGoenSpotsFromApi();
  }
  alert('「' + target.name + '」を紹介協力施設として承認しました！\n登録一覧に【✔ 承認済】として表示されます。');
}
window.approveLocalSpot = approveLocalSpot;

function deleteLocalSpotRegistration(spotId) {
  const spots = getLocalSpotRegistrations();
  const target = spots.find(s => s.spot_id === spotId);
  handleDeleteSpot(spotId, target ? target.name : '');
}
window.deleteLocalSpotRegistration = deleteLocalSpotRegistration;

// ==========================================
// メイン描画関数：都道府県 → 自治体 → 店舗の階層表示
// ==========================================
function renderLocalRegisteredSpotsSection() {
  const container = document.getElementById('local-spot-registrations-container');
  const badgeEl = document.getElementById('badge-spot-registrations');
  let spots = getLocalSpotRegistrations();

  // 自動復旧は無効化（データ削除に対応）

  if (badgeEl) badgeEl.textContent = spots.length.toString();
  if (!container) return;

  // 都道府県別の登録件数を集計
  const prefCounts = {};
  spots.forEach(s => {
    const { pref } = extractPrefAndArea(s.address);
    prefCounts[pref] = (prefCounts[pref] || 0) + 1;
  });

  // 🌟 上部コントロールバー（1000件規模でも画面を埋め尽くさず、都道府県・自治体ドリルダウンで快適検索）
  let html = `
    <div style="background: #ffffff; border: 1px solid #cce0ff; border-radius: 8px; padding: 12px 18px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; box-shadow: 0 1px 4px rgba(0,82,204,0.06);">
      <div style="display: flex; align-items: center; gap: 10px;">
        <span style="font-size: 16px;">🗾</span>
        <div>
          <strong style="color: #0747a6; font-size: 14px;">全国登録総数: ${spots.length} 件</strong>
          <span style="font-size: 11.5px; color: #5e6c84; margin-left: 8px;">（県を押す ＞ 自治体を押す と該当店舗が表示されます）</span>
        </div>
      </div>
      <div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center;">
        <button class="btn btn-primary btn-sm" onclick="forceFullSyncWithPcMaster()" style="font-weight: 800; background: #10b981; color: #fff; border: none; font-size: 11.5px;">📲 PCと同期</button>
        <button class="btn btn-warning btn-sm" onclick="openNewSpotModal()" style="font-weight: 700; background: #ffab00; color: #172b4d; border: none; font-size: 11.5px;">＋ 新規登録</button>
        <button class="btn btn-secondary btn-sm" onclick="fetchSpotsFromCloud()" style="font-size: 11.5px;">🔄 クラウド最新取得</button>
        <button class="btn btn-danger btn-sm" onclick="clearAllGoenNetworkData()" style="font-size: 11px; padding: 2px 8px;">🗑️ 全件削除</button>
      </div>
    </div>
  `;

  // パンくずリスト HTML
  let breadcrumbHtml = `
    <div style="display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; margin-bottom: 16px; padding: 10px 14px; background: #eef2f9; border-radius: 8px; flex-wrap: wrap;">
      <span style="cursor: pointer; color: ${!currentDrillPref ? '#0052cc' : '#42526e'};" onclick="resetGoenDrilldown('all')">
        🗾 日本全国 (47都道府県)
      </span>
  `;

  if (currentDrillPref) {
    breadcrumbHtml += `
      <span style="color: #8993a4;">＞</span>
      <span style="cursor: pointer; color: ${!currentDrillArea ? '#0052cc' : '#42526e'};" onclick="resetGoenDrilldown('pref')">
        ${escapeHtml(currentDrillPref)} (${prefCounts[currentDrillPref] || 0}件)
      </span>
    `;
  }

  if (currentDrillArea) {
    breadcrumbHtml += `
      <span style="color: #8993a4;">＞</span>
      <span style="cursor: pointer; color: ${!currentDrillSpotId ? '#0052cc' : '#42526e'};" onclick="resetGoenDrilldown('area')">
        📍 ${escapeHtml(currentDrillArea)}
      </span>
    `;
  }

  if (currentDrillSpotId) {
    const selectedSpot = spots.find(s => s.spot_id === currentDrillSpotId);
    if (selectedSpot) {
      breadcrumbHtml += `
        <span style="color: #8993a4;">＞</span>
        <span style="color: #0747a6; font-weight: 800;">
          🏢 ${escapeHtml(selectedSpot.name)}
        </span>
      `;
    }
  }

  breadcrumbHtml += '</div>';

  // ========================================================
  // ステップ①：都道府県が未選択の場合（47都道府県を地方別に表示）
  // ========================================================
  if (!currentDrillPref) {
    html += breadcrumbHtml;
    html += `
      <div style="margin-bottom: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; flex-wrap: wrap; gap: 8px;">
          <div>
            <h4 style="margin: 0; font-size: 15px; font-weight: 800; color: #172b4d;">
              🗾 都道府県から絞り込み検索
            </h4>
            <span style="font-size: 12px; color: #5e6c84;">都道府県をクリックすると、その県内の自治体一覧へドリルダウンします。</span>
          </div>
          <div style="display: flex; gap: 8px;">
            <button class="btn btn-danger btn-sm" style="font-size: 11px;" onclick="clearAllGoenNetworkData()">
              🗑️ 全件削除 (初期化)
            </button>
          </div>
        </div>

        <div style="display: flex; flex-direction: column; gap: 14px;">
    `;

    JAPAN_PREFECTURES_TREE.forEach(r => {
      html += `
        <div style="background: #fafbfc; border: 1px solid #dfe1e6; border-radius: 8px; padding: 12px 14px;">
          <div style="font-size: 13px; font-weight: 800; color: #344563; margin-bottom: 8px; display: flex; align-items: center; gap: 6px;">
            <span>📍</span> <span>${r.region}</span>
          </div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
      `;

      r.prefs.forEach(p => {
        const count = prefCounts[p] || 0;
        const hasData = count > 0;
        html += `
          <button onclick="selectGoenDrillPref('${p}')" 
                  style="padding: 7px 12px; border-radius: 6px; font-size: 13px; font-weight: ${hasData ? '800' : '600'}; border: 1px solid ${hasData ? '#0052cc' : '#c1c7d0'}; background: ${hasData ? '#0052cc' : '#fff'}; color: ${hasData ? '#fff' : '#172b4d'}; cursor: pointer; display: flex; align-items: center; gap: 6px; transition: all 0.15s;">
            <span>${p}</span>
            <span style="font-size: 11px; padding: 1px 6px; border-radius: 999px; background: ${hasData ? '#ffffff' : '#ebecf0'}; color: ${hasData ? '#0052cc' : '#5e6c84'}; font-weight: 700;">
              ${count}
            </span>
          </button>
        `;
      });

      html += `
          </div>
        </div>
      `;
    });

    // その他・未分類がある場合も表示
    const otherCount = prefCounts['その他・未分類'] || 0;
    if (otherCount > 0) {
      html += `
        <div style="background: #fff8f5; border: 1px solid #ffbdad; border-radius: 8px; padding: 12px 14px;">
          <div style="font-size: 13px; font-weight: 800; color: #bf2600; margin-bottom: 8px; display: flex; align-items: center; gap: 6px;">
            <span>⚠️</span> <span>県名未特定・その他</span>
          </div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            <button onclick="selectGoenDrillPref('その他・未分類')" 
                    style="padding: 7px 12px; border-radius: 6px; font-size: 13px; font-weight: 800; border: 1px solid #de350b; background: #de350b; color: #fff; cursor: pointer; display: flex; align-items: center; gap: 6px;">
              <span>その他・未分類</span>
              <span style="font-size: 11px; padding: 1px 6px; border-radius: 999px; background: #fff; color: #de350b; font-weight: 700;">
                ${otherCount}
              </span>
            </button>
          </div>
        </div>
      `;
    }

    html += `
        </div>
      </div>
    `;

    container.innerHTML = html;
    return;
  }

  // ========================================================
  // ステップ②：自治体（市区町村）が未選択の場合（県内の自治体一覧を表示）
  // ========================================================
  const prefSpots = spots.filter(s => {
    const { pref } = extractPrefAndArea(s.address);
    return pref === currentDrillPref;
  });

  if (currentDrillPref && !currentDrillArea) {
    let html = breadcrumbHtml;

    // 県内のエリアを集計
    const areaCounts = {};
    prefSpots.forEach(s => {
      const { area } = extractPrefAndArea(s.address);
      areaCounts[area] = (areaCounts[area] || 0) + 1;
    });

    const areaList = Object.keys(areaCounts).sort((a, b) => a.localeCompare(b, 'ja'));

    html += `
      <div style="margin-bottom: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; flex-wrap: wrap; gap: 8px;">
          <div>
            <h4 style="margin: 0; font-size: 15px; font-weight: 800; color: #172b4d;">
              📍 ステップ②：【${escapeHtml(currentDrillPref)}】の自治体（市区町村）を選択してください
            </h4>
            <span style="font-size: 12px; color: #5e6c84;">自治体をクリックすると、その自治体に登録された店舗一覧が表示されます。</span>
          </div>
          <button class="btn btn-secondary btn-sm" onclick="resetGoenDrilldown('all')">
            ← 都道府県一覧に戻る
          </button>
        </div>
    `;

    if (prefSpots.length === 0) {
      html += `
        <div style="text-align: center; padding: 32px 20px; background: #fafbfc; border-radius: 8px; border: 1px dashed #c1c7d0;">
          <div style="font-size: 32px; margin-bottom: 8px;">📂</div>
          <strong style="color: #172b4d; font-size: 14px; display: block; margin-bottom: 4px;">${escapeHtml(currentDrillPref)} に登録された紹介先企業・店舗はまだありません</strong>
          <p style="font-size: 12px; color: #5e6c84; margin-bottom: 14px;">
            提携店からの案内URL（spot/）経由で登録されるか、新規登録フォームから追加できます。
          </p>
          <div style="display: flex; gap: 8px; justify-content: center;">
            <a href="../spot/" target="_blank" class="btn btn-primary btn-sm" style="text-decoration:none; font-weight:700;">
              ＋ ${escapeHtml(currentDrillPref)} の紹介先を新規登録 ↗
            </a>
            <button class="btn btn-secondary btn-sm" onclick="resetGoenDrilldown('all')">
              他の都道府県を見る
            </button>
          </div>
        </div>
      `;
    } else {
      html += `
        <div style="display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 16px;">

      `;

      areaList.forEach(a => {
        html += `
          <button onclick="selectGoenDrillArea('${a}')" 
                  style="padding: 10px 16px; border-radius: 8px; font-size: 14px; font-weight: 700; border: 1px solid #dfe1e6; background: #fff; color: #172b4d; cursor: pointer; display: flex; align-items: center; gap: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
            <span>📍 ${escapeHtml(a)}</span>
            <span style="background: #ebecf0; color: #172b4d; font-size: 11px; padding: 2px 7px; border-radius: 999px;">${areaCounts[a]}件</span>
          </button>
        `;
      });

      html += '</div>';
    }

    html += '</div>';
    container.innerHTML = html;
    return;
  }

  // ========================================================
  // ステップ③：施設名が未選択の場合（該当エリアの施設名一覧を表示）
  // ========================================================
  const targetSpots = prefSpots.filter(s => {
    const { area } = extractPrefAndArea(s.address);
    return area === currentDrillArea;
  });

  if (currentDrillPref && currentDrillArea && !currentDrillSpotId) {
    let html = breadcrumbHtml;
    html += `
      <div style="margin-bottom: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; flex-wrap: wrap; gap: 8px;">
          <div>
            <h4 style="margin: 0; font-size: 15px; font-weight: 800; color: #172b4d;">
              🏢 ステップ③：施設名をクリックしてデータを開く
            </h4>
            <span style="font-size: 12px; color: #5e6c84;">確認したい施設名をクリックすると、写真素材・担当者・見どころ詳細が表示されます。</span>
          </div>
          <button class="btn btn-secondary btn-sm" onclick="resetGoenDrilldown('pref')">
            ← 自治体選択に戻る
          </button>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 12px;">
    `;

    targetSpots.forEach(s => {
      const isApproved = s.category_type === 'COOPERATIVE_SPOT';
      const priv = s.private_info || {};
      const contactPerson = priv.contact_person_name || s.contact_person_name || '';
      const email = priv.contact_email || s.contact_email || '';
      const phone = priv.contact_phone || s.contact_phone || '';
      const spotKey = escapeHtml(s.spot_id || s.id || s.name || '');

      html += `
        <div style="background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 14px 16px; display: flex; flex-direction: column; justify-content: space-between; transition: all 0.2s; box-shadow: 0 1px 4px rgba(0,0,0,0.05);">
          <div>
            <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 6px;">
              <strong style="font-size: 15px; color: #0747a6; cursor: pointer; line-height: 1.3;" data-goen-detail-id="${spotKey}" onclick="openSpotDetailModal('${spotKey}'); return false;" title="クリックして詳細を表示">
                🏢 ${escapeHtml(s.name)}
              </strong>
              <div style="display: flex; gap: 4px; align-items: center; flex-wrap: wrap;">
                ${s.want_partnership_info ? '<span class="badge" style="background: #ffebe6; color: #bf2600; font-size: 10px; font-weight: 700; border: 1px solid #ffbdad;">🔥 通常参加希望</span>' : ''}
                <span style="font-size: 10px; padding: 2px 6px; border-radius: 4px; font-weight: 700; white-space: nowrap; ${isApproved ? 'background:#e3fcef; color:#006644;' : 'background:#fffae6; color:#974f0c;'}">
                  ${isApproved ? '✔ 承認済' : '⏳ 審査待ち'}
                </span>
              </div>
            </div>

            <div style="font-size: 12px; color: #42526e; margin-bottom: 4px;">
              <span style="background: #ebecf0; padding: 1px 6px; border-radius: 3px; font-size: 11px; font-weight: 600;">${escapeHtml(s.category || '未設定')}</span>
              <span style="color: #6b778c; margin-left: 6px;">📍 ${escapeHtml(s.address)}</span>
            </div>

            ${contactPerson ? `<div style="font-size: 11.5px; color: #1e293b; margin-bottom: 6px; font-weight: 600;">👤 担当: ${escapeHtml(contactPerson)} ${phone ? `(${escapeHtml(phone)})` : ''}</div>` : ''}

            <!-- 📸 1. 店舗の正面画像 ＆ 2. 動画の画像（2つに分けて表示） -->
            ${(() => {
              const resolvePhotoSrc = (val) => {
                if (!val) return '';
                if (window.GoenSpotPhotos && typeof window.GoenSpotPhotos.source === 'function') {
                  return window.GoenSpotPhotos.source(val) || '';
                }
                if (typeof val === 'string') return val;
                return val.dataUrl || val.url || val.data_url || val.src || '';
              };
              const infoObj = s.info || {};
              const entranceLandscape = resolvePhotoSrc(s.map_entrance_photo || infoObj.map_entrance_photo);
              const entrancePortrait = resolvePhotoSrc(s.map_entrance_photo_portrait || infoObj.map_entrance_photo_portrait);
              const entranceList = [
                entranceLandscape ? { label: '横16:9', src: entranceLandscape } : null,
                entrancePortrait ? { label: '縦9:16', src: entrancePortrait } : null
              ].filter(Boolean);

              const spotPhotoSource = (Array.isArray(s.assets) && s.assets.length > 0) ? s.assets : ((Array.isArray(s.images) && s.images.length > 0) ? s.images : ((Array.isArray(s.photos) && s.photos.length > 0) ? s.photos : []));
              const cleanAssets = spotPhotoSource.filter(a => {
                if (!a) return false;
                const aid = String(a.asset_id || '');
                const aname = String(a.original_name || a.fileName || a.name || a.caption || '');
                const asrc = String(a.dataUrl || a.url || (typeof a === 'string' ? a : ''));
                if (aid === 'AST_SUCCESS_01' || aid === 'AST_SUCCESS_02') return false;
                if (aname.includes('サクセス研究社_オフィス') || aname.includes('サクセス研究社_コンサルティング')) return false;
                if (asrc.includes('サクセス研究社') || asrc.includes('個別ビジネス相談')) return false;
                return true;
              });

              const entranceHtml = (entranceList.length > 0) ? `
                <div style="background: #f0fdf4; border: 1.5px solid #86efac; border-radius: 6px; padding: 6px 10px; margin: 6px 0 4px; display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                  <div style="display: flex; align-items: center; gap: 6px; overflow: hidden;">
                    <span style="font-size: 11px; font-weight: 700; color: #166534; background: #dcfce7; padding: 2px 7px; border-radius: 4px; white-space: nowrap;">🏠 1. 店舗の正面画像：登録済（${entranceList.map(e => e.label).join('・')}）</span>
                    <div style="display: flex; gap: 5px; overflow-x: auto;">
                      ${entranceList.map(ent => `<img src="${escapeHtml(ent.src)}" style="width: 32px; height: 26px; object-fit: cover; border-radius: 4px; border: 1px solid #86efac; cursor: pointer;" onclick="openSpotDetailModal('${spotKey}'); return false;" title="店舗の正面画像（${ent.label}）をクリックして確認">`).join('')}
                    </div>
                  </div>
                  <button type="button" class="btn btn-sm btn-secondary" style="font-size: 10.5px; padding: 2px 6px; white-space: nowrap;" onclick="openSpotDetailModal('${spotKey}'); return false;">確認</button>
                </div>
              ` : `
                <div style="background: #fff7ed; border: 1.5px dashed #f97316; border-radius: 6px; padding: 6px 10px; margin: 6px 0 4px; font-size: 11.5px; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
                  <span style="color: #c2410c; font-weight: 700; display: flex; align-items: center; gap: 4px;">
                    <span>⚠️</span> <span>1. 店舗の正面画像：未登録</span>
                  </span>
                  <button type="button" class="btn btn-sm" style="background: #ea580c; color: #fff; font-weight: 800; padding: 3px 10px; font-size: 11px; border: none; border-radius: 4px; cursor: pointer; white-space: nowrap;" onclick="openSpotDetailModal('${spotKey}'); return false;">
                    詳細で確認・登録
                  </button>
                </div>
              `;

              const videoPhotoHtml = (cleanAssets.length > 0) ? `
                <div style="background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 6px; padding: 6px 10px; margin: 4px 0 6px; display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                  <div style="display: flex; align-items: center; gap: 6px; overflow: hidden;">
                    <span style="font-size: 11px; font-weight: 700; color: #006644; background: #e3fcef; padding: 2px 7px; border-radius: 4px; white-space: nowrap;">🎬 2. 動画の画像：登録済 ${cleanAssets.length}枚</span>
                    <div style="display: flex; gap: 5px; overflow-x: auto;">
                      ${cleanAssets.slice(0, 5).map(ast => {
                        const src = typeof ast === 'string' ? ast : (ast.dataUrl || ast.url || '');
                        return src ? `<img src="${escapeHtml(src)}" style="width: 32px; height: 26px; object-fit: cover; border-radius: 4px; border: 1px solid #cbd5e1; cursor: pointer;" onclick="openSpotDetailModal('${spotKey}'); return false;" title="クリックして確認・管理">` : `
                          <div style="width: 32px; height: 26px; background: #e0f2fe; border: 1px solid #93c5fd; border-radius: 4px; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; cursor: pointer;" onclick="openSpotDetailModal('${spotKey}'); return false;">🖼️</div>
                        `;
                      }).join('')}
                    </div>
                  </div>
                  <div style="display: flex; gap: 4px; align-items: center;">
                    <label class="btn btn-sm" style="background: #0284c7; color: #fff; font-weight: 700; padding: 2px 8px; font-size: 10.5px; border-radius: 4px; cursor: pointer; white-space: nowrap; margin: 0; display: inline-flex; align-items: center; gap: 2px;">
                      <span>＋追加</span>
                      <input type="file" accept="image/*" multiple style="display: none;" onchange="window.handleSpotPhotoUpload('${spotKey}', event)">
                    </label>
                    <button type="button" class="btn btn-sm btn-secondary" style="font-size: 10.5px; padding: 2px 6px; white-space: nowrap;" onclick="openSpotDetailModal('${spotKey}'); return false;">詳細</button>
                  </div>
                </div>
              ` : `
                <div style="background: #fff7ed; border: 1.5px dashed #f97316; border-radius: 6px; padding: 6px 10px; margin: 4px 0 6px; font-size: 11.5px; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
                  <span style="color: #c2410c; font-weight: 700; display: flex; align-items: center; gap: 4px;">
                    <span>⚠️</span> <span>2. 動画の画像：未登録</span>
                  </span>
                  <label class="btn btn-sm" style="background: #ea580c; color: #fff; font-weight: 800; padding: 3px 10px; font-size: 11px; border: none; border-radius: 4px; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; margin: 0;">
                    <span>📸 動画画像を登録</span>
                    <input type="file" accept="image/*" multiple style="display: none;" onchange="window.handleSpotPhotoUpload('${spotKey}', event)">
                  </label>
                </div>
              `;

              return entranceHtml + videoPhotoHtml;
            })()}

            <!-- 📧 メールアドレス -->
            ${email ? `
              <div style="background: #eef2ff; border: 1.5px solid #818cf8; border-radius: 6px; padding: 7px 10px; margin: 8px 0; font-size: 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                <span style="color: #312e81; font-weight: 700; word-break: break-all; display: flex; align-items: center; gap: 4px;">
                  <span>📧</span> <span>${escapeHtml(email)}</span>
                </span>
                <button class="btn btn-sm" style="background: #4f46e5; color: #fff; font-weight: 800; padding: 4px 10px; font-size: 11px; border: none; border-radius: 4px; cursor: pointer; white-space: nowrap;" onclick="sendEmailToSpot('${s.spot_id}', 'REGISTRATION_COMPLETE')">
                  ✉️ メール作成
                </button>
              </div>
            ` : ''}
          </div>

          <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid #ebecf0; padding-top: 10px; margin-top: 8px;">
            <span style="font-size: 11px; color: #0052cc; font-weight: 700; display: flex; align-items: center; gap: 4px;">
              <span>🌐</span> 公式URL連携済（AI抽出）
            </span>
            <div style="display: flex; gap: 6px; align-items: center;">
              <button type="button" class="btn btn-primary btn-sm" data-goen-detail-id="${spotKey}" style="font-size: 11px; padding: 3px 8px; cursor: pointer;" onclick="openSpotDetailModal('${spotKey}'); return false;">
                詳細 ↗
              </button>
              ${!isApproved ? `
                <button class="btn btn-success btn-sm" style="font-size: 11px; padding: 3px 8px;" onclick="approveLocalSpot('${s.spot_id}')">
                  承認
                </button>
              ` : `
                <span style="font-size: 11px; color: #006644; font-weight: 700; padding: 2px 4px;">✔ 承認済</span>
              `}
              <button class="btn btn-danger btn-sm" style="font-size: 11px; padding: 3px 6px;" onclick="deleteLocalSpotRegistration('${s.spot_id}')">
                削除
              </button>
            </div>
          </div>
        </div>
      `;
    });

    html += `
        </div>
      </div>
    `;
    container.innerHTML = html;
    return;
  }

  // ========================================================
  // ステップ④：施設名が選択された場合（詳細データ・担当者を表示）
  // ========================================================
  const selectedSpot = spots.find(s => s.spot_id === currentDrillSpotId);
  if (!selectedSpot) {
    currentDrillSpotId = null;
    renderLocalRegisteredSpotsSection();
    return;
  }

  const s = selectedSpot;
  const priv = s.private_info || {};
  const dateStr = new Date(s.registered_at || s.created_at || Date.now()).toLocaleString('ja-JP', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
  });
  const reviewUrl = `../spot/review.html?token=${encodeURIComponent(s.management_token || s.spot_id)}`;
  const stopUrl = `../spot/stop.html?token=${encodeURIComponent(s.management_token || s.spot_id)}`;
  const isApproved = s.category_type === 'COOPERATIVE_SPOT';

  html += breadcrumbHtml;
  html += `
    <div style="margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
      <h4 style="margin: 0; font-size: 16px; font-weight: 800; color: #172b4d;">
        ✨ ステップ④：【${escapeHtml(s.name)}】の登録データ・担当者連絡先
      </h4>
      <button class="btn btn-secondary btn-sm" onclick="resetGoenDrilldown('area')">
        ← 施設名一覧に戻る
      </button>
    </div>

    <div style="background: #fff; border: 2px solid #0052cc; border-radius: 10px; padding: 20px; box-shadow: 0 4px 14px rgba(0,82,204,0.08);">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 14px; flex-wrap: wrap; gap: 10px;">
        <div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <h3 style="font-size: 20px; font-weight: 800; color: #0747a6; margin: 0;">${escapeHtml(s.name)}</h3>
            <span class="badge ${isApproved ? 'badge-success' : 'badge-warning'}" style="font-size: 12px; padding: 3px 8px;">
              ${isApproved ? '✔ 紹介協力施設 (承認済)' : '📩 紹介先登録 (推薦候補)'}
            </span>
          </div>
          <small style="color: #6b778c; font-size: 12px;">施設ID: <code>${s.spot_id}</code> ｜ 登録日時: ${dateStr}</small>
        </div>

        <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
          <a href="${reviewUrl}" target="_blank" class="btn btn-secondary btn-sm" style="font-size: 12px; font-weight: 800; color: #15803d; border-color: #86efac; background: #f0fdf4; text-decoration: none; display: inline-flex; align-items: center; gap: 4px;">
            <span>🎬</span> <span>完成動画の確認画面を開く ↗</span>
          </a>
          <a href="${stopUrl}" target="_blank" class="btn btn-secondary btn-sm" style="font-size: 12px; font-weight: 700; color: #e11d48; border-color: #fca5a5; background: #fff5f5; text-decoration: none; display: inline-flex; align-items: center; gap: 4px;">
            <span>🛑</span> <span>紹介動画の掲載停止 ↗</span>
          </a>
          <!-- 📧 メール送信ボタン（紹介企業・店舗は管理ページに興味がないため、連絡はすべてメールで直接送る） -->
          <div style="position: relative; display: inline-block;">
            <button class="btn btn-primary btn-sm" style="font-size: 12px; font-weight: 800; background: #0052cc; border-color: #0052cc; display: flex; align-items: center; gap: 6px;" onclick="toggleEmailDropdown('${s.spot_id}')">
              <span>📧</span> <span>メッセージをメールで送る ▾</span>
            </button>
            <div id="email-dropdown-${s.spot_id}" style="display: none; position: absolute; right: 0; top: 100%; margin-top: 4px; background: #fff; border: 1px solid #dfe1e6; border-radius: 8px; box-shadow: 0 4px 16px rgba(0,0,0,0.18); z-index: 1000; min-width: 270px; padding: 6px 0;">
              <a href="javascript:void(0)" onclick="sendEmailToSpot('${s.spot_id}', 'REGISTRATION_COMPLETE')" style="display: block; padding: 10px 14px; font-size: 12px; color: #172b4d; text-decoration: none; border-bottom: 1px solid #f4f5f7;">
                ✉️ <strong>受付完了メールを作成</strong><br><small style="color:#6b778c;">管理画面不要・進捗メール通知</small>
              </a>
              <a href="javascript:void(0)" onclick="sendEmailToSpot('${s.spot_id}', 'PARTNERSHIP_OFFER')" style="display: block; padding: 10px 14px; font-size: 12px; color: #b01b4c; font-weight: 700; text-decoration: none; border-bottom: 1px solid #f4f5f7;">
                🎀 <strong>通常導入の案内メールを作成</strong><br><small style="color:#90113c; font-weight:normal;">等身大パネル・物販回収モデル</small>
              </a>
              <a href="javascript:void(0)" onclick="sendEmailToSpot('${s.spot_id}', 'PUBLICATION_NOTICE')" style="display: block; padding: 10px 14px; font-size: 12px; color: #00875a; font-weight: 700; text-decoration: none; border-bottom: 1px solid #f4f5f7;">
                🎬 <strong>動画公開のご報告メールを作成</strong><br><small style="color:#00875a; font-weight:normal;">SNS公開URL＆成果共有</small>
              </a>
              <a href="javascript:void(0)" onclick="openContactTaskModal('${s.spot_id}')" style="display: block; padding: 10px 14px; font-size: 11px; color: #0747a6; text-decoration: none; background: #f0f7ff;">
                ⚡ 外部送信チャネル（Amazon SES / LINE）管理
              </a>
            </div>
          </div>
          ${!isApproved ? `
            <button class="btn btn-success btn-sm" style="font-size: 12px; font-weight: 700;" onclick="approveLocalSpot('${s.spot_id}')">
              ✔ 紹介協力施設として承認
            </button>
          ` : '<span style="font-size: 12px; color: #36b37e; font-weight: 700;">✔ 承認済・紹介可能</span>'}
          <button class="btn btn-danger btn-sm" style="font-size: 12px;" onclick="deleteLocalSpotRegistration('${s.spot_id}')">
            削除
          </button>
        </div>
      </div>

      ${s.want_partnership_info ? `
        <div style="background: linear-gradient(135deg, #fff5f7 0%, #ffeef2 100%); border: 2px solid #e89ba9; border-radius: 8px; padding: 14px 16px; margin-bottom: 16px;">
          <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
            <div>
              <span style="font-size: 18px;">🔥</span>
              <strong style="color: #90113c; font-size: 14px;">【通常導入の案内希望】等身大パネル・専属キャラ・月4本動画の資料を希望されています！</strong>
              <p style="margin: 4px 0 0; font-size: 12px; color: #555;">登録時に「自店での通常導入（物販回収モデル）の詳しい案内・資料を希望する」にチェックが入っています。メールでご案内をお送りしてください。</p>
            </div>
            <button class="btn btn-primary btn-sm" style="background: #b01b4c; border-color: #b01b4c; font-weight: 800; padding: 8px 16px;" onclick="sendEmailToSpot('${s.spot_id}', 'PARTNERSHIP_OFFER')">
              📧 通常導入の案内メールを作成
            </button>
          </div>
        </div>
      ` : ''}
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; margin-bottom: 16px;">
        <div style="background: #fafbfc; border: 1px solid #dfe1e6; border-radius: 8px; padding: 14px; font-size: 13px; line-height: 1.6;">
          <div style="font-weight: 800; color: #172b4d; margin-bottom: 6px; border-bottom: 1px solid #ebecf0; padding-bottom: 4px;">
            📍 基本情報・体験見どころ
          </div>
          <div><strong>業種区分:</strong> ${escapeHtml(s.category)}</div>
          <div><strong>所在地:</strong> ${escapeHtml(s.address)}</div>
          ${s.official_url ? `<div><strong>公式サイト:</strong> <a href="${escapeHtml(s.official_url)}" target="_blank" style="color:#0052cc;">${escapeHtml(s.official_url)} ↗</a></div>` : ''}
          <div style="margin-top: 8px;">
            <strong>体験・おすすめポイント:</strong>
            <p style="margin: 4px 0 0; color: #333; background: #fff; border: 1px solid #dfe1e6; border-radius: 6px; padding: 8px 10px;">
              ${escapeHtml(s.experience || '未登録')}
            </p>
          </div>
        </div>

        <div style="background: #f8fafc; border: 1px solid #dfe1e6; border-radius: 8px; padding: 14px; font-size: 13px; line-height: 1.6;">
          <div style="font-weight: 800; color: #172b4d; margin-bottom: 6px; border-bottom: 1px solid #ebecf0; padding-bottom: 4px;">
            👤 担当者・非公開連絡先
          </div>
          <div><strong>担当者名:</strong> ${escapeHtml(priv.contact_person_name || s.contact_person_name || '-')}</div>
          <div><strong>役職・部署:</strong> ${escapeHtml(priv.contact_person_role || s.contact_person_role || '-')}</div>
          <div><strong>Email:</strong> <a href="mailto:${escapeHtml(priv.contact_email || s.contact_email || '')}" style="color:#0052cc; font-weight: 600;">${escapeHtml(priv.contact_email || s.contact_email || '-')}</a></div>
          <div><strong>電話番号:</strong> ${escapeHtml(priv.contact_phone || s.contact_phone || '未入力')}</div>
          <small style="color: #6b778c; margin-top: 6px; display: block;">※連絡先情報は公開ページ（ポータル・LP）には非表示の安全設計です。</small>
        </div>
      </div>

      <!-- 🌐 公式URL・各種SNSリンク連携（ゼロ工数 AI素材抽出元） -->
      <div style="background: #f0f7ff; border: 1px solid #b3d4ff; border-radius: 8px; padding: 16px; margin-bottom: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; flex-wrap: wrap; gap: 6px;">
          <div style="font-size: 14px; font-weight: 800; color: #0747a6; display: flex; align-items: center; gap: 6px;">
            <span>🌐</span> 提供された公式URL・SNS（AI自動抽出モデル）
          </div>
          <span style="font-size: 11px; background: #e3fcef; color: #006644; padding: 2px 8px; border-radius: 999px; font-weight: 700;">ゼロ工数・写真手動提出不要</span>
        </div>
        <p style="font-size: 12px; color: #42526e; margin: 0 0 12px; line-height: 1.5;">
          入力された以下のURLから、AIが写真・メニュー・口コミ・おすすめポイントを自動抽出して動画制作（月4本）に反映します。
        </p>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 10px; font-size: 12px;">
          <div style="background: #fff; padding: 8px 12px; border-radius: 6px; border: 1px solid #dfe1e6;">
            <strong>🌐 公式ホームページ:</strong><br>
            ${s.official_url ? `<a href="${escapeHtml(s.official_url)}" target="_blank" style="color: #0052cc; word-break: break-all;">${escapeHtml(s.official_url)} ↗</a>` : '<span style="color:#8993a4;">未登録</span>'}
          </div>
          <div style="background: #fff; padding: 8px 12px; border-radius: 6px; border: 1px solid #dfe1e6;">
            <strong>🗺️ Googleマップ:</strong><br>
            ${s.google_maps_url ? `<a href="${escapeHtml(s.google_maps_url)}" target="_blank" style="color: #0052cc; word-break: break-all;">${escapeHtml(s.google_maps_url)} ↗</a>` : '<span style="color:#8993a4;">未登録</span>'}
          </div>
          <div style="background: #fff; padding: 8px 12px; border-radius: 6px; border: 1px solid #dfe1e6;">
            <strong>📷 公式Instagram:</strong><br>
            ${s.instagram_url ? `<a href="${escapeHtml(s.instagram_url)}" target="_blank" style="color: #0052cc; word-break: break-all;">${escapeHtml(s.instagram_url)} ↗</a>` : '<span style="color:#8993a4;">未登録</span>'}
          </div>
          <div style="background: #fff; padding: 8px 12px; border-radius: 6px; border: 1px solid #dfe1e6;">
            <strong>🐦 公式X (旧Twitter):</strong><br>
            ${s.x_url ? `<a href="${escapeHtml(s.x_url)}" target="_blank" style="color: #0052cc; word-break: break-all;">${escapeHtml(s.x_url)} ↗</a>` : '<span style="color:#8993a4;">未登録</span>'}
          </div>
          <div style="background: #fff; padding: 8px 12px; border-radius: 6px; border: 1px solid #dfe1e6;">
            <strong>🎵 公式TikTok:</strong><br>
            ${s.tiktok_url ? `<a href="${escapeHtml(s.tiktok_url)}" target="_blank" style="color: #0052cc; word-break: break-all;">${escapeHtml(s.tiktok_url)} ↗</a>` : '<span style="color:#8993a4;">未登録</span>'}
          </div>
          <div style="background: #fff; padding: 8px 12px; border-radius: 6px; border: 1px solid #dfe1e6;">
            <strong>📺 公式YouTube:</strong><br>
            ${s.youtube_url ? `<a href="${escapeHtml(s.youtube_url)}" target="_blank" style="color: #0052cc; word-break: break-all;">${escapeHtml(s.youtube_url)} ↗</a>` : '<span style="color:#8993a4;">未登録</span>'}
          </div>
        </div>
      </div>

      <!-- 📸 直接アップロードされた写真素材（任意） -->
      <div style="background: #fafbfc; border: 1px solid #dfe1e6; border-radius: 8px; padding: 14px;">
        <div style="font-size: 14px; font-weight: 800; color: #172b4d; margin-bottom: 10px;">
          📸 直接登録された写真素材 (${assets.length}枚) <span style="font-size: 11px; font-weight: normal; color: #5e6c84;">(任意提供分 / クリックで拡大表示)</span>
        </div>
        <div style="display: flex; gap: 12px; overflow-x: auto; padding-bottom: 8px;">
          ${thumbsHtml}
        </div>
      </div>
    </div>
  `;

  container.innerHTML = html;
}

window.renderLocalRegisteredSpotsSection = renderLocalRegisteredSpotsSection;

// ==========================================
// 紹介先施設 新規登録モーダル (openNewSpotModal)
// ==========================================
function openNewSpotModal() {
  let modalEl = document.getElementById('modal-new-goen-spot');
  if (!modalEl) {
    modalEl = document.createElement('div');
    modalEl.id = 'modal-new-goen-spot';
    modalEl.style.cssText = `
      position: fixed; top: 0; left: 0; right: 0; bottom: 0;
      background: rgba(9, 30, 66, 0.54); z-index: 10000;
      display: flex; align-items: center; justify-content: center;
      padding: 16px; backdrop-filter: blur(2px);
    `;
    modalEl.innerHTML = `
      <div style="background: #fff; border-radius: 12px; width: 100%; max-width: 620px; max-height: 90vh; overflow-y: auto; box-shadow: 0 8px 30px rgba(0,0,0,0.24); padding: 24px; position: relative; box-sizing: border-box;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #ebecf0; padding-bottom: 12px; margin-bottom: 18px;">
          <h3 style="margin: 0; font-size: 18px; font-weight: 800; color: #0747a6; display: flex; align-items: center; gap: 8px;">
            <span>🏢</span> 紹介先企業・店舗の新規登録
          </h3>
          <button type="button" onclick="closeNewSpotModal()" style="border: none; background: transparent; font-size: 22px; cursor: pointer; color: #6b778c; padding: 4px;">✕</button>
        </div>

        <form id="form-new-goen-spot" onsubmit="handleNewSpotSubmit(event)">
          <div style="margin-bottom: 14px;">
            <label style="display: block; font-size: 13px; font-weight: 700; color: #172b4d; margin-bottom: 4px;">
              施設・企業・店舗名 <span style="color: #de350b;">*</span>
            </label>
            <input type="text" id="new-spot-name" required placeholder="例: 那須クラフト珈琲 湯本店" style="width: 100%; padding: 8px 12px; border: 1px solid #dfe1e6; border-radius: 6px; font-size: 14px; box-sizing: border-box;">
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px;">
            <div>
              <label style="display: block; font-size: 13px; font-weight: 700; color: #172b4d; margin-bottom: 4px;">
                業種区分 <span style="color: #de350b;">*</span>
              </label>
              <select id="new-spot-category" required style="width: 100%; padding: 8px 12px; border: 1px solid #dfe1e6; border-radius: 6px; font-size: 13px; box-sizing: border-box;">
                <option value="飲食店・カフェ">飲食店・カフェ</option>
                <option value="温泉・温浴施設">温泉・温浴施設</option>
                <option value="宿泊・ホテル・旅館">宿泊・ホテル・旅館</option>
                <option value="観光・レジャー施設">観光・レジャー施設</option>
                <option value="特産品・ショップ・土産">特産品・ショップ・土産</option>
                <option value="寺社仏閣・文化財">寺社仏閣・文化財</option>
                <option value="その他サービス">その他サービス</option>
              </select>
            </div>
            <div>
              <label style="display: block; font-size: 13px; font-weight: 700; color: #172b4d; margin-bottom: 4px;">
                所在地（住所） <span style="color: #de350b;">*</span>
              </label>
              <input type="text" id="new-spot-address" required placeholder="例: 栃木県那須郡那須町湯本123" style="width: 100%; padding: 8px 12px; border: 1px solid #dfe1e6; border-radius: 6px; font-size: 13px; box-sizing: border-box;">
            </div>
          </div>

          <div style="margin-bottom: 14px;">
            <label style="display: block; font-size: 13px; font-weight: 700; color: #172b4d; margin-bottom: 4px;">
              体験内容・おすすめポイント（見どころ）
            </label>
            <textarea id="new-spot-experience" rows="3" placeholder="例: 那須高原の湧き水で淹れる自家焙煎スペシャルティコーヒーと手作りスコーンが自慢です。" style="width: 100%; padding: 8px 12px; border: 1px solid #dfe1e6; border-radius: 6px; font-size: 13px; box-sizing: border-box;"></textarea>
          </div>

          <div style="background: #f0f7ff; border: 1px solid #b3d4ff; border-radius: 8px; padding: 12px; margin-bottom: 14px;">
            <div style="font-size: 12px; font-weight: 700; color: #0747a6; margin-bottom: 8px;">🌐 公式URL・各種SNSリンク（URLからAIが写真・魅力を自動抽出）</div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 8px;">
              <input type="url" id="new-spot-url" placeholder="公式HP URL (https://...)" style="padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; font-size: 12px; box-sizing: border-box;">
              <input type="url" id="new-spot-maps-url" placeholder="Googleマップ URL" style="padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; font-size: 12px; box-sizing: border-box;">
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 8px;">
              <input type="url" id="new-spot-instagram-url" placeholder="公式Instagram URL" style="padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; font-size: 12px; box-sizing: border-box;">
              <input type="url" id="new-spot-x-url" placeholder="公式X (旧Twitter) URL" style="padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; font-size: 12px; box-sizing: border-box;">
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
              <input type="url" id="new-spot-tiktok-url" placeholder="公式TikTok URL" style="padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; font-size: 12px; box-sizing: border-box;">
              <input type="url" id="new-spot-youtube-url" placeholder="公式YouTube URL" style="padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; font-size: 12px; box-sizing: border-box;">
            </div>
          </div>

          <div style="background: #fafbfc; border: 1px solid #dfe1e6; border-radius: 8px; padding: 12px; margin-bottom: 14px;">
            <div style="font-size: 12px; font-weight: 700; color: #42526e; margin-bottom: 8px;">👤 ご担当者様情報（非公開・管理用）</div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 8px;">
              <input type="text" id="new-spot-contact-name" placeholder="ご担当者名 (例: 田中 太郎)" style="padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; font-size: 12px; box-sizing: border-box;">
              <input type="text" id="new-spot-contact-role" placeholder="役職・部署 (例: 店長)" style="padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; font-size: 12px; box-sizing: border-box;">
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
              <input type="tel" id="new-spot-contact-phone" placeholder="電話番号 (例: 0287-00-0000)" style="padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; font-size: 12px; box-sizing: border-box;">
              <input type="email" id="new-spot-contact-email" placeholder="メールアドレス" style="padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; font-size: 12px; box-sizing: border-box;">
            </div>
          </div>

          <div style="margin-bottom: 18px;">
            <label style="display: block; font-size: 13px; font-weight: 700; color: #172b4d; margin-bottom: 4px;">
              📸 写真素材の登録（複数可・元画像をクラウド保存）
            </label>
            <input type="file" id="new-spot-photos" accept="image/*" multiple onchange="handleNewSpotPhotoSelect(event)" style="font-size: 12px; margin-bottom: 8px;">
            <div id="new-spot-photo-preview" style="display: flex; gap: 8px; flex-wrap: wrap;"></div>
          </div>

          <div style="display: flex; justify-content: flex-end; gap: 10px; border-top: 1px solid #ebecf0; padding-top: 14px;">
            <button type="button" onclick="closeNewSpotModal()" class="btn btn-secondary" style="font-weight: 600; padding: 8px 16px;">キャンセル</button>
            <button type="submit" id="btn-save-new-spot" class="btn btn-primary" style="background: #0052cc; color: #fff; font-weight: 700; padding: 8px 24px; border: none; border-radius: 6px; cursor: pointer;">登録を確定する</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(modalEl);
  }

  // フォーム初期化
  const form = document.getElementById('form-new-goen-spot');
  if (form) form.reset();
  const preview = document.getElementById('new-spot-photo-preview');
  if (preview) preview.innerHTML = '';
  window._newSpotPendingAssets = [];

  modalEl.style.display = 'flex';
}

async function handleNewSpotPhotoSelect(e) {
  const files = Array.from(e.target.files || []);
  const preview = document.getElementById('new-spot-photo-preview');
  if (!preview) return;
  preview.innerHTML = '';
  window._newSpotPendingAssets = [];

  for (const file of files) {
    if (!file.type.startsWith('image/')) continue;
    try {
      const dataUrl = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = (ev) => {
          const img = new Image();
          img.onload = () => {
            const maxDim = 1000;
            let w = img.width, h = img.height;
            if (w > maxDim || h > maxDim) {
              if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
              else { w = Math.round((w * maxDim) / h); h = maxDim; }
            }
            const canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            res(canvas.toDataURL('image/jpeg', 0.75));
          };
          img.onerror = () => res(ev.target.result);
          img.src = ev.target.result;
        };
        r.onerror = rej;
        r.readAsDataURL(file);
      });
      window._newSpotPendingAssets.push({
        asset_id: 'AST_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
        original_name: file.name,
        dataUrl,
        _upload_id: window.SpotMediaStore.stageOriginal(file)
      });
      const img = document.createElement('img');
      img.src = dataUrl;
      img.style.cssText = 'width: 60px; height: 50px; object-fit: cover; border-radius: 4px; border: 1px solid #dfe1e6;';
      preview.appendChild(img);
    } catch (_) {}
  }
}

function closeNewSpotModal() {
  const modalEl = document.getElementById('modal-new-goen-spot');
  if (modalEl) modalEl.style.display = 'none';
}

async function handleNewSpotSubmit(e) {
  e.preventDefault();
  const name = document.getElementById('new-spot-name').value.trim();
  const category = document.getElementById('new-spot-category').value;
  const address = document.getElementById('new-spot-address').value.trim();
  const experience = document.getElementById('new-spot-experience').value.trim();
  const official_url = document.getElementById('new-spot-url').value.trim();
  const google_maps_url = document.getElementById('new-spot-maps-url') ? document.getElementById('new-spot-maps-url').value.trim() : '';
  const instagram_url = document.getElementById('new-spot-instagram-url') ? document.getElementById('new-spot-instagram-url').value.trim() : '';
  const x_url = document.getElementById('new-spot-x-url') ? document.getElementById('new-spot-x-url').value.trim() : '';
  const tiktok_url = document.getElementById('new-spot-tiktok-url') ? document.getElementById('new-spot-tiktok-url').value.trim() : '';
  const youtube_url = document.getElementById('new-spot-youtube-url') ? document.getElementById('new-spot-youtube-url').value.trim() : '';
  const contact_person_name = document.getElementById('new-spot-contact-name').value.trim();
  const contact_person_role = document.getElementById('new-spot-contact-role').value.trim();
  const contact_phone = document.getElementById('new-spot-contact-phone').value.trim();
  const contact_email = document.getElementById('new-spot-contact-email').value.trim();

  if (!name || !address) {
    alert('施設名と所在地は必須入力です。');
    return;
  }

  const saveButton = document.getElementById('btn-save-new-spot');
  if (saveButton && saveButton.disabled) return;
  if (saveButton) saveButton.disabled = true;
  const form = e.target;
  const spotId = form.dataset.pendingSpotId || ('SPOT_' + crypto.randomUUID());
  const managementToken = form.dataset.pendingManagementToken || ('tok_' + crypto.randomUUID());
  form.dataset.pendingSpotId = spotId; form.dataset.pendingManagementToken = managementToken;
  const assets = window._newSpotPendingAssets || [];

  const newSpot = {
    spot_id: spotId,
    management_token: managementToken,
    name,
    category,
    address,
    experience,
    official_url,
    google_maps_url,
    instagram_url,
    x_url,
    tiktok_url,
    youtube_url,
    registered_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    network_status: 'ACTIVE',
    category_type: 'COOPERATIVE_SPOT',
    is_video_ready: assets.length > 0,
    private_info: {
      contact_person_name,
      contact_person_role,
      contact_phone,
      contact_email
    },
    contact_person_name,
    contact_phone,
    contact_email,
    assets
  };

  try { Object.assign(newSpot, await saveSpotToCloud(newSpot)); }
  catch (error) { if (saveButton) saveButton.disabled = false; alert('登録を保存できませんでした。' + error.message); return; }
  const spots = getLocalSpotRegistrations();
  if (!spots.some(item => item.spot_id === newSpot.spot_id)) spots.unshift(newSpot);
  saveLocalSpotRegistrations(spots);

  // ドリルダウン初期化して新着一覧を表示
  currentDrillPref = null;
  currentDrillArea = null;
  currentDrillSpotId = null;

  closeNewSpotModal();
  renderLocalRegisteredSpotsSection();
  if (typeof loadGoenSpotsFromApi === 'function') {
    loadGoenSpotsFromApi();
  }


  alert(`✅ 紹介先「${name}」を正常に登録しました！\n登録一覧の最上部に即時反映されました。`);
}

window.renderGoenNetworkTab = renderGoenNetworkTab;
window.renderLocalRegisteredSpotsSection = renderLocalRegisteredSpotsSection;
window.approveLocalSpot = approveLocalSpot;
window.deleteLocalSpotRegistration = deleteLocalSpotRegistration;
window.selectDrillPref = selectDrillPref;
window.selectDrillArea = selectDrillArea;
window.selectDrillSpot = selectDrillSpot;
window.resetDrilldown = resetDrilldown;
window.openNewSpotModal = openNewSpotModal;
window.closeNewSpotModal = closeNewSpotModal;
window.handleNewSpotPhotoSelect = handleNewSpotPhotoSelect;
window.handleNewSpotSubmit = handleNewSpotSubmit;


// ==========================================
// 紹介企業・店舗向け メール送信ヘルパー
// （紹介企業・店舗は管理ページに興味がないため、連絡はすべてメールで送る）
// ==========================================
function toggleEmailDropdown(spotId) {
  const el = document.getElementById('email-dropdown-' + spotId);
  if (!el) return;
  const isShown = el.style.display === 'block';
  // 全ドロップダウンを一旦閉じる
  document.querySelectorAll('[id^="email-dropdown-"]').forEach(d => d.style.display = 'none');
  if (!isShown) {
    el.style.display = 'block';
  }
}

// ドキュメントクリックでドロップダウンを閉じる
document.addEventListener('click', (e) => {
  if (!e.target.closest('[id^="email-dropdown-"]') && !e.target.closest('button[onclick*="toggleEmailDropdown"]')) {
    document.querySelectorAll('[id^="email-dropdown-"]').forEach(d => d.style.display = 'none');
  }
});

function promptEditSpotEmail(spotId) {
  const localSpots = typeof getLocalSpotRegistrations === 'function' ? getLocalSpotRegistrations() : [];
  const spot = localSpots.find(s => s.spot_id === spotId);
  if (!spot) {
    alert('施設データが見つかりません');
    return;
  }
  const currentEmail = (spot.private_info && spot.private_info.contact_email) || spot.contact_email || '';
  const newEmail = prompt(`【${spot.name}】様の連絡先メールアドレスを入力してください：`, currentEmail);
  if (newEmail === null) return;
  const trimmed = newEmail.trim();
  if (trimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    alert('メールアドレスの形式が正しくありません。');
    return;
  }
  spot.contact_email = trimmed;
  if (!spot.private_info) spot.private_info = {};
  spot.private_info.contact_email = trimmed;
  saveLocalSpotRegistrations(localSpots);
  renderLocalRegisteredSpotsSection();
  alert(`✅【${spot.name}】様のメールアドレスを保存しました！\nメール送信ボタンから直接やりとりいただけます。`);
}
window.promptEditSpotEmail = promptEditSpotEmail;

function sendEmailToSpot(spotId, emailType) {
  const localSpots = typeof getLocalSpotRegistrations === 'function' ? getLocalSpotRegistrations() : [];
  const spot = localSpots.find(s => s.spot_id === spotId) || (typeof allSpotsCache !== 'undefined' ? allSpotsCache.find(s => s.spot_id === spotId) : null);
  if (!spot) {
    alert('施設データが見つかりません');
    return;
  }
  let email = (spot.private_info && spot.private_info.contact_email) || spot.contact_email;
  if (!email) {
    const inputEmail = prompt(`この施設【${spot.name}】にはメールアドレスがまだ登録されていません。\n連絡先のメールアドレスを入力してください：`);
    if (!inputEmail || !inputEmail.trim()) {
      alert('メールアドレスが未入力のため送信を中止しました。');
      return;
    }
    email = inputEmail.trim();
    spot.contact_email = email;
    if (!spot.private_info) spot.private_info = {};
    spot.private_info.contact_email = email;
    saveLocalSpotRegistrations(localSpots);
    renderLocalRegisteredSpotsSection();
  }
  const name = spot.name || '施設';
  let subject = '';
  let body = '';

  if (emailType === 'REGISTRATION_COMPLETE') {
    subject = `【ご縁ガール】${name} 様 公式情報のご登録・動画掲載承諾の受付完了のお知らせ`;
    body = `${name} 様\n\n` +
      `平素より大変お世話になっております。ご縁ガール運営事務局（担当: 菊地）でございます。\n\n` +
      `この度は、近隣提携店舗様からのご紹介による地域紹介企画への公式情報のご提供および動画掲載の承諾をいただき誠にありがとうございます。\n\n` +
      `【今後のご連絡について】\n` +
      `面倒な管理画面へのログインや専用URLの保存等は一切不要です。\n` +
      `ショート動画の制作進行・完成動画プレビュー・SNS公開URLは、すべて本メールアドレスへ直接お届けいたします。\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `【貴店も「等身大パネル」と「自社衣装キャラ」で正式参加しませんか？】\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `「自店だけを宣伝するSNSから、地域みんなで紹介し合うSNSへ。『感謝のご縁をつなぐ』地域SNSネットワーク」\n\n` +
      `今回の無料紹介枠だけでなく、自店が「紹介する側」となりファンを呼び込む通常導入パッケージもございます：\n` +
      `・自店舗専用の等身大パネル店頭設置（来店客が撮影するフォトスポット化）\n` +
      `・毎月4本の自社PRショート動画制作・配信（年12万円：月1万円相当／1年契約）\n` +
      `・初回グッズ（アクキー100個＋ご縁印100枚＝販売価格計15万円の売上で初期パネル代15万円は実質回収可能）\n` +
      `・自分が大好きな近隣店を月替わりで紹介できる地域のハブ店舗へ！\n\n` +
      `「自店でも公式キャラクター・等身大パネルを置いてみたい」「詳しい資料を見たい」という場合は、本メールへそのまま「通常導入の資料希望」とご返信ください。\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `【登録内容の変更・掲載取り消しについて】\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `・登録内容の変更・写真やPR情報の追加：本メールへそのままご返信くだされば事務局にて更新いたします（管理画面へのログインやパスワード等は一切不要です）。\n` +
      `・紹介動画の掲載停止・取り消し：いつでも以下の専用ページからワンクリックで行っていただけます。\n\n` +
      `▼ 掲載停止・取り消し専用URL（ワンクリック停止）：\n` +
      `https://goengirl.com/spot/stop.html?token=${encodeURIComponent(spot.management_token || spot.spot_id || '')}\n\n` +
      `----------------------------------------\n` +
      `ご縁ガール運営事務局\n` +
      `運営担当：菊地\n` +
      `電話番号：090-1056-8611\n` +
      `Email: goengirl.ipc@gmail.com\n` +
      `----------------------------------------`;
  } else if (emailType === 'PARTNERSHIP_OFFER') {
    subject = `【ご縁ガール正式参加のご案内】等身大パネル・専属キャラ・月4本動画でファンを作る（物販回収モデル）`;
    body = `${name} 様\n\n` +
      `ご縁ガール運営事務局の菊地でございます。\n\n` +
      `貴施設【${name}】様へ、ご縁ガール公式パートナー（通常導入）のご案内をお届けいたします。\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `【ご縁ガール 基本コンセプト】\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `「自店だけを宣伝するSNSから、地域みんなで紹介し合うSNSへ。『感謝のご縁をつなぐ』地域SNSネットワーク」\n` +
      `参加店舗同士がお互いを紹介し合うことで、地域全体に新しい出会いと循環を生み出します。\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `【通常導入パッケージ（実質初期費用0円の物販回収モデル）】\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `1. 貴店専用の等身大パネル（店頭設置・15万円 / SDパネル11万円）\n` +
      `2. 初回導入グッズ物販で初期パネル代を実質回収！\n` +
      `   （アクキー100個＋ご縁印100枚＝店頭売上計15万円で実質パネル代0円）\n` +
      `3. 毎月4本の自社PRショート動画制作・配信（年12万円：月1万円相当／1年契約）\n` +
      `4. 自分が大好きな近隣店を月替わりで紹介できる地域のハブ店舗へ！\n\n` +
      `管理画面の操作は不要です。ご相談・資料送付をご希望の場合は、本メールへそのままご返信ください。\n\n` +
      `▼ WEB本申し込みページ\n` +
      `https://goengirl.com/apply/\n\n` +
      `----------------------------------------\n` +
      `ご縁ガール運営事務局\n` +
      `運営担当：菊地\n` +
      `電話番号：090-1056-8611\n` +
      `Email: goengirl.ipc@gmail.com\n` +
      `----------------------------------------`;
  } else if (emailType === 'PUBLICATION_NOTICE') {
    subject = `【SNS公開のご報告】貴施設の地域紹介ショート動画が公開されました！`;
    body = `${name} 様\n\n` +
      `ご縁ガール運営事務局でございます。\n\n` +
      `貴施設をご紹介するショート動画が公式SNSに公開されましたのでご報告申し上げます！\n` +
      `ぜひ貴店のSNSでもシェアやご紹介をいただけますと幸いでございます。\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `【次のステップへ：貴店も『紹介する側・等身大パネル設置店』になりませんか？】\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `自店だけを宣伝するSNSから、地域みんなで紹介し合うSNSへ。\n` +
      `等身大パネル設置＋月4本動画＋初回グッズ15万円売上で初期パネル代実質回収モデル。\n\n` +
      `「自店でも公式キャラクター・等身大パネルを置きたい！」という場合は、本メールへご返信いただければすぐにご案内いたします。\n\n` +
      `----------------------------------------\n` +
      `ご縁ガール運営事務局\n` +
      `運営担当：菊地\n` +
      `電話番号：090-1056-8611\n` +
      `Email: goengirl.ipc@gmail.com\n` +
      `----------------------------------------`;
  }

  // ドロップダウンを閉じる
  const drop = document.getElementById('email-dropdown-' + spotId);
  if (drop) drop.style.display = 'none';

  // メーラーを起動
  const mailtoUrl = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  window.location.href = mailtoUrl;
}

window.toggleEmailDropdown = toggleEmailDropdown;
window.sendEmailToSpot = sendEmailToSpot;

// 確実に「詳細」ボタンと店名クリックでモーダルを開くイベント委譲リスナー
document.addEventListener('click', function(e) {
  const trigger = e.target.closest('[data-goen-detail-id]');
  if (trigger) {
    e.preventDefault();
    e.stopPropagation();
    const id = trigger.getAttribute('data-goen-detail-id');
    if (id && typeof window.openSpotDetailModal === 'function') {
      window.openSpotDetailModal(id);
    }
  }
});



/**
 * 運営管理用：案内送信元セレクトボックスの初期化
 */
function initAdminGoenSenderSelect() {
  const select = document.getElementById('admin-goen-sender-select');
  if (!select) return;

  let optionsHtml = '<option value="official">ご縁ガール 運営事務局（公式案内）</option>';
  const addedIds = new Set();

  // 1. 本部登録済みの提携企業・店舗マスター (companies_v1)
  try {
    const companies = JSON.parse(localStorage.getItem('goen_girl_companies_v1') || '[]');
    if (Array.isArray(companies)) {
      companies.forEach(c => {
        if (c.id && c.name && !addedIds.has(c.id)) {
          addedIds.add(c.id);
          optionsHtml += `<option value="${escapeHtml(c.id)}">提携参加店: ${escapeHtml(c.name)} (${escapeHtml(c.id)})</option>`;
        }
      });
    }
  } catch (_) {}

  // 2. 店舗ポータル登録DB (partner_db)
  try {
    const pDb = JSON.parse(localStorage.getItem('goen_girl_partner_db') || '{}');
    if (pDb && typeof pDb === 'object') {
      Object.keys(pDb).forEach(shopId => {
        if (!addedIds.has(shopId)) {
          addedIds.add(shopId);
          const item = pDb[shopId];
          const sName = item?.info?.name || shopId;
          optionsHtml += `<option value="${escapeHtml(shopId)}">提携参加店: ${escapeHtml(sName)} (${escapeHtml(shopId)})</option>`;
        }
      });
    }
  } catch (_) {}

  select.innerHTML = optionsHtml;
}

/**
 * 運営管理用：メール・LINE・承諾URLテンプレートの動的更新
 */
function updateAdminGoenTemplates() {
  const senderVal = document.getElementById('admin-goen-sender-select')?.value || 'official';
  let senderName = 'ご縁ガール 運営事務局';
  let spotUrl = 'https://goengirl.com/spot/';

  if (senderVal !== 'official') {
    // 1. partner_db から検索
    try {
      const pDb = JSON.parse(localStorage.getItem('goen_girl_partner_db') || '{}');
      const shop = pDb[senderVal];
      if (shop && shop.info?.name) {
        senderName = shop.info.name;
        spotUrl = `https://goengirl.com/spot/?ref=${encodeURIComponent(senderVal)}`;
      }
    } catch (_) {}

    // 2. companies_v1 から検索
    if (senderName === 'ご縁ガール 運営事務局') {
      try {
        const companies = JSON.parse(localStorage.getItem('goen_girl_companies_v1') || '[]');
        const c = Array.isArray(companies) && companies.find(item => item.id === senderVal || item.name === senderVal);
        if (c && c.name) {
          senderName = c.name;
          spotUrl = `https://goengirl.com/spot/?ref=${encodeURIComponent(c.id || senderVal)}`;
        }
      } catch (_) {}
    }
  }

  // URLリンクの更新
  const linkEl = document.getElementById('admin-network-invite-url-link');
  if (linkEl) {
    linkEl.href = spotUrl;
    linkEl.innerHTML = `${spotUrl} <span style="font-size: 11.5px; margin-left: 8px; color: #64748b; text-decoration: none;">↗ クリックして開く</span>`;
  }
  const inputEl = document.getElementById('admin-network-invite-url');
  if (inputEl) inputEl.value = spotUrl;
  const btnEl = document.getElementById('admin-network-invite-url-btn');
  if (btnEl) btnEl.href = spotUrl;

  const mailSubject = (senderVal === 'official')
    ? `【ご縁ガールプロジェクト】地域のご紹介動画へのご掲載のお願い（制作費・掲載費は無料／制作したPR動画は掲載前に必ずご確認いただきます）`
    : `【ご縁ガール】${senderName}の公式SNSで貴店をご紹介させていただけませんか？（制作費・掲載費は無料／事前確認あり）`;

  const isOfficial = (senderVal === 'official');

  const mailBody = isOfficial
    ? `◯◯ 様\n\n` +
      `突然のご連絡で失礼いたします。 地域の企業・店舗様をキャラクターで紹介し合う「ご縁ガールプロジェクト」を運営しております、ティーズデリーの菊地と申します。\n` +
      `所在地：栃木県那須塩原市三島3丁目124-26\n` +
      `電話番号：090-1056-8611\n\n` +
      `本メールは、貴社を地域の紹介先として無料でご紹介させていただきたいというご案内です。貴店にご負担いただく費用は一切ございません。その理由も含め、お読みいただける内容にまとめました。\n\n` +
      `◆ プロジェクトの仕組み（無料の理由はここです）\n` +
      `ご縁ガールプロジェクトに参加している企業・店舗様は、毎月4本のSNS動画を制作しています。内訳は「自店のPR動画 2本」と「地域の他店をご紹介する動画 2本」です。\n\n` +
      `この「ご紹介する側の枠（2本）」を使わせていただくため、ご紹介される側の貴社には、制作費・掲載費がかかりません。 費用は参加店舗様が負担している月額の中に含まれている、という仕組みです。ですので「無料」ではありますが、貴社にご入会いただく必要も、後から費用が発生することもございません。\n\n` +
      `ご縁ガールプロジェクトの詳細はこちら https://goengirl.com/lp/\n\n` +
      `◆ 貴社にお願いする内容\n` +
      `ご掲載のご承諾と簡単なご入力だけ：取材や原稿作成は不要です。専用フォームから貴社の公式ホームページやGoogleマップ等のURL、作りたい動画内容、画像をご入力いただき、当プロジェクト側でPRショート動画（Instagramリール・TikTok・YouTubeショート等）を制作します。\n\n` +
      `投稿前に必ずご確認いただきます：完成動画は公開前に必ず貴社へお送りします。内容をご確認いただき、ご了承いただいた場合にのみ公開します。ご承諾前は、どのアカウントからも公開しません。 修正やお断りも可能です。\n\n` +
      `投稿先は事前にお知らせします：公開予定のアカウント（参加企業・店舗の公式SNS）と投稿本数を、公開前に一覧でお伝えします。「このアカウントには載せないでほしい」というご指定も可能です。\n\n` +
      `掲載の取り消しはいつでも可能：公開後も、ご連絡いただければ動画の配信停止・取り消しをいつでも承ります（登録内容の変更・停止も可能です）。\n\n` +
      `◆ ご登録の方法\n` +
      `お手数ですが、以下のページを開き、貴社のホームページやGoogleマップ等のURL、作りたい動画内容、画像をご入力ください。\n\n` +
      `▼ 動画制作・掲載許可のご登録はこちら\n` +
      `${spotUrl}\n\n` +
      `※このご登録は「動画を制作し、ご紹介として掲載してよい」というご掲載の許諾のみです。ご入会・パネル設置・月額のお申し込みではありません。パネル設置などの通常プランをご希望の場合のみ、別途ご案内いたします。 ※ご入力いただいた内容をもとに制作いたしますので、別途の取材対応などは不要です。\n\n` +
      `◆ よくあるご質問\n` +
      `費用は本当にかかりませんか？ → かかりません。ご請求もございません。\n` +
      `貴社のSNSに投稿をお願いすることはありますか？ → ございません。投稿は参加店舗側で行います。\n` +
      `情報が古くなる心配は？ → 営業時間や料金など変動する情報は動画内に入れず、投稿時のタグ付けで貴社公式アカウントへ直接ご案内します。\n` +
      `断ったらどうなりますか？ → 一切問題ございません。以後のご連絡も停止いたします。ご返信にて「ご不要」とお知らせください。\n\n` +
      `◆ お問い合わせ\n` +
      `本メールへのご返信、または下記までお気軽にご連絡ください。\n\n` +
      `地域の仲間として、お互いの店を紹介し合い、新しいお客様とのご縁が生まれることを願っております。 ご不明な点があれば、登録前にいつでもご質問ください。\n` +
      `何卒よろしくお願い申し上げます。\n\n` +
      `ご縁ガール 運営事務局\n` +
      `ティーズデリー 代表 菊地孝史\n` +
      `栃木県那須塩原市三島3丁目124-26\n` +
      `Mail: goengirl.ipc@gmail.com\n` +
      `電話番号: 090-1056-8611`
    : `◯◯ 様\n\n` +
      `突然のご連絡で失礼いたします。\n` +
      `${senderName}と申します。\n` +
      `日頃より貴社の素晴らしいお取り組みやご活躍を拝見させていただいております。\n\n` +
      `自店だけを宣伝するSNSから、地域みんなで紹介し合うSNSへ。\n` +
      `弊社では現在、地域の企業・店舗同士で魅力を紹介し合う「ご縁ガールプロジェクト」に参加しており、自社の公式SNS（Instagramリール、TikTok、YouTube等）でショート動画を発信しております。\n\n` +
      `この度、日頃からお世話になっている近隣の素敵な店舗様として、ぜひ弊社の公式SNSにて貴店の魅力を地域のお客様や${(senderName.includes('ホテル') || senderName.includes('旅館')) ? '当ホテルの宿泊客の皆様' : '当店のお客様やフォロワーの皆様'}へご紹介させていただきたく、ご連絡いたしました。\n\n` +
      `貴店にご負担いただく費用は一切ございません。その理由も含め、お読みいただける内容にまとめました。\n\n` +
      `◆ 貴店の費用が完全無料の理由\n` +
      `弊社が参加している「ご縁ガール」では、毎月4本のSNS動画を制作・発信しています。内訳は「自店のPR動画 2本」と「近隣のおすすめ店をご紹介する動画 2本」です。\n\n` +
      `今回はこの「近隣のおすすめ店をご紹介する枠（2本）」を使わせていただき、貴店をご紹介いたします。動画の制作費・掲載費はすべて弊社が負担している月額費用に含まれているため、ご紹介される側の貴店には費用のご負担やご請求は一切ございません。\n` +
      `また、貴店が当プロジェクトに入会いただく必要も、後から費用が発生することも一切ございません。\n\n` +
      `ご縁ガールプロジェクトの詳細はこちら https://goengirl.com/lp/\n\n` +
      `◆ 貴店にお願いしたいこと（簡単なご入力のみ・取材は不要）\n` +
      `・掲載のご承諾と簡単なご入力だけ（取材は不要）：専用フォームから貴店の公式ホームページやGoogleマップ等のURL、作りたい動画内容、画像をご入力いただき、事務局が魅力的なPRショート動画を制作します。取材対応や原稿準備は不要です。\n\n` +
      `・公開前に必ず貴店へ動画をお送りします：完成した動画は公開前に必ず貴店へお送りし、内容をご確認いただきます。ご了承（承認）をいただいた場合にのみ弊社のSNSで公開いたします。事前に無断で公開されることは絶対にございません。修正やお断りも可能です。\n\n` +
      `・営業時間や料金が変わっても安心：営業時間や定休日、料金などの変動情報は動画内には入れず、投稿時のタグ付けで貴店の公式アカウントへ直接ご案内します。情報のズレの心配なくずっと安心してご活用いただけます。\n\n` +
      `・掲載の取り消しはいつでも可能：公開後であっても、ご連絡いただければ動画の配信停止・取り消しをいつでも承ります。\n\n` +
      `◆ ご承諾・ご登録の方法\n` +
      `お手数ですが、以下の専用URLを開いていただき、貴店のホームページやGoogleマップ等のURL、作りたい動画内容、画像をご入力ください。\n\n` +
      `▼ 動画制作・掲載許可のご登録はこちら\n` +
      `${spotUrl}\n\n` +
      `※このご登録は「動画を制作し、弊社の公式SNSで紹介してよい」という掲載の許諾のみです。入会や費用のご請求は一切ございません。\n\n` +
      `◆ よくあるご質問\n` +
      `Q. 費用は本当にかかりませんか？ → かかりません。ご請求も一切ございません。\n` +
      `Q. 貴店のSNSに投稿をお願いすることはありますか？ → ございません。投稿は弊社の公式SNSで行います。\n` +
      `Q. 断ったらどうなりますか？ → 一切問題ございません。以後のご連絡も停止いたします。ご不要な場合は本メールへのご返信にて「不要」とお知らせください。\n\n` +
      `近隣で事業を営む仲間として、お互いのお客様を紹介し合い、新しいお客様とのご縁が生まれるきっかけになれば大変嬉しく存じます。ご不明な点がございましたら、いつでもお気軽に弊社、または下記運営事務局までお問い合わせください。\n` +
      `何卒よろしくお願い申し上げます。\n\n` +
      `--------------------------------------------------\n` +
      `【ご紹介元】\n` +
      `${senderName}\n` +
      `担当：◯◯\n` +
      `TEL：◯◯-◯◯◯◯-◯◯◯◯\n` +
      `公式HP：https://...\n\n` +
      `【プロジェクト企画・制作運営】\n` +
      `ご縁ガール 運営事務局（ティーズデリー 代表 菊地孝史）\n` +
      `所在地：栃木県那須塩原市三島3丁目124-26\n` +
      `Mail: goengirl.ipc@gmail.com\n` +
      `電話番号: 090-1056-8611\n` +
      `--------------------------------------------------`;

  const lineBody = isOfficial
    ? `◯◯ 様\n` +
      `突然のご連絡で失礼いたします。地域の企業・店舗様をキャラクターで紹介し合う「ご縁ガールプロジェクト」を運営しております、ティーズデリーの菊地と申します。\n` +
      `所在地：栃木県那須塩原市三島3丁目124-26\n` +
      `電話番号：090-1056-8611\n\n` +
      `本メッセージは、貴社を地域の紹介先として【完全無料】でSNSショート動画（Instagram・TikTok等）にてご紹介させていただきたいというご案内です。費用のご負担は一切ありません。\n\n` +
      `◆ 無料の理由\n` +
      `参加店舗様が毎月制作する動画のうち「他店をご紹介する枠（2本）」を使わせていただくため、貴社への費用負担・ご請求は一切ございません（ご入会も不要です）。\n` +
      `詳細: https://goengirl.com/lp/\n\n` +
      `◆ 安心のお約束（費用なし）\n` +
      `・ご掲載のご承諾と簡単なご入力だけ（取材不要。専用フォームから公式HP・Googleマップ等のURL、作りたい動画内容、画像をご入力いただき制作）\n` +
      `・投稿前に必ずご確認（完成動画を事前にお送りし、ご了承いただいた場合のみ公開。修正・お断りも可能）\n` +
      `・掲載の取り消しはいつでも可能\n\n` +
      `お手数ですが、以下のページを開き、貴社のホームページやGoogleマップ等のURL、作りたい動画内容、画像をご入力ください。\n\n` +
      `▼ 動画制作・掲載許可のご登録はこちら\n` +
      `${spotUrl}\n` +
      `※掲載許諾のみの登録です。入会や費用請求は一切ございません。\n\n` +
      `地域の仲間として、お互いの店を紹介し合えれば幸いです。ご不明な点があればいつでも本チャットへお気軽にご返信ください！何卒よろしくお願い申し上げます。\n\n` +
      `ご縁ガール 運営事務局\n` +
      `ティーズデリー 代表 菊地孝史\n` +
      `TEL: 090-1056-8611\n` +
      `Mail: goengirl.ipc@gmail.com`
    : `◯◯ 様、お世話になっております！${senderName}です。\n` +
      `日頃より素晴らしいお取り組みを拝見させていただいております！\n\n` +
      `自店だけを宣伝するSNSから、地域みんなで紹介し合うSNSへ。\n` +
      `弊社では「ご縁ガールプロジェクト」に参加しており、自社の公式SNS（Instagram・TikTok等）でショート動画を発信しております。\n` +
      `（詳細: https://goengirl.com/lp/ ）\n\n` +
      `この度、日頃お世話になっている近隣の素敵なお店として、弊社の公式SNSにて貴店の魅力を【完全無料】でショート動画にてご紹介させていただきたくご連絡いたしました！\n\n` +
      `◆ 完全無料の理由（費用負担ゼロ）\n` +
      `弊社が毎月発信している4本のうち「他店様をご紹介する枠（2本）」を使わせていただくため、費用はすべて弊社が負担しております。貴店への費用負担やご請求は一切ございません（ご入会も不要です）。\n\n` +
      `◆ 安心のお約束（費用なし）\n` +
      `・ご掲載のご承諾と簡単なご入力だけ（取材不要。専用フォームから公式HP・Googleマップ等のURL、作りたい動画内容、画像をご入力いただき事務局が制作）\n` +
      `・投稿前に必ず貴店へご確認（完成動画を事前にお送りし、ご了承いただいた場合のみ弊社のSNSで公開。修正・お断りも可能）\n` +
      `・掲載の取り消しはいつでも可能\n` +
      `・変動情報なし（営業時間・料金等は動画に入れず、SNSタグ付けで貴店公式へ誘導）\n\n` +
      `ぜひ地域のお客様に貴店の魅力をPRさせていただければ幸いです！\n` +
      `もしよろしければ、以下のURLより貴店のURL・作りたい動画内容・画像のご入力をお願いできますでしょうか？🙇‍♂️✨\n\n` +
      `▼ 動画制作・掲載許可のご登録はこちら\n` +
      `${spotUrl}\n` +
      `※掲載許諾のみの登録です。入会や費用請求は一切ございません。\n\n` +
      `何卒よろしくお願い申し上げます！\n\n` +
      `【ご紹介元】${senderName}\n` +
      `【ご縁ガール 運営事務局】ティーズデリー 菊地孝史（TEL: 090-1056-8611）`;

  const subjEl = document.getElementById('admin-network-invite-email-subject');
  if (subjEl) subjEl.value = mailSubject;
  const bodyEl = document.getElementById('admin-network-invite-email-body');
  if (bodyEl) bodyEl.value = mailBody;
  const lineEl = document.getElementById('admin-network-invite-line-body');
  if (lineEl) lineEl.value = lineBody;
}

function copyAdminNetworkInvitationUrl() {
  const url = document.getElementById('admin-network-invite-url')?.value || 'https://goengirl.com/spot/';
  navigator.clipboard?.writeText(url)
    .then(() => alert(`✅ 承諾用URL（${url}）をコピーしました！`))
    .catch(() => alert('コピーに失敗しました。'));
}

function copyAdminNetworkInvitationEmail() {
  const subject = document.getElementById('admin-network-invite-email-subject')?.value || '';
  const body = document.getElementById('admin-network-invite-email-body')?.value || '';
  const text = `件名: ${subject}\n\n${body}`;
  navigator.clipboard?.writeText(text)
    .then(() => alert('✅ メール例文（件名・本文・承諾URL）を丸ごとコピーしました！\nメールソフトに貼り付けてそのままお使いいただけます。'))
    .catch(() => alert('コピーに失敗しました。テキストエリアから直接コピーしてください。'));
}

function copyAdminNetworkInvitationLine() {
  const body = document.getElementById('admin-network-invite-line-body')?.value || '';
  navigator.clipboard?.writeText(body)
    .then(() => alert('✅ LINE・チャット用メッセージをコピーしました！'))
    .catch(() => alert('コピーに失敗しました。'));
}

window.initAdminGoenSenderSelect = initAdminGoenSenderSelect;
window.updateAdminGoenTemplates = updateAdminGoenTemplates;
window.copyAdminNetworkInvitationUrl = copyAdminNetworkInvitationUrl;
window.copyAdminNetworkInvitationEmail = copyAdminNetworkInvitationEmail;
window.copyAdminNetworkInvitationLine = copyAdminNetworkInvitationLine;




document.getElementById("tab-goen-network")?.addEventListener("click", async event => {
  const button = event.target.closest("[data-referral-qr-mail]");
  if (!button) return;
  const confirmedEmail = button.dataset.referralEmail;
  if (!confirmedEmail) { alert("台帳の連絡先メールアドレスを確認してください。"); return; }
  if (!confirm(confirmedEmail + " に店頭用QRコードを送信しますか？")) return;
  button.disabled = true;
  try {
    const user = firebase.auth().currentUser;
    if (!user) throw new Error("管理者でログインしてください。");
    const response = await fetch("/api/goen-map/admin/stores/" +
      encodeURIComponent(button.dataset.referralQrMail) + "/qr-mail", {
      method: "POST",
      headers: { Authorization: "Bearer " + await user.getIdToken(), "Content-Type": "application/json" },
      body: JSON.stringify({ confirmedEmail }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "QRメールを受け付けられませんでした。");
    const messages = {
      SUCCESS: "この店舗にはすでに送信済みです。",
      ERROR: "メール送信に失敗しています。運営側で配送状態を確認してください。",
    };
    alert(messages[result.status] || "QRメールを送信待ちに登録しました。");
  } catch (error) {
    alert(error.message);
  } finally {
    button.disabled = false;
  }
});

const referralMapDialog = document.getElementById("referral-map-dialog");
const referralMapForm = referralMapDialog?.querySelector("form");
const referralMapStatus = referralMapDialog?.querySelector("[role=status]");
async function referralAddressCoordinates(address) {
  if (!address.trim()) throw new Error("紹介先台帳に店舗の住所を登録してください。");
  const { findAddress } = await import("../goen-map/locations.mjs");
  const normalize = value => value.normalize("NFKC").replace(/\s/g, "")
    .replace(/丁目|番地?|号/g, "-").replace(/[‐−ー]/g, "-").replace(/-+$/g, "");
  const matches = (await findAddress(address)).filter(item =>
    normalize(item.properties.title) === normalize(address));
  if (matches.length !== 1)
    throw new Error("登録住所に一致する位置を特定できません。都道府県から番地まで確認してください。");
  const [longitude, latitude] = matches[0].geometry.coordinates;
  return { latitude, longitude };
}
async function referralMapRequest(storeId, body) {
  const user = firebase.auth().currentUser;
  if (!user) throw new Error("管理者でログインしてください。");
  const response = await fetch("/api/goen-map/admin/stores/" + encodeURIComponent(storeId) + "/referral-location", {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Bearer " + await user.getIdToken(), "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "マップ掲載設定を処理できませんでした。");
  return result;
}
document.getElementById("tab-goen-network")?.addEventListener("click", async event => {
  const button = event.target.closest("[data-referral-location]");
  if (!button || !referralMapDialog || referralMapDialog.open) return;
  button.disabled = true;
  try {
    const id = button.dataset.referralLocation;
    const setting = await referralMapRequest(id);
    referralMapForm.dataset.storeId = id;
    referralMapForm.dataset.address = button.dataset.referralAddress || "";
    referralMapDialog.querySelector("[data-registered-address]").textContent =
      referralMapForm.dataset.address || "住所未登録";
    referralMapForm.elements.latitude.value = setting.latitude ?? "";
    referralMapForm.elements.longitude.value = setting.longitude ?? "";
    referralMapForm.elements.published.checked = setting.published;
    referralMapStatus.textContent = "";
    if (!referralMapDialog.open) referralMapDialog.showModal();
  } catch (error) {
    alert(error.message);
  } finally {
    button.disabled = false;
  }
});
referralMapDialog?.querySelector("[data-close]").addEventListener("click", () => referralMapDialog.close());
referralMapForm?.addEventListener("submit", async event => {
  event.preventDefault();
  const { latitude, longitude, published } = referralMapForm.elements;
  const save = referralMapForm.querySelector("button[type=submit]");
  save.disabled = true;
  try {
    let coordinates = { latitude: latitude.valueAsNumber, longitude: longitude.valueAsNumber };
    let resolvedAddress;
    if (published.checked && (!Number.isFinite(coordinates.latitude) || !Number.isFinite(coordinates.longitude))) {
      referralMapStatus.textContent = "登録住所から地図の位置を確認しています…";
      resolvedAddress = referralMapForm.dataset.address;
      coordinates = await referralAddressCoordinates(resolvedAddress);
    }
    await referralMapRequest(referralMapForm.dataset.storeId, {
      ...coordinates, published: published.checked, ...(resolvedAddress ? { resolvedAddress } : {}),
    });
    latitude.value = coordinates.latitude ?? "";
    longitude.value = coordinates.longitude ?? "";
    referralMapStatus.textContent = published.checked ? "マップ掲載を保存しました。" : "マップのマーカーを非公開にしました。";
  } catch (error) {
    referralMapStatus.textContent = error.message;
  } finally {
    save.disabled = false;
  }
});
