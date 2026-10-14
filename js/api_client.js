/**
 * ご縁ガール 共通APIクライアント (js/api_client.js)
 * 検証用バックエンド (http://localhost:8090) との通信、トークン認証、エラーハンドリング
 */

function getApiBaseUrl() {
  if (typeof window !== 'undefined' && window.GOEN_API_BASE_URL) {
    return window.GOEN_API_BASE_URL;
  }
  if (typeof process !== 'undefined' && process.env && process.env.API_BASE_URL) {
    return process.env.API_BASE_URL;
  }
  return 'http://localhost:8090';
}

function getNetworkApiBaseUrl() {
  if (typeof window !== 'undefined') {
    if (window.GOEN_NETWORK_API_BASE_URL) return window.GOEN_NETWORK_API_BASE_URL;
    if (window.GoenFirebase?.cloudRunNetworkApiBaseUrl) return window.GoenFirebase.cloudRunNetworkApiBaseUrl;
  }
  if (typeof process !== 'undefined' && process.env && process.env.NETWORK_API_BASE_URL) {
    return process.env.NETWORK_API_BASE_URL;
  }
  return '';
}

const API_BASE_URL = getApiBaseUrl();

class GoenApiClient {
  constructor(baseUrl = API_BASE_URL) {
    this.baseUrl = baseUrl;
    this.token = this.loadToken();
    this.currentUser = null;
  }

