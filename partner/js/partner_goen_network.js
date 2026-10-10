
// ==========================================
// 全国47都道府県マスター＆ドリルダウン状態管理
// ==========================================
const PARTNER_JAPAN_TREE = [
  { region: '北海道・東北', prefs: ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県'] },
  { region: '関東', prefs: ['茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県'] },
  { region: '甲信越・北陸', prefs: ['新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県'] },
  { region: '東海', prefs: ['岐阜県', '静岡県', '愛知県', '三重県'] },
  { region: '近畿', prefs: ['滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県'] },
  { region: '中国・四国', prefs: ['鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県'] },
  { region: '九州・沖縄', prefs: ['福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'] }
];

function extractPartnerPrefAndArea(address) {
  if (!address) return { pref: 'その他', area: '全域・その他' };
  let foundPref = 'その他';
  for (const r of PARTNER_JAPAN_TREE) {
    for (const p of r.prefs) {
      if (address.includes(p) || address.startsWith(p.replace(/[都府県]/, ''))) {
        foundPref = p;
        break;
      }
    }
    if (foundPref !== 'その他') break;
  }

  let rest = address;
  if (foundPref !== 'その他') rest = rest.replace(foundPref, '').trim();

  const match = rest.match(/^([^0-9０-９\s]+?(市|区|町|村|郡[^0-9０-９\s]+?(町|村)))/);
  let area = '全域・その他';
  if (match) {
    area = match[1];
  } else {
    const parts = rest.split(/[\s0-9０-９-]/);
    if (parts[0] && parts[0].length >= 2) area = parts[0];
  }
  return { pref: foundPref, area };
}

// 検索・フィルター状態管理
let partnerSpotFilter = {
  mode: 'nearby', // 'nearby' (近隣距離順) または 'nationwide' (全国47都道府県)
  keyword: '',
  category: 'ALL',
  distance: 'ALL',
  readyOnly: false,
  selectedPref: null, // 全国モード時の選択県
  selectedArea: null  // 全国モード時の選択エリア
};

function switchPartnerSearchMode(mode) {
  partnerSpotFilter.mode = mode;
  if (mode === 'nearby') {
    partnerSpotFilter.selectedPref = null;
    partnerSpotFilter.selectedArea = null;
  }
  renderPartnerGoenCurrentSubtab();
}
window.switchPartnerSearchMode = switchPartnerSearchMode;

function selectPartnerNationwidePref(pref) {
  partnerSpotFilter.selectedPref = pref;
  partnerSpotFilter.selectedArea = null;
  renderPartnerAvailableSpotsList();
}
window.selectPartnerNationwidePref = selectPartnerNationwidePref;

function selectPartnerNationwideArea(area) {
  partnerSpotFilter.selectedArea = area;
  renderPartnerAvailableSpotsList();
}
window.selectPartnerNationwideArea = selectPartnerNationwideArea;

function resetPartnerNationwideLevel(level) {
  if (level === 'all') {
    partnerSpotFilter.selectedPref = null;
    partnerSpotFilter.selectedArea = null;
  } else if (level === 'pref') {
    partnerSpotFilter.selectedArea = null;
  }
  renderPartnerAvailableSpotsList();
}
window.resetPartnerNationwideLevel = resetPartnerNationwideLevel;

function handlePartnerSpotSearch() {
  const keywordInput = document.getElementById('partner-spot-search-query');
  const catSelect = document.getElementById('partner-spot-filter-category');
  const distSelect = document.getElementById('partner-spot-filter-distance');
  const readyCheck = document.getElementById('partner-spot-filter-ready');

  partnerSpotFilter.keyword = keywordInput ? keywordInput.value.trim().toLowerCase() : '';
  partnerSpotFilter.category = catSelect ? catSelect.value : 'ALL';
  partnerSpotFilter.distance = distSelect ? distSelect.value : 'ALL';
  partnerSpotFilter.readyOnly = readyCheck ? readyCheck.checked : false;

  renderPartnerAvailableSpotsList();
}
window.handlePartnerSpotSearch = handlePartnerSpotSearch;

function resetPartnerSpotFilter() {
  partnerSpotFilter = { 
    mode: partnerSpotFilter.mode, 
    keyword: '', 
    category: 'ALL', 
    distance: 'ALL', 
    readyOnly: false,
    selectedPref: null,
    selectedArea: null
  };
  const keywordInput = document.getElementById('partner-spot-search-query');
  const catSelect = document.getElementById('partner-spot-filter-category');
  const distSelect = document.getElementById('partner-spot-filter-distance');
  const readyCheck = document.getElementById('partner-spot-filter-ready');

  if (keywordInput) keywordInput.value = '';
  if (catSelect) catSelect.value = 'ALL';
  if (distSelect) distSelect.value = 'ALL';
  if (readyCheck) readyCheck.checked = false;

  renderPartnerAvailableSpotsList();
}
window.resetPartnerSpotFilter = resetPartnerSpotFilter;



function getPartnerLocalSpots() {
  try {
    const raw = localStorage.getItem('goen_spot_registrations_v1');
    return raw ? JSON.parse(raw) : [];
  } catch (_) { return []; }
}

/**
 * ご縁ガール 企業・店舗パートナーポータル：ご縁ネットワークUI
 * (partner/js/partner_goen_network.js)
 */

let partnerGoenSubtab = 'available';
let partnerAvailableSpots = [];
let partnerEdges = [];

// 店舗ごとの座標マスター（直線距離算出用）
const STORE_COORDINATES = {
  'C001': { lat: 36.933365, lng: 140.017654, name: '那須ミッドシティホテル' },
  'C002': { lat: 37.0455, lng: 139.9912, name: '高野山真言宗 高福寺' },
  'C003': { lat: 36.8745, lng: 140.0198, name: '光丸山法輪寺' }
};

// 2地点間の直線距離計算 (km) - 移動時間は推測せず直線距離のみ表示
function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // 地球の半径 (km)
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return (R * c).toFixed(1);
}

