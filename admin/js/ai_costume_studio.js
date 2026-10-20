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
      title: "館内意匠・プレミアムアンバサダードレス",
      style: "華やか・写真映え・オリジナルコラボ",
      tops: "ホテルの建築意匠やロビーカラーを取り入れた、上質素材のベスト重ね着スタイル",
      bottoms: "ふんわり広がるAラインフレアスカート",
      acc: "店舗の公式ロゴピンバッジ、ご案内用レザーバインダー、特製スカーフ",
      shoes: "編み上げショートブーツ",
      motif: "ロビーや店頭パネルでお客様と上品に記念撮影ができるプレミアムなアンバサダースタイル"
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
      acc: "胸元に真鍮製ネームプレート、店舗ロゴピンバッジ",
      shoes: "ブラウンのオックスフォードシューズ",
      motif: "落ち着いた店内で丁寧にお客様を迎えるプロフェッショナルな佇まい"
    },
    patternB: {
      title: "ワークスタッフ・ギャルソンエプロン",
      style: "現場・清潔感・親しみ",
      tops: "麻混のナチュラルベージュブラウスに、胸当て付きデニム/帆布エプロン",
      bottoms: "チェック柄のキュロットスカートまたはチノパンツ",
      acc: "エプロン中央に店名ロゴの刺繍、ウエストにペン差しポケットとご案内メモ",
      shoes: "滑り止め付きの軽量モックシューズ",
      motif: "明るい笑顔でお客様をお迎えする、清潔感あふれる店舗スタッフ姿"
    },
    patternC: {
      title: "ブランドロゴ・クラシックサロンエプロン",
      style: "洗練・写真映え・SNS特化",
      tops: "店舗ブランドカラーを取り入れたダブルボタンのスタイリッシュジャケット（七分袖）",
      bottoms: "プリーツスカートまたはスマートパンツ",
      acc: "首元にシルクスカーフ、店舗ロゴメタルチャーム",
      shoes: "リボン付きローファー",
      motif: "店舗の洗練された世界観を象徴する、写真映え抜群の公式アンバサダースタイル"
    }
  },
  japanese: {
    category: "和食・割烹・伝統料理・蕎麦",
    defaultColor: "#1d2a44",
    colorName: "濃藍（こいあい）＆真田紐",
    colors: ["#1d2a44", "#c0392b", "#f5f5dc"],
    patternA: {
      title: "老舗格式・若女将着物",
      style: "伝統・上品・格式",
      tops: "落ち着いた藍色または桜色の小紋着物、半襟には上品な地模様",
      bottoms: "伝統的な着物仕立て、足元は白足袋",
      acc: "博多織の名古屋帯、真田紐の帯締め、木製名札",
      shoes: "畳表の高級草履",
      motif: "「いらっしゃいませ」と両手を前で揃えてお辞儀するおもてなしの姿"
    },
    patternB: {
      title: "屋号暖簾・帆前掛け作務衣",
      style: "活気・職人技・元気なスタッフ衣装",
      tops: "藍染め調の上着に袖まくり用のたすき掛け、白のVネックインナー",
      bottoms: "動きやすい八分丈パンツに藍色の帆前掛け（屋号ロゴ・店名白抜き文字）",
      acc: "腰元にそろばんチャーム、手ぬぐい、特製木札",
      shoes: "地下足袋または歩きやすい黒スニーカー",
      motif: "伝統の屋号を背負い、元気に店頭でお客様を出迎える活気あるスタッフ姿"
    },
    patternC: {
      title: "歴史伝統紋様・モダン羽織スタイル",
      style: "格式・和モダン・店舗シンボル",
      tops: "店舗の暖簾意匠や伝統家紋を取り入れた短め丈の和モダン羽織に白ブラウス",
      bottoms: "小豆色（あずきいろ）の袴風プリーツスカート",
      acc: "店舗のシンボル紋様を刻印した帯留め、真鍮製キーホルダー",
      shoes: "編み上げブーツ（大正ロマン風）",
      motif: "店舗の歴史と建築美を象徴する、大正ロマンを感じさせるフォトジェニックな姿"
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
      title: "地域伝統・屋号法被スタイル",
      style: "お祭り・伝統・活気あるアンバサダー",
      tops: "店舗名・屋号ロゴマークを染め抜いた短め丈の上質法被（はっぴ）に白インナー",
      bottoms: "黒のストレートパンツまたは清楚なラップスカート",
      acc: "手ぬぐいのたすき、店舗ロゴ木札キーホルダー",
      shoes: "清潔感のあるスニーカーまたは履きやすい草履",
      motif: "地域の伝統と店舗の活気を前面に出し、店頭でお客様を元気にお迎えする公式スタイル"
    }
  }
};

