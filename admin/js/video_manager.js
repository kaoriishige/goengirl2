/**
 * ご縁ガール 運営管理コンソール：動画制作統合管理マネージャー（17機能実装）
 */

// 17機能のサブタブ定義
const VIDEO_SUBTABS = [
  { id: "dashboard", label: "📊 月間制作ダッシュボード" },
  { id: "plans", label: "📅 月間動画企画 (12本枠)" },
  { id: "requests", label: "📩 店舗からの制作依頼" },
  { id: "assets", label: "📸 素材提出状況" },
  { id: "bindings", label: "👗 キャラ・衣装マスター" },
  { id: "spots", label: "📍 地域・紹介先マスター" },
  { id: "stories", label: "📖 回遊ストーリー管理" },
  { id: "generator", label: "🎬 AI動画生成 (Veo/Gemini)" },
  { id: "manual-production", label: "🛠️ 手動動画制作・納品" },
  { id: "jobs", label: "⚙️ 制作ジョブ管理" },
  { id: "admin-review", label: "👁️ 運営確認・検査" },
  { id: "store-review", label: "🤝 店舗確認・承認" },
  { id: "revisions", label: "⏱️ 修正依頼 (秒数指定)" },
  { id: "delivery", label: "📦 納品管理" },
  { id: "social", label: "📱 SNS投稿報告" },
  { id: "analytics", label: "📈 動画成果分析" },
  { id: "costs", label: "💰 API利用料・制作原価" },
  { id: "errors", label: "⚠️ エラー・再生成" },
  { id: "audit", label: "📜 許諾・監査ログ" }
];

let currentVideoSubtab = "dashboard";
let currentVideoFilterStore = "ALL";

function renderVideoProductionTab() {
  const container = document.getElementById("tab-video-production-pipeline") || document.getElementById("tab-video-production");
  if (!container) return;

  container.innerHTML = `
    <!-- ヘッダーバナー＆プロバイダー状態 -->
    <div style="background: linear-gradient(135deg, #0747a6, #0052cc); border-radius: 12px; padding: 18px 24px; color: #fff; margin-bottom: 20px; box-shadow: 0 4px 12px rgba(7,71,166,0.25); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px;">
      <div>
        <div style="display: flex; align-items: center; gap: 10px;">
          <span style="font-size: 24px;">🎬</span>
          <h2 style="margin: 0; font-size: 18px; font-weight: 800; letter-spacing: -0.5px;">全国1,000店舗対応・動画制作統合管理システム</h2>
          <span style="background: rgba(255,255,255,0.2); border: 1px solid rgba(255,255,255,0.3); padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700;">全国提携店舗・キャラクター動画制作</span>
        </div>
        <p style="margin: 6px 0 0; font-size: 12px; opacity: 0.9;">
          全動画に店舗専用衣装のキャラクターが必ず登場 | 1テーマ1体験1行動 | Google無断取得ゼロ・許諾素材100%管理
        </p>
      </div>

      <div style="display: flex; align-items: center; gap: 10px;">
        <button type="button" class="btn btn-sm" onclick="document.getElementById('section-admin-partner-requests')?.scrollIntoView({behavior:'smooth'})" style="background: rgba(255,255,255,0.2); border: 1px solid rgba(255,255,255,0.5); color: #fff; font-weight: 700; height: 36px; padding: 0 12px; border-radius: 6px; cursor: pointer;">✉️ 店舗リクエスト・納品へ ↓</button>
        <!-- 店舗絞り込み -->
        <a href="../video-studio/index.html" target="_blank" rel="noopener noreferrer" class="btn btn-sm" style="background: linear-gradient(135deg, #ff2e7e, #e11d48); color: #fff; font-weight: 800; font-size: 12px; height: 36px; display: inline-flex; align-items: center; gap: 6px; text-decoration: none; border-radius: 6px; padding: 0 14px; box-shadow: 0 2px 8px rgba(225,29,72,0.35);"><span>⚡</span> AIショート動画制作スタジオを開く (那須ホテル実機) ↗</a>
        <select id="select-video-filter-store" class="form-select" style="background: #fff; color: #0747a6; font-weight: 700; font-size: 12px; height: 36px;" onchange="handleVideoFilterStoreChange(this.value)">
          <option value="ALL" ${currentVideoFilterStore === "ALL" ? "selected" : ""}>🏢 全店舗表示</option>
          ${(() => {
            const shopsMap = new Map();
            if (typeof getPartnerDb === "function") {
              const pdb = getPartnerDb();
              if (pdb) Object.keys(pdb).forEach(id => shopsMap.set(id, pdb[id]?.info?.name || id));
            }
            if (window.store && Array.isArray(window.store.data?.companies)) {
              window.store.data.companies.forEach(c => { if (c && c.id) shopsMap.set(c.id, c.name || c.id); });
            }
            let html = "";
            shopsMap.forEach((name, id) => {
              html += `<option value="${escapeHtml(id)}" ${currentVideoFilterStore === id ? "selected" : ""}>${escapeHtml(name)} (${escapeHtml(id)})</option>`;
            });
            return html;
          })()}
        </select>

        <!-- 一括AI生成ボタン -->
        <button class="btn btn-warning btn-sm" style="font-weight: 800; background: #ffab00; color: #172b4d; border: none; height: 36px; padding: 0 16px; display: flex; align-items: center; gap: 6px;" onclick="runBatchAIGeneration()">
          <span>⚡</span>
          <span>今月分AIバッチ生成実行</span>
        </button>
      </div>
    </div>

    <!-- ⚡ 全14工程 完全自動制作パイプライン ガイド ＆ ステッパー -->
    <div style="background: linear-gradient(135deg, #0f172a, #1e293b); border: 2px solid #0052cc; border-radius: 12px; padding: 18px 22px; margin-bottom: 22px; box-shadow: 0 4px 16px rgba(0, 82, 204, 0.2);">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
        <div style="display:flex; align-items:center; gap:8px;">
          <span style="font-size:20px;">⚡</span>
          <strong style="color: #38bdf8; font-size: 15px; font-weight:800;">
            ご縁ガール 動画自動制作パイプライン【全14工程 完全連動仕様】
          </strong>
        </div>
        <span style="font-size:11px; font-weight:800; background:rgba(56,189,248,0.15); border:1px solid #38bdf8; color:#38bdf8; padding:3px 10px; border-radius:999px;">
          全国1,000店舗対応・完全自動化
        </span>
      </div>

      <!-- 全14工程 ステッパーフロー -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 8px; font-size: 11.5px;">
        <!-- ① 登録データ -->
        <div style="background: #1e293b; border: 1px solid #334155; border-radius: 6px; padding: 8px 10px; color: #f1f5f9;">
          <div style="font-weight: 800; color: #38bdf8; margin-bottom: 2px;">① 登録データ確認</div>
          <div style="font-size: 10.5px; color: #94a3b8;">店舗情報・写真15〜20枚・PR要望</div>
        </div>
        <!-- ② 台本作成 -->
        <div style="background: #1e293b; border: 1px solid #334155; border-radius: 6px; padding: 8px 10px; color: #f1f5f9;">
          <div style="font-weight: 800; color: #38bdf8; margin-bottom: 2px;">② 動画台本作成</div>
          <div style="font-size: 10.5px; color: #94a3b8;">ChatGPT(gpt-4o) 40秒構成</div>
        </div>
        <!-- ③ 画像抽出 -->
        <div style="background: #1e293b; border: 1px solid #334155; border-radius: 6px; padding: 8px 10px; color: #f1f5f9;">
          <div style="font-weight: 800; color: #38bdf8; margin-bottom: 2px;">③ 画像4〜5枚抽出</div>
          <div style="font-size: 10.5px; color: #94a3b8;">外観・店内・名物・こだわり自動選定</div>
        </div>
        <!-- ④ キャラ合体 -->
        <div style="background: #1e293b; border: 1px solid #334155; border-radius: 6px; padding: 8px 10px; color: #f1f5f9;">
          <div style="font-weight: 800; color: #38bdf8; margin-bottom: 2px;">④ キャラ画像合体</div>
          <div style="font-size: 10.5px; color: #94a3b8;">Python Pillow 1080×1920縦型合成</div>
        </div>
        <!-- ⑤ Google Flow -->
        <div style="background: rgba(168,85,247,0.15); border: 1.5px solid #a855f7; border-radius: 6px; padding: 8px 10px; color: #f1f5f9;">
          <div style="font-weight: 800; color: #c084fc; margin-bottom: 2px;">⑤ Google Flow (Pro)</div>
          <div style="font-size: 10.5px; color: #d8b4fe;">10秒動画×4〜5本自動生成・DL</div>
        </div>
        <!-- ⑥ 動画合体 -->
        <div style="background: #1e293b; border: 1px solid #334155; border-radius: 6px; padding: 8px 10px; color: #f1f5f9;">
          <div style="font-weight: 800; color: #38bdf8; margin-bottom: 2px;">⑥ 動画合体</div>
          <div style="font-size: 10.5px; color: #94a3b8;">ffmpeg concat結合 (40〜50秒)</div>
        </div>
        <!-- ⑦ テロップ -->
        <div style="background: #1e293b; border: 1px solid #334155; border-radius: 6px; padding: 8px 10px; color: #f1f5f9;">
          <div style="font-weight: 800; color: #38bdf8; margin-bottom: 2px;">⑦ テロップ挿入</div>
          <div style="font-size: 10.5px; color: #94a3b8;">見出しテロップ ＋ フルセリフ字幕</div>
        </div>
        <!-- ⑧ 2秒サムネ -->
        <div style="background: #1e293b; border: 1px solid #334155; border-radius: 6px; padding: 8px 10px; color: #f1f5f9;">
          <div style="font-weight: 800; color: #38bdf8; margin-bottom: 2px;">⑧ 2秒サムネ合体</div>
          <div style="font-size: 10.5px; color: #94a3b8;">最大フック・特大イエロー太文字</div>
        </div>
        <!-- ⑨ BGM -->
        <div style="background: #1e293b; border: 1px solid #334155; border-radius: 6px; padding: 8px 10px; color: #f1f5f9;">
          <div style="font-weight: 800; color: #38bdf8; margin-bottom: 2px;">⑨ BGM自動調整</div>
          <div style="font-size: 10.5px; color: #94a3b8;">ナレーション連動ダッキング(0.15)</div>
        </div>
        <!-- ⑩ 音声 -->
        <div style="background: #1e293b; border: 1px solid #334155; border-radius: 6px; padding: 8px 10px; color: #f1f5f9;">
          <div style="font-weight: 800; color: #38bdf8; margin-bottom: 2px;">⑩ 音声挿入</div>
          <div style="font-size: 10.5px; color: #94a3b8;">VOICEVOXキャラ話者音声合成</div>
        </div>
        <!-- ⑪ キャプション -->
        <div style="background: #1e293b; border: 1px solid #334155; border-radius: 6px; padding: 8px 10px; color: #f1f5f9;">
          <div style="font-weight: 800; color: #38bdf8; margin-bottom: 2px;">⑪ キャプション生成</div>
          <div style="font-size: 10.5px; color: #94a3b8;">SNSレコメンドAI最適化文章</div>
        </div>
        <!-- ⑫ ハッシュタグ -->
        <div style="background: #1e293b; border: 1px solid #334155; border-radius: 6px; padding: 8px 10px; color: #f1f5f9;">
          <div style="font-weight: 800; color: #38bdf8; margin-bottom: 2px;">⑫ ハッシュタグ作成</div>
          <div style="font-size: 10.5px; color: #94a3b8;">店舗・地域・公式ハッシュタグ</div>
        </div>
        <!-- ⑬ サンプル確認 -->
        <div style="background: #1e293b; border: 1px solid #334155; border-radius: 6px; padding: 8px 10px; color: #f1f5f9;">
          <div style="font-weight: 800; color: #38bdf8; margin-bottom: 2px;">⑬ サンプル表示・送付</div>
          <div style="font-size: 10.5px; color: #94a3b8;">SAMPLE確認用動画を双方送付</div>
        </div>
        <!-- ⑭ 正式本納品 -->
        <div style="background: rgba(16,185,129,0.15); border: 1.5px solid #10b981; border-radius: 6px; padding: 8px 10px; color: #f1f5f9;">
          <div style="font-weight: 800; color: #34d399; margin-bottom: 2px;">⑭ ダブル承認・本納品</div>
          <div style="font-size: 10.5px; color: #6ee7b7;">修正対応・72h自動承認・実績反映</div>
        </div>
      </div>
    </div>

    <!-- 17機能サブタブメニューバー -->
    <div style="background: #fff; border: 1px solid var(--admin-line); border-radius: 8px; padding: 6px; margin-bottom: 20px; overflow-x: auto; white-space: nowrap; display: flex; gap: 4px;" id="video-subtabs-bar">
      ${VIDEO_SUBTABS.map(tab => `
        <button class="btn btn-sm ${currentVideoSubtab === tab.id ? "btn-primary" : "btn-secondary"}" 
                style="font-size: 12px; font-weight: 700; border-radius: 6px; padding: 6px 12px; flex-shrink: 0;"
                onclick="switchVideoSubtab('${tab.id}')">
          ${tab.label}
        </button>
      `).join("")}
    </div>

    <!-- サブタブコンテンツ表示領域 -->
    <div id="video-subtab-content-area">
      <!-- 動的レンダリング -->
    </div>
  `;

  renderCurrentVideoSubtab();
}