function renderPartnerGoenNetworkTab() {
  const container = document.getElementById('tab-partner-goen-network');
  if (!container) return;

  const currentShopId = window.partnerStore ? window.partnerStore.currentShopId : 'C001';
  const storeInfo = STORE_COORDINATES[currentShopId] || STORE_COORDINATES['C001'];

  container.innerHTML = `
    <!-- ヘッダーバナー -->
    <div style="background: linear-gradient(135deg, #0747a6, #0052cc); border-radius: 12px; padding: 20px 24px; color: #fff; margin-bottom: 20px; box-shadow: 0 4px 12px rgba(7,71,166,0.25); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px;">
      <div>
        <div style="display: flex; align-items: center; gap: 10px;">
          <span style="font-size: 24px;">🌸</span>
          <h2 style="margin: 0; font-size: 18px; font-weight: 800; letter-spacing: -0.5px;">② 近隣のおすすめ店舗の動画制作の許可をとる</h2>
          <span style="background: rgba(255,255,255,0.2); border: 1px solid rgba(255,255,255,0.3); padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700;">現在店舗: ${storeInfo.name} (${currentShopId})</span>
        </div>
        <p style="margin: 6px 0 0; font-size: 12px; opacity: 0.9;">
          自店と一緒に動画で紹介したい近隣のおすすめ店舗へ、動画制作の許可（承諾）を申請します。承諾が得られた店舗から紹介動画を制作できます。（※近隣紹介を希望しない月は、自店動画4本でも制作可能です）
        </p>
      </div>

      <div>
        <button class="btn btn-warning btn-sm" style="background:#ffab00; color:#172b4d; font-weight:800; border:none; padding:8px 16px;" onclick="switchPartnerGoenSubtab('nominate')">
          ✉️ メール例文・添付URLを見る
        </button>
      </div>
    </div>

    <!-- 紹介先を招待してから動画制作を依頼する、一つの流れ -->
    <div style="background: #fff; border: 1px solid var(--partner-line); border-radius: 8px; padding: 6px; margin-bottom: 20px; display: flex; gap: 6px; overflow-x: auto;">
      <button class="btn btn-sm ${partnerGoenSubtab === 'available' ? 'btn-primary' : 'btn-secondary'}" onclick="switchPartnerGoenSubtab('available')">
        ① 許可申請できる近隣店舗一覧
      </button>
      <button class="btn btn-sm ${partnerGoenSubtab === 'nominate' ? 'btn-primary' : 'btn-secondary'}" onclick="switchPartnerGoenSubtab('nominate')">
        ② メール例文・添付URL
      </button>
      <button class="btn btn-sm ${partnerGoenSubtab === 'connected' ? 'btn-primary' : 'btn-secondary'}" onclick="switchPartnerGoenSubtab('connected')">
        ③ 許可の進捗一覧（承諾済み・申請中）
      </button>
      <button class="btn btn-sm ${partnerGoenSubtab === 'received' ? 'btn-primary' : 'btn-secondary'}" onclick="switchPartnerGoenSubtab('received')">
        紹介・公開の通知
      </button>
    </div>

    <!-- サブコンテンツ表示領域 -->
    <div id="partner-goen-subcontent">
      <p style="text-align:center; padding: 24px;">データを読み込み中...</p>
    </div>
  `;

  renderPartnerGoenCurrentSubtab();
}

function switchPartnerGoenSubtab(tab) {
  partnerGoenSubtab = tab;
  renderPartnerGoenNetworkTab();
}

