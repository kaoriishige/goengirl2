/**
 * ご縁ガール 素材ファイル検査＆安全保存モジュール
 * 容量検査、MIME検査、マジックナンバー（ファイルシグネチャ）検査
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { UPLOADS_DIR } = require('./db');

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;  // 10MB
const MAX_VIDEO_SIZE = 100 * 1024 * 1024; // 100MB

// マジックナンバー定義
const MAGIC_NUMBERS = {
  PNG: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A],
  JPEG: [0xFF, 0xD8, 0xFF],
  WEBP: [0x52, 0x49, 0x46, 0x46], // RIFF .... WEBP
  MP4: [0x66, 0x74, 0x79, 0x70]   // ftyp (offset 4)
};

/**
 * バッファ先頭のマジックナンバー検査
 */
function verifyMagicBytes(buffer, mimeType) {
  if (!buffer || buffer.length < 12) return false;

  if (mimeType === 'image/png') {
    return MAGIC_NUMBERS.PNG.every((byte, i) => buffer[i] === byte);
  }
  if (mimeType === 'image/jpeg') {
    return MAGIC_NUMBERS.JPEG.every((byte, i) => buffer[i] === byte);
  }
  if (mimeType === 'image/webp') {
    const isRiff = MAGIC_NUMBERS.WEBP.every((byte, i) => buffer[i] === byte);
    const isWebp = buffer.slice(8, 12).toString('ascii') === 'WEBP';
    return isRiff && isWebp;
  }
  if (mimeType === 'video/mp4') {
    // MP4 は先頭4バイトがサイズ、4〜8バイトが 'ftyp'
    const ftyp = buffer.slice(4, 8).toString('ascii');
    return ftyp === 'ftyp';
  }

  return false;
}

/**
 * 素材ファイル検査と安全保存
 */
function inspectAndSaveAsset(buffer, originalFilename, declaredMimeType, spotId) {
  if (!buffer || buffer.length === 0) {
    return { error: 'ファイルデータが空です', status: 400 };
  }

  // 1. 容量検査
  const isVideo = declaredMimeType.startsWith('video/');
  const isImage = declaredMimeType.startsWith('image/');

  if (!isImage && !isVideo) {
    return { error: `許可されていないファイル形式です (${declaredMimeType})。画像または動画を指定してください`, status: 400 };
  }

  if (isImage && buffer.length > MAX_IMAGE_SIZE) {
    return { error: `画像サイズが上限（10MB）を超えています (${(buffer.length / 1024 / 1024).toFixed(1)}MB)`, status: 400 };
  }

  if (isVideo && buffer.length > MAX_VIDEO_SIZE) {
    return { error: `動画サイズが上限（100MB）を超えています (${(buffer.length / 1024 / 1024).toFixed(1)}MB)`, status: 400 };
  }

  // 2. 実バイナリシグネチャ（マジックナンバー）検査（拡張子偽装防止）
  const isValidSignature = verifyMagicBytes(buffer, declaredMimeType);
  if (!isValidSignature) {
    return {
      error: `ファイルのバイナリシグネチャが申告されたMIMEタイプ (${declaredMimeType}) と一致しません。拡張子偽装または破損ファイルの可能性があります`,
      status: 400
    };
  }

  // 3. 安全なユニークファイル名の生成（パストラバーサル防止）
  const ext = path.extname(originalFilename).toLowerCase() || (isImage ? '.jpg' : '.mp4');
  const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.mp4'].includes(ext) ? ext : (isImage ? '.jpg' : '.mp4');
  const assetId = 'ASSET_' + spotId + '_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex');
  const safeFilename = assetId + safeExt;
  const targetPath = path.join(UPLOADS_DIR, safeFilename);

  fs.writeFileSync(targetPath, buffer);

  return {
    success: true,
    asset: {
      asset_id: assetId,
      spot_id: spotId,
      asset_type: isImage ? 'image' : 'video',
      filename: safeFilename,
      original_name: path.basename(originalFilename),
      mime_type: declaredMimeType,
      file_size: buffer.length,
      file_path: targetPath,
      inspected_status: 'PENDING' // 運営確認待ち
    }
  };
}

module.exports = {
  inspectAndSaveAsset,
  verifyMagicBytes
};
