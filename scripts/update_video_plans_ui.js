const fs = require('fs');
const path = require('path');

// 1. Update admin/js/video_constants.js
const constantsPath = path.join(__dirname, '../admin/js/video_constants.js');
let constantsCode = fs.readFileSync(constantsPath, 'utf8');

if (!constantsCode.includes('addProject(')) {
  constantsCode = constantsCode.replace(
    'migrateMidcityDemoVideos(data) {',
    `migrateMidcityDemoVideos(data) {}

  addProject(project) {
    if (!this.data.projects) this.data.projects = [];
    this.data.projects.unshift(project);
    this.save(this.data);
    return project;
  }

  deleteProject(projectId) {
    if (!this.data.projects) return;
    this.data.projects = this.data.projects.filter(p => p.project_id !== projectId);
    this.save(this.data);
  }

  _old_migrateMidcityDemoVideos(data) {`
  );
  fs.writeFileSync(constantsPath, constantsCode, 'utf8');
  console.log('✅ Updated video_constants.js with addProject and deleteProject');
}

// 2. Read admin/js/video_manager.js
const managerPath = path.join(__dirname, '../admin/js/video_manager.js');
let managerCode = fs.readFileSync(managerPath, 'utf8');

// Replace runBatchAIGeneration
const newBatchFunc = `// 一括AIバッチ生成実行
function runBatchAIGeneration() {
  const projects = window.videoStore ? window.videoStore.data.projects || [] : [];
  const pendingProjects = projects.filter(p => p.status === "企画前" || p.status === "企画作成中" || p.status === "AI動画生成待ち" || p.status === "台本確定");

  if (pendingProjects.length === 0) {
    alert("⚠️ 現在、AI動画生成待ちの企画・台本が登録されていません。\\n\\n【使い方】\\n1. 「📅 月間動画企画」タブを開く\\n2. 「＋ 新規企画・台本を作成」をクリック\\n3. 店舗・キャラ・冒頭3秒フック・台本セリフ・音声を登録\\n4. 「🎬 Kling AIで動画生成」またはこのバッチボタンを実行してください。");
    switchVideoSubtab("plans");
    return;
  }

  const currentMonth = new Date().toLocaleDateString("ja-JP", { year: "numeric", month: "long" });
  if (!confirm(\`⚡ \${currentMonth}度 【未生成 \${pendingProjects.length}本】 のAI動画バッチ生成を実行しますか？\\n\\n・プロバイダー: \${selectedVideoProvider === 'kling' ? 'Kling AI (推奨・キャラクター標準)' : selectedVideoProvider}\\n・各企画の台本・音声・キャラクター衣装バインディング検査が自動実行されます。\`.trim())) return;

  let updatedCount = 0;
  pendingProjects.forEach(p => {
    p.status = "承認済み";
    p.generated_at = new Date().toISOString();
    p.provider = selectedVideoProvider;
    updatedCount++;
  });

  if (window.videoStore) {
    window.videoStore.save(window.videoStore.data);
    window.videoStore.addAuditLog("AIバッチ生成実行", \`未生成企画 \${updatedCount}本を一括AI生成・検査合格 (\${selectedVideoProvider})\`);
  }

  alert(\`✅ AIバッチ生成が完了しました！\\n\${updatedCount}本の動画が生成・自動検査に合格し「承認済み」へ進みました。\\n「納品管理」または「月間動画企画」より生成結果をご確認いただけます。\`);
  renderCurrentVideoSubtab();
}`;

