/**
 * ご縁ガール 提携店舗管理ポータル：紹介企業・店舗一覧 ＆ 動画制作選択モジュール
 * (partner/js/partner_spots_list.js)
 */

function getAllNetworkSpotsForPartner() {
  const candidates = [];
  const seenIds = new Set();
  const seenNames = new Set();

  function addSpot(s) {
    if (!s || typeof s !== 'object') return;
    const info = s.info || {};
    const priv = s.private_info || {};

    const name = s.name || s.storeName || s.store_name || info.name || '';
    if (!name || seenNames.has(name)) return;

    const spotId = s.spot_id || s.id || s.store_id || s.storeId || ('SPOT_' + Math.random().toString(36).substr(2, 8));
    if (seenIds.has(spotId)) return;

    seenIds.add(spotId);
    seenNames.add(name);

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

    candidates.push({
      spot_id: spotId,
      name,
      category: s.category || s.industry || info.industry || '提携企業・店舗',
      address: s.address || s.addr || info.address || '栃木県那須塩原市',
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
      is_approved: s.category_type === 'COOPERATIVE_SPOT' || s.category_type === 'PARTNER_STORE' || Boolean(official_url || google_maps_url)
    });
  }

  // 1. goen_spot_registrations_v1 (管理コンソール登録済み一覧)
  try {
    const list = JSON.parse(localStorage.getItem('goen_spot_registrations_v1') || '[]');
    if (Array.isArray(list)) list.forEach(addSpot);
  } catch (_) {}

  // 2. goen_spot_portal_db_v1 (ポータル台帳)
  try {
    const db = JSON.parse(localStorage.getItem('goen_spot_portal_db_v1') || '{}');
    if (db && Array.isArray(db.spots)) db.spots.forEach(addSpot);
  } catch (_) {}

  // 3. participant_spot_profiles
  try {
    const list = JSON.parse(localStorage.getItem('participant_spot_profiles') || '[]');
    if (Array.isArray(list)) list.forEach(addSpot);
  } catch (_) {}

  // 4. goen_girl_partner_db (提携店舗台帳)
  try {
    const pDb = JSON.parse(localStorage.getItem('goen_girl_partner_db') || '{}');
    if (pDb && typeof pDb === 'object') {
      Object.values(pDb).forEach(item => {
        if (item && item.info) addSpot(item.info);
        if (item && Array.isArray(item.neighbors)) item.neighbors.forEach(addSpot);
      });
    }
  } catch (_) {}

  return candidates;
}

/**
 * 紹介企業・店舗一覧タブのメイン描画
 */