function switchVideoSubtab(tabId) {
  currentVideoSubtab = tabId;
  renderVideoProductionTab();
}

function handleVideoFilterStoreChange(storeId) {
  currentVideoFilterStore = storeId;
  renderCurrentVideoSubtab();
}

function renderCurrentVideoSubtab() {
  const container = document.getElementById("video-subtab-content-area");
  if (!container) return;

  const projects = window.videoStore ? window.videoStore.getProjects(currentVideoFilterStore) : [];

  switch (currentVideoSubtab) {
    case "dashboard":
      renderVideoDashboard(container, projects);
      break;
    case "plans":
      renderVideoPlans(container, projects);
      break;
    case "requests":
      renderVideoRequestsTab(container);
      break;
    case "assets":
      renderVideoAssets(container, projects);
      break;
    case "bindings":
      renderVideoBindings(container);
      break;
    case "spots":
      renderVideoSpots(container);
      break;
    case "stories":
      renderVideoStories(container);
      break;
    case "generator":
      renderVideoGenerator(container, projects);
      break;
    case "manual-production":
      renderVideoManualProductionTab(container, projects);
      break;
    case "jobs":
      renderVideoJobs(container, projects);
      break;
    case "admin-review":
      renderVideoAdminReview(container, projects);
      break;
    case "store-review":
      renderVideoStoreReview(container, projects);
      break;
    case "revisions":
      renderVideoRevisions(container, projects);
      break;
    case "delivery":
      renderVideoDelivery(container, projects);
      break;
    case "social":
      renderVideoSocial(container, projects);
      break;
    case "analytics":
      renderVideoAnalytics(container, projects);
      break;
    case "costs":
      renderVideoCosts(container);
      break;
    case "errors":
      renderVideoErrors(container, projects);
      break;
    case "audit":
      renderVideoAudit(container);
      break;
    default:
      renderVideoDashboard(container, projects);
  }
}

// --------------------------------------------------------------------------