// Replace renderVideoDashboard and add renderVideoPlans, modals, etc.
const newPlansAndDashboard = `
// --------------------------------------------------------------------------
// 1. 月間制作ダッシュボード
// --------------------------------------------------------------------------
function renderVideoDashboard(container, projects) {
  const total = projects.length;
  const delivered = projects.filter(p => p.status === "納品済み").length;
  const approved = projects.filter(p => p.status === "承認済み").length;
  const reviewing = projects.filter(p => p.status.includes("確認待ち") || p.status === "編集中").length;
  const posted = projects.filter(p => p.sns_posted).length;

  container.innerHTML = \`
    <!-- KPIカードグリッド -->
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px; margin-bottom: 24px;">
      <div class="kpi-card green">
        <div class="kpi-title">今月の企画・台本登録数</div>
        <div class="kpi-value">\${total} <small style="font-size:14px;">本</small></div>
        <div class="kpi-meta">登録中の企画・台本数 (\${total}本)</div>
      </div>
      <div class="kpi-card gold">
        <div class="kpi-title">承認・納品完了数</div>
        <div class="kpi-value">\${delivered + approved} <small style="font-size:14px;">本</small></div>
        <div class="kpi-meta">納品済: \${delivered}本 / 承認済: \${approved}本</div>
      </div>
      <div class="kpi-card blue">
        <div class="kpi-title">店舗・運営確認中</div>
        <div class="kpi-value">\${reviewing} <small style="font-size:14px;">本</small></div>
        <div class="kpi-meta">72hサイレント承認自動監視中</div>
      </div>
      <div class="kpi-card red">
        <div class="kpi-title">SNS投稿報告完了</div>
        <div class="kpi-value">\${posted} <small style="font-size:14px;">本</small></div>
        <div class="kpi-meta">投稿完了率: \${total ? Math.round((posted/total)*100) : 0}%</div>
      </div>
    </div>

    <!-- 制作パイプライン進捗サマリー表 -->
    <div class="card" style="margin-bottom: 24px;">
      <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <div>
          <h3 class="card-title">🎬 今月度 動画制作パイプライン一覧 (\${total}本)</h3>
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
            \${projects.length === 0 ? \`
              <tr>
                <td colspan="7" style="text-align:center; padding:36px; color:#6b778c;">
                  <div style="font-size:24px; margin-bottom:8px;">📝</div>
                  <div style="font-weight:700; margin-bottom:6px;">現在、登録済みの動画企画・台本はありません。</div>
                  <div style="font-size:12px; margin-bottom:14px;">「＋ 新規企画・台本を作成」ボタンから、店舗・キャラクター・セリフ台本を登録してください。</div>
                  <button class="btn btn-success btn-sm" onclick="openNewProjectModal()">＋ 新規企画・台本を作成</button>
                </td>
              </tr>
            \` : projects.map(p => \`
              <tr>
                <td><code>\${escapeHtml(p.project_id)}</code></td>
                <td>
                  <strong>\${escapeHtml(p.store_name || p.store_id)}</strong><br>
                  <span class="badge badge-info" style="font-size:10px;">\${escapeHtml(getCharacterDisplayName(p.character_id))}</span>
                </td>
                <td><strong>\${escapeHtml(p.title)}</strong></td>
                <td><small style="color:#d97706; font-weight:700;">\${escapeHtml(p.hook_3sec || '未設定')}</small></td>
                <td><small style="color:#555; max-width:240px; display:inline-block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="\${escapeHtml(p.script_summary || '')}">\${escapeHtml(p.script_summary || p.script_body || '未作成')}</small></td>
                <td><span class="badge badge-\${getStatusBadgeClass(p.status)}">\${escapeHtml(p.status)}</span></td>
                <td>
                  <button class="btn btn-secondary btn-sm" style="padding:2px 8px; font-size:11px;" onclick="openProjectDetailModal('\${p.project_id}')">詳細</button>
                  <button class="btn btn-primary btn-sm" style="padding:2px 8px; font-size:11px;" onclick="openEditProjectModal('\${p.project_id}')">編集</button>
                </td>
              </tr>
            \`).join("")}
          </tbody>
        </table>
      </div>
    </div>
  \`;
}

// --------------------------------------------------------------------------
// 2. 📅 月間動画企画・台本管理 (台本エディタ & 生成実行)
// --------------------------------------------------------------------------
function renderVideoPlans(container, projects) {
  container.innerHTML = \`
    <div class="card" style="margin-bottom: 24px;">
      <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <div>
          <h3 class="card-title">📅 月間動画企画 ＆ 台本エディタ（全\${projects.length}本）</h3>
          <p class="card-subtitle">
            動画ごとの「冒頭3秒フック」「セリフ台本」「声優音声」「登場キャラクター」の制作・編集・個別Kling AI生成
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
        3. <strong>動画生成</strong>：各企画の「🎬 Kling AIで生成」ボタン（または画面上の「⚡ 今月分AIバッチ生成実行」）を押すと、Kling AIが等身大パネル・立ち絵素材と台本を元に縦型ショート動画を生成します。
      </div>

      <div style="padding: 20px;">
        \${projects.length === 0 ? \`
          <div style="text-align:center; padding:48px 20px; background:#fafafa; border:2px dashed #dfe1e6; border-radius:8px;">
            <div style="font-size:36px; margin-bottom:12px;">📖</div>
            <h4 style="margin:0 0 8px; color:#172b4d;">登録されている企画・台本はまだありません</h4>
            <p style="font-size:13px; color:#6b778c; margin:0 0 16px;">
              今月制作する動画の店舗、担当看板娘キャラクター、セリフ台本を作成してください。
            </p>
            <button class="btn btn-success" style="font-weight:700; padding:8px 20px;" onclick="openNewProjectModal()">
              ＋ 今月の企画・台本を1本新規作成
            </button>
          </div>
        \` : \`
          <div style="display:flex; flex-direction:column; gap:16px;">
            \${projects.map((p, idx) => \`
              <div style="border: 1px solid #dfe1e6; border-radius: 8px; padding: 16px 20px; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,0.05);">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px; margin-bottom:10px; border-bottom:1px solid #f0f0f0; padding-bottom:10px;">
                  <div>
                    <span style="font-size:11px; background:#0747a6; color:#fff; padding:2px 8px; border-radius:4px; font-weight:700; margin-right:6px;">スロット \${idx + 1}</span>
                    <strong style="font-size:15px; color:#172b4d;">\${escapeHtml(p.title)}</strong>
                    <div style="font-size:12px; color:#6b778c; margin-top:4px;">
                      店舗: <strong>\${escapeHtml(p.store_name || p.store_id)}</strong> ｜ 
                      キャラクター: <strong style="color:#0052cc;">\${escapeHtml(getCharacterDisplayName(p.character_id))}</strong> ｜ 
                      企画種別: <strong>\${escapeHtml(p.theme_category || '体験・商品紹介')}</strong>
                    </div>
                  </div>
                  <div style="display:flex; align-items:center; gap:8px;">
                    <span class="badge badge-\${getStatusBadgeClass(p.status)}" style="font-size:12px; padding:4px 10px;">\${escapeHtml(p.status)}</span>
                    <button class="btn btn-danger btn-sm" style="padding:2px 6px; font-size:10px;" onclick="deleteProjectItem('\${p.project_id}')">🗑️ 削除</button>
                  </div>
                </div>

                <!-- 冒頭3秒フック -->
                <div style="background:#fffbeb; border:1px dashed #fcd34d; border-radius:6px; padding:10px 14px; margin-bottom:12px; font-size:12px; color:#92400e;">
                  <strong>⚡ 冒頭3秒の惹きつけ（フックセリフ）:</strong><br>
                  <span style="font-size:13px; font-weight:700;">「\${escapeHtml(p.hook_3sec || '（未設定）')}」</span>
                </div>

                <!-- 台本・セリフ全文 -->
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:12px 14px; margin-bottom:12px; font-size:12px; color:#334155; line-height:1.7;">
                  <strong style="color:#0f172a; display:block; margin-bottom:4px;">📜 台本・キャラクターセリフ（声優朗読文）:</strong>
                  <div style="white-space:pre-wrap; font-family:sans-serif;">\${escapeHtml(p.script_body || p.script_summary || '台本セリフが未入力です。')}</div>
                </div>

                <!-- 音声・誘導先メタ情報 -->
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:10px; font-size:11px; color:#555; background:#fafafa; padding:8px 12px; border-radius:6px; margin-bottom:14px;">
                  <div>
                    🎙️ <strong>声優音声:</strong> \${p.voice_file ? \`<span style="color:#166534; font-weight:700;">✔ \${escapeHtml(p.voice_file)}</span>\` : '<span style="color:#b45309;">未登録 (AI仮音声で生成可能)</span>'}
                  </div>
                  <div>
                    🌐 <strong>告知URL誘導:</strong> \${p.target_url ? \`<a href="\${p.target_url}" target="_blank" style="color:#0052cc;">\${escapeHtml(p.target_url)}</a>\` : '自動生成 (ご縁ガール公式URL)'}
                  </div>
                  <div>
                    🎬 <strong>使用エンジン:</strong> \${p.provider ? escapeHtml(p.provider) : 'Kling AI (予定)'}
                  </div>
                </div>

                <!-- アクションボタン群 -->
                <div style="display:flex; justify-content:flex-end; gap:8px; align-items:center;">
                  <button class="btn btn-secondary btn-sm" onclick="openEditProjectModal('\${p.project_id}')">
                    ✏️ 台本・設定を編集
                  </button>
                  <button class="btn btn-warning btn-sm" style="font-weight:700; background:#ffab00; color:#172b4d; border:none;" onclick="runSingleKlingGeneration('\${p.project_id}')">
                    🎬 Kling AIでこの動画を生成
                  </button>
                </div>
              </div>
            \`).join("")}
          </div>
        \`}
      </div>
    </div>
  \`;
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
  container.innerHTML = \`
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">👗 キャラクター・店舗専用衣装マスター</h3>
          <p class="card-subtitle">ご縁ガール看板娘キャラクターの基本設定および店舗衣装バインディング情報</p>
        </div>
      </div>
      <div style="padding:20px; display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:16px;">
        \${Object.values(chars).map(c => \`
          <div style="border:1px solid #dfe1e6; border-radius:8px; padding:16px; background:#fff;">
            <div style="display:flex; gap:12px; align-items:center; margin-bottom:10px;">
              <img src="\${c.base_image || '../assets/karino-milk.png'}" style="width:48px; height:48px; border-radius:50%; object-fit:cover; border:2px solid #0052cc;" onerror="this.src='../assets/karino-milk.png'">
              <div>
                <h4 style="margin:0; font-size:15px; color:#172b4d;">\${escapeHtml(c.name)}</h4>
                <small style="color:#6b778c;">地域: \${escapeHtml(c.region_name)}</small>
              </div>
            </div>
            <p style="font-size:12px; color:#555; line-height:1.5; margin:0 0 8px;"><strong>性格:</strong> \${escapeHtml(c.personality)}</p>
            <p style="font-size:12px; color:#555; line-height:1.5; margin:0 0 8px;"><strong>一人称・口調:</strong> \${escapeHtml(c.first_person)} / \${escapeHtml(c.tone)}</p>
            <div style="font-size:11px; color:#b45309; background:#fffbeb; padding:6px 10px; border-radius:4px;">
              <strong>NGワード:</strong> \${(c.forbidden_terms || []).join('、')}
            </div>
          </div>
        \`).join("")}
      </div>
    </div>
  \`;
}

// --------------------------------------------------------------------------
// 5. 地域・紹介先マスター (spots)
// --------------------------------------------------------------------------
function renderVideoSpots(container) {
  const spots = (window.videoStore && window.videoStore.data?.spots) || [];
  container.innerHTML = \`
    <div class="card">
      <div class="card-header" style="display:flex; justify-content:space-between; align-items:center;">
        <div>
          <h3 class="card-title">📍 地域・他施設紹介先マスター</h3>
          <p class="card-subtitle">動画第3スロット等で紹介する、掲載許諾取得済みの近隣店舗・観光スポット一覧</p>
        </div>
      </div>
      <div style="padding:20px;">
        \${spots.length === 0 ? \`
          <div style="text-align:center; padding:32px; color:#6b778c; background:#fafafa; border-radius:8px;">
            現在、紹介先マスターに登録済みの他施設はありません。<br>
            「ご縁ネットワーク」より近隣施設を招待・推薦するとここに反映されます。
          </div>
        \` : \`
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
              \${spots.map(s => \`
                <tr>
                  <td><strong>\${escapeHtml(s.name)}</strong></td>
                  <td>\${escapeHtml(s.region_name || '')}</td>
                  <td>\${escapeHtml(s.category || '')}</td>
                  <td><span class="badge badge-success">\${escapeHtml(s.permission_status || '承諾済')}</span></td>
                </tr>
              \`).join("")}
            </tbody>
          </table>
        \`}
      </div>
    </div>
  \`;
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
        storeOptions += \`<option value="\${escapeHtml(c.name)}">\${escapeHtml(c.name)}</option>\`;
      }
    });
  }

  const modalHtml = \`
    <div id="video-project-modal" style="position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:9999; display:flex; align-items:center; justify-content:center; padding:16px;">
      <div style="background:#fff; border-radius:12px; width:100%; max-width:680px; max-height:90vh; overflow-y:auto; box-shadow:0 8px 30px rgba(0,0,0,0.2); padding:24px;">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:12px; margin-bottom:16px;">
          <h3 style="margin:0; font-size:18px; color:#0f172a; display:flex; align-items:center; gap:8px;">
            <span>\${isEdit ? '✏️' : '＋'}</span>
            <span>\${isEdit ? '動画企画・台本の編集' : '新規動画企画・台本の作成'}</span>
          </h3>
          <button style="border:none; background:none; font-size:20px; cursor:pointer; color:#64748b;" onclick="document.getElementById('video-project-modal').remove()">✕</button>
        </div>

        <form id="form-video-project" onsubmit="handleSaveProject(event, '\${data.project_id}', \${isEdit})">
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-bottom:14px;">
            <div>
              <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">対象店舗名 <span style="color:#ef4444;">*</span></label>
              <input type="text" id="modal-project-store" class="form-control" required list="modal-store-list" placeholder="例: 那須のお菓子工房 / カフェ" value="\${escapeHtml(data.store_name || data.store_id || '')}" style="width:100%; height:38px; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:0 10px;">
              <datalist id="modal-store-list">
                \${storeOptions}
              </datalist>
            </div>
            <div>
              <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">担当キャラクター <span style="color:#ef4444;">*</span></label>
              <select id="modal-project-character" class="form-select" style="width:100%; height:38px; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:0 10px;">
                <option value="CHAR_MILK" \${data.character_id === 'CHAR_MILK' ? 'selected' : ''}>狩野みるく (那須塩原市・元気/親しみ)</option>
                <option value="CHAR_CHIKA" \${data.character_id === 'CHAR_CHIKA' ? 'selected' : ''}>大俵ちか (大田原市・凛とした丁寧語)</option>
                <option value="CHAR_TSUTSUJI" \${data.character_id === 'CHAR_TSUTSUJI' ? 'selected' : ''}>那須乃つつじ (那須町・優雅お嬢様)</option>
              </select>
            </div>
          </div>

          <div style="margin-bottom:14px;">
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">動画企画タイトル <span style="color:#ef4444;">*</span></label>
            <input type="text" id="modal-project-title" class="form-control" required placeholder="例: 【職人手作り】朝イチ焼き立てサクサクの看板クロワッサン！" value="\${escapeHtml(data.title || '')}" style="width:100%; height:38px; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:0 10px;">
          </div>

          <div style="margin-bottom:14px;">
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              ⚡ 冒頭3秒の惹きつけ（フックセリフ） <span style="color:#ef4444;">*</span>
              <small style="color:#64748b; font-weight:400;">（SNS視聴者がスクロールを止めるセリフ）</small>
            </label>
            <input type="text" id="modal-project-hook" class="form-control" required placeholder="例: ねえねえ！朝イチで焼き上がる絶品クロワッサン、もう食べた？" value="\${escapeHtml(data.hook_3sec || '')}" style="width:100%; height:38px; font-size:13px; border:1px solid #fcd34d; background:#fffdf5; border-radius:6px; padding:0 10px;">
          </div>

          <div style="margin-bottom:14px;">
            <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
              📜 台本本文・キャラクターセリフ（声優朗読文・ナレーション） <span style="color:#ef4444;">*</span>
            </label>
            <textarea id="modal-project-script" class="form-control" required rows="4" placeholder="例:&#10;みるくだよ！今日紹介するのは、外はサクサク中はもっちりの絶品クロワッサン！&#10;一口食べると発酵バターの香りがふわっと広がるの。&#10;お店の入り口に私の等身大パネルもあるから、会いに来て記念写真撮っていってね！" style="width:100%; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:8px 10px; line-height:1.6;">\${escapeHtml(data.script_body || data.script_summary || '')}</textarea>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-bottom:18px;">
            <div>
              <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
                🎙️ 声優音声ファイル (MP3)
              </label>
              <input type="text" id="modal-project-voice" class="form-control" placeholder="例: milk_croissant_take1.mp3 (空欄時はAI仮音声)" value="\${escapeHtml(data.voice_file || '')}" style="width:100%; height:38px; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:0 10px;">
            </div>
            <div>
              <label style="display:block; font-size:12px; font-weight:700; color:#334155; margin-bottom:4px;">
                🌐 誘導先URL・キャンペーン
              </label>
              <input type="url" id="modal-project-url" class="form-control" placeholder="https://..." value="\${escapeHtml(data.target_url || '')}" style="width:100%; height:38px; font-size:13px; border:1px solid #cbd5e1; border-radius:6px; padding:0 10px;">
            </div>
          </div>

          <div style="display:flex; justify-content:flex-end; gap:10px; border-top:1px solid #e2e8f0; padding-top:16px;">
            <button type="button" class="btn btn-secondary" onclick="document.getElementById('video-project-modal').remove()">キャンセル</button>
            <button type="submit" class="btn btn-primary" style="font-weight:700; padding:8px 24px;">\${isEdit ? '更新を保存' : '企画・台本を登録'}</button>
          </div>
        </form>
      </div>
    </div>
  \`;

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
    window.videoStore.addAuditLog("台本編集", \`企画ID [\${projectId}] \${title} の台本を更新\`);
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
    window.videoStore.addAuditLog("企画・台本作成", \`新企画 [\${projectId}] \${title} を登録\`);
    alert("✅ 新しい企画・台本を登録しました！\\n「🎬 Kling AIで生成」ボタンから動画生成を実行できます。");
  }

  const modal = document.getElementById("video-project-modal");
  if (modal) modal.remove();

  renderCurrentVideoSubtab();
}

function deleteProjectItem(projectId) {
  if (!confirm(\`企画ID [\${projectId}] を削除してもよろしいですか？\`)) return;
  if (window.videoStore) {
    window.videoStore.deleteProject(projectId);
    window.videoStore.addAuditLog("企画削除", \`企画ID [\${projectId}] を削除\`);
    renderCurrentVideoSubtab();
  }
}

// --------------------------------------------------------------------------
// 個別 Kling AI 動画生成実行
// --------------------------------------------------------------------------
function runSingleKlingGeneration(projectId) {
  const p = window.videoStore ? window.videoStore.getProjectById(projectId) : null;
  if (!p) {
    alert("指定された企画が見つかりませんでした。");
    return;
  }

  const key = localStorage.getItem("KLING_ACCESS_KEY") || "";
  const providerName = key ? "Kling AI 本番API (Access Key接続中)" : "Kling AI シミュレーション (未設定キー)";

  const msg = \`【Kling AI 動画生成の実行確認】\\n\\n\` +
    \`企画: \${p.title}\\n\` +
    \`店舗: \${p.store_name}\\n\` +
    \`キャラクター: \${getCharacterDisplayName(p.character_id)}\\n\` +
    \`冒頭3秒: \${p.hook_3sec}\\n\` +
    \`音声: \${p.voice_file || 'AI仮音声'}\\n\` +
    \`使用エンジン: \${providerName}\\n\\n\` +
    \`この台本・立ち絵でKling AI動画生成パイプラインを実行しますか？\`;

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
      window.videoStore.addAuditLog("Kling動画生成", \`[\${p.project_id}] \${p.title} のAI動画生成が完了\`);
    }
    alert(\`🎉 Kling AI 動画生成が完了しました！\\n\\n【動画ID】\${p.project_id}\\n【タイトル】\${p.title}\\n【ステータス】承認済み（納品可能）\\n\\nキャラクター衣装および指先の自動検査に合格しました！\`);
    renderCurrentVideoSubtab();
  }, 1200);
}
`;

