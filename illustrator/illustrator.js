/**
 * ご縁ガール 公式イラストレーター専用ポータル JavaScript
 * (c) 2026 GOEN GIRL PROJECT
 *
 * 例題・架空ダミーデータは一切含まず、クリーンなゼロ状態で運用開始
 */

// ストレージキー定義
const STORAGE_KEYS = {
  ILLUSTRATORS: 'goen_illustrators_db_v1',
  SUBMISSIONS: 'goen_illustrator_submissions_v1',
  ACTIVE_ID: 'goen_illustrator_active_id_v1',
  AUTH_TOKEN: 'goen_illustrator_auth_token_v1',
  PARTNER_DB: 'goen_girl_partner_db',
  COMPANIES_SHARED: 'goen_girl_companies_shared',
  TASKS: 'goen_costume_order_tasks'
};

// 状態管理
let currentIllustratorId = null;
let currentSelectedImageBase64 = null;
let currentSelectedImageName = '';
let activeSubmissionId = null;
let isCreatorAuthenticated = false;
let isAdminPreviewMode = false;

// トークン生成ヘルパー（20文字の安全なランダム文字列）
function generateCreatorToken() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let token = 'tok_';
  for (let i = 0; i < 20; i++) {
    token += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return token;
}

// 既存クリエイターにトークンがない場合は自動付与
function ensureCreatorTokens(list) {
  if (!Array.isArray(list)) return [];
  let modified = false;
  list.forEach(c => {
    if (!c.token) {
      c.token = generateCreatorToken();
      modified = true;
    }
  });
  if (modified) {
    saveIllustrators(list);
  }
  return list;
}

// ==========================================
// 1. データアクセスヘルパー
// ==========================================

function getIllustrators() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.ILLUSTRATORS);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.error('イラストレーターDB読み込みエラー:', e);
    return [];
  }
}

function saveIllustrators(list, syncToCloud = true) {
  try {
    localStorage.setItem(STORAGE_KEYS.ILLUSTRATORS, JSON.stringify(list));
    if (syncToCloud && Array.isArray(list)) {
      list.forEach(item => saveIllustratorToCloud(item));
    }
  } catch (e) {
    console.error('イラストレーターDB保存エラー:', e);
  }
}

function getSubmissions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SUBMISSIONS);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.error('イラスト納品DB読み込みエラー:', e);
    return [];
  }
}

function saveSubmissions(list, syncToCloud = true) {
  try {
    localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify(list));
    if (syncToCloud && Array.isArray(list)) {
      list.forEach(item => saveSubmissionToCloud(item));
    }
  } catch (e) {
    console.error('イラスト納品DB保存エラー:', e);
  }
}

// ==========================================
// ☁️ クラウドリアルタイム同期 (Firestore: shared_illustrators, shared_illustrator_submissions)
// ==========================================
let isIllustCloudListening = false;

function updateIllustCloudSyncStatus(status, text) {
  const badge = document.getElementById("illust-cloud-sync-badge");
  const txt = document.getElementById("illust-cloud-sync-text");
  if (!badge || !txt) return;
  if (status === "connected") {
    badge.style.background = "#ecfdf5";
    badge.style.color = "#047857";
    badge.style.border = "1px solid #a7f3d0";
    txt.textContent = text || "クラウド同期完了";
  } else if (status === "syncing") {
    badge.style.background = "#eff6ff";
    badge.style.color = "#1d4ed8";
    badge.style.border = "1px solid #bfdbfe";
    txt.textContent = text || "クラウド同期中...";
  } else if (status === "error") {
    badge.style.background = "#fff1f2";
    badge.style.color = "#be123c";
    badge.style.border = "1px solid #fecdd3";
    txt.textContent = text || "オフライン (ローカル保持)";
  }
}

async function saveIllustratorToCloud(illustrator) {
  if (!illustrator || !illustrator.id) return;
  try {
    const db = (window.GoenFirebase && window.GoenFirebase.db) ||
               (typeof firebase !== "undefined" && typeof firebase.firestore === "function" ? firebase.firestore() : null);
    if (db) {
      await db.collection("shared_illustrators").doc(illustrator.id).set({
        ...illustrator,
        updated_at: new Date().toISOString()
      }, { merge: true });
      updateIllustCloudSyncStatus("connected", "クラウド同期完了");
    }
  } catch (err) {
    console.warn("Illustrator cloud save error:", err);
  }
}

async function saveSubmissionToCloud(sub) {
  if (!sub || !sub.id) return;
  try {
    const db = (window.GoenFirebase && window.GoenFirebase.db) ||
               (typeof firebase !== "undefined" && typeof firebase.firestore === "function" ? firebase.firestore() : null);
    if (db) {
      await db.collection("shared_illustrator_submissions").doc(sub.id).set({
        ...sub,
        updated_at: new Date().toISOString()
      }, { merge: true });
      updateIllustCloudSyncStatus("connected", "クラウド同期完了");
    }
  } catch (err) {
    console.warn("Submission cloud save error:", err);
  }
}

function initIllustratorCloudSync() {
  if (isIllustCloudListening) return;
  const db = (window.GoenFirebase && window.GoenFirebase.db) ||
             (typeof firebase !== "undefined" && typeof firebase.firestore === "function" ? firebase.firestore() : null);

  if (!db) {
    if (window.GoenFirebase && typeof window.GoenFirebase.onReady === "function") {
      window.GoenFirebase.onReady(() => initIllustratorCloudSync());
    } else {
      setTimeout(initIllustratorCloudSync, 600);
    }
    return;
  }

  isIllustCloudListening = true;
  updateIllustCloudSyncStatus("syncing", "クラウド接続中...");

  db.collection("shared_illustrators").onSnapshot((snapshot) => {
    updateIllustCloudSyncStatus("connected", "クラウド同期完了");
    const cloudList = [];
    snapshot.forEach(doc => {
      const data = doc.data();
      if (data && data.id) cloudList.push(data);
    });

    if (cloudList.length > 0) {
      const current = getIllustrators();
      const map = new Map();
      current.forEach(item => map.set(item.id, item));
      cloudList.forEach(item => map.set(item.id, { ...(map.get(item.id) || {}), ...item }));
      const merged = Array.from(map.values());
      localStorage.setItem(STORAGE_KEYS.ILLUSTRATORS, JSON.stringify(merged));
      refreshIllustratorSelector();
      const curr = getCurrentIllustrator();
      if (curr) {
        updateSidebarCreatorInfo(curr);
        loadProfileToForm(curr);
      }
    }
  }, (err) => {
    console.warn("Illustrator Firestore listener error:", err);
    updateIllustCloudSyncStatus("error", "オフライン (ローカル保持)");
  });

  db.collection("shared_illustrator_submissions").onSnapshot((snapshot) => {
    updateIllustCloudSyncStatus("connected", "クラウド同期完了");
    const cloudSubs = [];
    snapshot.forEach(doc => {
      const data = doc.data();
      if (data && data.id) cloudSubs.push(data);
    });

    if (cloudSubs.length > 0) {
      const current = getSubmissions();
      const map = new Map();
      current.forEach(item => map.set(item.id, item));
      cloudSubs.forEach(item => map.set(item.id, { ...(map.get(item.id) || {}), ...item }));
      const merged = Array.from(map.values());
      localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify(merged));
      if (typeof renderGallery === "function") renderGallery();
      if (typeof renderThreads === "function") renderThreads();
    }
  }, (err) => {
    console.warn("Submissions Firestore listener error:", err);
  });
}

function getCurrentIllustrator() {
  const list = getIllustrators();
  if (!currentIllustratorId && list.length > 0) {
    currentIllustratorId = localStorage.getItem(STORAGE_KEYS.ACTIVE_ID) || list[0].id;
  }
  return list.find(item => item.id === currentIllustratorId) || null;
}

// ==========================================
// 1.5 招待トークン認証＆アクセス制御
// ==========================================

