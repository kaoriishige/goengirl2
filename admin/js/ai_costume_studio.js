/**
 * ご縁ガール 運営コンソール：AI衣装デザイン提案スタジオ
 * (admin/js/ai_costume_studio.js)
 * 
 * 【キャラクター管理ルール】
 * 1. 親（基本体）＝各自治体のオリジナルキャラクター。名前・顔・髪型・プロフィールを持つ。
 * 2. 企業・店舗の特徴を入力し、親の【名前・顔・髪型】を100%継承した状態で、店舗専用衣装のみをAIがデザイン提案。
 */

// 1. 各自治体・守護ガールの固定アイデンティティ（名前・顔・髪型を完全固定）
const GOEN_CHAR_IDENTITIES = {
  CHAR_MILK: {
    id: "CHAR_MILK",
    region: "那須塩原市",
    pref: "栃木県",
    name: "狩野みるく",
    nameEn: "Milk Karino",
    image: "../assets/karino-milk.png",
    cv: "公募オーディション選定中",
    features: {
      face: "明るく天真爛漫な丸顔、透き通るような肌、輝くアクアマリンブルーの瞳、元気なスマイル",
      hair: "ミルクティーブロンドの豊かなロングヘア、ハーフアップ（大きなピンクリボンで固定）",
      height: "155cm",
      charm: "大きなピンクリボン、ハーフアップ金髪、元気な笑顔",
      personality: "好奇心旺盛で行動力抜群。美味しいものと温泉巡りが大好き。"
    },
    profile: {
      catchphrase: "生乳生産本州一！元気と湯けむりを届けるみるくちゃん",
      specialty: "生乳・ナチュラルチーズ・塩原温泉郷・板室温泉・もみじ谷大吊橋"
    },
    fixedPrompt: "masterpiece, 1girl, solo, Milk Karino, milk-tea blonde hair, voluminous half-up ponytail with large vivid pink ribbon, cheerful lively round face, sparkling aquamarine blue eyes, sunny radiant smile, identical facial features and hairstyle strictly preserved, exact same hair and face"
  },
  CHAR_TSUTSUJI: {
    id: "CHAR_TSUTSUJI",
    region: "那須町",
    pref: "栃木県",
    name: "那須乃つつじ",
    nameEn: "Tsutsuji Nasuno",
    image: "../assets/nasuno-tsutsuji.png",
    cv: "公募オーディション選定中",
    features: {
      face: "清楚で気品ある卵形の輪郭、澄んだ藤紫色の瞳、控えめで穏やかな微笑み",
      hair: "艶やかな漆黒のストレートロング、那須町の町花「ツツジ」の深紅・マゼンタの生花髪飾り",
      height: "162cm",
      charm: "ツツジの花飾り、黒髪ストレートロング、凛とした立ち居振る舞い",
      personality: "穏やかで礼儀正しく、歴史や寺社・自然の物語を大切にする大和撫子。"
    },
    profile: {
      catchphrase: "御用邸の気品と茶臼岳の恵み。静寂の美を伝える大和撫子",
      specialty: "那須温泉（鹿の湯）・茶臼岳・殺生石・那須高原野菜・つつじの花"
    },
    fixedPrompt: "masterpiece, 1girl, solo, Tsutsuji Nasuno, sleek jet-black glossy straight long hair, vibrant pink and magenta azalea flower hair ornament on right temple, serene elegant oval face, tranquil wisteria purple eyes, refined graceful gentle smile, identical facial features and hairstyle strictly preserved, exact same hair and face"
  },
  CHAR_CHIKA: {
    id: "CHAR_CHIKA",
    region: "大田原市",
    pref: "栃木県",
    name: "大俵ちか",
    nameEn: "Chika Otawara",
    image: "../assets/otawara-chika.png",
    cv: "公募オーディション選定中",
    features: {
      face: "活発で愛嬌のある表情、人懐っこい八重歯（yaeba）、情熱的な琥珀色の瞳",
      hair: "軽快なライトブラウン（栗色）のアクティブショートボブ、朱色の和風ヘアピン",
      height: "158cm",
      charm: "八重歯、朱色のヘアピン、アクティブショートボブ",
      personality: "元気いっぱいで頼れる姉御肌。お祭りと地元グルメ（特にとうがらし）が大好物。"
    },
    profile: {
      catchphrase: "那須与一の弓矢の如く！情熱と伝統を射止める元気娘",
      specialty: "大田原とうがらし・大俵引きまつり・黒羽城址公園・芭蕉の里・鮎料理"
    },
    fixedPrompt: "masterpiece, 1girl, solo, Chika Otawara, light chestnut-brown lively short bob hair, vermilion red decorative hairpin, bright energetic face with charming snaggletooth / yaeba, warm amber eyes, enthusiastic beaming expression, identical facial features and hairstyle strictly preserved, exact same hair and face"
  }
};

/**
 * 自治体台帳マスターから親（基本体）キャラクターリストを取得
 */
function getAllParentCharacters() {
  const charMap = { ...GOEN_CHAR_IDENTITIES };
  try {
    if (typeof getMunicipalitiesMaster === "function") {
      const muns = getMunicipalitiesMaster();
      muns.forEach(m => {
        if (m && m.characterId) {
          charMap[m.characterId] = {
            id: m.characterId,
            municipalityId: m.id,
            region: m.region,
            pref: m.pref,
            name: m.characterName,
            nameEn: m.characterNameEn || m.characterName,
            image: m.image || "../assets/karino-milk.png",
            cv: m.cv || "選定中",
            features: m.features || {
              face: "親キャラクターの固有顔立ち",
              hair: "親キャラクターの固有髪型",
              height: "158cm",
              charm: "笑顔"
            },
            profile: m.profile || {
              catchphrase: `${m.region}の公式守護ガール`,
              specialty: m.region
            },
            fixedPrompt: (m.profile && m.profile.fixedPrompt) || `masterpiece, 1girl, solo, ${m.characterName}, ${m.features?.hair || ''}, ${m.features?.face || ''}, identical facial features and hairstyle strictly preserved, exact same hair and face`
          };
        }
      });
    }
  } catch (_) {}
  return charMap;
}

