/**
 * 参加企業・店舗自身を、全国の紹介先企業・店舗リストへ掲載する画面。
 * ログイン時は本人のAPIへ更新し、ログイン前はブラウザ内だけのテストとして確認できる。
 * 画像には1枚ずつ紹介コメントを必須にする。
 */

let partnerListingFiles = [];
let partnerListingDemoMode = false;
const PARTNER_LISTING_DEMO_STORAGE_KEY = 'goen_partner_self_listing_demo_v1';
const partnerListingDemoPreviewUrls = {};
const partnerListingSelectedPreviewUrls = new Map();

function listingEscape(value) {
  return String(value || '').replace(/[&<>'"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[ch]));
}

function getPartnerListingDemo() {
  try {
    const saved = JSON.parse(localStorage.getItem(PARTNER_LISTING_DEMO_STORAGE_KEY) || '{}');
    return { profile: saved.profile || {}, assets: Array.isArray(saved.assets) ? saved.assets : [] };
  } catch (_) {
    return { profile: {}, assets: [] };
  }
}

function savePartnerListingDemo(data) {
  localStorage.setItem(PARTNER_LISTING_DEMO_STORAGE_KEY, JSON.stringify(data));
}

function clearPartnerListingDemo() {
  localStorage.removeItem(PARTNER_LISTING_DEMO_STORAGE_KEY);
  Object.values(partnerListingDemoPreviewUrls).forEach(url => URL.revokeObjectURL(url));
  Object.keys(partnerListingDemoPreviewUrls).forEach(key => delete partnerListingDemoPreviewUrls[key]);
  partnerListingSelectedPreviewUrls.forEach(url => URL.revokeObjectURL(url));
  partnerListingSelectedPreviewUrls.clear();
  partnerListingFiles = [];
  renderPartnerSelfNetworkListing();
}

async function renderPartnerSelfNetworkListing() {
  const container = document.getElementById('partner-self-network-listing-container');
  if (!container) return;
  container.innerHTML = '<div class="card"><p>自店舗の紹介情報を読み込み中…</p></div>';
  let result;
  try {
    result = await window.goenApi.getPartnerNetworkProfile();
  } catch (_) {
    result = { ok: false };
  }
  partnerListingDemoMode = !result.ok;
  const demo = partnerListingDemoMode ? getPartnerListingDemo() : null;
  const profile = partnerListingDemoMode ? demo.profile : (result.data.profile || {});
  const fallback = window.partnerStore ? window.partnerStore.getCurrentShop().info : {};
  const assets = partnerListingDemoMode ? demo.assets : (result.data.assets || []);
  const remaining = Math.max(0, 10 - assets.length);
  container.innerHTML = `
    <div class="card">
      <div class="card-header"><div><h2 class="card-title">🏪 自店を紹介先企業・店舗リストへ掲載</h2>
        <p class="card-subtitle">ご縁ガール参加企業・店舗は、他の参加企業・店舗から紹介される候補として掲載します。紹介文と画像ごとのコメントを登録してください。</p></div></div>
      <div class="alert-box ${partnerListingDemoMode ? 'alert-warning' : 'alert-info'}" style="margin-bottom:18px; font-size:13px;">
        ${partnerListingDemoMode
          ? '<strong>🧪 テストモード（ログイン不要）：</strong>入力・画像最大10枚・画像ごとのコメント・保存後の表示を、このブラウザ内だけで確認できます。<strong>実際の紹介先企業・店舗リストには登録されません。</strong>'
          : '<strong>掲載のしくみ：</strong>保存すると、紹介先企業・店舗リストに「ご縁ガール参加企業・店舗」として表示されます。ほかの参加店舗が紹介動画の候補として選べます。画像は最大10枚、画像ごとに動画で伝えたい内容を入力します。'}
      </div>
      <form id="partner-self-listing-form">
        <div class="form-group"><label class="form-label">企業・店舗名 <span class="req">必須</span></label><input class="form-input" id="listing-name" required value="${listingEscape(profile.name || fallback.name)}"></div>
        <div class="form-group"><label class="form-label">業種 <span class="req">必須</span></label><input class="form-input" id="listing-category" required value="${listingEscape(profile.category || fallback.industry)}" placeholder="例：ホテル・旅館"></div>
        <div class="form-group"><label class="form-label">住所 <span class="req">必須</span></label><input class="form-input" id="listing-address" required value="${listingEscape(profile.address || fallback.address)}"></div>
        <div style="background: #f0f7ff; border: 2px solid #0052cc; border-radius: 10px; padding: 16px; margin: 16px 0;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:6px;">
            <strong style="color: #0747a6; font-size: 14.5px;">🌐 自社の公式情報URL（HP・Googleマップ・SNS）</strong>
            <span style="font-size: 11px; background: #e3fcef; color: #006644; font-weight: 700; padding: 2px 8px; border-radius: 4px;">月4本動画のAI自動生成ソース</span>
          </div>
          <p style="font-size: 12px; color: #42526e; margin-bottom: 12px; line-height: 1.6;">
            自社のURLを一度入力しておくだけで、AIが最新の口コミ・旬の料理写真・イベント情報を自動抽出し、<strong>毎月2本の自社PRショート動画を完全自動で高品質に制作</strong>します。毎月の面倒な素材準備やネタ出しの手間はゼロです。
          </p>
          <div class="form-group" style="margin-bottom: 10px;">
            <label class="form-label" style="font-size: 12.5px; font-weight: 700;">📍 Googleマップ URL（推奨）</label>
            <input class="form-input" id="listing-google-maps" type="url" value="${listingEscape(profile.google_maps_url || '')}" placeholder="例: https://maps.app.goo.gl/...">
            <small style="color:#6b778c; font-size:11px;">※口コミ高評価や店舗写真が自動活用されます</small>
          </div>
          <div class="form-group" style="margin-bottom: 10px;">
            <label class="form-label" style="font-size: 12.5px; font-weight: 700;">📷 公式Instagram URL</label>
            <input class="form-input" id="listing-instagram" type="url" value="${listingEscape(profile.instagram_url || '')}" placeholder="例: https://www.instagram.com/店舗アカウント/">
            <small style="color:#6b778c; font-size:11px;">※最新の料理・風景写真や動画素材が自動活用されます</small>
          </div>
          <div class="form-group" style="margin-bottom: 10px;">
            <label class="form-label" style="font-size: 12.5px; font-weight: 700;">🌐 公式ホームページ URL</label>
            <input class="form-input" id="listing-url" type="url" value="${listingEscape(profile.official_url || '')}" placeholder="https://...">
          </div>
          <div class="form-group" style="margin-bottom: 10px;">
            <label class="form-label" style="font-size: 12.5px; font-weight: 700;">🐦 公式X (旧Twitter) URL（任意）</label>
            <input class="form-input" id="listing-x-url" type="url" value="${listingEscape(profile.x_url || '')}" placeholder="例: https://x.com/店舗アカウント">
          </div>
          <div class="form-group" style="margin-bottom: 10px;">
            <label class="form-label" style="font-size: 12.5px; font-weight: 700;">🎵 公式TikTok URL（任意）</label>
            <input class="form-input" id="listing-tiktok-url" type="url" value="${listingEscape(profile.tiktok_url || '')}" placeholder="例: https://www.tiktok.com/@店舗アカウント">
          </div>
          <div class="form-group" style="margin-bottom: 10px;">
            <label class="form-label" style="font-size: 12.5px; font-weight: 700;">📺 公式YouTube URL（任意）</label>
            <input class="form-input" id="listing-youtube-url" type="url" value="${listingEscape(profile.youtube_url || '')}" placeholder="例: https://www.youtube.com/@チャンネル名">
          </div>
          <div class="form-group" style="margin-bottom: 6px;">
            <label class="form-label" style="font-size: 12.5px; font-weight: 700;">🔗 その他WEBリンク（食べログ・Facebook等・任意）</label>
            <input class="form-input" id="listing-sns-other" type="url" value="${listingEscape(profile.sns_other_url || '')}" placeholder="例: 食べログ、ぐるなび、Facebook等のURL">
          </div>
        </div>

        <div class="form-group"><label class="form-label">他店から紹介してほしい内容（任意・空欄時はAI自動抽出）</label><textarea class="form-textarea" id="listing-experience" maxlength="1000" placeholder="例：駅から徒歩3分。朝食ビュッフェと客室からの眺めを紹介してほしい。（空欄の場合は上記URLからAIが自動抽出します）">${listingEscape(profile.experience || '')}</textarea></div>
        <div class="form-group"><label class="form-label">営業時間（任意）</label><input class="form-input" id="listing-hours" value="${listingEscape(profile.business_hours || '')}" placeholder="例：チェックイン 15:00〜"></div>
        <label style="display:flex; gap:10px; align-items:flex-start; margin:18px 0; padding:12px; border:1px solid #0052cc; background:#deebff; border-radius:8px; font-size:13px; line-height:1.6;"><input id="listing-consent" type="checkbox" required ${profile.listing_consent ? 'checked' : ''} style="margin-top:4px; transform:scale(1.2);"><span><strong>掲載および素材利用許可：</strong>自店舗の登録内容および各種URLに公開されている公式情報を、ご縁ガール参加企業・店舗ネットワークおよび月間紹介動画の制作・配信に利用することを許可します。</span></label>
        <button class="btn btn-primary" type="submit">${partnerListingDemoMode ? 'テスト保存する（このブラウザ内）' : '紹介先リストへ保存する'}</button>
        ${partnerListingDemoMode ? '<button class="btn btn-secondary" type="button" onclick="clearPartnerListingDemo()" style="margin-left:8px;">テスト入力を消す</button>' : ''}
        <p id="listing-save-status" style="display:none; margin:10px 0 0;"></p>
      </form>
    </div>
    <div class="card" style="margin-top:20px;">
      <h3 class="card-title">📸 （任意）自慢の画像を追加登録（${assets.length} / 10枚）</h3>
      <p style="font-size:13px;color:#6b778c;">※未登録でも上記のGoogleマップやInstagramからAIが自動選定します。特別に使いたい写真がある場合のみ追加してください。${partnerListingDemoMode ? ' テスト中の画像はブラウザ内の表示確認用で、サーバーへは送信されません。' : ''}</p>
      ${assets.length ? `<div style="margin:12px 0;">${assets.map((asset, index) => `<div style="padding:10px;border-bottom:1px solid #dfe1e6;font-size:13px;display:flex;justify-content:space-between;gap:12px;"><div style="display:flex;gap:10px;"><img class="listing-asset-image" data-asset-id="${listingEscape(asset.asset_id)}" alt="${listingEscape(asset.original_name)}" style="display:none;width:88px;height:66px;object-fit:cover;border:1px solid #dfe1e6;border-radius:5px;"><div><strong>${index + 1}. ${listingEscape(asset.original_name)}</strong><br><span style="color:#42526e;">${listingEscape(asset.caption)}</span></div></div><button type="button" class="btn btn-secondary listing-remove-asset" data-asset-id="${listingEscape(asset.asset_id)}" style="height:32px;white-space:nowrap;">削除</button></div>`).join('')}</div>` : '<p style="font-size:13px;color:#6b778c;">まだ画像はありません（URLから自動選定されます）。</p>'}
      <div id="listing-upload-area" ${remaining ? '' : 'style="display:none"'}>
        <input id="listing-image-input" type="file" accept="image/jpeg,image/png,image/webp" multiple ${remaining ? '' : 'disabled'}>
        <small style="display:block;margin-top:6px;color:#6b778c;">残り${remaining}枚。特に動画で使いたい自慢の写真があれば選択してください。</small>
        <div id="listing-new-image-comments" style="margin-top:12px;"></div>
        <button id="listing-upload-button" type="button" class="btn btn-secondary" style="display:none; margin-top:12px;">画像を追加する</button>
      </div>
      <p id="listing-upload-status" style="display:none; margin:10px 0 0;"></p>
    </div>`;

  document.getElementById('partner-self-listing-form').addEventListener('submit', savePartnerSelfListing);
  const input = document.getElementById('listing-image-input');
  if (input) input.addEventListener('change', () => selectPartnerListingImages(remaining));
  const uploadButton = document.getElementById('listing-upload-button');
  if (uploadButton) uploadButton.addEventListener('click', uploadPartnerListingImages);
  container.querySelectorAll('.listing-remove-asset').forEach(button => {
    button.addEventListener('click', () => removePartnerListingImage(button.dataset.assetId));
  });
  container.querySelectorAll('.listing-asset-image').forEach(image => loadPartnerListingImagePreview(image));
}

async function loadPartnerListingImagePreview(image) {
  const assetId = image.dataset.assetId;
  if (!assetId) return;
  if (partnerListingDemoMode && partnerListingDemoPreviewUrls[assetId]) {
    image.src = partnerListingDemoPreviewUrls[assetId];
    image.style.display = 'block';
    return;
  }
  if (partnerListingDemoMode || !window.goenApi?.getPartnerNetworkProfileAssetImage) return;
  const result = await window.goenApi.getPartnerNetworkProfileAssetImage(assetId);
  if (result.ok) {
    image.src = result.data.url;
    image.style.display = 'block';
  }
}

async function savePartnerSelfListing(event) {
  event.preventDefault();
  const status = document.getElementById('listing-save-status');
  status.style.display = 'block'; status.style.color = '#42526e'; status.textContent = '保存しています…';
  const profile = {
    name: document.getElementById('listing-name').value.trim(),
    category: document.getElementById('listing-category').value.trim(),
    address: document.getElementById('listing-address').value.trim(),
    official_url: document.getElementById('listing-url')?.value.trim() || '',
    google_maps_url: document.getElementById('listing-google-maps')?.value.trim() || '',
    instagram_url: document.getElementById('listing-instagram')?.value.trim() || '',
    x_url: document.getElementById('listing-x-url')?.value.trim() || '',
    tiktok_url: document.getElementById('listing-tiktok-url')?.value.trim() || '',
    youtube_url: document.getElementById('listing-youtube-url')?.value.trim() || '',
    sns_other_url: document.getElementById('listing-sns-other')?.value.trim() || '',
    experience: document.getElementById('listing-experience')?.value.trim() || '(公式URL・SNSよりAI自動抽出)',
    business_hours: document.getElementById('listing-hours')?.value.trim() || '',
    listing_consent: document.getElementById('listing-consent').checked
  };
  if (partnerListingDemoMode) {
    const demo = getPartnerListingDemo();
    demo.profile = profile;
    savePartnerListingDemo(demo);
    status.style.color = '#00875a';
    status.textContent = 'テスト保存しました。このブラウザ内で表示を確認できます。ログイン後に実際の紹介先リストへ登録します。';
    return;
  }
  const result = await window.goenApi.savePartnerNetworkProfile(profile);
  status.style.color = result.ok ? '#00875a' : '#de350b';
  status.textContent = result.ok ? '保存しました。紹介先企業・店舗リストへ掲載されています。' : `保存できません：${result.error}`;
}

function selectPartnerListingImages(remaining) {
  const input = document.getElementById('listing-image-input');
  const files = Array.from(input.files || []);
  if (files.length > remaining) { alert(`追加できる画像は残り${remaining}枚です。`); input.value = ''; return; }
  partnerListingSelectedPreviewUrls.forEach(url => URL.revokeObjectURL(url));
  partnerListingSelectedPreviewUrls.clear();
  partnerListingFiles = files;
  renderPartnerListingSelectedImages();
}

function renderPartnerListingSelectedImages(captions = []) {
  const container = document.getElementById('listing-new-image-comments');
  if (!container) return;
  const existingCaptions = partnerListingFiles.map((_, index) => captions[index] ?? document.querySelector(`.listing-image-caption[data-index="${index}"]`)?.value ?? '');
  container.innerHTML = partnerListingFiles.map((file, index) => {
    let previewUrl = partnerListingSelectedPreviewUrls.get(file);
    if (!previewUrl) {
      previewUrl = URL.createObjectURL(file);
      partnerListingSelectedPreviewUrls.set(file, previewUrl);
    }
    return `<div class="form-group" style="padding:10px;border:1px solid #dfe1e6;border-radius:8px;margin-bottom:10px;"><div style="display:flex;gap:10px;align-items:flex-start;"><img src="${previewUrl}" alt="${listingEscape(file.name)}" style="width:96px;height:72px;object-fit:cover;border:1px solid #dfe1e6;border-radius:5px;"><div style="flex:1;"><div style="display:flex;justify-content:space-between;gap:8px;"><strong style="font-size:13px;">${listingEscape(file.name)}</strong><button type="button" class="btn btn-secondary listing-remove-selected-image" data-index="${index}" style="padding:4px 8px;font-size:11px;white-space:nowrap;">この画像を削除</button></div><label class="form-label" style="margin-top:8px;">この画像で紹介したい内容 <span class="req">必須</span></label><textarea class="form-textarea listing-image-caption" data-index="${index}" maxlength="300" required placeholder="例：朝食ビュッフェの地元食材と明るい会場の雰囲気">${listingEscape(existingCaptions[index])}</textarea></div></div></div>`;
  }).join('');
  container.querySelectorAll('.listing-remove-selected-image').forEach(button => {
    button.addEventListener('click', () => removePartnerListingSelectedImage(Number(button.dataset.index)));
  });
  document.getElementById('listing-upload-button').style.display = partnerListingFiles.length ? 'inline-flex' : 'none';
}

function removePartnerListingSelectedImage(index) {
  const captions = partnerListingFiles.map((_, itemIndex) => document.querySelector(`.listing-image-caption[data-index="${itemIndex}"]`)?.value || '');
  const [removedFile] = partnerListingFiles.splice(index, 1);
  const previewUrl = partnerListingSelectedPreviewUrls.get(removedFile);
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  partnerListingSelectedPreviewUrls.delete(removedFile);
  captions.splice(index, 1);
  const input = document.getElementById('listing-image-input');
  if (input) input.value = '';
  renderPartnerListingSelectedImages(captions);
}

async function uploadPartnerListingImages() {
  const captions = Array.from(document.querySelectorAll('.listing-image-caption')).map(item => item.value.trim());
  if (captions.length !== partnerListingFiles.length || captions.some(caption => !caption)) { alert('すべての画像に紹介コメントを入力してください。'); return; }
  const status = document.getElementById('listing-upload-status');
  status.style.display = 'block'; status.style.color = '#42526e';
  if (partnerListingDemoMode) {
    const demo = getPartnerListingDemo();
    partnerListingFiles.forEach((file, index) => {
      const assetId = `DEMO_${Date.now()}_${index}`;
      demo.assets.push({
        asset_id: assetId,
        original_name: file.name,
        mime_type: file.type,
        file_size: file.size,
        caption: captions[index],
        created_at: new Date().toISOString()
      });
      partnerListingDemoPreviewUrls[assetId] = URL.createObjectURL(file);
    });
    savePartnerListingDemo(demo);
    partnerListingSelectedPreviewUrls.forEach(url => URL.revokeObjectURL(url));
    partnerListingSelectedPreviewUrls.clear();
    partnerListingFiles = [];
    status.style.color = '#00875a';
    status.textContent = 'テスト画像と紹介コメントを保存しました。実ファイルはサーバーへ送信していません。';
    setTimeout(renderPartnerSelfNetworkListing, 500);
    return;
  }
  for (let index = 0; index < partnerListingFiles.length; index += 1) {
    status.textContent = `${index + 1} / ${partnerListingFiles.length} 枚を登録しています…`;
    const result = await window.goenApi.uploadPartnerNetworkProfileAsset(partnerListingFiles[index], captions[index]);
    if (!result.ok) { status.style.color = '#de350b'; status.textContent = `登録できません：${result.error}`; return; }
  }
  partnerListingFiles = [];
  partnerListingSelectedPreviewUrls.forEach(url => URL.revokeObjectURL(url));
  partnerListingSelectedPreviewUrls.clear();
  status.style.color = '#00875a'; status.textContent = '画像と紹介コメントを登録しました。';
  setTimeout(renderPartnerSelfNetworkListing, 500);
}

async function removePartnerListingImage(assetId) {
  if (!assetId || !confirm('この画像と紹介コメントを削除しますか？')) return;
  if (partnerListingDemoMode) {
    const demo = getPartnerListingDemo();
    demo.assets = demo.assets.filter(asset => asset.asset_id !== assetId);
    savePartnerListingDemo(demo);
    if (partnerListingDemoPreviewUrls[assetId]) {
      URL.revokeObjectURL(partnerListingDemoPreviewUrls[assetId]);
      delete partnerListingDemoPreviewUrls[assetId];
    }
    renderPartnerSelfNetworkListing();
    return;
  }
  const result = await window.goenApi.deletePartnerNetworkProfileAsset(assetId);
  if (!result.ok) { alert(`削除できません：${result.error}`); return; }
  renderPartnerSelfNetworkListing();
}

window.renderPartnerSelfNetworkListing = renderPartnerSelfNetworkListing;
window.clearPartnerListingDemo = clearPartnerListingDemo;
