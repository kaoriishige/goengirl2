function munEscapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[&<>'"]/g, function(tag) {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' };
    return map[tag] || tag;
  });
}

/**
 * ご縁ガール 運営コンソール：自治体キャラクター台帳 ＆ 企業・店舗衣装制作 統合管理マネージャー
 * (admin/js/municipality_character_manager.js)
 * 
 * 【キャラクター管理ルール】
 * 1. 各自治体（市区町村）に「1体のオリジナルキャラクター」（親・基本体）が存在。
 *    プロフィール（名前、顔立ち、髪型、身長、性格、特産、声優など）を持つ。
 * 2. 企業・店舗のキャラクターは、その自治体のオリジナルキャラクターと「名前・顔・髪型」が完全に同一。
 *    各企業・店舗の特色（制服・エプロン・法被・和装など）を反映した「衣装のみ」が異なる。
 */

const MUNICIPALITY_STORAGE_KEY = "goen_girl_municipalities_master_v2";

// 47都道府県の地方別定義
const JAPAN_REGIONS_MASTER = [
  { regionName: "関東", prefs: ["栃木県", "東京都", "神奈川県", "埼玉県", "千葉県", "茨城県", "群馬県"] },
  { regionName: "北海道・東北", prefs: ["北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県"] },
  { regionName: "中部", prefs: ["静岡県", "愛知県", "山梨県", "長野県", "新潟県", "富山県", "石川県", "福井県", "岐阜県"] },
  { regionName: "近畿", prefs: ["大阪府", "京都府", "兵庫県", "奈良県", "滋賀県", "三重県", "和歌山県"] },
  { regionName: "中国・四国", prefs: ["広島県", "岡山県", "山口県", "鳥取県", "島根県", "香川県", "愛媛県", "徳島県", "高知県"] },
  { regionName: "九州・沖縄", prefs: ["福岡県", "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県"] }
];

// 初期マスター（那須塩原市、那須町、大田原市）
const DEFAULT_MUNICIPALITIES = [
  {
    id: "MUN_NASUSHIOBARA",
    region: "那須塩原市",
    pref: "栃木県",
    characterId: "CHAR_MILK",
    characterName: "狩野みるく",
    characterNameEn: "Milk Karino",
    image: "../assets/karino-milk.png",
    cv: "公募オーディション審査中",
    cvStatus: "RECRUITING",
    features: {
      face: "明るく天真爛漫な丸顔、透き通るような白い肌、輝くアクアマリンブルーの大きな瞳、元気なスマイル",
      hair: "ミルクティーブロンドの豊かなロングヘア、ハーフアップ（大きなピンクリボンで固定）",
      height: "155cm",
      charm: "大きなピンクリボン、元気な笑顔、人懐っこさ"
    },
    profile: {
      catchphrase: "生乳生産本州一！元気と湯けむりを届けるみるくちゃん",
      specialty: "生乳・ナチュラルチーズ・塩原温泉郷・板室温泉・もみじ谷大吊橋",
      personality: "好奇心旺盛で行動力抜群。美味しいものと温泉巡りが大好き。人懐っこく誰とでもすぐ仲良くなれる。",
      tone: "明るく親しみやすい語尾（〜だよ！〜してみてね！）",
      firstPerson: "わたし",
      fixedPrompt: "masterpiece, 1girl, solo, Milk Karino, milk-tea blonde hair, voluminous half-up ponytail with large vivid pink ribbon, cheerful lively round face, sparkling aquamarine blue eyes, sunny radiant smile, identical facial features and hairstyle strictly preserved"
    },
    stores: []
  },
  {
    id: "MUN_NASUMACHI",
    region: "那須町",
    pref: "栃木県",
    characterId: "CHAR_TSUTSUJI",
    characterName: "那須乃つつじ",
    characterNameEn: "Tsutsuji Nasuno",
    image: "../assets/nasuno-tsutsuji.png",
    cv: "公募オーディション審査中",
    cvStatus: "RECRUITING",
    features: {
      face: "清楚で気品ある卵形の輪郭、澄んだ藤紫色の瞳、控えめで穏やかな微笑み",
      hair: "艶やかな漆黒のストレートロング、那須町の町花「ツツジ」の深紅・マゼンタの生花髪飾り",
      height: "162cm",
      charm: "ツツジの花飾り、黒髪ストレートロング、凛とした立ち居振る舞い"
    },
    profile: {
      catchphrase: "御用邸の気品と茶臼岳の恵み。静寂の美を伝える大和撫子",
      specialty: "那須温泉（鹿の湯）・茶臼岳・殺生石・那須高原野菜・つつじの花",
      personality: "穏やかで礼儀正しく、歴史や寺社・自然の物語を大切にする。少し天然でお茶目な一面も。",
      tone: "優しく柔らかな丁寧語（〜ですわ、〜にいらしてくださいね）",
      firstPerson: "わたくし",
      fixedPrompt: "masterpiece, 1girl, solo, Tsutsuji Nasuno, sleek jet-black glossy straight long hair, vibrant pink and magenta azalea flower hair ornament on right temple, serene elegant oval face, tranquil wisteria purple eyes, refined graceful gentle smile, identical facial features and hairstyle strictly preserved"
    },
    stores: []
  },
  {
    id: "MUN_OTAWARA",
    region: "大田原市",
    pref: "栃木県",
    characterId: "CHAR_CHIKA",
    characterName: "大俵ちか",
    characterNameEn: "Chika Otawara",
    image: "../assets/otawara-chika.png",
    cv: "公募オーディション審査中",
    cvStatus: "RECRUITING",
    features: {
      face: "活発で愛嬌のある表情、人懐っこい八重歯（yaeba）、情熱的な琥珀色の瞳",
      hair: "軽快なライトブラウン（栗色）のアクティブショートボブ、朱色の和風ヘアピン",
      height: "158cm",
      charm: "八重歯、朱色のヘアピン、アクティブショートボブ"
    },
    profile: {
      catchphrase: "那須与一の弓矢の如く！情熱と伝統を射止める元気娘",
      specialty: "大田原とうがらし・大俵引きまつり・黒羽城址公園・芭蕉の里・鮎料理",
      personality: "元気いっぱいで頼れる姉御肌。曲がったことが大嫌い。お祭りと辛いグルメが大好物。",
      tone: "快活でキリッとした語尾（〜でいこう！任せて！）",
      firstPerson: "あたい / わたし",
      fixedPrompt: "masterpiece, 1girl, solo, Chika Otawara, light chestnut-brown lively short bob hair, vermilion red decorative hairpin, bright energetic face with charming snaggletooth / yaeba, warm amber eyes, enthusiastic beaming expression, identical facial features and hairstyle strictly preserved"
    },
    stores: []
  }
];

