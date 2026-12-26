/**
 * ご縁ガール 提携店舗管理ポータル：小売店・農産物直売所 専用の動画企画UIモジュール
 * (partner/js/modules/retail_annual_plan.js)
 *
 * - 業種が「農産物直売所」「小売店」の店舗に対して、URLはそのままで自動的にこの専用画面を表示する。
 * - 超シンプル2ステップ：
 *   STEP 1：SNS動画の制作商品（商品名・販売期間・生産者・特徴・アピールポイント）を登録（おすすめ4〜6商品）
 *   STEP 2：月を選んで「4本」を作成（1ヶ月単位・約10秒・切り口はAI側で自動設計）
 */
(function () {
  "use strict";

  const DEFAULT_RETAIL_ANGLES = [
    {
      id: "angle_product",
      name: "商品そのものの魅力",
      description: "旬の味・香り・食感・おすすめの食べ方や料理アレンジなど、商品そのものを食べたくなる切り口",
      enabled: true
    },
    {
      id: "angle_producer",
      name: "生産者・作り手紹介",
      description: "誰がどんな想いで育て・作っているか、地元の生産者や作り手の顔の見える安心感・ストーリー",
      enabled: true
    },
    {
      id: "angle_craft",
      name: "こだわり・製法",
      description: "育て方・朝採れの鮮度・手作り・無添加・地元食材へのこだわりなど品質の理由",
      enabled: true
    },
    {
      id: "angle_vs_supermarket",
      name: "スーパーとの違い",
      description: "大手スーパーでは味わえない鮮度・品種・価格・品揃え・直売所や専門店ならではの体験価値",
      enabled: true
    },
    {
      id: "angle_scene",
      name: "家族・地域の楽しみ方",
      description: "週末のお出かけ・親子での買い物・手土産・季節行事や今夜の食卓シーンでの楽しみ方",
      enabled: true
    }
  ];

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isRetailProfile(profile) {
    const ind = String(profile?.plan_industry || "").trim();
    return ind === "農産物直売所" || ind === "小売店";
  }

  function ensureProducts(profile) {
    const list = Array.isArray(profile?.retail_products) ? profile.retail_products : [];
    if (list.length > 0) return list.map((p) => ({ ...p }));
    return [
      {
        id: `prod_${Date.now()}_1`,
        name: "",
        features: "",
        appeal_points: "",
        producer: "",
        has_producer_photo: false,
        producer_name: "",
        producer_location: "",
        all_year: true,
        sales_start_month: 1,
        sales_end_month: 12,
        sales_period_note: ""
      }
    ];
  }

  function ensureAngles(profile) {
    const list = Array.isArray(profile?.retail_angles) && profile.retail_angles.length > 0
      ? profile.retail_angles
      : DEFAULT_RETAIL_ANGLES;
    return list.map((a) => ({ ...a }));
  }

  function isProductAvailableInMonth(product, month) {
    const m = Number(month);
    if (!product || !String(product.name || "").trim() || !Number.isInteger(m) || m < 1 || m > 12) return false;
    if (product.all_year) return true;
    const start = Number(product.sales_start_month) || 1;
    const end = Number(product.sales_end_month) || 12;
    if (start <= end) return m >= start && m <= end;
    return m >= start || m <= end;
  }

  function getProductsForMonth(products, month) {
    const names = [];
    for (const p of products || []) {
      if (!p || !String(p.name || "").trim()) continue;
      if (isProductAvailableInMonth(p, month)) {
        if (!names.includes(p.name.trim())) names.push(p.name.trim());
      }
    }
    return names;
  }

  function readRetailFieldsFromDom(currentProfile) {
    const productCards = Array.from(document.querySelectorAll(".ap-retail-product-card"));
    let retail_products = Array.isArray(currentProfile?.retail_products) ? currentProfile.retail_products : [];
    if (productCards.length > 0) {
      retail_products = productCards.map((card, idx) => {
        const id = card.getAttribute("data-prod-id") || `prod_${idx + 1}`;
        const name = card.querySelector(".ap-rp-name")?.value.trim() || "";
        const features = card.querySelector(".ap-rp-features")?.value.trim() || "";
        const appeal_points = card.querySelector(".ap-rp-appeal")?.value.trim() || "";
        const has_producer_photo = card.querySelector(".ap-rp-has-producer-photo:checked")?.value === "yes";
        const producer_name = has_producer_photo ? (card.querySelector(".ap-rp-producer-name")?.value.trim() || "") : "";
        const producer_location = has_producer_photo ? (card.querySelector(".ap-rp-producer-location")?.value.trim() || "") : "";
        const photoHolder = card.querySelector(".ap-rp-producer-photo-data");
        const producer_photo_data_url = has_producer_photo ? (photoHolder?.value || "") : "";
        const producer_photo_name = has_producer_photo ? (photoHolder?.dataset?.fileName || "") : "";
        const producer = producer_name;
        const all_year = Boolean(card.querySelector(".ap-rp-allyear")?.checked);
        const sales_start_month = Number(card.querySelector(".ap-rp-start-month")?.value || 1);
        const sales_end_month = Number(card.querySelector(".ap-rp-end-month")?.value || 12);
        const sales_period_note = card.querySelector(".ap-rp-period-note")?.value.trim() || "";
        return {
          id,
          name,
          features,
          appeal_points,
          producer,
          has_producer_photo,
          producer_name,
          producer_location,
          ...(producer_photo_data_url ? { producer_photo_data_url, producer_photo_name } : {}),
          all_year,
          sales_start_month: all_year ? 1 : sales_start_month,
          sales_end_month: all_year ? 12 : sales_end_month,
          sales_period_note
        };
      });
    }

    // 切り口は店舗に選ばせず、AI側で5つの切り口を自動掛け合わせするためデフォルトを維持
    const retail_angles = ensureAngles(currentProfile);
    return { retail_products, retail_angles };
  }

  function renderMonthOptions(selectedMonth) {
    return Array.from({ length: 12 }, (_, idx) => {
      const m = idx + 1;
      return `<option value="${m}" ${Number(selectedMonth) === m ? "selected" : ""}>${m}月</option>`;
    }).join("");
  }

  function renderRetailSetupSections(ctx) {
    const {
      profile,
      state,
      plans,
      snsUrlList,
      buildOrderedMonthsFromStart
    } = ctx;

    const products = ensureProducts(profile);
    const namedProducts = products.filter((p) => String(p.name || "").trim());
    const industryBadge = profile.plan_industry || "小売店・農産物直売所";
    const orderedMonths = typeof buildOrderedMonthsFromStart === "function"
      ? buildOrderedMonthsFromStart(state.startMonth)
      : Array.from({ length: 12 }, (_, idx) => ((Number(state.startMonth || 1) - 1 + idx) % 12) + 1);

    return `
      <!-- 小売店・農産物直売所 専用ページ識別バナー -->
      <div style="background:linear-gradient(135deg,#ecfdf5,#f0f9ff);border:2px solid #059669;border-radius:12px;padding:12px 16px;margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;box-sizing:border-box;">
        <div style="min-width:0;flex:1;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:3px;">
            <span style="background:#059669;color:#fff;font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;">🛒 ${esc(industryBadge)} 専用管理ページ</span>
            <strong style="font-size:14.5px;color:#065f46;">商品を登録 → 1ヶ月4本ずつカンタン作成</strong>
          </div>
          <div style="font-size:12px;color:#334155;line-height:1.5;">
            長期的に販売できる商品を登録するだけで、AIが切り口（商品魅力・生産者・こだわり・スーパーとの違い等）を自動で設計し、毎月4本の動画企画を作成します。
          </div>
        </div>
        <button type="button" id="ap-btn-toggle-retail-urls" class="btn btn-secondary btn-sm" style="font-weight:700;white-space:nowrap;">
          ${state.retailUrlsOpen ? "▲ URL設定をたたむ" : "▼ URL設定を開く"}
        </button>
      </div>

      <!-- STEP 1：公式ホームページ・Googleマップ・SNS URL・Instagram共同投稿アカウント（初期表示で展開） -->
      ${state.retailUrlsOpen ? `
        <div style="background:#ffffff;border:2px solid #0284c7;border-radius:12px;padding:16px;margin-bottom:16px;box-sizing:border-box;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <span style="background:#0284c7;color:#fff;font-size:12px;font-weight:900;padding:4px 12px;border-radius:999px;letter-spacing:0.03em;">STEP 1</span>
            <strong style="font-size:15.5px;color:#0c4a6e;">🌐 公式ホームページ・Googleマップ・SNS URLを登録する</strong>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:10px;">
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" style="font-weight:700;">店舗名</label>
              <input id="ap-store-name" class="form-input" value="${esc(profile.store_name)}" placeholder="例: のんのん屋">
            </div>
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" style="font-weight:700;">所在地</label>
              <input id="ap-address" class="form-input" value="${esc(profile.address)}" placeholder="例: 栃木県那須塩原市...">
            </div>
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" style="font-weight:700;">公式ホームページURL</label>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <input id="ap-official-url" type="url" class="form-input" style="flex:1;min-width:min(100%,180px);" value="${esc(profile.official_url)}" placeholder="https://...">
                <button type="button" id="ap-btn-check-official-url" class="btn btn-secondary btn-sm">確認</button>
              </div>
            </div>
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" style="font-weight:700;">GoogleマップURL</label>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <input id="ap-google-maps-url" type="url" class="form-input" style="flex:1;min-width:min(100%,180px);" value="${esc(profile.google_maps_url)}" placeholder="https://maps.google.com/...">
                <button type="button" id="ap-btn-check-maps-url" class="btn btn-secondary btn-sm">確認</button>
              </div>
            </div>
          </div>
          <div class="form-group" style="margin-top:10px;margin-bottom:0;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
              <label class="form-label" style="font-weight:700;margin-bottom:0;">公式SNS URL（Instagram等）</label>
              <button type="button" id="ap-btn-add-sns-url" class="btn btn-secondary btn-sm">＋ SNSを追加</button>
            </div>
            <div id="ap-sns-url-list" style="display:flex;flex-direction:column;gap:6px;">
              ${snsUrlList.map((u, idx) => `
                <div class="ap-sns-url-row" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                  <input id="ap-sns-url-${idx}" type="url" class="form-input ap-sns-url-input" style="flex:1;min-width:min(100%,200px);" value="${esc(u)}" placeholder="https://www.instagram.com/your_shop/">
                  <button type="button" class="btn btn-secondary btn-sm ap-btn-check-sns-row" data-sns-idx="${idx}">確認</button>
                  ${snsUrlList.length > 1 ? `<button type="button" class="btn btn-secondary btn-sm ap-btn-remove-sns-row" data-sns-idx="${idx}" style="color:#b91c1c;">✕</button>` : ""}
                </div>
              `).join("")}
            </div>
          </div>
          <div class="form-group" style="margin-top:10px;margin-bottom:0;">
            <label class="form-label" style="font-weight:700;">🤝 Instagram 共同投稿アカウント（@アカウント名）</label>
            <input id="ap-instagram-collab-account" type="text" class="form-input" value="${esc(profile.instagram_collab_account || "")}" placeholder="例: @nonnonwu5">
          </div>
          <div style="margin-top:10px;text-align:right;">
            <button type="button" id="ap-btn-save-profile" class="btn btn-primary btn-sm" style="background:#0284c7;border:none;font-weight:800;">💾 URL・基本情報を保存</button>
          </div>
        </div>
      ` : ""}

      <!-- STEP 2：SNS動画の制作商品を登録する（複数登録可・目安明記） -->
      <div style="background:#ffffff;border:2px solid #059669;border-radius:12px;padding:16px;margin-bottom:16px;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px;margin-bottom:10px;">
          <div style="flex:1;min-width:min(100%,220px);">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
              <span style="background:#0284c7;color:#fff;font-size:12px;font-weight:900;padding:4px 12px;border-radius:999px;letter-spacing:0.03em;">STEP 2</span>
              <strong style="font-size:15.5px;color:#0c4a6e;">📦 動画にしたい商品を登録する（複数登録可）</strong>
              <span style="font-size:11.5px;font-weight:800;padding:2px 8px;border-radius:999px;background:#dcfce7;color:#166534;">現在 ${namedProducts.length}商品登録</span>
            </div>
          </div>
          <button type="button" id="ap-btn-add-retail-product" class="btn btn-primary btn-sm" style="background:#059669;border:none;font-weight:800;padding:8px 14px;white-space:nowrap;">
            ＋ 商品を追加
          </button>
        </div>

        <!-- 商品数と動画本数のわかりやすい目安ガイド -->
        <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;padding:10px 12px;margin-bottom:12px;font-size:12px;color:#065f46;line-height:1.6;">
          <strong>💡 何個登録すればいい？（1ヶ月4本なら 4商品 がちょうどおすすめ！）</strong><br>
          ・<strong>1ヶ月（動画4本）</strong>を作る場合、<strong>4商品</strong>を登録すると1商品＝1本ずつバランス良く制作できます（1〜3商品でも切り口を変えて4本作成OK）。<br>
          ・翌月は不要な商品を「🗑️ 削除」して新しい商品に入れ替えできます（作成済み・依頼済みの前月企画は消えません）。
        </div>

        <div id="ap-retail-product-list" style="display:flex;flex-direction:column;gap:12px;">
          ${products.map((p, idx) => `
            <div class="ap-retail-product-card" data-prod-id="${esc(p.id || `prod_${idx + 1}`)}" style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:10px;padding:12px 14px;box-sizing:border-box;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
                <strong style="font-size:13.5px;color:#0f172a;">📦 商品 #${idx + 1}${p.name ? `：${esc(p.name)}` : ""}</strong>
                <button type="button" class="btn btn-secondary btn-sm ap-btn-remove-retail-product" data-prod-idx="${idx}" style="color:#b91c1c;font-size:11.5px;padding:4px 9px;">🗑️ 削除</button>
              </div>
              <div class="form-group" style="margin-bottom:0;">
                <label class="form-label" style="font-size:12px;font-weight:800;">商品名 <span style="color:#dc2626;">*</span></label>
                <input type="text" class="form-input ap-rp-name" value="${esc(p.name)}" placeholder="例: 米、いちご、焼き芋、駄菓子、味噌、弁当">
              </div>

              <!-- 生産者画像の有り・無し選択（有りの場合のみ氏名・産地/製造場所を入力＆生産者紹介動画を自動企画） -->
              <div style="margin-top:10px;background:#ffffff;border:1px solid ${p.has_producer_photo ? "#10b981" : "#e2e8f0"};border-radius:8px;padding:10px 12px;">
                <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
                  <span style="font-size:12px;font-weight:800;color:#0f172a;">📷 生産者・作り手の画像：</span>
                  <label style="display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:800;color:#065f46;cursor:pointer;">
                    <input type="radio" name="ap-rp-photo-${idx}" class="ap-rp-has-producer-photo" value="yes" ${p.has_producer_photo ? "checked" : ""}>
                    有り（生産者紹介動画を企画する）
                  </label>
                  <label style="display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:700;color:#475569;cursor:pointer;">
                    <input type="radio" name="ap-rp-photo-${idx}" class="ap-rp-has-producer-photo" value="no" ${!p.has_producer_photo ? "checked" : ""}>
                    無し
                  </label>
                </div>
                <div class="ap-rp-producer-fields" style="display:${p.has_producer_photo ? "block" : "none"};margin-top:10px;padding-top:10px;border-top:1px dashed #a7f3d0;">
                  <div style="font-size:11.5px;font-weight:700;color:#047857;margin-bottom:8px;">
                    ✨ 「有り」を選択中：この商品の<strong>生産者紹介動画</strong>を自動で企画・制作対象に含めます。
                  </div>
                  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:10px;">
                    <div class="form-group" style="margin-bottom:0;">
                      <label class="form-label" style="font-size:12px;font-weight:800;">生産者・作り手の氏名</label>
                      <input type="text" class="form-input ap-rp-producer-name" value="${esc(p.producer_name || p.producer || "")}" placeholder="例: 〇〇農園 佐藤さん／自家製〇〇">
                    </div>
                    <div class="form-group" style="margin-bottom:0;">
                      <label class="form-label" style="font-size:12px;font-weight:800;">産地・製造場所</label>
                      <input type="text" class="form-input ap-rp-producer-location" value="${esc(p.producer_location || "")}" placeholder="例: 栃木県那須塩原市〇〇地区">
                    </div>
                  </div>
                  <div style="margin-top:10px;padding:10px;background:#f0fdf4;border:1px dashed #6ee7b7;border-radius:8px;">
                    <div style="font-size:12px;font-weight:800;color:#065f46;margin-bottom:6px;">📸 生産者・作り手の写真（スマホ・PCから選択）</div>
                    <input type="hidden" class="ap-rp-producer-photo-data" value="${esc(p.producer_photo_data_url || "")}" data-file-name="${esc(p.producer_photo_name || "")}">
                    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                      <label style="display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:6px;background:#059669;color:#fff;font-size:12px;font-weight:800;cursor:pointer;">
                        <span>📷 写真を選ぶ</span>
                        <input type="file" accept="image/jpeg,image/png,image/webp" class="ap-rp-producer-photo-file" style="display:none;">
                      </label>
                      <button type="button" class="ap-rp-producer-photo-clear" style="display:${p.producer_photo_data_url ? "inline-flex" : "none"};padding:6px 10px;border-radius:6px;background:#fff;border:1px solid #fca5a5;color:#b91c1c;font-size:11.5px;font-weight:700;cursor:pointer;">🗑️ 写真を削除</button>
                      <span class="ap-rp-producer-photo-status" style="font-size:11.5px;color:#047857;font-weight:700;">${p.producer_photo_data_url ? `✅ 登録済み（${esc(p.producer_photo_name || "生産者写真")}）` : "未選択（保存ボタンを押すと確定します）"}</span>
                    </div>
                    <div class="ap-rp-producer-photo-preview" style="margin-top:8px;display:${p.producer_photo_data_url ? "block" : "none"};">
                      ${p.producer_photo_data_url ? `<img src="${esc(p.producer_photo_data_url)}" alt="生産者写真プレビュー" style="max-width:160px;max-height:160px;object-fit:cover;border-radius:8px;border:1.5px solid #34d399;display:block;">` : ""}
                    </div>
                  </div>
                </div>
              </div>

              <div style="margin-top:10px;background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;">
                <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px;">
                  <span style="font-size:12px;font-weight:800;color:#0f172a;">📅 販売期間：</span>
                  <label style="display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:700;cursor:pointer;">
                    <input type="checkbox" class="ap-rp-allyear" data-prod-idx="${idx}" ${p.all_year ? "checked" : ""}>
                    通年販売（1〜12月）
                  </label>
                  <div class="ap-rp-period-range" style="display:${p.all_year ? "none" : "inline-flex"};align-items:center;gap:6px;flex-wrap:wrap;">
                    <select class="ap-rp-start-month" style="font-size:12.5px;font-weight:700;padding:4px 8px;border:1px solid #94a3b8;border-radius:6px;background:#f8fafc;">
                      ${renderMonthOptions(p.sales_start_month || 12)}
                    </select>
                    <span style="font-size:12px;font-weight:700;">〜</span>
                    <select class="ap-rp-end-month" style="font-size:12.5px;font-weight:700;padding:4px 8px;border:1px solid #94a3b8;border-radius:6px;background:#f8fafc;">
                      ${renderMonthOptions(p.sales_end_month || 5)}
                    </select>
                  </div>
                </div>
                <input type="text" class="form-input ap-rp-period-note" style="font-size:12px;padding:6px 10px;" value="${esc(p.sales_period_note)}" placeholder="販売期間の補足（任意・例：12月中旬〜5月上旬、土日中心、数量限定など）">
              </div>

              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:10px;margin-top:10px;">
                <div class="form-group" style="margin-bottom:0;">
                  <label class="form-label" style="font-size:12px;font-weight:800;">特徴（味・品種・食感・鮮度など）</label>
                  <textarea class="form-textarea ap-rp-features" rows="2" placeholder="例: 朝採れ完熟で香りが濃い／ねっとり甘い紅はるか／昔ながらの手作り無添加など">${esc(p.features)}</textarea>
                </div>
                <div class="form-group" style="margin-bottom:0;">
                  <label class="form-label" style="font-size:12px;font-weight:800;">アピールポイント（人気理由・おすすめの食べ方・お得感）</label>
                  <textarea class="form-textarea ap-rp-appeal" rows="2" placeholder="例: スーパーより大粒で値頃／子どもが喜ぶおやつ／冷めても美味しい塩おにぎりにおすすめなど">${esc(p.appeal_points)}</textarea>
                </div>
              </div>
            </div>
          `).join("")}
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-top:12px;">
          <button type="button" id="ap-btn-add-retail-product-bottom" class="btn btn-secondary btn-sm" style="font-weight:800;">＋ もう1商品を追加する</button>
          <button type="button" id="ap-btn-save-retail-products" class="btn btn-primary btn-sm" style="background:#059669;border:none;font-weight:800;padding:9px 18px;">💾 登録商品を保存する</button>
        </div>
      </div>

      <!-- STEP 3：月を選んで「4本」を作成する（1ヶ月単位・約10秒） -->
      <div style="background:linear-gradient(135deg,#eff6ff,#e0f2fe);border:2px solid #0284c7;border-radius:12px;padding:16px;margin-bottom:18px;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <div style="flex:1;min-width:min(100%,240px);">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
              <span style="background:#0284c7;color:#fff;font-size:12px;font-weight:900;padding:4px 12px;border-radius:999px;letter-spacing:0.03em;">STEP 3</span>
              <strong style="font-size:15.5px;color:#0c4a6e;">🎬 月を選んで動画企画を作成する（1ヶ月4本）</strong>
            </div>
            <div style="font-size:12px;color:#334155;line-height:1.55;">
              ${namedProducts.length > 0
                ? `✅ 登録された <strong>${namedProducts.length}商品</strong> から、まずはスタート月の<strong>「4本を作成」</strong>を押してください。AIが切り口を自動で変え、他月とも被らない企画を作成します。`
                : "⚠️ まず上の <strong>STEP 2</strong> で動画にしたい商品（おすすめ4〜6商品）を登録してからボタンを押してください。"}
            </div>
          </div>
          <div style="background:#fff;border:1.5px solid #0284c7;border-radius:10px;padding:8px 12px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <label for="ap-start-month-select" style="font-size:12px;font-weight:800;color:#0c4a6e;white-space:nowrap;">🗓️ スタート月：</label>
            <select id="ap-start-month-select" ${state.generating ? "disabled" : ""} style="font-size:13px;font-weight:800;padding:5px 10px;border-radius:8px;border:1px solid #94a3b8;background:#f8fafc;color:#0f172a;cursor:pointer;">
              ${Array.from({ length: 12 }, (_, idx) => {
                const m = idx + 1;
                return `<option value="${m}" ${Number(state.startMonth) === m ? "selected" : ""}>${m}月スタート</option>`;
              }).join("")}
            </select>
          </div>
        </div>
        ${state.generating ? `
          <div style="padding:12px 14px;background:#1d4ed8;color:#fff;border-radius:10px;font-size:13px;font-weight:800;text-align:center;margin-bottom:12px;">
            ⏳ ${esc(state.generatingProgress || "AIが4本企画を作成中…")}
          </div>
        ` : ""}
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,185px),1fr));gap:10px;">
          ${orderedMonths.map((m, idx) => {
            const count = plans.filter((p) => Number(p.month) === m).length;
            const isDone = count >= 4;
            const isFirst = idx === 0;
            const targetProdNames = getProductsForMonth(namedProducts, m);
            return `
              <div style="background:#fff;border:${isFirst ? "2px solid #0284c7" : `1.5px solid ${isDone ? "#22c55e" : "#bae6fd"}`};border-radius:10px;padding:11px;display:flex;flex-direction:column;gap:7px;box-sizing:border-box;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong style="font-size:14px;color:#0f172a;">${m}月${isFirst ? " <span style='font-size:10px;background:#dbeafe;color:#1d4ed8;padding:1px 6px;border-radius:999px;'>スタート</span>" : ""}</strong>
                  <span style="font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;background:${isDone ? "#dcfce7" : "#f1f5f9"};color:${isDone ? "#166534" : "#475569"};">${count}/4本</span>
                </div>
                <div style="font-size:11px;color:#334155;line-height:1.4;overflow-wrap:anywhere;">
                  <strong>対象：</strong>${targetProdNames.length > 0 ? esc(targetProdNames.join("・")) : "<span style='color:#94a3b8;'>STEP 2で登録</span>"}
                </div>
                <button type="button" class="btn btn-primary btn-sm ap-btn-generate-month" data-month="${m}" ${state.generating || state.lookingUpUrls ? "disabled" : ""} style="width:100%;background:${isDone ? "#0f766e" : "linear-gradient(135deg,#0284c7,#1d4ed8)"};border:none;font-weight:800;padding:8px 8px;font-size:12px;">
                  ${isDone ? `🔄 ${m}月の未確認を再提案` : `✨ ${m}月の4本を作成`}
                </button>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  function bindRetailSetupEvents(container, ctx) {
    const { state, readProfileForm, renderUI, handleSaveProfile } = ctx;

    const syncRetailToState = () => {
      state.profile = readProfileForm();
    };

    document.getElementById("ap-btn-toggle-retail-urls")?.addEventListener("click", () => {
      syncRetailToState();
      state.retailUrlsOpen = !state.retailUrlsOpen;
      renderUI();
    });

    const addProduct = () => {
      syncRetailToState();
      const list = Array.isArray(state.profile.retail_products) ? [...state.profile.retail_products] : [];
      if (list.length >= 30) {
        alert("商品は最大30件まで登録できます。");
        return;
      }
      list.push({
        id: `prod_${Date.now()}_${list.length + 1}`,
        name: "",
        features: "",
        appeal_points: "",
        producer: "",
        has_producer_photo: false,
        producer_name: "",
        producer_location: "",
        all_year: true,
        sales_start_month: 1,
        sales_end_month: 12,
        sales_period_note: ""
      });
      state.profile = { ...state.profile, retail_products: list };
      renderUI();
      setTimeout(() => {
        const cards = container.querySelectorAll(".ap-retail-product-card");
        const last = cards[cards.length - 1];
        last?.querySelector(".ap-rp-name")?.focus();
      }, 40);
    };

    document.getElementById("ap-btn-add-retail-product")?.addEventListener("click", addProduct);
    document.getElementById("ap-btn-add-retail-product-bottom")?.addEventListener("click", addProduct);

    container.querySelectorAll(".ap-btn-remove-retail-product").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-prod-idx"));
        syncRetailToState();
        const list = [...(state.profile.retail_products || [])];
        if (list.length <= 1) {
          state.profile = { ...state.profile, retail_products: [] };
        } else {
          list.splice(idx, 1);
          state.profile = { ...state.profile, retail_products: list };
        }
        renderUI();
      });
    });

    container.querySelectorAll(".ap-rp-allyear").forEach((chk) => {
      chk.addEventListener("change", () => {
        const card = chk.closest(".ap-retail-product-card");
        const rangeEl = card?.querySelector(".ap-rp-period-range");
        if (rangeEl) {
          rangeEl.style.display = chk.checked ? "none" : "inline-flex";
        }
      });
    });

    container.querySelectorAll(".ap-rp-has-producer-photo").forEach((radio) => {
      radio.addEventListener("change", () => {
        const card = radio.closest(".ap-retail-product-card");
        const fieldsEl = card?.querySelector(".ap-rp-producer-fields");
        const isYes = card?.querySelector(".ap-rp-has-producer-photo:checked")?.value === "yes";
        if (fieldsEl) {
          fieldsEl.style.display = isYes ? "block" : "none";
        }
      });
    });

    const compressProducerPhoto = async (file) => {
      const objUrl = URL.createObjectURL(file);
      try {
        const img = await new Promise((resolve, reject) => {
          const im = new Image();
          im.onload = () => resolve(im);
          im.onerror = reject;
          im.src = objUrl;
        });
        const scale = Math.min(1, 720 / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/jpeg", 0.78);
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    };

    container.querySelectorAll(".ap-rp-producer-photo-file").forEach((input) => {
      input.addEventListener("change", async () => {
        const file = input.files?.[0];
        if (!file) return;
        const card = input.closest(".ap-retail-product-card");
        const holder = card?.querySelector(".ap-rp-producer-photo-data");
        const statusEl = card?.querySelector(".ap-rp-producer-photo-status");
        const previewEl = card?.querySelector(".ap-rp-producer-photo-preview");
        const clearBtn = card?.querySelector(".ap-rp-producer-photo-clear");
        if (statusEl) statusEl.textContent = "⏳ 写真を圧縮して読み込み中…";
        try {
          const dataUrl = await compressProducerPhoto(file);
          if (holder) {
            holder.value = dataUrl;
            holder.dataset.fileName = file.name || "生産者写真.jpg";
          }
          if (previewEl) {
            previewEl.innerHTML = `<img src="${esc(dataUrl)}" alt="生産者写真プレビュー" style="max-width:160px;max-height:160px;object-fit:cover;border-radius:8px;border:1.5px solid #34d399;display:block;">`;
            previewEl.style.display = "block";
          }
          if (clearBtn) clearBtn.style.display = "inline-flex";
          if (statusEl) statusEl.textContent = `✅ 選択済み（${file.name || "生産者写真.jpg"}）※下の「保存」ボタンで確定します`;
        } catch (err) {
          if (statusEl) statusEl.textContent = "⚠️ 写真の読み込みに失敗しました";
        }
      });
    });

    container.querySelectorAll(".ap-rp-producer-photo-clear").forEach((btn) => {
      btn.addEventListener("click", () => {
        const card = btn.closest(".ap-retail-product-card");
        const holder = card?.querySelector(".ap-rp-producer-photo-data");
        const fileInput = card?.querySelector(".ap-rp-producer-photo-file");
        const statusEl = card?.querySelector(".ap-rp-producer-photo-status");
        const previewEl = card?.querySelector(".ap-rp-producer-photo-preview");
        if (holder) {
          holder.value = "";
          holder.dataset.fileName = "";
        }
        if (fileInput) fileInput.value = "";
        if (previewEl) {
          previewEl.innerHTML = "";
          previewEl.style.display = "none";
        }
        btn.style.display = "none";
        if (statusEl) statusEl.textContent = "未選択（保存ボタンを押すと反映されます）";
      });
    });

    document.getElementById("ap-btn-save-retail-products")?.addEventListener("click", () => {
      handleSaveProfile();
    });
  }

  window.GoenRetailAnnualPlan = {
    DEFAULT_RETAIL_ANGLES,
    isRetailProfile,
    readRetailFieldsFromDom,
    renderRetailSetupSections,
    bindRetailSetupEvents
  };
})();
