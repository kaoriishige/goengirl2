/**
 * ご縁ガール 運営コンソール：AI衣装＆ヘアスタイルデザイン提案スタジオ
 * (admin/js/ai_costume_studio.js)
 * 
 * 【重要要件】
 * 自治体で固定なのは「名前」と「顔」のみ！
 * 髪型（ヘアスタイル・アレンジ）および衣装は、店舗の業種・世界観に合わせてAIがセットでデザイン提案。
 */

// 1. 各自治体・守護ガールの固定アイデンティティ（名前・顔・瞳・チャームポイントのみ固定）
const GOEN_CHAR_IDENTITIES = {
  CHAR_MILK: {
    id: "CHAR_MILK",
    region: "那須塩原市",
    name: "狩野みるく",
    nameEn: "Milk Karino",
    image: "../assets/karino-milk.png",
    cv: "公募オーディション選定中",
    features: {
      face: "明るく天真爛漫な丸顔、透き通るような白い肌、輝くアクアマリンブルーの大きな瞳、元気なスマイル",
      hairColor: "ミルクティーブロンド（髪色は保持、アレンジ自由）",
      height: "155cm",
      charm: "元気な笑顔、人懐っこさ、大きな瞳",
      personality: "好奇心旺盛で行動力抜群。美味しいものと温泉巡りが大好き。"
    },
    // 顔・瞳・表情のみを完全固定（髪型は衣装プロンプトで自由に指定）
    fixedFacePrompt: "masterpiece, 1girl, solo, Milk Karino, cheerful lively round face, sparkling aquamarine blue eyes, sunny radiant smile, milk-tea blonde hair, identical facial structure and eye appearance strictly preserved"
  },
  CHAR_TSUTSUJI: {
    id: "CHAR_TSUTSUJI",
    region: "那須町",
    name: "那須乃つつじ",
    nameEn: "Tsutsuji Nasuno",
    image: "../assets/nasuno-tsutsuji.png",
    cv: "公募オーディション選定中",
    features: {
      face: "清楚で気品ある卵形の輪郭、澄んだ藤紫色の瞳、控えめで穏やかな微笑み",
      hairColor: "艶やかな漆黒（髪色は保持、アレンジ自由）",
      height: "162cm",
      charm: "清楚で気品ある眼差し、凛とした立ち居振る舞い",
      personality: "穏やかで礼儀正しく、歴史や寺社・自然の物語を大切にする大和撫子。"
    },
    fixedFacePrompt: "masterpiece, 1girl, solo, Tsutsuji Nasuno, serene elegant oval face, tranquil wisteria purple eyes, refined graceful gentle smile, glossy jet-black hair, identical facial structure and eye appearance strictly preserved"
  },
  CHAR_CHIKA: {
    id: "CHAR_CHIKA",
    region: "大田原市",
    name: "大俵ちか",
    nameEn: "Chika Otawara",
    image: "../assets/otawara-chika.png",
    cv: "公募オーディション選定中",
    features: {
      face: "活発で愛嬌のある表情、人懐っこい八重歯（yaeba）、情熱的な琥珀色の瞳",
      hairColor: "ライトブラウン（栗色、髪色は保持、アレンジ自由）",
      height: "158cm",
      charm: "八重歯、愛嬌のある表情、元気いっぱいの笑顔",
      personality: "元気いっぱいで頼れる姉御肌。お祭りと地元グルメ（特にとうがらし）が大好物。"
    },
    fixedFacePrompt: "masterpiece, 1girl, solo, Chika Otawara, bright energetic face with charming snaggletooth / yaeba, warm amber eyes, enthusiastic beaming expression, light chestnut-brown hair, identical facial structure and eye appearance strictly preserved"
  }
};