// 2. 業種別の衣装デザイン提案生成ルール（髪型は一切変えず、衣装のみ3パターン提案）
const INDUSTRY_DESIGN_RULES = {
  hotel: {
    category: "ホテル・温泉リゾート",
    defaultColor: "#1a365d",
    colorName: "ロイヤルネイビー＆ゴールド",
    colors: ["#1a365d", "#c5a059", "#ffffff"],
    patternA: {
      title: "コンシェルジュ・ラグジュアリー制服",
      style: "フォーマル・格式と清潔感",
      tops: "上質なネイビーのテーラードジャケットにゴールドパイピングの襟元、清楚な立ち襟ブラウス",
      bottoms: "プリーツ入り膝下丈スカート（動きやすさと品格を両立）",
      acc: "胸元に金色の名札バッジ、細身のリボンタイ、ウエストマークの細ベルト",
      shoes: "光沢のあるローヒールパンプス",
      motif: "ホテルのエントランスでお客様を恭しくお出迎えするフロントスタイル"
    },
    patternB: {
      title: "源泉おもてなし作務衣＆サロンエプロン",
      style: "リゾート・温泉・親しみやすさ",
      tops: "藍染め調のモダンな作務衣風上着に白インナー、袖口を留める共布のたすき",
      bottoms: "動きやすい八分丈の作務衣パンツ、または和風ラップスカート",
      acc: "和柄サロンエプロン、木製ネームタグ、腰元に小さな巾着袋",
      shoes: "足袋ソックスに履き心地の良い和風スリッパ・草履",
      motif: "温泉リゾートの館内を案内し、お客様に寛ぎを提供するスタイル"
    },
    patternC: {
      title: "高原リゾート・モーニングドレス",
      style: "華やか・写真映え・オリジナルコラボ",
      tops: "高原の朝をイメージしたパステルブルーと生成りのベスト重ね着スタイル",
      bottoms: "ふんわり広がるAラインフレアスカート",
      acc: "店舗の特製アメニティやウェルカムドリンクのトレイを持つポーズ、特製ブローチ",
      shoes: "編み上げショートブーツ",
      motif: "朝食ビュッフェやラウンジでお客様と記念撮影が楽しめるコラボ衣装"
    }
  },
  cafe: {
    category: "カフェ・喫茶・ベーカリー",
    defaultColor: "#4a2c11",
    colorName: "カフェモカブラウン＆アイボリー",
    colors: ["#4a2c11", "#d4a373", "#fefae0"],
    patternA: {
      title: "クラシック・バリスタ制服",
      style: "本格派・こだわり・トラッド",
      tops: "深煎り珈琲色のベストに純白のオックスフォードシャツ、シックな蝶ネクタイ",
      bottoms: "センタープレス入りのスラックスまたは上品なタイトスカート",
      acc: "胸元に真鍮製ネームプレート、珈琲豆ピンバッジ",
      shoes: "ブラウンのオックスフォードシューズ",
      motif: "こだわりの自家焙煎珈琲をドリップするプロフェッショナルな佇まい"
    },
    patternB: {
      title: "焼きたてベーカリー・ギャルソンエプロン",
      style: "現場・清潔感・親しみ",
      tops: "麻混のナチュラルベージュブラウスに、胸当て付きデニム/帆布エプロン",
      bottoms: "チェック柄のキュロットスカートまたはチノパンツ",
      acc: "エプロン中央に店名ロゴの刺繍、ウエストにペン差しポケットと手ぬぐい",
      shoes: "滑り止め付きの軽量モックシューズ",
      motif: "焼きたてパンやスコーンをバスケットに載せて運ぶ元気な姿"
    },
    patternC: {
      title: "パティスリー・スイーツフルール",
      style: "甘口・写真映え・SNS特化",
      tops: "クリーム色とベリーピンクのパティシエ風ダブルボタンコックコート（七分袖）",
      bottoms: "レースのあしらわれたプリーツスカート",
      acc: "首元にふんわりスカーフ、名物スイーツ（ケーキやクロワッサン）のマスコットブローチ",
      shoes: "リボン付きローファー",
      motif: "限定スイーツとのコラボにぴったりな、SNS映え抜群のアイドルスタイル"
    }
  },
  japanese: {
    category: "和食・割烹・和菓子・蕎麦",
    defaultColor: "#1d2a44",
    colorName: "濃藍（こいあい）＆真田紐",
    colors: ["#1d2a44", "#c0392b", "#f5f5dc"],
    patternA: {
      title: "老舗料亭・格式の若女将着物",
      style: "伝統・上品・格式",
      tops: "落ち着いた藍色または桜色の小紋着物、半襟には上品な地模様",
      bottoms: "伝統的な着物仕立て、足元は白足袋",
      acc: "博多織の名古屋帯、真田紐の帯締め、木製名札",
      shoes: "畳表の高級草履",
      motif: "「いらっしゃいませ」と両手を前で揃えてお辞儀するおもてなしの姿"
    },
    patternB: {
      title: "現代風前掛け作務衣",
      style: "活気・お祭り・元気なスタッフ衣装",
      tops: "藍染め調の上着に袖まくり用のたすき掛け、白のVネックインナー",
      bottoms: "動きやすい八分丈パンツに藍色の帆前掛け（店名白抜き文字）",
      acc: "腰元にそろばんチャーム、手ぬぐい、特製木札",
      shoes: "地下足袋または歩きやすい黒スニーカー",
      motif: "出来立ての蕎麦や名物料理を元気に配膳する活気ある公式キャラクター姿"
    },
    patternC: {
      title: "銘菓コラボ・甘味処エプロン着物",
      style: "可愛らしい・和洋折衷・スイーツ",
      tops: "短め丈のモダン小紋着物に、純白のフリル付きカフェエプロンを重ね着",
      bottoms: "小豆色（あずきいろ）の袴風スカート",
      acc: "店舗自慢の銘菓（温泉まんじゅう、団子等）をデザインした帯留め",
      shoes: "編み上げブーツ（大正ロマン風）",
      motif: "和菓子と抹茶をお盆に載せた、大正ロマンを感じさせるフォトジェニックな姿"
    }
  },
  shrine: {
    category: "寺社仏閣・歴史名所",
    defaultColor: "#a31d1d",
    colorName: "朱赤＆白木・清浄",
    colors: ["#a31d1d", "#ffffff", "#d4af37"],
    patternA: {
      title: "清浄の巫女装束（正式参拝仕様）",
      style: "神聖・清廉・伝統",
      tops: "純白の白衣（びゃくえ）に朱赤の緋袴（ひばかま）",
      bottoms: "端正に折り目のついた緋袴",
      acc: "麻の注連縄ベルト、ご縁印を手に持てるポーズ、木製お札",
      shoes: "白足袋に朱色の鼻緒の草履",
      motif: "参拝客をご案内し、ご縁印を授与する厳かな巫女姿"
    },
    patternB: {
      title: "現代風・案内巡礼スタイル",
      style: "散策・ガイド・親しみ",
      tops: "白のスタンドカラーブラウスに朱色のケープ・羽織",
      bottoms: "膝下丈のプリーツ袴スカート",
      acc: "ご縁印帳バッグを斜めがけ、店舗/寺社限定のお守りチャーム",
      shoes: "歩きやすいレースアップブーツ",
      motif: "境内や名所を案内しながら楽しく散策するガイドスタイル"
    },
    patternC: {
      title: "特別開帳・雅（みやび）装束",
      style: "豪華・特別な記念・格式",
      tops: "金糸刺繍が施された千早（ちはや）を羽織った特別祭事衣装",
      bottoms: "濃紫または深緑の特別な袴",
      acc: "神楽鈴または和傘を携えるポーズ、金の帯留め",
      shoes: "格式ある蒔絵草履",
      motif: "年次祭礼や特別拝観を記念したプレミアムなコラボスタイル"
    }
  },
  general: {
    category: "一般観光・物産・サービス",
    defaultColor: "#0052cc",
    colorName: "ご縁ブルー＆フレッシュホワイト",
    colors: ["#0052cc", "#ffab00", "#ffffff"],
    patternA: {
      title: "公式ブランド・アンバサダー制服",
      style: "公式・信頼感・清潔感",
      tops: "店舗キーカラーを取り入れたスマートなブレザージャケット、クレリックシャツ",
      bottoms: "動きやすいストレートパンツまたは清楚なプリーツスカート",
      acc: "ゴールドのアライアンスピンバッジ、名札",
      shoes: "清潔感のあるローファー",
      motif: "店頭パネルとして店舗の信頼度を高める公式アンバサダースタイル"
    },
    patternB: {
      title: "ストアスタッフ・カジュアルエプロン",
      style: "店頭実務・現場・親しみ",
      tops: "ボーダーまたは無地のポロシャツに、ショート丈のワークエプロン",
      bottoms: "ストレッチチノパンツまたはデニムスカート",
      acc: "胸元にポップな店舗ロゴ缶バッジ、ポケットにペンとメモ帳",
      shoes: "カジュアルスニーカー",
      motif: "気さくに話しかけられる、アットホームな店舗スタッフスタイル"
    },
    patternC: {
      title: "地域特産コラボ・フェスティバル",
      style: "お祭り・名産品アピール・賑やか",
      tops: "店舗名・特産品ロゴを染め抜いた短め丈の法被（はっぴ）に白Tシャツ",
      bottoms: "黒のショートパンツまたは七分丈クロップドパンツ",
      acc: "手ぬぐいのたすき、特産品を抱えるポーズ、提灯チャーム",
      shoes: "スニーカーまたは雪駄",
      motif: "地域のイベントや店頭物販で圧倒的な存在感を放つ元気スタイル"
    }
  }
};

