/**
 * ご縁ガール 運営管理コンソール - イラストレーター管理モジュール
 * admin/js/illustrator_manager.js
 * 
 * ・プロフィール入力＆担当エリア管理
 * ・イラストの納品・修正のやりとり（地域、イラストネーミング、スレッド返信、承認）
 * ・企業・店舗のイラスト画像プレビュー
 * ・支払い振込先情報台帳（口座番号・インボイス等）
 * 
 * (c) 2026 GOEN GIRL PROJECT - 完全ゼロデータ運用対応
 */

const ADMIN_ILLUSTRATOR_STORAGE_KEYS = {
  ILLUSTRATORS: 'goen_illustrators_db_v1',
  SUBMISSIONS: 'goen_illustrator_submissions_v1',
  COMPANIES_SHARED: 'goen_girl_companies_shared',
  PARTNER_DB: 'goen_girl_partner_db'
};

// 内部ステート
let adminIllustratorSubTab = 'submissions'; // 'submissions' | 'illustrators' | 'bank'
let selectedSubmissionForReview = null;
let currentReviewReplyImageBase64 = null;

// ==========================================
// 1. データアクセスヘルパー
// ==========================================

function getAdminIllustrators() {
  try {
    const raw = localStorage.getItem(ADMIN_ILLUSTRATOR_STORAGE_KEYS.ILLUSTRATORS);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.error('Illustrators DB read error:', e);
    return [];
  }
}

function saveAdminIllustrators(list, syncToCloud = true) {
  try {
    localStorage.setItem(ADMIN_ILLUSTRATOR_STORAGE_KEYS.ILLUSTRATORS, JSON.stringify(list));
    if (syncToCloud && Array.isArray(list)) {
      const db = (window.GoenFirebase && window.GoenFirebase.db) ||
                 (typeof firebase !== "undefined" && typeof firebase.firestore === "function" ? firebase.firestore() : null);
      if (db) {
        list.forEach(item => {
          if (item && item.id) {
            db.collection("shared_illustrators").doc(item.id).set({
              ...item,
              updated_at: new Date().toISOString()
            }, { merge: true }).catch(() => {});
          }
        });
      }
    }
  } catch (e) {
    console.error('Illustrators DB save error:', e);
  }
}

function getAdminSubmissions() {
  try {
    const raw = localStorage.getItem(ADMIN_ILLUSTRATOR_STORAGE_KEYS.SUBMISSIONS);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.error('Submissions DB read error:', e);
    return [];
  }
}

function saveAdminSubmissions(list, syncToCloud = true) {
  try {
    localStorage.setItem(ADMIN_ILLUSTRATOR_STORAGE_KEYS.SUBMISSIONS, JSON.stringify(list));
    if (syncToCloud && Array.isArray(list)) {
      const db = (window.GoenFirebase && window.GoenFirebase.db) ||
                 (typeof firebase !== "undefined" && typeof firebase.firestore === "function" ? firebase.firestore() : null);
      if (db) {
        list.forEach(item => {
          if (item && item.id) {
            db.collection("shared_illustrator_submissions").doc(item.id).set({
              ...item,
              updated_at: new Date().toISOString()
            }, { merge: true }).catch(() => {});
          }
        });
      }
    }
  } catch (e) {
    console.error('Submissions DB save error:', e);
  }
}

// ==========================================
// ☁️ クラウドリアルタイム同期 (Firestore: shared_illustrators, shared_illustrator_submissions)
// ==========================================
let isAdminIllustCloudListening = false;

function initAdminIllustratorCloudSync() {
  if (isAdminIllustCloudListening) return;
  const db = (window.GoenFirebase && window.GoenFirebase.db) ||
             (typeof firebase !== "undefined" && typeof firebase.firestore === "function" ? firebase.firestore() : null);

  if (!db) {
    if (window.GoenFirebase && typeof window.GoenFirebase.onReady === "function") {
      window.GoenFirebase.onReady(() => initAdminIllustratorCloudSync());
    } else {
      setTimeout(initAdminIllustratorCloudSync, 600);
    }
    return;
  }

  isAdminIllustCloudListening = true;
  console.log("🔄 [AdminIllustCloudSync] Firestore shared_illustrators/submissions リアルタイム同期開始...");

  db.collection("shared_illustrators").onSnapshot((snapshot) => {
    const cloudList = [];
    snapshot.forEach(doc => {
      const data = doc.data();
      if (data && data.id) cloudList.push(data);
    });

    if (cloudList.length > 0) {
      try {
        const current = getAdminIllustrators();
        const map = new Map();
        current.forEach(item => map.set(item.id, item));
        cloudList.forEach(item => map.set(item.id, { ...(map.get(item.id) || {}), ...item }));
        const merged = Array.from(map.values());
        localStorage.setItem(ADMIN_ILLUSTRATOR_STORAGE_KEYS.ILLUSTRATORS, JSON.stringify(merged));

        const tab = document.getElementById('tab-illustrators');
        if (tab && tab.classList.contains('active')) {
          renderAdminIllustratorTab();
        }
      } catch (e) {
        console.error('イラストレーター同期エラー:', e);
      }
    }
  }, (err) => console.warn('AdminIllustCloudSync illust error:', err));

  db.collection("shared_illustrator_submissions").onSnapshot((snapshot) => {
    const cloudSubs = [];
    snapshot.forEach(doc => {
      const data = doc.data();
      if (data && data.id) cloudSubs.push(data);
    });

    if (cloudSubs.length > 0) {
      try {
        const current = getAdminSubmissions();
        const map = new Map();
        current.forEach(item => map.set(item.id, item));
        cloudSubs.forEach(item => map.set(item.id, { ...(map.get(item.id) || {}), ...item }));
        const merged = Array.from(map.values());
        localStorage.setItem(ADMIN_ILLUSTRATOR_STORAGE_KEYS.SUBMISSIONS, JSON.stringify(merged));

        const tab = document.getElementById('tab-illustrators');
        if (tab && tab.classList.contains('active')) {
          renderAdminIllustratorTab();
        }
      } catch (e) {
        console.error('納品データ同期エラー:', e);
      }
    }
  }, (err) => console.warn('AdminIllustCloudSync sub error:', err));
}

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initAdminIllustratorCloudSync());
  } else {
    initAdminIllustratorCloudSync();
  }
}

// 提携店舗リストの取得
function getAvailableStoreNames() {
  const stores = [];
  try {
    const rawShared = localStorage.getItem(ADMIN_ILLUSTRATOR_STORAGE_KEYS.COMPANIES_SHARED);
    if (rawShared) {
      const parsed = JSON.parse(rawShared);
      if (Array.isArray(parsed)) {
        parsed.forEach(c => {
          if (c.name && !stores.includes(c.name)) stores.push(c.name);
        });
      }
    }
  } catch (e) {}

  try {
    const rawPartner = localStorage.getItem(ADMIN_ILLUSTRATOR_STORAGE_KEYS.PARTNER_DB);
    if (rawPartner) {
      const parsed = JSON.parse(rawPartner);
      const partners = parsed.partners || parsed;
      if (Array.isArray(partners)) {
        partners.forEach(p => {
          if (p.name && !stores.includes(p.name)) stores.push(p.name);
        });
      }
    }
  } catch (e) {}

  return stores;
}

