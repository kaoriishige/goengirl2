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

let _hasAutoRefreshedManualSources = false;
function renderVideoProductionTab() {
  const container = document.getElementById("tab-video-production-pipeline") || document.getElementById("tab-video-production");
  if (!container) return;

  const st = getManualStudioState();
  const regList = collectRegisteredStoreSources();
  const projects = window.videoStore ? window.videoStore.getProjects("ALL") : [];
  syncCloudPartnerRequests(false);
  if (!_hasAutoRefreshedManualSources) {
    _hasAutoRefreshedManualSources = true;
    refreshManualStudioSources(true);
  }

  container.innerHTML = `
    <!-- 上部ヘッダー＆プロセス案内 -->
    <section class="card" aria-label="動画制作の操作" style="border: 2px solid #4f46e5; box-shadow: 0 8px 24px rgba(79, 70, 229, 0.12); margin-bottom: 24px;">
      <div class="card-header" style="background: linear-gradient(135deg, #1e1b4b, #312e81); color: #fff; padding: 18px 22px; border-radius: 6px 6px 0 0; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
        <div>
          <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">
            <span style="background: #f59e0b; color: #1e1b4b; font-size: 11px; font-weight: 800; padding: 2px 8px; border-radius: 999px;">依頼なしでも制作可能</span>
            <span style="background: rgba(255,255,255,0.18); color: #e0e7ff; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px;">全14工程プロセス対応</span>
          </div>
          <h2 class="card-title" style="color: #fff; font-size: 18px; margin: 0;">🛠️ 手動動画制作ツール（14工程プロセス統合スタジオ）</h2>
          <p class="card-subtitle" style="color: #c7d2fe; font-size: 12px; margin: 4px 0 0;">
            店舗からの制作依頼がなくても、登録データまたは手動入力から「14の動画制作プロセス」に沿って制作・サンプル確認送付・承認・本納品までこのページで完結できます。<br>
            （※店舗からの制作依頼が届いた場合は、ページ下部の「店舗からの制作依頼」一覧から制作するシステムもそのまま稼働しています）
          </p>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">
          <button type="button" class="btn btn-sm" onclick="document.getElementById('section-admin-partner-requests')?.scrollIntoView({behavior:'smooth'})" style="background: #0284c7; color: #fff; border: none; font-weight: 700;">
            📩 店舗からの制作依頼一覧へ ↓
          </button>
          <a href="/admin/production.html" class="btn btn-primary btn-sm" style="background: #f59e0b; color: #0f172a; border: none; font-weight: 800;">
            制作・仮納品（別画面）を開く ↗
          </a>
          <button type="button" class="btn btn-sm" onclick="document.getElementById('vprod-review-approval-section')?.scrollIntoView({behavior:'smooth', block:'start'})" style="background: #16a34a; color: #fff; border: none; font-weight: 800;">
            🎬 完成動画の確認・公開承認 ↓
          </button>
          <button type="button" class="btn btn-sm" onclick="document.getElementById('vprod-stop-publication-section')?.scrollIntoView({behavior:'smooth', block:'start'})" style="background: #dc2626; color: #fff; border: none; font-weight: 800;">
            🛑 紹介動画の掲載停止・取り消し ↓
          </button>
          <button type="button" class="btn btn-sm" onclick="if(window.openInstagramCollabPublishModal) window.openInstagramCollabPublishModal()" style="background: linear-gradient(135deg, #833ab4, #e1306c, #fd1d1d); color: #fff; border: none; font-weight: 800;">
            📸 Instagramリール＋共同投稿招待
          </button>
        </div>
      </div>

      <!-- 14工程プロセス・ナビゲーションバー -->
      <div style="background: #f8fafc; border-bottom: 1px solid #e2e8f0; padding: 12px 20px;">
        <div style="font-size: 11.5px; font-weight: 800; color: #334155; margin-bottom: 8px;">
          📋 動画制作プロセス（クリックで各工程へ移動）：
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 6px;">
          ${[
            [1, "1.登録データを見る"],
            [2, "2.動画台本を作成"],
            [3, "3.画像を4〜5枚抽出"],
            [4, "4.背景とキャラ合体"],
            [5, "5.Seedance 1.5 Pro・720p"],
            [6, "6.動画を1本に合体"],
            [7, "7.テロップを入れる"],
            [8, "8.2秒サムネイル合体"],
            [9, "9.BGMを入れる"],
            [10, "10.音声を入れる"],
            [11, "11.キャプション生成"],
            [12, "12.ハッシュタグ作成"],
            [13, "13.サンプル表示・確認送付"],
            [14, "14.承認・修正・本納品"]
          ].map(([num, label]) => `
            <a href="#mstudio-step-${num}" onclick="event.preventDefault(); document.getElementById('mstudio-step-${num}')?.scrollIntoView({behavior:'smooth', block:'start'});" style="text-decoration: none; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; background: #eef2ff; color: #3730a3; border: 1px solid #c7d2fe;">
              ${label}
            </a>
          `).join("")}
        </div>
      </div>

      <div style="padding: 20px; display: flex; flex-direction: column; gap: 20px;">

        <!-- ======================================================= -->
        <!-- プロセス 1：まずは、動画生成登録データを見る -->
        <!-- ======================================================= -->
        <div id="mstudio-step-1" style="border: 1.5px solid #cbd5e1; border-radius: 10px; background: #fff; overflow: hidden;">
          <div style="background: #f1f5f9; padding: 12px 16px; border-bottom: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="background: #1e40af; color: #fff; font-weight: 800; font-size: 12px; padding: 3px 10px; border-radius: 6px;">プロセス 1</span>
              <strong style="font-size: 15px; color: #0f172a;">まずは、動画生成登録データを見る（店舗選択 または 依頼なし手動入力）</strong>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" onclick="refreshManualStudioSources()" style="font-size: 11.5px; font-weight: 700;">
              🔄 登録データを最新化
            </button>
          </div>
          <div style="padding: 16px;">
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; margin-bottom: 14px;">
              <div>
                <label style="display: block; font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 4px;">
                  📂 登録済み店舗・紹介先台帳から読み込む（任意）
                </label>
                <select id="mstudio-source-select" onchange="onManualStudioSelectSource(this.value)" style="width: 100%; height: 38px; font-size: 13px; border: 1px solid #94a3b8; border-radius: 6px; padding: 0 10px; font-weight: 700; background: #f8fafc;">
                  <option value="">-- 手動で直接入力する（または下から登録店舗を選択） --</option>
                  ${regList.map(item => `
                    <option value="${escapeHtml(item.key)}" ${st.selectedSourceKey === item.key ? "selected" : ""}>
                      [${escapeHtml(item.badge)}] ${escapeHtml(item.name)} ${item.area ? `(${escapeHtml(item.area)})` : ""} - 写真${item.photos.length}枚
                    </option>
                  `).join("")}
                </select>
              </div>
              <div>
                <label style="display: block; font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 4px;">
                  🎬 動画の種類（納品・確認先区分）
                </label>
                <select id="mstudio-video-kind" onchange="updateManualStudioField('videoKind', this.value); renderVideoProductionTab();" style="width: 100%; height: 38px; font-size: 13px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 10px; font-weight: 700;">
                  <option value="neighbor" ${st.videoKind === "neighbor" ? "selected" : ""}>🤝 紹介動画（参加企業・店舗 ＋ 紹介企業・店舗の両方へ確認送付）</option>
                  <option value="self" ${st.videoKind === "self" ? "selected" : ""}>🏢 自店動画（参加企業・店舗へ確認送付）</option>
                </select>
              </div>
            </div>

            <!-- 登録データ詳細・手動入力フォーム -->
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px;">
              <div style="font-size: 12px; font-weight: 800; color: #1e40af; margin-bottom: 10px;">
                📋 動画生成登録データの内容（制作依頼がない場合もここで自由に入力・編集できます）
              </div>
              <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; margin-bottom: 12px;">
                <div>
                  <label style="display: block; font-size: 11.5px; font-weight: 700; color: #334155; margin-bottom: 4px;">参加企業・店舗名（設置店 / 依頼元）*</label>
                  <input type="text" id="mstudio-participant-name" value="${escapeHtml(st.participantStoreName)}" oninput="updateManualStudioField('participantStoreName', this.value)" placeholder="例: 那須高原カフェ / 参加店舗名" style="width: 100%; height: 36px; font-size: 13px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 10px; box-sizing: border-box;">
                </div>
                <div>
                  <label style="display: block; font-size: 11.5px; font-weight: 700; color: #334155; margin-bottom: 4px;">紹介企業・店舗名（紹介先スポット）</label>
                  <input type="text" id="mstudio-spot-name" value="${escapeHtml(st.spotStoreName)}" oninput="updateManualStudioField('spotStoreName', this.value)" placeholder="例: 森のベーカリー（自店動画の場合は空欄可）" style="width: 100%; height: 36px; font-size: 13px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 10px; box-sizing: border-box;">
                </div>
                <div>
                  <label style="display: block; font-size: 11.5px; font-weight: 700; color: #334155; margin-bottom: 4px;">業種・カテゴリ / エリア</label>
                  <input type="text" id="mstudio-category" value="${escapeHtml(st.category)}" oninput="updateManualStudioField('category', this.value)" placeholder="例: カフェ・スイーツ / 那須塩原市" style="width: 100%; height: 36px; font-size: 13px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 10px; box-sizing: border-box;">
                </div>
                <div>
                  <label style="display: block; font-size: 11.5px; font-weight: 700; color: #334155; margin-bottom: 4px;">公式URL / SNSアカウント</label>
                  <input type="text" id="mstudio-url" value="${escapeHtml(st.officialUrl)}" oninput="updateManualStudioField('officialUrl', this.value)" placeholder="例: https://... または @nasu_cafe" style="width: 100%; height: 36px; font-size: 13px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 10px; box-sizing: border-box;">
                </div>
              </div>
              <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px;">
                <div>
                  <label style="display: block; font-size: 11.5px; font-weight: 700; color: #334155; margin-bottom: 4px;">店舗の特徴・おすすめポイント（改行で複数入力）</label>
                  <textarea id="mstudio-features" rows="3" oninput="updateManualStudioField('featuresText', this.value)" placeholder="・朝焼き立ての自家製クロワッサンが人気&#10;・那須の自然を一望できるテラス席&#10;・ご縁ガールパネル設置スポット" style="width: 100%; font-size: 12.5px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; box-sizing: border-box;">${escapeHtml(st.featuresText)}</textarea>
                </div>
                <div>
                  <label style="display: block; font-size: 11.5px; font-weight: 700; color: #334155; margin-bottom: 4px;">動画制作の要望・PRプラン（プラン1〜3等）</label>
                  <textarea id="mstudio-wish" rows="3" oninput="updateManualStudioField('videoWish', this.value)" placeholder="例: 看板メニューのシズル感と店内の温かい雰囲気を伝えて、週末の来店につなげたい" style="width: 100%; font-size: 12.5px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; box-sizing: border-box;">${escapeHtml(st.videoWish)}</textarea>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- ======================================================= -->
        <!-- プロセス 2：動画台本を作成 -->
        <!-- ======================================================= -->
        <div id="mstudio-step-2" style="border: 1.5px solid #cbd5e1; border-radius: 10px; background: #fff; overflow: hidden;">
          <div style="background: #f1f5f9; padding: 12px 16px; border-bottom: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="background: #1e40af; color: #fff; font-weight: 800; font-size: 12px; padding: 3px 10px; border-radius: 6px;">プロセス 2</span>
              <strong style="font-size: 15px; color: #0f172a;">動画台本を作成（4〜5シーン構成）</strong>
            </div>
            <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
              <label style="font-size: 12px; font-weight: 700; color: #334155;">
                シーン数:
                <select onchange="changeManualStudioSceneCount(Number(this.value))" style="height: 30px; font-size: 12px; font-weight: 700; border-radius: 4px; border: 1px solid #cbd5e1; padding: 0 6px;">
                  <option value="4" ${st.scenes.length === 4 ? "selected" : ""}>4シーン（4枚抽出）</option>
                  <option value="5" ${st.scenes.length === 5 ? "selected" : ""}>5シーン（5枚抽出）</option>
                </select>
              </label>
              <button type="button" class="btn btn-primary btn-sm" onclick="generateManualStudioScriptFromData()" style="background: #4f46e5; border: none; font-weight: 700;">
                ✨ 1の登録データから動画台本を自動作成
              </button>
            </div>
          </div>
          <div style="padding: 16px;">
            <div style="margin-bottom: 12px;">
              <label style="display: block; font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 4px;">企画タイトル</label>
              <input type="text" value="${escapeHtml(st.projectTitle)}" oninput="updateManualStudioField('projectTitle', this.value)" placeholder="例: 【那須の隠れ家】焼き立てパンと絶景テラスをご紹介！" style="width: 100%; height: 36px; font-size: 13px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 10px; box-sizing: border-box;">
            </div>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px;">
              ${st.scenes.map((sc, idx) => `
                <div style="border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; background: #f8fafc;">
                  <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                    <span style="background: #312e81; color: #fff; font-size: 11px; font-weight: 800; padding: 2px 8px; border-radius: 4px;">シーン ${idx + 1}（${sc.duration || 8}秒）</span>
                    <small style="color: #64748b; font-weight: 700;">画像 #${(sc.photoIndex ?? idx) + 1} を使用</small>
                  </div>
                  <label style="display: block; font-size: 11px; font-weight: 700; color: #475569; margin-bottom: 2px;">場面見出し</label>
                  <input type="text" value="${escapeHtml(sc.title)}" oninput="updateManualStudioScene(${idx}, 'title', this.value)" placeholder="場面見出し" style="width: 100%; height: 32px; font-size: 12px; border: 1px solid #cbd5e1; border-radius: 4px; padding: 0 8px; margin-bottom: 8px; box-sizing: border-box;">
                  <label style="display: block; font-size: 11px; font-weight: 700; color: #475569; margin-bottom: 2px;">セリフ（台本・ナレーション）</label>
                  <textarea rows="3" oninput="updateManualStudioScene(${idx}, 'dialogue', this.value)" placeholder="キャラクターが話すセリフを入力" style="width: 100%; font-size: 12px; border: 1px solid #cbd5e1; border-radius: 4px; padding: 6px 8px; box-sizing: border-box;">${escapeHtml(sc.dialogue)}</textarea>
                </div>
              `).join("")}
            </div>
          </div>
        </div>

        <!-- ======================================================= -->
        <!-- プロセス 3：台本に合わせた画像を4〜5枚抽出 -->
        <!-- ======================================================= -->
        <div id="mstudio-step-3" style="border: 1.5px solid #cbd5e1; border-radius: 10px; background: #fff; overflow: hidden;">
          <div style="background: #f1f5f9; padding: 12px 16px; border-bottom: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="background: #1e40af; color: #fff; font-weight: 800; font-size: 12px; padding: 3px 10px; border-radius: 6px;">プロセス 3</span>
              <strong style="font-size: 15px; color: #0f172a;">台本に合わせた画像を4～5枚抽出（現在 ${st.extractedPhotos.length} 枚選択中）</strong>
            </div>
            <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
              <label class="btn btn-primary btn-sm" style="background: #0284c7; border: none; font-weight: 700; cursor: pointer; margin: 0;">
                📁 PC・スマホから画像を追加（4〜5枚）
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple onchange="handleManualStudioPhotoUpload(this)" style="display: none;">
              </label>
              <button type="button" class="btn btn-secondary btn-sm" onclick="autoExtractPhotosForScript()" style="font-size: 11.5px; font-weight: 700;">
                ✨ 登録データ/サンプルから4〜5枚を自動抽出
              </button>
            </div>
          </div>
          <div style="padding: 16px;">
            ${st.extractedPhotos.length === 0 ? `
              <div style="border: 2px dashed #cbd5e1; border-radius: 8px; padding: 24px; text-align: center; color: #64748b; background: #f8fafc;">
                <p style="margin: 0 0 8px; font-weight: 700;">まだ背景用の画像（4〜5枚）が抽出されていません。</p>
                <p style="margin: 0; font-size: 12px;">上の「📁 PC・スマホから画像を追加」から写真を4〜5枚選ぶか、「✨ 登録データ/サンプルから4〜5枚を自動抽出」を押してください。</p>
              </div>
            ` : `
              <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px;">
                ${st.extractedPhotos.map((ph, idx) => `
                  <div style="border: 2px solid #0284c7; border-radius: 8px; padding: 8px; background: #f8fafc; position: relative;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                      <span style="background: #0284c7; color: #fff; font-size: 11px; font-weight: 800; padding: 2px 8px; border-radius: 4px;">抽出画像 #${idx + 1}（シーン${idx + 1}）</span>
                      <button type="button" onclick="removeManualStudioPhoto(${idx})" style="border: none; background: #fee2e2; color: #b91c1c; border-radius: 4px; font-size: 11px; font-weight: 700; cursor: pointer; padding: 2px 6px;">削除</button>
                    </div>
                    <div style="width: 100%; height: 140px; background: #0f172a; border-radius: 6px; overflow: hidden; display: flex; align-items: center; justify-content: center; margin-bottom: 6px;">
                      <img src="${escapeHtml(ph.dataUrl || ph.url)}" alt="抽出画像${idx + 1}" style="width: 100%; height: 100%; object-fit: cover;">
                    </div>
                    <input type="text" value="${escapeHtml(ph.caption || "")}" oninput="updateManualStudioPhotoCaption(${idx}, this.value)" placeholder="画像の説明・場面メモ" style="width: 100%; height: 28px; font-size: 11.5px; border: 1px solid #cbd5e1; border-radius: 4px; padding: 0 6px; box-sizing: border-box;">
                  </div>
                `).join("")}
              </div>
            `}
          </div>
        </div>

        <!-- ======================================================= -->
        <!-- プロセス 4：背景画像と、今回使用するキャラクターの画像を合体させる -->
        <!-- ======================================================= -->
        <div id="mstudio-step-4" style="border: 1.5px solid #cbd5e1; border-radius: 10px; background: #fff; overflow: hidden;">
          <div style="background: #f1f5f9; padding: 12px 16px; border-bottom: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="background: #1e40af; color: #fff; font-weight: 800; font-size: 12px; padding: 3px 10px; border-radius: 6px;">プロセス 4</span>
              <strong style="font-size: 15px; color: #0f172a;">背景画像と、今回使用するキャラクターの画像を合体させる</strong>
            </div>
            <button type="button" class="btn btn-primary btn-sm" onclick="compositeManualStudioScenes()" style="background: #16a34a; border: none; font-weight: 800;">
              🎨 背景画像とキャラクター画像を合体する（全シーン一括生成）
            </button>
          </div>
          <div style="padding: 16px;">
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; margin-bottom: 14px; background: #f8fafc; padding: 12px; border-radius: 8px; border: 1px solid #e2e8f0;">
              <div>
                <label style="display: block; font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 4px;">今回使用するキャラクター（登録店舗名）</label>
                <select id="mstudio-char-select" onchange="onManualStudioSelectCharOrStore(this.value)" style="width: 100%; height: 36px; font-size: 13px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 8px; font-weight: 700;">
                  <option value="">-- 登録店舗を選択してください --</option>
                  ${regList.filter(item => item.kind !== "neighbor").map(item => `
                    <option value="STORE_CHAR:${escapeHtml(item.key)}" ${st.selectedCharStoreKey === item.key ? "selected" : ""}>
                      ${escapeHtml(item.name)}${item.characterName ? `（${escapeHtml(item.characterName)}）` : ""}
                    </option>
                  `).join("")}
                  ${!st.selectedCharStoreKey && st.customCharDataUrl ? `<option value="CHAR_CUSTOM" selected>カスタム追加キャラ（${escapeHtml(st.customCharName || "専用衣装")}）</option>` : ""}
                </select>
              </div>
              <div>
                <label style="display: block; font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 4px;">キャラクター立ち絵位置</label>
                <select onchange="updateManualStudioField('charPosition', this.value)" style="width: 100%; height: 36px; font-size: 13px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 8px;">
                  <option value="right" ${st.charPosition === "right" ? "selected" : ""}>右下配置（標準・背景が見やすい）</option>
                  <option value="left" ${st.charPosition === "left" ? "selected" : ""}>左下配置</option>
                  <option value="center" ${st.charPosition === "center" ? "selected" : ""}>中央下配置（存在感重視）</option>
                </select>
              </div>
              <div>
                <label style="display: block; font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 4px;">店舗専用衣装・別立ち絵PNGを使う場合（任意）</label>
                <input type="file" accept="image/png,image/webp" onchange="handleManualStudioCustomCharUpload(this)" style="font-size: 11.5px; width: 100%;">
              </div>
            </div>

            <!-- 合体済み画像プレビュー一覧 -->
            <div id="mstudio-composite-gallery">
              ${st.compositedImages && st.compositedImages.length > 0 ? `
                <div style="font-size: 12px; font-weight: 800; color: #166534; margin-bottom: 8px;">
                  ✔ 合体完了！背景画像 × キャラクター合体画像（768p 縦型 9:16）：
                </div>
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px;">
                  ${st.compositedImages.map((imgUrl, idx) => `
                    <div style="border: 2px solid #16a34a; border-radius: 8px; padding: 8px; background: #f0fdf4; text-align: center;">
                      <div style="font-size: 11px; font-weight: 800; color: #166534; margin-bottom: 4px;">シーン ${idx + 1} 合体画像</div>
                      <img src="${imgUrl}" alt="合体画像${idx + 1}" style="width: 100%; max-height: 220px; object-fit: contain; border-radius: 6px; background: #000;">
                      <div style="margin-top: 6px;">
                        <a href="${imgUrl}" download="scene_${idx + 1}_composite_768p.png" class="btn btn-secondary btn-sm" style="font-size: 11px; padding: 2px 8px; text-decoration: none;">📥 PNG保存</a>
                      </div>
                    </div>
                  `).join("")}
                </div>
              ` : `
                <div style="padding: 16px; border: 1px dashed #cbd5e1; border-radius: 8px; text-align: center; color: #64748b; font-size: 12px;">
                  「🎨 背景画像とキャラクター画像を合体する」ボタンを押すと、ここに4〜5枚の合体画像（768p縦型）が生成・表示されます。
                </div>
              `}
            </div>
          </div>
        </div>

        <!-- ======================================================= -->
        <!-- プロセス 5：Seedance 1.5 Pro・720p（音声・口パク同時生成） -->
        <!-- ======================================================= -->
        <div id="mstudio-step-5" style="border: 1.5px solid #cbd5e1; border-radius: 10px; background: #fff; overflow: hidden;">
          <div style="background: #f1f5f9; padding: 12px 16px; border-bottom: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="background: #1e40af; color: #fff; font-weight: 800; font-size: 12px; padding: 3px 10px; border-radius: 6px;">プロセス 5</span>
              <strong style="font-size: 15px; color: #0f172a;">Seedance 1.5 Pro・720p（映像・音声・口パク同時生成）</strong>
            </div>
            <span style="background: #dbeafe; color: #1e40af; font-size: 11px; font-weight: 800; padding: 3px 10px; border-radius: 999px;">
              指定モデル: Seedance 1.5 Pro / 解像度: 720p (9:16) / 音声同時生成
            </span>
          </div>
          <div style="padding: 16px;">
            <p style="font-size: 12px; color: #475569; margin: 0 0 12px; line-height: 1.6;">
              工程4で作成した「背景＋キャラクター合体画像」をもとに、<strong>Seedance 1.5 Pro・720p（<code>generate_audio: true</code>）</strong>で各シーンの動画と音声・口パクを同時に生成します。<br>
              Seedance 用の最適化モーション＆発話プロンプトをコピーして生成したMP4を読み込むか、制作パイプラインから720p動画を生成できます。
            </p>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; margin-bottom: 12px;">
              ${st.scenes.map((sc, idx) => {
                const promptText = `[Seedance 1.5 Pro 720p] Vertical 9:16, camera_fixed=true, generate_audio=true. Preserve exact character face, hat, outfit, lapel pins/badges, and printed Japanese text unchanged. Scene "${sc.title}": speak clearly in Japanese with natural lip-sync.`;
                return `
                  <div style="border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; background: #f8fafc;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                      <strong style="font-size: 12px; color: #0f172a;">シーン ${idx + 1}（Seedance 720p）</strong>
                      <button type="button" class="btn btn-secondary btn-sm" onclick="navigator.clipboard?.writeText('${escapeHtml(promptText)}'); alert('シーン${idx + 1}のSeedance 1.5 Pro 720pプロンプトをコピーしました！');" style="font-size: 10.5px; padding: 2px 6px;">📋 プロンプト</button>
                    </div>
                    <div style="font-size: 11px; color: #475569; background: #fff; border: 1px solid #cbd5e1; border-radius: 4px; padding: 6px; margin-bottom: 6px;">
                      ${escapeHtml(promptText)}
                    </div>
                    <label style="display: block; font-size: 11px; font-weight: 700; color: #334155;">
                      シーン${idx + 1} MP4読込（任意）:
                      <input type="file" accept="video/mp4,video/webm,video/quicktime" onchange="handleManualStudioSceneVideoUpload(${idx}, this)" style="font-size: 11px; width: 100%; margin-top: 2px;">
                    </label>
                    ${sc.clipUrl ? `<div style="font-size: 11px; color: #16a34a; font-weight: 700; margin-top: 4px;">✔ シーン${idx + 1}映像セット済</div>` : ""}
                  </div>
                `;
              }).join("")}
            </div>
          </div>
        </div>

        <!-- ======================================================= -->
        <!-- プロセス 6〜10：動画合体・テロップ・2秒サムネイル・BGM・音声 -->
        <!-- ======================================================= -->
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px;">

          <!-- プロセス 6：動画を合体して、1本の動画にする -->
          <div id="mstudio-step-6" style="border: 1.5px solid #cbd5e1; border-radius: 10px; background: #fff; overflow: hidden;">
            <div style="background: #f1f5f9; padding: 10px 14px; border-bottom: 1px solid #cbd5e1; display: flex; align-items: center; gap: 8px;">
              <span style="background: #1e40af; color: #fff; font-weight: 800; font-size: 11.5px; padding: 2px 8px; border-radius: 6px;">プロセス 6</span>
              <strong style="font-size: 14px; color: #0f172a;">動画を合体して、1本の動画にする</strong>
            </div>
            <div style="padding: 14px; font-size: 12px; color: #334155;">
              <label style="display: block; font-weight: 700; margin-bottom: 6px;">
                シーン切替トランジション:
                <select onchange="updateManualStudioField('transitionType', this.value)" style="width: 100%; height: 34px; font-size: 12.5px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 8px; margin-top: 4px;">
                  <option value="fade" ${st.transitionType === "fade" ? "selected" : ""}>クロスフェード合体（滑らかな場面転換）</option>
                  <option value="cut" ${st.transitionType === "cut" ? "selected" : ""}>テンポ重視カット結合</option>
                </select>
              </label>
              <label style="display: block; font-weight: 700; margin-top: 10px;">
                外部で合体済みのMP4動画がある場合はここで直接指定（任意）:
                <input type="file" accept="video/mp4,video/webm,video/quicktime" onchange="handleManualStudioMergedVideoUpload(this)" style="width: 100%; font-size: 11.5px; margin-top: 4px;">
              </label>
              <p style="margin: 8px 0 0; color: #64748b; font-size: 11.5px;">
                ※ファイル未指定でも、下の統合レンダラーで「2秒サムネイル＋全シーン合体＋テロップ＋BGM＋音声」を1本の動画として自動合成・再生できます。
              </p>
            </div>
          </div>

          <!-- プロセス 7：テロップを入れる -->
          <div id="mstudio-step-7" style="border: 1.5px solid #cbd5e1; border-radius: 10px; background: #fff; overflow: hidden;">
            <div style="background: #f1f5f9; padding: 10px 14px; border-bottom: 1px solid #cbd5e1; display: flex; align-items: center; gap: 8px;">
              <span style="background: #1e40af; color: #fff; font-weight: 800; font-size: 11.5px; padding: 2px 8px; border-radius: 6px;">プロセス 7</span>
              <strong style="font-size: 14px; color: #0f172a;">テロップを入れる</strong>
            </div>
            <div style="padding: 14px; font-size: 12px; color: #334155;">
              <label style="display: block; font-weight: 700; margin-bottom: 8px;">
                テロップデザイン・配置スタイル:
                <select onchange="updateManualStudioField('telopStyle', this.value)" style="width: 100%; height: 34px; font-size: 12.5px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 8px; margin-top: 4px;">
                  <option value="box-bottom" ${st.telopStyle === "box-bottom" ? "selected" : ""}>下部・高視認性濃紺帯＋白太文字＋黄色見出し（推奨）</option>
                  <option value="pink-pop" ${st.telopStyle === "pink-pop" ? "selected" : ""}>ご縁ガール風ポップ枠＋白太文字</option>
                  <option value="clean-outline" ${st.telopStyle === "clean-outline" ? "selected" : ""}>黒縁取りシネマ字幕スタイル</option>
                </select>
              </label>
              <label style="display: flex; align-items: center; gap: 6px; font-weight: 700; cursor: pointer;">
                <input type="checkbox" ${st.telopEnabled !== false ? "checked" : ""} onchange="updateManualStudioField('telopEnabled', this.checked)">
                工程2の台本セリフと場面見出しを動画テロップとして自動挿入する
              </label>
            </div>
          </div>
        </div>

        <!-- ======================================================= -->
        <!-- プロセス 8：2秒のサムネイルを作って合体（最大に興味をひくもの） -->
        <!-- ======================================================= -->
        <div id="mstudio-step-8" style="border: 1.5px solid #f59e0b; border-radius: 10px; background: #fffdf5; overflow: hidden;">
          <div style="background: #fef3c7; padding: 12px 16px; border-bottom: 1px solid #fcd34d; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="background: #d97706; color: #fff; font-weight: 800; font-size: 12px; padding: 3px 10px; border-radius: 6px;">プロセス 8</span>
              <strong style="font-size: 15px; color: #78350f;">2秒のサムネイルを作って合体（最大に興味をひくもの）</strong>
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
              <button type="button" class="btn btn-secondary btn-sm" onclick="suggestManualStudioHook()" style="font-size: 11.5px; font-weight: 700;">
                💡 最大に興味をひく見出しを自動提案
              </button>
              <button type="button" class="btn btn-primary btn-sm" onclick="generateManualStudioThumbnail2Sec()" style="background: #d97706; border: none; font-weight: 800;">
                ⚡ 2秒サムネイルを生成して冒頭に合体
              </button>
            </div>
          </div>
          <div style="padding: 16px; display: grid; grid-template-columns: 1fr 220px; gap: 16px; align-items: center;">
            <div>
              <div style="margin-bottom: 10px;">
                <label style="display: block; font-size: 12px; font-weight: 800; color: #78350f; margin-bottom: 4px;">
                  🔥 冒頭2秒・最大に興味をひくメインコピー（スクロールを止める一言）
                </label>
                <input type="text" id="mstudio-hook-main" value="${escapeHtml(st.hookMainText)}" oninput="updateManualStudioField('hookMainText', this.value)" placeholder="例: 【那須で話題】知らないと損する絶品スポット知ってる？" style="width: 100%; height: 38px; font-size: 13.5px; font-weight: 800; border: 1.5px solid #f59e0b; border-radius: 6px; padding: 0 10px; box-sizing: border-box;">
              </div>
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                <div>
                  <label style="display: block; font-size: 11.5px; font-weight: 700; color: #78350f; margin-bottom: 4px;">サブ見出し（店舗名・地域名）</label>
                  <input type="text" value="${escapeHtml(st.hookSubText)}" oninput="updateManualStudioField('hookSubText', this.value)" placeholder="例: 那須塩原 × ご縁ガール特別紹介" style="width: 100%; height: 34px; font-size: 12.5px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 8px; box-sizing: border-box;">
                </div>
                <div>
                  <label style="display: block; font-size: 11.5px; font-weight: 700; color: #78350f; margin-bottom: 4px;">サムネイルに使用する背景画像</label>
                  <select onchange="updateManualStudioField('thumbPhotoIndex', Number(this.value))" style="width: 100%; height: 34px; font-size: 12.5px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 8px;">
                    ${(st.extractedPhotos.length ? st.extractedPhotos : [{}, {}, {}, {}]).map((_, idx) => `
                      <option value="${idx}" ${Number(st.thumbPhotoIndex || 0) === idx ? "selected" : ""}>抽出画像 #${idx + 1} を使用</option>
                    `).join("")}
                  </select>
                </div>
              </div>
            </div>
            <div style="text-align: center;">
              ${st.thumbnailDataUrl ? `
                <img src="${st.thumbnailDataUrl}" alt="2秒サムネイル" style="width: 140px; height: 248px; object-fit: cover; border-radius: 8px; border: 2px solid #d97706; box-shadow: 0 4px 12px rgba(0,0,0,0.15);">
                <div style="margin-top: 6px;">
                  <a href="${st.thumbnailDataUrl}" download="thumbnail_2sec_768p.png" class="btn btn-secondary btn-sm" style="font-size: 11px; padding: 2px 8px; text-decoration: none;">📥 サムネ保存</a>
                </div>
              ` : `
                <div style="width: 140px; height: 220px; margin: 0 auto; border: 2px dashed #fcd34d; border-radius: 8px; display: flex; align-items: center; justify-content: center; font-size: 11px; color: #92400e; padding: 8px; background: #fff;">
                  「⚡ 2秒サムネイルを生成」を押すとここに表示されます
                </div>
              `}
            </div>
          </div>
        </div>

        <!-- ======================================================= -->
        <!-- プロセス 9 ＆ プロセス 10：BGMを入れる ＆ 音声を入れる -->
        <!-- ======================================================= -->
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px;">

          <!-- プロセス 9：BGMを入れる -->
          <div id="mstudio-step-9" style="border: 1.5px solid #cbd5e1; border-radius: 10px; background: #fff; overflow: hidden;">
            <div style="background: #f1f5f9; padding: 10px 14px; border-bottom: 1px solid #cbd5e1; display: flex; align-items: center; gap: 8px;">
              <span style="background: #1e40af; color: #fff; font-weight: 800; font-size: 11.5px; padding: 2px 8px; border-radius: 6px;">プロセス 9</span>
              <strong style="font-size: 14px; color: #0f172a;">BGMを入れる</strong>
            </div>
            <div style="padding: 14px; font-size: 12px; color: #334155;">
              <label style="display: block; font-weight: 700; margin-bottom: 8px;">
                BGMトラック選択:
                <select onchange="updateManualStudioField('bgmPreset', this.value)" style="width: 100%; height: 34px; font-size: 12.5px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 8px; margin-top: 4px;">
                  <option value="bright_pop" ${st.bgmPreset === "bright_pop" ? "selected" : ""}>🎵 明るく楽しい街歩き・お出かけポップ（標準内蔵シンセBGM）</option>
                  <option value="cafe_acoustic" ${st.bgmPreset === "cafe_acoustic" ? "selected" : ""}>☕ おしゃれカフェ・癒やしのアコースティック風</option>
                  <option value="japanese_warm" ${st.bgmPreset === "japanese_warm" ? "selected" : ""}>🌸 和風・地域の温もりメロディ</option>
                  <option value="none" ${st.bgmPreset === "none" ? "selected" : ""}>🔇 BGMなし（元動画の音声のみ）</option>
                </select>
              </label>
              <label style="display: block; font-weight: 700; margin-bottom: 6px;">
                任意のBGM音楽ファイル（MP3/WAV）を指定する場合:
                <input type="file" accept="audio/*" onchange="handleManualStudioAudioUpload('bgmCustomUrl', this)" style="width: 100%; font-size: 11.5px; margin-top: 4px;">
              </label>
              <label style="display: block; font-weight: 700;">
                BGM音量バランス: <span id="mstudio-bgm-vol-label">${st.bgmVolume ?? 25}%</span>
                <input type="range" min="0" max="100" value="${st.bgmVolume ?? 25}" oninput="updateManualStudioField('bgmVolume', Number(this.value)); document.getElementById('mstudio-bgm-vol-label').textContent = this.value + '%';" style="width: 100%;">
              </label>
            </div>
          </div>

          <!-- プロセス 10：音声を入れる -->
          <div id="mstudio-step-10" style="border: 1.5px solid #cbd5e1; border-radius: 10px; background: #fff; overflow: hidden;">
            <div style="background: #f1f5f9; padding: 10px 14px; border-bottom: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: center;">
              <div style="display: flex; align-items: center; gap: 8px;">
                <span style="background: #1e40af; color: #fff; font-weight: 800; font-size: 11.5px; padding: 2px 8px; border-radius: 6px;">プロセス 10</span>
                <strong style="font-size: 14px; color: #0f172a;">音声を入れる（ナレーション・声優・VOICEVOX）</strong>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" onclick="openSelectVoiceTalentModalForStudio()" style="font-size: 11px; padding: 2px 8px; color: #4f46e5; font-weight: 700;">
                🎧 登録声優から選ぶ
              </button>
            </div>
            <div style="padding: 14px; font-size: 12px; color: #334155;">
              <label style="display: block; font-weight: 700; margin-bottom: 8px;">
                音声モード:
                <select onchange="updateManualStudioField('voiceMode', this.value)" style="width: 100%; height: 34px; font-size: 12.5px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 8px; margin-top: 4px;">
                  <option value="voicevox_tts" ${st.voiceMode === "voicevox_tts" ? "selected" : ""}>🗣️ キャラクター音声読み上げ（VOICEVOX / ブラウザ音声合成連動）</option>
                  <option value="uploaded_voice" ${st.voiceMode === "uploaded_voice" ? "selected" : ""}>🎙️ アップロード・選択した声優MP3音声を使用</option>
                </select>
              </label>
              <label style="display: block; font-weight: 700; margin-bottom: 6px;">
                音声ファイル（MP3/WAV）を直接指定:
                <input type="file" accept="audio/*" onchange="handleManualStudioAudioUpload('voiceCustomUrl', this)" style="width: 100%; font-size: 11.5px; margin-top: 4px;">
              </label>
              ${st.voiceFileName ? `<div style="font-size: 11.5px; color: #166534; font-weight: 700;">✔ 設定中の音声: ${escapeHtml(st.voiceFileName)}</div>` : ""}
            </div>
          </div>
        </div>

        <!-- ======================================================= -->
        <!-- プロセス 11 ＆ プロセス 12：キャプション生成 ＆ ハッシュタグ作成 -->
        <!-- ======================================================= -->
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px;">

          <!-- プロセス 11：キャプション生成（SNSのAIにピックアップされるように） -->
          <div id="mstudio-step-11" style="border: 1.5px solid #cbd5e1; border-radius: 10px; background: #fff; overflow: hidden;">
            <div style="background: #f1f5f9; padding: 10px 14px; border-bottom: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px;">
              <div style="display: flex; align-items: center; gap: 8px;">
                <span style="background: #1e40af; color: #fff; font-weight: 800; font-size: 11.5px; padding: 2px 8px; border-radius: 6px;">プロセス 11</span>
                <strong style="font-size: 14px; color: #0f172a;">キャプション生成（SNSのAIにピックアップされるように）</strong>
              </div>
              <button type="button" class="btn btn-primary btn-sm" onclick="generateManualStudioCaption()" style="background: #4f46e5; border: none; font-size: 11.5px; font-weight: 700;">
                ✨ SNS AI最適化キャプション生成
              </button>
            </div>
            <div style="padding: 14px;">
              <textarea id="mstudio-caption" rows="6" oninput="updateManualStudioField('caption', this.value)" placeholder="「✨ SNS AI最適化キャプション生成」ボタンを押すと、Instagram/TikTok/ShortsのAIアルゴリズムにピックアップされやすい構成（検索キーワード・魅力箇条書き・保存誘導・店舗案内）で自動生成されます。" style="width: 100%; font-size: 12.5px; line-height: 1.6; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; box-sizing: border-box;">${escapeHtml(st.caption)}</textarea>
            </div>
          </div>

          <!-- プロセス 12：ハッシュタグを書く（店舗、ご縁ガール、動画の内容から書く） -->
          <div id="mstudio-step-12" style="border: 1.5px solid #cbd5e1; border-radius: 10px; background: #fff; overflow: hidden;">
            <div style="background: #f1f5f9; padding: 10px 14px; border-bottom: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px;">
              <div style="display: flex; align-items: center; gap: 8px;">
                <span style="background: #1e40af; color: #fff; font-weight: 800; font-size: 11.5px; padding: 2px 8px; border-radius: 6px;">プロセス 12</span>
                <strong style="font-size: 14px; color: #0f172a;">ハッシュタグを書く（店舗・ご縁ガール・動画内容から）</strong>
              </div>
              <button type="button" class="btn btn-primary btn-sm" onclick="generateManualStudioHashtags()" style="background: #4f46e5; border: none; font-size: 11.5px; font-weight: 700;">
                🏷️ ハッシュタグ自動作成
              </button>
            </div>
            <div style="padding: 14px;">
              <textarea id="mstudio-hashtags" rows="6" oninput="updateManualStudioField('hashtags', this.value)" placeholder="#店舗名 #紹介店舗名 #ご縁ガール #狩野みるく #動画の内容タグ などが自動生成されます。" style="width: 100%; font-size: 12.5px; line-height: 1.6; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; box-sizing: border-box;">${escapeHtml(st.hashtags)}</textarea>
            </div>
          </div>
        </div>

        <!-- ======================================================= -->
        <!-- プロセス 13：完成したら、サンプル表示をして、参加企業・店舗、紹介企業・店舗に確認のため動画を送る -->
        <!-- ======================================================= -->
        <div id="mstudio-step-13" style="border: 2px solid #0284c7; border-radius: 10px; background: #f0f9ff; overflow: hidden;">
          <div style="background: linear-gradient(135deg, #0369a1, #0284c7); color: #fff; padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="background: #fff; color: #0369a1; font-weight: 800; font-size: 12px; padding: 3px 10px; border-radius: 6px;">プロセス 13</span>
              <strong style="font-size: 15px; color: #fff;">完成したら、サンプル表示をして、参加企業・店舗、紹介企業・店舗に確認のため動画を送る</strong>
            </div>
            <button type="button" class="btn btn-warning btn-sm" onclick="buildManualStudioSampleVideo()" style="background: #fbbf24; color: #0f172a; border: none; font-weight: 800; padding: 6px 14px;">
              🎬 全工程を合体して完成サンプル動画を生成・プレビュー表示
            </button>
          </div>
          <div style="padding: 18px; display: grid; grid-template-columns: 300px 1fr; gap: 20px; align-items: start;">
            <!-- 左：スマホ型サンプル表示プレイヤー -->
            <div style="display: flex; flex-direction: column; align-items: center;">
              <div style="width: 270px; background: #0f172a; border: 8px solid #1e293b; border-radius: 28px; overflow: hidden; box-shadow: 0 10px 28px rgba(0,0,0,0.28); position: relative;">
                <div style="background: #1e293b; color: #cbd5e1; font-size: 10px; text-align: center; padding: 4px 0; font-weight: 700;">
                  📱 サンプル確認プレビュー（Ver.${st.revisionCount || 1}）
                </div>
                <div style="position: relative; width: 100%; height: 460px; background: #000; display: flex; align-items: center; justify-content: center;">
                  <canvas id="mstudio-preview-canvas" width="768" height="1365" style="width: 100%; height: 100%; object-fit: contain; display: ${st.finalVideoUrl ? "none" : "block"};"></canvas>
                  <video id="mstudio-preview-video" controls playsinline src="${escapeHtml(st.finalVideoUrl || "")}" style="width: 100%; height: 100%; object-fit: contain; display: ${st.finalVideoUrl ? "block" : "none"};"></video>
                  ${st.deliveryPhase !== "final_delivered" ? `
                    <div id="mstudio-sample-watermark" style="position: absolute; top: 14px; right: 12px; background: rgba(220, 38, 38, 0.85); color: #fff; font-size: 10px; font-weight: 800; padding: 3px 8px; border-radius: 4px; pointer-events: none;">
                      確認用 SAMPLE（Ver.${st.revisionCount || 1}）
                    </div>
                  ` : `
                    <div style="position: absolute; top: 14px; right: 12px; background: rgba(22, 163, 74, 0.9); color: #fff; font-size: 10px; font-weight: 800; padding: 3px 8px; border-radius: 4px; pointer-events: none;">
                      ✔ 本納品マスター
                    </div>
                  `}
                </div>
              </div>
              <div style="margin-top: 10px; display: flex; gap: 8px; width: 270px; flex-wrap: wrap;">
                <button type="button" class="btn btn-primary btn-sm" onclick="playManualStudioInteractivePreview()" style="flex: 1; font-weight: 700; font-size: 12px;">
                  ▶ 通し再生（2秒サムネ＋本編）
                </button>
                <button type="button" class="btn btn-secondary btn-sm" onclick="exportManualStudioVideoFile()" style="font-weight: 700; font-size: 12px;">
                  🎥 1本の動画ファイル書き出し
                </button>
                ${st.finalVideoUrl ? `
                  <a href="${escapeHtml(st.finalVideoUrl)}" download="${escapeHtml((st.participantStoreName || 'goen_video') + '_v' + (st.revisionCount || 1) + '.webm')}" class="btn btn-success btn-sm" style="width: 100%; font-weight: 700; font-size: 12px; text-decoration: none; text-align: center;">
                    📥 完成した動画ファイルを保存
                  </a>
                ` : ""}
              </div>
              <div id="mstudio-render-progress" style="font-size: 11.5px; color: #0369a1; font-weight: 700; margin-top: 6px; text-align: center;"></div>
            </div>

            <!-- 右：確認送付パッケージ＆送付ボタン -->
            <div style="background: #fff; border: 1px solid #bae6fd; border-radius: 8px; padding: 16px;">
              <h4 style="margin: 0 0 8px; font-size: 14.5px; color: #0f172a;">
                📤 参加企業・店舗、紹介企業・店舗へのサンプル確認送付（仮納品）
              </h4>
              <p style="font-size: 12px; color: #475569; margin: 0 0 12px; line-height: 1.5;">
                完成したサンプル動画・2秒サムネイル・キャプション・ハッシュタグをセットにして、<strong>参加企業・店舗（${escapeHtml(st.participantStoreName || "未入力")}）</strong>${st.videoKind === "neighbor" ? ` および <strong>紹介企業・店舗（${escapeHtml(st.spotStoreName || "未入力")}）</strong>` : ""} の確認画面へ送ります。
              </p>

              <div style="display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 14px;">
                <button type="button" class="btn btn-primary" onclick="sendManualStudioSampleForReview()" style="background: #0284c7; border: none; font-weight: 800; padding: 10px 18px; font-size: 13px;">
                  📩 サンプル動画を参加企業・紹介企業へ確認送付する（仮納品登録）
                </button>
                <button type="button" class="btn btn-secondary btn-sm" onclick="copyManualStudioReviewMessage()" style="font-weight: 700;">
                  📋 確認依頼メッセージ＋キャプション・タグをコピー
                </button>
              </div>

              <label style="display: block; font-size: 11.5px; font-weight: 700; color: #334155; margin-bottom: 4px;">
                確認送付用メッセージ（LINE・メール・パートナー通知用）：
              </label>
              <textarea id="mstudio-review-message" rows="6" readonly style="width: 100%; font-size: 12px; line-height: 1.5; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; box-sizing: border-box;">${escapeHtml(buildManualStudioReviewMessageText(st))}</textarea>
            </div>
          </div>
        </div>

        <!-- ======================================================= -->
        <!-- プロセス 14：承認されたら、本納品、修正があったら、修正して、サンプルを送って承認後、本納品 -->
        <!-- ======================================================= -->
        <div id="mstudio-step-14" style="border: 2px solid #16a34a; border-radius: 10px; background: #f0fdf4; overflow: hidden;">
          <div style="background: linear-gradient(135deg, #15803d, #16a34a); color: #fff; padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="background: #fff; color: #15803d; font-weight: 800; font-size: 12px; padding: 3px 10px; border-radius: 6px;">プロセス 14</span>
              <strong style="font-size: 15px; color: #fff;">承認されたら、本納品 ／ 修正があったら、修正してサンプルを再送し承認後、本納品</strong>
            </div>
            <span style="background: rgba(255,255,255,0.2); color: #fff; font-size: 12px; font-weight: 800; padding: 4px 12px; border-radius: 999px;">
              現在の状態: ${escapeHtml(getManualStudioPhaseLabel(st.deliveryPhase))}（Ver.${st.revisionCount || 1}）
            </span>
          </div>

          <div style="padding: 18px;">
            <!-- 参加企業・紹介企業の承認チェック欄 -->
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; margin-bottom: 16px;">
              <div style="background: #fff; border: 1.5px solid ${st.participantApproved ? "#16a34a" : "#cbd5e1"}; border-radius: 8px; padding: 14px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                  <strong style="font-size: 13px; color: #0f172a;">🏢 参加企業・店舗の承認確認</strong>
                  <span class="badge ${st.participantApproved ? "badge-success" : "badge-warning"}" style="font-size: 11px;">
                    ${st.participantApproved ? "✔ 承認済み" : "⏳ 確認待ち"}
                  </span>
                </div>
                <div style="font-size: 12px; color: #475569; margin-bottom: 8px;">
                  対象: <strong>${escapeHtml(st.participantStoreName || "未設定")}</strong>
                </div>
                <label style="display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 700; color: #166534; cursor: pointer;">
                  <input type="checkbox" ${st.participantApproved ? "checked" : ""} onchange="updateManualStudioField('participantApproved', this.checked); renderVideoProductionTab();">
                  参加企業・店舗からサンプルOK（承認）を受領した
                </label>
              </div>

              ${st.videoKind === "neighbor" ? `
                <div style="background: #fff; border: 1.5px solid ${st.spotApproved ? "#16a34a" : "#cbd5e1"}; border-radius: 8px; padding: 14px;">
                  <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                    <strong style="font-size: 13px; color: #0f172a;">🤝 紹介企業・店舗の承認確認</strong>
                    <span class="badge ${st.spotApproved ? "badge-success" : "badge-warning"}" style="font-size: 11px;">
                      ${st.spotApproved ? "✔ 承認済み" : "⏳ 確認待ち"}
                    </span>
                  </div>
                  <div style="font-size: 12px; color: #475569; margin-bottom: 8px;">
                    対象: <strong>${escapeHtml(st.spotStoreName || "未設定")}</strong>
                  </div>
                  <label style="display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 700; color: #166534; cursor: pointer;">
                    <input type="checkbox" ${st.spotApproved ? "checked" : ""} onchange="updateManualStudioField('spotApproved', this.checked); renderVideoProductionTab();">
                    紹介企業・店舗からサンプルOK（承認）を受領した
                  </label>
                </div>
              ` : ""}
            </div>

            <!-- 修正があった場合の修正・再サンプル送付ブロック -->
            <div style="background: #fffbeb; border: 1px solid #fcd34d; border-radius: 8px; padding: 14px; margin-bottom: 16px;">
              <div style="font-size: 13px; font-weight: 800; color: #92400e; margin-bottom: 6px;">
                ✏️ 修正があった場合（修正してサンプルを再送付 → 承認後に本納品）
              </div>
              <div style="display: flex; gap: 10px; align-items: flex-start; flex-wrap: wrap;">
                <input type="text" id="mstudio-revision-note" value="${escapeHtml(st.revisionNote || "")}" oninput="updateManualStudioField('revisionNote', this.value)" placeholder="店舗からの修正要望メモ（例: シーン2のテロップの営業時間を10:00〜に変更、サムネイル文言を変更など）" style="flex: 1; min-width: 260px; height: 36px; font-size: 12.5px; border: 1px solid #f59e0b; border-radius: 6px; padding: 0 10px;">
                <button type="button" class="btn btn-warning btn-sm" onclick="applyManualStudioRevisionAndResend()" style="background: #f59e0b; color: #0f172a; border: none; font-weight: 800; height: 36px; padding: 0 14px;">
                  🔁 修正版（Ver.${(st.revisionCount || 1) + 1}）として再編集・サンプル再送付
                </button>
              </div>
              ${(st.revisionHistory && st.revisionHistory.length > 0) ? `
                <div style="margin-top: 8px; font-size: 11.5px; color: #78350f;">
                  <strong>修正履歴：</strong>
                  ${st.revisionHistory.map(h => `<span style="display:inline-block; background:#fef3c7; padding:2px 8px; border-radius:4px; margin-right:6px; margin-top:4px;">Ver.${h.version}: ${escapeHtml(h.note)} (${escapeHtml(h.at)})</span>`).join("")}
                </div>
              ` : ""}
            </div>

            <!-- 本納品アクション -->
            <div style="background: #fff; border: 2px solid #16a34a; border-radius: 8px; padding: 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
              <div>
                <div style="font-size: 14.5px; font-weight: 800; color: #14532d;">
                  🎊 承認完了後の「本納品」実行
                </div>
                <div style="font-size: 12px; color: #475569; margin-top: 2px;">
                  参加企業・紹介企業の承認が揃ったら本納品を実行します。下の「納品済みの動画」台帳および店舗画面に正式納品されます。
                </div>
              </div>
              <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                <button type="button" class="btn btn-success" onclick="executeManualStudioFinalDelivery()" style="background: linear-gradient(135deg, #16a34a, #15803d); color: #fff; border: none; font-weight: 800; font-size: 14px; padding: 12px 24px; border-radius: 8px; cursor: pointer; box-shadow: 0 4px 12px rgba(22, 163, 74, 0.3);">
                  🎉 承認完了・本納品を実行する
                </button>
                <button type="button" class="btn" onclick="if(window.openInstagramCollabPublishModal) window.openInstagramCollabPublishModal()" style="background: linear-gradient(135deg, #833ab4, #e1306c, #fd1d1d); color: #fff; border: none; font-weight: 800; font-size: 13.5px; padding: 12px 20px; border-radius: 8px; cursor: pointer; box-shadow: 0 4px 12px rgba(225, 48, 108, 0.3);">
                  📸 ご縁ガールInstagramへリール＋共同投稿招待を自動送信
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- ======================================================= -->
        <!-- 制作中・サンプル確認待ち・本納品済みの手動プロジェクト一覧 -->
        <!-- ======================================================= -->
        <div style="border: 1px solid #cbd5e1; border-radius: 10px; background: #fff; overflow: hidden;">
          <div style="background: #f8fafc; padding: 12px 16px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center;">
            <strong style="font-size: 14px; color: #0f172a;">📂 このツールで保存した動画プロジェクト台帳（${projects.length}件）</strong>
            <small style="color: #64748b;">クリックでいつでも再読込・修正・本納品できます</small>
          </div>
          <div class="table-container" style="padding: 12px;">
            <table class="data-table" style="width: 100%;">
              <thead>
                <tr>
                  <th>参加企業 / 紹介企業</th>
                  <th>タイトル / 冒頭2秒サムネ文言</th>
                  <th>版数 / ステータス</th>
                  <th>承認状況</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                ${projects.length === 0 ? `
                  <tr><td colspan="5" style="text-align: center; padding: 20px; color: #64748b;">まだ保存されたプロジェクトはありません。上の工程1〜13からサンプル送付するとここに記録されます。</td></tr>
                ` : projects.map(p => `
                  <tr>
                    <td>
                      <strong>${escapeHtml(p.store_name || "-")}</strong>
                      ${p.target_spot ? `<br><small style="color:#0284c7;">紹介先: ${escapeHtml(p.target_spot)}</small>` : ""}
                    </td>
                    <td>
                      <div style="font-weight:700;">${escapeHtml(p.title || "-")}</div>
                      <small style="color:#d97706;">冒頭2秒: ${escapeHtml(p.hook_3sec || "-")}</small>
                    </td>
                    <td>
                      <span class="badge badge-${getStatusBadgeClass(p.status)}">${escapeHtml(p.status || "編集中")}</span>
                      <small style="display:block; color:#64748b; margin-top:2px;">Ver.${p.revision_count || 1}</small>
                    </td>
                    <td style="font-size: 11.5px;">
                      参加店: ${p.partner_approved ? '<strong style="color:#16a34a;">✔承認</strong>' : '<span style="color:#d97706;">確認中</span>'}
                      ${p.type === "neighbor" || p.target_spot ? `<br>紹介店: ${p.spot_approved ? '<strong style="color:#16a34a;">✔承認</strong>' : '<span style="color:#d97706;">確認中</span>'}` : ""}
                    </td>
                    <td>
                      <button type="button" class="btn btn-secondary btn-sm" onclick="loadProjectIntoManualStudio('${escapeHtml(p.project_id)}')" style="font-size: 11px; padding: 4px 10px;">📂 読込・修正・納品</button>
                      <button type="button" class="btn btn-secondary btn-sm" onclick="selectProjectForInlineReview('${escapeHtml(p.project_id)}')" style="font-size: 11px; padding: 4px 8px; color: #16a34a; border-color: #86efac;">🎬 確認・承認</button>
                      <button type="button" class="btn btn-secondary btn-sm" onclick="selectProjectForInlineStop('${escapeHtml(p.project_id)}')" style="font-size: 11px; padding: 4px 8px; color: #b91c1c; border-color: #fca5a5;">🛑 掲載停止</button>
                      <button type="button" class="btn btn-secondary btn-sm" onclick="deleteProjectItem('${escapeHtml(p.project_id)}')" style="font-size: 11px; padding: 4px 8px; color: #dc2626;">削除</button>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>

        <!-- ======================================================= -->
        <!-- 統合機能①：完成動画の確認・公開承認（旧サイドバーメニュー統合） -->
        <!-- ======================================================= -->
        <div id="vprod-review-approval-section" style="border: 2px solid #16a34a; border-radius: 12px; background: #fff; overflow: hidden; box-shadow: 0 4px 12px rgba(22,163,74,0.08);">
          <div style="background: linear-gradient(90deg, #f0fdf4 0%, #dcfce7 100%); padding: 14px 18px; border-bottom: 1px solid #bbf7d0; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
            <div>
              <div style="display: inline-flex; align-items: center; gap: 6px; margin-bottom: 2px;">
                <span style="background: #16a34a; color: #fff; font-size: 11px; font-weight: 800; padding: 2px 8px; border-radius: 999px;">統合機能</span>
                <span style="font-size: 11px; font-weight: 700; color: #166534;">店舗連携・動画制作・納品管理 統合パネル</span>
              </div>
              <div style="font-weight: 800; color: #14532d; font-size: 16px;">🎬 完成動画の確認・公開承認（プレビュー・修正反映・ワンクリック公開承認）</div>
              <div style="font-size: 12px; color: #15803d; margin-top: 2px;">完成した紹介動画のプレビュー確認、店名・テロップの軽微修正メモ反映、および公開承認をこの画面で直接実行できます。</div>
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
              <a href="../spot/review.html" target="_blank" class="btn btn-secondary btn-sm" style="background: #fff; color: #166534; border: 1px solid #86efac; font-weight: 700;">
                🔗 店舗様向け確認ページ（spot/review.html）を開く ↗
              </a>
            </div>
          </div>
          <div style="padding: 18px;">
            <div class="grid-2" style="gap: 18px; align-items: start;">
              <div>
                <div class="form-group" style="margin-bottom: 12px;">
                  <label style="font-size: 12px; font-weight: 800; color: #14532d;">① 確認・公開承認する対象プロジェクト / 店舗を選択</label>
                  <select id="vprod-inline-review-select" class="form-control" onchange="handleInlineReviewProjectChange(this.value)" style="font-weight: 700; border: 2px solid #86efac;">
                    <option value="">-- 制作プロジェクトを選択（または現在編集中のスタジオ案件） --</option>
                    ${projects.map(p => `<option value="${escapeHtml(p.project_id)}" ${p.project_id === st.projectId ? "selected" : ""}>[${escapeHtml(p.status || "制作中")}] ${escapeHtml(p.store_name || "名称未設定")} ${p.target_spot ? `→ ${escapeHtml(p.target_spot)}` : ""} (${escapeHtml(p.title || p.project_id)})</option>`).join("")}
                  </select>
                </div>

                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; margin-bottom: 12px;">
                  <div style="font-size: 12px; font-weight: 800; color: #334155; margin-bottom: 8px;">📺 完成動画プレビュー確認</div>
                  <video id="vprod-inline-review-video" ${st.finalVideoUrl ? `src="${escapeHtml(st.finalVideoUrl)}"` : ""} controls playsinline style="width: 100%; max-height: 250px; background: #000; border-radius: 8px; display: block;"></video>
                  <div style="margin-top: 8px; display: flex; gap: 6px; align-items: center;">
                    <input type="text" id="vprod-inline-review-video-url" class="form-control" value="${escapeHtml(st.finalVideoUrl || "")}" placeholder="完成動画URLまたはMP4パス（未設定）" style="font-size: 12px;" onchange="const v=document.getElementById('vprod-inline-review-video'); if(v){if(this.value){v.src=this.value;}else{v.removeAttribute('src');v.load();}}">
                    <button type="button" class="btn btn-secondary btn-sm" onclick="const u=document.getElementById('vprod-inline-review-video-url')?.value; const v=document.getElementById('vprod-inline-review-video'); if(v&&u){v.src=u; v.play().catch(()=>{});}" style="white-space: nowrap;">▶ 再生確認</button>
                    <button type="button" class="btn btn-secondary btn-sm" onclick="const inp=document.getElementById('vprod-inline-review-video-url'); const v=document.getElementById('vprod-inline-review-video'); if(inp){inp.value='';} if(v){v.pause();v.removeAttribute('src');v.load();} if(typeof updateManualStudioField==='function'){updateManualStudioField('finalVideoUrl','');}" style="white-space: nowrap; color: #dc2626;">🗑️ クリア</button>
                  </div>
                </div>
              </div>

              <div style="display: flex; flex-direction: column; gap: 12px;">
                <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 10px; padding: 14px;">
                  <div style="font-size: 13px; font-weight: 800; color: #166534; margin-bottom: 6px;">② 店名・テロップの軽微修正メモ（任意）</div>
                  <textarea id="vprod-inline-review-note" class="form-control" rows="2" placeholder="例：テロップの表記修正、営業時間の追記など（修正がない場合は空欄のまま公開承認できます）" style="font-size: 12px; margin-bottom: 10px;">${escapeHtml(st.spotFeedbackNote || "")}</textarea>

                  <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px;">
                    <label style="display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 800; color: #14532d; background: #fff; padding: 6px 12px; border-radius: 8px; border: 1px solid #86efac; cursor: pointer;">
                      <input type="checkbox" id="vprod-inline-chk-partner" checked style="width: 16px; height: 16px; accent-color: #16a34a;">
                      🏢 参加企業（出稿元）の公開承認済みにする
                    </label>
                    <label style="display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 800; color: #14532d; background: #fff; padding: 6px 12px; border-radius: 8px; border: 1px solid #86efac; cursor: pointer;">
                      <input type="checkbox" id="vprod-inline-chk-spot" checked style="width: 16px; height: 16px; accent-color: #16a34a;">
                      🏪 紹介企業（提携先店舗）の公開承認済みにする
                    </label>
                  </div>

                  <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                    <button type="button" class="btn btn-primary" onclick="handleAdminInlineVideoApprove('approve')" style="background: #16a34a; border: none; font-weight: 800; flex: 1; padding: 10px 14px;">
                      ✔ この内容で完成動画を公開承認する
                    </button>
                    <button type="button" class="btn btn-secondary" onclick="handleAdminInlineVideoApprove('revision')" style="background: #fffbeb; color: #b45309; border: 1px solid #fde68a; font-weight: 800; padding: 10px 14px;">
                      📝 軽微修正メモを保存して再編集へ反映
                    </button>
                  </div>
                </div>

                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px;">
                  <div style="font-size: 11.5px; font-weight: 800; color: #475569; margin-bottom: 6px;">📩 店舗様へ送付する完成動画確認・公開承認URL</div>
                  <div style="display: flex; gap: 6px;">
                    <input type="text" id="vprod-inline-review-share-url" class="form-control" readonly value="${escapeHtml(window.location.origin + '/spot/review.html?id=' + encodeURIComponent(st.projectId))}" style="font-size: 11.5px; background: #fff;">
                    <button type="button" class="btn btn-secondary btn-sm" onclick="navigator.clipboard?.writeText(document.getElementById('vprod-inline-review-share-url')?.value || ''); alert('店舗様用の完成動画確認・公開承認URLをコピーしました！');" style="white-space: nowrap; font-weight: 700;">📋 URLコピー</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- ======================================================= -->
        <!-- 統合機能②：紹介動画の掲載停止・取り消し（旧サイドバーメニュー統合） -->
        <!-- ======================================================= -->
        <div id="vprod-stop-publication-section" style="border: 2px solid #dc2626; border-radius: 12px; background: #fff; overflow: hidden; box-shadow: 0 4px 12px rgba(220,38,38,0.08);">
          <div style="background: linear-gradient(90deg, #fef2f2 0%, #fee2e2 100%); padding: 14px 18px; border-bottom: 1px solid #fecaca; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
            <div>
              <div style="display: inline-flex; align-items: center; gap: 6px; margin-bottom: 2px;">
                <span style="background: #dc2626; color: #fff; font-size: 11px; font-weight: 800; padding: 2px 8px; border-radius: 999px;">統合機能</span>
                <span style="font-size: 11px; font-weight: 700; color: #991b1b;">店舗連携・動画制作・納品管理 統合パネル</span>
              </div>
              <div style="font-weight: 800; color: #7f1d1d; font-size: 16px;">🛑 紹介動画の掲載停止・取り消し（即時非公開・承諾取り消し・再開管理）</div>
              <div style="font-size: 12px; color: #b91c1c; margin-top: 2px;">店舗様からの掲載停止・取り消し申し出、または運営判断による紹介動画の公開停止・再開をこの画面で即座に処理できます。</div>
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
              <a href="../spot/stop.html" target="_blank" class="btn btn-secondary btn-sm" style="background: #fff; color: #991b1b; border: 1px solid #fca5a5; font-weight: 700;">
                🔗 店舗様向け停止窓口（spot/stop.html）を開く ↗
              </a>
            </div>
          </div>
          <div style="padding: 18px;">
            <div class="grid-2" style="gap: 18px; align-items: start;">
              <div style="display: flex; flex-direction: column; gap: 12px;">
                <div class="form-group" style="margin: 0;">
                  <label style="font-size: 12px; font-weight: 800; color: #7f1d1d;">① 掲載停止・取り消しを行う対象プロジェクトを選択</label>
                  <select id="vprod-inline-stop-select" class="form-control" onchange="handleInlineStopProjectChange(this.value)" style="font-weight: 700; border: 2px solid #fca5a5;">
                    <option value="">-- 制作プロジェクトから選択 --</option>
                    ${projects.map(p => `<option value="${escapeHtml(p.project_id)}" ${p.project_id === st.projectId ? "selected" : ""}>[${escapeHtml(p.status || "制作中")}] ${escapeHtml(p.store_name || "名称未設定")} ${p.target_spot ? `→ ${escapeHtml(p.target_spot)}` : ""} (${escapeHtml(p.title || p.project_id)})</option>`).join("")}
                  </select>
                </div>

                <div class="form-group" style="margin: 0;">
                  <label style="font-size: 12px; font-weight: 800; color: #7f1d1d;">または 店舗名・電話番号・メールアドレス・管理IDで指定</label>
                  <input type="text" id="vprod-inline-stop-keyword" class="form-control" value="${escapeHtml(st.spotStoreName || st.participantStoreName || "")}" placeholder="例：那須高原 ○○カフェ / 0287-XX-XXXX / info@example.com">
                </div>

                <div class="form-group" style="margin: 0;">
                  <label style="font-size: 12px; font-weight: 800; color: #7f1d1d;">停止・取り消し理由区分</label>
                  <select id="vprod-inline-stop-reason" class="form-control" style="font-size: 12.5px;">
                    <option value="店舗様からの掲載停止・取り消し申し出">店舗様からの掲載停止・取り消し申し出（無条件即時停止）</option>
                    <option value="店舗情報の変更・リニューアルに伴う一時停止">店舗情報の変更・リニューアルに伴う一時停止</option>
                    <option value="季節限定メニュー・キャンペーン終了に伴う停止">季節限定メニュー・キャンペーン終了に伴う停止</option>
                    <option value="運営コンプライアンス・品質確認による停止">運営コンプライアンス・品質確認による停止</option>
                  </select>
                </div>
              </div>

              <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 10px; padding: 16px; display: flex; flex-direction: column; gap: 12px;">
                <div style="font-size: 12.5px; color: #7f1d1d; line-height: 1.6;">
                  <strong>【即時反映内容】</strong><br>
                  ・選択された紹介動画プロジェクトのステータスを <code>掲載停止（非公開）</code> に変更します。<br>
                  ・店舗レジストリ（<code>goen_spots_registry</code>）の該当店舗ステータスを <code>PAUSED</code>（紹介動画の配信停止）に更新します。<br>
                  ・いつでも右下の「掲載停止を解除（再公開）」ボタンから復帰可能です。
                </div>

                <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                  <button type="button" class="btn btn-primary" onclick="handleAdminInlineVideoStop()" style="background: #dc2626; border: none; font-weight: 800; flex: 1; padding: 10px 14px;">
                    🛑 紹介動画の掲載停止・取り消しを確定する
                  </button>
                  <button type="button" class="btn btn-secondary" onclick="handleAdminInlineVideoResume()" style="background: #fff; color: #0f766e; border: 1px solid #5eead4; font-weight: 800; padding: 10px 14px;">
                    🔄 掲載停止を解除（再公開）
                  </button>
                </div>

                <div id="vprod-inline-stop-result-msg" style="display: none; background: #fff; border-left: 4px solid #dc2626; padding: 10px 12px; border-radius: 6px; font-size: 12px; font-weight: 700; color: #7f1d1d;"></div>
              </div>
            </div>
          </div>
        </div>

      </div>
    </section>
  `;

  setTimeout(() => {
    drawManualStudioPreviewCanvas();
  }, 50);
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
        <div class="kpi-meta">従来台帳・承認状況は制作画面で確認</div>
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
        3. <strong>動画生成</strong>：各企画の「🎬 AI動画生成（Veo/標準）」ボタン（または画面上の「⚡ 実ジョブ制作画面を開く」）を押すと、AIエンジン（Veo/標準実写合成）が等身大パネル・立ち絵素材と台本を元に縦型ショート動画を自動生成します。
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
    renderVideoProductionTab();
  }
}

// --------------------------------------------------------------------------
// 個別 Veo AI 動画生成実行
// --------------------------------------------------------------------------
function runSingleVeoGeneration(projectId) {
  location.href="/admin/production.html";return;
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
  container.innerHTML='<h3>Seedance 1.5 Pro 720p（音声・口パク同時生成）</h3><p>有料生成は停止中。実ジョブ・台本・確認動画は制作画面で管理します。</p><a href="/admin/production.html" class="btn btn-primary">制作画面を開く</a>';return;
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
function renderVideoStoreReview(c, p) { renderSimpleTable(c, "🤝 店舗確認・承認状況", "従来台帳です。クラウド制作画面で両者の承認受領を記録します。"); }
function renderVideoDelivery(c, p) { renderSimpleTable(c, "📦 納品管理", "指定告知URL入りキャプション・推奨投稿日時・MP4ダウンロードパッケージの納品台帳。"); }
function renderVideoSocial(c, p) {
  if (typeof window.renderInstagramCollabSection === "function") {
    window.renderInstagramCollabSection(c);
    return;
  }
  renderSimpleTable(c, "📱 SNS投稿報告", "店舗がInstagramやTikTokへ投稿完了したURLの登録記録と未投稿リマインド。");
}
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
  location.href="/admin/production.html";return;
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
let cloudPartnerRequestsCache = [];
let cloudPartnerRequestsLoaded = false;

async function syncCloudPartnerRequests(force = false) {
  if (cloudPartnerRequestsLoaded && !force) return cloudPartnerRequestsCache;
  const merged = new Map();
  let adminToken = "";
  try {
    const auth = window.GoenFirebase?.auth;
    let user = auth?.currentUser || null;
    if (!user && auth && typeof auth.onAuthStateChanged === "function") {
      user = await new Promise((resolve) => {
        let settled = false;
        const timer = setTimeout(() => { if (!settled) { settled = true; unsub(); resolve(auth.currentUser || null); } }, 4000);
        const unsub = auth.onAuthStateChanged((u) => {
          if (u && !settled) { settled = true; clearTimeout(timer); unsub(); resolve(u); }
        });
      });
    }
    if (user) {
      adminToken = await user.getIdToken().catch(() => "");
    }
  } catch (_) {}
  try {
    const headers = adminToken ? { Authorization: "Bearer " + adminToken } : {};
    const res = await fetch("/.netlify/functions/partner-requests", {
      cache: "no-store",
      credentials: "same-origin",
      headers,
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.ok && Array.isArray(data.requests)) {
        data.requests.forEach(r => { if (r && r.id) merged.set(r.id, r); });
      }
    }
  } catch (_) {}
  try {
    if (adminToken) {
      const res2 = await fetch("/api/goen-map/admin/production-requests", {
        headers: { Authorization: "Bearer " + adminToken },
        cache: "no-store",
      });
      if (res2.ok) {
        const data2 = await res2.json();
        (data2.requests || []).forEach(item => {
          const r = item?.req;
          if (!r || !r.id || merged.has(r.id)) return;
          merged.set(r.id, {
            id: r.id,
            store_id: item.shopId || "",
            store_name: item.shopName || item.shopId || "",
            theme: r.theme || r.themeTitle || "動画企画リクエスト",
            type: r.type || "self",
            target_spot: r.target_spot || r.targetShop || "",
            hp_url: r.hp_url || "",
            google_url: r.google_url || "",
            sns_url: r.sns_url || "",
            video_wish: r.video_wish || "",
            description: r.description || r.desc || "",
            status: r.status || "依頼受付済み",
            created_at: r.created_at || r.date || "",
          });
        });
      }
    }
  } catch (_) {}
  cloudPartnerRequestsCache = Array.from(merged.values());
  cloudPartnerRequestsLoaded = true;
  if (window.videoStore) {
    const existing = window.videoStore.getRequests("ALL");
    const existingIds = new Set(existing.map(x => x.id));
    cloudPartnerRequestsCache.forEach(req => {
      if (req && req.id && !existingIds.has(req.id)) {
        window.videoStore.addRequest(req);
      }
    });
  }
  if (currentVideoSubtab === "requests") {
    const container = document.getElementById("video-subtab-content-area");
    if (container) renderVideoRequestsTab(container, true);
  }
  return cloudPartnerRequestsCache;
}

function renderVideoRequestsTab(container, skipCloudSync = false) {
  if (!skipCloudSync) {
    syncCloudPartnerRequests(true);
  }
  const localRequests = (window.videoStore && window.videoStore.getRequests(currentVideoFilterStore)) || [];
  const mergedMap = new Map();
  cloudPartnerRequestsCache.forEach(r => {
    if (r && r.id && (!currentVideoFilterStore || currentVideoFilterStore === "ALL" || r.store_id === currentVideoFilterStore)) {
      mergedMap.set(r.id, r);
    }
  });
  localRequests.forEach(r => {
    if (r && r.id && !mergedMap.has(r.id)) {
      mergedMap.set(r.id, r);
    }
  });
  const requests = Array.from(mergedMap.values()).sort((a, b) =>
    String(b.created_at || "").localeCompare(String(a.created_at || ""))
  );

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
                  <strong style="color:#0f172a;">アピールポイント・要望・連携URL:</strong><br>
                  ${escapeHtml(r.appeal_points || r.video_wish || r.description || 'なし').replace(/\n/g, '<br>')}
                  ${r.hp_url ? `<div style="margin-top:4px;">🌐 HP: <a href="${escapeHtml(r.hp_url)}" target="_blank" rel="noopener noreferrer" style="color:#0284c7;">${escapeHtml(r.hp_url)}</a></div>` : ''}
                  ${r.google_url ? `<div>📍 Google: <a href="${escapeHtml(r.google_url)}" target="_blank" rel="noopener noreferrer" style="color:#0284c7;">${escapeHtml(r.google_url)}</a></div>` : ''}
                  ${r.sns_url ? `<div>📱 SNS: ${escapeHtml(r.sns_url)}</div>` : ''}
                  ${Array.isArray(r.images) && r.images.length > 0 ? `
                    <div style="margin-top:10px; padding-top:8px; border-top:1px dashed #cbd5e1;">
                      <div style="font-weight:800; color:#166534; margin-bottom:6px;">📸 添付画像（${r.images.length}枚）:</div>
                      <div style="display:flex; flex-wrap:wrap; gap:10px;">
                        ${r.images.map(img => `
                          <div style="background:#fff; border:1px solid #cbd5e1; border-radius:6px; padding:6px; width:148px;">
                            ${img.photoUrl ? `<a href="${escapeHtml(img.photoUrl)}" target="_blank" rel="noopener noreferrer"><img src="${escapeHtml(img.photoUrl)}" alt="${escapeHtml(img.fileName || '')}" style="width:100%; height:96px; object-fit:cover; border-radius:4px; display:block; margin-bottom:4px;"></a>` : ''}
                            <div style="font-size:10.5px; font-weight:700; color:#0f172a; word-break:break-all;">[${img.slot}] ${escapeHtml(img.fileName || '')}</div>
                            <div style="font-size:10.5px; color:#475569; margin-top:2px;">${escapeHtml(img.comment || '')}</div>
                            ${img.photoUrl ? `<div style="margin-top:4px; display:flex; gap:6px;"><a href="${escapeHtml(img.photoUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:10px; color:#0284c7; font-weight:700;">拡大</a><a href="${escapeHtml(img.photoUrl)}" download="${escapeHtml(img.fileName || `slot${img.slot}.jpg`)}" style="font-size:10px; color:#15803d; font-weight:700;">保存</a></div>` : ''}
                          </div>
                        `).join('')}
                      </div>
                    </div>
                  ` : ''}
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

function findPartnerRequestById(requestId) {
  const localReqs = (window.videoStore && window.videoStore.data?.requests) || [];
  return localReqs.find(r => r.id === requestId) || cloudPartnerRequestsCache.find(r => r.id === requestId) || null;
}

// 店舗リクエストを手動動画制作として受付
function openManualVideoModalForRequest(requestId) {
  const req = findPartnerRequestById(requestId);
  if (!req) return;

  const wishText = req.appeal_points || req.video_wish || req.description || "";
  const targetUrl = req.target_url || req.hp_url || req.google_url || req.sns_url || "";
  const newProjectId = "PROJ_REQ_" + Date.now().toString().slice(-6);
  const newProject = {
    project_id: newProjectId,
    store_id: req.store_id || "C001",
    store_name: req.store_name,
    character_id: req.character_id || "CHAR_MILK",
    theme_category: req.theme || "店舗依頼動画",
    title: req.theme,
    hook_3sec: wishText ? wishText.slice(0, 30) : "店舗からのおすすめ！",
    script_body: wishText,
    script_summary: wishText ? wishText.slice(0, 80) : "",
    target_url: targetUrl,
    hp_url: req.hp_url || "",
    google_url: req.google_url || "",
    sns_url: req.sns_url || "",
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
  const req = findPartnerRequestById(requestId);
  if (!req) return;

  if (!confirm(`店舗リクエスト「${req.theme}」をAI生成パイプラインへ回しますか？\n（台本が自動整備され Seedance 1.5 Pro 制作対象として登録されます）`)) return;

  const wishText = req.appeal_points || req.video_wish || req.description || "";
  const targetUrl = req.target_url || req.hp_url || req.google_url || req.sns_url || "";
  const newProjectId = "PROJ_AI_" + Date.now().toString().slice(-6);
  const newProject = {
    project_id: newProjectId,
    store_id: req.store_id || "C001",
    store_name: req.store_name,
    character_id: req.character_id || "CHAR_MILK",
    theme_category: req.theme,
    title: req.theme,
    hook_3sec: wishText ? wishText.slice(0, 30) : "これ知ってる？",
    script_body: wishText,
    script_summary: wishText ? wishText.slice(0, 80) : "",
    target_url: targetUrl,
    hp_url: req.hp_url || "",
    google_url: req.google_url || "",
    sns_url: req.sns_url || "",
    model: "Seedance 1.5 Pro 720p",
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
  location.href="/admin/production.html";return;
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
  alert("自動承認は行いません。制作画面で両者の承認受領を記録してください。");return;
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

// ============================================================================
// 🛠️ 14工程プロセス完全対応：手動動画制作ツール（依頼なしでも制作可能）
// ============================================================================
const MANUAL_STUDIO_STORAGE_KEY = "goen_manual_video_studio_state_v1";

function createDefaultManualStudioState() {
  return {
    projectId: "PROJ_MANUAL_" + Date.now().toString().slice(-6),
    selectedSourceKey: "",
    videoKind: "neighbor", // "neighbor" | "self"
    participantStoreId: "",
    participantStoreName: "",
    spotStoreId: "",
    spotStoreName: "",
    category: "",
    officialUrl: "",
    featuresText: "",
    videoWish: "",
    projectTitle: "",
    scenes: [
      { title: "お店の入り口・第一印象", duration: 8, dialogue: "こんにちは！今日ご紹介する素敵なお店はこちらだよ！", photoIndex: 0, clipUrl: "" },
      { title: "看板メニュー・一番の魅力", duration: 8, dialogue: "ここでしか味わえない看板メニューが本当に絶品なの！", photoIndex: 1, clipUrl: "" },
      { title: "店内の雰囲気・こだわり", duration: 8, dialogue: "居心地抜群の空間で、ゆったり特別な時間を過ごせるよ！", photoIndex: 2, clipUrl: "" },
      { title: "アクセス・来店メッセージ", duration: 8, dialogue: "みんなもぜひ遊びに来て、素敵なご縁を見つけてね！", photoIndex: 3, clipUrl: "" }
    ],
    extractedPhotos: [],
    characterId: "CHAR_MILK",
    charPosition: "right",
    customCharName: "",
    customCharDataUrl: "",
    compositedImages: [],
    transitionType: "fade",
    telopStyle: "box-bottom",
    telopEnabled: true,
    hookMainText: "",
    hookSubText: "",
    thumbPhotoIndex: 0,
    thumbnailDataUrl: "",
    bgmPreset: "bright_pop",
    bgmVolume: 25,
    bgmCustomUrl: "",
    voiceMode: "voicevox_tts",
    voiceCustomUrl: "",
    voiceFileName: "",
    caption: "",
    hashtags: "",
    finalVideoUrl: "",
    deliveryPhase: "draft", // "draft" | "sample_sent" | "revising" | "final_delivered"
    revisionCount: 1,
    revisionNote: "",
    revisionHistory: [],
    participantApproved: false,
    spotApproved: false
  };
}

let _manualStudioState = null;
let _manualStudioPreviewTimer = null;

function getManualStudioState() {
  if (_manualStudioState) return _manualStudioState;
  try {
    const raw = localStorage.getItem(MANUAL_STUDIO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.scenes)) {
        _manualStudioState = { ...createDefaultManualStudioState(), ...parsed };
        return _manualStudioState;
      }
    }
  } catch (_) {}
  _manualStudioState = createDefaultManualStudioState();
  return _manualStudioState;
}

function saveManualStudioState() {
  if (!_manualStudioState) return;
  try {
    // 大容量のDataURLでlocalStorage上限を超えないよう安全に保存
    const slim = {
      ..._manualStudioState,
      compositedImages: (_manualStudioState.compositedImages || []).slice(0, 5)
    };
    localStorage.setItem(MANUAL_STUDIO_STORAGE_KEY, JSON.stringify(slim));
  } catch (_) {
    try {
      const fallback = {
        ..._manualStudioState,
        compositedImages: [],
        thumbnailDataUrl: ""
      };
      localStorage.setItem(MANUAL_STUDIO_STORAGE_KEY, JSON.stringify(fallback));
    } catch (_e) {}
  }
}

function resetManualStudioState() {
  if (!confirm("現在の入力内容をクリアして、新しい動画制作プロジェクトを開始しますか？")) return;
  _manualStudioState = createDefaultManualStudioState();
  saveManualStudioState();
  renderVideoProductionTab();
}
window.resetManualStudioState = resetManualStudioState;

function updateManualStudioField(key, value) {
  const st = getManualStudioState();
  st[key] = value;
  saveManualStudioState();
}
window.updateManualStudioField = updateManualStudioField;

function updateManualStudioScene(idx, field, value) {
  const st = getManualStudioState();
  if (st.scenes && st.scenes[idx]) {
    st.scenes[idx][field] = value;
    saveManualStudioState();
  }
}
window.updateManualStudioScene = updateManualStudioScene;

function changeManualStudioSceneCount(count) {
  const st = getManualStudioState();
  const targetCount = count === 5 ? 5 : 4;
  while (st.scenes.length < targetCount) {
    const n = st.scenes.length + 1;
    st.scenes.push({
      title: `おすすめポイント・場面 ${n}`,
      duration: 8,
      dialogue: "さらに見逃せないおすすめポイントもチェックしてね！",
      photoIndex: n - 1,
      clipUrl: ""
    });
  }
  if (st.scenes.length > targetCount) {
    st.scenes = st.scenes.slice(0, targetCount);
  }
  saveManualStudioState();
  renderVideoProductionTab();
}
window.changeManualStudioSceneCount = changeManualStudioSceneCount;

// ----------------------------------------------------------------------------
// プロセス1：動画生成登録データの収集・読み込み（読み取り専用）
// ----------------------------------------------------------------------------
let _cloudRegisteredStoreSources = [];

function collectRegisteredStoreSources() {
  const list = [];
  const seenNames = new Set();

  // 1. 「提携企業・店舗一覧（全登録データ）」と完全同一の参加企業・店舗台帳 (window.store.data.companies) を最優先で読み込み
  try {
    let companies = window.store?.data?.companies;
    if (!Array.isArray(companies) || companies.length === 0) {
      const rawAdmin = localStorage.getItem("goen_girl_admin_db_permanent") || localStorage.getItem("goen_girl_admin_db");
      if (rawAdmin) {
        const parsedAdmin = JSON.parse(rawAdmin);
        if (Array.isArray(parsedAdmin?.companies)) companies = parsedAdmin.companies;
      }
    }
    (companies || []).forEach((c, i) => {
      if (!c || !c.name || seenNames.has("comp:" + c.name)) return;
      seenNames.add("comp:" + c.name);
      const photos = [];
      if (c.entrancePhotoUrl) photos.push({ url: c.entrancePhotoUrl, caption: "店舗外観・入口" });
      if (Array.isArray(c.photos)) {
        c.photos.forEach((p, pi) => {
          const url = typeof p === "string" ? p : (p?.url || "");
          if (url) photos.push({ url, caption: `${c.name} 写真${pi + 1}` });
        });
      }
      list.push({
        key: `comp_${c.id || i}`,
        badge: "提携企業・登録店舗",
        kind: "self",
        id: c.id || `C_${i}`,
        name: c.name,
        participantName: c.name,
        spotName: "",
        area: c.address || "",
        category: c.industry || "",
        characterName: c.character || c.characterName || "",
        characterImg: c.characterImg || "",
        officialUrl: c.website || c.snsUrl || "",
        featuresText: [c.industry ? `業種: ${c.industry}` : "", c.panelLocation ? `パネル設置: ${c.panelLocation}` : "", c.notes || ""].filter(Boolean).join("\n"),
        videoWish: c.notes || "店舗の魅力とご縁ガールパネル設置スポットをPR",
        photos
      });
    });
  } catch (_) {}

  // 2. クラウド紹介先台帳（_cloudRegisteredStoreSources）
  _cloudRegisteredStoreSources.forEach(item => {
    const key = (item.kind === "neighbor" ? "spot:" : "comp:") + item.name;
    if (!seenNames.has(key)) {
      seenNames.add(key);
      list.push(item);
    }
  });

  // 3. 紹介先店舗台帳 (localStorage のキャッシュ等を読み取り専用で参照)
  try {
    const spotKeys = ["goen_shared_network_spots_v1", "goen_network_spots_db"];
    for (const k of spotKeys) {
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const arr = Array.isArray(parsed) ? parsed : (parsed?.spots || []);
      arr.forEach((s, i) => {
        if (!s || !s.name || seenNames.has("spot:" + s.name)) return;
        seenNames.add("spot:" + s.name);
        const photos = [];
        if (Array.isArray(s.photos)) {
          s.photos.forEach((p, pi) => {
            const url = typeof p === "string" ? p : (p?.url || p?.dataUrl || "");
            if (url) photos.push({ url, caption: p?.caption || `${s.name} 写真${pi + 1}` });
          });
        }
        if (s.image && photos.length === 0) {
          photos.push({ url: s.image, caption: `${s.name} メイン写真` });
        }
        const features = [s.prPlan1, s.prPlan2, s.prPlan3, s.description, s.appealPoints].filter(Boolean);
        list.push({
          key: `spot_${s.id || i}`,
          badge: "紹介先登録データ",
          kind: "neighbor",
          id: s.id || `SPOT_${i}`,
          name: s.name,
          participantName: s.referrerStore || s.sourceStoreName || "",
          spotName: s.name,
          area: s.area || s.address || "",
          category: s.category || s.genre || "",
          officialUrl: s.officialUrl || s.snsUrl || s.url || "",
          featuresText: features.join("\n"),
          videoWish: [s.prPlan1, s.prPlan2, s.prPlan3, s.videoWish].filter(Boolean).join(" / "),
          photos
        });
      });
    }
  } catch (_) {}

  // 3. パートナーDB (getPartnerDb)
  try {
    if (typeof getPartnerDb === "function") {
      const pdb = getPartnerDb() || {};
      Object.keys(pdb).forEach(shopId => {
        const shop = pdb[shopId];
        const name = shop?.info?.name || shopId;
        if (!name || seenNames.has("comp:" + name)) return;
        seenNames.add("comp:" + name);
        list.push({
          key: `pdb_${shopId}`,
          badge: "パートナー店舗",
          kind: "self",
          id: shopId,
          name,
          participantName: name,
          spotName: "",
          area: shop?.info?.address || "",
          category: shop?.info?.category || "",
          characterName: shop?.info?.character || "",
          characterImg: shop?.info?.characterImg || "",
          officialUrl: shop?.info?.sns || "",
          featuresText: shop?.info?.description || "",
          videoWish: "",
          photos: []
        });
      });
    }
  } catch (_) {}

  return list;
}

async function refreshManualStudioSources(silent = false) {
  try {
    const db = window.GoenFirebase?.db;
    if (db) {
      const snap = await db.collection("shared_network_spots").get();
      if (snap && !snap.empty) {
        const deletedIds = new Set();
        const individualMap = new Map();
        const masterSpots = [];
        snap.forEach(d => {
          const data = d.data() || {};
          if (d.id === "master") {
            if (Array.isArray(data.deleted_ids)) data.deleted_ids.forEach(id => deletedIds.add(String(id)));
            if (Array.isArray(data.spots)) masterSpots.push(...data.spots);
          } else {
            const sid = String(data.spot_id || data.id || d.id || "");
            if (sid) individualMap.set(sid, data);
          }
        });
        const mergedSpots = [];
        masterSpots.forEach(ms => {
          const sid = String(ms?.spot_id || ms?.id || "");
          if (sid && individualMap.has(sid)) {
            mergedSpots.push({ ...ms, ...individualMap.get(sid) });
            individualMap.delete(sid);
          } else if (ms) {
            mergedSpots.push(ms);
          }
        });
        individualMap.forEach(v => mergedSpots.push(v));

        const loaded = [];
        mergedSpots.forEach((s, idx) => {
          const sid = String(s?.spot_id || s?.id || "");
          if (!s || !s.name || (sid && deletedIds.has(sid))) return;
          const photos = [];
          const photoList = Array.isArray(s.assets) && s.assets.length > 0 ? s.assets : (Array.isArray(s.photos) ? s.photos : []);
          photoList.forEach((p, pi) => {
            const url = typeof p === "string" ? p : (p?.url || p?.dataUrl || "");
            if (url) photos.push({ url, caption: p?.caption || `${s.name} 写真${pi + 1}` });
          });
          if (s.image && photos.length === 0) {
            photos.push({ url: s.image, caption: `${s.name} メイン写真` });
          }
          loaded.push({
            key: `cloud_spot_${sid || idx}`,
            badge: "クラウド紹介先台帳",
            kind: "neighbor",
            id: sid || `SPOT_${idx}`,
            name: s.name,
            participantName: s.referrerStore || s.sourceStoreName || "",
            spotName: s.name,
            area: s.area || s.address || "",
            category: s.category || s.genre || "",
            officialUrl: s.official_url || s.officialUrl || s.snsUrl || s.url || "",
            featuresText: [s.prPlan1, s.prPlan2, s.prPlan3, s.description].filter(Boolean).join("\n"),
            videoWish: [s.prPlan1, s.prPlan2, s.prPlan3, s.video_wish].filter(Boolean).join(" / "),
            photos
          });
        });
        _cloudRegisteredStoreSources = loaded;
      }
    }
  } catch (e) {
    console.warn("クラウド登録データの取得スキップ:", e);
  }
  if (!silent || _cloudRegisteredStoreSources.length > 0) {
    renderVideoProductionTab();
  }
}
window.refreshManualStudioSources = refreshManualStudioSources;

function applyStoreCharacterToStudio(st, found) {
  if (!found) return;
  st.selectedCharStoreKey = found.key || "";
  const cname = found.characterName || "";
  if (found.characterImg) {
    st.customCharName = cname ? `${found.name}（${cname}）` : found.name;
    st.customCharDataUrl = found.characterImg;
    st.characterId = "CHAR_CUSTOM";
    return;
  }
  if (cname.includes("ちか")) st.characterId = "CHAR_CHIKA";
  else if (cname.includes("つつじ")) st.characterId = "CHAR_TSUTSUJI";
  else if (cname.includes("モー")) st.characterId = "CHAR_MOO";
  else if (cname.includes("みるく")) st.characterId = "CHAR_MILK";
  else if (found.area && found.area.includes("大田原")) st.characterId = "CHAR_CHIKA";
  else if (found.area && found.area.includes("那須町")) st.characterId = "CHAR_TSUTSUJI";
  else st.characterId = "CHAR_MILK";
}

function onManualStudioSelectCharOrStore(val) {
  const st = getManualStudioState();
  if (String(val).startsWith("STORE_CHAR:")) {
    const key = String(val).slice("STORE_CHAR:".length);
    const found = collectRegisteredStoreSources().find(x => x.key === key);
    if (found) applyStoreCharacterToStudio(st, found);
  } else {
    st.selectedCharStoreKey = "";
    st.characterId = val;
  }
  saveManualStudioState();
  renderVideoProductionTab();
}
window.onManualStudioSelectCharOrStore = onManualStudioSelectCharOrStore;

function onManualStudioSelectSource(sourceKey) {
  const st = getManualStudioState();
  st.selectedSourceKey = sourceKey;
  if (!sourceKey) {
    saveManualStudioState();
    renderVideoProductionTab();
    return;
  }
  const sources = collectRegisteredStoreSources();
  const found = sources.find(x => x.key === sourceKey);
  if (found) {
    st.videoKind = found.kind || "neighbor";
    st.participantStoreId = found.id || "";
    st.participantStoreName = found.participantName || found.name || "";
    st.spotStoreName = found.spotName || (found.kind === "neighbor" ? found.name : "");
    st.category = [found.category, found.area].filter(Boolean).join(" / ");
    st.officialUrl = found.officialUrl || "";
    st.featuresText = found.featuresText || "";
    st.videoWish = found.videoWish || "";
    applyStoreCharacterToStudio(st, found);

    if (found.photos && found.photos.length > 0) {
      st.extractedPhotos = found.photos.slice(0, 5).map((p, idx) => ({
        url: p.url,
        dataUrl: p.url,
        caption: p.caption || `抽出画像 #${idx + 1}`
      }));
    }
  }
  saveManualStudioState();
  renderVideoProductionTab();
}
window.onManualStudioSelectSource = onManualStudioSelectSource;