/**
 * AI衣装デザイン提案を生成するメインエンジン（名前・顔・髪型は完全固定）
 */
function generateAICostumeProposals(input) {
  const allChars = getAllParentCharacters();
  let char = input.character;
  if (!char) {
    const charId = input.characterId || "CHAR_MILK";
    char = allChars[charId] || allChars.CHAR_MILK || GOEN_CHAR_IDENTITIES.CHAR_MILK;
  }
  // カスタムキャラ用 fixedPrompt の安全な補完
  if (!char.fixedPrompt) {
    const featStr = char.features?.hair || char.features?.face || "";
    char.fixedPrompt = `masterpiece, 1girl, solo, ${char.name}, ${featStr}, identical facial features and hairstyle strictly preserved, exact same hair and face`;
  }
  
  const industryKey = input.industryKey || "hotel";
  const rules = INDUSTRY_DESIGN_RULES[industryKey] || INDUSTRY_DESIGN_RULES.general;

  const shopName = input.shopName || "提携企業・店舗";
  const customColor = input.themeColor || rules.defaultColor;
  const customItems = input.customItems || "店舗ロゴ・ブランドシンボル";
  const shopConcept = input.shopConcept || "地域の皆様に愛される温もりのおもてなし";
  const costumeImageWish = input.costumeImageWish || "";

  // 3つの提案パターンを構築（名前・顔・髪型は同一、衣装のみ3パターン）
  // ★ 重要規則：メニュー改定・賞味期限による廃版を防ぐため、食べ物・飲み物は完全排除
  const patterns = [
    {
      patternKey: "A",
      type: "【提案A】公式・王道制服スタイル",
      subtitle: "実務ユニフォーム再現・店舗の顔としてお客様を迎えるプロフェッショナル仕様",
      spec: rules.patternA,
      palette: [customColor, rules.colors[1] || "#d4af37", "#ffffff"],
      aiPrompt: `${char.fixedPrompt}, wearing ${shopName} official uniform, ${rules.patternA.tops}, ${rules.patternA.bottoms}, ${rules.patternA.acc}, ${rules.patternA.shoes}, ${costumeImageWish ? 'costume detail: ' + costumeImageWish + ', ' : ''}elegant posture, clean hotel/shop interior background, extremely detailed costume texture, 8k resolution anime art, strictly no food, strictly no drinks`,
      summary: `${shopName}様の公式制服（実務ユニフォーム）として、店頭やロビーで圧倒的な清潔感と信頼感を放つスタイルです。親（基本体）『${char.name}』の公式の容姿（顔立ち・髪型【${(char.features?.hair || '').split('、')[0]}】）はそのままに、店舗専用の制服でプロフェッショナルを表現します。`
    },
    {
      patternKey: "B",
      type: "【提案B】親しみ・現場ワークスタイル",
      subtitle: "実務とおもてなし・日常の温もりと現場感を伝えるエプロン・作務衣仕様",
      spec: rules.patternB,
      palette: [rules.colors[1] || "#c0392b", customColor, "#f5f5dc"],
      aiPrompt: `${char.fixedPrompt}, wearing ${shopName} working apron attire, ${rules.patternB.tops}, ${rules.patternB.bottoms}, ${rules.patternB.acc}, ${rules.patternB.shoes}, ${costumeImageWish ? 'costume detail: ' + costumeImageWish + ', ' : ''}holding shop binder or sign, friendly welcoming pose, warm shop ambient lighting, detailed fabric texture, masterpiece anime illustration, strictly no food, strictly no drinks`,
      summary: `お客様との距離をぐっと縮める、温かみあふれるワークスタイルです。親（基本体）『${char.name}』の親しみやすい容姿（顔立ち・髪型）を維持したまま、店舗の屋号ロゴや暖簾カラーを取り入れた専用エプロン・作業着姿でお届けします。`
    },
    {
      patternKey: "C",
      type: "【提案C】伝統・格式プレミアム装束",
      subtitle: "歴史・建築意匠・ブランドシンボルを表現した特別仕様（※食べ物・飲み物は完全排除）",
      spec: rules.patternC,
      palette: [customColor, "#ff5630", "#fff0b3"],
      aiPrompt: `${char.fixedPrompt}, wearing ${shopName} special brand symbol architectural costume, ${rules.patternC.tops}, ${rules.patternC.bottoms}, ${rules.patternC.acc}, ${rules.patternC.shoes}, ${costumeImageWish ? 'costume detail: ' + costumeImageWish + ', ' : ''}featuring motif of shop emblem and architecture, dignified charming photogenic pose, vibrant aesthetic, high quality key visual art, strictly no food, strictly no drinks`,
      summary: `${shopName}様の歴史、建築の意匠、伝統的な暖簾やブランドシンボルマークを取り入れた特別装束です。メニュー改定に左右されず永年愛されるよう、食べ物・飲み物は一切用いず、気品ある店舗専用アンバサダー姿として仕立てます。`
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

        <!-- ① 親（基本体）キャラクター選択＆自由入力設定 -->
        <div style="margin-bottom: 16px;">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px;">
            <label style="font-weight: 800; font-size: 13px; color: #172b4d;">
              👑 1. 親（基本体）キャラクター <span style="color:#de350b;">*</span>
            </label>
            <div style="display: flex; gap: 4px;">
              <button type="button" class="btn btn-sm" id="btn-mode-preset" onclick="switchCharMode('preset')" style="font-size: 10.5px; padding: 2px 8px; border-radius: 4px; font-weight: 700; background: #6554c0; color: #fff; border: 1px solid #6554c0;">
                選んで設定
              </button>
              <button type="button" class="btn btn-sm" id="btn-mode-custom" onclick="switchCharMode('custom')" style="font-size: 10.5px; padding: 2px 8px; border-radius: 4px; font-weight: 700; background: #f4f5f7; color: #42526e; border: 1px solid #dfe1e6;">
                ✏️ 自由入力・画像追加
              </button>
            </div>
          </div>

          <!-- プリセット選択プルダウン -->
          <div id="costume-char-select-wrap" style="margin-bottom: 10px;">
            <select id="costume-char-select" style="width: 100%; padding: 8px 12px; border: 2px solid #6554c0; border-radius: 6px; font-size: 13px; font-weight: 700; background: #fafbfc;" onchange="handleStudioCharSelect(this.value)">
              <optgroup label="✨ 公式プリセットキャラクター">
                ${charKeys.map(k => {
                  const c = allChars[k];
                  return `<option value="${c.id}">${c.pref || ''} ${c.region}: ${c.name} (${c.nameEn || ''})</option>`;
                }).join('')}
              </optgroup>
              <option value="__CUSTOM__">✏️ 【自由入力】新規・オリジナルキャラクターを直接入力</option>
            </select>
          </div>

          <!-- 親キャラクター詳細・自由編集フィールド（名前・地域・特徴・画像を自由調整） -->
          <div id="costume-char-custom-fields" style="background: #fdfbf7; border: 1px solid #e9dfc4; border-radius: 8px; padding: 12px; margin-bottom: 12px;">
            <div style="font-size: 11px; font-weight: 800; color: #8f6b00; margin-bottom: 8px; display: flex; align-items: center; justify-content: space-between;">
              <span>📝 親キャラクター情報の直接入力・調整</span>
              <span style="font-size: 10px; color: #006644; background: #e3fcef; padding: 1px 6px; border-radius: 4px;">自由編集可能</span>
            </div>

            <!-- 名前と地域 -->
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 8px;">
              <div>
                <label style="font-size: 11px; font-weight: 700; color: #42526e; display: block; margin-bottom: 2px;">キャラクター名 <span style="color:#de350b;">*</span></label>
                <input type="text" id="studio-char-name-input" value="狩野みるく" placeholder="例: 狩野みるく" style="width: 100%; padding: 6px 8px; border: 1px solid #c1c7d0; border-radius: 4px; font-size: 12px; font-weight: 700; box-sizing: border-box;" oninput="syncCustomCharData()">
              </div>
              <div>
                <label style="font-size: 11px; font-weight: 700; color: #42526e; display: block; margin-bottom: 2px;">地域・所属 <span style="color:#de350b;">*</span></label>
                <input type="text" id="studio-char-region-input" value="那須塩原市" placeholder="例: 那須塩原市" style="width: 100%; padding: 6px 8px; border: 1px solid #c1c7d0; border-radius: 4px; font-size: 12px; box-sizing: border-box;" oninput="syncCustomCharData()">
              </div>
            </div>

            <!-- 顔・髪型の特徴（AIプロンプト固定用） -->
            <div style="margin-bottom: 8px;">
              <label style="font-size: 11px; font-weight: 700; color: #42526e; display: block; margin-bottom: 2px;">顔・髪型・容姿の特徴（固定アイデンティティ）</label>
              <input type="text" id="studio-char-features-input" value="丸顔 / 金髪ハーフアップ（ピンクリボン） / 碧眼" placeholder="例: 黒髪ストレートロング、ツツジの髪飾り、藤紫色の瞳" style="width: 100%; padding: 6px 8px; border: 1px solid #c1c7d0; border-radius: 4px; font-size: 11.5px; box-sizing: border-box;" oninput="syncCustomCharData()">
            </div>

            <!-- 画像設定（ファイルアップロード / 画像URL / クイック選択） -->
            <div style="margin-top: 8px; padding-top: 8px; border-top: 1px dashed #dcd2f5;">
              <label style="font-size: 11px; font-weight: 700; color: #42526e; display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px;">
                <span>🖼️ キャラクター画像の設定</span>
                <span id="char-image-status" style="font-size: 10px; color: #6554c0;">PCから選択 または URL</span>
              </label>
              
              <!-- ファイルアップロード用隠しinputとボタン -->
              <input type="file" id="studio-char-file-input" accept="image/*" style="display:none;" onchange="handleCharImageUpload(event)">
              <div style="display: flex; gap: 6px; margin-bottom: 6px; flex-wrap: wrap;">
                <button type="button" class="btn btn-sm btn-secondary" style="font-size: 11px; padding: 4px 10px; font-weight: 700; background: #6554c0; color: #fff; border: none; border-radius: 4px; display: flex; align-items: center; gap: 4px;" onclick="document.getElementById('studio-char-file-input').click()">
                  <span>📁</span> 画像ファイルを選択
                </button>
                <button type="button" class="btn btn-sm btn-secondary" style="font-size: 11px; padding: 4px 8px; font-weight: 600;" onclick="clearCustomCharImage()">
                  クリア
                </button>
              </div>

              <!-- URL入力欄 -->
              <div style="position: relative;">
                <input type="text" id="studio-char-image-url" value="../assets/karino-milk.png" placeholder="画像URLまたはファイルパス (../assets/...)" style="width: 100%; padding: 5px 8px; border: 1px solid #c1c7d0; border-radius: 4px; font-size: 11px; box-sizing: border-box;" oninput="handleCharImageUrlInput(this.value)">
              </div>
            </div>
          </div>
        </div>

        <!-- 親（基本体）の現在プレビューカード（顔・髪型・画像表示） -->
        <div id="costume-char-card" style="background: linear-gradient(135deg, #f8f6fc 0%, #f0ecfa 100%); border: 1px solid #dcd2f5; border-radius: 8px; padding: 12px; margin-bottom: 18px; display: flex; gap: 12px; align-items: center;">
          <div style="position: relative; width: 68px; height: 84px; flex-shrink: 0;">
            <img id="studio-char-thumb" src="../assets/karino-milk.png" alt="親キャラクター" style="width: 100%; height: 100%; border-radius: 6px; object-fit: cover; border: 2px solid #6554c0; background: #fff;">
            <button type="button" title="画像を変更" onclick="document.getElementById('studio-char-file-input').click()" style="position: absolute; bottom: -4px; right: -4px; background: #403294; color: #fff; border: 2px solid #fff; border-radius: 50%; width: 22px; height: 22px; font-size: 10px; cursor: pointer; display: flex; align-items: center; justify-content: center;">📷</button>
          </div>
          <div style="font-size: 11.5px; color: #42526e; line-height: 1.45; flex: 1; min-width: 0;">
            <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
              <strong id="studio-char-name" style="font-size: 14px; color: #403294;">狩野みるく</strong>
              <span id="studio-char-region-badge" style="font-size: 10px; background: #ede8fa; color: #403294; padding: 1px 6px; border-radius: 4px; font-weight: 700;">那須塩原市</span>
            </div>
            <span id="studio-char-catch" style="color: #6b778c; font-size: 10.5px; display: block; text-overflow: ellipsis; overflow: hidden; white-space: nowrap; margin-top: 2px;">生乳生産本州一！元気と湯けむりを届けるみるくちゃん</span>
            <div id="studio-char-features" style="color: #172b4d; font-weight: 600; margin-top: 3px; font-size: 11px;">丸顔 / 金髪ハーフアップ / 碧眼</div>
            <span style="display: inline-block; margin-top: 4px; color: #006644; background: #e3fcef; padding: 1px 6px; border-radius: 3px; font-weight: 800; font-size: 10px;">
              🔒 名前・顔・髪型・画像を固定して衣装のみAI提案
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

          <!-- 店舗の象徴・シンボル・屋号ロゴ（※食べ物・飲み物は禁止） -->
          <div style="margin-bottom: 12px;">
            <label style="font-weight: 700; font-size: 12px; color: #344563; display: block; margin-bottom: 4px;">
              店舗の象徴・屋号ロゴ・建築意匠 <span style="color:#de350b;">*</span>
            </label>
            <input type="text" id="costume-items-input" placeholder="例: 創業時の屋号ロゴ、伝統の青暖簾、ロビーの木製格子" value="伝統の藍色暖簾と特製真鍮ロゴピンバッジ" style="width: 100%; padding: 8px 10px; border: 1px solid #c1c7d0; border-radius: 6px; font-size: 13px; box-sizing: border-box;">
            <div style="background: #fff1f0; border: 1px solid #ffa39e; border-radius: 4px; padding: 4px 8px; margin-top: 4px; font-size: 11px; color: #cf1322; font-weight: 600;">
              ⚠️ メニュー改定や賞味期限による廃版を防ぐため、食べ物・飲み物は衣装に指定できません。
            </div>
          </div>

          <!-- 店舗の実物制服・ロゴ・看板写真アップロード（ありきたり防止） -->
          <div style="margin-bottom: 12px;">
            <label style="font-weight: 700; font-size: 12px; color: #344563; display: block; margin-bottom: 4px;">
              📷 店舗の実物写真（スタッフ制服・看板・ロゴ・暖簾など 1〜2枚）
            </label>
            <div style="border: 2px dashed #b3bac5; border-radius: 6px; padding: 10px; text-align: center; background: #fafbfc; cursor: pointer;" onclick="document.getElementById('costume-photo-upload').click()">
              <span style="font-size: 18px;">📁</span>
              <div style="font-size: 11.5px; font-weight: 700; color: #0052cc;">実物写真を選択またはドロップ</div>
              <div style="font-size: 10.5px; color: #6b778c;">実物制服やロゴの色・形状をAIが反映し、オリジナル衣装を生成します</div>
              <input type="file" id="costume-photo-upload" style="display: none;" accept="image/*" multiple onchange="handleCostumePhotoSelect(this.files)">
            </div>
            <div id="costume-photo-preview-list" style="display: flex; gap: 6px; margin-top: 6px; flex-wrap: wrap;"></div>
          </div>

          <!-- 衣装の具体的なイメージ・要望 -->
          <div style="margin-bottom: 12px;">
            <label style="font-weight: 700; font-size: 12px; color: #344563; display: block; margin-bottom: 4px;">
              希望する衣装のイメージ（実務制服・エプロン等）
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
 * 親キャラクター選択モード切替（プリセット / 自由入力）
 */
function switchCharMode(mode) {
  const btnPreset = document.getElementById('btn-mode-preset');
  const btnCustom = document.getElementById('btn-mode-custom');
  const selectEl = document.getElementById('costume-char-select');

  if (mode === 'custom') {
    if (btnPreset) {
      btnPreset.style.background = '#f4f5f7';
      btnPreset.style.color = '#42526e';
      btnPreset.style.border = '1px solid #dfe1e6';
    }
    if (btnCustom) {
      btnCustom.style.background = '#6554c0';
      btnCustom.style.color = '#fff';
      btnCustom.style.border = '1px solid #6554c0';
    }
    if (selectEl) {
      selectEl.value = '__CUSTOM__';
    }
    // フォーカス
    const nameInput = document.getElementById('studio-char-name-input');
    if (nameInput) {
      if (nameInput.value === '狩野みるく' || nameInput.value === '') {
        nameInput.value = '';
        nameInput.placeholder = '例: 那須 陽葵 (オリジナルキャラ名)';
      }
      nameInput.focus();
    }
    const regInput = document.getElementById('studio-char-region-input');
    if (regInput && (regInput.value === '那須塩原市' || regInput.value === '')) {
      regInput.value = '';
      regInput.placeholder = '例: 那須塩原市 / 仙台市 / 自社企画';
    }
    syncCustomCharData();
  } else {
    if (btnPreset) {
      btnPreset.style.background = '#6554c0';
      btnPreset.style.color = '#fff';
      btnPreset.style.border = '1px solid #6554c0';
    }
    if (btnCustom) {
      btnCustom.style.background = '#f4f5f7';
      btnCustom.style.color = '#42526e';
      btnCustom.style.border = '1px solid #dfe1e6';
    }
    if (selectEl && selectEl.value === '__CUSTOM__') {
      selectEl.value = 'CHAR_MILK';
    }
    if (selectEl) {
      handleStudioCharSelect(selectEl.value);
    }
  }
}

/**
 * プリセットプルダウン選択時の処理
 */
function handleStudioCharSelect(val) {
  if (val === '__CUSTOM__') {
    switchCharMode('custom');
    return;
  }
  const allChars = getAllParentCharacters();
  const char = allChars[val] || allChars.CHAR_MILK || GOEN_CHAR_IDENTITIES.CHAR_MILK;

  // 入力フォームへ値を反映
  const nameInput = document.getElementById('studio-char-name-input');
  const regInput = document.getElementById('studio-char-region-input');
  const featInput = document.getElementById('studio-char-features-input');
  const urlInput = document.getElementById('studio-char-image-url');

  if (nameInput) nameInput.value = char.name;
  if (regInput) regInput.value = char.region;
  if (featInput) featInput.value = `${char.features?.hair || ''} / ${char.features?.face || ''}`.trim() || '公式固有ヘアスタイル・表情';
  if (urlInput) urlInput.value = char.image;

  // モードボタンスタイル更新
  const btnPreset = document.getElementById('btn-mode-preset');
  const btnCustom = document.getElementById('btn-mode-custom');
  if (btnPreset) {
    btnPreset.style.background = '#6554c0';
    btnPreset.style.color = '#fff';
    btnPreset.style.border = '1px solid #6554c0';
  }
  if (btnCustom) {
    btnCustom.style.background = '#f4f5f7';
    btnCustom.style.color = '#42526e';
    btnCustom.style.border = '1px solid #dfe1e6';
  }

  syncCustomCharData();
}

/**
 * カスタム入力フィールドの変更をプレビューカードに同期
 */
function syncCustomCharData() {
  const nameVal = document.getElementById('studio-char-name-input')?.value.trim() || '新規キャラクター';
  const regVal = document.getElementById('studio-char-region-input')?.value.trim() || '新規地域';
  const featVal = document.getElementById('studio-char-features-input')?.value.trim() || '固有の顔立ち・髪型';
  const imgUrlVal = document.getElementById('studio-char-image-url')?.value.trim() || '../assets/karino-milk.png';

  const nameEl = document.getElementById('studio-char-name');
  const regBadge = document.getElementById('studio-char-region-badge');
  const featEl = document.getElementById('studio-char-features');
  const catchEl = document.getElementById('studio-char-catch');
  const thumbEl = document.getElementById('studio-char-thumb');

  if (nameEl) nameEl.textContent = nameVal;
  if (regBadge) regBadge.textContent = regVal;
  if (featEl) featEl.textContent = featVal;
  if (catchEl) catchEl.textContent = `${regVal}を守護するアンバサダーガール「${nameVal}」`;
  if (thumbEl) thumbEl.src = imgUrlVal;
}

/**
 * キャラクター画像ファイルのアップロード処理（PCから選択）
 */
function handleCharImageUpload(event) {
  const file = event.target?.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    const dataUrl = e.target.result;
    const urlInput = document.getElementById('studio-char-image-url');
    const thumbEl = document.getElementById('studio-char-thumb');
    const statusEl = document.getElementById('char-image-status');

    if (urlInput) urlInput.value = dataUrl;
    if (thumbEl) thumbEl.src = dataUrl;
    if (statusEl) {
      statusEl.innerHTML = `<span style="color:#00875a; font-weight:800;">✅ 画像を読み込みました (${file.name})</span>`;
    }
  };
  reader.readAsDataURL(file);
}

/**
 * 画像URL直接入力処理
 */
function handleCharImageUrlInput(val) {
  const thumbEl = document.getElementById('studio-char-thumb');
  const statusEl = document.getElementById('char-image-status');
  if (thumbEl && val) {
    thumbEl.src = val;
  }
  if (statusEl) {
    statusEl.textContent = 'URLから画像を設定中';
  }
}

/**
 * 画像クリア
 */
function clearCustomCharImage() {
  const urlInput = document.getElementById('studio-char-image-url');
  const fileInput = document.getElementById('studio-char-file-input');
  const thumbEl = document.getElementById('studio-char-thumb');
  const statusEl = document.getElementById('char-image-status');

  if (urlInput) urlInput.value = '../assets/karino-milk.png';
  if (fileInput) fileInput.value = '';
  if (thumbEl) thumbEl.src = '../assets/karino-milk.png';
  if (statusEl) statusEl.textContent = '初期画像にリセットしました';
}

/**
 * 現在アクティブな親キャラクターオブジェクトを生成・取得
 */
function getActiveStudioCharacter() {
  const selectVal = document.getElementById('costume-char-select')?.value || 'CHAR_MILK';
  const nameVal = document.getElementById('studio-char-name-input')?.value.trim() || '狩野みるく';
  const regVal = document.getElementById('studio-char-region-input')?.value.trim() || '那須塩原市';
  const featVal = document.getElementById('studio-char-features-input')?.value.trim() || '丸顔 / 金髪ハーフアップ / 碧眼';
  const imgUrl = document.getElementById('studio-char-image-url')?.value.trim() || '../assets/karino-milk.png';

  const allChars = getAllParentCharacters();
  const baseChar = (selectVal !== '__CUSTOM__' && allChars[selectVal]) ? allChars[selectVal] : null;

  return {
    id: selectVal === '__CUSTOM__' ? `CUSTOM_${Date.now()}` : selectVal,
    name: nameVal,
    region: regVal,
    pref: baseChar?.pref || regVal,
    nameEn: baseChar?.nameEn || nameVal,
    image: imgUrl,
    cv: baseChar?.cv || '選定中',
    features: {
      face: featVal,
      hair: featVal,
      height: baseChar?.features?.height || '158cm',
      charm: '親キャラクター固有の笑顔'
    },
    profile: {
      catchphrase: `${regVal}公式守護ガール ${nameVal}`,
      specialty: regVal
    },
    fixedPrompt: `masterpiece, 1girl, solo, ${nameVal}, ${featVal}, identical facial features and hairstyle strictly preserved, exact same hair and face`
  };
}

/**
 * 旧関数との後方互換
 */
function updateStudioCharPreview(charId) {
  handleStudioCharSelect(charId);
}

/**
 * AI生成の実行
 */
function executeAICostumeGeneration() {
  const activeChar = getActiveStudioCharacter();
  const shopName = document.getElementById('costume-shop-name')?.value.trim() || '提携企業・店舗';
  const industryKey = document.getElementById('costume-industry-select')?.value || 'hotel';
  const themeColor = document.getElementById('costume-theme-color')?.value || '#1a365d';
  const customItems = document.getElementById('costume-items-input')?.value.trim() || 'おもてなしアイテム';
  const costumeImageWish = document.getElementById('costume-image-wish')?.value.trim() || '';

  const result = generateAICostumeProposals({
    character: activeChar,
    characterId: activeChar.id,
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

      // 3. 【STEP 04 完全自動連携】イラストレーター作画依頼タスクキューへの登録
      const taskStorageKey = "goen_costume_order_tasks";
      const tasks = JSON.parse(localStorage.getItem(taskStorageKey) || "[]");
      const pat = currentActiveCostumeResult?.patterns[patternIndex];
      const newTask = {
        id: "TASK_" + Date.now().toString(36),
        shopName: shopName,
        character: charName,
        charId: charId || "",
        region: targetMun ? targetMun.region : (currentActiveCostumeResult?.character?.region || "栃木県"),
        costumeTitle: costumeTitle,
        category: "costume",
        spec: pat ? pat.spec : null,
        palette: pat ? pat.palette : ["#0052cc", "#00875a", "#ffffff"],
        aiPrompt: pat ? pat.aiPrompt : "",
        summary: pat ? pat.summary : "",
        status: "ORDERED", // ORDERED -> DELIVERED -> APPROVED
        createdAt: new Date().toISOString()
      };
      // 既存の同店舗・同衣装の重複を避けて追加または更新
      const existingTaskIdx = tasks.findIndex(t => t.shopName === shopName);
      if (existingTaskIdx >= 0) {
        tasks[existingTaskIdx] = newTask;
      } else {
        tasks.unshift(newTask);
      }
      localStorage.setItem(taskStorageKey, JSON.stringify(tasks));

      // 4. 【全11ステップパイプライン自動前進】STEP 04（イラストレーター作画依頼）へ進める
      const pipeStorageKey = "goen_girl_workflow_pipeline_v1";
      const pipelines = JSON.parse(localStorage.getItem(pipeStorageKey) || "[]");
      const targetPipe = pipelines.find(p => p.shopName === shopName);
      if (targetPipe) {
        targetPipe.costumeDecided = true;
        targetPipe.costumeTitle = costumeTitle;
        if (targetPipe.currentStep < 4) {
          targetPipe.currentStep = 4; // STEP 04へ自動前進
        }
        localStorage.setItem(pipeStorageKey, JSON.stringify(pipelines));
      } else {
        // パイプラインに未登録なら自動登録
        pipelines.unshift({
          id: "PIPE_" + Date.now().toString(36),
          shopName: shopName,
          industry: currentActiveCostumeResult?.industry || "提携店舗",
          industryKey: currentActiveCostumeResult?.industryKey || "general",
          contact: "ご担当者様",
          region: targetMun ? targetMun.region : (currentActiveCostumeResult?.character?.region || "新規地域"),
          character: charName,
          charId: charId || currentActiveCostumeResult?.character?.id || "CUSTOM",
          charImg: targetMun?.image || currentActiveCostumeResult?.character?.image || "../assets/karino-milk.png",
          currentStep: 4, // STEP 04 作画依頼中
          costumeDecided: true,
          costumeTitle: costumeTitle,
          createdAt: new Date().toISOString()
        });
        localStorage.setItem(pipeStorageKey, JSON.stringify(pipelines));
      }

      // 5. 提携店舗管理ポータル（partner_db）へも衣装発注中ステータスを即時同期
      const partnerDbKey = "goen_girl_partner_db";
      const partnerList = JSON.parse(localStorage.getItem(partnerDbKey) || "[]");
      const targetPartner = partnerList.find(p => p.shopName === shopName || p.name === shopName);
      if (targetPartner) {
        targetPartner.costumeDecided = true;
        targetPartner.costumeTitle = costumeTitle;
        targetPartner.costumeStatus = "ORDERED";
        targetPartner.costumeStep = 4;
        localStorage.setItem(partnerDbKey, JSON.stringify(partnerList));
      }
    } catch (err) {
      console.error("衣装決定同期エラー:", err);
    }

    alert(`✅ 衣装デザイン『${costumeTitle}』を正式決定しました！
━━━━━━━━━━━━━━━━━━━━━━━━━━━━
【自動連携パイプライン】
1. 自治体キャラクター台帳へ登録完了
2. 【STEP 04：イラストレーター作画依頼】へ自動前進
3. イラストレーターポータルの「受注トレイ」へ作画指示・プロンプトを即時配信しました！`);
    
    // パイプライン管理タブまたは自治体管理タブへ遷移
    if (typeof renderWorkflowPipelineTab === "function") {
      renderWorkflowPipelineTab();
    }
    const pipeBtn = document.querySelector('.nav-item[data-tab="workflow-pipeline"]');
    if (pipeBtn) {
      pipeBtn.click();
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

/**
 * 実物制服・ロゴ写真のサムネイル表示処理
 */
function handleCostumePhotoSelect(files) {
  const container = document.getElementById('costume-photo-preview-list');
  if (!container || !files) return;

  Array.from(files).slice(0, 2).forEach(file => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = document.createElement('img');
      img.src = e.target.result;
      img.style.cssText = 'width: 48px; height: 48px; object-fit: cover; border-radius: 4px; border: 1px solid #0052cc;';
      container.appendChild(img);
    };
    reader.readAsDataURL(file);
  });
}
window.handleCostumePhotoSelect = handleCostumePhotoSelect;

window.renderAICostumeStudio = renderAICostumeStudio;
window.executeAICostumeGeneration = executeAICostumeGeneration;
window.updateStudioCharPreview = updateStudioCharPreview;
window.loadDemoCostumeInput = loadDemoCostumeInput;
window.copyCostumeFullSpec = copyCostumeFullSpec;
window.confirmCostumeDecision = confirmCostumeDecision;
window.printActiveCostumeProposal = printActiveCostumeProposal;
window.generateAICostumeProposals = generateAICostumeProposals;
window.getAllParentCharacters = getAllParentCharacters;
window.switchCharMode = switchCharMode;
window.handleStudioCharSelect = handleStudioCharSelect;
window.syncCustomCharData = syncCustomCharData;
window.handleCharImageUpload = handleCharImageUpload;
window.handleCharImageUrlInput = handleCharImageUrlInput;
window.clearCustomCharImage = clearCustomCharImage;
window.getActiveStudioCharacter = getActiveStudioCharacter;
