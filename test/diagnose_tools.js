import fs from 'fs';
import { spawnSync } from 'child_process';
import http from 'http';

console.log('=== [全ツール・依存環境 診断開始] ===');

// 1. ffmpeg
const ffmpegCandidate = 'C:\\Users\\user\\AppData\\Local\\Programs\\Python\\Python313\\Lib\\site-packages\\imageio_ffmpeg\\binaries\\ffmpeg-win-x86_64-v7.1.exe';
const ffmpegExists = fs.existsSync(ffmpegCandidate);
let ffmpegVer = '未確認';
if (ffmpegExists) {
  const res = spawnSync(ffmpegCandidate, ['-version'], { encoding: 'utf-8' });
  ffmpegVer = res.stdout ? res.stdout.split('\n')[0] : '起動OK';
}
console.log('1. ffmpeg:', ffmpegExists ? `✅ 存在 (${ffmpegVer})` : '❌ 不足');

// 2. Python & Pillow
const pyRes = spawnSync('python', ['-c', 'import PIL; print(PIL.__version__)'], { encoding: 'utf-8' });
console.log('2. Python/Pillow:', pyRes.status === 0 ? `✅ Pillow v${pyRes.stdout.trim()}` : `❌ エラー: ${pyRes.stderr}`);

// 3. Node & npx tsx
console.log('3. Node.js:', `✅ ${process.version}`);

// 4. アセットファイル (BGM, ロゴ, キャラ画像)
const assets = [
  'assets/bgm_default.mp3',
  'assets/goen-girl-logo-transparent.png',
  'assets/otawara-chika.png',
  'assets/nasuno-tsutsuji.png',
  'assets/karino-milk.png'
];
console.log('4. 必須アセット:');
assets.forEach(a => {
  const ex = fs.existsSync(a);
  console.log(`   - ${a}: ${ex ? '✅ 存在' : '⚠️ 不在'}`);
});

// 5. Chrome拡張機能ファイル
const extFiles = [
  'video_pipeline/flow_extension/manifest.json',
  'video_pipeline/flow_extension/content.js'
];
console.log('5. Chrome拡張機能:');
extFiles.forEach(f => {
  console.log(`   - ${f}: ${fs.existsSync(f) ? '✅ 存在' : '❌ 不在'}`);
});

// 6. VOICEVOX エンジン (localhost:50021) の疎通確認
const req = http.get('http://127.0.0.1:50021/version', (res) => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    console.log(`6. VOICEVOX エンジン (ポート50021): ✅ 起動中 (バージョン: ${data.trim()})`);
  });
});
req.on('error', (err) => {
  console.log(`6. VOICEVOX エンジン (ポート50021): ⚠️ ローカル起動なし（アプリ起動が必要、またはフォールバック音声）`);
});