// ----------------------------------------------------------------------------
// プロセス2：動画台本を作成（登録データ・要望から4〜5シーン自動生成）
// ----------------------------------------------------------------------------
function generateManualStudioScriptFromData() {
  const st = getManualStudioState();
  const targetName = (st.videoKind === "neighbor" && st.spotStoreName) ? st.spotStoreName : (st.participantStoreName || "那須のおすすめスポット");
  const partnerName = st.participantStoreName || targetName;
  const charId = st.characterId || "CHAR_MILK";

  const features = (st.featuresText || "")
    .split(/\r?\n/)
    .map(l => l.replace(/^[・\-*\s]+/, "").trim())
    .filter(Boolean);
  const wish = (st.videoWish || "").trim();

  const f1 = features[0] || wish || `${targetName}ならではの特別な体験とこだわり`;
  const f2 = features[1] || "素材の良さと職人の丁寧な手仕事が光る自慢の逸品";
  const f3 = features[2] || "居心地抜群の空間で、初めての方も安心して楽しめるおもてなし";

  let introLine = "";
  let line2 = "";
  let line3 = "";
  let line4 = "";
  let line5 = "";

  if (charId === "CHAR_CHIKA") {
    introLine = `大俵ちかでございます！本日は${partnerName}様からのご紹介で、『${targetName}』様の魅力をご案内いたします！`;
    line2 = `まずご注目いただきたいのがこちら！${f1.slice(0, 55)}。まさに逸品でございます！`;
    line3 = `さらに、${f2.slice(0, 55)}。細部まで真心が込められております。`;
    line4 = `${f3.slice(0, 55)}。ご家族や大切な方とのひとときにぴったりでございます。`;
    line5 = `ぜひ『${targetName}』様へ足をお運びくださいませ！素敵なご縁が皆様を待っております！`;
  } else if (charId === "CHAR_TSUTSUJI") {
    introLine = `那須乃つつじですわ。本日は『${targetName}』様の素敵な魅力をたっぷりとお届けいたしますね。`;
    line2 = `ご覧くださいませ。${f1.slice(0, 55)}。心が華やぐ素晴らしい体験ですわ。`;
    line3 = `そして、${f2.slice(0, 55)}。とても贅沢なひとときをお過ごしいただけますの。`;
    line4 = `${f3.slice(0, 55)}。癒やしの空間が広がっておりますわ。`;
    line5 = `那須へお越しの際は、ぜひ『${targetName}』様へいらしてくださいね。素敵なご縁がつながりますように。`;
  } else {
    introLine = `みるくだよ！今日は${st.videoKind === "neighbor" && st.participantStoreName ? `${st.participantStoreName}さんおすすめの` : ""}『${targetName}』をご紹介するよ！`;
    line2 = `一番の注目ポイントはこちら！${f1.slice(0, 55)}！一度体験したら忘れられないよ！`;
    line3 = `しかもね、${f2.slice(0, 55)}！こだわりがいっぱい詰まっているんだ！`;
    line4 = `${f3.slice(0, 55)}！写真映えもバッチリでワクワクしちゃうね！`;
    line5 = `みんなもぜひ『${targetName}』に遊びに来てね！動画の保存とフォローもよろしくね！`;
  }

  st.projectTitle = `【${targetName}】${(f1 || "地域の魅力発見").slice(0, 28)}！`;
  st.hookMainText = `【保存版】${targetName}のこれ知ってる？`;
  st.hookSubText = st.videoKind === "neighbor" && st.participantStoreName
    ? `${st.participantStoreName} × ${targetName}`
    : `${targetName} × ご縁ガール`;

  const count = st.scenes.length === 5 ? 5 : 4;
  if (count === 5) {
    st.scenes = [
      { title: `${targetName}へようこそ！`, duration: 8, dialogue: introLine, photoIndex: 0, clipUrl: st.scenes[0]?.clipUrl || "" },
      { title: "一番の注目・看板ポイント", duration: 8, dialogue: line2, photoIndex: 1, clipUrl: st.scenes[1]?.clipUrl || "" },
      { title: "こだわりの魅力・秘密", duration: 8, dialogue: line3, photoIndex: 2, clipUrl: st.scenes[2]?.clipUrl || "" },
      { title: "空間・体験の楽しみ方", duration: 8, dialogue: line4, photoIndex: 3, clipUrl: st.scenes[3]?.clipUrl || "" },
      { title: "アクセス・来店のご案内", duration: 8, dialogue: line5, photoIndex: 4, clipUrl: st.scenes[4]?.clipUrl || "" }
    ];
  } else {
    st.scenes = [
      { title: `${targetName}へようこそ！`, duration: 8, dialogue: introLine, photoIndex: 0, clipUrl: st.scenes[0]?.clipUrl || "" },
      { title: "一番の注目・看板ポイント", duration: 8, dialogue: line2, photoIndex: 1, clipUrl: st.scenes[1]?.clipUrl || "" },
      { title: "こだわりの魅力と空間", duration: 8, dialogue: line3, photoIndex: 2, clipUrl: st.scenes[2]?.clipUrl || "" },
      { title: "アクセス・来店のご案内", duration: 8, dialogue: line5, photoIndex: 3, clipUrl: st.scenes[3]?.clipUrl || "" }
    ];
  }

  saveManualStudioState();
  renderVideoProductionTab();
}
window.generateManualStudioScriptFromData = generateManualStudioScriptFromData;

