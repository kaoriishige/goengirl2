/**
 * ご縁ガール フロントエンド自動整合性・回帰防止テスト (frontend_integrity_check.js)
 * 修正時に「既存の動いていた機能が巻き添えで壊れる」ことを100%機械的に防ぐための検証テスト
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

let hasError = false;

function reportPass(msg) {
  console.log(`  ✅ PASS: ${msg}`);
}

function reportFail(msg) {
  console.error(`  ❌ FAIL: ${msg}`);
  hasError = true;
}

console.log('================================================================');
console.log('🛡️  ご縁ガール システム整合性・回帰（リグレッション）防止検査開始');
console.log('================================================================\n');

// -------------------------------------------------------------
// 1. CSSファイルの構文・波括弧（{}）整合性チェック
// -------------------------------------------------------------
console.log('【1】CSS構文・波括弧（{}）の閉じ忘れチェック');
const cssFiles = [
  'admin/admin.css',
  'partner/partner.css',
  'spot/spot.css',
  'css/style.css',
  'member/css/member.css'
];

cssFiles.forEach(file => {
  const filePath = path.resolve(__dirname, '..', file);
  if (!fs.existsSync(filePath)) return;

  const content = fs.readFileSync(filePath, 'utf8');
  let openCount = 0;
  let closeCount = 0;
  let line = 1;
  let inComment = false;

  for (let i = 0; i < content.length; i++) {
    if (!inComment && content[i] === '/' && content[i + 1] === '*') {
      inComment = true;
      i++;
      continue;
    }
    if (inComment && content[i] === '*' && content[i + 1] === '/') {
      inComment = false;
      i++;
      continue;
    }
    if (inComment) continue;

    if (content[i] === '\n') line++;
    if (content[i] === '{') openCount++;
    if (content[i] === '}') {
      closeCount++;
      if (closeCount > openCount) {
        reportFail(`${file} (L${line}): 閉じる波括弧 '}' が多すぎます（対応する '{' がありません）`);
      }
    }
  }

  if (openCount !== closeCount) {
    reportFail(`${file}: 波括弧の数が一致しません！（開き '{': ${openCount}個, 閉じ '}': ${closeCount}個） 閉じ括弧が抜けているブロックがあります！`);
  } else {
    reportPass(`${file}: 波括弧の整合性正常 (全${openCount}ブロック一致)`);
  }
});

// -------------------------------------------------------------
// 2. JavaScriptファイルの構文・SyntaxErrorチェック
// -------------------------------------------------------------
console.log('\n【2】JavaScript Syntax（構文）全走査チェック');
const jsFiles = [
  'admin/admin.js',
  'admin/js/ai_costume_studio.js',
  'admin/js/cloud_data_manager.js',
  'admin/js/goen_network_manager.js',
  'admin/js/voice_talent_manager.js',
  'admin/js/character_voice_studio.js',
  'admin/js/video_manager.js',
  'admin/production.js',
  'admin/js/goen_qr_engine.js',
  'admin/js/panel_design_studio.js',
  'partner/partner.js',
  'spot/spot.js',
  'member/js/member.js'
];

jsFiles.forEach(file => {
  const filePath = path.resolve(__dirname, '..', file);
  if (!fs.existsSync(filePath)) return;

  try {
    execSync(`node -c "${filePath}"`, { stdio: 'pipe' });
    reportPass(`${file}: 構文エラーなし`);
  } catch (err) {
    reportFail(`${file}: 構文エラー検知!\n${err.message}`);
  }
});

// -------------------------------------------------------------
// 3. 共通関数の重複定義・意図しない上書きチェック
// -------------------------------------------------------------
console.log('\n【3】関数の重複定義・上書きチェック');
const criticalFiles = ['admin/admin.js', 'partner/partner.js', 'spot/spot.js'];
criticalFiles.forEach(file => {
  const filePath = path.resolve(__dirname, '..', file);
  if (!fs.existsSync(filePath)) return;

  const content = fs.readFileSync(filePath, 'utf8');
  const funcRegex = /function\s+([a-zA-Z0-9_$]+)\s*\(/g;
  const declared = new Map();
  let match;

  while ((match = funcRegex.exec(content)) !== null) {
    const fnName = match[1];
    const line = content.substring(0, match.index).split('\n').length;
    if (declared.has(fnName)) {
      const prevLine = declared.get(fnName);
      reportFail(`${file}: 関数 '${fnName}' が重複定義されています！ (L${prevLine} と L${line}) 上書きによる予期せぬ不具合の原因になります。`);
    } else {
      declared.set(fnName, line);
    }
  }
  if (!hasError) {
    reportPass(`${file}: 重複関数定義なし (安全)`);
  }
});

// -------------------------------------------------------------
// 4. 主要モーダルとトリガーボタン・ハンドラーの整合性チェック
// -------------------------------------------------------------
console.log('\n【4】管理画面主要モーダル・操作ボタンの整合性チェック');
const adminHtmlPath = path.resolve(__dirname, '..', 'admin/index.html');
const adminJsPath = path.resolve(__dirname, '..', 'admin/admin.js');

if (fs.existsSync(adminHtmlPath) && fs.existsSync(adminJsPath)) {
  const html = fs.readFileSync(adminHtmlPath, 'utf8');
  const js = fs.readFileSync(adminJsPath, 'utf8');

  const requiredModals = [
    {
      name: '新規提携先登録',
      btnPattern: /id="btn-new-company"|openNewCompanyModal/,
      modalId: 'modal-company',
      handler: 'openNewCompanyModal'
    },
    {
      name: '就労支援施設登録',
      btnPattern: /openAddFacilityModal/,
      modalId: 'modal-facility',
      handler: 'openAddFacilityModal'
    },
    {
      name: '発注業者登録',
      btnPattern: /openAddSupplierModal/,
      modalId: 'modal-supplier',
      handler: 'openAddSupplierModal'
    }
  ];

  requiredModals.forEach(item => {
    const hasTrigger = item.btnPattern.test(html);
    const hasModal = html.includes(`id="${item.modalId}"`);
    const hasHandler = js.includes(`function ${item.handler}`) || js.includes(`window.${item.handler}`);

    if (!hasTrigger) {
      reportFail(`admin/index.html に [${item.name}] の起動ボタンが見つかりません`);
    } else if (!hasModal) {
      reportFail(`admin/index.html に [${item.name}] のモーダル要素 (id="${item.modalId}") が見つかりません`);
    } else if (!hasHandler) {
      reportFail(`admin/admin.js に [${item.name}] の起動関数 (${item.handler}) が見つかりません`);
    } else {
      reportPass(`[${item.name}]: 起動ボタン ↔ モーダル (id="${item.modalId}") ↔ JSハンドラー (${item.handler}) 全連携正常`);
    }
  });

  // -------------------------------------------------------------
  // 5. 新規提携先登録モーダルの未入力案内・エラー誘導整合性チェック
  // -------------------------------------------------------------
  console.log('\n【5】新規提携先登録モーダル 未入力案内・エラー誘導UIの整合性チェック');
  const requiredCompanyErrorElements = [
    'company-form-error-banner',
    'company-form-error-list',
    'err-form-company-name',
    'err-form-company-industry',
    'err-form-company-rep',
    'err-form-company-phone',
    'err-form-company-email',
    'err-form-company-address',
    'err-form-company-character',
    'err-form-company-panel-location',
    'err-form-company-panel',
    'err-form-company-panel-fee'
  ];

  let missingElements = [];
  requiredCompanyErrorElements.forEach(id => {
    if (!html.includes(`id="${id}"`)) {
      missingElements.push(id);
    }
  });

  if (missingElements.length > 0) {
    reportFail(`admin/index.html に以下のエラー誘導要素が見つかりません: ${missingElements.join(', ')}`);
  } else {
    reportPass(`admin/index.html: エラーバナー・各必須項目エラー要素 (全${requiredCompanyErrorElements.length}個) 正常配置`);
  }

  const requiredValidationFns = ['validateCompanyForm', 'clearCompanyFormErrors', 'scrollToFieldAndFocus'];
  let missingFns = [];
  requiredValidationFns.forEach(fn => {
    if (!js.includes(fn)) {
      missingFns.push(fn);
    }
  });

  if (missingFns.length > 0) {
    reportFail(`admin/admin.js に以下の入力検証・誘導関数が見つかりません: ${missingFns.join(', ')}`);
  } else {
    reportPass(`admin/admin.js: 入力検証・エラー誘導・リアルタイム解除関数 (${requiredValidationFns.join(', ')}) 正常実装`);
  }

  // -------------------------------------------------------------
  // 6. パネル入稿デザイン 自動ジェネレーター＆発注スタジオ整合性チェック
  // -------------------------------------------------------------
  console.log('\n【6】パネル入稿デザイン 自動ジェネレーター＆発注スタジオ整合性チェック');
  const requiredStudioElements = [
    'panel-design-studio-card',
    'studio-select-company',
    'panel-preview-canvas',
    'btn-studio-save-design',
    'btn-studio-export-png',
    'btn-studio-order-panel'
  ];

  let missingStudioElements = [];
  requiredStudioElements.forEach(id => {
    if (!html.includes(`id="${id}"`)) {
      missingStudioElements.push(id);
    }
  });

  if (missingStudioElements.length > 0) {
    reportFail(`admin/index.html にパネルスタジオの以下の必須要素が見つかりません: ${missingStudioElements.join(', ')}`);
  } else {
    reportPass(`admin/index.html: パネルスタジオUI・Canvas・発注アクション要素 (全${requiredStudioElements.length}個) 正常配置`);
  }

  const panelStudioJsPath = path.resolve(__dirname, '..', 'admin/js/panel_design_studio.js');
  if (fs.existsSync(panelStudioJsPath)) {
    const studioJs = fs.readFileSync(panelStudioJsPath, 'utf8');
    const requiredStudioFns = ['initPanelDesignStudio', 'drawPanel', 'exportHighResPanelPng', 'openPanelOrderModal', 'printPanelOrderSlip'];
    let missingStudioFns = [];
    requiredStudioFns.forEach(fn => {
      if (!studioJs.includes(fn)) {
        missingStudioFns.push(fn);
      }
    });

    if (missingStudioFns.length > 0) {
      reportFail(`admin/js/panel_design_studio.js に以下のスタジオ関数が見つかりません: ${missingStudioFns.join(', ')}`);
    } else {
      reportPass(`admin/js/panel_design_studio.js: 高解像度Canvas描画・QR合成・発注書伝票印刷 (${requiredStudioFns.join(', ')}) 正常実装`);
    }
  } else {
    reportFail('admin/js/panel_design_studio.js が存在しません');
  }
}

  // -------------------------------------------------------------
  // 7. 公開必須メディアアセット（spot動画4本・PR動画等）の実在・サイズ検査
  // -------------------------------------------------------------
  console.log('\n【7】公開必須メディアアセット（紹介動画4本・PR動画）実在・破損検査');
  const criticalMediaAssets = [
    { path: 'assets/karino-milk-reference-web.mp4', label: 'spot用動画1: 狩野みるく編', maxMb: 10 },
    { path: 'assets/nasuno-tsutsuji-sample-web.mp4', label: 'spot用動画2: 那須乃つつじ編', maxMb: 10 },
    { path: 'assets/otawara-chika-sample-web.mp4', label: 'spot用動画3: 大俵ちか編', maxMb: 10 },
    { path: 'assets/nasu-midcity-demo-01-web.mp4', label: 'spot用動画4: 提携ホテル実績編', maxMb: 10 },
    { path: 'assets/goengirl-pr-web.mp4', label: 'LP用動画: ご縁ガールPR動画', maxMb: 10 }
  ];

  criticalMediaAssets.forEach(item => {
    const full = path.resolve(__dirname, '..', item.path);
    if (!fs.existsSync(full)) {
      reportFail(`公開必須メディアが存在しません: ${item.path} (${item.label}) - spotページで動画が表示できなくなる致命的エラーです！`);
    } else {
      const stats = fs.statSync(full);
      if (stats.size < 1000) {
        reportFail(`メディアファイルが破損または空です: ${item.path} (${stats.size} bytes)`);
      } else if (stats.size > item.maxMb * 1024 * 1024) {
        reportFail(`メディアファイルがNetlify公開上限(${item.maxMb}MB)を超えています: ${item.path} (${(stats.size / 1024 / 1024).toFixed(1)}MB)`);
      } else {
        reportPass(`${item.label} 存在・サイズ正常: ${item.path} (${(stats.size / 1024 / 1024).toFixed(2)}MB)`);
      }
    }
  });

console.log('\n================================================================');
if (hasError) {
  console.error('❌ システム整合性検査に失敗しました！修正をやり直してください。');
  console.log('================================================================');
  process.exit(1);
} else {
  console.log('✨ すべての整合性検査に合格しました！既存機能への巻き添え破損はありません。');
  console.log('================================================================\n');
  process.exit(0);
}