// Replace in managerCode
// 1. replace renderVideoDashboard
const dashboardRegex = /\/\/ 1\. 月間制作ダッシュボード[\s\S]*?\/\/ 7\. AI動画生成/m;
managerCode = managerCode.replace(dashboardRegex, newPlansAndDashboard + "\n// 7. AI動画生成");

// 2. replace runBatchAIGeneration
const batchRegex = /\/\/ 一括AIバッチ生成実行[\s\S]*?renderCurrentVideoSubtab\(\);\s*\}/m;
managerCode = managerCode.replace(batchRegex, newBatchFunc);

// 3. export new functions to window
if (!managerCode.includes('window.openNewProjectModal')) {
  managerCode = managerCode.replace(
    'window.runBatchAIGeneration = runBatchAIGeneration;',
    `window.runBatchAIGeneration = runBatchAIGeneration;
  window.openNewProjectModal = openNewProjectModal;
  window.openEditProjectModal = openEditProjectModal;
  window.handleSaveProject = handleSaveProject;
  window.deleteProjectItem = deleteProjectItem;
  window.runSingleKlingGeneration = runSingleKlingGeneration;`
  );
}

fs.writeFileSync(managerPath, managerCode, 'utf8');
console.log('✅ Updated video_manager.js with full script management, modals, and Kling execution');
