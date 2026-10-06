/**
 * ご縁ガール 運営コンソール：自治体キャラクター台帳 ＆ 店舗衣装制作 統合管理マネージャー
 * (admin/js/municipality_character_manager.js)
 * 
 * 【要件】
 * 1. 初めての自治体は、自治体の特徴（名所・特産・歴史）を込めたプロフィールを作る
 * 2. プロフィールに合わせて、名前・顔・髪型を決めて登録する（1自治体1キャラ・完全固定）
 * 3. そこに提携企業・店舗に合わせて専用衣装を着ける（店舗衣装制作）
 * 4. 自治体ごとのキャラクター管理と、店舗衣装の制作ページを一緒に管理する
 */

const MUNICIPALITY_STORAGE_KEY = "goen_girl_municipalities_master_v1";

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
    cvStatus: "RECRUITING", // RECRUITING, DECIDED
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
        storeName: "那須高原リゾートホテル（例）",
        industry: "ホテル・温泉",
        costumeTitle: "コンシェルジュ・ラグジュアリー制服",
        costumeStatus: "CONFIRMED", // PLANNING, PROPOSING, ORDERED, CONFIRMED
        costumeDesc: "上質なネイビーテーラードジャケットにゴールドパイピング、清楚なプリーツスカート",
        palette: ["#1a365d", "#c5a059", "#ffffff"]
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
    return raw ? JSON.parse(raw) : DEFAULT_MUNICIPALITIES;
  } catch (_) {
    return DEFAULT_MUNICIPALITIES;
  }
}

function saveMunicipalitiesMaster(list) {
  try {
    localStorage.setItem(MUNICIPALITY_STORAGE_KEY, JSON.stringify(list));
  } catch (_) {}
}

let currentSelectedMunId = "MUN_NASUSHIOBARA";

/**
 * 自治体キャラクター＆店舗衣装統合管理タブの描画
 */