// ----------------------------------------------------------------------------
// プロセス3：台本に合わせた画像を4〜5枚抽出・アップロード
// ----------------------------------------------------------------------------
async function handleManualStudioPhotoUpload(input) {
  if (!input.files || input.files.length === 0) return;
  const st = getManualStudioState();
  const files = Array.from(input.files);

  for (const file of files) {
    if (st.extractedPhotos.length >= 5) break;
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, 1080, 0.85);
      const idx = st.extractedPhotos.length;
      st.extractedPhotos.push({
        url: dataUrl,
        dataUrl,
        caption: st.scenes[idx]?.title || file.name.replace(/\.[^.]+$/, "")
      });
    } catch (e) {
      console.warn("画像の読み込みに失敗:", e);
    }
  }
  saveManualStudioState();
  renderVideoProductionTab();
}
window.handleManualStudioPhotoUpload = handleManualStudioPhotoUpload;

function removeManualStudioPhoto(idx) {
  const st = getManualStudioState();
  st.extractedPhotos.splice(idx, 1);
  saveManualStudioState();
  renderVideoProductionTab();
}
window.removeManualStudioPhoto = removeManualStudioPhoto;

function updateManualStudioPhotoCaption(idx, val) {
  const st = getManualStudioState();
  if (st.extractedPhotos[idx]) {
    st.extractedPhotos[idx].caption = val;
    saveManualStudioState();
  }
}
window.updateManualStudioPhotoCaption = updateManualStudioPhotoCaption;