async function renderPartnerGoenCurrentSubtab() {
  const container = document.getElementById('partner-goen-subcontent');
  if (!container) return;

  const currentShopId = window.partnerStore ? window.partnerStore.currentShopId : 'C001';
  const myCoords = STORE_COORDINATES[currentShopId] || STORE_COORDINATES['C001'];

  if (partnerGoenSubtab === 'available') {
    container.innerHTML = '<p style="text-align:center; padding: 20px;">紹介可能な全国施設データを取得中...</p>';

    let spots = [];
    if (window.goenApi?.getPublicSpots) {
      try {
        const res = await window.goenApi.getPublicSpots();
        if (res.ok && res.data?.spots) {
          spots = res.data.spots;
        }
      } catch (_) {}
    }

    const localSpots = getPartnerLocalSpots();
    localSpots.forEach(ls => {
      if (!spots.some(s => s.spot_id === ls.spot_id)) {
        spots.unshift({
          spot_id: ls.spot_id,
          name: ls.name,
          category: ls.category || '紹介先施設',
          category_type: ls.category_type || 'STORE_NOMINATED',
          address: ls.address || '',
          lat: 36.93,
          lng: 139.98,
          experience: ls.experience || '',
          is_video_ready: (ls.assets && ls.assets.length > 0) || false,
          assets: ls.assets || []
        });
      }
    });

    // 距離を計算
    partnerAvailableSpots = spots.map(s => {
      const dist = calculateDistanceKm(myCoords.lat, myCoords.lng, s.lat, s.lng);
      return { ...s, distanceKm: parseFloat(dist) };
    }).sort((a, b) => a.distanceKm - b.distanceKm);

    // モード切替タブ ＆ 検索バーHTML
    container.innerHTML = `
      <!-- モード切り替えバー（近隣 vs 日本全国47都道府県） -->
      <div style="background: #fff; border: 1px solid #dfe1e6; border-radius: 10px; padding: 8px; margin-bottom: 18px; display: flex; gap: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); flex-wrap: wrap;">
        <button class="btn ${partnerSpotFilter.mode === 'nearby' ? 'btn-primary' : 'btn-secondary'}" 
                style="flex: 1; min-width: 220px; font-weight: 800; font-size: 13px; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 10px 16px;" 
                onclick="switchPartnerSearchMode('nearby')">
          <span>📍 自店舗（${escapeHtml(myCoords.name)}）の周辺から探す (距離順)</span>
        </button>
        <button class="btn ${partnerSpotFilter.mode === 'nationwide' ? 'btn-primary' : 'btn-secondary'}" 
                style="flex: 1; min-width: 220px; font-weight: 800; font-size: 13px; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 10px 16px;" 
                onclick="switchPartnerSearchMode('nationwide')">
          <span>🗾 日本全国 47都道府県から探す</span>
          <span style="background: rgba(255,255,255,0.25); padding: 2px 7px; border-radius: 999px; font-size: 11px;">全国対応</span>
        </button>
      </div>

      <!-- 検索・絞り込みフィルターカード -->
      <div class="card" style="margin-bottom: 20px; border: 2px solid #0052cc; box-shadow: 0 4px 14px rgba(0,82,204,0.08); padding: 18px 20px; border-radius: 10px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; flex-wrap: wrap; gap: 8px;">
          <div>
            <h3 style="margin: 0; font-size: 16px; font-weight: 800; color: #0747a6; display: flex; align-items: center; gap: 8px;">
              <span>🔍</span> 近隣・おすすめ店舗の検索・絞り込み
            </h3>
            <span style="font-size: 12px; color: #5e6c84;">
              ${partnerSpotFilter.mode === 'nearby' ? '自店舗から近い順に表示中（距離・業種で絞り込み可能）' : '日本全国47都道府県の全登録施設から検索可能'}
            </span>
          </div>
          <button class="btn btn-secondary btn-sm" onclick="resetPartnerSpotFilter()">
            条件をクリア
          </button>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; align-items: center;">
          <div style="grid-column: span 2; min-width: 260px;">
            <input type="text" id="partner-spot-search-query" class="form-input" 
                   placeholder="🔍 全国店舗名・地域（那須・日光・京都・札幌等）・見どころで検索..." 
                   value="${escapeHtml(partnerSpotFilter.keyword)}" 
                   oninput="handlePartnerSpotSearch()" 
                   style="height: 38px; font-size: 13px;">
          </div>

          <div>
            <select id="partner-spot-filter-category" class="form-select" onchange="handlePartnerSpotSearch()" style="height: 38px; font-size: 13px;">
              <option value="ALL" ${partnerSpotFilter.category === 'ALL' ? 'selected' : ''}>🏢 全業種</option>
              <option value="宿泊" ${partnerSpotFilter.category === '宿泊' ? 'selected' : ''}>宿泊施設・ホテル・旅館</option>
              <option value="飲食" ${partnerSpotFilter.category === '飲食' ? 'selected' : ''}>飲食店・レストラン・カフェ</option>
              <option value="観光" ${partnerSpotFilter.category === '観光' ? 'selected' : ''}>観光施設・レジャー・体験</option>
              <option value="寺社" ${partnerSpotFilter.category === '寺社' ? 'selected' : ''}>寺社・仏閣・歴史名所</option>
              <option value="特産" ${partnerSpotFilter.category === '特産' ? 'selected' : ''}>特産品・お土産・ショップ</option>
            </select>
          </div>

          ${partnerSpotFilter.mode === 'nearby' ? `
            <div>
              <select id="partner-spot-filter-distance" class="form-select" onchange="handlePartnerSpotSearch()" style="height: 38px; font-size: 13px;">
                <option value="ALL" ${partnerSpotFilter.distance === 'ALL' ? 'selected' : ''}>🌐 すべての距離</option>
                <option value="15" ${partnerSpotFilter.distance === '15' ? 'selected' : ''}>🚗 15km以内（すぐ近く）</option>
                <option value="30" ${partnerSpotFilter.distance === '30' ? 'selected' : ''}>🚗 30km以内（同一観光エリア）</option>
                <option value="60" ${partnerSpotFilter.distance === '60' ? 'selected' : ''}>🚗 60km以内（広域・ドライブ）</option>
              </select>
            </div>
          ` : ''}

          <div style="display: flex; align-items: center; gap: 8px;">
            <label style="font-size: 12px; font-weight: 700; color: #172b4d; display: flex; align-items: center; gap: 6px; cursor: pointer; user-select: none;">
              <input type="checkbox" id="partner-spot-filter-ready" 
                     ${partnerSpotFilter.readyOnly ? 'checked' : ''} 
                     onchange="handlePartnerSpotSearch()" 
                     style="transform: scale(1.15);">
              <span>✔ 今すぐ動画制作可能な店舗のみ</span>
            </label>
          </div>
        </div>
      </div>

      <!-- 検索結果件数と結果グリッド表示コンテナ -->
      <div id="partner-available-spots-grid-container"></div>
    `;

    renderPartnerAvailableSpotsList();
  } else if (partnerGoenSubtab === 'nominate') {
    const currentShop = window.partnerStore?.getCurrentShop() || {};
    const shopName = currentShop.info?.name || '自店';
    const spotUrl = 'https://goengirl.com/spot/';

    const mailSubject = `【動画紹介のご相談】${shopName}より動画制作・掲載許可のお願い`;
    const mailBody = `◯◯ 様

いつも大変お世話になっております。${shopName}です。

この度、地域の店舗や魅力をPRするショート動画企画「ご縁ガール」において、
ぜひ日頃からおすすめしている貴店舗様をショート動画でご紹介させていただきたくご連絡いたしました。

動画制作にあたり簡単な掲載許可（承諾）をいただきたく存じます。
※掲載費や制作費用などは一切かかりません（当店の紹介枠にて運営事務局が制作いたします）。

大変お手数をおかけいたしますが、以下のURLより内容をご確認いただき、
掲載のご承諾ボタンを押していただけますと幸いです。

▼ 動画制作・掲載許可のご確認URL
${spotUrl}

何かご不明な点がございましたらお気軽にお知らせください。
どうぞよろしくお願い申し上げます。

--------------------------------------------------
${shopName}
--------------------------------------------------`;

    const lineBody = `いつもお世話になっております！${shopName}です。
この度、地域のPRショート動画にて、ぜひ貴店をご紹介したくご連絡しました！
掲載費用は一切かかりませんので、もしよろしければ以下のURLから動画制作の許可（承諾）をポチッと押していただけると嬉しいです🙇‍♂️✨

▼ 動画制作・掲載許可はこちらから
${spotUrl}`;

    container.innerHTML = `
      <div class="card" style="max-width: 720px; margin: 0 auto;">
        <h3 class="card-title" style="display:flex; align-items:center; gap:8px;">
          <span>✉️</span>
          <span>近隣店舗へのメール送信例文（例題）＆ 添付URL</span>
        </h3>
        <p style="font-size:13px; color:#64748b; margin-bottom:20px; line-height:1.6;">
          近隣のおすすめ店舗へ動画制作の許可をとる際は、以下の<strong>添付URL（https://goengirl.com/spot/）</strong>と<strong>メール送信用の例題</strong>をそのままコピーしてメールやLINEでお送りください。面倒な入力作業は不要です。
        </p>

        <!-- 1. 相手店舗への添付URL -->
        <div style="background:#f0fdf4; border:1.5px solid #22c55e; border-radius:10px; padding:16px; margin-bottom:20px;">
          <label style="display:block; font-weight:800; font-size:13.5px; color:#15803d; margin-bottom:8px;">
            🔗 相手店舗への添付URL（動画制作の許可・承諾ページ）
          </label>
          <div style="display:flex; gap:8px;">
            <input id="network-invite-url" class="form-input" readonly value="${spotUrl}" style="font-size:13px; font-weight:700; color:#0284c7; background:#fff; height:42px;">
            <button type="button" class="btn btn-primary" onclick="copyNetworkInvitationUrl()" style="white-space:nowrap; font-weight:800; background:#16a34a; border:none; padding:0 20px; height:42px; border-radius:6px; cursor:pointer;">📋 URLをコピー</button>
          </div>
          <small style="color:#166534; font-size:11.5px; margin-top:6px; display:block;">※相手店舗がアクセスしてワンタップで動画制作の許可ができる公式ページです</small>
        </div>

        <!-- 2. メール送信の例題（例文テンプレート） -->
        <div style="background:#fff; border:1px solid #cbd5e1; border-radius:10px; padding:18px; margin-bottom:20px; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
            <label style="font-weight:800; font-size:14px; color:#1e293b; display:flex; align-items:center; gap:6px;">
              ✉️ メール送信用の例題（そのまま使える例文テンプレート）
            </label>
            <button type="button" class="btn btn-primary" onclick="copyNetworkInvitationEmail()" style="font-size:12.5px; font-weight:800; background:#0284c7; border:none; padding:6px 16px; border-radius:6px; cursor:pointer;">
              📋 メール本文を丸ごとコピー
            </button>
          </div>
          <div style="margin-bottom:10px;">
            <small style="color:#64748b; font-weight:700; font-size:11.5px;">件名:</small>
            <input id="network-invite-email-subject" class="form-input" readonly value="${escapeHtml(mailSubject)}" style="font-size:12.5px; font-weight:600; background:#f8fafc; margin-top:3px; height:36px;">
          </div>
          <div>
            <small style="color:#64748b; font-weight:700; font-size:11.5px;">本文（添付URL付き）:</small>
            <textarea id="network-invite-email-body" class="form-textarea" rows="16" readonly style="font-size:12.5px; line-height:1.6; background:#f8fafc; margin-top:3px; font-family:monospace;">${escapeHtml(mailBody)}</textarea>
          </div>
        </div>

        <!-- 3. LINE用ショートメッセージ例題 -->
        <div style="background:#fff; border:1px solid #cbd5e1; border-radius:10px; padding:16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:8px;">
            <strong style="color:#059669; font-size:13px; display:flex; align-items:center; gap:6px;">💬 LINE・チャット用 メッセージ例題</strong>
            <button type="button" class="btn btn-secondary btn-sm" onclick="copyNetworkInvitationLine()" style="font-size:11.5px; padding:4px 12px; background:#059669; color:#fff; border:none; border-radius:4px; font-weight:700; cursor:pointer;">📋 LINE文面をコピー</button>
          </div>
          <textarea id="network-invite-line-body" class="form-textarea" rows="5" readonly style="font-size:12px; line-height:1.5; background:#f8fafc; font-family:monospace;">${escapeHtml(lineBody)}</textarea>
        </div>
      </div>
    `;

  } else if (partnerGoenSubtab === 'connected') {
    // あなたがつないだご縁
    container.innerHTML = '<p style="text-align:center; padding: 20px;">つないだご縁の履歴を取得中...</p>';
    const res = await window.goenApi.getGoenEdges();
    let edges = res.ok ? [...res.data.edges] : [];
    const localSpotsForEdges = getPartnerLocalSpots();
    localSpotsForEdges.forEach(ls => {
      if (!edges.some(e => e.target_spot_id === ls.spot_id)) {
        edges.unshift({
          edge_id: 'LOCAL_EDGE_' + ls.spot_id,
          target_spot_id: ls.spot_id,
          target_spot_name: ls.name,
          target_spot_category: ls.category,
          status: ls.category_type === 'COOPERATIVE_SPOT' ? 'CONSENTED' : 'NOMINATED',
          public_setting: true,
          created_at: ls.registered_at || new Date().toISOString()
        });
      }
    });

    container.innerHTML = `
      <div class="card">
        <h3 class="card-title">🤝 紹介先の進捗一覧</h3>
        <p style="font-size:13px; color:#6b778c; margin-bottom:14px;">
          自店舗が動画制作の許可を申請した近隣店舗・施設の進捗状況です。（承諾済みの店舗から動画制作へ進めます）
        </p>

        ${edges.length === 0 ? '<p style="font-size:13px; color:#555; padding:16px;">現在つないだご縁の記録はありません。「新しい施設を推薦する」からご縁を広げましょう。</p>' : `
          <div class="table-container">
            <table class="data-table">
              <thead>
                <tr>
                  <th>紹介先企業・店舗</th>
                  <th>ステータス</th>
                  <th>ご縁の深まり（進捗）</th>
                  <th>公開設定</th>
                  <th>初回記録日時</th>
                </tr>
              </thead>
              <tbody>
                ${edges.map(e => `
                  <tr>
                    <td><strong>${escapeHtml(e.target_spot_name || e.target_spot_id)}</strong><br><small>${escapeHtml(e.target_spot_category || '')}</small></td>
                    <td><span class="badge badge-success">${e.status}</span></td>
                    <td>
                      ${e.status === 'NOMINATED' ? '① 推薦受付済（運営連絡中）' :
                        e.status === 'CONSENTED' ? '② 承諾済・動画選定可能' :
                        e.status === 'FEATURED' ? '③ 動画公開・SNS紹介完了' : e.status}
                    </td>
                    <td>${e.public_setting ? '✔ 双方承諾済・公開' : '非公開'}</td>
                    <td><small>${e.created_at.split('T')[0]}</small></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;

  } else if (partnerGoenSubtab === 'received') {
    // あなたに届いたご縁
    container.innerHTML = `
      <div class="card">
        <h3 class="card-title">💌 自店舗に届いたご縁（他店舗からの紹介）</h3>
        <p style="font-size:13px; color:#6b778c; margin-bottom:14px;">
          近隣の他の提携パートナー様が、貴店舗を紹介先に選んだり、SNSで紹介してくださった記録です。
        </p>

        <div style="background:#fafbfc; border:1px solid #dfe1e6; border-radius:8px; padding:16px; font-size:13px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
            <strong style="color:#0052cc;">光丸山法輪寺 様 より</strong>
            <small style="color:#6b778c;">2026-09-10</small>
          </div>
          <p style="margin-bottom:8px;">
            「那須塩原駅へ戻る観光客の宿泊拠点として、那須ミッドシティホテル様をショート動画第4弾でご紹介させていただきました！」
          </p>
          <span class="badge badge-success">Instagramリールにて紹介完了</span>
        </div>
      </div>
    `;
  }
}

// 招待URL発行。紹介元が紹介先のデータを保持・入力しない設計。
async function handleCreateNetworkInvitation(e) {
  e.preventDefault();
  const customerVisitConfirmed = document.getElementById('invite-customer-visit-confirmation').checked;
  if (!customerVisitConfirmed) {
    alert('紹介先が一般のお客様の来店・利用先であることを確認してください。');
    return;
  }
  const targetName = document.getElementById('invite-target-name')?.value.trim() || '';
  const recommenderNote = document.getElementById('invite-recommender-note')?.value.trim() || '';
  if (!recommenderNote) {
    alert('看板娘に語らせたい店主からの推薦コメントを入力してください。');
    return;
  }

  const res = await window.goenApi.createNetworkInvitation(recommenderNote, customerVisitConfirmed);
  if (res.ok) {
    const recommenderShop = (window.currentPartner && window.currentPartner.info && window.currentPartner.info.name) || '近隣の提携店舗';
    const params = new URLSearchParams({
      invite: res.data.invite_token,
      from: recommenderShop,
      note: recommenderNote,
      target: targetName
    });
    // 本番公式URL（https://goengirl.com/spot/）を使用
    const baseUrl = 'https://goengirl.com/spot/';
    const inviteUrl = `${baseUrl}?${params.toString()}`;

    // 店舗へのメール配信用 例題テンプレート
    const mailSubject = `【動画紹介のご相談】${recommenderShop}より動画制作・掲載許可のお願い`;
    const mailBody = `${targetName || '店舗責任者'} 様

いつも大変お世話になっております。
${recommenderShop}の担当者でございます。

この度、地域の店舗や魅力をPRするショート動画プロジェクト「ご縁ガール」において、自店だけでなく、日頃からおすすめしたい近隣の素敵なお店として、ぜひ${targetName || '貴店舗'}様の魅力をご紹介させていただきたくご連絡いたしました。

【当店からの推薦理由・おすすめポイント】
${recommenderNote}

つきましては、動画制作にあたり掲載の許可（承諾）をいただきたく存じます。
※掲載費や制作費用は一切かかりません（当店の紹介枠にて運営事務局が制作いたします）。

大変お手数をおかけいたしますが、以下のURLより内容をご確認いただき、掲載のご承諾ボタンを押していただけますと幸いです。

▼ 動画制作・掲載許可のご確認URL
${inviteUrl}

何かご不明な点などがございましたら、お気軽に当店までお知らせください。
今後とも地域を一緒に盛り上げていければ幸いです。
何卒よろしくお願い申し上げます。

--------------------------------------------------
${recommenderShop}
--------------------------------------------------`;

    // LINE・チャット用の短いメッセージ例題
    const lineBody = `${targetName || '〇〇'}様、いつもお世話になっております！${recommenderShop}です。
この度、地域の魅力をPRするショート動画にて、ぜひ${targetName || '貴店'}をご紹介したくご連絡しました！
掲載費用は一切かかりませんので、もしよろしければ以下のURLから動画制作の許可（承諾）をポチッと押していただけると嬉しいです🙇‍♂️✨

▼ 動画制作・掲載許可はこちらから
${inviteUrl}`;

    const result = document.getElementById('network-invitation-result');
    result.style.display = 'block';
    result.innerHTML = `
      <div style="background:#e3fcef; border:1.5px solid #00875a; border-radius:10px; padding:20px; box-shadow:0 4px 12px rgba(0,135,90,0.12);">
        <strong style="color:#00875a; font-size:15px; display:flex; align-items:center; gap:6px;">
          ✔ 許可依頼URLとメール送信用の例題を発行しました！
        </strong>
        <p style="font-size:12.5px; margin:8px 0 16px; color:#172b4d; line-height:1.6;">
          以下の<strong>添付URL</strong>、または<strong>メール送信用の例題</strong>をコピーして、相手店舗様へメールまたはLINEでお送りください。<br>
          先方がURLを開くと、貴店からの推薦コメントが表示され、スムーズに動画制作の承諾が完了します。（有効期限: 30日間）
        </p>

        <!-- 1. 相手店舗への添付URL -->
        <div style="background:#fff; border:1.5px solid #00875a; border-radius:8px; padding:14px; margin-bottom:16px;">
          <label style="display:block; font-weight:800; font-size:13px; color:#006644; margin-bottom:6px;">
            🔗 相手店舗への添付URL（https://goengirl.com/spot/）
          </label>
          <div style="display:flex; gap:8px;">
            <input id="network-invite-url" class="form-input" readonly value="${inviteUrl}" style="font-size:12px; font-weight:600; color:#0052cc; background:#f4f5f7;">
            <button type="button" class="btn btn-primary btn-sm" onclick="copyNetworkInvitationUrl()" style="white-space:nowrap; font-weight:700; background:#00875a; border:none; padding:0 16px;">📋 URLをコピー</button>
          </div>
          <small style="color:#6b778c; font-size:11px; margin-top:4px; display:block;">※公式承諾ページ（https://goengirl.com/spot/）へ直接つながる専用URLです</small>
        </div>

        <!-- 2. メール送信の例題（例文テンプレート） -->
        <div style="background:#fff; border:1px solid #c1c7d0; border-radius:8px; padding:14px; margin-bottom:16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:8px;">
            <label style="font-weight:800; font-size:13px; color:#172b4d; display:flex; align-items:center; gap:6px;">
              ✉️ メール送信用の例題（例文テンプレート）
            </label>
            <button type="button" class="btn btn-secondary btn-sm" onclick="copyNetworkInvitationEmail()" style="font-size:12px; font-weight:700; background:#091e42; color:#fff; border:none; padding:4px 12px; border-radius:4px;">
              📋 メール本文を丸ごとコピー
            </button>
          </div>
          <div style="margin-bottom:8px;">
            <small style="color:#6b778c; font-weight:700;">件名:</small>
            <input id="network-invite-email-subject" class="form-input" readonly value="${escapeHtml(mailSubject)}" style="font-size:12px; background:#fafbfc; margin-top:2px;">
          </div>
          <div>
            <small style="color:#6b778c; font-weight:700;">本文（添付URL付き）:</small>
            <textarea id="network-invite-email-body" class="form-textarea" rows="14" readonly style="font-size:12px; line-height:1.6; background:#fafbfc; margin-top:2px; font-family:monospace;">${escapeHtml(mailBody)}</textarea>
          </div>
        </div>

        <!-- 3. LINE用ショートメッセージ例題 -->
        <div style="background:#fff; border:1px solid #c1c7d0; border-radius:8px; padding:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; flex-wrap:wrap; gap:8px;">
            <strong style="color:#00875a; font-size:12.5px;">💬 LINE・チャット用の短いメッセージ例題</strong>
            <button type="button" class="btn btn-secondary btn-sm" onclick="copyNetworkInvitationLine()" style="font-size:11px; padding:3px 10px; background:#00875a; color:#fff; border:none; border-radius:4px;">📋 LINE文面をコピー</button>
          </div>
          <textarea id="network-invite-line-body" class="form-textarea" rows="5" readonly style="font-size:12px; line-height:1.5; background:#fafbfc; font-family:monospace;">${escapeHtml(lineBody)}</textarea>
        </div>
      </div>`;
  } else {
    alert('エラー: ' + res.error);
  }
}

function copyNetworkInvitationUrl() {
  const input = document.getElementById('network-invite-url');
  if (!input) return;
  input.select();
  navigator.clipboard?.writeText(input.value).then(() => alert('✅ 相手店舗への添付URLをコピーしました！'))
    .catch(() => document.execCommand('copy'));
}

function copyNetworkInvitationEmail() {
  const subject = document.getElementById('network-invite-email-subject')?.value || '';
  const body = document.getElementById('network-invite-email-body')?.value || '';
  const text = `件名: ${subject}\n\n${body}`;
  navigator.clipboard?.writeText(text)
    .then(() => alert('✅ メール例文（件名・本文・添付URL）をコピーしました！\nメールソフトに貼り付けてそのままお送りいただけます。'))
    .catch(() => alert('コピーに失敗しました。テキストエリアから直接コピーしてください。'));
}

function copyNetworkInvitationLine() {
  const body = document.getElementById('network-invite-line-body')?.value || '';
  navigator.clipboard?.writeText(body)
    .then(() => alert('✅ LINE用メッセージをコピーしました！'))
    .catch(() => alert('コピーに失敗しました。'));
}

// 今月の動画に選定
async function handleSelectSpotForMonthlyVideo(spotId, spotName) {
  if (!confirm(`「${spotName}」の紹介動画を運営へ制作依頼しますか？\n紹介先本人の承諾済み情報・写真だけを使用します。`)) {
    return;
  }

  const currentShopId = window.partnerStore ? window.partnerStore.currentShopId : 'C001';
  const projectId = `PROJ_202609_${currentShopId}_02`; // スロット2

  const res = await window.goenApi.selectSpotForVideo(projectId, spotId);
  if (res.ok) {
    alert(`「${spotName}」の動画制作を運営へ依頼しました！\n紹介先への選定通知と、運営の制作キュー登録が完了しました。`);
    // 月間動画タブがあれば反映
    if (window.renderPartnerMonthlyVideosTab) {
      window.renderPartnerMonthlyVideosTab();
    }
  } else {
    alert('選定できませんでした: ' + (res.error || '制作条件を満たしていません'));
  }
}


function renderPartnerAvailableSpotsList() {
  const container = document.getElementById('partner-available-spots-grid-container');
  if (!container) return;

  const currentShopId = window.partnerStore ? window.partnerStore.currentShopId : 'C001';
  const myCoords = STORE_COORDINATES[currentShopId] || STORE_COORDINATES['C001'];
  const allSpots = partnerAvailableSpots || [];

  // 都道府県別の件数を集計
  const prefCounts = {};
  allSpots.forEach(s => {
    const { pref } = extractPartnerPrefAndArea(s.address);
    prefCounts[pref] = (prefCounts[pref] || 0) + 1;
  });

  // ========================================================
  // A. 【日本全国 47都道府県モード】の階層ドリルダウン表示
  // ========================================================
  if (partnerSpotFilter.mode === 'nationwide' && !partnerSpotFilter.keyword) {
    let breadcrumbHtml = `
      <div style="display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; margin-bottom: 16px; padding: 10px 14px; background: #eef2f9; border-radius: 8px; flex-wrap: wrap;">
        <span style="cursor: pointer; color: ${!partnerSpotFilter.selectedPref ? '#0052cc' : '#42526e'};" onclick="resetPartnerNationwideLevel('all')">
          🗾 日本全国 (47都道府県)
        </span>
    `;

    if (partnerSpotFilter.selectedPref) {
      breadcrumbHtml += `
        <span style="color: #8993a4;">＞</span>
        <span style="cursor: pointer; color: ${!partnerSpotFilter.selectedArea ? '#0052cc' : '#42526e'};" onclick="resetPartnerNationwideLevel('pref')">
          ${escapeHtml(partnerSpotFilter.selectedPref)} (${prefCounts[partnerSpotFilter.selectedPref] || 0}件)
        </span>
      `;
    }

    if (partnerSpotFilter.selectedArea) {
      breadcrumbHtml += `
        <span style="color: #8993a4;">＞</span>
        <span style="color: #0747a6; font-weight: 800;">
          📍 ${escapeHtml(partnerSpotFilter.selectedArea)}
        </span>
      `;
    }
    breadcrumbHtml += '</div>';

    // 1. 都道府県が未選択の場合（地方ブロック別 47都道府県ボタン）
    if (!partnerSpotFilter.selectedPref) {
      let html = breadcrumbHtml;
      html += `
        <div style="margin-bottom: 16px;">
          <div style="margin-bottom: 12px;">
            <h4 style="margin: 0; font-size: 15px; font-weight: 800; color: #172b4d;">
              🗾 ステップ①：都道府県を選択してください
            </h4>
            <span style="font-size: 12px; color: #5e6c84;">日本全国47都道府県の中から、動画で紹介したい施設がある県をクリックしてください。</span>
          </div>

          <div style="display: flex; flex-direction: column; gap: 14px;">
      `;

      PARTNER_JAPAN_TREE.forEach(r => {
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
            <button onclick="selectPartnerNationwidePref('${p}')" 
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

      html += '</div></div>';
      container.innerHTML = html;
      return;
    }

    // 2. 県が選択され、エリアが未選択の場合（エリア一覧ボタン）
    const prefSpots = allSpots.filter(s => {
      const { pref } = extractPartnerPrefAndArea(s.address);
      return pref === partnerSpotFilter.selectedPref;
    });

    if (partnerSpotFilter.selectedPref && !partnerSpotFilter.selectedArea) {
      let html = breadcrumbHtml;
      const areaCounts = {};
      prefSpots.forEach(s => {
        const { area } = extractPartnerPrefAndArea(s.address);
        areaCounts[area] = (areaCounts[area] || 0) + 1;
      });
      const areaList = Object.keys(areaCounts);

      html += `
        <div style="margin-bottom: 16px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; flex-wrap: wrap; gap: 8px;">
            <div>
              <h4 style="margin: 0; font-size: 15px; font-weight: 800; color: #172b4d;">
                📍 ステップ②：【${escapeHtml(partnerSpotFilter.selectedPref)}】の地域・エリアを選択
              </h4>
              <span style="font-size: 12px; color: #5e6c84;">地域をクリックすると、紹介可能な店舗一覧が表示されます。</span>
            </div>
            <button class="btn btn-secondary btn-sm" onclick="resetPartnerNationwideLevel('all')">
              ← 都道府県一覧に戻る
            </button>
          </div>
      `;

      if (prefSpots.length === 0) {
        html += `
          <div style="text-align: center; padding: 32px 20px; background: #fafbfc; border-radius: 8px; border: 1px dashed #c1c7d0;">
            <div style="font-size: 32px; margin-bottom: 8px;">📂</div>
            <strong style="color: #172b4d; font-size: 14px; display: block; margin-bottom: 4px;">${escapeHtml(partnerSpotFilter.selectedPref)} に登録された紹介先店舗はまだありません</strong>
            <p style="font-size: 12px; color: #5e6c84; margin-bottom: 14px;">
              「② 登録URLを発行」から、紹介したい店舗へ招待状を送付してご縁をつなげることができます。
            </p>
            <button class="btn btn-primary btn-sm" onclick="switchPartnerGoenSubtab('nominate')">
              ＋ ${escapeHtml(partnerSpotFilter.selectedPref)} の店舗へ招待URLを発行 ↗
            </button>
          </div>
        `;
      } else {
        html += `
          <div style="display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 16px;">
            <button onclick="selectPartnerNationwideArea('全域・すべての地域')" 
                    style="padding: 10px 16px; border-radius: 8px; font-size: 14px; font-weight: 800; border: 2px solid #0052cc; background: #f0f7ff; color: #0052cc; cursor: pointer; display: flex; align-items: center; gap: 8px;">
              <span>🌐 全域（すべての地域）</span>
              <span style="background: #0052cc; color: #fff; font-size: 11px; padding: 2px 7px; border-radius: 999px;">${prefSpots.length}件</span>
            </button>
        `;
        areaList.forEach(a => {
          html += `
            <button onclick="selectPartnerNationwideArea('${a}')" 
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
  }

  // ========================================================
  // B. 施設カード一覧（近隣モード または 全国エリア選択後 または キーワード検索時）
  // ========================================================
  const filtered = allSpots.filter(s => {
    // キーワード検索（全国横断）
    if (partnerSpotFilter.keyword) {
      const q = partnerSpotFilter.keyword;
      const matchName = (s.name || '').toLowerCase().includes(q);
      const matchAddr = (s.address || '').toLowerCase().includes(q);
      const matchExp = (s.experience || '').toLowerCase().includes(q);
      const matchCat = (s.category || '').toLowerCase().includes(q);
      if (!matchName && !matchAddr && !matchExp && !matchCat) return false;
    }

    // 全国モードの県・エリア絞り込み
    if (partnerSpotFilter.mode === 'nationwide' && !partnerSpotFilter.keyword) {
      const { pref, area } = extractPartnerPrefAndArea(s.address);
      if (partnerSpotFilter.selectedPref && pref !== partnerSpotFilter.selectedPref) return false;
      if (partnerSpotFilter.selectedArea && partnerSpotFilter.selectedArea !== '全域・すべての地域' && area !== partnerSpotFilter.selectedArea) return false;
    }

    // 業種
    if (partnerSpotFilter.category !== 'ALL') {
      const c = partnerSpotFilter.category;
      if (!(s.category || '').includes(c)) return false;
    }

    // 近隣モードの距離
    if (partnerSpotFilter.mode === 'nearby' && partnerSpotFilter.distance !== 'ALL') {
      const maxDist = parseFloat(partnerSpotFilter.distance);
      if (s.distanceKm > maxDist) return false;
    }

    // 制作可能のみ
    if (partnerSpotFilter.readyOnly) {
      if (!s.is_video_ready) return false;
    }

    return true;
  });

  let breadcrumbHeader = '';
  if (partnerSpotFilter.mode === 'nationwide' && partnerSpotFilter.selectedPref) {
    breadcrumbHeader = `
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; flex-wrap: wrap; gap: 8px;">
        <div style="font-size: 13px; font-weight: 700; color: #0747a6;">
          🗾 ${escapeHtml(partnerSpotFilter.selectedPref)} ＞ 📍 ${escapeHtml(partnerSpotFilter.selectedArea || '全域')} （該当: ${filtered.length}件）
        </div>
        <button class="btn btn-secondary btn-sm" onclick="resetPartnerNationwideLevel('pref')">
          ← 地域選択に戻る
        </button>
      </div>
    `;
  }

  if (filtered.length === 0) {
    container.innerHTML = breadcrumbHeader + `
      <div style="text-align: center; padding: 48px 20px; background: #fafbfc; border-radius: 8px; border: 1px dashed #c1c7d0; margin-top: 10px;">
        <div style="font-size: 36px; margin-bottom: 8px;">🔍</div>
        <strong style="color: #172b4d; font-size: 15px; display: block; margin-bottom: 6px;">条件に一致する紹介先店舗が見つかりませんでした</strong>
        <p style="font-size: 13px; color: #5e6c84; margin-bottom: 16px;">
          検索キーワードを変更するか、フィルター条件をリセットしてください。
        </p>
        <button class="btn btn-secondary btn-sm" onclick="resetPartnerSpotFilter()">
          検索条件をクリアする
        </button>
      </div>
    `;
    return;
  }

  let html = breadcrumbHeader + `
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; flex-wrap: wrap; gap: 8px;">
      <span style="font-size: 13px; font-weight: 700; color: #0747a6;">
        ${partnerSpotFilter.mode === 'nearby' ? '自店舗（' + escapeHtml(myCoords.name) + '）近隣順:' : '全国施設一覧:'} 
        <strong>${filtered.length}</strong> 件の紹介先企業・店舗を表示中
      </span>
      <span style="font-size: 12px; color: #6b778c;">※写真・見どころを確認してワンクリックで動画制作を依頼できます</span>
    </div>

    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px;">
  `;

  filtered.forEach(s => {
    const isReady = s.is_video_ready;
    const assets = s.assets || [];

    let thumbsHtml = '';
    if (assets.length > 0) {
      thumbsHtml = assets.slice(0, 3).map(a => `
        <img src="${a.dataUrl || ''}" alt="${escapeHtml(a.original_name || '写真')}" style="width: 58px; height: 42px; object-fit: cover; border-radius: 4px; border: 1px solid #dfe1e6;" title="${escapeHtml(a.caption || '公式写真')}">
      `).join('');
      if (assets.length > 3) {
        thumbsHtml += `<span style="font-size: 10px; color: #666; align-self: center;">+${assets.length - 3}枚</span>`;
      }
    }

    html += `
      <div class="card" style="margin-bottom:0; display:flex; flex-direction:column; justify-content:space-between; border-radius: 8px; border: 1px solid #dfe1e6; box-shadow: 0 1px 3px rgba(0,0,0,0.05); transition: box-shadow 0.2s;">
        <div>
          <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
            <span class="badge ${(s.category_type === 'COOPERATIVE_SPOT' || s.category_type === 'PARTNER_STORE') ? 'badge-success' : 'badge-secondary'}" style="font-size: 11px;">
              ${s.category_type === 'PARTNER_STORE' ? '✔ ご縁ガール参加店' : s.category_type === 'COOPERATIVE_SPOT' ? '✔ 紹介協力施設 (承諾済)' : '推薦候補'}
            </span>
            <span style="font-size:12px; font-weight:800; color:#0052cc;">
              ${s.distanceKm < 900 ? '約 ' + s.distanceKm + ' km' : '全国エリア'}
            </span>
          </div>

          <h4 style="font-size:16px; font-weight:800; margin-bottom:4px; color:#172b4d;">${escapeHtml(s.name)}</h4>
          <p style="font-size:12px; color:#6b778c; margin-bottom:8px;">📍 ${escapeHtml(s.address)} (${escapeHtml(s.category)})</p>

          <div style="background:#fafbfc; border:1px solid #dfe1e6; border-radius:6px; padding:10px 12px; font-size:12px; margin-bottom:12px; min-height:46px; line-height: 1.5;">
            <strong>おすすめ・見どころ:</strong><br>
            ${escapeHtml(s.experience || '公式情報確認中')}
          </div>

          ${assets.length > 0 ? `
            <div style="margin-bottom: 12px;">
              <span style="font-size: 11px; font-weight: 700; color: #333; display: block; margin-bottom: 4px;">📸 提供された公式写真 (${assets.length}枚):</span>
              <div style="display: flex; gap: 6px; align-items: center;">
                ${thumbsHtml}
              </div>
            </div>
          ` : ''}
        </div>

        <div style="border-top:1px solid #dfe1e6; padding-top:12px; display:flex; justify-content:space-between; align-items:center; flex-wrap: wrap; gap: 6px;">
          <span style="font-size:11px; font-weight:700; color:${isReady ? '#00875a' : '#ffab00'};">
            ${isReady ? '✔ 今月の動画に選定可能' : '⏳ 許諾確認・素材準備中'}
          </span>
          <button class="btn btn-sm ${isReady ? 'btn-primary' : 'btn-secondary'}" 
                  ${isReady ? '' : 'disabled'}
                  style="font-size:12px; font-weight:700; background: ${isReady ? '#0052cc' : '#ebecf0'}; border: none;"
                  onclick="handleSelectSpotForMonthlyVideo('${s.spot_id}', '${escapeHtml(s.name)}')">
            🎬 この紹介先で動画制作を依頼
          </button>
        </div>
      </div>
    `;
  });

  html += '</div>';
  container.innerHTML = html;
}
