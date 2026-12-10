/**
 * 縁musubi 会員ホーム用：地域別ご縁ガール一覧（都道府県・市町村別ディレクトリ）
 * (member/goen-prefectures.mjs)
 *
 * - 温泉むすめ「ぽかログ（地域別一覧）」と同じ、地方ブロック → 都道府県 → 市町村 → ご縁ガール詳細 の構造
 * - 現在は栃木県（那須塩原市・大田原市・那須町）の3自治体3名を掲載し、全国47都道府県へそのまま拡張可能な設計
 * - 既存の member/app.mjs や goen-photo.mjs には一切干渉せず独立動作
 */
(function () {
  "use strict";

  const REGIONS = [
    { id: "all", label: "すべて" },
    { id: "kanto", label: "関東" },
    { id: "hokkaido_tohoku", label: "北海道・東北" },
    { id: "chubu", label: "中部" },
    { id: "kinki", label: "近畿" },
    { id: "chugoku_shikoku", label: "中国・四国" },
    { id: "kyushu_okinawa", label: "九州・沖縄" }
  ];

  /**
   * 地域別ご縁ガールマスタ（全国展開対応：自治体が増えたら配列へ追記するだけ）
   */
  const PREFECTURE_DIRECTORY = [
    {
      regionId: "kanto",
      prefecture: "栃木県",
      prefCode: "tochigi",
      girls: [
        {
          id: "karino-milk",
          name: "狩野みるく",
          kana: "かりの みるく",
          municipality: "那須塩原市",
          cityMatchKeywords: ["那須塩原"],
          image: "../assets/karino-milk.png",
          accentColor: "#ec4899",
          softBg: "#fdf2f8",
          tagline: "那須塩原の美味しい恵みと笑顔をつなぐご縁ガール",
          bio: "栃木県那須塩原市を担当するご縁ガール。酪農や地元野菜、温泉や駅前グルメなど那須塩原の魅力を元気いっぱいにお届けします。設置店舗ごとの限定衣装でも大活躍中！",
          highlights: ["那須塩原駅周辺", "地元直売所・グルメ", "塩原温泉郷"]
        },
        {
          id: "otawara-chika",
          name: "大俵ちか",
          kana: "おおたわら ちか",
          municipality: "大田原市",
          cityMatchKeywords: ["大田原"],
          image: "../assets/otawara-chika.png",
          accentColor: "#d97706",
          softBg: "#fffbeb",
          tagline: "歴史と実りのまち・大田原を案内する弓の巫女ガール",
          bio: "栃木県大田原市を担当するご縁ガール。与一ゆかりの歴史文化や美しい寺社、自然豊かな大田原のスポットや名産品をまっすぐな心でご案内します。",
          highlights: ["歴史ある寺社めぐり", "大田原の名産・自然", "店舗別限定衣装"]
        },
        {
          id: "nasuno-tsutsuji",
          name: "那須乃つつじ",
          kana: "なすの つつじ",
          municipality: "那須町",
          cityMatchKeywords: ["那須町", "那須郡那須町"],
          image: "../assets/nasuno-tsutsuji.png",
          accentColor: "#e11d48",
          softBg: "#fff1f2",
          tagline: "那須高原の四季と癒やしを届けるご縁ガール",
          bio: "栃木県那須町を担当するご縁ガール。那須高原の絶景や温泉、歴史あるお寺、地元のお店まで、訪れる人へあたたかなご縁を結びます。",
          highlights: ["那須高原・温泉", "名刹・観光スポット", "季節の花とグルメ"]
        }
      ]
    }
  ];

  let activeRegion = "all";
  let activePrefecture = "all";
  let storeOverrides = {};
  let storesLoaded = false;

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  async function loadStoreOverrides() {
    if (storesLoaded) return;
    storesLoaded = true;
    try {
      const res = await fetch("/.netlify/functions/store-wallpaper?type=store-overrides", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        storeOverrides = data?.overrides || {};
      }
    } catch (_) {}
  }

  function findStoresForGirl(girl) {
    const out = [];
    for (const [storeId, ov] of Object.entries(storeOverrides || {})) {
      if (!/^C\d{3,}$/i.test(storeId) || !ov || ov.deleted || !ov.name) continue;
      const addr = String(ov.address || "");
      const matched = (girl.cityMatchKeywords || []).some((kw) => addr.includes(kw));
      if (matched) {
        out.push({
          storeId,
          name: ov.name,
          address: addr,
          category: ov.category || "設置店",
          charUrl: `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(storeId)}`,
          webAppUrl: storeId === "C007" ? "/store-app/?store=C007&entry=goen_map" : ""
        });
      }
    }
    return out;
  }

  function countRegionGirls(regionId) {
    return PREFECTURE_DIRECTORY
      .filter((p) => regionId === "all" || p.regionId === regionId)
      .reduce((sum, p) => sum + p.girls.length, 0);
  }

  function ensureDetailDialog() {
    let dlg = document.getElementById("goen-prefecture-girl-dialog");
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.id = "goen-prefecture-girl-dialog";
    dlg.style.cssText =
      "max-width:440px;width:92%;border:none;border-radius:22px;padding:0;overflow:hidden;box-shadow:0 24px 60px rgba(15,23,42,0.34);background:#ffffff;";
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) dlg.close();
    });
    document.body.appendChild(dlg);
    return dlg;
  }

  async function openGirlDetail(prefName, girlId) {
    await loadStoreOverrides();
    const pref = PREFECTURE_DIRECTORY.find((p) => p.prefecture === prefName);
    const girl = pref?.girls.find((g) => g.id === girlId);
    if (!girl) return;

    const localStores = findStoresForGirl(girl);
    const dlg = ensureDetailDialog();

    const storesHtml = localStores.length
      ? localStores.map((st) => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;">
            <div style="min-width:0;">
              <div style="font-size:13.5px;font-weight:800;color:#0f172a;">🏪 ${esc(st.name)}</div>
              <div style="font-size:11px;color:#64748b;">${esc(st.category)} ｜ ${esc(st.address)}</div>
            </div>
            ${st.webAppUrl ? `<a href="${esc(st.webAppUrl)}" style="flex-shrink:0;font-size:11.5px;font-weight:800;color:#ffffff;background:#2e6b3e;padding:6px 10px;border-radius:999px;text-decoration:none;">Webアプリ ↗</a>` : ""}
          </div>
        `).join("")
      : `<p style="margin:0;font-size:12px;color:#64748b;">設置店舗はGO!!縁マップからご確認いただけます。</p>`;

    dlg.innerHTML = `
      <div style="background:linear-gradient(135deg,${girl.softBg} 0%,#ffffff 100%);padding:16px 18px 14px;border-bottom:1px solid #f1f5f9;position:relative;">
        <button type="button" id="btn-close-girl-dlg" aria-label="閉じる"
          style="position:absolute;top:12px;right:12px;width:34px;height:34px;border:none;border-radius:999px;background:rgba(15,23,42,0.08);font-size:16px;font-weight:800;cursor:pointer;">✕</button>
        <div style="display:inline-flex;align-items:center;gap:6px;background:${girl.accentColor};color:#ffffff;font-size:11.5px;font-weight:800;padding:3px 10px;border-radius:999px;margin-bottom:8px;">
          📍 ${esc(prefName)} ${esc(girl.municipality)}
        </div>
        <div style="display:flex;gap:14px;align-items:center;">
          <img src="${esc(girl.image)}" alt="${esc(girl.name)}"
            style="width:118px;height:152px;object-fit:contain;border-radius:14px;background:#ffffff;border:2px solid #fbcfe8;padding:4px;flex-shrink:0;">
          <div>
            <div style="font-size:11.5px;color:#64748b;font-weight:700;">${esc(girl.kana)}</div>
            <h3 style="margin:2px 0 6px;font-size:22px;font-weight:900;color:#0f172a;">${esc(girl.name)}</h3>
            <p style="margin:0;font-size:12.5px;font-weight:700;color:${girl.accentColor};line-height:1.45;">${esc(girl.tagline)}</p>
          </div>
        </div>
      </div>
      <div style="padding:16px 18px 20px;max-height:60vh;overflow-y:auto;">
        <p style="margin:0 0 12px;font-size:13.5px;color:#334155;line-height:1.7;">${esc(girl.bio)}</p>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px;">
          ${(girl.highlights || []).map((h) => `<span style="font-size:11.5px;font-weight:700;background:#f1f5f9;color:#334155;padding:4px 10px;border-radius:999px;">✨ ${esc(h)}</span>`).join("")}
        </div>
        <div style="margin-bottom:14px;">
          <div style="font-size:12.5px;font-weight:800;color:#0f172a;margin-bottom:8px;">📍 ${esc(girl.municipality)}で会える設置店</div>
          <div style="display:flex;flex-direction:column;gap:8px;">${storesHtml}</div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button type="button" id="btn-girl-goto-map"
            style="padding:11px 10px;border:none;border-radius:12px;background:#0284c7;color:#ffffff;font-size:13px;font-weight:800;cursor:pointer;">🗺️ マップで見る</button>
          <button type="button" id="btn-girl-goto-talk"
            style="padding:11px 10px;border:none;border-radius:12px;background:#9333ea;color:#ffffff;font-size:13px;font-weight:800;cursor:pointer;">💬 ご縁トーク</button>
        </div>
        <button type="button" id="btn-girl-goto-photo"
          style="width:100%;margin-top:8px;padding:11px 12px;border:none;border-radius:12px;background:linear-gradient(135deg,#f59e0b,#ec4899);color:#ffffff;font-size:13.5px;font-weight:900;cursor:pointer;">📸 ご縁フォトで一緒に撮る</button>
      </div>
    `;

    dlg.querySelector("#btn-close-girl-dlg").onclick = () => dlg.close();
    dlg.querySelector("#btn-girl-goto-map").onclick = () => {
      dlg.close();
      location.hash = "#map";
    };
    dlg.querySelector("#btn-girl-goto-talk").onclick = () => {
      dlg.close();
      location.hash = "#talk";
    };
    dlg.querySelector("#btn-girl-goto-photo").onclick = () => {
      dlg.close();
      document.getElementById("member-goen-photo-open")?.click();
    };
    dlg.showModal();
  }

  function render() {
    const root = document.getElementById("member-prefecture-girls-root");
    if (!root) return;

    const totalGirls = countRegionGirls("all");
    const visiblePrefs = PREFECTURE_DIRECTORY.filter((p) => {
      if (activeRegion !== "all" && p.regionId !== activeRegion) return false;
      if (activePrefecture !== "all" && p.prefecture !== activePrefecture) return false;
      return true;
    });

    const regionPillsHtml = REGIONS.map((r) => {
      const cnt = countRegionGirls(r.id);
      const isSelected = activeRegion === r.id;
      const bg = isSelected ? "#be185d" : (cnt > 0 ? "#fdf2f8" : "#f1f5f9");
      const fg = isSelected ? "#ffffff" : (cnt > 0 ? "#9d174d" : "#94a3b8");
      const bd = isSelected ? "#be185d" : (cnt > 0 ? "#fbcfe8" : "#e2e8f0");
      return `
        <button type="button" data-goen-region="${esc(r.id)}"
          style="padding:6px 11px;border-radius:999px;border:1.5px solid ${bd};background:${bg};color:${fg};font-size:12px;font-weight:800;cursor:pointer;white-space:nowrap;">
          ${esc(r.label)}${cnt > 0 ? ` (${cnt})` : ""}
        </button>
      `;
    }).join("");

    const prefSectionsHtml = visiblePrefs.length
      ? visiblePrefs.map((p) => `
          <div style="margin-top:12px;background:#ffffff;border:1.5px solid #fbcfe8;border-radius:16px;padding:12px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid #fce7f3;">
              <div style="display:flex;align-items:center;gap:6px;">
                <span style="font-size:16px;">📍</span>
                <strong style="font-size:15.5px;font-weight:900;color:#831843;">${esc(p.prefecture)}</strong>
              </div>
              <span style="font-size:11px;font-weight:800;background:#fce7f3;color:#9d174d;padding:2px 9px;border-radius:999px;">
                ${p.girls.length}自治体・${p.girls.length}名
              </span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(3, minmax(0, 1fr));gap:8px;">
              ${p.girls.map((g) => `
                <button type="button" data-goen-girl="${esc(g.id)}" data-goen-pref="${esc(p.prefecture)}"
                  style="text-align:center;padding:8px 6px 10px;border-radius:14px;border:1.5px solid #f3e8ff;background:linear-gradient(180deg,${g.softBg} 0%,#ffffff 100%);cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:5px;box-shadow:0 3px 10px rgba(15,23,42,0.05);">
                  <span style="font-size:10.5px;font-weight:800;color:#ffffff;background:${g.accentColor};padding:2px 8px;border-radius:999px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                    ${esc(g.municipality)}
                  </span>
                  <img src="${esc(g.image)}" alt="${esc(g.name)}（${esc(g.municipality)}）" loading="lazy"
                    style="width:100%;aspect-ratio:3/4;object-fit:contain;border-radius:10px;background:#ffffff;">
                  <strong style="font-size:12.5px;font-weight:900;color:#0f172a;line-height:1.25;">${esc(g.name)}</strong>
                  <span style="font-size:10px;color:#64748b;font-weight:700;">詳しく見る ›</span>
                </button>
              `).join("")}
            </div>
          </div>
        `).join("")
      : `
          <div style="margin-top:12px;padding:18px 14px;text-align:center;background:#f8fafc;border:1.5px dashed #cbd5e1;border-radius:14px;">
            <div style="font-size:13.5px;font-weight:800;color:#475569;margin-bottom:4px;">🌱 このエリアのご縁ガールは順次誕生予定です！</div>
            <p style="margin:0 0 10px;font-size:12px;color:#64748b;">現在は栃木県（那須塩原市・大田原市・那須町）から全国へ拡大中です。</p>
            <button type="button" data-goen-region="all"
              style="padding:7px 14px;border-radius:999px;border:1.5px solid #be185d;background:#ffffff;color:#be185d;font-size:12px;font-weight:800;cursor:pointer;">
              🌸 公開中のご縁ガールを見る
            </button>
          </div>
        `;

    root.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
        <div style="display:flex;align-items:center;gap:7px;">
          <span style="font-size:20px;">🌸</span>
          <h2 style="margin:0;font-size:17px;font-weight:900;color:#831843;">地域別ご縁ガール一覧</h2>
        </div>
        <span style="font-size:11px;font-weight:800;background:#fdf2f8;color:#be185d;padding:3px 10px;border-radius:999px;border:1px solid #fbcfe8;">
          現在 1県・${totalGirls}自治体
        </span>
      </div>
      <p style="margin:0 0 10px;font-size:12.5px;color:#475569;line-height:1.5;">
        都道府県・市町村ごとにご縁ガールを探せます。気になる子をタップしてプロフィールや会えるお店をチェックしよう！
      </p>
      <div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;-webkit-overflow-scrolling:touch;">
        ${regionPillsHtml}
      </div>
      ${prefSectionsHtml}
    `;

    root.querySelectorAll("[data-goen-region]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeRegion = btn.getAttribute("data-goen-region") || "all";
        activePrefecture = "all";
        render();
      });
    });

    root.querySelectorAll("[data-goen-girl]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pref = btn.getAttribute("data-goen-pref") || "";
        const girlId = btn.getAttribute("data-goen-girl") || "";
        openGirlDetail(pref, girlId);
      });
    });
  }

  function init() {
    render();
    loadStoreOverrides().catch(() => {});
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