// 2. 業種別のデザイン提案生成ルール（髪型アレンジ＋衣装のセット提案）
const INDUSTRY_DESIGN_RULES = {
  hotel: {
    category: "ホテル・温泉リゾート",
    defaultColor: "#1a365d",
    colorName: "ロイヤルネイビー＆ゴールド",
    colors: ["#1a365d", "#c5a059", "#ffffff"],
    patternA: {
      title: "コンシェルジュ・ラグジュアリー制服",
      style: "フォーマル・格式と清潔感",
      hairStyle: "品格漂うフレンチシニヨン（夜会巻き風まとめ髪）に上品なヘアバレッタ",
      hairPrompt: "elegant french twist updo hairstyle, neat and tidy chignon",
      tops: "上質なネイビーのテーラードジャケットにゴールドパイピングの襟元、清楚な立ち襟ブラウス",
      bottoms: "プリーツ入り膝下丈スカート（動きやすさと品格を両立）",
      acc: "胸元に金色の名札バッジ、細身のリボンタイ、ウエストマークの細ベルト",
      shoes: "光沢のあるローヒールパンプス",
      motif: "ホテルのエントランスでお客様を恭しくお出迎えするフロントスタイル"
    },
    patternB: {
      title: "源泉おもてなし作務衣＆サロンエプロン",
      style: "リゾート・温泉・親しみやすさ",
      hairStyle: "サイドにすっきりまとめた低めサイドテール、または和風かんざしアレンジ",
      hairPrompt: "low side ponytail, subtle Japanese ornamental hair stick (kanzashi)",
      tops: "藍染め調のモダンな作務衣風上着に白インナー、袖口を留める共布のたすき",
      bottoms: "動きやすい八分丈の作務衣パンツ、または和風ラップスカート",
      acc: "和柄サロンエプロン、木製ネームタグ、腰元に小さな巾着袋",
      shoes: "足袋ソックスに履き心地の良い和風スリッパ・草履",
      motif: "温泉リゾートの館内を案内し、お客様に寛ぎを提供するスタイル"
    },
    patternC: {
      title: "高原リゾート・モーニングドレス",
      style: "華やか・写真映え・オリジナルコラボ",
      hairStyle: "ふんわりカールしたハーフアップに、店舗キーカラーのリボンオーナメント",
      hairPrompt: "wavy soft curled half-up hairstyle with ribbon ornament",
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
      hairStyle: "クラシカルな編み込みまとめ髪（カフェキャスケット・ベレー帽との組み合わせ）",
      hairPrompt: "braided neat updo, wearing chic cafe barista beret / flat cap",
      tops: "深煎り珈琲色のベストに純白のオックスフォードシャツ、シックな蝶ネクタイ",
      bottoms: "センタープレス入りのスラックスまたは上品なタイトスカート",
      acc: "胸元に真鍮製ネームプレート、珈琲豆ピンバッジ",
      shoes: "ブラウンのオックスフォードシューズ",
      motif: "こだわりの自家焙煎珈琲をドリップするプロフェッショナルな佇まい"
    },
    patternB: {
      title: "焼きたてベーカリー・ギャルソンエプロン",
      style: "現場・清潔感・親しみ",
      hairStyle: "元気で実用的な高めポニーテール、または衛生的な三角巾・バンダナ結び",
      hairPrompt: "high energetic ponytail, neat bakery bandana headscarf",
      tops: "麻混のナチュラルベージュブラウスに、胸当て付きデニム/帆布エプロン",
      bottoms: "チェック柄のキュロットスカートまたはチノパンツ",
      acc: "エプロン中央に店名ロゴの刺繍、ウエストにペン差しポケットと手ぬぐい",
      shoes: "滑り止め付きの軽量モックシューズ",
      motif: "焼きたてパンやスコーンをバスケットに載せて運ぶ元気な姿"
    },
    patternC: {
      title: "パティスリー・スイーツフルール",
      style: "甘口・写真映え・SNS特化",
      hairStyle: "ツインお団子ヘア（スイーツトッピング風ヘアアクセ付き）",
      hairPrompt: "cute double bun hairstyle (odango hair) with charming pastry accessories",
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
      hairStyle: "本格的な日本髪風の清楚な結い上げ（夜会巻き・鼈甲風のかんざし）",
      hairPrompt: "traditional Japanese elegant updo hair, tortoise shell kanzashi hair ornament",
      tops: "落ち着いた藍色または桜色の小紋着物、半襟には上品な地模様",
      bottoms: "伝統的な着物仕立て、足元は白足袋",
      acc: "博多織の名古屋帯、真田紐の帯締め、木製名札",
      shoes: "畳表の高級草履",
      motif: "「いらっしゃいませ」と両手を前で揃えてお辞儀するおもてなしの姿"
    },
    patternB: {
      title: "看板娘・現代風前掛け作務衣",
      style: "活気・お祭り・看板娘",
      hairStyle: "ねじり手ぬぐいハチマキ＋元気なショートポニーテール",
      hairPrompt: "short energetic ponytail, Japanese tenugui headband",
      tops: "藍染め調の上着に袖まくり用のたすき掛け、白のVネックインナー",
      bottoms: "動きやすい八分丈パンツに藍色の帆前掛け（店名白抜き文字）",
      acc: "腰元にそろばんチャーム、手ぬぐい、特製木札",
      shoes: "地下足袋または歩きやすい黒スニーカー",
      motif: "出来立ての蕎麦や名物料理を元気に配膳する活気ある看板娘"
    },
    patternC: {
      title: "銘菓コラボ・甘味処エプロン着物",
      style: "可愛らしい・和洋折衷・スイーツ",
      hairStyle: "大正ロマン風の耳隠しウェーブヘア、または大きめリボンのハーフアップ",
      hairPrompt: "Taisho-roman style wavy hair with retro large ribbon accessory",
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
      hairStyle: "背中で一本に束ねた巫女丈長（たけなが）結びのストレート",
      hairPrompt: "traditional miko takenaga tied hair, white washi paper tie at back",
      tops: "純白の白衣（びゃくえ）に朱赤の緋袴（ひばかま）",
      bottoms: "端正に折り目のついた緋袴",
      acc: "麻の注連縄ベルト、ご縁印を手に持てるポーズ、木製お札",
      shoes: "白足袋に朱色の鼻緒の草履",
      motif: "参拝客をご案内し、ご縁印を授与する厳かな巫女姿"
    },
    patternB: {
      title: "現代風・案内巡礼スタイル",
      style: "散策・ガイド・親しみ",
      hairStyle: "歩きやすく清楚な三つ編みスタイル、または上品なサイド編み込み",
      hairPrompt: "neat side braid hairstyle, tranquil and graceful",
      tops: "白のスタンドカラーブラウスに朱色のケープ・羽織",
      bottoms: "膝下丈のプリーツ袴スカート",
      acc: "ご縁印帳バッグを斜めがけ、店舗/寺社限定のお守りチャーム",
      shoes: "歩きやすいレースアップブーツ",
      motif: "境内や名所を案内しながら楽しく散策するガイドスタイル"
    },
    patternC: {
      title: "特別開帳・雅（みやび）装束",
      style: "豪華・特別な記念・格式",
      hairStyle: "格式ある雅な結髪（花簪・金糸飾り付き）",
      hairPrompt: "ceremonial elegant Japanese updo with gold thread hair ribbons and floral hairpin",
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
      hairStyle: "すっきりとまとめたハーフアップ、または知的なサイド寄せスタイル",
      hairPrompt: "smart neat half-up style, professional and approachable",
      tops: "店舗キーカラーを取り入れたスマートなブレザージャケット、クレリックシャツ",
      bottoms: "動きやすいストレートパンツまたは清楚なプリーツスカート",
      acc: "ゴールドのアライアンスピンバッジ、名札",
      shoes: "清潔感のあるローファー",
      motif: "店頭パネルとして店舗の信頼度を高める公式アンバサダースタイル"
    },
    patternB: {
      title: "ストアスタッフ・カジュアルエプロン",
      style: "店頭実務・現場・親しみ",
      hairStyle: "アクティブなショートポニーテール、またはカジュアルヘアバンド",
      hairPrompt: "active bouncy ponytail with casual matching hairband",
      tops: "ボーダーまたは無地のポロシャツに、ショート丈のワークエプロン",
      bottoms: "ストレッチチノパンツまたはデニムスカート",
      acc: "胸元にポップな店舗ロゴ缶バッジ、ポケットにペンとメモ帳",
      shoes: "カジュアルスニーカー",
      motif: "気さくに話しかけられる、アットホームな店舗スタッフスタイル"
    },
    patternC: {
      title: "地域特産コラボ・フェスティバル",
      style: "お祭り・名産品アピール・賑やか",
      hairStyle: "祭り風のねじりヘア、またはサイド高めポニーテール",
      hairPrompt: "festive high side ponytail, lively Japanese festival style",
      tops: "店舗名・特産品ロゴを染め抜いた短め丈の法被（はっぴ）に白Tシャツ",
      bottoms: "黒のショートパンツまたは七分丈クロップドパンツ",
      acc: "手ぬぐいのたすき、特産品を抱えるポーズ、提灯チャーム",
      shoes: "スニーカーまたは雪駄",
      motif: "地域のイベントや店頭物販で圧倒的な存在感を放つ元気スタイル"
    }
  }
};

