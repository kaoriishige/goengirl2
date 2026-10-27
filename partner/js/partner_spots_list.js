/**
 * ご縁ガール 提携店舗管理ポータル：紹介企業・店舗一覧 ＆ 動画制作選択モジュール
 * (partner/js/partner_spots_list.js)
 * 
 * 1,000店舗以上の全国・地域ネットワークでも爆速かつ直感的に探せる
 * スケーラブルUI（エリア絞り込み、業種フィルター、自店近隣優先ソート、ページネーション）
 */

// 状態管理
const partnerSpotsState = {
  allSpots: [],
  filteredSpots: [],
  currentPage: 1,
  pageSize: 24,
  searchQuery: '',
  areaFilter: 'ALL',
  categoryFilter: 'ALL',
  sortBy: 'NEARBY' // NEARBY: 自店エリア優先, NEWEST: 新着順, NAME: 五十音順, ASSETS: 公式情報充実順
};

/**
 * HTMLエスケープヘルパー
 */
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// 全端末共通シードデータ（PC実データと完全一致：サクセス研究社）
const DEFAULT_NETWORK_SEED_SPOTS = [
  {
    spot_id: 'SPOT_1791851077045',
    management_token: 'tok_uoerp1xanw',
    name: 'サクセス研究社',
    name_kana: 'サクセスケンキュウシャ',
    category: 'コンサルティング',
    category_type: 'COOPERATIVE_SPOT',
    address: '栃木県那須塩原市上厚崎578-30',
    official_url: '',
    google_maps_url: '',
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
    assets: []
  }
];

// 外部マスタ/クラウドからの非同期同期キャッシュ
let remoteNetworkSpotsCache = [];
let hasFetchedRemoteSpots = false;

async function syncNetworkSpotsFromMaster() {
  if (hasFetchedRemoteSpots) return;
  hasFetchedRemoteSpots = true;
  try {
    const candidatePaths = [
      '../data/network_spots.json',
      '/data/network_spots.json',
      './data/network_spots.json',
      'data/network_spots.json'
    ];
    let data = null;
    for (const p of candidatePaths) {
      try {
        const res = await fetch(`${p}?v=${Date.now()}`);
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json) && json.length > 0) {
            data = json;
            break;
          }
        }
      } catch (_) {}
    }

    if (Array.isArray(data) && data.length > 0) {
      remoteNetworkSpotsCache = data;
      try {
        const validSpots = data.filter(s => s && s.spot_id !== 'FAC_C001' && s.spot_id !== 'C001' && !s.spot_id?.startsWith('SPOT_DEMO') && !['SPOT_01', 'SPOT_02', 'SPOT_03'].includes(s.spot_id) && !s.name?.includes('那須ミッドシティホテル') && !s.name?.includes('高福寺'));
        const localRaw = localStorage.getItem('goen_spot_registrations_v1');
        let currentSpots = localRaw ? JSON.parse(localRaw) : [];
        if (!Array.isArray(currentSpots)) currentSpots = [];

        if (currentSpots.length === 0) {
          localStorage.setItem('goen_spot_registrations_v1', JSON.stringify(validSpots));
        } else {
          // 既存スポットマップ（写真素材や公式URL等の実登録データを優先保護）
          const spotMap = new Map();
          currentSpots.forEach(s => {
            if (s && s.spot_id) spotMap.set(s.spot_id, s);
            if (s && s.name) spotMap.set(s.name, s);
          });
          validSpots.forEach(vs => {
            const key = vs.spot_id || vs.name;
            const existing = spotMap.get(key) || (vs.name ? spotMap.get(vs.name) : null);
            if (existing) {
              spotMap.set(key, {
                ...vs,
                ...existing,
                official_url: existing.official_url || vs.official_url || '',
                google_maps_url: existing.google_maps_url || vs.google_maps_url || '',
                assets: (Array.isArray(existing.assets) && existing.assets.length > 0) ? existing.assets : (vs.assets || []),
                video_plans: (Array.isArray(existing.video_plans) && existing.video_plans.length > 0) ? existing.video_plans : (vs.video_plans || []),
                images: (Array.isArray(existing.images) && existing.images.length > 0) ? existing.images : (vs.images || [])
              });
            } else {
              spotMap.set(key, vs);
            }
          });
          const mergedList = Array.from(new Set(spotMap.values()));
          localStorage.setItem('goen_spot_registrations_v1', JSON.stringify(mergedList));
        }
      } catch (_) {}

      if (typeof renderPartnerSpotsListTab === 'function') {
        renderPartnerSpotsListTab();
      }
    }
  } catch (_) {}
}

let isPartnerListeningToCloud = false;

/**
 * 🛡️ 参加企業側スポット合成ヘルパー：写真データ（Base64）を最優先で保護
 */
function mergePartnerSpotRecords(prev, curr) {
  if (!prev) return curr;
  if (!curr) return prev;
  const merged = { ...prev, ...curr };
  
  const prevAssets = Array.isArray(prev.assets) ? prev.assets : [];
  const currAssets = Array.isArray(curr.assets) ? curr.assets : [];

  if (prevAssets.length > 0 && currAssets.length === 0) {
    merged.assets = prevAssets;
  } else if (currAssets.length > 0 && prevAssets.length === 0) {
    merged.assets = currAssets;
  } else if (prevAssets.length > 0 && currAssets.length > 0) {
    // 🛡️ 枚数が多い方をベースにして、写真の欠損（2枚への縮小）を完全防止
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
      
      const bestDataUrl = (ast && ast.dataUrl) || (other && other.dataUrl) || (ast && ast.url) || (other && other.url) || '';
      return { ...ast, ...(other || {}), dataUrl: bestDataUrl };
    });
  }
  return merged;
}

function initPartnerCloudRealtimeSync() {
  if (isPartnerListeningToCloud) return;
  const db = (window.GoenFirebase && window.GoenFirebase.db) || 
             (typeof firebase !== 'undefined' && typeof firebase.firestore === 'function' ? firebase.firestore() : null);
  if (!db) {
    if (window.GoenFirebase && typeof window.GoenFirebase.onReady === 'function') {
      window.GoenFirebase.onReady(() => initPartnerCloudRealtimeSync());
    } else {
      setTimeout(initPartnerCloudRealtimeSync, 500);
    }
    return;
  }
  isPartnerListeningToCloud = true;
  console.log('🔄 [PartnerCloudSync] Firestore shared_network_spots コレクション全体リアルタイム同期リスナー接続中...');

  // コレクション全体のリアルタイム監視（スマホやPCから追加された個別ドキュメントの写真入りデータを即時検知）
  db.collection('shared_network_spots').onSnapshot((snapshot) => {
    if (!snapshot || snapshot.empty) return;
    const cloudSpots = [];
    const masterDocs = [];
    const individualDocs = [];
    snapshot.forEach(doc => {
      if (doc.id === 'master') masterDocs.push(doc);
      else individualDocs.push(doc);
    });

    let deletedIds = [];
    masterDocs.forEach(doc => {
      const d = doc.data();
      if (Array.isArray(d.spots)) cloudSpots.push(...d.spots);
      if (Array.isArray(d.deleted_ids)) deletedIds.push(...d.deleted_ids);
    });
    // 個別ドキュメント（フル写真Base64保持）を優先処理
    individualDocs.forEach(doc => {
      const d = doc.data();
      if (d && d.spot_id) cloudSpots.push(d);
    });

    // ローカルの削除済みIDも統合
    try {
      const rawDel = localStorage.getItem('goen_spot_deleted_ids_v1');
      if (rawDel) {
        const parsed = JSON.parse(rawDel);
        if (Array.isArray(parsed)) deletedIds.push(...parsed);
      }
    } catch (_) {}

    // 削除済み店舗およびデモ・旧店舗を除外
    const isSpotDeleted = (s) => {
      if (!s) return true;
      const id = String(s.spot_id || s.id || '');
      const name = String(s.name || s.storeName || '');
      if (deletedIds.includes(id) || deletedIds.includes(name)) return true;
      if (name.includes('ご縁ガールプロジェクト') || name.includes('Nasu Udon Takumi') || name.includes('Udon Takumi')) return true;
      if (id === 'FAC_C001' || id === 'C001' || id?.startsWith('SPOT_DEMO') || ['SPOT_01', 'SPOT_02', 'SPOT_03'].includes(id)) return true;
      if (name.includes('那須ミッドシティホテル') || name.includes('高福寺') || name === 'Success Shoken') return true;
      return false;
    };

    const validSpots = cloudSpots.filter(s => !isSpotDeleted(s));

    // クラウドの有効ドキュメント（validSpots）を正として、ローカルの写真をマージ
    let localRaw = [];
    try {
      const raw = localStorage.getItem('goen_spot_registrations_v1');
      if (raw) localRaw = JSON.parse(raw);
      if (!Array.isArray(localRaw)) localRaw = [];
    } catch (_) {}

    const localMap = new Map();
    localRaw.forEach(s => { if (s && s.spot_id && !isSpotDeleted(s)) localMap.set(s.spot_id, s); });

    // クラウド側で削除されたものはローカルからも消去するため、validSpots をベースに作成
    const resultMap = new Map();
    validSpots.forEach(s => {
      if (s && s.spot_id) {
        const localSpot = localMap.get(s.spot_id);
        const merged = mergePartnerSpotRecords(localSpot, s);
        // サクセス研究社の初期シードダミー画像2枚（AST_SUCCESS_01, AST_SUCCESS_02、サクセス研究社_オフィス/コンサルティング）は無条件で完全除外
        if (Array.isArray(merged.assets)) {
          merged.assets = merged.assets.filter(a => {
            if (!a) return false;
            const aid = String(a.asset_id || '');
            const aname = String(a.original_name || a.fileName || a.name || a.caption || '');
            const asrc = String(a.dataUrl || a.url || (typeof a === 'string' ? a : ''));
            if (aid === 'AST_SUCCESS_01' || aid === 'AST_SUCCESS_02') return false;
            if (aname.includes('サクセス研究社') || aname.includes('個別ビジネス相談・伴走支援')) return false;
            if (asrc.includes('サクセス研究社') || asrc.includes('個別ビジネス相談・伴走支援')) return false;
            return true;
          });
        }
        resultMap.set(s.spot_id, merged);
      }
    });

    const merged = Array.from(resultMap.values());
    const incomingStr = JSON.stringify(merged);
    const prevStr = JSON.stringify(localRaw.filter(s => !isSpotDeleted(s)));

    if (incomingStr !== prevStr || localRaw.length !== merged.length) {
      console.log('⚡ [PartnerCloudSync] 提携店ポータル: クラウド同期・削除パージ完了 (' + merged.length + ' 件)');
      try {
        localStorage.setItem('goen_spot_registrations_v1', incomingStr);
      } catch (_) {}
      if (typeof renderPartnerSpotsListTab === 'function') {
        renderPartnerSpotsListTab();
      }
    }
  }, (err) => {
    console.warn('⚠️ [PartnerCloudSync] リアルタイム同期リスナー警告:', err.message);
  });
}

if (typeof window !== 'undefined' && typeof setTimeout !== 'undefined') {
  setTimeout(() => { 
    syncNetworkSpotsFromMaster(); 
    initPartnerCloudRealtimeSync();
  }, 50);
}

/**
 * 全ストレージ横断で登録済み紹介先企業・店舗を正規化取得
 */
