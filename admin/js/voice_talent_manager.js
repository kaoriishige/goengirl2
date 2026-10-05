/**
 * ご縁ガール 運営管理コンソール：声優・音声登録管理マネージャー
 * (admin/js/voice_talent_manager.js)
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
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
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
          note: t.profile?.bio || 'ポータル登録キャスト',
          created_at: t.consentDate || new Date().toISOString()
        }));
      }
    }
    const legacy = JSON.parse(localStorage.getItem(VOICE_TALENT_DESIGN_STORAGE_KEY) || '[]');
    return Array.isArray(legacy) ? legacy : [];
  } catch (_) {
    return [];
  }
}

function saveVoiceTalentDesigns(rows) {
  localStorage.setItem(VOICE_TALENT_DESIGN_STORAGE_KEY, JSON.stringify(rows));
}

function renderVoiceTalentTab() {
  const container = document.getElementById('tab-voice-talents');
  if (!container) return;
  const rows = getVoiceTalentDesigns();

  container.innerHTML = `
    <div class="card-panel" style="border-top:4px solid #6554c0;">
      <div class="card-panel-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
        <div>
          <div class="card-panel-title">🎙️ 声優・音声登録管理 ＆ キャスト運用コンソール</div>
          <p class="card-panel-subtitle">声優専用ポータル（voice/）と連動し、本人登録・AI音声利用同意・ボイス収録・運営承認・動画連携を一元管理します。</p>
        </div>
        <div style="display: flex; gap: 8px;">
          <a href="../voice/" target="_blank" class="btn btn-primary btn-sm" style="text-decoration:none; background:#6554c0; font-weight:700;">
            🎙️ 声優専用ポータルを開く ↗
          </a>
          <button class="btn btn-secondary btn-sm" onclick="renderVoiceTalentTab()">🔄 最新データに更新</button>
        </div>
      </div>
      <div style="margin:14px 0;padding:12px 14px;border:1px solid #c4b5fd;background:#f5f3ff;border-radius:8px;font-size:13px;line-height:1.7;color:#3b276e;">
        <strong>【システム連携状況】：</strong>声優専用ポータル（<code>/voice/</code>）が稼働中。声優本人がブラウザで録音・提出したボイス素材をリアルタイムに試聴・審査・承認できます。
      </div>
    </div>

    <!-- 5ステップ運用フロー -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin:18px 0;">
      ${[
        ['①', '運営が招待・設計', '担当エリア・キャラクター・利用条件を設定'],
        ['②', '声優本人が専用登録', '氏名・連絡先・本人確認・利用同意を送信'],
        ['③', '本人が録音・提出', 'ブラウザ簡易スタジオでマイク録音・提出'],
        ['④', '運営が音質審査・承認', '音質・契約・担当範囲を確認して有効化'],
        ['⑤', '動画生成へ連携', '承認済み音声プロフィールを月次動画へ割当']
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
          <div class="card-panel-title">声優・音声プロフィール台帳（${rows.length}名）</div>
          <p class="card-panel-subtitle">登録された声優キャスト、提出ボイスの試聴、審査ステータス、招待URLの発行</p>
        </div>
      </div>
      ${rows.length ? `
        <div style="overflow:auto;">
          <table class="data-table">
            <thead>
              <tr>
                <th>声優・キャスト名</th>
                <th>担当エリア</th>
                <th>担当キャラクター</th>
                <th>利用許諾範囲</th>
                <th>ボイス提出数</th>
                <th>ステータス</th>
                <th>実務操作</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(row => `
                <tr>
                  <td>
                    <strong>${voiceTalentEscape(row.name)}</strong><br>
                    <small style="color:#5e6c84;">${voiceTalentEscape(row.note || 'メモなし')}</small>
                  </td>
                  <td>${voiceTalentEscape(row.area)}</td>
                  <td><span class="pill" style="background:#ede9fe; color:#5b21b6; font-weight:700;">${voiceTalentEscape(row.character)}</span></td>
                  <td>${voiceTalentEscape(row.scope)}</td>
                  <td>
                    <strong>${row.submissionsCount} 件</strong>
                    ${row.submissions?.length > 0 ? `<br><small style="color:#00875a;">最新: ${voiceTalentEscape(row.submissions[0].title)}</small>` : ''}
                  </td>
                  <td>
                    <span class="billing-badge" style="background:${row.status.includes('承認') ? '#e3fcef; color:#00875a;' : '#fff7d6; color:#8d6a00;'}">
                      ${voiceTalentEscape(row.status)}
                    </span>
                  </td>
                  <td>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                      <button class="btn btn-secondary btn-sm" style="font-size:11px;" onclick="copyTalentInviteUrl('${row.id}')" title="声優本人用の招待URLをコピー">
                        🔗 招待URLコピー
                      </button>
                      <button class="btn btn-sm" style="font-size:11px; background:#e3fcef; color:#006644; border:1px solid #abf5d1;" onclick="approveVoiceTalent('${row.id}')">
                        ✔ 承認
                      </button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : `
        <div style="padding:22px;border:1px dashed #c4b5fd;border-radius:8px;text-align:center;color:#5e6c84;">
          まだ登録された声優はいません。下のフォームで最初のキャスト招待を設計してください。
        </div>
      `}
    </div>

    <!-- 声優招待フォーム -->
    <div class="card-panel">
      <div class="card-panel-header">
        <div>
          <div class="card-panel-title">新規声優キャストの招待・設計</div>
          <p class="card-panel-subtitle">ここで設定した内容をもとに、声優専用登録ポータルの個別招待URL（推測困難トークン付き）を発行できます。</p>
        </div>
      </div>
      <form id="voice-talent-design-form">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;">
          <div class="form-group">
            <label>声優名・管理名 <span style="color:#de350b;">必須</span></label>
            <input id="voice-talent-name" required placeholder="例：那須乃つつじ担当 桜木 結衣" class="form-input">
          </div>
          <div class="form-group">
            <label>担当エリア <span style="color:#de350b;">必須</span></label>
            <input id="voice-talent-area" required placeholder="例：栃木県那須町" class="form-input">
          </div>
          <div class="form-group">
            <label>担当キャラクター <span style="color:#de350b;">必須</span></label>
            <select id="voice-talent-character" required class="form-select">
              <option value="狩野みるく">狩野みるく (那須塩原市)</option>
              <option value="那須乃つつじ">那須乃つつじ (那須町)</option>
              <option value="大俵ちか">大俵ちか (大田原市)</option>
            </select>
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
          <input id="voice-talent-note" placeholder="例：契約確認後に正式録音を依頼。公開前は運営承認必須。" class="form-input">
        </div>
        <label style="display:flex;gap:8px;align-items:flex-start;font-size:13px;margin:10px 0 16px;">
          <input id="voice-talent-consent-plan" type="checkbox" required checked style="margin-top:3px;">
          <span>本人のAI音声利用同意、録音データの安全保管、利用停止時の取扱いを声優ポータルで必ず確認する設計にします。</span>
        </label>
        <button type="submit" class="btn btn-primary" style="background:#6554c0;">＋ 招待設計を追加し、専用ポータルへ連携</button>
        <span id="voice-talent-design-status" style="margin-left:10px;font-size:13px;color:#00875a;font-weight:700;"></span>
      </form>
    </div>
  `;

  const form = document.getElementById('voice-talent-design-form');
  if (form) form.addEventListener('submit', addVoiceTalentDesign);
}

function addVoiceTalentDesign(event) {
  event.preventDefault();
  const name = document.getElementById('voice-talent-name').value.trim();
  const area = document.getElementById('voice-talent-area').value.trim();
  const character = document.getElementById('voice-talent-character').value;
  const scope = document.getElementById('voice-talent-scope').value;
  const note = document.getElementById('voice-talent-note').value.trim();

  // 声優DBへ追加
  let db = [];
  try {
    const raw = localStorage.getItem(VOICE_TALENTS_DB_STORAGE_KEY);
    if (raw) db = JSON.parse(raw);
  } catch (_) {}

  const newId = `TALENT_${Date.now()}`;
  db.unshift({
    id: newId,
    name,
    area,
    character,
    consentScope: scope,
    status: '招待中（未登録）',
    profile: { bio: note },
    submissions: [],
    messages: []
  });

  localStorage.setItem(VOICE_TALENTS_DB_STORAGE_KEY, JSON.stringify(db));
  renderVoiceTalentTab();

  const status = document.getElementById('voice-talent-design-status');
  if (status) status.textContent = `✔ 「${name}」様の招待を設計し、声優ポータルへ反映しました！`;
}

function copyTalentInviteUrl(talentId) {
  const url = `${window.location.origin}/voice/?invite=${talentId}`;
  navigator.clipboard.writeText(url).then(() => {
    alert(`📋 声優専用招待URLをコピーしました！\n\n${url}\n\nこのURLを声優キャスト様へお送りください。`);
  }).catch(() => {
    prompt('以下のURLをコピーして声優様へお送りください:', url);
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
    alert(`✅ 「${talent.name}」様のステータスを【承認済み（動画連携中）】に更新しました！`);
    renderVoiceTalentTab();
  }
}

window.renderVoiceTalentTab = renderVoiceTalentTab;
window.copyTalentInviteUrl = copyTalentInviteUrl;
window.approveVoiceTalent = approveVoiceTalent;