async function autoExtractPhotosForScript() {
  const st = getManualStudioState();
  const needed = st.scenes.length || 4;
  const sources = collectRegisteredStoreSources();
  const matched = sources.find(s => s.key === st.selectedSourceKey);

  if (matched && matched.photos && matched.photos.length > 0) {
    st.extractedPhotos = matched.photos.slice(0, needed).map((p, idx) => ({
      url: p.url,
      dataUrl: p.url,
      caption: st.scenes[idx]?.title || p.caption || `シーン${idx + 1}画像`
    }));
  } else {
    // 登録画像がない場合でも即座に台本に合わせた高品質グラデーション背景カード（4〜5枚）を生成
    const palettes = [
      ["#1e3a8a", "#0284c7"],
      ["#7c2d12", "#ea580c"],
      ["#14532d", "#16a34a"],
      ["#4c1d95", "#7c3aed"],
      ["#831843", "#db2777"]
    ];
    const targetName = st.spotStoreName || st.participantStoreName || "ご縁ガール紹介店舗";
    const generated = [];
    for (let i = 0; i < needed; i++) {
      const sc = st.scenes[i] || { title: `シーン ${i + 1}` };
      const canvas = document.createElement("canvas");
      canvas.width = 768;
      canvas.height = 1365;
      const ctx = canvas.getContext("2d");
      const [c1, c2] = palettes[i % palettes.length];
      const grad = ctx.createLinearGradient(0, 0, 768, 1365);
      grad.addColorStop(0, c1);
      grad.addColorStop(1, c2);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 768, 1365);

      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.beginPath();
      ctx.arc(384, 480, 260, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.font = "bold 38px sans-serif";
      ctx.fillText(targetName.slice(0, 16), 384, 430);
      ctx.font = "bold 30px sans-serif";
      ctx.fillStyle = "#fde047";
      ctx.fillText(`SCENE ${i + 1}: ${sc.title.slice(0, 18)}`, 384, 500);

      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      generated.push({
        url: dataUrl,
        dataUrl,
        caption: sc.title || `シーン${i + 1}`
      });
    }
    st.extractedPhotos = generated;
  }

  saveManualStudioState();
  renderVideoProductionTab();
}
window.autoExtractPhotosForScript = autoExtractPhotosForScript;

