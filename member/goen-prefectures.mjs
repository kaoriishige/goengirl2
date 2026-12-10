/**
 * 縁musubi 会員ホーム用：地域別ご縁ガール一覧（ぽかログ型 3階層構造）
 * (member/goen-prefectures.mjs)
 *
 * 構造：
 *   地方ブロック → 都道府県 → 市町村メインキャラクター（1市町村に1名）
 *     └ 配下に「店舗キャラクター（店舗別衣装・設置パネル）」と「グッズ（アクキー小・ご縁印和紙等）」を一覧表示
 *
 * - 企業・店舗登録（store-overrides）および店舗専用キャラ画像APIと自動連動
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
   * 地域別メインキャラクターマスタ（1市町村に1名のメインキャラクター）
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
          tagline: "那須塩原市のメインご縁ガール",
          bio: "栃木県那須塩原市を代表するメインご縁ガール。市内の設置店ごとに異なる専用衣装で登場し、店舗限定グッズやパネルで街歩きを楽しく盛り上げます。"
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
          tagline: "大田原市のメインご縁ガール",
          bio: "栃木県大田原市を代表するメインご縁ガール。歴史ある寺社や地元のお店で、大田原ならではの店舗別衣装と限定グッズで皆さまをお迎えします。"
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
          tagline: "那須町のメインご縁ガール",
          bio: "栃木県那須町を代表するメインご縁ガール。那須高原の名刹・観光スポット・地元店舗で、店舗専用キャラクター＆限定グッズとともに素敵なご縁を結びます。"
        }
      ]
    }
  ];

  let activeRegion = "all";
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

  function resolveStoreCharacterImage(storeId, mainGirlImage) {
    if (storeId === "C001") {
      return "../assets/production_characters/karino_milk_gray_suit_v1.png";
    }
    return `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(storeId)}`;
  }

  function findStoresForGirl(girl) {
    const out = [];
    for (const [storeId, ov] of Object.entries(storeOverrides || {})) {
      if (!/^C\d{3,}$/i.test(storeId) || !ov || ov.deleted || !ov.name) continue;
      const addr = String(ov.address || "");
      const matched = (girl.cityMatchKeywords || []).some((kw) => addr.includes(kw));
      if (matched) {
        const charImg = resolveStoreCharacterImage(storeId, girl.image);
        out.push({
          storeId,
          name: ov.name,
          address: addr,
          category: ov.category || "設置店",
          charLabel: `${ov.name} Ver.`,
          charImg,
          fallbackImg: girl.image,
          webAppUrl: storeId === "C007" ? "/store-app/?store=C007&entry=goen_map" : "",
          goods: [
            {
              id: `${storeId}_akkey`,
              type: "アクリルキーホルダー（小）",
              title: `${girl.name}（${ov.name} Ver.）アクキー小`,
              badge: "店頭限定グッズ",
              note: "店頭にて販売（在庫・販売状況は店頭でご確認ください）"
            },
            {
              id: `${storeId}_goenin`,
              type: "ご縁印（和紙）",
              title: `${girl.name}（${ov.name}）ご縁印・和紙`,
              badge: "和紙・記念印",
              note: "来店記念の和紙ご縁印（店頭にてお求めいただけます）"
            }
          ]
        });
      }
    }
    out.sort((a, b) => a.storeId.localeCompare(b.storeId, "en"));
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
      "max-width:460px;width:94%;border:none;border-radius:22px;padding:0;overflow:hidden;box-shadow:0 24px 60px rgba(15,23,42,0.34);background:#ffffff;";
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) dlg.close();
    });
    document.body.appendChild(dlg);
    return dlg;
  }

  async function openGirlDetail(prefName, girlId, initialSubTab = "stores") {
    await loadStoreOverrides();
    const pref = PREFECTURE_DIRECTORY.find((p) => p.prefecture === prefName);
    const girl = pref?.girls.find((g) => g.id === girlId);
    if (!girl) return;

    const localStores = findStoresForGirl(girl);
    const allGoods = localStores.flatMap((st) =>
      st.goods.map((gd) => ({ ...gd, storeName: st.name, storeId: st.storeId, charImg: st.charImg, fallbackImg: st.fallbackImg, webAppUrl: st.webAppUrl }))
    );

    const dlg = ensureDetailDialog();
    let activeSubTab = initialSubTab;

    function renderDialogInner() {
      const storeCharsHtml = localStores.length
        ? `<div style="display:grid;grid-template-columns:repeat(2, minmax(0, 1fr));gap:10px;">
            ${localStores.map((st) => `
              <div style="border-radius:14px;border:1.5px solid #e2e8f0;background:#ffffff;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 3px 10px rgba(15,23,42,0.05);">
                <div style="background:linear-gradient(180deg,${girl.softBg} 0%,#ffffff 100%);padding:8px;text-align:center;position:relative;">
                  <span style="position:absolute;top:6px;left:6px;font-size:10px;font-weight:800;background:#0f172a;color:#ffffff;padding:2px 7px;border-radius:999px;">店舗キャラ</span>
                  <img src="${esc(st.charImg)}" alt="${esc(st.charLabel)}"
                    onerror="this.onerror=null;this.src='${esc(st.fallbackImg)}';"
                    style="width:100%;height:148px;object-fit:contain;display:block;border-radius:8px;">
                </div>
                <div style="padding:8px 10px 10px;display:flex;flex-direction:column;gap:4px;flex:1;">
                  <strong style="font-size:12.5px;color:#0f172a;line-height:1.3;">${esc(st.name)}</strong>
                  <span style="font-size:10.5px;color:#64748b;">${esc(st.category)}</span>
                  <span style="font-size:10.5px;color:#475569;line-height:1.35;">📍 ${esc(st.address)}</span>
                  ${st.webAppUrl ? `<a href="${esc(st.webAppUrl)}" style="margin-top:auto;display:inline-block;text-align:center;font-size:11px;font-weight:800;color:#ffffff;background:#2e6b3e;padding:6px 8px;border-radius:8px;text-decoration:none;">📱 店舗Webアプリ ↗</a>` : ""}
                </div>
              </div>
            `).join("")}
          </div>`
        : `<p style="margin:0;font-size:12.5px;color:#64748b;text-align:center;padding:18px 0;">この市町村の店舗キャラクターは順次追加予定です。</p>`;

      const goodsHtml = allGoods.length
        ? `<div style="display:flex;flex-direction:column;gap:9px;">
            ${allGoods.map((gd) => `
              <div style="display:flex;gap:10px;align-items:center;padding:10px;border-radius:14px;border:1.5px solid #fde68a;background:linear-gradient(135deg,#fffbeb 0%,#ffffff 100%);">
                <img src="${esc(gd.charImg)}" alt="${esc(gd.title)}"
                  onerror="this.onerror=null;this.src='${esc(gd.fallbackImg)}';"
                  style="width:58px;height:72px;object-fit:contain;border-radius:10px;background:#ffffff;border:1px solid #fcd34d;padding:3px;flex-shrink:0;">
                <div style="min-width:0;flex:1;">
                  <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:3px;">
                    <span style="font-size:10px;font-weight:800;background:#d97706;color:#ffffff;padding:2px 7px;border-radius:999px;">${esc(gd.type)}</span>
                    <span style="font-size:10px;font-weight:800;background:#fef3c7;color:#92400e;padding:2px 7px;border-radius:999px;">${esc(gd.badge)}</span>
                  </div>
                  <div style="font-size:13px;font-weight:900;color:#0f172a;line-height:1.35;">${esc(gd.title)}</div>
                  <div style="font-size:11.5px;font-weight:700;color:#be185d;margin-top:2px;">🏪 取扱店：${esc(gd.storeName)}</div>
                  <div style="font-size:10.5px;color:#64748b;margin-top:2px;">${esc(gd.note)}</div>
                </div>
              </div>
            `).join("")}
          </div>`
        : `<p style="margin:0;font-size:12.5px;color:#64748b;text-align:center;padding:18px 0;">グッズ情報は順次追加予定です。</p>`;

      dlg.innerHTML = `
        <div style="background:linear-gradient(135deg,${girl.softBg} 0%,#ffffff 100%);padding:16px 18px 14px;border-bottom:1px solid #f1f5f9;position:relative;">
          <button type="button" id="btn-close-girl-dlg" aria-label="閉じる"
            style="position:absolute;top:12px;right:12px;width:34px;height:34px;border:none;border-radius:999px;background:rgba(15,23,42,0.08);font-size:16px;font-weight:800;cursor:pointer;">✕</button>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
            <span style="background:${girl.accentColor};color:#ffffff;font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;">📍 ${esc(prefName)} ${esc(girl.municipality)}</span>
            <span style="background:#0f172a;color:#ffffff;font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;">⭐ 市町村メインキャラ</span>
          </div>
          <div style="display:flex;gap:14px;align-items:center;">
            <img src="${esc(girl.image)}" alt="${esc(girl.name)}"
              style="width:106px;height:138px;object-fit:contain;border-radius:14px;background:#ffffff;border:2px solid #fbcfe8;padding:4px;flex-shrink:0;">
            <div>
              <div style="font-size:11px;color:#64748b;font-weight:700;">${esc(girl.kana)}</div>
              <h3 style="margin:2px 0 5px;font-size:21px;font-weight:900;color:#0f172a;">${esc(girl.name)}</h3>
              <p style="margin:0;font-size:12px;color:#475569;line-height:1.5;">${esc(girl.bio)}</p>
            </div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:10px 14px 0;background:#f8fafc;border-bottom:1px solid #e2e8f0;">
          <button type="button" data-dlg-tab="stores"
            style="padding:10px 8px;border:none;border-radius:12px 12px 0 0;font-size:12.5px;font-weight:900;cursor:pointer;background:${activeSubTab === "stores" ? "#ffffff" : "transparent"};color:${activeSubTab === "stores" ? "#be185d" : "#64748b"};border-bottom:${activeSubTab === "stores" ? "3px solid #be185d" : "3px solid transparent"};">
            👗 店舗キャラクター (${localStores.length})
          </button>
          <button type="button" data-dlg-tab="goods"
            style="padding:10px 8px;border:none;border-radius:12px 12px 0 0;font-size:12.5px;font-weight:900;cursor:pointer;background:${activeSubTab === "goods" ? "#ffffff" : "transparent"};color:${activeSubTab === "goods" ? "#d97706" : "#64748b"};border-bottom:${activeSubTab === "goods" ? "3px solid #d97706" : "3px solid transparent"};">
            🛍️ グッズ一覧 (${allGoods.length})
          </button>
        </div>

        <div style="padding:14px 16px 18px;max-height:54vh;overflow-y:auto;">
          ${activeSubTab === "stores" ? storeCharsHtml : goodsHtml}

          <div style="margin-top:16px;padding-top:12px;border-top:1px solid #e2e8f0;display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button type="button" id="btn-girl-goto-map"
              style="padding:10px 8px;border:none;border-radius:12px;background:#0284c7;color:#ffffff;font-size:12.5px;font-weight:800;cursor:pointer;">🗺️ マップで見る</button>
            <button type="button" id="btn-girl-goto-talk"
              style="padding:10px 8px;border:none;border-radius:12px;background:#9333ea;color:#ffffff;font-size:12.5px;font-weight:800;cursor:pointer;">💬 ご縁トーク</button>
          </div>
          <button type="button" id="btn-girl-goto-photo"
            style="width:100%;margin-top:8px;padding:10px 12px;border:none;border-radius:12px;background:linear-gradient(135deg,#f59e0b,#ec4899);color:#ffffff;font-size:13px;font-weight:900;cursor:pointer;">📸 ご縁フォトで一緒に撮る</button>
        </div>
      `;

      dlg.querySelector("#btn-close-girl-dlg").onclick = () => dlg.close();
      dlg.querySelectorAll("[data-dlg-tab]").forEach((b) => {
        b.onclick = () => {
          activeSubTab = b.getAttribute("data-dlg-tab") || "stores";
          renderDialogInner();
        };
      });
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
    }

    renderDialogInner();
    if (!dlg.open) dlg.showModal();
  }

  function render() {
    const root = document.getElementById("member-prefecture-girls-root");
    if (!root) return;

    const totalGirls = countRegionGirls("all");
    const visiblePrefs = PREFECTURE_DIRECTORY.filter((p) => activeRegion === "all" || p.regionId === activeRegion);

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
                ${p.girls.length}市町村（メインキャラ）
              </span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(3, minmax(0, 1fr));gap:8px;">
              ${p.girls.map((g) => {
                const localStores = findStoresForGirl(g);
                const goodsCount = localStores.reduce((s, st) => s + st.goods.length, 0);
                return `
                  <button type="button" data-goen-girl="${esc(g.id)}" data-goen-pref="${esc(p.prefecture)}"
                    style="text-align:center;padding:8px 5px 10px;border-radius:14px;border:1.5px solid #f3e8ff;background:linear-gradient(180deg,${g.softBg} 0%,#ffffff 100%);cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:4px;box-shadow:0 3px 10px rgba(15,23,42,0.05);">
                    <span style="font-size:10px;font-weight:800;color:#ffffff;background:${g.accentColor};padding:2px 7px;border-radius:999px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                      ${esc(g.municipality)}
                    </span>
                    <img src="${esc(g.image)}" alt="${esc(g.name)}（${esc(g.municipality)}メインキャラ）" loading="lazy"
                      style="width:100%;aspect-ratio:3/4;object-fit:contain;border-radius:10px;background:#ffffff;">
                    <strong style="font-size:12.5px;font-weight:900;color:#0f172a;line-height:1.25;">${esc(g.name)}</strong>
                    <span style="font-size:9.5px;font-weight:800;color:#9d174d;background:#fdf2f8;border:1px solid #fbcfe8;border-radius:6px;padding:2px 5px;line-height:1.3;">
                      👗店舗${localStores.length}・🛍️${goodsCount}
                    </span>
                  </button>
                `;
              }).join("")}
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
          現在 1県・${totalGirls}市町村
        </span>
      </div>
      <p style="margin:0 0 10px;font-size:12.5px;color:#475569;line-height:1.5;">
        市町村ごとのメインキャラクターをタップすると、その地域の<strong>店舗キャラクター（限定衣装）</strong>や<strong>グッズ</strong>を一覧で見られます！
      </p>
      <div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;-webkit-overflow-scrolling:touch;">
        ${regionPillsHtml}
      </div>
      ${prefSectionsHtml}
    `;

    root.querySelectorAll("[data-goen-region]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeRegion = btn.getAttribute("data-goen-region") || "all";
        render();
      });
    });

    root.querySelectorAll("[data-goen-girl]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pref = btn.getAttribute("data-goen-pref") || "";
        const girlId = btn.getAttribute("data-goen-girl") || "";
        openGirlDetail(pref, girlId, "stores");
      });
    });
  }

  async function init() {
    render();
    await loadStoreOverrides();
    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
