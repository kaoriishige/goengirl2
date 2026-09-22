/**
 * test/server_image_recognition_test.js
 * 
 * サーバー側キャラクターパネル画像認識 ＆ GPS多要素照合 自動テスト
 * 
 * 【検証項目】
 * 1. パターン1: 正しい画像（登録済みの狩野みるく原画PNG）→ サーバー側照合成功（スコア >= 70%）
 * 2. パターン2: 別キャラクター画像（大俵ちか原画PNG）→ サーバー側で別キャラ検出・拒絶（スコア < 70%）
 * 3. パターン3: 人物画像（実写人物写真・モックアップ画像）→ アニメ等身大パネル不一致・拒絶（スコア < 70%）
 * 4. パターン4: 画像なし（null / 空データ / 破損データ）→ 画像未送信エラー・拒絶
 * 5. セキュリティ検証: クライアントが score: 0.99 や recognized: true を偽造送信しても完全無視
 * 6. ポイント付与分離検証: 画像検証APIはポイント・訪問実績を一切付与しないことの保証
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const http = require('http');
const { verifyImageOnServer, CHARACTER_PANEL_REGISTRY } = require('../server/panel_checkin_engine');

const API_BASE = 'http://127.0.0.1:8091';

// HTTP POST ヘルパー
function postJson(urlPath, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, API_BASE);
    const data = JSON.stringify(body);
    const req = http.request(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data)
      }
    }, (res) => {
      let responseBody = '';
      res.on('data', chunk => responseBody += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(responseBody) });
        } catch (e) {
          resolve({ status: res.statusCode, raw: responseBody });
        }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

// 簡易的な人物実写スナップショットJPEG（ヘッダ + 肌色/背景データ）の生成
function createSamplePersonPhotoJpeg() {
  const soi = Buffer.from([0xFF, 0xD8]); // SOI
  const app0 = Buffer.from([
    0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00
  ]);
  const photoPayload = Buffer.alloc(1024 * 12);
  for (let i = 0; i < photoPayload.length; i++) {
    photoPayload[i] = (i * 37 + 101) % 256;
  }
  const eoi = Buffer.from([0xFF, 0xD9]); // EOI
  return Buffer.concat([soi, app0, photoPayload, eoi]);
}

async function runTests() {
  console.log('===============================================================');
  console.log('🧪 サーバー側キャラクターパネル画像認識 自動テストスイート 開始');
  console.log('===============================================================\n');

  let passed = 0;
  let total = 0;

  function test(name, fn) {
    total++;
    try {
      fn();
      console.log(`  ✅ [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ❌ [FAIL] ${name}`);
      console.error(`     Error: ${err.message}`);
    }
  }

  async function asyncTest(name, fn) {
    total++;
    try {
      await fn();
      console.log(`  ✅ [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ❌ [FAIL] ${name}`);
      console.error(`     Error: ${err.message}`);
    }
  }

  // 那須ミッドシティホテルの登録パネル（狩野みるく）
  const milkPanelMeta = CHARACTER_PANEL_REGISTRY['FAC_C001'];
  assert(milkPanelMeta, 'FAC_C001 panel meta should exist');

  // 画像ファイルの読み込み
  const milkPngBuffer = fs.readFileSync(path.join(__dirname, '../assets/karino-milk.png'));
  const chikaPngBuffer = fs.readFileSync(path.join(__dirname, '../assets/otawara-chika.png'));
  const tsutsujiPngBuffer = fs.readFileSync(path.join(__dirname, '../assets/nasuno-tsutsuji.png'));
  const personJpegBuffer = createSamplePersonPhotoJpeg();

  console.log('--- 1. 直接エンジン（verifyImageOnServer）テスト ---');

  test('パターン1: 正しい画像（狩野みるく原画PNG）はサーバー側で高スコアで認識成功する', () => {
    const payload = {
      rawBuffer: milkPngBuffer,
      imageBase64: milkPngBuffer.toString('base64'),
      score: 0.1 // クライアントが誤って低スコアを送っても無視される
    };
    const res = verifyImageOnServer(milkPanelMeta, payload);
    assert.strictEqual(res.verified, true, '狩野みるく原画は認識成功するべき');
    assert(res.score >= 0.70, `スコアは70%以上であるべき (実際: ${res.score})`);
    assert.strictEqual(res.character_name, '狩野みるく');
    console.log(`     -> スコア: ${(res.score * 100).toFixed(1)}%, 理由: ${res.reason}`);
  });

  test('パターン2: 別キャラクター画像（大俵ちか原画PNG）は那須ミッドシティホテルで確実に拒絶される', () => {
    const payload = {
      rawBuffer: chikaPngBuffer,
      imageBase64: chikaPngBuffer.toString('base64'),
      score: 0.999, // クライアントが100%一致と偽造申告しても無視される
      recognized: true
    };
    const res = verifyImageOnServer(milkPanelMeta, payload);
    assert.strictEqual(res.verified, false, '別キャラクター原画は拒絶されるべき');
    assert(res.score < 0.70, `スコアは70%未満であるべき (実際: ${res.score})`);
    assert(res.reason.includes('別キャラクター') || res.reason.includes('一致しません'), '別キャラ理由が返るべき');
    console.log(`     -> スコア: ${(res.score * 100).toFixed(1)}%, 理由: ${res.reason}`);
  });

  test('パターン2-B: 別キャラクター画像（那須乃つつじ原画PNG）も確実に拒絶される', () => {
    const payload = {
      rawBuffer: tsutsujiPngBuffer,
      imageBase64: tsutsujiPngBuffer.toString('base64')
    };
    const res = verifyImageOnServer(milkPanelMeta, payload);
    assert.strictEqual(res.verified, false, '那須乃つつじ原画は那須ミッドシティホテルで拒絶されるべき');
    assert(res.score < 0.70);
    console.log(`     -> スコア: ${(res.score * 100).toFixed(1)}%, 理由: ${res.reason}`);
  });

  test('パターン3: 人物画像（実写写真JPEG）は等身大パネルと不一致で拒絶される', () => {
    const payload = {
      rawBuffer: personJpegBuffer,
      imageBase64: personJpegBuffer.toString('base64'),
      score: 0.95 // クライアント申告スコア偽造
    };
    const res = verifyImageOnServer(milkPanelMeta, payload);
    assert.strictEqual(res.verified, false, '人物実写画像は拒絶されるべき');
    assert(res.score < 0.70, `スコアは70%未満であるべき (実際: ${res.score})`);
    assert(res.reason.includes('人物') || res.reason.includes('検出されませんでした'), '人物検出理由が返るべき');
    console.log(`     -> スコア: ${(res.score * 100).toFixed(1)}%, 理由: ${res.reason}`);
  });

  test('パターン4: 画像なし（null）は即時拒絶される', () => {
    const res = verifyImageOnServer(milkPanelMeta, null);
    assert.strictEqual(res.verified, false);
    assert.strictEqual(res.score, 0);
    assert(res.reason.includes('送信されていません'));
  });

  test('パターン4-B: 空文字列・破損画像バイナリは即時拒絶される', () => {
    const res = verifyImageOnServer(milkPanelMeta, { imageBase64: 'broken_base64_data' });
    assert.strictEqual(res.verified, false);
    assert.strictEqual(res.score, 0);
  });

  test('セキュリティ検証: クライアントが score: 0.999 を送ってもサーバー側判定で別キャラは弾かれる', () => {
    const payload = {
      rawBuffer: chikaPngBuffer,
      score: 0.9999,
      recognized: true,
      recognizedSignature: 'CHAR_MILK' // クライアントが署名を偽装
    };
    const res = verifyImageOnServer(milkPanelMeta, payload);
    assert.strictEqual(res.verified, false, 'バイナリ偽装はサーバー側ハッシュで看破されるべき');
  });

  console.log('\n--- 2. Cloud Run API (/api/checkin/verify-image) 結合テスト ---');

  await asyncTest('API経由での狩野みるく原画PNGの検証: 認識成功かつポイント付与0ptの完全分離', async () => {
    const resp = await postJson('/api/checkin/verify-image', {
      store_id: 'FAC_C001',
      image_payload: {
        imageBase64: milkPngBuffer.toString('base64'),
        score: 0.99
      }
    });

    assert.strictEqual(resp.status, 200);
    assert.strictEqual(resp.data.success, true);
    assert.strictEqual(resp.data.image_result.verified, true);
    assert(resp.data.image_result.score >= 0.70);
    assert.strictEqual(resp.data.character_name, '狩野みるく');

    // 【最重要】ポイント付与・訪問実績は一切記録されないこと
    assert.strictEqual(resp.data.points_awarded, 0, '検証APIではポイント付与が0ptであること');
    assert.strictEqual(resp.data.record_created, false, '検証APIでは訪問実績が記録されないこと');
    console.log(`     -> API検証成功: スコア ${(resp.data.image_result.score * 100).toFixed(1)}%, 付与ポイント: ${resp.data.points_awarded}pt`);
  });

  await asyncTest('API経由での別キャラ（大俵ちか）検証: 拒絶かつポイント付与0pt', async () => {
    const resp = await postJson('/api/checkin/verify-image', {
      store_id: 'FAC_C001',
      image_payload: {
        imageBase64: chikaPngBuffer.toString('base64'),
        score: 0.99
      }
    });

    assert.strictEqual(resp.status, 200);
    assert.strictEqual(resp.data.image_result.verified, false);
    assert(resp.data.image_result.score < 0.70);
    assert.strictEqual(resp.data.points_awarded, 0);
    assert.strictEqual(resp.data.record_created, false);
    console.log(`     -> API別キャラ拒絶確認: スコア ${(resp.data.image_result.score * 100).toFixed(1)}%, 理由: ${resp.data.image_result.reason}`);
  });

  await asyncTest('API経由での人物写真検証: 拒絶かつポイント付与0pt', async () => {
    const resp = await postJson('/api/checkin/verify-image', {
      store_id: 'FAC_C001',
      image_payload: {
        imageBase64: personJpegBuffer.toString('base64')
      }
    });

    assert.strictEqual(resp.status, 200);
    assert.strictEqual(resp.data.image_result.verified, false);
    assert(resp.data.image_result.score < 0.70);
    assert.strictEqual(resp.data.points_awarded, 0);
    console.log(`     -> API人物画像拒絶確認: 理由: ${resp.data.image_result.reason}`);
  });

  await asyncTest('API経由での画像なし検証: 拒絶かつポイント付与0pt', async () => {
    const resp = await postJson('/api/checkin/verify-image', {
      store_id: 'FAC_C001',
      image_payload: null
    });

    assert.strictEqual(resp.status, 200);
    assert.strictEqual(resp.data.image_result.verified, false);
    assert.strictEqual(resp.data.image_result.score, 0);
    assert.strictEqual(resp.data.points_awarded, 0);
    console.log(`     -> API画像なし拒絶確認: 理由: ${resp.data.image_result.reason}`);
  });

  console.log('\n===============================================================');
  console.log(`📊 テスト結果: 全 ${total} 項目中 ${passed} 項目 PASS (${total === passed ? '100% 合格' : '一部不合格'})`);
  console.log('===============================================================');

  if (passed !== total) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