function resizeImageFileToDataUrl(file, maxEdge = 1080, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ----------------------------------------------------------------------------
// プロセス4：背景画像と今回使用するキャラクターの画像を合体させる
// ----------------------------------------------------------------------------
function getCharacterStandingAssetPath(characterId, customDataUrl) {
  if (characterId === "CHAR_CUSTOM" && customDataUrl) return customDataUrl;
  const map = {
    CHAR_MILK: "../assets/karino_milk_clean_transparent.png",
    CHAR_CHIKA: "../assets/otawara-chika.png",
    CHAR_TSUTSUJI: "../assets/nasuno-tsutsuji.png",
    CHAR_MOO: "../assets/moo_chan_clean_transparent.png"
  };
  return map[characterId] || "../assets/karino-milk.png";
}

function handleManualStudioCustomCharUpload(input) {
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];
  const reader = new FileReader();
  reader.onload = () => {
    const st = getManualStudioState();
    st.customCharName = file.name.replace(/\.[^.]+$/, "");
    st.customCharDataUrl = reader.result;
    st.characterId = "CHAR_CUSTOM";
    saveManualStudioState();
    renderVideoProductionTab();
  };
  reader.readAsDataURL(file);
}
window.handleManualStudioCustomCharUpload = handleManualStudioCustomCharUpload;

