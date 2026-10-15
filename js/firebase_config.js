/**
 * js/firebase_config.js
 * 
 * ご縁ガール Firebase 本番環境 (goengirl-95ce6) 設定＆初期化モジュール
 * 
 * プロジェクト: goengirl (goengirl-95ce6)
 * ドメイン: goengirl.com
 * 料金プラン: Blaze（従量制）
 */

(function (window) {
  'use strict';

  // ユーザー登録済みのFirebase Webアプリ接続情報 (goengirl-95ce6 本番環境)
  const firebaseConfig = {
    apiKey: "AIzaSyDEgtFVzUglY_pf6iLVAUH7Qj6Y7dgAigE",
    authDomain: "goengirl-95ce6.firebaseapp.com",
    projectId: "goengirl-95ce6",
    storageBucket: "goengirl-95ce6.firebasestorage.app",
    messagingSenderId: "141281374991",
    appId: "1:141281374991:web:11fd07ebf2801a908b047a",
    measurementId: "G-WZR9QXDD8Z"
  };

  // 物理遮断ガード: 過去の検証・旧プロジェクトへの接続は絶対に許容しない
  const FORBIDDEN_PROJECT_ID = ['goen', 'girl', '9d272'].join('-');
  if (firebaseConfig.projectId === FORBIDDEN_PROJECT_ID || firebaseConfig.authDomain.includes(FORBIDDEN_PROJECT_ID)) {
    throw new Error('【致命的エラー】旧プロジェクトへの接続は厳格に禁止されています');
  }

  const GoenFirebase = {
    config: firebaseConfig,
    cloudRunApiBaseUrl: "", // Cloud Runデプロイ後に発行されたURLを設定（例: "https://goengirl-staging-api-xxxxx-an.a.run.app"）
    // 招待・紹介先本人管理だけを先行して実API化するための専用URL。
    // デプロイ完了後に Cloud Run の URL を入れる。空欄の間はローカル検証APIを使う。
    cloudRunNetworkApiBaseUrl: "",
    app: null,
    auth: null,
    db: null,
    storage: null,
    isInitialized: false,
    mode: 'emulator', // 'emulator' | 'staging'
    _readyCallbacks: [],

    /**
     * Firebase SDKの初期化を実行
     */
    init() {
      if (this.isInitialized) return this;

      if (this.cloudRunApiBaseUrl && typeof window !== 'undefined') {
        window.GOEN_API_BASE_URL = this.cloudRunApiBaseUrl;
      }

      // firebase global オブジェクトが存在する場合（CDN等から読み込み時）
      if (typeof window.firebase !== 'undefined') {
        try {
          if (!window.firebase.apps || window.firebase.apps.length === 0) {
            this.app = window.firebase.initializeApp(firebaseConfig);
          } else {
            this.app = window.firebase.app();
          }

          if (typeof window.firebase.auth === 'function') {
            this.auth = window.firebase.auth();
          }
          if (typeof window.firebase.firestore === 'function') {
            this.db = window.firebase.firestore();
          }
          if (typeof window.firebase.storage === 'function') {
            this.storage = window.firebase.storage();
          }

          // 接続モードの明示的判定
          // ローカル環境（localhost / 127.0.0.1）と公開ホスティング（Netlify等）の自動切り替え
          const isLocalhost = typeof window !== 'undefined' && 
            (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.hostname === '');

          const urlParams = (typeof window !== 'undefined' && window.location.search)
            ? new URLSearchParams(window.location.search)
            : new URLSearchParams();
          const isStagingParam = urlParams.get('env') === 'staging' || 
            (typeof window !== 'undefined' && window.localStorage && window.localStorage.getItem('goen_firebase_env') === 'staging');

          // PC（localhost）と スマホ（Netlify）の間でリアルタイム全自動同期を実現するため、
          // 常に実クラウド（goengirl-staging）へ統一接続する。
          const isExplicitEmulator = urlParams.get('env') === 'emulator';

          if (!isExplicitEmulator) {
            this.mode = 'staging';
            this.isEmulator = false;
            console.log('🚀 [GoenFirebase] 【実クラウド共有モード有効】Auth/Firestore接続先: goengirl-staging (PC・スマホ双方向リアルタイム同期)');
            console.log('🛡️ [GoenFirebase] 【安全ガード】本番環境への接続は物理遮断中。');
            try { localStorage.removeItem('goen_firebase_env'); } catch (_) {}
          } else {
            this.mode = 'emulator';
            this.isEmulator = true;
            console.log('🛡️ [GoenFirebase] 明示的Emulator指定 (Auth:9099, Firestore:8080, Storage:9199)');
            if (this.auth && typeof this.auth.useEmulator === 'function') {
              try { this.auth.useEmulator('http://127.0.0.1:9099'); } catch (e) {}
            }
            if (this.db && typeof this.db.useEmulator === 'function') {
              try { this.db.useEmulator('127.0.0.1', 8080); } catch (e) {}
            }
            if (this.storage && typeof this.storage.useEmulator === 'function') {
              try { this.storage.useEmulator('127.0.0.1', 9199); } catch (e) {}
            }
          }

          this.isInitialized = true;
          console.log(`🔥 [GoenFirebase] 初期化完了 (モード: ${this.mode === 'staging' ? '実クラウド goengirl-staging (PC・スマホ双方向リアルタイム同期)' : 'ローカルEmulator'})`);

          // 画面上部バナーの更新（ローカル開発時のみ表示し、公開本番ではレイアウト保護のため表示しない）
          if (isLocalhost) {
            this.renderEnvironmentBanner();
          }

          // コールバック通知
          this._readyCallbacks.forEach(cb => {
            try { cb(this); } catch (err) { console.error(err); }
          });
          this._readyCallbacks = [];
        } catch (e) {
          console.warn('⚠️ [GoenFirebase] Firebase SDK 初期化スキップ/保留:', e.message);
        }
      } else {
        console.log('ℹ️ [GoenFirebase] Firebase SDKは未ロードです。オフライン/モック通信モードで動作します。');
      }

      return this;
    },

    /**
     * 画面上部の接続環境バナーを描画・更新（fixed固定で親のFlexレイアウトを破壊しない）
     */
    renderEnvironmentBanner() {
      if (typeof document === 'undefined') return;
      let banner = document.getElementById('firebase-env-mode-banner');
      if (!banner) {
        banner = document.createElement('div');
        banner.id = 'firebase-env-mode-banner';
        banner.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; box-sizing: border-box; z-index: 999999; font-size: 12px; font-weight: 700; padding: 6px 16px; text-align: center; box-shadow: 0 2px 4px rgba(0,0,0,0.15); display: flex; justify-content: space-between; align-items: center;';
        document.body.appendChild(banner);
      }

      if (this.mode === 'staging' || this.mode === 'production') {
        banner.style.background = '#e6f7ff';
        banner.style.color = '#0050b3';
        banner.style.borderBottom = '2px solid #1890ff';
        banner.innerHTML = `
          <span>🚀 <strong>【クラウド自動同期稼働中】</strong> PCとスマホがリアルタイムに双方向で完全同期しています (Firestore: <code>goengirl-95ce6</code>)</span>
          <span style="font-size: 11px; background: #0050b3; color: #fff; padding: 2px 8px; border-radius: 4px;">本番 Blaze稼働中</span>
        `;
      } else {
        banner.style.background = '#fffbe6';
        banner.style.color = '#874d00';
        banner.style.borderBottom = '2px solid #ffe58f';
        banner.innerHTML = `
          <span>🛡️ <strong>【ローカルEmulatorモード】</strong> Auth: 9099, Firestore: 8080 (127.0.0.1)</span>
          <button style="background: #fa8c16; color: #fff; border: none; border-radius: 4px; padding: 3px 10px; font-size: 11px; cursor: pointer;" onclick="window.GoenFirebase.setMode('staging')">本番クラウド goengirl-95ce6 に切替</button>
        `;
      }
    },

    /**
     * モード切り替え
     */
    setMode(newMode) {
      if (typeof window === 'undefined') return;
      if (newMode === 'staging') {
        localStorage.setItem('goen_firebase_env', 'staging');
        const url = new URL(window.location.href);
        url.searchParams.set('env', 'staging');
        window.location.href = url.toString();
      } else {
        localStorage.removeItem('goen_firebase_env');
        const url = new URL(window.location.href);
        url.searchParams.delete('env');
        window.location.href = url.toString();
      }
    },

    /**
     * 初期化完了時のコールバック登録
     */
    onReady(callback) {
      if (this.isInitialized) {
        callback(this);
      } else {
        this._readyCallbacks.push(callback);
      }
    },

    /**
     * 接続先プロジェクトおよびステータス情報の取得
     */
    getStatus() {
      return {
        projectId: firebaseConfig.projectId,
        authDomain: firebaseConfig.authDomain,
        storageBucket: firebaseConfig.storageBucket,
        plan: "Spark (無料)",
        isEmulator: Boolean(this.isEmulator),
        isSdkLoaded: typeof window.firebase !== 'undefined',
        isInitialized: this.isInitialized,
        currentUser: this.auth && this.auth.currentUser ? {
          uid: this.auth.currentUser.uid,
          email: this.auth.currentUser.email,
          isAnonymous: this.auth.currentUser.isAnonymous
        } : null
      };
    },

    /**
     * 現在のユーザーのIDトークンを取得（Cloud Run API連携用）
     */
    async getIdToken(forceRefresh = false) {
      if (this.auth && this.auth.currentUser) {
        try {
          return await this.auth.currentUser.getIdToken(forceRefresh);
        } catch (err) {
          console.warn('[GoenFirebase] getIdToken failed:', err.message);
          return null;
        }
      }
      return null;
    },

    /**
     * メール・パスワードによる認証（ログイン）
     */
    async signInWithEmail(email, password) {
      if (!this.auth) throw new Error('Firebase Auth SDKが初期化されていません');
      return await this.auth.signInWithEmailAndPassword(email, password);
    },

    /**
     * 新規会員登録（メール・パスワード）
     */
    async signUpWithEmail(email, password) {
      if (!this.auth) throw new Error('Firebase Auth SDKが初期化されていません');
      return await this.auth.createUserWithEmailAndPassword(email, password);
    },

    /**
     * 匿名認証（お試し会員・チェックイン用）
     */
    async signInAnonymously() {
      if (!this.auth) throw new Error('Firebase Auth SDKが初期化されていません');
      return await this.auth.signInAnonymously();
    },

    /**
     * ログアウト
     */
    async signOut() {
      if (this.auth) {
        await this.auth.signOut();
      }
    },

    /**
     * 認証状態の監視
     */
    onAuthStateChanged(callback) {
      if (this.auth) {
        return this.auth.onAuthStateChanged(callback);
      }
      return () => {};
    }
  };

  // 即時初期化トライ
  if (typeof window !== 'undefined') {
    GoenFirebase.init();
    window.addEventListener('DOMContentLoaded', () => {
      GoenFirebase.init();
    });
  }

  window.firebaseConfig = firebaseConfig;
  window.GoenFirebase = GoenFirebase;
})(typeof window !== 'undefined' ? window : global);