function checkCreatorAuthentication() {
  const urlParams = new URLSearchParams(window.location.search);
  const tokenParam = (urlParams.get('token') || urlParams.get('key') || '').trim();
  const adminParam = urlParams.get('admin') || urlParams.get('admin_preview');

  // 管理者モード判定
  if (adminParam === '1' || adminParam === 'true' || localStorage.getItem('goen_girl_admin_session')) {
    isAdminPreviewMode = true;
  }

  let list = getIllustrators();
  list = ensureCreatorTokens(list);

  // 1. URLクエリのトークン照合
  if (tokenParam) {
    const matched = list.find(c => c.token === tokenParam);
    if (matched) {
      currentIllustratorId = matched.id;
      localStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, matched.token);
      localStorage.setItem(STORAGE_KEYS.ACTIVE_ID, matched.id);
      isCreatorAuthenticated = true;
      try {
        const cleanUrl = window.location.pathname + (isAdminPreviewMode ? '?admin=true' : '');
        window.history.replaceState({}, document.title, cleanUrl);
      } catch (_) {}
    } else {
      alert('⚠️ 指定された招待トークンが無効または見つかりません。');
    }
  }

  // 2. ローカル保存トークンでの自動再開
  if (!isCreatorAuthenticated) {
    const savedToken = localStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
    if (savedToken) {
      const matched = list.find(c => c.token === savedToken);
      if (matched) {
        currentIllustratorId = matched.id;
        localStorage.setItem(STORAGE_KEYS.ACTIVE_ID, matched.id);
        isCreatorAuthenticated = true;
      }
    }
  }

  // 3. 管理者プレビューモード
  if (!isCreatorAuthenticated && isAdminPreviewMode) {
    isCreatorAuthenticated = true;
    if (!currentIllustratorId && list.length > 0) {
      currentIllustratorId = localStorage.getItem(STORAGE_KEYS.ACTIVE_ID) || list[0].id;
    }
  }

  // 4. クリエイター未登録（完全初期状態）
  if (list.length === 0) {
    isCreatorAuthenticated = true;
  }

  updateAuthGateDisplay();
}

function updateAuthGateDisplay() {
  const gateEl = document.getElementById('view-auth-gate');
  const appLayoutEl = document.getElementById('portal-app-layout');
  const badgeAdmin = document.getElementById('badge-admin-mode');
  const btnLogout = document.getElementById('btn-creator-logout');
  const btnNewModal = document.getElementById('btn-open-new-creator-modal');

  if (isCreatorAuthenticated) {
    if (gateEl) gateEl.style.display = 'none';
    if (appLayoutEl) appLayoutEl.style.display = 'flex';
    if (btnLogout) btnLogout.style.display = 'inline-block';

    if (isAdminPreviewMode) {
      if (badgeAdmin) badgeAdmin.style.display = 'inline-flex';
      if (btnNewModal) btnNewModal.style.display = 'inline-block';
    } else {
      if (badgeAdmin) badgeAdmin.style.display = 'none';
      if (btnNewModal) btnNewModal.style.display = 'none';
    }
  } else {
    if (gateEl) gateEl.style.display = 'flex';
    if (appLayoutEl) appLayoutEl.style.display = 'none';
    if (btnLogout) btnLogout.style.display = 'none';
  }
}

function handleDirectTokenSubmit(event) {
  event.preventDefault();
  const input = document.getElementById('input-gate-token');
  const token = (input ? input.value : '').trim();
  if (!token) return;

  let list = getIllustrators();
  list = ensureCreatorTokens(list);
  const matched = list.find(c => c.token === token);

  if (matched) {
    currentIllustratorId = matched.id;
    localStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, matched.token);
    localStorage.setItem(STORAGE_KEYS.ACTIVE_ID, matched.id);
    isCreatorAuthenticated = true;
    updateAuthGateDisplay();
    refreshIllustratorSelector();
    const curr = getCurrentIllustrator();
    updateSidebarCreatorInfo(curr);
    if (curr) loadProfileToForm(curr);
    renderThreadsList();
    renderGallery();
    alert(`🔑 「${matched.name}」として認証・ログインしました！`);
  } else {
    alert('❌ 指定された招待トークンが見つかりません。\n運営事務局より配布された正しい招待リンクまたはトークンをご確認ください。');
  }
}

function handleCreatorLogout() {
  if (!confirm('ポータルからログアウトしますか？\n（再度アクセスするには専用招待リンクまたはトークンが必要です）')) {
    return;
  }
  localStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
  localStorage.removeItem(STORAGE_KEYS.ACTIVE_ID);
  currentIllustratorId = null;
  isCreatorAuthenticated = false;
  isAdminPreviewMode = false;
  updateAuthGateDisplay();
}

function copyMyCreatorPortalUrl() {
  const current = getCurrentIllustrator();
  if (!current || !current.token) {
    alert('クリエイター情報が未登録です。');
    return;
  }
  const fullUrl = `${window.location.origin}${window.location.pathname}?token=${current.token}`;
  navigator.clipboard.writeText(fullUrl).then(() => {
    alert(`🔑 あなた専用のポータル招待URLをコピーしました！\n\n${fullUrl}\n\nこのURLをブックマークに保存しておけば、次回から自動ログインできます。`);
  });
}

window.handleDirectTokenSubmit = handleDirectTokenSubmit;
window.handleCreatorLogout = handleCreatorLogout;
window.copyMyCreatorPortalUrl = copyMyCreatorPortalUrl;

// ==========================================
// 2. 初期化
// ==========================================

document.addEventListener('DOMContentLoaded', () => {
  checkCreatorAuthentication();
  initIllustratorCloudSync();
  setupNavigation();
  setupDropZone();
  loadCharactersFromMunicipalityMaster();
  loadPartnerStores();
  refreshIllustratorSelector();
  handleRoleTypeChange();
  handleCharacterSelectionChange();
  renderTasksList();
  
  const current = getCurrentIllustrator();
  if (current) {
    loadProfileToForm(current);
    updateSidebarCreatorInfo(current);
    renderThreadsList();
    renderGallery();
  } else {
    updateSidebarCreatorInfo(null);
    renderThreadsList();
    renderGallery();
  }
});

// ナビゲーションタブ切り替え
function setupNavigation() {
  const navBtns = document.querySelectorAll('.nav-btn');
  navBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      switchTab(tab);
    });
  });
}

function switchTab(tabId) {
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });

  document.querySelectorAll('.tab-pane').forEach(pane => {
    pane.classList.remove('active');
  });

  const targetPane = document.getElementById(`pane-${tabId}`);
  if (targetPane) targetPane.classList.add('active');

  const titleEl = document.getElementById('page-title');
  const descEl = document.getElementById('page-desc');

  if (tabId === 'tasks') {
    titleEl.textContent = '📥 作画依頼タスク（受注トレイ）';
    descEl.textContent = '提携企業・店舗の決定衣装仕様書・AIプロンプトに基づき、衣装レイヤーのみを作画してください';
    renderTasksList();
  } else if (tabId === 'submit') {
    titleEl.textContent = '📤 イラスト納品・提出';
    descEl.textContent = '企業・店舗コラボ衣装や等身大パネル、グッズ用イラストの納品受付';
  } else if (tabId === 'threads') {
    titleEl.textContent = '💬 運営とのやりとり・修正';
    descEl.textContent = '提出したイラストごとのチェック結果、修正リクエストへの返信や差し替え';
    renderThreadsList();
  } else if (tabId === 'gallery') {
    titleEl.textContent = '🖼️ 納品済みイラスト一覧';
    descEl.textContent = 'これまでに提出・採用された守護ガールたちのイラストアーカイブ';
    renderGallery();
  } else if (tabId === 'profile') {
    titleEl.textContent = '👤 プロフィール＆振込先';
    descEl.textContent = '制作報酬のお支払い先口座、源泉徴収・インボイス、担当地域の設定';
    const current = getCurrentIllustrator();
    if (current) loadProfileToForm(current);
  }
}

// ==========================================
// 3. クリエイター切り替え＆新規登録
// ==========================================

function refreshIllustratorSelector() {
  const select = document.getElementById('select-active-illustrator');
  if (!select) return;

  const list = getIllustrators();
  select.innerHTML = '';

  if (list.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = '（クリエイター未登録）';
    select.appendChild(opt);
    return;
  }

  // 運営者モードなら全クリエイターを表示して切り替え可能
  if (isAdminPreviewMode) {
    list.forEach(item => {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = `${item.name} (${item.assignedRegions || 'エリア未指定'})`;
      if (item.id === currentIllustratorId) {
        opt.selected = true;
      }
      select.appendChild(opt);
    });
    select.disabled = false;
    select.style.cursor = 'pointer';
  } else {
    // クリエイター本人の場合は自アカウントのみ表示（他アカウントへの切り替え不可）
    const curr = getCurrentIllustrator();
    const opt = document.createElement('option');
    opt.value = curr ? curr.id : '';
    opt.textContent = curr ? `👤 ${curr.name} (ログイン中)` : '未選択';
    opt.selected = true;
    select.appendChild(opt);
    select.disabled = true;
    select.style.cursor = 'default';
  }

  select.onchange = (e) => {
    currentIllustratorId = e.target.value;
    localStorage.setItem(STORAGE_KEYS.ACTIVE_ID, currentIllustratorId);
    const curr = getCurrentIllustrator();
    updateSidebarCreatorInfo(curr);
    if (curr) loadProfileToForm(curr);
    renderThreadsList();
    renderGallery();
  };
}