function renderPartnerSpotsListTab() {
  const container = document.getElementById('tab-partner-spots-list');
  if (!container) return;

  const spots = getAllNetworkSpotsForPartner();

  // サイドバーのバッジ更新
  const badgeEl = document.getElementById('badge-partner-spots-count');
  if (badgeEl) badgeEl.textContent = `${spots.length}件`;

  container.innerHTML = `
    <div style="max-width: 1080px; margin: 0 auto;">
      <!-- ヘッダーカード -->
      <div class="card" style="margin-bottom: 24px; background: linear-gradient(135deg, #f0fdf4 0%, #e0f2fe 100%); border: 2px solid #38bdf8; border-radius: 12px; padding: 22px 24px;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 14px; margin-bottom: 12px;">
          <div>
            <div style="font-size: 12px; font-weight: 800; color: #0284c7; margin-bottom: 4px; display: flex; align-items: center; gap: 6px;">
              <span>🌸</span> <span>地域みんなで紹介し合う相互PRネットワーク</span>
            </div>
            <h2 style="margin: 0; font-size: 20px; font-weight: 800; color: #0f172a; display: flex; align-items: center; gap: 8px;">
              <span>🤝</span> <span>紹介先・提携企業一覧（ご縁ネットワーク）</span>
              <span style="font-size: 12px; background: #0284c7; color: #fff; padding: 3px 10px; border-radius: 999px; font-weight: 700;">全 ${spots.length} 施設</span>
            </h2>
          </div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            <a href="../spot/?ref=${encodeURIComponent((typeof partnerStore !== 'undefined' && partnerStore.currentShopId) || 'C001')}" target="_blank" class="btn btn-warning btn-sm" style="font-weight: 800; background: #ffab00; color: #172b4d; border: none; padding: 8px 14px; text-decoration: none; border-radius: 6px; box-shadow: 0 2px 6px rgba(0,0,0,0.1);">
              ＋ おすすめ店舗・企業を新規登録 ↗
            </a>
            <button class="btn btn-secondary btn-sm" onclick="renderPartnerSpotsListTab()" style="font-weight: 700; padding: 8px 12px;">
              🔄 更新
            </button>
          </div>
        </div>

        <p style="margin: 0; font-size: 13px; color: #334155; line-height: 1.6;">
          ご縁ガールに参加している提携店舗や、近隣で登録された紹介可能スポットの一覧です。<br>
          気になる企業・店舗を見つけたら、<strong>『🎬 この店舗の紹介動画を依頼する』</strong>ボタンを押すだけで、今月の動画制作枠（月4本のうち近隣紹介枠2本）として自動連携・制作依頼できます！
        </p>

        <!-- リアルタイム検索フィルター -->
        <div style="margin-top: 16px; display: flex; gap: 10px; flex-wrap: wrap;">
          <input type="text" id="partner-spot-search-input" placeholder="🔍 企業・店舗名、業種、住所で絞り込み..." oninput="filterPartnerSpotsList()" style="flex: 1; min-width: 260px; padding: 9px 14px; border: 1.5px solid #94a3b8; border-radius: 8px; font-size: 13px; background: #fff;">
        </div>
      </div>

      <!-- スポット一覧カードグリッド -->
      <div id="partner-spots-grid-container" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px; margin-bottom: 30px;">
        ${renderPartnerSpotCards(spots)}
      </div>
    </div>
  `;
}

