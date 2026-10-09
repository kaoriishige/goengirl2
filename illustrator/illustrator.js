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
  PARTNER_DB: 'goen_girl_partner_db',
  COMPANIES_SHARED: 'goen_girl_companies_shared'
};

// 状態管理
let currentIllustratorId = null;
let currentSelectedImageBase64 = null;
let currentSelectedImageName = '';
let activeSubmissionId = null;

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

function saveIllustrators(list) {
  try {
    localStorage.setItem(STORAGE_KEYS.ILLUSTRATORS, JSON.stringify(list));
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

function saveSubmissions(list) {
  try {
    localStorage.setItem(STORAGE_KEYS.SUBMISSIONS, JSON.stringify(list));
  } catch (e) {
    console.error('イラスト納品DB保存エラー:', e);
  }
}

function getCurrentIllustrator() {
  const list = getIllustrators();
  if (!currentIllustratorId && list.length > 0) {
    currentIllustratorId = localStorage.getItem(STORAGE_KEYS.ACTIVE_ID) || list[0].id;
  }
  return list.find(item => item.id === currentIllustratorId) || null;
}

// ==========================================
// 2. 初期化
// ==========================================

document.addEventListener('DOMContentLoaded', () => {
  setupNavigation();
  setupDropZone();
  loadCharactersFromMunicipalityMaster();
  loadPartnerStores();
  refreshIllustratorSelector();
  handleRoleTypeChange();
  handleCharacterSelectionChange();
  
  const current = getCurrentIllustrator();
  if (current) {
    loadProfileToForm(current);
    updateSidebarCreatorInfo(current);
    renderThreadsList();
    renderGallery();
  } else {
    // 登録がない場合は未登録状態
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

  if (tabId === 'submit') {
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

  list.forEach(item => {
    const opt = document.createElement('option');
    opt.value = item.id;
    opt.textContent = `${item.name} (${item.assignedRegions || 'エリア未指定'})`;
    if (item.id === currentIllustratorId) {
      opt.selected = true;
    }
    select.appendChild(opt);
  });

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

  if (creator) {
    nameEl.textContent = creator.name || '名称未設定';
    areaEl.textContent = `担当: ${creator.assignedRegions || '全国・共通'}`;
    avatarEl.textContent = (creator.name || '🎨').charAt(0);
  } else {
    nameEl.textContent = '未登録クリエイター';
    areaEl.textContent = '担当エリア: 未設定';
    avatarEl.textContent = '🎨';
  }

  updateBadges();
}

function updateBadges() {
  const current = getCurrentIllustrator();
  const badgeEl = document.getElementById('badge-threads-count');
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

// 新規クリエイター登録モーダル
function openNewIllustratorModal() {
  const modal = document.getElementById('modal-new-illustrator');
  if (modal) modal.classList.add('show');
}

function closeNewIllustratorModal() {
  const modal = document.getElementById('modal-new-illustrator');
  if (modal) modal.classList.remove('show');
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

  closeNewIllustratorModal();
  document.getElementById('form-new-illustrator').reset();

  refreshIllustratorSelector();
  updateSidebarCreatorInfo(newCreator);
  loadProfileToForm(newCreator);
  alert(`クリエイター「${name}」を作成しました！プロフィールおよび振込先口座情報を登録してください。`);
  switchTab('profile');
}

// ==========================================
// 4. プロフィール＆振込先口座の読み書き
// ==========================================

function loadProfileToForm(creator) {
  if (!creator) return;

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
      registeredAt: new Date().toISOString()
    };
    list.push(current);
    currentIllustratorId = current.id;
    localStorage.setItem(STORAGE_KEYS.ACTIVE_ID, currentIllustratorId);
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

  // フォームリセット
  document.getElementById('form-submit-illustration').reset();
  clearSelectedFile();
  handleRoleTypeChange();
  handleCharacterSelectionChange();

  updateBadges();
  alert(`🎉 【${isChild ? '子: 店舗衣装' : '親: 基本キャラ'}】「${title}」を提出しました！\n運営事務局とのやりとりスレッド画面に移動します。`);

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
        <p>クリエイター情報が未登録です。<br>右上の「＋ 新規クリエイター登録」から作成してください。</p>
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
        <p>クリエイター情報が未登録です。</p>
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
  modal.classList.add('show');
}

function closeImagePreviewModal() {
  const modal = document.getElementById('modal-image-preview');
  if (modal) modal.classList.remove('show');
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