function getAllNetworkSpotsForPartner() {
  const candidates = [];
  const seenIds = new Set();
  const seenNames = new Set();

  function isObsolete(s) {
    if (!s) return true;
    const id = String(s.spot_id || s.id || '');
    const name = String(s.name || s.storeName || '');
    if (name.includes('ご縁ガールプロジェクト') || name.includes('Nasu Udon Takumi') || name.includes('Udon Takumi')) return true;

    // 削除済みリストチェック
    try {
      const rawDel = localStorage.getItem('goen_spot_deleted_ids_v1');
      if (rawDel) {
        const dIds = JSON.parse(rawDel);
        if (Array.isArray(dIds) && (dIds.includes(id) || dIds.includes(name))) return true;
      }
    } catch (_) {}

    if (name.includes('サクセス研究社') || id === 'SPOT_1791851077045') return false;
    if (id === 'FAC_C001' || id === 'C001' || id === 'SPOT_KOFUKUJI_OFFICIAL') return true;
    if (['SPOT_01', 'SPOT_02', 'SPOT_03', 'SPOT_DEMO_01', 'SPOT_DEMO_02'].includes(id)) return true;
    if (name.includes('那須ミッドシティホテル') || name.includes('高福寺')) return true;
    if (name === 'Success Shoken') return true;
    return false;
  }

  function addSpot(s) {
    if (!s || typeof s !== 'object' || isObsolete(s)) return;
    const info = s.info || {};
    const priv = s.private_info || {};

    const name = s.name || s.storeName || s.store_name || info.name || '';
    if (!name) return;

    const spotId = s.spot_id || s.id || s.store_id || s.storeId || ('SPOT_' + Math.random().toString(36).substr(2, 8));

    // 公式HP
    const official_url = s.official_url || s.hp_url || s.hpUrl || s.url || s.website || s.homepage || info.hp_url || info.official_url || '';

    // Googleマップ
    const google_maps_url = s.google_maps_url || s.googleMapUrl || s.googleUrl || s.google_map || s.map_url || info.googleMapUrl || '';

    // SNS
    const sns_general = s.sns || s.sns_other_url || s.snsUrl || s.sns_url || info.sns || '';
    let instagram_url = s.instagram_url || s.instagramUrl || '';
    let x_url = s.x_url || s.twitter_url || s.xUrl || '';
    let tiktok_url = s.tiktok_url || s.tiktokUrl || '';
    let youtube_url = s.youtube_url || s.youtubeUrl || '';

    if (sns_general) {
      if (sns_general.includes('instagram.com') && !instagram_url) instagram_url = sns_general;
      else if ((sns_general.includes('twitter.com') || sns_general.includes('x.com')) && !x_url) x_url = sns_general;
      else if (sns_general.includes('tiktok.com') && !tiktok_url) tiktok_url = sns_general;
      else if (sns_general.includes('youtube.com') && !youtube_url) youtube_url = sns_general;
      else if (!instagram_url && !x_url) instagram_url = sns_general;
    }

    const address = s.address || s.addr || info.address || '栃木県那須塩原市';
    const category = s.category || s.industry || info.industry || '提携企業・店舗';
    let assets = Array.isArray(s.assets) ? s.assets : (Array.isArray(s.photos) ? s.photos : []);
    
    // サクセス研究社に実写真（茶臼岳山頂等）が入っている場合、シード初期画像（AST_SUCCESS_01, AST_SUCCESS_02）を除外
    if (name.includes('サクセス研究社') && Array.isArray(assets) && assets.length > 2) {
      const customAssets = assets.filter(a => a && a.asset_id !== 'AST_SUCCESS_01' && a.asset_id !== 'AST_SUCCESS_02');
      if (customAssets.length >= 1) assets = customAssets;
    }
    const images = Array.isArray(s.images) ? s.images : [];
    const video_plans = Array.isArray(s.video_plans) ? s.video_plans : [];
    const video_wish = s.video_wish || (video_plans[0]?.wish) || '';

    // 既存候補がある場合は、最新情報（URLや写真アセット等）を安全にマージ補完
    const existingIndex = candidates.findIndex(c => c.spot_id === spotId || c.name === name);
    if (existingIndex >= 0) {
      const prev = candidates[existingIndex];
      candidates[existingIndex] = {
        ...prev,
        official_url: prev.official_url || official_url,
        google_maps_url: prev.google_maps_url || google_maps_url,
        instagram_url: prev.instagram_url || instagram_url,
        x_url: prev.x_url || x_url,
        tiktok_url: prev.tiktok_url || tiktok_url,
        youtube_url: prev.youtube_url || youtube_url,
        assets: (prev.assets && prev.assets.length > 0) ? prev.assets : assets,
        images: (prev.images && prev.images.length > 0) ? prev.images : images,
        video_plans: (prev.video_plans && prev.video_plans.length > 0) ? prev.video_plans : video_plans,
        video_wish: prev.video_wish || video_wish,
        contact_person_name: prev.contact_person_name || s.contact_person_name || priv.contact_person_name || s.representative || info.representative || '',
        contact_phone: prev.contact_phone || s.contact_phone || priv.contact_phone || s.phone || info.phone || '',
        contact_email: prev.contact_email || s.contact_email || priv.contact_email || s.email || info.email || '',
        is_approved: prev.is_approved || Boolean(official_url || google_maps_url)
      };
      return;
    }

    if (seenNames.has(name) || seenIds.has(spotId)) return;
    seenIds.add(spotId);
    seenNames.add(name);

    candidates.push({
      spot_id: spotId,
      management_token: s.management_token || '',
      name,
      category,
      address,
      experience: s.experience || `${name}の公式情報・口コミ・写真を解析し、公式キャラクターが魅力を最大化するショート動画候補として連携されます。`,
      official_url,
      google_maps_url,
      instagram_url,
      x_url,
      tiktok_url,
      youtube_url,
      sns_other_url: sns_general,
      contact_person_name: s.contact_person_name || priv.contact_person_name || s.representative || info.representative || '',
      contact_phone: s.contact_phone || priv.contact_phone || s.phone || info.phone || '',
      contact_email: s.contact_email || priv.contact_email || s.email || info.email || '',
      assets,
      images,
      video_plans,
      video_wish,
      scene_slots: s.scene_slots || {},
      is_approved: s.category_type === 'COOPERATIVE_SPOT' || s.category_type === 'PARTNER_STORE' || Boolean(official_url || google_maps_url),
      createdAt: s.registered_at || s.createdAt || s.created_at || (s.spot_id ? parseInt(s.spot_id.replace(/\D/g, '') || 0) : Date.now())
    });
  }

  // 1. goen_spot_registrations_v1 (管理画面・紹介先登録の実登録最新データ：最優先)
  try {
    const list = JSON.parse(localStorage.getItem('goen_spot_registrations_v1') || '[]');
    if (Array.isArray(list) && list.length > 0) {
      list.forEach(addSpot);
    }
  } catch (_) {}

  // 2. goen_spot_portal_db_v1 (ポータル共通DB)
  try {
    const raw = localStorage.getItem('goen_spot_portal_db_v1');
    if (raw) {
      const db = JSON.parse(raw);
      if (db && Array.isArray(db.spots)) {
        db.spots.forEach(addSpot);
      }
    }
  } catch (_) {}

  // 3. participant_spot_profiles (参加企業プロファイル)
  try {
    const rawProf = localStorage.getItem('participant_spot_profiles');
    if (rawProf) {
      const profs = JSON.parse(rawProf);
      if (Array.isArray(profs)) {
        profs.forEach(addSpot);
      }
    }
  } catch (_) {}

  // 4. リモートキャッシュ（サーバーファイル・未登録時のフォールバック）
  if (Array.isArray(remoteNetworkSpotsCache) && remoteNetworkSpotsCache.length > 0) {
    remoteNetworkSpotsCache.forEach(addSpot);
  }

  // 5. デフォルトシード
  DEFAULT_NETWORK_SEED_SPOTS.forEach(addSpot);

  return candidates;
}

/**
 * ログイン中店舗のエリア・市区町村を取得
 */
function getCurrentShopLocation() {
  try {
    if (typeof partnerStore !== 'undefined' && partnerStore.getCurrentShop) {
      const shop = partnerStore.getCurrentShop();
      if (shop && shop.info && shop.info.address) {
        return shop.info.address;
      }
    }
  } catch (_) {}
  return '那須塩原市';
}

/**
 * 住所からエリアを判定するヘルパー
 */
function matchArea(address, areaKey) {
  if (!address) return false;
  if (areaKey === 'ALL') return true;

  const currentAddr = getCurrentShopLocation();

  if (areaKey === 'MY_LOCAL') {
    // 自店と同じ市区町村（例: 那須塩原市、那須町、大田原市など）
    const matchCity = currentAddr.match(/(\S+?[市区町村])/);
    const city = matchCity ? matchCity[1] : '那須塩原';
    return address.includes(city);
  }
  if (areaKey === 'NORTH_TOCHIGI') {
    return /那須|塩原|大田原|矢板|さくら市|日光/.test(address);
  }
  if (areaKey === 'CENTRAL_TOCHIGI') {
    return /宇都宮|鹿沼|真岡|上三川|芳賀|高根沢/.test(address);
  }
  if (areaKey === 'SOUTH_TOCHIGI') {
    return /小山|栃木市|佐野|足利|下野|野木|壬生/.test(address);
  }
  if (areaKey === 'TOKYO_KANTO') {
    return /東京|神奈川|埼玉|千葉|群馬|茨城/.test(address);
  }
  if (areaKey === 'OTHER') {
    return !/栃木/.test(address);
  }
  return address.includes(areaKey);
}

/**
 * 業種判定ヘルパー
 */
function matchCategory(category, catKey) {
  if (catKey === 'ALL') return true;
  if (!category) return false;

  if (catKey === 'FOOD') {
    return /飲食|カフェ|レストラン|居酒屋|スイーツ|ベーカリー|ラーメン|焼肉|食堂|BAR/.test(category);
  }
  if (catKey === 'HOTEL') {
    return /ホテル|旅館|宿泊|ペンション|ゲストハウス|キャンプ|グランピング/.test(category);
  }
  if (catKey === 'SIGHTSEEING') {
    return /観光|レジャー|牧場|温泉|美術館|博物館|テーマパーク|公園|神社|寺/.test(category);
  }
  if (catKey === 'SHOP') {
    return /ショップ|お土産|小売|直売所|物販|雑貨|菓子|酒|セレクト/.test(category);
  }
  if (catKey === 'EXPERIENCE') {
    return /体験|アクティビティ|ワークショップ|クラフト|陶芸|いちご狩り/.test(category);
  }
  if (catKey === 'BEAUTY') {
    return /美容|サロン|エステ|リラク|整体|マッサージ|ヘア|ネイル/.test(category);
  }
  if (catKey === 'CORP') {
    return /企業|サービス|提携|オフィス|スタジオ|IT|デザイン/.test(category);
  }
  return category.includes(catKey);
}

/**
 * フィルタ・ソート処理を適用
 */
function applySpotsFiltersAndSort() {
  const currentAddr = getCurrentShopLocation();
  const matchCity = currentAddr.match(/(\S+?[市区町村])/);
  const myCity = matchCity ? matchCity[1] : '那須塩原';

  const q = partnerSpotsState.searchQuery.trim().toLowerCase();

  // 1. フィルタリング
  partnerSpotsState.filteredSpots = partnerSpotsState.allSpots.filter(s => {
    // 検索語句
    if (q) {
      const hit = (s.name || '').toLowerCase().includes(q) ||
                  (s.category || '').toLowerCase().includes(q) ||
                  (s.address || '').toLowerCase().includes(q) ||
                  (s.contact_person_name || '').toLowerCase().includes(q);
      if (!hit) return false;
    }

    // エリア
    if (!matchArea(s.address, partnerSpotsState.areaFilter)) return false;

    // 業種
    if (!matchCategory(s.category, partnerSpotsState.categoryFilter)) return false;

    return true;
  });

  // 2. ソート
  partnerSpotsState.filteredSpots.sort((a, b) => {
    if (partnerSpotsState.sortBy === 'NEARBY') {
      const aLocal = (a.address || '').includes(myCity) ? 1 : 0;
      const bLocal = (b.address || '').includes(myCity) ? 1 : 0;
      if (aLocal !== bLocal) return bLocal - aLocal; // 自店エリア優先
      // 同一エリア内は新着順
      return (b.createdAt || 0) - (a.createdAt || 0);
    }
    if (partnerSpotsState.sortBy === 'NEWEST') {
      return (b.createdAt || 0) - (a.createdAt || 0);
    }
    if (partnerSpotsState.sortBy === 'NAME') {
      return (a.name || '').localeCompare(b.name || '', 'ja');
    }
    if (partnerSpotsState.sortBy === 'ASSETS') {
      const countA = (a.official_url ? 1 : 0) + (a.google_maps_url ? 1 : 0) + (a.instagram_url ? 1 : 0) + (a.x_url ? 1 : 0);
      const countB = (b.official_url ? 1 : 0) + (b.google_maps_url ? 1 : 0) + (b.instagram_url ? 1 : 0) + (b.x_url ? 1 : 0);
      return countB - countA;
    }
    return 0;
  });

  // ページ範囲の補正
  const totalPages = Math.ceil(partnerSpotsState.filteredSpots.length / partnerSpotsState.pageSize) || 1;
  if (partnerSpotsState.currentPage > totalPages) {
    partnerSpotsState.currentPage = totalPages;
  }
  if (partnerSpotsState.currentPage < 1) {
    partnerSpotsState.currentPage = 1;
  }
}