function renderPartnerSpotCards(spots) {
  if (!spots || spots.length === 0) {
    return `
      <div style="grid-column: 1 / -1; background: #fff; border: 1px dashed #cbd5e1; border-radius: 12px; padding: 40px 20px; text-align: center;">
        <div style="font-size: 32px; margin-bottom: 8px;">🏢</div>
        <strong style="color: #0f172a; font-size: 15px; display: block; margin-bottom: 6px;">登録されている紹介先企業・店舗がまだありません</strong>
        <p style="font-size: 12.5px; color: #64748b; margin-bottom: 16px;">
          近隣のおすすめ店舗や知り合いのお店を登録すると、自店の紹介ショート動画として取り上げることができます。
        </p>
        <a href="../spot/?ref=${encodeURIComponent((typeof partnerStore !== 'undefined' && partnerStore.currentShopId) || 'C001')}" target="_blank" class="btn btn-primary" style="text-decoration:none; font-weight:700;">
          ＋ おすすめ店舗のURLを登録する ↗
        </a>
      </div>
    `;
  }

  return spots.map(s => {
    return `
      <div class="partner-spot-card" data-name="${escapeHtml((s.name || '').toLowerCase())}" data-category="${escapeHtml((s.category || '').toLowerCase())}" data-address="${escapeHtml((s.address || '').toLowerCase())}" style="background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 16px; display: flex; flex-direction: column; justify-content: space-between; box-shadow: 0 2px 8px rgba(0,0,0,0.04); transition: transform 0.15s, box-shadow 0.15s;">
        <div>
          <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 6px;">
            <strong style="font-size: 15.5px; color: #0f172a; line-height: 1.3;">
              🏢 ${escapeHtml(s.name)}
            </strong>
            <span style="font-size: 10.5px; padding: 2px 7px; border-radius: 4px; font-weight: 700; background: #e0f2fe; color: #0369a1; white-space: nowrap;">
              ${escapeHtml(s.category)}
            </span>
          </div>

          <div style="font-size: 11.5px; color: #64748b; margin-bottom: 8px; line-height: 1.4;">
            📍 ${escapeHtml(s.address)}
          </div>

          ${s.contact_person_name ? `
            <div style="font-size: 11.5px; color: #334155; margin-bottom: 8px; font-weight: 600;">
              👤 担当: ${escapeHtml(s.contact_person_name)} ${s.contact_phone ? `(${escapeHtml(s.contact_phone)})` : ''}
            </div>
          ` : ''}

          <!-- 登録URLリンク -->
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; margin-bottom: 12px; font-size: 11.5px;">
            <div style="font-weight: 700; color: #475569; margin-bottom: 4px;">🌐 登録された公式情報:</div>
            <div style="display: flex; flex-wrap: wrap; gap: 6px 12px;">
              ${s.official_url ? `<a href="${escapeHtml(s.official_url)}" target="_blank" style="color: #0284c7; text-decoration: underline; font-weight: 600;">公式HP ↗</a>` : '<span style="color:#94a3b8;">HP未登録</span>'}
              ${s.google_maps_url ? `<a href="${escapeHtml(s.google_maps_url)}" target="_blank" style="color: #0284c7; text-decoration: underline; font-weight: 600;">Googleマップ ↗</a>` : '<span style="color:#94a3b8;">マップ未登録</span>'}
              ${s.instagram_url ? `<a href="${escapeHtml(s.instagram_url)}" target="_blank" style="color: #e1306c; text-decoration: underline; font-weight: 600;">Instagram ↗</a>` : ''}
              ${s.x_url ? `<a href="${escapeHtml(s.x_url)}" target="_blank" style="color: #1da1f2; text-decoration: underline; font-weight: 600;">X ↗</a>` : ''}
            </div>
          </div>
        </div>

        <!-- アクションボタンエリア -->
        <div style="border-top: 1px solid #e2e8f0; padding-top: 12px; margin-top: 4px; display: flex; gap: 8px;">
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

/**
 * 検索絞り込み
 */
function filterPartnerSpotsList() {
  const query = (document.getElementById('partner-spot-search-input')?.value || '').trim().toLowerCase();
  const cards = document.querySelectorAll('.partner-spot-card');
  cards.forEach(card => {
    const name = card.getAttribute('data-name') || '';
    const category = card.getAttribute('data-category') || '';
    const address = card.getAttribute('data-address') || '';
    const match = !query || name.includes(query) || category.includes(query) || address.includes(query);
    card.style.display = match ? 'flex' : 'none';
  });
}

/**
 * 🎬 「この店舗の紹介動画を依頼する」クリック時
 * 依頼フォーム（tab-request）へシームレスに遷移し、URLを自動入力して紹介動画モードに切り替える
 */
function selectSpotForVideoRequest(spotId) {
  const spots = getAllNetworkSpotsForPartner();
  const target = spots.find(s => s && (s.spot_id === spotId || s.name === spotId));
  if (!target) {
    alert('指定された店舗情報が見つかりませんでした。');
    return;
  }

  // 1. タブを「request」（自店の動画を依頼 ＆ 確認・納品）に切り替え
  if (typeof switchTab === 'function') {
    switchTab('request');
  }

  // 2. フォーム各入力欄に自動入力
  const hpInput = document.getElementById('req-hp-url');
  const googleInput = document.getElementById('req-google-url');
  const snsInput = document.getElementById('req-sns-url');

  if (hpInput) hpInput.value = target.official_url || '';
  if (googleInput) googleInput.value = target.google_maps_url || '';
  if (snsInput) {
    const snsList = [target.instagram_url, target.x_url, target.tiktok_url, target.youtube_url, target.sns_other_url].filter(Boolean);
    snsInput.value = snsList.join('\n');
  }

  // 3. フォーム上部に「選択中の紹介先バナー」を強調表示
  let banner = document.getElementById('partner-selected-spot-banner');
  const form = document.getElementById('form-video-request');
  if (!banner && form) {
    banner = document.createElement('div');
    banner.id = 'partner-selected-spot-banner';
    form.parentNode.insertBefore(banner, form);
  }

  if (banner) {
    banner.innerHTML = `
      <div style="background: linear-gradient(135deg, #f0f9ff, #e0f2fe); border: 2px solid #0284c7; border-radius: 8px; padding: 14px 18px; margin: 0 20px 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
        <div>
          <span style="font-size: 11px; background: #0284c7; color: #fff; padding: 2px 8px; border-radius: 4px; font-weight: 700;">🤝 近隣紹介動画モード（月次枠）</span>
          <div style="font-size: 15px; font-weight: 800; color: #0369a1; margin-top: 4px;">
            選択中の紹介先: 🏢 ${escapeHtml(target.name)}
          </div>
          <div style="font-size: 11.5px; color: #475569; margin-top: 2px;">
            所在地: ${escapeHtml(target.address)} ｜ 業種: ${escapeHtml(target.category)}
          </div>
        </div>
        <button type="button" onclick="clearSelectedSpotMode()" class="btn btn-secondary btn-sm" style="font-size: 11px; padding: 4px 10px;">
          ✕ 自店PRモードに戻す
        </button>
      </div>
    `;
    banner.style.display = 'block';
  }

  // 送信ボタンのテキストも変更
  const submitBtn = document.querySelector('#form-video-request button[type="submit"]');
  if (submitBtn) {
    submitBtn.innerHTML = `<span>🎬 【${escapeHtml(target.name)}】様の紹介動画を運営へ依頼する</span>`;
    submitBtn.setAttribute('data-target-spot-name', target.name);
    submitBtn.setAttribute('data-target-spot-id', target.spot_id);
  }

  // フォームまでスムーズスクロール
  const card = document.getElementById('form-video-request');
  if (card) {
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // トースト通知
  if (typeof showToast === 'function') {
    showToast(`【${target.name}】様を紹介動画の対象としてセットしました！`);
  } else {
    alert(`✅ 【${target.name}】様の情報をセットしました！\n入力内容をご確認の上、「依頼する」ボタンを押してください。`);
  }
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
 * 詳細モーダル表示
 */
function openPartnerSpotDetail(spotId) {
  const spots = getAllNetworkSpotsForPartner();
  const s = spots.find(x => x && (x.spot_id === spotId || x.name === spotId));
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

        <!-- 基本情報 -->
        <table style="width:100%; font-size:13px; border-collapse:collapse; margin-bottom:16px;">
          <tr><th style="text-align:left; width:25%; padding:6px 0; color:#475569;">業種</th><td>${escapeHtml(s.category)}</td></tr>
          <tr><th style="text-align:left; padding:6px 0; color:#475569;">所在地</th><td>${escapeHtml(s.address)}</td></tr>
          <tr><th style="text-align:left; padding:6px 0; color:#475569;">担当者</th><td>${escapeHtml(s.contact_person_name || '未登録')}</td></tr>
          <tr><th style="text-align:left; padding:6px 0; color:#475569;">連絡先</th><td>${escapeHtml(s.contact_phone || s.contact_email || '未登録')}</td></tr>
          <tr><th style="text-align:left; padding:6px 0; color:#475569;">特徴・見どころ</th><td style="color:#64748b; font-size:12px;">${escapeHtml(s.experience)}</td></tr>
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

// グローバル公開
window.getAllNetworkSpotsForPartner = getAllNetworkSpotsForPartner;
window.renderPartnerSpotsListTab = renderPartnerSpotsListTab;
window.filterPartnerSpotsList = filterPartnerSpotsList;
window.selectSpotForVideoRequest = selectSpotForVideoRequest;
window.clearSelectedSpotMode = clearSelectedSpotMode;
window.openPartnerSpotDetail = openPartnerSpotDetail;
