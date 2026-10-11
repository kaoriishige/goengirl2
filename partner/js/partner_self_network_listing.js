/**
 * 参加企業・店舗自身を、全国の紹介先企業・店舗リストへ掲載する画面。
 * 公式ホームページ、Googleマップ、SNSのURLを入力するだけで、AIが旬の写真や情報を自動連携します。
 */

let partnerListingDemoMode = false;
const PARTNER_LISTING_DEMO_STORAGE_KEY = 'goen_partner_self_listing_demo_v1';

function listingEscape(value) {
  return String(value || '').replace(/[&<>'"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[ch]));
}

function getPartnerListingDemo() {
  try {
    const saved = JSON.parse(localStorage.getItem(PARTNER_LISTING_DEMO_STORAGE_KEY) || '{}');
    return { profile: saved.profile || {} };
  } catch (_) {
    return { profile: {} };
  }
}

function savePartnerListingDemo(data) {
  localStorage.setItem(PARTNER_LISTING_DEMO_STORAGE_KEY, JSON.stringify(data));
}

function clearPartnerListingDemo() {
  localStorage.removeItem(PARTNER_LISTING_DEMO_STORAGE_KEY);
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
  const profile = partnerListingDemoMode ? demo.profile : (result.data?.profile || {});
  const fallback = window.partnerStore ? window.partnerStore.getCurrentShop().info : {};

  container.innerHTML = `
    <div class="card">
      <div class="card-header"><div><h2 class="card-title">🏪 自店を紹介先企業・店舗リストへ掲載</h2>
        <p class="card-subtitle">自社の公式ホームページ・Googleマップ・SNSのURLを登録するだけで、AIが旬の写真や口コミを自動抽出し、全国の参加店舗から紹介される候補として掲載されます。</p></div></div>
      <div class="alert-box ${partnerListingDemoMode ? 'alert-warning' : 'alert-info'}" style="margin-bottom:18px; font-size:13px; line-height:1.6;">
        ${partnerListingDemoMode
          ? '<strong>🧪 テストモード（ログイン不要）：</strong>入力した公式URL情報と保存後の表示を、このブラウザ内だけで確認できます。<strong>画像撮影やファイルアップロードの手間は一切不要です。</strong>'
          : '<strong>掲載のしくみ（写真・画像入力は不要）：</strong>保存すると、紹介先企業・店舗リストに「ご縁ガール参加企業・店舗」として表示されます。ほかの参加店舗が紹介動画の候補として選べ、URL内の公開情報をもとにAIが自動で魅力的なショート動画を制作します。'}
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
            自社のURLを一度入力しておくだけで、AIが最新の口コミ・旬の料理写真・イベント情報を自動抽出し、<strong>毎月2本の自社PRショート動画を完全自動で高品質に制作</strong>します。画像の撮影やファイルアップロードの手間はゼロです。
          </p>
          <div class="form-group" style="margin-bottom: 10px;">
            <label class="form-label" style="font-size: 12.5px; font-weight: 700;">📍 Googleマップ URL（推奨）</label>
            <input class="form-input" id="listing-google-maps" type="url" value="${listingEscape(profile.google_maps_url || '')}" placeholder="例: https://maps.app.goo.gl/...">
            <small style="color:#6b778c; font-size:11px;">※口コミ高評価や店舗写真がAIにより自動活用されます（写真入力不要）</small>
          </div>
          <div class="form-group" style="margin-bottom: 10px;">
            <label class="form-label" style="font-size: 12.5px; font-weight: 700;">📷 公式Instagram URL</label>
            <input class="form-input" id="listing-instagram" type="url" value="${listingEscape(profile.instagram_url || '')}" placeholder="例: https://www.instagram.com/店舗アカウント/">
            <small style="color:#6b778c; font-size:11px;">※最新の料理・風景写真やリール動画素材がAIにより自動活用されます</small>
          </div>
          <div class="form-group" style="margin-bottom: 10px;">
            <label class="form-label" style="font-size: 12.5px; font-weight: 700;">🌐 公式ホームページ URL</label>
            <input class="form-input" id="listing-url" type="url" value="${listingEscape(profile.official_url || '')}" placeholder="https://...">
          </div>
          <div class="form-group" style="margin-bottom: 10px;">
            <label class="form-label" style="font-size: 12.5px; font-weight: 700;">🐦 公式X (旧Twitter) URL</label>
            <input class="form-input" id="listing-x-url" type="url" value="${listingEscape(profile.x_url || '')}" placeholder="例: https://x.com/店舗アカウント">
          </div>
          <div class="form-group" style="margin-bottom: 10px;">
            <label class="form-label" style="font-size: 12.5px; font-weight: 700;">🎵 公式TikTok URL</label>
            <input class="form-input" id="listing-tiktok-url" type="url" value="${listingEscape(profile.tiktok_url || '')}" placeholder="例: https://www.tiktok.com/@店舗アカウント">
          </div>
          <div class="form-group" style="margin-bottom: 10px;">
            <label class="form-label" style="font-size: 12.5px; font-weight: 700;">📺 公式YouTube URL</label>
            <input class="form-input" id="listing-youtube-url" type="url" value="${listingEscape(profile.youtube_url || '')}" placeholder="例: https://www.youtube.com/@チャンネル名">
          </div>
          <div class="form-group" style="margin-bottom: 6px;">
            <label class="form-label" style="font-size: 12.5px; font-weight: 700;">🔗 その他WEBリンク（食べログ・Facebook等）</label>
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
    </div>`;

  document.getElementById('partner-self-listing-form').addEventListener('submit', savePartnerSelfListing);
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
    status.textContent = 'テスト保存しました。公式URLからAIが動画素材を抽出します。ログイン後に実際の紹介先リストへ登録されます。';
    return;
  }
  const result = await window.goenApi.savePartnerNetworkProfile(profile);
  status.style.color = result.ok ? '#00875a' : '#de350b';
  status.textContent = result.ok ? '保存しました。紹介先企業・店舗リストへ掲載され、URLからAIが自動連携されます。' : `保存できません：${result.error}`;
}

window.renderPartnerSelfNetworkListing = renderPartnerSelfNetworkListing;
window.clearPartnerListingDemo = clearPartnerListingDemo;