/**
 * 紹介企業・店舗一覧タブのメイン描画（親フレーム）
 */
function renderPartnerSpotsListTab() {
  const container = document.getElementById('tab-partner-spots-list');
  if (!container) return;

  partnerSpotsState.allSpots = getAllNetworkSpotsForPartner();
  applySpotsFiltersAndSort();

  // サイドバーのバッジ更新
  const badgeEl = document.getElementById('badge-partner-spots-count');
  if (badgeEl) badgeEl.textContent = `${partnerSpotsState.allSpots.length}件`;

  const currentAddr = getCurrentShopLocation();
  const matchCity = currentAddr.match(/(\S+?[市区町村])/);
  const myCity = matchCity ? matchCity[1] : '那須塩原市';

  // 自店近隣のスポット（ピックアップ候補）
  const nearbySpots = partnerSpotsState.allSpots.filter(s => (s.address || '').includes(myCity)).slice(0, 3);

  // 近隣枠の残数確認
  let spotRemainingBadge = '';
  try {
    const storeId = (typeof partnerStore !== 'undefined' && partnerStore.currentShopId) || 'C001';
    const projs = window.videoStore ? window.videoStore.getProjects(storeId) : [];
    const usedSpot = projs.filter(p => p.slot_no === 3 || p.slot_no === 4).filter(p => p.status !== '空き枠').length;
    const remain = Math.max(0, 2 - usedSpot);
    spotRemainingBadge = `<span style="font-size: 11.5px; background: #fef3c7; color: #92400e; padding: 3px 9px; border-radius: 4px; font-weight: 700; border: 1px solid #fde68a;">🤝 今月の近隣紹介枠: 残り ${remain} 本</span>`;
  } catch (_) {}

  container.innerHTML = `
    <div style="max-width: 1140px; margin: 0 auto;">

      <!-- ヘッダーカード -->
      <div class="card" style="margin-bottom: 20px; background: linear-gradient(135deg, #f0fdf4 0%, #e0f2fe 100%); border: 2px solid #38bdf8; border-radius: 12px; padding: 20px 24px;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 14px; margin-bottom: 12px;">
          <div>
            <div style="font-size: 12px; font-weight: 800; color: #0284c7; margin-bottom: 4px; display: flex; align-items: center; gap: 6px;">
              <span>🌸</span> <span>地域・全国みんなで紹介し合う相互PRネットワーク</span>
              ${spotRemainingBadge}
            </div>
            <h2 style="margin: 0; font-size: 20px; font-weight: 800; color: #0f172a; display: flex; align-items: center; gap: 8px;">
              <span>🤝</span> <span>紹介先・提携企業一覧（ご縁ネットワーク）</span>
              <span style="font-size: 12px; background: #0284c7; color: #fff; padding: 3px 10px; border-radius: 999px; font-weight: 700;">登録総数: ${partnerSpotsState.allSpots.length} 施設</span>
            </h2>
          </div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            <a href="../spot/?ref=${encodeURIComponent((typeof partnerStore !== 'undefined' && partnerStore.currentShopId) || 'C001')}" target="_blank" class="btn btn-warning btn-sm" style="font-weight: 800; background: #ffab00; color: #172b4d; border: none; padding: 8px 14px; text-decoration: none; border-radius: 6px; box-shadow: 0 2px 6px rgba(0,0,0,0.1);">
              ＋ おすすめ店舗・企業を新規登録 ↗
            </a>
            <button class="btn btn-secondary btn-sm" onclick="renderPartnerSpotsListTab()" style="font-weight: 700; padding: 8px 12px;">
              🔄 最新情報に更新
            </button>
          </div>
        </div>

        <p style="margin: 0; font-size: 13px; color: #334155; line-height: 1.6;">
          ご縁ガールに参加している提携店舗や、全国・地域で登録された紹介可能スポットの一覧です。<br>
          気になる企業・店舗を見つけたら、<strong>『🎬 この店舗の紹介動画を依頼する』</strong>ボタンを押すだけで、今月の動画制作枠（月4本のうち近隣紹介枠2本）として自動連携・制作依頼できます！
        </p>

        <!-- 1000店規模でも快適に探せる多機能コントロールバー -->
        <div style="margin-top: 16px; background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 14px 16px; box-shadow: 0 2px 8px rgba(0,0,0,0.04);">
          <!-- 検索入力 -->
          <div style="margin-bottom: 12px; display: flex; gap: 10px; flex-wrap: wrap;">
            <div style="flex: 2; min-width: 280px; position: relative;">
              <input type="text" id="partner-spot-search-input" value="${escapeHtml(partnerSpotsState.searchQuery)}" placeholder="🔍 店舗名、業種、住所（市区町村）、担当者名で検索..." oninput="onPartnerSpotSearchChange(this.value)" style="width: 100%; box-sizing: border-box; padding: 9px 14px; border: 1.5px solid #94a3b8; border-radius: 6px; font-size: 13.5px; background: #fff;">
            </div>
            <div style="flex: 1; min-width: 180px;">
              <select id="partner-spot-sort-select" onchange="onPartnerSpotSortChange(this.value)" style="width: 100%; padding: 9px 12px; border: 1.5px solid #94a3b8; border-radius: 6px; font-size: 13px; background: #fff; font-weight: 600; color: #1e293b;">
                <option value="NEARBY" ${partnerSpotsState.sortBy === 'NEARBY' ? 'selected' : ''}>📍 貴店近隣エリア優先</option>
                <option value="NEWEST" ${partnerSpotsState.sortBy === 'NEWEST' ? 'selected' : ''}>🆕 新着登録順</option>
                <option value="NAME" ${partnerSpotsState.sortBy === 'NAME' ? 'selected' : ''}>🔤 店舗名順（あいうえお順）</option>
                <option value="ASSETS" ${partnerSpotsState.sortBy === 'ASSETS' ? 'selected' : ''}>⭐ 公式情報・SNS充実順</option>
              </select>
            </div>
          </div>

          <!-- エリア＆業種フィルターボタン群 -->
          <div style="display: flex; flex-direction: column; gap: 8px;">
            <!-- エリアフィルター -->
            <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12px;">
              <strong style="color: #475569; min-width: 60px;">🗺️ エリア:</strong>
              <button type="button" class="btn-filter-tag ${partnerSpotsState.areaFilter === 'ALL' ? 'active' : ''}" onclick="onPartnerSpotAreaChange('ALL')">全エリア</button>
              <button type="button" class="btn-filter-tag ${partnerSpotsState.areaFilter === 'MY_LOCAL' ? 'active' : ''}" onclick="onPartnerSpotAreaChange('MY_LOCAL')">📍 貴店周辺（${escapeHtml(myCity)}）</button>
              <button type="button" class="btn-filter-tag ${partnerSpotsState.areaFilter === 'NORTH_TOCHIGI' ? 'active' : ''}" onclick="onPartnerSpotAreaChange('NORTH_TOCHIGI')">那須塩原・那須・大田原</button>
              <button type="button" class="btn-filter-tag ${partnerSpotsState.areaFilter === 'CENTRAL_TOCHIGI' ? 'active' : ''}" onclick="onPartnerSpotAreaChange('CENTRAL_TOCHIGI')">宇都宮・県央</button>
              <button type="button" class="btn-filter-tag ${partnerSpotsState.areaFilter === 'SOUTH_TOCHIGI' ? 'active' : ''}" onclick="onPartnerSpotAreaChange('SOUTH_TOCHIGI')">小山・足利・県南</button>
              <button type="button" class="btn-filter-tag ${partnerSpotsState.areaFilter === 'TOKYO_KANTO' ? 'active' : ''}" onclick="onPartnerSpotAreaChange('TOKYO_KANTO')">東京・関東</button>
              <button type="button" class="btn-filter-tag ${partnerSpotsState.areaFilter === 'OTHER' ? 'active' : ''}" onclick="onPartnerSpotAreaChange('OTHER')">その他全国</button>
            </div>

            <!-- 業種フィルター -->
            <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12px;">
              <strong style="color: #475569; min-width: 60px;">🏷️ 業種:</strong>
              <button type="button" class="btn-filter-tag ${partnerSpotsState.categoryFilter === 'ALL' ? 'active' : ''}" onclick="onPartnerSpotCatChange('ALL')">全業種</button>
              <button type="button" class="btn-filter-tag ${partnerSpotsState.categoryFilter === 'FOOD' ? 'active' : ''}" onclick="onPartnerSpotCatChange('FOOD')">🍽️ 飲食・カフェ</button>
              <button type="button" class="btn-filter-tag ${partnerSpotsState.categoryFilter === 'HOTEL' ? 'active' : ''}" onclick="onPartnerSpotCatChange('HOTEL')">🏨 宿泊・ホテル</button>
              <button type="button" class="btn-filter-tag ${partnerSpotsState.categoryFilter === 'SIGHTSEEING' ? 'active' : ''}" onclick="onPartnerSpotCatChange('SIGHTSEEING')">🏞️ 観光・温泉</button>
              <button type="button" class="btn-filter-tag ${partnerSpotsState.categoryFilter === 'SHOP' ? 'active' : ''}" onclick="onPartnerSpotCatChange('SHOP')">🛍️ お土産・ショップ</button>
              <button type="button" class="btn-filter-tag ${partnerSpotsState.categoryFilter === 'EXPERIENCE' ? 'active' : ''}" onclick="onPartnerSpotCatChange('EXPERIENCE')">🎨 体験・アクティビティ</button>
              <button type="button" class="btn-filter-tag ${partnerSpotsState.categoryFilter === 'BEAUTY' ? 'active' : ''}" onclick="onPartnerSpotCatChange('BEAUTY')">💆 美容・健康</button>
              <button type="button" class="btn-filter-tag ${partnerSpotsState.categoryFilter === 'CORP' ? 'active' : ''}" onclick="onPartnerSpotCatChange('CORP')">🏢 企業・サービス</button>
            </div>
          </div>
        </div>
      </div>

      <!-- スタイル定義 -->
      <style>
        .btn-filter-tag {
          background: #f1f5f9;
          border: 1px solid #cbd5e1;
          color: #334155;
          padding: 4px 10px;
          border-radius: 999px;
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .btn-filter-tag:hover {
          background: #e2e8f0;
          color: #0f172a;
        }
        .btn-filter-tag.active {
          background: #0284c7;
          border-color: #0284c7;
          color: #ffffff;
          font-weight: 700;
          box-shadow: 0 1px 4px rgba(2, 132, 199, 0.3);
        }
        .partner-spot-card:hover {
          transform: translateY(-2px);
          box-shadow: 0 6px 16px rgba(0,0,0,0.08) !important;
          border-color: #38bdf8 !important;
        }
      </style>

      <!-- 件数とページ情報ステータスバー -->
      <div id="partner-spots-status-bar" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; padding: 4px 2px;">
        <!-- 動的更新エリア -->
      </div>

      <!-- スポット一覧カードグリッド -->
      <div id="partner-spots-grid-container" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px; margin-bottom: 24px;">
        <!-- 動的更新エリア -->
      </div>

      <!-- ページネーションバー -->
      <div id="partner-spots-pagination-container" style="display: flex; justify-content: center; align-items: center; gap: 6px; margin-bottom: 36px;">
        <!-- 動的更新エリア -->
      </div>

    </div>
  `;

  renderSpotsCardsAndPagination();
}

