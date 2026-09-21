/**
 * JRE 21 安全ダウンロード・ローカル展開スクリプト (scripts/setup_jre.js)
 * Firebase Emulator Suite 実行に必要な Java 実行環境を .tools/jre に安全に配置する
 */

const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const { execSync } = require('node:child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const TOOLS_DIR = path.join(ROOT_DIR, '.tools');
const JRE_DIR = path.join(TOOLS_DIR, 'jre');
const ZIP_PATH = path.join(TOOLS_DIR, 'jre21.zip');

const JRE_DOWNLOAD_URL = 'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.12.1%2B1/OpenJDK21U-jre_x64_windows_hotspot_21.0.12.1_1.zip';

// すでに java.exe が存在する場合はスキップ
function findJavaExe(dir) {
  if (!fs.existsSync(dir)) return null;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findJavaExe(full);
      if (found) return found;
    } else if (entry.name.toLowerCase() === 'java.exe') {
      return full;
    }
  }
  return null;
}

const existingJava = findJavaExe(JRE_DIR);
if (existingJava) {
  console.log(`✅ 既存の Java を検出しました: ${existingJava}`);
  process.exit(0);
}

if (!fs.existsSync(TOOLS_DIR)) {
  fs.mkdirSync(TOOLS_DIR, { recursive: true });
}

console.log('📦 Adoptium OpenJDK 21 JRE (Windows x64) の安全ダウンロードを開始します...');

function downloadFile(url, destPath) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      // リダイレクト追従 (301, 302)
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return resolve(downloadFile(res.headers.location, destPath));
      }
      if (res.statusCode !== 200) {
        return reject(new Error(`ダウンロード失敗: HTTP ${res.statusCode}`));
      }

      const fileStream = fs.createWriteStream(destPath);
      let downloaded = 0;
      const total = parseInt(res.headers['content-length'] || '0', 10);

      res.on('data', chunk => {
        downloaded += chunk.length;
        if (total > 0 && downloaded % (5 * 1024 * 1024) < chunk.length) {
          process.stdout.write(`進捗: ${(downloaded / 1024 / 1024).toFixed(1)}MB / ${(total / 1024 / 1024).toFixed(1)}MB\r`);
        }
      });

      res.pipe(fileStream);
      fileStream.on('finish', () => {
        fileStream.close();
        console.log(`\n✅ ダウンロード完了: ${(downloaded / 1024 / 1024).toFixed(1)}MB`);
        resolve();
      });
    }).on('error', reject);
  });
}

async function main() {
  try {
    await downloadFile(JRE_DOWNLOAD_URL, ZIP_PATH);

    console.log('📂 ZIPアーカイブの展開中...');
    execSync(`powershell -NoProfile -Command "Expand-Archive -Path '${ZIP_PATH}' -DestinationPath '${JRE_DIR}' -Force"`, {
      stdio: 'inherit'
    });

    // zipの削除
    if (fs.existsSync(ZIP_PATH)) {
      fs.unlinkSync(ZIP_PATH);
    }

    const javaExe = findJavaExe(JRE_DIR);
    if (!javaExe) {
      throw new Error('❌ java.exe が展開先に見つかりませんでした。');
    }

    console.log(`🎉 JRE 21 のセットアップが完了しました: ${javaExe}`);
    const ver = execSync(`"${javaExe}" -version 2>&1`).toString();
    console.log(ver.split('\n')[0]);

  } catch (err) {
    console.error('❌ JREセットアップ失敗:', err.message);
    process.exit(1);
  }
}

main();