// ==========================================
// 2. タブ全体レンダリング
// ==========================================

function renderIllustratorsTab() {
  const container = document.getElementById('tab-illustrators');
  if (!container) return;

  const illustrators = getAdminIllustrators();
  const submissions = getAdminSubmissions();

  const totalIllustrators = illustrators.length;
  const totalSubmissions = submissions.length;
  const pendingReviews = submissions.filter(s => s.status === 'submitted' || s.status === 'reviewing').length;
  const revisionCount = submissions.filter(s => s.status === 'revision_requested').length;
  const approvedCount = submissions.filter(s => s.status === 'approved').length;

  container.innerHTML = `
    <!-- KPI サマリー -->
    <div class="kpi-grid" style="margin-bottom: 20px;">
      <div class="kpi-card" style="border-left: 4px solid #eb2f96;">
        <div class="kpi-title">登録イラストレーター</div>
        <div class="kpi-value" style="color: #eb2f96;">${totalIllustrators} 名</div>
        <div class="kpi-meta">全国守護ガール制作担当クリエイター</div>
      </div>
      <div class="kpi-card" style="border-left: 4px solid #0052cc;">
        <div class="kpi-title">納品・提出作品総数</div>
        <div class="kpi-value">${totalSubmissions} 点</div>
        <div class="kpi-meta">店舗衣装・等身大パネル・グッズ等</div>
      </div>
      <div class="kpi-card" style="border-left: 4px solid #ffab00;">
        <div class="kpi-title">要チェック / 修正対応中</div>
        <div class="kpi-value" style="color: #b8860b;">${pendingReviews + revisionCount} 件</div>
        <div class="kpi-meta">審査待ち ${pendingReviews} 件 / 修正依頼中 ${revisionCount} 件</div>
      </div>
      <div class="kpi-card" style="border-left: 4px solid #00875a;">
        <div class="kpi-title">承認・納品完了</div>
        <div class="kpi-value" style="color: #00875a;">${approvedCount} 件</div>
        <div class="kpi-meta">本番採用・グッズ化済み</div>
      </div>
    </div>

    <!-- 上部アクションバー＆サブナビゲーション -->
    <div style="background: #fff; border: 1px solid var(--admin-line, #dfe1e6); border-radius: 8px; padding: 14px 18px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
      <div style="display: flex; gap: 8px;">
        <button class="btn ${adminIllustratorSubTab === 'submissions' ? 'btn-primary' : 'btn-secondary'} btn-sm" onclick="switchIllustratorSubTab('submissions')">
          📤 イラスト納品・修正やりとり (${totalSubmissions})
        </button>
        <button class="btn ${adminIllustratorSubTab === 'illustrators' ? 'btn-primary' : 'btn-secondary'} btn-sm" onclick="switchIllustratorSubTab('illustrators')">
          👥 イラストレーター台帳・担当エリア (${totalIllustrators})
        </button>
        <button class="btn ${adminIllustratorSubTab === 'bank' ? 'btn-primary' : 'btn-secondary'} btn-sm" onclick="switchIllustratorSubTab('bank')">
          💳 支払い振込先・口座管理
        </button>
      </div>

      <div style="display: flex; gap: 8px;">
        <a href="../illustrator/?admin=true" target="_blank" class="btn btn-secondary btn-sm" style="text-decoration: none; color: #eb2f96; font-weight: 700; border-color: #eb2f96;">
          🎨 イラストレーター専用ポータルを開く（運営モード） ↗
        </a>
        <button class="btn btn-primary btn-sm" onclick="openAdminAddIllustratorModal()">
          ＋ 新規イラストレーター登録
        </button>
      </div>
    </div>

    <!-- サブタブコンテンツ領域 -->
    <div id="illustrator-subtab-content">
      <!-- Filled dynamically -->
    </div>
  `;

  renderIllustratorSubTabContent();
}

function switchIllustratorSubTab(tabName) {
  adminIllustratorSubTab = tabName;
  renderIllustratorSubTabContent();

  // ボタンのアクティブ状態の同期
  const container = document.getElementById('tab-illustrators');
  if (container) {
    const buttons = container.querySelectorAll('button[onclick^="switchIllustratorSubTab"]');
    buttons.forEach(btn => {
      const match = btn.getAttribute('onclick').match(/'([^']+)'/);
      if (match && match[1] === tabName) {
        btn.className = 'btn btn-primary btn-sm';
      } else {
        btn.className = 'btn btn-secondary btn-sm';
      }
    });
  }
}

function renderIllustratorSubTabContent() {
  const contentEl = document.getElementById('illustrator-subtab-content');
  if (!contentEl) return;

  if (adminIllustratorSubTab === 'submissions') {
    renderAdminSubmissionsView(contentEl);
  } else if (adminIllustratorSubTab === 'illustrators') {
    renderAdminIllustratorsView(contentEl);
  } else if (adminIllustratorSubTab === 'bank') {
    renderAdminBankView(contentEl);
  }
}

// ==========================================
// 3. サブタブ1: イラスト納品・修正やりとり一覧
// ==========================================

