/**
 * js/goen_cloud_client.js
 * 
 * ご縁ガール Firebase / Cloud Run API 統合クライアント SDK
 * 
 * 管理画面 (admin/)、企業画面 (partner/)、会員画面 (member/)、ポータル (portal/) から
 * Cloud Run バックエンドAPIおよびFirestoreに接続するための共通モジュール。
 */

(function (window) {
  'use strict';

  // APIベースURL設定（環境に応じた切り替え）
  const DEFAULT_API_BASE = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    ? 'http://127.0.0.1:8091'
    : ''; // 同一オリジン (Cloud Run / CDNリバースプロキシ経由)

  class GoenCloudClient {
    constructor(apiBaseUrl = DEFAULT_API_BASE) {
      this.baseUrl = apiBaseUrl;
      const hasStorage = typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
      this.token = hasStorage ? window.localStorage.getItem('goen_auth_token') || null : null;
      this.currentUser = hasStorage ? JSON.parse(window.localStorage.getItem('goen_current_user') || 'null') : null;
    }

    setAuth(token, user) {
      this.token = token;
      this.currentUser = user;
      if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
        window.localStorage.setItem('goen_auth_token', token);
        window.localStorage.setItem('goen_current_user', JSON.stringify(user));
      }
    }

    clearAuth() {
      this.token = null;
      this.currentUser = null;
      if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
        window.localStorage.removeItem('goen_auth_token');
        window.localStorage.removeItem('goen_current_user');
      }
    }

    async getAuthToken() {
      // 1. Firebase Auth によるアクティブなユーザーが存在する場合はIDトークンを取得
      if (typeof window !== 'undefined' && window.GoenFirebase && typeof window.GoenFirebase.getIdToken === 'function') {
        try {
          const fbToken = await window.GoenFirebase.getIdToken();
          if (fbToken) return fbToken;
        } catch (e) {
          // fallback to localStorage token
        }
      }
      // 2. ローカルストレージ内のトークンを利用
      return this.token;
    }

    async request(path, options = {}) {
      const url = `${this.baseUrl}${path}`;
      const headers = {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      };
      
      const activeToken = await this.getAuthToken();
      if (activeToken) {
        headers['Authorization'] = `Bearer ${activeToken}`;
      }

      try {
        const res = await fetch(url, { ...options, headers });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `HTTP ${res.status}: ${res.statusText}`);
        }
        return data;
      } catch (err) {
        console.warn(`[GoenCloudClient] API Request Error (${path}):`, err.message);
        throw err;
      }
    }

    getFirebaseStatus() {
      if (typeof window !== 'undefined' && window.GoenFirebase && typeof window.GoenFirebase.getStatus === 'function') {
        return window.GoenFirebase.getStatus();
      }
      return {
        projectId: 'goengirl-staging',
        plan: 'Spark (無料)',
        isConfigured: true,
        isSdkLoaded: false
      };
    }

    // 1. 管理者ログイン
    async loginAdmin(email = 'admin@goengirl.jp') {
      const data = await this.request('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, role: 'super_admin' })
      });
      this.setAuth(data.token, data.user);
      return data;
    }

    // 2. 企業・店舗ログイン
    async loginPartner(email, role = 'store_owner') {
      const data = await this.request('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, role })
      });
      this.setAuth(data.token, data.user);
      return data;
    }

    // 3. 店舗情報 CRUD
    async getStore(storeId) {
      return await this.request(`/api/stores/${storeId}`);
    }

    async updateStore(storeId, updates) {
      return await this.request(`/api/stores/${storeId}`, {
        method: 'PUT',
        body: JSON.stringify(updates)
      });
    }

    async createStore(storeData) {
      return await this.request('/api/stores', {
        method: 'POST',
        body: JSON.stringify(storeData)
      });
    }

    async getEnterpriseStores(enterpriseId) {
      return await this.request(`/api/enterprises/${enterpriseId}/stores`);
    }

    // 4. 画像・動画素材アップロード (Cloud Storage)
    async uploadAsset({ storeId, fileName, mimeType, fileBase64 }) {
      return await this.request('/api/storage/upload', {
        method: 'POST',
        body: JSON.stringify({
          store_id: storeId,
          file_name: fileName,
          mime_type: mimeType,
          file_base64: fileBase64
        })
      });
    }

    // 5. 会員登録・ログイン
    async registerMember({ email, name, oshiGirl = 'CHAR_MILK' }) {
      const data = await this.request('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, name, oshi_girl: oshiGirl })
      });
      this.setAuth(data.token, data.user);
      return data;
    }

    async loginMember(email) {
      const data = await this.request('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, role: 'member' })
      });
      this.setAuth(data.token, data.user);
      return data;
    }

    async getMemberProfile(uid) {
      return await this.request(`/api/members/${uid}`);
    }

    // 6, 7, 8. GPS＋等身大パネル認識チェックイン・100pt付与・スタンプ帳記録
    async checkinPanel({ storeId, userLat, userLng, gpsAccuracy = 15, imagePayload }) {
      return await this.request('/api/checkin/panel', {
        method: 'POST',
        body: JSON.stringify({
          store_id: storeId,
          user_lat: userLat,
          user_lng: userLng,
          gps_accuracy: gpsAccuracy,
          image_payload: imagePayload
        })
      });
    }

    async getMemberStamps(uid) {
      return await this.request(`/api/members/${uid}/stamps`);
    }

    async getMemberHistory(uid) {
      return await this.request(`/api/members/${uid}/history`);
    }
  }

  window.GoenCloudClient = GoenCloudClient;
  window.goenClient = new GoenCloudClient();
})(typeof window !== 'undefined' ? window : global);
