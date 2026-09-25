/**
 * 声優・音声登録管理の画面設計。
 * この段階では、録音・外部送信・音声生成を一切行わない。
 * 実装時に Cloud Run / Firebase Storage / 認証済みの声優専用URLへ接続する。
 */

const VOICE_TALENT_DESIGN_STORAGE_KEY = 'goen_voice_talent_design_v1';

function voiceTalentEscape(value) {
  return String(value || '').replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
}

function getVoiceTalentDesigns() {
  try {
    const rows = JSON.parse(localStorage.getItem(VOICE_TALENT_DESIGN_STORAGE_KEY) || '[]');
    return Array.isArray(rows) ? rows : [];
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
      <div class="card-panel-header">
        <div>
          <div class="card-panel-title">🎙️ 声優・音声登録管理</div>
          <p class="card-panel-subtitle">声優さんへ専用URLを送り、本人登録・利用同意・録音・運営承認を経て、地域キャラクターの動画生成へ紐付けるための運用画面です。</p>
        </div>
        <span class="billing-badge" style="background:#ede9fe;color:#5b21b6;">設計・画面テスト段階</span>
      </div>
      <div style="margin:14px 0;padding:12px 14px;border:1px solid #c4b5fd;background:#f5f3ff;border-radius:8px;font-size:13px;line-height:1.7;color:#3b276e;">
        <strong>この画面で今できること：</strong>招待情報、担当エリア、担当キャラクター、承認状態の運用イメージを確認すること。<br>
        <strong>まだ行わないこと：</strong>マイク録音、声優への実メール送信、AI音声生成、動画への実反映。これらはCloud Run・Storage・本人認証を接続してから有効にします。
      </div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin:18px 0;">
      ${[
        ['①', '運営が招待設計', '担当エリア・キャラクター・利用条件を設定'],
        ['②', '声優本人が登録', '氏名・連絡先・本人確認・利用同意を入力'],
        ['③', '本人が録音・試聴', '同意文、テスト音声、正式収録を録り直し可能'],
        ['④', '運営が承認', '音質・契約・担当範囲を確認して有効化'],
        ['⑤', '動画生成へ連携', '承認済み音声プロフィールだけを台本へ割当']
      ].map(([step, title, detail]) => `<div style="background:#fff;border:1px solid #dfe1e6;border-radius:8px;padding:14px;min-height:122px;"><strong style="color:#6554c0;font-size:18px;">${step}</strong><br><strong style="display:block;margin:5px 0;color:#172b4d;">${title}</strong><small style="color:#5e6c84;line-height:1.5;">${detail}</small></div>`).join('')}
    </div>

    <div class="card-panel">
      <div class="card-panel-header"><div><div class="card-panel-title">声優招待を設計する</div><p class="card-panel-subtitle">ここで追加した内容は、このブラウザ内の画面テスト用です。まだURL送信は行いません。</p></div></div>
      <form id="voice-talent-design-form">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;">
          <div class="form-group"><label>声優名・管理名 <span style="color:#de350b;">必須</span></label><input id="voice-talent-name" required placeholder="例：狩野みるく担当 声優A"></div>
          <div class="form-group"><label>担当エリア <span style="color:#de350b;">必須</span></label><input id="voice-talent-area" required placeholder="例：栃木県那須塩原市"></div>
          <div class="form-group"><label>担当キャラクター <span style="color:#de350b;">必須</span></label><input id="voice-talent-character" required placeholder="例：狩野みるく、那須塩原市キャラクター群"></div>
          <div class="form-group"><label>利用範囲</label><select id="voice-talent-scope"><option>SNS動画・地域紹介動画</option><option>SNS動画のみ</option><option>確認用テストのみ</option></select></div>
        </div>
        <div class="form-group"><label>運営メモ（任意）</label><input id="voice-talent-note" placeholder="例：契約確認後に正式録音を依頼。公開前は運営承認必須。"></div>
        <label style="display:flex;gap:8px;align-items:flex-start;font-size:13px;margin:10px 0 16px;"><input id="voice-talent-consent-plan" type="checkbox" required style="margin-top:3px;"><span>本人のAI音声利用同意、録音データの保管、利用停止時の取扱いを、実装時の専用ページで必ず確認する設計にします。</span></label>
        <button type="submit" class="btn btn-primary">＋ 招待設計を追加する（送信なし）</button>
        <span id="voice-talent-design-status" style="margin-left:10px;font-size:13px;"></span>
      </form>
    </div>

    <div class="card-panel">
      <div class="card-panel-header"><div><div class="card-panel-title">声優・音声プロフィール台帳（${rows.length}件）</div><p class="card-panel-subtitle">実装後は、ここに招待URL、本人登録、録音品質、同意期限、音声モデルのバージョン、停止状態を表示します。</p></div></div>
      ${rows.length ? `<div style="overflow:auto;"><table class="data-table"><thead><tr><th>声優・管理名</th><th>担当エリア</th><th>担当キャラクター</th><th>利用範囲</th><th>現在の段階</th><th>動画連携</th></tr></thead><tbody>${rows.map(row => `<tr><td><strong>${voiceTalentEscape(row.name)}</strong><br><small style="color:#5e6c84;">${voiceTalentEscape(row.note || 'メモなし')}</small></td><td>${voiceTalentEscape(row.area)}</td><td>${voiceTalentEscape(row.character)}</td><td>${voiceTalentEscape(row.scope)}</td><td><span class="billing-badge" style="background:#fff7d6;color:#8d6a00;">招待設計済み<br>（未送信）</span></td><td><span style="color:#5e6c84;font-size:12px;">未接続<br>承認後に有効化</span></td></tr>`).join('')}</tbody></table></div>` : '<div style="padding:22px;border:1px dashed #c4b5fd;border-radius:8px;text-align:center;color:#5e6c84;">まだ招待設計はありません。上のフォームで、最初の担当エリア・キャラクターを追加してください。</div>'}
    </div>

    <div class="card-panel" style="background:#fbfcfe;">
      <div class="card-panel-title" style="font-size:15px;">本実装時に有効にする安全策</div>
      <ul style="margin:10px 0 0;padding-left:20px;font-size:13px;line-height:1.9;color:#42526e;">
        <li>推測できない個別URL・本人確認・有効期限・再発行・失効</li>
        <li>AI音声利用同意文の表示と本人の同意録音、同意日時・契約版の保存</li>
        <li>録音の音量・無音・雑音・長さを自動検査し、試聴・録り直しを可能にする</li>
        <li>運営が承認するまで、音声を動画生成へ一切使わない</li>
        <li>利用停止時は、新規動画生成から即時除外し、過去制作分は履歴として管理する</li>
      </ul>
    </div>`;

  const form = document.getElementById('voice-talent-design-form');
  if (form) form.addEventListener('submit', addVoiceTalentDesign);
}

function addVoiceTalentDesign(event) {
  event.preventDefault();
  const rows = getVoiceTalentDesigns();
  rows.unshift({
    id: `VOICE_DESIGN_${Date.now()}`,
    name: document.getElementById('voice-talent-name').value.trim(),
    area: document.getElementById('voice-talent-area').value.trim(),
    character: document.getElementById('voice-talent-character').value.trim(),
    scope: document.getElementById('voice-talent-scope').value,
    note: document.getElementById('voice-talent-note').value.trim(),
    created_at: new Date().toISOString()
  });
  saveVoiceTalentDesigns(rows);
  renderVoiceTalentTab();
  const status = document.getElementById('voice-talent-design-status');
  if (status) status.textContent = '招待設計を追加しました（まだ声優への送信・録音・動画生成は行いません）。';
}

window.renderVoiceTalentTab = renderVoiceTalentTab;
