/**
 * ご縁ガール ランダム背景画像マネージャー (js/random_background.js)
 * Unsplash / Pexels 公式APIを活用し、高画質な背景画像をランダムに取得してCSSに動的適用する。
 *
 * 特徴:
 * 1. サーバーレス関数（/api/random-background）経由でAPIキーを安全に秘匿
 * 2. クライアント側直接キー指定 (window.UNSPLASH_ACCESS_KEY) にも対応
 * 3. キー未設定時やオフライン時の高画質フォールバック完備
 * 4. Unsplash API 利用規約準拠（フォトグラファーのクレジット表記コンポーネント付き）
 * 5. なめらかなクロスフェード背景切り替えアニメーション
 */

(function (window, document) {
  'use strict';

  // デフォルト設定
  const DEFAULT_CONFIG = {
    targetSelector: 'body',               // 背景を適用する要素セレクター
    apiEndpoint: '/api/random-background', // Netlify Functions / サーバーエンドポイント
    query: 'japan,nature,temple,travel,onsen', // 検索キーワード
    orientation: 'landscape',             // landscape | portrait
    autoChangeInterval: 0,                // 自動切り替え秒数（0で無効）
    showCreditBadge: true,                // Unsplashクレジット表記を表示するか
    creditContainerId: 'bg-credit-badge', // クレジットバッジの要素ID
    onLoad: null,                         // 画像ロード完了コールバック
    onError: null                         // エラー時コールバック
  };

  class RandomBackgroundManager {
    constructor() {
      this.config = { ...DEFAULT_CONFIG };
      this.currentPhoto = null;
      this.timerId = null;
      this.initialized = false;
    }

    /**
     * 初期化メソッド
     * @param {Object} options 設定オプション
     */
    async init(options = {}) {
      this.config = { ...this.config, ...options };

      // クレジットバッジ用のスタイルを注入
      this._injectStyles();

      // 初回背景読み込み
      await this.changeBackground();

      // 定期自動切り替えの設定
      if (this.config.autoChangeInterval > 0) {
        this.startAutoChange(this.config.autoChangeInterval);
      }

      this.initialized = true;
      return this;
    }

    /**
     * ランダム背景画像を取得して適用する
     * @param {Object} overrideOptions 一時的なオーバーライド設定
     */
    async changeBackground(overrideOptions = {}) {
      const opts = { ...this.config, ...overrideOptions };
      const targetEl = document.querySelector(opts.targetSelector);
      if (!targetEl) {
        console.warn(`[RandomBackground] 対象要素が見つかりません: ${opts.targetSelector}`);
        return null;
      }

      // ローディング状態通知
      this._showLoadingIndicator(true);

      try {
        let photoData = null;

        // 1. サーバーレス / プロキシエンドポイント経由で取得（APIキー秘匿推奨）
        const endpointUrl = new URL(opts.apiEndpoint, window.location.origin);
        endpointUrl.searchParams.set('query', opts.query);
        endpointUrl.searchParams.set('orientation', opts.orientation);

        try {
          const res = await fetch(endpointUrl.toString());
          if (res.ok) {
            photoData = await res.json();
          }
        } catch (e) {
          console.warn('[RandomBackground] プロキシエンドポイント取得失敗、直接接続を試行します:', e.message);
        }

        // 2. プロキシ未利用でブラウザ環境変数または window.UNSPLASH_ACCESS_KEY がある場合
        if (!photoData || !photoData.url) {
          const directKey = window.UNSPLASH_ACCESS_KEY || window.VITE_UNSPLASH_ACCESS_KEY;
          if (directKey) {
            try {
              const directUrl = `https://api.unsplash.com/photos/random?query=${encodeURIComponent(opts.query)}&orientation=${encodeURIComponent(opts.orientation)}`;
              const dRes = await fetch(directUrl, {
                headers: { 'Authorization': `Client-ID ${directKey}` }
              });
              if (dRes.ok) {
                const dData = await dRes.json();
                photoData = {
                  success: true,
                  provider: 'unsplash',
                  url: dData.urls.regular,
                  full_url: dData.urls.full,
                  description: dData.description || dData.alt_description || 'Unsplash Photo',
                  photographer: dData.user.name,
                  photographer_url: `${dData.user.links.html}?utm_source=goengirl&utm_medium=referral`,
                  unsplash_url: `${dData.links.html}?utm_source=goengirl&utm_medium=referral`
                };
              }
            } catch (err) {
              console.warn('[RandomBackground] 直接Unsplash取得エラー:', err);
            }
          }
        }

        // 3. 取得失敗時のセーフフォールバック
        if (!photoData || !photoData.url) {
          photoData = {
            success: true,
            provider: 'fallback',
            url: 'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1920&q=80',
            photographer: 'Sora Sagano',
            photographer_url: 'https://unsplash.com/@sorasagano',
            description: 'Kyoto foliage, Japan'
          };
        }

        // 4. 画像の事前プリロード（完全に読み込まれてから背景を切り替えてチラつき防止）
        await this._preloadImage(photoData.url);

        // 5. CSS background-image の適用（クロスフェード演出）
        this._applyBackgroundToElement(targetEl, photoData.url);
        this.currentPhoto = photoData;

        // 6. クレジットバッジの更新
        if (opts.showCreditBadge) {
          this._updateCreditBadge(photoData);
        }

        // コールバック呼び出し
        if (typeof opts.onLoad === 'function') {
          opts.onLoad(photoData);
        }

        return photoData;

      } catch (err) {
        console.error('[RandomBackground] 背景画像切り替えエラー:', err);
        if (typeof opts.onError === 'function') {
          opts.onError(err);
        }
        return null;
      } finally {
        this._showLoadingIndicator(false);
      }
    }

    /**
     * 自動切り替えタイマーの開始
     * @param {number} seconds 切り替え秒数
     */
    startAutoChange(seconds = 30) {
      this.stopAutoChange();
      this.timerId = setInterval(() => {
        this.changeBackground();
      }, seconds * 1000);
    }

    /**
     * 自動切り替えタイマーの停止
     */
    stopAutoChange() {
      if (this.timerId) {
        clearInterval(this.timerId);
        this.timerId = null;
      }
    }

    /**
     * 画像プリロード処理
     */
    _preloadImage(src) {
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(true);
        img.onerror = () => resolve(false);
        img.src = src;
      });
    }

    /**
     * 背景適用（クロスフェード演出）
     */
    _applyBackgroundToElement(el, imageUrl) {
      el.style.transition = 'background-image 0.8s ease-in-out, background-color 0.8s ease';
      el.style.backgroundImage = `linear-gradient(rgba(9, 13, 22, 0.65), rgba(9, 13, 22, 0.85)), url("${imageUrl}")`;
      el.style.backgroundSize = 'cover';
      el.style.backgroundPosition = 'center center';
      el.style.backgroundRepeat = 'no-repeat';
      el.style.backgroundAttachment = 'fixed';
    }

    /**
     * Unsplash クレジット表記バッジの更新
     */
    _updateCreditBadge(photoData) {
      let badge = document.getElementById(this.config.creditContainerId);
      if (!badge) {
        badge = document.createElement('div');
        badge.id = this.config.creditContainerId;
        badge.className = 'goen-bg-credit-badge';
        document.body.appendChild(badge);
      }

      if (!photoData || !photoData.photographer) {
        badge.style.display = 'none';
        return;
      }

      badge.style.display = 'flex';
      const providerName = photoData.provider === 'pexels' ? 'Pexels' : 'Unsplash';
      const pUrl = photoData.photographer_url || '#';
      const sourceUrl = photoData.unsplash_url || photoData.url;

      badge.innerHTML = `
        <span class="credit-camera-icon">📷</span>
        <span>
          Photo by <a href="${pUrl}" target="_blank" rel="noopener noreferrer">${this._escape(photoData.photographer)}</a>
          on <a href="${sourceUrl}" target="_blank" rel="noopener noreferrer">${providerName}</a>
        </span>
      `;
    }

    /**
     * ローディング状態表示
     */
    _showLoadingIndicator(isLoading) {
      const btn = document.querySelector('[data-bg-change-btn]');
      if (btn) {
        if (isLoading) {
          btn.classList.add('loading');
          btn.setAttribute('disabled', 'true');
        } else {
          btn.classList.remove('loading');
          btn.removeAttribute('disabled');
        }
      }
    }

    /**
     * スタイル注入
     */
    _injectStyles() {
      if (document.getElementById('random-bg-styles')) return;

      const style = document.createElement('style');
      style.id = 'random-bg-styles';
      style.textContent = `
        /* Unsplash / Pexels クレジットバッジ */
        .goen-bg-credit-badge {
          position: fixed;
          bottom: 12px;
          right: 14px;
          background: rgba(17, 24, 39, 0.82);
          backdrop-filter: blur(8px);
          -webkit-backdrop-filter: blur(8px);
          border: 1px solid rgba(255, 255, 255, 0.15);
          color: #94a3b8;
          font-size: 11px;
          padding: 6px 12px;
          border-radius: 20px;
          display: flex;
          align-items: center;
          gap: 6px;
          z-index: 9999;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
          pointer-events: auto;
          transition: opacity 0.3s ease, transform 0.2s ease;
        }
        .goen-bg-credit-badge:hover {
          background: rgba(17, 24, 39, 0.95);
          color: #f1f5f9;
          transform: translateY(-2px);
        }
        .goen-bg-credit-badge a {
          color: #60a5fa;
          text-decoration: underline;
          font-weight: 600;
        }
        .goen-bg-credit-badge a:hover {
          color: #93c5fd;
        }
        .credit-camera-icon {
          font-size: 12px;
        }

        /* 背景切り替えボタン用ローディング回転アニメーション */
        [data-bg-change-btn].loading {
          opacity: 0.7;
          cursor: wait;
        }
      `;
      document.head.appendChild(style);
    }

    _escape(str) {
      if (!str) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }
  }

  // シングルトンとしてグローバル公開
  window.RandomBackground = new RandomBackgroundManager();

})(window, document);
