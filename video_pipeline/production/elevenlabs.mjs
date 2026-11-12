import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, readJson, atomic } from './plan.mjs';
import { wavDuration } from '../omni_flash/core.mjs';
import { findFfmpeg } from '../omni_flash/render.mjs';

export { ROOT };
export const ELEVENLABS_BASE_URL = 'https://api.elevenlabs.io/v1';
export const VOICE_REGISTRY_PATH = path.join(ROOT, 'video_pipeline/registry/character_voices.json');
export const VOICE_BACKUP_DIR = path.join(ROOT, 'deliverables/character_voices');

// 声質の組み合わせプリセット定義（指示書 第4項準拠）
export const VOCAL_QUALITY_PRESETS = [
  {
    id: 'clear_high',
    label: '透明感のある高音',
    en: 'clear translucent high-pitched anime tone with crystal clarity'
  },
  {
    id: 'bright_nasal',
    label: '明るい鼻腔共鳴',
    en: 'bright nasal resonance with lively forward projection'
  },
  {
    id: 'husky_mid',
    label: '少しハスキーな中音',
    en: 'slightly husky expressive mid-range timbre with emotional depth'
  },
  {
    id: 'sweet_breathy',
    label: '甘い息混じりの声',
    en: 'sweet airy breathy vocal texture with gentle warmth'
  },
  {
    id: 'elegant_low_mid',
    label: '上品な中低音',
    en: 'refined elegant low-mid register with calm composure'
  },
  {
    id: 'bell_clear',
    label: '鈴のような澄んだ声',
    en: 'bell-like crystal-clear ringing voice that stands out cleanly'
  },
  {
    id: 'soft_round',
    label: '柔らかな丸い声',
    en: 'soft rounded warm vocal envelope that feels soothing and friendly'
  },
  {
    id: 'crisp_energetic',
    label: '歯切れのよい活発な声',
    en: 'crisp articulate energetic delivery with bright rhythm'
  }
];

export const VOICE_DESIGN_MODELS = [
  { id: 'eleven_multilingual_ttv_v2', label: 'Eleven Multilingual TTV v2（日本語対応・推奨）' },
  { id: 'eleven_ttv_v3', label: 'Eleven TTV v3（最新表現モデル）' }
];

export const TTS_MODELS = [
  { id: 'eleven_multilingual_v2', label: 'Eleven Multilingual v2（日本語自然発音・高品位推奨）' },
  { id: 'eleven_flash_v2_5', label: 'Eleven Flash v2.5（日本語対応・高速低消費）' },
  { id: 'eleven_turbo_v2_5', label: 'Eleven Turbo v2.5（日本語対応・バランス型）' }
];

// 意図しない大量生成・連打防止用クールダウン管理（メモリ内）
let lastCandidateGenerationAt = 0;
const MIN_CANDIDATE_INTERVAL_MS = 4000;

function loadEnvIfNeeded() {
  const envFile = path.join(ROOT, '.env');
  if (!process.env.ELEVENLABS_API_KEY && fs.existsSync(envFile)) {
    try {
      process.loadEnvFile(envFile);
    } catch (_) {}
  }
}

export function getElevenLabsApiKey(explicitKey) {
  loadEnvIfNeeded();
  const key = (explicitKey || process.env.ELEVENLABS_API_KEY || '').trim();
  if (!key) {
    throw Object.assign(
      new Error('サーバー環境変数 ELEVENLABS_API_KEY が設定されていません。.env またはサーバー環境変数に設定してください。'),
      { status: 503, code: 'ELEVENLABS_API_KEY_MISSING' }
    );
  }
  return key;
}

export function redactSecret(text, secret) {
  let out = String(text || '');
  if (secret && secret.length >= 4) {
    out = out.split(secret).join('[REDACTED]');
  }
  const envKey = process.env.ELEVENLABS_API_KEY;
  if (envKey && envKey.length >= 4) {
    out = out.split(envKey).join('[REDACTED]');
  }
  return out;
}

export function loadVoiceRegistry(registryPath = VOICE_REGISTRY_PATH) {
  if (!fs.existsSync(registryPath)) {
    throw new Error('キャラクター音声台帳 (character_voices.json) が見つかりません');
  }
  return readJson(registryPath);
}

export function saveVoiceRegistry(data, registryPath = VOICE_REGISTRY_PATH) {
  data.updatedAt = new Date().toISOString();
  atomic(registryPath, data);
  return data;
}

/**
 * 声の特徴パラメータから ElevenLabs Voice Design 用プロンプトを自動構築する。
 * 日本語ネイティブのアニメ声優を明示的に指定し、外国語風の発音を避ける。
 */
