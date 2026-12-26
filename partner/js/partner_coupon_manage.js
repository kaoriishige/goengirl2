(function () {
  "use strict";

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function parseAddressArea(addr) {
    const s = String(addr || "").trim();
    const pm = s.match(/^(東京都|北海道|(?:京都|大阪)府|.{2,3}県)/);
    const prefecture = pm ? pm[1] : "";
    const rest = prefecture ? s.slice(prefecture.length) : s;
    const mm = rest.match(/^([^0-9０-９\-－\s]+?[市区町村郡](?:[^0-9０-９\-－\s]+?[町村])?)/);
    let municipality = mm ? mm[1] : "";
    if (municipality.includes("郡")) {
      const sub = municipality.split("郡")[1];
      if (sub) municipality = sub;
    }
    return { prefecture, municipality };
  }

  function getPartnerContext() {
    let storeId = "";
    let token = "";
    let storeName = "";
    let address = "";

    const qp = new URLSearchParams(location.search);
    const urlToken = qp.get("token");
    if (urlToken) token = String(urlToken).trim();

    // 1. 運営者プレビューの店舗切替プルダウン（最優先）
    const adminSelect = document.getElementById("select-active-partner-shop");
    if (adminSelect && adminSelect.value) {
      storeId = String(adminSelect.value).trim();
    }

    // 2. partner.js の partnerStore / PartnerDB
    if (!storeId && typeof partnerStore !== "undefined" && partnerStore?.currentShopId) {
      storeId = String(partnerStore.currentShopId).trim();
    }
    if (!storeId && window.PartnerDB?.currentShopId) {
      storeId = String(window.PartnerDB.currentShopId).trim();
    }

    // 3. 画面表示中の店舗ID（"ID: C001" 形式）
    if (!storeId) {
      const idEl = document.getElementById("display-partner-shop-id");
      const rawId = String(idEl?.textContent || "").replace(/^ID:\s*/i, "").trim();
      if (rawId && rawId !== "-" && rawId !== "未選択") {
        storeId = rawId;
      }
    }

    // 4. セッションストレージ
    try {
      const sessRaw = sessionStorage.getItem("goen_girl_partner_session");
      if (sessRaw) {
        const sess = JSON.parse(sessRaw);
        if (!storeId && sess?.shopId) storeId = String(sess.shopId).trim();
        if (!storeName && sess?.shopName) storeName = String(sess.shopName).trim();
        if (!token && sess?.token) token = String(sess.token).trim();
      }
    } catch (_) {}

    // 5. URLパラメータ（shopId / shop_id / id）
    if (!storeId) {
      const qid = qp.get("shopId") || qp.get("shop_id") || qp.get("id");
      if (qid) storeId = String(qid).trim();
    }

    // 6. 店舗詳細（店舗名・住所・トークン）を partnerStore / PartnerDB / localStorage から補完
    let shopInfo = null;
    if (typeof partnerStore !== "undefined" && partnerStore?.data) {
      const shop = (storeId && partnerStore.data[storeId]) ||
        (typeof partnerStore.getCurrentShop === "function" ? partnerStore.getCurrentShop() : null);
      if (shop?.info) shopInfo = shop.info;
    }
    if (!shopInfo && window.PartnerDB && typeof window.PartnerDB.getCurrentShop === "function") {
      const shop = window.PartnerDB.getCurrentShop();
      if (shop?.info) shopInfo = shop.info;
    }
    if (!shopInfo && storeId) {
      try {
        const dbRaw = localStorage.getItem("goen_girl_partner_db");
        if (dbRaw) {
          const db = JSON.parse(dbRaw);
          if (db?.[storeId]?.info) shopInfo = db[storeId].info;
        }
      } catch (_) {}
    }

    if (shopInfo) {
      if (!storeName && shopInfo.name) storeName = String(shopInfo.name).trim();
      if (!address && shopInfo.address) address = String(shopInfo.address).trim();
      if (!token && shopInfo.token) token = String(shopInfo.token).trim();
    }

    if (!storeName) {
      const nameEl = document.getElementById("display-partner-shop-name");
      const rawName = String(nameEl?.textContent || "").trim();
      if (rawName && rawName !== "提携店舗") storeName = rawName;
    }

    try {
      if (!token) {
        token = String(localStorage.getItem("goen_partner_auth_token_v1") || "").trim();
      }
    } catch (_) {}

    return { storeId, token, storeName, address };
  }

  let editingCouponId = "";
  let defaultArea = { storeId: "", storeName: "", prefecture: "", municipality: "", address: "" };
  let activeSubMode = "coupon";

  function getHpPageUrl(storeId) {
    if (String(storeId || "").toUpperCase() === "C007") {
      return "/shops/nonnonya/";
    }
    return `/store-app/?store=${encodeURIComponent(storeId || "C007")}`;
  }

  function getAppPageUrl(storeId) {
    return `/store-app/?store=${encodeURIComponent(storeId || "C007")}&preview=partner`;
  }

  function switchSubMode(tab, mode) {
    activeSubMode = mode || "coupon";
    const panels = {
      coupon: tab.querySelector("#pcm-panel-coupon"),
      app: tab.querySelector("#pcm-panel-app-page"),
      hp: tab.querySelector("#pcm-panel-hp-page")
    };
    Object.entries(panels).forEach(([k, el]) => {
      if (el) el.hidden = k !== activeSubMode;
    });
    tab.querySelectorAll(".pcm-subtab-btn").forEach((btn) => {
      const isAct = btn.getAttribute("data-subtab") === activeSubMode;
      btn.style.background = isAct ? "linear-gradient(135deg,#0284c7,#0369a1)" : "#fff";
      btn.style.color = isAct ? "#fff" : "#334155";
      btn.style.borderColor = isAct ? "#0284c7" : "#cbd5e1";
    });
  }

  function ensureShell() {
    const tab = document.getElementById("tab-partner-coupon-manage");
    if (!tab) return null;
    if (!tab.dataset.initialized) {
      tab.dataset.initialized = "1";
      tab.innerHTML = `
        <div style="max-width:1240px;margin:0 auto 14px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <button type="button" class="pcm-subtab-btn" data-subtab="coupon" style="padding:10px 16px;border-radius:10px;border:1.5px solid #0284c7;background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;font-size:13.5px;font-weight:800;cursor:pointer;">
            🎟️ 割引クーポン登録・管理
          </button>
          <button type="button" class="pcm-subtab-btn" data-subtab="app" style="padding:10px 16px;border-radius:10px;border:1.5px solid #cbd5e1;background:#fff;color:#334155;font-size:13.5px;font-weight:800;cursor:pointer;">
            📱 縁musubiアプリ ページ情報管理
          </button>
          <button type="button" class="pcm-subtab-btn" data-subtab="hp" style="padding:10px 16px;border-radius:10px;border:1.5px solid #cbd5e1;background:#fff;color:#334155;font-size:13.5px;font-weight:800;cursor:pointer;">
            🌐 公式ホームページ情報管理
          </button>
        </div>

        <div id="pcm-panel-coupon">
        <div class="card" style="max-width:760px;margin:0 auto 18px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <div>
              <span style="display:inline-block;background:#fef3c7;color:#92400e;font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;margin-bottom:6px;">
                🎟️ ご縁クーポン管理（複数入力可・来店回数制限なし）
              </span>
              <h2 style="margin:0;font-size:20px;color:#0f172a;">自店の割引クーポン登録・管理</h2>
            </div>
            <button type="button" id="pcm-reload-btn" class="btn btn-secondary btn-sm">🔄 再読み込み</button>
          </div>
          <p id="pcm-store-meta" style="margin:0 0 8px;font-size:13px;color:#475569;">店舗情報を確認中…</p>
          <p style="margin:0 0 14px;font-size:13px;color:#64748b;line-height:1.6;">
            ご縁アプリ内の「ご縁クーポン」に表示されます。設置店は複数の割引クーポンを登録でき、会員の来店回数制限はありません（利用された会員の割引クーポンを使用済みにしてください）。
          </p>
          <div id="pcm-auth-status" style="font-size:13px;font-weight:700;margin-bottom:12px;"></div>

          <form id="pcm-form" hidden>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;padding:8px 12px;border-radius:8px;background:#f8fafc;border:1px solid #e2e8f0;">
              <strong id="pcm-form-mode" style="font-size:13px;color:#0f172a;">➕ 新しい割引クーポンを追加登録</strong>
              <button type="button" id="pcm-cancel-edit-btn" class="btn btn-secondary btn-sm" hidden>新規追加に戻る</button>
            </div>
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;margin-bottom:14px;">
              <div style="font-size:11.5px;font-weight:800;color:#475569;margin-bottom:8px;">🏪 店舗登録情報（自動登録）</div>
              <div style="display:grid;grid-template-columns:140px 1fr;gap:8px;margin-bottom:8px;">
                <div>
                  <label for="pcm-store-id" style="display:block;font-size:11.5px;font-weight:700;color:#64748b;margin-bottom:2px;">店舗ID</label>
                  <input id="pcm-store-id" class="form-input" readonly style="background:#eef2f6;color:#475569;font-family:monospace;font-size:12.5px;padding:7px 10px;">
                </div>
                <div>
                  <label for="pcm-store-name" style="display:block;font-size:11.5px;font-weight:700;color:#64748b;margin-bottom:2px;">店舗名</label>
                  <input id="pcm-store-name" class="form-input" required maxlength="200" readonly style="background:#eef2f6;color:#0f172a;font-weight:700;font-size:13px;padding:7px 10px;">
                </div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
                <div>
                  <label for="pcm-prefecture" style="display:block;font-size:11.5px;font-weight:700;color:#64748b;margin-bottom:2px;">都道府県</label>
                  <input id="pcm-prefecture" class="form-input" required maxlength="30" readonly style="background:#eef2f6;color:#0f172a;font-size:12.5px;padding:7px 10px;">
                </div>
                <div>
                  <label for="pcm-municipality" style="display:block;font-size:11.5px;font-weight:700;color:#64748b;margin-bottom:2px;">市町村</label>
                  <input id="pcm-municipality" class="form-input" required maxlength="60" readonly style="background:#eef2f6;color:#0f172a;font-size:12.5px;padding:7px 10px;">
                </div>
              </div>
              <div>
                <label for="pcm-address" style="display:block;font-size:11.5px;font-weight:700;color:#64748b;margin-bottom:2px;">店舗住所</label>
                <input id="pcm-address" class="form-input" maxlength="300" readonly style="background:#eef2f6;color:#0f172a;font-size:12.5px;padding:7px 10px;">
              </div>
            </div>
            <div style="margin-bottom:12px;">
              <label for="pcm-product" style="display:block;font-size:13px;font-weight:700;margin-bottom:4px;">商品名（割引対象となる商品・メニュー名）</label>
              <input id="pcm-product" class="form-input" required maxlength="80" placeholder="例：ご宿泊料金 / ランチセット / カフェメニュー">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px;">
              <div>
                <label for="pcm-discount" style="display:block;font-size:13px;font-weight:700;margin-bottom:4px;">割引金額（円 / 1P=1円）</label>
                <input id="pcm-discount" class="form-input" type="number" min="1" max="100000" required placeholder="例：500">
              </div>
              <div>
                <label for="pcm-expires" style="display:block;font-size:13px;font-weight:700;margin-bottom:4px;">有効期限</label>
                <input id="pcm-expires" class="form-input" type="date" required>
              </div>
            </div>
            <button type="submit" id="pcm-submit-btn" class="btn btn-primary" style="width:100%;">💾 この割引クーポンを登録する</button>
            <p id="pcm-form-status" style="font-size:13px;font-weight:700;margin-top:10px;min-height:20px;"></p>
          </form>
        </div>

        <div class="card" id="pcm-list-card" style="max-width:760px;margin:0 auto;" hidden>
          <h3 style="margin:0 0 12px;font-size:16px;color:#0f172a;">📱 登録中の割引クーポン一覧（ご縁アプリ掲載中）</h3>
          <div id="pcm-coupon-list"></div>
        </div>
        </div>

        <!-- 📱 縁musubiアプリ ページ情報管理（実ページを開いて見ながら編集） -->
        <div id="pcm-panel-app-page" hidden style="max-width:1240px;margin:0 auto;">
          <div style="display:grid;grid-template-columns:minmax(320px,1fr) minmax(340px,430px);gap:18px;align-items:start;">
            <div class="card" style="margin:0;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
                <div>
                  <span style="display:inline-block;background:#e0f2fe;color:#0369a1;font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;margin-bottom:6px;">
                    📱 縁musubiアプリ 店舗ページ連動
                  </span>
                  <h2 style="margin:0;font-size:19px;color:#0f172a;">縁musubiアプリ ページ情報管理</h2>
                </div>
                <a id="pcm-app-open-link" href="/store-app/?store=C007" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm" style="text-decoration:none;">🔗 別タブで開く</a>
              </div>
              <p style="margin:0 0 12px;font-size:12.5px;color:#64748b;line-height:1.6;">
                右側のライブプレビューを見ながらリアルタイム情報や基本情報を編集できます。保存・投稿すると即座に右の画面へ反映されます。
              </p>

              <!-- ⚡ リアルタイム情報（今日のお知らせ：アプリ＆公式HP同時反映） -->
              <div style="background:#f0fdf4;border:1.5px solid #86efac;border-radius:10px;padding:12px;margin-bottom:16px;">
                <div style="font-size:13px;font-weight:800;color:#166534;margin-bottom:6px;">⚡ リアルタイム情報（今日のお知らせ・入荷情報：10秒更新）</div>
                <p style="margin:0 0 8px;font-size:11.5px;color:#15803d;">投稿すると縁musubiアプリと公式ホームページの両方に即時反映されます。</p>
                <textarea id="pcm-app-post-text" class="form-input" rows="2" maxlength="400" placeholder="例：本日も完熟とちあいか＆焼き芋が入荷しました！"></textarea>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px;">
                  <input type="file" id="pcm-app-post-photo" accept="image/jpeg,image/png,image/webp" style="font-size:12px;max-width:220px;">
                  <button type="button" id="pcm-app-post-btn" class="btn btn-primary btn-sm" style="background:#15803d;border:none;">📢 リアルタイム公開</button>
                  <span id="pcm-app-post-status" style="font-size:12px;font-weight:700;color:#15803d;"></span>
                </div>
                <div id="pcm-app-post-list" style="margin-top:8px;display:flex;flex-direction:column;gap:6px;"></div>
              </div>

              <form id="pcm-app-page-form">
                <div style="margin-bottom:10px;">
                  <label for="pcm-app-tagline" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">ひとことキャッチコピー</label>
                  <input id="pcm-app-tagline" class="form-input" maxlength="160" placeholder="例：那須塩原・地元農家の朝採れ野菜と旬の恵み">
                </div>
                <div style="margin-bottom:10px;">
                  <label for="pcm-app-desc" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">店舗紹介文</label>
                  <textarea id="pcm-app-desc" class="form-input" rows="4" maxlength="1000" placeholder="お店の特徴・こだわり・おすすめポイントを入力"></textarea>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
                  <div>
                    <label for="pcm-app-hours" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">営業時間</label>
                    <input id="pcm-app-hours" class="form-input" maxlength="200" placeholder="例：9:00〜17:00">
                  </div>
                  <div>
                    <label for="pcm-app-closed" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">定休日</label>
                    <input id="pcm-app-closed" class="form-input" maxlength="200" placeholder="例：水曜定休 / 不定休">
                  </div>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
                  <div>
                    <label for="pcm-app-phone" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">電話番号</label>
                    <input id="pcm-app-phone" class="form-input" maxlength="60" placeholder="例：0287-XX-XXXX">
                  </div>
                  <div>
                    <label for="pcm-app-address" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">住所</label>
                    <input id="pcm-app-address" class="form-input" maxlength="300" placeholder="例：栃木県那須塩原市島方534-3">
                  </div>
                </div>
                <div style="margin-bottom:10px;">
                  <label for="pcm-app-access" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">アクセス・駐車場案内</label>
                  <input id="pcm-app-access" class="form-input" maxlength="300" placeholder="例：JR那須塩原駅から車で約10分・駐車場あり">
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
                  <div>
                    <label for="pcm-app-official-url" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">公式ホームページURL</label>
                    <input id="pcm-app-official-url" class="form-input" type="url" maxlength="600" placeholder="https://goengirl.com/shops/nonnonya/">
                  </div>
                  <div>
                    <label for="pcm-app-sns-url" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">公式SNS URL（Instagram等）</label>
                    <input id="pcm-app-sns-url" class="form-input" type="url" maxlength="600" placeholder="https://www.instagram.com/...">
                  </div>
                </div>
                <div style="margin-bottom:14px;">
                  <label for="pcm-app-map-url" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">Googleマップ URL</label>
                  <input id="pcm-app-map-url" class="form-input" type="url" maxlength="600" placeholder="https://maps.app.goo.gl/...">
                </div>
                <button type="submit" id="pcm-app-save-btn" class="btn btn-primary" style="width:100%;">💾 保存して縁musubiアプリへ即反映</button>
                <p id="pcm-app-status" style="font-size:13px;font-weight:700;margin-top:10px;min-height:20px;"></p>
              </form>
            </div>
            <div class="card" style="margin:0;padding:12px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;">
                <strong style="font-size:13px;color:#0f172a;">📱 縁musubiアプリ 実画面プレビュー</strong>
                <button type="button" id="pcm-app-preview-reload" class="btn btn-secondary btn-sm">🔄 更新</button>
              </div>
              <iframe id="pcm-app-preview-frame" title="縁musubiアプリ プレビュー" style="width:100%;height:700px;border:2px solid #cbd5e1;border-radius:16px;background:#fff;"></iframe>
            </div>
          </div>
        </div>

        <!-- 🌐 公式ホームページ情報管理（実ページを開いて見ながら編集） -->
        <div id="pcm-panel-hp-page" hidden style="max-width:1240px;margin:0 auto;">
          <div style="display:grid;grid-template-columns:minmax(320px,460px) minmax(360px,1fr);gap:18px;align-items:start;">
            <div class="card" style="margin:0;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
                <div>
                  <span style="display:inline-block;background:#dcfce7;color:#166534;font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;margin-bottom:6px;">
                    🌐 公式ホームページ連動（公開用URL）
                  </span>
                  <h2 style="margin:0;font-size:19px;color:#0f172a;">公式ホームページ情報管理</h2>
                </div>
                <a id="pcm-hp-open-link" href="/shops/nonnonya/" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm" style="text-decoration:none;">🔗 別タブで開く</a>
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:7px 10px;margin-bottom:10px;">
                <span style="font-size:11.5px;font-weight:800;color:#475569;">公開URL：</span>
                <input id="pcm-hp-url-display" readonly style="flex:1;min-width:180px;border:none;background:transparent;font-family:monospace;font-size:12px;color:#0f172a;outline:none;" onclick="this.select()">
                <button type="button" id="pcm-hp-url-copy" class="btn btn-secondary btn-sm" style="padding:3px 9px;font-size:11.5px;">📋 コピー</button>
              </div>
              <p id="pcm-hp-note" style="margin:0 0 12px;font-size:12.5px;color:#64748b;line-height:1.6;">
                右側の公式ホームページを見ながら、リアルタイムお知らせや見出し・営業案内を修正できます。
              </p>

              <!-- ⚡ リアルタイム情報（今日のお知らせ：公式HP＆アプリ同時反映） -->
              <div style="background:#f0fdf4;border:1.5px solid #86efac;border-radius:10px;padding:12px;margin-bottom:16px;">
                <div style="font-size:13px;font-weight:800;color:#166534;margin-bottom:6px;">⚡ リアルタイム情報（今日のお知らせ・入荷情報：10秒更新）</div>
                <p style="margin:0 0 8px;font-size:11.5px;color:#15803d;">投稿すると公式ホームページと縁musubiアプリの両方に即時反映されます。</p>
                <textarea id="pcm-hp-post-text" class="form-input" rows="2" maxlength="400" placeholder="例：本日も完熟とちあいか＆焼き芋が入荷しました！"></textarea>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px;">
                  <input type="file" id="pcm-hp-post-photo" accept="image/jpeg,image/png,image/webp" style="font-size:12px;max-width:220px;">
                  <button type="button" id="pcm-hp-post-btn" class="btn btn-primary btn-sm" style="background:#15803d;border:none;">📢 リアルタイム公開</button>
                  <span id="pcm-hp-post-status" style="font-size:12px;font-weight:700;color:#15803d;"></span>
                </div>
                <div id="pcm-hp-post-list" style="margin-top:8px;display:flex;flex-direction:column;gap:6px;"></div>
              </div>

              <form id="pcm-hp-page-form">
                <div style="margin-bottom:10px;">
                  <label for="pcm-hp-hero-title" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">トップ大見出し（改行で2行に分かれます）</label>
                  <textarea id="pcm-hp-hero-title" class="form-input" rows="2" maxlength="140" placeholder="例：那須塩原の旬を、&#10;農家さんの笑顔そのままに。"></textarea>
                </div>
                <div style="margin-bottom:10px;">
                  <label for="pcm-hp-hero-lead" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">公式HP 紹介文（トップリード文）</label>
                  <textarea id="pcm-hp-hero-lead" class="form-input" rows="4" maxlength="1000" placeholder="ホームページのトップに表示する店舗紹介文を入力"></textarea>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
                  <div>
                    <label for="pcm-hp-hours" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">営業時間</label>
                    <input id="pcm-hp-hours" class="form-input" maxlength="200" placeholder="例：9:00〜17:00">
                  </div>
                  <div>
                    <label for="pcm-hp-closed" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">定休日</label>
                    <input id="pcm-hp-closed" class="form-input" maxlength="200" placeholder="例：公式Instagramでご案内">
                  </div>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
                  <div>
                    <label for="pcm-hp-phone" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">電話番号</label>
                    <input id="pcm-hp-phone" class="form-input" maxlength="60" placeholder="例：0287-XX-XXXX">
                  </div>
                  <div>
                    <label for="pcm-hp-address" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">住所</label>
                    <input id="pcm-hp-address" class="form-input" maxlength="300" placeholder="例：栃木県那須塩原市島方534-3">
                  </div>
                </div>
                <div style="margin-bottom:10px;">
                  <label for="pcm-hp-access" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">アクセス・駐車場案内</label>
                  <input id="pcm-hp-access" class="form-input" maxlength="300" placeholder="例：JR那須塩原駅から車で約10分・駐車場あり">
                </div>
                <div style="margin-bottom:14px;">
                  <label for="pcm-hp-map-url" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">Googleマップ URL</label>
                  <input id="pcm-hp-map-url" class="form-input" type="url" maxlength="600" placeholder="https://maps.app.goo.gl/...">
                </div>
                <button type="submit" id="pcm-hp-save-btn" class="btn btn-primary" style="width:100%;background:linear-gradient(135deg,#15803d,#16a34a);border:none;">💾 基本情報を保存して公式ホームページへ即反映</button>
                <p id="pcm-hp-status" style="font-size:13px;font-weight:700;margin-top:10px;min-height:20px;"></p>
              </form>

              <!-- 🧺 おすすめ商品（写真・説明の編集） -->
              <div style="margin-top:18px;padding-top:16px;border-top:2px dashed #cbd5e1;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
                  <div>
                    <div style="font-size:14px;font-weight:800;color:#0f172a;">🧺 おすすめ商品（写真・説明の編集）</div>
                    <div style="font-size:11.5px;color:#64748b;">商品ごとに写真を入れて、公式ホームページの「おすすめ商品」へ即反映できます。</div>
                  </div>
                  <button type="button" id="pcm-hp-prod-add-btn" class="btn btn-secondary btn-sm">➕ 商品を追加</button>
                </div>
                <div id="pcm-hp-products-editor" style="display:flex;flex-direction:column;gap:10px;margin-bottom:12px;"></div>
                <button type="button" id="pcm-hp-prod-save-btn" class="btn btn-primary" style="width:100%;background:linear-gradient(135deg,#ea580c,#f97316);border:none;">💾 おすすめ商品（写真含む）を保存して公式HPへ即反映</button>
                <p id="pcm-hp-prod-status" style="font-size:13px;font-weight:700;margin-top:8px;min-height:20px;"></p>
              </div>
            </div>
            <div class="card" style="margin:0;padding:12px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;">
                <strong style="font-size:13px;color:#0f172a;">🌐 公式ホームページ 実画面プレビュー</strong>
                <button type="button" id="pcm-hp-preview-reload" class="btn btn-secondary btn-sm">🔄 更新</button>
              </div>
              <iframe id="pcm-hp-preview-frame" title="公式ホームページ プレビュー" style="width:100%;height:700px;border:2px solid #cbd5e1;border-radius:14px;background:#fff;"></iframe>
            </div>
          </div>
        </div>
      `;

      tab.querySelector("#pcm-reload-btn").onclick = () => loadPartnerCouponTab();
      tab.querySelector("#pcm-cancel-edit-btn").onclick = () => resetFormToNew(tab);
      tab.querySelectorAll(".pcm-subtab-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const mode = btn.getAttribute("data-subtab");
          switchSubMode(tab, mode);
          const ctx = getPartnerContext();
          if (mode === "app" && ctx.storeId) {
            const frame = tab.querySelector("#pcm-app-preview-frame");
            if (frame && !frame.dataset.loaded) {
              frame.src = getAppPageUrl(ctx.storeId) + "&t=" + Date.now();
              frame.dataset.loaded = "1";
            }
          }
          if (mode === "hp" && ctx.storeId) {
            const frame = tab.querySelector("#pcm-hp-preview-frame");
            if (frame && !frame.dataset.loaded) {
              const base = getHpPageUrl(ctx.storeId);
              frame.src = base + (base.includes("?") ? "&" : "?") + "t=" + Date.now();
              frame.dataset.loaded = "1";
            }
          }
        });
      });
      tab.querySelector("#pcm-app-preview-reload").onclick = () => {
        const ctx = getPartnerContext();
        const frame = tab.querySelector("#pcm-app-preview-frame");
        if (frame && ctx.storeId) frame.src = getAppPageUrl(ctx.storeId) + "&t=" + Date.now();
      };
      tab.querySelector("#pcm-hp-preview-reload").onclick = () => {
        const ctx = getPartnerContext();
        const frame = tab.querySelector("#pcm-hp-preview-frame");
        if (frame && ctx.storeId) {
          const base = getHpPageUrl(ctx.storeId);
          frame.src = base + (base.includes("?") ? "&" : "?") + "t=" + Date.now();
        }
      };
    }
    return tab;
  }

  async function compressRealtimePhoto(file) {
    if (!file) return "";
    const bmp = await createImageBitmap(file);
    try {
      const maxEdge = 960;
      const sc = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(bmp.width * sc));
      c.height = Math.max(1, Math.round(bmp.height * sc));
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", 0.76);
    } finally {
      bmp.close();
    }
  }

  function refreshBothPreviews(tab, storeId) {
    const appFrame = tab.querySelector("#pcm-app-preview-frame");
    const hpFrame = tab.querySelector("#pcm-hp-preview-frame");
    const appUrl = getAppPageUrl(storeId);
    const hpUrl = getHpPageUrl(storeId);
    if (appFrame && appFrame.dataset.loaded) {
      appFrame.src = appUrl + "&t=" + Date.now();
    }
    if (hpFrame && hpFrame.dataset.loaded) {
      hpFrame.src = hpUrl + (hpUrl.includes("?") ? "&" : "?") + "t=" + Date.now();
    }
  }

  function renderRealtimePosts(tab, ctx, posts) {
    const listEls = [tab.querySelector("#pcm-app-post-list"), tab.querySelector("#pcm-hp-post-list")].filter(Boolean);
    const items = Array.isArray(posts) ? posts.slice(0, 8) : [];
    const html = items.length
      ? items.map((p) => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:#fff;border:1px solid #dcfce7;border-radius:8px;padding:7px 9px;font-size:12px;">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              ${p.photoDataUrl ? `<img src="${escapeHtml(p.photoDataUrl)}" alt="" style="width:36px;height:36px;object-fit:cover;border-radius:5px;flex-shrink:0;">` : ""}
              <div style="min-width:0;">
                <div style="font-size:10.5px;color:#64748b;">${escapeHtml(p.date || "")}</div>
                <div style="color:#0f172a;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:240px;">${escapeHtml(p.text || "")}</div>
              </div>
            </div>
            <button type="button" data-del-post-id="${escapeHtml(p.id)}" class="btn btn-secondary btn-sm" style="background:#fee2e2;color:#b91c1c;border-color:#fecaca;padding:3px 8px;font-size:11px;flex-shrink:0;">🗑️ 削除</button>
          </div>
        `).join("")
      : '<div style="font-size:11.5px;color:#64748b;">まだリアルタイムお知らせの投稿はありません。</div>';

    listEls.forEach((el) => {
      el.innerHTML = html;
      el.querySelectorAll("[data-del-post-id]").forEach((btn) => {
        btn.onclick = async () => {
          const postId = btn.getAttribute("data-del-post-id");
          if (!postId || !confirm("このリアルタイムお知らせを削除しますか？")) return;
          btn.disabled = true;
          try {
            const partnerToken = ctx.token || localStorage.getItem("goen_partner_auth_token_v1") || "";
            const res = await fetch("/.netlify/functions/store-app", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "delete_post", storeId: ctx.storeId, partnerToken, postId })
            });
            const out = await res.json().catch(() => ({}));
            if (!res.ok || !out.ok) throw new Error(out.error || "削除に失敗しました。");
            renderRealtimePosts(tab, ctx, out.posts || []);
            refreshBothPreviews(tab, ctx.storeId);
          } catch (err) {
            alert("⚠️ " + (err?.message || "削除に失敗しました。"));
          } finally {
            btn.disabled = false;
          }
        };
      });
    });
  }

  function bindRealtimePostBox(tab, ctx, prefix) {
    const btn = tab.querySelector(`#pcm-${prefix}-post-btn`);
    const textEl = tab.querySelector(`#pcm-${prefix}-post-text`);
    const photoEl = tab.querySelector(`#pcm-${prefix}-post-photo`);
    const statusEl = tab.querySelector(`#pcm-${prefix}-post-status`);
    if (!btn || !textEl) return;
    btn.onclick = async () => {
      const text = textEl.value.trim();
      if (!text) {
        if (statusEl) { statusEl.style.color = "#b91c1c"; statusEl.textContent = "ひとことを入力してください。"; }
        return;
      }
      btn.disabled = true;
      if (statusEl) { statusEl.style.color = "#475569"; statusEl.textContent = "公開中…"; }
      try {
        const file = photoEl?.files?.[0] || null;
        const photoDataUrl = file ? await compressRealtimePhoto(file) : "";
        const partnerToken = ctx.token || localStorage.getItem("goen_partner_auth_token_v1") || "";
        const res = await fetch("/.netlify/functions/store-app", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "create_post", storeId: ctx.storeId, partnerToken, text, photoDataUrl })
        });
        const out = await res.json().catch(() => ({}));
        if (!res.ok || !out.ok) throw new Error(out.error || "投稿に失敗しました。");
        textEl.value = "";
        if (photoEl) photoEl.value = "";
        if (statusEl) { statusEl.style.color = "#15803d"; statusEl.textContent = "✅ 公開しました！プレビューを更新中…"; }
        renderRealtimePosts(tab, ctx, out.posts || []);
        refreshBothPreviews(tab, ctx.storeId);
      } catch (err) {
        if (statusEl) { statusEl.style.color = "#b91c1c"; statusEl.textContent = "⚠️ " + (err?.message || "投稿に失敗しました。"); }
      } finally {
        btn.disabled = false;
      }
    };
  }

  let hpProductsDraft = [];

  function renderHpProductsEditor(tab) {
    const root = tab.querySelector("#pcm-hp-products-editor");
    if (!root) return;
    if (!Array.isArray(hpProductsDraft) || hpProductsDraft.length === 0) {
      root.innerHTML = '<div style="font-size:12px;color:#64748b;padding:8px;">おすすめ商品がまだありません。「➕ 商品を追加」から登録できます。</div>';
      return;
    }
    root.innerHTML = hpProductsDraft.map((item, idx) => `
      <div data-prod-idx="${idx}" style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong style="font-size:12.5px;color:#0f172a;">商品 #${idx + 1}</strong>
          <button type="button" data-prod-remove="${idx}" class="btn btn-secondary btn-sm" style="background:#fee2e2;color:#b91c1c;border-color:#fecaca;padding:2px 8px;font-size:11px;">🗑️ 削除</button>
        </div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:8px;">
          <div style="width:96px;height:64px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;overflow:hidden;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
            ${item.photoDataUrl ? `<img src="${escapeHtml(item.photoDataUrl)}" alt="" style="width:100%;height:100%;object-fit:cover;">` : '<span style="font-size:11px;color:#94a3b8;">写真なし</span>'}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <label class="btn btn-secondary btn-sm" style="cursor:pointer;margin:0;">
              📷 写真を選ぶ
              <input type="file" accept="image/jpeg,image/png,image/webp" data-prod-photo="${idx}" style="display:none;">
            </label>
            ${item.photoDataUrl ? `<button type="button" data-prod-photo-clear="${idx}" class="btn btn-secondary btn-sm" style="background:#fff5f5;color:#dc2626;border-color:#fca5a5;">写真削除</button>` : ""}
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 120px;gap:6px;margin-bottom:6px;">
          <input class="form-input" data-prod-field="title" data-idx="${idx}" value="${escapeHtml(item.title || "")}" placeholder="商品名（例：紅はるかの焼き芋）" maxlength="100" style="padding:6px 8px;font-size:12.5px;">
          <input class="form-input" data-prod-field="badge" data-idx="${idx}" value="${escapeHtml(item.badge || "")}" placeholder="時期（例：12月〜3月）" maxlength="40" style="padding:6px 8px;font-size:12px;">
        </div>
        <textarea class="form-input" data-prod-field="summary" data-idx="${idx}" rows="2" placeholder="商品の特徴・おすすめポイント" maxlength="400" style="padding:6px 8px;font-size:12px;margin-bottom:6px;">${escapeHtml(item.summary || "")}</textarea>
        <input class="form-input" data-prod-field="producer" data-idx="${idx}" value="${escapeHtml(item.producer || "")}" placeholder="生産者名（任意・例：大田原市・村上勝恵さん）" maxlength="80" style="padding:6px 8px;font-size:12px;">
      </div>
    `).join("");

    root.querySelectorAll("[data-prod-field]").forEach((el) => {
      el.oninput = () => {
        const i = Number(el.getAttribute("data-idx"));
        const field = el.getAttribute("data-prod-field");
        if (hpProductsDraft[i]) hpProductsDraft[i][field] = el.value;
      };
    });
    root.querySelectorAll("[data-prod-photo]").forEach((inp) => {
      inp.onchange = async () => {
        const i = Number(inp.getAttribute("data-prod-photo"));
        const file = inp.files?.[0];
        if (!file || !hpProductsDraft[i]) return;
        try {
          hpProductsDraft[i].photoDataUrl = await compressRealtimePhoto(file);
          renderHpProductsEditor(tab);
        } catch (_) {}
      };
    });
    root.querySelectorAll("[data-prod-photo-clear]").forEach((btn) => {
      btn.onclick = () => {
        const i = Number(btn.getAttribute("data-prod-photo-clear"));
        if (hpProductsDraft[i]) {
          hpProductsDraft[i].photoDataUrl = "";
          renderHpProductsEditor(tab);
        }
      };
    });
    root.querySelectorAll("[data-prod-remove]").forEach((btn) => {
      btn.onclick = () => {
        const i = Number(btn.getAttribute("data-prod-remove"));
        hpProductsDraft.splice(i, 1);
        renderHpProductsEditor(tab);
      };
    });
  }

  function bindHpProductsActions(tab, ctx) {
    const addBtn = tab.querySelector("#pcm-hp-prod-add-btn");
    const saveBtn = tab.querySelector("#pcm-hp-prod-save-btn");
    const statusEl = tab.querySelector("#pcm-hp-prod-status");
    if (addBtn) {
      addBtn.onclick = () => {
        if (hpProductsDraft.length >= 8) {
          alert("おすすめ商品は最大8件まで登録できます。");
          return;
        }
        hpProductsDraft.push({ id: "hp_prod_" + Date.now(), title: "", badge: "", summary: "", producer: "", photoDataUrl: "" });
        renderHpProductsEditor(tab);
      };
    }
    if (saveBtn) {
      saveBtn.onclick = async () => {
        saveBtn.disabled = true;
        if (statusEl) { statusEl.style.color = "#475569"; statusEl.textContent = "保存中…"; }
        try {
          const partnerToken = ctx.token || localStorage.getItem("goen_partner_auth_token_v1") || "";
          const res = await fetch("/.netlify/functions/store-app", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "save_page_settings",
              storeId: ctx.storeId,
              partnerToken,
              section: "hp_products",
              products: hpProductsDraft
            })
          });
          const out = await res.json().catch(() => ({}));
          if (!res.ok || !out.ok) throw new Error(out.error || "保存に失敗しました。");
          if (statusEl) { statusEl.style.color = "#15803d"; statusEl.textContent = "✅ おすすめ商品を保存しました！右側の公式HPプレビューへ即反映しています。"; }
          refreshBothPreviews(tab, ctx.storeId);
        } catch (err) {
          if (statusEl) { statusEl.style.color = "#b91c1c"; statusEl.textContent = "⚠️ " + (err?.message || "保存に失敗しました。"); }
        } finally {
          saveBtn.disabled = false;
        }
      };
    }
  }

  async function loadPageManagers(tab, ctx) {
    if (!tab || !ctx?.storeId) return;
    const appUrl = getAppPageUrl(ctx.storeId);
    const hpUrl = getHpPageUrl(ctx.storeId);
    const appLink = tab.querySelector("#pcm-app-open-link");
    const hpLink = tab.querySelector("#pcm-hp-open-link");
    if (appLink) appLink.href = appUrl;
    if (hpLink) hpLink.href = hpUrl;
    const hpUrlDisplay = tab.querySelector("#pcm-hp-url-display");
    const hpUrlCopy = tab.querySelector("#pcm-hp-url-copy");
    if (hpUrlDisplay) hpUrlDisplay.value = location.origin + hpUrl;
    if (hpUrlCopy && hpUrlDisplay) {
      hpUrlCopy.onclick = () => {
        navigator.clipboard?.writeText(hpUrlDisplay.value).then(() => {
          hpUrlCopy.textContent = "✅ コピー済み";
          setTimeout(() => { hpUrlCopy.textContent = "📋 コピー"; }, 1800);
        }).catch(() => {});
      };
    }

    const appStatus = tab.querySelector("#pcm-app-status");
    const hpStatus = tab.querySelector("#pcm-hp-status");

    try {
      const res = await fetch(`/.netlify/functions/store-app?store=${encodeURIComponent(ctx.storeId)}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      const st = data?.store || {};
      const info = st.storeInfo || {};
      const links = st.links || {};
      const hp = st.hpPage || {};

      // アプリ側フォーム初期値
      const setVal = (sel, v) => { const el = tab.querySelector(sel); if (el) el.value = String(v || ""); };
      setVal("#pcm-app-tagline", st.tagline || "");
      setVal("#pcm-app-desc", st.description || "");
      setVal("#pcm-app-hours", info.hours || "");
      setVal("#pcm-app-closed", info.closedDays || "");
      setVal("#pcm-app-phone", info.phone || "");
      setVal("#pcm-app-address", info.address || ctx.address || "");
      setVal("#pcm-app-access", info.access || "");
      setVal("#pcm-app-official-url", links.officialUrl || "");
      setVal("#pcm-app-sns-url", links.snsUrl || "");
      setVal("#pcm-app-map-url", links.googleMapUrl || info.mapUrl || "");

      // 公式HP側フォーム初期値
      setVal("#pcm-hp-hero-title", hp.heroTitle || (ctx.storeId.toUpperCase() === "C007" ? "那須塩原の旬を、\n農家さんの笑顔そのままに。" : ""));
      setVal("#pcm-hp-hero-lead", hp.heroLead || st.description || "");
      setVal("#pcm-hp-hours", hp.hours || info.hours || "");
      setVal("#pcm-hp-closed", hp.closedDays || info.closedDays || "");
      setVal("#pcm-hp-phone", hp.phone || info.phone || "");
      setVal("#pcm-hp-address", hp.address || info.address || ctx.address || "");
      setVal("#pcm-hp-access", hp.access || info.access || (ctx.storeId.toUpperCase() === "C007" ? "JR那須塩原駅から車で5分・駐車場あり" : ""));
      setVal("#pcm-hp-map-url", hp.googleMapUrl || links.googleMapUrl || info.mapUrl || "");
      renderRealtimePosts(tab, ctx, st.posts || []);
      const loadedHighlights = Array.isArray(st.highlights) ? st.highlights : [];
      hpProductsDraft = loadedHighlights.map((h, i) => ({
        id: h.id || `hp_prod_${i + 1}`,
        title: h.title || "",
        badge: h.badge || "",
        summary: h.summary || "",
        producer: h.producer || "",
        photoDataUrl: h.photoDataUrl || h.imageUrl || ""
      }));
      renderHpProductsEditor(tab);
    } catch (_) {
      renderRealtimePosts(tab, ctx, []);
      hpProductsDraft = [];
      renderHpProductsEditor(tab);
    }
    bindRealtimePostBox(tab, ctx, "app");
    bindRealtimePostBox(tab, ctx, "hp");
    bindHpProductsActions(tab, ctx);

    const appForm = tab.querySelector("#pcm-app-page-form");
    if (appForm) {
      appForm.onsubmit = async (e) => {
        e.preventDefault();
        if (appStatus) { appStatus.style.color = "#475569"; appStatus.textContent = "保存中…"; }
        try {
          const partnerToken = ctx.token || localStorage.getItem("goen_partner_auth_token_v1") || "";
          const saveRes = await fetch("/.netlify/functions/store-app", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "save_page_settings",
              storeId: ctx.storeId,
              partnerToken,
              section: "app",
              data: {
                tagline: tab.querySelector("#pcm-app-tagline")?.value || "",
                description: tab.querySelector("#pcm-app-desc")?.value || "",
                hours: tab.querySelector("#pcm-app-hours")?.value || "",
                closedDays: tab.querySelector("#pcm-app-closed")?.value || "",
                phone: tab.querySelector("#pcm-app-phone")?.value || "",
                address: tab.querySelector("#pcm-app-address")?.value || "",
                access: tab.querySelector("#pcm-app-access")?.value || "",
                officialUrl: tab.querySelector("#pcm-app-official-url")?.value || "",
                snsUrl: tab.querySelector("#pcm-app-sns-url")?.value || "",
                googleMapUrl: tab.querySelector("#pcm-app-map-url")?.value || ""
              }
            })
          });
          const out = await saveRes.json().catch(() => ({}));
          if (!saveRes.ok || !out.ok) throw new Error(out.error || "保存に失敗しました。");
          if (appStatus) { appStatus.style.color = "#15803d"; appStatus.textContent = "✅ 保存しました！右側のプレビューへ即反映しています。"; }
          const frame = tab.querySelector("#pcm-app-preview-frame");
          if (frame) { frame.src = appUrl + "&t=" + Date.now(); frame.dataset.loaded = "1"; }
        } catch (err) {
          if (appStatus) { appStatus.style.color = "#b91c1c"; appStatus.textContent = "⚠️ " + (err?.message || "保存に失敗しました。"); }
        }
      };
    }

    const hpForm = tab.querySelector("#pcm-hp-page-form");
    if (hpForm) {
      hpForm.onsubmit = async (e) => {
        e.preventDefault();
        if (hpStatus) { hpStatus.style.color = "#475569"; hpStatus.textContent = "保存中…"; }
        try {
          const partnerToken = ctx.token || localStorage.getItem("goen_partner_auth_token_v1") || "";
          const saveRes = await fetch("/.netlify/functions/store-app", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "save_page_settings",
              storeId: ctx.storeId,
              partnerToken,
              section: "hp",
              data: {
                heroTitle: tab.querySelector("#pcm-hp-hero-title")?.value || "",
                heroLead: tab.querySelector("#pcm-hp-hero-lead")?.value || "",
                hours: tab.querySelector("#pcm-hp-hours")?.value || "",
                closedDays: tab.querySelector("#pcm-hp-closed")?.value || "",
                phone: tab.querySelector("#pcm-hp-phone")?.value || "",
                address: tab.querySelector("#pcm-hp-address")?.value || "",
                access: tab.querySelector("#pcm-hp-access")?.value || "",
                googleMapUrl: tab.querySelector("#pcm-hp-map-url")?.value || ""
              }
            })
          });
          const out = await saveRes.json().catch(() => ({}));
          if (!saveRes.ok || !out.ok) throw new Error(out.error || "保存に失敗しました。");
          if (hpStatus) { hpStatus.style.color = "#15803d"; hpStatus.textContent = "✅ 保存しました！右側の公式HPプレビューへ即反映しています。"; }
          const frame = tab.querySelector("#pcm-hp-preview-frame");
          if (frame) { frame.src = hpUrl + (hpUrl.includes("?") ? "&" : "?") + "t=" + Date.now(); frame.dataset.loaded = "1"; }
        } catch (err) {
          if (hpStatus) { hpStatus.style.color = "#b91c1c"; hpStatus.textContent = "⚠️ " + (err?.message || "保存に失敗しました。"); }
        }
      };
    }
  }

  function resetFormToNew(tab) {
    editingCouponId = "";
    tab.querySelector("#pcm-form-mode").textContent = "➕ 新しい割引クーポンを追加登録";
    tab.querySelector("#pcm-cancel-edit-btn").hidden = true;
    tab.querySelector("#pcm-submit-btn").textContent = "💾 この割引クーポンを登録する";
    tab.querySelector("#pcm-store-id").value = defaultArea.storeId;
    tab.querySelector("#pcm-store-name").value = defaultArea.storeName;
    tab.querySelector("#pcm-prefecture").value = defaultArea.prefecture;
    tab.querySelector("#pcm-municipality").value = defaultArea.municipality;
    tab.querySelector("#pcm-address").value = defaultArea.address;
    tab.querySelector("#pcm-product").value = "";
    tab.querySelector("#pcm-discount").value = "";
    tab.querySelector("#pcm-expires").value = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
  }

  function renderCouponList(tab, coupons, ctx) {
    const listCard = tab.querySelector("#pcm-list-card");
    const listEl = tab.querySelector("#pcm-coupon-list");
    const formStatus = tab.querySelector("#pcm-form-status");
    listCard.hidden = false;

    if (!Array.isArray(coupons) || !coupons.length) {
      listEl.innerHTML = '<p style="margin:0;font-size:13px;color:#64748b;">まだ登録されている割引クーポンはありません。上のフォームから追加してください。</p>';
      return;
    }

    listEl.innerHTML = "";
    coupons.forEach((c) => {
      const box = document.createElement("div");
      box.style.cssText = "background:linear-gradient(135deg,#fff7ed,#ffedd5);border:2px dashed #f97316;border-radius:12px;padding:14px 16px;margin-bottom:12px;";
      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
          <div>
            <div style="font-size:16px;font-weight:800;color:#0f172a;">${escapeHtml(c.storeName)}</div>
            <div style="font-size:12px;color:#9a3412;margin:2px 0 6px;">📍 ${escapeHtml(c.address || `${c.prefecture} ${c.municipality}`)}</div>
            <div style="font-size:14.5px;font-weight:700;color:#c2410c;">対象：${escapeHtml(c.productName)}</div>
            <div style="font-size:19px;font-weight:900;color:#ea580c;margin:3px 0;">${Number(c.discountYen || 0).toLocaleString()}円引き（${Number(c.discountYen || 0).toLocaleString()}P使用）</div>
            <div style="font-size:12px;color:#7c2d12;">有効期限：${escapeHtml(c.expiresAt)} まで ／ 来店回数制限なし</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" data-act="edit" class="btn btn-secondary btn-sm">✏️ 編集</button>
            <button type="button" data-act="delete" class="btn btn-secondary btn-sm" style="background:#fee2e2;color:#b91c1c;border-color:#fecaca;">🗑️ 削除</button>
          </div>
        </div>
      `;

      box.querySelector("[data-act='edit']").onclick = () => {
        editingCouponId = c.couponId || "";
        tab.querySelector("#pcm-form-mode").textContent = `✏️ 「${c.productName}」を編集中`;
        tab.querySelector("#pcm-cancel-edit-btn").hidden = false;
        tab.querySelector("#pcm-submit-btn").textContent = "💾 この変更を保存する";
        tab.querySelector("#pcm-store-name").value = c.storeName || defaultArea.storeName;
        tab.querySelector("#pcm-prefecture").value = c.prefecture || defaultArea.prefecture;
        tab.querySelector("#pcm-municipality").value = c.municipality || defaultArea.municipality;
        tab.querySelector("#pcm-address").value = c.address || defaultArea.address;
        tab.querySelector("#pcm-product").value = c.productName || "";
        tab.querySelector("#pcm-discount").value = c.discountYen || "";
        tab.querySelector("#pcm-expires").value = c.expiresAt || "";
        tab.querySelector("#pcm-form").scrollIntoView({ behavior: "smooth", block: "start" });
      };

      box.querySelector("[data-act='delete']").onclick = async () => {
        if (!window.confirm(`「${c.productName}（${Number(c.discountYen).toLocaleString()}円引き）」を削除しますか？`)) return;
        formStatus.style.color = "#475569";
        formStatus.textContent = "削除中…";
        try {
          const delRes = await fetch("/api/coupons", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "delete_coupon",
              storeId: ctx.storeId,
              token: ctx.token,
              couponId: c.couponId || "",
            }),
          });
          const delData = await delRes.json().catch(() => ({}));
          if (!delRes.ok || !delData.ok) throw new Error(delData.error || "削除に失敗しました。");
          formStatus.style.color = "#15803d";
          formStatus.textContent = "割引クーポンを削除しました。";
          if (editingCouponId && editingCouponId === c.couponId) resetFormToNew(tab);
          loadPartnerCouponTab();
        } catch (err) {
          formStatus.style.color = "#b91c1c";
          formStatus.textContent = "⚠️ " + (err?.message || "削除に失敗しました。");
        }
      };

      listEl.appendChild(box);
    });
  }

  async function loadPartnerCouponTab() {
    const tab = ensureShell();
    if (!tab) return;
    const ctx = getPartnerContext();
    const metaEl = tab.querySelector("#pcm-store-meta");
    const authStatus = tab.querySelector("#pcm-auth-status");
    const form = tab.querySelector("#pcm-form");
    const formStatus = tab.querySelector("#pcm-form-status");

    if (!ctx.storeId) {
      metaEl.textContent = "店舗情報が読み込まれていません。";
      authStatus.style.color = "#b91c1c";
      authStatus.textContent = "⚠️ 提携店舗としてログイン後にご利用ください。";
      form.hidden = true;
      return;
    }

    metaEl.textContent = `店舗ID：${ctx.storeId}${ctx.storeName ? " ／ " + ctx.storeName : ""}`;
    authStatus.style.color = "#475569";
    authStatus.textContent = "クーポン情報を読み込み中…";
    loadPageManagers(tab, ctx);

    try {
      let url = `/api/coupons?action=manage-info&storeId=${encodeURIComponent(ctx.storeId)}${ctx.token ? "&token=" + encodeURIComponent(ctx.token) : ""}`;
      let res = await fetch(url, { cache: "no-store" });
      let data = await res.json().catch(() => ({}));
      if (res.status === 401 || !data.ok) {
        const tokRes = await fetch("/api/coupons", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "issue_manage_token",
            storeId: ctx.storeId,
            storeName: ctx.storeName || ctx.storeId,
            address: ctx.address || "",
            storeType: "panel",
          }),
        });
        const tokData = await tokRes.json().catch(() => ({}));
        if (tokRes.ok && tokData.ok && tokData.token) {
          ctx.token = tokData.token;
          url = `/api/coupons?action=manage-info&storeId=${encodeURIComponent(ctx.storeId)}&token=${encodeURIComponent(ctx.token)}`;
          res = await fetch(url, { cache: "no-store" });
          data = await res.json().catch(() => ({}));
        }
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "店舗認証が確認できませんでした。再ログインしてください。");
      }

      const st = data.store || {};
      let mapStore = null;
      if (!ctx.address || !ctx.storeName || ctx.storeName === ctx.storeId) {
        mapStore = await fetch(`/api/goen-map/stores/${encodeURIComponent(ctx.storeId)}`, { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
      }
      const cleanName = (val) => {
        const v = String(val || "").trim();
        return v && v !== ctx.storeId ? v : "";
      };
      const resolvedName = cleanName(mapStore?.name) || cleanName(ctx.storeName) || cleanName(st.storeName) || ctx.storeId;
      const resolvedAddr = String(mapStore?.address || ctx.address || st.address || "").trim();
      const area = parseAddressArea(resolvedAddr);
      defaultArea = {
        storeId: ctx.storeId,
        storeName: resolvedName,
        prefecture: st.prefecture || area.prefecture || "",
        municipality: st.municipality || area.municipality || "",
        address: resolvedAddr,
      };
      const applyFieldLock = (el, val) => {
        el.value = val;
        if (val) {
          el.readOnly = true;
          el.style.background = "#eef2f6";
        } else {
          el.readOnly = false;
          el.style.background = "#fff";
        }
      };
      applyFieldLock(tab.querySelector("#pcm-store-name"), defaultArea.storeName);
      applyFieldLock(tab.querySelector("#pcm-prefecture"), defaultArea.prefecture);
      applyFieldLock(tab.querySelector("#pcm-municipality"), defaultArea.municipality);
      applyFieldLock(tab.querySelector("#pcm-address"), defaultArea.address);

      const coupons = Array.isArray(data.coupons) ? data.coupons : (data.coupon ? [data.coupon] : []);
      authStatus.style.color = "#15803d";
      authStatus.textContent = `✅ 接続完了（現在 ${coupons.length} 件の割引クーポンが登録されています）`;
      form.hidden = false;
      if (!editingCouponId) {
        resetFormToNew(tab);
      }
      renderCouponList(tab, coupons, ctx);

      form.onsubmit = async (e) => {
        e.preventDefault();
        formStatus.style.color = "#475569";
        formStatus.textContent = "保存中…";
        try {
          const saveRes = await fetch("/api/coupons", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "save_coupon",
              storeId: ctx.storeId,
              token: ctx.token,
              couponId: editingCouponId || undefined,
              storeType: "panel",
              storeName: tab.querySelector("#pcm-store-name").value.trim(),
              prefecture: tab.querySelector("#pcm-prefecture").value.trim(),
              municipality: tab.querySelector("#pcm-municipality").value.trim(),
              address: tab.querySelector("#pcm-address").value.trim(),
              productName: tab.querySelector("#pcm-product").value.trim(),
              discountYen: Number(tab.querySelector("#pcm-discount").value),
              expiresAt: tab.querySelector("#pcm-expires").value,
            }),
          });
          const saveData = await saveRes.json().catch(() => ({}));
          if (!saveRes.ok || !saveData.ok) throw new Error(saveData.error || "保存に失敗しました。");
          formStatus.style.color = "#15803d";
          formStatus.textContent = editingCouponId ? "✅ 割引クーポンを更新しました！" : "✅ 新しい割引クーポンを追加登録しました！";
          resetFormToNew(tab);
          loadPartnerCouponTab();
        } catch (err) {
          formStatus.style.color = "#b91c1c";
          formStatus.textContent = "⚠️ " + (err?.message || "保存に失敗しました。");
        }
      };
    } catch (err) {
      authStatus.style.color = "#b91c1c";
      authStatus.textContent = "⚠️ " + (err?.message || "読み込みに失敗しました。");
      form.hidden = true;
    }
  }

  window.loadPartnerCouponTab = loadPartnerCouponTab;

  function activateCouponTabView() {
    const targetPane = document.getElementById("tab-partner-coupon-manage");
    if (targetPane && !targetPane.classList.contains("active")) {
      document.querySelectorAll(".nav-btn[data-tab]").forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-tab") === "partner-coupon-manage");
      });
      document.querySelectorAll(".tab-pane").forEach((pane) => {
        pane.classList.remove("active");
      });
      targetPane.classList.add("active");
    }
    const titleEl = document.getElementById("current-page-title");
    if (titleEl) {
      titleEl.innerHTML = "<span>④ 割引クーポン・アプリ＆公式HP管理</span>";
    }
    const backButton = document.getElementById("back-to-dashboard");
    if (backButton) backButton.hidden = false;
  }

  function init() {
    // switchTab 経由で開かれた場合も確実に描画＆タイトル更新
    if (typeof window.switchTab === "function" && !window.switchTab.__couponWrapped) {
      const origSwitchTab = window.switchTab;
      const wrappedSwitchTab = function (tabId) {
        const res = origSwitchTab.apply(this, arguments);
        if (tabId === "partner-coupon-manage") {
          activateCouponTabView();
          loadPartnerCouponTab();
        }
        return res;
      };
      wrappedSwitchTab.__couponWrapped = true;
      window.switchTab = wrappedSwitchTab;
    }

    // 運営者プレビューで店舗を切り替えた際、クーポン画面表示中なら再読込
    if (typeof window.handlePartnerShopSwitch === "function" && !window.handlePartnerShopSwitch.__couponWrapped) {
      const origShopSwitch = window.handlePartnerShopSwitch;
      const wrappedShopSwitch = function () {
        const res = origShopSwitch.apply(this, arguments);
        const tab = document.getElementById("tab-partner-coupon-manage");
        if (tab && tab.classList.contains("active")) {
          editingCouponId = "";
          loadPartnerCouponTab();
        }
        return res;
      };
      wrappedShopSwitch.__couponWrapped = true;
      window.handlePartnerShopSwitch = wrappedShopSwitch;
    }

    const navBtn = document.getElementById("nav-btn-partner-coupon-manage");
    if (navBtn) {
      navBtn.addEventListener("click", () => {
        activateCouponTabView();
        loadPartnerCouponTab();
      });
    }

    // 初期表示時（?tab=partner-coupon-manage 等）に既にアクティブなら即読み込み
    const tab = document.getElementById("tab-partner-coupon-manage");
    if (tab && tab.classList.contains("active")) {
      activateCouponTabView();
      loadPartnerCouponTab();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
