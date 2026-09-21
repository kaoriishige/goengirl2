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
          <h2 style="margin: 0; font-size: 18px; font-weight: 800; letter-spacing: -0.5px;">ご縁ネットワーク（地域施設とつながる・紹介する）</h2>
          <span style="background: rgba(255,255,255,0.2); border: 1px solid rgba(255,255,255,0.3); padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700;">現在店舗: ${storeInfo.name} (${currentShopId})</span>
        </div>
        <p style="margin: 6px 0 0; font-size: 12px; opacity: 0.9;">
          自店舗専用衣装のキャラクターが、地域の魅力的な施設を紹介して回遊を生み出します。紹介先へ「あなたからのご縁」が伝わります。
        </p>
      </div>

      <div>
        <button class="btn btn-warning btn-sm" style="background:#ffab00; color:#172b4d; font-weight:800; border:none; padding:8px 16px;" onclick="switchPartnerGoenSubtab('nominate')">
          ＋ 新しい施設を推薦する
        </button>
      </div>
    </div>

    <!-- 4つのサブタブ切り替えバー -->
    <div style="background: #fff; border: 1px solid var(--partner-line); border-radius: 8px; padding: 6px; margin-bottom: 20px; display: flex; gap: 6px; overflow-x: auto;">
      <button class="btn btn-sm ${partnerGoenSubtab === 'available' ? 'btn-primary' : 'btn-secondary'}" onclick="switchPartnerGoenSubtab('available')">
        📍 紹介できる施設
      </button>
      <button class="btn btn-sm ${partnerGoenSubtab === 'nominate' ? 'btn-primary' : 'btn-secondary'}" onclick="switchPartnerGoenSubtab('nominate')">
        ✍️ 新しい施設を推薦する
      </button>
      <button class="btn btn-sm ${partnerGoenSubtab === 'connected' ? 'btn-primary' : 'btn-secondary'}" onclick="switchPartnerGoenSubtab('connected')">
        🤝 あなたがつないだご縁
      </button>
      <button class="btn btn-sm ${partnerGoenSubtab === 'received' ? 'btn-primary' : 'btn-secondary'}" onclick="switchPartnerGoenSubtab('received')">
        💌 あなたに届いたご縁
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
    container.innerHTML = '<p style="text-align:center; padding: 20px;">紹介可能な施設をAPIサーバーより取得中...</p>';

    const res = await window.goenApi.getPublicSpots();
    if (!res.ok) {
      container.innerHTML = `<p style="color:red; text-align:center;">施設データの取得に失敗しました: ${res.error}</p>`;
      return;
    }

    const spots = res.data.spots || [];
    // 自店舗からの直線距離を計算し、近隣順にソート
    const spotsWithDist = spots.map(s => {
      const dist = calculateDistanceKm(myCoords.lat, myCoords.lng, s.lat, s.lng);
      return { ...s, distanceKm: parseFloat(dist) };
    }).sort((a, b) => a.distanceKm - b.distanceKm);

    container.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
        <span style="font-size:13px; color:#555;">自店舗（${myCoords.name}）から近い順に表示しています（全国施設も検索可能）</span>
        <span style="font-size:12px; color:#6b778c;">※移動時間は推測せず直線距離を表示しています</span>
      </div>

      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px;">
        ${spotsWithDist.map(s => {
          const isReady = s.is_video_ready;
          return `
            <div class="card" style="margin-bottom:0; display:flex; flex-direction:column; justify-content:space-between;">
              <div>
                <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
                  <span class="badge ${s.category_type === 'COOPERATIVE_SPOT' ? 'badge-success' : 'badge-secondary'}">
                    ${s.category_type === 'COOPERATIVE_SPOT' ? '✔ 紹介協力施設 (承諾済)' : '運営登録候補'}
                  </span>
                  <span style="font-size:12px; font-weight:700; color:#0052cc;">
                    直線距離: 約 ${s.distanceKm} km
                  </span>
                </div>

                <h4 style="font-size:16px; font-weight:800; margin-bottom:4px; color:#172b4d;">${escapeHtml(s.name)}</h4>
                <p style="font-size:12px; color:#6b778c; margin-bottom:8px;">📍 ${escapeHtml(s.address)} (${s.category})</p>

                <div style="background:#fafbfc; border:1px solid #dfe1e6; border-radius:6px; padding:10px 12px; font-size:12px; margin-bottom:12px; min-height:48px;">
                  <strong>体験できること:</strong><br>
                  ${escapeHtml(s.experience)}
                </div>

                <div style="font-size:11px; color:#555; margin-bottom:12px;">
                  営業時間: ${escapeHtml(s.business_hours || '未設定')} / 定休: ${escapeHtml(s.holiday || '未設定')}
                </div>
              </div>

              <div style="border-top:1px solid #dfe1e6; padding-top:12px; display:flex; justify-content:space-between; align-items:center;">
                <span style="font-size:11px; font-weight:700; color:${isReady ? 'green' : '#ffab00'};">
                  ${isReady ? '✔ 今月の動画に選定可能' : '⏳ 許諾確認・素材準備中'}
                </span>
                <button class="btn btn-sm ${isReady ? 'btn-primary' : 'btn-secondary'}" 
                        ${isReady ? '' : 'disabled'}
                        style="font-size:12px; font-weight:700;"
                        onclick="handleSelectSpotForMonthlyVideo('${s.spot_id}', '${escapeHtml(s.name)}')">
                  今月の動画に選ぶ
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

  } else if (partnerGoenSubtab === 'nominate') {
    // 新しい施設を推薦するフォーム
    container.innerHTML = `
      <div class="card" style="max-width: 640px; margin: 0 auto;">
        <h3 class="card-title">✍️ お客様に紹介したい近隣施設を推薦する</h3>
        <p style="font-size:13px; color:#6b778c; margin-bottom:16px;">
          入力はおすすめ理由や体験してほしいことに絞り、先方への交渉や素材集めは運営事務局が代行いたします。
        </p>

        <form onsubmit="handlePartnerNominateSubmit(event)">
          <div class="form-group">
            <label class="form-label">施設・店舗名 <span style="color:red;">*</span></label>
            <input type="text" id="nom-name" class="form-input" placeholder="例: 手打ち蕎麦処 柏屋" required>
          </div>

          <div class="form-group">
            <label class="form-label">所在地（住所または最寄り駅など） <span style="color:red;">*</span></label>
            <input type="text" id="nom-address" class="form-input" placeholder="例: 栃木県那須塩原市大原間西1-12-8" required>
          </div>

          <div class="form-group">
            <label class="form-label">公式ホームページまたはSNSのURL（任意）</label>
            <input type="url" id="nom-url" class="form-input" placeholder="https://...">
          </div>

          <div class="form-group">
            <label class="form-label">お客様におすすめしたい理由 <span style="color:red;">*</span></label>
            <textarea id="nom-reason" class="form-textarea" rows="3" placeholder="例: 当ホテルの宿泊者によくおすすめしている十割蕎麦の名店で、鴨せいろが絶品だから。" required></textarea>
          </div>

          <div class="form-group">
            <label class="form-label">体験してほしいこと・見どころ <span style="color:red;">*</span></label>
            <input type="text" id="nom-experience" class="form-input" placeholder="例: 石臼挽き十割蕎麦の芳醇な香りとコシ" required>
          </div>

          <div class="form-group">
            <label class="form-label">先方とのご関係（任意）</label>
            <input type="text" id="nom-relationship" class="form-input" placeholder="例: 支配人がプライベートで通っている、お客様への案内先、など">
          </div>

          <div class="form-group" style="background:#f4f5f7; padding:12px; border-radius:6px;">
            <label style="font-size:13px; font-weight:700; display:flex; align-items:center; gap:8px; cursor:pointer;">
              <input type="checkbox" id="nom-allow-name" checked>
              <span>先方へ連絡する際、「当店舗からの推薦」であることをお伝えしてよい</span>
            </label>
            <small style="color:#6b778c; display:block; margin-left:24px;">チェックを外すと「近隣の提携パートナー様」と匿名でご案内します。</small>
          </div>

          <div style="text-align:right; margin-top:20px;">
            <button type="submit" class="btn btn-primary">運営事務局へ推薦を送信する</button>
          </div>
        </form>
      </div>
    `;

  } else if (partnerGoenSubtab === 'connected') {
    // あなたがつないだご縁
    container.innerHTML = '<p style="text-align:center; padding: 20px;">つないだご縁の履歴を取得中...</p>';
    const res = await window.goenApi.getGoenEdges();
    const edges = res.ok ? res.data.edges : [];

    container.innerHTML = `
      <div class="card">
        <h3 class="card-title">🤝 自店舗がつないだご縁の履歴一覧</h3>
        <p style="font-size:13px; color:#6b778c; margin-bottom:14px;">
          自店舗が推薦した施設、および動画で紹介した施設の進捗状況です。
        </p>

        ${edges.length === 0 ? '<p style="font-size:13px; color:#555; padding:16px;">現在つないだご縁の記録はありません。「新しい施設を推薦する」からご縁を広げましょう。</p>' : `
          <div class="table-container">
            <table class="data-table">
              <thead>
                <tr>
                  <th>紹介先施設ID</th>
                  <th>ステータス</th>
                  <th>ご縁の深まり（進捗）</th>
                  <th>公開設定</th>
                  <th>初回記録日時</th>
                </tr>
              </thead>
              <tbody>
                ${edges.map(e => `
                  <tr>
                    <td><strong>${e.target_spot_id}</strong></td>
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

// 推薦送信処理
async function handlePartnerNominateSubmit(e) {
  e.preventDefault();
  const name = document.getElementById('nom-name').value.trim();
  const address = document.getElementById('nom-address').value.trim();
  const officialUrl = document.getElementById('nom-url').value.trim();
  const reason = document.getElementById('nom-reason').value.trim();
  const experience = document.getElementById('nom-experience').value.trim();
  const relationship = document.getElementById('nom-relationship').value.trim();
  const allowNameDisclosure = document.getElementById('nom-allow-name').checked;

  const payload = {
    name,
    address,
    official_url: officialUrl,
    reason,
    experience,
    relationship,
    allow_name_disclosure: allowNameDisclosure
  };

  const res = await window.goenApi.createSpot(payload);
  if (res.ok) {
    alert('新しい施設の推薦を送信しました！\n運営事務局にて重複確認および先方への確認URL送付を行ってまいります。');
    switchPartnerGoenSubtab('connected');
  } else {
    alert('エラー: ' + res.error);
  }
}

// 今月の動画に選定
async function handleSelectSpotForMonthlyVideo(spotId, spotName) {
  if (!confirm(`「${spotName}」を今月の地域紹介動画（スロット2）の紹介先に設定しますか？`)) {
    return;
  }

  const currentShopId = window.partnerStore ? window.partnerStore.currentShopId : 'C001';
  const projectId = `PROJ_202609_${currentShopId}_02`; // スロット2

  const res = await window.goenApi.selectSpotForVideo(projectId, spotId);
  if (res.ok) {
    alert(`「${spotName}」を今月の動画に設定しました！\n紹介先施設へ「貴施設が紹介動画に選ばれました」の通知を発行いたしました。`);
    // 月間動画タブがあれば反映
    if (window.renderPartnerMonthlyVideosTab) {
      window.renderPartnerMonthlyVideosTab();
    }
  } else {
    alert('選定できませんでした: ' + (res.error || '制作条件を満たしていません'));
  }
}
