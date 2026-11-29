// テストデータ全削除（初期状態は空配列）
const FALLBACK_C001_PROJECTS = [];

/**
 * ご縁ガール 企業・店舗パートナー用：月次4本進行統合マネージャー（5〜10分で完了するゼロ負担設計）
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

function renderPartnerMonthlyVideoSection() {
  // 月4本枠メーターの描画
  if (typeof renderMonthlyQuotaMeter === "function") {
    renderMonthlyQuotaMeter();
  }
  const container = document.getElementById("partner-monthly-video-container");
  if (!container) return;

  const currentShop = (typeof partnerStore !== "undefined" && partnerStore.getCurrentShop) ? partnerStore.getCurrentShop() : null;
  const storeId = currentShop?.info?.id || "C001";
  const storeName = currentShop?.info?.name || "那須ミッドシティホテル";
  const storeInfo = currentShop?.info || {};

  // ★ 企業登録データ（adminで登録された担当キャラクター・店舗登録画像）と完全動的連動 ★
  let charName = String(storeInfo.character || "").trim();
  let charAvatar = String(storeInfo.characterImg || "").trim();
  let costumeName = storeInfo.costume || "店舗制服コラボ衣装";
  const isMidcity = String(storeId).toUpperCase() === "C001";

  // 他店舗に那須ミッドシティホテルのキャラ画像が誤混入しないよう保護し、店舗登録画像APIを最優先参照
  if (!isMidcity && (!charAvatar || charAvatar.includes("karino-milk.png"))) {
    charAvatar = `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(storeId)}`;
  }

  if (!charName) {
    if (isMidcity) {
      charName = "狩野みるく";
    } else if (storeInfo.address && storeInfo.address.includes("那須町")) {
      charName = "那須乃つつじ";
    } else if (storeInfo.address && storeInfo.address.includes("大田原")) {
      charName = "大俵ちか";
    } else {
      charName = "担当ご縁ガール";
    }
  }

  // アバター画像のフォールバック解決（C001のみ公式立ち絵、他店舗は店舗登録画像APIを優先）
  if (!charAvatar) {
    if (isMidcity) charAvatar = "../assets/karino-milk.png";
    else charAvatar = `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(storeId)}`;
  }

  // 衣装名に含まれる末尾の " 設置中" などをクリーンアップ
  costumeName = costumeName.replace(/\s*設置中$/, "");
  if (!costumeName) costumeName = "店舗制服コラボ衣装";

  // 地域名の自動判定
  let regionName = "那須塩原市";
  if (storeInfo.address) {
    if (storeInfo.address.includes("那須町")) regionName = "那須町";
    else if (storeInfo.address.includes("大田原")) regionName = "大田原市";
    else if (storeInfo.address.includes("那須塩原")) regionName = "那須塩原市";
  } else if (charName.includes("つつじ")) {
    regionName = "那須町";
  } else if (charName.includes("ちか")) {
    regionName = "大田原市";
  }

  // 2. 店舗ごとの動画制作開始月（例：のんのん屋は2026年12月度スタート）を厳格判定
  const targetMonthInfo = (typeof window.getPartnerTargetVideoMonth === "function")
    ? window.getPartnerTargetVideoMonth(storeId, storeInfo)
    : (() => {
        const now = new Date();
        const y = now.getFullYear();
        const m = now.getMonth() + 1;
        return { year: y, month: m, ym: `${y}-${String(m).padStart(2, "0")}`, label: `${y}年${m}月度`, isUpcomingStart: false };
      })();
  const currentYear = targetMonthInfo.year;
  const currentMonthNum = targetMonthInfo.month;
  const currentMonthStr = targetMonthInfo.ym;
  const targetMonthLabel = targetMonthInfo.label;
  const monthPrefixLabel = targetMonthInfo.isUpcomingStart ? `${targetMonthLabel}（${currentMonthNum}月開始）` : `今月（${targetMonthLabel}）`;

  // 3. プロジェクトデータの取得（大文字小文字不問・完全自動フォールバック）
  let rawProjects = [];
  if (window.videoStore) {
    rawProjects = window.videoStore.getProjects(storeId);
    if (!rawProjects || rawProjects.length === 0) {
      rawProjects = (window.videoStore.data?.projects || []).filter(p => 
        !p.store_id || String(p.store_id).toUpperCase() === String(storeId).toUpperCase() || String(p.store_id).toUpperCase() === "C001"
      );
    }
  }
  if (!rawProjects || rawProjects.length === 0) {
    if (typeof generateInitialMonthlyProjects === 'function') {
      rawProjects = generateInitialMonthlyProjects();
    } else if (window.generateInitialMonthlyProjects) {
      rawProjects = window.generateInitialMonthlyProjects();
    }
  }
  const sectionTitleEl = document.getElementById("monthly-delivery-section-title");
  if (sectionTitleEl) {
    sectionTitleEl.innerHTML = `<span class="icon">🎬</span> ${monthPrefixLabel}のお届け動画・SNS投稿`;
  }

  let projects = (rawProjects || []).filter(p => p && (!p.month || p.month === currentMonthStr));

  // 当月分の納品動画（deliveries）は下の #video-delivery-container に1回だけ表示するため、ここでは二重表示しない
  const monthlySummary = (typeof window.getPartnerMonthlyDeliverySummary === "function")
    ? window.getPartnerMonthlyDeliverySummary(storeId, currentShop, rawProjects || [], currentMonthStr)
    : null;
  const hasCurrentMonthDeliveries = Boolean(
    monthlySummary && monthlySummary.source === "deliveries" && monthlySummary.items.length > 0
  );
  const allDeliveriesCount = (typeof window.getMergedDeliveriesForShop === "function")
    ? window.getMergedDeliveriesForShop(storeId, currentShop).length
    : ((currentShop?.deliveries || []).length);

  const requests = (window.videoStore && typeof window.videoStore.getRequests === 'function') 
    ? window.videoStore.getRequests(storeId) 
    : [];

  container.innerHTML = `
    <!-- 専属キャラクター＆専用衣装バナー -->
    <div style="background: linear-gradient(135deg, #1e293b, #0f172a); border-radius: 12px; padding: 20px 24px; color: #fff; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;">
      <div style="display: flex; align-items: center; gap: 16px;">
        <img src="${charAvatar}" 
             onerror="this.onerror=null;this.src='../assets/goen-girl-logo-white-outline.png';"
             alt="${escapeHtml(charName)}" style="width: 60px; height: 60px; border-radius: 999px; object-fit: cover; border: 3px solid #38bdf8; background: #fff;">
        <div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="font-size: 11px; background: #0284c7; color: #fff; padding: 3px 8px; border-radius: 4px; font-weight: 700;">貴店専属キャラクター</span>
            <span style="font-size: 11px; color: #38bdf8; font-weight: 700;">✔ 衣装：${escapeHtml(costumeName)}</span>
          </div>
          <h3 style="margin: 4px 0 2px; font-size: 17px; font-weight: 800; color: #fff;">
            ${charName}（${regionName}） × ${escapeHtml(costumeName)}
          </h3>
          <p style="margin: 0; font-size: 12px; color: #94a3b8;">
            ※ 貴店専用のオリジナル衣装を着た「${charName}」が、毎月4本のPR動画を制作してお届けします。
          </p>
        </div>
      </div>

      <!-- 今月4本の構成案内 -->
      <div style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 12px 16px; font-size: 12px;">
        <div style="font-size: 11px; color: #94a3b8; margin-bottom: 4px;">${monthPrefixLabel}の動画4本構成:</div>
        <div style="font-weight: 700; color: #facc15; font-size: 13px;">
          🏢 自店の魅力PR動画 2本 ＋ 🤝 近隣おすすめ紹介 2本
        </div>
      </div>
    </div>

<!-- 今月の動画4本 カードグリッド -->
    <div style="margin-bottom: ${hasCurrentMonthDeliveries ? '0' : '20px'};">
      ${hasCurrentMonthDeliveries ? '' : projects.length === 0 ? `
        <!-- 未納品・制作準備中の本番用ステータス案内 -->
        <div style="background: #ffffff; border: 2px dashed #cbd5e1; border-radius: 12px; padding: 32px 20px; text-align: center; margin-bottom: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.03);">
          <div style="font-size: 40px; margin-bottom: 10px;">🎬</div>
          <h3 style="font-size: 17px; font-weight: 800; color: #1e293b; margin: 0 0 8px;">
            ${targetMonthLabel} のPR動画は現在、制作準備中です
          </h3>
          <p style="font-size: 13px; color: #64748b; max-width: 600px; margin: 0 auto; line-height: 1.65;">
            運営事務局から今月分の動画が納品されると、ここに動画とSNS投稿文が表示されます。
          </p>
        </div>
      ` : `
        <!-- 一括承認ヘッダー -->
        <div style="background: linear-gradient(135deg, #f0fdf4, #e6fffa); border: 1.5px solid #86efac; border-radius: 12px; padding: 18px 20px; margin-bottom: 22px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px;">
          <div>
            <h3 style="font-size: 18px; font-weight: 800; color: #065f46; margin: 0 0 6px; display: flex; align-items: center; gap: 8px;">
              <span>🎬</span> ${targetMonthLabel} 配信動画（全${projects.length}本）
            </h3>
            <p style="font-size: 13px; color: #047857; margin: 0; line-height: 1.5;">
              動画をご確認いただき、緑色の<strong>「ワンタップ承認」</strong>ボタンを押してください。承認後、動画ダウンロードやSNS投稿文のコピーが即座に可能です。
            </p>
          </div>
          <div>
            <button type="button" class="btn" style="padding: 12px 20px; font-size: 14px; font-weight: 800; background: linear-gradient(135deg, #059669, #10b981); color: #fff; border: none; border-radius: 8px; cursor: pointer; box-shadow: 0 4px 14px rgba(16, 185, 129, 0.4); display: inline-flex; align-items: center; gap: 6px;" onclick="approveAllVideosFromPartner()">
              <span>✅</span> 納品動画を一括ワンタップ承認
            </button>
          </div>
        </div>

        <!-- 4本動画カードグリッド -->
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 20px;">
        ${projects.map((p, idx) => {
          const isDelivered = p.status === "納品済み";
          const isApproved = p.status === "承認済み";
          const isDone = isDelivered || isApproved;
          
          let cardBorder = isDone ? "#10b981" : "#0284c7";
          let badgeBg = isDone ? "#dcfce7" : "#e0f2fe";
          let badgeColor = isDone ? "#166534" : "#0369a1";
          let statusLabel = isDone ? "✅ 承認受取済" : "⏳ 未承認（確認待ち）";

          return `
            <div style="border: 2px solid ${cardBorder}; border-radius: 12px; background: #fff; overflow: hidden; box-shadow: 0 4px 14px rgba(0,0,0,0.06); display: flex; flex-direction: column;">
              <!-- カードヘッダー -->
              <div style="padding: 12px 16px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center;">
                <div style="display: flex; align-items: center; gap: 8px;">
                  <span style="font-size: 15px; font-weight: 800; color: #0284c7;">#第${p.slot_no}本目</span>
                  ${p.type === "self" 
                    ? `<span style="background: #fee2e2; color: #991b1b; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 700;">🏢 自店体験動画</span>`
                    : `<span style="background: #fef3c7; color: #92400e; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 700;">🤝 地域・近隣紹介</span>`
                  }
                </div>
                <span style="font-size: 11.5px; font-weight: 800; background: ${badgeBg}; color: ${badgeColor}; padding: 3px 8px; border-radius: 6px;">
                  ${statusLabel}
                </span>
              </div>

              <!-- カードボディ -->
              <div style="padding: 16px; flex: 1;">
                <div style="font-size: 11px; background: #f1f5f9; display: inline-block; padding: 2px 8px; border-radius: 4px; font-weight: 700; color: #475569; margin-bottom: 8px;">
                  企画分類: ${escapeHtml(p.theme_category || "おすすめPR")}
                </div>
                <h4 style="margin: 0 0 10px; font-size: 14px; font-weight: 700; line-height: 1.5; color: #1e293b;">
                  ${escapeHtml(p.title)}
                </h4>

                <!-- 動画プレイヤー -->
                <!-- 動画プレイヤー（動画未生成時はプレースホルダー表示） -->
                ${p.video_url ? `
                  <div style="margin: 0 0 14px; border: 1.5px solid ${isDone ? '#86efac' : '#f59e0b'}; border-radius: 8px; padding: 8px; background: #f8fafc;">
                    <div style="position:relative; overflow:hidden; border-radius:6px; background:#0f172a;">
                      <video controls preload="metadata" playsinline 
                        ${!isDone ? 'controlslist="nodownload noremoteplayback" disablepictureinpicture oncontextmenu="return false;"' : ''}
                        style="width:100%;max-height:360px;border-radius:6px;background:#0f172a;display:block;">
                        <source src="${escapeHtml(p.video_url)}" type="video/mp4">お使いのブラウザは動画再生に対応していません。
                      </video>

                      <!-- サンプル透かし・ウォーターマーク（承認前のみ表示） -->
                      ${!isDone ? `
                        <div style="position:absolute; inset:0; pointer-events:none; display:flex; flex-direction:column; justify-content:center; align-items:center; z-index:5; overflow:hidden;">
                          <div style="font-size: clamp(36px, 8vw, 64px); font-weight: 900; letter-spacing: 12px; color: rgba(255, 255, 255, 0.4); text-shadow: 0 0 12px rgba(0,0,0,0.8), 2px 2px 6px rgba(0,0,0,0.9); transform: rotate(-22deg); user-select: none; border: 4px dashed rgba(255,255,255,0.4); padding: 6px 32px; border-radius: 12px; line-height: 1.1;">
                            SAMPLE
                          </div>
                          <div style="font-size: 12px; font-weight: 800; color: #fff; background: rgba(220, 38, 38, 0.88); padding: 4px 14px; border-radius: 20px; margin-top: 12px; text-shadow: 0 1px 2px rgba(0,0,0,0.8); box-shadow: 0 2px 10px rgba(0,0,0,0.5); user-select: none; letter-spacing: 0.5px;">
                            ⚠️ 確認用サンプル（承認前・ダウンロード禁止）
                          </div>
                        </div>
                        <div style="position:absolute; top:8px; left:8px; pointer-events:none; z-index:6; background:rgba(220, 38, 38, 0.92); color:#fff; font-size:11px; font-weight:800; padding:3px 10px; border-radius:4px; box-shadow:0 2px 6px rgba(0,0,0,0.4); display:flex; align-items:center; gap:5px;">
                          <span>🔒</span><span>SAMPLE（承認待ち）</span>
                        </div>
                      ` : `
                        <div style="position:absolute; top:8px; left:8px; pointer-events:none; z-index:6; background:rgba(16, 185, 129, 0.92); color:#fff; font-size:11px; font-weight:800; padding:3px 10px; border-radius:4px; box-shadow:0 2px 6px rgba(0,0,0,0.3); display:flex; align-items:center; gap:5px;">
                          <span>✔</span><span>正式納品版（透かし解除済）</span>
                        </div>
                      `}
                    </div>
                  </div>
                ` : `
                  <div style="margin: 0 0 14px; background: #f8fafc; border: 1.5px dashed #cbd5e1; border-radius: 8px; padding: 24px 16px; text-align: center; color: #64748b;">
                    <div style="font-size: 26px; margin-bottom: 6px;">🎬</div>
                    <div style="font-size: 13px; font-weight: 700; color: #334155; margin-bottom: 4px;">動画ファイル未生成（企画・構成段階）</div>
                    <div style="font-size: 11px; color: #64748b; line-height: 1.5;">ダミー動画の紐付けは削除されました。<br>AI動画生成エンジンまたは実制作動画が納品されるとプレビューが表示されます。</div>
                  </div>
                `}

                <!-- ワンタップ承認・受取ボタンエリア -->
                ${p.video_url ? (() => {
                  const isSpotTarget = Boolean(p.target_spot);
                  const isFullyApproved = isDone || (isSpotTarget ? (p.partner_approved && p.spot_approved) : p.partner_approved);
                  const partnerApproved = Boolean(p.partner_approved);
                  const spotApproved = Boolean(p.spot_approved);

                  if (isFullyApproved) {
                    return `
                      <div style="background: #ecfdf5; border: 1.5px solid #059669; border-radius: 8px; padding: 12px; margin-bottom: 14px;">
                        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                          <span style="color: #065f46; font-size: 13px; font-weight: 800; display: flex; align-items: center; gap: 4px;">
                            <span>✔</span> ${isSpotTarget ? '両社相互承認完了（正式納品・透かし解除済）' : '承認受取済み（納品完了・透かし解除済）'}
                          </span>
                          <span style="font-size: 11px; background: #059669; color: #fff; padding: 2px 6px; border-radius: 4px; font-weight: 700;">受取完了・DL可能</span>
                        </div>
                        <div style="display: flex; gap: 8px;">
                          <a href="${p.video_url}" download class="btn btn-primary" style="flex: 1; padding: 10px; font-size: 12.5px; font-weight: 700; text-align: center; text-decoration: none; border-radius: 6px; background: #0284c7; color: #fff; display: flex; align-items: center; justify-content: center; gap: 4px;">
                            <span>⬇ 正式納品動画DL</span>
                          </a>
                          <button type="button" class="btn btn-secondary" style="flex: 1; padding: 10px; font-size: 12.5px; font-weight: 700; border-radius: 6px; background: #fff; color: #0284c7; border: 1.5px solid #0284c7; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 4px;" onclick="copyPartnerCaption('${p.project_id}')">
                            <span>📋 SNS投稿文コピー</span>
                          </button>
                        </div>
                      </div>
                    `;
                  } else {
                    return `
                      <div style="background: #f0fdf4; border: 2px solid #10b981; border-radius: 10px; padding: 14px; margin-bottom: 14px; text-align: center; box-shadow: 0 2px 8px rgba(16, 185, 129, 0.15);">
                        ${isSpotTarget ? `
                          <!-- ダブル承認ステータスインジケーター -->
                          <div style="background: #fff; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; margin-bottom: 10px; font-size: 11.5px; text-align: left;">
                            <div style="font-weight: 800; color: #1e293b; margin-bottom: 4px;">🤝 ダブル承認ステータス（両社合意で正式納品）：</div>
                            <div style="display: flex; gap: 12px; flex-wrap: wrap;">
                              <span style="color: ${partnerApproved ? '#10b981' : '#f59e0b'}; font-weight: 700;">
                                ① 貴店（依頼元）: ${partnerApproved ? '✔ 承認済' : '👉 未承認（要確認）'}
                              </span>
                              <span style="color: ${spotApproved ? '#10b981' : '#f59e0b'}; font-weight: 700;">
                                ② 紹介先（${escapeHtml(p.target_spot)}）: ${spotApproved ? '✔ 承認済' : '⏳ 確認・承認待ち'}
                              </span>
                            </div>
                          </div>
                        ` : ''}

                        <div style="display:flex; align-items:center; justify-content:center; gap:6px; font-size: 11.5px; font-weight: 700; color: #dc2626; background: #fee2e2; border-radius: 6px; padding: 6px 10px; margin-bottom: 10px; border: 1px solid #fecaca;">
                          <span>🔒</span> 承認前のサンプルのため動画ダウンロードは制限されています
                        </div>

                        ${!partnerApproved ? `
                          <button type="button" class="btn" style="width: 100%; padding: 13px; font-size: 15px; font-weight: 800; background: linear-gradient(135deg, #059669, #10b981); color: #fff; border: none; border-radius: 6px; cursor: pointer; box-shadow: 0 4px 12px rgba(16, 185, 129, 0.35); display: flex; align-items: center; justify-content: center; gap: 8px;" onclick="approveVideoFromPartner('${p.project_id}')">
                            <span style="font-size: 18px;">✅</span> この動画を承認する（${isSpotTarget ? '依頼元として承認' : '納品受取・DL解除'}）
                          </button>
                        ` : `
                          <div style="padding: 10px; background: #e0f2fe; color: #0369a1; border-radius: 6px; font-size: 13px; font-weight: 700; margin-bottom: 6px;">
                            ✔ 貴店の承認は完了しています。<br>紹介先店舗（${escapeHtml(p.target_spot)}様）の承認完了後に正式動画が納品されます。
                          </div>
                        `}

                        <div style="margin-top: 8px;">
                          <button type="button" style="background: none; border: none; color: #64748b; font-size: 11.5px; text-decoration: underline; cursor: pointer;" onclick="openRevisionRequestModal('${p.project_id}')">
                            ※ 修正・変更指示がある場合はこちら（秒数指定）
                          </button>
                        </div>
                      </div>
                    `;
                  }
                })() : `
                  <div style="display: flex; justify-content: flex-end; margin-bottom: 12px;">
                    <button type="button" class="btn btn-secondary" style="padding: 8px 14px; font-size: 12px; font-weight: 700; border-radius: 6px; background: #fff; color: #0284c7; border: 1.5px solid #0284c7; cursor: pointer;" onclick="copyPartnerCaption('${p.project_id}')">
                      <span>📋 企画・投稿文案をコピー</span>
                    </button>
                  </div>
                `}
                
                <!-- 冒頭3秒フック＆台本要約 -->
                <div style="background: #fffbeb; border: 1px dashed #fcd34d; border-radius: 6px; padding: 8px 12px; margin-bottom: 10px; font-size: 11px; color: #92400e; line-height: 1.5;">
                  <strong>⚡ 冒頭3秒の惹きつけ（視聴維持フック）:</strong><br>
                  ${escapeHtml(p.hook_3sec || "")}
                </div>

                ${p.target_spot ? `
                  <div style="font-size: 11.5px; color: #0369a1; background: #e0f2fe; border: 1px solid #bae6fd; padding: 7px 10px; border-radius: 6px; margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 4px;">
                    <div>📍 紹介先店舗: <strong>${escapeHtml(p.target_spot)}</strong></div>
                    <span style="font-size: 10.5px; background: #0284c7; color: #fff; padding: 2px 6px; border-radius: 4px; font-weight: 700;">🤝 ハッシュタグに紹介店舗名を自動挿入済</span>
                  </div>
                ` : ""}

                <!-- ★★★ 納品される「SNS AI ＆ 人に選ばれるキャプション・ハッシュタグ」プレビュー ★★★ -->
                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; font-size: 12px;">
                  <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                    <span style="font-weight: 800; color: #0f172a; font-size: 12px; display: flex; align-items: center; gap: 5px;">
                      <span>🤖</span><span>SNS AI ＆ 👥 人に選ばれるキャプション</span>
                    </span>
                    <div style="display: flex; gap: 6px;">
                      <button type="button" class="btn btn-secondary btn-sm" style="font-size: 11px; padding: 2px 8px; border-radius: 4px;" onclick="downloadVideoThumbnail('${p.project_id}')" title="表紙用サムネイル画像をダウンロード">
                        🖼️ 表紙サムネイル
                      </button>
                      <button type="button" class="btn btn-primary btn-sm" style="font-size: 11px; padding: 2px 8px; border-radius: 4px; background: #0052cc; color: #fff; border: none;" onclick="copyPartnerCaption('${p.project_id}')" title="店舗URL・ご縁ガールURL・絵師クレジット入り投稿文一式をコピー">
                        📋 投稿文・URL一括コピー
                      </button>
                    </div>
                  </div>
                  <div style="background: #fff; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; max-height: 110px; overflow-y: auto; font-size: 11.5px; color: #334155; line-height: 1.6; white-space: pre-wrap; margin-bottom: 8px;">${escapeHtml(p.caption || "✨ 店舗の魅力を最大限に引き出す最適化キャプションが納品されます。")}</div>

                  <!-- ハッシュタグ -->
                  <div style="margin-top: 6px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                      <span style="font-size: 11px; font-weight: 700; color: #475569; display: flex; align-items: center; gap: 4px;">
                        <span>🏷️</span><span>最適化ハッシュタグ</span>
                        ${p.target_spot ? `<span style="font-size: 10px; color: #0284c7; background: #e0f2fe; padding: 1px 6px; border-radius: 4px; font-weight: 700;">#${escapeHtml(p.target_spot.replace(/\s+/g, ''))} 収録</span>` : ''}
                      </span>
                    </div>
                    <div style="background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px 8px; font-size: 11px; color: #0284c7; font-weight: 600; line-height: 1.5; word-break: break-all;">
                      ${(() => {
                        let tags = p.hashtags || "";
                        if (p.target_spot) {
                          const targetTag = '#' + p.target_spot.replace(/[\s・\(\)]+/g, '');
                          if (!tags.includes(targetTag)) {
                            tags = targetTag + ' ' + tags;
                          }
                        }
                        return escapeHtml(tags || "#ご縁ガール #地域活性化");
                      })()}
                    </div>
                  </div>
                </div>

              <!-- カードアクションフッター -->
              <div style="padding: 10px 16px; background: #fafafa; border-top: 1px solid #e2e8f0; display: flex; flex-direction: column; gap: 6px;">
                ${isDone ? `
                  ${!p.sns_posted ? `
                    <button class="btn btn-primary btn-sm" style="width: 100%; font-weight: 700; font-size: 12px;" onclick="openSnsReportModal('${p.project_id}')">
                      📱 SNS投稿完了を報告する (URL登録)
                    </button>
                  ` : `
                    <div style="font-size: 11px; color: #166534; font-weight: 700; text-align: center;">
                      ✔ SNS投稿完了報告済
                    </div>
                  `}
                ` : `
                  <div style="display: flex; gap: 6px;">
                    <button class="btn btn-secondary btn-sm" style="flex: 1; font-size: 11px;" onclick="openRevisionRequestModal('${p.project_id}')">
                      ⏱️ 修正を依頼する
                    </button>
                    <button class="btn btn-secondary btn-sm" style="flex: 1; font-size: 11px;" onclick="openPartnerPlanModal('${p.project_id}')">
                      企画・台本詳細
                    </button>
                  </div>
                `}
              </div>
            </div>
          `;
        }).join("")}
      </div>
      `}
    </div>
  `;
}

// パイプライン連携ヘルパー（STEP 10 ➔ STEP 11 ➔ 全工程完走）
function updateVideoWorkflowPipeline(storeId, storeName, targetStep, extraData = {}) {
  try {
    const pipeRaw = localStorage.getItem('goen_girl_workflow_pipeline_v1');
    if (!pipeRaw) return;
    const pipelines = JSON.parse(pipeRaw);
    const targetPipe = pipelines.find(p => p.id === storeId || p.shopName === storeName);
    if (targetPipe) {
      if (targetStep && targetPipe.currentStep < targetStep) {
        targetPipe.currentStep = targetStep;
      }
      Object.assign(targetPipe, extraData);
      localStorage.setItem('goen_girl_workflow_pipeline_v1', JSON.stringify(pipelines));
    }
  } catch (err) {
    console.error('パイプライン更新エラー:', err);
  }
}

// 今月の動画を一括承認する関数
function approveAllVideosFromPartner() {
  const currentShop = (typeof partnerStore !== "undefined" && partnerStore.getCurrentShop) ? partnerStore.getCurrentShop() : null;
  const storeId = currentShop?.info?.id || "C001";
  const projects = window.videoStore ? window.videoStore.getProjects(storeId) : [];

  if (!projects || projects.length === 0) {
    alert("現在承認可能な動画がありません。");
    return;
  }

  const _curShop = (typeof partnerStore !== "undefined" && partnerStore.getCurrentShop) ? partnerStore.getCurrentShop() : null;
  const _tm = (typeof window.getPartnerTargetVideoMonth === "function")
    ? window.getPartnerTargetVideoMonth(_curShop?.info?.id, _curShop?.info)
    : { label: `${new Date().getFullYear()}年${new Date().getMonth() + 1}月度` };
  if (!confirm(`${_tm.label}の配信動画全4本を一括承認しますか？\n承認後、SAMPLE透かしが解除され、すべての動画のダウンロードとSNS投稿用キャプションが即座にご利用いただけます。`)) {
    return;
  }

  if (window.videoStore) {
    projects.forEach(p => {
      window.videoStore.updateProject(p.project_id, {
        status: "納品済み",
        delivery_date: new Date().toISOString().split('T')[0]
      });
    });
    window.videoStore.addAuditLog("店舗一括動画承認", `店舗ユーザーにより全4本の動画が一括承認・納品確定されました`);
  }

  // 【STEP 10 完了 ➔ STEP 11 自動前進】
  updateVideoWorkflowPipeline(storeId, (currentShop?.info?.name || "那須ミッドシティホテル"), 11, {
    videoApprovedAt: new Date().toISOString(),
    statusText: "動画納品完了（SNS配信可）"
  });

  alert("✅ 今月の動画全4本を一括承認しました！\nSAMPLE透かしが解除され、正式納品動画のダウンロードおよびSNS投稿文のコピーがご利用いただけます。");
  renderPartnerMonthlyVideoSection();
}

// 店舗側での動画承認（相互承認・ダブル承認対応）
function approveVideoFromPartner(projectId) {
  if (!confirm("この動画の内容・キャプション・ハッシュタグを承認しますか？\n（紹介先店舗との相互承認が完了次第、SAMPLE透かしが解除され、本納品動画のダウンロードが可能になります）")) return;

  let isBothApproved = false;
  let targetSpotName = '';

  if (window.videoStore) {
    const p = window.videoStore.getProjectById(projectId) || {};
    targetSpotName = p.target_spot || '';
    const isSpotTarget = Boolean(targetSpotName);

    p.partner_approved = true;
    p.partner_approved_at = new Date().toISOString();

    if (isSpotTarget) {
      if (p.spot_approved) {
        // 両社承認完了！正式納品へ
        isBothApproved = true;
        p.status = "納品済み";
        p.is_demo_delivery = false;
        p.delivery_type = "FINAL";
        p.delivery_date = new Date().toISOString().split('T')[0];
      } else {
        p.status = "紹介先店舗の承認待ち";
      }
    } else {
      // 自社動画は自社承認のみで納品完了
      isBothApproved = true;
      p.status = "納品済み";
      p.is_demo_delivery = false;
      p.delivery_type = "FINAL";
      p.delivery_date = new Date().toISOString().split('T')[0];
    }

    window.videoStore.updateProject(projectId, {
      partner_approved: p.partner_approved,
      partner_approved_at: p.partner_approved_at,
      status: p.status,
      is_demo_delivery: p.is_demo_delivery,
      delivery_type: p.delivery_type,
      delivery_date: p.delivery_date
    });
    window.videoStore.addAuditLog("店舗動画承認", `[${projectId}] 提携店舗（依頼元）が承認。状態: ${p.status}`);
  }

  // 【STEP 10 完了 ➔ STEP 11 自動前進】
  const currentShopSingle = (typeof partnerStore !== "undefined" && partnerStore.getCurrentShop) ? partnerStore.getCurrentShop() : null;
  const storeIdSingle = currentShopSingle?.info?.id || "C001";
  const storeNameSingle = currentShopSingle?.info?.name || "那須ミッドシティホテル";

  if (isBothApproved) {
    updateVideoWorkflowPipeline(storeIdSingle, storeNameSingle, 11, {
      videoApprovedAt: new Date().toISOString(),
      statusText: "動画納品完了（SNS配信可）"
    });
    alert(`🎉 両社（貴店 ＆ 紹介先【${targetSpotName || '提携先'}】様）の承認が揃いました！\n\nSAMPLE透かしが解除され、正式納品動画のダウンロードおよびSNS投稿文のコピーがご利用いただけます。`);
  } else {
    alert(`✔ 貴店（依頼元）の動画承認を受け付けました！\n\n現在、紹介先店舗【${targetSpotName}】様の公開承認を確認中です。\n双方が承認完了次第、SAMPLE透かしが解除され、正式納品動画のダウンロードが可能になります。`);
  }

  renderPartnerMonthlyVideoSection();
  if (typeof renderDeliveries === "function") renderDeliveries();
}

// 秒数指定の修正依頼モーダル
function openRevisionRequestModal(projectId) {
  const p = window.videoStore ? window.videoStore.getProjectById(projectId) : null;
  if (!p) return;

  const time = prompt(`【秒数指定の修正依頼】\n修正したい箇所（秒数）と内容を入力してください。\n\n例：00:08 営業時間を10時から9時へ修正してください`, "00:08 ");
  if (!time) return;

  if (window.videoStore) {
    window.videoStore.updateProject(projectId, {
      status: "修正中"
    });
    window.videoStore.addAuditLog("店舗修正依頼", `[${projectId}] 修正依頼受付: ${time}`);
  }

  alert("✅ 運営事務局へ修正依頼を送信しました！\nAIエンジンにて3分以内に再生成・修正版がプレビューされます。");
  renderPartnerMonthlyVideoSection();
}

// SNS投稿完了報告
function openSnsReportModal(projectId) {
  const url = prompt("InstagramやTikTok、YouTubeショートに投稿したURLを入力してください：\n（例: https://www.instagram.com/reel/xxxxxx/）");
  if (!url) return;

  if (window.videoStore) {
    window.videoStore.updateProject(projectId, {
      sns_posted: true,
      sns_post_url: url,
      status: "投稿済み"
    });
    window.videoStore.addAuditLog("SNS投稿報告", `店舗が投稿完了URLを登録: ${url}`);
  }

  // 【STEP 11 納品＆SNS配信完了 ➔ 全工程完走（運用稼働中）】
  const currentShopSns = (typeof partnerStore !== "undefined" && partnerStore.getCurrentShop) ? partnerStore.getCurrentShop() : null;
  const storeIdSns = currentShopSns?.info?.id || "C001";
  const storeNameSns = currentShopSns?.info?.name || "那須ミッドシティホテル";
  updateVideoWorkflowPipeline(storeIdSns, storeNameSns, 11, {
    snsPostedAt: new Date().toISOString(),
    snsUrl: url,
    completedCycle: true,
    allCompletedAt: new Date().toISOString(),
    statusText: "全11工程完了・定期運用中"
  });

  alert("✅ SNS投稿のご報告ありがとうございます！\n動画の再生数やご縁ガール会員の現地チェックイン成果の計測を開始しました。");
  renderPartnerMonthlyVideoSection();
}

// 🌟 公式リンク・イラストレーターマスター定義
const GOEN_GIRL_CREDITS = {
  officialUrl: "https://goengirl.com/lp/",
  officialX: "https://x.com/goengirl_ipc",
  officialInsta: "https://instagram.com/goengirl.ipc",
  officialTikTok: "https://tiktok.com/@goengirl",
  illustrators: {
    "karino-milk": { name: "公式絵師", credit: "キャラクターデザイン: 狩野みるく公認絵師", url: "https://goengirl.com/illustrator/" },
    "CHAR_MILK": { name: "公式絵師", credit: "キャラクターデザイン: 狩野みるく公認絵師", url: "https://goengirl.com/illustrator/" },
    "nasuno-tsutsuji": { name: "つつじ絵師", credit: "キャラクターデザイン: 那須乃つつじ公認絵師", url: "https://goengirl.com/illustrator/" },
    "CHAR_TSUTSUJI": { name: "つつじ絵師", credit: "キャラクターデザイン: 那須乃つつじ公認絵師", url: "https://goengirl.com/illustrator/" },
    "otawara-chika": { name: "ちか絵師", credit: "キャラクターデザイン: 大俵ちか公認絵師", url: "https://goengirl.com/illustrator/" },
    "CHAR_CHIKA": { name: "ちか絵師", credit: "キャラクターデザイン: 大俵ちか公認絵師", url: "https://goengirl.com/illustrator/" }
  }
};

// キャプション＆ハッシュタグ＆公式URL一式コピー（店舗URL、ご縁ガールURL、絵師URL、ハッシュタグ全セット）
function copyPartnerCaption(projectId) {
  const p = window.videoStore ? window.videoStore.getProjectById(projectId) : null;
  if (!p) return;

  const currentShop = (typeof partnerStore !== 'undefined' && partnerStore.getCurrentShop) ? partnerStore.getCurrentShop() : null;
  const storeName = p.target_spot || p.store_name || currentShop?.info?.name || "店舗";
  const charId = p.character_id || "CHAR_MILK";
  const charName = p.character_name || "狩野みるく";
  const illust = GOEN_GIRL_CREDITS.illustrators[charId] || GOEN_GIRL_CREDITS.illustrators["CHAR_MILK"];

  // 1. 店舗公式URLの抽出
  let storeUrls = "";
  if (p.target_spot) {
    try {
      const allSpots = (typeof partnerSpotsState !== 'undefined' && partnerSpotsState.allSpots) ? partnerSpotsState.allSpots : [];
      const rawSpots = JSON.parse(localStorage.getItem('goen_spot_registrations_v1') || '[]');
      const spot = allSpots.find(s => s && s.name === p.target_spot) || rawSpots.find(s => s && s.name === p.target_spot);
      if (spot) {
        if (spot.official_url) storeUrls += `【公式HP】${spot.official_url}\n`;
        if (spot.google_maps_url) storeUrls += `【Googleマップ】${spot.google_maps_url}\n`;
        if (spot.instagram_url) storeUrls += `【Instagram】${spot.instagram_url}\n`;
      }
    } catch (_) {}
  } else if (currentShop?.info) {
    if (currentShop.info.hp_url) storeUrls += `【公式HP】${currentShop.info.hp_url}\n`;
    if (currentShop.info.googleMapUrl) storeUrls += `【Googleマップ】${currentShop.info.googleMapUrl}\n`;
    if (currentShop.info.sns) storeUrls += `【公式SNS】${currentShop.info.sns}\n`;
  }

  // 2. ハッシュタグの整理
  let tags = p.hashtags || "";
  let introShopTag = "";
  if (p.target_spot) {
    introShopTag = '#' + p.target_spot.replace(/[\s・\(\)]+/g, '');
    if (!tags.includes(introShopTag)) {
      tags = introShopTag + ' ' + tags;
    }
  }
  if (!tags.includes('#ご縁ガール')) {
    tags += ' #ご縁ガール #地域活性化 #ショート動画';
  }

  // 3. SNS完全パッケージ本文の構成
  const captionBody = p.caption || `【${storeName} × ご縁ガール】\n地域の魅力あふれるスポット『${storeName}』を、${charName}が元気いっぱいにご紹介！✨\n素敵なご縁が結ばれますように🕊️ ぜひお立ち寄りくださいね！`;

  const fullText = `${captionBody}

━━━━━━━━━━━━━━━━━━━━━━
📍 店舗情報・アクセス
━━━━━━━━━━━━━━━━━━━━━━
【施設・店舗名】${storeName}
${storeUrls || '【公式情報】店頭・WEBにてご確認ください\n'}
━━━━━━━━━━━━━━━━━━━━━━
🎀 出演キャラクター＆イラストレーター
━━━━━━━━━━━━━━━━━━━━━━
案内役: ${charName}
${illust.credit}
イラストレーター詳細: ${illust.url}

━━━━━━━━━━━━━━━━━━━━━━
🌟 ご縁ガール公式プロジェクト
━━━━━━━━━━━━━━━━━━━━━━
公式サイト: ${GOEN_GIRL_CREDITS.officialUrl}
公式Instagram: ${GOEN_GIRL_CREDITS.officialInsta}
公式X: ${GOEN_GIRL_CREDITS.officialX}
公式TikTok: ${GOEN_GIRL_CREDITS.officialTikTok}

${tags}`;

  const noticeMsg = p.target_spot 
    ? `📋 【SNS投稿用・完全セット】をコピーしました！\n\n✅ 魅力キャプション\n✅ 店舗公式URL\n✅ ご縁ガール公式サイトURL\n✅ イラストレータークレジット＆URL\n✅ 相手店舗タグ入り最適化ハッシュタグ\n\nInstagramリールやTikTok、Xの投稿文にそのまま貼り付けて投稿できます。`
    : `📋 【SNS投稿用・完全セット】をコピーしました！\n\n✅ 魅力キャプション\n✅ 店舗公式URL\n✅ ご縁ガール公式サイトURL\n✅ イラストレータークレジット＆URL\n✅ 最適化ハッシュタグ\n\nInstagramやTikTok、Xの投稿文にそのまま貼り付けて投稿できます。`;

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(fullText).then(() => {
      alert(noticeMsg);
    }).catch(() => {
      prompt('以下のSNS投稿用テキストをコピーしてください:', fullText);
    });
  } else {
    prompt('以下のSNS投稿用テキストをコピーしてください:', fullText);
  }
}

// 🖼️ 動画サムネイル画像の自動ダウンロード
function downloadVideoThumbnail(projectId) {
  const p = window.videoStore ? window.videoStore.getProjectById(projectId) : null;
  const storeName = p?.target_spot || p?.store_name || "video";
  const videoEl = document.querySelector(`video[src*="${p?.project_id || ''}"]`) ||
                  document.querySelector('.delivery-video') ||
                  document.querySelector('video');

  if (videoEl && videoEl.videoWidth > 0) {
    const canvas = document.createElement('canvas');
    canvas.width = videoEl.videoWidth || 1080;
    canvas.height = videoEl.videoHeight || 1920;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/jpeg', 0.92);
    a.download = `thumbnail_${storeName}_${projectId || 'capture'}.jpg`;
    a.click();
    alert('🖼️ サムネイル画像をダウンロードしました！\nInstagramやTikTok、YouTubeショートの表紙としてご利用ください。');
    return;
  }

  // フォールバック（ポスター画像またはデフォルト）
  const posterUrl = p?.thumbnail_url || '../assets/karino_milk_official.png';
  const a = document.createElement('a');
  a.href = posterUrl;
  a.download = `thumbnail_${storeName}.png`;
  a.click();
  alert('🖼️ 公式サムネイル画像をダウンロードしました！');
}
window.downloadVideoThumbnail = downloadVideoThumbnail;

// 企画確認モーダル
function openPartnerPlanModal(projectId) {
  const p = window.videoStore ? window.videoStore.getProjectById(projectId) : null;
  if (!p) return;
  alert(`【企画詳細】\n${p.title}\n\n【冒頭フック】\n${p.hook_3sec}\n\n【台本要約】\n${p.script_summary}\n\n※ 面倒な入力作業は不要です。撮影素材が必要な場合のみ個別にご案内します。`);
}

// 店舗からの動画制作依頼モーダル（公式HP・Google・SNSのURLのみ）
function openPartnerVideoRequestModal(storeId, storeName) {
  const oldModal = document.getElementById("partner-video-request-modal");
  if (oldModal) oldModal.remove();

  const modalHtml = `
    <div id="partner-video-request-modal" style="position:fixed; inset:0; background:rgba(0,0,0,0.6); z-index:9999; display:flex; align-items:center; justify-content:center; padding:16px;">
      <div style="background:#fff; border-radius:12px; width:100%; max-width:580px; max-height:90vh; overflow-y:auto; box-shadow:0 12px 36px rgba(0,0,0,0.25); padding:24px;">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:12px; margin-bottom:16px;">
          <h3 style="margin:0; font-size:17px; font-weight:800; color:#0f172a; display:flex; align-items:center; gap:8px;">
            <span>🎬</span>
            <span>自店の動画を運営へ依頼する</span>
          </h3>
          <button style="border:none; background:none; font-size:20px; cursor:pointer; color:#64748b;" onclick="document.getElementById('partner-video-request-modal').remove()">✕</button>
        </div>

        <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; padding:12px 14px; margin-bottom:18px; font-size:12.5px; color:#1e40af; line-height:1.6;">
          <div style="font-size:14px; font-weight:800; color:#0369a1; margin-bottom:4px;">
            🌐 【URLを入力するだけで、動画制作 ＆ 紹介企業リストへ自動登録！】
          </div>
          公式ホームページ、Googleページ、SNSのURLをご入力ください。<br>
          運営事務局がURL内の写真・情報をもとにショート動画を制作いたします。<br>
          <div style="margin-top:8px; padding:8px 10px; background:#e0f2fe; border:1.5px solid #38bdf8; border-radius:6px; color:#0369a1; font-size:12px; line-height:1.5;">
            <strong>🤝 【紹介先企業・店舗リストへの自動登録について】</strong><br>
            ご入力いただいた自店URLは、自店PR動画の制作素材として活用されるだけでなく、<strong>全国の参加企業・店舗が閲覧・選定できる『紹介先企業・店舗リスト』にも完全自動で登録・掲載</strong>されます！他店舗からの相互紹介の機会が広がり、地域での相互送客が始まります。
          </div>
          <span style="font-weight:700; color:#64748b; font-size:11.5px; display:inline-block; margin-top:4px;">※要望を書き込みすぎず、URLを共有いただくだけでスムーズに進みます。</span>
        </div>

        <form onsubmit="handlePartnerVideoRequestSubmit(event, '${escapeHtml(storeId)}', '${escapeHtml(storeName)}')">
          <div style="margin-bottom:14px;">
            <label style="display:block; font-size:13px; font-weight:700; color:#1e293b; margin-bottom:4px;">
              🌐 1. 公式ホームページのURL
            </label>
            <input type="url" id="modal-req-hp-url" class="form-control" placeholder="例: https://your-shop.com" style="width:100%; height:38px; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:0 10px;">
            <small style="color:#64748b; font-size:11px;">貴店の公式サイトやオンラインショップのURL</small>
          </div>

          <div style="margin-bottom:14px;">
            <label style="display:block; font-size:13px; font-weight:700; color:#1e293b; margin-bottom:4px;">
              📍 2. GoogleページのURL（Googleマップ / ビジネスプロフィール）
            </label>
            <input type="url" id="modal-req-google-url" class="form-control" placeholder="例: https://maps.app.goo.gl/... または Google検索の店舗ページURL" style="width:100%; height:38px; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:0 10px;">
            <small style="color:#64748b; font-size:11px;">GoogleマップやGoogleビジネスプロフィールの店舗ページURL</small>
          </div>

          <div style="margin-bottom:18px;">
            <label style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; font-size:13px; font-weight:700; color:#1e293b; margin-bottom:4px;">
              <span>📱 3. SNSのURL（Instagram / X / TikTok / Facebook等）</span>
              <span style="font-size:11px; background:#e0f2fe; color:#0369a1; padding:2px 8px; border-radius:4px; font-weight:700;">複数入力可能（改行で入力）</span>
            </label>
            <textarea id="modal-req-sns-url" class="form-control" rows="2" placeholder="例:&#10;https://instagram.com/your_shop&#10;https://x.com/your_shop" style="width:100%; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:8px 10px; line-height:1.5; resize:vertical;"></textarea>
            <small style="color:#64748b; font-size:11px;">※複数ある場合は改行してご入力いただけます（Instagram、X、TikTok、Facebook等）</small>
          </div>

          <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:10px 12px; margin-bottom:18px; font-size:12px; color:#334155;">
            <label style="display:flex; align-items:flex-start; gap:8px; cursor:pointer; font-weight:600; line-height:1.5;">
              <input type="checkbox" required checked style="accent-color:#0284c7; margin-top:2px;">
              <span>入力したURLの公開情報・写真をもとに運営事務局へ動画制作を依頼すること、および参加企業・店舗ネットワーク（紹介先リスト）へ自動登録・相互PRに利用されることに同意します。</span>
            </label>
          </div>

          <div style="display:flex; justify-content:flex-end; gap:10px; border-top:1px solid #e2e8f0; padding-top:16px;">
            <button type="button" class="btn btn-secondary" onclick="document.getElementById('partner-video-request-modal').remove()">キャンセル</button>
            <button type="submit" class="btn btn-primary" style="font-weight:700; padding:9px 24px; background:#0284c7; color:#fff; border:none; border-radius:6px; cursor:pointer;">
              🎬 上記URLで運営へ動画制作を依頼する
            </button>
          </div>
        </form>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);
}

function handlePartnerVideoRequestSubmit(event, storeId, storeName) {
  event.preventDefault();

  const hpUrl = document.getElementById("modal-req-hp-url")?.value.trim() || "";
  const googleUrl = document.getElementById("modal-req-google-url")?.value.trim() || "";
  const snsUrl = document.getElementById("modal-req-sns-url")?.value.trim() || "";

  if (!hpUrl && !googleUrl && !snsUrl) {
    alert("公式ホームページ、Googleページ、SNSのURLのいずれか1つ以上を入力してください。");
    return;
  }

  const requestId = "REQ_" + Date.now().toString().slice(-6);
  const newRequest = {
    id: requestId,
    store_id: storeId,
    store_name: storeName,
    theme: "自店の魅力PR動画制作",
    type: "self",
    hp_url: hpUrl,
    google_url: googleUrl,
    sns_url: snsUrl,
    description: `【URL連携依頼】公式HP: ${hpUrl || 'なし'} / Google: ${googleUrl || 'なし'} / SNS: ${snsUrl || 'なし'}`,
    status: "依頼受付済み",
    date: new Date().toLocaleDateString("ja-JP"),
    created_at: new Date().toISOString()
  };

  if (window.videoStore) {
    window.videoStore.addRequest(newRequest);
    window.videoStore.addAuditLog("店舗動画依頼", `店舗 [${storeName}] よりURL連携の動画制作依頼を受付`);
  }

  // partnerStore にも反映
  if (typeof partnerStore !== "undefined" && partnerStore.data) {
    const shop = partnerStore.data[storeId] || partnerStore.getCurrentShop();
    if (shop) {
      if (!shop.requests) shop.requests = [];
      shop.requests.push(newRequest);
      partnerStore.save(partnerStore.data);
    }
  }

  // 【自店舗を紹介先企業・店舗リストへ完全自動登録・同期】
  if (typeof syncSelfUrlToNetworkListing === "function") {
    syncSelfUrlToNetworkListing(storeId, storeName, hpUrl, googleUrl, snsUrl);
  }

  const modal = document.getElementById("partner-video-request-modal");
  if (modal) modal.remove();

  const summaryList = [
    hpUrl ? `・公式HP: ${hpUrl}` : null,
    googleUrl ? `・Googleページ: ${googleUrl}` : null,
    snsUrl ? `・SNS:\n  ${snsUrl.split('\n').filter(Boolean).map(u => u.trim()).join('\n  ')}` : null
  ].filter(Boolean).join("\n");

  updateVideoWorkflowPipeline(storeId, storeName, 10, {
    videoOrderedAt: new Date().toISOString(),
    statusText: "月次動画スロット発注完了"
  });
  alert(`✅ 自店動画の制作リクエストを受け付けました！\n\n【登録URL】\n${summaryList}\n\n🤝 【紹介先企業・店舗リストへの自動登録】\n入力された自店URLは、自店PR動画の制作素材として反映されただけでなく、全国の参加企業・店舗が閲覧・選定できる『紹介先企業・店舗リスト』にも完全自動で掲載されました！他店舗からの推薦動画の対象として相互PRが始まります。\n\n🎬 運営事務局にてURLの情報を確認し、PRショート動画の制作を進めます。完成・納品次第、管理ポータルにプレビューとお届け投稿文が届きます。`);
  renderPartnerMonthlyVideoSection();
}


// 1クリックで今月4本の全自動サイクルを実行（相談〜企画〜AI生成〜SAMPLE提示）
function triggerFullAutoPipeline(storeId = "C001", storeName = "那須ミッドシティホテル") {
  if (!confirm(`⚡ 【全自動パイプライン実行】\n\n登録された公式URL・立地・業種情報から、AIが以下の工程を一気に自動処理します：\n\n1. 企画相談・テーマ立案（自店2本 ＋ 近隣紹介2本）\n2. 冒頭3秒フック＆台本自動作成\n3. 店舗専用衣装キャラクターの公式音声・映像合成\n4. 【確認用SAMPLE動画】として店舗へ自動通知\n\n実行しますか？`)) return;

  if (window.videoStore && typeof window.videoStore.generateAutoMonthlyPipeline === "function") {
    window.videoStore.generateAutoMonthlyPipeline(storeId, storeName);
  }
  alert("✅ 全自動パイプラインが完了しました！\n\n今月の4本（自店2本・近隣紹介2本）がAIにより自動生成され、画面に【確認用SAMPLE動画】が届きました。\n\n「✔ この動画で承認する」を押すか、「⏱️ 72h自動承認をシミュレート実行」を押して本納品への切り替えをテストしてください。");
  renderPartnerMonthlyVideoSection();
}

// 72時間自動承認のシミュレート実行
function triggerAutoApprovalSimulation(storeId = "C001") {
  if (!confirm("⏱️ 【72時間サイレント自動承認シミュレーション】\n\n店舗からの修正依頼がないまま72時間が経過したとして、すべての確認待ち動画を自動で【本納品（SAMPLEなし）】へ切り替えますか？")) return;

  if (window.videoStore && typeof window.videoStore.simulateAutoApprove72h === "function") {
    const count = window.videoStore.simulateAutoApprove72h(storeId);
    alert(`✅ 72時間のタイムアウトが判定されました！\n\n${count}件の動画が自動承認され、【本納品（SAMPLEなし）】になりました。\n動画ダウンロードおよび公式SNS配信予約が完了しています。`);
    renderPartnerMonthlyVideoSection();
  }
}


/**
 * 📊 月4本 動画制作枠メーター（残枠・スロット管理コンポーネント）
 * 提携店舗が「今月何本使っていて、あと何本残っているのか」をひと目で確認・操作できる
 */