/**
 * AI衣装デザイン提案を生成するメインエンジン（名前・顔・髪型は完全固定）
 */
function generateAICostumeProposals(input) {
  const allChars = getAllParentCharacters();
  const charId = input.characterId || "CHAR_MILK";
  const char = allChars[charId] || allChars.CHAR_MILK || GOEN_CHAR_IDENTITIES.CHAR_MILK;
  
  const industryKey = input.industryKey || "hotel";
  const rules = INDUSTRY_DESIGN_RULES[industryKey] || INDUSTRY_DESIGN_RULES.general;

  const shopName = input.shopName || "提携企業・店舗";
  const customColor = input.themeColor || rules.defaultColor;
  const customItems = input.customItems || "特製商品・おもてなしアイテム";
  const shopConcept = input.shopConcept || "地域の皆様に愛される温もりのおもてなし";
  const costumeImageWish = input.costumeImageWish || "";

  // 3つの提案パターンを構築（名前・顔・髪型は同一、衣装のみ3パターン）
  const patterns = [
    {
      patternKey: "A",
      type: "【提案A】公式・王道制服スタイル",
      subtitle: "格式と信頼感・店舗の顔としてお客様を迎えるプロフェッショナル仕様",
      spec: rules.patternA,
      palette: [customColor, rules.colors[1] || "#d4af37", "#ffffff"],
      aiPrompt: `${char.fixedPrompt}, wearing ${shopName} official uniform, ${rules.patternA.tops}, ${rules.patternA.bottoms}, ${rules.patternA.acc}, ${rules.patternA.shoes}, ${costumeImageWish ? 'costume detail: ' + costumeImageWish + ', ' : ''}elegant posture, clean hotel/shop interior background, extremely detailed costume texture, 8k resolution anime art`,
      summary: `${shopName}様の公式制服として、店頭やロビーで圧倒的な清潔感と信頼感を放つスタイルです。親（基本体）『${char.name}』の公式の容姿（顔立ち・髪型【${(char.features?.hair || '').split('、')[0]}】）はそのままに、店舗専用の制服でプロフェッショナルを表現します。`
    },
    {
      patternKey: "B",
      type: "【提案B】親しみ・現場ワークスタイル",
      subtitle: "実務とおもてなし・日常の温もりと距離の近さを伝えるアクティブ仕様",
      spec: rules.patternB,
      palette: [rules.colors[1] || "#c0392b", customColor, "#f5f5dc"],
      aiPrompt: `${char.fixedPrompt}, wearing ${shopName} working apron attire, ${rules.patternB.tops}, ${rules.patternB.bottoms}, ${rules.patternB.acc}, ${rules.patternB.shoes}, ${costumeImageWish ? 'costume detail: ' + costumeImageWish + ', ' : ''}holding ${customItems}, friendly welcoming pose, warm shop ambient lighting, detailed fabric texture, masterpiece anime illustration`,
      summary: `お客様との距離をぐっと縮める、温かみあふれるワークスタイルです。親（基本体）『${char.name}』の親しみやすい容姿（顔立ち・髪型）を維持したまま、${customItems}を手にした店舗専用エプロン・作業着姿でお届けします。`
    },
    {
      patternKey: "C",
      type: "【提案C】名物コラボ・写真映えスタイル",
      subtitle: "SNS拡散・看板商品アピール・フォトジェニックな限定コラボ仕様",
      spec: rules.patternC,
      palette: [customColor, "#ff5630", "#fff0b3"],
      aiPrompt: `${char.fixedPrompt}, wearing ${shopName} special promotional collaboration dress, ${rules.patternC.tops}, ${rules.patternC.bottoms}, ${rules.patternC.acc}, ${rules.patternC.shoes}, ${costumeImageWish ? 'costume detail: ' + costumeImageWish + ', ' : ''}featuring motif of ${customItems}, cute charming photogenic pose, vibrant aesthetic, high quality key visual art`,
      summary: `${shopName}様の名物・看板商品（${customItems}）を衣装の装飾に取り入れた特別仕様です。親（基本体）『${char.name}』の公式ビジュアル（顔・髪型）はそのままに、観光客が思わずスマホカメラで撮影したくなるフォトジェニックな専用衣装です。`
    }
  ];

  return {
    generatedAt: new Date().toISOString(),
    shopName,
    character: char,
    industry: rules.category,
    shopConcept,
    costumeImageWish,
    patterns
  };
}

