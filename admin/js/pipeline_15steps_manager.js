/**
 * ご縁ガール 運営コンソール：通常導入 全自動パイプライン管理（全11ステップ）
 * (admin/js/pipeline_15steps_manager.js)
 * 
 * 商談・本申込・インボイス請求・決済から、AI衣装提案〜作画〜パネル納品、
 * 自社URLのみ登録、紹介先URL発行、月次動画制作・SNS配信までの
 * 全11ステップ業務フローをリアルタイムで可視化・自動化。
 */

const WORKFLOW_11_STEPS = [
  { step: 1, key: "STEP_01", title: "営業・LP問合せ・面談", desc: "ランディングページ・営業後のリアル/オンライン打ち合わせ", icon: "🤝", group: "商談・契約" },
  { step: 2, key: "STEP_02", title: "導入決定（本申込・請求・決済・口座振替）", desc: "本申込受領、初期費用（パネル・指定グッズ）のインボイス請求書発行、決済・口座引き落とし手続き完了", icon: "📝", group: "商談・契約" },
  { step: 3, key: "STEP_03", title: "AI衣装デザイン提案打ち合わせ", desc: "名前・顔・髪型は完全同一。店舗専用に衣装のみをAIで3パターン提案・決定", icon: "👗", group: "制作・準備" },
  { step: 4, key: "STEP_04", title: "イラストレーター作画依頼", desc: "決定衣装の作画指示書・プロンプトをイラストレーターへ発注", icon: "🎨", group: "制作・準備" },
  { step: 5, key: "STEP_05", title: "デザイン最終決定・受領", desc: "完成イラストの納品確認・店舗との最終合意", icon: "✨", group: "制作・準備" },
  { step: 6, key: "STEP_06", title: "パネル・グッズ印刷発注", desc: "等身大/SDパネル、アクキー100個、ご縁印100枚の製造手配", icon: "🏭", group: "製造・納品" },
  { step: 7, key: "STEP_07", title: "パネル・グッズ納品", desc: "店頭への等身大パネル・グッズ一式の着荷・店頭設置完了", icon: "📦", group: "製造・納品" },
  { step: 8, key: "STEP_08", title: "管理ページ案内・自社URL登録", desc: "提携店舗専用管理画面（partner/）案内。公式ホームページ・Googleマップ・SNSのURLのみ入力", icon: "🔑", group: "稼働・運用" },
  { step: 9, key: "STEP_09", title: "紹介企業・店舗の専用URL発行", desc: "ご縁ネットワーク連携用URL（spot/?ref=...）を発行して近隣へ案内", icon: "🔗", group: "稼働・運用" },
  { step: 10, key: "STEP_10", title: "動画制作発注（月次スロット）", desc: "毎月のショート動画制作依頼（紹介先スポット選定・テーマ指定）", icon: "📅", group: "月次サイクル" },
  { step: 11, key: "STEP_11", title: "動画制作納品＆SNS配信", desc: "動画完成納品、店舗SNS（TikTok/YouTube/IG）への投稿・拡散完了", icon: "🚀", group: "月次サイクル" }
];

// 互換性エイリアス
const WORKFLOW_15_STEPS = WORKFLOW_11_STEPS;

const PIPELINE_STORAGE_KEY = "goen_girl_workflow_pipeline_v1";