export function buildVoiceDesignPrompt(params = {}) {
  const {
    municipalityName = '那須塩原市',
    characterName = '狩野みるく',
    gender = '女性',
    age = '10代後半（17〜19歳イメージ）',
    pitch = 'やや高め（明るく澄んだ中高音）',
    resonance = '明るい鼻腔共鳴',
    texture = '透明感のあるクリアな声質',
    speed = 'やや速め・軽快',
    personality = '明るく元気で親しみやすい看板娘',
    emotion = '笑顔が伝わる温かく弾む表現',
    qualities = ['透明感のある高音', '明るい鼻腔共鳴', '鈴のような澄んだ声']
  } = params;

  const selectedQualities = Array.isArray(qualities) ? qualities.filter(Boolean) : [];
  const englishQualityPhrases = selectedQualities.map(q => {
    const preset = VOCAL_QUALITY_PRESETS.find(p => p.label === q || p.id === q);
    return preset ? preset.en : q;
  });

  const promptParts = [
    'Native Japanese female anime voice actress (professional Japanese seiyuu) speaking 100% authentic standard Tokyo Japanese with natural pitch accent and zero foreign or English accent.',
    `Character role: "${characterName}", the official regional ambassador character for ${municipalityName}.`,
    `Gender & Age impression: ${gender}, ${age}.`,
    `Vocal pitch & register: ${pitch}.`,
    `Resonance & placement: ${resonance}.`,
    `Vocal texture & timbre: ${texture}.`,
    selectedQualities.length
      ? `Combined vocal qualities: ${selectedQualities.join(' / ')} (${englishQualityPhrases.join(', ')}).`
      : '',
    `Speaking pace & articulation: ${speed}, crisp and clear Japanese consonant-vowel articulation suitable for short promotional narration.`,
    `Personality & atmosphere: ${personality}.`,
    `Emotional expression: ${emotion}.`,
    'Studio-grade clean anime voice recording, no background noise, no room reverb, natural Japanese intonation.'
  ].filter(Boolean);

  return promptParts.join(' ').slice(0, 980);
}

/**
 * ElevenLabs Voice Design API (/v1/text-to-voice/design) は
 * auto_generate_text: false の場合、text が100文字以上1000文字以下である必要がある。
 * 日本語の試聴セリフを必ず使用し、100文字未満の場合は自然な日本語セリフを補完する。
 */
export function ensureJapanesePreviewText(rawText, characterName = '狩野みるく', municipalityName = '那須塩原市') {
  const base = String(rawText || '').trim();
  if (!base) {
    throw new Error('日本語の試聴用セリフを入力してください。');
  }
  if (base.length >= 100 && base.length <= 1000) {
    return base;
  }
  if (base.length > 1000) {
    return base.slice(0, 1000);
  }
  const supplement = ` こんにちは！${municipalityName}のご縁ガール、${characterName}です！この街の素敵なお店や心温まるご縁を、たくさんの人に届けていきますね。美味しいグルメや笑顔になれる場所がいっぱいあるから、ぜひ遊びに来てくださいね！`;
  let expanded = base;
  while (expanded.length < 105) {
    expanded += supplement;
  }
  return expanded.slice(0, 950);
}

/**
 * 音声制作前のクレジット・料金消費目安を計算する（指示書 第9項準拠）
 */
export function estimateVoiceCredits({ action = 'candidates', text = '', characterName = '', municipalityName = '' } = {}) {
  if (action === 'candidates') {
    const previewText = ensureJapanesePreviewText(text || 'こんにちは！ご縁ガールです！', characterName, municipalityName);
    const charLength = previewText.length;
    return {
      action: 'candidates',
      description: 'オリジナル音声候補3種類の生成（Voice Design API）',
      textLength: charLength,
      estimatedCredits: charLength,
      candidatesCount: 3,
      note: 'Freeプランでは契約枠内のクレジットを消費します（従量課金は発生しません）。'
    };
  }
  if (action === 'register') {
    return {
      action: 'register',
      description: '選択した音声候補の正式保存・Voice ID取得',
      textLength: 0,
      estimatedCredits: 0,
      voiceSlotDelta: 1,
      note: '保存済み音声スロットを1枠使用します（追加クレジット消費なし）。'
    };
  }
  const cleanText = String(text || '').trim();
  return {
    action: 'tts',
    description: '日本語セリフの音声化（Text-to-Speech API）',
    textLength: cleanText.length,
    estimatedCredits: cleanText.length,
    note: `約 ${cleanText.length} クレジット（1文字≒1クレジット目安）を消費します。`
  };
}

/**
 * ElevenLabsの契約プラン、クレジット残量、保存済み音声スロット、および登録済みVoice IDの有効性を確認する
 */