function renderAdminSubmissionsView(container) {
  const submissions = getAdminSubmissions();

  if (submissions.length === 0) {
    container.innerHTML = `
      <div style="background: #fff; border: 1px solid var(--admin-line, #dfe1e6); border-radius: 8px; padding: 48px 24px; text-align: center;">
        <div style="font-size: 40px; margin-bottom: 12px;">📂</div>
        <h3 style="font-size: 16px; font-weight: 700; color: #172b4d; margin-bottom: 8px;">納品されたイラストデータはまだありません</h3>
        <p style="font-size: 13px; color: #6b778c; max-width: 520px; margin: 0 auto 20px;">
          イラストレーター専用ポータルから作品が提出されると、ここに一覧表示され、画像の確認や修正指示スレッド、承認が行えます。
        </p>
        <div style="display: flex; justify-content: center; gap: 10px;">
          <a href="../illustrator/" target="_blank" class="btn btn-primary btn-sm">
            🎨 イラストレーターポータルからテスト提出する ↗
          </a>
        </div>
      </div>
    `;
    return;
  }

  let rowsHtml = '';
  submissions.forEach((sub, idx) => {
    let statusBadge = '';
    if (sub.status === 'approved') {
      statusBadge = '<span class="status-pill status-active">✅ 承認・納品完了</span>';
    } else if (sub.status === 'revision_requested') {
      statusBadge = '<span class="status-pill" style="background: #fff0f6; color: #c41d7f; border: 1px solid #ffadd2;">⚠️ 修正依頼中</span>';
    } else if (sub.status === 'reviewing') {
      statusBadge = '<span class="status-pill" style="background: #e6f7ff; color: #0050b3; border: 1px solid #91d5ff;">👀 運営確認中</span>';
    } else {
      statusBadge = '<span class="status-pill" style="background: #fffbe6; color: #d46b08; border: 1px solid #ffe58f;">📤 新規提出（未読）</span>';
    }

    const dateStr = new Date(sub.updatedAt || sub.createdAt).toLocaleDateString('ja-JP', {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    });

    const threadCount = (sub.threads && sub.threads.length) || 0;
    const isParent = sub.roleType === 'parent';

    rowsHtml += `
      <tr>
        <td style="text-align: center; vertical-align: middle;">
          ${sub.imageUrl ? `
            <img src="${sub.imageUrl}" alt="プレビュー" style="width: 54px; height: 54px; object-fit: cover; border-radius: 6px; cursor: pointer; border: 1px solid #eee;" onclick="openAdminImagePreviewModal('${escapeHtml(sub.title)}', '${sub.imageUrl}')" title="クリックして拡大">
          ` : '<span style="color: #999;">画像なし</span>'}
        </td>
        <td>
          <div style="margin-bottom: 3px;">
            ${isParent ? 
              '<span style="background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; font-size: 10px; padding: 2px 6px; border-radius: 4px; font-weight: 700;">🏛️ 【親】自治体基本キャラ</span>' : 
              '<span style="background: #faf5ff; color: #7e22ce; border: 1px solid #e9d5ff; font-size: 10px; padding: 2px 6px; border-radius: 4px; font-weight: 700;">🏬 【子】店舗衣装キャラ</span>'}
          </div>
          <div style="font-weight: 700; color: #172b4d; font-size: 13px;">${escapeHtml(sub.title)}</div>
          <div style="font-size: 11px; color: #6b778c; margin-top: 2px;">
            <span>版数: <strong style="color: #0052cc;">${escapeHtml(sub.version || 'v1.0')}</strong></span> | 
            <span>メッセージ: <strong>${threadCount} 件</strong></span>
          </div>
        </td>
        <td>
          <div style="font-weight: 600; color: #333;">${escapeHtml(sub.illustratorName || '未指定')}</div>
        </td>
        <td>
          <div style="font-size: 12px; font-weight: 600; color: #b8860b;">📍 ${escapeHtml(sub.region || '-')}</div>
          <div style="font-size: 11px; color: #555;">👧 ${escapeHtml(sub.characterName || '-')}</div>
        </td>
        <td>
          <div style="font-size: 12px; font-weight: 600; color: #00875a;">🏬 ${escapeHtml(sub.targetShopName || '地域共通')}</div>
          <div style="font-size: 10px; color: #888;">${getCategoryLabel(sub.category)}</div>
        </td>
        <td>
          ${statusBadge}
        </td>
        <td style="font-size: 11px; color: #6b778c; white-space: nowrap;">
          ${dateStr}
        </td>
        <td style="text-align: right; white-space: nowrap;">
          <button class="btn btn-secondary btn-sm" onclick="openAdminSubmissionReviewModal('${sub.id}')">
            💬 修正やりとり・詳細
          </button>
          <button class="btn btn-danger btn-sm" onclick="deleteAdminSubmission('${sub.id}')" title="削除">
            🗑️
          </button>
        </td>
      </tr>
    `;
  });

  container.innerHTML = `
    <div style="background: #fff; border: 1px solid var(--admin-line, #dfe1e6); border-radius: 8px; overflow: hidden;">
      <div style="padding: 14px 18px; border-bottom: 1px solid #dfe1e6; display: flex; justify-content: space-between; align-items: center;">
        <h3 style="font-size: 14px; font-weight: 700; color: #172b4d; margin: 0;">
          🖼️ イラスト納品・修正管理台帳（全 ${submissions.length} 件）
        </h3>
        <span style="font-size: 12px; color: #6b778c;">サムネイル画像をクリックすると原寸大プレビューが可能です</span>
      </div>

      <div class="table-responsive">
        <table class="data-table" style="width: 100%;">
          <thead>
            <tr>
              <th style="width: 70px; text-align: center;">画像</th>
              <th>イラストネーミング・版数</th>
              <th>イラストレーター</th>
              <th>地域 / キャラ</th>
              <th>提携企業・店舗 / 用途</th>
              <th>進行ステータス</th>
              <th>最終更新日時</th>
              <th style="text-align: right;">アクション</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// ==========================================
// 4. サブタブ2: イラストレーター台帳・担当エリア
// ==========================================

function renderAdminIllustratorsView(container) {
  const illustrators = getAdminIllustrators();

  if (illustrators.length === 0) {
    container.innerHTML = `
      <div style="background: #fff; border: 1px solid var(--admin-line, #dfe1e6); border-radius: 8px; padding: 48px 24px; text-align: center;">
        <div style="font-size: 40px; margin-bottom: 12px;">🎨</div>
        <h3 style="font-size: 16px; font-weight: 700; color: #172b4d; margin-bottom: 8px;">登録イラストレーターはまだいません</h3>
        <p style="font-size: 13px; color: #6b778c; max-width: 520px; margin: 0 auto 20px;">
          守護ガールを手掛けるイラストレーターの基本情報、担当エリア、担当キャラ、振込先口座を一括管理できます。
        </p>
        <button class="btn btn-primary btn-sm" onclick="openAdminAddIllustratorModal()">
          ＋ 新規イラストレーターを登録する
        </button>
      </div>
    `;
    return;
  }

  let cardsHtml = '';
  illustrators.forEach(ill => {
    const bank = ill.bankInfo || {};
    const bankSummary = bank.bankName ? `${bank.bankName} ${bank.branchName || ''} (${bank.accountType || '普通'} ${bank.accountNumber || ''})` : '未登録';

    cardsHtml += `
      <div style="background: #fff; border: 1px solid var(--admin-line, #dfe1e6); border-radius: 8px; padding: 18px; display: flex; flex-direction: column; justify-content: space-between;">
        <div>
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px;">
            <div style="display: flex; align-items: center; gap: 10px;">
              <div style="width: 44px; height: 44px; border-radius: 50%; background: linear-gradient(135deg, #eb2f96, #722ed1); color: #fff; display: flex; align-items: center; justify-content: center; font-size: 18px; font-weight: 800;">
                ${(ill.name || '🎨').charAt(0)}
              </div>
              <div>
                <h4 style="font-size: 15px; font-weight: 800; color: #172b4d; margin: 0;">${escapeHtml(ill.name)}</h4>
                <div style="font-size: 12px; color: #6b778c;">本名: ${escapeHtml(ill.realName || '未登録')}</div>
              </div>
            </div>
            <span class="status-pill status-active">登録済み</span>
          </div>

          <div style="background: #f8fafc; border-radius: 6px; padding: 10px 12px; font-size: 12px; margin-bottom: 12px;">
            <div style="margin-bottom: 4px;">
              <strong style="color: #475569;">📍 担当エリア:</strong> 
              <span style="font-weight: 700; color: #0284c7;">${escapeHtml(ill.assignedRegions || '全国・共通')}</span>
            </div>
            <div style="margin-bottom: 4px;">
              <strong style="color: #475569;">👧 担当キャラ:</strong> 
              <span style="font-weight: 700; color: #d97706;">${escapeHtml(ill.assignedCharacters || '未指定')}</span>
            </div>
            <div style="margin-bottom: 4px;">
              <strong style="color: #475569;">✉️ 連絡先:</strong> 
              <span>${escapeHtml(ill.email || '-')}</span> ${ill.phone ? `(${escapeHtml(ill.phone)})` : ''}
            </div>
            ${ill.portfolioUrl ? `
              <div>
                <strong style="color: #475569;">🔗 ポートフォリオ:</strong> 
                <a href="${escapeHtml(ill.portfolioUrl)}" target="_blank" style="color: #0052cc; text-decoration: underline;">URLを開く ↗</a>
              </div>
            ` : ''}
          </div>

          ${ill.bio ? `
            <p style="font-size: 12px; color: #4b5563; line-height: 1.5; margin-bottom: 12px; background: #fff; border: 1px dashed #cbd5e1; border-radius: 6px; padding: 8px 10px;">
              ${escapeHtml(ill.bio)}
            </p>
          ` : ''}
        </div>

        <div style="border-top: 1px solid #f1f5f9; padding-top: 12px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
          <button class="btn btn-primary btn-sm" style="font-size: 11px; background: #7c3aed; border-color: #7c3aed;" onclick="copyAdminCreatorInviteUrl('${ill.id}')">
            🔑 専用招待URLをコピー
          </button>
          <div style="display: flex; gap: 6px;">
            <button class="btn btn-secondary btn-sm" onclick="openAdminEditIllustratorModal('${ill.id}')">編集</button>
            <button class="btn btn-danger btn-sm" onclick="deleteAdminIllustrator('${ill.id}')">削除</button>
          </div>
        </div>
      </div>
    `;
  });

  container.innerHTML = `
    <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 16px;">
      ${cardsHtml}
    </div>
  `;
}

// クリエイター専用招待URLの生成・コピー
function copyAdminCreatorInviteUrl(illustratorId) {
  const illustrators = getAdminIllustrators();
  const ill = illustrators.find(item => item.id === illustratorId);
  if (!ill) return;

  if (!ill.token) {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    let token = 'tok_';
    for (let i = 0; i < 20; i++) {
      token += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    ill.token = token;
    saveAdminIllustrators(illustrators);
  }

  const baseUrl = window.location.href.split('/admin')[0] + '/illustrator/';
  const inviteUrl = `${baseUrl}?token=${ill.token}`;

  navigator.clipboard.writeText(inviteUrl).then(() => {
    alert(`🔑 【${ill.name}】様の専用招待URLをコピーしました！\n\n${inviteUrl}\n\nこのリンクをクリエイターへ共有してください（パスワード不要で即座に本人認証されます）。`);
  }).catch(() => {
    prompt('以下の専用招待URLをコピーしてクリエイターに送付してください:', inviteUrl);
  });
}

window.copyAdminCreatorInviteUrl = copyAdminCreatorInviteUrl;

// ==========================================
// 5. サブタブ3: 支払い振込先・口座管理台帳
// ==========================================

function renderAdminBankView(container) {
  const illustrators = getAdminIllustrators();

  if (illustrators.length === 0) {
    container.innerHTML = `
      <div style="background: #fff; border: 1px solid var(--admin-line, #dfe1e6); border-radius: 8px; padding: 48px 24px; text-align: center;">
        <div style="font-size: 40px; margin-bottom: 12px;">💳</div>
        <h3 style="font-size: 16px; font-weight: 700; color: #172b4d; margin-bottom: 8px;">登録された振込先口座データはありません</h3>
        <p style="font-size: 13px; color: #6b778c; max-width: 520px; margin: 0 auto 20px;">
          イラストレーターがポータルで振込先情報を入力するか、運営側で登録するとここに集約されます。
        </p>
      </div>
    `;
    return;
  }

  let rowsHtml = '';
  illustrators.forEach(ill => {
    const bank = ill.bankInfo || {};
    const hasBank = !!bank.bankName && !!bank.accountNumber;

    rowsHtml += `
      <tr>
        <td style="font-weight: 700; color: #172b4d;">${escapeHtml(ill.name)}</td>
        <td style="font-weight: 600;">${escapeHtml(ill.realName || '未登録')}</td>
        <td>${escapeHtml(bank.bankName || '（未登録）')}</td>
        <td>${escapeHtml(bank.branchName || '（未登録）')}</td>
        <td><span class="status-pill status-active" style="padding: 2px 6px; font-size: 11px;">${escapeHtml(bank.accountType || '普通')}</span></td>
        <td style="font-family: monospace; font-weight: 700; letter-spacing: 1px;">${escapeHtml(bank.accountNumber || '-------')}</td>
        <td style="font-weight: 700; color: #047857;">${escapeHtml(bank.accountHolder || '未登録')}</td>
        <td style="font-size: 11px; font-family: monospace;">${escapeHtml(bank.invoiceNumber || '-')}</td>
        <td style="text-align: right;">
          <button class="btn btn-secondary btn-sm" onclick="openAdminEditIllustratorModal('${ill.id}')">
            口座情報修正
          </button>
        </td>
      </tr>
    `;
  });

  container.innerHTML = `
    <div style="background: #fff; border: 1px solid var(--admin-line, #dfe1e6); border-radius: 8px; overflow: hidden;">
      <div style="padding: 14px 18px; border-bottom: 1px solid #dfe1e6; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
        <div>
          <h3 style="font-size: 14px; font-weight: 700; color: #172b4d; margin: 0;">
            💳 制作報酬 支払い振込先台帳 ＆ インボイス管理（全 ${illustrators.length} 名）
          </h3>
          <small style="color: #6b778c;">※ 全銀協フォーマット・オンラインバンキング総合振込CSVの照合用データ</small>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="exportIllustratorsBankCsv()">
          📥 振込先CSVエクスポート
        </button>
      </div>

      <div class="table-responsive">
        <table class="data-table" style="width: 100%;">
          <thead>
            <tr>
              <th>クリエイター名</th>
              <th>受取人氏名（本名）</th>
              <th>金融機関名</th>
              <th>支店名</th>
              <th>預金種別</th>
              <th>口座番号</th>
              <th>口座名義（カナ）</th>
              <th>インボイス登録番号</th>
              <th style="text-align: right;">操作</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// 振込先CSVダウンロード
function exportIllustratorsBankCsv() {
  const illustrators = getAdminIllustrators();
  if (illustrators.length === 0) {
    alert('エクスポート対象のデータがありません。');
    return;
  }

  const headers = ['クリエイター名', '本名', '連絡先メール', '金融機関名', '支店名', '種別', '口座番号', '口座名義人カナ', 'インボイス番号', '担当エリア'];
  const rows = illustrators.map(ill => {
    const b = ill.bankInfo || {};
    return [
      `"${(ill.name || '').replace(/"/g, '""')}"`,
      `"${(ill.realName || '').replace(/"/g, '""')}"`,
      `"${(ill.email || '').replace(/"/g, '""')}"`,
      `"${(b.bankName || '').replace(/"/g, '""')}"`,
      `"${(b.branchName || '').replace(/"/g, '""')}"`,
      `"${(b.accountType || '普通').replace(/"/g, '""')}"`,
      `"${(b.accountNumber || '').replace(/"/g, '""')}"`,
      `"${(b.accountHolder || '').replace(/"/g, '""')}"`,
      `"${(b.invoiceNumber || '').replace(/"/g, '""')}"`,
      `"${(ill.assignedRegions || '').replace(/"/g, '""')}"`
    ].join(',');
  });

  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `goen_illustrators_bank_${new Date().toISOString().split('T')[0]}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ==========================================
// 6. 納品作品の確認＆修正指示モーダル
// ==========================================

function openAdminSubmissionReviewModal(submissionId) {
  const submissions = getAdminSubmissions();
  const sub = submissions.find(s => s.id === submissionId);
  if (!sub) return;

  selectedSubmissionForReview = sub;
  currentReviewReplyImageBase64 = null;

  // モーダルがDOMになければ生成
  let modal = document.getElementById('modal-admin-submission-review');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'modal-admin-submission-review';
    modal.className = 'modal';
    modal.style.cssText = 'display: none; position: fixed; inset: 0; z-index: 9999; background: rgba(0,0,0,0.6); align-items: center; justify-content: center; padding: 20px;';
    document.body.appendChild(modal);
  }

  renderAdminReviewModalInner();
  modal.style.display = 'flex';
}

function closeAdminSubmissionReviewModal() {
  const modal = document.getElementById('modal-admin-submission-review');
  if (modal) modal.style.display = 'none';
  selectedSubmissionForReview = null;
  currentReviewReplyImageBase64 = null;
}

function renderAdminReviewModalInner() {
  const modal = document.getElementById('modal-admin-submission-review');
  if (!modal || !selectedSubmissionForReview) return;

  const sub = selectedSubmissionForReview;
  const threads = sub.threads || [];

  let threadHtml = '';
  threads.forEach(msg => {
    const isIllustrator = msg.sender === 'illustrator';
    const timeStr = new Date(msg.timestamp).toLocaleString('ja-JP', {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    });

    threadHtml += `
      <div style="margin-bottom: 12px; display: flex; flex-direction: column; align-items: ${isIllustrator ? 'flex-start' : 'flex-end'};">
        <div style="font-size: 11px; color: #6b778c; margin-bottom: 2px;">
          ${isIllustrator ? `🎨 ${escapeHtml(msg.senderName || 'クリエイター')}` : '🏛️ 運営事務局 (あなた)'} ・ ${timeStr}
        </div>
        <div style="background: ${isIllustrator ? '#f1f5f9' : '#e0e7ff'}; color: #1e293b; padding: 8px 12px; border-radius: 8px; max-width: 85%; font-size: 13px; line-height: 1.5;">
          ${escapeHtml(msg.message).replace(/\n/g, '<br>')}
          ${msg.imageUrl ? `
            <div style="margin-top: 6px;">
              <img src="${msg.imageUrl}" alt="添付画像" style="max-width: 100%; max-height: 200px; border-radius: 4px; cursor: pointer;" onclick="openAdminImagePreviewModal('${escapeHtml(sub.title)}', '${msg.imageUrl}')">
            </div>
          ` : ''}
        </div>
      </div>
    `;
  });

  modal.innerHTML = `
    <div style="background: #fff; border-radius: 12px; width: 100%; max-width: 900px; max-height: 90vh; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.2);">
      <!-- ヘッダー -->
      <div style="padding: 16px 20px; border-bottom: 1px solid #dfe1e6; display: flex; justify-content: space-between; align-items: center; background: #fafbfc;">
        <div>
          <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">
            ${sub.roleType === 'parent' ? 
              '<span style="background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; font-size: 11px; padding: 2px 8px; border-radius: 4px; font-weight: 700;">🏛️ 【親】自治体オリジナル基本キャラクター</span>' : 
              '<span style="background: #faf5ff; color: #7e22ce; border: 1px solid #e9d5ff; font-size: 11px; padding: 2px 8px; border-radius: 4px; font-weight: 700;">🏬 【子】企業・店舗 衣装バリエーション</span>'}
            <h3 style="margin: 0; font-size: 16px; font-weight: 800; color: #172b4d;">
              ${escapeHtml(sub.title)}
            </h3>
          </div>
          <div style="font-size: 12px; color: #6b778c;">
            <span>作者: <strong>${escapeHtml(sub.illustratorName)}</strong></span> | 
            <span>地域: <strong>${escapeHtml(sub.region)}</strong></span> | 
            <span>ベース親キャラ: <strong>${escapeHtml(sub.characterName)}</strong></span> | 
            <span>提携先店舗: <strong>${escapeHtml(sub.targetShopName)}</strong></span> | 
            <span>版数: <strong style="color: #0052cc;">${escapeHtml(sub.version || 'v1.0')}</strong></span>
          </div>
        </div>
        <button onclick="closeAdminSubmissionReviewModal()" style="border: none; background: transparent; font-size: 20px; cursor: pointer; color: #6b778c;">&times;</button>
      </div>

      <!-- ボディ（左右2カラム） -->
      <div style="display: grid; grid-template-columns: 1fr 1fr; flex: 1; overflow: hidden;">
        <!-- 左: イラスト画像プレビュー＆ステータス更新 -->
        <div style="padding: 18px; border-right: 1px solid #dfe1e6; overflow-y: auto; background: #fdfdfd; display: flex; flex-direction: column; gap: 16px;">
          <!-- 親子レギュレーション確認状況 -->
          <div style="background: ${sub.roleType === 'parent' ? '#eff6ff' : '#faf5ff'}; border: 1px solid ${sub.roleType === 'parent' ? '#bfdbfe' : '#e9d5ff'}; border-radius: 8px; padding: 10px 14px; font-size: 12px; line-height: 1.6;">
            ${sub.roleType === 'parent' ? `
              <strong style="color: #1d4ed8;">🏛️ 自治体オリジナル基本設計マスター：</strong><br>
              各自治体に1つのみ存在する基本オリジナル本体のデザインです（顔・髪型・基本立ち絵・公式設定）。
            ` : `
              <strong style="color: #7e22ce;">🏬 企業・店舗衣装コラボキャラクター：</strong><br>
              親キャラクター（${escapeHtml(sub.characterName)}）の<strong>名前・顔立ち・髪型は完全同一</strong>を維持し、提携店舗（${escapeHtml(sub.targetShopName)}）の衣装のみを反映するレギュレーションです。
              ${sub.isParentRegulationAgreed ? '<br><span style="color: #047857; font-weight: 700;">✔ クリエイターによる親キャラ容姿同一性確認済み</span>' : ''}
            `}
          </div>

          <div>
            <label style="font-size: 12px; font-weight: 700; color: #333; display: block; margin-bottom: 6px;">
              提出画像プレビュー（クリックで原寸拡大）
            </label>
            <div style="text-align: center; background: #eee; padding: 10px; border-radius: 8px;">
              <img src="${sub.imageUrl}" alt="${escapeHtml(sub.title)}" style="max-width: 100%; max-height: 280px; object-fit: contain; border-radius: 4px; cursor: pointer;" onclick="openAdminImagePreviewModal('${escapeHtml(sub.title)}', '${sub.imageUrl}')">
            </div>
          </div>

          <!-- ステータス変更操作 -->
          <div style="background: #fff; border: 1px solid #dfe1e6; border-radius: 8px; padding: 12px;">
            <div style="font-size: 12px; font-weight: 700; color: #333; margin-bottom: 8px;">進行ステータスの変更</div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
              <button class="btn btn-sm ${sub.status === 'approved' ? 'btn-primary' : 'btn-secondary'}" style="${sub.status === 'approved' ? 'background: #00875a; border-color: #00875a;' : ''}" onclick="setAdminSubmissionStatus('${sub.id}', 'approved')">
                ✅ 承認（納品完了）
              </button>
              <button class="btn btn-sm ${sub.status === 'revision_requested' ? 'btn-primary' : 'btn-secondary'}" style="${sub.status === 'revision_requested' ? 'background: #eb2f96; border-color: #eb2f96;' : ''}" onclick="setAdminSubmissionStatus('${sub.id}', 'revision_requested')">
                ⚠️ 修正依頼中
              </button>
              <button class="btn btn-sm ${sub.status === 'reviewing' ? 'btn-primary' : 'btn-secondary'}" onclick="setAdminSubmissionStatus('${sub.id}', 'reviewing')">
                👀 運営確認中
              </button>
            </div>
          </div>

          <!-- 提携店舗・用途の修正 -->
          <div style="background: #fff; border: 1px solid #dfe1e6; border-radius: 8px; padding: 12px; font-size: 12px;">
            <div style="font-weight: 700; color: #333; margin-bottom: 6px;">企業・店舗との紐付け情報</div>
            <div style="margin-bottom: 4px;">提携先: <strong>${escapeHtml(sub.targetShopName)}</strong></div>
            <div style="margin-bottom: 4px;">用途: <strong>${getCategoryLabel(sub.category)}</strong></div>
            <div>提出特記事項: <em>${escapeHtml(sub.notes || 'なし')}</em></div>
          </div>
        </div>

        <!-- 右: 修正指示スレッド＆返信フォーム -->
        <div style="display: flex; flex-direction: column; overflow: hidden; background: #fff;">
          <div style="padding: 10px 14px; border-bottom: 1px solid #dfe1e6; font-size: 12px; font-weight: 700; color: #555; background: #fafbfc;">
            💬 修正指示・やりとりスレッド (${threads.length} 件)
          </div>

          <div style="flex: 1; overflow-y: auto; padding: 14px;" id="admin-thread-chat-body">
            ${threadHtml.length > 0 ? threadHtml : '<div style="color: #999; text-align: center; padding: 40px 0; font-size: 12px;">スレッドはまだありません。下部から修正指示やフィードバックを送信できます。</div>'}
          </div>

          <!-- 入力欄 -->
          <div style="padding: 12px; border-top: 1px solid #dfe1e6; background: #fafbfc;">
            <form onsubmit="handleAdminSendReviewReply(event, '${sub.id}')">
              <textarea id="admin-review-reply-text" rows="2" style="width: 100%; border: 1px solid #dfe1e6; border-radius: 6px; padding: 8px; font-size: 12px; box-sizing: border-box; resize: vertical;" placeholder="修正指示・フィードバックを入力（例: 髪の毛のハイライトの色味を少し明るく調整してください等）" required></textarea>
              <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 8px;">
                <label style="font-size: 11px; color: #0052cc; cursor: pointer; display: flex; align-items: center; gap: 4px;">
                  📎 赤入れ指示画像の添付
                  <input type="file" accept="image/*" style="display: none;" onchange="handleAdminReviewFileSelect(event)">
                </label>
                <div id="admin-review-file-preview-label" style="font-size: 10px; color: #eb2f96; display: none;"></div>
                <button type="submit" class="btn btn-primary btn-sm">
                  💬 修正指示・コメントを送信
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  `;

  // スクロール最下部へ
  const chatBody = document.getElementById('admin-thread-chat-body');
  if (chatBody) chatBody.scrollTop = chatBody.scrollHeight;
}

function handleAdminReviewFileSelect(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    currentReviewReplyImageBase64 = e.target.result;
    const label = document.getElementById('admin-review-file-preview-label');
    if (label) {
      label.textContent = `📎 ${file.name}`;
      label.style.display = 'block';
    }
  };
  reader.readAsDataURL(file);
}

function handleAdminSendReviewReply(event, submissionId) {
  event.preventDefault();
  const textInput = document.getElementById('admin-review-reply-text');
  const message = textInput.value.trim();
  if (!message) return;

  const submissions = getAdminSubmissions();
  const sub = submissions.find(s => s.id === submissionId);
  if (!sub) return;

  const newMsg = {
    id: 'msg_' + Date.now(),
    sender: 'admin',
    senderName: '運営事務局 / コラボ企画部',
    message: message,
    imageUrl: currentReviewReplyImageBase64 || null,
    timestamp: new Date().toISOString()
  };

  if (!sub.threads) sub.threads = [];
  sub.threads.push(newMsg);

  // 運営がコメントした場合は修正依頼中、または確認中に更新
  if (sub.status === 'submitted') {
    sub.status = 'reviewing';
  }
  sub.updatedAt = new Date().toISOString();

  saveAdminSubmissions(submissions);

  selectedSubmissionForReview = sub;
  currentReviewReplyImageBase64 = null;
  textInput.value = '';

  renderAdminReviewModalInner();
  renderIllustratorSubTabContent();
}

function setAdminSubmissionStatus(submissionId, newStatus) {
  const submissions = getAdminSubmissions();
  const sub = submissions.find(s => s.id === submissionId);
  if (!sub) return;

  sub.status = newStatus;
  sub.updatedAt = new Date().toISOString();

  saveAdminSubmissions(submissions);
  selectedSubmissionForReview = sub;

  renderAdminReviewModalInner();
  renderIllustratorSubTabContent();

  const statusNames = {
    approved: '✅ 承認・納品完了',
    revision_requested: '⚠️ 修正依頼中',
    reviewing: '👀 運営確認中'
  };
  alert(`ステータスを「${statusNames[newStatus] || newStatus}」に更新しました。`);
}

function deleteAdminSubmission(submissionId) {
  if (!confirm('この提出イラストデータを削除してもよろしいですか？')) return;

  let submissions = getAdminSubmissions();
  submissions = submissions.filter(s => s.id !== submissionId);
  saveAdminSubmissions(submissions);

  renderIllustratorsTab();
}

// ==========================================
// 7. イラストレーター新規登録＆編集モーダル
// ==========================================

let editingIllustratorId = null;

function openAdminAddIllustratorModal() {
  editingIllustratorId = null;
  openAdminIllustratorModalWithData(null);
}

function openAdminEditIllustratorModal(illustratorId) {
  editingIllustratorId = illustratorId;
  const list = getAdminIllustrators();
  const item = list.find(i => i.id === illustratorId);
  if (item) {
    openAdminIllustratorModalWithData(item);
  }
}

function openAdminIllustratorModalWithData(item) {
  let modal = document.getElementById('modal-admin-illustrator-edit');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'modal-admin-illustrator-edit';
    modal.className = 'modal';
    modal.style.cssText = 'display: none; position: fixed; inset: 0; z-index: 9999; background: rgba(0,0,0,0.6); align-items: center; justify-content: center; padding: 20px;';
    document.body.appendChild(modal);
  }

  const isEdit = !!item;
  const bank = item?.bankInfo || {};

  modal.innerHTML = `
    <div style="background: #fff; border-radius: 12px; width: 100%; max-width: 680px; max-height: 90vh; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.2);">
      <div style="padding: 16px 20px; border-bottom: 1px solid #dfe1e6; display: flex; justify-content: space-between; align-items: center; background: #fafbfc;">
        <h3 style="margin: 0; font-size: 16px; font-weight: 800; color: #172b4d;">
          ${isEdit ? '✏️ イラストレーター情報の編集' : '✨ 新規イラストレーターの登録'}
        </h3>
        <button onclick="closeAdminIllustratorModal()" style="border: none; background: transparent; font-size: 20px; cursor: pointer; color: #6b778c;">&times;</button>
      </div>

      <form onsubmit="handleAdminSaveIllustrator(event)" style="flex: 1; overflow-y: auto; padding: 20px;">
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px;">
          <div>
            <label style="font-size: 12px; font-weight: 700; color: #333; display: block; margin-bottom: 4px;">ペンネーム・活動名 <span style="color:red;">*</span></label>
            <input type="text" id="adm-ill-name" required value="${escapeHtml(item?.name || '')}" placeholder="例: 彩色あおい" style="width: 100%; padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; box-sizing: border-box; font-size: 13px;">
          </div>
          <div>
            <label style="font-size: 12px; font-weight: 700; color: #333; display: block; margin-bottom: 4px;">本名（契約・振込用）</label>
            <input type="text" id="adm-ill-realname" value="${escapeHtml(item?.realName || '')}" placeholder="例: 山田 花子" style="width: 100%; padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; box-sizing: border-box; font-size: 13px;">
          </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px;">
          <div>
            <label style="font-size: 12px; font-weight: 700; color: #333; display: block; margin-bottom: 4px;">担当・希望地域 <span style="color:red;">*</span></label>
            <input type="text" id="adm-ill-region" required value="${escapeHtml(item?.assignedRegions || '')}" placeholder="例: 栃木県那須塩原市、那須町" style="width: 100%; padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; box-sizing: border-box; font-size: 13px;">
          </div>
          <div>
            <label style="font-size: 12px; font-weight: 700; color: #333; display: block; margin-bottom: 4px;">担当キャラクター</label>
            <input type="text" id="adm-ill-character" list="datalist-admin-ill-chars" value="${escapeHtml(item?.assignedCharacters || '')}" placeholder="例: 狩野みるく、那須乃つつじ" style="width: 100%; padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; box-sizing: border-box; font-size: 13px;">
            <datalist id="datalist-admin-ill-chars">
              <option value="狩野みるく">
              <option value="那須乃つつじ">
              <option value="大俵ちか">
            </datalist>
          </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px;">
          <div>
            <label style="font-size: 12px; font-weight: 700; color: #333; display: block; margin-bottom: 4px;">メールアドレス <span style="color:red;">*</span></label>
            <input type="email" id="adm-ill-email" required value="${escapeHtml(item?.email || '')}" placeholder="illust@example.com" style="width: 100%; padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; box-sizing: border-box; font-size: 13px;">
          </div>
          <div>
            <label style="font-size: 12px; font-weight: 700; color: #333; display: block; margin-bottom: 4px;">電話番号</label>
            <input type="tel" id="adm-ill-phone" value="${escapeHtml(item?.phone || '')}" placeholder="090-0000-0000" style="width: 100%; padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; box-sizing: border-box; font-size: 13px;">
          </div>
        </div>

        <div style="margin-bottom: 12px;">
          <label style="font-size: 12px; font-weight: 700; color: #333; display: block; margin-bottom: 4px;">ポートフォリオ / X (Twitter) URL</label>
          <input type="url" id="adm-ill-portfolio" value="${escapeHtml(item?.portfolioUrl || '')}" placeholder="https://x.com/username" style="width: 100%; padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; box-sizing: border-box; font-size: 13px;">
        </div>

        <div style="margin-bottom: 16px;">
          <label style="font-size: 12px; font-weight: 700; color: #333; display: block; margin-bottom: 4px;">自己紹介・作風・PR</label>
          <textarea id="adm-ill-bio" rows="2" style="width: 100%; padding: 6px 10px; border: 1px solid #dfe1e6; border-radius: 4px; box-sizing: border-box; font-size: 13px;" placeholder="作風、得意分野、実績など">${escapeHtml(item?.bio || '')}</textarea>
        </div>

        <!-- 振込先口座情報 -->
        <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 14px; margin-bottom: 16px;">
          <div style="font-size: 13px; font-weight: 800; color: #166534; margin-bottom: 10px;">💳 報酬支払い 振込先口座情報</div>
          
          <div style="display: grid; grid-template-columns: 1fr 1fr 100px; gap: 10px; margin-bottom: 10px;">
            <div>
              <label style="font-size: 11px; font-weight: 700; color: #166534; display: block; margin-bottom: 2px;">金融機関名</label>
              <input type="text" id="adm-ill-bank-name" value="${escapeHtml(bank.bankName || '')}" placeholder="例: 楽天銀行" style="width: 100%; padding: 5px; border: 1px solid #bbf7d0; border-radius: 4px; box-sizing: border-box; font-size: 12px;">
            </div>
            <div>
              <label style="font-size: 11px; font-weight: 700; color: #166534; display: block; margin-bottom: 2px;">支店名</label>
              <input type="text" id="adm-ill-bank-branch" value="${escapeHtml(bank.branchName || '')}" placeholder="例: 第一営業支店" style="width: 100%; padding: 5px; border: 1px solid #bbf7d0; border-radius: 4px; box-sizing: border-box; font-size: 12px;">
            </div>
            <div>
              <label style="font-size: 11px; font-weight: 700; color: #166534; display: block; margin-bottom: 2px;">預金種別</label>
              <select id="adm-ill-bank-type" style="width: 100%; padding: 5px; border: 1px solid #bbf7d0; border-radius: 4px; box-sizing: border-box; font-size: 12px;">
                <option value="普通" ${(bank.accountType === '普通' || !bank.accountType) ? 'selected' : ''}>普通</option>
                <option value="当座" ${bank.accountType === '当座' ? 'selected' : ''}>当座</option>
              </select>
            </div>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px;">
            <div>
              <label style="font-size: 11px; font-weight: 700; color: #166534; display: block; margin-bottom: 2px;">口座番号 (7桁)</label>
              <input type="text" id="adm-ill-bank-number" value="${escapeHtml(bank.accountNumber || '')}" placeholder="1234567" style="width: 100%; padding: 5px; border: 1px solid #bbf7d0; border-radius: 4px; box-sizing: border-box; font-size: 12px;">
            </div>
            <div>
              <label style="font-size: 11px; font-weight: 700; color: #166534; display: block; margin-bottom: 2px;">口座名義（カナ）</label>
              <input type="text" id="adm-ill-bank-holder" value="${escapeHtml(bank.accountHolder || '')}" placeholder="ヤマダ ハナコ" style="width: 100%; padding: 5px; border: 1px solid #bbf7d0; border-radius: 4px; box-sizing: border-box; font-size: 12px;">
            </div>
            <div>
              <label style="font-size: 11px; font-weight: 700; color: #166534; display: block; margin-bottom: 2px;">インボイス番号</label>
              <input type="text" id="adm-ill-invoice" value="${escapeHtml(bank.invoiceNumber || '')}" placeholder="T1234567890123" style="width: 100%; padding: 5px; border: 1px solid #bbf7d0; border-radius: 4px; box-sizing: border-box; font-size: 12px;">
            </div>
          </div>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px;">
          <button type="button" class="btn btn-secondary" onclick="closeAdminIllustratorModal()">キャンセル</button>
          <button type="submit" class="btn btn-primary">${isEdit ? '更新を保存' : '登録する'}</button>
        </div>
      </form>
    </div>
  `;

  modal.style.display = 'flex';
}

function closeAdminIllustratorModal() {
  const modal = document.getElementById('modal-admin-illustrator-edit');
  if (modal) modal.style.display = 'none';
  editingIllustratorId = null;
}

function handleAdminSaveIllustrator(event) {
  event.preventDefault();
  const list = getAdminIllustrators();

  const name = document.getElementById('adm-ill-name').value.trim();
  const realName = document.getElementById('adm-ill-realname').value.trim();
  const region = document.getElementById('adm-ill-region').value.trim();
  const character = document.getElementById('adm-ill-character').value.trim();
  const email = document.getElementById('adm-ill-email').value.trim();
  const phone = document.getElementById('adm-ill-phone').value.trim();
  const portfolio = document.getElementById('adm-ill-portfolio').value.trim();
  const bio = document.getElementById('adm-ill-bio').value.trim();

  const bankInfo = {
    bankName: document.getElementById('adm-ill-bank-name').value.trim(),
    branchName: document.getElementById('adm-ill-bank-branch').value.trim(),
    accountType: document.getElementById('adm-ill-bank-type').value,
    accountNumber: document.getElementById('adm-ill-bank-number').value.trim(),
    accountHolder: document.getElementById('adm-ill-bank-holder').value.trim(),
    invoiceNumber: document.getElementById('adm-ill-invoice').value.trim()
  };

  if (editingIllustratorId) {
    const idx = list.findIndex(i => i.id === editingIllustratorId);
    if (idx >= 0) {
      list[idx] = {
        ...list[idx],
        name, realName, assignedRegions: region, assignedCharacters: character,
        email, phone, portfolioUrl: portfolio, bio, bankInfo,
        updatedAt: new Date().toISOString()
      };
    }
  } else {
    const newItem = {
      id: 'ill_' + Date.now(),
      name, realName, assignedRegions: region, assignedCharacters: character,
      email, phone, portfolioUrl: portfolio, bio, bankInfo,
      status: 'active',
      registeredAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    list.push(newItem);
  }

  saveAdminIllustrators(list);
  closeAdminIllustratorModal();
  renderIllustratorsTab();
  alert(`イラストレーター「${name}」の情報を保存しました。`);
}

function deleteAdminIllustrator(illustratorId) {
  if (!confirm('このイラストレーター情報を削除しますか？\n（提出作品データは保持されます）')) return;

  let list = getAdminIllustrators();
  list = list.filter(i => i.id !== illustratorId);
  saveAdminIllustrators(list);

  renderIllustratorsTab();
}

// ==========================================
// 8. 画像拡大モーダル
// ==========================================

function openAdminImagePreviewModal(title, imageUrl) {
  let modal = document.getElementById('modal-admin-image-preview');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'modal-admin-image-preview';
    modal.style.cssText = 'display: none; position: fixed; inset: 0; z-index: 10000; background: rgba(0,0,0,0.85); align-items: center; justify-content: center; padding: 20px;';
    modal.onclick = (e) => {
      if (e.target === modal) closeAdminImagePreviewModal();
    };
    document.body.appendChild(modal);
  }

  modal.innerHTML = `
    <div style="background: #1e293b; border-radius: 10px; max-width: 90vw; max-height: 90vh; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,0.5);">
      <div style="padding: 12px 18px; display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #334155; color: #fff;">
        <span style="font-weight: 700; font-size: 14px;">${escapeHtml(title)}</span>
        <button onclick="closeAdminImagePreviewModal()" style="border: none; background: transparent; color: #fff; font-size: 22px; cursor: pointer;">&times;</button>
      </div>
      <div style="padding: 16px; display: flex; align-items: center; justify-content: center; overflow: auto; background: #0f172a;">
        <img src="${imageUrl}" alt="${escapeHtml(title)}" style="max-width: 85vw; max-height: 75vh; object-fit: contain; border-radius: 4px;">
      </div>
    </div>
  `;

  modal.style.display = 'flex';
}

function closeAdminImagePreviewModal() {
  const modal = document.getElementById('modal-admin-image-preview');
  if (modal) modal.style.display = 'none';
}

// ユーティリティ
function getCategoryLabel(cat) {
  const map = {
    costume: '店舗コラボ衣装',
    panel_stand: '等身大パネル',
    panel_sd: 'SDパネル',
    goods: '公式グッズ',
    keyvisual: 'キービジュアル',
    sns_stamp: 'SNSスタンプ'
  };
  return map[cat] || cat || 'イラスト';
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// グローバル公開
window.renderIllustratorsTab = renderIllustratorsTab;
window.switchIllustratorSubTab = switchIllustratorSubTab;
window.openAdminAddIllustratorModal = openAdminAddIllustratorModal;
window.openAdminEditIllustratorModal = openAdminEditIllustratorModal;
window.closeAdminIllustratorModal = closeAdminIllustratorModal;
window.handleAdminSaveIllustrator = handleAdminSaveIllustrator;
window.deleteAdminIllustrator = deleteAdminIllustrator;
window.openAdminSubmissionReviewModal = openAdminSubmissionReviewModal;
window.closeAdminSubmissionReviewModal = closeAdminSubmissionReviewModal;
window.handleAdminReviewFileSelect = handleAdminReviewFileSelect;
window.handleAdminSendReviewReply = handleAdminSendReviewReply;
window.setAdminSubmissionStatus = setAdminSubmissionStatus;
window.deleteAdminSubmission = deleteAdminSubmission;
window.exportIllustratorsBankCsv = exportIllustratorsBankCsv;
window.openAdminImagePreviewModal = openAdminImagePreviewModal;
window.closeAdminImagePreviewModal = closeAdminImagePreviewModal;
