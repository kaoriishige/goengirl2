/**
 * ご縁ガール 運営管理コンソール：
 * ご縁ガール運営公式Instagram リール動画＋共同投稿招待（collaborators）自動送信モジュール
 * Meta Instagram Graph API (media_type=REELS + collaborators) 完全準拠
 */
(function () {
  'use strict';

  const LOCAL_IG_HISTORY_KEY = 'goen_instagram_collab_publish_history_v1';
  const LOCAL_IG_CRED_CACHE_KEY = 'goen_instagram_api_override_v1';

  let latestApiStatus = {
    loaded: false,
    configured: false,
    fromEnv: false,
    igUserId: '',
    graphVersion: 'v21.0',
    account: null,
    connectionError: null,
    history: []
  };

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * 入力値（@handle または Instagram URL）から @なしの username を抽出
   */
  function extractCleanIgUsername(raw) {
    let val = String(raw || '').trim();
    if (!val) return '';
    val = val.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '');
    val = val.split(/[/?#]/)[0].trim();
    val = val.replace(/^@+/, '').trim();
    if (!val) return '';
    if (['p', 'reel', 'reels', 'stories', 'explore', 'accounts'].includes(val.toLowerCase())) {
      return '';
    }
    return /^[a-zA-Z0-9._]{1,30}$/.test(val) ? val : '';
  }

  /**
   * カンマ・空白区切りの入力から最大3件の共同投稿者 username 配列（@なし）を返す
   */
  function parseCollaboratorUsernames(rawInput) {
    const parts = Array.isArray(rawInput)
      ? rawInput
      : String(rawInput || '')
          .split(/[\s,、]+/)
          .filter(Boolean);
    const list = [];
    parts.forEach(p => {
      const clean = extractCleanIgUsername(p);
      if (clean && !list.includes(clean)) list.push(clean);
    });
    return list.slice(0, 3);
  }

  function formatCollaboratorsDisplay(rawInput) {
    const list = parseCollaboratorUsernames(rawInput);
    return list.map(u => `@${u}`).join(', ');
  }

  function getSavedOverrides() {
    try {
      return JSON.parse(sessionStorage.getItem(LOCAL_IG_CRED_CACHE_KEY) || '{}') || {};
    } catch (_) {
      return {};
    }
  }

  function saveOverrides(igUserId, accessToken) {
    try {
      sessionStorage.setItem(
        LOCAL_IG_CRED_CACHE_KEY,
        JSON.stringify({
          igUserId: String(igUserId || '').trim(),
          accessToken: String(accessToken || '').trim()
        })
      );
    } catch (_) {}
  }

  function getLocalPublishHistory() {
    try {
      const list = JSON.parse(localStorage.getItem(LOCAL_IG_HISTORY_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }

  function saveLocalPublishRecord(record) {
    if (!record) return;
    try {
      const list = getLocalPublishHistory();
      const filtered = list.filter(item => item && item.id !== record.id);
      const next = [record, ...filtered].slice(0, 50);
      localStorage.setItem(LOCAL_IG_HISTORY_KEY, JSON.stringify(next));
    } catch (_) {}
  }

  function getMergedHistory() {
    const map = new Map();
    (latestApiStatus.history || []).forEach(item => {
      if (item && item.id) map.set(item.id, item);
    });
    getLocalPublishHistory().forEach(item => {
      if (item && item.id && !map.has(item.id)) map.set(item.id, item);
    });
    return Array.from(map.values()).sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );
  }

  /**
   * 登録済みスポット・店舗から Instagram 共同投稿アカウント情報を集約する
   */
  function collectSpotsForInstagramCollab() {
    const map = new Map();
    const addSpot = raw => {
      if (!raw || typeof raw !== 'object') return;
      const spotId = String(raw.spot_id || raw.id || raw.store_id || '').trim();
      const name = String(raw.name || raw.store_name || raw.storeName || (raw.info && raw.info.name) || '').trim();
      if (!name) return;

      const igUrl = String(
        raw.instagram_url || raw.instagramUrl || (raw.info && raw.info.instagram_url) || ''
      ).trim();
      const rawCollab = String(
        raw.instagram_collab_account ||
          raw.instagramCollabAccount ||
          (raw.info && raw.info.instagram_collab_account) ||
          ''
      ).trim();

      const cleanHandle = extractCleanIgUsername(rawCollab) || extractCleanIgUsername(igUrl);
      const key = spotId || name;
      const existing = map.get(key);
      if (!existing || (!existing.collabUsername && cleanHandle)) {
        map.set(key, {
          key,
          spotId: spotId || name,
          name,
          area: String(raw.address || raw.area || '').trim(),
          instagramUrl: igUrl || (cleanHandle ? `https://www.instagram.com/${cleanHandle}/` : ''),
          collabUsername: cleanHandle,
          collabHandleDisplay: cleanHandle ? `@${cleanHandle}` : '',
          videoWish: String(raw.video_wish || raw.main_feature || '').trim()
        });
      }
    };

    try {
      const localSpots = JSON.parse(localStorage.getItem('goen_spot_registrations_v1') || '[]');
      if (Array.isArray(localSpots)) localSpots.forEach(addSpot);
    } catch (_) {}

    if (Array.isArray(window.allSpotsCache)) {
      window.allSpotsCache.forEach(addSpot);
    }

    if (typeof window.collectRegisteredStoreSources === 'function') {
      try {
        const regSources = window.collectRegisteredStoreSources();
        if (Array.isArray(regSources)) {
          regSources.forEach(src => {
            addSpot({
              spot_id: src.key,
              name: src.name,
              address: src.area,
              instagram_url: src.instagramUrl || (src.raw && src.raw.instagram_url),
              instagram_collab_account:
                src.instagramCollabAccount || (src.raw && src.raw.instagram_collab_account),
              video_wish: src.prText
            });
          });
        }
      } catch (_) {}
    }

    return Array.from(map.values());
  }

  /**
   * 現在の手動動画制作スタジオの状態から初期値を組み立てる
   */
  function buildDefaultFormPreset(customPreset = {}) {
    let st = {};
    if (typeof window.getManualStudioState === 'function') {
      try {
        st = window.getManualStudioState() || {};
      } catch (_) {}
    }

    const spots = collectSpotsForInstagramCollab();
    const targetName =
      customPreset.storeName ||
      st.targetSpotName ||
      st.partnerStoreName ||
      '';

    const matchedSpot =
      spots.find(
        s =>
          (customPreset.spotId && s.spotId === customPreset.spotId) ||
          (targetName && (s.name === targetName || s.name.includes(targetName) || targetName.includes(s.name)))
      ) || null;

    const collabUsername =
      extractCleanIgUsername(customPreset.collaborators) ||
      (matchedSpot ? matchedSpot.collabUsername : '');

    const rawCaption = customPreset.caption || st.caption || '';
    const rawHashtags = customPreset.hashtags || st.hashtags || '';
    const mergedCaption = [rawCaption.trim(), rawHashtags.trim()].filter(Boolean).join('\n\n');

    let defaultVideoUrl =
      customPreset.videoUrl ||
      st.finalVideoUrl ||
      'https://goengirl.com/assets/nasu-midcity-demo-01-web.mp4';
    if (defaultVideoUrl.startsWith('../')) {
      defaultVideoUrl = 'https://goengirl.com/' + defaultVideoUrl.replace(/^(\.\.\/)+/, '');
    } else if (defaultVideoUrl.startsWith('/')) {
      defaultVideoUrl = 'https://goengirl.com' + defaultVideoUrl;
    }

    return {
      spotKey: matchedSpot ? matchedSpot.key : '',
      spotId: customPreset.spotId || (matchedSpot ? matchedSpot.spotId : ''),
      storeName: targetName || (matchedSpot ? matchedSpot.name : ''),
      collaboratorsInput: collabUsername ? `@${collabUsername}` : '',
      videoUrl: defaultVideoUrl,
      caption:
        mergedCaption ||
        `✨ ご縁ガール公式地域紹介リール ✨\n${targetName ? `📍 ${targetName}\n` : ''}ぜひ保存してチェックしてみてください！\n\n#ご縁ガール #地域応援 #コラボ投稿`,
      shareToFeed: customPreset.shareToFeed !== false
    };
  }

  async function callInstagramPublishApi(method, payload = null) {
    const headers = {
      'X-Goen-Admin-Auth': 'local-verified-admin'
    };
    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch('/api/instagram-publish', {
      method,
      headers,
      ...(payload ? { body: JSON.stringify(payload) } : {})
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) {
      throw new Error(data.error || `Instagram API通信エラー (HTTP ${res.status})`);
    }
    return data;
  }

  async function refreshInstagramApiStatus(containerIdToRerender) {
    try {
      const data = await callInstagramPublishApi('GET');
      latestApiStatus = {
        loaded: true,
        configured: Boolean(data.configured),
        fromEnv: Boolean(data.fromEnv),
        igUserId: data.igUserId || '',
        graphVersion: data.graphVersion || 'v21.0',
        account: data.account || null,
        connectionError: data.connectionError || null,
        history: Array.isArray(data.history) ? data.history : []
      };
    } catch (err) {
      latestApiStatus.loaded = true;
      latestApiStatus.connectionError = err.message;
    }
    if (containerIdToRerender) {
      const el = document.getElementById(containerIdToRerender);
      if (el) renderInstagramCollabSection(el);
    }
  }

  /**
   * セクションHTMLを描画する（モーダル内・サブタブ内・スタジオ内のどこでも描画可能）
   */
  function renderInstagramCollabSection(container, customPreset = {}) {
    if (!container) return;
    if (!container.id) {
      container.id = 'ig-collab-publisher-root-' + Math.random().toString(36).slice(2, 7);
    }
    const rootId = container.id;
    const preset = buildDefaultFormPreset(customPreset);
    const spots = collectSpotsForInstagramCollab();
    const overrides = getSavedOverrides();
    const historyList = getMergedHistory();
    const cleanCollabs = parseCollaboratorUsernames(preset.collaboratorsInput);

    if (!latestApiStatus.loaded) {
      refreshInstagramApiStatus(rootId);
    }

    const isConnected = Boolean(latestApiStatus.account && latestApiStatus.account.username);
    const hasCreds = Boolean(latestApiStatus.configured || (overrides.igUserId && overrides.accessToken));

    container.innerHTML = `
      <div class="card" style="border: 2px solid #e1306c; border-radius: 14px; overflow: hidden; box-shadow: 0 8px 24px rgba(225, 48, 108, 0.12); background: #fff;">
        <!-- ヘッダー -->
        <div style="background: linear-gradient(135deg, #833ab4 0%, #fd1d1d 50%, #fcb045 100%); color: #fff; padding: 16px 20px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
          <div>
            <div style="display: inline-flex; align-items: center; gap: 6px; margin-bottom: 4px;">
              <span style="background: rgba(255,255,255,0.22); color: #fff; font-size: 11px; font-weight: 800; padding: 2px 10px; border-radius: 999px;">Meta公式 Instagram Graph API (${escapeHtml(latestApiStatus.graphVersion)})</span>
              <span style="background: #fff; color: #c13584; font-size: 11px; font-weight: 800; padding: 2px 10px; border-radius: 999px;">media_type=REELS + collaborators</span>
            </div>
            <h3 style="margin: 0; font-size: 17px; font-weight: 900; color: #fff;">
              📸 ご縁ガール運営Instagram リール動画＋共同投稿招待（collaborators）自動送信
            </h3>
            <p style="margin: 4px 0 0; font-size: 12px; color: rgba(255,255,255,0.92);">
              ご縁ガール運営のInstagramへリール動画を自動投稿し、同時に紹介店舗のInstagramアカウントへ<strong>「共同投稿者（コラボ投稿）招待」</strong>を自動送信します。店舗側はInstagramアプリで「承認」を押すだけで両方のプロフィールに掲載されます。
            </p>
          </div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 800; background: ${isConnected ? '#dcfce7' : hasCreds ? '#fef9c3' : 'rgba(15,23,42,0.55)'}; color: ${isConnected ? '#166534' : hasCreds ? '#854d0e' : '#fff'};">
              ${
                isConnected
                  ? `🟢 接続済: @${escapeHtml(latestApiStatus.account.username)}`
                  : hasCreds
                  ? '🟡 トークン設定済（要接続確認）'
                  : '⚙️ ドライラン検証モード（トークン未設定でもテスト可能）'
              }
            </span>
          </div>
        </div>

        <div style="padding: 20px; display: flex; flex-direction: column; gap: 18px;">
          <!-- API認証設定＆接続テスト（アコーディオン） -->
          <details style="background: #fdf2f8; border: 1px solid #fbcfe8; border-radius: 10px; padding: 12px 16px;" ${!hasCreds ? '' : ''}>
            <summary style="cursor: pointer; font-weight: 800; font-size: 13px; color: #9d174d; display: flex; align-items: center; justify-content: space-between;">
              <span>🔑 ご縁ガール運営Instagram Graph API トークン設定・接続テスト（環境変数 / 一時テスト設定）</span>
              <span style="font-size: 11px; color: #be185d; font-weight: 700;">クリックで開閉 ▼</span>
            </summary>
            <div style="margin-top: 12px; padding-top: 12px; border-top: 1px dashed #f9a8d4; font-size: 12px; color: #334155;">
              <div style="margin-bottom: 10px; line-height: 1.6; background: #fff; padding: 10px 12px; border-radius: 8px; border: 1px solid #f5d0fe;">
                <strong>【本番自動化の環境変数（Netlify / サーバー）】</strong><br>
                ・<code>INSTAGRAM_IG_USER_ID</code>：ご縁ガール運営Instagram（プロアカウント）の17桁IGビジネスアカウントID<br>
                ・<code>INSTAGRAM_ACCESS_TOKEN</code>：Meta for Developers で発行した長期アクセストークン（権限: <code>instagram_basic</code>, <code>instagram_content_publish</code>, <code>pages_read_engagement</code>）<br>
                <span style="color: #64748b;">※下欄に入力して「接続テスト」を行うと、環境変数を設定する前でもこのブラウザセッションから即座に本番Graph API投稿が可能です。</span>
              </div>
              <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px; align-items: end;">
                <div>
                  <label style="display: block; font-weight: 700; margin-bottom: 4px; color: #831843;">IGビジネスアカウントID (INSTAGRAM_IG_USER_ID)</label>
                  <input type="text" id="${rootId}-ig-user-id" value="${escapeHtml(overrides.igUserId || '')}" placeholder="例: 17841400000000000（環境変数設定時は空欄でOK）" style="width: 100%; height: 36px; padding: 0 10px; border: 1px solid #f472b6; border-radius: 6px; font-size: 12.5px; box-sizing: border-box;">
                </div>
                <div>
                  <label style="display: block; font-weight: 700; margin-bottom: 4px; color: #831843;">Graph API アクセストークン (INSTAGRAM_ACCESS_TOKEN)</label>
                  <input type="password" id="${rootId}-ig-token" value="${escapeHtml(overrides.accessToken || '')}" placeholder="EAAG...（環境変数設定時は空欄でOK）" style="width: 100%; height: 36px; padding: 0 10px; border: 1px solid #f472b6; border-radius: 6px; font-size: 12.5px; box-sizing: border-box;">
                </div>
                <div style="display: flex; gap: 8px;">
                  <button type="button" class="btn btn-primary btn-sm" onclick="window.verifyInstagramCollabToken('${rootId}')" style="height: 36px; background: #db2777; border: none; font-weight: 800; padding: 0 14px;">
                    🔌 アカウント接続テスト
                  </button>
                </div>
              </div>
              <div id="${rootId}-token-status" style="margin-top: 8px; font-size: 12px; font-weight: 700;"></div>
            </div>
          </details>

          <!-- メインフォーム：2カラム -->
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 18px; align-items: start;">
            <!-- 左カラム：店舗選択・共同投稿アカウント・動画URL -->
            <div style="display: flex; flex-direction: column; gap: 14px;">
              <div style="background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 14px;">
                <label style="display: block; font-size: 12.5px; font-weight: 800; color: #0f172a; margin-bottom: 6px;">
                  ① 対象店舗を選択（登録済みの共同投稿用アカウントを自動反映）
                </label>
                <select id="${rootId}-spot-select" onchange="window.onSelectSpotForInstagramCollab('${rootId}', this.value)" style="width: 100%; height: 38px; font-size: 13px; font-weight: 700; border: 1px solid #94a3b8; border-radius: 6px; padding: 0 10px; background: #fff;">
                  <option value="">-- 登録店舗から選択（または下に直接入力） --</option>
                  ${spots
                    .map(
                      s => `
                    <option value="${escapeHtml(s.key)}" ${s.key === preset.spotKey ? 'selected' : ''}>
                      ${escapeHtml(s.name)} ${s.collabHandleDisplay ? `（🤝共同投稿: ${escapeHtml(s.collabHandleDisplay)}）` : '（Instagram未登録）'}
                    </option>
                  `
                    )
                    .join('')}
                </select>
                <div style="margin-top: 10px;">
                  <label style="display: block; font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 4px;">
                    店舗・施設名（管理記録用）
                  </label>
                  <input type="text" id="${rootId}-store-name" value="${escapeHtml(preset.storeName)}" placeholder="例：那須高原 ○○カフェ" style="width: 100%; height: 36px; font-size: 13px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 10px; box-sizing: border-box;">
                </div>
              </div>

              <!-- 共同投稿（コラボ投稿）招待先アカウント -->
              <div style="background: #fff1f2; border: 2px solid #f43f5e; border-radius: 10px; padding: 14px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; flex-wrap: wrap; gap: 4px;">
                  <label for="${rootId}-collaborators" style="font-size: 13px; font-weight: 900; color: #9f1239;">
                    ② 🤝 共同投稿（コラボ招待）を送る店舗のInstagramアカウント
                  </label>
                  <span style="background: #ffe4e6; color: #be123c; font-size: 11px; font-weight: 800; padding: 2px 8px; border-radius: 999px;">最大3アカウントまで指定可</span>
                </div>
                <input
                  type="text"
                  id="${rootId}-collaborators"
                  value="${escapeHtml(preset.collaboratorsInput)}"
                  oninput="window.updateIgCollabPreviewBadge('${rootId}')"
                  placeholder="例: @store_official （URLやカンマ区切り複数指定も自動変換）"
                  style="width: 100%; height: 40px; font-size: 14px; font-weight: 800; border: 1.5px solid #fb7185; border-radius: 8px; padding: 0 12px; box-sizing: border-box; background: #fff;"
                >
                <div id="${rootId}-collab-badge-preview" style="margin-top: 8px; font-size: 12px; color: #881337; background: rgba(255,255,255,0.85); padding: 8px 10px; border-radius: 6px; border: 1px dashed #fda4af;">
                  ${
                    cleanCollabs.length > 0
                      ? `✅ API送信 <code>collaborators</code> パラメータ: <strong>${escapeHtml(JSON.stringify(cleanCollabs))}</strong>（${cleanCollabs.map(u => `<a href="https://www.instagram.com/${encodeURIComponent(u)}/" target="_blank" style="color:#e11d48;font-weight:800;">@${escapeHtml(u)} ↗</a>`).join(', ')} へ共同投稿招待を自動送信）`
                      : '⚠️ 共同投稿アカウントが未入力です（空欄の場合はご縁ガール単独リール投稿になります）'
                  }
                </div>
              </div>

              <!-- リール動画URL（公開HTTPS MP4） -->
              <div style="background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 14px;">
                <label for="${rootId}-video-url" style="display: block; font-size: 12.5px; font-weight: 800; color: #0f172a; margin-bottom: 6px;">
                  ③ 公開するリール動画URL（MP4 / 縦型9:16推奨）
                </label>
                <div style="display: flex; gap: 6px; margin-bottom: 8px;">
                  <input
                    type="url"
                    id="${rootId}-video-url"
                    value="${escapeHtml(preset.videoUrl)}"
                    oninput="const v=document.getElementById('${rootId}-video-preview'); if(v && this.value) v.src=this.value;"
                    placeholder="https://goengirl.com/assets/...mp4"
                    style="flex: 1; height: 36px; font-size: 12.5px; border: 1px solid #94a3b8; border-radius: 6px; padding: 0 10px; box-sizing: border-box;"
                  >
                  <button type="button" class="btn btn-secondary btn-sm" onclick="window.syncStudioDataToIgCollab('${rootId}')" style="white-space: nowrap; font-size: 11.5px; font-weight: 700;">
                    🔄 制作スタジオから読込
                  </button>
                </div>
                <video
                  id="${rootId}-video-preview"
                  src="${escapeHtml(preset.videoUrl)}"
                  controls
                  playsinline
                  style="width: 100%; max-height: 210px; background: #000; border-radius: 8px; display: block;"
                ></video>
              </div>
            </div>

            <!-- 右カラム：キャプション・ハッシュタグ・送信ボタン -->
            <div style="display: flex; flex-direction: column; gap: 14px;">
              <div style="background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 14px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                  <label for="${rootId}-caption" style="font-size: 12.5px; font-weight: 800; color: #0f172a;">
                    ④ リール投稿キャプション ＋ ハッシュタグ
                  </label>
                  <button type="button" class="btn btn-secondary btn-sm" onclick="window.generateDefaultIgCollabCaption('${rootId}')" style="font-size: 11px; font-weight: 700; padding: 2px 8px;">
                    ✨ 自動キャプション生成
                  </button>
                </div>
                <textarea
                  id="${rootId}-caption"
                  rows="8"
                  placeholder="リール動画のキャプションとハッシュタグを入力してください（最大2,200文字、ハッシュタグ最大30個）"
                  style="width: 100%; font-size: 12.5px; line-height: 1.6; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; box-sizing: border-box;"
                >${escapeHtml(preset.caption)}</textarea>
                <label style="display: flex; align-items: center; gap: 8px; margin-top: 8px; font-size: 12.5px; font-weight: 700; color: #1e293b; cursor: pointer;">
                  <input type="checkbox" id="${rootId}-share-to-feed" ${preset.shareToFeed ? 'checked' : ''} style="width: 16px; height: 16px; accent-color: #e1306c;">
                  リール動画をメインプロフィールグリッド（フィード）にも同時表示する（<code>share_to_feed: true</code>）
                </label>
              </div>

              <!-- 実行アクションボックス -->
              <div style="background: linear-gradient(180deg, #fff1f2 0%, #ffe4e6 100%); border: 2px solid #e11d48; border-radius: 12px; padding: 16px;">
                <div style="font-size: 13.5px; font-weight: 900; color: #881337; margin-bottom: 6px;">
                  🚀 自動送信の仕組み（3ステップ自動実行）
                </div>
                <ol style="margin: 0 0 12px; padding-left: 20px; font-size: 11.8px; color: #4c0519; line-height: 1.65;">
                  <li><code>POST /{ig-user-id}/media</code> で <code>media_type="REELS"</code> と <code>collaborators</code> を指定してコンテナ作成</li>
                  <li><code>GET /{creation-id}?fields=status_code</code> で動画エンコード完了（<code>FINISHED</code>）を自動待機</li>
                  <li><code>POST /{ig-user-id}/media_publish</code> でリール公開＆店舗アカウントへ共同投稿招待を即時送信！</li>
                </ol>

                <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                  <button
                    type="button"
                    id="${rootId}-btn-dryrun"
                    onclick="window.executeInstagramCollabPublish('${rootId}', true)"
                    style="flex: 1; min-width: 180px; padding: 11px 14px; border-radius: 8px; border: 1.5px solid #be123c; background: #fff; color: #be123c; font-weight: 800; font-size: 12.5px; cursor: pointer;"
                  >
                    🧪 ペイロード検証（ドライラン）
                  </button>
                  <button
                    type="button"
                    id="${rootId}-btn-publish"
                    onclick="window.executeInstagramCollabPublish('${rootId}', false)"
                    style="flex: 2; min-width: 240px; padding: 12px 18px; border-radius: 8px; border: none; background: linear-gradient(135deg, #833ab4 0%, #e1306c 60%, #fd1d1d 100%); color: #fff; font-weight: 900; font-size: 13.5px; cursor: pointer; box-shadow: 0 4px 14px rgba(225, 48, 108, 0.35);"
                  >
                    🚀 ご縁ガール運営Instagramへリール＋共同投稿招待を自動送信
                  </button>
                </div>

                <!-- 進行状況・結果表示エリア -->
                <div id="${rootId}-progress-area" style="display: none; margin-top: 12px; background: #fff; border: 1px solid #fda4af; border-radius: 8px; padding: 12px; font-size: 12.5px;"></div>
              </div>
            </div>
          </div>

          <!-- 送信履歴テーブル -->
          <div style="border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden;">
            <div style="background: #f8fafc; padding: 10px 14px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center;">
              <strong style="font-size: 13px; color: #0f172a;">📜 Instagram リール自動投稿＆共同投稿招待（collaborators）送信履歴（${historyList.length}件）</strong>
              <button type="button" class="btn btn-secondary btn-sm" onclick="window.refreshInstagramCollabHistory('${rootId}')" style="font-size: 11px; padding: 2px 8px;">🔄 履歴更新</button>
            </div>
            <div class="table-container" style="padding: 10px; max-height: 240px; overflow-y: auto;">
              <table class="data-table" style="width: 100%; font-size: 12px;">
                <thead>
                  <tr>
                    <th>日時</th>
                    <th>モード</th>
                    <th>対象店舗</th>
                    <th>共同投稿招待先 (collaborators)</th>
                    <th>ステータス / 投稿URL</th>
                  </tr>
                </thead>
                <tbody>
                  ${
                    historyList.length === 0
                      ? `<tr><td colspan="5" style="text-align:center; padding:16px; color:#64748b;">まだ送信履歴はありません。上のボタンからドライラン検証または自動投稿を実行できます。</td></tr>`
                      : historyList
                          .map(
                            h => `
                        <tr>
                          <td><small>${escapeHtml(String(h.createdAt || '').replace('T', ' ').slice(0, 19))}</small></td>
                          <td>
                            <span style="padding:2px 8px; border-radius:999px; font-size:10.5px; font-weight:800; background:${h.mode === 'LIVE' ? '#dcfce7' : '#e0f2fe'}; color:${h.mode === 'LIVE' ? '#166534' : '#0369a1'};">
                              ${h.mode === 'LIVE' ? '本番投稿' : 'ドライラン検証'}
                            </span>
                          </td>
                          <td><strong>${escapeHtml(h.storeName || '-')}</strong></td>
                          <td>
                            ${
                              Array.isArray(h.collaborators) && h.collaborators.length > 0
                                ? h.collaborators
                                    .map(
                                      u =>
                                        `<a href="https://www.instagram.com/${encodeURIComponent(u)}/" target="_blank" style="display:inline-block; background:#ffe4e6; color:#be123c; font-weight:800; padding:2px 8px; border-radius:999px; text-decoration:none; margin-right:4px;">@${escapeHtml(u)} ↗</a>`
                                    )
                                    .join('')
                                : '<span style="color:#94a3b8;">単独投稿（指定なし）</span>'
                            }
                          </td>
                          <td>
                            <strong style="color:#16a34a;">✔ ${escapeHtml(h.status || '完了')}</strong>
                            ${
                              h.permalink
                                ? `<br><a href="${escapeHtml(h.permalink)}" target="_blank" style="color:#0284c7; font-weight:700;">Instagramで確認 ↗</a>`
                                : ''
                            }
                          </td>
                        </tr>
                      `
                          )
                          .join('')
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  /**
   * 共同投稿アカウント入力欄のリアルタイムプレビュー更新
   */
  window.updateIgCollabPreviewBadge = function (rootId) {
    const input = document.getElementById(`${rootId}-collaborators`);
    const badge = document.getElementById(`${rootId}-collab-badge-preview`);
    if (!input || !badge) return;
    const cleanCollabs = parseCollaboratorUsernames(input.value);
    if (cleanCollabs.length > 0) {
      badge.innerHTML = `✅ API送信 <code>collaborators</code> パラメータ: <strong>${escapeHtml(JSON.stringify(cleanCollabs))}</strong>（${cleanCollabs
        .map(
          u =>
            `<a href="https://www.instagram.com/${encodeURIComponent(u)}/" target="_blank" style="color:#e11d48;font-weight:800;">@${escapeHtml(u)} ↗</a>`
        )
        .join(', ')} へ共同投稿招待を自動送信）`;
    } else {
      badge.innerHTML =
        '⚠️ 共同投稿アカウントが未入力です（空欄の場合はご縁ガール単独リール投稿になります）';
    }
  };

  /**
   * 登録店舗セレクター変更時に店舗名・共同投稿用アカウント・キャプションを反映
   */
  window.onSelectSpotForInstagramCollab = function (rootId, spotKey) {
    const spots = collectSpotsForInstagramCollab();
    const matched = spots.find(s => s.key === spotKey);
    if (!matched) return;

    const storeInput = document.getElementById(`${rootId}-store-name`);
    const collabInput = document.getElementById(`${rootId}-collaborators`);
    const captionInput = document.getElementById(`${rootId}-caption`);

    if (storeInput) storeInput.value = matched.name;
    if (collabInput) {
      collabInput.value = matched.collabUsername ? `@${matched.collabUsername}` : '';
      window.updateIgCollabPreviewBadge(rootId);
    }
    if (captionInput && (!captionInput.value.trim() || captionInput.value.includes('ご縁ガール公式地域紹介リール'))) {
      window.generateDefaultIgCollabCaption(rootId, matched);
    }
  };

  /**
   * 手動制作スタジオ（工程11・12・13）から動画URLとキャプションを同期
   */
  window.syncStudioDataToIgCollab = function (rootId) {
    const preset = buildDefaultFormPreset();
    const storeInput = document.getElementById(`${rootId}-store-name`);
    const collabInput = document.getElementById(`${rootId}-collaborators`);
    const videoInput = document.getElementById(`${rootId}-video-url`);
    const videoPreview = document.getElementById(`${rootId}-video-preview`);
    const captionInput = document.getElementById(`${rootId}-caption`);

    if (storeInput && preset.storeName) storeInput.value = preset.storeName;
    if (collabInput && preset.collaboratorsInput) {
      collabInput.value = preset.collaboratorsInput;
      window.updateIgCollabPreviewBadge(rootId);
    }
    if (videoInput && preset.videoUrl) {
      videoInput.value = preset.videoUrl;
      if (videoPreview) videoPreview.src = preset.videoUrl;
    }
    if (captionInput && preset.caption) {
      captionInput.value = preset.caption;
    }
  };

  /**
   * 店舗情報からInstagram共同投稿用の最適化キャプションを自動生成
   */
  window.generateDefaultIgCollabCaption = function (rootId, spotObj = null) {
    const storeName =
      (spotObj && spotObj.name) ||
      document.getElementById(`${rootId}-store-name`)?.value?.trim() ||
      'ご紹介スポット';
    const collabInput = document.getElementById(`${rootId}-collaborators`)?.value || '';
    const collabs = parseCollaboratorUsernames(collabInput);
    const mentionText = collabs.length > 0 ? `（ @${collabs[0]} ）` : '';
    const wishText =
      spotObj && spotObj.videoWish
        ? `\n💡 注目ポイント：${spotObj.videoWish}\n`
        : '\n💡 地域の素敵なご縁をつなぐおすすめスポットをご紹介！\n';

    const cleanTag = storeName.replace(/[\s　・/／()（）「」『』]+/g, '');
    const caption = [
      `✨【ご縁ガール × ${storeName} 共同紹介リール】✨`,
      `今回ご紹介するのは「${storeName}」様${mentionText}です！`,
      wishText.trim(),
      `気になった方はぜひ右下の「保存リボン🔖」を押して、お出かけの参考にしてくださいね！`,
      ``,
      `#${cleanTag} #ご縁ガール #地域活性化 #おすすめスポット #リール動画 #コラボ投稿`
    ].join('\n');

    const captionInput = document.getElementById(`${rootId}-caption`);
    if (captionInput) captionInput.value = caption;
  };

  /**
   * トークン＆IGビジネスアカウントIDの接続テスト
   */
  window.verifyInstagramCollabToken = async function (rootId) {
    const igUserId = document.getElementById(`${rootId}-ig-user-id`)?.value?.trim() || '';
    const accessToken = document.getElementById(`${rootId}-ig-token`)?.value?.trim() || '';
    const statusEl = document.getElementById(`${rootId}-token-status`);
    if (statusEl) {
      statusEl.style.color = '#0369a1';
      statusEl.textContent = '⏳ Meta Instagram Graph API へ接続確認中...';
    }
    saveOverrides(igUserId, accessToken);
    try {
      const res = await callInstagramPublishApi('POST', {
        action: 'verify_token',
        igUserIdOverride: igUserId,
        accessTokenOverride: accessToken
      });
      latestApiStatus.configured = true;
      latestApiStatus.account = res.account;
      if (statusEl) {
        statusEl.style.color = '#166534';
        statusEl.innerHTML = `✅ 接続成功！ ご縁ガール運営アカウント: <strong>@${escapeHtml(res.account.username || '')}</strong> (${escapeHtml(res.account.name || res.account.id)})`;
      }
    } catch (err) {
      if (statusEl) {
        statusEl.style.color = '#dc2626';
        statusEl.textContent = `⚠️ 接続エラー: ${err.message}`;
      }
    }
  };

  /**
   * リール動画＋共同投稿招待（collaborators）の自動送信実行
   */
  window.executeInstagramCollabPublish = async function (rootId, isDryRun = false) {
    const storeName = document.getElementById(`${rootId}-store-name`)?.value?.trim() || '対象店舗';
    const spotId = document.getElementById(`${rootId}-spot-select`)?.value?.trim() || '';
    const rawCollaborators = document.getElementById(`${rootId}-collaborators`)?.value?.trim() || '';
    const collaborators = parseCollaboratorUsernames(rawCollaborators);
    const videoUrl = document.getElementById(`${rootId}-video-url`)?.value?.trim() || '';
    const caption = document.getElementById(`${rootId}-caption`)?.value?.trim() || '';
    const shareToFeed = Boolean(document.getElementById(`${rootId}-share-to-feed`)?.checked);
    const igUserIdOverride = document.getElementById(`${rootId}-ig-user-id`)?.value?.trim() || '';
    const accessTokenOverride = document.getElementById(`${rootId}-ig-token`)?.value?.trim() || '';

    if (igUserIdOverride || accessTokenOverride) {
      saveOverrides(igUserIdOverride, accessTokenOverride);
    }

    const progressEl = document.getElementById(`${rootId}-progress-area`);
    const btnPublish = document.getElementById(`${rootId}-btn-publish`);
    const btnDryRun = document.getElementById(`${rootId}-btn-dryrun`);

    if (!videoUrl) {
      alert('公開するリール動画のURL（MP4）を入力してください。');
      return;
    }

    if (!isDryRun && collaborators.length > 0) {
      const ok = confirm(
        `【Instagram リール自動投稿 ＋ 共同投稿招待の送信確認】\n\n` +
          `・対象店舗: ${storeName}\n` +
          `・共同投稿招待先 (collaborators): ${collaborators.map(u => '@' + u).join(', ')}\n` +
          `・動画URL: ${videoUrl}\n\n` +
          `ご縁ガール運営Instagramへリール動画を投稿し、上記アカウントへ共同投稿（コラボ投稿）の招待を自動送信します。よろしいですか？`
      );
      if (!ok) return;
    }

    if (btnPublish) btnPublish.disabled = true;
    if (btnDryRun) btnDryRun.disabled = true;
    if (progressEl) {
      progressEl.style.display = 'block';
      progressEl.innerHTML = `
        <div style="color:#0369a1; font-weight:800;">
          ⏳ Step 1/3: Instagram Graph API メディアコンテナ（<code>media_type=REELS</code>, <code>collaborators=${escapeHtml(JSON.stringify(collaborators))}</code>）を作成中...
        </div>
      `;
    }

    try {
      // Step 1: コンテナ作成（またはドライラン）
      const step1 = await callInstagramPublishApi('POST', {
        action: isDryRun ? 'publish_reel' : 'create_container',
        dryRun: isDryRun,
        storeName,
        spotId,
        videoUrl,
        caption,
        collaborators,
        shareToFeed,
        igUserIdOverride,
        accessTokenOverride
      });

      // ドライラン（または環境変数未設定時のシミュレーション検証完了）
      if (step1.mode === 'DRY_RUN') {
        if (step1.record) saveLocalPublishRecord(step1.record);
        if (progressEl) {
          progressEl.innerHTML = `
            <div style="color:#166534; font-weight:800; margin-bottom:6px;">
              ✅ ${escapeHtml(step1.message)}
            </div>
            <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:8px 10px; font-family:monospace; font-size:11.5px; color:#1e293b; white-space:pre-wrap;">POST ${escapeHtml(step1.requestPreview?.endpoint || '')}\n${escapeHtml(JSON.stringify(step1.requestPreview?.payload || {}, null, 2))}</div>
          `;
        }
        await refreshInstagramApiStatus();
        return;
      }

      const creationId = step1.creationId;
      if (progressEl) {
        progressEl.innerHTML = `
          <div style="color:#0369a1; font-weight:800;">
            ⏳ Step 2/3: コンテナ作成完了（ID: <code>${escapeHtml(creationId)}</code>）。Instagramサーバーでの動画エンコード完了（<code>FINISHED</code>）を待機しています...
          </div>
        `;
      }

      // Step 2: ステータス確認ポーリング（最大15回 × 3秒 = 45秒）
      let statusCode = 'IN_PROGRESS';
      let statusDetail = '';
      for (let attempt = 1; attempt <= 15; attempt++) {
        await new Promise(r => setTimeout(r, 3000));
        const checkRes = await callInstagramPublishApi('POST', {
          action: 'check_container',
          creationId,
          igUserIdOverride,
          accessTokenOverride
        });
        statusCode = checkRes.statusCode || 'IN_PROGRESS';
        statusDetail = checkRes.statusDetail || '';
        if (progressEl) {
          progressEl.innerHTML = `
            <div style="color:#0369a1; font-weight:800;">
              ⏳ Step 2/3: Instagramエンコード確認中（${attempt}/15回目: <code>${escapeHtml(statusCode)}</code>）...
            </div>
          `;
        }
        if (statusCode === 'FINISHED') break;
        if (statusCode === 'ERROR' || statusCode === 'EXPIRED') {
          throw new Error(`Instagram動画コンテナ処理エラー (${statusCode}): ${statusDetail}`);
        }
      }

      if (statusCode !== 'FINISHED') {
        throw new Error(
          `動画のエンコードがまだ進行中です（status: ${statusCode}）。数十秒後に再度お試しください。`
        );
      }

      // Step 3: リール公開＆共同投稿招待の送信
      if (progressEl) {
        progressEl.innerHTML = `
          <div style="color:#0369a1; font-weight:800;">
            ⏳ Step 3/3: エンコード完了！ <code>media_publish</code> を実行してリール公開＆共同投稿招待を送信中...
          </div>
        `;
      }

      const pubRes = await callInstagramPublishApi('POST', {
        action: 'publish_container',
        creationId,
        storeName,
        spotId,
        videoUrl,
        caption,
        collaborators,
        shareToFeed,
        igUserIdOverride,
        accessTokenOverride
      });

      if (pubRes.record) saveLocalPublishRecord(pubRes.record);
      await refreshInstagramApiStatus();

      if (progressEl) {
        progressEl.innerHTML = `
          <div style="color:#166534; font-weight:900; font-size:13.5px; margin-bottom:6px;">
            🎉 ご縁ガール運営Instagramへのリール投稿＋共同投稿招待の自動送信が完了しました！
          </div>
          <div style="font-size:12px; color:#1e293b; line-height:1.6;">
            ・公開メディアID: <code>${escapeHtml(pubRes.mediaId || '')}</code><br>
            ・共同投稿招待送信先: <strong>${collaborators.length > 0 ? escapeHtml(collaborators.map(u => '@' + u).join(', ')) : '単独投稿'}</strong><br>
            ${
              pubRes.permalink
                ? `・公開リールURL: <a href="${escapeHtml(pubRes.permalink)}" target="_blank" style="color:#e11d48; font-weight:800;">${escapeHtml(pubRes.permalink)} ↗</a>`
                : ''
            }
          </div>
        `;
      }
    } catch (err) {
      if (progressEl) {
        progressEl.innerHTML = `
          <div style="color:#dc2626; font-weight:800;">
            ⚠️ エラーが発生しました: ${escapeHtml(err.message)}
          </div>
        `;
      }
    } finally {
      if (btnPublish) btnPublish.disabled = false;
      if (btnDryRun) btnDryRun.disabled = false;
    }
  };

  window.refreshInstagramCollabHistory = function (rootId) {
    refreshInstagramApiStatus(rootId);
  };

  /**
   * どこからでもワンクリックで起動できるモーダル表示関数
   */
  window.openInstagramCollabPublishModal = function (customPreset = {}) {
    let modal = document.getElementById('goen-ig-collab-publish-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'goen-ig-collab-publish-modal';
      modal.style.cssText =
        'position:fixed; inset:0; background:rgba(15,23,42,0.75); backdrop-filter:blur(3px); z-index:999999; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';
      modal.addEventListener('click', e => {
        if (e.target === modal) modal.style.display = 'none';
      });
      document.body.appendChild(modal);
    }

    modal.style.display = 'flex';
    modal.innerHTML = `
      <div style="background:#fff; width:100%; max-width:1040px; max-height:92vh; overflow-y:auto; border-radius:16px; box-shadow:0 20px 50px rgba(0,0,0,0.4); position:relative; padding:16px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; padding:0 4px;">
          <strong style="font-size:14px; color:#831843;">📸 Instagram リール自動投稿 ＆ 共同投稿（コラボ投稿）招待ランチャー</strong>
          <button type="button" onclick="document.getElementById('goen-ig-collab-publish-modal').style.display='none'" style="border:none; background:#f1f5f9; color:#334155; font-size:20px; font-weight:800; width:34px; height:34px; border-radius:999px; cursor:pointer;">×</button>
        </div>
        <div id="goen-ig-collab-modal-body"></div>
      </div>
    `;

    const bodyEl = document.getElementById('goen-ig-collab-modal-body');
    renderInstagramCollabSection(bodyEl, customPreset);
  };

  window.renderInstagramCollabSection = renderInstagramCollabSection;
  window.extractCleanIgUsername = extractCleanIgUsername;
  window.parseCollaboratorUsernames = parseCollaboratorUsernames;
  window.formatCollaboratorsDisplay = formatCollaboratorsDisplay;
})();