function updateSidebarCreatorInfo(creator) {
  const nameEl = document.getElementById('display-creator-name');
  const areaEl = document.getElementById('display-creator-area');
  const avatarEl = document.getElementById('creator-avatar-preview');

  const unregBanner = document.getElementById('submit-unregistered-banner');

  if (creator) {
    nameEl.textContent = creator.name || '名称未設定';
    areaEl.textContent = `担当: ${creator.assignedRegions || '全国・共通'}`;
    avatarEl.textContent = (creator.name || '🎨').charAt(0);
    if (unregBanner) unregBanner.style.display = 'none';
  } else {
    nameEl.textContent = '未登録クリエイター';
    areaEl.textContent = '担当エリア: 未設定';
    avatarEl.textContent = '🎨';
    if (unregBanner) unregBanner.style.display = 'flex';
  }

  updateBadges();
}

function updateBadges() {
  const current = getCurrentIllustrator();
  const badgeEl = document.getElementById('badge-threads-count');
  const taskBadgeEl = document.getElementById('badge-tasks-count');

  const tasks = getCostumeOrderTasks();
  const pendingTasks = tasks.filter(t => t.status !== 'DELIVERED' && t.status !== 'APPROVED');
  if (taskBadgeEl) {
    taskBadgeEl.textContent = pendingTasks.length.toString();
  }

  if (!badgeEl) return;

  if (!current) {
    badgeEl.textContent = '0';
    return;
  }

  const allSubs = getSubmissions();
  const mySubs = allSubs.filter(s => s.illustratorId === current.id);
  // 要修正 or 進行中の件数
  const activeCount = mySubs.filter(s => s.status === 'revision_requested' || s.status === 'submitted' || s.status === 'reviewing').length;
  badgeEl.textContent = activeCount.toString();
}

// ==========================================
// 2.5 作画依頼タスク（受注トレイ）の管理
// ==========================================

function getCostumeOrderTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.TASKS);
    let list = raw ? JSON.parse(raw) : [];

    // パイプラインからも衣装決定済み（STEP >= 4）の案件を自動収集して同期
    const pipeRaw = localStorage.getItem('goen_girl_workflow_pipeline_v1');
    if (pipeRaw) {
      const pipelines = JSON.parse(pipeRaw);
      pipelines.forEach(p => {
        if (p.costumeDecided && (p.currentStep === 4 || p.currentStep === 5)) {
          const exists = list.some(t => t.shopName === p.shopName);
          if (!exists) {
            list.push({
              id: "TASK_" + (p.id || Date.now().toString(36)),
              shopName: p.shopName,
              character: p.character || "狩野みるく",
              charId: p.charId || "CHAR_MILK",
              region: p.region || "栃木県",
              costumeTitle: p.costumeTitle || "店舗オリジナルコラボ衣装",
              category: "costume",
              spec: {
                title: p.costumeTitle || "制服・エプロンスタイル",
                style: "店舗ユニフォーム・ブランド調和",
                tops: "店舗オリジナル上着・制服",
                bottoms: "動きやすいボトムス",
                acc: "店舗ロゴ入り名札・アクセサリ",
                shoes: "店舗用シューズ",
                motif: "お客様をお迎えする爽やかなポーズ"
              },
              palette: ["#0052cc", "#00875a", "#ffffff"],
              aiPrompt: `A high quality full body anime character illustration of ${p.character}, wearing ${p.costumeTitle}. Keeping the exact same face, eyes, and hairstyle. strictly no food, strictly no drinks, clean white background, formal official outfit.`,
              summary: `${p.character}のアイデンティティ（名前・顔・髪型）をそのまま継承した店舗衣装`,
              status: p.currentStep === 5 ? "DELIVERED" : "ORDERED",
              createdAt: p.createdAt || new Date().toISOString()
            });
          }
        }
      });
    }

    return list;
  } catch (e) {
    console.error('作画依頼タスク読み込みエラー:', e);
    return [];
  }
}

function saveCostumeOrderTasks(tasks) {
  try {
    localStorage.setItem(STORAGE_KEYS.TASKS, JSON.stringify(tasks));
  } catch (e) {
    console.error('作画依頼タスク保存エラー:', e);
  }
}

/**
 * 作画依頼タスク一覧の描画
 */
