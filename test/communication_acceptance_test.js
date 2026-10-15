/**
 * test/communication_acceptance_test.js
 * 
 * 外部連絡チャネル（Amazon SES / LINE Messaging API）受入テスト
 * 指示書の追加12項目 ＋ セキュリティ検証
 */

const assert = require('node:assert');
const server = require('../server/server.js');

const API_BASE = 'http://localhost:8090';

async function request(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

async function runTests() {
  console.log('============================================================');
  console.log('  外部連絡チャネル拡張 受入テスト（追加12項目 + セキュリティ検証）');
  console.log('============================================================');

  let passed = 0;
  let total = 0;

  if (!server.listening) {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(8090, () => {
        server.off('error', reject);
        resolve();
      });
    });
  }

  async function test(name, fn) {
    total++;
    try {
      await fn();
      console.log(`[PASS] ${total.toString().padStart(2, ' ')}. ${name}`);
      passed++;
    } catch (err) {
      console.error(`[FAIL] ${total.toString().padStart(2, ' ')}. ${name}`);
      console.error(`       理由: ${err.message}`);
    }
  }

  // 1. ログイン（管理者・店舗A・店舗B）
  const adminLogin = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'admin', password: 'admin_secret_2026' })
  });
  const adminToken = adminLogin.data.token;

  const storeA_Login = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'hotel_c001', password: 'c001_secret_2026' })
  });
  const storeA_Token = storeA_Login.data.token;

  const storeB_Login = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'temple_c002', password: 'c002_secret_2026' })
  });
  const storeB_Token = storeB_Login.data.token;

  // テスト用施設セットアップ（実行ごとにユニークなIDで冪等性を担保）
  const runId = Date.now().toString().slice(-6);
  const testProjectId = 'PRJ_TEST_' + runId;
  const testPostUrl1 = `https://instagram.com/p/test_pub_${runId}_01`;
  const testPostUrl2 = `https://instagram.com/p/test_pub_${runId}_02`;

  // テスト用フィクスチャ（SPOT_01, SPOT_02）を確実に準備
  const { db } = require('../server/db.js');
  const ensureSpot = (spotId, name, email) => {
    const existing = db.prepare('SELECT spot_id FROM spots_public WHERE spot_id = ?').get(spotId);
    if (!existing) {
      db.prepare(`
        INSERT INTO spots_public (
          spot_id, name, name_kana, pref_code, city_code, region_id, address, lat, lng,
          category, official_url, experience, category_type, is_video_ready, is_test_data, created_at, updated_at
        ) VALUES (?, ?, ?, '09', '09213', 'nasushiobara', 'テスト住所', 36.9, 139.9, 'グルメ', 'https://example.com', '体験', 'COOPERATIVE_SPOT', 1, 1, ?, ?)
      `).run(spotId, name, name, new Date().toISOString(), new Date().toISOString());
      db.prepare(`
        INSERT OR REPLACE INTO spots_private (spot_id, contact_person_name, contact_email, updated_at)
        VALUES (?, '担当者', ?, ?)
      `).run(spotId, email, new Date().toISOString());
    }
  };
  ensureSpot('SPOT_01', 'テスト施設01', 'spot01@example.com');
  ensureSpot('SPOT_02', 'テスト施設02', 'spot02@example.com');
  ensureSpot('SPOT_03', 'テスト施設03', 'spot03@example.com');

  // SPOT_02 のLINE設定を担保
  db.prepare(`
    INSERT OR REPLACE INTO contact_preferences (
      spot_id, email_enabled, line_enabled, line_user_id,
      permission_request_enabled, selection_notice_enabled, publication_notice_enabled,
      sales_information_enabled, preferred_channel, updated_at
    ) VALUES ('SPOT_02', 1, 1, 'U_LINE_BELLFLEUR_99', 1, 1, 1, 0, 'LINE', ?)
  `).run(new Date().toISOString());

  // -------------------------------------------------------------------------
  // T1. 同じ動画の選定通知を二重送信できない
  // -------------------------------------------------------------------------
  await test('同じ動画の選定通知を二重送信できない (409 Conflict)', async () => {
    // 初回選定通知作成
    const res1 = await request('/api/contact/create-task', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        spot_id: 'SPOT_01',
        contact_type: 'SELECTION_NOTICE',
        store_id: 'C001',
        project_id: testProjectId,
        channel: 'EMAIL'
      })
    });
    assert.strictEqual(res1.status, 201, `初回作成に成功すること: ${JSON.stringify(res1.data)}`);

    // 同一動画プロジェクト・同一選定通知の二重送信
    const res2 = await request('/api/contact/create-task', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        spot_id: 'SPOT_01',
        contact_type: 'SELECTION_NOTICE',
        store_id: 'C001',
        project_id: testProjectId,
        channel: 'EMAIL'
      })
    });
    assert.strictEqual(res2.status, 409, `同一選定通知は409で遮断されること: ${res2.status}`);
  });

  // -------------------------------------------------------------------------
  // T2. 選定通知後でも、公開通知は別の連絡として作成できる
  // -------------------------------------------------------------------------
  await test('選定通知後でも、公開通知は別の連絡として作成できる', async () => {
    const res = await request('/api/contact/create-task', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        spot_id: 'SPOT_01',
        contact_type: 'PUBLICATION_NOTICE',
        store_id: 'C001',
        project_id: testProjectId,
        post_url: testPostUrl1,
        channel: 'EMAIL'
      })
    });
    assert.strictEqual(res.status, 201, `公開通知が別タスクとして作成されること: ${JSON.stringify(res.data)}`);
    assert.strictEqual(res.data.template.subject.includes('SNS公開のご報告'), true);
  });

  // -------------------------------------------------------------------------
  // T3. 別店舗から同一施設への紹介は、別のご縁として記録される
  // -------------------------------------------------------------------------
  await test('別店舗から同一施設への紹介は、別のご縁として記録される', async () => {
    // 店舗B（高福寺）からの同一施設（SPOT_01）選定通知
    const projectB = 'PRJ_B_' + runId;
    const res = await request('/api/contact/create-task', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        spot_id: 'SPOT_01',
        contact_type: 'SELECTION_NOTICE',
        store_id: 'C002',
        project_id: projectB,
        channel: 'EMAIL'
      })
    });
    assert.strictEqual(res.status, 201, `店舗Bからの紹介は別タスクとして許可されること: ${res.status}`);
    assert.strictEqual(res.data.template.subject.includes('高野山真言宗 高福寺'), true);
  });

  // -------------------------------------------------------------------------
  // T4. 営業案内停止後も、許可済み紹介の公開通知は作成できる
  // -------------------------------------------------------------------------
  await test('営業案内停止後も、許可済み紹介の公開通知は作成できる', async () => {
    // SPOT_01の営業案内を停止設定
    await request('/api/contact/preferences', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        spot_id: 'SPOT_01',
        sales_information_enabled: false,
        publication_notice_enabled: true
      })
    });

    const res = await request('/api/contact/create-task', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        spot_id: 'SPOT_01',
        contact_type: 'PUBLICATION_NOTICE',
        store_id: 'C001',
        project_id: 'PRJ_OPT_' + runId,
        post_url: testPostUrl2,
        channel: 'EMAIL'
      })
    });
    assert.strictEqual(res.status, 201, `営業停止後も公開通知は正常作成できること: ${res.status}`);
  });

  // -------------------------------------------------------------------------
  // T5. 営業案内停止施設への営業案内送信は遮断される
  // -------------------------------------------------------------------------
  await test('営業案内停止施設への営業案内送信は遮断される (409 Conflict)', async () => {
    const res = await request('/api/contact/create-task', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        spot_id: 'SPOT_01',
        contact_type: 'SERVICE_INFORMATION',
        channel: 'EMAIL'
      })
    });
    assert.strictEqual(res.status, 409, `営業案内オプトアウト施設への営業連絡は409で遮断されること: ${res.status}`);
  });

  // -------------------------------------------------------------------------
  // T6. 許可撤回後は、新しい動画制作が停止される
  // -------------------------------------------------------------------------
  await test('許可撤回後は、新しい動画制作が停止される', async () => {
    // SPOT_03（黒磯ブロートハイム）を掲載停止
    const suspendRes = await request('/api/spots/SPOT_03/suspend', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ reason: '取材許諾取り下げ' })
    });
    assert.strictEqual(suspendRes.ok, true);

    // 店舗AがSPOT_03を選定しようとする
    const selectRes = await request('/api/video/select-spot', {
      method: 'POST',
      headers: { Authorization: `Bearer ${storeA_Token}` },
      body: JSON.stringify({
        project_id: 'PRJ_202609_C001_02',
        spot_id: 'SPOT_03'
      })
    });
    assert.strictEqual(selectRes.status, 403, `掲載停止施設への動画選定は403で拒否されること: ${selectRes.status}`);
  });

  // -------------------------------------------------------------------------
  // T7. LINE未連携施設へLINE送信できない
  // -------------------------------------------------------------------------
  await test('LINE未連携施設へLINE送信できない (400 Bad Request)', async () => {
    // SPOT_01はLINE未連携
    const taskRes = await request('/api/contact/create-task', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        spot_id: 'SPOT_01',
        contact_type: 'OPERATIONAL_NOTICE',
        channel: 'LINE'
      })
    });

    const testSendRes = await request('/api/contact/test-send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        task_id: taskRes.data.task_id,
        channel: 'LINE'
      })
    });
    assert.strictEqual(testSendRes.status, 400, `LINE未連携施設へのLINE送信は400で遮断されること: ${testSendRes.status}`);
    assert.strictEqual(testSendRes.data.error_code, 'LINE_NOT_LINKED');
  });

  // -------------------------------------------------------------------------
  // T8. APIキーが画面・ログ・Firestoreへ出力されない
  // -------------------------------------------------------------------------
  await test('APIキーが画面・レスポンスへ出力されない', async () => {
    const res = await request('/api/system/secrets-status', {
      method: 'GET',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.strictEqual(res.ok, true);
    const jsonStr = JSON.stringify(res.data);
    assert.strictEqual(jsonStr.includes('AIzaSy'), false);
    assert.strictEqual(jsonStr.includes('AKIA'), false);
    assert.strictEqual(jsonStr.includes('secret_key'), false);
    assert.strictEqual(res.data.amazon_ses.status.includes('設定済み'), true);
  });

  // -------------------------------------------------------------------------
  // T9. 手動送信記録が配信完了として扱われない
  // -------------------------------------------------------------------------
  await test('手動送信記録が配信完了(DELIVERED)として扱われない', async () => {
    const taskRes = await request('/api/contact/create-task', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        spot_id: 'SPOT_01',
        contact_type: 'OPERATIONAL_NOTICE',
        channel: 'EMAIL'
      })
    });
    const taskId = taskRes.data.task_id;

    // 手動送信記録
    const manualRes = await request('/api/contact/record-manual', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        task_id: taskId,
        evidence_note: '担当者宛に手動送信済み',
        sent_url: 'https://goengirl.com/spot/confirm'
      })
    });
    assert.strictEqual(manualRes.ok, true);

    // タスク履歴のステータスを確認
    const histRes = await request(`/api/contact/history?spot_id=SPOT_01`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const recordedTask = histRes.data.tasks.find(t => t.task_id === taskId);
    assert.strictEqual(recordedTask.delivery_status, 'MANUALLY_SENT', `ステータスはMANUALLY_SENTであること（DELIVEREDではない）: ${recordedTask.delivery_status}`);
    assert.notStrictEqual(recordedTask.delivery_status, 'DELIVERED');
  });

  // -------------------------------------------------------------------------
  // T10. Sandbox中は外部施設へ実送信されない
  // -------------------------------------------------------------------------
  await test('Sandbox中は外部施設へ実送信されない (delivery_mode=TEST_SEND or SANDBOX)', async () => {
    const taskRes = await request('/api/contact/create-task', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        spot_id: 'SPOT_01',
        contact_type: 'PERMISSION_REQUEST',
        channel: 'EMAIL'
      })
    });

    const testSendRes = await request('/api/contact/test-send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        task_id: taskRes.data.task_id,
        to_email: 'admin@goengirl.com',
        channel: 'EMAIL'
      })
    });
    assert.strictEqual(testSendRes.ok, true);
    assert.strictEqual(testSendRes.data.delivery_mode, 'TEST_SEND');
    assert.strictEqual(testSendRes.data.details.includes('Sandbox'), true);
  });

  // -------------------------------------------------------------------------
  // T11. 他店舗の担当者が連絡先・通知履歴を閲覧できない
  // -------------------------------------------------------------------------
  await test('他店舗の担当者が他社連絡タスク・非公開情報を閲覧できない (テナント分離)', async () => {
    // 店舗B（高福寺）のアカウントで、SPOT_01の履歴を取得（店舗Aのタスクは除外されること）
    const resB = await request(`/api/contact/history?spot_id=SPOT_01`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${storeB_Token}` }
    });
    assert.strictEqual(resB.ok, true);
    // 店舗Bに返却されるタスクは、店舗Aのタスク（store_id === 'C001'）を含まないこと
    const hasStoreATask = resB.data.tasks.some(t => t.store_id === 'C001');
    assert.strictEqual(hasStoreATask, false, '店舗Bのレスポンスに店舗Aの連絡タスクが含まれていないこと');
  });

  // -------------------------------------------------------------------------
  // T12. 不達・苦情となったメールアドレスへの再送が停止される
  // -------------------------------------------------------------------------
  await test('不達・苦情となったメールアドレスへの再送が停止される (SES Suppression List)', async () => {
    const taskRes = await request('/api/contact/create-task', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        spot_id: 'SPOT_01',
        contact_type: 'OPERATIONAL_NOTICE',
        channel: 'EMAIL'
      })
    });

    // サプレッションリスト登録済みアドレス（bounced-user@example.com）への送信
    const testSendRes = await request('/api/contact/test-send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        task_id: taskRes.data.task_id,
        to_email: 'bounced-user@example.com',
        channel: 'EMAIL'
      })
    });
    assert.strictEqual(testSendRes.status, 409, `不達アドレスへの再送は409で停止されること: ${testSendRes.status}`);
    assert.strictEqual(testSendRes.data.error_code, 'SES_SUPPRESSED_ADDRESS');
  });

  // -------------------------------------------------------------------------
  // T13. 偽造した紹介元店舗IDで通知を作成できない
  // -------------------------------------------------------------------------
  await test('偽造した紹介元店舗IDで通知を作成できない (403 Forbidden)', async () => {
    // 店舗A（C001）のトークンで、store_id: 'C002' を名乗ってタスク作成を試みる
    const res = await request('/api/contact/create-task', {
      method: 'POST',
      headers: { Authorization: `Bearer ${storeA_Token}` },
      body: JSON.stringify({
        spot_id: 'SPOT_01',
        contact_type: 'SELECTION_NOTICE',
        store_id: 'C002', // なりすまし
        channel: 'EMAIL'
      })
    });
    assert.strictEqual(res.status, 403, `他店舗なりすましは403で遮断されること: ${res.status}`);
  });

  console.log('------------------------------------------------------------');
  console.log(`全テスト完了: ${passed} / ${total} 合格 (成功率: ${(passed/total*100).toFixed(1)}%)`);
  console.log('============================================================');

  if (passed !== total) {
    process.exit(1);
  }
}

runTests()
  .catch(err => {
    console.error('Test Execution Fatal Error:', err);
    process.exitCode = 1;
  })
  .finally(() => server.close());