function renderMonthlyQuotaMeter() {
  const container = document.getElementById("partner-monthly-quota-meter-container");
  if (!container) return;

  const currentShop = (typeof partnerStore !== "undefined" && partnerStore.getCurrentShop) ? partnerStore.getCurrentShop() : null;
  const storeId = currentShop?.info?.id || "C001";
  const storeName = currentShop?.info?.name || "那須ミッドシティホテル";

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonthNum = now.getMonth() + 1;
  const currentMonthStr = `${currentYear}-${String(currentMonthNum).padStart(2, "0")}`;
  const targetMonthLabel = `${currentYear}年${currentMonthNum}月度`;

  // プロジェクト（制作スロット4本：当月分のみ）＋ 当月納品済みの動画（deliveries）をダッシュボードと完全一致させる
  let rawProjects = window.videoStore ? window.videoStore.getProjects(storeId) : [];
  if ((!rawProjects || rawProjects.length === 0) && typeof generateInitialMonthlyProjects === 'function') {
    rawProjects = generateInitialMonthlyProjects();
  }
  const projectsThisMonth = (rawProjects || []).filter(item => item && item.month === currentMonthStr);
  const summary = (typeof window.getPartnerMonthlyDeliverySummary === "function")
    ? window.getPartnerMonthlyDeliverySummary(storeId, currentShop, rawProjects || [], currentMonthStr)
    : null;

  let slotSources = projectsThisMonth;
  if (slotSources.length === 0 && summary && summary.source === "deliveries" && summary.items.length > 0) {
    slotSources = summary.items.slice(0, 4).map((d, idx) => ({
      slot_no: idx + 1,
      type: (d.type === "neighbor" || d.type === "spot") ? "spot" : "self",
      title: d.title || "納品済みショート動画",
      target_spot: d.targetShop || "",
      status: "納品済み"
    }));
  }

  // スロット1〜4の割り当て判定（自店4本もOK、組み合わせ自由設計）
  const slots = [1, 2, 3, 4].map(slotNo => {
    const p = slotSources.find(item => item.slot_no === slotNo);
    if (p) return p;
    return { slot_no: slotNo, status: '空き枠' };
  });

  // 使用状況の集計（自店・近隣どちらでも4本まで自由）
  const selfUsed = slots.filter(s => s.status !== '空き枠' && s.type === 'self').length;
  const spotUsed = slots.filter(s => s.status !== '空き枠' && s.type === 'spot').length;
  const totalUsed = selfUsed + spotUsed;
  const totalRemaining = Math.max(0, 4 - totalUsed);

  const isFull = totalUsed >= 4;

  // 年間48本契約の残り本数カウントダウン
  const annual = (typeof window.getPartnerAnnualDeliverySummary === "function")
    ? window.getPartnerAnnualDeliverySummary(storeId, currentShop, rawProjects || [])
    : { annualTotal: 48, deliveredCount: 0, remainingCount: 48 };
  const annualPct = Math.min(100, Math.round((annual.deliveredCount / annual.annualTotal) * 100));

  container.innerHTML = `
    <div>
      <!-- 🎞️ 年間48本契約 残り本数カウントダウンバー -->
      <div style="background: linear-gradient(135deg, #eff6ff, #e0f2fe); border: 2px solid #0284c7; border-radius: 10px; padding: 14px 16px; margin-bottom: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 8px;">
          <div style="font-size: 14px; font-weight: 800; color: #0c4a6e; display: flex; align-items: center; gap: 6px;">
            <span>🎞️</span> <span>年間契約 動画納品カウント（1年間 48本）</span>
          </div>
          <div style="display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap;">
            <span style="font-size: 13px; font-weight: 700; color: #0369a1;">累計納品: <strong>${annual.deliveredCount}本</strong></span>
            <span style="font-size: 18px; font-weight: 900; color: #0284c7; background: #fff; padding: 3px 12px; border-radius: 999px; border: 1.5px solid #38bdf8;">
              残 ${annual.remainingCount}本 <small style="font-size: 12px; font-weight: 700; color: #64748b;">/ ${annual.annualTotal}本</small>
            </span>
          </div>
        </div>
        <div style="width: 100%; height: 9px; background: #bae6fd; border-radius: 999px; overflow: hidden;">
          <div style="width: ${annualPct}%; height: 100%; background: linear-gradient(90deg, #0284c7, #10b981); transition: width 0.3s ease;"></div>
        </div>
      </div>

      <!-- ヘッダー -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px; margin-bottom: 16px; border-bottom: 1.5px solid #f1f5f9; padding-bottom: 14px;">
        <div>
          <div style="font-size: 11.5px; font-weight: 800; color: #0284c7; margin-bottom: 4px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            <span>📋</span> <span>ご契約プラン：月4本制作プラン（基本料金内・追加費用なし）</span>
            <span style="background: #e0f2fe; color: #0369a1; padding: 2px 8px; border-radius: 4px; font-weight: 800;">✨ 自店4本すべてでも、近隣紹介との自由な組み合わせでもOK！</span>
          </div>
          <h3 style="margin: 0; font-size: 18px; font-weight: 800; color: #0f172a; display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
            <span>📊</span> <span>${targetMonthLabel} 動画制作枠メーター（全4枠）</span>
            <span style="font-size: 12px; padding: 3px 10px; border-radius: 999px; font-weight: 700; background: ${isFull ? '#dcfce7; color: #166534;' : '#e0f2fe; color: #0369a1;'};">
              ${isFull ? '✔ 今月4枠すべて確定済み' : `残り枠: あと ${totalRemaining} 本`}
            </span>
          </h3>
        </div>
        <div style="text-align: right; font-size: 12px; color: #64748b;">
          <div>毎月1日〜末日サイクル（翌月枠へ自動更新）</div>
          <strong style="color: #0f172a; font-size: 13px;">内訳: 自店PR ${selfUsed}本 ＋ 近隣紹介 ${spotUsed}本（計 ${totalUsed}/4本）</strong>
        </div>
      </div>

      <!-- メータープログレスバー -->
      <div style="margin-bottom: 18px;">
        <div style="display: flex; justify-content: space-between; font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 6px;">
          <span>今月の消化状況：${totalUsed} / 4枠 使用中（自店 ${selfUsed}本 ｜ 近隣紹介 ${spotUsed}本）</span>
          <span style="color: ${isFull ? '#10b981' : '#0284c7'};">${totalUsed * 25}% 完了</span>
        </div>
        <div style="width: 100%; height: 10px; background: #e2e8f0; border-radius: 999px; overflow: hidden; display: flex;">
          <div style="width: ${totalUsed * 25}%; background: linear-gradient(90deg, #0284c7, #10b981); transition: width 0.3s ease;"></div>
        </div>
      </div>

      <!-- 4枠スロットカードグリッド -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 12px; margin-bottom: 16px;">
        ${slots.map((s, idx) => {
          const isSlotUsed = s.status !== '空き枠';
          const isSelf = s.type === 'self';
          const labelType = isSlotUsed ? (isSelf ? '自店PR枠' : '近隣紹介枠') : '自由選択枠（自店/近隣どちらもOK）';
          const badgeBg = isSlotUsed ? (isSelf ? '#e0f2fe' : '#fef3c7') : '#f1f5f9';
          const badgeColor = isSlotUsed ? (isSelf ? '#0369a1' : '#92400e') : '#475569';

          return `
            <div style="background: ${isSlotUsed ? '#f8fafc' : '#ffffff'}; border: 1.5px solid ${isSlotUsed ? '#cbd5e1' : '#38bdf8'}; border-radius: 8px; padding: 12px 14px; display: flex; flex-direction: column; justify-content: space-between; position: relative;">
              <div>
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                  <span style="font-size: 10.5px; font-weight: 800; background: ${badgeBg}; color: ${badgeColor}; padding: 2px 7px; border-radius: 4px;">
                    枠${idx + 1}【${labelType}】
                  </span>
                  <span style="font-size: 11px; font-weight: 700; color: ${isSlotUsed ? (s.status === '納品済み' ? '#059669' : '#0284c7') : '#0284c7'};">
                    ${isSlotUsed ? (s.status === '納品済み' ? '✔ 納品済み' : '🎬 制作完了・確認待ち') : '⚪ 空き枠（依頼可能）'}
                  </span>
                </div>

                <div style="font-size: 13px; font-weight: 700; color: #1e293b; line-height: 1.4; margin-bottom: 4px;">
                  ${isSlotUsed ? escapeHtml(s.target_spot ? `${s.target_spot} 様の紹介` : s.title) : '自店PR または 近隣紹介のいずれでも依頼可能'}
                </div>

                ${isSlotUsed ? `
                  <div style="font-size: 11px; color: #64748b; line-height: 1.3;">
                    ${escapeHtml(s.hook_3sec || s.script_summary || 'AIと運営がURL情報を元に動画制作')}
                  </div>
                ` : `
                  <div style="font-size: 11px; color: #64748b; line-height: 1.3;">
                    自店PR動画として4本目まで追加することも、近隣の提携店舗を紹介することも自由です。
                  </div>
                `}
              </div>

              <!-- スロットアクション -->
              <div style="margin-top: 10px; border-top: 1px dashed #e2e8f0; padding-top: 8px; display: flex; justify-content: flex-end; gap: 6px; flex-wrap: wrap;">
                ${isSlotUsed ? `
                  <button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById('partner-monthly-video-container')?.scrollIntoView({behavior:'smooth'})" style="font-size: 11px; padding: 4px 10px; font-weight: 700;">
                    ▶ 動画を確認・承認
                  </button>
                ` : `
                  <button type="button" class="btn btn-primary btn-sm" onclick="document.getElementById('form-video-request')?.scrollIntoView({behavior:'smooth'})" style="font-size: 11px; padding: 4px 9px; font-weight: 800; background: #0284c7; color:#fff; border:none; border-radius:4px; cursor:pointer;">
                    ＋ 自店PRで依頼
                  </button>
                  <button type="button" class="btn btn-warning btn-sm" onclick="switchTab('partner-spots-list')" style="font-size: 11px; padding: 4px 9px; font-weight: 800; background: #ffab00; color:#172b4d; border:none; border-radius:4px; cursor:pointer;">
                    ＋ 近隣紹介で依頼
                  </button>
                `}
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <!-- 案内文 -->
      <div style="background: ${isFull ? '#f0fdf4' : '#f0f9ff'}; border: 1px solid ${isFull ? '#bbf7d0' : '#bae6fd'}; border-radius: 8px; padding: 10px 14px; font-size: 12px; color: ${isFull ? '#166534' : '#0369a1'}; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
        <div>
          ${isFull ? `
            <span>🎉 <strong>今月（${targetMonthLabel}）の4枠はすべて確定済みです！</strong> 画面下の「①-2 確認・納品」から完成動画の試聴・ワンタップ承認を行ってください。</span>
          ` : `
            <span>💡 <strong>空き枠があります（残り ${totalRemaining} 本）</strong>：自店の公式URLを入れて自店PR動画（最大4本OK）を依頼するか、または「紹介企業一覧」から希望の店舗を選んで動画をご依頼ください。</span>
          `}
        </div>
        <div style="font-size: 11px; color: #64748b;">
          翌月（${currentMonthNum === 12 ? 1 : currentMonthNum + 1}月度）になると自動的に新しい4枠が補充されます
        </div>
      </div>
    </div>
  `;
}

if (typeof window !== "undefined") {
  window.renderPartnerMonthlyVideoSection = renderPartnerMonthlyVideoSection;
  window.renderMonthlyQuotaMeter = renderMonthlyQuotaMeter;
  window.approveVideoFromPartner = approveVideoFromPartner;
  window.approveAllVideosFromPartner = approveAllVideosFromPartner;
  window.openRevisionRequestModal = openRevisionRequestModal;
  window.openSnsReportModal = openSnsReportModal;
  window.copyPartnerCaption = copyPartnerCaption;
  window.openPartnerPlanModal = openPartnerPlanModal;
  window.openPartnerVideoRequestModal = openPartnerVideoRequestModal;
  window.handlePartnerVideoRequestSubmit = handlePartnerVideoRequestSubmit;
  window.triggerFullAutoPipeline = triggerFullAutoPipeline;
  window.triggerAutoApprovalSimulation = triggerAutoApprovalSimulation;
}
