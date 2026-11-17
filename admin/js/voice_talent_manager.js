/**
 * ご縁ガール 運営管理コンソール：声優・音声登録管理マネージャー
 * (admin/js/voice_talent_manager.js)
 * 自治体4パターン収録ボイスの試聴・審査・承認
 */

const VOICE_TALENT_DESIGN_STORAGE_KEY = 'goen_voice_talent_design_v1';
const VOICE_TALENTS_DB_STORAGE_KEY = 'goen_girl_voice_talents_db';

function voiceTalentEscape(value) {
  return String(value || '').replace(/[&<>'"]/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  }[char]));
}

function getVoiceTalentDesigns() {
  try {
    const raw = localStorage.getItem(VOICE_TALENTS_DB_STORAGE_KEY);
    if (raw) {
      let parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        // 初期モックデータ TALENT_001 を自動除外（データを0にする）
        parsed = parsed.filter(t => t.id !== "TALENT_001");
        localStorage.setItem(VOICE_TALENTS_DB_STORAGE_KEY, JSON.stringify(parsed));
        return parsed.map(t => ({
          id: t.id,
          name: t.name,
          email: t.email || '',
          phone: t.phone || '',
          area: t.area || '未設定',
          character: t.character || '未設定',
          scope: t.consentScope || 'SNS動画・地域紹介動画',
          status: t.status || '承認待ち',
          submissionsCount: t.submissions?.length || 0,
          submissions: t.submissions || [],
          note: t.profile?.bio || '自治体声優キャスト',
          created_at: t.consentDate || new Date().toISOString()
        }));
      }
    }
  } catch (_) {}
  return [];
}

// ==========================================
// ☁️ クラウドリアルタイム同期 (Firestore: shared_voice_talents)
// ==========================================
let isAdminVoiceCloudListening = false;
let adminVoiceCloudStatus = '待機中';

function initAdminVoiceCloudSync() {
  if (isAdminVoiceCloudListening) return;
  const db = (window.GoenFirebase && window.GoenFirebase.db) ||
             (typeof firebase !== 'undefined' && typeof firebase.firestore === 'function' ? firebase.firestore() : null);

  if (!db) {
    if (window.GoenFirebase && typeof window.GoenFirebase.onReady === 'function') {
      window.GoenFirebase.onReady(() => initAdminVoiceCloudSync());
    } else {
      setTimeout(initAdminVoiceCloudSync, 600);
    }
    return;
  }

  isAdminVoiceCloudListening = true;
  adminVoiceCloudStatus = '接続中';
  console.log('🔄 [AdminVoiceCloudSync] Firestore shared_voice_talents リアルタイム同期開始...');

  db.collection('shared_voice_talents').onSnapshot((snapshot) => {
    adminVoiceCloudStatus = 'リアルタイム接続完了';
    const cloudTalents = [];
    snapshot.forEach(doc => {
      const data = doc.data();
      if (data && data.id && data.id !== 'TALENT_001') {
        cloudTalents.push(data);
      }
    });

    if (cloudTalents.length > 0) {
      try {
        let current = [];
        const raw = localStorage.getItem(VOICE_TALENTS_DB_STORAGE_KEY);
        if (raw) current = JSON.parse(raw);
        if (!Array.isArray(current)) current = [];

        const map = new Map();
        current.forEach(t => map.set(t.id, t));
        cloudTalents.forEach(t => map.set(t.id, { ...(map.get(t.id) || {}), ...t }));

        const merged = Array.from(map.values()).filter(t => t.id !== 'TALENT_001');
        localStorage.setItem(VOICE_TALENTS_DB_STORAGE_KEY, JSON.stringify(merged));

        // タブが表示中なら再描画
        const tabEl = document.getElementById('tab-voice-talents');
        if (tabEl && tabEl.classList.contains('active')) {
          renderVoiceTalentTab();
        }
      } catch (e) {
        console.error('声優クラウド同期反映エラー:', e);
      }
    }
  }, (err) => {
    console.warn('⚠️ [AdminVoiceCloudSync] Firestore リスナーエラー:', err);
    adminVoiceCloudStatus = 'オフライン (ローカルキャッシュ)';
  });
}

function renderVoiceTalentTab() {
  const container = document.getElementById('tab-voice-talents');
  if (!container) return;
  const rows = getVoiceTalentDesigns();

  container.innerHTML = `
    <div class="card-panel" style="border-top:4px solid #6554c0;">
      <div class="card-panel-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
        <div>
          <div style="display:flex; align-items:center; gap:10px;">
            <div class="card-panel-title">🎙️ 自治体声優 4パターンボイス管理・審査コンソール</div>
            <span class="pill" style="background:#ecfdf5; color:#047857; border:1px solid #a7f3d0; font-size:11.5px; font-weight:700; display:inline-flex; align-items:center; gap:4px; padding:3px 8px;">
              <span>☁️</span> <span>クラウド同期中 (PC・スマホ双方向)</span>
            </span>
          </div>
          <p class="card-panel-subtitle">声優専用スタジオ（/voice/）で全国の声優様がPC・スマホから登録・提出した4パターン音声をリアルタイムで試聴し、動画生成モデルへ承認します。</p>
        </div>
        <div style="display: flex; gap: 8px;">
          <a href="../voice/?admin=true" target="_blank" class="btn btn-primary btn-sm" style="text-decoration:none; background:#6554c0; font-weight:700;">
            🎙️ 声優専用スタジオを開く（運営モード） ↗
          </a>
          <button class="btn btn-secondary btn-sm" onclick="renderVoiceTalentTab()">🔄 最新データに更新</button>
        </div>
      </div>
      <div style="margin:14px 0;padding:12px 14px;border:1px solid #c4b5fd;background:#f5f3ff;border-radius:8px;font-size:13px;line-height:1.7;color:#3b276e;">
        <strong>【4パターン収録システム稼働中・クラウド同期対応】：</strong>各地の声優が自宅PC・スマートフォンで録音した「①自己紹介 ②テンション高 ③来店歓迎 ④合いの手集」が運営管理画面に即座に届き、以下で直接試聴・審査できます。
      </div>
    </div>

    <!-- 5ステップ運用フロー -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin:18px 0;">
      ${[
        ['①', '運営が招待URL発行', '担当自治体・キャラクターを指定してURLを声優へ送付'],
        ['②', '声優がURLを開く', 'PCまたはスマホで専用スタジオ（/voice/）を開く'],
        ['③', '4パターンを録音', '画面のセリフを見ながらマイクで①〜④を順番に収録'],
        ['④', '運営が試聴・審査', '音質・抑揚・テンションを聴いてワンクリック承認'],
        ['⑤', '動画生成へ本番反映', '店舗向け月次ショート動画の公式音声として自動合成']
      ].map(([step, title, detail]) => `
        <div style="background:#fff;border:1px solid #dfe1e6;border-radius:8px;padding:14px;min-height:122px;">
          <strong style="color:#6554c0;font-size:18px;">${step}</strong><br>
          <strong style="display:block;margin:5px 0;color:#172b4d;">${title}</strong>
          <small style="color:#5e6c84;line-height:1.5;">${detail}</small>
        </div>
      `).join('')}
    </div>

    <!-- 声優・音声プロフィール台帳 -->
    <div class="card-panel">
      <div class="card-panel-header">
        <div>
          <div class="card-panel-title">自治体声優キャスト台帳（${rows.length}名）</div>
          <p class="card-panel-subtitle">提出ボイスの試聴、審査ステータス、招待URLコピー</p>
        </div>
      </div>
      ${rows.length ? `
        <div style="overflow:auto;">
          <table class="data-table">
            <thead>
              <tr>
                <th>声優・キャスト名</th>
                <th>担当自治体</th>
                <th>担当キャラクター</th>
                <th>提出パッケージ</th>
                <th>ステータス</th>
                <th>実務操作</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(row => {
                const latestPkg = row.submissions?.[0];
                return `
                  <tr>
                    <td>
                      <strong>${voiceTalentEscape(row.name)}</strong><br>
                      <small style="color:#5e6c84;">${voiceTalentEscape(row.note || 'メモなし')}</small>
                    </td>
                    <td>${voiceTalentEscape(row.area)}</td>
                    <td><span class="pill" style="background:#ede9fe; color:#5b21b6; font-weight:700;">${voiceTalentEscape(row.character)}</span></td>
                    <td>
                      <strong>${row.submissionsCount} セット</strong>
                      ${latestPkg ? `<br><small style="color:#00875a;">最新: ${voiceTalentEscape(latestPkg.title)}</small>` : ''}
                    </td>
                    <td>
                      <span class="billing-badge" style="background:${row.status.includes('承認') ? '#e3fcef; color:#00875a;' : '#fff7d6; color:#8d6a00;'}">
                        ${voiceTalentEscape(row.status)}
                      </span>
                    </td>
                    <td>
                      <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button class="btn btn-secondary btn-sm" style="font-size:11px;" onclick="openTalentAudioModal('${row.id}')" title="4パターンの音声を試聴する">
                          🎧 音声を試聴 (${latestPkg?.slotsData?.length || 0}本)
                        </button>
                        <button class="btn btn-primary btn-sm" style="font-size:11px; background:#0052cc; color:#fff; font-weight:700;" onclick="startVideoProductionFromVoice('${row.id}')" title="この音声をもとに月4本動画制作を開始する">
                          🎬 動画を制作 ➔
                        </button>
                        <button class="btn btn-secondary btn-sm" style="font-size:11px;" onclick="copyTalentInviteUrl('${row.id}')" title="声優本人用の招待URLをコピー">
                          🔗 招待URL
                        </button>
                        <button class="btn btn-sm" style="font-size:11px; background:#e3fcef; color:#006644; border:1px solid #abf5d1;" onclick="approveVoiceTalent('${row.id}')">
                          ✔ 承認
                        </button>
                        <button class="btn btn-danger btn-sm" style="font-size:11px;" onclick="deleteVoiceTalent('${row.id}', '${voiceTalentEscape(row.name)}')">
                          🗑️ 削除
                        </button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      ` : `
        <div style="padding:22px;border:1px dashed #c4b5fd;border-radius:8px;text-align:center;color:#5e6c84;">
          まだ登録された声優はいません。下のフォームで最初の自治体キャスト招待を設計してください。
        </div>
      `}
    </div>

    <!-- 声優招待フォーム -->
    <div class="card-panel">
      <div class="card-panel-header">
        <div>
          <div class="card-panel-title">新規自治体声優キャストの招待URL発行</div>
          <p class="card-panel-subtitle">自治体名とキャラクターを指定して、声優に送る専用URLを発行します。</p>
        </div>
      </div>
      <form id="voice-talent-design-form">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;">
          <div class="form-group">
            <label>声優名・キャスト氏名 <span style="color:#de350b;">必須</span></label>
            <input id="voice-talent-name" required placeholder="声優・キャスト氏名を入力" class="form-input">
          </div>
          <div class="form-group">
            <label>担当自治体 <span style="color:#de350b;">必須</span></label>
            <input id="voice-talent-area" required placeholder="対象自治体名（例：栃木県那須塩原市 など）" class="form-input">
          </div>
          <div class="form-group">
            <label>担当キャラクター <span style="color:#de350b;">必須</span></label>
            <input id="voice-talent-character" required placeholder="担当キャラクター名を入力" class="form-input" list="datalist-voice-characters">
            <datalist id="datalist-voice-characters">
              <option value="狩野みるく">
              <option value="那須乃つつじ">
              <option value="大俵ちか">
            </datalist>
            <small style="font-size:11px; color:#5e6c84;">※全国の新規キャラクター名を自由に直接入力できます。</small>
          </div>
          <div class="form-group">
            <label>利用範囲</label>
            <select id="voice-talent-scope" class="form-select">
              <option>SNS動画・地域紹介動画</option>
              <option>SNS動画のみ</option>
              <option>確認用テストのみ</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label>運営メモ（任意）</label>
          <input id="voice-talent-note" placeholder="運営メモ（オーディション採用、収録進捗状況など）" class="form-input">
        </div>
        <button type="submit" class="btn btn-primary" style="background:#6554c0;">＋ 招待を発行し、声優ポータルへ反映</button>
        <span id="voice-talent-design-status" style="margin-left:10px;font-size:13px;color:#00875a;font-weight:700;"></span>
      </form>
    </div>

    <!-- アプリ「ご縁アラーム」声優音声 後付け登録・差し替えパネル -->
    <div class="card-panel" style="margin-top:20px; border-top:4px solid #f59e0b;">
      <div class="card-panel-header">
        <div class="card-panel-title">⏰ アプリ「ご縁アラーム」声優ボイス 後付け登録・差し替え</div>
        <p class="card-panel-subtitle">後から収録した声優さんの音声ファイル（MP3 / WAV / M4A、4.5MB以内）をキャラクターごとに登録すると、会員アプリのご縁アラームに即座に反映されます。</p>
      </div>
      <div style="padding:16px;">
        <form onsubmit="uploadMemberAlarmVoice(event)" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:12px; align-items:end; background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:14px; margin-bottom:16px;">
          <div class="form-group" style="margin:0;">
            <label style="font-size:12px; font-weight:700;">対象キャラクター</label>
            <select id="alarm-voice-char-select" class="form-select" onchange="updateAdminAlarmScriptHint()">
              <option value="狩野みるく">狩野みるく</option>
              <option value="那須乃つつじ">那須乃つつじ</option>
              <option value="大俵ちか">大俵ちか</option>
              <option value="モーちゃん">モーちゃん</option>
              <option value="那須山 千春">那須山 千春</option>
            </select>
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:12px; font-weight:700;">起こし言葉（シーン）</label>
            <select id="alarm-voice-scene-select" class="form-select" onchange="updateAdminAlarmScriptHint()">
              <option value="morning">① 朝おはよう</option>
              <option value="notice">② お時間お知らせ</option>
              <option value="night">③ 夜おつかれさま</option>
            </select>
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:12px; font-weight:700;">声優名（任意）</label>
            <input id="alarm-voice-actor-input" type="text" class="form-input" placeholder="例：〇〇 声優">
          </div>
          <div class="form-group" style="margin:0;">
            <label style="font-size:12px; font-weight:700;">音声ファイル（MP3 / WAV / M4A）</label>
            <input id="alarm-voice-file-input" type="file" accept="audio/*" required class="form-input" style="padding:6px;">
          </div>
          <div>
            <button type="submit" id="alarm-voice-upload-btn" class="btn btn-primary" style="background:#d97706; border:none; font-weight:800; width:100%;">💾 アラーム音声を登録・更新</button>
          </div>
          <div id="alarm-voice-script-hint" style="grid-column:1/-1; font-size:12px; color:#92400e; background:#fff; border:1px dashed #fcd34d; border-radius:6px; padding:8px 10px;"></div>
        </form>
        <div id="alarm-voice-admin-list" style="font-size:13px; color:#475569;">読み込み中...</div>
      </div>
    </div>

    <!-- 4パターン試聴モーダル -->
    <div class="modal-backdrop" id="modal-talent-audio" style="display:none; position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:999; align-items:center; justify-content:center;">
      <div class="modal-card" style="background:#fff; border-radius:12px; max-width:650px; width:90%; max-height:85vh; overflow-y:auto; padding:24px; box-shadow:0 12px 32px rgba(0,0,0,0.2);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; border-bottom:1px solid #e2e8f0; padding-bottom:10px;">
          <h3 id="modal-talent-audio-title" style="margin:0; font-size:16px; color:#1e293b;">🎧 4パターン収録音声の試聴</h3>
          <button type="button" onclick="closeTalentAudioModal()" style="background:none; border:none; font-size:22px; cursor:pointer;">&times;</button>
        </div>
        <div id="modal-talent-audio-body">
          <!-- Rendered dynamically -->
        </div>
        <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:20px; border-top:1px solid #e2e8f0; padding-top:14px;">
          <button type="button" class="btn btn-secondary btn-sm" onclick="closeTalentAudioModal()">閉じる</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-modal-approve-talent" style="background:#00875a;">✔ この音声を承認する</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-modal-produce-video" style="background:#0052cc; font-weight:700;" onclick="startVideoProductionFromVoiceCurrentModal()">🎬 この音声をもとに動画制作を開始 ➔</button>
        </div>
      </div>
    </div>
  `;

  const form = document.getElementById('voice-talent-design-form');
  if (form) form.addEventListener('submit', addVoiceTalentDesign);
  if (typeof loadAdminAlarmVoices === 'function') loadAdminAlarmVoices();
}

function addVoiceTalentDesign(event) {
  event.preventDefault();
  const name = document.getElementById('voice-talent-name').value.trim();
  const area = document.getElementById('voice-talent-area').value.trim();
  const character = document.getElementById('voice-talent-character').value;
  const scope = document.getElementById('voice-talent-scope').value;
  const note = document.getElementById('voice-talent-note').value.trim();

  let db = [];
  try {
    const raw = localStorage.getItem(VOICE_TALENTS_DB_STORAGE_KEY);
    if (raw) db = JSON.parse(raw);
  } catch (_) {}

  const newId = `TALENT_${Date.now()}`;
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let token = 'tok_voice_';
  for (let i = 0; i < 20; i++) {
    token += chars.charAt(Math.floor(Math.random() * chars.length));
  }

  db.unshift({
    id: newId,
    token: token,
    name,
    area,
    character,
    consentScope: scope,
    status: '招待中（未録音）',
    profile: { bio: note },
    submissions: [],
    messages: []
  });

  localStorage.setItem(VOICE_TALENTS_DB_STORAGE_KEY, JSON.stringify(db));
  renderVoiceTalentTab();

  const status = document.getElementById('voice-talent-design-status');
  if (status) status.textContent = `✔ 「${name}」様の招待URLを発行しました！`;
}

function copyTalentInviteUrl(talentId) {
  let db = [];
  try {
    const raw = localStorage.getItem(VOICE_TALENTS_DB_STORAGE_KEY);
    if (raw) db = JSON.parse(raw);
  } catch (_) {}

  const talent = db.find(t => t.id === talentId);
  if (!talent) return;

  if (!talent.token) {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    let token = 'tok_voice_';
    for (let i = 0; i < 20; i++) {
      token += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    talent.token = token;
    localStorage.setItem(VOICE_TALENTS_DB_STORAGE_KEY, JSON.stringify(db));
  }

  const baseUrl = window.location.href.split('/admin')[0] + '/voice/';
  const url = `${baseUrl}?token=${talent.token}`;

  navigator.clipboard.writeText(url).then(() => {
    alert(`🔑 【${talent.name}】様（${talent.character}役）の声優専用招待URLをコピーしました！\n\n${url}\n\nこのリンクを声優様へ共有してください。パスワード不要で即座に本人認証され、スタジオが開きます。`);
  }).catch(() => {
    prompt('以下のURLを声優様へお送りください:', url);
  });
}

function approveVoiceTalent(talentId) {
  let db = [];
  try {
    const raw = localStorage.getItem(VOICE_TALENTS_DB_STORAGE_KEY);
    if (raw) db = JSON.parse(raw);
  } catch (_) {}

  const talent = db.find(t => t.id === talentId);
  if (talent) {
    talent.status = '承認済み（動画連携中）';
    localStorage.setItem(VOICE_TALENTS_DB_STORAGE_KEY, JSON.stringify(db));

    // クラウド側（Firestore）のステータスも即時更新
    try {
      const firestore = (window.GoenFirebase && window.GoenFirebase.db) ||
                        (typeof firebase !== 'undefined' && typeof firebase.firestore === 'function' ? firebase.firestore() : null);
      if (firestore) {
        firestore.collection('shared_voice_talents').doc(talentId).set({
          status: '承認済み（動画連携中）',
          approved_at: new Date().toISOString()
        }, { merge: true }).catch(err => console.warn('クラウド承認同期エラー:', err));
      }
    } catch (_) {}

    alert(`✅ 「${talent.name}」様の音声を【承認済み（動画連携中）】に更新しました！クラウド同期完了。`);
    renderVoiceTalentTab();
  }
}

function openTalentAudioModal(talentId) {
  currentModalTalentId = talentId;
  let db = [];
  try {
    const raw = localStorage.getItem(VOICE_TALENTS_DB_STORAGE_KEY);
    if (raw) db = JSON.parse(raw);
  } catch (_) {}

  const talent = db.find(t => t.id === talentId);
  if (!talent) return;

  const modal = document.getElementById('modal-talent-audio');
  const titleEl = document.getElementById('modal-talent-audio-title');
  const bodyEl = document.getElementById('modal-talent-audio-body');
  const btnApprove = document.getElementById('btn-modal-approve-talent');

  if (titleEl) titleEl.textContent = `🎧 ${talent.name} 様の4パターン収録音声`;
  if (btnApprove) {
    btnApprove.onclick = () => {
      approveVoiceTalent(talentId);
      closeTalentAudioModal();
    };
  }

  const latestPkg = talent.submissions?.[0];
  const slots = latestPkg?.slotsData || [];

  if (bodyEl) {
    if (slots.length === 0) {
      bodyEl.innerHTML = `<p style="padding:20px; text-align:center; color:#64748b;">まだ音声パッケージは提出されていません。</p>`;
    } else {
      bodyEl.innerHTML = `
        <div style="font-size:12px; color:#475569; margin-bottom:12px;">
          <strong>提出日時:</strong> ${latestPkg.submittedAt} / <strong>パッケージ:</strong> ${latestPkg.title}
        </div>
        <div style="display:flex; flex-direction:column; gap:14px;">
          ${slots.map((s, index) => `
            <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:12px 16px;">
              <div style="display:flex; justify-content:space-between; margin-bottom:6px;">
                <strong style="color:#6554c0; font-size:13px;">${voiceTalentEscape(s.title)}</strong>
                <small style="color:#64748b;">${voiceTalentEscape(s.direction || '')}</small>
              </div>
              <audio controls preload="metadata" src="${s.audioSrc}" style="width:100%; height:38px; margin-bottom:6px;"></audio>
              <div style="font-size:12px; color:#334155; line-height:1.6; background:#fff; padding:6px 10px; border-radius:4px; margin-bottom:8px;">
                ${voiceTalentEscape(s.script || '（セリフなし）')}
              </div>
              <div style="display:flex; justify-content:flex-end;">
                <button type="button" class="btn btn-primary btn-sm" style="font-size:11px; background:#0052cc; font-weight:700;" onclick="startVideoProductionWithSlot('${talent.id}', ${index})">
                  🎬 この音声とセリフで動画を制作 ➔
                </button>
              </div>
            </div>
          `).join('')}
        </div>
      `;
    }
  }

  if (modal) modal.style.display = 'flex';
}

function closeTalentAudioModal() {
  const modal = document.getElementById('modal-talent-audio');
  if (modal) modal.style.display = 'none';
}

function deleteVoiceTalent(talentId, talentName = '') {
  const name = talentName || talentId;
  if (!confirm(`声優キャスト「${name}」の登録データおよび音声を削除しますか？`)) return;

  try {
    const raw = localStorage.getItem(VOICE_TALENTS_DB_STORAGE_KEY);
    if (raw) {
      let db = JSON.parse(raw);
      db = db.filter(t => t.id !== talentId);
      localStorage.setItem(VOICE_TALENTS_DB_STORAGE_KEY, JSON.stringify(db));
    }
    const rawDesign = localStorage.getItem(VOICE_TALENT_DESIGN_STORAGE_KEY);
    if (rawDesign) {
      let designs = JSON.parse(rawDesign);
      designs = designs.filter(d => d.id !== talentId);
      localStorage.setItem(VOICE_TALENT_DESIGN_STORAGE_KEY, JSON.stringify(designs));
    }

    // クラウド側（Firestore）からも即時削除
    try {
      const firestore = (window.GoenFirebase && window.GoenFirebase.db) ||
                        (typeof firebase !== 'undefined' && typeof firebase.firestore === 'function' ? firebase.firestore() : null);
      if (firestore) {
        firestore.collection('shared_voice_talents').doc(talentId).delete()
          .catch(err => console.warn('クラウド削除エラー:', err));
      }
    } catch (_) {}
  } catch (e) {
    console.error('Delete talent error:', e);
  }

  renderVoiceTalentTab();
  alert(`声優キャスト「${name}」を削除しました（クラウド同期完了）。`);
}
window.deleteVoiceTalent = deleteVoiceTalent;

// クラウドリスナー起動
if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initAdminVoiceCloudSync());
  } else {
    initAdminVoiceCloudSync();
  }
}

window.renderVoiceTalentTab = renderVoiceTalentTab;
window.copyTalentInviteUrl = copyTalentInviteUrl;
window.approveVoiceTalent = approveVoiceTalent;
window.openTalentAudioModal = openTalentAudioModal;
window.closeTalentAudioModal = closeTalentAudioModal;


let currentModalTalentId = null;

function startVideoProductionFromVoiceCurrentModal() {
  if (currentModalTalentId) {
    startVideoProductionFromVoice(currentModalTalentId);
  }
}

/**
 * 登録されている音声をもとに動画制作を開始する導線関数
 */
function startVideoProductionFromVoice(talentId) {
  startVideoProductionWithSlot(talentId, 0);
}

function startVideoProductionWithSlot(talentId, slotIndex = 0) {
  let db = [];
  try {
    const raw = localStorage.getItem(VOICE_TALENTS_DB_STORAGE_KEY);
    if (raw) db = JSON.parse(raw);
  } catch (_) {}

  const talent = db.find(t => t.id === talentId);
  if (!talent) {
    alert("声優キャストデータが見つかりません。");
    return;
  }

  const latestPkg = talent.submissions?.[0];
  const slot = latestPkg?.slotsData?.[slotIndex] || latestPkg?.slotsData?.[0] || null;

  closeTalentAudioModal();

  // 1. タブを「全国1,000店舗対応 動画制作統合管理システム」へ切り替え
  if (typeof switchAdminTab === "function") {
    switchAdminTab("video-production");
  } else {
    const navBtn = document.querySelector('.nav-item[data-tab="video-production"]');
    if (navBtn) navBtn.click();
  }

  // 2. プリセットデータをもとに動画企画・台本作成モーダルを起動
  setTimeout(() => {
    const presetData = {
      storeName: "", // 店舗は企画作成時に選択または自動設定
      character: talent.character || "狩野みるく",
      hook_3sec: slot?.title ? `【${talent.character}】${slot.title}` : `ねえねえ！${talent.character}だよ！`,
      script_body: slot?.script || `${talent.name}様による公式ボイス録音セリフ`,
      voice_file: slot?.audioSrc || `${talent.name}_${slot?.title || 'voice'}.mp3`,
      talent_name: talent.name,
      talent_id: talent.id
    };

    if (typeof openNewProjectModalWithVoicePreset === "function") {
      openNewProjectModalWithVoicePreset(presetData);
    } else if (typeof openNewProjectModal === "function") {
      openNewProjectModal();
      setTimeout(() => {
        const charInput = document.getElementById("modal-project-char");
        const hookInput = document.getElementById("modal-project-hook");
        const scriptInput = document.getElementById("modal-project-script");
        const voiceInput = document.getElementById("modal-project-voice");

        if (charInput && presetData.character) charInput.value = presetData.character;
        if (hookInput && presetData.hook_3sec) hookInput.value = presetData.hook_3sec;
        if (scriptInput && presetData.script_body) scriptInput.value = presetData.script_body;
        if (voiceInput && presetData.voice_file) voiceInput.value = presetData.voice_file;
      }, 100);
    }
  }, 200);
}

window.startVideoProductionFromVoice = startVideoProductionFromVoice;
window.startVideoProductionWithSlot = startVideoProductionWithSlot;
window.startVideoProductionFromVoiceCurrentModal = startVideoProductionFromVoiceCurrentModal;

// ==========================================
// ⏰ アプリ「ご縁アラーム」声優音声 後付け登録・管理
// ==========================================
const ADMIN_ALARM_SCENE_LABELS = { morning: '① 朝おはよう', notice: '② お時間お知らせ', night: '③ 夜おつかれさま' };
const ADMIN_ALARM_SCRIPTS = {
  '狩野みるく': {
    morning: 'おはよーっ！朝だよ！今日も素敵なご縁が見つかりますように！いってらっしゃい！',
    notice: 'ねえねえ、時間だよ！そろそろ準備しよっか！',
    night: '今日もおつかれさま！ゆっくり休んで、また明日も楽しもうね！'
  },
  '那須乃つつじ': {
    morning: 'おはようございます。心地よい朝ですね。今日も穏やかで素敵な一日になりますように。',
    notice: 'お時間になりましたわ。焦らず、ゆっくりまいりましょうね。',
    night: '今日も一日おつかれさまでした。温かい気持ちでお休みくださいね。'
  },
  '大俵ちか': {
    morning: 'おはよう！新しい一日の始まりだ！今日も全力で駆け抜けよう！',
    notice: '時間だぞ！次の予定へ向けて、気合を入れていこう！',
    night: '今日もよく頑張ったな！しっかり休んで明日に備えよう！'
  }
};

function updateAdminAlarmScriptHint() {
  const ch = document.getElementById('alarm-voice-char-select')?.value || '狩野みるく';
  const sc = document.getElementById('alarm-voice-scene-select')?.value || 'morning';
  const box = document.getElementById('alarm-voice-script-hint');
  if (!box) return;
  const line = ADMIN_ALARM_SCRIPTS[ch]?.[sc] || 'お時間になりました！今日も素敵なご縁がありますように！';
  box.innerHTML = `<strong>🎙️ 声優さんへの収録依頼セリフ例（${voiceTalentEscape(ch)} ／ ${ADMIN_ALARM_SCENE_LABELS[sc]}）：</strong><br>「${voiceTalentEscape(line)}」`;
}

async function loadAdminAlarmVoices() {
  updateAdminAlarmScriptHint();
  const listEl = document.getElementById('alarm-voice-admin-list');
  if (!listEl) return;
  try {
    const res = await fetch('/.netlify/functions/alarm-voices', { cache: 'no-store' });
    const data = await res.json();
    const voices = (data && data.voices) ? Object.values(data.voices) : [];
    if (voices.length === 0) {
      listEl.innerHTML = '<div style="padding:12px; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:6px;">現在登録されている声優ボイスはありません（未登録キャラは会員アプリ側で端末音声が自動再生されます）。</div>';
      return;
    }
    listEl.innerHTML = voices.map(v => {
      const vid = v.voiceId || v.character;
      const scLabel = ADMIN_ALARM_SCENE_LABELS[v.scene || 'morning'] || v.title || 'おはようボイス';
      return `
      <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; border:1px solid #e2e8f0; border-radius:8px; margin-bottom:8px; background:#fff;">
        <div>
          <strong style="color:#0f172a;">${voiceTalentEscape(v.character)}</strong>
          <span style="font-size:11.5px; background:#fef3c7; color:#92400e; padding:2px 6px; border-radius:4px; margin-left:6px; font-weight:700;">${voiceTalentEscape(scLabel)}</span>
          <span style="font-size:12px; color:#475569; margin-left:8px;">${voiceTalentEscape(v.voiceActor || '担当声優')}</span>
        </div>
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <audio controls preload="none" src="${voiceTalentEscape(v.audioUrl)}" style="height:34px; max-width:240px;"></audio>
          <button type="button" class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="deleteMemberAlarmVoice('${voiceTalentEscape(vid)}')">🗑️ 削除</button>
        </div>
      </div>`;
    }).join('');
  } catch (err) {
    listEl.textContent = 'アラーム音声一覧の読み込みに失敗しました。';
  }
}

async function uploadMemberAlarmVoice(event) {
  event.preventDefault();
  const charEl = document.getElementById('alarm-voice-char-select');
  const sceneEl = document.getElementById('alarm-voice-scene-select');
  const actorEl = document.getElementById('alarm-voice-actor-input');
  const fileEl = document.getElementById('alarm-voice-file-input');
  const btn = document.getElementById('alarm-voice-upload-btn');
  const file = fileEl?.files?.[0];
  if (!file) return alert('音声ファイルを選択してください。');
  if (file.size > 4.5 * 1024 * 1024) return alert('4.5MB以内の音声ファイルを選択してください。');

  const scene = sceneEl?.value || 'morning';
  if (btn) { btn.disabled = true; btn.textContent = '保存中...'; }
  try {
    const audioDataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('ファイル読み込みに失敗しました。'));
      reader.readAsDataURL(file);
    });
    const res = await fetch('/.netlify/functions/alarm-voices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        character: charEl?.value || '狩野みるく',
        scene,
        voiceActor: actorEl?.value?.trim() || '',
        title: ADMIN_ALARM_SCENE_LABELS[scene] || 'おはようボイス',
        audioDataUrl
      })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || '登録に失敗しました。');
    if (fileEl) fileEl.value = '';
    alert(`✅ 「${charEl?.value}（${ADMIN_ALARM_SCENE_LABELS[scene]}）」のアラーム声優ボイスを登録しました！会員アプリに即座に反映されます。`);
    await loadAdminAlarmVoices();
  } catch (err) {
    alert(err.message || '登録エラーが発生しました。');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '💾 アラーム音声を登録・更新'; }
  }
}

async function deleteMemberAlarmVoice(voiceId) {
  if (!confirm(`このアラーム声優ボイスを削除しますか？（削除後は端末音声に自動切替されます）`)) return;
  try {
    const res = await fetch(`/.netlify/functions/alarm-voices?voiceId=${encodeURIComponent(voiceId)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || '削除に失敗しました。');
    await loadAdminAlarmVoices();
  } catch (err) {
    alert(err.message || '削除に失敗しました。');
  }
}

window.updateAdminAlarmScriptHint = updateAdminAlarmScriptHint;

window.loadAdminAlarmVoices = loadAdminAlarmVoices;
window.uploadMemberAlarmVoice = uploadMemberAlarmVoice;
window.deleteMemberAlarmVoice = deleteMemberAlarmVoice;