/**
 * 画面上のAI衣装スタジオのレンダリング
 */
function renderAICostumeStudio(containerId = "tab-ai-costume-studio") {
  const container = document.getElementById(containerId);
  if (!container) return;

  const allChars = getAllParentCharacters();
  const charKeys = Object.keys(allChars);

  container.innerHTML = `
    <!-- スタジオヘッダー -->
    <div style="background: linear-gradient(135deg, #403294, #6554c0); border-radius: 12px; padding: 22px 26px; color: #fff; margin-bottom: 24px; box-shadow: 0 4px 16px rgba(64,50,148,0.25); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px;">
      <div>
        <div style="display: flex; align-items: center; gap: 10px;">
          <span style="font-size: 26px;">👗</span>
          <h2 style="margin: 0; font-size: 20px; font-weight: 800; letter-spacing: -0.5px;">AI店舗専用衣装デザイン提案スタジオ（親・基本体 ✕ 店舗特徴）</h2>
          <span style="background: rgba(255,255,255,0.2); border: 1px solid rgba(255,255,255,0.35); padding: 2px 10px; border-radius: 999px; font-size: 11px; font-weight: 700;">名前・顔・髪型完全同一 ｜ 衣装のみ店舗専用</span>
        </div>
        <p style="margin: 8px 0 0; font-size: 13px; opacity: 0.95; line-height: 1.6;">
          <strong>【制作プロセス】① 親（基本体キャラクター）を選択 ➔ ② 企業・店舗の特徴・名物・要望を入力 ➔ ③ AIが衣装のみ3パターン提案。</strong><br>
          親キャラクターの【名前・顔・髪型・基本プロフィール】は100%厳格に固定されたまま、企業・店舗専用の衣装デザイン・プロンプトを自動生成し、台帳へ直接登録できます。
        </p>
      </div>

      <div style="display: flex; gap: 10px;">
        <button class="btn btn-secondary btn-sm" style="background:#fff; color:#403294; font-weight:800; border:none;" onclick="loadDemoCostumeInput()">
          🧪 サンプル店舗で試す
        </button>
        <button class="btn btn-warning btn-sm" style="background:#ffab00; color:#172b4d; font-weight:800; border:none;" onclick="printActiveCostumeProposal()">
          🖨️ 提案仕様書を印刷・PDF
        </button>
      </div>
    </div>

    <!-- スタジオ本体グリッド -->
    <div style="display: grid; grid-template-columns: 400px 1fr; gap: 24px; align-items: start;">
      
      <!-- 左ペイン：親（基本体）選択 ＆ 店舗特徴入力設定パネル -->
      <div class="card" style="border: 2px solid #6554c0; border-radius: 12px; padding: 20px; box-shadow: 0 4px 16px rgba(101,84,192,0.1); background: #fff;">
        <h3 style="font-size: 16px; font-weight: 800; color: #403294; margin-top: 0; margin-bottom: 16px; display: flex; align-items: center; gap: 8px; border-bottom: 2px solid #ede8fa; padding-bottom: 10px;">
          <span>⚙️</span> 親（基本体）＆ 店舗特徴入力
        </h3>

        <!-- ① 親（基本体）キャラクター選択 -->
        <div style="margin-bottom: 14px;">
          <label style="font-weight: 800; font-size: 13px; color: #172b4d; display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px;">
            <span>👑 1. 親（基本体）キャラクター <span style="color:#de350b;">*</span></span>
            <span style="font-size: 10px; background: #e3fcef; color: #006644; padding: 1px 6px; border-radius: 4px;">顔・髪型固定</span>
          </label>
          <select id="costume-char-select" style="width: 100%; padding: 8px 12px; border: 2px solid #6554c0; border-radius: 6px; font-size: 13px; font-weight: 700; background: #fafbfc;" onchange="updateStudioCharPreview(this.value)">
            ${charKeys.map(k => {
              const c = allChars[k];
              return `<option value="${c.id}">${c.pref || ''} ${c.region}: ${c.name} (${c.nameEn || ''})</option>`;
            }).join('')}
          </select>
        </div>

        <!-- 親（基本体）の固定仕様カード（顔・髪型・プロフィール完全継承） -->
        <div id="costume-char-card" style="background: linear-gradient(135deg, #f8f6fc 0%, #f0ecfa 100%); border: 1px solid #dcd2f5; border-radius: 8px; padding: 12px; margin-bottom: 18px; display: flex; gap: 12px; align-items: center;">
          <img id="studio-char-thumb" src="../assets/karino-milk.png" alt="狩野みるく" style="width: 64px; height: 80px; border-radius: 6px; object-fit: cover; border: 2px solid #6554c0; background: #fff;">
          <div style="font-size: 11.5px; color: #42526e; line-height: 1.45; flex: 1; min-width: 0;">
            <strong id="studio-char-name" style="font-size: 14px; color: #403294; display: block;">狩野みるく</strong>
            <span id="studio-char-catch" style="color: #6b778c; font-size: 10.5px; display: block; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">生乳生産本州一！元気と湯けむりを届けるみるくちゃん</span>
            <div id="studio-char-features" style="color: #172b4d; font-weight: 600; margin-top: 3px;">丸顔 / 金髪ハーフアップ / 碧眼</div>
            <span style="display: inline-block; margin-top: 4px; color: #006644; background: #e3fcef; padding: 1px 6px; border-radius: 3px; font-weight: 800; font-size: 10px;">
              🔒 名前・顔・髪型は100%固定
            </span>
          </div>
        </div>

        <div style="border-top: 1px dashed #dcdfe6; margin-bottom: 16px; padding-top: 14px;">
          <h4 style="font-size: 13.5px; font-weight: 800; color: #172b4d; margin: 0 0 12px; display: flex; align-items: center; gap: 6px;">
            <span>🏢</span> 2. 企業・店舗の特徴を入力
          </h4>

          <!-- 提携企業・店舗名 -->
          <div style="margin-bottom: 12px;">
            <label style="font-weight: 700; font-size: 12px; color: #344563; display: block; margin-bottom: 4px;">
              企業・店舗名 <span style="color:#de350b;">*</span>
            </label>
            <input type="text" id="costume-shop-name" placeholder="例: 那須ミッドシティホテル、那須クラフト珈琲" value="那須高原リゾート温泉ホテル" style="width: 100%; padding: 8px 10px; border: 1px solid #c1c7d0; border-radius: 6px; font-size: 13px; box-sizing: border-box;">
          </div>

          <!-- 業種カテゴリ -->
          <div style="margin-bottom: 12px;">
            <label style="font-weight: 700; font-size: 12px; color: #344563; display: block; margin-bottom: 4px;">
              業種カテゴリー <span style="color:#de350b;">*</span>
            </label>
            <select id="costume-industry-select" style="width: 100%; padding: 8px 10px; border: 1px solid #c1c7d0; border-radius: 6px; font-size: 13px; box-sizing: border-box;">
              <option value="hotel" selected>ホテル・旅館・温泉リゾート</option>
              <option value="cafe">カフェ・喫茶・ベーカリー</option>
              <option value="japanese">和食・割烹・和菓子・蕎麦・酒蔵</option>
              <option value="shrine">寺社仏閣・歴史名所</option>
              <option value="general">一般観光施設・物産館・特産品ショップ</option>
            </select>
          </div>

          <!-- 店舗の象徴・名物アイテム -->
          <div style="margin-bottom: 12px;">
            <label style="font-weight: 700; font-size: 12px; color: #344563; display: block; margin-bottom: 4px;">
              店舗の名物・商品・おもてなしの特徴 <span style="color:#de350b;">*</span>
            </label>
            <input type="text" id="costume-items-input" placeholder="例: 源泉掛け流し湯桶、自家焙煎珈琲、手打ち蕎麦" value="源泉掛け流しの湯桶と特製ウェルカムハーブティー" style="width: 100%; padding: 8px 10px; border: 1px solid #c1c7d0; border-radius: 6px; font-size: 13px; box-sizing: border-box;">
          </div>

          <!-- 衣装の具体的なイメージ・要望 -->
          <div style="margin-bottom: 12px;">
            <label style="font-weight: 700; font-size: 12px; color: #344563; display: block; margin-bottom: 4px;">
              希望する衣装のイメージ（制服・エプロン等）
            </label>
            <textarea id="costume-image-wish" rows="2" placeholder="例: シックな濃紺のジャケットにスカーフ、名札を着用。上品で落ち着いたおもてなし制服。" style="width: 100%; padding: 8px 10px; border: 1px solid #c1c7d0; border-radius: 6px; font-size: 12px; box-sizing: border-box;">ホテルのネイビーブレザーにゴールドの名札プレート、上品なスカーフを合わせたフロント制服</textarea>
          </div>

          <!-- 店舗キーカラー -->
          <div style="margin-bottom: 16px;">
            <label style="font-weight: 700; font-size: 12px; color: #344563; display: block; margin-bottom: 4px;">
              店舗のキーカラー / テーマ色
            </label>
            <div style="display: flex; gap: 8px; align-items: center;">
              <input type="color" id="costume-theme-color" value="#1a365d" style="width: 44px; height: 36px; border: 1px solid #c1c7d0; border-radius: 4px; padding: 2px; cursor: pointer;">
              <input type="text" id="costume-theme-color-text" value="#1a365d (ロイヤルネイビー)" style="flex: 1; padding: 7px 10px; border: 1px solid #c1c7d0; border-radius: 6px; font-size: 12px;">
            </div>
          </div>
        </div>

        <!-- 生成ボタン -->
        <button class="btn btn-primary" style="width: 100%; padding: 13px; font-size: 15px; font-weight: 800; background: linear-gradient(135deg, #403294, #6554c0); border: none; border-radius: 8px; cursor: pointer; box-shadow: 0 4px 14px rgba(64,50,148,0.35);" onclick="executeAICostumeGeneration()">
          ✨ 親の顔・髪型を固定して衣装案を生成（3案）
        </button>
      </div>

      <!-- 右ペイン：AI提案結果表示ボード -->
      <div id="costume-proposals-result-container">
        <!-- 初期表示メッセージ -->
        <div style="text-align: center; padding: 60px 20px; background: #fafbfc; border: 2px dashed #dfe1e6; border-radius: 12px;">
          <div style="font-size: 48px; margin-bottom: 12px;">👗✨</div>
          <h4 style="font-size: 18px; font-weight: 800; color: #172b4d; margin: 0 0 8px;">AI店舗専用衣装デザイン提案スタジオ</h4>
          <p style="font-size: 13px; color: #5e6c84; max-width: 520px; margin: 0 auto 20px; line-height: 1.6;">
            左側で<strong>「親（基本体）キャラクター」</strong>を選び、<strong>「企業・店舗の特徴」</strong>を入力して生成ボタンを押してください。<br>
            <strong>【親の名前・顔・髪型は100%固定】</strong>のまま、企業・店舗専用の衣装（3パターン）を自動生成します。
          </p>
          <button class="btn btn-primary btn-sm" style="background:#6554c0; border:none; font-weight:800; padding:8px 16px;" onclick="executeAICostumeGeneration()">
            今すぐ衣装デザイン提案を生成する
          </button>
        </div>
      </div>
    </div>
  `;

  // 初期プレビュー
  const defaultKey = charKeys[0] || 'CHAR_MILK';
  updateStudioCharPreview(defaultKey);
}