/**
 * フィルター適用後のカードとページネーションの再描画
 */
function renderSpotsCardsAndPagination() {
  const statusBar = document.getElementById('partner-spots-status-bar');
  const gridContainer = document.getElementById('partner-spots-grid-container');
  const paginationContainer = document.getElementById('partner-spots-pagination-container');

  if (!gridContainer) return;

  const total = partnerSpotsState.filteredSpots.length;
  const startIdx = (partnerSpotsState.currentPage - 1) * partnerSpotsState.pageSize;
  const endIdx = Math.min(startIdx + partnerSpotsState.pageSize, total);
  const pageSpots = partnerSpotsState.filteredSpots.slice(startIdx, endIdx);
  const totalPages = Math.ceil(total / partnerSpotsState.pageSize) || 1;

  // 1. ステータスバー
  if (statusBar) {
    statusBar.innerHTML = `
      <div style="font-size: 13px; color: #475569; font-weight: 600;">
        <span>該当件数: <strong style="color: #0284c7; font-size: 15px;">${total}</strong> 件</span>
        ${total > 0 ? `<span style="color: #94a3b8; margin: 0 4px;">|</span> <span>${startIdx + 1}〜${endIdx} 件目を表示中</span>` : ''}
      </div>
      <div style="display: flex; align-items: center; gap: 8px;">
        <label style="font-size: 12px; color: #64748b;">1ページの表示件数:</label>
        <select onchange="onPartnerSpotPageSizeChange(this.value)" style="padding: 4px 8px; border: 1px solid #cbd5e1; border-radius: 4px; font-size: 12px; background: #fff;">
          <option value="24" ${partnerSpotsState.pageSize === 24 ? 'selected' : ''}>24件</option>
          <option value="48" ${partnerSpotsState.pageSize === 48 ? 'selected' : ''}>48件</option>
          <option value="96" ${partnerSpotsState.pageSize === 96 ? 'selected' : ''}>96件</option>
        </select>
      </div>
    `;
  }

  // 2. カード一覧
  if (total === 0) {
    gridContainer.innerHTML = `
      <div style="grid-column: 1 / -1; background: #fff; border: 1px dashed #cbd5e1; border-radius: 12px; padding: 48px 20px; text-align: center;">
        <div style="font-size: 36px; margin-bottom: 10px;">🔍</div>
        <strong style="color: #0f172a; font-size: 16px; display: block; margin-bottom: 6px;">条件に一致する企業・店舗が見つかりませんでした</strong>
        <p style="font-size: 13px; color: #64748b; margin-bottom: 16px;">
          検索キーワードを変えるか、エリア・業種のフィルターを「すべて」に戻してお試しください。
        </p>
        <button type="button" class="btn btn-secondary btn-sm" onclick="resetPartnerSpotsFilters()" style="font-weight: 700;">
          🔄 フィルター条件をリセット
        </button>
      </div>
    `;
  } else {
    gridContainer.innerHTML = pageSpots.map(rawS => {
      let s = rawS;
      const localSpot = findSpotWithLocalDataUrl(s.spot_id || s.name);
      if (localSpot) {
        const localAssets = (Array.isArray(localSpot.assets) && localSpot.assets.length > 0) ? localSpot.assets : (Array.isArray(localSpot.images) ? localSpot.images : []);
        const curAssets = (Array.isArray(s.assets) && s.assets.length > 0) ? s.assets : (Array.isArray(s.images) ? s.images : []);
        if (curAssets.length > 0) {
          s = {
            ...s,
            assets: curAssets.map((sa, idx) => {
              if (sa && (sa.dataUrl || sa.url)) return sa;
              const la = localAssets.find(x => x && (
                (x.asset_id && sa.asset_id && x.asset_id === sa.asset_id) ||
                (x.original_name && sa.original_name && x.original_name === sa.original_name) ||
                (x.fileName && sa.fileName && x.fileName === sa.fileName) ||
                (x.slot !== undefined && sa.slot !== undefined && x.slot === sa.slot)
              )) || localAssets[idx];
              return (la && (la.dataUrl || la.url)) ? { ...sa, dataUrl: la.dataUrl || la.url } : sa;
            })
          };
        } else if (localAssets.length > 0) {
          s = { ...s, assets: localAssets };
        }
      }
      return `
        <div class="partner-spot-card" style="background: #ffffff; border: 1.5px solid #e2e8f0; border-radius: 10px; padding: 16px; display: flex; flex-direction: column; justify-content: space-between; box-shadow: 0 2px 6px rgba(0,0,0,0.03); transition: all 0.2s ease;">
          <div>
            <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 6px;">
              <strong style="font-size: 15.5px; color: #0f172a; line-height: 1.35;">
                🏢 ${escapeHtml(s.name)}
              </strong>
              <span style="font-size: 11px; padding: 2px 8px; border-radius: 4px; font-weight: 700; background: #e0f2fe; color: #0369a1; white-space: nowrap;">
                ${escapeHtml(s.category)}
              </span>
            </div>

            <div style="font-size: 12px; color: #64748b; margin-bottom: 8px; line-height: 1.4;">
              📍 ${escapeHtml(s.address)}
            </div>

            ${s.contact_person_name ? `
              <div style="font-size: 11.5px; color: #334155; margin-bottom: 8px; font-weight: 600;">
                👤 担当: ${escapeHtml(s.contact_person_name)} ${s.contact_phone ? `(${escapeHtml(s.contact_phone)})` : ''}
              </div>
            ` : ''}

            <!-- 📸 写真素材サムネイル表示（参加企業側は閲覧のみ・追加不可） -->
            ${(() => {
              const spotPhotoSource = (Array.isArray(s.assets) && s.assets.length > 0) ? s.assets : ((Array.isArray(s.images) && s.images.length > 0) ? s.images : ((Array.isArray(s.photos) && s.photos.length > 0) ? s.photos : []));
              const cleanAssets = spotPhotoSource.filter(a => {
                if (!a) return false;
                const aid = String(a.asset_id || '');
                const aname = String(a.original_name || a.fileName || a.name || a.caption || '');
                const asrc = String(a.dataUrl || a.url || (typeof a === 'string' ? a : ''));
                if (aid === 'AST_SUCCESS_01' || aid === 'AST_SUCCESS_02') return false;
                if (aname.includes('サクセス研究社_オフィス') || aname.includes('サクセス研究社_コンサルティング') || aname.includes('サクセス研究社_コンサ')) return false;
                if (asrc.includes('サクセス研究社') || asrc.includes('個別ビジネス相談・伴走支援')) return false;
                return true;
              });
              if (cleanAssets.length > 0) {
                return `
                  <div style="background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 6px; padding: 6px 10px; margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                    <div style="display: flex; align-items: center; gap: 6px; overflow: hidden;">
                      <span style="font-size: 11px; font-weight: 700; color: #0369a1; background: #e0f2fe; padding: 2px 7px; border-radius: 4px; white-space: nowrap;">📷 写真 ${cleanAssets.length}枚</span>
                      <div style="display: flex; gap: 5px; overflow-x: auto;">
                        ${cleanAssets.slice(0, 5).map(ast => {
                          const src = typeof ast === 'string' ? ast : (ast.dataUrl || ast.url || '');
                          const name = typeof ast === 'string' ? '' : (ast.original_name || ast.fileName || ast.name || '');
                          return src ? `<img src="${escapeHtml(src)}" style="width: 36px; height: 28px; object-fit: cover; border-radius: 4px; border: 1px solid #cbd5e1; cursor: pointer;" onclick="openPartnerSpotDetail('${escapeHtml(s.spot_id || s.name)}'); return false;" title="クリックして拡大確認">` : `
                            <div style="width: 36px; height: 28px; background: #e0f2fe; border: 1px solid #93c5fd; border-radius: 4px; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; cursor: pointer;" onclick="openPartnerSpotDetail('${escapeHtml(s.spot_id || s.name)}'); return false;" title="${escapeHtml(name)}">🖼️</div>
                          `;
                        }).join('')}
                      </div>
                    </div>
                  </div>
                `;
              } else {
                return `
                  <div style="background: #fff7ed; border: 1.5px dashed #f97316; border-radius: 6px; padding: 7px 10px; margin-bottom: 10px; font-size: 11.5px;">
                    <span style="color: #c2410c; font-weight: 700; display: flex; align-items: center; gap: 4px;">
                      <span>⚠️</span> <span>画像が登録されていません</span>
                    </span>
                  </div>
                `;
              }
            })()}

            <!-- 🎬 どんな動画をつくりたいか（制作ご要望・テーマ・動画プラン） -->
            <div style="background: #f0fdf4; border: 1.5px solid #86efac; border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; font-size: 11.5px;">
              <div style="margin-bottom: 6px;">
                <span style="font-weight: 800; color: #166534; font-size: 12px; display: flex; align-items: center; gap: 4px;">
                  <span>🎬</span> <span>店舗が希望する動画制作内容:</span>
                </span>
              </div>

              <!-- キャッチコピー / フック -->
              ${s.hook_type ? `
                <div style="margin-bottom: 6px; color: #14532d; font-weight: 700; background: #fff; padding: 4px 8px; border-radius: 4px; border: 1px dashed #86efac; font-size: 11px;">
                  💡 <strong>フック:</strong> 「${escapeHtml(s.hook_type)}」
                </div>
              ` : ''}

              <!-- 看板名物・主役 -->
              ${s.main_feature ? `
                <div style="margin-bottom: 4px; color: #166534; font-size: 11px;">
                  ✨ <strong>イチオシ主役:</strong> <span style="font-weight: 700; color: #0f172a;">${escapeHtml(s.main_feature)}</span>
                  ${s.feature_points ? `<span style="color: #64748b;">(${escapeHtml(s.feature_points)})</span>` : ''}
                </div>
              ` : ''}

              <!-- 動画プラン（全3本分のテーマ・ご要望） -->
              ${(Array.isArray(s.video_plans) && s.video_plans.length > 0) ? `
                <div style="display: flex; flex-direction: column; gap: 4px; margin-top: 6px;">
                  ${s.video_plans.map((p, pIdx) => `
                    <div style="background: #ffffff; border: 1px solid #bbf7d0; border-radius: 4px; padding: 5px 8px; font-size: 11px; line-height: 1.4;">
                      <span style="font-weight: 800; color: #15803d;">【動画${p.video_index || (pIdx + 1)}】</span>
                      <strong style="color: #0f172a;">${escapeHtml(p.theme || 'テーマ未設定')}</strong>
                      ${p.wish ? `<div style="color: #475569; margin-top: 2px; font-size: 10.5px;">💬 ${escapeHtml(p.wish)}</div>` : ''}
                    </div>
                  `).join('')}
                </div>
              ` : (s.video_wish ? `
                <div style="background: #ffffff; border: 1px solid #bbf7d0; border-radius: 4px; padding: 5px 8px; font-size: 11px; line-height: 1.4; color: #14532d;">
                  <strong>💬 PRご要望:</strong> ${escapeHtml(s.video_wish)}
                </div>
              ` : (s.experience && !s.experience.includes('AI自動抽出モード') ? `
                <div style="background: #ffffff; border: 1px solid #bbf7d0; border-radius: 4px; padding: 5px 8px; font-size: 11px; line-height: 1.4; color: #475569;">
                  <strong>📝 紹介PR内容:</strong> ${escapeHtml(s.experience.slice(0, 60))}${s.experience.length > 60 ? '...' : ''}
                </div>
              ` : `
                <div style="color: #65a30d; font-size: 10.5px; font-style: italic;">
                  ※登録された公式情報・写真をもとにAI動画パイプラインで自動編成
                </div>
              `))}

              <!-- ターゲット層 -->
              ${(Array.isArray(s.target_audience) && s.target_audience.length > 0) ? `
                <div style="margin-top: 6px; font-size: 10.5px; color: #15803d; display: flex; align-items: center; gap: 4px; flex-wrap: wrap;">
                  <span>🎯 ターゲット:</span>
                  ${s.target_audience.map(t => `<span style="background: #ffffff; border: 1px solid #86efac; padding: 1px 6px; border-radius: 999px; font-weight: 600;">${escapeHtml(t)}</span>`).join('')}
                </div>
              ` : ''}
            </div>

            <!-- 登録URLリンク -->
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; margin-bottom: 12px; font-size: 11.5px;">
              <div style="font-weight: 700; color: #475569; margin-bottom: 4px; display: flex; justify-content: space-between; align-items: center;">
                <span>🌐 登録された公式情報:</span>
                ${(s.assets && s.assets.length > 0) ? `<span style="font-size: 11px; background: #e0f2fe; color: #0284c7; padding: 1px 6px; border-radius: 3px; font-weight: 700;">📷 写真 ${s.assets.length}枚</span>` : ''}
              </div>
              <div style="display: flex; flex-wrap: wrap; gap: 6px 12px;">
                ${s.official_url ? `<a href="${escapeHtml(s.official_url)}" target="_blank" style="color: #0284c7; text-decoration: underline; font-weight: 600;">公式HP ↗</a>` : '<span style="color:#94a3b8;">HP未登録</span>'}
                ${s.google_maps_url ? `<a href="${escapeHtml(s.google_maps_url)}" target="_blank" style="color: #0284c7; text-decoration: underline; font-weight: 600;">Googleマップ ↗</a>` : '<span style="color:#94a3b8;">マップ未登録</span>'}
                ${s.instagram_url ? `<a href="${escapeHtml(s.instagram_url)}" target="_blank" style="color: #e1306c; text-decoration: underline; font-weight: 600;">Instagram ↗</a>` : ''}
                ${s.x_url ? `<a href="${escapeHtml(s.x_url)}" target="_blank" style="color: #1da1f2; text-decoration: underline; font-weight: 600;">X ↗</a>` : ''}
              </div>
            </div>
          </div>

          <!-- アクションボタンエリア -->
          <div style="border-top: 1px solid #f1f5f9; padding-top: 12px; margin-top: 4px; display: flex; gap: 8px;">
            <button type="button" class="btn btn-primary btn-sm" onclick="selectSpotForVideoRequest('${escapeHtml(s.spot_id || s.name)}')" style="flex: 2; font-weight: 800; font-size: 12px; padding: 8px 10px; background: #0284c7; color: #fff; border: none; border-radius: 6px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 4px; box-shadow: 0 2px 6px rgba(2, 132, 199, 0.25);">
              <span>🎬</span> <span>この店舗の紹介動画を依頼</span>
            </button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="openPartnerSpotDetail('${escapeHtml(s.spot_id || s.name)}')" style="flex: 1; font-size: 11.5px; padding: 8px 6px;">
              詳細 ↗
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  // 3. ページネーションコントロール
  if (paginationContainer) {
    if (totalPages <= 1) {
      paginationContainer.innerHTML = '';
      return;
    }

    let pagesHtml = '';

    // 前へボタン
    pagesHtml += `
      <button type="button" class="btn-page-nav" onclick="changePartnerSpotPage(${partnerSpotsState.currentPage - 1})" ${partnerSpotsState.currentPage === 1 ? 'disabled style="opacity:0.4; cursor:not-allowed;"' : ''} style="padding: 6px 12px; border: 1px solid #cbd5e1; background: #fff; border-radius: 6px; font-size: 12px; font-weight: 700; cursor: pointer;">
        « 前へ
      </button>
    `;

    // ページ番号ボタン（最大7個のスマート表示）
    const maxVisible = 5;
    let startPage = Math.max(1, partnerSpotsState.currentPage - Math.floor(maxVisible / 2));
    let endPage = Math.min(totalPages, startPage + maxVisible - 1);
    if (endPage - startPage + 1 < maxVisible) {
      startPage = Math.max(1, endPage - maxVisible + 1);
    }

    if (startPage > 1) {
      pagesHtml += `<button type="button" class="btn-page-num" onclick="changePartnerSpotPage(1)" style="padding: 6px 11px; border: 1px solid #cbd5e1; background: #fff; border-radius: 6px; font-size: 12px; font-weight: 600; cursor: pointer;">1</button>`;
      if (startPage > 2) pagesHtml += `<span style="padding: 0 4px; color: #94a3b8;">...</span>`;
    }

    for (let p = startPage; p <= endPage; p++) {
      const isActive = p === partnerSpotsState.currentPage;
      pagesHtml += `
        <button type="button" class="btn-page-num ${isActive ? 'active' : ''}" onclick="changePartnerSpotPage(${p})" style="padding: 6px 11px; border: 1px solid ${isActive ? '#0284c7' : '#cbd5e1'}; background: ${isActive ? '#0284c7' : '#fff'}; color: ${isActive ? '#fff' : '#1e293b'}; border-radius: 6px; font-size: 12px; font-weight: ${isActive ? '800' : '600'}; cursor: pointer;">
          ${p}
        </button>
      `;
    }

    if (endPage < totalPages) {
      if (endPage < totalPages - 1) pagesHtml += `<span style="padding: 0 4px; color: #94a3b8;">...</span>`;
      pagesHtml += `<button type="button" class="btn-page-num" onclick="changePartnerSpotPage(${totalPages})" style="padding: 6px 11px; border: 1px solid #cbd5e1; background: #fff; border-radius: 6px; font-size: 12px; font-weight: 600; cursor: pointer;">${totalPages}</button>`;
    }

    // 次へボタン
    pagesHtml += `
      <button type="button" class="btn-page-nav" onclick="changePartnerSpotPage(${partnerSpotsState.currentPage + 1})" ${partnerSpotsState.currentPage === totalPages ? 'disabled style="opacity:0.4; cursor:not-allowed;"' : ''} style="padding: 6px 12px; border: 1px solid #cbd5e1; background: #fff; border-radius: 6px; font-size: 12px; font-weight: 700; cursor: pointer;">
        次へ »
      </button>
    `;

    paginationContainer.innerHTML = pagesHtml;
  }
}

/**
 * ページ遷移
 */
function changePartnerSpotPage(newPage) {
  const totalPages = Math.ceil(partnerSpotsState.filteredSpots.length / partnerSpotsState.pageSize) || 1;
  if (newPage < 1 || newPage > totalPages) return;
  partnerSpotsState.currentPage = newPage;
  renderSpotsCardsAndPagination();

  const gridContainer = document.getElementById('partner-spots-status-bar');
  if (gridContainer) {
    gridContainer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

/**
 * 1ページ表示件数変更
 */
function onPartnerSpotPageSizeChange(val) {
  partnerSpotsState.pageSize = parseInt(val, 10) || 24;
  partnerSpotsState.currentPage = 1;
  renderSpotsCardsAndPagination();
}

/**
 * 検索語句変更（デバウンス連動）
 */
let searchDebounceTimer = null;
function onPartnerSpotSearchChange(val) {
  partnerSpotsState.searchQuery = val;
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => {
    partnerSpotsState.currentPage = 1;
    applySpotsFiltersAndSort();
    renderSpotsCardsAndPagination();
  }, 150);
}

/**
 * エリアフィルター変更
 */
function onPartnerSpotAreaChange(areaKey) {
  partnerSpotsState.areaFilter = areaKey;
  partnerSpotsState.currentPage = 1;
  applySpotsFiltersAndSort();

  // ボタンスタイル更新
  document.querySelectorAll('.btn-filter-tag').forEach(btn => {
    if (btn.getAttribute('onclick')?.includes('onPartnerSpotAreaChange')) {
      btn.classList.toggle('active', btn.getAttribute('onclick').includes(`'${areaKey}'`));
    }
  });

  renderSpotsCardsAndPagination();
}

/**
 * 業種フィルター変更
 */
function onPartnerSpotCatChange(catKey) {
  partnerSpotsState.categoryFilter = catKey;
  partnerSpotsState.currentPage = 1;
  applySpotsFiltersAndSort();

  // ボタンスタイル更新
  document.querySelectorAll('.btn-filter-tag').forEach(btn => {
    if (btn.getAttribute('onclick')?.includes('onPartnerSpotCatChange')) {
      btn.classList.toggle('active', btn.getAttribute('onclick').includes(`'${catKey}'`));
    }
  });

  renderSpotsCardsAndPagination();
}

/**
 * ソート変更
 */
function onPartnerSpotSortChange(sortVal) {
  partnerSpotsState.sortBy = sortVal;
  partnerSpotsState.currentPage = 1;
  applySpotsFiltersAndSort();
  renderSpotsCardsAndPagination();
}

/**
 * フィルターリセット
 */
function resetPartnerSpotsFilters() {
  partnerSpotsState.searchQuery = '';
  partnerSpotsState.areaFilter = 'ALL';
  partnerSpotsState.categoryFilter = 'ALL';
  partnerSpotsState.sortBy = 'NEARBY';
  partnerSpotsState.currentPage = 1;

  const searchInput = document.getElementById('partner-spot-search-input');
  if (searchInput) searchInput.value = '';

  const sortSelect = document.getElementById('partner-spot-sort-select');
  if (sortSelect) sortSelect.value = 'NEARBY';

  document.querySelectorAll('.btn-filter-tag').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('onclick')?.includes("'ALL'"));
  });

  applySpotsFiltersAndSort();
  renderSpotsCardsAndPagination();
}

/**
 * 🎬 「この店舗の紹介動画を依頼する」クリック時
 * 【完全自動直行】紹介先店舗がすでに登録したテーマ・ご要望・写真素材を用いて、
 * フォームの手入力（動画のテーマ入力等）を完全バイパスし、直ちに動画制作パイプラインを実行・動画を生成する
 */
function selectSpotForVideoRequest(spotId) {
  // 1. 最新のスポット情報を完全取得（登録済みアセット・動画プランを含む）
  let target = partnerSpotsState.allSpots.find(s => s && (s.spot_id === spotId || s.name === spotId));
  
  // LocalStorage の最新データ（写真Base64やプランを含むレコード）を優先探索
  try {
    const rawSpots = JSON.parse(localStorage.getItem('goen_spot_registrations_v1') || '[]');
    const portalSpots = JSON.parse(localStorage.getItem('goen_spot_portal_db_v1') || '[]');
    const candidates = [...rawSpots, ...portalSpots];
    const match = candidates.find(c => c && (c.spot_id === spotId || c.name === spotId || (target && c.name === target.name)));
    if (match) {
      target = { ...target, ...match };
    }
  } catch (_) {}

  if (!target) {
    alert('指定された店舗情報が見つかりませんでした。');
    return;
  }

  // 2. 紹介先店舗が登録したご要望・素材の抽出
  const spotWish = target.video_wish ||
                   (target.video_plans && target.video_plans[0]?.wish) ||
                   (target.video_plans && target.video_plans[0]?.theme) ||
                   `${target.name} 様の魅力PR・地域連携ショート動画`;
  const assetCount = (target.assets || []).length;

  // 3. 現在の参加企業（依頼元企業）情報の特定
  const currentShop = (typeof partnerStore !== 'undefined' && partnerStore.getCurrentShop) ? partnerStore.getCurrentShop() : null;
  const storeId = currentShop?.info?.id || partnerStore?.currentShopId || "C001";
  const storeName = currentShop?.info?.name || "那須ミッドシティホテル";
  const storeInfo = currentShop?.info || {};

  // ★ 参加企業専属キャラクターの特定（参加企業自身のキャラクターを使って制作） ★
  let partnerCharName = storeInfo.character || "";
  if (!partnerCharName && typeof CHARACTER_BINDINGS !== "undefined" && CHARACTER_BINDINGS[storeId]) {
    partnerCharName = CHARACTER_BINDINGS[storeId].character_name || "";
  }
  if (!partnerCharName) {
    if (storeInfo.address && storeInfo.address.includes("那須町")) {
      partnerCharName = "那須乃つつじ";
    } else if (storeInfo.address && storeInfo.address.includes("大田原")) {
      partnerCharName = "大俵ちか";
    } else {
      partnerCharName = "狩野みるく";
    }
  }

  let partnerCharId = "CHAR_MILK";
  let sampleVideoUrl = "../assets/karino-milk-reference-web.mp4";
  let partnerCostumeId = "COST_C001_HOTEL";

  if (partnerCharName.includes("つつじ")) {
    partnerCharId = "CHAR_TSUTSUJI";
    sampleVideoUrl = "../assets/nasuno-tsutsuji-sample-web.mp4";
    partnerCostumeId = "COST_C002_TEMPLE";
  } else if (partnerCharName.includes("ちか")) {
    partnerCharId = "CHAR_CHIKA";
    sampleVideoUrl = "../assets/otawara-chika-sample-web.mp4";
    partnerCostumeId = "COST_C003_TOURIS";
  }

  // 4. 発注・生成の確認ダイアログ
  const confirmMsg = `🎬 【${target.name}】様の紹介動画を制作・生成しますか？\n\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `【参加企業キャラクターで紹介動画を即座に制作】\n` +
    `・紹介先店舗: ${target.name} 様\n` +
    `・業種: ${target.category || '未設定'}\n` +
    `・動画担当キャラクター: 🌸 ${partnerCharName}（貴社の専属守護ガール）\n` +
    `・紹介先のPRご要望: ${spotWish}\n` +
    `・登録済み写真素材: ${assetCount}枚 連携完了\n` +
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
    `※紹介先が希望した内容を、貴社の専属キャラクター「${partnerCharName}」が魅力的に紹介するショート動画を即時生成します。`;

  if (!confirm(confirmMsg)) return;

  const now = new Date();
  const currentMonth = now.toISOString().slice(0, 7);
  const [year, month] = currentMonth.split("-");
  const requestId = "REQ_" + Date.now().toString().slice(-6);

  // 5. 動画制作リクエスト（Request）の作成
  const newRequest = {
    id: requestId,
    date: now.toLocaleDateString("ja-JP"),
    type: "spot",
    target_spot: target.name,
    target_spot_id: target.spot_id,
    store_id: storeId,
    store_name: storeName,
    shopName: storeName,
    character_name: partnerCharName,
    character_id: partnerCharId,
    theme: `【近隣紹介】${target.name} 様の魅力PR`,
    hp_url: target.official_url || "",
    google_url: target.google_maps_url || "",
    sns_url: [target.instagram_url, target.x_url, target.tiktok_url, target.youtube_url].filter(Boolean).join("\n"),
    video_wish: spotWish,
    images: target.assets || [],
    video_plans: target.video_plans || [],
    description: `【近隣紹介動画・自動発注】\n・対象店舗: ${target.name}\n・所在地: ${target.address || '登録済み'}\n・公式情報: ${target.google_maps_url || target.official_url || '登録済み'}\n・制作キャラ: ${partnerCharName}\n・店舗のご要望: ${spotWish}\n・提供写真: ${assetCount}枚`,
    status: "制作受付済み（運営進行中）",
    created_at: now.toISOString()
  };

  // partnerStore への保存
  if (typeof partnerStore !== "undefined" && partnerStore.data) {
    const shop = partnerStore.data[storeId] || partnerStore.getCurrentShop();
    if (shop) {
      if (!shop.requests) shop.requests = [];
      shop.requests.push(newRequest);
      partnerStore.save(partnerStore.data);
    }
  }

  // 6. 月次動画スロット（スロット3または4の近隣紹介枠）に即時投入＆動画生成
  let slotNo = 3;
  if (window.videoStore && window.videoStore.data && window.videoStore.data.projects) {
    const existingProjects = window.videoStore.data.projects.filter(p => p.store_id === storeId && p.month === currentMonth);
    const spot3 = existingProjects.find(p => p.slot_no === 3);
    const spot4 = existingProjects.find(p => p.slot_no === 4);
    if (spot3 && !spot4) slotNo = 4;
    else slotNo = 3;
  }

  const newProject = {
    project_id: `PROJ_${year}${month}_${storeId}_0${slotNo}_${target.spot_id ? target.spot_id.slice(-4) : Date.now().toString().slice(-4)}`,
    store_id: storeId,
    store_name: storeName,
    month: currentMonth,
    slot_no: slotNo,
    type: "spot",
    target_spot: target.name,
    target_spot_id: target.spot_id,
    theme_category: "近隣提携スポット紹介",
    title: `【近隣紹介】${target.name} の魅力＆立ち寄り案内`,
    hook_3sec: `ホテルからすぐ！地元で話題の「${target.name}」さんって知ってる？`,
    script_summary: `提携ホテルのお客様へ向けて、近隣の魅力スポット「${target.name}」をご紹介！店舗様が登録された公式素材（${assetCount}枚）とこだわり要望をもとに貴社専属の守護ガール「${partnerCharName}」が魅力を発信します。\n【店舗要望】: ${spotWish}`,
    character_id: partnerCharId,
    character_name: partnerCharName,
    costume_id: partnerCostumeId,
    video_url: sampleVideoUrl,
    delivery_type: "PREVIEW_DEMO",
    is_demo_delivery: true,
    status: "店舗確認待ち",
    assets: target.assets || [],
    video_plans: target.video_plans || [],
    created_at: now.toISOString()
  };

  if (window.videoStore) {
    window.videoStore.addRequest(newRequest);
    if (!window.videoStore.data.projects) window.videoStore.data.projects = [];
    const pIdx = window.videoStore.data.projects.findIndex(p => p.store_id === storeId && p.month === currentMonth && p.slot_no === slotNo);
    if (pIdx !== -1) {
      window.videoStore.data.projects[pIdx] = newProject;
    } else {
      window.videoStore.data.projects.unshift(newProject);
    }
    window.videoStore.save(window.videoStore.data);
    window.videoStore.addAuditLog("近隣動画自動生成", `【${storeName}】より紹介先【${target.name}】様の動画制作を開始・月次スロット${slotNo}に生成`);
  }

  // 7. パイプラインを STEP 10（月次動画スロット発注完了）へ前進
  try {
    const pipeRaw = localStorage.getItem('goen_girl_workflow_pipeline_v1');
    if (pipeRaw) {
      const pipelines = JSON.parse(pipeRaw);
      const targetPipe = pipelines.find(p => p.shopName === storeName || (storeName && p.shopName.includes(storeName)) || p.id === storeId);
      if (targetPipe && targetPipe.currentStep < 10) {
        targetPipe.currentStep = 10;
        targetPipe.videoOrderedAt = now.toISOString();
        targetPipe.statusText = "月次動画スロット発注完了";
        localStorage.setItem('goen_girl_workflow_pipeline_v1', JSON.stringify(pipelines));
      }
    }
  } catch (_) {}

  // 8. 紹介先スポットのステータス更新
  target.video_status = '制作進行中（サンプル生成完了）';
  target.ordered_by_partner = storeName;
  target.ordered_at = now.toISOString();
  if (typeof upsertStoredSpot === 'function') {
    upsertStoredSpot(target);
  }

  // 9. 画面を「自店の動画を依頼 ＆ 確認・納品（月次動画）」タブへ切り替え、動画プレビュー位置へスクロール
  if (typeof switchTab === 'function') {
    switchTab('request');
  }

  // フォームではなく、動画プレビュー・月次メーターへスクロール！
  setTimeout(() => {
    if (typeof renderPartnerMonthlyVideoSection === 'function') {
      renderPartnerMonthlyVideoSection();
    }
    if (typeof renderMonthlyQuotaMeter === 'function') {
      renderMonthlyQuotaMeter();
    }
    renderSpotsCardsAndPagination();

    const videoSection = document.getElementById('partner-monthly-quota-meter-container') ||
                         document.getElementById('partner-monthly-video-section') ||
                         document.getElementById('video-requests-list');
    if (videoSection) {
      videoSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, 100);

  alert(`🎬 【${target.name}】様の紹介動画を制作開始しました！\n\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n【紹介先登録素材を完全連携】\n・対象店舗: ${target.name}\n・制作希望: ${spotWish}\n・登録写真: ${assetCount}枚 連携完了\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\nAI動画パイプラインが即座に起動し、今月の近隣紹介スロット（スロット${slotNo}）に【確認用SAMPLE動画】が生成されました！\n画面の動画プレビューよりご確認ください。`);
}

/**
 * 紹介先モードを解除して自店PRモードに戻す
 */
function clearSelectedSpotMode() {
  const banner = document.getElementById('partner-selected-spot-banner');
  if (banner) banner.style.display = 'none';

  const hpInput = document.getElementById('req-hp-url');
  const googleInput = document.getElementById('req-google-url');
  const snsInput = document.getElementById('req-sns-url');

  // 自店の情報に戻す
  const shop = (typeof partnerStore !== 'undefined' && partnerStore.getCurrentShop) ? partnerStore.getCurrentShop() : {};
  if (hpInput) hpInput.value = shop.info?.hp_url || '';
  if (googleInput) googleInput.value = shop.info?.googleMapUrl || '';
  if (snsInput) snsInput.value = shop.info?.sns || '';

  const submitBtn = document.querySelector('#form-video-request button[type="submit"]');
  if (submitBtn) {
    submitBtn.innerHTML = `<span>🎬 上記URLで運営へ動画制作を依頼する</span>`;
    submitBtn.removeAttribute('data-target-spot-name');
    submitBtn.removeAttribute('data-target-spot-id');
  }
}

/**
 * 🛡️ ローカルストレージ全体から写真データ（Base64のdataUrl）を探索して補完するディープスキャンエンジン
 */
function findSpotWithLocalDataUrl(spotId) {
  if (typeof localStorage === 'undefined' || !spotId) return null;
  const targetId = String(spotId).trim();
  const lowerId = targetId.toLowerCase();

  const candidates = [];
  const pushCandidate = (item) => {
    if (!item || typeof item !== 'object') return;
    const sid = String(item.spot_id || item.id || item.store_id || '').trim();
    const sname = String(item.name || item.storeName || item.store_name || (item.info && item.info.name) || '').trim();
    if (sid === targetId || sid.toLowerCase() === lowerId || sname === targetId || targetId.includes(sname) || sname.includes(targetId)) {
      candidates.push(item);
    }
  };

  // 1. goen_spot_registrations_v1
  try {
    const primary = JSON.parse(localStorage.getItem('goen_spot_registrations_v1') || '[]');
    if (Array.isArray(primary)) primary.forEach(pushCandidate);
  } catch (_) {}

  // 2. window 上のキャッシュ
  if (window.allSpotsCache && Array.isArray(window.allSpotsCache)) {
    window.allSpotsCache.forEach(pushCandidate);
  }

  // 3. その他全 localStorage キー
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || key === 'goen_spot_registrations_v1') continue;
      try {
        const val = JSON.parse(localStorage.getItem(key));
        if (Array.isArray(val)) val.forEach(pushCandidate);
        else if (val && typeof val === 'object') {
          pushCandidate(val);
          if (Array.isArray(val.spots)) val.spots.forEach(pushCandidate);
          Object.values(val).forEach(pushCandidate);
        }
      } catch (_) {}
    }
  } catch (_) {}

  if (candidates.length === 0) return null;

  // 写真の dataUrl を持っている候補を最優先で統合
  let best = candidates[0];
  for (const c of candidates) {
    const bestAssets = Array.isArray(best.assets) ? best.assets : (Array.isArray(best.images) ? best.images : []);
    const cAssets = Array.isArray(c.assets) ? c.assets : (Array.isArray(c.images) ? c.images : []);
    const bestHasDataUrl = bestAssets.some(a => a && (a.dataUrl || a.url));
    const cHasDataUrl = cAssets.some(a => a && (a.dataUrl || a.url));
    if (!bestHasDataUrl && cHasDataUrl) {
      best = c;
    } else if (bestHasDataUrl && cHasDataUrl) {
      best.assets = bestAssets.map((ba, idx) => {
        if (ba && (ba.dataUrl || ba.url)) return ba;
        const matched = cAssets.find(ca => ca && (
          (ca.asset_id && ba.asset_id && ca.asset_id === ba.asset_id) ||
          (ca.original_name && ba.original_name && ca.original_name === ba.original_name) ||
          (ca.fileName && ba.fileName && ca.fileName === ba.fileName) ||
          (ca.slot !== undefined && ba.slot !== undefined && ca.slot === ba.slot)
        )) || cAssets[idx];
        if (matched && (matched.dataUrl || matched.url)) {
          return { ...ba, dataUrl: matched.dataUrl || matched.url };
        }
        return ba;
      });
    }
  }
  return best;
}

/**
 * 詳細モーダル表示
 */
function openPartnerSpotDetail(spotId) {
  let s = partnerSpotsState.allSpots.find(x => x && (x.spot_id === spotId || x.name === spotId));
  
  // 🛡️ 最優先：ローカルストレージからBase64写真（dataUrl）を深層補完
  const localSpot = findSpotWithLocalDataUrl(spotId);
  if (localSpot) {
    if (!s) {
      s = localSpot;
    } else {
      const localAssets = (Array.isArray(localSpot.assets) && localSpot.assets.length > 0) ? localSpot.assets : (Array.isArray(localSpot.images) ? localSpot.images : []);
      const currentAssets = (Array.isArray(s.assets) && s.assets.length > 0) ? s.assets : (Array.isArray(s.images) ? s.images : []);
      
      if (currentAssets.length > 0) {
        s.assets = currentAssets.map((sa, idx) => {
          if (sa && (sa.dataUrl || sa.url)) return sa;
          const la = localAssets.find(x => x && (
            (x.asset_id && sa.asset_id && x.asset_id === sa.asset_id) ||
            (x.original_name && sa.original_name && x.original_name === sa.original_name) ||
            (x.fileName && sa.fileName && x.fileName === sa.fileName) ||
            (x.slot !== undefined && sa.slot !== undefined && x.slot === sa.slot)
          )) || localAssets[idx];
          if (la && (la.dataUrl || la.url)) {
            return { ...sa, dataUrl: la.dataUrl || la.url };
          }
          return sa;
        });
      } else if (localAssets.length > 0) {
        s.assets = localAssets;
      }
    }
  }

  if (!s) {
    alert('店舗情報が見つかりませんでした。');
    return;
  }

  let modalArea = document.getElementById('partner-spot-detail-modal-area');
  if (!modalArea) {
    modalArea = document.createElement('div');
    modalArea.id = 'partner-spot-detail-modal-area';
    document.body.appendChild(modalArea);
  }

  modalArea.innerHTML = `
    <div style="position:fixed; inset:0; top:0; left:0; width:100vw; height:100vh; background:rgba(15,23,42,0.7); backdrop-filter:blur(3px); z-index:999999; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;" onclick="if(event.target === this) this.parentElement.innerHTML = '';">
      <div style="background:#ffffff; border-radius:12px; width:100%; max-width:680px; max-height:88vh; overflow-y:auto; box-shadow:0 16px 48px rgba(0,0,0,0.3); padding:24px; position:relative;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:1px solid #e2e8f0; padding-bottom:12px; margin-bottom:16px;">
          <div>
            <span style="font-size:11px; background:#e0f2fe; color:#0369a1; padding:2px 8px; border-radius:4px; font-weight:700;">🏢 紹介先・提携企業詳細</span>
            <h3 style="margin:4px 0 0; font-size:18px; font-weight:800; color:#0f172a;">${escapeHtml(s.name)}</h3>
            <small style="color:#64748b; font-size:11px;">ID: <code>${escapeHtml(s.spot_id)}</code></small>
          </div>
          <button style="border:none; background:none; font-size:26px; cursor:pointer; color:#64748b; line-height:1;" onclick="this.closest('#partner-spot-detail-modal-area').innerHTML = '';">×</button>
        </div>

        <!-- 登録URLリンク -->
        <div style="background:#f0f9ff; border:1px solid #b9e6fe; border-radius:8px; padding:12px; margin-bottom:14px; font-size:12.5px;">
          <strong style="color:#0369a1; display:block; margin-bottom:6px;">🌐 公式URL・各種SNSリンク（動画素材ソース）</strong>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
            <div><strong>公式HP:</strong> ${s.official_url ? `<a href="${escapeHtml(s.official_url)}" target="_blank" style="color:#0284c7; word-break:break-all;">開く ↗</a>` : '<span style="color:#94a3b8;">未登録</span>'}</div>
            <div><strong>Googleマップ:</strong> ${s.google_maps_url ? `<a href="${escapeHtml(s.google_maps_url)}" target="_blank" style="color:#0284c7; word-break:break-all;">開く ↗</a>` : '<span style="color:#94a3b8;">未登録</span>'}</div>
            <div><strong>Instagram:</strong> ${s.instagram_url ? `<a href="${escapeHtml(s.instagram_url)}" target="_blank" style="color:#0284c7; word-break:break-all;">開く ↗</a>` : '<span style="color:#94a3b8;">未登録</span>'}</div>
            <div><strong>X (Twitter):</strong> ${s.x_url ? `<a href="${escapeHtml(s.x_url)}" target="_blank" style="color:#0284c7; word-break:break-all;">開く ↗</a>` : '<span style="color:#94a3b8;">未登録</span>'}</div>
          </div>
        </div>

        <!-- 🎬 どんな動画をつくりたいか（制作ご要望・テーマ・動画プラン全3本） -->
        <div style="background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%); border: 2px solid #86efac; border-radius: 10px; padding: 16px; margin-bottom: 16px;">
          <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 10px;">
            <span style="font-size: 20px;">🎬</span>
            <strong style="color: #166534; font-size: 15px;">店舗が希望する動画制作内容・PRプラン</strong>
          </div>

          <!-- フック / キャッチコピー -->
          ${s.hook_type ? `
            <div style="background: #fff; border: 1.5px dashed #86efac; border-radius: 6px; padding: 8px 12px; margin-bottom: 10px;">
              <span style="font-size: 11px; font-weight: 800; color: #15803d; display: block; margin-bottom: 2px;">冒頭フック・キャッチコピー:</span>
              <div style="font-size: 13.5px; font-weight: 800; color: #14532d;">「${escapeHtml(s.hook_type)}」</div>
            </div>
          ` : ''}

          <!-- 主役名物 ＆ こだわり -->
          <div style="display: grid; grid-template-columns: ${s.main_feature && s.feature_points ? '1fr 1fr' : '1fr'}; gap: 8px; margin-bottom: 10px;">
            ${s.main_feature ? `
              <div style="background: #fff; border: 1px solid #bbf7d0; border-radius: 6px; padding: 8px 10px;">
                <span style="font-size: 11px; font-weight: 700; color: #166534; display: block;">✨ イチオシ主役（名物・看板）:</span>
                <strong style="font-size: 13px; color: #0f172a;">${escapeHtml(s.main_feature)}</strong>
              </div>
            ` : ''}
            ${s.feature_points ? `
              <div style="background: #fff; border: 1px solid #bbf7d0; border-radius: 6px; padding: 8px 10px;">
                <span style="font-size: 11px; font-weight: 700; color: #166534; display: block;">🔥 こだわり・限定感・数字:</span>
                <div style="font-size: 12.5px; color: #334155;">${escapeHtml(s.feature_points)}</div>
              </div>
            ` : ''}
          </div>

          <!-- ターゲット層 -->
          ${(Array.isArray(s.target_audience) && s.target_audience.length > 0) ? `
            <div style="background: #fff; border: 1px solid #bbf7d0; border-radius: 6px; padding: 6px 10px; margin-bottom: 10px; font-size: 12px;">
              <strong style="color: #166534; margin-right: 6px;">🎯 おすすめターゲット層:</strong>
              ${s.target_audience.map(t => `<span style="background: #dcfce7; color: #15803d; font-weight: 700; padding: 2px 8px; border-radius: 4px; font-size: 11px; margin-right: 4px;">${escapeHtml(t)}</span>`).join('')}
            </div>
          ` : ''}

          <!-- 動画プラン一覧（動画1〜3） -->
          ${(Array.isArray(s.video_plans) && s.video_plans.length > 0) ? `
            <div style="margin-top: 10px;">
              <strong style="font-size: 12px; color: #15803d; display: block; margin-bottom: 6px;">📋 具体的な動画テーマ・ご要望（全${s.video_plans.length}本）:</strong>
              <div style="display: flex; flex-direction: column; gap: 8px;">
                ${s.video_plans.map((p, pIdx) => `
                  <div style="background: #ffffff; border: 1.5px solid #a7f3d0; border-radius: 6px; padding: 10px 12px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                      <span style="background: #15803d; color: #fff; font-size: 11px; font-weight: 800; padding: 2px 8px; border-radius: 4px;">
                        【動画${p.video_index || (pIdx + 1)}】
                      </span>
                      <strong style="font-size: 13px; color: #0f172a; flex: 1; margin-left: 8px;">${escapeHtml(p.theme || 'テーマ未設定')}</strong>
                    </div>
                    ${p.wish ? `
                      <div style="font-size: 12px; color: #334155; margin-top: 4px; line-height: 1.5; background: #f8fafc; padding: 6px 8px; border-radius: 4px;">
                        <strong>店舗からのPR要望:</strong> ${escapeHtml(p.wish)}
                      </div>
                    ` : ''}
                  </div>
                `).join('')}
              </div>
            </div>
          ` : (s.video_wish ? `
            <div style="background: #fff; border: 1px solid #bbf7d0; border-radius: 6px; padding: 8px 12px; margin-top: 6px; font-size: 12.5px; color: #14532d; line-height: 1.5;">
              <strong>💬 店舗からの動画制作ご要望:</strong><br>${escapeHtml(s.video_wish)}
            </div>
          ` : '')}

          <!-- 台本・紹介文 -->
          ${s.experience ? `
            <div style="background: #ffffff; border: 1px solid #bbf7d0; border-radius: 6px; padding: 10px 12px; margin-top: 10px;">
              <span style="font-size: 11px; font-weight: 700; color: #15803d; display: block; margin-bottom: 4px;">📝 ショート動画構成案・店舗メッセージ:</span>
              <div style="font-size: 12px; color: #334155; line-height: 1.6; white-space: pre-wrap;">${escapeHtml(s.experience)}</div>
            </div>
          ` : ''}
        </div>

        <!-- 📸 登録された写真素材（各シーン・店舗コメント付き） -->
        ${(() => {
          const spotPhotoSource = (Array.isArray(s.assets) && s.assets.length > 0) ? s.assets : ((Array.isArray(s.images) && s.images.length > 0) ? s.images : ((Array.isArray(s.photos) && s.photos.length > 0) ? s.photos : []));
          const modalAssets = spotPhotoSource.filter(a => {
            if (!a) return false;
            const aid = String(a.asset_id || '');
            const aname = String(a.original_name || a.fileName || a.name || a.caption || '');
            const asrc = String(a.dataUrl || a.url || (typeof a === 'string' ? a : ''));
            if (aid === 'AST_SUCCESS_01' || aid === 'AST_SUCCESS_02') return false;
            if (aname.includes('サクセス研究社_オフィス') || aname.includes('サクセス研究社_コンサルティング') || aname.includes('サクセス研究社_コンサ')) return false;
            if (asrc.includes('サクセス研究社') || asrc.includes('個別ビジネス相談・伴走支援')) return false;
            return true;
          });
          if (modalAssets.length > 0) {
            return `
              <div style="background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 14px; margin-bottom: 16px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; flex-wrap: wrap; gap: 6px;">
                  <strong style="color: #1e293b; font-size: 13.5px; display: flex; align-items: center; gap: 6px;">
                    <span>📸</span> 施設・店舗の写真素材
                    <span style="font-size: 11px; background: #e3fcef; color: #006644; padding: 2px 8px; border-radius: 999px; font-weight: 700;">
                      登録済: ${modalAssets.length} 枚
                    </span>
                  </strong>
                  <span style="font-size: 11px; color: #64748b;">各シーンのこだわり写真</span>
                </div>
                <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(115px, 1fr)); gap: 10px;">
                  ${modalAssets.map((ast, idx) => {
                    const src = typeof ast === 'string' ? ast : (ast.dataUrl || ast.url || '');
                    const fileName = typeof ast === 'string' ? `写真 ${idx+1}` : (ast.original_name || ast.fileName || `写真 ${idx+1}`);
                    const defaultSlots = ['店舗外観・入り口', '店内・空間', '看板メニュー・名物', 'こだわり・体験', 'スタッフ・おもてなし'];
                    let comment = (ast.comment && !ast.comment.includes('コメントなし') && !defaultSlots.includes(ast.comment)) ? ast.comment : '';
                    if (!comment && ast.caption && !ast.caption.includes('コメントなし') && !defaultSlots.includes(ast.caption)) {
                      comment = ast.caption;
                    }
                    const badgeText = comment || fileName.replace(/\.[^/.]+$/, '');
                    const hasImage = Boolean(src && (src.startsWith('data:image') || src.startsWith('http') || src.startsWith('/assets/')));
                    return `
                      <div style="background: #fff; border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px; text-align: center; position: relative; box-shadow: 0 1px 3px rgba(0,0,0,0.06);">
                        <div style="width: 100%; height: 78px; overflow: hidden; border-radius: 4px; background: #f1f5f9; display: flex; align-items: center; justify-content: center; position: relative;">
                          ${hasImage ? `
                            <img src="${escapeHtml(src)}" alt="${escapeHtml(fileName)}" style="width: 100%; height: 100%; object-fit: cover; cursor: pointer; transition: transform 0.15s ease;" onmouseover="this.style.transform='scale(1.05)';" onmouseout="this.style.transform='scale(1)';" onclick="window.previewSpotPhotoModal(this.src, '${escapeHtml(fileName)}', '${escapeHtml(badgeText)}')" title="クリックで写真・画像を拡大表示">
                          ` : `
                            <div style="width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; background: #f0fdf4; color: #166534; padding: 4px;">
                              <span style="font-size: 18px;">📷</span>
                              <span style="font-size: 9.5px; font-weight: 800; color: #15803d;">登録写真</span>
                            </div>
                          `}
                        </div>
                        <div style="font-size: 10.5px; font-weight: 700; color: #1e293b; margin-top: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHtml(fileName)}">${escapeHtml(fileName)}</div>
                        ${badgeText ? `<div style="font-size: 9.5px; color: #166534; background: #f0fdf4; border-radius: 3px; padding: 2px 4px; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHtml(badgeText)}">${escapeHtml(badgeText)}</div>` : ''}
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            `;
          } else {
            return `
              <div style="background:#fff7ed; border:1.5px dashed #f97316; border-radius:8px; padding:12px; margin-bottom:16px; font-size:12px; color:#c2410c; display:flex; align-items:center; gap:8px;">
                <span>⚠️ 写真素材がまだ登録されていません。公式URLから素材を抽出または運営事務局へお問い合わせください。</span>
              </div>
            `;
          }
        })()}


        <!-- 基本情報（所在地・担当者・連絡先） -->
        <table style="width:100%; font-size:12.5px; border-collapse:collapse; margin-bottom:16px; background:#fafafa; border:1px solid #e2e8f0; border-radius:6px; padding:6px;">
          <tr><th style="text-align:left; width:22%; padding:6px 10px; color:#475569;">業種</th><td style="padding:6px 10px;">${escapeHtml(s.category)}</td></tr>
          <tr><th style="text-align:left; padding:6px 10px; color:#475569;">所在地</th><td style="padding:6px 10px;">${escapeHtml(s.address)}</td></tr>
          <tr><th style="text-align:left; padding:6px 10px; color:#475569;">担当者</th><td style="padding:6px 10px;">${escapeHtml(s.contact_person_name || '未登録')}</td></tr>
          <tr><th style="text-align:left; padding:6px 10px; color:#475569;">連絡先</th><td style="padding:6px 10px;">${escapeHtml(s.contact_phone || s.contact_email || '未登録')}</td></tr>
        </table>

        <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #e2e8f0; padding-top:14px;">
          <button type="button" class="btn btn-secondary" onclick="this.closest('#partner-spot-detail-modal-area').innerHTML = '';">閉じる</button>
          <button type="button" class="btn btn-primary" onclick="this.closest('#partner-spot-detail-modal-area').innerHTML = ''; selectSpotForVideoRequest('${escapeHtml(s.spot_id || s.name)}');" style="font-weight:800; background:#0284c7; color:#fff; border:none; padding:10px 18px; border-radius:6px; cursor:pointer;">
            🎬 この店舗の紹介動画を依頼する ↗
          </button>
        </div>
      </div>
    </div>
  `;
}

window.partnerSpotsState = partnerSpotsState;
window.getAllNetworkSpotsForPartner = getAllNetworkSpotsForPartner;
window.renderPartnerSpotsListTab = renderPartnerSpotsListTab;
window.renderSpotsCardsAndPagination = renderSpotsCardsAndPagination;
window.changePartnerSpotPage = changePartnerSpotPage;
window.onPartnerSpotPageSizeChange = onPartnerSpotPageSizeChange;
window.onPartnerSpotSearchChange = onPartnerSpotSearchChange;
window.onPartnerSpotAreaChange = onPartnerSpotAreaChange;
window.onPartnerSpotCatChange = onPartnerSpotCatChange;
window.onPartnerSpotSortChange = onPartnerSpotSortChange;
window.resetPartnerSpotsFilters = resetPartnerSpotsFilters;
window.selectSpotForVideoRequest = selectSpotForVideoRequest;
window.clearSelectedSpotMode = clearSelectedSpotMode;
window.openPartnerSpotDetail = openPartnerSpotDetail;

/**
 * 📸 参加企業側からの写真素材追加アップロード処理（画像圧縮・ローカル保存・クラウド個別同期）
 */
async function handlePartnerSpotPhotoUpload(spotKey, event) {
  const files = event.target.files;
  if (!files || files.length === 0) return;

  const raw = localStorage.getItem('goen_spot_registrations_v1');
  let spots = [];
  try { spots = raw ? JSON.parse(raw) : []; } catch (_) {}
  if (!Array.isArray(spots)) spots = [];

  const targetIdx = spots.findIndex(s => s && (s.spot_id === spotKey || s.name === spotKey));
  if (targetIdx < 0) {
    alert('対象の店舗が見つかりませんでした。');
    return;
  }

  const spot = spots[targetIdx];
  if (!Array.isArray(spot.assets)) spot.assets = [];

  const compressHelper = (file) => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          let w = img.width;
          let h = img.height;
          const maxDim = 800;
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
          resolve(canvas.toDataURL('image/jpeg', 0.65));
        };
        img.onerror = () => resolve(e.target.result || '');
        img.src = e.target.result;
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  };

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    try {
      const dataUrl = await compressHelper(file);
      if (dataUrl) {
        spot.assets.push({
          asset_id: 'AST_PARTNER_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
          original_name: file.name,
          caption: `【写真】${file.name}`,
          dataUrl: dataUrl,
          uploaded_at: new Date().toISOString()
        });
      }
    } catch (_) {}
  }

  spot.updated_at = new Date().toISOString();
  spots[targetIdx] = spot;
  localStorage.setItem('goen_spot_registrations_v1', JSON.stringify(spots));

  // Firestore へも個別ドキュメント保存
  try {
    const db = (window.GoenFirebase && window.GoenFirebase.db) || 
               (typeof firebase !== 'undefined' && typeof firebase.firestore === 'function' ? firebase.firestore() : null);
    if (db && spot.spot_id) {
      const cleanSpot = JSON.parse(JSON.stringify(spot));
      await db.collection('shared_network_spots').doc(cleanSpot.spot_id).set(cleanSpot, { merge: true });
      console.log(`☁️ [PartnerUpload] Firestore shared_network_spots/${cleanSpot.spot_id} へ写真追加保存完了`);
    }
  } catch (err) {
    console.warn('⚠️ [PartnerUpload] クラウド保存スキップ:', err);
  }

  if (typeof renderPartnerSpotsListTab === 'function') {
    renderPartnerSpotsListTab();
  }
}
window.handlePartnerSpotPhotoUpload = handlePartnerSpotPhotoUpload;

// 🔍 写真素材大画面プレビュー（ライトボックス）表示
window.previewSpotPhotoModal = function(src, name, comment) {
  if (!src) return;
  let overlay = document.getElementById('partner-photo-lightbox-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'partner-photo-lightbox-overlay';
    document.body.appendChild(overlay);
  }
  overlay.style.cssText = 'position:fixed; inset:0; top:0; left:0; width:100vw; height:100vh; background:rgba(15,23,42,0.88); backdrop-filter:blur(6px); z-index:100000005; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';
  
  overlay.onclick = function(e) {
    if (e.target === overlay || e.target.classList.contains('lightbox-close-trigger')) {
      overlay.style.display = 'none';
      overlay.innerHTML = '';
    }
  };

  const escHandler = (e) => {
    if (e.key === 'Escape') {
      overlay.style.display = 'none';
      overlay.innerHTML = '';
      window.removeEventListener('keydown', escHandler);
    }
  };
  window.addEventListener('keydown', escHandler);

  overlay.innerHTML = `
    <div style="position:relative; max-width:92vw; max-height:90vh; display:flex; flex-direction:column; align-items:center; background:#0f172a; border-radius:12px; padding:16px; box-shadow:0 25px 50px -12px rgba(0,0,0,0.7); cursor:default; border:1.5px solid #334155; box-sizing:border-box;" onclick="event.stopPropagation()">
      <div style="display:flex; justify-content:space-between; align-items:center; width:100%; margin-bottom:12px; border-bottom:1px solid #334155; padding-bottom:8px; gap:8px;">
        <div style="display:flex; align-items:center; gap:6px; overflow:hidden;">
          <span style="font-size:16px;">📷</span>
          <strong style="color:#f8fafc; font-size:14px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(name || '登録写真素材')}">${escapeHtml(name || '登録写真素材')}</strong>
        </div>
        <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
          <a href="${escapeHtml(src)}" download="${escapeHtml(name || 'spot-photo.jpg')}" style="background:#2563eb; color:#fff; font-size:11.5px; font-weight:700; padding:5px 12px; border-radius:6px; text-decoration:none; display:inline-flex; align-items:center; gap:4px; box-shadow:0 2px 4px rgba(37,99,235,0.3);">💾 ダウンロード</a>
          <button type="button" class="lightbox-close-trigger" style="background:#475569; color:#fff; border:none; border-radius:50%; width:28px; height:28px; font-size:15px; font-weight:800; cursor:pointer; line-height:28px; text-align:center; padding:0;" onclick="const o = document.getElementById('partner-photo-lightbox-overlay'); if(o){o.style.display='none'; o.innerHTML='';}" title="閉じる">✕</button>
        </div>
      </div>
      <div style="display:flex; align-items:center; justify-content:center; overflow:hidden; border-radius:8px; max-width:100%; max-height:calc(85vh - 110px); background:#000;">
        <img src="${escapeHtml(src)}" alt="${escapeHtml(name || '')}" style="max-width:100%; max-height:calc(85vh - 110px); object-fit:contain; border-radius:6px; display:block;">
      </div>
      ${comment ? `
        <div style="margin-top:10px; width:100%; text-align:center;">
          <span style="display:inline-block; font-size:12px; font-weight:700; color:#10b981; background:rgba(16,185,129,0.15); border:1px solid rgba(16,185,129,0.4); padding:4px 12px; border-radius:6px; max-width:90%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
            ${escapeHtml(comment)}
          </span>
        </div>
      ` : ''}
    </div>
  `;
  overlay.style.display = 'flex';
};

