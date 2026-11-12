/**
 * ご縁ガール 運営管理コンソール：キャラクター音声制作・管理システム（ElevenLabs AI公式API連携）
 * (admin/js/character_voice_studio.js)
 *
 * 【仕様準拠】
 * - ElevenLabs公式API (/v1/text-to-voice/design, /v1/text-to-voice, /v1/text-to-speech/{voice_id}) 使用
 * - 声質の組み合わせ（透明感のある高音、明るい鼻腔共鳴、少しハスキーな中音、甘い息混じりの声、
 *   上品な中低音、鈴のような澄んだ声、柔らかな丸い声、歯切れのよい活発な声）から
 *   日本語ネイティブアニメ声優指定のVoice Designプロンプトを自動作成
 * - 3種類の音声候補を同じ日本語セリフで生成・比較（過去採用キャラクター音声とも比較可能）
 * - 人間の最終確認による「この声で決定」正式登録とVoice ID変更不可ロック（削除ボタンなし、例外変更履歴管理）
 * - クレジット・スロット残量表示、事前消費目安表示、クレジット不足時停止、連打防止
 */

(function () {
  'use strict';

  const STUDIO_STATE = {
    loading: false,
    connected: false,
    apiKeyConfigured: false,
    subscription: null,
    registry: null,
    voicesOnAccount: [],
    presets: [
      { id: 'clear_high', label: '透明感のある高音', en: 'clear translucent high-pitched anime tone with crystal clarity' },
      { id: 'bright_nasal', label: '明るい鼻腔共鳴', en: 'bright nasal resonance with lively forward projection' },
      { id: 'husky_mid', label: '少しハスキーな中音', en: 'slightly husky expressive mid-range timbre with emotional depth' },
      { id: 'sweet_breathy', label: '甘い息混じりの声', en: 'sweet airy breathy vocal texture with gentle warmth' },
      { id: 'elegant_low_mid', label: '上品な中低音', en: 'refined elegant low-mid register with calm composure' },
      { id: 'bell_clear', label: '鈴のような澄んだ声', en: 'bell-like crystal-clear ringing voice that stands out cleanly' },
      { id: 'soft_round', label: '柔らかな丸い声', en: 'soft rounded warm vocal envelope that feels soothing and friendly' },
      { id: 'crisp_energetic', label: '歯切れのよい活発な声', en: 'crisp articulate energetic delivery with bright rhythm' }
    ],
    selectedCharacterId: 'karino-milk',
    currentCandidates: [],
    lastTtsResult: null,
    pendingLockCandidate: null,
    errorMessage: '',
    statusMessage: ''
  };

  function esc(val) {
    return String(val ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  async function getAdminHeaders(isPost = false) {
    const headers = {
      'X-Goen-Admin-Auth': 'local-verified-admin'
    };
    if (isPost) {
      headers['Content-Type'] = 'application/json';
    }
    try {
      const user = window.GoenFirebase?.auth?.currentUser;
      if (user && typeof user.getIdToken === 'function') {
        const idToken = await user.getIdToken();
        if (idToken) headers['Authorization'] = 'Bearer ' + idToken;
      }
    } catch (_) {}
    return headers;
  }

  async function callVoiceApi(action, method = 'GET', body = null) {
    const headers = await getAdminHeaders(method === 'POST');
    const endpoints = [
      `/api/elevenlabs-voice?action=${encodeURIComponent(action)}`,
      `http://localhost:8090/api/elevenlabs-voice?action=${encodeURIComponent(action)}`
    ];

    let lastError = null;
    for (const url of endpoints) {
      try {
        const res = await fetch(url, {
          method,
          headers,
          ...(body ? { body: JSON.stringify({ action, ...body }) } : {})
        });
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          continue;
        }
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `APIエラー (${res.status})`);
        }
        return data;
      } catch (err) {
        lastError = err;
        if (err.message && !err.message.includes('Failed to fetch') && !err.message.includes('NetworkError')) {
          throw err;
        }
      }
    }
    throw lastError || new Error('音声制作APIサーバーに接続できません。');
  }

  function buildLocalPromptPreview(params) {
    const qualities = Array.isArray(params.qualities) ? params.qualities : [];
    const enQualities = qualities.map(q => {
      const found = STUDIO_STATE.presets.find(p => p.label === q || p.id === q);
      return found ? found.en : q;
    });
    return [
      'Native Japanese female anime voice actress (professional Japanese seiyuu) speaking 100% authentic standard Tokyo Japanese with natural pitch accent and zero foreign or English accent.',
      `Character role: "${params.characterName}", the official regional ambassador character for ${params.municipalityName}.`,
      `Gender & Age impression: ${params.gender}, ${params.age}.`,
      `Vocal pitch & register: ${params.pitch}.`,
      `Resonance & placement: ${params.resonance}.`,
      `Vocal texture & timbre: ${params.texture}.`,
      qualities.length ? `Combined vocal qualities: ${qualities.join(' / ')} (${enQualities.join(', ')}).` : '',
      `Speaking pace & articulation: ${params.speed}, crisp and clear Japanese consonant-vowel articulation suitable for short promotional narration.`,
      `Personality & atmosphere: ${params.personality}.`,
      `Emotional expression: ${params.emotion}.`,
      'Studio-grade clean anime voice recording, no background noise, no room reverb, natural Japanese intonation.'
    ].filter(Boolean).join(' ').slice(0, 980);
  }

  function readFormParams() {
    const charId = document.getElementById('cvs-character-select')?.value || STUDIO_STATE.selectedCharacterId;
    const charRecord = STUDIO_STATE.registry?.voices?.[charId] || {};
    const municipalitySelect = document.getElementById('cvs-municipality-select');
    const municipalityId = municipalitySelect?.value || charRecord.municipalityId || 'nasushiobara';
    const municipalityName = municipalitySelect?.selectedOptions?.[0]?.dataset?.name || charRecord.municipalityName || '那須塩原市';
    const characterName = charRecord.characterName || '狩野みるく';

    const qualities = [...document.querySelectorAll('.cvs-quality-check:checked')].map(el => el.value);

    return {
      characterId: charId,
      characterName,
      municipalityId,
      municipalityName,
      gender: document.getElementById('cvs-gender')?.value || '女性',
      age: document.getElementById('cvs-age')?.value || '10代後半（17〜19歳イメージ）',
      pitch: document.getElementById('cvs-pitch')?.value || 'やや高め（明るく澄んだ中高音）',
      resonance: document.getElementById('cvs-resonance')?.value || '明るい鼻腔共鳴',
      texture: document.getElementById('cvs-texture')?.value || '透明感のあるクリアな声質',
      speed: document.getElementById('cvs-speed')?.value || 'やや速め・軽快',
      personality: document.getElementById('cvs-personality')?.value || '明るく元気で親しみやすい看板娘',
      emotion: document.getElementById('cvs-emotion')?.value || '笑顔が伝わる温かく弾む表現',
      qualities,
      sampleText: document.getElementById('cvs-sample-text')?.value || charRecord.sampleText || '',
      modelId: document.getElementById('cvs-model-id')?.value || 'eleven_multilingual_ttv_v2',
      guidanceScale: Number(document.getElementById('cvs-guidance-scale')?.value || 7),
      seed: document.getElementById('cvs-seed')?.value ? Number(document.getElementById('cvs-seed').value) : null
    };
  }

  function updatePromptAndEstimatePreview() {
    const params = readFormParams();
    const promptEl = document.getElementById('cvs-prompt-preview');
    if (promptEl) {
      promptEl.value = buildLocalPromptPreview(params);
    }
    const rawLen = (params.sampleText || '').trim().length;
    const effectiveLen = Math.max(105, Math.min(1000, rawLen));
    const estEl = document.getElementById('cvs-credit-estimate-badge');
    if (estEl) {
      const rem = STUDIO_STATE.subscription?.remainingCredits ?? null;
      const insufficient = rem !== null && rem < effectiveLen;
      estEl.innerHTML = insufficient
        ? `<span style="color:#dc2626;font-weight:800;">⛔ クレジット残量不足（必要目安: 約 ${effectiveLen} クレジット / 残り: ${rem} クレジット）※生成は自動停止されます</span>`
        : `💡 <strong>今回の音声候補3種 生成の消費目安：約 ${effectiveLen} クレジット</strong>（試聴セリフ ${rawLen}文字${rawLen < 100 ? ' → ElevenLabs最小要件100文字以上へ日本語自動補完' : ''} / 正式保存時は追加クレジット0・音声スロット1枠使用）`;
    }
  }

  async function refreshStudioStatus() {
    STUDIO_STATE.loading = true;
    renderCharacterVoiceStudio();
    try {
      const data = await callVoiceApi('status', 'GET');
      STUDIO_STATE.connected = Boolean(data.connected);
      STUDIO_STATE.apiKeyConfigured = Boolean(data.apiKeyConfigured);
      STUDIO_STATE.subscription = data.subscription || null;
      STUDIO_STATE.registry = data.registry || null;
      STUDIO_STATE.voicesOnAccount = data.voicesOnAccount || [];
      if (data.presets?.length) STUDIO_STATE.presets = data.presets;
      STUDIO_STATE.errorMessage = data.error || '';

      const savedBatch = STUDIO_STATE.registry?.candidates?.[STUDIO_STATE.selectedCharacterId];
      if (savedBatch?.items?.length && !STUDIO_STATE.currentCandidates.length) {
        STUDIO_STATE.currentCandidates = savedBatch.items;
      }
    } catch (err) {
      STUDIO_STATE.errorMessage = err.message || 'ステータス取得に失敗しました';
    } finally {
      STUDIO_STATE.loading = false;
      renderCharacterVoiceStudio();
    }
  }

  function audioSrcForCandidate(cand) {
    if (cand.audioDataUrl) return cand.audioDataUrl;
    if (cand.relativePath) {
      return `/api/elevenlabs-voice?action=audio&file=${encodeURIComponent(cand.relativePath)}`;
    }
    return '';
  }

  function audioSrcForRelativePath(relPath) {
    if (!relPath) return '';
    return `/api/elevenlabs-voice?action=audio&file=${encodeURIComponent(relPath)}`;
  }

  function renderCharacterVoiceStudio() {
    const container = document.getElementById('tab-character-voice-studio');
    if (!container) return;

    const sub = STUDIO_STATE.subscription;
    const voicesMap = STUDIO_STATE.registry?.voices || {};
    const municipalities = STUDIO_STATE.registry?.municipalities || [
      { id: 'nasushiobara', name: '那須塩原市', characterIds: ['karino-milk', 'moo-chan'] },
      { id: 'nasu', name: '那須町', characterIds: ['nasuno-tsutsuji'] },
      { id: 'otawara', name: '大田原市', characterIds: ['otawara-chika'] }
    ];
    const currentChar = voicesMap[STUDIO_STATE.selectedCharacterId] || {
      municipalityId: 'nasushiobara',
      municipalityName: '那須塩原市',
      characterId: 'karino-milk',
      characterName: '狩野みるく',
      role: 'アンバサダー / 看板娘',
      voiceCharacteristics: {
        gender: '女性',
        age: '10代後半（17〜19歳イメージ）',
        pitch: 'やや高め（明るく澄んだ中高音）',
        resonance: '明るい鼻腔共鳴',
        texture: '透明感のあるクリアな声質',
        speed: 'やや速め・軽快',
        personality: '明るく元気で親しみやすい看板娘',
        emotion: '笑顔が伝わる温かく弾む表現',
        qualities: ['透明感のある高音', '明るい鼻腔共鳴', '鈴のような澄んだ声', '歯切れのよい活発な声']
      },
      sampleText: 'こんにちは！那須塩原のご縁ガール、狩野みるくだよ！今日はこの街で見つけた、とっておきの素敵なお店と温かいご縁をたっぷりご紹介するね！みんなもぜひ遊びに来てね！',
      locked: false,
      status: 'unassigned',
      history: []
    };

    const chars = currentChar.voiceCharacteristics || {};
    const selectedQualities = new Set(chars.qualities || []);
    const adoptedList = Object.values(voicesMap).filter(v => v.locked && v.elevenlabsVoiceId);
    const candidateBatch = STUDIO_STATE.registry?.candidates?.[STUDIO_STATE.selectedCharacterId];
    const candidatesToDisplay = STUDIO_STATE.currentCandidates.length
      ? STUDIO_STATE.currentCandidates
      : (candidateBatch?.items || []);

    const creditPct = sub && sub.characterLimit > 0
      ? Math.min(100, Math.round((sub.characterCount / sub.characterLimit) * 100))
      : 0;

    container.innerHTML = `
      <div class="card" style="border: 2px solid #ec4899; border-radius: 14px; overflow: hidden; margin-bottom: 20px;">
        <div style="background: linear-gradient(135deg, #831843, #db2777); color: #fff; padding: 18px 22px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
          <div>
            <span style="display:inline-block; background:#fce7f3; color:#9d174d; font-size:11px; font-weight:800; padding:3px 10px; border-radius:999px; margin-bottom:6px;">🎙️ ElevenLabs 公式API連携・オリジナルAI声優システム</span>
            <h2 style="margin: 0; font-size: 20px; font-weight: 800; color: #fff;">ご縁ガール専用 キャラクター音声制作・管理システム</h2>
            <p style="margin: 4px 0 0; font-size: 12.5px; color: #fbcfe8;">
              市町村ごとの既存キャラクターに専用オリジナル音声を設計・比較し、正式決定後はVoice IDを恒久ロックして約40秒ショート動画制作へ自動連携します。
            </p>
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <a href="production.html" class="btn btn-sm" style="background:#fff; color:#9d174d; font-weight:800; text-decoration:none; padding:8px 14px; border-radius:8px;">🎬 40秒動画制作画面へ ↗</a>
            <button type="button" id="cvs-btn-refresh" class="btn btn-sm btn-secondary" style="background:rgba(255,255,255,0.18); color:#fff; border:1px solid rgba(255,255,255,0.4);">🔄 API状態・クレジット更新</button>
          </div>
        </div>

        <!-- 9. API利用料金・クレジット・スロット管理パネル -->
        <div style="background: #fdf2f8; padding: 16px 22px; border-bottom: 1px solid #fbcfe8;">
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px;">
            <div style="background:#fff; padding:12px 14px; border-radius:10px; border:1px solid #f9a8d4;">
              <div style="font-size:11px; color:#64748b; font-weight:700;">📡 ElevenLabs API 接続・契約プラン</div>
              <div style="font-size:16px; font-weight:800; margin-top:4px; color:${STUDIO_STATE.connected ? '#15803d' : '#dc2626'};">
                ${STUDIO_STATE.connected ? `✅ 接続正常（プラン: ${esc(sub?.tier?.toUpperCase() || 'FREE')}）` : '⚠️ 未接続 / 確認中'}
              </div>
              <div style="font-size:11px; color:#475569; margin-top:4px;">
                環境変数 <code>ELEVENLABS_API_KEY</code>: ${STUDIO_STATE.apiKeyConfigured ? 'サーバー側設定済（非公開保護）' : '未設定'}
              </div>
            </div>

            <div style="background:#fff; padding:12px 14px; border-radius:10px; border:1px solid #f9a8d4;">
              <div style="font-size:11px; color:#64748b; font-weight:700;">💳 クレジット使用状況（無料枠保護）</div>
              <div style="font-size:16px; font-weight:800; margin-top:4px; color:#1e293b;">
                ${sub ? `${sub.characterCount.toLocaleString()} / ${sub.characterLimit.toLocaleString()} <span style="font-size:12px;color:#0f766e;">（残り ${sub.remainingCredits.toLocaleString()}）</span>` : '---'}
              </div>
              <div style="background:#e2e8f0; height:6px; border-radius:999px; margin-top:6px; overflow:hidden;">
                <div style="background:#db2777; width:${creditPct}%; height:100%;"></div>
              </div>
            </div>

            <div style="background:#fff; padding:12px 14px; border-radius:10px; border:1px solid #f9a8d4;">
              <div style="font-size:11px; color:#64748b; font-weight:700;">🔒 保存済み音声スロット数</div>
              <div style="font-size:16px; font-weight:800; margin-top:4px; color:#1e293b;">
                ${sub ? `${sub.voiceSlotsUsed} / ${sub.voiceLimit} スロット <span style="font-size:12px;color:#0369a1;">（空き ${sub.remainingVoiceSlots}枠）</span>` : '---'}
              </div>
              <div style="font-size:11px; color:#64748b; margin-top:4px;">
                正式決定済みキャラ数: <strong>${adoptedList.length}名</strong> / 全${Object.keys(voicesMap).length}名
              </div>
            </div>

            <div style="background:#fff; padding:12px 14px; border-radius:10px; border:1px solid #f9a8d4;">
              <div style="font-size:11px; color:#64748b; font-weight:700;">🛡️ 課金防止・商用利用ステータス</div>
              <div style="font-size:12px; font-weight:700; margin-top:4px; color:#9d174d;">
                従量課金: 無効（クレジット不足時は自動停止）
              </div>
              <div style="font-size:11px; color:#475569; margin-top:4px;">
                ${esc(sub?.freePlanNotice || '無料プランの範囲内で安全に検証します。勝手に有料プランへ変更しません。')}
              </div>
            </div>
          </div>

          ${STUDIO_STATE.errorMessage ? `
            <div style="margin-top:12px; background:#fef2f2; border:1px solid #f87171; color:#991b1b; padding:10px 14px; border-radius:8px; font-size:12.5px; font-weight:700;">
              ⚠️ API通知: ${esc(STUDIO_STATE.errorMessage)}
            </div>
          ` : ''}
          ${STUDIO_STATE.statusMessage ? `
            <div style="margin-top:12px; background:#f0fdf4; border:1px solid #4ade80; color:#166534; padding:10px 14px; border-radius:8px; font-size:12.5px; font-weight:700;">
              ✅ ${esc(STUDIO_STATE.statusMessage)}
            </div>
          ` : ''}
        </div>

        <div class="card-body" style="padding: 22px;">
          <!-- 4. オリジナル音声制作画面（入力・選択項目） -->
          <div style="display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 20px; align-items: start;">
            <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:12px; padding:18px;">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
                <h3 style="margin:0; font-size:16px; color:#0f172a;">① キャラクター選択 ＆ オリジナル声質設計（Voice Design）</h3>
                <span style="font-size:11px; background:#e0f2fe; color:#0369a1; padding:3px 8px; border-radius:6px; font-weight:700;">新キャラの勝手な作成禁止・既存台帳準拠</span>
              </div>

              <div style="display:grid; grid-template-columns: 1fr 1fr; gap:12px; margin-bottom:12px;">
                <div>
                  <label style="font-size:12px; font-weight:700; color:#334155; display:block; margin-bottom:4px;">市町村名</label>
                  <select id="cvs-municipality-select" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px; font-weight:700;">
                    ${municipalities.map(m => `
                      <option value="${esc(m.id)}" data-name="${esc(m.name)}" ${m.id === currentChar.municipalityId ? 'selected' : ''}>
                        ${esc(m.name)}（${esc(m.id)}）
                      </option>
                    `).join('')}
                  </select>
                </div>
                <div>
                  <label style="font-size:12px; font-weight:700; color:#334155; display:block; margin-bottom:4px;">既存キャラクター名</label>
                  <select id="cvs-character-select" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px; font-weight:700;">
                    ${Object.values(voicesMap).map(v => `
                      <option value="${esc(v.characterId)}" ${v.characterId === STUDIO_STATE.selectedCharacterId ? 'selected' : ''}>
                        ${esc(v.characterName)}（${esc(v.municipalityName)} / ${v.locked ? '🔒Voice ID決定済' : '未決定'}）
                      </option>
                    `).join('')}
                  </select>
                </div>
              </div>

              ${currentChar.locked ? `
                <div style="background:#fef3c7; border:2px solid #f59e0b; border-radius:8px; padding:10px 14px; margin-bottom:14px; font-size:12px; color:#92400e;">
                  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <div>
                      <strong>🔒 このキャラクターのVoice IDは正式決定・変更不可ロック中です</strong><br>
                      固定Voice ID: <code>${esc(currentChar.elevenlabsVoiceId)}</code> ／ 正式決定日時: ${esc(currentChar.lockedAt || '---')}
                    </div>
                    <button type="button" id="cvs-btn-open-override" class="btn btn-sm" style="background:#b45309; color:#fff; font-size:11px; padding:5px 10px; border-radius:6px;">
                      ⚠️ 管理者専用：例外変更手続き
                    </button>
                  </div>
                </div>
              ` : ''}

              <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px; margin-bottom:12px;">
                <div>
                  <label style="font-size:12px; font-weight:700; color:#334155; display:block; margin-bottom:4px;">声の性別</label>
                  <select id="cvs-gender" style="width:100%; padding:7px; border:1px solid #cbd5e1; border-radius:6px; font-size:12.5px;">
                    ${['女性', '女性（少女アニメトーン）', '女性（マスコットボイス）'].map(opt => `
                      <option value="${esc(opt)}" ${chars.gender === opt ? 'selected' : ''}>${esc(opt)}</option>
                    `).join('')}
                  </select>
                </div>
                <div>
                  <label style="font-size:12px; font-weight:700; color:#334155; display:block; margin-bottom:4px;">年齢イメージ</label>
                  <select id="cvs-age" style="width:100%; padding:7px; border:1px solid #cbd5e1; border-radius:6px; font-size:12.5px;">
                    ${[
                      '10代前半（14〜16歳イメージ）',
                      '10代後半（17〜19歳イメージ）',
                      '20代前半（清楚な令嬢イメージ）',
                      '20代前半（爽やか・知的イメージ）',
                      '10代後半（活発なアスリート少女）',
                      '幼め・マスコットイメージ'
                    ].map(opt => `
                      <option value="${esc(opt)}" ${chars.age === opt ? 'selected' : ''}>${esc(opt)}</option>
                    `).join('')}
                  </select>
                </div>
                <div>
                  <label style="font-size:12px; font-weight:700; color:#334155; display:block; margin-bottom:4px;">声の高さ</label>
                  <select id="cvs-pitch" style="width:100%; padding:7px; border:1px solid #cbd5e1; border-radius:6px; font-size:12.5px;">
                    ${[
                      '高音（愛らしいアニメマスコット音域）',
                      'やや高め（明るく澄んだ中高音）',
                      '中音（芯のある中高音）',
                      '中音〜上品な中低音',
                      '落ち着いた中低音'
                    ].map(opt => `
                      <option value="${esc(opt)}" ${chars.pitch === opt ? 'selected' : ''}>${esc(opt)}</option>
                    `).join('')}
                  </select>
                </div>
                <div>
                  <label style="font-size:12px; font-weight:700; color:#334155; display:block; margin-bottom:4px;">声の響き</label>
                  <select id="cvs-resonance" style="width:100%; padding:7px; border:1px solid #cbd5e1; border-radius:6px; font-size:12.5px;">
                    ${[
                      '明るい鼻腔共鳴',
                      '澄んだ頭声共鳴',
                      '柔らかく深い胸声・頭声の調和',
                      '前に出る明瞭な共鳴',
                      '華やかで抜けのよい共鳴'
                    ].map(opt => `
                      <option value="${esc(opt)}" ${chars.resonance === opt ? 'selected' : ''}>${esc(opt)}</option>
                    `).join('')}
                  </select>
                </div>
                <div>
                  <label style="font-size:12px; font-weight:700; color:#334155; display:block; margin-bottom:4px;">声の質感</label>
                  <select id="cvs-texture" style="width:100%; padding:7px; border:1px solid #cbd5e1; border-radius:6px; font-size:12.5px;">
                    ${[
                      '透明感のあるクリアな声質',
                      'シルクのように滑らかで甘い息混じり',
                      '少しハスキーで力強い質感',
                      '柔らかく丸みのある声質',
                      '瑞々しくツヤのある声質'
                    ].map(opt => `
                      <option value="${esc(opt)}" ${chars.texture === opt ? 'selected' : ''}>${esc(opt)}</option>
                    `).join('')}
                  </select>
                </div>
                <div>
                  <label style="font-size:12px; font-weight:700; color:#334155; display:block; margin-bottom:4px;">話す速度</label>
                  <select id="cvs-speed" style="width:100%; padding:7px; border:1px solid #cbd5e1; border-radius:6px; font-size:12.5px;">
                    ${[
                      'やや速め・軽快',
                      '速め・テンポよく爽快',
                      '標準・聞き取りやすい',
                      'ややゆっくり・丁寧',
                      'やや速め・元気'
                    ].map(opt => `
                      <option value="${esc(opt)}" ${chars.speed === opt ? 'selected' : ''}>${esc(opt)}</option>
                    `).join('')}
                  </select>
                </div>
              </div>

              <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px; margin-bottom:12px;">
                <div>
                  <label style="font-size:12px; font-weight:700; color:#334155; display:block; margin-bottom:4px;">性格・雰囲気</label>
                  <input type="text" id="cvs-personality" value="${esc(chars.personality || '')}" style="width:100%; padding:7px; border:1px solid #cbd5e1; border-radius:6px; font-size:12.5px;">
                </div>
                <div>
                  <label style="font-size:12px; font-weight:700; color:#334155; display:block; margin-bottom:4px;">感情表現</label>
                  <input type="text" id="cvs-emotion" value="${esc(chars.emotion || '')}" style="width:100%; padding:7px; border:1px solid #cbd5e1; border-radius:6px; font-size:12.5px;">
                </div>
              </div>

              <!-- 声質の組み合わせ（指示書 第4項の8種類＋組み合わせ対応） -->
              <div style="margin-bottom:12px; background:#fff; border:1px solid #e2e8f0; border-radius:8px; padding:10px 12px;">
                <label style="font-size:12px; font-weight:800; color:#be185d; display:block; margin-bottom:6px;">
                  ✨ 声質の詳細な組み合わせ（複数選択可・数百キャラクターの声分けに対応）
                </label>
                <div style="display:grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap:6px;">
                  ${STUDIO_STATE.presets.map(preset => `
                    <label style="display:flex; align-items:center; gap:6px; font-size:12px; background:#fdf2f8; border:1px solid #fbcfe8; padding:5px 8px; border-radius:6px; cursor:pointer;">
                      <input type="checkbox" class="cvs-quality-check" value="${esc(preset.label)}" ${selectedQualities.has(preset.label) ? 'checked' : ''}>
                      <span>${esc(preset.label)}</span>
                    </label>
                  `).join('')}
                </div>
              </div>

              <!-- 日本語の試聴用セリフ -->
              <div style="margin-bottom:12px;">
                <label style="font-size:12px; font-weight:700; color:#334155; display:block; margin-bottom:4px;">
                  日本語の試聴用セリフ（<code>auto_generate_text: false</code> 固定・3つの候補を同じ日本語セリフで比較）
                </label>
                <textarea id="cvs-sample-text" rows="3" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px; font-size:12.5px;">${esc(currentChar.sampleText || '')}</textarea>
              </div>

              <!-- モデル・Guidance設定 -->
              <div style="display:grid; grid-template-columns: 1.4fr 0.8fr 0.8fr; gap:10px; margin-bottom:12px;">
                <div>
                  <label style="font-size:11.5px; font-weight:700; color:#334155; display:block; margin-bottom:4px;">Voice Design モデルID</label>
                  <select id="cvs-model-id" style="width:100%; padding:6px; border:1px solid #cbd5e1; border-radius:6px; font-size:12px;">
                    <option value="eleven_multilingual_ttv_v2" selected>eleven_multilingual_ttv_v2（公式日本語対応）</option>
                    <option value="eleven_ttv_v3">eleven_ttv_v3（最新v3）</option>
                  </select>
                </div>
                <div>
                  <label style="font-size:11.5px; font-weight:700; color:#334155; display:block; margin-bottom:4px;">guidance_scale (忠実度)</label>
                  <input type="number" id="cvs-guidance-scale" min="1" max="20" step="1" value="${esc(currentChar.voiceSettings?.guidance_scale ?? 7)}" style="width:100%; padding:6px; border:1px solid #cbd5e1; border-radius:6px; font-size:12px;">
                </div>
                <div>
                  <label style="font-size:11.5px; font-weight:700; color:#334155; display:block; margin-bottom:4px;">seed (任意・再現用)</label>
                  <input type="number" id="cvs-seed" min="0" max="2147483647" placeholder="自動" value="${esc(currentChar.voiceSettings?.seed ?? '')}" style="width:100%; padding:6px; border:1px solid #cbd5e1; border-radius:6px; font-size:12px;">
                </div>
              </div>

              <!-- 自動生成された Voice Design プロンプト -->
              <div style="margin-bottom:12px;">
                <label style="font-size:11.5px; font-weight:700; color:#475569; display:block; margin-bottom:4px;">
                  🤖 AI自動生成 Voice Design プロンプト（日本語ネイティブアニメ声優指定・外国語風発音回避）
                </label>
                <textarea id="cvs-prompt-preview" rows="3" readonly style="width:100%; padding:8px; background:#f1f5f9; border:1px solid #cbd5e1; border-radius:6px; font-size:11.5px; color:#334155;"></textarea>
              </div>

              <div id="cvs-credit-estimate-badge" style="background:#fff1f2; border:1px solid #fecdd3; border-radius:8px; padding:8px 12px; font-size:12px; color:#881337; margin-bottom:12px;"></div>

              <button type="button" id="cvs-btn-generate-candidates" class="btn btn-primary" style="width:100%; background:linear-gradient(135deg,#db2777,#be185d); border:none; padding:12px; font-size:14px; font-weight:800; border-radius:8px; cursor:pointer;" ${STUDIO_STATE.loading ? 'disabled' : ''}>
                🎙️ 音声候補を生成（ElevenLabs APIで3種類作成・比較試聴）
              </button>
            </div>

            <!-- 右カラム：過去に正式採用したキャラクター音声との比較再生 ＆ 固定Voice IDセリフ読み上げテスト -->
            <div style="display:flex; flex-direction:column; gap:16px;">
              <!-- 過去採用キャラクター音声との比較再生パネル -->
              <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:12px; padding:16px;">
                <h3 style="margin:0 0 8px; font-size:15px; color:#0f172a;">② 正式採用済みキャラクター音声（聞き比べ・類似防止確認）</h3>
                <p style="margin:0 0 10px; font-size:11.5px; color:#475569;">
                  新しい音声候補が既存キャラクターの声と似すぎていないか、ここで再生して比較確認できます。
                </p>
                ${adoptedList.length === 0 ? `
                  <div style="background:#fff; border:1px dashed #cbd5e1; border-radius:8px; padding:12px; font-size:12px; color:#64748b;">
                    まだ正式決定（ロック）されたキャラクター音声はありません。左記または下記候補から「この声で決定」を押すと、ここに登録されます。
                  </div>
                ` : adoptedList.map(v => `
                  <div style="background:#fff; border:1px solid #e2e8f0; border-left:4px solid #db2777; border-radius:8px; padding:10px 12px; margin-bottom:8px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:4px;">
                      <strong style="font-size:13px; color:#0f172a;">🗾 ${esc(v.municipalityName)}：${esc(v.characterName)}</strong>
                      <span style="font-size:10.5px; background:#dcfce7; color:#166534; padding:2px 8px; border-radius:999px; font-weight:700;">
                        🔒 固定Voice ID: ${esc(v.elevenlabsVoiceId)}
                      </span>
                    </div>
                    <div style="font-size:11px; color:#475569; margin:4px 0;">
                      声質: ${esc((v.voiceCharacteristics?.qualities || []).join('・') || v.voiceCharacteristics?.texture || '---')}
                    </div>
                    ${v.warningMessage ? `<div style="color:#dc2626; font-size:11px; font-weight:700;">${esc(v.warningMessage)}</div>` : ''}
                    ${v.sampleMp3Path ? `
                      <audio controls preload="none" src="${esc(audioSrcForRelativePath(v.sampleMp3Path))}" style="width:100%; height:34px; margin-top:4px;"></audio>
                    ` : ''}
                  </div>
                `).join('')}
              </div>

              <!-- 正式登録済みVoice IDでの新しい日本語セリフ音声化テスト（指示書 第3項③・第8項） -->
              <div style="background:#f0fdf4; border:1px solid #86efac; border-radius:12px; padding:16px;">
                <h3 style="margin:0 0 6px; font-size:15px; color:#14532d;">③ 保存済みVoice IDで日本語セリフを音声化（TTSテスト）</h3>
                <p style="margin:0 0 10px; font-size:11.5px; color:#166534;">
                  正式決定したキャラクターの専用 <code>voice_id</code> を使い、新しい日本語セリフからMP3音声を生成します（<code>POST /v1/text-to-speech/{voice_id}</code>）。
                </p>
                <div style="margin-bottom:8px;">
                  <label style="font-size:11.5px; font-weight:700; color:#14532d; display:block; margin-bottom:4px;">
                    対象キャラクター：<strong>${esc(currentChar.characterName)}（${esc(currentChar.municipalityName)}）</strong>
                    ／ Voice ID: <code>${esc(currentChar.elevenlabsVoiceId || '未決定（先に候補から決定してください）')}</code>
                  </label>
                  <textarea id="cvs-tts-test-text" rows="2" style="width:100%; padding:8px; border:1px solid #86efac; border-radius:6px; font-size:12.5px;" placeholder="新しい日本語のセリフを入力してください">那須ミッドシティホテルは駅から歩いてすぐ！清潔で快適なお部屋と温かいおもてなしで、素敵な旅のご縁を応援するよ！</textarea>
                </div>
                <button type="button" id="cvs-btn-tts-test" class="btn btn-sm btn-primary" style="background:#16a34a; border:none; width:100%; padding:9px; font-weight:800; border-radius:6px;" ${!currentChar.elevenlabsVoiceId || STUDIO_STATE.loading ? 'disabled' : ''}>
                  🔊 保存済みVoice IDでこの日本語セリフを読み上げ（MP3生成）
                </button>
                ${STUDIO_STATE.lastTtsResult ? `
                  <div style="margin-top:10px; background:#fff; border:1px solid #86efac; border-radius:8px; padding:10px;">
                    <div style="font-size:11.5px; font-weight:700; color:#166534;">
                      ✅ 生成完了：${esc(STUDIO_STATE.lastTtsResult.speakerName)}（Voice ID: <code>${esc(STUDIO_STATE.lastTtsResult.voiceId)}</code> / 尺: ${Number(STUDIO_STATE.lastTtsResult.durationSeconds || 0).toFixed(2)}秒）
                    </div>
                    <div style="font-size:11px; color:#475569; margin-top:2px;">保存MP3: <code>${esc(STUDIO_STATE.lastTtsResult.relativeMp3Path)}</code></div>
                    <audio controls autoplay src="${esc(STUDIO_STATE.lastTtsResult.audioDataUrl || audioSrcForRelativePath(STUDIO_STATE.lastTtsResult.relativeMp3Path))}" style="width:100%; height:36px; margin-top:6px;"></audio>
                  </div>
                ` : ''}
              </div>
            </div>
          </div>

          <!-- 5. 音声候補の生成・比較エリア（3種類の候補表示） -->
          <div style="margin-top: 22px; background: #fff; border: 2px solid #f472b6; border-radius: 12px; padding: 18px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
              <div>
                <h3 style="margin:0; font-size:16px; color:#831843;">④ 生成された音声候補（3種類）の比較試聴 ＆ 正式決定</h3>
                <p style="margin:3px 0 0; font-size:12px; color:#64748b;">
                  3つの候補はすべて同じ日本語セリフで生成されています。聞き比べて最もキャラクターに合う声を人間が1つ選び、「この声で決定」を押してください（自動採用は行いません）。
                </p>
              </div>
            </div>

            ${candidatesToDisplay.length === 0 ? `
              <div style="background:#fdf2f8; border:1px dashed #f472b6; border-radius:8px; padding:18px; text-align:center; color:#9d174d; font-size:13px;">
                上の「🎙️ 音声候補を生成」ボタンを押すと、ここに3種類のオリジナル音声候補が表示されます。
              </div>
            ` : `
              <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap:14px;">
                ${candidatesToDisplay.map(cand => {
                  const isAdopted = currentChar.generatedVoiceId && currentChar.generatedVoiceId === cand.generatedVoiceId;
                  return `
                    <div style="border:2px solid ${isAdopted ? '#16a34a' : '#fbcfe8'}; background:${isAdopted ? '#f0fdf4' : '#fff'}; border-radius:10px; padding:14px; display:flex; flex-direction:column; justify-content:space-between;">
                      <div>
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                          <span style="font-size:14px; font-weight:800; color:#831843;">🎵 音声候補 #${esc(cand.candidateNumber)}</span>
                          <span style="font-size:11px; background:#fce7f3; color:#9d174d; padding:2px 8px; border-radius:999px; font-weight:700;">
                            ${cand.durationSecs ? `${Number(cand.durationSecs).toFixed(1)}秒` : 'MP3試聴'}
                          </span>
                        </div>
                        <audio controls preload="metadata" src="${esc(audioSrcForCandidate(cand))}" style="width:100%; height:38px; margin-bottom:8px;"></audio>
                        <div style="font-size:11.5px; color:#334155; line-height:1.5; margin-bottom:6px;">
                          <div><strong>候補の一時ID (generated_voice_id):</strong> <code>${esc(cand.generatedVoiceId)}</code></div>
                          <div><strong>生成日時:</strong> ${esc(cand.createdAt)}</div>
                          <div><strong>声の特徴:</strong> ${esc((cand.characteristics?.qualities || []).join(' / ') || cand.characteristics?.texture || '')}</div>
                          <div><strong>試聴セリフ:</strong> 「${esc(cand.sampleText)}」</div>
                        </div>
                        <details style="font-size:11px; color:#64748b; margin-bottom:10px;">
                          <summary style="cursor:pointer; font-weight:700;">使用したVoice Designプロンプトを表示</summary>
                          <div style="background:#f8fafc; padding:6px; border-radius:4px; margin-top:4px; word-break:break-word;">${esc(cand.voiceDescription)}</div>
                        </details>
                      </div>
                      <button type="button" class="btn btn-sm cvs-btn-select-candidate" data-candidate-id="${esc(cand.generatedVoiceId)}" data-candidate-num="${esc(cand.candidateNumber)}" style="width:100%; background:${isAdopted ? '#15803d' : '#db2777'}; color:#fff; border:none; padding:9px; font-weight:800; border-radius:6px; cursor:pointer;" ${currentChar.locked ? 'disabled' : ''}>
                        ${isAdopted ? '✅ 正式採用済み' : (currentChar.locked ? '🔒 Voice IDロック中' : `✨ 候補 #${esc(cand.candidateNumber)}「この声で決定」`)}
                      </button>
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          </div>

          <!-- 6 & 11. 市町村×キャラクター×固定Voice ID 恒久管理台帳テーブル -->
          <div style="margin-top: 22px; background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 18px;">
            <h3 style="margin:0 0 10px; font-size:15.5px; color:#0f172a;">⑤ 市町村・キャラクター・固定Voice ID 恒久管理台帳（自社バックアップ＆生存確認）</h3>
            <p style="margin:0 0 12px; font-size:11.5px; color:#475569;">
              ※ ElevenLabsの音声モデル本体はダウンロードできない仕様のため、Voice IDの恒久管理・Voice Designプロンプト＆設定保存・試聴用MP3自社バックアップ・ElevenLabs側の利用可否確認を自動実施しています。また、誤削除防止のため通常画面に削除操作は設けていません。
            </p>
            <div class="data-table-wrap">
              <table class="data-table" style="width:100%; font-size:12px;">
                <thead>
                  <tr>
                    <th>市町村 (ID)</th>
                    <th>キャラクター (ID)</th>
                    <th>ElevenLabs Voice ID</th>
                    <th>ステータス / 生存確認</th>
                    <th>試聴用MP3自社バックアップ</th>
                    <th>モデル / 正式決定日時</th>
                    <th>商用利用確認 / 履歴</th>
                  </tr>
                </thead>
                <tbody>
                  ${Object.values(voicesMap).map(v => `
                    <tr>
                      <td><strong>${esc(v.municipalityName)}</strong><br><small style="color:#64748b;">${esc(v.municipalityId)}</small></td>
                      <td><strong>${esc(v.characterName)}</strong><br><small style="color:#64748b;">${esc(v.characterId)}</small></td>
                      <td>
                        ${v.elevenlabsVoiceId
                          ? `<code style="background:#f0fdf4;color:#166534;padding:3px 6px;border-radius:4px;font-weight:700;">${esc(v.elevenlabsVoiceId)}</code>`
                          : '<span style="color:#94a3b8;">未登録</span>'}
                      </td>
                      <td>
                        ${v.locked
                          ? `<span style="background:#dcfce7;color:#166534;padding:2px 8px;border-radius:999px;font-weight:700;font-size:11px;">🔒 正式決定・ロック中</span>`
                          : `<span style="background:#f1f5f9;color:#475569;padding:2px 8px;border-radius:999px;font-size:11px;">${esc(v.status)}</span>`}
                        <div style="font-size:10.5px; margin-top:4px; color:${v.elevenlabsAvailable ? '#15803d' : '#64748b'};">
                          ${v.elevenlabsVoiceId ? (v.elevenlabsAvailable ? '✅ ElevenLabs側で有効' : '⚠️ 要確認') : ''}
                        </div>
                      </td>
                      <td>
                        ${v.sampleMp3Path
                          ? `<audio controls preload="none" src="${esc(audioSrcForRelativePath(v.sampleMp3Path))}" style="width:180px;height:30px;"></audio><br><small style="color:#64748b;">${esc(v.sampleMp3Path)}</small>`
                          : '<span style="color:#94a3b8;">未保存</span>'}
                      </td>
                      <td>
                        <div>TTS: <code>${esc(v.ttsModelId || 'eleven_multilingual_v2')}</code></div>
                        <small style="color:#64748b;">決定: ${esc(v.lockedAt ? v.lockedAt.slice(0, 19).replace('T', ' ') : '---')}</small>
                      </td>
                      <td>
                        <div>${v.commercialUseConfirmed ? '✅ 確認済' : '📝 検証中'}</div>
                        <small style="color:#64748b;">履歴: ${(v.history || []).length}件</small>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <!-- 正式決定時の確認モーダル（指示書 第6項） -->
      <div id="cvs-lock-confirm-modal" style="display:${STUDIO_STATE.pendingLockCandidate ? 'flex' : 'none'}; position:fixed; inset:0; background:rgba(15,23,42,0.65); z-index:9999; align-items:center; justify-content:center; padding:16px;">
        ${STUDIO_STATE.pendingLockCandidate ? `
          <div style="background:#fff; max-width:560px; width:100%; border-radius:14px; padding:22px; box-shadow:0 20px 50px rgba(0,0,0,0.3);">
            <h3 style="margin:0 0 10px; font-size:18px; color:#831843;">🔒 キャラクター音声の正式決定・Voice ID固定の確認</h3>
            <p style="font-size:12.5px; color:#334155; line-height:1.6;">
              以下の音声候補を <strong>${esc(currentChar.municipalityName)}「${esc(currentChar.characterName)}」</strong> の公式ボイスとしてElevenLabsに正式保存し、Voice IDをロックします。<br>
              <strong style="color:#dc2626;">※一度正式決定した声は原則として変更できません（誤操作による変更・上書き・削除はロックされます）。</strong>
            </p>
            <div style="background:#fdf2f8; border:1px solid #fbcfe8; border-radius:8px; padding:12px; font-size:12px; color:#1e293b; margin:12px 0;">
              <div>・<strong>市町村:</strong> ${esc(currentChar.municipalityName)} (${esc(currentChar.municipalityId)})</div>
              <div>・<strong>キャラクター:</strong> ${esc(currentChar.characterName)} (${esc(currentChar.characterId)})</div>
              <div>・<strong>選択した候補番号:</strong> 候補 #${esc(STUDIO_STATE.pendingLockCandidate.candidateNumber)}</div>
              <div>・<strong>候補一時ID (generated_voice_id):</strong> <code>${esc(STUDIO_STATE.pendingLockCandidate.generatedVoiceId)}</code></div>
              <div>・<strong>声質設定:</strong> ${esc((STUDIO_STATE.pendingLockCandidate.characteristics?.qualities || []).join(' / '))}</div>
            </div>
            <label style="display:flex; align-items:center; gap:8px; font-size:12.5px; font-weight:700; color:#0f172a; margin-bottom:14px; cursor:pointer;">
              <input type="checkbox" id="cvs-confirm-lock-check">
              <span>試聴音声および既存キャラクターとの聞き比べを確認し、この声で正式決定します</span>
            </label>
            <div style="display:flex; justify-content:flex-end; gap:10px;">
              <button type="button" id="cvs-btn-cancel-lock" class="btn btn-secondary">キャンセル</button>
              <button type="button" id="cvs-btn-execute-lock" class="btn btn-primary" style="background:#db2777; border:none; font-weight:800;">🔒 この声で正式決定してVoice IDをロックする</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    bindStudioEvents();
    updatePromptAndEstimatePreview();
  }

  function bindStudioEvents() {
    const refreshBtn = document.getElementById('cvs-btn-refresh');
    if (refreshBtn) {
      refreshBtn.onclick = () => refreshStudioStatus();
    }

    const charSelect = document.getElementById('cvs-character-select');
    if (charSelect) {
      charSelect.onchange = () => {
        STUDIO_STATE.selectedCharacterId = charSelect.value;
        const savedBatch = STUDIO_STATE.registry?.candidates?.[STUDIO_STATE.selectedCharacterId];
        STUDIO_STATE.currentCandidates = savedBatch?.items || [];
        STUDIO_STATE.lastTtsResult = null;
        STUDIO_STATE.errorMessage = '';
        STUDIO_STATE.statusMessage = '';
        renderCharacterVoiceStudio();
      };
    }

    const muniSelect = document.getElementById('cvs-municipality-select');
    if (muniSelect) {
      muniSelect.onchange = () => {
        const muniId = muniSelect.value;
        const voicesMap = STUDIO_STATE.registry?.voices || {};
        const matchChar = Object.values(voicesMap).find(v => v.municipalityId === muniId);
        if (matchChar) {
          STUDIO_STATE.selectedCharacterId = matchChar.characterId;
          const savedBatch = STUDIO_STATE.registry?.candidates?.[STUDIO_STATE.selectedCharacterId];
          STUDIO_STATE.currentCandidates = savedBatch?.items || [];
          renderCharacterVoiceStudio();
        } else {
          updatePromptAndEstimatePreview();
        }
      };
    }

    const formIds = [
      'cvs-gender', 'cvs-age', 'cvs-pitch', 'cvs-resonance',
      'cvs-texture', 'cvs-speed', 'cvs-personality', 'cvs-emotion',
      'cvs-sample-text', 'cvs-model-id', 'cvs-guidance-scale', 'cvs-seed'
    ];
    formIds.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', updatePromptAndEstimatePreview);
      if (el) el.addEventListener('change', updatePromptAndEstimatePreview);
    });
    document.querySelectorAll('.cvs-quality-check').forEach(chk => {
      chk.addEventListener('change', updatePromptAndEstimatePreview);
    });

    const genBtn = document.getElementById('cvs-btn-generate-candidates');
    if (genBtn) {
      genBtn.onclick = async () => {
        const params = readFormParams();
        STUDIO_STATE.loading = true;
        STUDIO_STATE.errorMessage = '';
        STUDIO_STATE.statusMessage = 'ElevenLabs Voice Design APIへ接続し、3種類の日本語アニメ声候補を生成しています...';
        renderCharacterVoiceStudio();
        try {
          const res = await callVoiceApi('candidates', 'POST', { ...params, allowFreePlanFallback: true });
          STUDIO_STATE.currentCandidates = res.candidates || [];
          if (res.freePlanRestrictionNotice) {
            STUDIO_STATE.errorMessage = res.freePlanRestrictionNotice;
          }
          STUDIO_STATE.statusMessage = `${res.characterName}の音声候補を ${STUDIO_STATE.currentCandidates.length} 種類生成しました！試聴して比較してください。`;
          await refreshStudioStatus();
        } catch (err) {
          STUDIO_STATE.statusMessage = '';
          STUDIO_STATE.errorMessage = err.message;
          STUDIO_STATE.loading = false;
          renderCharacterVoiceStudio();
        }
      };
    }

    document.querySelectorAll('.cvs-btn-select-candidate').forEach(btn => {
      btn.onclick = () => {
        const candId = btn.dataset.candidateId;
        const candNum = Number(btn.dataset.candidateNum);
        const candidateBatch = STUDIO_STATE.registry?.candidates?.[STUDIO_STATE.selectedCharacterId];
        const list = STUDIO_STATE.currentCandidates.length ? STUDIO_STATE.currentCandidates : (candidateBatch?.items || []);
        const found = list.find(c => c.generatedVoiceId === candId || c.candidateNumber === candNum);
        if (found) {
          STUDIO_STATE.pendingLockCandidate = found;
          renderCharacterVoiceStudio();
        }
      };
    });

    const cancelLockBtn = document.getElementById('cvs-btn-cancel-lock');
    if (cancelLockBtn) {
      cancelLockBtn.onclick = () => {
        STUDIO_STATE.pendingLockCandidate = null;
        renderCharacterVoiceStudio();
      };
    }

    const execLockBtn = document.getElementById('cvs-btn-execute-lock');
    if (execLockBtn) {
      execLockBtn.onclick = async () => {
        const chk = document.getElementById('cvs-confirm-lock-check');
        if (!chk || !chk.checked) {
          alert('確認チェックボックスにチェックを入れてください。');
          return;
        }
        const cand = STUDIO_STATE.pendingLockCandidate;
        if (!cand) return;
        execLockBtn.disabled = true;
        try {
          const res = await callVoiceApi('register', 'POST', {
            characterId: STUDIO_STATE.selectedCharacterId,
            municipalityId: cand.municipalityId,
            generatedVoiceId: cand.generatedVoiceId,
            candidateNumber: cand.candidateNumber,
            voiceDescription: cand.voiceDescription,
            characteristics: cand.characteristics,
            sampleText: cand.sampleText,
            commercialUseConfirmed: true
          });
          STUDIO_STATE.pendingLockCandidate = null;
          STUDIO_STATE.statusMessage = `正式決定完了！${res.characterVoice.characterName}の専用 ElevenLabs Voice ID (${res.characterVoice.elevenlabsVoiceId}) を保存・ロックしました。`;
          await refreshStudioStatus();
        } catch (err) {
          STUDIO_STATE.pendingLockCandidate = null;
          STUDIO_STATE.errorMessage = err.message;
          renderCharacterVoiceStudio();
        }
      };
    }

    const overrideBtn = document.getElementById('cvs-btn-open-override');
    if (overrideBtn) {
      overrideBtn.onclick = async () => {
        const code = prompt('【管理者専用 例外変更手続き】\n正式決定済みのVoice IDロックを一時解除して変更するには、確認コード「UNLOCK_VOICE_ID」を入力してください：');
        if (code !== 'UNLOCK_VOICE_ID') {
          if (code !== null) alert('確認コードが一致しません。ロックを維持します。');
          return;
        }
        const reason = prompt('変更履歴に記録する「例外変更の理由」を入力してください（必須）：');
        if (!reason || !reason.trim()) {
          alert('変更理由が入力されていないためキャンセルしました。');
          return;
        }
        const newGenId = prompt('新しく登録する候補の一時ID (generated_voice_id) を入力してください：');
        if (!newGenId || !newGenId.trim()) return;
        try {
          const res = await callVoiceApi('register', 'POST', {
            characterId: STUDIO_STATE.selectedCharacterId,
            generatedVoiceId: newGenId.trim(),
            adminOverrideConfirmed: true,
            adminConfirmationCode: 'UNLOCK_VOICE_ID',
            overrideReason: reason.trim(),
            commercialUseConfirmed: true
          });
          STUDIO_STATE.statusMessage = `管理者例外手続きにより Voice ID を ${res.characterVoice.elevenlabsVoiceId} へ更新し、変更履歴を保存しました。`;
          await refreshStudioStatus();
        } catch (err) {
          STUDIO_STATE.errorMessage = err.message;
          renderCharacterVoiceStudio();
        }
      };
    }

    const ttsBtn = document.getElementById('cvs-btn-tts-test');
    if (ttsBtn) {
      ttsBtn.onclick = async () => {
        const text = document.getElementById('cvs-tts-test-text')?.value || '';
        if (!text.trim()) {
          alert('読み上げる日本語セリフを入力してください。');
          return;
        }
        ttsBtn.disabled = true;
        STUDIO_STATE.errorMessage = '';
        STUDIO_STATE.statusMessage = '保存済みVoice IDで日本語セリフを音声化しています...';
        renderCharacterVoiceStudio();
        try {
          const res = await callVoiceApi('tts', 'POST', {
            characterId: STUDIO_STATE.selectedCharacterId,
            text: text.trim()
          });
          STUDIO_STATE.lastTtsResult = res;
          STUDIO_STATE.statusMessage = `日本語セリフの音声化（MP3生成）が完了しました！（尺: ${Number(res.durationSeconds || 0).toFixed(2)}秒）`;
          await refreshStudioStatus();
        } catch (err) {
          STUDIO_STATE.statusMessage = '';
          STUDIO_STATE.errorMessage = err.message;
          renderCharacterVoiceStudio();
        }
      };
    }
  }

  function initCharacterVoiceStudioTab() {
    renderCharacterVoiceStudio();
    document.querySelectorAll('.nav-item[data-tab="character-voice-studio"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const titleEl = document.getElementById('page-title');
        if (titleEl) titleEl.textContent = 'キャラクター音声制作（ElevenLabs AI音声制作・管理）';
        refreshStudioStatus();
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCharacterVoiceStudioTab);
  } else {
    initCharacterVoiceStudioTab();
  }

  window.refreshCharacterVoiceStudio = refreshStudioStatus;
})();