function getPipelineData() {
  try {
    const raw = localStorage.getItem(PIPELINE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (_) {
    return [];
  }
}

function savePipelineData(data) {
  try {
    localStorage.setItem(PIPELINE_STORAGE_KEY, JSON.stringify(data));
  } catch (_) {}
}

/**
 * 全自動パイプライン管理画面のレンダリング
 */
function renderWorkflowPipelineTab() {
  const container = document.getElementById('tab-workflow-pipeline');
  if (!container) return;

  const pipelines = getPipelineData();

  container.innerHTML = `
    <!-- ヘッダーバナー -->
    <div style="background: linear-gradient(135deg, #0052cc, #0747a6); border-radius: 12px; padding: 22px 26px; color: #fff; margin-bottom: 24px; box-shadow: 0 4px 16px rgba(0,82,204,0.25); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px;">
      <div>
        <div style="display: flex; align-items: center; gap: 10px;">
          <span style="font-size: 26px;">🚀</span>
          <h2 style="margin: 0; font-size: 20px; font-weight: 800; letter-spacing: -0.5px;">通常導入 全自動パイプライン管理（全11ステップ）</h2>
          <span style="background: rgba(255,255,255,0.2); border: 1px solid rgba(255,255,255,0.35); padding: 2px 10px; border-radius: 999px; font-size: 11px; font-weight: 700;">進行中: ${pipelines.length} 社</span>
        </div>
        <p style="margin: 8px 0 0; font-size: 13px; opacity: 0.92; line-height: 1.5;">
          LP・営業面談（Step 1）から、本申込・請求・決済（Step 2）、AI衣装提案（Step 3）、パネル納品（Step 7）、自社URLのみ登録（Step 8）、月次動画配信（Step 11）までの全工程を一元追跡。<br>
          各企業ごとに現在の進捗ステップをワンクリックで前進・完了管理できます。
        </p>
      </div>

      <div style="display: flex; gap: 10px; align-items: center;">
        <button class="btn btn-warning btn-sm" style="background:#ffab00; color:#172b4d; font-weight:800; border:none;" onclick="openAddPipelineModal()">
          ＋ 新規商談店舗を追加
        </button>
        <button class="btn btn-secondary btn-sm" style="background:#fff; color:#0747a6; font-weight:800; border:none;" onclick="addDemoPipelineShop()">
          🧪 サンプル店舗で検証
        </button>
      </div>
    </div>

    <!-- 11ステップ全体図カード（ステップフローチャート） -->
    <div class="card" style="margin-bottom: 24px; padding: 20px; border-radius: 12px; border: 1px solid #dfe1e6;">
      <h3 style="font-size: 15px; font-weight: 800; color: #172b4d; margin-top: 0; margin-bottom: 14px; display: flex; align-items: center; gap: 8px;">
        <span>🗺️</span> 導入・運用の全11ステップ工程ロードマップ
      </h3>
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 10px;">
        ${WORKFLOW_11_STEPS.map(s => `
          <div style="background: #fafbfc; border: 1px solid #ebecf0; border-radius: 8px; padding: 10px 12px; font-size: 12px; border-left: 3px solid ${s.step <= 2 ? '#ffab00' : (s.step <= 5 ? '#6554c0' : (s.step <= 7 ? '#0052cc' : '#00875a'))};">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
              <span style="font-weight: 800; color: #0747a6;">STEP ${s.step}</span>
              <span style="font-size: 14px;">${s.icon}</span>
            </div>
            <strong style="color: #172b4d; display: block; margin-bottom: 2px;">${escapeHtml(s.title)}</strong>
            <small style="color: #6b778c; font-size: 10px; line-height: 1.3; display: block;">${escapeHtml(s.desc)}</small>
          </div>
        `).join('')}
      </div>
    </div>

    <!-- 進行中パイプライン一覧テーブル -->
    <div class="card" style="border-radius: 12px; overflow: hidden; border: 1px solid #dfe1e6;">
      <div class="card-header" style="background: #f4f5f7; padding: 14px 20px; border-bottom: 1px solid #dfe1e6; display: flex; justify-content: space-between; align-items: center;">
        <h3 class="card-title" style="margin: 0; font-size: 16px; font-weight: 800; color: #172b4d;">
          📋 提携店舗・企業 導入パイプライン進捗台帳
        </h3>
        <span style="font-size: 12px; color: #5e6c84;">全 ${pipelines.length} 件</span>
      </div>

      <div class="table-responsive">
        <table class="table" style="margin: 0; font-size: 13px;">
          <thead>
            <tr style="background: #fafbfc; color: #5e6c84;">
              <th style="padding: 12px 16px;">店舗・企業名</th>
              <th style="padding: 12px 16px;">自治体 / 担当ガール</th>
              <th style="padding: 12px 16px;">現在ステップ (1〜11)</th>
              <th style="padding: 12px 16px;">進捗率</th>
              <th style="padding: 12px 16px;">衣装・制作ステータス</th>
              <th style="padding: 12px 16px; text-align: right;">アクション</th>
            </tr>
          </thead>
          <tbody id="pipeline-table-body">
            ${pipelines.length === 0 ? `
              <tr>
                <td colspan="6" style="text-align: center; padding: 48px 16px; color: #888;">
                  <div style="font-size: 36px; margin-bottom: 8px;">📂</div>
                  現在進行中のパイプラインはありません。<br>
                  「＋ 新規商談店舗を追加」または「🧪 サンプル店舗で検証」をクリックしてください。
                </td>
              </tr>
            ` : pipelines.map(p => renderPipelineRow(p)).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <!-- その他運用支援カード（声優募集、会員募集、ご縁ガール公式SNS配信） -->
    <div style="margin-top: 24px; display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px;">
      
      <!-- 1. 声優・音声登録管理カード -->
      <div class="card" style="padding: 18px; border-radius: 10px; border-top: 4px solid #6554c0;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <h4 style="margin: 0; font-size: 15px; font-weight: 800; color: #172b4d;">🎙️ 自治体ご当地声優オーディション</h4>
          <span style="font-size: 11px; background: #eae6ff; color: #403294; font-weight: 700; padding: 2px 8px; border-radius: 999px;">自治体公募</span>
        </div>
        <p style="font-size: 12px; color: #5e6c84; margin-bottom: 12px; line-height: 1.5;">
          各自治体（那須塩原市・那須町・大田原市）の地元出身・在住者を対象に声を公募。提出音声の審査・合格通知を管理します。
        </p>
        <div style="display: flex; gap: 8px;">
          <a href="../voice/" target="_blank" class="btn btn-secondary btn-sm" style="text-decoration:none; font-weight:700;">公募ポータル ↗</a>
          <button class="btn btn-primary btn-sm" style="background:#6554c0; border:none; font-weight:700;" onclick="switchAdminTab('voice-talents')">声優台帳を開く</button>
        </div>
      </div>

      <!-- 2. 会員・ファン募集カード -->
      <div class="card" style="padding: 18px; border-radius: 10px; border-top: 4px solid #0052cc;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <h4 style="margin: 0; font-size: 15px; font-weight: 800; color: #172b4d;">📱 会員・ファン回遊KPI</h4>
          <span style="font-size: 11px; background: #deebff; color: #0747a6; font-weight: 700; padding: 2px 8px; border-radius: 999px;">聖地巡礼基盤</span>
        </div>
        <p style="font-size: 12px; color: #5e6c84; margin-bottom: 12px; line-height: 1.5;">
          無料ファン会員・月額応援会員の獲得と、提携店舗でのカメラチェックイン（100pt）回遊動線を分析・最適化します。
        </p>
        <div style="display: flex; gap: 8px;">
          <a href="../portal/" target="_blank" class="btn btn-secondary btn-sm" style="text-decoration:none; font-weight:700;">情報ポータル ↗</a>
          <button class="btn btn-primary btn-sm" style="background:#0052cc; border:none; font-weight:700;" onclick="switchAdminTab('dashboard')">会員KPI確認</button>
        </div>
      </div>

      <!-- 3. ご縁ガール公式SNS配信カード -->
      <div class="card" style="padding: 18px; border-radius: 10px; border-top: 4px solid #00875a;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <h4 style="margin: 0; font-size: 15px; font-weight: 800; color: #172b4d;">🌸 ご縁ガール公式SNS一斉配信</h4>
          <span style="font-size: 11px; background: #e3fcef; color: #006644; font-weight: 700; padding: 2px 8px; border-radius: 999px;">月次配信</span>
        </div>
        <p style="font-size: 12px; color: #5e6c84; margin-bottom: 12px; line-height: 1.5;">
          提携店舗および紹介先施設の魅力をまとめたショート動画（TikTok/YouTube/IG）を公式アカウントからも拡散配信。
        </p>
        <div style="display: flex; gap: 8px;">
          <button class="btn btn-secondary btn-sm" style="font-weight:700;" onclick="switchAdminTab('video-production')">動画制作一覧</button>
          <button class="btn btn-primary btn-sm" style="background:#00875a; border:none; font-weight:700;" onclick="switchAdminTab('partner-portal')">店舗問合せ確認</button>
        </div>
      </div>

    </div>
  `;
}

function renderPipelineRow(p) {
  const currentStepObj = WORKFLOW_11_STEPS.find(s => s.step === p.currentStep) || WORKFLOW_11_STEPS[0];
  const percent = Math.round((p.currentStep / 11) * 100);

  return `
    <tr id="pipe-row-${p.id}" style="border-bottom: 1px solid #ebecf0;">
      <td style="padding: 14px 16px;">
        <strong style="color: #172b4d; font-size: 14px; display: block;">${escapeHtml(p.shopName)}</strong>
        <small style="color: #6b778c;">業種: ${escapeHtml(p.industry || '一般')} ｜ 担当: ${escapeHtml(p.contact || '担当者')}</small>
      </td>
      <td style="padding: 14px 16px;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <img src="${p.charImg || '../assets/karino-milk.png'}" style="width: 28px; height: 28px; border-radius: 50%; object-fit: cover;">
          <div>
            <strong style="color: #0747a6; font-size: 12px;">${escapeHtml(p.character || '狩野みるく')}</strong>
            <small style="color: #5e6c84; display: block;">${escapeHtml(p.region || '那須塩原市')}</small>
          </div>
        </div>
      </td>
      <td style="padding: 14px 16px;">
        <div style="display: flex; align-items: center; gap: 6px;">
          <span style="background: #0052cc; color: #fff; font-size: 11px; font-weight: 800; padding: 2px 7px; border-radius: 4px;">
            Step ${p.currentStep}
          </span>
          <span style="font-weight: 700; color: #172b4d;">${escapeHtml(currentStepObj.title)}</span>
        </div>
        <small style="color: #6b778c; font-size: 11px; display: block; margin-top: 2px;">${escapeHtml(currentStepObj.desc)}</small>
      </td>
      <td style="padding: 14px 16px; width: 140px;">
        <div style="display: flex; justify-content: space-between; font-size: 11px; font-weight: 700; color: #5e6c84; margin-bottom: 3px;">
          <span>進捗</span>
          <span>${percent}%</span>
        </div>
        <div style="background: #ebecf0; border-radius: 999px; height: 6px; overflow: hidden;">
          <div style="background: ${percent === 100 ? '#00875a' : '#0052cc'}; width: ${percent}%; height: 100%;"></div>
        </div>
      </td>
      <td style="padding: 14px 16px;">
        <span style="background: ${p.costumeDecided ? '#e3fcef' : '#fff0b3'}; color: ${p.costumeDecided ? '#006644' : '#172b4d'}; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 4px;">
          ${p.costumeDecided ? `👗 ${escapeHtml(p.costumeTitle || '決定済み')}` : '⏳ 衣装提案待ち'}
        </span>
      </td>
      <td style="padding: 14px 16px; text-align: right;">
        <div style="display: flex; gap: 6px; justify-content: flex-end; align-items: center;">
          ${p.currentStep === 3 ? `
            <button class="btn btn-primary btn-sm" style="background:#6554c0; border:none; font-weight:700;" onclick="launchCostumeStudioForShop('${p.id}')">
              👗 AI衣装提案
            </button>
          ` : ''}
          ${p.currentStep < 11 ? `
            <button class="btn btn-secondary btn-sm" style="font-weight:700; border-color:#0052cc; color:#0052cc;" onclick="advancePipelineStep('${p.id}')">
              次へ進む ➔
            </button>
          ` : `
            <span style="color:#00875a; font-weight:800; font-size:12px;">🎉 全工程完了</span>
          `}
          <button class="btn btn-sm" style="background:transparent; border:none; color:#de350b; font-size:16px; cursor:pointer;" onclick="deletePipelineShop('${p.id}')" title="削除">
            🗑️
          </button>
        </div>
      </td>
    </tr>
  `;
}

/**
 * 次のステップへ前進（全11ステップ自動パイプライン連動）
 */
function advancePipelineStep(shopId) {
  const pipelines = getPipelineData();
  const target = pipelines.find(p => p.id === shopId);
  if (!target) return;

  if (target.currentStep < 11) {
    target.currentStep += 1;
    savePipelineData(pipelines);

    // サプライチェーン（STEP 06・07・08）との連動同期
    try {
      const scKey = "goen_girl_supply_chain_v1";
      const scRaw = localStorage.getItem(scKey);
      if (scRaw) {
        const scData = JSON.parse(scRaw);
        if (scData.orders) {
          let ord = scData.orders.find(o => o.shopName === target.shopName || o.shopId === target.id);
          if (!ord && target.currentStep >= 6) {
            ord = {
              id: "ord_" + (target.id ? target.id.toLowerCase() : Date.now().toString(36)),
              shopId: target.id || "C" + String(Date.now()).slice(-3),
              shopName: target.shopName,
              pref: target.region || "栃木県",
              city: "那須塩原市",
              facilityName: "社会福祉法人那須共生会 あおぞらワークス",
              panelDesignApproved: true,
              panelStatus: target.currentStep === 6 ? "印刷工場にて製造中" : (target.currentStep === 7 ? "提携店舗へ発送完了（配送中）" : "店舗納品完了（設置稼働中）"),
              panelCarrier: "ヤマト便",
              panelTrackingNo: "3892-1029-4401",
              goodsStatus: target.currentStep === 6 ? "工場製造中（就労施設へ納品手配中）" : (target.currentStep === 7 ? "就労施設にて個別包装中" : "納品完了（店頭稼働中）"),
              goodsPkg: "公認限定グッズ (アクリルキーホルダー100個 / 和紙ご縁印100枚)",
              goodsFactoryDate: "工場出荷済",
              goodsFacilityDate: target.currentStep >= 7 ? "就労施設での検品・包装完了" : "施設受入予定",
              goodsShippingPlanDate: target.currentStep >= 8 ? "店舗納品完了" : "店舗発送手配中",
              storeTrackingNo: "佐川急便 [伝票: 9910-4420-1123]"
            };
            scData.orders.unshift(ord);
          } else if (ord) {
            if (target.currentStep === 6) {
              ord.panelStatus = "印刷工場にて製造中";
              ord.goodsStatus = "工場製造中（就労施設へ納品手配中）";
            } else if (target.currentStep === 7) {
              ord.panelStatus = "提携店舗へ発送完了（配送中）";
              ord.goodsStatus = "就労施設にて個別包装中";
            } else if (target.currentStep >= 8) {
              ord.panelStatus = "店舗納品完了（設置稼働中）";
              ord.goodsStatus = "納品完了（店頭稼働中）";
            }
          }
          localStorage.setItem(scKey, JSON.stringify(scData));
        }
      }

      // 提携店舗DB（partner_db）にも同期
      const partnerKey = "goen_girl_partner_db";
      const pRaw = localStorage.getItem(partnerKey);
      if (pRaw) {
        const pList = JSON.parse(pRaw);
        const pShop = pList.find(p => p.shopName === target.shopName || p.name === target.shopName || p.id === target.id);
        if (pShop) {
          pShop.currentStep = target.currentStep;
          if (target.currentStep >= 8) {
            pShop.deliveryInstalled = true;
          }
          localStorage.setItem(partnerKey, JSON.stringify(pList));
        }
      }
    } catch (e) {
      console.error("パイプライン前進連動エラー:", e);
    }

    renderWorkflowPipelineTab();
  }
}

/**
 * パイプライン削除
 */
function deletePipelineShop(shopId) {
  if (confirm("この店舗のパイプラインデータを削除しますか？")) {
    let pipelines = getPipelineData();
    pipelines = pipelines.filter(p => p.id !== shopId);
    savePipelineData(pipelines);
    renderWorkflowPipelineTab();
  }
}

/**
 * AI衣装スタジオをこの店舗の条件で即座に起動
 */
function launchCostumeStudioForShop(shopId) {
  const pipelines = getPipelineData();
  const target = pipelines.find(p => p.id === shopId);
  if (!target) return;

  // AIスタジオのタブへ切り替え
  const navBtn = document.querySelector('.nav-item[data-tab="ai-costume-studio"]');
  if (navBtn) navBtn.click();

  // 値をセット
  setTimeout(() => {
    const shopInput = document.getElementById('costume-shop-name');
    const charSelect = document.getElementById('costume-char-select');
    const indSelect = document.getElementById('costume-industry-select');

    if (shopInput) shopInput.value = target.shopName;
    if (charSelect && target.charId) {
      charSelect.value = target.charId;
      if (window.updateStudioCharPreview) window.updateStudioCharPreview(target.charId);
    }
    if (indSelect && target.industryKey) indSelect.value = target.industryKey;

    if (window.executeAICostumeGeneration) window.executeAICostumeGeneration();
  }, 100);
}

/**
 * サンプル店舗データのワンクリック追加
 */
function addDemoPipelineShop() {
  const demo = {
    id: "PIPE_" + Date.now().toString(36),
    shopName: "那須高原 森のベーカリー＆カフェ",
    industry: "カフェ・ベーカリー",
    industryKey: "cafe",
    contact: "高橋 店長",
    region: "那須塩原市",
    character: "狩野みるく",
    charId: "CHAR_MILK",
    charImg: "../assets/karino-milk.png",
    currentStep: 3, // AI衣装提案待ち
    costumeDecided: false,
    costumeTitle: "",
    createdAt: new Date().toISOString()
  };

  const pipelines = getPipelineData();
  pipelines.unshift(demo);
  savePipelineData(pipelines);
  renderWorkflowPipelineTab();
  alert("サンプル店舗「那須高原 森のベーカリー＆カフェ」を追加しました！（現在 Step 3: AI衣装デザイン提案待ち）");
}

window.renderWorkflowPipelineTab = renderWorkflowPipelineTab;
window.advancePipelineStep = advancePipelineStep;
window.deletePipelineShop = deletePipelineShop;
window.launchCostumeStudioForShop = launchCostumeStudioForShop;
window.addDemoPipelineShop = addDemoPipelineShop;