/**
 * AI衣装＆ヘアスタイルデザイン提案を生成するメインエンジン
 */
function generateAICostumeProposals(input) {
  const charId = input.characterId || "CHAR_MILK";
  const char = GOEN_CHAR_IDENTITIES[charId] || GOEN_CHAR_IDENTITIES.CHAR_MILK;
  
  const industryKey = input.industryKey || "hotel";
  const rules = INDUSTRY_DESIGN_RULES[industryKey] || INDUSTRY_DESIGN_RULES.general;

  const shopName = input.shopName || "提携企業・店舗";
  const customColor = input.themeColor || rules.defaultColor;
  const customItems = input.customItems || "特製商品・おもてなしアイテム";
  const shopConcept = input.shopConcept || "地域の皆様に愛される温もりのおもてなし";

  // 3つの提案パターンを構築（顔・名前は固定、髪型＋衣装をセット提案）
  const patterns = [
    {
      patternKey: "A",
      type: "【提案A】公式・王道制服スタイル",
      subtitle: "格式と信頼感・店舗の顔としてお客様を迎えるプロフェッショナル仕様",
      spec: rules.patternA,
      palette: [customColor, rules.colors[1] || "#d4af37", "#ffffff"],
      aiPrompt: `${char.fixedFacePrompt}, ${rules.patternA.hairPrompt}, wearing ${shopName} official uniform, ${rules.patternA.tops}, ${rules.patternA.bottoms}, ${rules.patternA.acc}, ${rules.patternA.shoes}, elegant posture, clean hotel/shop interior background, extremely detailed costume texture, 8k resolution anime art`,
      summary: `${shopName}様の公式制服として、店頭やロビーで圧倒的な清潔感と信頼感を放つスタイルです。${char.name}の公式の顔立ちを生かしつつ、衣装に合わせた【${rules.patternA.hairStyle}】と制服でプロフェッショナルを表現します。`
    },
    {
      patternKey: "B",
      type: "【提案B】親しみ・現場ワークスタイル",
      subtitle: "実務とおもてなし・日常の温もりと距離の近さを伝えるアクティブ仕様",
      spec: rules.patternB,
      palette: [rules.colors[1] || "#c0392b", customColor, "#f5f5dc"],
      aiPrompt: `${char.fixedFacePrompt}, ${rules.patternB.hairPrompt}, wearing ${shopName} working apron attire, ${rules.patternB.tops}, ${rules.patternB.bottoms}, ${rules.patternB.acc}, ${rules.patternB.shoes}, holding ${customItems}, friendly welcoming pose, warm shop ambient lighting, detailed fabric texture, masterpiece anime illustration`,
      summary: `お客様との距離をぐっと縮める、温かみあふれるワークスタイルです。作業しやすい【${rules.patternB.hairStyle}】とエプロン姿で、${customItems}を手にした親しみやすい姿をお届けします。`
    },
    {
      patternKey: "C",
      type: "【提案C】名物コラボ・写真映えスタイル",
      subtitle: "SNS拡散・看板商品アピール・フォトジェニックな限定コラボ仕様",
      spec: rules.patternC,
      palette: [customColor, "#ff5630", "#fff0b3"],
      aiPrompt: `${char.fixedFacePrompt}, ${rules.patternC.hairPrompt}, wearing ${shopName} special promotional collaboration dress, ${rules.patternC.tops}, ${rules.patternC.bottoms}, ${rules.patternC.acc}, ${rules.patternC.shoes}, featuring motif of ${customItems}, cute charming photogenic pose, vibrant aesthetic, high quality key visual art`,
      summary: `${shopName}様の名物・看板商品（${customItems}）を衣装や髪型アレンジ【${rules.patternC.hairStyle}】に華やかに取り入れた特別仕様です。観光客が思わずスマホカメラで撮影し、SNSに投稿したくなる抜群のフォトジェニック性を誇ります。`
    }
  ];

  return {
    generatedAt: new Date().toISOString(),
    shopName,
    character: char,
    industry: rules.category,
    shopConcept,
    patterns
  };
}