function renderTasksList() {
  const container = document.getElementById('tasks-list-container');
  if (!container) return;

  const tasks = getCostumeOrderTasks();
  const pendingTasks = tasks.filter(t => t.status !== 'APPROVED');

  updateBadges();

  if (pendingTasks.length === 0) {
    container.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 48px 16px; background: #faf5ff; border: 1.5px dashed #d8b4fe; border-radius: 12px; color: #6b21a8;">
        <div style="font-size: 40px; margin-bottom: 12px;">📭</div>
        <h3 style="margin: 0 0 8px; font-size: 16px; font-weight: 800;">現在、未着手の作画依頼タスクはありません</h3>
        <p style="margin: 0 0 16px; font-size: 13px; color: #7e22ce; line-height: 1.6;">
          提携企業・店舗がAI衣装提案を決定（STEP 03）すると、ここに自動で発注仕様書・AIプロンプトが届きます。
        </p>
        <button class="btn btn-secondary btn-sm" onclick="seedSampleCostumeTask()">🧪 検証用サンプル作画依頼を作成</button>
      </div>
    `;
    return;
  }

  container.innerHTML = pendingTasks.map(task => {
    const isDelivered = task.status === 'DELIVERED';
    const spec = task.spec || {};
    const palette = task.palette || ["#0052cc", "#00875a", "#ffffff"];

    return `
      <div class="card" style="border: 1.5px solid ${isDelivered ? '#86efac' : '#c084fc'}; background: ${isDelivered ? '#f0fdf4' : '#fff'}; border-radius: 10px; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; box-shadow: 0 2px 8px rgba(0,0,0,0.04);">
        <div style="padding: 16px 18px;">
          <!-- ヘッダー -->
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px;">
            <span style="font-size: 11px; font-weight: 800; background: ${isDelivered ? '#dcfce7' : '#f3e8ff'}; color: ${isDelivered ? '#15803d' : '#7e22ce'}; padding: 3px 8px; border-radius: 4px;">
              ${isDelivered ? '✅ 納品完了・店舗承認待ち' : '⚡ 作画依頼中（要作画）'}
            </span>
            <span style="font-size: 11px; color: #64748b;">${new Date(task.createdAt).toLocaleDateString('ja-JP')} 発注</span>
          </div>

          <h3 style="font-size: 16px; font-weight: 800; color: #1e293b; margin: 0 0 6px; line-height: 1.4;">
            ${escapeHtml(task.shopName)}
          </h3>

          <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px; font-size: 12px; color: #475569;">
            <span style="background: #e0e7ff; color: #3730a3; padding: 2px 6px; border-radius: 4px; font-weight: 700;">
              守護ガール: ${escapeHtml(task.character)}
            </span>
            <span>📍 ${escapeHtml(task.region || '栃木県')}</span>
          </div>

          <!-- 決定衣装内容 -->
          <div style="background: #faf5ff; border: 1px solid #e9d5ff; border-radius: 6px; padding: 10px 12px; margin-bottom: 12px; font-size: 12px;">
            <div style="font-weight: 800; color: #6b21a8; margin-bottom: 4px;">
              👗 決定衣装: ${escapeHtml(task.costumeTitle)}
            </div>
            <div style="color: #4b5563; font-size: 11px; line-height: 1.5;">
              ${escapeHtml(spec.style || task.summary || '店舗専用ユニフォーム')}
            </div>
          </div>

          <!-- 部位別仕様 -->
          <table style="width: 100%; font-size: 11px; border-collapse: collapse; margin-bottom: 12px; color: #334155;">
            <tbody>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 4px 0; font-weight: 700; color: #64748b; width: 65px;">上着</td>
                <td style="padding: 4px 0;">${escapeHtml(spec.tops || '店舗指定上着')}</td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 4px 0; font-weight: 700; color: #64748b;">ボトムス</td>
                <td style="padding: 4px 0;">${escapeHtml(spec.bottoms || '店舗指定ボトムス')}</td>
              </tr>
              <tr style="border-bottom: 1px solid #f1f5f9;">
                <td style="padding: 4px 0; font-weight: 700; color: #64748b;">小物/名札</td>
                <td style="padding: 4px 0;">${escapeHtml(spec.acc || '店名入り名札')}</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; font-weight: 700; color: #64748b;">推奨色</td>
                <td style="padding: 4px 0; display: flex; gap: 4px; align-items: center;">
                  ${palette.map(c => `
                    <span style="display:inline-block; width:14px; height:14px; border-radius:3px; background:${c}; border:1px solid #cbd5e1;" title="${c}"></span>
                  `).join('')}
                </td>
              </tr>
            </tbody>
          </table>

          <!-- AI作画プロンプト -->
          <div style="background: #0f172a; border-radius: 6px; padding: 8px 10px; margin-bottom: 12px; font-family: monospace; font-size: 10.5px; color: #e2e8f0; position: relative;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; border-bottom: 1px solid #334155; padding-bottom: 2px;">
              <span style="color: #38bdf8; font-weight: 700;">🎨 AI作画指示プロンプト</span>
              <button class="btn btn-sm" style="background:#0284c7; color:#fff; font-size:9.5px; padding:1px 6px; border:none; border-radius:3px; cursor:pointer;" onclick="navigator.clipboard.writeText(this.dataset.prompt); alert('AIプロンプトをコピーしました！')" data-prompt="${escapeHtml(task.aiPrompt || '')}">
                📋 コピー
              </button>
            </div>
            <div style="max-height: 48px; overflow-y: auto; line-height: 1.4; opacity: 0.85; word-break: break-all;">
              ${escapeHtml(task.aiPrompt || 'A high quality illustration of the character.')}
            </div>
          </div>
        </div>

        <!-- カードフッター・アクション -->
        <div style="padding: 12px 18px; background: #f8fafc; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; gap: 8px;">
          <button class="btn btn-secondary btn-sm" style="font-size: 11px;" onclick="copyTaskSpec('${task.id}')">
            📄 仕様書コピー
          </button>
          <button class="btn btn-primary btn-sm" style="background: ${isDelivered ? '#059669' : '#7c3aed'}; border: none; font-weight: 800; font-size: 12px;" onclick="startTaskSubmission('${task.id}')">
            ${isDelivered ? '🔄 再提出・差し替え' : '📤 この案件を納品する ➔'}
          </button>
        </div>
      </div>
    `;
  }).join('');
}

/**
 * 仕様書テキストをクリップボードにコピー
 */
function copyTaskSpec(taskId) {
  const tasks = getCostumeOrderTasks();
  const task = tasks.find(t => t.id === taskId);
  if (!task) return;

  const spec = task.spec || {};
  const text = `【ご縁ガール イラストレーター作画依頼書】
案件名: ${task.shopName} 様 コラボ衣装
担当守護ガール: ${task.character}（${task.region}）
※完全厳守レギュレーション:
- 親キャラクターの「名前・顔・髪型・瞳の色」は完全同一（変更不可）
- 食べ物・飲み物は描画厳禁（メニュー改定等のリスク防止）
- 衣装レイヤーのみを店舗仕様に合わせて作画してください

■ 決定衣装: ${task.costumeTitle}
コンセプト: ${spec.style || ''}
上着: ${spec.tops || ''}
ボトムス: ${spec.bottoms || ''}
小物・名札: ${spec.acc || ''}
履物: ${spec.shoes || ''}
演出モチーフ: ${spec.motif || ''}
推奨カラー: ${(task.palette || []).join(', ')}

■ AI作画指示プロンプト:
${task.aiPrompt || ''}
`;

  navigator.clipboard.writeText(text).then(() => {
    alert(`『${task.shopName}』様の作画仕様書をコピーしました！`);
  });
}

/**
 * タスクから納品フォームへワンタップで引き継ぎ
 */
function startTaskSubmission(taskId) {
  const tasks = getCostumeOrderTasks();
  const task = tasks.find(t => t.id === taskId);
  if (!task) return;

  // 納品タブへ移動
  switchTab('submit');

  // フォームへ自動入力
  const titleInput = document.getElementById('sub-title');
  const charSelect = document.getElementById('sub-character');
  const regionInput = document.getElementById('sub-region');
  const shopSelect = document.getElementById('sub-target-shop');
  const categorySelect = document.getElementById('sub-category');
  const notesText = document.getElementById('sub-notes');
  const childRadio = document.getElementById('sub-role-child');

  if (childRadio) {
    childRadio.checked = true;
    handleRoleTypeChange();
  }

  if (titleInput) {
    titleInput.value = `${task.character} ${task.shopName} ${task.costumeTitle}スタイル`;
  }

  if (charSelect && task.character) {
    let found = false;
    for (let i = 0; i < charSelect.options.length; i++) {
      if (charSelect.options[i].value === task.character) {
        charSelect.selectedIndex = i;
        found = true;
        break;
      }
    }
    if (!found) {
      const opt = document.createElement('option');
      opt.value = task.character;
      opt.textContent = `${task.character} (守護ガール)`;
      charSelect.appendChild(opt);
      charSelect.value = task.character;
    }
    handleCharacterSelectionChange();
  }

  if (regionInput) {
    regionInput.value = task.region || '栃木県';
  }

  if (shopSelect && task.shopName) {
    let found = false;
    for (let i = 0; i < shopSelect.options.length; i++) {
      if (shopSelect.options[i].value === task.shopName) {
        shopSelect.selectedIndex = i;
        found = true;
        break;
      }
    }
    if (!found) {
      const opt = document.createElement('option');
      opt.value = task.shopName;
      opt.textContent = task.shopName;
      shopSelect.appendChild(opt);
      shopSelect.value = task.shopName;
    }
  }

  if (categorySelect) {
    categorySelect.value = 'costume';
  }

  if (notesText) {
    notesText.value = `【作画完了納品】タスクID: ${task.id}\n衣装名: ${task.costumeTitle}\n親キャラクター（${task.character}）のアイデンティティを厳守し、衣装のみを制作いたしました。`;
  }

  // 画面上部へスクロールしてハイライト
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/**
 * 検証用サンプルタスクの発行
 */
function seedSampleCostumeTask() {
  const sample = {
    id: "TASK_" + Date.now().toString(36),
    shopName: "那須高原 森のベーカリー＆カフェ",
    character: "狩野みるく",
    charId: "CHAR_MILK",
    region: "那須塩原市",
    costumeTitle: "ナチュラルリネン・ベーカリーエプロン",
    category: "costume",
    spec: {
      title: "ナチュラルリネン・ベーカリーエプロン",
      style: "温もり・清潔感・職人気質",
      tops: "生成り（きなり）のスタンドカラーシャツ、袖まくりスタイル",
      bottoms: "動きやすいダークブラウンのテーパードパンツ",
      acc: "店名刺繍入りリネンエプロン、木製ネームバッジ、ベレー帽",
      shoes: "歩きやすいダークブラウンスリッポン",
      motif: "焼きたてパンの温もりを届ける笑顔の看板スタッフ"
    },
    palette: ["#4a2c11", "#d4a373", "#fefae0"],
    aiPrompt: "A high quality full body anime character illustration of Karino Milk, wearing a natural linen bakery apron and warm baker uniform. Same facial features, eyes, and hairstyle. strictly no food, strictly no drinks, white background.",
    summary: "狩野みるくの顔・髪型を継承した森のベーカリー専用エプロン衣装",
    status: "ORDERED",
    createdAt: new Date().toISOString()
  };

  const tasks = getCostumeOrderTasks();
  tasks.unshift(sample);
  saveCostumeOrderTasks(tasks);
  renderTasksList();
  alert("🧪 検証用作画依頼タスク「那須高原 森のベーカリー＆カフェ」を追加しました！");
}

window.renderTasksList = renderTasksList;
window.copyTaskSpec = copyTaskSpec;
window.startTaskSubmission = startTaskSubmission;
window.seedSampleCostumeTask = seedSampleCostumeTask;

// 新規クリエイター登録モーダル
function openNewIllustratorModal() {
  const modal = document.getElementById('modal-new-illustrator');
  if (modal) modal.classList.add('show', 'open');
}

function closeNewIllustratorModal() {
  const modal = document.getElementById('modal-new-illustrator');
  if (modal) modal.classList.remove('show', 'open');
}

function handleNewIllustratorSubmit(event) {
  event.preventDefault();
  const name = document.getElementById('new-illust-name').value.trim();
  const area = document.getElementById('new-illust-area').value.trim();
  const email = document.getElementById('new-illust-email').value.trim();

  if (!name || !email) {
    alert('ペンネームとメールアドレスは必須です。');
    return;
  }

  const newCreator = {
    id: 'ill_' + Date.now(),
    token: generateCreatorToken(),
    name: name,
    realName: '',
    email: email,
    phone: '',
    portfolioUrl: '',
    assignedRegions: area,
    assignedCharacters: '',
    roleSpecialty: document.getElementById('new-illust-specialty')?.value || 'both',
    bio: '',
    bankInfo: {
      bankName: '',
      branchName: '',
      accountType: '普通',
      accountNumber: '',
      accountHolder: '',
      invoiceNumber: ''
    },
    status: 'active',
    registeredAt: new Date().toISOString()
  };

  const list = getIllustrators();
  list.push(newCreator);
  saveIllustrators(list);

  currentIllustratorId = newCreator.id;
  localStorage.setItem(STORAGE_KEYS.ACTIVE_ID, currentIllustratorId);
  localStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, newCreator.token);
  isCreatorAuthenticated = true;
  updateAuthGateDisplay();

  closeNewIllustratorModal();
  document.getElementById('form-new-illustrator').reset();

  refreshIllustratorSelector();
  updateSidebarCreatorInfo(newCreator);
  loadProfileToForm(newCreator);
  alert(`クリエイター「${name}」を作成しました！専用招待URLが発行されました。\nプロフィールおよび振込先口座情報を登録してください。`);
  switchTab('profile');
}

// ==========================================
// 4. プロフィール＆振込先口座の読み書き
// ==========================================

function loadProfileToForm(creator) {
  if (!creator) return;

  // 専用招待URLの表示
  const displayUrlEl = document.getElementById('my-portal-url-display');
  if (displayUrlEl) {
    if (!creator.token) {
      creator.token = generateCreatorToken();
      const list = getIllustrators();
      const idx = list.findIndex(c => c.id === creator.id);
      if (idx >= 0) { list[idx] = creator; saveIllustrators(list); }
    }
    displayUrlEl.value = `${window.location.origin}${window.location.pathname}?token=${creator.token}`;
  }

  document.getElementById('prof-name').value = creator.name || '';
  document.getElementById('prof-realname').value = creator.realName || '';
  document.getElementById('prof-email').value = creator.email || '';
  document.getElementById('prof-phone').value = creator.phone || '';
  document.getElementById('prof-portfolio').value = creator.portfolioUrl || '';
  document.getElementById('prof-assigned-regions').value = creator.assignedRegions || '';
  document.getElementById('prof-assigned-characters').value = creator.assignedCharacters || '';
  if (document.getElementById('prof-role-specialty')) {
    document.getElementById('prof-role-specialty').value = creator.roleSpecialty || 'both';
  }
  document.getElementById('prof-bio').value = creator.bio || '';

  const bank = creator.bankInfo || {};
  document.getElementById('bank-name').value = bank.bankName || '';
  document.getElementById('bank-branch').value = bank.branchName || '';
  document.getElementById('bank-type').value = bank.accountType || '普通';
  document.getElementById('bank-number').value = bank.accountNumber || '';
  document.getElementById('bank-holder').value = bank.accountHolder || '';
  document.getElementById('invoice-number').value = bank.invoiceNumber || '';
}

function handleProfileSave(event) {
  event.preventDefault();
  let current = getCurrentIllustrator();
  const list = getIllustrators();

  if (!current) {
    // まだクリエイターが存在しない場合は新規作成
    current = {
      id: 'ill_' + Date.now(),
      token: generateCreatorToken(),
      status: 'active',
      registeredAt: new Date().toISOString()
    };
    list.push(current);
    currentIllustratorId = current.id;
    localStorage.setItem(STORAGE_KEYS.ACTIVE_ID, currentIllustratorId);
    localStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, current.token);
    isCreatorAuthenticated = true;
    updateAuthGateDisplay();
  } else if (!current.token) {
    current.token = generateCreatorToken();
  }

  current.name = document.getElementById('prof-name').value.trim();
  current.realName = document.getElementById('prof-realname').value.trim();
  current.email = document.getElementById('prof-email').value.trim();
  current.phone = document.getElementById('prof-phone').value.trim();
  current.portfolioUrl = document.getElementById('prof-portfolio').value.trim();
  current.assignedRegions = document.getElementById('prof-assigned-regions').value.trim();
  current.assignedCharacters = document.getElementById('prof-assigned-characters').value.trim();
  current.roleSpecialty = document.getElementById('prof-role-specialty')?.value || 'both';
  current.bio = document.getElementById('prof-bio').value.trim();

  current.bankInfo = {
    bankName: document.getElementById('bank-name').value.trim(),
    branchName: document.getElementById('bank-branch').value.trim(),
    accountType: document.getElementById('bank-type').value,
    accountNumber: document.getElementById('bank-number').value.trim(),
    accountHolder: document.getElementById('bank-holder').value.trim(),
    invoiceNumber: document.getElementById('invoice-number').value.trim()
  };

  const idx = list.findIndex(item => item.id === current.id);
  if (idx >= 0) {
    list[idx] = current;
  } else {
    list.push(current);
  }

  saveIllustrators(list);
  refreshIllustratorSelector();
  updateSidebarCreatorInfo(current);

  alert('✅ プロフィールおよび振込先口座情報を保存しました！');
}

// ==========================================

// ==========================================
// 自治体台帳マスターから全国キャラクターを動的読み込み
// ==========================================
function loadCharactersFromMunicipalityMaster() {
  const select = document.getElementById('sub-character');
  if (!select) return;

  const MUNICIPALITY_STORAGE_KEY = "goen_girl_municipalities_master_v2";
  let muns = [];
  try {
    const raw = localStorage.getItem(MUNICIPALITY_STORAGE_KEY);
    if (raw) muns = JSON.parse(raw);
  } catch (_) {}

  // 既存の固定3体をデフォルト保持しつつ、自治体台帳データでマージ
  const defaultChars = [
    { name: "狩野みるく", region: "那須塩原市", pref: "栃木県" },
    { name: "那須乃つつじ", region: "那須町", pref: "栃木県" },
    { name: "大俵ちか", region: "大田原市", pref: "栃木県" }
  ];

  const charMap = new Map();
  defaultChars.forEach(c => charMap.set(c.name, c));

  if (Array.isArray(muns)) {
    muns.forEach(m => {
      if (m && m.characterName) {
        charMap.set(m.characterName, {
          name: m.characterName,
          region: m.region,
          pref: m.pref
        });
      }
    });
  }

  select.innerHTML = '';
  charMap.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.name;
    opt.textContent = `${c.name} (${c.pref || ''} ${c.region}守護ガール)`;
    select.appendChild(opt);
  });
}

// 5. 提携企業・店舗の読み込み
// ==========================================

function loadPartnerStores() {
  const select = document.getElementById('sub-target-shop');
  if (!select) return;

  const stores = [];

  try {
    const rawShared = localStorage.getItem(STORAGE_KEYS.COMPANIES_SHARED);
    if (rawShared) {
      const parsed = JSON.parse(rawShared);
      if (Array.isArray(parsed)) {
        parsed.forEach(c => {
          if (c.name && !stores.includes(c.name)) stores.push(c.name);
        });
      }
    }
  } catch (e) {
    console.warn('企業共有データ読み込みスキップ:', e);
  }

  try {
    const rawPartner = localStorage.getItem(STORAGE_KEYS.PARTNER_DB);
    if (rawPartner) {
      const parsed = JSON.parse(rawPartner);
      const partners = parsed.partners || parsed;
      if (Array.isArray(partners)) {
        partners.forEach(p => {
          if (p.name && !stores.includes(p.name)) stores.push(p.name);
        });
      }
    }
  } catch (e) {
    console.warn('パートナーDB読み込みスキップ:', e);
  }

  stores.forEach(name => {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = `🏬 ${name}`;
    select.appendChild(opt);
  });
}

// ==========================================
// 6. 画像ドラッグ＆ドロップ ＆ 提出処理
// ==========================================

function setupDropZone() {
  const dropZone = document.getElementById('drop-zone-illustration');
  if (!dropZone) return;

  ['dragenter', 'dragover'].forEach(eventName => {
    dropZone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.classList.add('dragover');
    });
  });

  ['dragleave', 'drop'].forEach(eventName => {
    dropZone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.classList.remove('dragover');
    });
  });

  dropZone.addEventListener('drop', (e) => {
    const dt = e.dataTransfer;
    const files = dt.files;
    if (files.length > 0) {
      processSelectedFile(files[0]);
    }
  });
}

function handleFileSelected(event) {
  const file = event.target.files[0];
  if (file) {
    processSelectedFile(file);
  }
}

function processSelectedFile(file) {
  if (!file.type.startsWith('image/')) {
    alert('画像ファイル（PNG, JPG, WebP）を選択してください。');
    return;
  }

  if (file.size > 15 * 1024 * 1024) {
    alert('ファイルサイズが15MBを超えています。より小さい画像を選択してください。');
    return;
  }

  currentSelectedImageName = file.name;

  const reader = new FileReader();
  reader.onload = (e) => {
    currentSelectedImageBase64 = e.target.result;
    document.getElementById('drop-zone-prompt').style.display = 'none';
    document.getElementById('drop-zone-preview').style.display = 'flex';
    document.getElementById('img-preview').src = currentSelectedImageBase64;
    document.getElementById('preview-filename').textContent = file.name;
  };
  reader.readAsDataURL(file);
}

function clearSelectedFile() {
  currentSelectedImageBase64 = null;
  currentSelectedImageName = '';
  document.getElementById('input-illustration-file').value = '';
  document.getElementById('drop-zone-prompt').style.display = 'block';
  document.getElementById('drop-zone-preview').style.display = 'none';
  document.getElementById('img-preview').src = '';
  document.getElementById('preview-filename').textContent = '';
}

// ==========================================
// 5.5 親・子の役割切り替え & キャラクター選択ハンドラ
// ==========================================

function handleRoleTypeChange() {
  const isChild = document.getElementById('sub-role-child')?.checked;
  const labelChild = document.getElementById('label-role-child');
  const labelParent = document.getElementById('label-role-parent');
  const guidanceBox = document.getElementById('role-guidance-box');
  const labelChar = document.getElementById('label-sub-character');
  const hintChar = document.getElementById('hint-char');
  const shopGroup = document.getElementById('group-target-shop');
  const reqShop = document.getElementById('req-shop');
  const shopSelect = document.getElementById('sub-target-shop');
  const regCheckBox = document.getElementById('child-regulation-check-box');
  const regCheck = document.getElementById('check-parent-identity-compliance');
  const titleInput = document.getElementById('sub-title');
  const catSelect = document.getElementById('sub-category');

  if (isChild) {
    if (labelChild) {
      labelChild.style.borderColor = '#a855f7';
      labelChild.style.background = '#faf5ff';
    }
    if (labelParent) {
      labelParent.style.borderColor = '#e2e8f0';
      labelParent.style.background = '#ffffff';
    }
    if (guidanceBox) {
      guidanceBox.style.background = '#faf5ff';
      guidanceBox.style.borderColor = '#e9d5ff';
      guidanceBox.style.color = '#581c87';
      guidanceBox.innerHTML = '<strong>💡 【子の制作ルール】：</strong>親キャラクター固有の<strong>「名前・顔立ち・髪型・アイデンティティ」は100%継承</strong>し、提携企業・店舗の衣装（制服・法被・エプロン等）を着せてください。';
    }
    if (labelChar) labelChar.innerHTML = 'ベースとなる親キャラクター <span class="req">*</span>';
    if (hintChar) hintChar.textContent = '自治体オリジナル親キャラクターを選択（顔・髪型を継承）';
    if (shopGroup) shopGroup.style.opacity = '1';
    if (reqShop) reqShop.style.display = 'inline';
    if (shopSelect) shopSelect.disabled = false;
    if (regCheckBox) regCheckBox.style.display = 'block';
    if (regCheck) regCheck.required = true;
    if (titleInput && (!titleInput.value || titleInput.value.includes('自治体公式基本立ち絵'))) {
      titleInput.placeholder = '例: 那須乃つつじ ホテルサンバレー那須 温泉浴衣スタイル';
    }
    if (catSelect && catSelect.value === 'keyvisual') catSelect.value = 'costume';
  } else {
    // 親
    if (labelChild) {
      labelChild.style.borderColor = '#e2e8f0';
      labelChild.style.background = '#ffffff';
    }
    if (labelParent) {
      labelParent.style.borderColor = '#3b82f6';
      labelParent.style.background = '#eff6ff';
    }
    if (guidanceBox) {
      guidanceBox.style.background = '#eff6ff';
      guidanceBox.style.borderColor = '#bfdbfe';
      guidanceBox.style.color = '#1e3a8a';
      guidanceBox.innerHTML = '<strong>💡 【親の制作ルール】：</strong>各自治体に1つのみ存在する<strong>基本オリジナル本体（顔・髪型・基本立ち絵・公式設定資料）</strong>のマスター制作・改修です。店舗指定は不要です。';
    }
    if (labelChar) labelChar.innerHTML = '担当する自治体オリジナルキャラクター <span class="req">*</span>';
    if (hintChar) hintChar.textContent = '自治体オリジナル基本キャラクター本体を選択';
    if (shopGroup) shopGroup.style.opacity = '0.5';
    if (reqShop) reqShop.style.display = 'none';
    if (shopSelect) {
      shopSelect.value = '';
      shopSelect.disabled = true;
    }
    if (regCheckBox) regCheckBox.style.display = 'none';
    if (regCheck) regCheck.required = false;
    if (titleInput && (!titleInput.value || titleInput.value.includes('ホテルサンバレー那須'))) {
      titleInput.placeholder = '例: 狩野みるく 自治体公式基本立ち絵 (三面図・キービジュアル)';
    }
    if (catSelect && catSelect.value === 'costume') catSelect.value = 'keyvisual';
  }
}

function handleCharacterSelectionChange() {
  const select = document.getElementById('sub-character');
  const regionInput = document.getElementById('sub-region');
  if (!select || !regionInput) return;

  const charName = select.value;
  const MUNICIPALITY_STORAGE_KEY = "goen_girl_municipalities_master_v2";
  let muns = [];
  try {
    const raw = localStorage.getItem(MUNICIPALITY_STORAGE_KEY);
    if (raw) muns = JSON.parse(raw);
  } catch (_) {}

  const defaultAreas = {
    "狩野みるく": "栃木県那須塩原市",
    "那須乃つつじ": "栃木県那須町",
    "大俵ちか": "栃木県大田原市"
  };

  let foundArea = defaultAreas[charName];
  if (!foundArea && Array.isArray(muns)) {
    const found = muns.find(m => m && m.characterName === charName);
    if (found) {
      foundArea = `${found.pref || ''}${found.region || ''}`.trim();
    }
  }

  if (foundArea) {
    regionInput.value = foundArea;
  }
}

function handleIllustrationSubmit(event) {
  event.preventDefault();
  const current = getCurrentIllustrator();
  if (!current) {
    alert('イラストを提出するには、まず新規クリエイター登録を行ってください。');
    openNewIllustratorModal();
    return;
  }

  if (!currentSelectedImageBase64) {
    alert('イラスト画像ファイルを選択またはドラッグ＆ドロップしてください。');
    return;
  }

  const isChild = document.getElementById('sub-role-child')?.checked;
  const roleType = isChild ? 'child' : 'parent';

  if (isChild) {
    const complianceChecked = document.getElementById('check-parent-identity-compliance')?.checked;
    if (!complianceChecked) {
      alert('【確認が必要です】\n親キャラクターの「名前・顔立ち・髪型」をそのまま継承し、衣装のみを企業・店舗に合わせて制作していることへの確認チェックを入れてください。');
      return;
    }
  }

  const title = document.getElementById('sub-title').value.trim();
  const character = document.getElementById('sub-character').value;
  const region = document.getElementById('sub-region').value.trim();
  const shop = document.getElementById('sub-target-shop').value.trim();
  const category = document.getElementById('sub-category').value;
  const version = document.getElementById('sub-version').value;
  const notes = document.getElementById('sub-notes').value.trim();

  const targetShopName = isChild ? (shop || '指定提携店舗') : '指定なし（自治体公式マスター）';

  const newSubmission = {
    id: 'sub_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
    illustratorId: current.id,
    illustratorName: current.name,
    title: title,
    roleType: roleType, // 'parent' or 'child'
    characterName: character,
    parentCharacterName: character,
    region: region,
    targetShopName: targetShopName,
    isParentRegulationAgreed: isChild,
    category: category,
    version: version,
    imageUrl: currentSelectedImageBase64,
    notes: notes,
    status: 'submitted', // submitted, revision_requested, approved
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    threads: [
      {
        id: 'msg_' + Date.now(),
        sender: 'illustrator',
        senderName: current.name,
        message: notes || `【${isChild ? '子: 店舗衣装バリエーション' : '親: 自治体オリジナル基本設計'}】初稿イラストを提出いたしました。内容のご確認をよろしくお願いいたします。`,
        imageUrl: currentSelectedImageBase64,
        timestamp: new Date().toISOString()
      }
    ]
  };

  const submissions = getSubmissions();
  submissions.unshift(newSubmission);
  saveSubmissions(submissions);

  // 【STEP 04 完了 ➔ STEP 05 自動連携】
  if (isChild && targetShopName) {
    try {
      // 1. 作画依頼タスクのステータスを DELIVERED に更新
      const tasks = getCostumeOrderTasks();
      const task = tasks.find(t => t.shopName === targetShopName);
      if (task) {
        task.status = 'DELIVERED';
        task.deliveredAt = new Date().toISOString();
        task.submissionId = newSubmission.id;
        task.deliveredImageUrl = currentSelectedImageBase64;
        saveCostumeOrderTasks(tasks);
      }

      // 2. パイプラインを STEP 05（デザイン最終決定・受領）へ自動前進
      const pipeRaw = localStorage.getItem('goen_girl_workflow_pipeline_v1');
      if (pipeRaw) {
        const pipelines = JSON.parse(pipeRaw);
        const targetPipe = pipelines.find(p => p.shopName === targetShopName);
        if (targetPipe) {
          targetPipe.currentStep = 5; // STEP 05
          targetPipe.finalCostumeImageUrl = currentSelectedImageBase64;
          targetPipe.costumeDeliveredAt = new Date().toISOString();
          localStorage.setItem('goen_girl_workflow_pipeline_v1', JSON.stringify(pipelines));
        }
      }

      // 3. 提携店舗DB（partner_db）へ完成イラストを即時同期（店舗がSTEP 05で承認できるようにする）
      const partnerRaw = localStorage.getItem('goen_girl_partner_db');
      if (partnerRaw) {
        const partners = JSON.parse(partnerRaw);
        const targetPartner = partners.find(p => p.shopName === targetShopName || p.name === targetShopName);
        if (targetPartner) {
          targetPartner.costumeStatus = 'DELIVERED';
          targetPartner.costumeStep = 5;
          targetPartner.costumeImageUrl = currentSelectedImageBase64;
          targetPartner.costumeTitle = title;
          localStorage.setItem('goen_girl_partner_db', JSON.stringify(partners));
        }
      }

      // 店舗側で即座に参照可能な共有キーにも書き込み
      const deliveryKey = "goen_partner_costume_delivery_" + encodeURIComponent(targetShopName);
      localStorage.setItem(deliveryKey, JSON.stringify({
        shopName: targetShopName,
        character: character,
        title: title,
        imageUrl: currentSelectedImageBase64,
        deliveredAt: new Date().toISOString(),
        status: "DELIVERED"
      }));
    } catch (syncErr) {
      console.error('納品パイプライン自動同期エラー:', syncErr);
    }
  }

  // フォームリセット
  document.getElementById('form-submit-illustration').reset();
  clearSelectedFile();
  handleRoleTypeChange();
  handleCharacterSelectionChange();

  updateBadges();
  alert(`🎉 【${isChild ? '子: 店舗衣装' : '親: 基本キャラ'}】「${title}」を納品提出しました！
━━━━━━━━━━━━━━━━━━━━━━━━━━━━
【自動連携パイプライン】
1. 制作タスクを受注トレイで「納品完了」に更新
2. パイプラインを【STEP 05：デザイン最終受領】へ自動前進
3. 提携店舗（${targetShopName}）の管理画面へ完成イラストを即座に連携しました！`);

  // やりとりスレッドタブへ移動し、該当提出を選択
  switchTab('threads');
  selectThreadSubmission(newSubmission.id);
}

// ==========================================
// 7. 運営とのやりとり・修正指示スレッド
// ==========================================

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

function getStatusBadge(status) {
  if (status === 'approved') {
    return '<span class="status-badge status-approved">✅ 承認・納品完了</span>';
  } else if (status === 'revision_requested') {
    return '<span class="status-badge status-revision">⚠️ 修正依頼あり</span>';
  } else if (status === 'reviewing') {
    return '<span class="status-badge status-reviewing">👀 運営確認中</span>';
  } else {
    return '<span class="status-badge status-submitted">📤 提出済み（未読）</span>';
  }
}

function renderThreadsList() {
  const container = document.getElementById('submissions-list-container');
  if (!container) return;

  const current = getCurrentIllustrator();
  if (!current) {
    container.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">🎨</span>
        <p>クリエイター情報が未登録です。<br>右上のボタンまたは下記より新規作成してください。</p>
        <button class="btn btn-primary btn-sm" style="margin-top: 10px;" onclick="openNewIllustratorModal()">＋ 新規クリエイター登録</button>
      </div>
    `;
    clearChatPane();
    return;
  }

  const allSubs = getSubmissions();
  const mySubs = allSubs.filter(s => s.illustratorId === current.id);

  if (mySubs.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">📂</span>
        <p>提出済みのイラストはまだありません。<br>「イラスト納品・提出」タブから新規提出してください。</p>
      </div>
    `;
    clearChatPane();
    return;
  }

  let html = '';
  mySubs.forEach(sub => {
    const isSelected = sub.id === activeSubmissionId;
    const dateStr = new Date(sub.updatedAt || sub.createdAt).toLocaleDateString('ja-JP', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });
    const isParent = sub.roleType === 'parent';

    html += `
      <div class="submission-item ${isSelected ? 'active' : ''}" onclick="selectThreadSubmission('${sub.id}')">
        <img class="submission-thumb" src="${sub.imageUrl || ''}" alt="サムネイル">
        <div class="submission-details">
          <div style="margin-bottom: 4px;">
            ${isParent ? 
              '<span class="pill pill-primary" style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; font-size:10px; padding:2px 6px;">🏛️ 【親】自治体基本キャラ</span>' : 
              '<span class="pill pill-primary" style="background:#faf5ff; color:#7e22ce; border:1px solid #e9d5ff; font-size:10px; padding:2px 6px;">🏬 【子】店舗衣装キャラ</span>'}
          </div>
          <div class="submission-title">${escapeHtml(sub.title)}</div>
          <div class="submission-meta">
            <span>📍 ${escapeHtml(sub.region)}</span>
            <span>👧 ${escapeHtml(sub.characterName)}</span>
          </div>
          <div class="submission-meta" style="margin-top: 4px;">
            <span>🏬 ${escapeHtml(sub.targetShopName)}</span>
            <span style="font-size: 10px; color: var(--color-text-muted);">${dateStr}</span>
          </div>
          <div style="margin-top: 6px;">
            ${getStatusBadge(sub.status)}
            <span style="font-size: 11px; margin-left: 6px; font-weight: 700; color: var(--color-primary);">${escapeHtml(sub.version || 'v1.0')}</span>
          </div>
        </div>
      </div>
    `;
  });

  container.innerHTML = html;

  if (activeSubmissionId) {
    const sub = mySubs.find(s => s.id === activeSubmissionId);
    if (sub) {
      renderChatPane(sub);
    } else {
      clearChatPane();
    }
  } else if (mySubs.length > 0) {
    selectThreadSubmission(mySubs[0].id);
  }
}

function selectThreadSubmission(subId) {
  activeSubmissionId = subId;
  const allSubs = getSubmissions();
  const sub = allSubs.find(s => s.id === subId);

  // リストの選択スタイル更新
  document.querySelectorAll('.submission-item').forEach(item => {
    item.classList.remove('active');
  });

  if (sub) {
    renderChatPane(sub);
  } else {
    clearChatPane();
  }
}

function clearChatPane() {
  const pane = document.getElementById('thread-chat-pane');
  if (pane) {
    pane.innerHTML = `
      <div class="chat-placeholder">
        <span>👈</span>
        <p>提出イラストを選択すると、やりとりスレッドが表示されます。</p>
      </div>
    `;
  }
}

function renderChatPane(submission) {
  const pane = document.getElementById('thread-chat-pane');
  if (!pane) return;

  const threads = submission.threads || [];
  const isParent = submission.roleType === 'parent';

  let messagesHtml = '';
  threads.forEach(msg => {
    const isMe = msg.sender === 'illustrator';
    const timeStr = new Date(msg.timestamp).toLocaleTimeString('ja-JP', {
      hour: '2-digit', minute: '2-digit'
    });

    messagesHtml += `
      <div class="chat-message ${isMe ? 'me' : 'admin'}">
        <div class="message-sender">${isMe ? 'あなた (クリエイター)' : '🏛️ 運営事務局 / コラボ企画部'}</div>
        <div class="message-bubble">
          ${escapeHtml(msg.message).replace(/\n/g, '<br>')}
          ${msg.imageUrl ? `
            <img class="message-image" src="${msg.imageUrl}" alt="添付画像" onclick="openImagePreviewModal('${escapeHtml(submission.title)}', '${msg.imageUrl}')">
          ` : ''}
        </div>
        <div class="message-time">${timeStr}</div>
      </div>
    `;
  });

  pane.innerHTML = `
    <div class="chat-header">
      <div class="chat-header-info">
        <div style="margin-bottom: 4px;">
          ${isParent ? 
            '<span class="pill pill-primary" style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; font-size:11px;">🏛️ 【親】自治体オリジナル基本キャラクター</span>' : 
            '<span class="pill pill-primary" style="background:#faf5ff; color:#7e22ce; border:1px solid #e9d5ff; font-size:11px;">🏬 【子】企業・店舗 衣装バリエーション</span>'}
        </div>
        <div class="chat-header-title">${escapeHtml(submission.title)}</div>
        <div class="chat-header-meta">
          <span>地域: ${escapeHtml(submission.region)}</span> | 
          <span>ベースキャラ: ${escapeHtml(submission.characterName)}</span> | 
          <span>提携先: ${escapeHtml(submission.targetShopName)}</span> | 
          <span>用途: ${getCategoryLabel(submission.category)}</span>
        </div>
      </div>
      <div>
        ${getStatusBadge(submission.status)}
      </div>
    </div>

    <div class="chat-body" id="chat-messages-container">
      ${messagesHtml}
    </div>

    <div class="chat-footer">
      <form class="chat-input-form" onsubmit="handleSendThreadMessage(event, '${submission.id}')">
        <div style="display: flex; gap: 8px; align-items: flex-end;">
          <textarea id="thread-reply-input" class="chat-textarea" placeholder="運営事務局への返信・修正内容の連絡を入力..." required rows="2"></textarea>
          <div style="display: flex; flex-direction: column; gap: 4px;">
            <label class="btn btn-secondary btn-sm" style="cursor: pointer; text-align: center;" title="修正画像を添付">
              📎 修正画像
              <input type="file" id="thread-reply-file" accept="image/png,image/jpeg,image/webp" style="display: none;" onchange="previewReplyAttachment(event)">
            </label>
            <button type="submit" class="btn btn-primary" style="padding: 8px 18px;">送信</button>
          </div>
        </div>
        <div id="reply-file-preview-bar" style="display: none; margin-top: 8px; font-size: 11px; color: var(--color-primary); align-items: center; gap: 6px;">
          <span>📎 添付画像: <strong id="reply-file-name"></strong></span>
          <button type="button" class="btn btn-danger btn-sm" style="padding: 2px 6px; font-size: 10px;" onclick="clearReplyAttachment()">削除</button>
        </div>
      </form>
    </div>
  `;

  // チャット最下部へスクロール
  const chatBody = document.getElementById('chat-messages-container');
  if (chatBody) {
    chatBody.scrollTop = chatBody.scrollHeight;
  }
}

let replyImageBase64 = null;

function previewReplyAttachment(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    replyImageBase64 = e.target.result;
    document.getElementById('reply-file-name').textContent = file.name;
    document.getElementById('reply-file-preview-bar').style.display = 'flex';
  };
  reader.readAsDataURL(file);
}

function clearReplyAttachment() {
  replyImageBase64 = null;
  const input = document.getElementById('thread-reply-file');
  if (input) input.value = '';
  document.getElementById('reply-file-preview-bar').style.display = 'none';
}

function handleSendThreadMessage(event, submissionId) {
  event.preventDefault();
  const input = document.getElementById('thread-reply-input');
  const message = input.value.trim();
  if (!message) return;

  const current = getCurrentIllustrator();
  const submissions = getSubmissions();
  const sub = submissions.find(s => s.id === submissionId);

  if (!sub) return;

  const newMsg = {
    id: 'msg_' + Date.now(),
    sender: 'illustrator',
    senderName: current ? current.name : 'クリエイター',
    message: message,
    imageUrl: replyImageBase64 || null,
    timestamp: new Date().toISOString()
  };

  if (!sub.threads) sub.threads = [];
  sub.threads.push(newMsg);

  // もし画像添付があれば最新画像として更新し、版数をカウントアップ
  if (replyImageBase64) {
    sub.imageUrl = replyImageBase64;
    sub.version = (sub.version || 'v1.0') + ' (修正版)';
    sub.status = 'submitted'; // 再提出状態へ
  }

  sub.updatedAt = new Date().toISOString();

  saveSubmissions(submissions);

  input.value = '';
  clearReplyAttachment();

  renderChatPane(sub);
  renderThreadsList();
}

// ==========================================
// 8. 納品済みイラストギャラリー
// ==========================================

function renderGallery() {
  const container = document.getElementById('gallery-grid-container');
  if (!container) return;

  const current = getCurrentIllustrator();
  if (!current) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <span class="empty-icon">🖼️</span>
        <p>クリエイター情報が未登録です。<br>右上のボタンまたは下記より新規作成してください。</p>
        <button class="btn btn-primary btn-sm" style="margin-top: 10px;" onclick="openNewIllustratorModal()">＋ 新規クリエイター登録</button>
      </div>
    `;
    return;
  }

  const allSubs = getSubmissions();
  const mySubs = allSubs.filter(s => s.illustratorId === current.id);
  const filterCat = document.getElementById('gallery-filter-category')?.value || 'ALL';

  const filtered = mySubs.filter(s => {
    if (filterCat === 'ALL') return true;
    return s.category === filterCat;
  });

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <span class="empty-icon">🖼️</span>
        <p>該当する納品イラストはありません。<br>制作が進むとここに作品カードが追加されます。</p>
      </div>
    `;
    return;
  }

  let html = '';
  filtered.forEach(item => {
    const isParent = item.roleType === 'parent';
    html += `
      <div class="gallery-card" onclick="openImagePreviewModal('${escapeHtml(item.title)}', '${item.imageUrl}')">
        <div class="gallery-image-box">
          <img src="${item.imageUrl}" alt="${escapeHtml(item.title)}">
        </div>
        <div class="gallery-content">
          <div style="margin-bottom: 4px;">
            ${isParent ? 
              '<span class="pill pill-primary" style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; font-size:10px; padding:2px 6px;">🏛️ 【親】基本キャラ</span>' : 
              '<span class="pill pill-primary" style="background:#faf5ff; color:#7e22ce; border:1px solid #e9d5ff; font-size:10px; padding:2px 6px;">🏬 【子】店舗衣装</span>'}
          </div>
          <div class="gallery-title">${escapeHtml(item.title)}</div>
          <div class="gallery-tags">
            <span class="gallery-tag">📍 ${escapeHtml(item.region)}</span>
            <span class="gallery-tag">👧 ${escapeHtml(item.characterName)}</span>
          </div>
          <div style="font-size: 11px; color: var(--color-text-muted); margin-bottom: 6px;">
            🏬 ${escapeHtml(item.targetShopName)}
          </div>
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <span style="font-size: 11px; font-weight: 700; color: var(--color-primary);">${escapeHtml(item.version || 'v1.0')}</span>
            ${getStatusBadge(item.status)}
          </div>
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
}

// ==========================================
// 9. 画像拡大プレビューモーダル
// ==========================================

function openImagePreviewModal(title, imageUrl) {
  const modal = document.getElementById('modal-image-preview');
  const titleEl = document.getElementById('preview-modal-title');
  const imgEl = document.getElementById('preview-modal-img');

  if (!modal || !imageUrl) return;

  titleEl.textContent = title || '作品プレビュー';
  imgEl.src = imageUrl;
  modal.classList.add('show', 'open');
}

function closeImagePreviewModal() {
  const modal = document.getElementById('modal-image-preview');
  if (modal) modal.classList.remove('show', 'open');
}

// ユーティリティ
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