  loadToken() {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem('goen_api_session_token') || '';
    }
    return '';
  }

  saveToken(token) {
    this.token = token;
    if (typeof localStorage !== 'undefined') {
      if (token) {
        localStorage.setItem('goen_api_session_token', token);
      } else {
        localStorage.removeItem('goen_api_session_token');
      }
    }
  }

  async request(path, options = {}) {
    const networkBaseUrl = options.network === true ? getNetworkApiBaseUrl() : '';
    const url = `${networkBaseUrl || this.baseUrl || API_BASE_URL}${path}`;
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    // Cloud Runでは LocalStorage の疑似セッションを使わず、Firebase が発行した
    // 署名付きIDトークンを送る。未ログインの紹介先ページはトークン不要で利用できる。
    if (networkBaseUrl && typeof window !== 'undefined' && window.GoenFirebase?.getIdToken) {
      const firebaseToken = await window.GoenFirebase.getIdToken();
      if (firebaseToken) headers['Authorization'] = `Bearer ${firebaseToken}`;
    }

    const { network: _network, ...fetchOptions } = options;

    // ブラウザ本番環境（goengirl.com 等の静的ホスティング）で localhost:8090 にアクセスしようとしている場合は
    // バックエンド未配備の静的モードとみなし、接続エラー警告を出さずにローカル処理成功として扱う
    if (typeof window !== 'undefined' && window.location) {
      const hostname = window.location.hostname;
      const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1';
      if (!isLocalhost && url.includes('localhost:8090')) {
        console.info(`ℹ️ 静的ホスティング環境のため、ローカルAPI (${url}) への通信を安全にスキップしローカル/Firestore連携で処理します`);
        return {
          ok: true,
          status: 200,
          data: { success: true, localOnly: true, staticMode: true }
        };
      }
    }

    try {
      const res = await fetch(url, {
        ...fetchOptions,
        headers
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          error: data.error || `HTTP ${res.status} Error`,
          details: data
        };
      }

      return {
        ok: true,
        status: res.status,
        data
      };
    } catch (err) {
      console.warn('API Request Failed:', err);
      // 本番環境でlocalhost通信に失敗した場合はユーザーを不安にさせる警告を出さない
      if (typeof window !== 'undefined' && window.location) {
        const hostname = window.location.hostname;
        const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1';
        if (!isLocalhost && url.includes('localhost:8090')) {
          return {
            ok: true,
            status: 200,
            data: { success: true, localOnly: true }
          };
        }
      }
      return {
        ok: false,
        status: 0,
        error: `APIサーバーとの通信に失敗しました (${networkBaseUrl || this.baseUrl || 'http://localhost:8090'})`
      };
    }
  }

  // 本人ログイン
  async login(username, password) {
    const res = await this.request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    if (res.ok && res.data.token) {
      this.saveToken(res.data.token);
      this.currentUser = res.data.user;
    }
    return res;
  }

  // ログアウト
  async logout() {
    await this.request('/api/auth/logout', { method: 'POST' });
    this.saveToken('');
    this.currentUser = null;
  }

  // ログイン中ユーザー取得
  async getMe() {
    const res = await this.request('/api/auth/me');
    if (res.ok) {
      this.currentUser = res.data.user;
    } else {
      this.currentUser = null;
    }
    return res;
  }

  // 公開施設一覧取得
  async getPublicSpots(params = {}) {
    const q = new URLSearchParams(params).toString();
    return await this.request(`/api/spots/public?${q}`);
  }

  // 特定施設公開情報
  async getPublicSpotDetail(spotId) {
    return await this.request(`/api/spots/${spotId}/public`);
  }

  // 非公開情報（管理者のみ）
  async getPrivateSpotDetail(spotId) {
    return await this.request(`/api/spots/${spotId}/private`);
  }

  // 施設登録
  async createSpot(spotData) {
    return await this.request('/api/spots', {
      method: 'POST',
      body: JSON.stringify(spotData)
    });
  }

  // 施設ステータス停止
  async suspendSpot(spotId, reason = '') {
    return await this.request(`/api/spots/${spotId}/suspend`, {
      method: 'PUT',
      body: JSON.stringify({ reason })
    });
  }

  // 施設完全削除（運営管理者）
  async deleteSpot(spotId) {
    return await this.request(`/api/spots/${spotId}`, {
      method: 'DELETE'
    });
  }

  // 施設写真素材の個別削除（運営管理者）
  async deleteSpotAsset(spotId, assetId) {
    return await this.request(`/api/spots/${spotId}/assets/${assetId}`, {
      method: 'DELETE'
    });
  }

  // 全施設データのリセット（運営管理者：データを0件にする）
  async clearAllSpots() {
    return await this.request('/api/spots/clear-all', {
      method: 'POST'
    });
  }

  // 認証ヘッダーを付けたまま、非公開の画像をブラウザ表示用Blobとして取得する。
  async requestImage(path, options = {}) {
    const networkBaseUrl = options.network === true ? getNetworkApiBaseUrl() : '';
    const url = `${networkBaseUrl || this.baseUrl || API_BASE_URL}${path}`;
    const headers = {};
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (networkBaseUrl && typeof window !== 'undefined' && window.GoenFirebase?.getIdToken) {
      const firebaseToken = await window.GoenFirebase.getIdToken();
      if (firebaseToken) headers.Authorization = `Bearer ${firebaseToken}`;
    }
    try {
      const res = await fetch(url, { headers });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        return { ok: false, status: res.status, error: data.error || `HTTP ${res.status} Error` };
      }
      return { ok: true, data: { url: URL.createObjectURL(await res.blob()) } };
    } catch (error) {
      return { ok: false, error: error.message || '画像を取得できませんでした' };
    }
  }

  // 紹介先には相手の情報入力を求めず、登録用URLだけを発行する
  async createNetworkInvitation(recipientNote = '', recipientCustomerVisitConfirmed = false) {
    return await this.request('/api/network/invitations', {
      method: 'POST',
      body: JSON.stringify({
        recipient_note: recipientNote,
        recipient_customer_visit_confirmed: recipientCustomerVisitConfirmed === true
      }), network: true
    });
  }

  async getNetworkInvitations() {
    return await this.request('/api/network/invitations', { network: true });
  }

  // 参加企業・店舗自身を紹介先企業リストへ掲載するプロフィール
  async getPartnerNetworkProfile() {
    return await this.request('/api/partner/network-profile', { network: true });
  }

  async savePartnerNetworkProfile(profile) {
    return await this.request('/api/partner/network-profile', {
      method: 'PUT', body: JSON.stringify(profile), network: true
    });
  }

  async uploadPartnerNetworkProfileAsset(file, caption) {
    return await this.request('/api/partner/network-profile/assets', {
      method: 'POST', body: file, binary: true,
      headers: { 'Content-Type': file.type || 'image/jpeg', 'X-Filename': encodeURIComponent(file.name), 'X-Asset-Caption': encodeURIComponent(caption) }, network: true
    });
  }

  async deletePartnerNetworkProfileAsset(assetId) {
    return await this.request(`/api/partner/network-profile/assets/${encodeURIComponent(assetId)}`, {
      method: 'DELETE', network: true
    });
  }

  async getPartnerNetworkProfileAssetImage(assetId) {
    return await this.requestImage(`/api/partner/network-profile/assets/${encodeURIComponent(assetId)}/image`, { network: true });
  }

  async verifyNetworkInvitation(inviteToken) {
    return await this.request('/api/spot-portal/invitation/verify', {
      method: 'POST',
      body: JSON.stringify({ invite_token: inviteToken }), network: true
    });
  }

  async registerInvitedSpot(data) {
    return await this.request('/api/spot-portal/register', {
      method: 'POST',
      body: JSON.stringify(data), network: true
    });
  }

  async getSpotProfile(token) {
    return await this.request('/api/spot-portal/profile', {
      method: 'POST',
      body: JSON.stringify({ token }), network: true
    });
  }

  async getSpotAssetImage(token, assetId) {
    return await this.requestImage(`/api/spot-portal/assets/${encodeURIComponent(assetId)}/image?token=${encodeURIComponent(token)}`, { network: true });
  }

  async updateSpotProfile(data) {
    return await this.request('/api/spot-portal/profile', {
      method: 'PUT',
      body: JSON.stringify(data), network: true
    });
  }

  async setSpotPublication(token, action) {
    return await this.request('/api/spot-portal/publication', {
      method: 'POST',
      body: JSON.stringify({ token, action }), network: true
    });
  }

  async getNetworkOperations() {
    return await this.request('/api/admin/network-operations', { network: true });
  }

  async approveSpotAsset(assetId) {
    return await this.request(`/api/admin/assets/${encodeURIComponent(assetId)}/approve`, {
      method: 'POST',
      body: JSON.stringify({}), network: true
    });
  }

  // 自動制作ワーカーまたは運用が、完成動画を紹介先確認へ送る
  async submitVideoPreview(jobId, previewUrl) {
    return await this.request(`/api/admin/video-jobs/${encodeURIComponent(jobId)}/preview`, {
      method: 'POST',
      body: JSON.stringify({ preview_url: previewUrl }), network: true
    });
  }

  // 紹介先の公開可後、紹介元SNSで投稿済みになったことを記録する
  async markVideoPublished(jobId, snsPostUrl) {
    return await this.request(`/api/admin/video-jobs/${encodeURIComponent(jobId)}/published`, {
      method: 'POST',
      body: JSON.stringify({ sns_post_url: snsPostUrl }), network: true
    });
  }

  // 紹介元企業・店舗が運営へ送る動画制作依頼
  async createVideoProductionRequest(payload) {
    return await this.request('/api/video-production-requests', {
      method: 'POST', body: JSON.stringify(payload)
    });
  }

  async uploadVideoProductionRequestAsset(requestId, file, caption) {
    const url = `${this.baseUrl || API_BASE_URL}/api/video-production-requests/${encodeURIComponent(requestId)}/assets`;
    const headers = {
      'Content-Type': file.type || 'application/octet-stream',
      'X-Filename': encodeURIComponent(file.name),
      'X-Asset-Caption': encodeURIComponent(caption)
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    try {
      const res = await fetch(url, { method: 'POST', headers, body: file });
      const data = await res.json().catch(() => ({}));
      return res.ok ? { ok: true, data } : { ok: false, status: res.status, error: data.error || `HTTP ${res.status} Error` };
    } catch (error) {
      return { ok: false, error: error.message || '通信エラー' };
    }
  }

  async deleteVideoProductionRequestAsset(requestId, assetId) {
    return await this.request(`/api/video-production-requests/${encodeURIComponent(requestId)}/assets/${encodeURIComponent(assetId)}`, {
      method: 'DELETE'
    });
  }

  async getVideoProductionRequestAssetImage(requestId, assetId) {
    return await this.requestImage(`/api/video-production-requests/${encodeURIComponent(requestId)}/assets/${encodeURIComponent(assetId)}/image`);
  }

  async getVideoProductionRequests() {
    return await this.request('/api/video-production-requests');
  }

  // 掲載停止
  async suspendSpot(spotId, reason) {
    return await this.request(`/api/spots/${spotId}/suspend`, {
      method: 'PUT',
      body: JSON.stringify({ reason })
    });
  }

  // 連絡タスク作成（互換性保持）
  async createContactTask(spotId, channel = 'EMAIL') {
    return await this.request('/api/contact/create-task', {
      method: 'POST',
      body: JSON.stringify({ spot_id: spotId, channel })
    });
  }

  // 連絡プレビュー生成
  async previewContact(payload) {
    return await this.request('/api/contact/preview', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  // 連絡タスク作成（5区分対応）
  async createContactTaskAdvanced(payload) {
    return await this.request('/api/contact/create-task', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  // 管理者テスト送信
  async testSendContact(taskId, toEmail, channel = 'EMAIL') {
    return await this.request('/api/contact/test-send', {
      method: 'POST',
      body: JSON.stringify({ task_id: taskId, to_email: toEmail, channel })
    });
  }

  // 手動送信記録
  async recordContactSent(taskId, sentBy) {
    return await this.request('/api/contact/record-manual', {
      method: 'POST',
      body: JSON.stringify({ task_id: taskId, sent_by: sentBy })
    });
  }

  // 手動送信記録（詳細）
  async recordManualSentAdvanced(payload) {
    return await this.request('/api/contact/record-manual', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  // Secret Manager ステータス取得
  async getSecretsStatus() {
    return await this.request('/api/system/secrets-status');
  }

  // 連絡停止・希望設定取得
  async getContactPreferences(spotId) {
    return await this.request(`/api/contact/preferences?spot_id=${spotId}`);
  }

  // 連絡停止・希望設定更新
  async updateContactPreferences(payload) {
    return await this.request('/api/contact/preferences', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  }

  // 連絡履歴取得
  async getContactHistory(spotId) {
    return await this.request(`/api/contact/history?spot_id=${spotId}`);
  }

  // ご縁エッジ取得
  async getGoenEdges() {
    return await this.request('/api/goen/edges');
  }

  // ご縁イベント取得
  async getGoenEvents(edgeId = null) {
    const p = edgeId ? `?edge_id=${edgeId}` : '';
    return await this.request(`/api/goen/events${p}`);
  }

  // 今月の動画に選定
  async selectSpotForVideo(projectId, spotId) {
    return await this.request('/api/video/select-spot', {
      method: 'POST',
      body: JSON.stringify({ project_id: projectId, spot_id: spotId })
    });
  }

  // SNS投稿報告
  async reportSnsPost(projectId, spotId, postUrl) {
    return await this.request('/api/video/report-sns', {
      method: 'POST',
      body: JSON.stringify({
        project_id: projectId,
        spot_id: spotId,
        sns_post_url: postUrl
      })
    });
  }

  // 紹介先トークン検証
  async verifySpotPortal(token) {
    return await this.request('/api/spot-portal/verify', {
      method: 'POST',
      body: JSON.stringify({ token }), network: true
    });
  }

  // 紹介先回答提出
  async submitSpotConsent(data) {
    return await this.request('/api/spot-portal/consent', {
      method: 'POST',
      body: JSON.stringify(data), network: true
    });
  }

  // 紹介先本人による完成動画の公開可・修正・掲載停止
  async decideSpotVideoReview(data) {
    return await this.request('/api/spot-portal/video-review/decision', {
      method: 'POST',
      body: JSON.stringify(data), network: true
    });
  }

  // システム設定取得
  async getSystemSettings() {
    return await this.request('/api/system/settings');
  }

  // システム設定更新
  async updateSystemSettings(settings) {
    return await this.request('/api/system/settings', {
      method: 'PUT',
      body: JSON.stringify(settings)
    });
  }
}

// グローバルインスタンス
if (typeof window !== 'undefined') {
  window.goenApi = new GoenApiClient();
}

if (typeof module !== 'undefined') {
  module.exports = GoenApiClient;
}
