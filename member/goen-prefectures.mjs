/**
 * 縁musubi 会員ホーム用：地域別ご縁ガール一覧（メインキャラ直下に店舗キャラ＆グッズを展開表示）
 * (member/goen-prefectures.mjs)
 *
 * 構造（画面を開いた瞬間に3階層が一目で見える）：
 *   1. 地方ブロック → 都道府県 → 市町村メインキャラクター選択（1市町村に1名）
 *   2. 選択中の市町村メインキャラクターを大きく表示
 *   3. そのすぐ下に「👗 店舗キャラクター（実画像一覧）」と「🛍️ グッズ一覧」を直接表示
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

  const PREFECTURE_DIRECTORY = [
    {
      regionId: "kanto",
      prefecture: "栃木県",
      prefCode: "tochigi",
      girls: [
        {
          id: "otawara-chika",
          name: "大俵ちか",
          kana: "おおたわら ちか",
          municipality: "大田原市",
          cityMatchKeywords: ["大田原"],
          image: "img/main-otawara-chika.png",
          accentColor: "#d97706",
          softBg: "#fffbeb",
          tagline: "大田原市のメインご縁ガール",
          bio: "栃木県大田原市を代表するメインご縁ガール。歴史ある寺社や地元のお店で、大田原ならではの店舗キャラクター＆限定グッズを展開しています。"
        },
        {
          id: "karino-milk",
          name: "狩野みるく",
          kana: "かりの みるく",
          municipality: "那須塩原市",
          cityMatchKeywords: ["那須塩原"],
          image: "",
          accentColor: "#ec4899",
          softBg: "#fdf2f8",
          tagline: "那須塩原市のメインご縁ガール",
          bio: "自然豊かで生乳生産量本州一を誇る那須塩原市の守護ガール。牧場のミルクシェイクやチーズケーキ、ヤシオマスのお寿司が好物でどこにでも一人で出掛けてしまうアウトドア派。地元で2年に一度開催される花火大会をはじめ毎年恒例の多くのイベントを楽しみに日々の活動をしています。那須塩原の食や自然の魅力を全力で発信していきます。",
          profile: {
            birthday: "9月17日",
            hobby: "イベント巡り、キャンプ、お花観賞",
            skill: "お菓子作り、地元案内",
            personality: "活発的なアウトドア派。思い立ったらどこにでも出掛けてしまう反面、計画が立てられない。明るいタイプですぐに打ち解けるので友達が多い。"
          }
        },
        {
          id: "nasuno-tsutsuji",
          name: "那須乃つつじ",
          kana: "なすの つつじ",
          municipality: "那須町",
          cityMatchKeywords: ["那須町", "那須郡那須町"],
          image: "",
          accentColor: "#e11d48",
          softBg: "#fff1f2",
          tagline: "那須町のメインご縁ガール",
          bio: "九尾の狐伝説や殺生石の物語が語り継がれる歴史の町、那須町の守護少女。豊かな自然が育む絶品の那須和牛や濃厚なチーズ、フレッシュな高原牛乳など美味しいものには目がないグルメ少女。雄大な那須連山の自然と歴史の魅力を温かい笑顔で元気いっぱいお届けします。",
          profile: {
            birthday: "8月22日",
            hobby: "歴史探訪、カフェ巡り",
            skill: "天気予報、乗馬",
            personality: "おっとりしていてマイペース。お嬢様っぽい上品さがあるが、猪突猛進なところがあり周囲を惹きつける愛されキャラ。"
          }
        }
      ]
    }
  ];

  let activeRegion = "all";
  let activeGirlId = "otawara-chika"; // メインキャラ公開済みの大田原市・大俵ちかを初期表示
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

  function resolveStoreCharacterImage(storeId) {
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
        const charImg = resolveStoreCharacterImage(storeId);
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
              type: "アクキー小",
              title: `${girl.name}（${ov.name} Ver.）アクリルキーホルダー小`,
              badge: "店頭販売",
              storeName: ov.name,
              charImg,
              fallbackImg: girl.image
            },
            {
              id: `${storeId}_goenin`,
              type: "ご縁印（和紙）",
              title: `${girl.name}（${ov.name}）ご縁印 和紙`,
              badge: "来店記念",
              storeName: ov.name,
              charImg,
              fallbackImg: girl.image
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

    let contentHtml = "";
    if (!visiblePrefs.length) {
      contentHtml = `
        <div style="margin-top:12px;padding:18px 14px;text-align:center;background:#f8fafc;border:1.5px dashed #cbd5e1;border-radius:14px;">
          <div style="font-size:13.5px;font-weight:800;color:#475569;margin-bottom:4px;">🌱 このエリアのご縁ガールは順次誕生予定です！</div>
          <p style="margin:0 0 10px;font-size:12px;color:#64748b;">現在は栃木県（那須塩原市・大田原市・那須町）から全国へ拡大中です。</p>
          <button type="button" data-goen-region="all"
            style="padding:7px 14px;border-radius:999px;border:1.5px solid #be185d;background:#ffffff;color:#be185d;font-size:12px;font-weight:800;cursor:pointer;">
            🌸 公開中のご縁ガールを見る
          </button>
        </div>
      `;
    } else {
      contentHtml = visiblePrefs.map((p) => {
        const selectedGirl = p.girls.find((g) => g.id === activeGirlId) || p.girls[0];
        const localStores = findStoresForGirl(selectedGirl);
        const allGoods = localStores.flatMap((st) => st.goods);

        // 市町村メインキャラ選択タブ（3市町村）
        const selectorHtml = p.girls.map((g) => {
          const isSel = g.id === selectedGirl.id;
          const cnt = findStoresForGirl(g).length;
          const thumbHtml = g.image
            ? `<img src="${esc(g.image)}" alt="${esc(g.name)}" loading="lazy"
                style="width:100%;aspect-ratio:1/1;object-fit:contain;border-radius:8px;background:#ffffff;">`
            : `<div style="width:100%;aspect-ratio:1/1;border-radius:8px;background:#f8fafc;border:1.5px dashed #cbd5e1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:#64748b;font-size:10px;font-weight:800;padding:4px;">
                 <span style="font-size:18px;">🎨</span>
                 <span>メイン準備中</span>
               </div>`;
          return `
            <button type="button" data-select-girl="${esc(g.id)}"
              style="text-align:center;padding:8px 4px;border-radius:14px;border:2px solid ${isSel ? g.accentColor : "#e2e8f0"};background:${isSel ? g.softBg : "#ffffff"};cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:4px;box-shadow:${isSel ? "0 4px 12px rgba(190,24,93,0.16)" : "none"};">
              <span style="font-size:10px;font-weight:900;color:#ffffff;background:${isSel ? g.accentColor : "#64748b"};padding:2px 7px;border-radius:999px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                ${esc(g.municipality)}
              </span>
              ${thumbHtml}
              <strong style="font-size:12px;font-weight:900;color:#0f172a;line-height:1.2;">${esc(g.name)}</strong>
              <span style="font-size:9.5px;font-weight:800;color:${isSel ? g.accentColor : "#64748b"};">店舗${cnt}・グッズ${cnt * 2}</span>
            </button>
          `;
        }).join("");

        // 1. メインキャラクターカード
        const mainVisualHtml = selectedGirl.image
          ? `<img src="${esc(selectedGirl.image)}" alt="${esc(selectedGirl.name)}"
              style="width:104px;height:136px;object-fit:contain;border-radius:12px;background:#ffffff;border:1.5px solid #fbcfe8;padding:3px;flex-shrink:0;">`
          : `<div style="width:104px;height:136px;border-radius:12px;background:#f8fafc;border:1.5px dashed #cbd5e1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center;color:#64748b;font-size:10.5px;font-weight:800;padding:6px;flex-shrink:0;">
               <span style="font-size:24px;">🎨</span>
               <span>メインキャラ<br>準備中</span>
             </div>`;
        const profileHtml = selectedGirl.profile ? `
          <dl style="margin:10px 0 0;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,0.88);border:1px solid #fecdd3;display:grid;grid-template-columns:auto 1fr;gap:5px 10px;font-size:11.5px;line-height:1.55;">
            <dt style="font-weight:900;color:${selectedGirl.accentColor};white-space:nowrap;">名　前</dt>
            <dd style="margin:0;color:#0f172a;font-weight:800;">${esc(selectedGirl.name)}</dd>
            ${selectedGirl.profile.birthday ? `<dt style="font-weight:900;color:${selectedGirl.accentColor};white-space:nowrap;">誕生日</dt><dd style="margin:0;color:#334155;font-weight:700;">${esc(selectedGirl.profile.birthday)}</dd>` : ""}
            ${selectedGirl.profile.hobby ? `<dt style="font-weight:900;color:${selectedGirl.accentColor};white-space:nowrap;">趣　味</dt><dd style="margin:0;color:#334155;font-weight:700;">${esc(selectedGirl.profile.hobby)}</dd>` : ""}
            ${selectedGirl.profile.skill ? `<dt style="font-weight:900;color:${selectedGirl.accentColor};white-space:nowrap;">特　技</dt><dd style="margin:0;color:#334155;font-weight:700;">${esc(selectedGirl.profile.skill)}</dd>` : ""}
            ${selectedGirl.profile.personality ? `<dt style="font-weight:900;color:${selectedGirl.accentColor};white-space:nowrap;">性　格</dt><dd style="margin:0;color:#334155;">${esc(selectedGirl.profile.personality)}</dd>` : ""}
          </dl>
        ` : "";
        const mainGirlHtml = `
          <div style="margin-top:12px;border-radius:16px;border:2px solid ${selectedGirl.accentColor};background:linear-gradient(135deg,${selectedGirl.softBg} 0%,#ffffff 100%);padding:12px;">
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
              <span style="font-size:11px;font-weight:900;background:${selectedGirl.accentColor};color:#ffffff;padding:2px 10px;border-radius:999px;">⭐ ${esc(p.prefecture)} ${esc(selectedGirl.municipality)} メインキャラクター</span>
            </div>
            <div style="display:flex;gap:12px;align-items:center;">
              ${mainVisualHtml}
              <div style="min-width:0;flex:1;">
                <div style="font-size:11px;color:#64748b;font-weight:700;">${esc(selectedGirl.kana)}</div>
                <strong style="display:block;font-size:19px;font-weight:900;color:#0f172a;margin:1px 0 4px;">${esc(selectedGirl.name)}</strong>
                <p style="margin:0;font-size:12px;color:#334155;line-height:1.55;">${esc(selectedGirl.bio)}</p>
              </div>
            </div>
            ${profileHtml}
          </div>
        `;

        // 2. その下の「店舗キャラクター一覧」
        const storeCharsHtml = `
          <div style="margin-top:14px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;">
              <strong style="font-size:14px;font-weight:900;color:#0f172a;">👗 ${esc(selectedGirl.municipality)}の店舗キャラクター（${localStores.length}店舗）</strong>
              <span style="font-size:10.5px;font-weight:800;color:#be185d;background:#fdf2f8;padding:2px 8px;border-radius:999px;">店舗別衣装・パネル</span>
            </div>
            ${localStores.length
              ? `<div style="display:grid;grid-template-columns:repeat(2, minmax(0, 1fr));gap:9px;">
                  ${localStores.map((st) => `
                    <div style="border-radius:14px;border:1.5px solid #e2e8f0;background:#ffffff;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 3px 10px rgba(15,23,42,0.05);">
                      <div style="background:linear-gradient(180deg,${selectedGirl.softBg} 0%,#ffffff 100%);padding:8px;position:relative;">
                        <span style="position:absolute;top:6px;left:6px;font-size:9.5px;font-weight:800;background:#0f172a;color:#ffffff;padding:2px 7px;border-radius:999px;">店舗キャラ</span>
                        <img src="${esc(st.charImg)}" alt="${esc(st.charLabel)}" loading="lazy"
                          onerror="this.onerror=null;this.src='${esc(st.fallbackImg)}';"
                          style="width:100%;height:140px;object-fit:contain;display:block;border-radius:8px;">
                      </div>
                      <div style="padding:8px 9px 10px;display:flex;flex-direction:column;gap:3px;flex:1;">
                        <strong style="font-size:12.5px;color:#0f172a;line-height:1.3;">${esc(st.name)}</strong>
                        <span style="font-size:10.5px;color:#64748b;">${esc(st.category)}</span>
                        <span style="font-size:10px;color:#475569;line-height:1.35;">📍 ${esc(st.address)}</span>
                        ${st.webAppUrl ? `<a href="${esc(st.webAppUrl)}" style="margin-top:6px;display:block;text-align:center;font-size:11px;font-weight:800;color:#ffffff;background:#2e6b3e;padding:6px 8px;border-radius:8px;text-decoration:none;">📱 店舗Webアプリ ↗</a>` : ""}
                      </div>
                    </div>
                  `).join("")}
                </div>`
              : `<p style="margin:0;font-size:12px;color:#64748b;padding:10px;background:#f8fafc;border-radius:10px;">この市町村の店舗キャラクターは順次追加予定です。</p>`
            }
          </div>
        `;

        // 3. さらにその下の「グッズ一覧」
        const goodsHtml = `
          <div style="margin-top:14px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;">
              <strong style="font-size:14px;font-weight:900;color:#0f172a;">🛍️ ${esc(selectedGirl.municipality)}の店舗グッズ（${allGoods.length}点）</strong>
              <span style="font-size:10.5px;font-weight:800;color:#92400e;background:#fef3c7;padding:2px 8px;border-radius:999px;">アクキー小・ご縁印</span>
            </div>
            ${allGoods.length
              ? `<div style="display:flex;flex-direction:column;gap:8px;">
                  ${allGoods.map((gd) => `
                    <div style="display:flex;gap:10px;align-items:center;padding:9px 10px;border-radius:13px;border:1.5px solid #fde68a;background:linear-gradient(135deg,#fffbeb 0%,#ffffff 100%);">
                      <img src="${esc(gd.charImg)}" alt="${esc(gd.title)}" loading="lazy"
                        onerror="this.onerror=null;this.src='${esc(gd.fallbackImg)}';"
                        style="width:52px;height:64px;object-fit:contain;border-radius:9px;background:#ffffff;border:1px solid #fcd34d;padding:2px;flex-shrink:0;">
                      <div style="min-width:0;flex:1;">
                        <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:2px;">
                          <span style="font-size:10px;font-weight:800;background:#d97706;color:#ffffff;padding:1px 7px;border-radius:999px;">${esc(gd.type)}</span>
                          <span style="font-size:10px;font-weight:800;background:#fef3c7;color:#92400e;padding:1px 7px;border-radius:999px;">${esc(gd.badge)}</span>
                        </div>
                        <div style="font-size:12.5px;font-weight:900;color:#0f172a;line-height:1.3;">${esc(gd.title)}</div>
                        <div style="font-size:11px;font-weight:700;color:#be185d;margin-top:2px;">🏪 取扱店：${esc(gd.storeName)}</div>
                      </div>
                    </div>
                  `).join("")}
                </div>`
              : `<p style="margin:0;font-size:12px;color:#64748b;padding:10px;background:#f8fafc;border-radius:10px;">グッズ情報は順次追加予定です。</p>`
            }
          </div>
        `;

        return `
          <div style="margin-top:12px;background:#ffffff;border:1.5px solid #fbcfe8;border-radius:16px;padding:12px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid #fce7f3;">
              <div style="display:flex;align-items:center;gap:6px;">
                <span style="font-size:16px;">📍</span>
                <strong style="font-size:15.5px;font-weight:900;color:#831843;">${esc(p.prefecture)}</strong>
              </div>
              <span style="font-size:11px;font-weight:800;background:#fce7f3;color:#9d174d;padding:2px 9px;border-radius:999px;">
                市町村を選んで切替
              </span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(3, minmax(0, 1fr));gap:8px;">
              ${selectorHtml}
            </div>
            ${mainGirlHtml}
            ${storeCharsHtml}
            ${goodsHtml}
          </div>
        `;
      }).join("");
    }

    const masterBannerHtml = `
      <div id="member-goen-master-card" style="margin-bottom:16px;border-radius:18px;border:2px solid #b91c1c;background:linear-gradient(135deg,#fff5f5 0%,#ffffff 52%,#fffbeb 100%);padding:14px 12px;box-shadow:0 6px 20px rgba(185,28,28,0.12);overflow:hidden;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
          <span style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:900;background:linear-gradient(135deg,#991b1b 0%,#dc2626 100%);color:#ffffff;padding:3px 10px;border-radius:999px;letter-spacing:0.03em;">
            👑 特別キャラクター
          </span>
          <span style="font-size:10.5px;font-weight:800;color:#92400e;background:#fef3c7;border:1px solid #fcd34d;padding:2px 9px;border-radius:999px;">
            全国のご縁を束ねる公式マスター
          </span>
        </div>
        <div style="display:flex;gap:12px;align-items:center;">
          <picture style="flex-shrink:0;display:block;">
            <source srcset="../assets/en-yui.webp" type="image/webp">
            <img src="../assets/en-yui.png" alt="ご縁ガールマスター 縁ゆい" fetchpriority="high" decoding="async"
              style="width:124px;height:192px;object-fit:contain;display:block;filter:drop-shadow(0 6px 12px rgba(127,29,29,0.18));">
          </picture>
          <div style="min-width:0;flex:1;">
            <div style="font-size:11px;font-weight:800;color:#b91c1c;letter-spacing:0.06em;">ご縁ガールマスター</div>
            <div style="font-size:11px;color:#64748b;font-weight:700;margin-top:2px;">えにし ゆい</div>
            <strong style="display:block;font-size:22px;font-weight:900;color:#0f172a;line-height:1.2;margin:2px 0 6px;">縁 ゆい</strong>
            <p style="margin:0;font-size:12px;color:#334155;line-height:1.6;">
              全国の地域ご縁ガールたちを束ねるトップキャラクター。地域のお店・寺社・観光スポットとお客様をつなぎ、日本全国へ温かいご縁を広げます。
            </p>
          </div>
        </div>
      </div>
    `;

    root.innerHTML = `
      ${masterBannerHtml}
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
        <div style="display:flex;align-items:center;gap:7px;">
          <span style="font-size:20px;">🌸</span>
          <h2 style="margin:0;font-size:17px;font-weight:900;color:#831843;">地域別ご縁ガール一覧</h2>
        </div>
        <span style="font-size:11px;font-weight:800;background:#fdf2f8;color:#be185d;padding:3px 10px;border-radius:999px;border:1px solid #fbcfe8;">
          1県・${totalGirls}市町村
        </span>
      </div>
      <p style="margin:0 0 10px;font-size:12.5px;color:#475569;line-height:1.5;">
        市町村ごとの<strong>メインキャラクター</strong>を選ぶと、その下に<strong>店舗キャラクター</strong>と<strong>グッズ</strong>が表示されます！
      </p>
      <div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;-webkit-overflow-scrolling:touch;">
        ${regionPillsHtml}
      </div>
      ${contentHtml}
    `;

    root.querySelectorAll("[data-goen-region]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeRegion = btn.getAttribute("data-goen-region") || "all";
        render();
      });
    });

    root.querySelectorAll("[data-select-girl]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeGirlId = btn.getAttribute("data-select-girl") || "karino-milk";
        render();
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