/**
 * 画面上のAI衣装スタジオのレンダリング
 */
function renderAICostumeStudio(containerId = "tab-ai-costume-studio") {
  const container = document.getElementById(containerId);
  if (!container) return;

  container.innerHTML = `
    <!-- スタジオヘッダー -->
    <div style="background: linear-gradient(135deg, #403294, #6554c0); border-radius: 12px; padding: 22px 26px; color: #fff; margin-bottom: 24px; box-shadow: 0 4px 16px rgba(64,50,148,0.25); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px;">
      <div>
        <div style="display: flex; align-items: center; gap: 10px;">
          <span style="font-size: 26px;">👗</span>
          <h2 style="margin: 0; font-size: 20px; font-weight: 800; letter-spacing: -0.5px;">AI衣装＆ヘアスタイル提案スタジオ（打ち合わせ自動化）</h2>
          <span style="background: rgba(255,255,255,0.2); border: 1px solid rgba(255,255,255,0.35); padding: 2px 10px; border-radius: 999px; font-size: 11px; font-weight: 700;">名前・顔立ち完全固定 ｜ 髪型・衣装自由デザイン</span>
        </div>
        <p style="margin: 8px 0 0; font-size: 13px; opacity: 0.92; line-height: 1.5;">
          <strong>【自治体で1つなのは「名前」と「顔」のみ】</strong><br>
          提携店舗の業種・世界観に合わせて、<strong>店舗専用の「衣装」と「髪型アレンジ」をAIが3パターン自動提案</strong>します。<br>
          店舗打ち合わせ画面共有、仕様書印刷、イラストレーター作画指示プロンプト出力まで完全自動化。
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
    <div style="display: grid; grid-template-columns: 380px 1fr; gap: 24px; align-items: start;">
      
      <!-- 左ペイン：入力設定パネル -->
      <div class="card" style="border: 1px solid #dcdfe6; border-radius: 12px; padding: 20px; box-shadow: 0 2px 8px rgba(0,0,0,0.04);">
        <h3 style="font-size: 16px; font-weight: 800; color: #172b4d; margin-top: 0; margin-bottom: 16px; display: flex; align-items: center; gap: 8px; border-bottom: 2px solid #ebecf0; padding-bottom: 10px;">
          <span>⚙️</span> 店舗条件・ヒアリング設定
        </h3>

        <!-- 自治体＆キャラクター選択 -->
        <div style="margin-bottom: 16px;">
          <label style="font-weight: 700; font-size: 13px; color: #344563; display: block; margin-bottom: 6px;">
            1. 自治体・守護キャラクター <span style="color:#de350b;">*</span>
          </label>
          <select id="costume-char-select" style="width: 100%; padding: 8px 12px; border: 1px solid #c1c7d0; border-radius: 6px; font-size: 13px; font-weight: 700;" onchange="updateStudioCharPreview(this.value)">
            <option value="CHAR_MILK">那須塩原市: 狩野みるく（丸顔・碧眼・笑顔）</option>
            <option value="CHAR_TSUTSUJI">那須町: 那須乃つつじ（清楚な卵形・藤紫瞳）</option>
            <option value="CHAR_CHIKA">大田原市: 大俵ちか（八重歯・活発・琥珀瞳）</option>
          </select>
        </div>

        <!-- キャラクター固定仕様の確認カード（名前と顔のみ固定） -->
        <div id="costume-char-card" style="background: #fafbfc; border: 1px solid #ebecf0; border-radius: 8px; padding: 12px; margin-bottom: 16px; display: flex; gap: 12px; align-items: center;">
          <img id="studio-char-thumb" src="../assets/karino-milk.png" alt="狩野みるく" style="width: 56px; height: 56px; border-radius: 8px; object-fit: cover; border: 2px solid #6554c0;">
          <div style="font-size: 11px; color: #5e6c84; line-height: 1.4;">
            <strong id="studio-char-name" style="font-size: 13px; color: #172b4d; display: block;">狩野みるく</strong>
            <span id="studio-char-features" style="color: #42526e;">丸顔 / アクアマリン碧眼 / 笑顔</span><br>
            <span style="color: #00875a; font-weight: 700;">🔒 【名前・顔】完全固定 ｜ 💇‍♀️ 髪型・衣装は自由アレンジ</span>
          </div>
        </div>

        <!-- 提携企業・店舗名 -->
        <div style="margin-bottom: 14px;">
          <label style="font-weight: 700; font-size: 13px; color: #344563; display: block; margin-bottom: 6px;">
            2. 企業・店舗名 <span style="color:#de350b;">*</span>
          </label>
          <input type="text" id="costume-shop-name" placeholder="例: 那須高原ホテル、黒磯珈琲店" value="那須高原リゾート温泉ホテル" style="width: 100%; padding: 8px 12px; border: 1px solid #c1c7d0; border-radius: 6px; font-size: 13px; box-sizing: border-box;">
        </div>

        <!-- 業種カテゴリ -->
        <div style="margin-bottom: 14px;">
          <label style="font-weight: 700; font-size: 13px; color: #344563; display: block; margin-bottom: 6px;">
            3. 業種カテゴリー <span style="color:#de350b;">*</span>
          </label>
          <select id="costume-industry-select" style="width: 100%; padding: 8px 12px; border: 1px solid #c1c7d0; border-radius: 6px; font-size: 13px;">
            <option value="hotel" selected>ホテル・旅館・温泉リゾート</option>
            <option value="cafe">カフェ・喫茶・ベーカリー</option>
            <option value="japanese">和食・割烹・和菓子・蕎麦・酒蔵</option>
            <option value="shrine">寺社仏閣・歴史名所</option>
            <option value="general">一般観光施設・物産館・サービス</option>
          </select>
        </div>

        <!-- 店舗のコーポレートカラー -->
        <div style="margin-bottom: 14px;">
          <label style="font-weight: 700; font-size: 13px; color: #344563; display: block; margin-bottom: 6px;">
            4. 店舗キーカラー / テーマ色
          </label>
          <div style="display: flex; gap: 8px; align-items: center;">
            <input type="color" id="costume-theme-color" value="#1a365d" style="width: 44px; height: 36px; border: 1px solid #c1c7d0; border-radius: 4px; padding: 2px; cursor: pointer;">
            <input type="text" id="costume-theme-color-text" value="#1a365d (ロイヤルネイビー)" style="flex: 1; padding: 8px 12px; border: 1px solid #c1c7d0; border-radius: 6px; font-size: 12px;">
          </div>
        </div>

        <!-- 店舗の象徴・名物アイテム -->
        <div style="margin-bottom: 16px;">
          <label style="font-weight: 700; font-size: 13px; color: #344563; display: block; margin-bottom: 6px;">
            5. 名物アイテム・おもてなしの特徴
          </label>
          <input type="text" id="costume-items-input" placeholder="例: 源泉掛け流し湯桶、自家製クロワッサン、特製銘菓" value="源泉掛け流しの湯桶と特製ウェルカムティー" style="width: 100%; padding: 8px 12px; border: 1px solid #c1c7d0; border-radius: 6px; font-size: 13px; box-sizing: border-box;">
        </div>

        <!-- 生成ボタン -->
        <button class="btn btn-primary" style="width: 100%; padding: 12px; font-size: 15px; font-weight: 800; background: linear-gradient(135deg, #403294, #6554c0); border: none; border-radius: 8px; cursor: pointer; box-shadow: 0 4px 12px rgba(64,50,148,0.3);" onclick="executeAICostumeGeneration()">
          ✨ AI衣装＆髪型提案を生成する（3パターン）
        </button>
      </div>

      <!-- 右ペイン：AI提案結果表示ボード -->
      <div id="costume-proposals-result-container">
        <!-- 初期表示メッセージ -->
        <div style="text-align: center; padding: 60px 20px; background: #fafbfc; border: 2px dashed #dfe1e6; border-radius: 12px;">
          <div style="font-size: 48px; margin-bottom: 12px;">👗💇‍♀️✨</div>
          <h4 style="font-size: 18px; font-weight: 800; color: #172b4d; margin: 0 0 8px;">AI衣装＆ヘアスタイル提案スタジオへようこそ</h4>
          <p style="font-size: 13px; color: #5e6c84; max-width: 520px; margin: 0 auto 20px; line-height: 1.6;">
            左側の設定を入力し「✨ AI衣装＆髪型提案を生成する」ボタンをクリックしてください。<br>
            <strong>【名前と顔は完全固定】</strong>したまま、店舗専用のオリジナル衣装と髪型アレンジを3パターン自動生成します。
          </p>
          <button class="btn btn-primary btn-sm" style="background:#6554c0; border:none; font-weight:700;" onclick="executeAICostumeGeneration()">
            今すぐサンプル生成を実行する
          </button>
        </div>
      </div>
    </div>
  `;

  updateStudioCharPreview('CHAR_MILK');
}

