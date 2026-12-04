/**
 * ご縁ガール 提携店舗管理ポータル：小売店・農産物直売所 専用の動画企画UIモジュール
 * (partner/js/modules/retail_annual_plan.js)
 *
 * - 業種が「農産物直売所」「小売店」の店舗に対して、URLはそのままで自動的にこの専用画面を表示する。
 * - 「SNS動画の制作商品（商品名・特徴・アピールポイント・生産者・販売期間）」の複数登録と
 *   「商品をアピールする切り口（複数）」の設計をもとに、スタート月を選んで12本×4回（年間48本）を制作する。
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

  function getProductsForQuarter(products, months) {
    const names = [];
    for (const p of products || []) {
      if (!p || !String(p.name || "").trim()) continue;
      if (months.some((m) => isProductAvailableInMonth(p, m))) {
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
        const producer = card.querySelector(".ap-rp-producer")?.value.trim() || "";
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
          all_year,
          sales_start_month: all_year ? 1 : sales_start_month,
          sales_end_month: all_year ? 12 : sales_end_month,
          sales_period_note
        };
      });
    }

    const angleRows = Array.from(document.querySelectorAll(".ap-retail-angle-row"));
    let retail_angles = Array.isArray(currentProfile?.retail_angles) && currentProfile.retail_angles.length > 0
      ? currentProfile.retail_angles
      : DEFAULT_RETAIL_ANGLES.map((a) => ({ ...a }));
    if (angleRows.length > 0) {
      retail_angles = angleRows.map((row, idx) => ({
        id: row.getAttribute("data-angle-id") || `angle_${idx + 1}`,
        enabled: Boolean(row.querySelector(".ap-ra-enabled")?.checked),
        name: row.querySelector(".ap-ra-name")?.value.trim() || "",
        description: row.querySelector(".ap-ra-desc")?.value.trim() || ""
      })).filter((a) => a.name);
    }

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
      buildQuarterGroups
    } = ctx;

    const products = ensureProducts(profile);
    const namedProducts = products.filter((p) => String(p.name || "").trim());
    const angles = ensureAngles(profile);
    const activeAngleCount = angles.filter((a) => a.enabled).length;
    const industryBadge = profile.plan_industry || "小売店・農産物直売所";
    const quarterGroups = buildQuarterGroups(state.startMonth);

    return `
      <!-- 小売店・農産物直売所 専用ページ識別バナー -->
      <div style="background:linear-gradient(135deg,#ecfdf5,#f0f9ff);border:2px solid #059669;border-radius:12px;padding:12px 16px;margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;box-sizing:border-box;">
        <div style="min-width:0;flex:1;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:3px;">
            <span style="background:#059669;color:#fff;font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;">🛒 ${esc(industryBadge)} 専用管理ページ</span>
            <strong style="font-size:14.5px;color:#065f46;">商品×販売期間×切り口で年間48本の動画予定を設計</strong>
          </div>
          <div style="font-size:12px;color:#334155;line-height:1.5;">
            長期的に販売できる商品と販売期間を登録すると、その時期に売っている商品だけで重複ゼロの動画企画を12本ずつ作成します。
          </div>
        </div>
        <button type="button" id="ap-btn-toggle-retail-urls" class="btn btn-secondary btn-sm" style="font-weight:700;white-space:nowrap;">
          ${state.retailUrlsOpen ? "▲ URL設定をたたむ" : "🔗 店舗URL・SNS設定を開く"}
        </button>
      </div>

      <!-- STEP 1：店舗URL・Instagram共同投稿アカウント（必要時のみ展開） -->
      ${state.retailUrlsOpen ? `
        <div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:12px;padding:14px 16px;margin-bottom:16px;box-sizing:border-box;">
          <div style="font-size:13.5px;font-weight:800;color:#0f172a;margin-bottom:10px;">🔗 STEP 1：店舗URL・Instagram共同投稿アカウント</div>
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

      <!-- STEP 2：SNS動画 制作商品リスト（複数登録・販売期間つき） -->
      <div style="background:#ffffff;border:2px solid #059669;border-radius:12px;padding:16px;margin-bottom:16px;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <div style="flex:1;min-width:min(100%,220px);">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
              <span style="background:#059669;color:#fff;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;">STEP 2</span>
              <strong style="font-size:15px;color:#065f46;">📦 SNS動画の制作商品を登録する（複数登録可）</strong>
              <span style="font-size:11.5px;font-weight:800;padding:2px 8px;border-radius:999px;background:#dcfce7;color:#166534;">登録済み ${namedProducts.length}商品</span>
            </div>
            <div style="font-size:12px;color:#475569;line-height:1.55;">
              販売期間が長期的な商品（例：米、いちご、焼き芋、駄菓子、味噌、弁当など）を登録してください。<strong>販売期間外の月には動画企画が出ない</strong>ように自動調整されます。
            </div>
          </div>
          <button type="button" id="ap-btn-add-retail-product" class="btn btn-primary btn-sm" style="background:#059669;border:none;font-weight:800;padding:8px 14px;white-space:nowrap;">
            ＋ 商品を追加
          </button>
        </div>

        <div id="ap-retail-product-list" style="display:flex;flex-direction:column;gap:12px;">
          ${products.map((p, idx) => `
            <div class="ap-retail-product-card" data-prod-id="${esc(p.id || `prod_${idx + 1}`)}" style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:10px;padding:12px 14px;box-sizing:border-box;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
                <strong style="font-size:13.5px;color:#0f172a;">📦 商品 #${idx + 1}${p.name ? `：${esc(p.name)}` : ""}</strong>
                ${products.length > 1 ? `
                  <button type="button" class="btn btn-secondary btn-sm ap-btn-remove-retail-product" data-prod-idx="${idx}" style="color:#b91c1c;font-size:11.5px;padding:4px 9px;">🗑️ 削除</button>
                ` : ""}
              </div>
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:10px;">
                <div class="form-group" style="margin-bottom:0;">
                  <label class="form-label" style="font-size:12px;font-weight:800;">商品名 <span style="color:#dc2626;">*</span></label>
                  <input type="text" class="form-input ap-rp-name" value="${esc(p.name)}" placeholder="例: 米、いちご、焼き芋、駄菓子、味噌、弁当">
                </div>
                <div class="form-group" style="margin-bottom:0;">
                  <label class="form-label" style="font-size:12px;font-weight:800;">生産者・作り手</label>
                  <input type="text" class="form-input ap-rp-producer" value="${esc(p.producer)}" placeholder="例: 地元契約農家〇〇さん、自家製、県内醸造元など">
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
          <button type="button" id="ap-btn-save-retail-products" class="btn btn-primary btn-sm" style="background:#059669;border:none;font-weight:800;padding:9px 18px;">💾 登録商品と切り口を保存する</button>
        </div>
      </div>

      <!-- STEP 3：商品をアピールする切り口（複数選択・追加可） -->
      <div style="background:#fffbeb;border:2px solid #d97706;border-radius:12px;padding:16px;margin-bottom:16px;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px;margin-bottom:10px;">
          <div style="flex:1;min-width:min(100%,220px);">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
              <span style="background:#d97706;color:#fff;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;">STEP 3</span>
              <strong style="font-size:15px;color:#92400e;">🎯 商品をアピールする切り口を選ぶ（複数可）</strong>
              <span style="font-size:11.5px;font-weight:800;padding:2px 8px;border-radius:999px;background:#fef3c7;color:#92400e;">使用中 ${activeAngleCount}個</span>
            </div>
            <div style="font-size:12px;color:#78350f;line-height:1.55;">
              同じ商品（例：米・いちご等）でも、<strong>商品そのもの／生産者紹介／こだわり／スーパーとの違い</strong>など複数の切り口で掛け合わせることで、年間を通して飽きられない動画になります。
            </div>
          </div>
          <button type="button" id="ap-btn-add-retail-angle" class="btn btn-secondary btn-sm" style="font-weight:800;white-space:nowrap;">＋ 切り口を追加</button>
        </div>

        <div id="ap-retail-angle-list" style="display:flex;flex-direction:column;gap:8px;">
          ${angles.map((a, idx) => `
            <div class="ap-retail-angle-row" data-angle-id="${esc(a.id || `angle_${idx + 1}`)}" style="background:#ffffff;border:1px solid ${a.enabled ? "#f59e0b" : "#e2e8f0"};border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:6px;box-sizing:border-box;">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <input type="checkbox" class="ap-ra-enabled" ${a.enabled ? "checked" : ""} style="width:18px;height:18px;cursor:pointer;">
                <input type="text" class="form-input ap-ra-name" style="flex:1;min-width:min(100%,180px);font-weight:800;padding:6px 10px;font-size:13px;" value="${esc(a.name)}" placeholder="切り口名（例：生産者紹介、スーパーとの違い）">
                ${angles.length > 1 ? `
                  <button type="button" class="btn btn-secondary btn-sm ap-btn-remove-retail-angle" data-angle-idx="${idx}" style="color:#b91c1c;font-size:11px;padding:4px 8px;">✕</button>
                ` : ""}
              </div>
              <input type="text" class="form-input ap-ra-desc" style="font-size:12px;padding:6px 10px;color:#334155;" value="${esc(a.description)}" placeholder="この切り口で伝えたい内容（例：地元農家さんの育て方や想いを紹介する）">
            </div>
          `).join("")}
        </div>
      </div>

      <!-- STEP 4：スタート月を選んで 12本（3ヶ月分）× 4回に分けてショート動画企画をAI自動生成 -->
      <div style="background:linear-gradient(135deg,#eff6ff,#e0f2fe);border:2px solid #0284c7;border-radius:12px;padding:16px;margin-bottom:18px;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
          <div style="flex:1;min-width:min(100%,240px);">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
              <span style="background:#1d4ed8;color:#fff;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;">STEP 4</span>
              <strong style="font-size:15px;color:#0c4a6e;">🎬 動画企画をAI自動生成する（12本 × 4回 ＝ 年間48本）</strong>
            </div>
            <div style="font-size:12px;color:#334155;line-height:1.55;">
              ${namedProducts.length > 0
                ? `✅ 登録された <strong>${namedProducts.length}商品 × ${activeAngleCount}個の切り口</strong> から、各月の販売期間に合う商品だけで12本ずつ作成します。`
                : "⚠️ まず上の <strong>STEP 2</strong> で動画にしたい商品（例：米・いちご・焼き芋・駄菓子・味噌・弁当）を1つ以上入力してください。"}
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
            ⏳ ${esc(state.generatingProgress || "AIが12本企画を作成中…")}
          </div>
        ` : ""}
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:10px;">
          ${quarterGroups.map((item) => {
            const count = plans.filter((p) => item.months.includes(Number(p.month))).length;
            const isDone = count >= 12;
            const targetProdNames = getProductsForQuarter(namedProducts, item.months);
            return `
              <div style="background:#fff;border:1.5px solid ${isDone ? "#22c55e" : "#bae6fd"};border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:8px;box-sizing:border-box;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong style="font-size:13.5px;color:#0f172a;">${item.title}</strong>
                  <span style="font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;background:${isDone ? "#dcfce7" : "#f1f5f9"};color:${isDone ? "#166534" : "#475569"};">${count}/12本</span>
                </div>
                <div style="font-size:11px;color:#334155;line-height:1.45;overflow-wrap:anywhere;">
                  <strong>対象商品：</strong>${targetProdNames.length > 0 ? esc(targetProdNames.join("・")) : "<span style='color:#94a3b8;'>STEP 2で商品を登録</span>"}
                </div>
                <button type="button" class="btn btn-primary btn-sm ap-btn-generate-quarter" data-quarter="${item.q}" ${state.generating || state.lookingUpUrls ? "disabled" : ""} style="width:100%;background:${isDone ? "#0f766e" : "linear-gradient(135deg,#0284c7,#1d4ed8)"};border:none;font-weight:800;padding:9px 10px;font-size:12.5px;">
                  ${isDone ? `🔄 ${item.title}の未確認を再提案` : `✨ ${item.title}（12本）を作成`}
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
        list.splice(idx, 1);
        state.profile = { ...state.profile, retail_products: list };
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

    document.getElementById("ap-btn-add-retail-angle")?.addEventListener("click", () => {
      syncRetailToState();
      const list = ensureAngles(state.profile);
      if (list.length >= 12) {
        alert("切り口は最大12個まで登録できます。");
        return;
      }
      list.push({
        id: `angle_${Date.now()}_${list.length + 1}`,
        name: "",
        description: "",
        enabled: true
      });
      state.profile = { ...state.profile, retail_angles: list };
      renderUI();
      setTimeout(() => {
        const rows = container.querySelectorAll(".ap-retail-angle-row");
        const last = rows[rows.length - 1];
        last?.querySelector(".ap-ra-name")?.focus();
      }, 40);
    });

    container.querySelectorAll(".ap-btn-remove-retail-angle").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-angle-idx"));
        syncRetailToState();
        const list = ensureAngles(state.profile);
        list.splice(idx, 1);
        state.profile = { ...state.profile, retail_angles: list };
        renderUI();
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
