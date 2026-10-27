const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

console.log('================================================================');
console.log('🎬 動画依頼・制作システム 永続保持化＆エンドツーエンド動作検証');
console.log('================================================================');

// 1. 共有モックLocalStorageの構築
const storageData = {};
const mockLocalStorage = {
  getItem: (k) => storageData[k] !== undefined ? storageData[k] : null,
  setItem: (k, v) => { storageData[k] = String(v); },
  removeItem: (k) => { delete storageData[k]; },
  clear: () => { Object.keys(storageData).forEach(k => delete storageData[k]); }
};

// 2. ブラウザ共通環境のモック
function createMockEnvironment() {
  const domElements = {};
  const getOrCreateElem = (id) => {
    if (!domElements[id]) {
      domElements[id] = {
        id,
        innerHTML: '',
        textContent: '',
        value: '',
        style: {},
        classList: { toggle: () => {}, add: () => {}, remove: () => {} },
        setAttribute: () => {},
        removeAttribute: () => {},
        getAttribute: () => '',
        scrollIntoView: () => {}
      };
    }
    return domElements[id];
  };

  const context = {
    localStorage: mockLocalStorage,
    sessionStorage: {
      getItem: () => null,
      setItem: () => {}
    },
    console: {
      log: () => {},
      warn: () => {},
      error: console.error,
      info: () => {}
    },
    document: {
      getElementById: (id) => getOrCreateElem(id),
      querySelectorAll: () => [],
      querySelector: () => ({ removeAttribute: () => {}, setAttribute: () => {}, style: {} }),
      createElement: (tag) => ({ id: '', innerHTML: '', style: {}, appendChild: () => {} }),
      addEventListener: () => {},
      removeEventListener: () => {},
      body: { appendChild: () => {} }
    },
    window: {},
    setTimeout: (fn) => { /* safe timer */ },
    clearTimeout: () => {},
    confirm: () => true,
    alert: () => {},
    Date: Date,
    JSON: JSON,
    Array: Array,
    Object: Object,
    Set: Set,
    Map: Map,
    RegExp: RegExp,
    Math: Math
  };
  context.window = context;
  return context;
}

// -------------------------------------------------------------
// 【テストステップ 1】紹介先企業（サクセス研究社）のデータ登録
// -------------------------------------------------------------
console.log('\n--- 【Step 1】紹介先店舗（サクセス研究社）の登録データ永続化 ---');

const initialSpotPayload = {
  spot_id: 'SPOT_SUCCESS_2026',
  name: 'サクセス研究社',
  category: 'コンサルティング',
  address: '栃木県那須塩原市上厚崎578-30',
  official_url: 'https://success-lab.example.com',
  google_maps_url: 'https://maps.google.com/?q=success',
  instagram_url: 'https://instagram.com/success_lab',
  contact_person_name: '田代稔',
  contact_phone: '07026394905',
  video_wish: '那須塩原の地元企業・店舗の成長を支援するコンサルティングの魅力を明るくPRしたい！',
  assets: [
    { asset_id: 'AST_01', original_name: 'office.jpg', dataUrl: 'data:image/jpeg;base64,mockImage1' },
    { asset_id: 'AST_02', original_name: 'meeting.jpg', dataUrl: 'data:image/jpeg;base64,mockImage2' }
  ],
  video_plans: [
    { video_index: 1, wish: '那須塩原の地元企業・店舗の成長を支援するコンサルティングの魅力を明るくPRしたい！' }
  ],
  registered_at: '2026-10-27T01:00:00.000Z'
};

// spot登録ストレージに保存
mockLocalStorage.setItem('goen_spot_registrations_v1', JSON.stringify([initialSpotPayload]));

assert(mockLocalStorage.getItem('goen_spot_registrations_v1'), 'goen_spot_registrations_v1 が保存されていること');
console.log('  ✅ 紹介先の登録データ（公式URL・写真2枚・PR要望）が goen_spot_registrations_v1 に正常保存');

// -------------------------------------------------------------
// 【テストステップ 2】参加企業ポータルでのデータ取得・マージ保護
// -------------------------------------------------------------
console.log('\n--- 【Step 2】参加企業ポータルでのデータ整合性＆古い静的ファイルの上書き破壊防止 ---');

const envPartner = createMockEnvironment();
const videoConstCode = fs.readFileSync(path.join(__dirname, '..', 'admin', 'js', 'video_constants.js'), 'utf8');
const partnerSpotsCode = fs.readFileSync(path.join(__dirname, '..', 'partner', 'js', 'partner_spots_list.js'), 'utf8');
const partnerVideoCode = fs.readFileSync(path.join(__dirname, '..', 'partner', 'js', 'partner_monthly_video.js'), 'utf8');

vm.runInNewContext(videoConstCode, envPartner);
vm.runInNewContext(partnerSpotsCode, envPartner);
vm.runInNewContext(partnerVideoCode, envPartner);

envPartner.window.videoStore = new envPartner.VideoProductionStore();

// 2.1 スポット一覧取得の検証
const allSpots = envPartner.getAllNetworkSpotsForPartner();
const successSpot = allSpots.find(s => s.name === 'サクセス研究社');