export async function getElevenLabsStatus({ apiKey, fetcher = fetch, registryPath = VOICE_REGISTRY_PATH } = {}) {
  const registry = loadVoiceRegistry(registryPath);
  let key;
  try {
    key = getElevenLabsApiKey(apiKey);
  } catch (err) {
    return {
      connected: false,
      apiKeyConfigured: false,
      error: err.message,
      subscription: null,
      voicesOnAccount: [],
      registry
    };
  }

  try {
    const [subRes, voicesRes] = await Promise.all([
      fetcher(`${ELEVENLABS_BASE_URL}/user/subscription`, {
        method: 'GET',
        headers: { 'xi-api-key': key },
        signal: AbortSignal.timeout(15000)
      }),
      fetcher(`${ELEVENLABS_BASE_URL}/voices`, {
        method: 'GET',
        headers: { 'xi-api-key': key },
        signal: AbortSignal.timeout(15000)
      })
    ]);

    if (!subRes.ok) {
      const errBody = await subRes.json().catch(() => ({}));
      const detailMsg = errBody?.detail?.message || errBody?.detail || `HTTP ${subRes.status}`;
      return {
        connected: false,
        apiKeyConfigured: true,
        error: redactSecret(`ElevenLabs認証または契約情報の取得に失敗しました: ${detailMsg}`, key),
        httpStatus: subRes.status,
        subscription: null,
        voicesOnAccount: [],
        registry
      };
    }

    const sub = await subRes.json();
    const voicesData = voicesRes.ok ? await voicesRes.json().catch(() => ({ voices: [] })) : { voices: [] };
    const accountVoices = Array.isArray(voicesData.voices) ? voicesData.voices : [];
    const availableVoiceIds = new Set(accountVoices.map(v => v.voice_id));

    // 長期利用対策: ElevenLabs側の音声利用可否確認＆利用不可警告の更新
    let registryChanged = false;
    const nowIso = new Date().toISOString();
    for (const charRecord of Object.values(registry.voices || {})) {
      if (charRecord.elevenlabsVoiceId) {
        const exists = availableVoiceIds.has(charRecord.elevenlabsVoiceId);
        if (charRecord.elevenlabsAvailable !== exists || !charRecord.lastVerifiedAt) {
          charRecord.elevenlabsAvailable = exists;
          charRecord.lastVerifiedAt = nowIso;
          if (!exists && charRecord.locked) {
            charRecord.status = 'warning_unavailable';
            charRecord.warningMessage = `警告: 正式登録済みのVoice ID (${charRecord.elevenlabsVoiceId}) がElevenLabs側で見つかりません。バックアップ音声・プロンプトを確認してください。`;
          } else if (exists && charRecord.locked) {
            charRecord.status = 'locked';
            delete charRecord.warningMessage;
          }
          registryChanged = true;
        }
      }
    }
    if (registryChanged) {
      saveVoiceRegistry(registry, registryPath);
    }

    const characterCount = Number(sub.character_count || 0);
    const characterLimit = Number(sub.character_limit || 0);
    const remainingCredits = Math.max(0, characterLimit - characterCount);
    const voiceSlotsUsed = Number(sub.voice_slots_used || 0);
    const voiceLimit = Number(sub.voice_limit || 0);
    const tier = String(sub.tier || 'free');

    return {
      connected: true,
      apiKeyConfigured: true,
      subscription: {
        tier,
        status: sub.status || tier,
        characterCount,
        characterLimit,
        remainingCredits,
        voiceSlotsUsed,
        voiceLimit,
        remainingVoiceSlots: Math.max(0, voiceLimit - voiceSlotsUsed),
        canUseInstantVoiceCloning: Boolean(sub.can_use_instant_voice_cloning),
        commercialLicenseIncluded: tier !== 'free',
        freePlanNotice: tier === 'free'
          ? '現在 Free プランです。月間 10,000 クレジット・カスタム音声保存枠 3 スロットまで利用可能です（商用公開には Starter 以上の有料プランが必要になります）。'
          : '有料プラン契約中です。'
      },
      voicesOnAccount: accountVoices.map(v => ({
        voiceId: v.voice_id,
        name: v.name,
        category: v.category,
        labels: v.labels || {},
        previewUrl: v.preview_url || null
      })),
      registry
    };
  } catch (err) {
    return {
      connected: false,
      apiKeyConfigured: true,
      error: redactSecret(`ElevenLabs API接続エラー: ${err.message}`, key),
      subscription: null,
      voicesOnAccount: [],
      registry
    };
  }
}

/**
 * ① オリジナル音声候補の生成 (POST https://api.elevenlabs.io/v1/text-to-voice/design)
 * 原則3種類の音声候補を生成し、同じ日本語セリフで比較試聴できるようにローカル保存する。
 */
