/**
 * 縁musubi 会員ホーム用：地域別ご縁ガール一覧（地域別バナー一覧 ＋ タップで詳細表示）
 * (member/goen-prefectures.mjs)
 *
 * 構造：
 *   1. 「地域別にご縁ガールを探す」セレクト（特別キャラクター / 都道府県別絞り込み）
 *   2. 特別キャラクター（ご縁ガールマスター 縁ゆい）→ 2列バナーカード
 *   3. 都道府県見出し（栃木県 等）→ 市町村メインキャラクターの2列バナーカード
 *   4. カードをタップすると詳細モーダルが開き、全身立ち絵・プロフィール・店舗キャラクター・グッズを表示
 */
(function () {
  "use strict";

  const SPECIAL_CHARACTERS = [
    {
      id: "en-yui",
      isSpecial: true,
      name: "縁 ゆい",
      romaji: "YUI ENISHI",
      kana: "えにし ゆい",
      roleLabel: "ご縁ガールマスター",
      municipality: "特別キャラクター",
      prefecture: "特別キャラクター",
      image: "../assets/en-yui.webp",
      fallbackImage: "../assets/en-yui.png",
      waveColor: "#dc2626",
      accentColor: "#b91c1c",
      softBg: "#fff5f5",
      bio: "全国の地域ご縁ガールたちを束ねる公式マスターキャラクター。地域のお店・寺社・観光スポットとお客様をつなぎ、日本全国へ温かいご縁を広げます。",
      profile: null
    },
    {
      id: "tsumugi-shiori",
      isSpecial: true,
      name: "紬 しおり",
      romaji: "SHIORI TSUMUGI",
      kana: "つむぎ しおり",
      roleLabel: "秘書",
      municipality: "特別キャラクター",
      prefecture: "特別キャラクター",
      image: "../assets/tsumugi-shiori.png",
      waveColor: "#ec4899",
      accentColor: "#db2777",
      softBg: "#fdf2f8",
      bio: "ご縁ガールマスター縁ゆいを支える公式秘書。全国の地域ご縁ガールや提携店舗との企画・進行・情報発信を丁寧にサポートします。",
      profile: null
    }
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
          romaji: "CHIKA OTAWARA",
          kana: "おおたわら ちか",
          municipality: "大田原市",
          cityMatchKeywords: ["大田原"],
          image: "img/main-otawara-chika.png?v=20270102",
          waveColor: "#f59e0b",
          accentColor: "#d97706",
          softBg: "#fffbeb",
          tagline: "大田原市のメインご縁ガール",
          bio: "栃木県大田原市を代表するメインご縁ガール。歴史ある寺社や地元のお店で、大田原ならではの店舗キャラクター＆限定グッズを展開しています。"
        },
        {
          id: "karino-milk",
          name: "狩野みるく",
          romaji: "MILK KARINO",
          kana: "かりの みるく",
          municipality: "那須塩原市",
          cityMatchKeywords: ["那須塩原"],
          image: "../assets/karino-milk.png",
          waveColor: "#ec4899",
          accentColor: "#db2777",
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
          romaji: "TSUTSUJI NASUNO",
          kana: "なすの つつじ",
          municipality: "那須町",
          cityMatchKeywords: ["那須町", "那須郡那須町"],
          image: "../assets/nasuno-tsutsuji.png",
          waveColor: "#f43f5e",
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

  const FILTER_OPTIONS = [
    { id: "all", label: "すべての地域を表示" },
    { id: "special", label: "特別キャラクター" },
    { id: "tochigi", label: "栃木県（大田原市・那須塩原市・那須町）" }
  ];

  let isListOpen = false;
  let activeFilter = "all";
  let detailCharId = "";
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
    const sid = String(storeId || "").trim().toUpperCase();
    if (sid === "C001") {
      return "../assets/karino-milk-midcity.png";
    }
    if (sid === "C004") return "img/main-otawara-chika.png?v=20270102";
    if (sid === "C005") return "img/char-c005-nasuraizu.png?v=20270102";
    if (sid === "C006") return "img/char-c006-nasuyama.png?v=20270102";
    if (sid === "C007") return "img/char-c007-nonnonya.png?v=20270102";
    return `/.netlify/functions/store-wallpaper?type=character&storeId=${encodeURIComponent(storeId)}`;
  }

  function findStoresForGirl(girl) {
    if (!girl || girl.isSpecial) return [];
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

  function findCharacterById(id) {
    const sp = SPECIAL_CHARACTERS.find((c) => c.id === id);
    if (sp) return { char: sp, prefecture: "特別キャラクター" };
    for (const pref of PREFECTURE_DIRECTORY) {
      const hit = pref.girls.find((g) => g.id === id);
      if (hit) return { char: hit, prefecture: pref.prefecture };
    }
    return null;
  }

  // 上部の可愛い波（スカラップ）装飾付き・2列横長バナーカード
  function renderBannerCard(c, subTopText) {
    const wave = c.waveColor || c.accentColor || "#be185d";
    const imgHtml = c.image
      ? `<picture style="position:absolute;right:-4px;bottom:-8px;width:54%;height:108%;pointer-events:none;display:flex;align-items:flex-end;justify-content:flex-end;">
           ${c.fallbackImage ? `<source srcset="${esc(c.image)}" type="image/webp">` : ""}
           <img src="${esc(c.fallbackImage || c.image)}" alt="${esc(c.name)}" loading="lazy"
             style="width:100%;height:100%;object-fit:cover;object-position:top center;display:block;filter:drop-shadow(0 2px 4px rgba(15,23,42,0.14));">
         </picture>`
      : `<div style="position:absolute;right:6px;bottom:8px;width:44%;height:68%;border-radius:10px;background:${c.softBg || "#f8fafc"};border:1.5px dashed #cbd5e1;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#64748b;font-size:9.5px;font-weight:800;text-align:center;line-height:1.25;">
           <span style="font-size:16px;">🎨</span>
           <span>準備中</span>
         </div>`;

    return `
      <button type="button" data-open-girl="${esc(c.id)}"
        style="position:relative;overflow:hidden;text-align:left;border:1.5px solid #e2e8f0;border-radius:14px;background:#ffffff;padding:0;height:96px;cursor:pointer;box-shadow:0 3px 10px rgba(15,23,42,0.07);display:block;width:100%;">
        <!-- 上部カラー帯＋スカラップ風ライン -->
        <div style="position:absolute;top:0;left:0;right:0;height:18px;background:${wave};opacity:0.9;border-bottom-left-radius:10px;border-bottom-right-radius:10px;"></div>
        <div style="position:absolute;top:12px;left:0;right:0;height:10px;background-image:radial-gradient(circle at 8px 0, ${wave} 7px, transparent 7.5px);background-size:16px 10px;background-repeat:repeat-x;opacity:0.9;"></div>
        <!-- 右側キャラクター画像 -->
        ${imgHtml}
        <!-- 左側テキスト -->
        <div style="position:relative;z-index:2;height:100%;display:flex;flex-direction:column;justify-content:flex-end;padding:22px 6px 9px 10px;max-width:66%;background:linear-gradient(90deg,rgba(255,255,255,0.96) 65%,rgba(255,255,255,0) 100%);">
          ${subTopText ? `<div style="font-size:10px;font-weight:800;color:${c.accentColor || "#475569"};line-height:1.2;margin-bottom:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(subTopText)}</div>` : ""}
          <div style="font-size:8.5px;font-weight:800;color:#64748b;letter-spacing:0.04em;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(c.romaji || "")}</div>
          <strong style="font-size:15px;font-weight:900;color:#0f172a;line-height:1.2;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(c.name)}</strong>
        </div>
      </button>
    `;
  }

  function renderSectionHeader(title) {
    return `
      <div style="display:flex;align-items:center;gap:8px;padding:10px 14px;border-radius:10px;background:linear-gradient(135deg,#5b4b7a 0%,#6d5b8f 100%);color:#ffffff;font-size:14px;font-weight:900;letter-spacing:0.04em;margin:16px 0 10px;box-shadow:0 2px 8px rgba(91,75,122,0.18);">
        <span style="font-size:16px;">🌸</span>
        <span>${esc(title)}</span>
      </div>
    `;
  }

  function renderDetailModal() {
    let modal = document.getElementById("member-goen-girl-detail-modal");
    if (!detailCharId) {
      if (modal) modal.remove();
      return;
    }
    const found = findCharacterById(detailCharId);
    if (!found) {
      if (modal) modal.remove();
      return;
    }
    const { char: g, prefecture } = found;
    const localStores = findStoresForGirl(g);
    const allGoods = localStores.flatMap((st) => st.goods);

    if (!modal) {
      modal = document.createElement("div");
      modal.id = "member-goen-girl-detail-modal";
      modal.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,0.68);display:flex;align-items:flex-end;justify-content:center;padding:0;backdrop-filter:blur(2px);";
      document.body.appendChild(modal);
    }

    const visualHtml = g.image
      ? `<picture style="display:block;flex-shrink:0;">
           ${g.fallbackImage ? `<source srcset="${esc(g.image)}" type="image/webp">` : ""}
           <img src="${esc(g.fallbackImage || g.image)}" alt="${esc(g.name)}"
             style="width:128px;height:190px;object-fit:contain;border-radius:12px;background:#ffffff;border:1.5px solid #fbcfe8;padding:4px;display:block;">
         </picture>`
      : `<div style="width:120px;height:170px;border-radius:12px;background:#f8fafc;border:1.5px dashed #cbd5e1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center;color:#64748b;font-size:11px;font-weight:800;padding:8px;flex-shrink:0;">
           <span style="font-size:26px;">🎨</span>
           <span>メインキャラ<br>準備中</span>
         </div>`;

    const profileHtml = g.profile ? `
      <dl style="margin:12px 0 0;padding:11px 13px;border-radius:12px;background:#ffffff;border:1.5px solid #e2e8f0;display:grid;grid-template-columns:auto 1fr;gap:6px 12px;font-size:12px;line-height:1.55;">
        <dt style="font-weight:900;color:${g.accentColor};white-space:nowrap;">名　前</dt>
        <dd style="margin:0;color:#0f172a;font-weight:800;">${esc(g.name)}</dd>
        ${g.profile.birthday ? `<dt style="font-weight:900;color:${g.accentColor};white-space:nowrap;">誕生日</dt><dd style="margin:0;color:#334155;font-weight:700;">${esc(g.profile.birthday)}</dd>` : ""}
        ${g.profile.hobby ? `<dt style="font-weight:900;color:${g.accentColor};white-space:nowrap;">趣　味</dt><dd style="margin:0;color:#334155;font-weight:700;">${esc(g.profile.hobby)}</dd>` : ""}
        ${g.profile.skill ? `<dt style="font-weight:900;color:${g.accentColor};white-space:nowrap;">特　技</dt><dd style="margin:0;color:#334155;font-weight:700;">${esc(g.profile.skill)}</dd>` : ""}
        ${g.profile.personality ? `<dt style="font-weight:900;color:${g.accentColor};white-space:nowrap;">性　格</dt><dd style="margin:0;color:#334155;">${esc(g.profile.personality)}</dd>` : ""}
      </dl>
    ` : "";

    const storesSectionHtml = !g.isSpecial ? `
      <div style="margin-top:16px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;">
          <strong style="font-size:14px;font-weight:900;color:#0f172a;">👗 ${esc(g.municipality)}の店舗キャラクター（${localStores.length}店舗）</strong>
          <span style="font-size:10.5px;font-weight:800;color:#be185d;background:#fdf2f8;padding:2px 8px;border-radius:999px;">店舗別衣装・パネル</span>
        </div>
        ${localStores.length
          ? `<div style="display:grid;grid-template-columns:repeat(2, minmax(0, 1fr));gap:9px;">
              ${localStores.map((st) => `
                <div style="border-radius:14px;border:1.5px solid #e2e8f0;background:#ffffff;overflow:hidden;display:flex;flex-direction:column;">
                  <div style="background:linear-gradient(180deg,${g.softBg} 0%,#ffffff 100%);padding:8px;position:relative;">
                    <span style="position:absolute;top:6px;left:6px;font-size:9.5px;font-weight:800;background:#0f172a;color:#ffffff;padding:2px 7px;border-radius:999px;">店舗キャラ</span>
                    <img src="${esc(st.charImg)}" alt="${esc(st.charLabel)}" loading="lazy"
                      onerror="this.onerror=null;this.src='${esc(st.fallbackImg || "")}';"
                      style="width:100%;height:132px;object-fit:contain;display:block;border-radius:8px;">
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
      <div style="margin-top:16px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;">
          <strong style="font-size:14px;font-weight:900;color:#0f172a;">🛍️ ${esc(g.municipality)}の店舗グッズ（${allGoods.length}点）</strong>
          <span style="font-size:10.5px;font-weight:800;color:#92400e;background:#fef3c7;padding:2px 8px;border-radius:999px;">アクキー小・ご縁印</span>
        </div>
        ${allGoods.length
          ? `<div style="display:flex;flex-direction:column;gap:8px;">
              ${allGoods.map((gd) => `
                <div style="display:flex;gap:10px;align-items:center;padding:9px 10px;border-radius:13px;border:1.5px solid #fde68a;background:linear-gradient(135deg,#fffbeb 0%,#ffffff 100%);">
                  <img src="${esc(gd.charImg)}" alt="${esc(gd.title)}" loading="lazy"
                    onerror="this.onerror=null;this.src='${esc(gd.fallbackImg || "")}';"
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
    ` : "";

    const badgeLabel = g.isSpecial
      ? `👑 特別キャラクター｜${g.roleLabel || "ご縁ガールマスター"}`
      : `⭐ ${prefecture} ${g.municipality} メインキャラクター`;

    modal.innerHTML = `
      <div style="width:100%;max-width:520px;max-height:90vh;background:#ffffff;border-radius:20px 20px 0 0;overflow-y:auto;padding:16px 16px 26px;box-shadow:0 -8px 32px rgba(15,23,42,0.28);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:10px;border-bottom:1px solid #e2e8f0;position:sticky;top:0;background:#ffffff;z-index:5;">
          <span style="font-size:11.5px;font-weight:900;background:${g.accentColor};color:#ffffff;padding:3px 10px;border-radius:999px;">${esc(badgeLabel)}</span>
          <button type="button" data-close-girl-modal style="border:1.5px solid #cbd5e1;background:#f8fafc;color:#334155;font-size:12px;font-weight:800;padding:5px 12px;border-radius:999px;cursor:pointer;">✕ 閉じる</button>
        </div>
        <div style="margin-top:14px;border-radius:16px;border:2px solid ${g.accentColor};background:linear-gradient(135deg,${g.softBg} 0%,#ffffff 100%);padding:12px;">
          <div style="display:flex;gap:12px;align-items:center;">
            ${visualHtml}
            <div style="min-width:0;flex:1;">
              <div style="font-size:10.5px;font-weight:800;color:${g.accentColor};letter-spacing:0.05em;">${esc(g.romaji || "")}</div>
              <div style="font-size:11px;color:#64748b;font-weight:700;">${esc(g.kana || "")}</div>
              <strong style="display:block;font-size:21px;font-weight:900;color:#0f172a;margin:2px 0 6px;">${esc(g.name)}</strong>
              <p style="margin:0;font-size:12px;color:#334155;line-height:1.6;">${esc(g.bio || "")}</p>
            </div>
          </div>
          ${profileHtml}
        </div>
        ${storesSectionHtml}
        <button type="button" data-close-girl-modal
          style="margin-top:18px;width:100%;padding:11px;border-radius:12px;border:1.5px solid #cbd5e1;background:#f8fafc;color:#1e293b;font-size:13px;font-weight:900;cursor:pointer;">
          ← 地域別ご縁ガール一覧へ戻る
        </button>
      </div>
    `;

    modal.addEventListener("click", (ev) => {
      if (ev.target === modal || ev.target.closest("[data-close-girl-modal]")) {
        detailCharId = "";
        renderDetailModal();
      }
    });
  }

  function renderInto(root) {
    if (!root) return;

    const toggleBtnHtml = `
      <div style="text-align:center;">
        <button class="button" data-pref-toggle="1" type="button" aria-expanded="${isListOpen ? "true" : "false"}"
          style="width:100%;min-height:48px;display:inline-flex;align-items:center;justify-content:center;gap:8px;text-align:center;padding:12px 14px;margin:0;box-sizing:border-box;background:linear-gradient(135deg,#ec4899,#8b5cf6);color:#fff;border:none;font-weight:900;">
          <span>🌸 地域別ご縁ガール一覧</span>
          <span style="font-size:12px;opacity:0.95;">${isListOpen ? "▲ 閉じる" : "▼ 開く"}</span>
        </button>
        ${!isListOpen ? `<p style="margin:8px 0 0;font-size:13px;font-weight:700;color:#9d174d;">全国の地域ご縁ガール・店舗キャラを見てみよう!!</p>` : ""}
      </div>
    `;

    if (!isListOpen) {
      root.innerHTML = toggleBtnHtml;
      const toggleBtn = root.querySelector("[data-pref-toggle='1']");
      if (toggleBtn) {
        toggleBtn.addEventListener("click", () => {
          isListOpen = true;
          render();
        });
      }
      return;
    }

    const showSpecial = activeFilter === "all" || activeFilter === "special";
    const visiblePrefs = PREFECTURE_DIRECTORY.filter((p) => activeFilter === "all" || activeFilter === p.prefCode);

    const specialHtml = showSpecial ? `
      ${renderSectionHeader("特別キャラクター")}
      <div style="display:grid;grid-template-columns:repeat(2, minmax(0, 1fr));gap:10px;">
        ${SPECIAL_CHARACTERS.map((c) => renderBannerCard(c, c.roleLabel)).join("")}
      </div>
    ` : "";

    const prefsHtml = visiblePrefs.map((p) => `
      ${renderSectionHeader(p.prefecture)}
      <div style="display:grid;grid-template-columns:repeat(2, minmax(0, 1fr));gap:10px;">
        ${p.girls.map((g) => renderBannerCard(g, g.municipality)).join("")}
      </div>
    `).join("");

    root.innerHTML = `
      ${toggleBtnHtml}
      <div style="margin-top:14px;text-align:left;">
        <div style="margin-bottom:10px;">
          <div style="position:relative;">
            <select data-pref-filter-select="1" aria-label="地域別にご縁ガールを探す"
              style="width:100%;appearance:none;-webkit-appearance:none;background:#ffffff;border:1.5px solid #cbd5e1;border-radius:10px;padding:12px 38px 12px 14px;font-size:14px;font-weight:800;color:#3b4b75;box-shadow:0 2px 6px rgba(15,23,42,0.05);cursor:pointer;">
              ${FILTER_OPTIONS.map((opt) => `<option value="${esc(opt.id)}" ${opt.id === activeFilter ? "selected" : ""}>${esc(opt.label)}</option>`).join("")}
            </select>
            <span style="position:absolute;right:14px;top:50%;transform:translateY(-50%);pointer-events:none;color:#64748b;font-size:12px;">▼</span>
          </div>
          <p style="margin:8px 2px 0;font-size:11.5px;color:#64748b;">
            気になるご縁ガールをタップすると、プロフィール・店舗キャラクター・グッズの詳細が表示されます。
          </p>
        </div>
        ${specialHtml}
        ${prefsHtml}
      </div>
    `;

    const toggleBtn = root.querySelector("[data-pref-toggle='1']");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        isListOpen = false;
        render();
      });
    }

    const sel = root.querySelector("[data-pref-filter-select='1']");
    if (sel) {
      sel.addEventListener("change", () => {
        activeFilter = sel.value || "all";
        render();
      });
    }

    root.querySelectorAll("[data-open-girl]").forEach((btn) => {
      btn.addEventListener("click", () => {
        detailCharId = btn.getAttribute("data-open-girl") || "";
        renderDetailModal();
      });
    });
  }

  function render() {
    const roots = [
      document.getElementById("member-prefecture-girls-root"),
      document.getElementById("adv-prefecture-girls-root"),
    ].filter(Boolean);
    for (const r of roots) renderInto(r);
    if (detailCharId) renderDetailModal();
  }

  window.renderGoenPrefectureGirls = render;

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
