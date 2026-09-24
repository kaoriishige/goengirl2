/**
 * 招待URL → 紹介先本人登録 → 素材・許諾 → 運営承認 → 掲載停止の全体フロー検証
 */
const http = require('node:http');
const server = require('../server/server.js');

const BASE_URL = 'http://localhost:8090';

function request(method, endpoint, body, token) {
  return new Promise((resolve, reject) => {
    const req = http.request(new URL(BASE_URL + endpoint), {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }
    }, res => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        let data = {};
        try { data = JSON.parse(raw); } catch (_) { data = { raw }; }
        resolve({ status: res.statusCode, data });
      });
    });
    req.on('error', reject);
    if (body !== undefined) req.write(JSON.stringify(body));
    req.end();
  });
}

function upload(endpoint, token) {
  return new Promise((resolve, reject) => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);
    const req = http.request(new URL(BASE_URL + endpoint), {
      method: 'POST',
      headers: {
        'Content-Type': 'image/png',
        'X-Filename': 'official-photo.png',
        'X-Asset-Caption': encodeURIComponent('施設の正面外観と入口'),
        Authorization: `Bearer ${token}`
      }
    }, res => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(raw) }));
    });
    req.on('error', reject);
    req.write(png);
    req.end();
  });
}

function uploadProductionRequestAsset(requestId, token, caption) {
  return new Promise((resolve, reject) => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);
    const req = http.request(new URL(`${BASE_URL}/api/video-production-requests/${encodeURIComponent(requestId)}/assets`), {
      method: 'POST',
      headers: { 'Content-Type': 'image/png', 'X-Filename': 'hotel-photo.png', 'X-Asset-Caption': encodeURIComponent(caption), Authorization: `Bearer ${token}` }
    }, res => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(raw) }));
    });
    req.on('error', reject); req.write(png); req.end();
  });
}

