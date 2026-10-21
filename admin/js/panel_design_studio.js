/**
 * ご縁ガール 運営管理コンソール - パネル入稿デザイン 自動ジェネレーター＆発注スタジオ
 * admin/js/panel_design_studio.js
 * 
 * ・イラストレーター納品キャラ画像・ご縁ガール公式ロゴ・店舗ロゴ・QRコードを黄金比自動合成
 * ・等身大パネル(180cm)、卓上POP(A4)、A型看板ポスターに対応
 * ・直感的な位置・サイズ微調整スライダー＆背景テーマ切り替え
 * ・印刷用高解像度PNG(300DPI相当)ワンクリック出力
 * ・提携パネル製作会社への発注書(A4伝票印刷/メール文面コピー/ステータス自動連動)
 * 
 * (c) 2026 GOEN GIRL PROJECT
 */

(function(global) {
  'use strict';

  // スタジオ内部ステート
  const studioState = {
    companyId: '',
    panelType: 'life-size', // 'life-size' (1:2) | 'tabletop' (1:1.414) | 'poster' (1:1.414)
    bgTheme: 'washi-gold',  // 'washi-gold' | 'sakura-pink' | 'clean-white' | 'transparent'
    charScale: 1.0,
    charOffsetY: 0,
    charOffsetX: 0,
    logoPosition: 'top-left', // 'top-left' | 'top-right' | 'top-center' | 'none'
    logoScale: 1.0,
    storeNameText: '',
    storeCatchphrase: 'ようこそ那須へ！ご縁結びスポット',
    customCharImage: null, // Image object or Base64
    customStoreLogo: null, // Image object or Base64
    qrUrl: '',
    qrPosition: 'bottom-right', // 'bottom-right' | 'bottom-left'
    qrSize: 1.0,
    showCutLine: true,
    cachedCharImg: null,
    cachedLogoImg: null,
    cachedStoreLogoImg: null,
    isRendering: false
  };

  // 画像キャッシュ
  const imgCache = {};

  function loadImage(src) {
    if (!src) return Promise.resolve(null);
    if (imgCache[src] && imgCache[src].complete && imgCache[src].naturalWidth > 0) {
      return Promise.resolve(imgCache[src]);
    }
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        imgCache[src] = img;
        resolve(img);
      };
      img.onerror = () => {
        console.warn("Panel Studio: Failed to load image:", src);
        resolve(null);
      };
      img.src = src;
    });
  }

  // ==========================================
  // 1. スタジオ初期化 ＆ UIバインド
  // ==========================================

  function initPanelDesignStudio() {
    const selectCompany = document.getElementById("studio-select-company");
    if (!selectCompany) return; // スタジオUIがまだDOMにない場合はスキップ

    // 企業リストの生成
    populateStudioCompanySelect();

    // デフォルト店舗の選択
    if (!studioState.companyId && window.store && window.store.data && window.store.data.companies && window.store.data.companies.length > 0) {
      studioState.companyId = window.store.data.companies[0].id;
    }
    if (studioState.companyId) {
      selectCompany.value = studioState.companyId;
      loadCompanyToStudio(studioState.companyId);
    }

    // イベントリスナーの登録
    bindStudioEvents();

    // 初回レンダリング
    renderStudio();
  }

  function populateStudioCompanySelect() {
    const selectCompany = document.getElementById("studio-select-company");
    if (!selectCompany) return;

    const companies = (window.store && window.store.data && window.store.data.companies) || [];
    const prevVal = selectCompany.value;

    selectCompany.innerHTML = companies.map(c => {
      return `<option value="${c.id}">${c.name} (${c.character || '未設定'})</option>`;
    }).join("");

    if (prevVal && companies.some(c => c.id === prevVal)) {
      selectCompany.value = prevVal;
    } else if (companies.length > 0) {
      selectCompany.value = companies[0].id;
    }
  }

  function loadCompanyToStudio(companyId) {
    const companies = (window.store && window.store.data && window.store.data.companies) || [];
    const company = companies.find(c => c.id === companyId);
    if (!company) return;

    studioState.companyId = companyId;
    studioState.storeNameText = company.name || '';
    
    // QRコードURLの自動生成 (スポット詳細ページ または スタンプラリーURL)
    const baseOrigin = window.location.origin || 'https://goengirl.com';
    studioState.qrUrl = `${baseOrigin}/spot/?id=${company.id}`;

    // キャッチコピーの初期化
    if (company.industry) {
      studioState.storeCatchphrase = `【${company.industry}】ご縁結びスポット＆公式キャラクター`;
    } else {
      studioState.storeCatchphrase = "ようこそ！ご縁結びスポット＆公式キャラクター";
    }

    // キャラクター画像の決定
    let charSrc = company.characterImg;
    if (!charSrc) {
      const charName = company.character || '';
      if (charName.includes("みるく")) charSrc = "../assets/karino-milk.png";
      else if (charName.includes("ちか")) charSrc = "../assets/otawara-chika.png";
      else charSrc = "../assets/nasuno-tsutsuji.png";
    }
    studioState.customCharImage = charSrc;

    // 店舗ロゴ（もし保存されていれば）
    studioState.customStoreLogo = company.storeLogo || null;

    // UIフィールドへの反映
    syncStateToUI();

    // レンダリング実行
    renderStudio();
  }

  function syncStateToUI() {
    const inputName = document.getElementById("studio-store-name");
    if (inputName) inputName.value = studioState.storeNameText;

    const inputCatch = document.getElementById("studio-store-catchphrase");
    if (inputCatch) inputCatch.value = studioState.storeCatchphrase;

    const inputQrUrl = document.getElementById("studio-qr-url");
    if (inputQrUrl) inputQrUrl.value = studioState.qrUrl;

    const scaleRange = document.getElementById("studio-char-scale");
    if (scaleRange) scaleRange.value = studioState.charScale;
    const scaleVal = document.getElementById("studio-char-scale-val");
    if (scaleVal) scaleVal.textContent = Math.round(studioState.charScale * 100) + '%';

    const offsetYRange = document.getElementById("studio-char-offset-y");
    if (offsetYRange) offsetYRange.value = studioState.charOffsetY;

    const offsetXRange = document.getElementById("studio-char-offset-x");
    if (offsetXRange) offsetXRange.value = studioState.charOffsetX;

    const typeRadio = document.querySelector(`input[name="studio-panel-type"][value="${studioState.panelType}"]`);
    if (typeRadio) typeRadio.checked = true;

    const bgSelect = document.getElementById("studio-bg-theme");
    if (bgSelect) bgSelect.value = studioState.bgTheme;

    const logoPosSelect = document.getElementById("studio-logo-pos");
    if (logoPosSelect) logoPosSelect.value = studioState.logoPosition;

    const qrPosSelect = document.getElementById("studio-qr-pos");
    if (qrPosSelect) qrPosSelect.value = studioState.qrPosition;

    const cutlineCheck = document.getElementById("studio-cutline-check");
    if (cutlineCheck) cutlineCheck.checked = studioState.showCutLine;
  }

  function bindStudioEvents() {
    // 店舗選択
    const selectCompany = document.getElementById("studio-select-company");
    if (selectCompany) {
      selectCompany.addEventListener("change", (e) => {
        loadCompanyToStudio(e.target.value);
      });
    }

    // パネル規格ラジオ
    document.querySelectorAll('input[name="studio-panel-type"]').forEach(radio => {
      radio.addEventListener("change", (e) => {
        studioState.panelType = e.target.value;
        renderStudio();
      });
    });

    // 背景テーマ
    const bgSelect = document.getElementById("studio-bg-theme");
    if (bgSelect) {
      bgSelect.addEventListener("change", (e) => {
        studioState.bgTheme = e.target.value;
        renderStudio();
      });
    }

    // キャラスケール
    const charScale = document.getElementById("studio-char-scale");
    if (charScale) {
      charScale.addEventListener("input", (e) => {
        studioState.charScale = parseFloat(e.target.value);
        const valEl = document.getElementById("studio-char-scale-val");
        if (valEl) valEl.textContent = Math.round(studioState.charScale * 100) + '%';
        renderStudio();
      });
    }

    // キャラ上下位置
    const charOffsetY = document.getElementById("studio-char-offset-y");
    if (charOffsetY) {
      charOffsetY.addEventListener("input", (e) => {
        studioState.charOffsetY = parseInt(e.target.value, 10);
        renderStudio();
      });
    }

    // キャラ左右位置
    const charOffsetX = document.getElementById("studio-char-offset-x");
    if (charOffsetX) {
      charOffsetX.addEventListener("input", (e) => {
        studioState.charOffsetX = parseInt(e.target.value, 10);
        renderStudio();
      });
    }

    // キャラ画像アップロード
    const charFile = document.getElementById("studio-char-file");
    if (charFile) {
      charFile.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) {
          const reader = new FileReader();
          reader.onload = (rev) => {
            studioState.customCharImage = rev.target.result;
            renderStudio();
          };
          reader.readAsDataURL(file);
        }
      });
    }

    // 店舗名
    const inputName = document.getElementById("studio-store-name");
    if (inputName) {
      inputName.addEventListener("input", (e) => {
        studioState.storeNameText = e.target.value;
        renderStudio();
      });
    }

    // キャッチコピー
    const inputCatch = document.getElementById("studio-store-catchphrase");
    if (inputCatch) {
      inputCatch.addEventListener("input", (e) => {
        studioState.storeCatchphrase = e.target.value;
        renderStudio();
      });
    }

    // 店舗ロゴアップロード
    const storeLogoFile = document.getElementById("studio-store-logo-file");
    if (storeLogoFile) {
      storeLogoFile.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) {
          const reader = new FileReader();
          reader.onload = (rev) => {
            studioState.customStoreLogo = rev.target.result;
            renderStudio();
          };
          reader.readAsDataURL(file);
        }
      });
    }

    // ロゴ位置
    const logoPos = document.getElementById("studio-logo-pos");
    if (logoPos) {
      logoPos.addEventListener("change", (e) => {
        studioState.logoPosition = e.target.value;
        renderStudio();
      });
    }

    // QRリンク先URL
    const inputQrUrl = document.getElementById("studio-qr-url");
    if (inputQrUrl) {
      inputQrUrl.addEventListener("input", (e) => {
        studioState.qrUrl = e.target.value;
        renderStudio();
      });
    }

    // QR位置
    const qrPos = document.getElementById("studio-qr-pos");
    if (qrPos) {
      qrPos.addEventListener("change", (e) => {
        studioState.qrPosition = e.target.value;
        renderStudio();
      });
    }

    // カットライン表示切替
    const cutlineCheck = document.getElementById("studio-cutline-check");
    if (cutlineCheck) {
      cutlineCheck.addEventListener("change", (e) => {
        studioState.showCutLine = e.target.checked;
        renderStudio();
      });
    }

    // --- ボタンアクション ---
    // 1. デザイン保存
    const btnSaveDesign = document.getElementById("btn-studio-save-design");
    if (btnSaveDesign) {
      btnSaveDesign.addEventListener("click", saveStudioDesignToStore);
    }

    // 2. 高解像度PNGダウンロード
    const btnExportPng = document.getElementById("btn-studio-export-png");
    if (btnExportPng) {
      btnExportPng.addEventListener("click", exportHighResPanelPng);
    }

    // 3. パネル発注モーダル起動
    const btnOpenOrderModal = document.getElementById("btn-studio-order-panel");
    if (btnOpenOrderModal) {
      btnOpenOrderModal.addEventListener("click", openPanelOrderModal);
    }
  }

  // ==========================================
  // 2. パネル描画コアエンジン (Canvas Renderer)
  // ==========================================

  let debounceTimer = null;
  function renderStudio() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      const canvas = document.getElementById("panel-preview-canvas");
      if (!canvas) return;
      drawPanel(canvas, false);
    }, 50);
  }

  async function drawPanel(canvas, isExport = false) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // パネルアスペクト比の決定
    // 等身大: 1:2 (実寸 900x1800mm)
    // 卓上POP / ポスター: 1:1.414 (A4/B2)
    let baseW = 450;
    let baseH = 900;
    if (studioState.panelType === 'tabletop' || studioState.panelType === 'poster') {
      baseW = 500;
      baseH = 707; // 1 : 1.414
    }

    const scale = isExport ? 4.0 : 1.0; // エクスポート時は4倍高精細 (1800x3600px 印刷仕様)
    const W = Math.round(baseW * scale);
    const H = Math.round(baseH * scale);

    canvas.width = W;
    canvas.height = H;

    // 1. 背景の描画
    drawBackground(ctx, W, H, studioState.bgTheme, isExport);

    // 2. 等身大スタンド用カットライン（プレビュー時のみ）
    if (!isExport && studioState.showCutLine && studioState.panelType === 'life-size') {
      drawCutLineGuide(ctx, W, H);
    }

    // 3. キャラクター画像の描画
    await drawCharacter(ctx, W, H, scale);

    // 4. ご縁ガール公式ロゴの描画
    if (studioState.logoPosition !== 'none') {
      await drawOfficialLogo(ctx, W, H, scale, studioState.logoPosition);
    }

    // 5. 下部ベース帯 ＆ 店舗名 ＆ キャッチコピー
    drawStoreBanner(ctx, W, H, scale);

    // 6. 店舗ロゴの描画
    if (studioState.customStoreLogo) {
      await drawStoreLogo(ctx, W, H, scale);
    }

    // 7. QRコード ＆ スキャン誘導フキダシ
    drawQRCodeSection(ctx, W, H, scale);

    // 8. パネル枠の仕上げ枠線（プレビュー時）
    if (!isExport) {
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 2;
      ctx.strokeRect(0, 0, W, H);
    }
  }

  // --- 背景描画 ---
  function drawBackground(ctx, W, H, theme, isExport) {
    if (theme === 'transparent') {
      if (!isExport) {
        // プレビュー時はチェッカーボード表示
        drawCheckerboard(ctx, W, H);
      } else {
        ctx.clearRect(0, 0, W, H);
      }
      return;
    }

    if (theme === 'washi-gold') {
      // 高級和モダン ゴールド雲海グラデーション
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, "#fefcf6");
      grad.addColorStop(0.5, "#fffdfa");
      grad.addColorStop(0.85, "#faebd7");
      grad.addColorStop(1, "#f3d9aa");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // 上部・下部の金粉・雲海パターン
      ctx.save();
      ctx.fillStyle = "rgba(217, 119, 6, 0.08)";
      for (let i = 0; i < 40; i++) {
        const x = ((i * 97) % W);
        const y = ((i * 131) % H);
        const r = (i % 7) * (W / 120);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 下部自立台座グラデーション
      const baseGrad = ctx.createLinearGradient(0, H - H * 0.18, 0, H);
      baseGrad.addColorStop(0, "rgba(217, 119, 6, 0)");
      baseGrad.addColorStop(1, "rgba(180, 83, 9, 0.18)");
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, H - H * 0.18, W, H * 0.18);

    } else if (theme === 'sakura-pink') {
      // 桜・つつじピンクグラデーション
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, "#fff5f7");
      grad.addColorStop(0.6, "#ffffff");
      grad.addColorStop(1, "#fce7f3");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // 桜の花びらアクセント
      ctx.save();
      ctx.fillStyle = "rgba(244, 114, 182, 0.15)";
      for (let i = 0; i < 35; i++) {
        const x = ((i * 73) % W);
        const y = ((i * 109) % H);
        ctx.beginPath();
        ctx.ellipse(x, y, W * 0.02, W * 0.012, (i * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

    } else {
      // クリーン白ベース
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, W, H);

      // 上品な淡いグレーストライプ台座
      const grad = ctx.createLinearGradient(0, H - H * 0.15, 0, H);
      grad.addColorStop(0, "rgba(241, 245, 249, 0)");
      grad.addColorStop(1, "rgba(226, 232, 240, 0.7)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, H - H * 0.15, W, H * 0.15);
    }
  }

  function drawCheckerboard(ctx, W, H) {
    const size = Math.round(W / 30);
    for (let y = 0; y < H; y += size) {
      for (let x = 0; x < W; x += size) {
        ctx.fillStyle = ((x / size + y / size) % 2 === 0) ? "#f1f5f9" : "#e2e8f0";
        ctx.fillRect(x, y, size, size);
      }
    }
  }

  // 等身大カットラインの点線表示
  function drawCutLineGuide(ctx, W, H) {
    ctx.save();
    ctx.strokeStyle = "rgba(220, 38, 38, 0.4)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    const m = W * 0.03; // 3% margin
    ctx.strokeRect(m, m, W - m * 2, H - m * 2);

    ctx.fillStyle = "rgba(220, 38, 38, 0.6)";
    ctx.font = `bold ${Math.round(W * 0.024)}px sans-serif`;
    ctx.fillText("✂️ 等身大自立スタンド カットマージン目安（印刷時は出力されません）", m + 6, m + 18);
    ctx.restore();
  }

  // --- キャラクター描画 ---
  async function drawCharacter(ctx, W, H, scale) {
    const src = studioState.customCharImage || "../assets/nasuno-tsutsuji.png";
    const img = await loadImage(src);
    if (!img) return;

    // キャラクターの配置計算（中央下部基準・全身が収まるサイズ）
    const targetH = H * 0.76 * studioState.charScale;
    const aspect = img.width / img.height;
    const targetW = targetH * aspect;

    const centerX = (W / 2) + (studioState.charOffsetX * scale);
    const bottomY = (H * 0.88) + (studioState.charOffsetY * scale);

    const drawX = centerX - (targetW / 2);
    const drawY = bottomY - targetH;

    // 足元のソフトな接地シャドウ
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(centerX, bottomY - 6 * scale, targetW * 0.35, 12 * scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0, 0, 0, 0.15)";
    ctx.filter = "blur(6px)";
    ctx.fill();
    ctx.restore();

    // キャラクター本体描画
    ctx.save();
    ctx.drawImage(img, drawX, drawY, targetW, targetH);
    ctx.restore();
  }

  // --- ご縁ガール公式ロゴ描画 ---
  async function drawOfficialLogo(ctx, W, H, scale, position) {
    const logoImg = await loadImage("../assets/goen-girl-logo.png");
    const logoW = Math.round(W * 0.28 * studioState.logoScale);
    const logoH = logoImg ? Math.round(logoW * (logoImg.height / logoImg.width)) : Math.round(logoW * 0.45);

    let x = W * 0.05;
    let y = H * 0.035;

    if (position === 'top-right') {
      x = W - logoW - (W * 0.05);
    } else if (position === 'top-center') {
      x = (W - logoW) / 2;
    }

    // ロゴ背面の視認性アップ用ソフトプレート
    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
    ctx.shadowColor = "rgba(0, 0, 0, 0.12)";
    ctx.shadowBlur = 10 * scale;
    roundRect(ctx, x - 8 * scale, y - 6 * scale, logoW + 16 * scale, logoH + 28 * scale, 8 * scale);
    ctx.fill();
    ctx.restore();

    // ロゴ画像
    if (logoImg) {
      ctx.drawImage(logoImg, x, y, logoW, logoH);
    } else {
      ctx.fillStyle = "#e11d48";
      ctx.font = `bold ${Math.round(18 * scale)}px sans-serif`;
      ctx.fillText("ご縁ガール", x + 10 * scale, y + 24 * scale);
    }

    // 公式認定サブバッジ
    ctx.save();
    ctx.fillStyle = "#be123c";
    ctx.font = `bold ${Math.round(9.5 * scale)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("地域活性化 公式パートナー", x + logoW / 2, y + logoH + 16 * scale);
    ctx.restore();
  }

  // --- 下部ベース帯 ＆ 店舗名 ＆ キャッチコピー ---
  function drawStoreBanner(ctx, W, H, scale) {
    const bannerH = H * 0.14;
    const bannerY = H - bannerH - (H * 0.02);
    const bannerW = W * 0.94;
    const bannerX = (W - bannerW) / 2;

    ctx.save();

    // 高級グラデーションプレート（漆黒ゴールド縁）
    const grad = ctx.createLinearGradient(bannerX, bannerY, bannerX, bannerY + bannerH);
    grad.addColorStop(0, "rgba(24, 24, 27, 0.94)");
    grad.addColorStop(1, "rgba(9, 9, 11, 0.98)");

    ctx.fillStyle = grad;
    ctx.shadowColor = "rgba(0, 0, 0, 0.25)";
    ctx.shadowBlur = 12 * scale;
    ctx.shadowOffsetY = 4 * scale;
    roundRect(ctx, bannerX, bannerY, bannerW, bannerH, 12 * scale);
    ctx.fill();

    // ゴールドの優雅なアクセントライン
    ctx.strokeStyle = "rgba(245, 158, 11, 0.75)";
    ctx.lineWidth = 2 * scale;
    ctx.stroke();

    ctx.restore();

    // キャッチコピー（小見出し）
    ctx.save();
    ctx.fillStyle = "#fbbf24"; // ゴールドイエロー
    ctx.font = `bold ${Math.round(12 * scale)}px sans-serif`;
    const textStartX = bannerX + (bannerW * 0.05);
    ctx.fillText(studioState.storeCatchphrase || "ようこそ！ご縁結びスポット", textStartX, bannerY + (bannerH * 0.32));

    // 店舗名（大見出し）
    ctx.fillStyle = "#ffffff";
    const storeFontSize = Math.round(22 * scale);
    ctx.font = `bold ${storeFontSize}px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif`;
    
    // 長い店名でも収まるように最大幅を制限
    const maxStoreNameW = bannerW * 0.58;
    ctx.fillText(studioState.storeNameText || "提携店舗名", textStartX, bannerY + (bannerH * 0.72), maxStoreNameW);

    // 下部サブインフォ
    ctx.fillStyle = "#94a3b8";
    ctx.font = `${Math.round(9.5 * scale)}px sans-serif`;
    ctx.fillText("等身大パネル設置・オリジナルご縁印スポット", textStartX, bannerY + (bannerH * 0.88));
    ctx.restore();
  }

  // --- 店舗ロゴ描画 ---
  async function drawStoreLogo(ctx, W, H, scale) {
    if (!studioState.customStoreLogo) return;
    const img = await loadImage(studioState.customStoreLogo);
    if (!img) return;

    const bannerH = H * 0.14;
    const bannerY = H - bannerH - (H * 0.02);
    const bannerW = W * 0.94;
    const bannerX = (W - bannerW) / 2;

    const logoH = bannerH * 0.65;
    const aspect = img.width / img.height;
    const logoW = Math.min(bannerW * 0.22, logoH * aspect);

    const x = bannerX + bannerW - (bannerW * 0.38) - logoW;
    const y = bannerY + (bannerH - logoH) / 2;

    ctx.save();
    // 白抜き背景丸角
    ctx.fillStyle = "#ffffff";
    roundRect(ctx, x - 4 * scale, y - 4 * scale, logoW + 8 * scale, logoH + 8 * scale, 6 * scale);
    ctx.fill();
    ctx.drawImage(img, x, y, logoW, logoH);
    ctx.restore();
  }

  // --- QRコード ＆ チェックイン誘導フキダシ ---
  function drawQRCodeSection(ctx, W, H, scale) {
    const url = studioState.qrUrl || "https://goengirl.com/";
    const qrBoxSize = Math.round(W * 0.24 * studioState.qrSize);
    const bannerH = H * 0.14;
    const bannerY = H - bannerH - (H * 0.02);
    const bannerW = W * 0.94;
    const bannerX = (W - bannerW) / 2;

    let x = bannerX + bannerW - qrBoxSize - (bannerW * 0.03);
    if (studioState.qrPosition === 'bottom-left') {
      x = bannerX + (bannerW * 0.03);
    }
    const y = bannerY + (bannerH - qrBoxSize) / 2;

    // QRカードプレート（ホワイト）
    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "rgba(0, 0, 0, 0.2)";
    ctx.shadowBlur = 8 * scale;
    roundRect(ctx, x, y, qrBoxSize, qrBoxSize, 8 * scale);
    ctx.fill();

    // 枠線
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1 * scale;
    ctx.stroke();
    ctx.restore();

    // QRコード本体の描画 (オンメモリCanvas利用)
    const offCanvas = document.createElement("canvas");
    if (global.GoenQRCode && typeof global.GoenQRCode.drawCanvas === 'function') {
      const qrInnerSize = Math.round(qrBoxSize * 0.88);
      global.GoenQRCode.drawCanvas(offCanvas, url, {
        size: qrInnerSize,
        margin: 1,
        darkColor: "#0f172a",
        lightColor: "#ffffff"
      });
      const offX = x + (qrBoxSize - qrInnerSize) / 2;
      const offY = y + (qrBoxSize - qrInnerSize) / 2;
      ctx.drawImage(offCanvas, offX, offY, qrInnerSize, qrInnerSize);
    }

    // 上部誘導フキダシバッジ「📱 カメラでかざしてチェックイン！」
    ctx.save();
    const badgeW = qrBoxSize * 1.35;
    const badgeH = 20 * scale;
    const badgeX = x + (qrBoxSize - badgeW) / 2;
    const badgeY = y - badgeH - (5 * scale);

    ctx.fillStyle = "#e11d48"; // 鮮やかローズレッド
    roundRect(ctx, badgeX, badgeY, badgeW, badgeH, 4 * scale);
    ctx.fill();

    // フキダシの小さな三角
    ctx.beginPath();
    ctx.moveTo(x + qrBoxSize / 2 - (4 * scale), badgeY + badgeH);
    ctx.lineTo(x + qrBoxSize / 2 + (4 * scale), badgeY + badgeH);
    ctx.lineTo(x + qrBoxSize / 2, badgeY + badgeH + (4 * scale));
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.font = `bold ${Math.round(8.5 * scale)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("📷 スマホでチェックイン！", x + qrBoxSize / 2, badgeY + badgeH * 0.72);
    ctx.restore();
  }

  // 角丸四角形ヘルパー
  function roundRect(ctx, x, y, w, h, r) {
    if (w < 2 * r) r = w / 2;
    if (h < 2 * r) r = h / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ==========================================
  // 3. アクション（保存・PNG出力・発注）
  // ==========================================

  // --- A. デザインを店舗・パネルデータに保存 ---
  function saveStudioDesignToStore() {
    const companyId = studioState.companyId;
    if (!companyId || !window.store || !window.store.data) return;

    const canvas = document.getElementById("panel-preview-canvas");
    if (!canvas) return;

    // サムネイル画像を作成
    const thumbDataUrl = canvas.toDataURL("image/jpeg", 0.85);

    // 店舗データの更新
    const company = window.store.data.companies.find(c => c.id === companyId);
    if (company) {
      company.panelDesignImg = thumbDataUrl;
      company.panelDesignUpdatedAt = new Date().toISOString();
      company.panelType = studioState.panelType === 'life-size' ? '等身大パネル (180cm)' : '卓上ミニPOP (A4)';
    }

    // パネル一覧データの更新
    const panel = window.store.data.panels.find(p => p.companyId === companyId);
    if (panel) {
      panel.image = thumbDataUrl;
      panel.costume = studioState.panelType === 'life-size' ? '等身大パネル' : '卓上ミニPOP';
    }

    // ローカルストレージ保存＆同期
    if (typeof window.saveCompaniesToStorage === 'function') {
      window.saveCompaniesToStorage();
    } else {
      localStorage.setItem("goen_girl_companies", JSON.stringify(window.store.data.companies));
    }
    if (typeof window.savePanelsToStorage === 'function') {
      window.savePanelsToStorage();
    } else {
      localStorage.setItem("goen_girl_panels", JSON.stringify(window.store.data.panels));
    }

    // テーブル再描画
    if (typeof window.renderPanels === 'function') window.renderPanels();

    alert(`🎉 店舗「${company ? company.name : companyId}」の入稿パネルデザインを保存しました！\nパネルスポット一覧にもサムネイルが即時反映されました。`);
  }

  // --- B. 印刷用高解像度PNG(300DPI相当)ダウンロード ---
  async function exportHighResPanelPng() {
    const btn = document.getElementById("btn-studio-export-png");
    const originalText = btn ? btn.innerHTML : "";
    if (btn) {
      btn.innerHTML = "⏳ 印刷用高解像度データ生成中...";
      btn.disabled = true;
    }

    try {
      // 非表示の高解像度キャンバスを作成 (1800x3600px)
      const exportCanvas = document.createElement("canvas");
      await drawPanel(exportCanvas, true);

      // ダウンロードリンクの発行
      const safeStoreName = (studioState.storeNameText || "panel").replace(/[\/\\?%*:|"<>]/g, "_");
      const dateStr = new Date().toISOString().split("T")[0];
      const filename = `goen_panel_print_${safeStoreName}_${studioState.panelType}_${dateStr}.png`;

      exportCanvas.toBlob((blob) => {
        if (!blob) {
          alert("画像の書き出しに失敗しました。");
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        alert(`✅ 印刷用高解像度パネルデータを出力しました！\nファイル名: ${filename}\n解像度: ${exportCanvas.width} × ${exportCanvas.height} px (印刷対応300DPI相当)`);
      }, "image/png");

    } catch (err) {
      console.error("Export error:", err);
      alert("印刷データの生成中にエラーが発生しました: " + err.message);
    } finally {
      if (btn) {
        btn.innerHTML = originalText;
        btn.disabled = false;
      }
    }
  }

  // --- C. パネル製作会社への発注モーダル ---
  function openPanelOrderModal() {
    const companyId = studioState.companyId;
    const company = (window.store && window.store.data && window.store.data.companies.find(c => c.id === companyId)) || {};
    
    // パネル製作会社リストの取得 (getSupplyChainDb)
    let suppliers = [];
    if (typeof window.getSupplyChainDb === 'function') {
      const db = window.getSupplyChainDb();
      suppliers = (db.suppliers || []).filter(s => s.category && s.category.includes("パネル"));
    }
    if (suppliers.length === 0) {
      suppliers = [
        { id: "sup-panel-01", name: "日光サイン＆ディスプレイ工芸", email: "order@nikko-sign.example.com", leadTime: "約5〜7営業日" },
        { id: "sup-panel-02", name: "株式会社 栃木プリントメディア工房", email: "print@tochigi-media.example.com", leadTime: "約4〜6営業日" }
      ];
    }

    const modal = document.getElementById("modal-panel-order");
    if (!modal) {
      createPanelOrderModal();
    }
    populatePanelOrderModal(company, suppliers);
  }

  function createPanelOrderModal() {
    const div = document.createElement("div");
    div.id = "modal-panel-order";
    div.className = "modal-backdrop";
    div.style.display = "none";
    div.innerHTML = `
      <div class="modal-card" style="max-width: 680px; max-height: 90vh; overflow-y: auto;">
        <div class="modal-header" style="background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%); color: #fff; padding: 16px 20px;">
          <h2 class="modal-title" style="color: #fff; display: flex; align-items: center; gap: 8px;">
            <span>🚚</span> パネル製作会社への入稿＆発注書発行
          </h2>
          <button class="modal-close" onclick="closePanelOrderModal()" style="color: #fff;">&times;</button>
        </div>
        <div class="modal-body" style="padding: 20px;">
          <!-- プレビューサムネイル ＆ 基本情報 -->
          <div style="display: flex; gap: 16px; margin-bottom: 20px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px;">
            <div style="width: 110px; flex-shrink: 0; text-align: center;">
              <img id="panel-order-preview-img" src="" alt="入稿デザイン" style="width: 100%; max-height: 180px; object-fit: contain; border: 1px solid #cbd5e1; border-radius: 4px; background: #fff;">
              <small style="display: block; font-size: 11px; color: #64748b; margin-top: 4px;">完成入稿デザイン</small>
            </div>
            <div style="flex: 1;">
              <h4 id="panel-order-store-title" style="margin: 0 0 6px; font-size: 16px; color: #0f172a;">-</h4>
              <p style="margin: 0 0 4px; font-size: 12.5px; color: #475569;"><strong>導入キャラクター:</strong> <span id="panel-order-char-name">-</span></p>
              <p style="margin: 0 0 4px; font-size: 12.5px; color: #475569;"><strong>納品先住所:</strong> <span id="panel-order-store-address">-</span></p>
              <p style="margin: 0 0 4px; font-size: 12.5px; color: #475569;"><strong>担当者・TEL:</strong> <span id="panel-order-store-contact">-</span></p>
              <div style="margin-top: 8px; display: inline-block; background: #e0f2fe; color: #0284c7; padding: 3px 10px; border-radius: 4px; font-size: 12px; font-weight: 700;" id="panel-order-spec-badge">
                等身大スチレンボード 7mm自立スタンド付
              </div>
            </div>
          </div>

          <!-- 発注先業者選択 -->
          <div class="form-group" style="margin-bottom: 14px;">
            <label style="font-weight: 700; color: #1e293b;">提携パネル製作会社 <span style="color:red;">*</span></label>
            <select id="panel-order-supplier-select" class="form-control" style="width: 100%; padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 6px; font-weight: 600;">
              <!-- options -->
            </select>
          </div>

          <!-- 仕様詳細 -->
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px;">
            <div class="form-group">
              <label style="font-size: 12px; font-weight: 700;">発注数量</label>
              <input type="number" id="panel-order-qty" value="1" min="1" class="form-control" style="width: 100%; padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 6px;">
            </div>
            <div class="form-group">
              <label style="font-size: 12px; font-weight: 700;">希望納品日</label>
              <input type="date" id="panel-order-deadline" class="form-control" style="width: 100%; padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 6px;">
            </div>
          </div>

          <!-- 特記事項 -->
          <div class="form-group" style="margin-bottom: 16px;">
            <label style="font-size: 12px; font-weight: 700;">製作・配送指示（業者への申し送り事項）</label>
            <textarea id="panel-order-notes" rows="2" class="form-control" style="width: 100%; padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 12.5px;">等身大カット・角丸仕上げ希望。背面自立紙スタンドを同梱して、上記納品先住所へヤマト便直送してください。</textarea>
          </div>

          <!-- 発注アクションボタン -->
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 10px;">
            <button type="button" class="btn btn-secondary" onclick="printPanelOrderSlip()" style="display: flex; align-items: center; justify-content: center; gap: 6px; font-weight: 700; padding: 10px;">
              <span>🖨️</span> A4発注伝票を印刷 (PDF)
            </button>
            <button type="button" class="btn btn-secondary" onclick="copyPanelOrderEmailText()" style="display: flex; align-items: center; justify-content: center; gap: 6px; font-weight: 700; padding: 10px;">
              <span>📋</span> 発注依頼メール文をコピー
            </button>
          </div>
        </div>
        <div class="modal-footer" style="padding: 14px 20px; background: #f8fafc; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center;">
          <button type="button" class="btn btn-secondary" onclick="closePanelOrderModal()">閉じる</button>
          <button type="button" class="btn btn-primary" onclick="confirmPanelOrder()" style="background: #0284c7; border-color: #0284c7; font-weight: 800; padding: 10px 24px;">
            🚚 発注を確定しステータスを更新
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(div);
  }

  function populatePanelOrderModal(company, suppliers) {
    const modal = document.getElementById("modal-panel-order");
    if (!modal) return;

    const previewCanvas = document.getElementById("panel-preview-canvas");
    const previewImg = document.getElementById("panel-order-preview-img");
    if (previewCanvas && previewImg) {
      previewImg.src = previewCanvas.toDataURL("image/jpeg", 0.8);
    }

    const titleEl = document.getElementById("panel-order-store-title");
    if (titleEl) titleEl.textContent = company.name || "提携店舗";

    const charEl = document.getElementById("panel-order-char-name");
    if (charEl) charEl.textContent = company.character || "那須乃つつじ";

    const addrEl = document.getElementById("panel-order-store-address");
    if (addrEl) addrEl.textContent = company.address || "栃木県那須郡那須町";

    const contactEl = document.getElementById("panel-order-store-contact");
    if (contactEl) contactEl.textContent = `${company.representative || 'ご担当者様'} / TEL: ${company.phone || '0287-00-0000'}`;

    const badgeEl = document.getElementById("panel-order-spec-badge");
    if (badgeEl) {
      badgeEl.textContent = studioState.panelType === 'life-size' 
        ? "等身大スチレンボード 7mm自立スタンド付 (180cm×90cm)" 
        : "卓上ミニPOP (A4サイズ・アクリル自立スタンド)";
    }

    const supSelect = document.getElementById("panel-order-supplier-select");
    if (supSelect) {
      supSelect.innerHTML = suppliers.map(s => {
        return `<option value="${s.id}">${s.name} (${s.email || 'メール発注'}) [標準納期: ${s.leadTime || '約5日'}]</option>`;
      }).join("");
    }

    // デフォルト納期を7日後にセット
    const deadlineInput = document.getElementById("panel-order-deadline");
    if (deadlineInput) {
      const d = new Date();
      d.setDate(d.getDate() + 7);
      deadlineInput.value = d.toISOString().split("T")[0];
    }

    modal.classList.add("open", "active");
    modal.style.display = "grid";
    modal.style.zIndex = "9999999";
  }

  function closePanelOrderModal() {
    const modal = document.getElementById("modal-panel-order");
    if (modal) {
      modal.classList.remove("open", "active");
      modal.style.display = "none";
    }
  }

  // A4発注伝票印刷
  function printPanelOrderSlip() {
    const company = (window.store && window.store.data && window.store.data.companies.find(c => c.id === studioState.companyId)) || {};
    const supSelect = document.getElementById("panel-order-supplier-select");
    const supplierName = supSelect ? supSelect.options[supSelect.selectedIndex].text : "パネル製作会社 御中";
    const qty = document.getElementById("panel-order-qty")?.value || 1;
    const deadline = document.getElementById("panel-order-deadline")?.value || "";
    const notes = document.getElementById("panel-order-notes")?.value || "";
    const previewCanvas = document.getElementById("panel-preview-canvas");
    const imgData = previewCanvas ? previewCanvas.toDataURL("image/png") : "";

    const printWin = window.open("", "_blank");
    printWin.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>パネル製作 発注伝票 - ${company.name || ''}</title>
        <style>
          body { font-family: "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif; padding: 40px; color: #1e293b; }
          h1 { font-size: 20px; border-bottom: 2px solid #0284c7; padding-bottom: 8px; margin-bottom: 20px; }
          .header-box { display: flex; justify-content: space-between; margin-bottom: 24px; }
          .info-table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
          .info-table th, .info-table td { border: 1px solid #cbd5e1; padding: 10px 14px; font-size: 13px; }
          .info-table th { background: #f8fafc; text-align: left; width: 25%; font-weight: bold; }
          .preview-area { text-align: center; margin: 20px 0; border: 1px dashed #cbd5e1; padding: 16px; border-radius: 8px; }
          .preview-area img { max-height: 400px; max-width: 100%; object-fit: contain; }
          .footer { margin-top: 40px; font-size: 11px; color: #64748b; text-align: right; }
          @media print {
            body { padding: 0; }
            button { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="header-box">
          <div>
            <h2 style="margin: 0; font-size: 18px;">発注先: ${supplierName}</h2>
            <p style="margin: 6px 0 0; font-size: 13px;">いつも大変お世話になっております。以下の通りパネル製作を発注いたします。</p>
          </div>
          <div style="text-align: right;">
            <p style="margin: 0; font-weight: bold;">ご縁ガール プロジェクト運営本部</p>
            <p style="margin: 4px 0 0; font-size: 12px;">発注日: ${new Date().toLocaleDateString('ja-JP')}</p>
          </div>
        </div>

        <h1>🪧 等身大・卓上パネル 製作および直送発注書</h1>

        <table class="info-table">
          <tr><th>発注件名</th><td>【ご縁ガール】${company.name || ''}様向け パネル製作</td></tr>
          <tr><th>仕様・形態</th><td>${studioState.panelType === 'life-size' ? '等身大スチレンボード 7mm自立スタンド付 (180cm×90cm)' : '卓上ミニPOP (A4サイズ・アクリルスタンド)'}</td></tr>
          <tr><th>発注数量</th><td><strong>${qty} 台</strong></td></tr>
          <tr><th>希望納品日</th><td><strong style="color: #0284c7;">${deadline} までに直送納品希望</strong></td></tr>
          <tr><th>納品先（店舗住所）</th><td>〒 ${company.address || ''}<br><strong>${company.name || ''}</strong></td></tr>
          <tr><th>現地受取ご担当者</th><td>${company.representative || 'ご担当者様'} 様 / TEL: ${company.phone || ''}</td></tr>
          <tr><th>特記事項・加工指示</th><td>${notes}</td></tr>
        </table>

        <div class="preview-area">
          <div style="font-size: 12px; font-weight: bold; color: #0284c7; margin-bottom: 8px;">【完成入稿デザイン プレビュー】</div>
          <img src="${imgData}" alt="パネル入稿デザイン">
        </div>

        <div class="footer">
          ※本発注に関する入稿高解像度データは別途ファイル転送にてお送りいたします。<br>
          ご縁ガールプロジェクト 運営管理コンソール 自動発行システム
        </div>
        <script>window.onload = function() { window.print(); };</script>
      </body>
      </html>
    `);
    printWin.document.close();
  }

  // メール文面コピー
  function copyPanelOrderEmailText() {
    const company = (window.store && window.store.data && window.store.data.companies.find(c => c.id === studioState.companyId)) || {};
    const supSelect = document.getElementById("panel-order-supplier-select");
    const supplierName = supSelect ? supSelect.options[supSelect.selectedIndex].text : "パネル製作会社";
    const qty = document.getElementById("panel-order-qty")?.value || 1;
    const deadline = document.getElementById("panel-order-deadline")?.value || "";
    const notes = document.getElementById("panel-order-notes")?.value || "";

    const text = `件名: 【ご縁ガール】新規パネル製作・店舗直送の発注依頼（${company.name || ''}様分）

${supplierName}
ご担当者様

いつも大変お世話になっております。
ご縁ガールプロジェクト運営本部でございます。

下記店舗様向けの新規パネル製作・直送をお願い申し上げます。

【発注内容】
■ 店舗・施設名: ${company.name || ''}
■ パネル仕様: ${studioState.panelType === 'life-size' ? '等身大スチレンボード 7mm自立紙スタンド付 (180cm×90cm)' : '卓上ミニPOP (A4・自立スタンド)'}
■ 数量: ${qty} 台
■ 希望納期: ${deadline} まで

【納品先（直送先）】
■ 住所: ${company.address || ''}
■ 宛名: ${company.name || ''}
■ 担当者様: ${company.representative || 'ご担当者'} 様
■ 電話番号: ${company.phone || ''}

【製作・加工指示】
${notes}

※入稿用高解像度PNGデータは本メールに添付（またはギガファイル便等）にて送付いたします。
ご確認の上、納品予定日のご返信をお願い申し上げます。

------------------------------------
ご縁ガールプロジェクト 運営管理本部
`;

    navigator.clipboard.writeText(text).then(() => {
      alert("📋 パネル発注依頼のメール文面をクリップボードにコピーしました！\nメールソフトに貼り付けてそのまま送信できます。");
    }).catch(() => {
      alert("クリップボードへのコピーに失敗しました。");
    });
  }

  // 発注確定＆ステータス更新
  function confirmPanelOrder() {
    const companyId = studioState.companyId;
    const company = (window.store && window.store.data && window.store.data.companies.find(c => c.id === companyId)) || {};
    
    // パネル一覧データのステータス更新
    const panel = window.store.data.panels.find(p => p.companyId === companyId);
    if (panel) {
      panel.status = "稼働中";
    }

    // 15ステップ・サプライチェーン進捗の連動
    let supplyDb = {};
    if (typeof window.getSupplyChainDb === 'function') {
      supplyDb = window.getSupplyChainDb();
      if (!supplyDb.panelOrders) supplyDb.panelOrders = [];
      
      const newOrder = {
        id: "PO-" + Date.now(),
        companyId: companyId,
        companyName: company.name || '',
        supplierId: document.getElementById("panel-order-supplier-select")?.value || '',
        panelType: studioState.panelType,
        quantity: parseInt(document.getElementById("panel-order-qty")?.value || 1, 10),
        orderDate: new Date().toISOString().split("T")[0],
        deadline: document.getElementById("panel-order-deadline")?.value || '',
        status: "印刷工場にて製造中"
      };
      supplyDb.panelOrders.push(newOrder);
      if (typeof window.saveSupplyChainDb === 'function') {
        window.saveSupplyChainDb(supplyDb);
      }
    }

    // パネルタブの再描画
    if (typeof window.renderPanels === 'function') window.renderPanels();

    closePanelOrderModal();
    alert(`🚚 発注処理が完了しました！\n店舗「${company.name || ''}」のパネル進捗ステータスを【印刷工場にて製造中】に更新しました。`);
  }

  // 外部公開API
  global.initPanelDesignStudio = initPanelDesignStudio;
  global.openPanelDesignStudio = function(companyId) {
    // パネルタブへ移動
    const panelsTabBtn = document.querySelector('[data-tab="panels"]');
    if (panelsTabBtn) panelsTabBtn.click();

    setTimeout(() => {
      const selectCompany = document.getElementById("studio-select-company");
      if (selectCompany && companyId) {
        selectCompany.value = companyId;
        loadCompanyToStudio(companyId);
      }
      const studioCard = document.getElementById("panel-design-studio-card");
      if (studioCard) {
        studioCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 150);
  };

  global.closePanelOrderModal = closePanelOrderModal;
  global.printPanelOrderSlip = printPanelOrderSlip;
  global.copyPanelOrderEmailText = copyPanelOrderEmailText;
  global.confirmPanelOrder = confirmPanelOrder;

})(typeof window !== 'undefined' ? window : this);