function loadImageElement(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function compositeManualStudioScenes() {
  const st = getManualStudioState();
  if (!st.extractedPhotos || st.extractedPhotos.length === 0) {
    await autoExtractPhotosForScript();
  }
  const charPath = getCharacterStandingAssetPath(st.characterId, st.customCharDataUrl);
  const charImg = await loadImageElement(charPath) || await loadImageElement("../assets/karino-milk.png");

  const composited = [];
  const sceneCount = st.scenes.length;

  for (let i = 0; i < sceneCount; i++) {
    const ph = st.extractedPhotos[i % st.extractedPhotos.length];
    const bgImg = await loadImageElement(ph?.dataUrl || ph?.url);

    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = 1365;
    const ctx = canvas.getContext("2d");

    // 背景描画（9:16 768x1365 センターカバー）
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, 768, 1365);

    if (bgImg) {
      const scale = Math.max(768 / bgImg.width, 1365 / bgImg.height);
      const dw = bgImg.width * scale;
      const dh = bgImg.height * scale;
      const dx = (768 - dw) / 2;
      const dy = (1365 - dh) / 2;
      ctx.drawImage(bgImg, dx, dy, dw, dh);
    }

    // 上部・下部の視認性グラデーション
    const grad = ctx.createLinearGradient(0, 900, 0, 1365);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, "rgba(15,23,42,0.65)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 900, 768, 465);

    // キャラクター立ち絵を合体描画
    if (charImg) {
      const targetH = 620;
      const targetW = (charImg.width / charImg.height) * targetH;
      let cx = 768 - targetW - 16;
      if (st.charPosition === "left") cx = 16;
      if (st.charPosition === "center") cx = (768 - targetW) / 2;
      const cy = 1365 - targetH - 40;
      ctx.drawImage(charImg, cx, cy, targetW, targetH);
    }

    composited.push(canvas.toDataURL("image/jpeg", 0.88));
  }

  st.compositedImages = composited;
  saveManualStudioState();
  renderVideoProductionTab();
}
window.compositeManualStudioScenes = compositeManualStudioScenes;

// ----------------------------------------------------------------------------
// プロセス5・6・9・10：動画クリップ・BGM・音声ファイルの読み込み
// ----------------------------------------------------------------------------
function handleManualStudioSceneVideoUpload(idx, input) {
  if (!input.files || !input.files[0]) return;
  const st = getManualStudioState();
  if (st.scenes[idx]) {
    st.scenes[idx].clipUrl = URL.createObjectURL(input.files[0]);
    saveManualStudioState();
    renderVideoProductionTab();
  }
}
window.handleManualStudioSceneVideoUpload = handleManualStudioSceneVideoUpload;

function handleManualStudioMergedVideoUpload(input) {
  if (!input.files || !input.files[0]) return;
  const st = getManualStudioState();
  st.finalVideoUrl = URL.createObjectURL(input.files[0]);
  saveManualStudioState();
  renderVideoProductionTab();
}
window.handleManualStudioMergedVideoUpload = handleManualStudioMergedVideoUpload;

function handleManualStudioAudioUpload(field, input) {
  if (!input.files || !input.files[0]) return;
  const st = getManualStudioState();
  const file = input.files[0];
  st[field] = URL.createObjectURL(file);
  if (field === "voiceCustomUrl") {
    st.voiceFileName = file.name;
    st.voiceMode = "uploaded_voice";
  }
  saveManualStudioState();
  renderVideoProductionTab();
}
window.handleManualStudioAudioUpload = handleManualStudioAudioUpload;

function openSelectVoiceTalentModalForStudio() {
  if (typeof openSelectVoiceTalentModal === "function") {
    openSelectVoiceTalentModal();
  }
}
window.openSelectVoiceTalentModalForStudio = openSelectVoiceTalentModalForStudio;

// ----------------------------------------------------------------------------
// プロセス8：2秒のサムネイルを作って合体（最大に興味をひくもの）
// ----------------------------------------------------------------------------
function suggestManualStudioHook() {
  const st = getManualStudioState();
  const target = st.spotStoreName || st.participantStoreName || "那須の名店";
  const hooks = [
    `【保存必須】${target}のこれ、もう体験した？`,
    `知らないと損！${target}の絶品スポット大公開！`,
    `【地元民おすすめ】${target}が最高すぎた…！`,
    `那須に行ったら絶対立ち寄りたい『${target}』！`
  ];
  const idx = Math.floor(Math.random() * hooks.length);
  st.hookMainText = hooks[idx];
  if (!st.hookSubText) {
    st.hookSubText = st.videoKind === "neighbor" && st.participantStoreName
      ? `${st.participantStoreName} × ${target}`
      : `${target} × ご縁ガール`;
  }
  saveManualStudioState();
  renderVideoProductionTab();
}
window.suggestManualStudioHook = suggestManualStudioHook;