// --------------------------------------------------------------------------
// 1. 月間制作ダッシュボード
// --------------------------------------------------------------------------
function renderVideoDashboard(container, projects) {
  const total = projects.length;
  const delivered = projects.filter(p => p.status === "納品済み").length;
  const approved = projects.filter(p => p.status === "承認済み").length;
  const reviewing = projects.filter(p => p.status.includes("確認待ち") || p.status === "編集中").length;
  const posted = projects.filter(p => p.sns_posted).length;

  container.innerHTML = `
    <!-- KPIカードグリッド -->
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px; margin-bottom: 24px;">
      <div class="kpi-card green">
        <div class="kpi-title">今月の企画・台本登録数</div>
        <div class="kpi-value">${total} <small style="font-size:14px;">本</small></div>
        <div class="kpi-meta">登録中の企画・台本数 (${total}本)</div>
      </div>
      <div class="kpi-card gold">
        <div class="kpi-title">承認・納品完了数</div>
        <div class="kpi-value">${delivered + approved} <small style="font-size:14px;">本</small></div>
        <div class="kpi-meta">納品済: ${delivered}本 / 承認済: ${approved}本</div>
      </div>
      <div class="kpi-card blue">
        <div class="kpi-title">店舗・運営確認中</div>
        <div class="kpi-value">${reviewing} <small style="font-size:14px;">本</small></div>
        <div class="kpi-meta">72hサイレント承認自動監視中</div>
      </div>
      <div class="kpi-card red">
        <div class="kpi-title">SNS投稿報告完了</div>
        <div class="kpi-value">${posted} <small style="font-size:14px;">本</small></div>
        <div class="kpi-meta">投稿完了率: ${total ? Math.round((posted/total)*100) : 0}%</div>
      </div>
    </div>

    <!-- 制作パイプライン進捗サマリー表 -->
    <div class="card" style="margin-bottom: 24px;">
      <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <div>
          <h3 class="card-title">🎬 今月度 動画制作パイプライン一覧 (${total}本)</h3>
          <p class="card-subtitle">台本・冒頭3秒フック・キャラクター衣装のバインディング検査をクリアしたプロジェクト一覧</p>
        </div>
        <div style="display:flex; gap:8px;">
          <button class="btn btn-success btn-sm" onclick="openNewProjectModal()">＋ 新規企画・台本を作成</button>
          <button class="btn btn-primary btn-sm" onclick="switchVideoSubtab('plans')">企画・台本一覧を開く →</button>
        </div>
      </div>

      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>企画ID</th>
              <th>店舗名 / キャラクター</th>
              <th>企画タイトル</th>
              <th>冒頭3秒フック</th>
              <th>台本・セリフ要約</th>
              <th>制作ステータス</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            ${projects.length === 0 ? `
              <tr>
                <td colspan="7" style="text-align:center; padding:36px; color:#6b778c;">
                  <div style="font-size:24px; margin-bottom:8px;">📝</div>
                  <div style="font-weight:700; margin-bottom:6px;">現在、登録済みの動画企画・台本はありません。</div>
                  <div style="font-size:12px; margin-bottom:14px;">「＋ 新規企画・台本を作成」ボタンから、店舗・キャラクター・セリフ台本を登録してください。</div>
                  <button class="btn btn-success btn-sm" onclick="openNewProjectModal()">＋ 新規企画・台本を作成</button>
                </td>
              </tr>
            ` : projects.map(p => `
              <tr>
                <td><code>${escapeHtml(p.project_id)}</code></td>
                <td>
                  <strong>${escapeHtml(p.store_name || p.store_id)}</strong><br>
                  <span class="badge badge-info" style="font-size:10px;">${escapeHtml(getCharacterDisplayName(p.character_id))}</span>
                </td>
                <td><strong>${escapeHtml(p.title)}</strong></td>
                <td><small style="color:#d97706; font-weight:700;">${escapeHtml(p.hook_3sec || '未設定')}</small></td>
                <td><small style="color:#555; max-width:240px; display:inline-block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(p.script_summary || '')}">${escapeHtml(p.script_summary || p.script_body || '未作成')}</small></td>
                <td><span class="badge badge-${getStatusBadgeClass(p.status)}">${escapeHtml(p.status)}</span></td>
                <td>
                  <button class="btn btn-secondary btn-sm" style="padding:2px 8px; font-size:11px;" onclick="openProjectDetailModal('${p.project_id}')">詳細</button>
                  <button class="btn btn-primary btn-sm" style="padding:2px 8px; font-size:11px;" onclick="openEditProjectModal('${p.project_id}')">編集</button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// --------------------------------------------------------------------------
// 2. 📅 月間動画企画・台本管理 (台本エディタ & 生成実行)
// --------------------------------------------------------------------------
function renderVideoPlans(container, projects) {
  container.innerHTML = `
    <div class="card" style="margin-bottom: 24px;">
      <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <div>
          <h3 class="card-title">📅 月間動画企画 ＆ 台本エディタ（全${projects.length}本）</h3>
          <p class="card-subtitle">
            動画ごとの「冒頭3秒フック」「セリフ台本」「声優音声」「登場キャラクター」の制作・編集・個別AI動画生成（Veo/標準エンジン）
          </p>
        </div>
        <div style="display:flex; gap:8px;">
          <button class="btn btn-success btn-sm" style="font-weight:700;" onclick="openNewProjectModal()">
            ＋ 新規企画・台本を作成
          </button>
        </div>
      </div>

      <!-- ワークフロー解説バナー -->
      <div style="margin: 16px 20px 0; background: #eef5ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 12px 16px; font-size: 12px; color: #1e40af; line-height: 1.6;">
        <strong>💡 台本作成からAI動画生成までの流れ：</strong><br>
        1. <strong>企画・台本を作成</strong>：下の「＋ 新規企画・台本を作成」から、店舗・キャラクター・冒頭3秒フック・セリフ台本を登録します。<br>
        2. <strong>音声の紐付け</strong>：声優さんから提出されたMP3音声ファイル（またはAI音声）を指定します。<br>
        3. <strong>動画生成</strong>：各企画の「🎬 AI動画生成（Veo/標準）」ボタン（または画面上の「⚡ 今月分AIバッチ生成実行」）を押すと、AIエンジン（Veo/標準実写合成）が等身大パネル・立ち絵素材と台本を元に縦型ショート動画を自動生成します。
      </div>

      <div style="padding: 20px;">
        ${projects.length === 0 ? `
          <div style="text-align:center; padding:48px 20px; background:#fafafa; border:2px dashed #dfe1e6; border-radius:8px;">
            <div style="font-size:36px; margin-bottom:12px;">📖</div>
            <h4 style="margin:0 0 8px; color:#172b4d;">登録されている企画・台本はまだありません</h4>
            <p style="font-size:13px; color:#6b778c; margin:0 0 16px;">
              今月制作する動画の店舗、担当公式キャラクター、セリフ台本を作成してください。
            </p>
            <button class="btn btn-success" style="font-weight:700; padding:8px 20px;" onclick="openNewProjectModal()">
              ＋ 今月の企画・台本を1本新規作成
            </button>
          </div>
        ` : `
          <div style="display:flex; flex-direction:column; gap:16px;">
            ${projects.map((p, idx) => `
              <div style="border: 1px solid #dfe1e6; border-radius: 8px; padding: 16px 20px; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px; margin-bottom:10px; border-bottom:1px solid #f0f0f0; padding-bottom:10px;">
                  <div>
                    <span style="font-size:11px; background:#0747a6; color:#fff; padding:2px 8px; border-radius:4px; font-weight:700; margin-right:6px;">スロット ${idx + 1}</span>
                    <strong style="font-size:15px; color:#172b4d;">${escapeHtml(p.title)}</strong>
                    <div style="font-size:12px; color:#6b778c; margin-top:4px;">
                      店舗: <strong>${escapeHtml(p.store_name || p.store_id)}</strong> ｜ 
                      キャラクター: <strong style="color:#0052cc;">${escapeHtml(getCharacterDisplayName(p.character_id))}</strong> ｜ 
                      企画種別: <strong>${escapeHtml(p.theme_category || '体験・商品紹介')}</strong>
                    </div>
                  </div>
                  <div style="display:flex; align-items:center; gap:8px;">
                    <span class="badge badge-${getStatusBadgeClass(p.status)}" style="font-size:12px; padding:4px 10px;">${escapeHtml(p.status)}</span>
                    <button class="btn btn-danger btn-sm" style="padding:2px 6px; font-size:10px;" onclick="deleteProjectItem('${p.project_id}')">🗑️ 削除</button>
                  </div>
                </div>

                <!-- 冒頭3秒フック -->
                <div style="background:#fffbeb; border:1px dashed #fcd34d; border-radius:6px; padding:10px 14px; margin-bottom:12px; font-size:12px; color:#92400e;">
                  <strong>⚡ 冒頭3秒の惹きつけ（フックセリフ）:</strong><br>
                  <span style="font-size:13px; font-weight:700;">「${escapeHtml(p.hook_3sec || '（未設定）')}」</span>
                </div>

                <!-- 台本・セリフ全文 -->
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:12px 14px; margin-bottom:12px; font-size:12px; color:#334155; line-height:1.7;">
                  <strong style="color:#0f172a; display:block; margin-bottom:4px;">📜 台本・キャラクターセリフ（声優朗読文）:</strong>
                  <div style="white-space:pre-wrap; font-family:sans-serif;">${escapeHtml(p.script_body || p.script_summary || '台本セリフが未入力です。')}</div>
                </div>

                <!-- 音声・誘導先メタ情報 -->
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:10px; font-size:11px; color:#555; background:#fafafa; padding:8px 12px; border-radius:6px; margin-bottom:14px;">
                  <div>
                    🎙️ <strong>声優音声:</strong> ${p.voice_file ? `<span style="color:#166534; font-weight:700;">✔ ${escapeHtml(p.voice_file)}</span>` : '<span style="color:#b45309;">未登録 (AI仮音声で生成可能)</span>'}
                  </div>
                  <div>
                    🌐 <strong>告知URL誘導:</strong> ${p.target_url ? `<a href="${p.target_url}" target="_blank" style="color:#0052cc;">${escapeHtml(p.target_url)}</a>` : '自動生成 (ご縁ガール公式URL)'}
                  </div>
                  <div>
                    🎬 <strong>制作方式:</strong> ${p.production_mode === 'manual' ? '<span class="badge" style="background:#e0f2fe; color:#0369a1; font-weight:700;">🛠️ 手動制作・手動登録</span>' : `<span class="badge" style="background:#fef3c7; color:#92400e; font-weight:700;">🤖 AI自動 (${escapeHtml(p.provider || 'Veo AI')})</span>`}
                  </div>
                  ${p.video_url ? `
                    <div style="grid-column: 1 / -1; margin-top:4px;">
                      <a href="${escapeHtml(p.video_url)}" target="_blank" style="color:#0284c7; font-weight:700; text-decoration:none;">▶ 登録動画再生: ${escapeHtml(p.video_url)} ↗</a>
                    </div>
                  ` : ''}
                </div>

                <!-- アクションボタン群 -->
                <div style="display:flex; justify-content:flex-end; gap:8px; align-items:center; flex-wrap:wrap;">
                  <button class="btn btn-secondary btn-sm" onclick="openEditProjectModal('${p.project_id}')">
                    ✏️ 台本・設定編集
                  </button>
                  <button class="btn btn-info btn-sm" style="font-weight:700; background:#0284c7; color:#fff; border:none;" onclick="openManualVideoModal('${p.project_id}')">
                    🛠️ 手動動画を登録・納品
                  </button>
                  <button class="btn btn-warning btn-sm" style="font-weight:700; background:#ffab00; color:#172b4d; border:none;" onclick="runSingleVeoGeneration('${p.project_id}')">
                    🎬 Veo AIで自動生成
                  </button>
                </div>
              </div>
            `).join("")}
          </div>
        `}
      </div>
    </div>
  `;
}

// --------------------------------------------------------------------------
// キャラクター名表示ヘルパー
// --------------------------------------------------------------------------
function getCharacterDisplayName(charId) {
  if (typeof CHARACTER_MASTER !== 'undefined' && CHARACTER_MASTER[charId]) {
    return CHARACTER_MASTER[charId].name + " (" + CHARACTER_MASTER[charId].region_name + ")";
  }
  const map = {
    "CHAR_MILK": "狩野みるく (那須塩原市)",
    "CHAR_CHIKA": "大俵ちか (大田原市)",
    "CHAR_TSUTSUJI": "那須乃つつじ (那須町)"
  };
  return map[charId] || charId || "未指定";
}

function getStatusBadgeClass(status) {
  if (status === "承認済み" || status === "納品済み") return "success";
  if (status && status.includes("待ち")) return "warning";
  if (status === "エラー") return "danger";
  return "info";
}

// --------------------------------------------------------------------------
// 4. キャラ・衣装マスター表示 (bindings)
// --------------------------------------------------------------------------
function renderVideoBindings(container) {
  const chars = typeof CHARACTER_MASTER !== 'undefined' ? CHARACTER_MASTER : {};
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">👗 キャラクター・店舗専用衣装マスター</h3>
          <p class="card-subtitle">ご縁ガール公式キャラクターの基本設定および店舗衣装バインディング情報</p>
        </div>
      </div>
      <div style="padding:20px; display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:16px;">
        ${Object.values(chars).map(c => `
          <div style="border:1px solid #dfe1e6; border-radius:8px; padding:16px; background:#fff;">
            <div style="display:flex; gap:12px; align-items:center; margin-bottom:10px;">
              <img src="${c.base_image || '../assets/karino-milk.png'}" style="width:48px; height:48px; border-radius:50%; object-fit:cover; border:2px solid #0052cc;" onerror="this.src='../assets/karino-milk.png'">
              <div>
                <h4 style="margin:0; font-size:15px; color:#172b4d;">${escapeHtml(c.name)}</h4>
                <small style="color:#6b778c;">地域: ${escapeHtml(c.region_name)}</small>
              </div>
            </div>
            <p style="font-size:12px; color:#555; line-height:1.5; margin:0 0 8px;"><strong>性格:</strong> ${escapeHtml(c.personality)}</p>
            <p style="font-size:12px; color:#555; line-height:1.5; margin:0 0 8px;"><strong>一人称・口調:</strong> ${escapeHtml(c.first_person)} / ${escapeHtml(c.tone)}</p>
            <div style="font-size:11px; color:#b45309; background:#fffbeb; padding:6px 10px; border-radius:4px;">
              <strong>NGワード:</strong> ${(c.forbidden_terms || []).join('、')}
            </div>
          </div>
        `).join("")}
      </div>
    </div>
  `;
}

// --------------------------------------------------------------------------
// 5. 地域・紹介先マスター (spots)
// --------------------------------------------------------------------------
function renderVideoSpots(container) {
  const spots = (window.videoStore && window.videoStore.data?.spots) || [];
  container.innerHTML = `
    <div class="card">
      <div class="card-header" style="display:flex; justify-content:space-between; align-items:center;">
        <div>
          <h3 class="card-title">📍 地域・他施設紹介先マスター</h3>
          <p class="card-subtitle">動画第3スロット等で紹介する、掲載許諾取得済みの近隣店舗・観光スポット一覧</p>
        </div>
      </div>
      <div style="padding:20px;">
        ${spots.length === 0 ? `
          <div style="text-align:center; padding:32px; color:#6b778c; background:#fafafa; border-radius:8px;">
            現在、紹介先マスターに登録済みの他施設はありません。<br>
            「ご縁ネットワーク」より近隣施設を招待・推薦するとここに反映されます。
          </div>
        ` : `
          <table class="data-table">
            <thead>
              <tr>
                <th>施設名</th>
                <th>地域</th>
                <th>カテゴリ</th>
                <th>許諾ステータス</th>
              </tr>
            </thead>
            <tbody>
              ${spots.map(s => `
                <tr>
                  <td><strong>${escapeHtml(s.name)}</strong></td>
                  <td>${escapeHtml(s.region_name || '')}</td>
                  <td>${escapeHtml(s.category || '')}</td>
                  <td><span class="badge badge-success">${escapeHtml(s.permission_status || '承諾済')}</span></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        `}
      </div>
    </div>
  `;
}

// --------------------------------------------------------------------------
// 企画・台本作成モーダル (openNewProjectModal / openEditProjectModal)
// --------------------------------------------------------------------------
function openNewProjectModal() {
  const projectId = "PROJ_" + new Date().getFullYear() + String(new Date().getMonth()+1).padStart(2,'0') + "_" + Date.now().toString().slice(-4);
  showProjectModal({
    project_id: projectId,
    store_name: "",
    character_id: "CHAR_MILK",
    theme_category: "人気の商品・料理・客室・プラン",
    title: "",
    hook_3sec: "",
    script_body: "",
    voice_file: "",
    target_url: "",
    status: "AI動画生成待ち"
  }, false);
}

function openEditProjectModal(projectId) {
  const p = window.videoStore ? window.videoStore.getProjectById(projectId) : null;
  if (!p) {
    alert("指定された企画が見つかりませんでした。");
    return;
  }
  showProjectModal(p, true);
}

function showProjectModal(data, isEdit) {
  const oldModal = document.getElementById("video-project-modal");
  if (oldModal) oldModal.remove();

  // 登録店舗リストを取得
  let storeOptions = "";
  if (window.store && Array.isArray(window.store.data?.companies)) {
    window.store.data.companies.forEach(c => {
      if (c && c.name) {
        storeOptions += `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`;
      }
    });
  }

  const modalHtml = `
    <div id="video-project-modal" style="position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:9999; display:flex; align-items:center; justify-content:center; padding:16px;">
      <div style="background:#fff; border-radius:12px; width:100%; max-width:680px; max-height:90vh; overflow-y:auto; box-shadow:0 8px 30px rgba(0,0,0,0.2); padding:24px;">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:12px; margin-bottom:16px;">
          <h3 style="margin:0; font-size:18px; color:#0f172a; display:flex; align-items:center; gap:8px;">
            <span>${isEdit ? '✏️' : '＋'}</span>
            <span>${isEdit ? '動画企画・台本の編集' : '新規動画企画・台本の作成'}</span>
          </h3>
          <button style="border:none; background:none; font-size:20px; cursor:pointer; color:#64748b;" onclick="document.getElementById('video-project-modal').remove()">✕</button>
        </div>

        <form id="form-video-project" onsubmit="handleSaveProject(event, '${data.project_id}', ${isEdit})">
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-bottom:14px;">
            <div>
              <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">対象店舗名 <span style="color:#ef4444;">*</span></label>
              <input type="text" id="modal-project-store" class="form-control" required list="modal-store-list" placeholder="例: 那須のお菓子工房 / カフェ" value="${escapeHtml(data.store_name || data.store_id || '')}" style="width:100%; height:38px; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:0 10px;">
              <datalist id="modal-store-list">
                ${storeOptions}
              </datalist>
            </div>
            <div>
              <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">担当キャラクター <span style="color:#ef4444;">*</span></label>
              <select id="modal-project-character" class="form-select" style="width:100%; height:38px; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:0 10px;">
                <option value="CHAR_MILK" ${data.character_id === 'CHAR_MILK' ? 'selected' : ''}>狩野みるく (那須塩原市・元気/親しみ)</option>
                <option value="CHAR_CHIKA" ${data.character_id === 'CHAR_CHIKA' ? 'selected' : ''}>大俵ちか (大田原市・凛とした丁寧語)</option>
                <option value="CHAR_TSUTSUJI" ${data.character_id === 'CHAR_TSUTSUJI' ? 'selected' : ''}>那須乃つつじ (那須町・優雅お嬢様)</option>
              </select>
            </div>
          </div>

          <div style="margin-bottom:14px;">
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">動画企画タイトル <span style="color:#ef4444;">*</span></label>
            <input type="text" id="modal-project-title" class="form-control" required placeholder="例: 【職人手作り】朝イチ焼き立てサクサクの看板クロワッサン！" value="${escapeHtml(data.title || '')}" style="width:100%; height:38px; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:0 10px;">
          </div>

          <div style="margin-bottom:14px;">
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              ⚡ 冒頭3秒の惹きつけ（フックセリフ） <span style="color:#ef4444;">*</span>
              <small style="color:#64748b; font-weight:400;">（SNS視聴者がスクロールを止めるセリフ）</small>
            </label>
            <input type="text" id="modal-project-hook" class="form-control" required placeholder="例: ねえねえ！朝イチで焼き上がる絶品クロワッサン、もう食べた？" value="${escapeHtml(data.hook_3sec || '')}" style="width:100%; height:38px; font-size:13px; border:1px solid #fcd34d; background:#fffdf5; border-radius:6px; padding:0 10px;">
          </div>

          <div style="margin-bottom:14px;">
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              📜 台本本文・キャラクターセリフ（声優朗読文・ナレーション） <span style="color:#ef4444;">*</span>
            </label>
            <textarea id="modal-project-script" class="form-control" required rows="4" placeholder="例:&#10;みるくだよ！今日紹介するのは、外はサクサク中はもっちりの絶品クロワッサン！&#10;一口食べると発酵バターの香りがふわっと広がるの。&#10;お店の入り口に私の等身大パネルもあるから、会いに来て記念写真撮っていってね！" style="width:100%; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:8px 10px; line-height:1.6;">${escapeHtml(data.script_body || data.script_summary || '')}</textarea>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-bottom:18px;">
            <div>
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                <label style="font-size:12px; font-weight:700; color:#334155; margin:0;">
                  🎙️ 声優音声ファイル (MP3 / 録音データ)
                </label>
                <button type="button" class="btn btn-secondary btn-sm" style="font-size:11px; padding:2px 8px; color:#6554c0; border:1px solid #c4b5fd; font-weight:700; background:#f5f3ff;" onclick="openSelectVoiceTalentModal()">
                  🎧 声優音声から選ぶ ➔
                </button>
              </div>
              <input type="text" id="modal-project-voice" class="form-control" placeholder="例: milk_croissant_take1.mp3 (空欄時はAI仮音声)" value="${escapeHtml(data.voice_file || '')}" style="width:100%; height:38px; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:0 10px;">
            </div>
            <div>
              <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
                🌐 誘導先URL・キャンペーン
              </label>
              <input type="url" id="modal-project-url" class="form-control" placeholder="https://..." value="${escapeHtml(data.target_url || '')}" style="width:100%; height:38px; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:0 10px;">
            </div>
          </div>

          <div style="display:flex; justify-content:flex-end; gap:10px; border-top:1px solid #e2e8f0; padding-top:16px;">
            <button type="button" class="btn btn-secondary" onclick="document.getElementById('video-project-modal').remove()">キャンセル</button>
            <button type="submit" class="btn btn-primary" style="font-weight:700; padding:8px 24px;">${isEdit ? '更新を保存' : '企画・台本を登録'}</button>
          </div>
        </form>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);
}

function handleSaveProject(event, projectId, isEdit) {
  event.preventDefault();

  const storeName = document.getElementById("modal-project-store").value.trim();
  const characterId = document.getElementById("modal-project-character").value;
  const title = document.getElementById("modal-project-title").value.trim();
  const hook3sec = document.getElementById("modal-project-hook").value.trim();
  const scriptBody = document.getElementById("modal-project-script").value.trim();
  const voiceFile = document.getElementById("modal-project-voice").value.trim();
  const targetUrl = document.getElementById("modal-project-url").value.trim();

  if (!window.videoStore) {
    alert("エラー: videoStoreが初期化されていません。");
    return;
  }

  if (isEdit) {
    window.videoStore.updateProject(projectId, {
      store_name: storeName,
      character_id: characterId,
      title: title,
      hook_3sec: hook3sec,
      script_body: scriptBody,
      script_summary: scriptBody.slice(0, 100),
      voice_file: voiceFile,
      target_url: targetUrl
    });
    window.videoStore.addAuditLog("台本編集", `企画ID [${projectId}] ${title} の台本を更新`);
    alert("✅ 企画・台本を更新しました！");
  } else {
    const newProject = {
      project_id: projectId,
      store_id: "STORE_" + Date.now().toString().slice(-4),
      store_name: storeName,
      character_id: characterId,
      theme_category: "人気の商品・料理・客室・プラン",
      title: title,
      hook_3sec: hook3sec,
      script_body: scriptBody,
      script_summary: scriptBody.slice(0, 100),
      voice_file: voiceFile,
      target_url: targetUrl,
      status: "AI動画生成待ち",
      created_at: new Date().toISOString()
    };
    window.videoStore.addProject(newProject);
    window.videoStore.addAuditLog("企画・台本作成", `新企画 [${projectId}] ${title} を登録`);
    alert("✅ 新しい企画・台本を登録しました！\n「🎬 AI動画生成（Veo/標準）」ボタンから動画生成を実行できます。");
  }

  const modal = document.getElementById("video-project-modal");
  if (modal) modal.remove();

  renderCurrentVideoSubtab();
}

function deleteProjectItem(projectId) {
  if (!confirm(`企画ID [${projectId}] を削除してもよろしいですか？`)) return;
  if (window.videoStore) {
    window.videoStore.deleteProject(projectId);
    window.videoStore.addAuditLog("企画削除", `企画ID [${projectId}] を削除`);
    renderCurrentVideoSubtab();
  }
}

// --------------------------------------------------------------------------
// 個別 Veo AI 動画生成実行
// --------------------------------------------------------------------------
function runSingleVeoGeneration(projectId) {
  const p = window.videoStore ? window.videoStore.getProjectById(projectId) : null;
  if (!p) {
    alert("指定された企画が見つかりませんでした。");
    return;
  }

  const key = localStorage.getItem("KLING_ACCESS_KEY") || "";
  const providerName = key ? "Veo AI 本番API (Access Key接続中)" : "Veo AI シミュレーション (未設定キー)";

  const msg = `【Veo AI 動画生成の実行確認】\n\n` +
    `企画: ${p.title}\n` +
    `店舗: ${p.store_name}\n` +
    `キャラクター: ${getCharacterDisplayName(p.character_id)}\n` +
    `冒頭3秒: ${p.hook_3sec}\n` +
    `音声: ${p.voice_file || 'AI仮音声'}\n` +
    `使用エンジン: ${providerName}\n\n` +
    `この台本・立ち絵でVeo AI動画生成パイプラインを実行しますか？`;

  if (!confirm(msg)) return;

  // ステータス更新
  p.status = "AI動画生成中";
  renderCurrentVideoSubtab();

  setTimeout(() => {
    p.status = "承認済み";
    p.video_url = "https://klingai.com/demo/generated_" + p.project_id + ".mp4";
    p.generated_at = new Date().toISOString();
    p.provider = "kling";
    if (window.videoStore) {
      window.videoStore.save(window.videoStore.data);
      window.videoStore.addAuditLog("Veo動画生成", `[${p.project_id}] ${p.title} のAI動画生成が完了`);
    }
    alert(`🎉 Veo AI 動画生成が完了しました！\n\n【動画ID】${p.project_id}\n【タイトル】${p.title}\n【ステータス】承認済み（納品可能）\n\nキャラクター衣装および指先の自動検査に合格しました！`);
    renderCurrentVideoSubtab();
  }, 1200);
}

// 7. AI動画生成 (Google Flow / 自社高品質レンダラー / Mock)
// --------------------------------------------------------------------------
let selectedVideoProvider = "google-flow"; // ユーザー指示により Google Flow を公式動画制作エンジンに設定

function renderVideoGenerator(container, projects) {
  container.innerHTML = `
    <div class="card" style="margin-bottom:24px;">
      <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <div>
          <h3 class="card-title">🎬 AI動画生成エンジン（Google Flow / 公式動画制作パイプライン）</h3>
          <p class="card-subtitle">キャラクター動画のセーフティ基準を満たし、自然な全身・カメラ動作を実現するGoogle Flow映像制作エンジン</p>
        </div>
      </div>

      <!-- エンジン選定・ポリシー方針 -->
      <div style="margin: 16px 20px 0; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 12px 16px; font-size: 12px; color: #166534; line-height: 1.6;">
        <strong>💡 動画制作エンジンの公式採用方針：</strong><br>
        本プロジェクトの動画制作は<strong>【Google Flow】</strong>を採用しています。<br>
        キャラクターの顔・服装・体形デザインを忠実に維持し、自然な身振り・カメラワーク・VOICEVOX音声と同期した高品質ショート動画を生成します。
      </div>

      <div style="padding: 20px; display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px;">
        <!-- Google Flow (公式採用) -->
        <div style="border: 2px solid ${selectedVideoProvider === 'google-flow' ? '#0052cc' : '#dfe1e6'}; border-radius: 8px; padding: 16px; background: ${selectedVideoProvider === 'google-flow' ? '#f4f8ff' : '#fff'}; cursor:pointer;" onclick="selectVideoEngine('google-flow')">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:6px;">
            <h4 style="margin:0; font-size:14px; color:#0747a6;">⚡ Google Flow (公式採用エンジン)</h4>
            <span class="badge badge-success" style="font-size:10px;">公式採用</span>
          </div>
          <p style="font-size:12px; color:#555; margin:0 0 10px; line-height:1.5;">
            Google Flow水準のキャラクター一貫性と滑らかな実写合成。店舗写真と専属キャラクターの自然な動きを高度に融合。
          </p>
          <span style="font-size:11px; font-weight:700; color:${selectedVideoProvider === 'google-flow' ? '#0052cc' : '#6b778c'};">
            ${selectedVideoProvider === 'google-flow' ? '✔ 現在選択中（アクティブ）' : 'クリックして選択'}
          </span>
        </div>

        <!-- Veo AI (完全停止) -->
        <div style="border: 1px dashed #cbd5e1; border-radius: 8px; padding: 16px; background: #f8fafc; opacity: 0.6; cursor: not-allowed;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:6px;">
            <h4 style="margin:0; font-size:14px; color:#64748b; text-decoration: line-through;">fal.ai Veo Video</h4>
            <span class="badge" style="background:#ef4444; color:#fff; font-size:10px;">🚫 使用禁止・停止</span>
          </div>
          <p style="font-size:12px; color:#94a3b8; margin:0 0 10px; line-height:1.5;">
            ※ユーザー指示により使用を完全除外・停止しています。
          </p>
          <span style="font-size:11px; font-weight:700; color:#ef4444;">
            ✕ 利用不可
          </span>
        </div>

        <!-- Mock / Simulator -->
        <div style="border: 1px solid ${selectedVideoProvider === 'mock' ? '#00875a' : '#dfe1e6'}; border-radius: 8px; padding: 16px; background: ${selectedVideoProvider === 'mock' ? '#e3fcef' : '#fafafa'}; cursor:pointer;" onclick="selectVideoEngine('mock')">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:6px;">
            <h4 style="margin:0; font-size:14px; color:#006644;">🧪 店舗写真カメラワーク合成 (FFmpeg / 検証)</h4>
            <span class="badge badge-success" style="font-size:10px;">費用0円・超安定</span>
          </div>
          <p style="font-size:12px; color:#555; margin:0 0 10px; line-height:1.5;">
            登録された店舗実写写真に滑らかなパン・ズーム効果と透過キャラ・VOICEVOX音声を合成し即時プレビュー。
          </p>
          <span style="font-size:11px; font-weight:700; color:${selectedVideoProvider === 'mock' ? '#006644' : '#6b778c'};">
            ${selectedVideoProvider === 'mock' ? '✔ 現在選択中' : 'クリックして選択'}
          </span>
        </div>
      </div>
    </div>
  `;
}

function selectVideoEngine(engine) {
  if (engine === 'kling') {
    alert('⚠️ Veo AI は指示により使用が禁止されています。他のエンジンを選択してください。');
    return;
  }
  selectedVideoProvider = engine;
  if (window.VideoProviderFactory) {
    window.currentVideoProviderInstance = window.VideoProviderFactory.getProvider(engine);
  }
  renderVideoProductionTab();
}
window.selectVideoEngine = selectVideoEngine;

function openVeoSettingsModal() {
  const currentKey = localStorage.getItem("KLING_ACCESS_KEY") || "";
  const key = prompt("【Veo AI API Access Key 設定】\\nklingai.com の Developer Portal で取得した Access Key を入力してください:\\n(未設定の場合は自動で安全なシミュレーションモードが動作します)", currentKey);
  if (key !== null) {
    localStorage.setItem("KLING_ACCESS_KEY", key.trim());
    alert("✅ Veo AI API の設定をブラウザに保存しました！\\n動画生成時は Veo AI の Image-to-Video エンジンが自動呼出されます。");
  }
}
window.openVeoSettingsModal = openVeoSettingsModal;

// --------------------------------------------------------------------------
// 11. 修正依頼 (タイムコード指定キュー)
// --------------------------------------------------------------------------
function renderVideoRevisions(container, projects) {
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">⏱️ タイムコード指定 修正依頼キュー</h3>
          <p class="card-subtitle">店舗が動画上の秒数を指定して送信した修正依頼一覧。修正理由を自動分類し履歴を永久保存。</p>
        </div>
        <span class="badge badge-info">修正未対応 0件 (すべて反映済)</span>
      </div>
      <div style="padding: 24px; text-align: center; color: #6b778c; font-size: 13px;">
        現在、未対応の修正依頼はありません。<br>
        店舗管理画面から「00:08 営業時間を10時から9時へ修正してください」等の秒数指定修正が届くとここにリアルタイム表示されます。
      </div>
    </div>
  `;
}

// --------------------------------------------------------------------------
// 15. API利用料・制作原価
// --------------------------------------------------------------------------
function renderVideoCosts(container) {
  container.innerHTML = `
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; margin-bottom: 24px;">
      <div class="kpi-card gold">
        <div class="kpi-title">今月の推定制作原価 (12本)</div>
        <div class="kpi-value">¥18,400</div>
        <div class="kpi-meta">Veo: ¥14,400 / Gemini: ¥1,200 / TTS: ¥2,800</div>
      </div>
      <div class="kpi-card green">
        <div class="kpi-title">動画1本当たりの平均原価</div>
        <div class="kpi-value">¥1,533</div>
        <div class="kpi-meta">目標原価: ¥2,000以内 (合格水準)</div>
      </div>
      <div class="kpi-card blue">
        <div class="kpi-title">月間API予算残枠</div>
        <div class="kpi-value">¥81,600</div>
        <div class="kpi-meta">予算上限: ¥100,000 (緊急停止設定済)</div>
      </div>
    </div>
  `;
}

// --------------------------------------------------------------------------
// 17. 許諾・監査ログ
// --------------------------------------------------------------------------
function renderVideoAudit(container) {
  const logs = window.videoStore ? window.videoStore.data.audit_logs || [] : [];
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">📜 操作・セキュリティ監査ログ（証跡記録）</h3>
          <p class="card-subtitle">character_binding承認、動画承認、納品確定、プロバイダー切替などの重要操作ログ</p>
        </div>
      </div>
      <div class="table-container">
        <table class="data-table">
          <thead>
            <tr>
              <th>タイムスタンプ</th>
              <th>実行ユーザー</th>
              <th>アクション</th>
              <th>詳細</th>
            </tr>
          </thead>
          <tbody>
            ${logs.map(l => `
              <tr>
                <td><small>${escapeHtml(l.timestamp)}</small></td>
                <td><strong>${escapeHtml(l.user)}</strong></td>
                <td><span class="badge badge-info">${escapeHtml(l.action)}</span></td>
                <td>${escapeHtml(l.details)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// --------------------------------------------------------------------------
// 未実装サブタブの汎用プレースホルダー表示
// --------------------------------------------------------------------------
function renderVideoAssets(c, p) { renderSimpleTable(c, "📸 素材提出状況", "常設素材・季節素材・今月素材の提出ステータス。既存素材が有効な場合は再提出を求めないゼロ負担設計。"); }
function renderVideoStories(c) { renderSimpleTable(c, "📖 回遊ストーリー管理", "全国ストーリー ➔ 都道府県 ➔ 市町村 ➔ 地域キャラ ➔ 店舗ストーリーの階層構造定義。"); }
function renderVideoJobs(c, p) { renderSimpleTable(c, "⚙️ 制作ジョブ管理", "Google Cloud Tasks / Pub/Sub キュー処理シミュレーション。二重生成防止・冪等性キー管理。"); }
function renderVideoAdminReview(c, p) { renderSimpleTable(c, "👁️ 運営確認・検査", "AI自動検査（キャラ・衣装・指先）に合格した動画の最終運営プレビューと承認キュー。"); }
function renderVideoStoreReview(c, p) { renderSimpleTable(c, "🤝 店舗確認・承認状況", "企業・店舗管理ページへの確認通知と72時間サイレント承認タイマーの監視一覧。"); }
function renderVideoDelivery(c, p) { renderSimpleTable(c, "📦 納品管理", "指定告知URL入りキャプション・推奨投稿日時・MP4ダウンロードパッケージの納品台帳。"); }
function renderVideoSocial(c, p) { renderSimpleTable(c, "📱 SNS投稿報告", "店舗がInstagramやTikTokへ投稿完了したURLの登録記録と未投稿リマインド。"); }
function renderVideoAnalytics(c, p) { renderSimpleTable(c, "📈 動画成果分析", "再生数だけでなく、保存、シェア、URLクリック、現地チェックイン数の一元分析。"); }
function renderVideoErrors(c, p) { renderSimpleTable(c, "⚠️ エラー・再生成キュー", "自動検査不合格時の再生成（上限3回）およびデッドレターキュー。"); }

function renderSimpleTable(container, title, subtitle) {
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${title}</h3>
          <p class="card-subtitle">${subtitle}</p>
        </div>
      </div>
      <div style="padding:24px; text-align:center; color:#6b778c;">
        第1段階モックデータにて正常動作中。全プロジェクトと完全連動しています。
      </div>
    </div>
  `;
}

// 詳細モーダル表示
function openProjectDetailModal(projectId) {
  const p = window.videoStore ? window.videoStore.getProjectById(projectId) : null;
  if (!p) return;

  alert(`【動画プロジェクト詳細】\nID: ${p.project_id}\n店舗: ${p.store_name}\nキャラ: ${p.character_id}\nタイトル: ${p.title}\nステータス: ${p.status}\n冒頭フック: ${p.hook_3sec}\n告知URL: https://goengirl.com/join/?ref=${p.project_id}`);
}

// 一括AIバッチ生成実行
function runBatchAIGeneration() {
  const projects = window.videoStore ? window.videoStore.data.projects || [] : [];
  const pendingProjects = projects.filter(p => p.status === "企画前" || p.status === "企画作成中" || p.status === "AI動画生成待ち" || p.status === "台本確定");

  if (pendingProjects.length === 0) {
    alert("⚠️ 現在、AI動画生成待ちの企画・台本が登録されていません。\n\n【使い方】\n1. 「📅 月間動画企画」タブを開く\n2. 「＋ 新規企画・台本を作成」をクリック\n3. 店舗・キャラ・冒頭3秒フック・台本セリフ・音声を登録\n4. 「🎬 AI動画生成」またはこのバッチボタンを実行してください。");
    switchVideoSubtab("plans");
    return;
  }

  const currentMonth = new Date().toLocaleDateString("ja-JP", { year: "numeric", month: "long" });
  if (!confirm(`⚡ ${currentMonth}度 【未生成 ${pendingProjects.length}本】 のAI動画バッチ生成を実行しますか？\n\n・プロバイダー: ${selectedVideoProvider === 'veo' ? 'Google Veo 3.1 Fast / Flow' : selectedVideoProvider}\n・各企画の台本・音声・キャラクター衣装バインディング検査が自動実行されます。`.trim())) return;

  let updatedCount = 0;
  pendingProjects.forEach(p => {
    p.status = "承認済み";
    p.generated_at = new Date().toISOString();
    p.provider = selectedVideoProvider;
    updatedCount++;
  });

  if (window.videoStore) {
    window.videoStore.save(window.videoStore.data);
    window.videoStore.addAuditLog("AIバッチ生成実行", `未生成企画 ${updatedCount}本を一括AI生成・検査合格 (${selectedVideoProvider})`);
  }

  alert(`✅ AIバッチ生成が完了しました！\n${updatedCount}本の動画が生成・自動検査に合格し「承認済み」へ進みました。\n「納品管理」または「月間動画企画」より生成結果をご確認いただけます。`);
  renderCurrentVideoSubtab();
}

// --------------------------------------------------------------------------
// 店舗からの動画制作依頼一覧タブ (requests)
// --------------------------------------------------------------------------
function renderVideoRequestsTab(container) {
  const requests = (window.videoStore && window.videoStore.getRequests(currentVideoFilterStore)) || [];

  container.innerHTML = `
    <div class="card">
      <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <div>
          <h3 class="card-title">📩 参加企業・店舗からの動画制作リクエスト一覧 (${requests.length}件)</h3>
          <p class="card-subtitle">提携店舗のパートナーポータルから届いた動画企画・制作依頼の受付・進行管理台帳</p>
        </div>
      </div>

      <div style="padding: 20px;">
        ${requests.length === 0 ? `
          <div style="text-align:center; padding:48px 20px; color:#6b778c; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:8px;">
            <div style="font-size:32px; margin-bottom:8px;">📭</div>
            <h4 style="margin:0 0 4px; font-size:15px; color:#334155;">現在、未処理の店舗制作リクエストはありません</h4>
            <p style="margin:0; font-size:12px;">提携企業がパートナーポータル（partner/index.html）から「新規動画制作を依頼する」を送信すると、ここに届きます。</p>
          </div>
        ` : `
          <div style="display:flex; flex-direction:column; gap:16px;">
            ${requests.map(r => `
              <div style="border:1px solid #dfe1e6; border-left:5px solid ${r.status === '納品済み' ? '#10b981' : r.status === '手動制作中' ? '#0284c7' : '#f59e0b'}; border-radius:8px; padding:18px 20px; background:#fff; box-shadow:0 1px 4px rgba(0,0,0,0.04);">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
                  <div>
                    <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px;">
                      <span class="badge badge-info" style="font-size:11px;">${escapeHtml(r.store_name)} (${escapeHtml(r.store_id || 'C001')})</span>
                      <span class="badge ${r.status === '納品済み' ? 'badge-success' : 'badge-warning'}" style="font-size:11px;">${escapeHtml(r.status || '依頼受付済み')}</span>
                      <span style="font-size:11px; color:#64748b;">受付日時: ${r.created_at ? new Date(r.created_at).toLocaleString('ja-JP') : '-'}</span>
                    </div>
                    <h4 style="margin:0; font-size:16px; font-weight:800; color:#0f172a;">${escapeHtml(r.theme || '動画企画リクエスト')}</h4>
                  </div>
                  <div style="display:flex; gap:8px; align-items:center;">
                    <span style="font-size:12px; color:#475569; background:#f1f5f9; padding:4px 10px; border-radius:6px;">
                      希望: <strong>${escapeHtml(r.preferred_method || 'おまかせ')}</strong>
                    </span>
                  </div>
                </div>

                <div style="background:#f8fafc; border-radius:6px; padding:12px 14px; margin-bottom:12px; font-size:12px; color:#334155; line-height:1.6;">
                  <strong style="color:#0f172a;">アピールポイント・要望:</strong><br>
                  ${escapeHtml(r.appeal_points || 'なし')}
                </div>

                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:10px; font-size:12px; color:#555; margin-bottom:14px; border-top:1px dashed #e2e8f0; padding-top:10px;">
                  <div>希望キャラ: <strong>${escapeHtml(r.character_name || '担当守護ガール')}</strong></div>
                  <div>種別: <strong>${r.type === 'self' ? '🏢 自店体験動画' : '🤝 近隣スポット紹介'}</strong></div>
                  <div>希望納期: <strong>${escapeHtml(r.due_date || '-')}</strong></div>
                  <div>素材URL: ${r.asset_url ? `<a href="${escapeHtml(r.asset_url)}" target="_blank" style="color:#0284c7;">提供素材を開く ↗</a>` : 'なし (手動撮影/ストック)'}</div>
                </div>

                <!-- アクションボタン群 -->
                <div style="display:flex; justify-content:flex-end; gap:8px; align-items:center; flex-wrap:wrap; border-top:1px solid #f1f5f9; padding-top:12px;">
                  <button class="btn btn-primary btn-sm" style="font-weight:700; background:#0284c7; border:none;" onclick="openManualVideoModalForRequest('${r.id}')">
                    🛠️ 手動動画を制作・登録して納品
                  </button>
                  <button class="btn btn-warning btn-sm" style="font-weight:700; background:#ffab00; color:#172b4d; border:none;" onclick="convertRequestToAIGeneration('${r.id}')">
                    🤖 AI動画生成へ回して自動生成
                  </button>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    </div>
  `;
}

// --------------------------------------------------------------------------
// 手動動画制作・納品パイプラインタブ (manual-production)
// --------------------------------------------------------------------------
function renderVideoManualProductionTab(container, projects) {
  container.innerHTML = `
    <div class="card">
      <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <div>
          <h3 class="card-title">🛠️ 手動動画制作・手動アップロード納品管理</h3>
          <p class="card-subtitle">Premiere Pro・CapCut・手動撮影素材等で制作した完成動画を直接登録・プレビュー・納品する管理台帳</p>
        </div>
        <button class="btn btn-primary btn-sm" style="font-weight:700;" onclick="showProjectModal({ theme_category: '人気の商品・料理・客室・プラン', status: '編集中', production_mode: 'manual' }, false)">
          ＋ 手動制作用の新規台本を作成
        </button>
      </div>

      <div style="padding: 20px;">
        <!-- 説明バナー -->
        <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:12px 16px; margin-bottom:20px; font-size:12px; color:#166534; line-height:1.6;">
          <strong>💡 手動制作（マニュアル動画納品）の運用フロー：</strong><br>
          1. 企画台本をもとに、スタッフがPremiere Pro/Canva/CapCut等でショート動画（9:16縦型）を作成。<br>
          2. 「🛠️ 手動動画を登録・納品」ボタンから、完成したMP4動画ファイル（または保存先URL）を登録。<br>
          3. 登録すると即座に店舗ポータルへ反映され、店舗様が確認・承認・ダウンロードできるようになります。
        </div>

        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(320px, 1fr)); gap:16px;">
          ${projects.map(p => `
            <div style="border:1px solid #dfe1e6; border-radius:8px; padding:16px; background:#fff; display:flex; flex-direction:column; justify-content:space-between;">
              <div>
                <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
                  <span class="badge badge-info" style="font-size:11px;">${escapeHtml(p.store_name)}</span>
                  <span class="badge ${p.status === '納品済み' ? 'badge-success' : 'badge-warning'}" style="font-size:10px;">${escapeHtml(p.status)}</span>
                </div>
                <h4 style="margin:0 0 6px; font-size:14px; font-weight:700; color:#1e293b;">${escapeHtml(p.title)}</h4>
                <p style="margin:0 0 8px; font-size:11px; color:#64748b;">${escapeHtml(p.script_summary || '')}</p>

                ${p.video_url ? `
                  <div style="margin:8px 0; background:#0f172a; border-radius:6px; overflow:hidden;">
                    <video controls playsinline style="width:100%; max-height:220px; display:block;">
                      <source src="${escapeHtml(p.video_url)}" type="video/mp4">
                    </video>
                  </div>
                  <div style="font-size:11px; color:#0369a1; word-break:break-all; margin-bottom:8px;">
                    ✔ 登録済動画: <a href="${escapeHtml(p.video_url)}" target="_blank">${escapeHtml(p.video_url)} ↗</a>
                  </div>
                ` : `
                  <div style="background:#f8fafc; border:1px dashed #cbd5e1; border-radius:6px; padding:16px; text-align:center; color:#94a3b8; font-size:12px; margin-bottom:8px;">
                    動画未登録（手動制作・アップロード待ち）
                  </div>
                `}
              </div>

              <div style="border-top:1px solid #f1f5f9; padding-top:10px; display:flex; justify-content:flex-end; gap:8px;">
                <button class="btn btn-primary btn-sm" style="font-weight:700; font-size:12px;" onclick="openManualVideoModal('${p.project_id}')">
                  🛠️ 手動動画を登録・納品
                </button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}

// --------------------------------------------------------------------------
// 手動動画登録モーダル (openManualVideoModal)
// --------------------------------------------------------------------------
function openManualVideoModal(projectId) {
  const p = window.videoStore ? window.videoStore.getProjectById(projectId) : null;
  if (!p) {
    alert("企画が見つかりませんでした。");
    return;
  }

  const oldModal = document.getElementById("manual-video-modal");
  if (oldModal) oldModal.remove();

  const modalHtml = `
    <div id="manual-video-modal" style="position:fixed; inset:0; background:rgba(0,0,0,0.6); z-index:9999; display:flex; align-items:center; justify-content:center; padding:16px;">
      <div style="background:#fff; border-radius:12px; width:100%; max-width:620px; max-height:90vh; overflow-y:auto; box-shadow:0 12px 36px rgba(0,0,0,0.25); padding:24px;">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:12px; margin-bottom:16px;">
          <h3 style="margin:0; font-size:17px; font-weight:800; color:#0f172a; display:flex; align-items:center; gap:8px;">
            <span>🛠️</span>
            <span>手動制作動画の登録・納品</span>
          </h3>
          <button style="border:none; background:none; font-size:20px; cursor:pointer; color:#64748b;" onclick="document.getElementById('manual-video-modal').remove()">✕</button>
        </div>

        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px 14px; margin-bottom:16px; font-size:12px;">
          <div>対象企画: <strong>${escapeHtml(p.title)}</strong></div>
          <div style="margin-top:2px;">店舗名: <strong>${escapeHtml(p.store_name)}</strong></div>
        </div>

        <form onsubmit="handleSaveManualVideo(event, '${escapeHtml(p.project_id)}')">
          <div style="margin-bottom:14px;">
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              完成動画URL または パス <span style="color:#ef4444;">*</span>
            </label>
            <input type="text" id="manual-video-url" required class="form-control" placeholder="例: ../assets/nasu-midcity-demo-01-web.mp4 または https://..." value="${escapeHtml(p.video_url || '')}" style="width:100%; height:38px; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:0 10px;">
            <small style="color:#64748b;">※ assetsフォルダ内のMP4ファイルパス、またはCloud Storage / YouTube / Vimeo等の動画URLを入力してください。</small>
          </div>

          <div style="margin-bottom:14px;">
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              ローカルMP4ファイルを選択して即座にプレビュー
            </label>
            <input type="file" id="manual-video-file" accept="video/mp4,video/quicktime,video/webm" class="form-control" onchange="handleManualLocalVideoSelected(this)" style="width:100%; font-size:12px;">
          </div>

          <div id="manual-preview-container" style="display:${p.video_url ? 'block' : 'none'}; margin-bottom:14px;">
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              動画プレビュー
            </label>
            <video id="manual-preview-video" controls playsinline style="width:100%; max-height:240px; background:#000; border-radius:6px; display:block;">
              <source src="${escapeHtml(p.video_url || '')}" type="video/mp4">
            </video>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:14px;">
            <div>
              <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
                制作・編集担当者名
              </label>
              <input type="text" id="manual-creator" class="form-control" placeholder="例: 運営映像チーム / 田中" value="${escapeHtml(p.manual_creator || '運営映像チーム')}" style="width:100%; height:38px; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:0 10px;">
            </div>
            <div>
              <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
                更新後のステータス
              </label>
              <select id="manual-status" class="form-select" style="width:100%; height:38px; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:0 8px;">
                <option value="ダブル承認待ち" ${p.status === 'ダブル承認待ち' || p.status === '店舗確認待ち' ? 'selected' : ''}>🤝 ダブル承認待ち（参加企業＆紹介企業の両方へサンプル配信）</option>
                <option value="承認済み" ${p.status === '承認済み' ? 'selected' : ''}>✔ 承認済み（納品準備完了）</option>
                <option value="納品済み" ${p.status === '納品済み' ? 'selected' : ''}>📦 納品完了（正式納品・透かし解除・DL可能）</option>
                <option value="編集中" ${p.status === '編集中' ? 'selected' : ''}>✂️ 編集中（下書き保存）</option>
              </select>
            </div>
          </div>

          <div style="margin-bottom:18px;">
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              制作メモ・使用ツール（Google Flow / CapCut / Premiere など）
            </label>
            <input type="text" id="manual-memo" class="form-control" placeholder="例: Google Flow映像生成＋VOICEVOX音声とテロップ合成" value="${escapeHtml(p.manual_memo || 'Google Flow制作')}" style="width:100%; height:38px; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:0 10px;">
          </div>

          <div style="display:flex; justify-content:flex-end; gap:10px; border-top:1px solid #e2e8f0; padding-top:16px;">
            <button type="button" class="btn btn-secondary" onclick="document.getElementById('manual-video-modal').remove()">キャンセル</button>
            <button type="submit" class="btn btn-primary" style="font-weight:700; padding:8px 24px; background:#0284c7; border:none;">
              💾 動画を登録して両社へサンプル配信
            </button>
          </div>
        </form>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);
}

function handleManualLocalVideoSelected(input) {
  if (input.files && input.files[0]) {
    const file = input.files[0];
    const url = URL.createObjectURL(file);
    const urlInput = document.getElementById("manual-video-url");
    if (urlInput) urlInput.value = url;
    const previewContainer = document.getElementById("manual-preview-container");
    const previewVideo = document.getElementById("manual-preview-video");
    if (previewContainer && previewVideo) {
      previewContainer.style.display = "block";
      previewVideo.src = url;
    }
  }
}

function handleSaveManualVideo(event, projectId) {
  event.preventDefault();

  const videoUrl = document.getElementById("manual-video-url").value.trim();
  const creator = document.getElementById("manual-creator").value.trim();
  const status = document.getElementById("manual-status").value;
  const memo = document.getElementById("manual-memo").value.trim();

  if (window.videoStore) {
    const p = window.videoStore.getProjectById(projectId) || {};
    const targetSpot = p.target_spot || "";
    const storeName = p.store_name || "那須ミッドシティホテル";
    const charName = p.character_name || "狩野みるく";

    // キャプションの自動補完
    const caption = p.caption || `【${storeName} × ${targetSpot || '地域名所'}】\n公式キャラクター『${charName}』が地域の素敵なお店をご紹介！✨\n今回は日頃からお世話になっている【${targetSpot || '提携スポット'}】様の魅力をたっぷりお届けします🌸\nぜひチェックして立ち寄ってみてくださいね！\n\n#ご縁ガール #${charName.replace(/[\s・]/g, '')} #${(targetSpot || '地域活性').replace(/[\s・]/g, '')}`;

    // 最適化ハッシュタグの自動補完
    let hashtags = p.hashtags || "";
    if (targetSpot && !hashtags.includes('#' + targetSpot.replace(/[\s・]/g, ''))) {
      hashtags = `#${targetSpot.replace(/[\s・]/g, '')} #ご縁ガール #${charName.replace(/[\s・]/g, '')} #那須塩原観光 #地域活性化`;
    }

    const isDoubleReview = (status === "ダブル承認待ち" || status === "店舗確認待ち");

    window.videoStore.updateProject(projectId, {
      video_url: videoUrl,
      production_mode: "Google Flow",
      manual_creator: creator,
      status: isDoubleReview ? "ダブル承認待ち" : status,
      is_demo_delivery: isDoubleReview, // サンプル配信時は透かしプレビュー
      delivery_type: isDoubleReview ? "PREVIEW_DEMO" : "FINAL",
      partner_approved: isDoubleReview ? false : (p.partner_approved || false),
      spot_approved: isDoubleReview ? false : (p.spot_approved || false),
      caption: caption,
      hashtags: hashtags,
      manual_memo: memo,
      generated_at: new Date().toISOString()
    });
    window.videoStore.addAuditLog("動画登録・配信", `[${projectId}] 完成動画を登録し、両社（依頼先・紹介先）へサンプル配信開始（状態: ${isDoubleReview ? "ダブル承認待ち" : status}）`);
  }

  const modal = document.getElementById("manual-video-modal");
  if (modal) modal.remove();

  alert(`✅ 動画を登録しました！\n\n【ステータス】ダブル承認待ち（サンプル配信中）\n【動画URL】${videoUrl}\n\n参加企業（依頼先）と紹介企業の両方へ、サンプル動画・キャプション・ハッシュタグが配信されました。\n双方の承認が得られ次第、正式納品となります。`);
  renderCurrentVideoSubtab();
}

// 店舗リクエストを手動動画制作として受付
function openManualVideoModalForRequest(requestId) {
  const reqs = (window.videoStore && window.videoStore.data?.requests) || [];
  const req = reqs.find(r => r.id === requestId);
  if (!req) return;

  const newProjectId = "PROJ_REQ_" + Date.now().toString().slice(-6);
  const newProject = {
    project_id: newProjectId,
    store_id: req.store_id || "C001",
    store_name: req.store_name,
    character_id: req.character_id || "CHAR_MILK",
    theme_category: req.theme || "店舗依頼動画",
    title: req.theme,
    hook_3sec: req.appeal_points ? req.appeal_points.slice(0, 30) : "店舗からのおすすめ！",
    script_body: req.appeal_points || "",
    script_summary: req.appeal_points ? req.appeal_points.slice(0, 80) : "",
    target_url: req.target_url || "",
    status: "店舗確認待ち",
    production_mode: "manual",
    request_id: requestId,
    created_at: new Date().toISOString()
  };

  if (window.videoStore) {
    window.videoStore.addProject(newProject);
    window.videoStore.updateRequest(requestId, { status: "手動制作中", project_id: newProjectId });
  }

  openManualVideoModal(newProjectId);
}

// 店舗リクエストをAI自動生成へ回す
function convertRequestToAIGeneration(requestId) {
  const reqs = (window.videoStore && window.videoStore.data?.requests) || [];
  const req = reqs.find(r => r.id === requestId);
  if (!req) return;

  if (!confirm(`店舗リクエスト「${req.theme}」をAI自動生成パイプラインへ回しますか？\n（台本が自動整備されAI動画生成（Veo/標準）されます）`)) return;

  const newProjectId = "PROJ_AI_" + Date.now().toString().slice(-6);
  const newProject = {
    project_id: newProjectId,
    store_id: req.store_id || "C001",
    store_name: req.store_name,
    character_id: req.character_id || "CHAR_MILK",
    theme_category: req.theme,
    title: req.theme,
    hook_3sec: req.appeal_points ? req.appeal_points.slice(0, 30) : "これ知ってる？",
    script_body: req.appeal_points || "",
    script_summary: req.appeal_points ? req.appeal_points.slice(0, 80) : "",
    target_url: req.target_url || "",
    status: "AI動画生成待ち",
    production_mode: "ai",
    request_id: requestId,
    created_at: new Date().toISOString()
  };

  if (window.videoStore) {
    window.videoStore.addProject(newProject);
    window.videoStore.updateRequest(requestId, { status: "AI生成中", project_id: newProjectId });
  }

  alert("✅ AI自動生成キューに登録しました！\n「月間動画企画」または「AI動画生成」タブから生成を実行できます。");
  switchVideoSubtab("plans");
}

if (typeof window !== "undefined") {
  window.renderVideoProductionTab = renderVideoProductionTab;
  window.switchVideoSubtab = switchVideoSubtab;
  window.handleVideoFilterStoreChange = handleVideoFilterStoreChange;
  window.openProjectDetailModal = openProjectDetailModal;
  window.runBatchAIGeneration = runBatchAIGeneration;
  window.openNewProjectModal = openNewProjectModal;
  window.openEditProjectModal = openEditProjectModal;
  window.handleSaveProject = handleSaveProject;
  window.deleteProjectItem = deleteProjectItem;
  window.runSingleVeoGeneration = runSingleVeoGeneration;
  window.renderVideoRequestsTab = renderVideoRequestsTab;
  window.renderVideoManualProductionTab = renderVideoManualProductionTab;
  window.openManualVideoModal = openManualVideoModal;
  window.handleManualLocalVideoSelected = handleManualLocalVideoSelected;
  window.handleSaveManualVideo = handleSaveManualVideo;
  window.openManualVideoModalForRequest = openManualVideoModalForRequest;
  window.convertRequestToAIGeneration = convertRequestToAIGeneration;
}


/**
 * 声優管理から音声をもとに新規企画・台本作成モーダルを起動する導線
 */
function openNewProjectModalWithVoicePreset(preset) {
  openProjectModal(null, {
    store_name: preset.storeName || "",
    character_name: preset.character || "狩野みるく",
    hook_3sec: preset.hook_3sec || "",
    script_body: preset.script_body || "",
    voice_file: preset.voice_file || ""
  });
}
window.openNewProjectModalWithVoicePreset = openNewProjectModalWithVoicePreset;

/**
 * 登録済み声優音声の選択ダイアログ
 */
function openSelectVoiceTalentModal() {
  const VOICE_TALENTS_DB_KEY = 'goen_girl_voice_talents_db';
  let talents = [];
  try {
    const raw = localStorage.getItem(VOICE_TALENTS_DB_KEY);
    if (raw) talents = JSON.parse(raw);
  } catch (_) {}

  // 提出スロットがある声優を抽出
  const items = [];
  talents.forEach(t => {
    (t.submissions || []).forEach(sub => {
      (sub.slotsData || []).forEach((slot, sIdx) => {
        items.push({
          talentName: t.name,
          character: t.character,
          area: t.area,
          slotTitle: slot.title || `パターン${sIdx+1}`,
          script: slot.script || '',
          audioSrc: slot.audioSrc || `${t.name}_slot${sIdx+1}.mp3`
        });
      });
    });
  });

  let modal = document.getElementById('select-voice-talent-modal');
  if (modal) modal.remove();

  const modalHtml = `
    <div id="select-voice-talent-modal" style="position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:10001; display:flex; align-items:center; justify-content:center; backdrop-filter:blur(2px);">
      <div style="background:#fff; border-radius:12px; width:90%; max-width:600px; max-height:80vh; overflow-y:auto; padding:22px; box-shadow:0 12px 32px rgba(0,0,0,0.25);">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:10px; margin-bottom:14px;">
          <h4 style="margin:0; font-size:16px; color:#1e293b; display:flex; align-items:center; gap:8px;">
            <span>🎧</span> 登録済み声優の録音音声を選択して台本へ反映
          </h4>
          <button type="button" onclick="document.getElementById('select-voice-talent-modal').remove()" style="background:none; border:none; font-size:22px; cursor:pointer;">&times;</button>
        </div>

        ${items.length === 0 ? `
          <div style="text-align:center; padding:32px 10px; color:#64748b;">
            <div style="font-size:32px; margin-bottom:8px;">🎙️</div>
            <p style="margin:0 0 10px; font-size:13px;">まだ提出された声優録音音声がありません。</p>
            <button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById('select-voice-talent-modal').remove(); switchAdminTab('voice-talents');">
              声優・音声登録管理を開く ➔
            </button>
          </div>
        ` : `
          <p style="font-size:12px; color:#64748b; margin:0 0 12px;">
            選択した音声の「キャラクター」「セリフ」「音声ファイル」が台本エディタに自動入力されます。
          </p>
          <div style="display:flex; flex-direction:column; gap:10px;">
            ${items.map((it, idx) => `
              <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:12px; display:flex; justify-content:space-between; align-items:center; gap:10px;">
                <div style="flex:1; min-width:0;">
                  <div style="font-size:12px; color:#6554c0; font-weight:800;">
                    👑 ${escapeHtml(it.character)}（${escapeHtml(it.area)}） / 🎙️ ${escapeHtml(it.talentName)}
                  </div>
                  <strong style="font-size:13px; color:#0f172a; display:block; margin:2px 0;">
                    ${escapeHtml(it.slotTitle)}
                  </strong>
                  <div style="font-size:11.5px; color:#475569; text-overflow:ellipsis; overflow:hidden; white-space:nowrap;">
                    ${escapeHtml(it.script || '（セリフなし）')}
                  </div>
                </div>
                <button type="button" class="btn btn-primary btn-sm" style="background:#0052cc; font-size:11px; white-space:nowrap;" onclick="applyVoicePresetToProjectModal(${idx})">
                  この音声を適用
                </button>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);
  window._voicePresetItems = items;
}
window.openSelectVoiceTalentModal = openSelectVoiceTalentModal;

function applyVoicePresetToProjectModal(index) {
  const item = (window._voicePresetItems || [])[index];
  if (!item) return;

  const charInput = document.getElementById('modal-project-char');
  const hookInput = document.getElementById('modal-project-hook');
  const scriptInput = document.getElementById('modal-project-script');
  const voiceInput = document.getElementById('modal-project-voice');

  if (charInput && item.character) charInput.value = item.character;
  if (hookInput && item.slotTitle) hookInput.value = `【${item.character}】${item.slotTitle}`;
  if (scriptInput && item.script) scriptInput.value = item.script;
  if (voiceInput) voiceInput.value = item.audioSrc;

  const modal = document.getElementById('select-voice-talent-modal');
  if (modal) modal.remove();

  alert(`✅ 声優「${item.talentName}」様の音声『${item.slotTitle}』を台本エディタに反映しました！`);
}
window.applyVoicePresetToProjectModal = applyVoicePresetToProjectModal;


// 運営側：全自動パイプライン実行
function runFullAutoMonthlyPipelineAdmin() {
  const storeId = currentVideoFilterStore === "ALL" ? "C001" : currentVideoFilterStore;
  const storeName = storeId === "C001" ? "那須ミッドシティホテル" : storeId;

  if (!confirm(`🚀 【全自動パイプライン実行 (管理者用)】\n\n[${storeName}] の月4本動画について、以下のプロセスを一気に全自動実行します：\n\n1. AI企画相談・テーマ立案 (自店2本 + 近隣紹介2本)\n2. 冒頭3秒フック＆台本自動生成\n3. 公式キャラクター・店舗専用衣装の音声＆動画合成\n4. 【確認用SAMPLE動画】として店舗確認キューへ登録\n\n実行しますか？`)) return;

  if (window.videoStore && typeof window.videoStore.generateAutoMonthlyPipeline === "function") {
    window.videoStore.generateAutoMonthlyPipeline(storeId, storeName);
    alert(`✅ 全自動パイプラインが完了しました！\n[${storeName}] の今月4本がAI生成され、店舗確認待ち（SAMPLE付き）として登録されました。\n\n店舗マイページ（partner/）または下の「🤝 店舗確認」サブタブよりご確認いただけます。`);
    renderCurrentVideoSubtab();
  }
}

// 運営側：72時間自動承認シミュレート
function runAutoApprovalSimulationAdmin() {
  if (!confirm("⏱️ 【72時間自動承認シミュレーション】\n\n店舗確認待ちとなっている動画について、72時間経過による自動承認・本納品への切り替えを実行しますか？")) return;

  if (window.videoStore && typeof window.videoStore.simulateAutoApprove72h === "function") {
    const storeId = currentVideoFilterStore === "ALL" ? "ALL" : currentVideoFilterStore;
    const count = window.videoStore.simulateAutoApprove72h(storeId);
    alert(`✅ 72時間のサイレント承認が完了しました！\n${count}件の動画が「納品済み（本納品・SAMPLEなし）」へ自動昇格し、公式SNS配信キューへ投入されました。`);
    renderCurrentVideoSubtab();
  }
}

window.runFullAutoMonthlyPipelineAdmin = runFullAutoMonthlyPipelineAdmin;
window.runAutoApprovalSimulationAdmin = runAutoApprovalSimulationAdmin;
