import fs from 'node:fs';
import path from 'node:path';
import { verifyAdminToken } from '../edge-functions/admin-access.mjs';
import {
  ROOT,
  getElevenLabsStatus,
  estimateVoiceCredits,
  generateVoiceCandidates,
  registerSelectedVoice,
  synthesizeElevenLabsLine,
  buildVoiceDesignPrompt,
  VOCAL_QUALITY_PRESETS,
  VOICE_DESIGN_MODELS,
  TTS_MODELS,
  VOICE_BACKUP_DIR
} from '../../video_pipeline/production/elevenlabs.mjs';

function extractAdminToken(request) {
  const auth = request.headers.get('authorization');
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7).trim();
  const cookieHeader = request.headers.get('cookie') || '';
  const match = cookieHeader
    .split(';')
    .map(c => c.trim())
    .find(c => c.startsWith('__Secure-goen_admin='));
  return match ? match.slice('__Secure-goen_admin='.length) : '';
}

function isLocalhostRequest(request) {
  try {
    const u = new URL(request.url);
    return ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  } catch (_) {
    return false;
  }
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

export default async function handler(request) {
  const url = new URL(request.url);
  const action = url.searchParams.get('action') || (request.method === 'GET' ? 'status' : '');

  // 管理者権限の認証チェック（指示書 第10項: APIの実行には認証済み管理者の権限を要求する）
  let adminEmail = 'admin@local';
  const token = extractAdminToken(request);
  const localAdminFlag = request.headers.get('x-goen-admin-auth');
  if (token) {
    try {
      const claims = await verifyAdminToken(token);
      adminEmail = claims.email || claims.sub;
    } catch (err) {
      if (!isLocalhostRequest(request) || localAdminFlag !== 'local-verified-admin') {
        return jsonResponse({ error: '認証済み管理者のGoogleログイン権限が必要です。' }, 401);
      }
    }
  } else if (!isLocalhostRequest(request) || localAdminFlag !== 'local-verified-admin') {
    return jsonResponse({ error: '認証済み管理者のGoogleログイン権限が必要です。' }, 401);
  }

  try {
    if (request.method === 'GET') {
      if (action === 'audio') {
        const rel = url.searchParams.get('file') || '';
        const resolved = path.resolve(ROOT, rel);
        if (
          !resolved.startsWith(path.resolve(VOICE_BACKUP_DIR) + path.sep) ||
          !resolved.endsWith('.mp3') ||
          !fs.existsSync(resolved)
        ) {
          return jsonResponse({ error: '指定された試聴用音声ファイルが見つかりません。' }, 404);
        }
        const bytes = fs.readFileSync(resolved);
        return new Response(bytes, {
          status: 200,
          headers: {
            'Content-Type': 'audio/mpeg',
            'Content-Length': String(bytes.length),
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff'
          }
        });
      }

      const st = await getElevenLabsStatus();
      return jsonResponse({
        ...st,
        presets: VOCAL_QUALITY_PRESETS,
        voiceDesignModels: VOICE_DESIGN_MODELS,
        ttsModels: TTS_MODELS
      });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method Not Allowed' }, 405);
    }

    const bodyText = await request.text();
    if (bodyText.length > 100000) {
      return jsonResponse({ error: 'リクエストサイズが大きすぎます。' }, 413);
    }
    const payload = bodyText ? JSON.parse(bodyText) : {};
    const postAction = payload.action || action;

    if (postAction === 'estimate') {
      return jsonResponse({
        estimate: estimateVoiceCredits(payload),
        promptPreview: buildVoiceDesignPrompt(payload)
      });
    }

    if (postAction === 'candidates') {
      const result = await generateVoiceCandidates({ params: payload });
      return jsonResponse(result);
    }

    if (postAction === 'register') {
      const result = await registerSelectedVoice({
        ...payload,
        approvedBy: adminEmail
      });
      return jsonResponse(result);
    }

    if (postAction === 'tts') {
      const tts = await synthesizeElevenLabsLine({
        text: payload.text,
        characterId: payload.characterId,
        voiceId: payload.voiceId,
        modelId: payload.modelId
      });
      return jsonResponse({
        voiceId: tts.voiceId,
        speakerName: tts.speakerName,
        durationSeconds: tts.durationSeconds,
        relativeMp3Path: tts.relativeMp3Path,
        audioDataUrl: 'data:audio/mpeg;base64,' + tts.mp3Data.toString('base64'),
        credit: tts.credit,
        engine: tts.engine,
        modelId: tts.modelId
      });
    }

    return jsonResponse({ error: `不明なアクションです: ${postAction}` }, 400);
  } catch (err) {
    return jsonResponse(
      {
        error: String(err.message || 'ElevenLabs音声処理中にエラーが発生しました'),
        code: err.code || 'ELEVENLABS_ERROR'
      },
      err.status || 400
    );
  }
}

export const config = {
  path: '/api/elevenlabs-voice'
};