async function run() {
  const failures = [];
  const assert = (condition, label) => {
    if (condition) console.log(`✅ ${label}`);
    else { console.error(`❌ ${label}`); failures.push(label); }
  };

  try {
    if (!server.listening) {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(8090, () => {
          server.off('error', reject);
          resolve();
        });
      });
    }
    const storeLogin = await request('POST', '/api/auth/login', { username: 'hotel_c001', password: 'c001_secret_2026' });
    const adminLogin = await request('POST', '/api/auth/login', { username: 'admin', password: 'admin_secret_2026' });
    assert(storeLogin.status === 200 && adminLogin.status === 200, '紹介元店舗・運営がログインできる');

    const participantProfile = await request('PUT', '/api/partner/network-profile', {
      name: '那須ミッドシティホテル', address: '栃木県那須塩原市方京1-1-10', category: 'ホテル・旅館',
      experience: '駅から近く、宿泊のお客様が地域を回遊する拠点です', listing_consent: true
    }, storeLogin.data.token);
    const profileBeforeUpload = await request('GET', '/api/partner/network-profile', undefined, storeLogin.data.token);
    const participantAsset = profileBeforeUpload.data.assets.length < 10
      ? await upload('/api/partner/network-profile/assets', storeLogin.data.token)
      : { status: 201 };
    const participantProfileRead = await request('GET', '/api/partner/network-profile', undefined, storeLogin.data.token);
    const publicSpots = await request('GET', '/api/spots/public');
    assert(participantProfile.status === 200 && participantAsset.status === 201 && participantProfileRead.data.assets.length >= 1 && publicSpots.data.spots.some(spot => spot.spot_id === 'PARTNER_C001' && spot.category_type === 'PARTNER_STORE'), '参加企業・店舗が紹介情報と画像コメントを登録し、紹介先リストへ掲載される');

    const selfRequest = await request('POST', '/api/video-production-requests', {
      request_type: 'SELF', theme_title: '秋の朝食ビュッフェ', description: '地元野菜を使った朝食の魅力を伝えたい'
    }, storeLogin.data.token);
    assert(selfRequest.status === 201 && selfRequest.data.request_id, '紹介元が自店動画の制作依頼を運営キューへ作成できる');
    let requestAssetsUploaded = true;
    const requestAssetIds = [];
    for (const caption of ['朝食会場の全景', '地元野菜の料理', '明るい客室']) {
      const requestAsset = await uploadProductionRequestAsset(selfRequest.data.request_id, storeLogin.data.token, caption);
      requestAssetsUploaded = requestAssetsUploaded && requestAsset.status === 201;
      requestAssetIds.push(requestAsset.data.asset_id);
    }
    const adminRequests = await request('GET', '/api/video-production-requests', undefined, adminLogin.data.token);
    assert(requestAssetsUploaded && adminRequests.data.requests.some(item => item.request_id === selfRequest.data.request_id && item.status === 'SUBMITTED' && item.asset_count === 3), '画像ごとの内容付きで運営の制作依頼キューへ提出される');
    const removedRequestAsset = await request('DELETE', `/api/video-production-requests/${encodeURIComponent(selfRequest.data.request_id)}/assets/${encodeURIComponent(requestAssetIds[0])}`, undefined, storeLogin.data.token);
    const requestsAfterRemove = await request('GET', '/api/video-production-requests', undefined, storeLogin.data.token);
    assert(removedRequestAsset.status === 200 && requestsAfterRemove.data.requests.some(item => item.request_id === selfRequest.data.request_id && item.asset_count === 2 && item.status === 'WAITING_FOR_ASSETS'), '紹介元が制作開始前の誤った画像を削除できる');

    const invitationWithoutVisitConfirmation = await request('POST', '/api/network/invitations', { recipient_note: '受入テスト用' }, storeLogin.data.token);
    assert(invitationWithoutVisitConfirmation.status === 400, '来店・利用先である必須確認なしでは紹介先招待を発行できない');

    const invitation = await request('POST', '/api/network/invitations', {
      recipient_note: '受入テスト用',
      recipient_customer_visit_confirmed: true
    }, storeLogin.data.token);
    const inviteToken = invitation.data.invite_token;
    assert(invitation.status === 201 && inviteToken, '紹介元は先方データなしで招待URLを発行できる');

    const verify = await request('POST', '/api/spot-portal/invitation/verify', { invite_token: inviteToken });
    assert(verify.status === 200 && verify.data.invitation.source_store_id === 'C001', '紹介先は招待URLで推薦元を確認できる');

    const registered = await request('POST', '/api/spot-portal/register', {
      invite_token: inviteToken,
      name: `[TEST] 招待登録施設 ${Date.now()}`,
      address: '栃木県那須塩原市テスト町1-2-3',
      category: '観光施設',
      experience: '招待URLから本人が登録した公式の見どころ',
      contact_person_name: '登録担当者',
      contact_person_role: '支配人',
      contact_email: 'invited-test@example.com'
    });
    const manageToken = registered.data.management_token;
    const spotId = registered.data.spot_id;
    assert(registered.status === 201 && manageToken && spotId, '紹介先本人が自施設を登録し管理URLを取得できる');

    const profile = await request('POST', '/api/spot-portal/profile', { token: manageToken });
    assert(profile.status === 200 && profile.data.private_info.contact_email === 'invited-test@example.com', '紹介先本人だけが自分の非公開連絡先を確認できる');

    const assetUpload = await upload(`/api/spot-portal/upload-asset?token=${encodeURIComponent(manageToken)}`, manageToken);
    assert(assetUpload.status === 201 && assetUpload.data.asset_id, '紹介先本人が公式写真を安全に登録できる');

    // 最大10枚: 初回の1枚に加え9枚までは受け付け、11枚目は確実に遮断する。
    let imageLimitAccepted = true;
    for (let index = 0; index < 9; index += 1) {
      const additional = await upload(`/api/spot-portal/upload-asset?token=${encodeURIComponent(manageToken)}`, manageToken);
      imageLimitAccepted = imageLimitAccepted && additional.status === 201;
    }
    const overLimit = await upload(`/api/spot-portal/upload-asset?token=${encodeURIComponent(manageToken)}`, manageToken);
    assert(imageLimitAccepted && overLimit.status === 409, '公式写真は10枚まで登録でき、11枚目は遮断される');

    const consent = await request('POST', '/api/spot-portal/consent', {
      token: manageToken,
      action: 'CONSENT',
      permission_type: 'COMMON',
      granter_name: '登録担当者',
      granter_role: '支配人',
      allowed_sns: ['instagram']
    });
    assert(consent.status === 200, '紹介先本人がネットワーク共通許諾を登録できる');

    const operations = await request('GET', '/api/admin/network-operations', undefined, adminLogin.data.token);
    const queuedAsset = operations.data.pending_assets.find(asset => asset.asset_id === assetUpload.data.asset_id);
    assert(operations.status === 200 && queuedAsset && queuedAsset.caption === '施設の正面外観と入口', '運営ページに画像内容付きの素材確認キューが表示される');

    const approved = await request('POST', `/api/admin/assets/${encodeURIComponent(assetUpload.data.asset_id)}/approve`, {}, adminLogin.data.token);
    assert(approved.status === 200 && approved.data.video_job_ids.length > 0, '運営が公式素材を承認し動画制作キューへ自動登録できる');

    const jobs = await request('GET', '/api/admin/network-operations', undefined, adminLogin.data.token);
    const videoJob = jobs.data.video_jobs.find(job => job.spot_id === spotId && job.status === 'READY_FOR_SCRIPT');
    assert(videoJob, '運用管理ページに動画制作待ちが表示される');

    const preview = await request('POST', `/api/admin/video-jobs/${encodeURIComponent(videoJob.job_id)}/preview`, { preview_url: 'https://example.com/preview.mp4' }, adminLogin.data.token);
    assert(preview.status === 200, '完成動画を紹介先の確認待ちへ送れる');

    const reviewProfile = await request('POST', '/api/spot-portal/profile', { token: manageToken });
    assert(reviewProfile.status === 200 && reviewProfile.data.video_reviews.some(job => job.job_id === videoJob.job_id && job.status === 'AWAITING_SPOT_REVIEW'), '紹介先マイページで完成動画を確認できる');

    const approval = await request('POST', '/api/spot-portal/video-review/decision', { token: manageToken, job_id: videoJob.job_id, action: 'APPROVE' });
    assert(approval.status === 200 && approval.data.status === 'APPROVED_FOR_PUBLICATION', '紹介先自身が公開可を登録できる');

    const published = await request('POST', `/api/admin/video-jobs/${encodeURIComponent(videoJob.job_id)}/published`, { sns_post_url: 'https://example.com/posted-video' }, adminLogin.data.token);
    assert(published.status === 200, '紹介先が公開可にした動画だけをSNS公開済みに記録できる');

    const publicList = await request('GET', '/api/spots/public');
    const activeSpot = publicList.data.spots.find(spot => spot.spot_id === spotId);
    assert(activeSpot && activeSpot.is_video_ready && activeSpot.network_status === 'ACTIVE', '許諾・素材承認後に全店舗の紹介先リストへ掲載される');

    const paused = await request('POST', '/api/spot-portal/publication', { token: manageToken, action: 'PAUSE' });
    assert(paused.status === 200 && paused.data.network_status === 'PAUSED', '紹介先本人が新規動画への利用を即時停止できる');

    const afterPause = await request('GET', `/api/spots/${spotId}/public`);
    assert(afterPause.status === 200 && afterPause.data.spot.is_video_ready === false, '掲載停止後は動画制作候補から外れる');
    const stoppedJobs = await request('GET', '/api/admin/network-operations', undefined, adminLogin.data.token);
    assert(!stoppedJobs.data.video_jobs.some(job => job.spot_id === spotId), '掲載停止後は未着手の動画制作キューからも外れる');
    assert(stoppedJobs.data.published_jobs.some(job => job.job_id === videoJob.job_id), '掲載停止後もすでにSNS公開済みの動画は停止対象にしない');
  } finally {
    server.close();
  }

  if (failures.length) process.exitCode = 1;
  else console.log('\n✅ 招待URLから掲載停止までの全体フローが成功しました');
}

run().catch(error => {
  console.error(error);
  server.close();
  process.exitCode = 1;
});