assert(successSpot, 'サクセス研究社が取得できること');
assert.strictEqual(successSpot.official_url, 'https://success-lab.example.com', '公式HP URLが正しく取得されること');
assert.strictEqual(successSpot.assets.length, 2, '写真アセット2枚が正しく取得されること');
assert.strictEqual(successSpot.video_wish, initialSpotPayload.video_wish, 'PRご要望が正しく取得されること');
console.log('  ✅ 参加企業一覧でサクセス研究社の公式HP・写真2枚・PR要望が完全一致で認識されていることを確認');

// -------------------------------------------------------------
// 【テストステップ 3】「この店舗の紹介動画を依頼」クリック実行
// -------------------------------------------------------------
console.log('\n--- 【Step 3】参加企業画面で「この店舗の紹介動画を依頼」を実行 ---');

// 那須ミッドシティホテル (C001) のモック設定
envPartner.partnerStore = {
  currentShopId: 'C001',
  getCurrentShop: () => ({ info: { id: 'C001', name: '那須ミッドシティホテル' } }),
  data: {
    C001: {
      info: { id: 'C001', name: '那須ミッドシティホテル' },
      requests: []
    }
  },
  save: () => {}
};

// 依頼ボタン実行
envPartner.selectSpotForVideoRequest(successSpot.spot_id);

// 3.1 リクエストの生成確認
const reqs = envPartner.window.videoStore.getRequests('C001');
assert(reqs.length > 0, '動画制作リクエストがvideoStoreに生成されていること');
const req = reqs[0];
assert.strictEqual(req.target_spot, 'サクセス研究社', 'リクエスト対象がサクセス研究社であること');
assert.strictEqual(req.hp_url, 'https://success-lab.example.com', '公式HP URLがリクエストに引き継がれていること');
assert.strictEqual(req.images.length, 2, '写真素材2枚がリクエストに引き継がれていること');
console.log(`  ✅ 動画リクエスト生成成功 (ID: ${req.id}, 店舗: ${req.target_spot}, 素材: ${req.images.length}枚)`);

// 3.2 月次動画スロット（スロット3または4）へのプロジェクト投入確認
const projects = envPartner.window.videoStore.data.projects;
const spotProject = projects.find(p => p.target_spot === 'サクセス研究社');
assert(spotProject, 'サクセス研究社の動画プロジェクトがvideoStoreに投入されていること');
assert(spotProject.slot_no === 3 || spotProject.slot_no === 4, '近隣紹介枠（スロット3または4）に投入されていること');
assert.strictEqual(spotProject.character_name, '狩野みるく', 'ホテル専属キャラクター（狩野みるく）が割り当てられていること');
assert.strictEqual(spotProject.assets.length, 2, 'プロジェクトに写真素材2枚が格納されていること');
console.log(`  ✅ 月次動画スロット${spotProject.slot_no}に動画プロジェクト生成成功 (ID: ${spotProject.project_id}, キャラ: ${spotProject.character_name})`);

// 3.3 ストレージ永続化の確認
const savedDbRaw = mockLocalStorage.getItem('goen_girl_video_production_db_v1');
assert(savedDbRaw, 'goen_girl_video_production_db_v1 に保存されていること');
const savedDb = JSON.parse(savedDbRaw);
assert(savedDb.requests.some(r => r.target_spot === 'サクセス研究社'), '永続DBにリクエストが存在すること');
assert(savedDb.projects.some(p => p.target_spot === 'サクセス研究社'), '永続DBにプロジェクトが存在すること');
console.log('  ✅ ブラウザ永続ストレージ (goen_girl_video_production_db_v1) への即時永続保存を確認');

// -------------------------------------------------------------
// 【テストステップ 4】画面再描画・リロード後の自己破壊防止検証
// -------------------------------------------------------------
console.log('\n--- 【Step 4】画面再描画・ページリロード時の永続性検証（自己破壊ゼロ確認） ---');

// 4.1 renderPartnerMonthlyVideoSection の再描画実行
envPartner.renderPartnerMonthlyVideoSection();

const afterRerenderProjects = envPartner.window.videoStore.data.projects;
const afterRerenderRequests = envPartner.window.videoStore.data.requests;
assert(afterRerenderProjects.some(p => p.target_spot === 'サクセス研究社'), '再描画後もプロジェクトが削除されていないこと');
assert(afterRerenderRequests.some(r => r.target_spot === 'サクセス研究社'), '再描画後もリクエストが空にリセットされていないこと');
console.log('  ✅ renderPartnerMonthlyVideoSection() 実行後もプロジェクト・リクエストが生存していることを確認');

// 4.2 完全に新しいセッション（ページリロード）で VideoProductionStore を再インスタンス化
const envReloaded = createMockEnvironment();
vm.runInNewContext(videoConstCode, envReloaded);
const reloadedStore = new envReloaded.VideoProductionStore();