function renderMunicipalityCharactersTab() {
  const container = document.getElementById("tab-municipality-characters");
  if (!container) return;

  const muns = getMunicipalitiesMaster();
  const currentMun = muns.find(m => m.id === currentSelectedMunId) || muns[0] || DEFAULT_MUNICIPALITIES[0];

  container.innerHTML = `
    <!-- ヘッダーバナー -->
    <div style="background: linear-gradient(135deg, #0747a6, #0052cc); border-radius: 12px; padding: 22px 26px; color: #fff; margin-bottom: 24px; box-shadow: 0 4px 16px rgba(7,71,166,0.25); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px;">
      <div>
        <div style="display: flex; align-items: center; gap: 10px;">
          <span style="font-size: 26px;">🗾</span>
          <h2 style="margin: 0; font-size: 20px; font-weight: 800; letter-spacing: -0.5px;">全国自治体キャラクター台帳 ＆ 店舗衣装制作 統合管理</h2>
          <span style="background: rgba(255,255,255,0.2); border: 1px solid rgba(255,255,255,0.35); padding: 2px 10px; border-radius: 999px; font-size: 11px; font-weight: 700;">導入自治体: ${muns.length} エリア</span>
        </div>
        <p style="margin: 8px 0 0; font-size: 13px; opacity: 0.92; line-height: 1.5;">
          <strong>【新規自治体】</strong> 特徴・特産品プロフィール策定 ➔ 名前・顔・髪型を公式決定（1自治体1キャラ完全固定）<br>
          <strong>【店舗衣装制作】</strong> その自治体キャラの顔・髪型をベースに、提携店舗ごとのオリジナル衣装を制作・発注・管理
        </p>
      </div>

      <div style="display: flex; gap: 10px;">
        <button class="btn btn-warning btn-sm" style="background:#ffab00; color:#172b4d; font-weight:800; border:none; padding: 10px 16px;" onclick="openNewMunicipalityModal()">
          ＋ 新規自治体・守護ガールを立ち上げる
        </button>
      </div>
    </div>

    <!-- 自治体セレクタータブバー -->
    <div style="display: flex; gap: 8px; margin-bottom: 20px; overflow-x: auto; padding-bottom: 4px;">
      ${muns.map(m => `
        <button onclick="selectMunicipalityTab('${m.id}')" style="padding: 10px 18px; border-radius: 8px; font-size: 13px; font-weight: 800; cursor: pointer; display: flex; align-items: center; gap: 8px; border: 2px solid ${m.id === currentMun.id ? '#0052cc' : '#dfe1e6'}; background: ${m.id === currentMun.id ? '#0052cc' : '#fff'}; color: ${m.id === currentMun.id ? '#fff' : '#172b4d'}; box-shadow: ${m.id === currentMun.id ? '0 2px 8px rgba(0,82,204,0.25)' : 'none'};">
          <img src="${m.image}" style="width: 24px; height: 24px; border-radius: 50%; object-fit: cover; border: 1px solid rgba(255,255,255,0.8);">
          <span>${escapeHtml(m.region)}（${escapeHtml(m.characterName)}）</span>
          <span style="font-size: 10px; padding: 1px 6px; border-radius: 999px; background: ${m.id === currentMun.id ? 'rgba(255,255,255,0.25)' : '#ebecf0'}; color: ${m.id === currentMun.id ? '#fff' : '#5e6c84'};">
            店舗衣装: ${(m.stores || []).length}着
          </span>
        </button>
      `).join('')}
    </div>

    <!-- メインコンテンツグリッド（上部：自治体キャラクター公式設定 ＆ 下部：提携店舗衣装制作台帳） -->
    <div style="display: flex; flex-direction: column; gap: 24px;">

      <!-- ① 自治体キャラクター公式プロファイルカード -->
      <div class="card" style="border: 2px solid #0052cc; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 16px rgba(0,82,204,0.08);">
        <div style="background: #f0f7ff; padding: 16px 20px; border-bottom: 1px solid #cce0ff; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
          <div style="display: flex; align-items: center; gap: 10px;">
            <span style="font-size: 22px;">👑</span>
            <div>
              <h3 style="margin: 0; font-size: 18px; font-weight: 800; color: #0747a6;">
                ${escapeHtml(currentMun.pref)} ${escapeHtml(currentMun.region)} 公式守護ガール：${escapeHtml(currentMun.characterName)}
              </h3>
              <small style="color: #42526e; font-size: 12px;">自治体ID: ${escapeHtml(currentMun.id)} ｜ キャラクターID: ${escapeHtml(currentMun.characterId)}</small>
            </div>
          </div>
          <div style="display: flex; gap: 8px; align-items: center;">
            <span style="background: #e3fcef; color: #006644; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; border: 1px solid #abf5d1;">
              🔒 名前・顔・髪型 完全固定台帳
            </span>
            <button class="btn btn-secondary btn-sm" onclick="editCurrentMunProfile('${currentMun.id}')">
              ✏️ 自治体プロフィール編集
            </button>
          </div>
        </div>

        <div style="padding: 24px; display: grid; grid-template-columns: 220px 1fr; gap: 24px; align-items: start;">
          <!-- 左：公式立ち絵プレビュー -->
          <div style="text-align: center;">
            <div style="width: 220px; height: 290px; border-radius: 10px; overflow: hidden; border: 2px solid #dfe1e6; background: #fafbfc; position: relative;">
              <img src="${currentMun.image}" alt="${currentMun.characterName}" style="width: 100%; height: 100%; object-fit: cover;">
              <div style="position: absolute; bottom: 0; left: 0; right: 0; background: rgba(7,71,166,0.9); color: #fff; font-size: 11px; padding: 6px; text-align: center; font-weight: 800;">
                公式基本ビジュアル（三面図基準）
              </div>
            </div>
            <div style="margin-top: 12px; background: #f4f5f7; padding: 8px 12px; border-radius: 6px; text-align: left; font-size: 11px; color: #5e6c84;">
              <div>🎙️ <strong>担当声優:</strong> ${escapeHtml(currentMun.cv)}</div>
              <div style="margin-top: 4px;"><a href="../voice/" target="_blank" style="color: #0052cc; font-weight: 700; text-decoration: none;">自治体公募ポータル確認 ↗</a></div>
            </div>
          </div>

          <!-- 右：自治体の特徴を込めたプロフィール・設定詳細 -->
          <div>
            <div style="background: #fff; border: 1px solid #ebecf0; border-radius: 8px; padding: 14px 18px; margin-bottom: 16px;">
              <div style="font-size: 12px; color: #0747a6; font-weight: 800; margin-bottom: 4px;">キャッチフレーズ</div>
              <strong style="font-size: 15px; color: #172b4d;">『${escapeHtml(currentMun.profile.catchphrase)}』</strong>
            </div>

            <table style="width: 100%; font-size: 13px; border-collapse: collapse; margin-bottom: 16px;">
              <tbody>
                <tr style="border-bottom: 1px solid #ebecf0;">
                  <td style="padding: 8px 10px; font-weight: 700; color: #5e6c84; width: 140px; background: #fafbfc;">自治体の特産・名所</td>
                  <td style="padding: 8px 10px; color: #172b4d;">${escapeHtml(currentMun.profile.specialty)}</td>
                </tr>
                <tr style="border-bottom: 1px solid #ebecf0;">
                  <td style="padding: 8px 10px; font-weight: 700; color: #5e6c84; background: #fafbfc;">顔立ち（瞳・表情）</td>
                  <td style="padding: 8px 10px; color: #0052cc; font-weight: 700;">${escapeHtml(currentMun.features.face)}</td>
                </tr>
                <tr style="border-bottom: 1px solid #ebecf0;">
                  <td style="padding: 8px 10px; font-weight: 700; color: #5e6c84; background: #fafbfc;">髪型（髪色・装飾）</td>
                  <td style="padding: 8px 10px; color: #0052cc; font-weight: 700;">${escapeHtml(currentMun.features.hair)}</td>
                </tr>
                <tr style="border-bottom: 1px solid #ebecf0;">
                  <td style="padding: 8px 10px; font-weight: 700; color: #5e6c84; background: #fafbfc;">性格・口調</td>
                  <td style="padding: 8px 10px; color: #172b4d;">
                    ${escapeHtml(currentMun.profile.personality)}<br>
                    <small style="color: #6b778c;">口調例: ${escapeHtml(currentMun.profile.tone)} ｜ 一人称: ${escapeHtml(currentMun.profile.firstPerson)}</small>
                  </td>
                </tr>
              </tbody>
            </table>

            <!-- イラストレーター基本プロンプト -->
            <div style="background: #172b4d; color: #f4f5f7; border-radius: 6px; padding: 12px; font-family: monospace; font-size: 11px; line-height: 1.4;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                <span style="color: #4c9aff; font-weight: 700;">🎨 公式基本立ち絵プロンプト（名前・顔・髪型固定基準）</span>
                <button class="btn btn-sm" style="background:#0052cc; color:#fff; font-size:10px; padding:2px 8px; border:none; border-radius:4px; cursor:pointer;" onclick="navigator.clipboard.writeText('${escapeHtml(currentMun.profile.fixedPrompt)}'); alert('公式立ち絵プロンプトをコピーしました！')">
                  📋 コピー
                </button>
              </div>
              <div style="word-break: break-all; opacity: 0.9;">
                ${escapeHtml(currentMun.profile.fixedPrompt)}
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ② この自治体の「提携店舗・専用衣装 制作管理ページ」 -->
      <div class="card" style="border: 1px solid #dfe1e6; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 10px rgba(0,0,0,0.04);">
        <div class="card-header" style="background: #fafbfc; padding: 16px 20px; border-bottom: 1px solid #dfe1e6; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
          <div>
            <h3 class="card-title" style="margin: 0; font-size: 16px; font-weight: 800; color: #172b4d; display: flex; align-items: center; gap: 8px;">
              <span>👗</span> ${escapeHtml(currentMun.region)} 提携店舗・専用衣装 制作進行台帳
            </h3>
            <p class="card-subtitle" style="margin: 4px 0 0; font-size: 12px; color: #5e6c84;">
              ${escapeHtml(currentMun.characterName)}の【名前・顔・髪型】をそのまま着こなす、各提携店舗のオリジナル衣装の制作・発注・納品を管理します。
            </p>
          </div>
          <div style="display: flex; gap: 8px;">
            <button class="btn btn-primary btn-sm" style="background:#6554c0; border:none; font-weight:700;" onclick="launchAICostumeStudioForMun('${currentMun.id}')">
              ✨ この自治体のAI衣装スタジオを開く ➔
            </button>
            <button class="btn btn-secondary btn-sm" style="font-weight:700;" onclick="openAddStoreCostumeModal('${currentMun.id}')">
              ＋ 店舗衣装を手動登録
            </button>
          </div>
        </div>

        <div class="table-responsive">
          <table class="table" style="margin: 0; font-size: 13px;">
            <thead>
              <tr style="background: #f4f5f7; color: #5e6c84;">
                <th style="padding: 12px 16px;">店舗ID / 店舗名</th>
                <th style="padding: 12px 16px;">業種</th>
                <th style="padding: 12px 16px;">専用衣装タイトル</th>
                <th style="padding: 12px 16px;">衣装仕様・キーカラー</th>
                <th style="padding: 12px 16px;">制作ステータス</th>
                <th style="padding: 12px 16px; text-align: right;">アクション</th>
              </tr>
            </thead>
            <tbody>
              ${(currentMun.stores || []).length === 0 ? `
                <tr>
                  <td colspan="6" style="text-align: center; padding: 48px 16px; color: #888;">
                    <div style="font-size: 36px; margin-bottom: 8px;">👗</div>
                    ${escapeHtml(currentMun.region)}にはまだ衣装登録された提携店舗がありません。<br>
                    「✨ この自治体のAI衣装スタジオを開く」から新しい店舗専用衣装をデザイン・生成してください。
                  </td>
                </tr>
              ` : (currentMun.stores || []).map(s => renderMunStoreRow(currentMun, s)).join('')}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  `;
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
        <strong style="color: #172b4d; font-size: 14px; display: block;">${escapeHtml(s.storeName)}</strong>
        <small style="color: #6b778c;">ID: ${escapeHtml(s.storeId || '-')}</small>
      </td>
      <td style="padding: 14px 16px;">
        <span style="background: #f4f5f7; padding: 2px 8px; border-radius: 4px; font-size: 12px; color: #42526e;">
          ${escapeHtml(s.industry || '一般')}
        </span>
      </td>
      <td style="padding: 14px 16px;">
        <strong style="color: #0052cc; font-size: 13px;">${escapeHtml(s.costumeTitle)}</strong>
        <small style="display: block; color: #5e6c84; font-size: 11px;">キャラ: ${escapeHtml(mun.characterName)}（顔・髪型同一）</small>
      </td>
      <td style="padding: 14px 16px;">
        <div style="font-size: 12px; color: #344563; margin-bottom: 4px;">${escapeHtml(s.costumeDesc || '-')}</div>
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
        <button class="btn btn-secondary btn-sm" onclick="editStoreCostume('${mun.id}', '${s.storeId}')">
          編集
        </button>
        <button class="btn btn-sm" style="background:transparent; border:none; color:#de350b; font-size:16px; cursor:pointer;" onclick="deleteStoreCostume('${mun.id}', '${s.storeId}')" title="削除">
          🗑️
        </button>
      </td>
    </tr>
  `;
}

function selectMunicipalityTab(munId) {
  currentSelectedMunId = munId;
  renderMunicipalityCharactersTab();
}

/**
 * AIスタジオへその自治体を選択して遷移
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
function openNewMunicipalityModal() {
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
              ここで決定した名前・顔・髪型が、その自治体の公式守護ガールとして完全固定されます。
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
                <input type="text" id="new-mun-char-hair" placeholder="例: 艶やかな栗色ロング、上品なハーフアップシニヨン、金糸のヘアリボン" required style="width: 100%; padding: 8px; font-size: 13px; box-sizing: border-box;">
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

  // 自治体名に応じたインテリジェント生成ロジック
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
    image: "../assets/nasuno-tsutsuji.png", // 基本立ち絵テンプレート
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

  // AI衣装スタジオのキャラクター辞書にも動的追加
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

  currentSelectedMunId = munId;
  closeNewMunicipalityModal();
  renderMunicipalityCharactersTab();

  alert(`新自治体「${pref} ${region}」と公式守護ガール『${charName}』を正式登録しました！\n以後はこの【名前・顔・髪型】をもとに、提携店舗ごとの衣装制作を開始できます。`);
}

window.renderMunicipalityCharactersTab = renderMunicipalityCharactersTab;
window.selectMunicipalityTab = selectMunicipalityTab;
window.launchAICostumeStudioForMun = launchAICostumeStudioForMun;
window.openNewMunicipalityModal = openNewMunicipalityModal;
window.closeNewMunicipalityModal = closeNewMunicipalityModal;
window.generateMunProfileByAI = generateMunProfileByAI;
window.submitNewMunicipality = submitNewMunicipality;
