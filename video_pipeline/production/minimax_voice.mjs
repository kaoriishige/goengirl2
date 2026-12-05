/**
 * fal.ai MiniMax Speech 2.8 HD（AI音声クローン）合成モジュール
 * (video_pipeline/production/minimax_voice.mjs)
 *
 * - video_pipeline/registry/character_voices.json の falVoiceCloning.activeVideoVoice を参照
 * - 現時点で決定済み：狩野みるく (karino-milk) のみ（他キャラクターは未定）
 * - 将来他キャラクターのクローン音声IDが確定したら character_voices.json に追記するだけで自動対応
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT } from './plan.mjs';
import { loadVoiceRegistry } from './elevenlabs.mjs';
import { wavDuration } from '../omni_flash/core.mjs';
import { findFfmpeg } from '../omni_flash/render.mjs';

export const MINIMAX_SPEECH_DEFAULT_ENDPOINT = 'fal-ai/minimax/speech-2.8-hd';

function loadEnvIfNeeded() {
  const envFile = path.join(ROOT, '.env');
  if (!process.env.FAL_API_KEY && !process.env.FAL_KEY && fs.existsSync(envFile)) {
    try {
      process.loadEnvFile(envFile);
    } catch (_) {}
  }
}

export function getFalApiKey(explicitKey) {
  loadEnvIfNeeded();
  const key = String(explicitKey || process.env.FAL_API_KEY || process.env.FAL_KEY || '').trim();
  if (!key) {
    throw Object.assign(
      new Error('サーバー環境変数 FAL_API_KEY（または FAL_KEY）が設定されていません。'),
      { status: 503, code: 'FAL_API_KEY_MISSING' }
    );
  }
  return key;
}

export function resolveMinimaxVoiceConfig(characterId, registry = null) {
  const reg = registry || loadVoiceRegistry();
  const rec = reg?.voices?.[characterId];
  const active = rec?.falVoiceCloning?.activeVideoVoice;
  if (!active || active.status !== 'active' || !active.customVoiceId) {
    return null;
  }
  return {
    characterId,
    characterName: rec.characterName || characterId,
    endpoint: active.endpoint || MINIMAX_SPEECH_DEFAULT_ENDPOINT,
    customVoiceId: String(active.customVoiceId).trim(),
    voiceSetting: {
      speed: Number(active.voiceSetting?.speed ?? 1.05),
      vol: Number(active.voiceSetting?.vol ?? 1.0),
      pitch: Number(active.voiceSetting?.pitch ?? 0),
      emotion: String(active.voiceSetting?.emotion || 'happy')
    },
    languageBoost: String(active.languageBoost || 'Japanese')
  };
}

function convertAudioToWavBuffer(inputPath) {
  const ffmpeg = findFfmpeg();
  const wavPath = `${inputPath}.48k.wav`;
  try {
    execFileSync(
      ffmpeg,
      ['-y', '-i', inputPath, '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', wavPath],
      { stdio: 'pipe', timeout: 60000 }
    );
    const buf = fs.readFileSync(wavPath);
    if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
      throw new Error('MiniMax音声のWAV変換に失敗しました');
    }
    return buf;
  } finally {
    try { if (fs.existsSync(wavPath)) fs.unlinkSync(wavPath); } catch (_) {}
  }
}

export async function synthesizeMinimaxVoiceLine({
  text,
  character,
  characterId,
  outputMp3Path,
  apiKey,
  fetcher = fetch,
  registry = null
} = {}) {
  const cleanText = String(text || '').trim();
  if (!cleanText) throw new Error('音声合成するセリフが空です');
  const id = characterId || character?.id;
  const cfg = resolveMinimaxVoiceConfig(id, registry);
  if (!cfg) {
    const label = character?.name || id || '指定キャラクター';
    throw Object.assign(
      new Error(`「${label}」はMiniMax AIクローン音声が未定（未登録）です。現在MiniMax音声クローン対応済みは「狩野みるく」のみです。`),
      { status: 400, code: 'MINIMAX_VOICE_NOT_CONFIGURED' }
    );
  }

  const key = getFalApiKey(apiKey);
  const endpointUrl = `https://fal.run/${cfg.endpoint.replace(/^\/+/, '')}`;
  const body = {
    prompt: cleanText,
    voice_setting: {
      voice_id: cfg.customVoiceId,
      speed: cfg.voiceSetting.speed,
      vol: cfg.voiceSetting.vol,
      pitch: cfg.voiceSetting.pitch,
      emotion: cfg.voiceSetting.emotion
    },
    language_boost: cfg.languageBoost,
    output_format: 'url'
  };

  const res = await fetcher(endpointUrl, {
    method: 'POST',
    headers: {
      Authorization: `Key ${key}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(90000)
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = payload?.detail || payload?.error || `HTTP ${res.status}`;
    throw new Error(`MiniMax Speech 2.8 HD APIエラー: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
  }

  const audioUrl = payload?.audio?.url || payload?.audio_url || '';
  if (!audioUrl) {
    throw new Error('MiniMax Speech 2.8 HD から音声URLが返されませんでした');
  }

  const audioRes = await fetcher(audioUrl, { signal: AbortSignal.timeout(60000) });
  if (!audioRes.ok) {
    throw new Error(`MiniMax生成音声のダウンロードに失敗しました (HTTP ${audioRes.status})`);
  }
  const mp3Data = Buffer.from(await audioRes.arrayBuffer());

  const targetMp3 = outputMp3Path || path.join(ROOT, 'scratch', `minimax-tts-${Date.now()}.mp3`);
  fs.mkdirSync(path.dirname(targetMp3), { recursive: true });
  fs.writeFileSync(targetMp3, mp3Data);

  const wavData = convertAudioToWavBuffer(targetMp3);
  return {
    data: wavData,
    mp3Data,
    durationSeconds: wavDuration(wavData),
    voiceId: cfg.customVoiceId,
    speakerName: cfg.characterName,
    styleName: cfg.voiceSetting.emotion,
    credit: `MiniMax Speech 2.8 HD (${cfg.characterName} AIクローン)`,
    engine: 'MINIMAX_2_8_HD',
    modelId: cfg.endpoint
  };
}