/**
 * キャラクター選択変更時のプレビュー更新
 */
function updateStudioCharPreview(charId) {
  const allChars = getAllParentCharacters();
  const char = allChars[charId] || allChars.CHAR_MILK || GOEN_CHAR_IDENTITIES.CHAR_MILK;
  const thumbEl = document.getElementById('studio-char-thumb');
  const nameEl = document.getElementById('studio-char-name');
  const catchEl = document.getElementById('studio-char-catch');
  const featEl = document.getElementById('studio-char-features');

  if (thumbEl) thumbEl.src = char.image;
  if (nameEl) nameEl.textContent = `${char.name}（${char.region}）`;
  if (catchEl) catchEl.textContent = char.profile?.catchphrase || `${char.region}公式守護ガール`;
  if (featEl) featEl.textContent = `${(char.features?.hair || '').split('、')[0]} / ${(char.features?.face || '').split('、')[0]}`;
}

/**
 * AI生成の実行
 */
function executeAICostumeGeneration() {
  const charId = document.getElementById('costume-char-select')?.value || 'CHAR_MILK';
  const shopName = document.getElementById('costume-shop-name')?.value.trim() || '提携企業・店舗';
  const industryKey = document.getElementById('costume-industry-select')?.value || 'hotel';
  const themeColor = document.getElementById('costume-theme-color')?.value || '#1a365d';
  const customItems = document.getElementById('costume-items-input')?.value.trim() || 'おもてなしアイテム';
  const costumeImageWish = document.getElementById('costume-image-wish')?.value.trim() || '';

  const result = generateAICostumeProposals({
    characterId: charId,
    shopName,
    industryKey,
    themeColor,
    customItems,
    costumeImageWish
  });

  renderProposalsResult(result);
}