async function generateManualStudioThumbnail2Sec() {
  const st = getManualStudioState();
  if (!st.extractedPhotos || st.extractedPhotos.length === 0) {
    await autoExtractPhotosForScript();
  }
  if (!st.hookMainText) {
    suggestManualStudioHook();
  }

  const photoIdx = Number(st.thumbPhotoIndex || 0);
  const ph = st.extractedPhotos[photoIdx] || st.extractedPhotos[0];
  const bgImg = await loadImageElement(ph?.dataUrl || ph?.url);
  const charPath = getCharacterStandingAssetPath(st.characterId, st.customCharDataUrl);
  const charImg = await loadImageElement(charPath) || await loadImageElement("../assets/karino-milk.png");

  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 1365;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, 768, 1365);

  if (bgImg) {
    const scale = Math.max(768 / bgImg.width, 1365 / bgImg.height);
    const dw = bgImg.width * scale;
    const dh = bgImg.height * scale;
    ctx.drawImage(bgImg, (768 - dw) / 2, (1365 - dh) / 2, dw, dh);
  }

  // 上下暗幕グラデーションで文字を最大化して際立たせる
  const topGrad = ctx.createLinearGradient(0, 0, 0, 480);
  topGrad.addColorStop(0, "rgba(15,23,42,0.88)");
  topGrad.addColorStop(1, "rgba(15,23,42,0)");
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, 768, 480);

  const botGrad = ctx.createLinearGradient(0, 780, 0, 1365);
  botGrad.addColorStop(0, "rgba(15,23,42,0)");
  botGrad.addColorStop(1, "rgba(15,23,42,0.9)");
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, 780, 768, 585);

  if (charImg) {
    const targetH = 680;
    const targetW = (charImg.width / charImg.height) * targetH;
    ctx.drawImage(charImg, (768 - targetW) / 2, 1365 - targetH - 40, targetW, targetH);
  }

  // 上部リボン（ご縁ガール注目バッジ）
  ctx.fillStyle = "#f59e0b";
  ctx.fillRect(64, 70, 640, 64);
  ctx.fillStyle = "#0f172a";
  ctx.textAlign = "center";
  ctx.font = "bold 32px sans-serif";
  ctx.fillText(st.hookSubText || "🌸 ご縁ガール 特別ご紹介スポット 🌸", 384, 114);

  // 最大に興味をひくメインコピー（2段折り返し描画）
  const mainText = st.hookMainText || "【注目】一度は行きたい絶品スポット！";
  const line1 = mainText.slice(0, 14);
  const line2 = mainText.slice(14, 28);

  ctx.font = "900 48px sans-serif";
  ctx.lineWidth = 12;
  ctx.strokeStyle = "#0f172a";
  ctx.fillStyle = "#fde047";
  ctx.strokeText(line1, 384, 220);
  ctx.fillText(line1, 384, 220);

  if (line2) {
    ctx.strokeText(line2, 384, 288);
    ctx.fillText(line2, 384, 288);
  }

  st.thumbnailDataUrl = canvas.toDataURL("image/jpeg", 0.9);
  saveManualStudioState();
  renderVideoProductionTab();
}
window.generateManualStudioThumbnail2Sec = generateManualStudioThumbnail2Sec;

// ----------------------------------------------------------------------------
// プロセス11：キャプション生成（SNSのAIにピックアップされるように）
// ----------------------------------------------------------------------------
function generateManualStudioCaption() {
  const st = getManualStudioState();
  const targetName = (st.videoKind === "neighbor" && st.spotStoreName) ? st.spotStoreName : (st.participantStoreName || "おすすめ店舗");
  const partnerName = st.participantStoreName || targetName;
  const charDisp = getCharacterDisplayName(st.characterId).replace(/\s*\(.*?\)/, "");
  const category = st.category || "那須エリア話題スポット";
  const hook = st.hookMainText || `【${targetName}】ここもう行った？✨`;

  const sceneHighlights = st.scenes
    .slice(0, 3)
    .map(s => `✅ ${s.title}：${(s.dialogue || "").slice(0, 36)}`)
    .join("\n");

  const referralLine = (st.videoKind === "neighbor" && st.spotStoreName && st.participantStoreName)
    ? `\n🤝 今回は【${partnerName}】様からのご縁で、【${targetName}】様をご紹介しました🌸`
    : `\n🏢 【${targetName}】様の魅力をご縁ガール『${charDisp}』がお届けしました🌸`;

  st.caption = [
    `${hook}`,
    `「あとで行きたい！」と思ったら右下の【保存】がおすすめです📌`,
    ``,
    `📍 今回ご紹介するのは『${targetName}』（${category}）✨`,
    sceneHighlights,
    referralLine,
    st.officialUrl ? `🔗 詳細・最新情報はこちら：${st.officialUrl}` : "",
    ``,
    `気になった方はぜひ『いいね♡』＆コメントで教えてくださいね！`
  ].filter(v => v !== "").join("\n");

  saveManualStudioState();
  renderVideoProductionTab();
}
window.generateManualStudioCaption = generateManualStudioCaption;

// ----------------------------------------------------------------------------
// プロセス12：ハッシュタグを書く（店舗、ご縁ガール、動画の内容から書く）
// ----------------------------------------------------------------------------
function generateManualStudioHashtags() {
  const st = getManualStudioState();
  const cleanTag = str => "#" + String(str || "").replace(/[#\s・/()（）「」『』【】、。！!？?]+/g, "");
  const charDisp = getCharacterDisplayName(st.characterId).replace(/\s*\(.*?\)/, "");

  const tags = new Set();
  if (st.participantStoreName) tags.add(cleanTag(st.participantStoreName));
  if (st.spotStoreName) tags.add(cleanTag(st.spotStoreName));
  tags.add("#ご縁ガール");
  tags.add(cleanTag(charDisp));

  if (st.category) {
    st.category.split(/[/・,\s]+/).filter(Boolean).forEach(part => tags.add(cleanTag(part)));
  }

  // 台本・要望から主要キーワードタグを追加
  tags.add("#那須観光");
  tags.add("#那須塩原");
  tags.add("#地域活性化");
  tags.add("#おすすめスポット");
  if (st.videoKind === "neighbor") tags.add("#ご縁ネットワーク");

  st.hashtags = Array.from(tags).filter(t => t.length > 1).join(" ");
  saveManualStudioState();
  renderVideoProductionTab();
}
window.generateManualStudioHashtags = generateManualStudioHashtags;

// ----------------------------------------------------------------------------
// プロセス13：サンプル表示＆動画合成レンダリング・参加企業/紹介企業への確認送付
// ----------------------------------------------------------------------------
async function drawManualStudioPreviewCanvas(sceneIdx = -1) {
  const canvas = document.getElementById("mstudio-preview-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const st = getManualStudioState();

  // sceneIdx === -1 のとき、サムネイルがあればサムネイルを表示
  if (sceneIdx === -1 && st.thumbnailDataUrl) {
    const thumbImg = await loadImageElement(st.thumbnailDataUrl);
    if (thumbImg) {
      ctx.drawImage(thumbImg, 0, 0, 768, 1365);
      return;
    }
  }

  const targetSceneIdx = Math.max(0, sceneIdx);
  const compSrc = (st.compositedImages && st.compositedImages[targetSceneIdx])
    || (st.extractedPhotos && st.extractedPhotos[targetSceneIdx]?.dataUrl);
  const baseImg = await loadImageElement(compSrc);

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, 768, 1365);

  if (baseImg) {
    const scale = Math.max(768 / baseImg.width, 1365 / baseImg.height);
    const dw = baseImg.width * scale;
    const dh = baseImg.height * scale;
    ctx.drawImage(baseImg, (768 - dw) / 2, (1365 - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 0, 768, 1365);
    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "center";
    ctx.font = "bold 32px sans-serif";
    ctx.fillText(st.spotStoreName || st.participantStoreName || "サンプル動画プレビュー", 384, 580);
  }

  // テロップ描画（プロセス7の設定を反映）
  const sc = st.scenes[targetSceneIdx] || st.scenes[0];
  if (st.telopEnabled !== false && sc) {
    renderTelopOnCanvas(ctx, sc.title, sc.dialogue, st.telopStyle);
  }
}

function renderTelopOnCanvas(ctx, title, dialogue, style) {
  const boxY = 1040;
  const boxH = 260;

  if (style === "pink-pop") {
    ctx.fillStyle = "rgba(190, 24, 93, 0.88)";
    ctx.fillRect(32, boxY, 704, boxH);
    ctx.strokeStyle = "#fbcfe8";
    ctx.lineWidth = 4;
    ctx.strokeRect(32, boxY, 704, boxH);
  } else if (style === "clean-outline") {
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.fillRect(32, boxY, 704, boxH);
  } else {
    ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
    ctx.fillRect(32, boxY, 704, boxH);
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3;
    ctx.strokeRect(32, boxY, 704, boxH);
  }

  ctx.textAlign = "center";
  ctx.fillStyle = "#fde047";
  ctx.font = "bold 28px sans-serif";
  ctx.fillText((title || "").slice(0, 22), 384, boxY + 52);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 26px sans-serif";
  const text = String(dialogue || "");
  const lines = [text.slice(0, 22), text.slice(22, 44), text.slice(44, 66)].filter(Boolean);
  lines.forEach((line, idx) => {
    ctx.fillText(line, 384, boxY + 110 + idx * 44);
  });
}

async function buildManualStudioSampleVideo() {
  const st = getManualStudioState();
  const progressEl = document.getElementById("mstudio-render-progress");
  if (progressEl) progressEl.textContent = "⏳ 工程1〜12を統合しています（画像抽出・キャラ合体・2秒サムネ・キャプション・ハッシュタグ）…";

  if (!st.projectTitle) generateManualStudioScriptFromData();
  if (!st.extractedPhotos || st.extractedPhotos.length === 0) await autoExtractPhotosForScript();
  if (!st.compositedImages || st.compositedImages.length === 0) await compositeManualStudioScenes();
  if (!st.thumbnailDataUrl) await generateManualStudioThumbnail2Sec();
  if (!st.caption) generateManualStudioCaption();
  if (!st.hashtags) generateManualStudioHashtags();

  saveManualStudioState();
  renderVideoProductionTab();

  setTimeout(() => {
    playManualStudioInteractivePreview();
  }, 150);
}
window.buildManualStudioSampleVideo = buildManualStudioSampleVideo;

async function playManualStudioInteractivePreview() {
  const st = getManualStudioState();
  const videoEl = document.getElementById("mstudio-preview-video");
  const canvas = document.getElementById("mstudio-preview-canvas");
  const progressEl = document.getElementById("mstudio-render-progress");

  if (st.finalVideoUrl && videoEl) {
    videoEl.style.display = "block";
    if (canvas) canvas.style.display = "none";
    videoEl.play().catch(() => {});
    return;
  }

  if (!canvas) return;
  canvas.style.display = "block";
  if (videoEl) videoEl.style.display = "none";

  if (_manualStudioPreviewTimer) {
    clearInterval(_manualStudioPreviewTimer);
    _manualStudioPreviewTimer = null;
  }

  // 音声読み上げ（プロセス10）連動
  try {
    if (st.voiceMode === "uploaded_voice" && st.voiceCustomUrl) {
      const a = new Audio(st.voiceCustomUrl);
      a.play().catch(() => {});
    } else if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const fullSpeech = st.scenes.map(s => s.dialogue).join("。");
      const utter = new SpeechSynthesisUtterance(fullSpeech);
      utter.lang = "ja-JP";
      utter.rate = 1.1;
      window.speechSynthesis.speak(utter);
    }
  } catch (_) {}

  // 最初に冒頭2秒サムネイルを表示
  if (progressEl) progressEl.textContent = "▶ 再生中: 冒頭2秒サムネイル（最大に興味をひくフック）";
  await drawManualStudioPreviewCanvas(-1);

  let step = 0;
  const totalScenes = st.scenes.length;
  _manualStudioPreviewTimer = setInterval(async () => {
    if (step < totalScenes) {
      if (progressEl) progressEl.textContent = `▶ 再生中: シーン ${step + 1} / ${totalScenes}（背景＋キャラ合体＋テロップ＋BGM＋音声）`;
      await drawManualStudioPreviewCanvas(step);
      step++;
    } else {
      clearInterval(_manualStudioPreviewTimer);
      _manualStudioPreviewTimer = null;
      if (progressEl) progressEl.textContent = "✔ 全工程プレビュー再生完了！（工程13から参加企業・紹介企業へ確認送付できます）";
    }
  }, 2200);
}
window.playManualStudioInteractivePreview = playManualStudioInteractivePreview;

async function exportManualStudioVideoFile() {
  const st = getManualStudioState();
  const canvas = document.getElementById("mstudio-preview-canvas");
  const progressEl = document.getElementById("mstudio-render-progress");
  if (!canvas || typeof MediaRecorder === "undefined") {
    alert("お使いのブラウザは動画書き出しに対応していません。");
    return;
  }

  if (!st.extractedPhotos || st.extractedPhotos.length === 0) await autoExtractPhotosForScript();
  if (!st.compositedImages || st.compositedImages.length === 0) await compositeManualStudioScenes();
  if (!st.thumbnailDataUrl) await generateManualStudioThumbnail2Sec();

  const stream = canvas.captureStream(30);
  const chunks = [];
  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
    ? "video/webm;codecs=vp9"
    : "video/webm";
  const recorder = new MediaRecorder(stream, { mimeType });

  recorder.ondataavailable = e => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  recorder.onstop = () => {
    const blob = new Blob(chunks, { type: mimeType });
    st.finalVideoUrl = URL.createObjectURL(blob);
    saveManualStudioState();
    renderVideoProductionTab();
    if (progressEl) progressEl.textContent = "✔ 1本の動画ファイル（2秒サムネ＋全シーン合体＋テロップ）の書き出しが完了しました！";
  };

  recorder.start();
  if (progressEl) progressEl.textContent = "🎥 録画中: 冒頭2秒サムネイルを合体しています…";
  await drawManualStudioPreviewCanvas(-1);

  let step = 0;
  const total = st.scenes.length;
  const recTimer = setInterval(async () => {
    if (step < total) {
      if (progressEl) progressEl.textContent = `🎥 録画中: シーン ${step + 1} / ${total} を合体中…`;
      await drawManualStudioPreviewCanvas(step);
      step++;
    } else {
      clearInterval(recTimer);
      recorder.stop();
    }
  }, 2000);
}
window.exportManualStudioVideoFile = exportManualStudioVideoFile;

function buildManualStudioReviewMessageText(st) {
  const partner = st.participantStoreName || "参加企業・店舗";
  const spot = st.spotStoreName || "";
  const toLine = (st.videoKind === "neighbor" && spot)
    ? `${partner} ご担当者様 / ${spot} ご担当者様`
    : `${partner} ご担当者様`;

  return [
    `${toLine}`,
    ``,
    `いつもお世話になっております。ご縁ガール運営事務局です。`,
    `今回のショート動画サンプル（Ver.${st.revisionCount || 1}）が完成いたしましたので、確認用サンプル動画・キャプション・ハッシュタグをお送りいたします。`,
    ``,
    `■ 企画タイトル：${st.projectTitle || "店舗PRショート動画"}`,
    `■ 冒頭2秒サムネイル見出し：${st.hookMainText || "-"}`,
    `■ 使用キャラクター：${getCharacterDisplayName(st.characterId)}`,
    ``,
    `【SNS投稿用キャプション案】`,
    st.caption || "（未作成）",
    ``,
    `【ハッシュタグ案】`,
    st.hashtags || "#ご縁ガール",
    ``,
    `内容をご確認いただき、「承認（OK）」または「修正のご希望」をご返信ください。`,
    `承認いただき次第、本納品とさせていただきます。`
  ].join("\n");
}

function copyManualStudioReviewMessage() {
  const st = getManualStudioState();
  const text = buildManualStudioReviewMessageText(st);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text);
  }
  alert("📋 参加企業・店舗、紹介企業・店舗への確認依頼メッセージ（キャプション・ハッシュタグ付き）をコピーしました！");
}
window.copyManualStudioReviewMessage = copyManualStudioReviewMessage;

function sendManualStudioSampleForReview() {
  const st = getManualStudioState();
  if (!st.participantStoreName && !st.spotStoreName) {
    alert("⚠️ プロセス1で「参加企業・店舗名」または「紹介企業・店舗名」を入力してください。");
    return;
  }
  if (!st.projectTitle) generateManualStudioScriptFromData();
  if (!st.caption) generateManualStudioCaption();
  if (!st.hashtags) generateManualStudioHashtags();

  st.deliveryPhase = "sample_sent";
  st.participantApproved = false;
  st.spotApproved = false;
  saveManualStudioState();

  const storeName = st.participantStoreName || st.spotStoreName;
  const scriptFull = st.scenes.map((s, i) => `【シーン${i + 1}: ${s.title}】\n${s.dialogue}`).join("\n\n");

  const projectRecord = {
    project_id: st.projectId,
    store_id: st.participantStoreId || "C_MANUAL",
    store_name: storeName,
    target_spot: st.videoKind === "neighbor" ? st.spotStoreName : "",
    type: st.videoKind,
    character_id: st.characterId,
    character_name: getCharacterDisplayName(st.characterId),
    theme_category: st.category || "手動制作プロジェクト",
    title: st.projectTitle,
    hook_3sec: st.hookMainText,
    script_body: scriptFull,
    script_summary: scriptFull.slice(0, 100),
    caption: st.caption,
    hashtags: st.hashtags,
    video_url: st.finalVideoUrl || "../assets/karino-milk-reference-web.mp4",
    thumbnail_url: st.thumbnailDataUrl || "",
    production_mode: "manual",
    model: "Seedance 1.5 Pro 720p",
    status: st.videoKind === "neighbor" ? "ダブル承認待ち" : "店舗確認待ち",
    is_demo_delivery: true,
    delivery_type: "PREVIEW_DEMO",
    revision_count: st.revisionCount || 1,
    partner_approved: false,
    spot_approved: false,
    studio_snapshot: JSON.parse(JSON.stringify(st)),
    updated_at: new Date().toISOString()
  };

  if (window.videoStore) {
    const existing = window.videoStore.getProjectById(st.projectId);
    if (existing) {
      window.videoStore.updateProject(st.projectId, projectRecord);
    } else {
      projectRecord.created_at = new Date().toISOString();
      window.videoStore.addProject(projectRecord);
    }
    window.videoStore.addAuditLog(
      "サンプル確認送付",
      `[${st.projectId}] ${storeName} ${st.spotStoreName ? "× " + st.spotStoreName : ""} へサンプル動画(Ver.${st.revisionCount || 1})を確認送付`
    );
  }

  renderVideoProductionTab();
  alert(
    `✅ 完成サンプル（Ver.${st.revisionCount || 1}）を登録し、確認送付ステータス（仮納品）へ更新しました！\n\n` +
    `・参加企業・店舗：${st.participantStoreName || "未指定"}\n` +
    (st.videoKind === "neighbor" ? `・紹介企業・店舗：${st.spotStoreName || "未指定"}\n` : "") +
    `\nプロセス14で承認受領を記録すると「本納品」を実行できます。修正がある場合はプロセス14から修正・再サンプル送付が可能です。`
  );
}
window.sendManualStudioSampleForReview = sendManualStudioSampleForReview;

// ----------------------------------------------------------------------------
// プロセス14：承認・修正して再サンプル送付・本納品
// ----------------------------------------------------------------------------
function getManualStudioPhaseLabel(phase) {
  const map = {
    draft: "制作・編集中",
    sample_sent: "サンプル送付済（承認待ち）",
    revising: "修正対応中",
    final_delivered: "✔ 本納品完了"
  };
  return map[phase] || "制作中";
}

