
function munEscapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[&<>'"]/g, function(tag) {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' };
    return map[tag] || tag;
  });
}

/**
 * ご縁ガール 運営コンソール：自治体キャラクター台帳 ＆ 店舗衣装制作 統合管理マネージャー
 * (admin/js/municipality_character_manager.js)
 * 
 * 【要件】
 * 県をクリックで、市町村がでてきて、市町村をクリックすると、登録されてる企業・店舗がでてくる。
 * 3段階ドリルダウンUI（全国47都道府県 ＞ 市区町村自治体・公式キャラ ＞ 登録企業・店舗＆衣装制作）。
 */

const MUNICIPALITY_STORAGE_KEY = "goen_girl_municipalities_master_v1";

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
    stores: [
      {
        storeId: "C001",
        storeName: "那須高原 森のベーカリー＆カフェ（サンプル提携店）",
        industry: "カフェ・ベーカリー",
        costumeTitle: "焼きたてベーカリー・ギャルソンエプロン",
        costumeStatus: "CONFIRMED",
        costumeDesc: "麻混ナチュラルベージュブラウス、胸当て付き帆布エプロン、店名ロゴ刺繍",
        palette: ["#4a2c11", "#d4a373", "#fefae0"]
      }
    ]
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
    stores: [
      {
        storeId: "C002",
        storeName: "那須高原温泉郷 湯守りの宿（サンプル提携店）",
        industry: "ホテル・温泉旅館",
        costumeTitle: "源泉おもてなし作務衣＆サロンエプロン",
        costumeStatus: "CONFIRMED",
        costumeDesc: "藍染め調作務衣風上着、白インナー、和柄サロンエプロン、木製名札",
        palette: ["#1a365d", "#c5a059", "#ffffff"]
      }
    ]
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
    stores: [
      {
        storeId: "C003",
        storeName: "大田原名物 とうがらし本舗（サンプル提携店）",
        industry: "和食・物産・菓子",
        costumeTitle: "看板娘・現代風前掛け作務衣",
        costumeStatus: "CONFIRMED",
        costumeDesc: "藍染め上着に朱色たすき掛け、帆前掛け（店名白抜き文字）、そろばんチャーム",
        palette: ["#1d2a44", "#c0392b", "#f5f5dc"]
      }
    ]
  }
];

function getMunicipalitiesMaster() {
  try {
    const raw = localStorage.getItem(MUNICIPALITY_STORAGE_KEY);
    if (!raw) return DEFAULT_MUNICIPALITIES;
    const parsed = JSON.parse(raw);
    return (Array.isArray(parsed) && parsed.length > 0) ? parsed : DEFAULT_MUNICIPALITIES;
  } catch (_) {
    return DEFAULT_MUNICIPALITIES;
  }
}

function saveMunicipalitiesMaster(list) {
  try {
    localStorage.setItem(MUNICIPALITY_STORAGE_KEY, JSON.stringify(list));
  } catch (_) {}
}