function getMunicipalitiesMaster() {
  try {
    const raw = localStorage.getItem(MUNICIPALITY_STORAGE_KEY);
    let list = null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        list = parsed;
      }
    }

    if (!list) {
      list = JSON.parse(JSON.stringify(DEFAULT_MUNICIPALITIES));
    }

    // デモデータのクリーンアップ
    list.forEach(m => {
      if (m.stores && Array.isArray(m.stores)) {
        m.stores = m.stores.filter(s =>
          !s.storeName?.includes("サンプル提携店") &&
          !["C001", "C002", "C003"].includes(s.storeId)
        );
      } else {
        m.stores = [];
      }
    });

    return list;
  } catch (_) {
    return JSON.parse(JSON.stringify(DEFAULT_MUNICIPALITIES));
  }
}

function saveMunicipalitiesMaster(list) {
  try {
    localStorage.setItem(MUNICIPALITY_STORAGE_KEY, JSON.stringify(list));
  } catch (_) {}
}

// ドリルダウンナビゲーションステート
let munDrillPref = "栃木県";
let munDrillMunId = null;

/**
 * 自治体キャラクター＆店舗衣装統合管理タブの描画（3段階ドリルダウンUI）
 */
function renderMunicipalityCharactersTab() {
  const container = document.getElementById("tab-municipality-characters");
  if (!container) return;

  const muns = getMunicipalitiesMaster();

  // 都道府県ごとの登録自治体数を集計
  const prefCounts = {};
  muns.forEach(m => {
    prefCounts[m.pref] = (prefCounts[m.pref] || 0) + 1;
  });

  const selectedMun = munDrillMunId ? muns.find(m => m.id === munDrillMunId) : null;

  // パンくずリスト HTML
  let breadcrumbHtml = `
    <div style="display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; margin-bottom: 20px; padding: 12px 18px; background: #eef2f9; border-radius: 8px; flex-wrap: wrap; box-shadow: inset 0 1px 3px rgba(0,0,0,0.05);">
      <span style="cursor: pointer; color: ${!munDrillPref ? '#0052cc' : '#42526e'};" onclick="resetDrillToAll()">
        🗾 日本全国 (47都道府県)
      </span>
  `;

  if (munDrillPref) {
    breadcrumbHtml += `
      <span style="color: #8993a4;">＞</span>
      <span style="cursor: pointer; color: ${!munDrillMunId ? '#0052cc' : '#42526e'};" onclick="resetDrillToPref('${munDrillPref}')">
        📍 ${munEscapeHtml(munDrillPref)} (${prefCounts[munDrillPref] || 0}自治体)
      </span>
    `;
  }

  if (selectedMun) {
    breadcrumbHtml += `
      <span style="color: #8993a4;">＞</span>
      <span style="color: #0747a6; font-weight: 800;">
        👑 ${munEscapeHtml(selectedMun.region)}（公式オリジナル：${munEscapeHtml(selectedMun.characterName)}）
      </span>
      <span style="color: #8993a4;">＞</span>
      <span style="color: #00875a; font-weight: 800;">
        🏢 企業・店舗衣装制作 (${(selectedMun.stores || []).length}件)
      </span>
    `;
  }

  breadcrumbHtml += `</div>`;

  // ヘッダーバナー
  let bannerHtml = `
    <div style="background: linear-gradient(135deg, #0747a6, #0052cc); border-radius: 12px; padding: 22px 26px; color: #fff; margin-bottom: 20px; box-shadow: 0 4px 16px rgba(7,71,166,0.25); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px;">
      <div>
        <div style="display: flex; align-items: center; gap: 10px;">
          <span style="font-size: 26px;">🗾</span>
          <h2 style="margin: 0; font-size: 20px; font-weight: 800; letter-spacing: -0.5px;">全国自治体キャラクター台帳 ＆ 企業・店舗衣装制作</h2>
          <span style="background: rgba(255,255,255,0.2); border: 1px solid rgba(255,255,255,0.35); padding: 2px 10px; border-radius: 999px; font-size: 11px; font-weight: 700;">全国47都道府県対応</span>
        </div>
        <p style="margin: 8px 0 0; font-size: 13px; opacity: 0.95; line-height: 1.6;">
          <strong>【管理モデル】各自治体に1体のオリジナルキャラクター（名前・顔・髪型・プロフィール付）</strong>が設定されます。<br>
          提携企業・店舗のキャラクターは、<strong>オリジナルの【名前・顔・髪型】と完全に同一</strong>であり、<strong>衣装のみがその企業・店舗を反映したデザイン</strong>になります。
        </p>
      </div>

      <div style="display: flex; gap: 10px;">
        <button class="btn btn-warning btn-sm" style="background:#ffab00; color:#172b4d; font-weight:800; border:none; padding: 10px 16px;" onclick="openNewMunicipalityModal('${munDrillPref || '栃木県'}')">
          ＋ 新規自治体・オリジナルキャラを追加
        </button>
      </div>
    </div>
  `;

  // ========================================================
  // ステップ①：都道府県が未選択の場合（47都道府県を地方別に表示）
  // ========================================================
  if (!munDrillPref) {
    let html = bannerHtml + breadcrumbHtml;
    html += `
      <div class="card" style="padding: 24px; border-radius: 12px; border: 1px solid #dfe1e6; margin-bottom: 24px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; flex-wrap: wrap; gap: 10px;">
          <div>
            <h3 style="margin: 0; font-size: 17px; font-weight: 800; color: #172b4d;">
              🗾 ステップ①：確認・管理したい「都道府県」をクリックしてください
            </h3>
            <span style="font-size: 12px; color: #5e6c84;">日本全国47都道府県の中から選択してください。登録のある都道府県には自治体数バッジが表示されます。</span>
          </div>
          <button class="btn btn-secondary btn-sm" style="border:1px solid #0052cc; color:#0052cc; font-weight:700;" onclick="selectMunDrillPref('栃木県')">
            📍 導入実績エリア（栃木県）を開く
          </button>
        </div>

        <div style="display: flex; flex-direction: column; gap: 18px;">
          ${JAPAN_REGIONS_MASTER.map(reg => `
            <div style="background: #fafbfc; border: 1px solid #ebecf0; border-radius: 8px; padding: 14px 18px;">
              <strong style="font-size: 13px; color: #0747a6; display: block; margin-bottom: 10px; border-bottom: 1px solid #ebecf0; padding-bottom: 4px;">
                ${reg.regionName}
              </strong>
              <div style="display: flex; flex-wrap: wrap; gap: 8px;">
                ${reg.prefs.map(p => {
                  const cnt = prefCounts[p] || 0;
                  const hasMun = cnt > 0;
                  return `
                    <button onclick="selectMunDrillPref('${p}')" style="padding: 8px 14px; border-radius: 6px; font-size: 13px; font-weight: 700; cursor: pointer; border: 1px solid ${hasMun ? '#0052cc' : '#c1c7d0'}; background: ${hasMun ? '#f0f7ff' : '#fff'}; color: ${hasMun ? '#0052cc' : '#333'}; display: flex; align-items: center; gap: 6px; transition: all 0.2s ease;">
                      <span>${p}</span>
                      ${hasMun ? `<span style="background: #0052cc; color: #fff; font-size: 10px; padding: 1px 6px; border-radius: 999px;">${cnt} 自治体</span>` : ''}
                    </button>
                  `;
                }).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    container.innerHTML = html;
    return;
  }

  // ========================================================
  // ステップ②：市町村が未選択の場合（選んだ県内の市町村・キャラを表示）
  // ========================================================
  if (!munDrillMunId) {
    const prefMuns = muns.filter(m => m.pref === munDrillPref);

    let html = bannerHtml + breadcrumbHtml;
    html += `
      <div class="card" style="padding: 24px; border-radius: 12px; border: 1px solid #dfe1e6; margin-bottom: 24px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; flex-wrap: wrap; gap: 10px;">
          <div>
            <h3 style="margin: 0; font-size: 17px; font-weight: 800; color: #172b4d;">
              📍 ステップ②：【${munEscapeHtml(munDrillPref)}】の「市区町村」をクリックしてください
            </h3>
            <span style="font-size: 12px; color: #5e6c84;">各市区町村に1体のオリジナルキャラクターが紐づいています。クリックすると、その自治体の詳細プロフィールおよび企業・店舗衣装制作台帳が開きます。</span>
          </div>
          <button class="btn btn-warning btn-sm" style="background:#ffab00; color:#172b4d; font-weight:800; border:none;" onclick="openNewMunicipalityModal('${munDrillPref}')">
            ＋ ${munEscapeHtml(munDrillPref)} に新しい市区町村・オリジナルキャラを追加
          </button>
        </div>

        ${prefMuns.length === 0 ? `
          <div style="text-align: center; padding: 48px 16px; background: #fafbfc; border-radius: 8px; border: 1px dashed #c1c7d0;">
            <div style="font-size: 36px; margin-bottom: 8px;">🗾</div>
            <strong style="color: #172b4d; font-size: 15px; display: block; margin-bottom: 4px;">
              ${munEscapeHtml(munDrillPref)} に登録された自治体・キャラクターはまだありません
            </strong>
            <p style="font-size: 12px; color: #5e6c84; margin-bottom: 16px;">
              新規導入時は、「＋ 新しい市区町村・オリジナルキャラを追加」からプロフィールを作成してください。
            </p>
            <button class="btn btn-warning btn-sm" style="background:#ffab00; color:#172b4d; font-weight:800; border:none;" onclick="openNewMunicipalityModal('${munDrillPref}')">
              ＋ ${munEscapeHtml(munDrillPref)} の第1号キャラクターを登録
            </button>
          </div>
        ` : `
          <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px;">
            ${prefMuns.map(m => {
              const storeCount = (m.stores || []).length;
              return `
                <div class="card" onclick="selectDrillMunId('${m.id}')" style="cursor: pointer; border: 2px solid #ebecf0; border-radius: 10px; padding: 18px; transition: all 0.2s ease; background: #fff; box-shadow: 0 2px 8px rgba(0,0,0,0.04); display: flex; gap: 16px; align-items: center;" onmouseover="this.style.borderColor='#0052cc'; this.style.transform='translateY(-2px)'" onmouseout="this.style.borderColor='#ebecf0'; this.style.transform='none'">
                  <div style="width: 72px; height: 96px; border-radius: 8px; overflow: hidden; border: 1px solid #dfe1e6; flex-shrink: 0; background: #f4f5f7;">
                    <img src="${m.image}" alt="${m.characterName}" style="width: 100%; height: 100%; object-fit: cover;">
                  </div>
                  <div style="flex: 1; min-width: 0;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                      <span style="font-size: 11px; background: #deebff; color: #0747a6; font-weight: 700; padding: 2px 6px; border-radius: 4px;">
                        ${munEscapeHtml(m.pref)}
                      </span>
                      <span style="font-size: 11px; color: #00875a; font-weight: 800;">
                        🏢 店舗衣装: ${storeCount}着 ➔
                      </span>
                    </div>
                    <strong style="font-size: 16px; color: #172b4d; display: block;">
                      ${munEscapeHtml(m.region)}
                    </strong>
                    <div style="font-size: 13px; font-weight: 800; color: #0052cc; margin-top: 2px;">
                      オリジナル: ${munEscapeHtml(m.characterName)}
                    </div>
                    <small style="color: #6b778c; font-size: 11px; display: block; margin-top: 4px; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">
                      特産: ${munEscapeHtml(m.profile.specialty || '-')}
                    </small>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    `;

    container.innerHTML = html;
    return;
  }

  // ========================================================
  // ステップ③：市区町村が選択された状態
  // 1. 各自治体の1体のオリジナルキャラクター＆プロフィール（親・マスター）
  // 2. そのキャラの名前・顔・髪型を継承した「企業・店舗専用衣装」（子・バリエーション）
  // ========================================================
  const mun = selectedMun;
  let html = bannerHtml + breadcrumbHtml;

  html += `
    <div style="display: flex; flex-direction: column; gap: 24px;">

      <!-- ① 各自治体の1体のオリジナルキャラクター台帳（親・基本体） -->
      <div class="card" style="border: 2px solid #0052cc; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 16px rgba(0,82,204,0.1);">
        <div style="background: linear-gradient(135deg, #f0f7ff 0%, #e6f0fa 100%); padding: 16px 20px; border-bottom: 1px solid #cce0ff; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
          <div style="display: flex; align-items: center; gap: 10px;">
            <span style="font-size: 24px;">🏛️</span>
            <div>
              <div style="font-size: 11px; font-weight: 800; color: #0052cc; text-transform: uppercase; letter-spacing: 0.5px;">MUNICIPALITY ORIGINAL CHARACTER MASTER</div>
              <h3 style="margin: 2px 0 0; font-size: 18px; font-weight: 800; color: #0747a6;">
                【${munEscapeHtml(mun.pref)} ${munEscapeHtml(mun.region)}】オリジナルキャラクター：『${munEscapeHtml(mun.characterName)}』
              </h3>
            </div>
          </div>
          <div style="display: flex; gap: 8px; align-items: center;">
            <span style="background: #e3fcef; color: #006644; font-size: 11px; font-weight: 800; padding: 4px 10px; border-radius: 999px; border: 1px solid #abf5d1;">
              🔒 名前・顔・髪型（基本体として固定）
            </span>
            <button class="btn btn-secondary btn-sm" onclick="resetDrillToPref('${mun.pref}')">
              ⬅️ 他の市区町村へ
            </button>
          </div>
        </div>

        <div style="padding: 20px; display: grid; grid-template-columns: 200px 1fr; gap: 24px; align-items: start;">
          <!-- 左：オリジナル基本立ち絵 -->
          <div style="text-align: center;">
            <div style="width: 200px; height: 260px; border-radius: 10px; overflow: hidden; border: 2px solid #b3d4ff; background: #fafbfc; position: relative; box-shadow: 0 4px 12px rgba(0,0,0,0.06);">
              <img src="${mun.image}" alt="${mun.characterName}" style="width: 100%; height: 100%; object-fit: cover;">
              <div style="position: absolute; bottom: 0; left: 0; right: 0; background: rgba(7,71,166,0.92); color: #fff; font-size: 10.5px; padding: 5px 4px; text-align: center; font-weight: 800;">
                ★ オリジナル基本ビジュアル
              </div>
            </div>
            <div style="margin-top: 10px; font-size: 12px; color: #42526e; background: #f4f5f7; padding: 6px 10px; border-radius: 6px;">
              🎙️ <strong>CV(声優):</strong> ${munEscapeHtml(mun.cv || '審査中')}
            </div>
          </div>

          <!-- 右：オリジナル詳細プロフィール -->
          <div>
            <div style="background: #fff; border: 1px solid #cce0ff; border-radius: 8px; padding: 12px 16px; margin-bottom: 14px; border-left: 4px solid #0052cc;">
              <div style="font-size: 11px; color: #0747a6; font-weight: 800; margin-bottom: 2px;">キャッチフレーズ</div>
              <strong style="font-size: 15px; color: #172b4d;">『${munEscapeHtml(mun.profile.catchphrase)}』</strong>
            </div>

            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px;">
              <div style="background: #fafbfc; border: 1px solid #ebecf0; border-radius: 6px; padding: 10px 12px;">
                <div style="font-size: 11px; font-weight: 700; color: #5e6c84; margin-bottom: 4px;">👤 顔立ち（瞳の色・輪郭）</div>
                <div style="font-size: 12px; color: #0747a6; font-weight: 700;">${munEscapeHtml(mun.features.face)}</div>
              </div>
              <div style="background: #fafbfc; border: 1px solid #ebecf0; border-radius: 6px; padding: 10px 12px;">
                <div style="font-size: 11px; font-weight: 700; color: #5e6c84; margin-bottom: 4px;">💇 髪型（髪色・装飾）</div>
                <div style="font-size: 12px; color: #0747a6; font-weight: 700;">${munEscapeHtml(mun.features.hair)}</div>
              </div>
            </div>

            <table style="width: 100%; font-size: 12px; border-collapse: collapse; background: #fff; border: 1px solid #ebecf0; border-radius: 6px; overflow: hidden;">
              <tbody>
                <tr style="border-bottom: 1px solid #ebecf0;">
                  <td style="padding: 8px 12px; font-weight: 700; color: #5e6c84; width: 140px; background: #f8fafc;">自治体の特産・名所</td>
                  <td style="padding: 8px 12px; color: #172b4d;">${munEscapeHtml(mun.profile.specialty)}</td>
                </tr>
                <tr style="border-bottom: 1px solid #ebecf0;">
                  <td style="padding: 8px 12px; font-weight: 700; color: #5e6c84; background: #f8fafc;">性格・口調</td>
                  <td style="padding: 8px 12px; color: #172b4d;">${munEscapeHtml(mun.profile.personality)} （一人称: ${munEscapeHtml(mun.profile.firstPerson || 'わたし')}）</td>
                </tr>
                <tr>
                  <td style="padding: 8px 12px; font-weight: 700; color: #5e6c84; background: #f8fafc;">英語名 / 身長</td>
                  <td style="padding: 8px 12px; color: #172b4d;">${munEscapeHtml(mun.characterNameEn)} ｜ ${munEscapeHtml(mun.features.height || '158cm')}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- ② 企業・店舗の専用衣装制作台帳（名前・顔・髪型同一 ✕ 店舗オリジナル衣装） -->
      <div class="card" style="border: 2px solid #00875a; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 16px rgba(0,135,90,0.1);">
        <div class="card-header" style="background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%); padding: 18px 22px; border-bottom: 1px solid #bbf7d0; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
          <div>
            <div style="font-size: 11px; font-weight: 800; color: #166534; text-transform: uppercase; letter-spacing: 0.5px;">STORE COSTUME COLLABORATION DIRECTORY</div>
            <h3 class="card-title" style="margin: 2px 0 0; font-size: 18px; font-weight: 800; color: #14532d; display: flex; align-items: center; gap: 8px;">
              <span>🏢</span> 【${munEscapeHtml(mun.region)}】企業・店舗衣装制作台帳（全 ${(mun.stores || []).length} 着）
            </h3>
            <p class="card-subtitle" style="margin: 4px 0 0; font-size: 12.5px; color: #374151;">
              <strong>『${munEscapeHtml(mun.characterName)}』の名前・顔・髪型をそのまま100%継承</strong>し、提携企業・店舗の特色（制服・法被・エプロン等）に合わせた専用衣装を管理・制作します。
            </p>
          </div>
          <div style="display: flex; gap: 8px;">
            <button class="btn btn-primary btn-sm" style="background:#6554c0; border:none; font-weight:800; padding:8px 14px;" onclick="launchAICostumeStudioForMun('${mun.id}')">
              ✨ AIで衣装案を生成 ➔
            </button>
            <button class="btn btn-success btn-sm" style="font-weight:800; background:#00875a; border:none; padding:8px 14px;" onclick="openAddStoreCostumeModal('${mun.id}')">
              ＋ 新しい企業・店舗衣装を登録
            </button>
          </div>
        </div>

        <div style="padding: 20px;">
          ${(mun.stores || []).length === 0 ? `
            <div style="text-align: center; padding: 48px 16px; background: #fafbfc; border-radius: 8px; border: 1px dashed #c1c7d0;">
              <div style="font-size: 36px; margin-bottom: 8px;">👗</div>
              <strong style="color: #172b4d; font-size: 15px; display: block; margin-bottom: 4px;">
                ${munEscapeHtml(mun.region)} に登録された企業・店舗衣装はまだありません
              </strong>
              <p style="font-size: 12px; color: #5e6c84; margin-bottom: 16px;">
                提携企業・店舗が決まり次第、「＋ 新しい企業・店舗衣装を登録」からオリジナル衣装（制服等）を追加してください。
              </p>
              <button class="btn btn-success btn-sm" style="background:#00875a; color:#fff; font-weight:800; border:none; padding:8px 16px;" onclick="openAddStoreCostumeModal('${mun.id}')">
                ＋ 最初の企業・店舗衣装を登録する
              </button>
            </div>
          ` : `
            <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 18px;">
              ${(mun.stores || []).map(s => renderMunStoreCard(mun, s)).join('')}
            </div>
          `}
        </div>
      </div>

    </div>
  `;

  container.innerHTML = html;
}

/**
 * 店舗衣装カード（名前・顔・髪型同一 ✕ 店舗オリジナル衣装）の描画
 */
function renderMunStoreCard(mun, s) {
  const statusBadges = {
    PLANNING: '<span style="background:#fff0b3; color:#172b4d; padding:2px 8px; border-radius:4px; font-weight:700; font-size:11px;">📋 企画・ヒアリング中</span>',
    PROPOSING: '<span style="background:#deebff; color:#0747a6; padding:2px 8px; border-radius:4px; font-weight:700; font-size:11px;">🎨 デザイン提案中</span>',
    ORDERED: '<span style="background:#eae6ff; color:#403294; padding:2px 8px; border-radius:4px; font-weight:700; font-size:11px;">🖌️ イラスト本制作中</span>',
    CONFIRMED: '<span style="background:#e3fcef; color:#006644; padding:2px 8px; border-radius:4px; font-weight:700; font-size:11px;">✔ パネル完成・稼働中</span>'
  };

  const costumeImg = s.costumeImage || mun.image;
  const panelTypeStr = s.panelType === 'DESKTOP' ? '卓上SDパネル (11万円)' : '等身大パネル (15万円)';

  return `
    <div style="background: #fff; border: 1px solid #dfe1e6; border-radius: 10px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.04); display: flex; flex-direction: column; justify-content: space-between; transition: all 0.2s;" onmouseover="this.style.boxShadow='0 4px 16px rgba(0,0,0,0.1)';" onmouseout="this.style.boxShadow='0 2px 8px rgba(0,0,0,0.04)';">
      <div>
        <!-- カードヘッダー -->
        <div style="background: #fafbfc; border-bottom: 1px solid #ebecf0; padding: 12px 14px; display: flex; justify-content: space-between; align-items: flex-start; gap: 8px;">
          <div>
            <span style="font-size: 11px; background: #ebecf0; color: #42526e; padding: 1px 6px; border-radius: 3px; font-weight: 600;">${munEscapeHtml(s.industry || '提携店舗')}</span>
            <strong style="font-size: 15px; color: #172b4d; display: block; margin-top: 4px;">🏢 ${munEscapeHtml(s.storeName)}</strong>
          </div>
          <div>${statusBadges[s.costumeStatus] || statusBadges.CONFIRMED}</div>
        </div>

        <!-- 衣装ビジュアル ＆ 詳細 -->
        <div style="padding: 14px; display: flex; gap: 14px; align-items: center;">
          <div style="width: 75px; height: 105px; border-radius: 6px; overflow: hidden; border: 1px solid #dfe1e6; flex-shrink: 0; background: #f4f5f7; position: relative;">
            <img src="${costumeImg}" alt="${s.costumeTitle}" style="width: 100%; height: 100%; object-fit: cover;">
          </div>
          <div style="flex: 1; min-width: 0; font-size: 12px;">
            <div style="font-size: 11px; color: #0052cc; font-weight: 800; margin-bottom: 2px;">
              👑 キャラ: ${munEscapeHtml(mun.characterName)}
            </div>
            <strong style="font-size: 14px; color: #0747a6; display: block; line-height: 1.3;">
              👗 ${munEscapeHtml(s.costumeTitle)}
            </strong>
            <p style="margin: 4px 0 0; color: #5e6c84; font-size: 11.5px; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">
              ${munEscapeHtml(s.costumeDesc || '企業・店舗の特色を反映したオリジナル衣装')}
            </p>
            <div style="margin-top: 6px; font-size: 11px; color: #047857; font-weight: 700;">
              🪧 ${panelTypeStr}
            </div>
          </div>
        </div>
      </div>

      <!-- カードフッター -->
      <div style="border-top: 1px solid #f4f5f7; padding: 10px 14px; background: #fafbfc; display: flex; justify-content: space-between; align-items: center;">
        <span style="font-size: 11px; color: #6b778c;">
          ID: <code>${munEscapeHtml(s.storeId)}</code>
        </span>
        <div style="display: flex; gap: 6px;">
          <button class="btn btn-secondary btn-sm" style="font-size: 11px; padding: 3px 8px;" onclick="openAddStoreCostumeModal('${mun.id}', '${s.storeId}')">
            ✏️ 編集
          </button>
          <button class="btn btn-danger btn-sm" style="font-size: 11px; padding: 3px 8px;" onclick="deleteStoreCostume('${mun.id}', '${s.storeId}')">
            削除
          </button>
        </div>
      </div>
    </div>
  `;
}

// ドリルダウンナビゲーション操作関数群
function selectMunDrillPref(pref) {
  munDrillPref = pref;
  munDrillMunId = null;
  renderMunicipalityCharactersTab();
}
function selectDrillPref(pref) {
  return selectMunDrillPref(pref);
}

function selectDrillMunId(munId) {
  munDrillMunId = munId;
  const muns = getMunicipalitiesMaster();
  const target = muns.find(m => m.id === munId);
  if (target) munDrillPref = target.pref;
  renderMunicipalityCharactersTab();
}

function resetDrillToAll() {
  munDrillPref = null;
  munDrillMunId = null;
  renderMunicipalityCharactersTab();
}

function resetDrillToPref(pref) {
  munDrillPref = pref;
  munDrillMunId = null;
  renderMunicipalityCharactersTab();
}

/**
 * AI衣装スタジオへ自治体・キャラを選択して遷移
 */
function launchAICostumeStudioForMun(munId) {
  const muns = getMunicipalitiesMaster();
  const mun = muns.find(m => m.id === munId);
  if (!mun) return;

  const navBtn = document.querySelector('.nav-item[data-tab="ai-costume-studio"]');
  if (navBtn) navBtn.click();

  setTimeout(() => {
    const charSelect = document.getElementById("costume-char-select");
    if (charSelect && mun.characterId) {
      charSelect.value = mun.characterId;
      if (window.updateStudioCharPreview) window.updateStudioCharPreview(mun.characterId);
    }
  }, 100);
}

/**
 * 新規自治体・オリジナルキャラ立ち上げモーダル
 */
function openNewMunicipalityModal(defaultPref = "栃木県") {
  let modal = document.getElementById("modal-new-municipality");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "modal-new-municipality";
    modal.className = "modal-backdrop";
    modal.innerHTML = `
      <div class="modal-card" style="max-width: 680px; max-height: 90vh; overflow-y: auto;">
        <div class="modal-header" style="background: #0052cc; color: #fff; padding: 16px 20px;">
          <h2 class="modal-title" style="margin: 0; font-size: 17px; font-weight: 800; color: #fff;">
            🗾 新規自治体・オリジナルキャラクター登録（基本体マスター）
          </h2>
          <button class="modal-close" style="color: #fff;" onclick="closeNewMunicipalityModal()">&times;</button>
        </div>
        <form id="form-new-municipality" onsubmit="submitNewMunicipality(event)">
          <div class="modal-body" style="padding: 20px;">
            <div style="background: #f0f7ff; border: 1px solid #cce0ff; border-radius: 8px; padding: 12px 16px; margin-bottom: 16px; font-size: 12px; color: #0747a6; line-height: 1.5;">
              💡 <strong>各自治体に1体のオリジナルキャラクターが紐づきます。</strong><br>
              ここで決定した【名前・顔・髪型・プロフィール】が、その自治体内の提携企業・店舗の全コラボ衣装の基準（親）となります。
            </div>

            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px;">
              <div>
                <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">都道府県 <span style="color:red;">*</span></label>
                <input type="text" id="new-mun-pref" placeholder="例: 栃木県、福島県、静岡県" required style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">
              </div>
              <div>
                <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">市区町村名 <span style="color:red;">*</span></label>
                <input type="text" id="new-mun-region" placeholder="例: 日光市、宇都宮市、熱海市" required style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">
              </div>
            </div>

            <div style="margin-bottom: 14px;">
              <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">自治体の特徴・特産品・観光資源 <span style="color:red;">*</span></label>
              <textarea id="new-mun-specialty" placeholder="例: 世界遺産の日光東照宮、中禅寺湖、華厳の滝、日光湯波、天然氷" required rows="2" style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;"></textarea>
            </div>

            <button type="button" class="btn btn-secondary" style="width: 100%; padding: 10px; font-weight: 800; background: #6554c0; color: #fff; border: none; margin-bottom: 18px; border-radius: 6px;" onclick="generateMunProfileByAI()">
              ✨ AIでプロフィール・名前・顔・髪型を自動提案する
            </button>

            <div style="border-top: 1px solid #ebecf0; padding-top: 16px;">
              <h4 style="font-size: 14px; font-weight: 800; color: #172b4d; margin: 0 0 12px;">オリジナルキャラクター基本情報</h4>

              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px;">
                <div>
                  <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">キャラクター名 <span style="color:red;">*</span></label>
                  <input type="text" id="new-mun-char-name" placeholder="例: 日光乃ひかり" required style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">
                </div>
                <div>
                  <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">英語表記</label>
                  <input type="text" id="new-mun-char-name-en" placeholder="例: Hikari Nikkono" style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">
                </div>
              </div>

              <div style="margin-bottom: 12px;">
                <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">顔立ち仕様（瞳の色・輪郭・表情） <span style="color:red;">*</span></label>
                <input type="text" id="new-mun-char-face" placeholder="例: 凛とした琥珀色の瞳、知的で優しい微笑み、引き締まった輪郭" required style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">
              </div>

              <div style="margin-bottom: 12px;">
                <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">髪型仕様（髪色・スタイル・装飾） <span style="color:red;">*</span></label>
                <input type="text" id="new-mun-char-hair" placeholder="例: 艶やかな栗色ロング、上品なハーフアップ、金糸のヘアリボン" required style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">
              </div>

              <div style="margin-bottom: 12px;">
                <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">キャッチコピー</label>
                <input type="text" id="new-mun-char-catch" placeholder="例: 世界遺産の光と自然の息吹を届ける守護ガール" style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">
              </div>

              <div>
                <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">性格・口調設定</label>
                <textarea id="new-mun-char-personality" rows="2" placeholder="例: 誠実で歴史に詳しい。礼儀正しく落ち着いたお姉さん。語尾: 〜です、〜にいらしてくださいね。" style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;"></textarea>
              </div>
            </div>
          </div>
          <div class="modal-footer" style="padding: 14px 20px; background: #fafbfc; border-top: 1px solid #ebecf0; display: flex; justify-content: flex-end; gap: 8px;">
            <button type="button" class="btn btn-secondary" onclick="closeNewMunicipalityModal()">キャンセル</button>
            <button type="submit" class="btn btn-primary" style="background:#0052cc; font-weight:800;">自治体・オリジナルキャラを登録する</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(modal);
  }
  if (defaultPref) {
    const prefInput = document.getElementById("new-mun-pref");
    if (prefInput) prefInput.value = defaultPref;
  }
  modal.style.display = "flex";
}

function closeNewMunicipalityModal() {
  const modal = document.getElementById("modal-new-municipality");
  if (modal) modal.style.display = "none";
}

function generateMunProfileByAI() {
  const pref = document.getElementById("new-mun-pref")?.value.trim() || "栃木県";
  const region = document.getElementById("new-mun-region")?.value.trim() || "日光市";
  const specialty = document.getElementById("new-mun-specialty")?.value.trim() || "歴史と自然";

  let charName = region.replace(/[市区町村郡]/g, "") + "乃" + (region.includes("日光") ? "ひかり" : "ことね");
  if (region.includes("宇都宮")) charName = "宇都宮みやび";
  if (region.includes("熱海")) charName = "熱海マリン";
  if (region.includes("白河")) charName = "白河ゆい";

  const charNameEn = "Hikari " + region.replace(/[市区町村郡]/g, "");
  const face = "澄んだ琥珀色の瞳、聡明で優しい微笑み、気品ある卵形の輪郭";
  const hair = "艶やかなダークブラウンのセミロング、上品なハーフアップ、地域特産の生花リボン飾り";
  const catchphrase = `${region}の伝統と${specialty.split('、')[0] || '美しい自然'}を全国へ！笑顔を紡ぐ守護ガール`;
  const personality = `誠実で地域の歴史や自然に詳しい。おもてなしの心にあふれ、訪れる人々を温かく歓迎する。語尾は「〜ですね、ぜひご案内させてください！」。一人称は「わたし」。`;

  document.getElementById("new-mun-char-name").value = charName;
  document.getElementById("new-mun-char-name-en").value = charNameEn;
  document.getElementById("new-mun-char-face").value = face;
  document.getElementById("new-mun-char-hair").value = hair;
  document.getElementById("new-mun-char-catch").value = catchphrase;
  document.getElementById("new-mun-char-personality").value = personality;

  alert(`AIにより「${region}」の公式守護ガール『${charName}』のプロフィール・名前・顔・髪型を自動生成しました！確認の上「登録」してください。`);
}

function submitNewMunicipality(e) {
  e.preventDefault();
  const pref = document.getElementById("new-mun-pref").value.trim();
  const region = document.getElementById("new-mun-region").value.trim();
  const specialty = document.getElementById("new-mun-specialty").value.trim();
  const charName = document.getElementById("new-mun-char-name").value.trim();
  const charNameEn = document.getElementById("new-mun-char-name-en").value.trim() || charName;
  const face = document.getElementById("new-mun-char-face").value.trim();
  const hair = document.getElementById("new-mun-char-hair").value.trim();
  const catchphrase = document.getElementById("new-mun-char-catch").value.trim();
  const personality = document.getElementById("new-mun-char-personality").value.trim();

  const munId = "MUN_" + Date.now().toString(36).toUpperCase();
  const charId = "CHAR_" + Date.now().toString(36).toUpperCase();

  const newMun = {
    id: munId,
    region,
    pref,
    characterId: charId,
    characterName: charName,
    characterNameEn: charNameEn,
    image: "../assets/nasuno-tsutsuji.png",
    cv: "公募オーディション審査中",
    cvStatus: "RECRUITING",
    features: {
      face,
      hair,
      height: "158cm",
      charm: `${charName}の瞳と笑顔`
    },
    profile: {
      catchphrase,
      specialty,
      personality,
      tone: "丁寧で温かい親しみ語尾",
      firstPerson: "わたし",
      fixedPrompt: `masterpiece, 1girl, solo, ${charName}, ${hair}, ${face}, cheerful lovely expression, identical facial features and hairstyle strictly preserved`
    },
    stores: []
  };

  const muns = getMunicipalitiesMaster();
  muns.push(newMun);
  saveMunicipalitiesMaster(muns);

  munDrillPref = pref;
  munDrillMunId = munId;
  closeNewMunicipalityModal();
  renderMunicipalityCharactersTab();

  alert(`新自治体「${pref} ${region}」と公式キャラクター『${charName}』を登録しました！
以後はこの【名前・顔・髪型】をもとに、提携企業・店舗の衣装制作を開始できます。`);
}

/**
 * 企業・店舗衣装の登録・編集モーダル（本格フォーム）
 */
function openAddStoreCostumeModal(munId, editStoreId = null) {
  const muns = getMunicipalitiesMaster();
  const mun = muns.find(m => m.id === munId);
  if (!mun) return;

  let existing = null;
  if (editStoreId) {
    existing = (mun.stores || []).find(s => s.storeId === editStoreId);
  }

  let modal = document.getElementById("modal-store-costume");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "modal-store-costume";
    modal.className = "modal-backdrop";
    document.body.appendChild(modal);
  }

  modal.innerHTML = `
    <div class="modal-card" style="max-width: 620px; max-height: 90vh; overflow-y: auto;">
      <div class="modal-header" style="background: #00875a; color: #fff; padding: 16px 20px;">
        <h2 class="modal-title" style="margin: 0; font-size: 17px; font-weight: 800; color: #fff;">
          🏢 企業・店舗専用衣装の${existing ? '編集' : '新規登録'}
        </h2>
        <button class="modal-close" style="color: #fff;" onclick="closeStoreCostumeModal()">&times;</button>
      </div>

      <form id="form-store-costume" onsubmit="submitStoreCostume(event, '${munId}', '${editStoreId || ''}')">
        <div class="modal-body" style="padding: 20px;">
          
          <!-- 継承ルールバナー -->
          <div style="background: #e3fcef; border: 1px solid #abf5d1; border-radius: 8px; padding: 12px 16px; margin-bottom: 16px; font-size: 12px; color: #006644; line-height: 1.5;">
            <strong>👑 継承キャラクター：${munEscapeHtml(mun.characterName)}（${munEscapeHtml(mun.region)}）</strong><br>
            ※名前・顔・髪型はオリジナルと完全に同一です。衣装のみがこの企業・店舗専用のものになります。
          </div>

          <div style="margin-bottom: 14px;">
            <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">提携企業・店舗名 <span style="color:red;">*</span></label>
            <input type="text" id="costume-store-name" required placeholder="例: 那須ミッドシティホテル、那須クラフト珈琲" value="${existing ? munEscapeHtml(existing.storeName) : ''}" style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px;">
            <div>
              <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">業種区分</label>
              <select id="costume-industry" style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">
                <option value="宿泊・ホテル・旅館" ${existing?.industry === '宿泊・ホテル・旅館' ? 'selected' : ''}>宿泊・ホテル・旅館</option>
                <option value="飲食店・カフェ" ${existing?.industry === '飲食店・カフェ' ? 'selected' : ''}>飲食店・カフェ</option>
                <option value="温泉・温浴施設" ${existing?.industry === '温泉・温浴施設' ? 'selected' : ''}>温泉・温浴施設</option>
                <option value="観光・レジャー施設" ${existing?.industry === '観光・レジャー施設' ? 'selected' : ''}>観光・レジャー施設</option>
                <option value="特産品・ショップ・土産" ${existing?.industry === '特産品・ショップ・土産' ? 'selected' : ''}>特産品・ショップ・土産</option>
                <option value="寺社仏閣・文化財" ${existing?.industry === '寺社仏閣・文化財' ? 'selected' : ''}>寺社仏閣・文化財</option>
                <option value="その他サービス" ${existing?.industry === 'その他サービス' ? 'selected' : ''}>その他サービス</option>
              </select>
            </div>
            <div>
              <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">等身大パネル種別</label>
              <select id="costume-panel-type" style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">
                <option value="LIFE_SIZE" ${existing?.panelType !== 'DESKTOP' ? 'selected' : ''}>等身大パネル (15万円 / 物販回収モデル)</option>
                <option value="DESKTOP" ${existing?.panelType === 'DESKTOP' ? 'selected' : ''}>卓上SDパネル (11万円)</option>
              </select>
            </div>
          </div>

          <div style="margin-bottom: 14px;">
            <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">店舗専用衣装タイトル <span style="color:red;">*</span></label>
            <input type="text" id="costume-title" required placeholder="例: ホテル公式フロント制服ver.、オリジナルエプロンver." value="${existing ? munEscapeHtml(existing.costumeTitle) : ''}" style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">
          </div>

          <div style="margin-bottom: 14px;">
            <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">衣装デザイン説明・特徴 <span style="color:red;">*</span></label>
            <textarea id="costume-desc" required rows="2" placeholder="例: ホテルのシックなネイビーブレザーに上品なスカーフ、胸元に特製名札プレートを着用したおもてなし制服。" style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">${existing ? munEscapeHtml(existing.costumeDesc) : ''}</textarea>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px;">
            <div>
              <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">制作・パネル稼働状況</label>
              <select id="costume-status" style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">
                <option value="PLANNING" ${existing?.costumeStatus === 'PLANNING' ? 'selected' : ''}>企画・ヒアリング中</option>
                <option value="PROPOSING" ${existing?.costumeStatus === 'PROPOSING' ? 'selected' : ''}>デザイン提案中</option>
                <option value="ORDERED" ${existing?.costumeStatus === 'ORDERED' ? 'selected' : ''}>イラスト本制作中</option>
                <option value="CONFIRMED" ${(!existing || existing?.costumeStatus === 'CONFIRMED') ? 'selected' : ''}>完成・パネル稼働中</option>
              </select>
            </div>
            <div>
              <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">衣装立ち絵画像 URL (任意)</label>
              <input type="text" id="costume-image-url" placeholder="未入力時はオリジナル基本画像を使用" value="${existing?.costumeImage || ''}" style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">
            </div>
          </div>

        </div>

        <div class="modal-footer" style="padding: 14px 20px; background: #fafbfc; border-top: 1px solid #ebecf0; display: flex; justify-content: flex-end; gap: 8px;">
          <button type="button" class="btn btn-secondary" onclick="closeStoreCostumeModal()">キャンセル</button>
          <button type="submit" class="btn btn-success" style="background:#00875a; font-weight:800; border:none; padding:8px 18px;">
            ${existing ? '変更を保存する' : '企業・店舗衣装を登録する'}
          </button>
        </div>
      </form>
    </div>
  `;

  modal.style.display = "flex";
}

function closeStoreCostumeModal() {
  const modal = document.getElementById("modal-store-costume");
  if (modal) modal.style.display = "none";
}

function submitStoreCostume(e, munId, editStoreId) {
  e.preventDefault();
  const muns = getMunicipalitiesMaster();
  const mun = muns.find(m => m.id === munId);
  if (!mun) return;

  const storeName = document.getElementById("costume-store-name").value.trim();
  const industry = document.getElementById("costume-industry").value;
  const panelType = document.getElementById("costume-panel-type").value;
  const costumeTitle = document.getElementById("costume-title").value.trim();
  const costumeDesc = document.getElementById("costume-desc").value.trim();
  const costumeStatus = document.getElementById("costume-status").value;
  const costumeImage = document.getElementById("costume-image-url").value.trim() || mun.image;

  mun.stores = mun.stores || [];

  if (editStoreId) {
    const store = mun.stores.find(s => s.storeId === editStoreId);
    if (store) {
      Object.assign(store, {
        storeName,
        industry,
        panelType,
        costumeTitle,
        costumeDesc,
        costumeStatus,
        costumeImage
      });
    }
  } else {
    const newStore = {
      storeId: "C" + String(Date.now()).slice(-4),
      storeName,
      industry,
      panelType,
      costumeTitle,
      costumeDesc,
      costumeStatus,
      costumeImage,
      palette: ["#0052cc", "#00875a", "#ffffff"]
    };
    mun.stores.push(newStore);
  }

  saveMunicipalitiesMaster(muns);
  closeStoreCostumeModal();
  renderMunicipalityCharactersTab();

  alert(`✅ 【${mun.region}】提携企業・店舗「${storeName}」様専用衣装『${costumeTitle}』を保存しました！
（名前・顔・髪型：${mun.characterName}と完全同一）`);
}

function deleteStoreCostume(munId, storeId) {
  if (confirm("この店舗の衣装制作データを削除しますか？")) {
    const muns = getMunicipalitiesMaster();
    const mun = muns.find(m => m.id === munId);
    if (!mun) return;

    mun.stores = (mun.stores || []).filter(s => s.storeId !== storeId);
    saveMunicipalitiesMaster(muns);
    renderMunicipalityCharactersTab();
  }
}

// グローバルエクスポート
window.renderMunicipalityCharactersTab = renderMunicipalityCharactersTab;
window.selectMunDrillPref = selectMunDrillPref;
if (!window.selectDrillPref) {
  window.selectDrillPref = selectDrillPref;
}
window.selectDrillMunId = selectDrillMunId;
window.resetDrillToAll = resetDrillToAll;
window.resetDrillToPref = resetDrillToPref;
window.launchAICostumeStudioForMun = launchAICostumeStudioForMun;
window.openNewMunicipalityModal = openNewMunicipalityModal;
window.closeNewMunicipalityModal = closeNewMunicipalityModal;
window.generateMunProfileByAI = generateMunProfileByAI;
window.submitNewMunicipality = submitNewMunicipality;
window.openAddStoreCostumeModal = openAddStoreCostumeModal;
window.closeStoreCostumeModal = closeStoreCostumeModal;
window.submitStoreCostume = submitStoreCostume;
window.deleteStoreCostume = deleteStoreCostume;