/**
 * 提案結果カード群の描画
 */
let currentActiveCostumeResult = null;

function renderProposalsResult(result) {
  currentActiveCostumeResult = result;
  const container = document.getElementById('costume-proposals-result-container');
  if (!container) return;

  const char = result.character;

  let html = `
    <!-- 提案概要バナー -->
    <div style="background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%); border: 2px solid #86efac; border-radius: 10px; padding: 16px 20px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
      <div>
        <div style="font-size: 12px; color: #166534; font-weight: 800;">
          🎉 店舗衣装提案の自動生成完了 ｜ 提携先：<strong>${munEscapeHtml(result.shopName)}</strong> 様
        </div>
        <div style="font-size: 16px; font-weight: 800; color: #14532d; margin-top: 3px;">
          親（基本体）: 『${munEscapeHtml(char.name)}』 (${munEscapeHtml(char.region)}) ｜ 業種: ${munEscapeHtml(result.industry)}
        </div>
      </div>
      <div style="display: flex; gap: 8px;">
        <span style="background: #e3fcef; color: #006644; font-size: 11px; font-weight: 800; padding: 4px 10px; border-radius: 999px; border: 1px solid #abf5d1;">
          🔒 名前・顔・髪型 100%継承固定
        </span>
        <span style="background: #deebff; color: #0747a6; font-size: 11px; font-weight: 800; padding: 4px 10px; border-radius: 999px; border: 1px solid #b3d4ff;">
          👗 衣装のみ 3案生成
        </span>
      </div>
    </div>

    <!-- 3パターンのカードリスト -->
    <div style="display: flex; flex-direction: column; gap: 20px;">
  `;

  result.patterns.forEach((pat, idx) => {
    const isRecommended = idx === 0;
    const badgeColor = idx === 0 ? '#0052cc' : (idx === 1 ? '#00875a' : '#ff5630');

    html += `
      <div class="card" style="border: 2px solid ${isRecommended ? '#0052cc' : '#dfe1e6'}; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 14px rgba(9,30,66,0.06);">
        <!-- カードヘッダー -->
        <div style="background: ${isRecommended ? '#f0f7ff' : '#fafbfc'}; padding: 16px 20px; border-bottom: 1px solid #dfe1e6; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
          <div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="background: ${badgeColor}; color: #fff; font-size: 11px; font-weight: 800; padding: 3px 8px; border-radius: 4px;">
                ${pat.patternKey}
              </span>
              <h4 style="margin: 0; font-size: 17px; font-weight: 800; color: #172b4d;">
                ${munEscapeHtml(pat.spec.title)}
              </h4>
              ${isRecommended ? '<span style="background:#ffab00; color:#172b4d; font-size:11px; font-weight:800; padding:2px 8px; border-radius:999px;">★ おすすめ・第1候補</span>' : ''}
            </div>
            <div style="font-size: 12px; color: #5e6c84; margin-top: 4px;">
              スタイル分類: <strong>${munEscapeHtml(pat.spec.style)}</strong>
            </div>
          </div>

          <!-- カラーパレットプレビュー -->
          <div style="display: flex; align-items: center; gap: 6px; background: #fff; padding: 4px 10px; border-radius: 6px; border: 1px solid #ebecf0;">
            <span style="font-size: 11px; color: #6b778c; font-weight: 700;">配色パレット:</span>
            ${pat.palette.map(c => `
              <span style="display: inline-block; width: 18px; height: 18px; border-radius: 50%; background: ${c}; border: 1px solid rgba(0,0,0,0.15);" title="${c}"></span>
            `).join('')}
          </div>
        </div>

        <!-- カードボディ：デザイン仕様詳細 -->
        <div style="padding: 20px; display: grid; grid-template-columns: 140px 1fr; gap: 20px;">
          <!-- 左：親キャラクター連動カード -->
          <div style="text-align: center;">
            <div style="position: relative; width: 140px; height: 180px; border-radius: 8px; overflow: hidden; border: 1px solid #dfe1e6; background: #f4f5f7;">
              <img src="${char.image}" alt="${char.name}" style="width: 100%; height: 100%; object-fit: cover;">
              <div style="position: absolute; bottom: 0; left: 0; right: 0; background: rgba(23,43,77,0.85); color: #fff; font-size: 10px; padding: 4px; text-align: center; font-weight: 700;">
                衣装シミュレーション
              </div>
            </div>
            <small style="display: block; margin-top: 6px; font-size: 11px; color: #6b778c;">
              親: ${munEscapeHtml(char.name)}<br>
              <span style="color:#00875a; font-weight:800;">名前・顔・髪型同一</span>
            </small>
          </div>

          <!-- 右：部位別衣装仕様表（髪型は固定、衣装のみ） -->
          <div>
            <p style="font-size: 13px; color: #344563; line-height: 1.6; margin-top: 0; margin-bottom: 14px; background: #f9fafc; padding: 10px 14px; border-radius: 6px; border-left: 3px solid ${badgeColor};">
              ${munEscapeHtml(pat.summary)}
            </p>

            <table style="width: 100%; font-size: 12px; border-collapse: collapse; margin-bottom: 14px;">
              <tbody>
                <tr style="border-bottom: 1px solid #ebecf0;">
                  <td style="padding: 6px 8px; font-weight: 700; color: #5e6c84; width: 120px;">上着・トップス</td>
                  <td style="padding: 6px 8px; color: #172b4d;">${munEscapeHtml(pat.spec.tops)}</td>
                </tr>
                <tr style="border-bottom: 1px solid #ebecf0;">
                  <td style="padding: 6px 8px; font-weight: 700; color: #5e6c84;">ボトムス・スカート</td>
                  <td style="padding: 6px 8px; color: #172b4d;">${munEscapeHtml(pat.spec.bottoms)}</td>
                </tr>
                <tr style="border-bottom: 1px solid #ebecf0;">
                  <td style="padding: 6px 8px; font-weight: 700; color: #5e6c84;">小物・名札・エプロン</td>
                  <td style="padding: 6px 8px; color: #172b4d;">${munEscapeHtml(pat.spec.acc)}</td>
                </tr>
                <tr style="border-bottom: 1px solid #ebecf0;">
                  <td style="padding: 6px 8px; font-weight: 700; color: #5e6c84;">シューズ・履物</td>
                  <td style="padding: 6px 8px; color: #172b4d;">${munEscapeHtml(pat.spec.shoes)}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 8px; font-weight: 700; color: #5e6c84;">演出モチーフ</td>
                  <td style="padding: 6px 8px; color: #0052cc; font-weight: 600;">${munEscapeHtml(pat.spec.motif)}</td>
                </tr>
              </tbody>
            </table>

            <!-- イラストレーター向けAIプロンプトボックス -->
            <div style="background: #172b4d; color: #f4f5f7; border-radius: 6px; padding: 12px; font-family: monospace; font-size: 11px; line-height: 1.5; margin-bottom: 12px; position: relative;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; border-bottom: 1px solid #344563; padding-bottom: 4px;">
                <span style="color: #4c9aff; font-weight: 700;">🎨 イラストレーター作画指示 / AI生成プロンプト（名前・顔・髪型同一 ＋ 新衣装のみ）</span>
                <button class="btn btn-sm" style="background:#0052cc; color:#fff; font-size:10px; padding:2px 8px; border:none; border-radius:4px; cursor:pointer;" onclick="navigator.clipboard.writeText(this.dataset.prompt); alert('作画指示プロンプトをクリップボードにコピーしました！')" data-prompt="${munEscapeHtml(pat.aiPrompt)}">
                  📋 コピー
                </button>
              </div>
              <div style="word-break: break-all; opacity: 0.9;">
                ${munEscapeHtml(pat.aiPrompt)}
              </div>
            </div>

            <!-- アクションボタン群 -->
            <div style="display: flex; justify-content: flex-end; gap: 8px;">
              <button class="btn btn-secondary btn-sm" onclick="copyCostumeFullSpec(${idx})">
                📄 仕様書テキストをコピー
              </button>
              <button class="btn btn-primary btn-sm" style="background:#00875a; border-color:#00875a; font-weight:800;" onclick="confirmCostumeDecision('${munEscapeHtml(result.shopName)}', '${munEscapeHtml(pat.spec.title)}', '${char.name}', '${char.id}', '${char.municipalityId || ''}', ${idx})">
                ✅ この衣装に決定して台帳へ登録
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  });

  html += '</div>';
  container.innerHTML = html;
}

/**
 * サンプル店舗データのワンクリック投入
 */
function loadDemoCostumeInput() {
  const shopInput = document.getElementById('costume-shop-name');
  const itemsInput = document.getElementById('costume-items-input');
  const wishInput = document.getElementById('costume-image-wish');
  const indSelect = document.getElementById('costume-industry-select');
  const colorInput = document.getElementById('costume-theme-color');
  const colorText = document.getElementById('costume-theme-color-text');

  if (shopInput) shopInput.value = "那須高原 森のベーカリー＆カフェ";
  if (itemsInput) itemsInput.value = "石窯焼きクロワッサンと那須高原牛乳カフェオレ";
  if (wishInput) wishInput.value = "清潔感のあるナチュラルリネンエプロンに店名刺繍、カフェキャップ";
  if (indSelect) indSelect.value = "cafe";
  if (colorInput) colorInput.value = "#4a2c11";
  if (colorText) colorText.value = "#4a2c11 (カフェモカブラウン)";

  executeAICostumeGeneration();
}

/**
 * 提案仕様書のテキストコピー
 */
function copyCostumeFullSpec(patternIndex) {
  if (!currentActiveCostumeResult) return;
  const r = currentActiveCostumeResult;
  const pat = r.patterns[patternIndex];
  if (!pat) return;

  const text = `【ご縁ガール 店舗専用衣装デザイン仕様書】
提携先: ${r.shopName}
担当キャラクター: ${r.character.name}（${r.character.region}）
※完全固定項目: 名前・顔・髪型（${r.character.features?.hair || ''}）は完全同一

■ 採用衣装デザイン案: ${pat.type} - ${pat.spec.title}
コンセプト: ${pat.spec.style}
${pat.summary}

[部位別衣装仕様]
・上着: ${pat.spec.tops}
・ボトムス: ${pat.spec.bottoms}
・小物/エプロン: ${pat.spec.acc}
・靴/履物: ${pat.spec.shoes}
・演出モチーフ: ${pat.spec.motif}
・推奨カラーパレット: ${pat.palette.join(', ')}

[イラストレーター向け作画指示プロンプト]
${pat.aiPrompt}
`;

  navigator.clipboard.writeText(text).then(() => {
    alert(`『${pat.spec.title}』の仕様書テキストをクリップボードにコピーしました！
メールやイラストレーター発注書にそのまま貼り付け可能です。`);
  });
}

/**
 * 決定して自治体の店舗衣装台帳へ自動登録・反映
 */
function confirmCostumeDecision(shopName, costumeTitle, charName, charId, munId, patternIndex) {
  if (confirm(`店舗「${shopName}」様の衣装デザインを
『${costumeTitle}』
に決定し、自治体キャラクター台帳へ登録しますか？
（名前・顔・髪型は親キャラクター「${charName}」と完全同一）`)) {
    try {
      // 1. 自治体マスターの該当自治体に店舗衣装として自動登録
      if (typeof getMunicipalitiesMaster === "function" && typeof saveMunicipalitiesMaster === "function") {
        const muns = getMunicipalitiesMaster();
        let targetMun = null;
        if (munId) {
          targetMun = muns.find(m => m.id === munId);
        }
        if (!targetMun && charId) {
          targetMun = muns.find(m => m.characterId === charId);
        }
        if (!targetMun && charName) {
          targetMun = muns.find(m => m.characterName === charName);
        }

        if (targetMun) {
          targetMun.stores = targetMun.stores || [];
          const pat = currentActiveCostumeResult?.patterns[patternIndex];
          const newStore = {
            storeId: "C" + String(Date.now()).slice(-4),
            storeName: shopName,
            industry: currentActiveCostumeResult?.industry || "提携店舗",
            panelType: "LIFE_SIZE",
            costumeTitle: costumeTitle,
            costumeDesc: pat ? pat.summary : `${charName}の顔・髪型を継承した店舗専用衣装`,
            costumeStatus: "ORDERED",
            costumeImage: targetMun.image,
            palette: pat ? pat.palette : ["#0052cc", "#00875a", "#ffffff"]
          };
          targetMun.stores.push(newStore);
          saveMunicipalitiesMaster(muns);
        }
      }

      // 2. 決定台帳への記録
      const dbKey = "goen_girl_costume_decisions";
      const existing = JSON.parse(localStorage.getItem(dbKey) || "{}");
      existing[shopName] = {
        shopName,
        character: charName,
        costumeTitle,
        decidedAt: new Date().toISOString()
      };
      localStorage.setItem(dbKey, JSON.stringify(existing));
    } catch (_) {}

    alert(`✅ 衣装デザイン『${costumeTitle}』を正式決定し、【自治体キャラクター台帳】へ自動登録しました！
（名前・顔・髪型：${charName}完全同一）`);
    
    // 自治体管理タブへ戻って登録結果を確認できるように遷移
    const munBtn = document.querySelector('.nav-item[data-tab="municipality-characters"]');
    if (munBtn) {
      munBtn.click();
    }
  }
}

/**
 * 印刷用PDF出力
 */
function printActiveCostumeProposal() {
  if (!currentActiveCostumeResult) {
    alert("まずは衣装デザイン提案を生成してください。");
    return;
  }
  window.print();
}

window.renderAICostumeStudio = renderAICostumeStudio;
window.executeAICostumeGeneration = executeAICostumeGeneration;
window.updateStudioCharPreview = updateStudioCharPreview;
window.loadDemoCostumeInput = loadDemoCostumeInput;
window.copyCostumeFullSpec = copyCostumeFullSpec;
window.confirmCostumeDecision = confirmCostumeDecision;
window.printActiveCostumeProposal = printActiveCostumeProposal;
window.generateAICostumeProposals = generateAICostumeProposals;
window.getAllParentCharacters = getAllParentCharacters;
