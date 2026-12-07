/**
 * AI自動レイアウト判定モジュール（Gemini 3.5 Flash Lite Vision）
 * (video_pipeline/production/auto_layout.mjs)
 *
 * - 店舗写真の中身（人物の顔・メイン商品・看板・空きスペース）を解析し、
 *   縦型9:16合成時に「人物や商品に被らず、キャラクターが大きく映える最適位置・サイズ・動き」を自動決定する。
 * - APIキー未設定や一時エラー時は安全にフォールバックし、動画制作を止めない。
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './plan.mjs';

const GEMINI_MODEL = 'gemini-3.5-flash-lite';

function loadEnvIfNeeded() {
  if (!process.env.GEMINI_API_KEY) {
    const envFile = path.join(ROOT, '.env');
    if (fs.existsSync(envFile)) {
      try {
        process.loadEnvFile(envFile);
      } catch (_) {}
    }
  }
}

function detectMimeType(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return 'image/jpeg';
}

function clamp(v, min, max, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export async function analyzePhotoAutoLayout({
  photoPath,
  shopName = '',
  sceneTitle = '',
  preferredHeightRatio = 0.68,
  fetcher = fetch
} = {}) {
  loadEnvIfNeeded();
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || !photoPath || !fs.existsSync(photoPath)) {
    return null;
  }

  try {
    const bytes = fs.readFileSync(photoPath);
    const mimeType = detectMimeType(bytes);
    const b64 = bytes.toString('base64');

    const prompt = [
      'You are a professional Japanese vertical short-video (9:16) art director.',
      'We will composite a full-body anime mascot character onto this real shop photo (cropped to 9:16 vertical, 720x1280).',
      `Shop: "${shopName || 'local shop'}", Scene: "${sceneTitle || 'introduction'}".`,
      'Inspect the photo carefully to locate: (1) human faces/people, (2) main products/food/storefront signs, (3) open empty foreground space.',
      'Choose the BEST character placement so the character is LARGE and prominent (hero presenter) WITHOUT covering any human face or key product/price tag.',
      'Return ONLY valid JSON with these exact keys:',
      '{',
      '  "side": "left" | "right" | "center",',
      '  "centerX": number between 0.24 and 0.78 (e.g. 0.28 for left, 0.74 for right, 0.50 for center),',
      '  "heightRatio": number between 0.60 and 0.72 (prefer 0.66-0.70 so character looks clearly visible and big),',
      '  "bottomRatio": number between 0.95 and 0.97,',
      '  "motion": "short English prompt (max 180 chars) describing natural smiling gesture pointing/gesturing toward the shop/products on the opposite side while preserving exact face and outfit",',
      '  "reason": "short Japanese explanation (max 60 chars)"',
      '}'
    ].join('\n');

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetcher(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              { inline_data: { mime_type: mimeType, data: b64 } }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json'
        }
      }),
      signal: AbortSignal.timeout(20000)
    });

    if (!res.ok) return null;
    const payload = await res.json().catch(() => ({}));
    const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!rawText) return null;

    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const rawParsed = JSON.parse(cleaned);
    const parsed = Array.isArray(rawParsed) ? (rawParsed[0] || {}) : (rawParsed || {});

    const side = ['left', 'right', 'center'].includes(parsed.side) ? parsed.side : 'right';
    const defaultX = side === 'left' ? 0.28 : side === 'right' ? 0.74 : 0.50;
    const rawX = Number(parsed.centerX);
    const normX = Number.isFinite(rawX) ? (rawX > 1 ? rawX / 1000 : rawX) : defaultX;
    const centerX = clamp(normX, 0.24, 0.78, defaultX);
    const rawH = Number(parsed.heightRatio);
    const normH = Number.isFinite(rawH) ? (rawH > 1 ? rawH / 1000 : rawH) : preferredHeightRatio;
    const heightRatio = clamp(normH, 0.62, 0.72, clamp(preferredHeightRatio, 0.62, 0.72, 0.68));
    const bottomRatio = clamp(parsed.bottomRatio, 0.94, 0.97, 0.96);
    const motion = typeof parsed.motion === 'string' && parsed.motion.trim()
      ? parsed.motion.trim().slice(0, 260)
      : (side === 'right'
        ? 'The character smiles warmly and gestures gently toward the shop products on the left while keeping their exact original face and outfit.'
        : 'The character smiles warmly and gestures gently toward the shop products on the right while keeping their exact original face and outfit.');
    const reason = typeof parsed.reason === 'string' ? parsed.reason.trim().slice(0, 80) : `空きスペース（${side}）へ自動配置`;

    return { side, centerX, heightRatio, bottomRatio, motion, reason, model: GEMINI_MODEL };
  } catch (_) {
    return null;
  }
}