// ドリルダウンナビゲーションステート
let munDrillPref = "栃木県"; // 初期表示を導入実績エリア「栃木県」に設定（「日本全国」をクリックで47都道府県一覧へ戻れます）
let munDrillMunId = null; // 例: "MUN_NASUSHIOBARA"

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
        👑 ${munEscapeHtml(selectedMun.region)}（${munEscapeHtml(selectedMun.characterName)}）
      </span>
      <span style="color: #8993a4;">＞</span>
      <span style="color: #00875a; font-weight: 800;">
        🏢 登録企業・店舗一覧 (${(selectedMun.stores || []).length}件)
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
          <h2 style="margin: 0; font-size: 20px; font-weight: 800; letter-spacing: -0.5px;">全国自治体・守護ガール台帳 ＆ 企業・店舗衣装制作</h2>
          <span style="background: rgba(255,255,255,0.2); border: 1px solid rgba(255,255,255,0.35); padding: 2px 10px; border-radius: 999px; font-size: 11px; font-weight: 700;">全国47都道府県対応</span>
        </div>
        <p style="margin: 8px 0 0; font-size: 13px; opacity: 0.92; line-height: 1.5;">
          <strong>【3段階階層管理】</strong> ① 都道府県を選択 ➔ ② 市区町村・公式キャラを選択 ➔ ③ 登録された企業・店舗と衣装制作を管理。<br>
          自治体ごとに「名前・顔・髪型」を完全固定し、各店舗に合わせた「衣装のみ」を制作・管理します。
        </p>
      </div>

      <div style="display: flex; gap: 10px;">
        <button class="btn btn-warning btn-sm" style="background:#ffab00; color:#172b4d; font-weight:800; border:none; padding: 10px 16px;" onclick="openNewMunicipalityModal('${munDrillPref || '栃木県'}')">
          ＋ 新規自治体・守護ガールを立ち上げる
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
          <button class="btn btn-secondary btn-sm" style="border:1px solid #0052cc; color:#0052cc; font-weight:700;" onclick="selectDrillPref('栃木県')">
            📍 導入実績エリア（栃木県）を今すぐ開く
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
                    <button onclick="selectDrillPref('${p}')" style="padding: 8px 14px; border-radius: 6px; font-size: 13px; font-weight: 700; cursor: pointer; border: 1px solid ${hasMun ? '#0052cc' : '#c1c7d0'}; background: ${hasMun ? '#f0f7ff' : '#fff'}; color: ${hasMun ? '#0052cc' : '#333'}; display: flex; align-items: center; gap: 6px; transition: all 0.2s ease;">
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
              📍 ステップ②：${munEscapeHtml(munDrillPref)} 内の「市区町村」をクリックしてください
            </h3>
            <span style="font-size: 12px; color: #5e6c84;">市町村をクリックすると、その自治体に登録されている提携企業・店舗一覧が表示されます。</span>
          </div>
          <button class="btn btn-warning btn-sm" style="background:#ffab00; color:#172b4d; font-weight:800; border:none;" onclick="openNewMunicipalityModal('${munDrillPref}')">
            ＋ ${munEscapeHtml(munDrillPref)} に新しい市区町村・キャラを追加
          </button>
        </div>

        ${prefMuns.length === 0 ? `
          <div style="text-align: center; padding: 48px 16px; background: #fafbfc; border-radius: 8px; border: 1px dashed #c1c7d0;">
            <div style="font-size: 36px; margin-bottom: 8px;">🗾</div>
            <strong style="color: #172b4d; font-size: 15px; display: block; margin-bottom: 4px;">
              ${munEscapeHtml(munDrillPref)} に登録された自治体・キャラクターはまだありません
            </strong>
            <p style="font-size: 12px; color: #5e6c84; margin-bottom: 16px;">
              初めて導入が決まった際は、「＋ 新しい市区町村・キャラを追加」からプロフィールと公式守護ガールを立ち上げてください。
            </p>
            <button class="btn btn-warning btn-sm" style="background:#ffab00; color:#172b4d; font-weight:800; border:none;" onclick="openNewMunicipalityModal('${munDrillPref}')">
              ＋ ${munEscapeHtml(munDrillPref)} の第1号キャラクターをAI生成・立ち上げる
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
                        🏢 登録店舗: ${storeCount}件 ➔
                      </span>
                    </div>
                    <strong style="font-size: 16px; color: #172b4d; display: block;">
                      ${munEscapeHtml(m.region)}
                    </strong>
                    <div style="font-size: 13px; font-weight: 800; color: #0052cc; margin-top: 2px;">
                      公式ガール: ${munEscapeHtml(m.characterName)}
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
  // ステップ③：市区町村が選択された状態（その自治体の公式設定 ＆ 登録店舗・衣装一覧）
  // ========================================================
  const mun = selectedMun;
  let html = bannerHtml + breadcrumbHtml;

  html += `
    <div style="display: flex; flex-direction: column; gap: 24px;">

      <!-- ① 自治体キャラクター公式設定カード（名前・顔・髪型同一） -->
      <div class="card" style="border: 2px solid #0052cc; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 16px rgba(0,82,204,0.08);">
        <div style="background: #f0f7ff; padding: 16px 20px; border-bottom: 1px solid #cce0ff; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
          <div style="display: flex; align-items: center; gap: 10px;">
            <span style="font-size: 22px;">👑</span>
            <div>
              <h3 style="margin: 0; font-size: 18px; font-weight: 800; color: #0747a6;">
                ${munEscapeHtml(mun.pref)} ${munEscapeHtml(mun.region)} 公式守護ガール：${munEscapeHtml(mun.characterName)}
              </h3>
              <small style="color: #42526e; font-size: 12px;">自治体ID: ${munEscapeHtml(mun.id)} ｜ キャラクターID: ${munEscapeHtml(mun.characterId)}</small>
            </div>
          </div>
          <div style="display: flex; gap: 8px; align-items: center;">
            <span style="background: #e3fcef; color: #006644; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; border: 1px solid #abf5d1;">
              🔒 名前・顔・髪型 完全同一台帳
            </span>
            <button class="btn btn-secondary btn-sm" onclick="resetDrillToPref('${mun.pref}')">
              ⬅️ ${munEscapeHtml(mun.pref)} の他市町村を選ぶ
            </button>
          </div>
        </div>

        <div style="padding: 20px; display: grid; grid-template-columns: 180px 1fr; gap: 20px; align-items: start;">
          <!-- 左：公式立ち絵プレビュー -->
          <div style="text-align: center;">
            <div style="width: 180px; height: 240px; border-radius: 8px; overflow: hidden; border: 1px solid #dfe1e6; background: #fafbfc; position: relative;">
              <img src="${mun.image}" alt="${mun.characterName}" style="width: 100%; height: 100%; object-fit: cover;">
              <div style="position: absolute; bottom: 0; left: 0; right: 0; background: rgba(7,71,166,0.9); color: #fff; font-size: 10px; padding: 4px; text-align: center; font-weight: 800;">
                名前・顔・髪型基準ビジュアル
              </div>
            </div>
            <div style="margin-top: 8px; font-size: 11px; color: #5e6c84;">
              🎙️ <strong>声優:</strong> ${munEscapeHtml(mun.cv)}
            </div>
          </div>

          <!-- 右：自治体プロフィール詳細 -->
          <div>
            <div style="background: #fff; border: 1px solid #ebecf0; border-radius: 6px; padding: 10px 14px; margin-bottom: 12px;">
              <div style="font-size: 11px; color: #0747a6; font-weight: 800;">キャッチフレーズ</div>
              <strong style="font-size: 14px; color: #172b4d;">『${munEscapeHtml(mun.profile.catchphrase)}』</strong>
            </div>

            <table style="width: 100%; font-size: 12px; border-collapse: collapse; margin-bottom: 12px;">
              <tbody>
                <tr style="border-bottom: 1px solid #ebecf0;">
                  <td style="padding: 6px 8px; font-weight: 700; color: #5e6c84; width: 120px; background: #fafbfc;">自治体の特産・名所</td>
                  <td style="padding: 6px 8px; color: #172b4d;">${munEscapeHtml(mun.profile.specialty)}</td>
                </tr>
                <tr style="border-bottom: 1px solid #ebecf0;">
                  <td style="padding: 6px 8px; font-weight: 700; color: #5e6c84; background: #fafbfc;">顔立ち（瞳・表情）</td>
                  <td style="padding: 6px 8px; color: #0052cc; font-weight: 700;">${munEscapeHtml(mun.features.face)}</td>
                </tr>
                <tr style="border-bottom: 1px solid #ebecf0;">
                  <td style="padding: 6px 8px; font-weight: 700; color: #5e6c84; background: #fafbfc;">髪型（髪色・装飾）</td>
                  <td style="padding: 6px 8px; color: #0052cc; font-weight: 700;">${munEscapeHtml(mun.features.hair)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- ② 【核心】この市区町村に登録されている企業・店舗 ＆ 衣装制作台帳 -->
      <div class="card" style="border: 2px solid #00875a; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 16px rgba(0,135,90,0.08);">
        <div class="card-header" style="background: #f0fdf4; padding: 16px 20px; border-bottom: 1px solid #bbf7d0; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
          <div>
            <h3 class="card-title" style="margin: 0; font-size: 17px; font-weight: 800; color: #166534; display: flex; align-items: center; gap: 8px;">
              <span>🏢</span> 【${munEscapeHtml(mun.region)}】登録企業・店舗 ＆ 専用衣装制作台帳
            </h3>
            <p class="card-subtitle" style="margin: 4px 0 0; font-size: 12px; color: #42526e;">
              ${munEscapeHtml(mun.characterName)}の同一の顔・髪型に着せる、各企業・店舗専用の衣装（制服・エプロン等）の登録・制作進行です。
            </p>
          </div>
          <div style="display: flex; gap: 8px;">
            <button class="btn btn-primary btn-sm" style="background:#6554c0; border:none; font-weight:800;" onclick="launchAICostumeStudioForMun('${mun.id}')">
              ✨ この店舗のAI衣装を提案する ➔
            </button>
            <button class="btn btn-secondary btn-sm" style="font-weight:700; border-color:#00875a; color:#00875a;" onclick="openAddStoreCostumeModal('${mun.id}')">
              ＋ 提携店舗・衣装を手動登録
            </button>
          </div>
        </div>

        <div class="table-responsive">
          <table class="table" style="margin: 0; font-size: 13px;">
            <thead>
              <tr style="background: #fafbfc; color: #5e6c84;">
                <th style="padding: 12px 16px;">店舗ID / 企業・店舗名</th>
                <th style="padding: 12px 16px;">業種</th>
                <th style="padding: 12px 16px;">店舗専用衣装タイトル</th>
                <th style="padding: 12px 16px;">衣装仕様・キーカラー</th>
                <th style="padding: 12px 16px;">制作ステータス</th>
                <th style="padding: 12px 16px; text-align: right;">アクション</th>
              </tr>
            </thead>
            <tbody>
              ${(mun.stores || []).length === 0 ? `
                <tr>
                  <td colspan="6" style="text-align: center; padding: 48px 16px; color: #888;">
                    <div style="font-size: 36px; margin-bottom: 8px;">🏢</div>
                    <strong>${munEscapeHtml(mun.region)} に登録された提携企業・店舗はまだありません</strong><br>
                    <span style="font-size: 12px; color: #5e6c84;">「✨ この店舗のAI衣装を提案する」または「＋ 提携店舗・衣装を手動登録」から登録してください。</span>
                  </td>
                </tr>
              ` : (mun.stores || []).map(s => renderMunStoreRow(mun, s)).join('')}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  `;

  container.innerHTML = html;
}

function renderMunStoreRow(mun, s) {
  const statusLabels = {
    PLANNING: '<span style="background:#fff0b3; color:#172b4d; padding:2px 8px; border-radius:4px; font-weight:700; font-size:11px;">提案打ち合わせ中</span>',
    PROPOSING: '<span style="background:#deebff; color:#0747a6; padding:2px 8px; border-radius:4px; font-weight:700; font-size:11px;">デザイン確定</span>',
    ORDERED: '<span style="background:#eae6ff; color:#403294; padding:2px 8px; border-radius:4px; font-weight:700; font-size:11px;">イラスト発注中</span>',
    CONFIRMED: '<span style="background:#e3fcef; color:#006644; padding:2px 8px; border-radius:4px; font-weight:700; font-size:11px;">納品・パネル稼働中</span>'
  };

  return `
    <tr style="border-bottom: 1px solid #ebecf0;">
      <td style="padding: 14px 16px;">
        <strong style="color: #172b4d; font-size: 14px; display: block;">${munEscapeHtml(s.storeName)}</strong>
        <small style="color: #6b778c;">ID: ${munEscapeHtml(s.storeId || '-')}</small>
      </td>
      <td style="padding: 14px 16px;">
        <span style="background: #f4f5f7; padding: 2px 8px; border-radius: 4px; font-size: 12px; color: #42526e;">
          ${munEscapeHtml(s.industry || '一般')}
        </span>
      </td>
      <td style="padding: 14px 16px;">
        <strong style="color: #0052cc; font-size: 13px;">${munEscapeHtml(s.costumeTitle)}</strong>
        <small style="display: block; color: #5e6c84; font-size: 11px;">キャラ: ${munEscapeHtml(mun.characterName)}（名前・顔・髪型同一）</small>
      </td>
      <td style="padding: 14px 16px;">
        <div style="font-size: 12px; color: #344563; margin-bottom: 4px;">${munEscapeHtml(s.costumeDesc || '-')}</div>
        <div style="display: flex; gap: 4px;">
          ${(s.palette || []).map(c => `
            <span style="display: inline-block; width: 14px; height: 14px; border-radius: 50%; background: ${c}; border: 1px solid rgba(0,0,0,0.15);" title="${c}"></span>
          `).join('')}
        </div>
      </td>
      <td style="padding: 14px 16px;">
        ${statusLabels[s.costumeStatus] || statusLabels.CONFIRMED}
      </td>
      <td style="padding: 14px 16px; text-align: right;">
        <button class="btn btn-sm" style="background:#0052cc; color:#fff; border:none; padding:4px 8px; border-radius:4px; font-size:11px; cursor:pointer;" onclick="launchAICostumeStudioForMun('${mun.id}')">
          👗 衣装提案
        </button>
        <button class="btn btn-sm" style="background:transparent; border:none; color:#de350b; font-size:16px; cursor:pointer;" onclick="deleteStoreCostume('${mun.id}', '${s.storeId}')" title="削除">
          🗑️
        </button>
      </td>
    </tr>
  `;
}

// ドリルダウンナビゲーション操作関数群
function selectDrillPref(pref) {
  munDrillPref = pref;
  munDrillMunId = null;
  renderMunicipalityCharactersTab();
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
 * 新規自治体・守護ガール立ち上げモーダル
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
            🗾 新規自治体・公式守護ガール立ち上げ（AIプロフィール生成）
          </h2>
          <button class="modal-close" style="color: #fff;" onclick="closeNewMunicipalityModal()">&times;</button>
        </div>
        <form id="form-new-municipality" onsubmit="submitNewMunicipality(event)">
          <div class="modal-body" style="padding: 20px;">
            <div style="background: #f0f7ff; border: 1px solid #cce0ff; border-radius: 8px; padding: 12px 16px; margin-bottom: 16px; font-size: 12px; color: #0747a6; line-height: 1.5;">
              💡 <strong>自治体と特徴を入力すると、AIがプロフィール・名前・顔・髪型を瞬時に自動生成します。</strong><br>
              ここで決定した【名前・顔・髪型】が、その自治体の公式守護ガールとして完全固定されます。
            </div>

            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px;">
              <div>
                <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">都道府県 <span style="color:red;">*</span></label>
                <input type="text" id="new-mun-pref" placeholder="例: 栃木県、福島県、静岡県" required style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">
              </div>
              <div>
                <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">市区町村名 <span style="color:red;">*</span></label>
                <input type="text" id="new-mun-region" placeholder="例: 日光市、宇都宮市、白河市" required style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">
              </div>
            </div>

            <div style="margin-bottom: 14px;">
              <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">自治体の特徴・特産品・観光資源 <span style="color:red;">*</span></label>
              <textarea id="new-mun-specialty" placeholder="例: 世界遺産の日光東照宮、中禅寺湖、華厳の滝、日光湯波、天然氷、修験道" required rows="2" style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;"></textarea>
            </div>

            <!-- AI自動生成ボタン -->
            <button type="button" class="btn btn-secondary" style="width: 100%; padding: 10px; font-weight: 800; background: #6554c0; color: #fff; border: none; margin-bottom: 18px; border-radius: 6px;" onclick="generateMunProfileByAI()">
              ✨ AIでプロフィール・名前・顔・髪型を自動生成する
            </button>

            <div style="border-top: 1px solid #ebecf0; padding-top: 16px;">
              <h4 style="font-size: 14px; font-weight: 800; color: #172b4d; margin: 0 0 12px;">公式キャラクター決定項目（名前・顔・髪型）</h4>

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
                <input type="text" id="new-mun-char-catch" placeholder="例: 世界遺産の光と杉並木の息吹を届ける守護ガール" style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">
              </div>

              <div>
                <label style="font-weight: 700; font-size: 12px; display: block; margin-bottom: 4px;">性格・口調設定</label>
                <textarea id="new-mun-char-personality" rows="2" placeholder="例: 誠実で歴史に詳しい。礼儀正しく落ち着いたお姉さん。語尾: 〜です、〜にいらしてくださいね。" style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;"></textarea>
              </div>
            </div>
          </div>
          <div class="modal-footer" style="padding: 14px 20px; background: #fafbfc; border-top: 1px solid #ebecf0; display: flex; justify-content: flex-end; gap: 8px;">
            <button type="button" class="btn btn-secondary" onclick="closeNewMunicipalityModal()">キャンセル</button>
            <button type="submit" class="btn btn-primary" style="background:#0052cc; font-weight:800;">自治体・守護ガールを登録する</button>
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

/**
 * AIによる自治体プロフィール＆キャラクター設定自動生成
 */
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

/**
 * 新規自治体の保存
 */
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
    cv: "公募オーディション受付準備中",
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

  if (typeof GOEN_CHAR_IDENTITIES !== "undefined") {
    GOEN_CHAR_IDENTITIES[charId] = {
      id: charId,
      region,
      name: charName,
      nameEn: charNameEn,
      image: newMun.image,
      features: newMun.features,
      fixedPrompt: newMun.profile.fixedPrompt
    };
  }

  munDrillPref = pref;
  munDrillMunId = munId;
  closeNewMunicipalityModal();
  renderMunicipalityCharactersTab();

  alert(`新自治体「${pref} ${region}」と公式守護ガール『${charName}』を正式登録しました！\n以後はこの【名前・顔・髪型】をもとに、提携店舗ごとの衣装制作を開始できます。`);
}

/**
 * 店舗衣装の追加モーダル
 */
function openAddStoreCostumeModal(munId) {
  const muns = getMunicipalitiesMaster();
  const mun = muns.find(m => m.id === munId);
  if (!mun) return;

  const storeName = prompt(`【${mun.region}】提携企業・店舗名を入力してください:`, "那須リゾート和風処");
  if (!storeName) return;

  const costumeTitle = prompt(`【${mun.characterName}】が着装する専用衣装のタイトルを入力してください:`, "店舗オリジナルおもてなし制服");
  if (!costumeTitle) return;

  const newStore = {
    storeId: "C" + String(Date.now()).slice(-3),
    storeName,
    industry: "飲食・観光施設",
    costumeTitle,
    costumeStatus: "PROPOSING",
    costumeDesc: `${mun.characterName}の公式ビジュアル（名前・顔・髪型同一）に着せる店舗専用衣装`,
    palette: ["#0052cc", "#ffab00", "#ffffff"]
  };

  mun.stores = mun.stores || [];
  mun.stores.push(newStore);
  saveMunicipalitiesMaster(muns);
  renderMunicipalityCharactersTab();

  alert(`店舗「${storeName}」様専用衣装『${costumeTitle}』を【${mun.region}】に登録しました！`);
}

/**
 * 店舗衣装の削除
 */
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

window.renderMunicipalityCharactersTab = renderMunicipalityCharactersTab;
window.selectDrillPref = selectDrillPref;
window.selectDrillMunId = selectDrillMunId;
window.resetDrillToAll = resetDrillToAll;
window.resetDrillToPref = resetDrillToPref;
window.launchAICostumeStudioForMun = launchAICostumeStudioForMun;
window.openNewMunicipalityModal = openNewMunicipalityModal;
window.closeNewMunicipalityModal = closeNewMunicipalityModal;
window.generateMunProfileByAI = generateMunProfileByAI;
window.submitNewMunicipality = submitNewMunicipality;
window.openAddStoreCostumeModal = openAddStoreCostumeModal;
window.deleteStoreCostume = deleteStoreCostume;
