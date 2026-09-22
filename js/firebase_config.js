/**
 * js/firebase_config.js
 * 
 * ご縁ガール Firebase 検証環境 (goengirl-staging) 設定＆初期化モジュール
 * 
 * プロジェクト: goengirl-staging
 * Googleアカウント: goengirl.ipc@gmail.com
 * 料金プラン: Spark（無料）
 */

(function (window) {
  'use strict';

  // ユーザー登録済みのFirebase Webアプリ接続情報 (goengirl-staging)
  const firebaseConfig = {
    apiKey: "AIzaSyAuxzGp_zZmvG2X0TH4n52XA8l8wI-ZJ7I",
    authDomain: "goengirl-staging.firebaseapp.com",
    projectId: "goengirl-staging",
    storageBucket: "goengirl-staging.firebasestorage.app",
    messagingSenderId: "631926649020",
    appId: "1:631926649020:web:64f5194118033a7cdae0b9"
  };

  const GoenFirebase = {
    config: firebaseConfig,
    app: null,
    auth: null,
    db: null,
    storage: null,
    isInitialized: false,
    _readyCallbacks: [],

    /**
     * Firebase SDKの初期化を実行
     */
    init() {
      if (this.isInitialized) return this;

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
          this.isInitialized = true;
          console.log('🔥 [GoenFirebase] goengirl-staging 初期化完了 (Spark無料プラン)');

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