const loadedProjects = reloadedStore.data.projects;
const loadedRequests = reloadedStore.data.requests;
assert(loadedProjects.some(p => p.target_spot === 'サクセス研究社'), 'ページ再ロード後もプロジェクトが完全に保持されていること');
assert(loadedRequests.some(r => r.target_spot === 'サクセス研究社'), 'ページ再ロード後もリクエストが完全に保持されていること');
console.log('  ✅ ページ再読み込み（new VideoProductionStore()）後もデータ消失ゼロ・永続保持を確認');

// -------------------------------------------------------------
// 【テストステップ 5】運営管理画面（admin/）での同期・制作進行検証
// -------------------------------------------------------------
console.log('\n--- 【Step 5】運営管理画面（admin/）でのリクエスト・プロジェクト連携確認 ---');

const envAdmin = createMockEnvironment();
vm.runInNewContext(videoConstCode, envAdmin);
const adminVideoStore = new envAdmin.VideoProductionStore();

// 運営側でリクエストの取得
const adminReqs = adminVideoStore.getRequests('ALL');
const adminTargetReq = adminReqs.find(r => r.target_spot === 'サクセス研究社');
assert(adminTargetReq, '運営管理画面でサクセス研究社への制作リクエストが一覧に表示されること');
assert.strictEqual(adminTargetReq.store_name, '那須ミッドシティホテル', '発注元店舗が那須ミッドシティホテルであること');
console.log(`  ✅ 運営管理画面で発注リクエスト受信確認 (発注元: ${adminTargetReq.store_name} ➔ 対象: ${adminTargetReq.target_spot})`);

// 運営側で Google Flow 制作動画を登録し、両社へサンプル配信
const adminProjects = adminVideoStore.data.projects;
const adminTargetProj = adminProjects.find(p => p.target_spot === 'サクセス研究社');
assert(adminTargetProj, '運営管理画面でサクセス研究社のプロジェクトが確認できること');

adminTargetProj.status = 'ダブル承認待ち';
adminTargetProj.production_mode = 'Google Flow';
adminTargetProj.video_url = '../assets/karino-milk-reference-web.mp4';
adminTargetProj.is_demo_delivery = true; // SAMPLE透かし
adminTargetProj.caption = '【那須ミッドシティホテル × サクセス研究社】\n公式キャラクター狩野みるくがサクセス研究社をご紹介！';
adminTargetProj.hashtags = '#サクセス研究社 #ご縁ガール #狩野みるく #那須塩原';
adminTargetProj.partner_approved = false;
adminTargetProj.spot_approved = false;
adminVideoStore.save(adminVideoStore.data);
console.log('  ✅ Google Flowで制作された動画が登録され、キャプション・ハッシュタグと共にサンプル配信開始');

// -------------------------------------------------------------
// 【テストステップ 6】相互承認（ダブル承認）完全結合テスト
// -------------------------------------------------------------
console.log('\n--- 【Step 6】相互承認（ダブル承認）フロー検証 ---');

// 6.1 紹介先企業（サクセス研究社: spot/）による事前確認・公開承認
const envSpot = createMockEnvironment();
const spotCode = fs.readFileSync(path.join(__dirname, '..', 'spot', 'spot.js'), 'utf8');
vm.runInNewContext(spotCode, envSpot);

// サクセス研究社として承認実行
envSpot.approveSpotVideo(adminTargetProj.project_id);

const spotCheckedDb = JSON.parse(mockLocalStorage.getItem('goen_girl_video_production_db_v1'));
const spotCheckedProj = spotCheckedDb.projects.find(p => p.project_id === adminTargetProj.project_id);
assert.strictEqual(spotCheckedProj.spot_approved, true, '紹介企業（サクセス研究社）の承認フラグがONになること');
assert.strictEqual(spotCheckedProj.status, '依頼元店舗の承認待ち', '片方のみ承認時は納品完了にならず、依頼元承認待ちであること');
console.log('  ✅ 紹介先企業（サクセス研究社）の動画確認・公開承認完了（依頼元承認待ちへ）');

// 6.2 参加企業（那須ミッドシティホテル: partner/）による確認・受取承認
envPartner.approveVideoFromPartner(adminTargetProj.project_id);

const finalDb = JSON.parse(mockLocalStorage.getItem('goen_girl_video_production_db_v1'));
const finalProj = finalDb.projects.find(p => p.project_id === adminTargetProj.project_id);

assert.strictEqual(finalProj.partner_approved, true, '参加企業（那須ミッドシティホテル）の承認フラグがONになること');
assert.strictEqual(finalProj.spot_approved, true, '紹介企業の承認フラグも保持されていること');
assert.strictEqual(finalProj.status, '納品済み', '両社の承認が揃った瞬間にステータスが「納品済み」に昇格すること');
assert.strictEqual(finalProj.is_demo_delivery, false, '正式納品版となりSAMPLE透かしが解除されていること');
console.log('  ✅ 参加企業（那須ミッドシティホテル）の承認完了 ➔ 両社合意により【正式納品（透かし解除）】達成！');

console.log('\n================================================================');
console.log('🎉 Google Flow制作＆ダブル承認（相互承認）安全納品システム ALL PASS！');
console.log('================================================================');