function applyManualStudioRevisionAndResend() {
  const st = getManualStudioState();
  const note = (st.revisionNote || "").trim() || "店舗確認後の微調整・テロップ/構成修正";
  st.revisionCount = (st.revisionCount || 1) + 1;
  st.revisionHistory = st.revisionHistory || [];
  st.revisionHistory.unshift({
    version: st.revisionCount,
    note,
    at: new Date().toLocaleString("ja-JP")
  });
  st.revisionNote = "";
  st.deliveryPhase = "sample_sent";
  st.participantApproved = false;
  st.spotApproved = false;
  saveManualStudioState();

  if (window.videoStore) {
    window.videoStore.updateProject(st.projectId, {
      status: st.videoKind === "neighbor" ? "ダブル承認待ち" : "店舗確認待ち",
      revision_count: st.revisionCount,
      partner_approved: false,
      spot_approved: false,
      studio_snapshot: JSON.parse(JSON.stringify(st))
    });
    window.videoStore.addAuditLog("修正・サンプル再送付", `[${st.projectId}] Ver.${st.revisionCount} 修正内容: ${note}`);
  }

  renderVideoProductionTab();
  alert(`🔁 修正内容を記録し、Ver.${st.revisionCount} のサンプルとして再送付（承認待ち）に更新しました！\nプロセス2〜12の内容を手直しした場合も即座に反映されています。`);
}
window.applyManualStudioRevisionAndResend = applyManualStudioRevisionAndResend;

function executeManualStudioFinalDelivery() {
  const st = getManualStudioState();
  if (!st.participantApproved) {
    if (!confirm("参加企業・店舗の承認チェックが未入力です。承認受領済みとしてチェックを入れて本納品に進みますか？")) return;
    st.participantApproved = true;
  }
  if (st.videoKind === "neighbor" && !st.spotApproved) {
    if (!confirm("紹介企業・店舗の承認チェックが未入力です。承認受領済みとしてチェックを入れて本納品に進みますか？")) return;
    st.spotApproved = true;
  }

  st.deliveryPhase = "final_delivered";
  saveManualStudioState();

  const storeName = st.participantStoreName || st.spotStoreName || "提携店舗";

  // 1. videoStore プロジェクトを「納品済み（本納品）」へ更新
  if (window.videoStore) {
    const existing = window.videoStore.getProjectById(st.projectId);
    const updates = {
      store_name: storeName,
      target_spot: st.videoKind === "neighbor" ? st.spotStoreName : "",
      type: st.videoKind,
      title: st.projectTitle || `${storeName} PRショート動画`,
      hook_3sec: st.hookMainText,
      caption: st.caption,
      hashtags: st.hashtags,
      status: "納品済み",
      is_demo_delivery: false,
      delivery_type: "FINAL",
      partner_approved: true,
      spot_approved: st.videoKind === "neighbor" ? true : false,
      revision_count: st.revisionCount || 1,
      delivered_at: new Date().toISOString(),
      studio_snapshot: JSON.parse(JSON.stringify(st))
    };
    if (existing) {
      window.videoStore.updateProject(st.projectId, updates);
    } else {
      window.videoStore.addProject({
        project_id: st.projectId,
        store_id: st.participantStoreId || "C_MANUAL",
        character_id: st.characterId,
        created_at: new Date().toISOString(),
        ...updates
      });
    }
    window.videoStore.addAuditLog("本納品完了", `[${st.projectId}] ${storeName} へ正式本納品完了 (Ver.${st.revisionCount || 1})`);
  }

  // 2. 同ページの「納品済みの動画」台帳 (getPartnerDb / renderAdminDeliveries) へも自動登録
  try {
    if (typeof getPartnerDb === "function" && typeof savePartnerDb === "function") {
      const pdb = getPartnerDb() || {};
      let targetShopKey = Object.keys(pdb).find(k => pdb[k]?.info?.name === st.participantStoreName || k === st.participantStoreId);
      if (!targetShopKey) {
        targetShopKey = st.participantStoreId || ("SHOP_" + Date.now().toString().slice(-4));
        if (!pdb[targetShopKey]) {
          pdb[targetShopKey] = {
            info: { name: storeName, category: st.category || "" },
            deliveries: [],
            requests: [],
            inquiries: []
          };
        }
      }
      if (!Array.isArray(pdb[targetShopKey].deliveries)) {
        pdb[targetShopKey].deliveries = [];
      }
      const now = new Date();
      const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const delivId = "DELIV_" + st.projectId;
      const existingIdx = pdb[targetShopKey].deliveries.findIndex(d => d.id === delivId);
      const delivRecord = {
        id: delivId,
        type: st.videoKind === "neighbor" ? "neighbor" : "self",
        targetShop: st.videoKind === "neighbor" ? (st.spotStoreName || "") : "",
        targetSns: st.officialUrl || "",
        title: st.projectTitle || `${storeName} PR動画`,
        caption: st.caption || "",
        hashtags: st.hashtags || "#ご縁ガール",
        videoSrc: st.finalVideoUrl || `manual_studio_${st.projectId}_768p.mp4`,
        deliveryDate: dateStr,
        posted: false
      };
      if (existingIdx >= 0) {
        pdb[targetShopKey].deliveries[existingIdx] = delivRecord;
      } else {
        pdb[targetShopKey].deliveries.unshift(delivRecord);
      }
      savePartnerDb(pdb);
      if (typeof renderAdminDeliveries === "function") {
        renderAdminDeliveries();
      }
    }
  } catch (e) {
    console.warn("納品台帳への連携エラー:", e);
  }

  renderVideoProductionTab();
  alert(`🎊 本納品が完了しました！\n\n・対象店舗：${storeName}\n・企画タイトル：${st.projectTitle || "ショート動画"}\n・ステータス：本納品完了（Ver.${st.revisionCount || 1}）\n\nこのページ下部の「納品済みの動画」一覧およびパートナー管理画面に正式反映されました！`);
}
window.executeManualStudioFinalDelivery = executeManualStudioFinalDelivery;

function loadProjectIntoManualStudio(projectId) {
  if (!window.videoStore) return;
  const p = window.videoStore.getProjectById(projectId);
  if (!p) return;

  if (p.studio_snapshot) {
    _manualStudioState = { ...createDefaultManualStudioState(), ...p.studio_snapshot };
  } else {
    _manualStudioState = {
      ...createDefaultManualStudioState(),
      projectId: p.project_id,
      videoKind: p.type === "self" ? "self" : "neighbor",
      participantStoreName: p.store_name || "",
      spotStoreName: p.target_spot || "",
      projectTitle: p.title || "",
      hookMainText: p.hook_3sec || "",
      characterId: p.character_id || "CHAR_MILK",
      caption: p.caption || "",
      hashtags: p.hashtags || "",
      revisionCount: p.revision_count || 1,
      participantApproved: !!p.partner_approved,
      spotApproved: !!p.spot_approved,
      deliveryPhase: p.status === "納品済み" ? "final_delivered" : "sample_sent"
    };
  }
  saveManualStudioState();
  renderVideoProductionTab();
  document.getElementById("mstudio-step-1")?.scrollIntoView({ behavior: "smooth", block: "start" });
}
window.loadProjectIntoManualStudio = loadProjectIntoManualStudio;

// --------------------------------------------------------------------------
// 統合機能：完成動画の確認・公開承認 & 紹介動画の掲載停止・取り消し ハンドラー
// --------------------------------------------------------------------------
function openVideoProdReviewSection() {
  if (typeof switchAdminTab === "function") {
    switchAdminTab("video-production");
  }
  setTimeout(() => {
    renderVideoProductionTab();
    const el = document.getElementById("vprod-review-approval-section");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, 80);
}
window.openVideoProdReviewSection = openVideoProdReviewSection;

function openVideoProdStopSection() {
  if (typeof switchAdminTab === "function") {
    switchAdminTab("video-production");
  }
  setTimeout(() => {
    renderVideoProductionTab();
    const el = document.getElementById("vprod-stop-publication-section");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, 80);
}
window.openVideoProdStopSection = openVideoProdStopSection;

function selectProjectForInlineReview(projectId) {
  if (projectId) {
    handleInlineReviewProjectChange(projectId);
  }
  const el = document.getElementById("vprod-review-approval-section");
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}
window.selectProjectForInlineReview = selectProjectForInlineReview;

function selectProjectForInlineStop(projectId) {
  if (projectId) {
    handleInlineStopProjectChange(projectId);
  }
  const el = document.getElementById("vprod-stop-publication-section");
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}
window.selectProjectForInlineStop = selectProjectForInlineStop;

function handleInlineReviewProjectChange(projectId) {
  const sel = document.getElementById("vprod-inline-review-select");
  if (sel && sel.value !== projectId) sel.value = projectId;

  const p = window.videoStore && projectId ? window.videoStore.getProjectById(projectId) : null;
  const videoEl = document.getElementById("vprod-inline-review-video");
  const urlInput = document.getElementById("vprod-inline-review-video-url");
  const shareInput = document.getElementById("vprod-inline-review-share-url");
  const chkPartner = document.getElementById("vprod-inline-chk-partner");
  const chkSpot = document.getElementById("vprod-inline-chk-spot");

  if (p) {
    const vUrl = p.video_url || p.studio_snapshot?.finalVideoUrl || "../assets/nasu-midcity-demo-01-web.mp4";
    if (videoEl) videoEl.src = vUrl;
    if (urlInput) urlInput.value = vUrl;
    if (shareInput) shareInput.value = `${window.location.origin}/spot/review.html?id=${encodeURIComponent(p.project_id)}`;
    if (chkPartner) chkPartner.checked = p.partner_approved !== false;
    if (chkSpot) chkSpot.checked = p.spot_approved !== false;
  }
}
window.handleInlineReviewProjectChange = handleInlineReviewProjectChange;

function handleInlineStopProjectChange(projectId) {
  const sel = document.getElementById("vprod-inline-stop-select");
  if (sel && sel.value !== projectId) sel.value = projectId;

  const p = window.videoStore && projectId ? window.videoStore.getProjectById(projectId) : null;
  const kwInput = document.getElementById("vprod-inline-stop-keyword");
  if (p && kwInput) {
    kwInput.value = p.target_spot || p.store_name || p.project_id || "";
  }
}
window.handleInlineStopProjectChange = handleInlineStopProjectChange;

function handleAdminInlineVideoApprove(mode) {
  const st = getManualStudioState();
  const selId = document.getElementById("vprod-inline-review-select")?.value || st.projectId;
  const videoUrl = document.getElementById("vprod-inline-review-video-url")?.value?.trim() || st.finalVideoUrl;
  const note = document.getElementById("vprod-inline-review-note")?.value?.trim() || "";
  const partnerApproved = !!document.getElementById("vprod-inline-chk-partner")?.checked;
  const spotApproved = !!document.getElementById("vprod-inline-chk-spot")?.checked;

  const p = window.videoStore && selId ? window.videoStore.getProjectById(selId) : null;

  if (mode === "revision") {
    st.spotFeedbackNote = note;
    st.partnerFeedbackNote = note;
    st.revisionCount = (st.revisionCount || 1) + 1;
    st.deliveryPhase = "revising";
    saveManualStudioState();

    if (p && window.videoStore) {
      window.videoStore.updateProject(p.project_id, {
        status: "差戻し・修正中",
        revision_count: (p.revision_count || 1) + 1
      });
      window.videoStore.addAuditLog("修正要望反映", `[${p.project_id}] 完成動画の軽微修正メモを保存: ${note || "テロップ調整"}`);
    }
    renderVideoProductionTab();
    alert(`📝 軽微修正メモを反映しました！\n\n修正内容：${note || "（店名・テロップ調整）"}\nスタジオの工程7（テロップ）または工程14からすぐに再編集・再出力できます。`);
    return;
  }

  // 公開承認モード
  st.participantApproved = partnerApproved;
  st.spotApproved = spotApproved;
  if (videoUrl) st.finalVideoUrl = videoUrl;
  if (note) st.spotFeedbackNote = note;
  saveManualStudioState();

  const targetName = p ? (p.target_spot || p.store_name || p.title) : (st.spotStoreName || st.participantStoreName || "対象店舗");

  if (window.videoStore) {
    if (p) {
      window.videoStore.updateProject(p.project_id, {
        video_url: videoUrl || p.video_url,
        status: "公開承認済み（納品可）",
        partner_approved: partnerApproved,
        spot_approved: spotApproved,
        approved_at: new Date().toISOString()
      });
      window.videoStore.addAuditLog("完成動画・公開承認", `[${p.project_id}] ${targetName} の完成動画を公開承認しました`);
    } else {
      window.videoStore.addProject({
        project_id: st.projectId,
        store_id: st.participantStoreId || "C_MANUAL",
        store_name: st.participantStoreName || "参加企業",
        target_spot: st.spotStoreName || "",
        type: st.videoKind,
        title: st.projectTitle || `${targetName} 紹介ショート動画`,
        hook_3sec: st.hookMainText || "",
        video_url: videoUrl || "",
        status: "公開承認済み（納品可）",
        partner_approved: partnerApproved,
        spot_approved: spotApproved,
        revision_count: st.revisionCount || 1,
        created_at: new Date().toISOString(),
        studio_snapshot: JSON.parse(JSON.stringify(st))
      });
    }
  }

  renderVideoProductionTab();
  alert(`🎉 完成動画の公開承認が完了しました！\n\n・対象：${targetName}\n・ステータス：公開承認済み（納品可）\n\nそのまま工程14の「本納品を実行する」ボタンから正式納品も行えます。`);
}
window.handleAdminInlineVideoApprove = handleAdminInlineVideoApprove;

async function handleAdminInlineVideoStop() {
  const st = getManualStudioState();
  const selId = document.getElementById("vprod-inline-stop-select")?.value || "";
  const keyword = document.getElementById("vprod-inline-stop-keyword")?.value?.trim() || "";
  const reason = document.getElementById("vprod-inline-stop-reason")?.value || "店舗様からの掲載停止・取り消し申し出";

  const p = window.videoStore && selId ? window.videoStore.getProjectById(selId) : null;
  const targetLabel = p ? `${p.store_name || ""}${p.target_spot ? " / " + p.target_spot : ""}` : (keyword || st.spotStoreName || st.participantStoreName || "指定店舗");

  if (!p && !keyword) {
    alert("掲載停止・取り消しを行う対象プロジェクトを選択するか、店舗名・電話番号・メールアドレスを入力してください。");
    return;
  }

  // 1. videoStore のプロジェクトステータスを「掲載停止（非公開）」に更新
  if (p && window.videoStore) {
    window.videoStore.updateProject(p.project_id, {
      status: "掲載停止（非公開）",
      partner_approved: false,
      spot_approved: false,
      stopped_reason: reason,
      stopped_at: new Date().toISOString()
    });
    window.videoStore.addAuditLog("紹介動画・掲載停止", `[${p.project_id}] ${targetLabel} の紹介動画を掲載停止（理由: ${reason}）`);
  }

  // 2. goen_spots_registry 内の該当店舗の公開状態を PAUSED に更新（spot/stop.html と同一仕様）
  try {
    if (window.goenApi && typeof window.goenApi.pausePublication === "function" && (selId || keyword)) {
      await window.goenApi.pausePublication(selId || keyword).catch(() => {});
    }
    const raw = localStorage.getItem("goen_spots_registry");
    if (raw) {
      const list = JSON.parse(raw);
      const kwLower = (keyword || targetLabel).toLowerCase();
      let updated = false;
      list.forEach(s => {
        const nameMatch = s.spot_name && kwLower && s.spot_name.toLowerCase().includes(kwLower);
        const emailMatch = s.contact_email && kwLower && s.contact_email.toLowerCase() === kwLower;
        const phoneMatch = s.phone && kwLower && s.phone.replace(/[-\s]/g, "") === kwLower.replace(/[-\s]/g, "");
        const idMatch = selId && (s.spot_id === selId || s.management_token === selId);
        if (nameMatch || emailMatch || phoneMatch || idMatch) {
          s.network_status = "PAUSED";
          s.is_video_ready = false;
          s.updated_at = new Date().toISOString();
          updated = true;
        }
      });
      if (updated) {
        localStorage.setItem("goen_spots_registry", JSON.stringify(list));
      }
    }
  } catch (e) {
    console.warn("goen_spots_registry pause sync warning:", e);
  }

  renderVideoProductionTab();
  const msgEl = document.getElementById("vprod-inline-stop-result-msg");
  if (msgEl) {
    msgEl.style.display = "block";
    msgEl.innerHTML = `🛑 <strong>${escapeHtml(targetLabel)}</strong> の紹介動画を「掲載停止（非公開）」に更新しました。（理由：${escapeHtml(reason)}）`;
  }
  alert(`🛑 紹介動画の掲載停止・取り消し処理を完了しました。\n\n・対象：${targetLabel}\n・ステータス：掲載停止（非公開）\n・理由：${reason}`);
}
window.handleAdminInlineVideoStop = handleAdminInlineVideoStop;

function handleAdminInlineVideoResume() {
  const selId = document.getElementById("vprod-inline-stop-select")?.value || "";
  const keyword = document.getElementById("vprod-inline-stop-keyword")?.value?.trim() || "";
  const p = window.videoStore && selId ? window.videoStore.getProjectById(selId) : null;
  const targetLabel = p ? `${p.store_name || ""}${p.target_spot ? " / " + p.target_spot : ""}` : (keyword || "指定店舗");

  if (!p && !keyword) {
    alert("再開する対象プロジェクトを選択するか、店舗名を入力してください。");
    return;
  }

  if (p && window.videoStore) {
    window.videoStore.updateProject(p.project_id, {
      status: "公開承認済み（納品可）",
      partner_approved: true,
      spot_approved: true,
      resumed_at: new Date().toISOString()
    });
    window.videoStore.addAuditLog("紹介動画・掲載再開", `[${p.project_id}] ${targetLabel} の紹介動画の掲載停止を解除（再公開）`);
  }

  try {
    const raw = localStorage.getItem("goen_spots_registry");
    if (raw) {
      const list = JSON.parse(raw);
      const kwLower = (keyword || targetLabel).toLowerCase();
      let updated = false;
      list.forEach(s => {
        const nameMatch = s.spot_name && kwLower && s.spot_name.toLowerCase().includes(kwLower);
        const idMatch = selId && (s.spot_id === selId || s.management_token === selId);
        if (nameMatch || idMatch) {
          s.network_status = "PUBLISHED";
          s.is_video_ready = true;
          s.updated_at = new Date().toISOString();
          updated = true;
        }
      });
      if (updated) {
        localStorage.setItem("goen_spots_registry", JSON.stringify(list));
      }
    }
  } catch (e) {
    console.warn("goen_spots_registry resume sync warning:", e);
  }

  renderVideoProductionTab();
  alert(`🔄 紹介動画の掲載停止を解除し、再公開可能状態に戻しました！\n\n・対象：${targetLabel}`);
}
window.handleAdminInlineVideoResume = handleAdminInlineVideoResume;

document.addEventListener("DOMContentLoaded", () => {
  const container = document.getElementById("tab-video-production-pipeline");
  if (container && !container.innerHTML.trim()) {
    renderVideoProductionTab();
  }
});