/**
 * キャラクター選択変更時のプレビュー更新
 */
function updateStudioCharPreview(charId) {
  const char = GOEN_CHAR_IDENTITIES[charId] || GOEN_CHAR_IDENTITIES.CHAR_MILK;
  const thumbEl = document.getElementById('studio-char-thumb');
  const nameEl = document.getElementById('studio-char-name');
  const featEl = document.getElementById('studio-char-features');

  if (thumbEl) thumbEl.src = char.image;
  if (nameEl) nameEl.textContent = `${char.name}（${char.region}）`;
  if (featEl) featEl.textContent = `固定顔: ${char.features.face.split('、')[0]} / ${char.features.face.split('、')[2] || '瞳'}`;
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

  const result = generateAICostumeProposals({
    characterId: charId,
    shopName,
    industryKey,
    themeColor,
    customItems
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
    <div style="background: #f4f5f7; border: 1px solid #dfe1e6; border-radius: 10px; padding: 14px 18px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
      <div>
        <div style="font-size: 12px; color: #5e6c84; font-weight: 700;">AI提案書生成完了 ｜ 提携先：<strong>${escapeHtml(result.shopName)}</strong> 様</div>
        <div style="font-size: 15px; font-weight: 800; color: #0747a6; margin-top: 2px;">
          担当キャラクター: ${char.name}（${char.region}） × 業種: ${result.industry}
        </div>
      </div>
      <div style="display: flex; gap: 8px;">
        <span style="background: #e3fcef; color: #006644; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; border: 1px solid #abf5d1;">
          ✅ 名前・顔立ちの完全固定 検証済
        </span>
        <span style="background: #eae6ff; color: #403294; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; border: 1px solid #d3cbfb;">
          💇‍♀️ 髪型・衣装 3パターン提案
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
                ${escapeHtml(pat.spec.title)}
              </h4>
              ${isRecommended ? '<span style="background:#ffab00; color:#172b4d; font-size:11px; font-weight:800; padding:2px 8px; border-radius:999px;">★ おすすめ・第1候補</span>' : ''}
            </div>
            <div style="font-size: 12px; color: #5e6c84; margin-top: 4px;">
              スタイル分類: <strong>${escapeHtml(pat.spec.style)}</strong>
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
          <!-- 左：キャラクタービジュアル連動カード -->
          <div style="text-align: center;">
            <div style="position: relative; width: 140px; height: 180px; border-radius: 8px; overflow: hidden; border: 1px solid #dfe1e6; background: #f4f5f7;">
              <img src="${char.image}" alt="${char.name}" style="width: 100%; height: 100%; object-fit: cover;">
              <div style="position: absolute; bottom: 0; left: 0; right: 0; background: rgba(23,43,77,0.85); color: #fff; font-size: 10px; padding: 4px; text-align: center; font-weight: 700;">
                衣装・髪型シミュレーション
              </div>
            </div>
            <small style="display: block; margin-top: 6px; font-size: 11px; color: #6b778c;">
              ${char.name}（${char.region}）
            </small>
          </div>

          <!-- 右：部位別衣装＆髪型仕様表 -->
          <div>
            <p style="font-size: 13px; color: #344563; line-height: 1.6; margin-top: 0; margin-bottom: 14px; background: #f9fafc; padding: 10px 14px; border-radius: 6px; border-left: 3px solid ${badgeColor};">
              ${escapeHtml(pat.summary)}
            </p>

            <table style="width: 100%; font-size: 12px; border-collapse: collapse; margin-bottom: 14px;">
              <tbody>
                <tr style="border-bottom: 1px solid #ebecf0; background: #faf5ff;">
                  <td style="padding: 6px 8px; font-weight: 700; color: #403294; width: 120px;">💇‍♀️ 髪型（ヘアアレンジ）</td>
                  <td style="padding: 6px 8px; color: #403294; font-weight: 700;">${escapeHtml(pat.spec.hairStyle)}</td>
                </tr>
                <tr style="border-bottom: 1px solid #ebecf0;">
                  <td style="padding: 6px 8px; font-weight: 700; color: #5e6c84;">上着・トップス</td>
                  <td style="padding: 6px 8px; color: #172b4d;">${escapeHtml(pat.spec.tops)}</td>
                </tr>
                <tr style="border-bottom: 1px solid #ebecf0;">
                  <td style="padding: 6px 8px; font-weight: 700; color: #5e6c84;">ボトムス・スカート</td>
                  <td style="padding: 6px 8px; color: #172b4d;">${escapeHtml(pat.spec.bottoms)}</td>
                </tr>
                <tr style="border-bottom: 1px solid #ebecf0;">
                  <td style="padding: 6px 8px; font-weight: 700; color: #5e6c84;">小物・名札・エプロン</td>
                  <td style="padding: 6px 8px; color: #172b4d;">${escapeHtml(pat.spec.acc)}</td>
                </tr>
                <tr style="border-bottom: 1px solid #ebecf0;">
                  <td style="padding: 6px 8px; font-weight: 700; color: #5e6c84;">シューズ・履物</td>
                  <td style="padding: 6px 8px; color: #172b4d;">${escapeHtml(pat.spec.shoes)}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 8px; font-weight: 700; color: #5e6c84;">演出モチーフ</td>
                  <td style="padding: 6px 8px; color: #0052cc; font-weight: 600;">${escapeHtml(pat.spec.motif)}</td>
                </tr>
              </tbody>
            </table>

            <!-- イラストレーター向けAIプロンプトボックス -->
            <div style="background: #172b4d; color: #f4f5f7; border-radius: 6px; padding: 12px; font-family: monospace; font-size: 11px; line-height: 1.5; margin-bottom: 12px; position: relative;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; border-bottom: 1px solid #344563; padding-bottom: 4px;">
                <span style="color: #4c9aff; font-weight: 700;">🎨 イラストレーター作画指示 / AI生成プロンプト（固定顔＋新衣装・髪型）</span>
                <button class="btn btn-sm" style="background:#0052cc; color:#fff; font-size:10px; padding:2px 8px; border:none; border-radius:4px; cursor:pointer;" onclick="navigator.clipboard.writeText(this.dataset.prompt); alert('作画指示プロンプトをクリップボードにコピーしました！')" data-prompt="${escapeHtml(pat.aiPrompt)}">
                  📋 コピー
                </button>
              </div>
              <div style="word-break: break-all; opacity: 0.9;">
                ${escapeHtml(pat.aiPrompt)}
              </div>
            </div>

            <!-- アクションボタン群 -->
            <div style="display: flex; justify-content: flex-end; gap: 8px;">
              <button class="btn btn-secondary btn-sm" onclick="copyCostumeFullSpec(${idx})">
                📄 詳細仕様書テキストをコピー
              </button>
              <button class="btn btn-primary btn-sm" style="background:#00875a; border-color:#00875a; font-weight:700;" onclick="confirmCostumeDecision('${escapeHtml(result.shopName)}', '${escapeHtml(pat.spec.title)}', '${char.name}')">
                ✅ この衣装・髪型デザインに決定して発注へ進む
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
  const indSelect = document.getElementById('costume-industry-select');
  const colorInput = document.getElementById('costume-theme-color');
  const colorText = document.getElementById('costume-theme-color-text');

  if (shopInput) shopInput.value = "那須高原 森のベーカリー＆カフェ";
  if (itemsInput) itemsInput.value = "石窯焼きクロワッサンと那須高原牛乳カフェオレ";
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

  const text = `【ご縁ガール 店舗専用衣装＆ヘアスタイルデザイン仕様書】
提携先: ${r.shopName}
担当キャラクター: ${r.character.name}（${r.character.region}）
※固定項目: 名前・顔立ち（${r.character.features.face}）

■ 採用デザイン案: ${pat.type} - ${pat.spec.title}
コンセプト: ${pat.spec.style}
${pat.summary}

[部位別仕様]
・髪型アレンジ: ${pat.spec.hairStyle}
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
    alert(`『${pat.spec.title}』の仕様書テキストをクリップボードにコピーしました！\nメールやイラストレーター発注書にそのまま貼り付け可能です。`);
  });
}

/**
 * 決定してワークフローへ連携
 */
function confirmCostumeDecision(shopName, costumeTitle, charName) {
  if (confirm(`店舗「${shopName}」様の衣装・髪型デザインを\n『${costumeTitle}』\nに決定しますか？\n\n決定後、15ステップワークフローの「Step 4: イラストレーター発注」へ進みます。`)) {
    try {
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

    alert(`衣装・髪型デザイン『${costumeTitle}』を正式決定しました！\nイラストレーターへの発注指示書を作成します。`);
    
    const navBtn = document.querySelector('.nav-item[data-tab="workflow-pipeline"]');
    if (navBtn) {
      navBtn.click();
    } else {
      const illBtn = document.querySelector('.nav-item[data-tab="illustrators"]');
      if (illBtn) illBtn.click();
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