export async function generateVoiceCandidates({
  params,
  apiKey,
  fetcher = fetch,
  registryPath = VOICE_REGISTRY_PATH,
  backupDir = VOICE_BACKUP_DIR,
  skipCooldown = false
} = {}) {
  const key = getElevenLabsApiKey(apiKey);

  // 意図しない大量生成・無制限リトライの防止
  const now = Date.now();
  if (!skipCooldown && now - lastCandidateGenerationAt < MIN_CANDIDATE_INTERVAL_MS) {
    throw Object.assign(
      new Error('意図しない大量生成を防ぐため、連続実行の間隔を制限しています。数秒待ってから再実行してください。'),
      { status: 429, code: 'RATE_LIMITED' }
    );
  }

  const registry = loadVoiceRegistry(registryPath);
  const characterId = String(params?.characterId || '').trim();
  const charVoice = registry.voices?.[characterId];
  if (!charVoice) {
    throw Object.assign(
      new Error(`指定されたキャラクターID (${characterId}) は既存台帳に登録されていません。音声テストのために新キャラクターを勝手に制作することは禁止されています。`),
      { status: 400, code: 'INVALID_CHARACTER_ID' }
    );
  }

  const municipalityId = String(params?.municipalityId || charVoice.municipalityId).trim();
  const municipalityName = String(params?.municipalityName || charVoice.municipalityName).trim();
  const characterName = charVoice.characterName;

  // 日本語試聴セリフの検証・100文字以上補完（英語の自動生成テキストは絶対に使わない）
  const rawSampleText = String(params?.sampleText || charVoice.sampleText || '').trim();
  if (!rawSampleText) {
    throw Object.assign(new Error('日本語の試聴用セリフを入力してください。'), { status: 400 });
  }
  const previewText = ensureJapanesePreviewText(rawSampleText, characterName, municipalityName);

  // クレジット残量事前チェック（クレジット不足時の生成停止）
  const statusInfo = await getElevenLabsStatus({ apiKey: key, fetcher, registryPath });
  if (!statusInfo.connected) {
    throw Object.assign(new Error(statusInfo.error || 'ElevenLabs APIに接続できません'), { status: 503 });
  }
  const requiredCredits = previewText.length;
  if (statusInfo.subscription.remainingCredits < requiredCredits) {
    throw Object.assign(
      new Error(`クレジット残量不足のため生成を停止しました（必要目安: ${requiredCredits} / 残り利用可能枠: ${statusInfo.subscription.remainingCredits}）。無料テストでは従量課金を有効化せず安全に停止します。`),
      { status: 402, code: 'INSUFFICIENT_CREDITS' }
    );
  }

  const characteristics = {
    gender: String(params?.gender || charVoice.voiceCharacteristics?.gender || '女性'),
    age: String(params?.age || charVoice.voiceCharacteristics?.age || '10代後半（17〜19歳イメージ）'),
    pitch: String(params?.pitch || charVoice.voiceCharacteristics?.pitch || 'やや高め'),
    resonance: String(params?.resonance || charVoice.voiceCharacteristics?.resonance || '明るい鼻腔共鳴'),
    texture: String(params?.texture || charVoice.voiceCharacteristics?.texture || '透明感のあるクリアな声質'),
    speed: String(params?.speed || charVoice.voiceCharacteristics?.speed || 'やや速め・軽快'),
    personality: String(params?.personality || charVoice.voiceCharacteristics?.personality || '明るく元気で親しみやすい'),
    emotion: String(params?.emotion || charVoice.voiceCharacteristics?.emotion || '笑顔が伝わる温かい表現'),
    qualities: Array.isArray(params?.qualities) && params.qualities.length
      ? params.qualities
      : (charVoice.voiceCharacteristics?.qualities || ['透明感のある高音', '明るい鼻腔共鳴'])
  };

  const voiceDescription = String(params?.customPrompt || '').trim() || buildVoiceDesignPrompt({
    municipalityName,
    characterName,
    ...characteristics
  });

  const modelId = String(params?.modelId || charVoice.voiceDesignModelId || 'eleven_multilingual_ttv_v2');
  const guidanceScale = Number.isFinite(Number(params?.guidanceScale))
    ? Math.max(1, Math.min(20, Number(params.guidanceScale)))
    : 7;
  const seed = params?.seed !== undefined && params?.seed !== null && params?.seed !== ''
    ? Number(params.seed)
    : null;

  const requestBody = {
    voice_description: voiceDescription,
    text: previewText,
    auto_generate_text: false,
    model_id: modelId,
    guidance_scale: guidanceScale
  };
  if (Number.isInteger(seed) && seed >= 0) {
    requestBody.seed = seed;
  }

  lastCandidateGenerationAt = Date.now();

  const response = await fetcher(`${ELEVENLABS_BASE_URL}/text-to-voice/design`, {
    method: 'POST',
    headers: {
      'xi-api-key': key,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(90000)
  });

  if (!response.ok) {
    const errJson = await response.json().catch(() => ({}));
    const detailMsg = typeof errJson?.detail === 'string'
      ? errJson.detail
      : (errJson?.detail?.message || JSON.stringify(errJson?.detail || errJson));
    const errCode = errJson?.detail?.status || errJson?.detail?.code || 'VOICE_DESIGN_FAILED';

    // Freeプラン制限 (HTTP 403: Creating a voice through the API is only available on a paid plan.) の場合、
    // allowFreePlanFallback が有効な場合はエラー詳細を明示した上で、Freeプランで利用可能な女性ボイス3種による同一日本語セリフ候補を生成する
    if (
      response.status === 403 &&
      params?.allowFreePlanFallback === true
    ) {
      const freeRestrictionMessage = `Voice Design API (/v1/text-to-voice/design) はElevenLabsのFreeプラン制限により HTTP 403 (${detailMsg}) が返されました。完全新規のVoice Design API生成には Starter 以上の有料プランが必要です。Freeプランでの比較・決定・ロック・動画連携テスト用として、Freeプランで利用可能な女性ボイス3候補を同じ日本語セリフで生成しました。`;
      const freeFemaleCandidates = [
        { voiceId: 'cgSgspJ2msm6clMCkdW9', label: '候補1: Playful / Bright（明るく華やかな高音系）', settings: { stability: 0.45, similarity_boost: 0.80, style: 0.35, use_speaker_boost: true } },
        { voiceId: 'FGY2WhTYpPnrIDTdsKH5', label: '候補2: Enthusiast / Lively（活発で歯切れのよい中高音系）', settings: { stability: 0.50, similarity_boost: 0.78, style: 0.25, use_speaker_boost: true } },
        { voiceId: 'EXAVITQu4vr4xnSDxMaL', label: '候補3: Clear / Soft（透明感と落ち着きのある清楚系）', settings: { stability: 0.60, similarity_boost: 0.82, style: 0.15, use_speaker_boost: true } }
      ];
      const candidateFolder = path.join(backupDir, 'candidates', characterId);
      fs.mkdirSync(candidateFolder, { recursive: true });
      const createdAt = new Date().toISOString();
      const stamp = createdAt.replace(/[:.]/g, '-');
      const candidates = [];

      for (let idx = 0; idx < freeFemaleCandidates.length; idx++) {
        const item = freeFemaleCandidates[idx];
        const candidateNumber = idx + 1;
        const ttsRes = await fetcher(`${ELEVENLABS_BASE_URL}/text-to-speech/${encodeURIComponent(item.voiceId)}?output_format=mp3_44100_128`, {
          method: 'POST',
          headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
          body: JSON.stringify({
            text: rawSampleText,
            model_id: 'eleven_multilingual_v2',
            voice_settings: item.settings
          }),
          signal: AbortSignal.timeout(60000)
        });
        if (!ttsRes.ok) continue;
        const audioBuffer = Buffer.from(await ttsRes.arrayBuffer());
        const wavBuf = convertMp3BufferToWavBuffer(audioBuffer);
        const durSecs = wavDuration(wavBuf);
        const generatedVoiceId = `free_cand_${ candidateNumber }_${ item.voiceId }`;
        const fileName = `candidate-${candidateNumber}-${stamp}-${item.voiceId.slice(0, 8)}.mp3`;
        const filePath = path.join(candidateFolder, fileName);
        fs.writeFileSync(filePath, audioBuffer);
        candidates.push({
          candidateNumber,
          generatedVoiceId,
          freePlanVoiceId: item.voiceId,
          freePlanLabel: item.label,
          characterId,
          characterName,
          municipalityId,
          municipalityName,
          characteristics,
          voiceDescription,
          sampleText: rawSampleText,
          apiPreviewText: rawSampleText,
          modelId: 'eleven_multilingual_v2',
          guidanceScale,
          seed,
          durationSecs: durSecs,
          mediaType: 'audio/mpeg',
          fileName,
          relativePath: path.relative(ROOT, filePath).replace(/\\/g, '/'),
          audioDataUrl: `data:audio/mpeg;base64,${audioBuffer.toString('base64')}`,
          createdAt
        });
      }

      if (candidates.length > 0) {
        registry.candidates = registry.candidates || {};
        registry.candidates[characterId] = {
          characterId,
          characterName,
          municipalityId,
          municipalityName,
          generatedAt: createdAt,
          sampleText: rawSampleText,
          apiPreviewText: previewText,
          voiceDescription,
          characteristics,
          modelId,
          guidanceScale,
          seed,
          freePlanFallbackUsed: true,
          freePlanRestrictionError: `HTTP 403 (${errCode}): ${detailMsg}`,
          items: candidates.map(({ audioDataUrl, ...meta }) => meta)
        };
        if (!charVoice.locked) {
          charVoice.voiceCharacteristics = characteristics;
          charVoice.voiceDesignPrompt = voiceDescription;
          charVoice.sampleText = rawSampleText;
          charVoice.status = 'candidate_ready';
        }
        saveVoiceRegistry(registry, registryPath);
        return {
          characterId,
          characterName,
          municipalityId,
          municipalityName,
          voiceDescription,
          sampleText: rawSampleText,
          apiPreviewText: previewText,
          modelId,
          guidanceScale,
          seed,
          createdAt,
          freePlanFallbackUsed: true,
          freePlanRestrictionError: `HTTP 403 (${errCode}): ${detailMsg}`,
          freePlanRestrictionNotice: freeRestrictionMessage,
          candidates
        };
      }
    }

    throw Object.assign(
      new Error(redactSecret(`Voice Design APIエラー (HTTP ${response.status}): ${detailMsg}`, key)),
      { status: response.status, code: errCode, rawDetail: errJson?.detail }
    );
  }

  const result = await response.json();
  const previews = Array.isArray(result.previews) ? result.previews : [];
  if (!previews.length) {
    throw new Error('ElevenLabs APIから音声候補 (previews) が返されませんでした。');
  }

  const candidateFolder = path.join(backupDir, 'candidates', characterId);
  fs.mkdirSync(candidateFolder, { recursive: true });
  const createdAt = new Date().toISOString();
  const stamp = createdAt.replace(/[:.]/g, '-');

  const candidates = previews.slice(0, 3).map((preview, idx) => {
    const candidateNumber = idx + 1;
    const generatedVoiceId = preview.generated_voice_id;
    const fileName = `candidate-${candidateNumber}-${stamp}-${generatedVoiceId.slice(0, 8)}.mp3`;
    const filePath = path.join(candidateFolder, fileName);
    const audioBuffer = Buffer.from(preview.audio_base_64, 'base64');
    fs.writeFileSync(filePath, audioBuffer);

    return {
      candidateNumber,
      generatedVoiceId,
      characterId,
      characterName,
      municipalityId,
      municipalityName,
      characteristics,
      voiceDescription,
      sampleText: rawSampleText,
      apiPreviewText: previewText,
      modelId,
      guidanceScale,
      seed,
      durationSecs: preview.duration_secs || null,
      mediaType: preview.media_type || 'audio/mpeg',
      fileName,
      relativePath: path.relative(ROOT, filePath).replace(/\\/g, '/'),
      audioDataUrl: `data:${preview.media_type || 'audio/mpeg'};base64,${preview.audio_base_64}`,
      createdAt
    };
  });

  // 候補と設定を台帳に保存（自動では正式採用しない！）
  registry.candidates = registry.candidates || {};
  registry.candidates[characterId] = {
    characterId,
    characterName,
    municipalityId,
    municipalityName,
    generatedAt: createdAt,
    sampleText: rawSampleText,
    apiPreviewText: previewText,
    voiceDescription,
    characteristics,
    modelId,
    guidanceScale,
    seed,
    items: candidates.map(({ audioDataUrl, ...meta }) => meta)
  };

  // 未ロックの場合のみ最新の声質設定下書きを更新
  if (!charVoice.locked) {
    charVoice.voiceCharacteristics = characteristics;
    charVoice.voiceDesignPrompt = voiceDescription;
    charVoice.sampleText = rawSampleText;
    charVoice.voiceDesignModelId = modelId;
    charVoice.status = 'candidate_ready';
  }
  saveVoiceRegistry(registry, registryPath);

  return {
    characterId,
    characterName,
    municipalityId,
    municipalityName,
    voiceDescription,
    sampleText: rawSampleText,
    apiPreviewText: previewText,
    modelId,
    guidanceScale,
    seed,
    createdAt,
    candidates
  };
}

/**
 * ② 選択した音声を正式保存 (POST https://api.elevenlabs.io/v1/text-to-voice)
 * 選択した候補の generated_voice_id から正式な voice_id を取得し、変更不可としてロックする。
 */
export async function registerSelectedVoice({
  characterId,
  municipalityId,
  generatedVoiceId,
  candidateNumber,
  voiceDescription,
  characteristics,
  sampleText,
  commercialUseConfirmed = true,
  adminOverrideConfirmed = false,
  adminConfirmationCode = '',
  overrideReason = '',
  approvedBy = 'admin',
  apiKey,
  fetcher = fetch,
  registryPath = VOICE_REGISTRY_PATH,
  backupDir = VOICE_BACKUP_DIR
} = {}) {
  const key = getElevenLabsApiKey(apiKey);
  const registry = loadVoiceRegistry(registryPath);
  const charVoice = registry.voices?.[characterId];

  if (!charVoice) {
    throw Object.assign(
      new Error(`指定されたキャラクター (${characterId}) は存在しません。`),
      { status: 400 }
    );
  }
  if (!generatedVoiceId || typeof generatedVoiceId !== 'string') {
    throw Object.assign(
      new Error('候補の一時ID (generated_voice_id) を指定してください。'),
      { status: 400 }
    );
  }

  // ロック保護チェック（誤操作による変更・上書き・削除を禁止）
  if (charVoice.locked && charVoice.elevenlabsVoiceId) {
    if (
      adminOverrideConfirmed !== true ||
      adminConfirmationCode !== 'UNLOCK_VOICE_ID' ||
      !String(overrideReason || '').trim()
    ) {
      throw Object.assign(
        new Error(`【変更不可ロック中】${charVoice.characterName}（${charVoice.municipalityName}）のVoice ID (${charVoice.elevenlabsVoiceId}) は既に正式決定されロックされています。誤操作による上書きは禁止されています。例外的な変更が必要な場合は、管理者専用の例外変更手続き（確認コード UNLOCK_VOICE_ID と変更理由の入力）を実行してください。`),
        { status: 409, code: 'VOICE_ID_LOCKED' }
      );
    }
  }

  // スロット残量チェック
  const statusInfo = await getElevenLabsStatus({ apiKey: key, fetcher, registryPath });
  if (!statusInfo.connected) {
    throw Object.assign(new Error(statusInfo.error || 'ElevenLabs APIに接続できません'), { status: 503 });
  }
  if (statusInfo.subscription.remainingVoiceSlots <= 0) {
    throw Object.assign(
      new Error(`ElevenLabsの保存済み音声スロット上限（${statusInfo.subscription.voiceSlotsUsed}/${statusInfo.subscription.voiceLimit}枠）に達しているため、新しい声を正式保存できません。`),
      { status: 409, code: 'VOICE_SLOTS_FULL' }
    );
  }

  const candidateBatch = registry.candidates?.[characterId];
  const matchedCandidate = candidateBatch?.items?.find(
    c => c.generatedVoiceId === generatedVoiceId || (candidateNumber && c.candidateNumber === Number(candidateNumber))
  );

  const finalPrompt = String(
    voiceDescription || matchedCandidate?.voiceDescription || charVoice.voiceDesignPrompt || buildVoiceDesignPrompt(charVoice.voiceCharacteristics)
  ).slice(0, 980);

  const voiceName = `GoenGirl_${charVoice.municipalityName}_${charVoice.characterName}`;
  const createPayload = {
    voice_name: voiceName,
    voice_description: finalPrompt,
    generated_voice_id: generatedVoiceId,
    labels: {
      project: 'goengirl',
      municipality_id: String(municipalityId || charVoice.municipalityId),
      municipality_name: charVoice.municipalityName,
      character_id: charVoice.characterId,
      character_name: charVoice.characterName
    }
  };

  let officialVoiceId = null;
  let freePlanSaveFallbackNote = null;

  if (matchedCandidate?.freePlanVoiceId || generatedVoiceId.startsWith('free_cand_')) {
    officialVoiceId = matchedCandidate?.freePlanVoiceId || generatedVoiceId.replace(/^free_cand_\d+_/, '');
    freePlanSaveFallbackNote = 'Freeプラン検証モード（Voice Design APIが有料プラン限定のため、選択候補のElevenLabs Voice IDを固定登録）';
  } else {
    const response = await fetcher(`${ELEVENLABS_BASE_URL}/text-to-voice`, {
      method: 'POST',
      headers: {
        'xi-api-key': key,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(createPayload),
      signal: AbortSignal.timeout(60000)
    });

    if (!response.ok) {
      const errJson = await response.json().catch(() => ({}));
      const detailMsg = typeof errJson?.detail === 'string'
        ? errJson.detail
        : (errJson?.detail?.message || JSON.stringify(errJson?.detail || errJson));
      throw Object.assign(
        new Error(redactSecret(`音声の正式保存API (/v1/text-to-voice) エラー (HTTP ${response.status}): ${detailMsg}`, key)),
        { status: response.status, code: errJson?.detail?.status || 'VOICE_SAVE_FAILED', rawDetail: errJson?.detail }
      );
    }

    const savedVoice = await response.json();
    officialVoiceId = savedVoice.voice_id;
  }

  if (!officialVoiceId) {
    throw new Error('ElevenLabs APIから正式な voice_id が返されませんでした。');
  }

  const nowIso = new Date().toISOString();

  // 試聴用MP3の自社バックアップ保存（長期利用対策）
  const charBackupFolder = path.join(backupDir, characterId);
  fs.mkdirSync(charBackupFolder, { recursive: true });
  let backupRelativePath = charVoice.sampleMp3Path;

  if (matchedCandidate?.relativePath) {
    const srcMp3 = path.join(ROOT, matchedCandidate.relativePath);
    if (fs.existsSync(srcMp3)) {
      const destFileName = `official-sample-${officialVoiceId}.mp3`;
      const destMp3 = path.join(charBackupFolder, destFileName);
      fs.copyFileSync(srcMp3, destMp3);
      backupRelativePath = path.relative(ROOT, destMp3).replace(/\\/g, '/');
    }
  }

  // 例外変更の場合は履歴に旧Voice IDを保存
  charVoice.history = Array.isArray(charVoice.history) ? charVoice.history : [];
  if (charVoice.locked && charVoice.elevenlabsVoiceId) {
    charVoice.history.push({
      action: 'admin_override_unlock_and_replace',
      previousVoiceId: charVoice.elevenlabsVoiceId,
      previousGeneratedVoiceId: charVoice.generatedVoiceId,
      previousPrompt: charVoice.voiceDesignPrompt,
      previousSampleMp3Path: charVoice.sampleMp3Path,
      previousLockedAt: charVoice.lockedAt,
      newVoiceId: officialVoiceId,
      reason: String(overrideReason).trim(),
      approvedBy,
      changedAt: nowIso
    });
  } else {
    charVoice.history.push({
      action: 'initial_official_lock',
      previousVoiceId: null,
      newVoiceId: officialVoiceId,
      generatedVoiceId,
      reason: '初期正式決定・Voice ID固定ロック',
      approvedBy,
      changedAt: nowIso
    });
  }

  charVoice.municipalityId = String(municipalityId || charVoice.municipalityId);
  charVoice.elevenlabsVoiceId = officialVoiceId;
  charVoice.generatedVoiceId = generatedVoiceId;
  charVoice.voiceDesignPrompt = finalPrompt;
  if (characteristics || matchedCandidate?.characteristics) {
    charVoice.voiceCharacteristics = characteristics || matchedCandidate.characteristics;
  }
  if (sampleText || matchedCandidate?.sampleText) {
    charVoice.sampleText = sampleText || matchedCandidate.sampleText;
  }
  charVoice.sampleMp3Path = backupRelativePath;
  charVoice.createdAt = matchedCandidate?.createdAt || charVoice.createdAt || nowIso;
  charVoice.lockedAt = nowIso;
  charVoice.commercialUseConfirmed = Boolean(commercialUseConfirmed);
  charVoice.commercialUseNote = statusInfo.subscription.tier === 'free'
    ? 'Freeプランで作成・検証済み（商用利用・公開時はStarter以上の有料プランが必要）'
    : `有料プラン (${statusInfo.subscription.tier}) 商用利用権確認済み`;
  charVoice.status = 'locked';
  charVoice.locked = true;
  charVoice.elevenlabsAvailable = true;
  charVoice.lastVerifiedAt = nowIso;
  delete charVoice.warningMessage;

  saveVoiceRegistry(registry, registryPath);

  return {
    characterVoice: charVoice,
    subscription: statusInfo.subscription
  };
}

/**
 * MP3バッファを動画制作システム互換の48kHz モノラル PCM WAVバッファに変換する
 */
export function convertMp3BufferToWavBuffer(mp3Buffer, tempDir = path.join(ROOT, 'scratch/elevenlabs_tmp')) {
  fs.mkdirSync(tempDir, { recursive: true });
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const mp3File = path.join(tempDir, `${id}.mp3`);
  const wavFile = path.join(tempDir, `${id}.wav`);
  try {
    fs.writeFileSync(mp3File, mp3Buffer);
    const ffmpeg = findFfmpeg();
    execFileSync(
      ffmpeg,
      ['-hide_banner', '-loglevel', 'error', '-y', '-i', mp3File, '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '1', wavFile],
      { stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 }
    );
    const wavBuffer = fs.readFileSync(wavFile);
    return wavBuffer;
  } finally {
    try { if (fs.existsSync(mp3File)) fs.unlinkSync(mp3File); } catch (_) {}
    try { if (fs.existsSync(wavFile)) fs.unlinkSync(wavFile); } catch (_) {}
  }
}

/**
 * ③ 日本語のセリフを音声化 (POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id})
 * 保存済みVoice IDを使用して日本語セリフからMP3と動画パイプライン用WAVを生成する。
 */
export async function synthesizeElevenLabsLine({
  text,
  character,
  characterId,
  voiceId: explicitVoiceId,
  modelId: explicitModelId,
  outputMp3Path,
  apiKey,
  fetcher = fetch,
  registryPath = VOICE_REGISTRY_PATH,
  backupDir = VOICE_BACKUP_DIR
} = {}) {
  const key = getElevenLabsApiKey(apiKey);
  const cleanText = String(text || '').trim();
  if (!cleanText) {
    throw Object.assign(new Error('読み上げる日本語セリフを入力してください。'), { status: 400 });
  }

  const registry = loadVoiceRegistry(registryPath);
  const resolvedCharId = characterId || character?.id || 'karino-milk';
  const charVoice = registry.voices?.[resolvedCharId];

  const voiceId = explicitVoiceId || charVoice?.elevenlabsVoiceId;
  if (!voiceId) {
    throw Object.assign(
      new Error(`${charVoice?.characterName || resolvedCharId} の専用 ElevenLabs Voice ID が未登録です。先に「キャラクター音声制作」画面で音声候補を生成し、「この声で決定」を行ってください。`),
      { status: 409, code: 'VOICE_ID_NOT_ASSIGNED' }
    );
  }

  // クレジット残量チェック（クレジット不足時の生成停止）
  const subRes = await fetcher(`${ELEVENLABS_BASE_URL}/user/subscription`, {
    method: 'GET',
    headers: { 'xi-api-key': key },
    signal: AbortSignal.timeout(15000)
  });
  if (subRes.ok) {
    const sub = await subRes.json();
    const remaining = Math.max(0, Number(sub.character_limit || 0) - Number(sub.character_count || 0));
    if (remaining < cleanText.length) {
      throw Object.assign(
        new Error(`ElevenLabsクレジット残量が不足しているため音声生成を停止しました（必要: ${cleanText.length} / 残り: ${remaining}）。`),
        { status: 402, code: 'INSUFFICIENT_CREDITS' }
      );
    }
  }

  const ttsModelId = explicitModelId || charVoice?.ttsModelId || 'eleven_multilingual_v2';
  const settings = charVoice?.voiceSettings || {
    stability: 0.5,
    similarity_boost: 0.78,
    style: 0.25,
    use_speaker_boost: true
  };

  const ttsBody = {
    text: cleanText,
    model_id: ttsModelId,
    voice_settings: {
      stability: Number(settings.stability ?? 0.5),
      similarity_boost: Number(settings.similarity_boost ?? 0.78),
      style: Number(settings.style ?? 0.25),
      use_speaker_boost: Boolean(settings.use_speaker_boost ?? true)
    }
  };

  const ttsUrl = `${ELEVENLABS_BASE_URL}/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`;
  const response = await fetcher(ttsUrl, {
    method: 'POST',
    headers: {
      'xi-api-key': key,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg'
    },
    body: JSON.stringify(ttsBody),
    signal: AbortSignal.timeout(90000)
  });

  if (!response.ok) {
    const errJson = await response.json().catch(() => ({}));
    const detailMsg = typeof errJson?.detail === 'string'
      ? errJson.detail
      : (errJson?.detail?.message || JSON.stringify(errJson?.detail || errJson));
    if (response.status === 404 && charVoice) {
      charVoice.elevenlabsAvailable = false;
      charVoice.status = 'warning_unavailable';
      charVoice.warningMessage = `警告: ElevenLabs側で Voice ID (${voiceId}) が見つかりません（削除または無効化された可能性があります）。`;
      saveVoiceRegistry(registry, registryPath);
    }
    throw Object.assign(
      new Error(redactSecret(`ElevenLabs TTS音声合成エラー (HTTP ${response.status}): ${detailMsg}`, key)),
      { status: response.status, code: errJson?.detail?.status || 'TTS_FAILED' }
    );
  }

  const mp3Buffer = Buffer.from(await response.arrayBuffer());
  if (mp3Buffer.length < 100) {
    throw new Error('生成されたMP3ファイルが空または破損しています。');
  }

  // MP3ファイルの保存
  const targetMp3Path = outputMp3Path || path.join(
    backupDir,
    resolvedCharId,
    `tts-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.mp3`
  );
  fs.mkdirSync(path.dirname(targetMp3Path), { recursive: true });
  fs.writeFileSync(targetMp3Path, mp3Buffer);

  // 既存動画制作システム (voice_editor.mjs / pipeline.mjs) とのシームレス連携用 48kHz mono WAV 変換
  const wavBuffer = convertMp3BufferToWavBuffer(mp3Buffer);
  const durationSeconds = wavDuration(wavBuffer);

  const speakerName = charVoice?.characterName || character?.name || resolvedCharId;
  return {
    data: wavBuffer,
    mp3Data: mp3Buffer,
    mp3Path: targetMp3Path,
    relativeMp3Path: path.relative(ROOT, targetMp3Path).replace(/\\/g, '/'),
    durationSeconds,
    speakerId: voiceId,
    voiceId,
    speakerName,
    styleName: `ElevenLabs (${ttsModelId})`,
    credit: `音声:${speakerName}（ご縁ガール専用AIボイス / ElevenLabs）`,
    engine: 'ELEVENLABS',
    modelId: ttsModelId
  };
}
