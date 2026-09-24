/**
 * ご縁ガール 28コレクション対応 データストア＆ステータス定数
 */

const VIDEO_STATUS = {
  PRE_PLAN: "企画前",
  PLANNING: "企画作成中",
  WAIT_STORE_PLAN: "店舗確認待ち",
  WAIT_ASSET: "素材待ち",
  WAIT_PERMISSION: "掲載許可待ち",
  SCRIPTING: "台本作成中",
  WAIT_ADMIN_SCRIPT: "運営台本確認待ち",
  VOICE_GENERATING: "音声生成中",
  WAIT_AI_GEN: "AI動画生成待ち",
  AI_GENERATING: "AI動画生成中",
  INSPECTING: "自動検査中",
  REGENERATING: "再生成中",
  EDITING: "編集中",
  WAIT_ADMIN_REVIEW: "運営確認待ち",
  WAIT_STORE_REVIEW: "店舗確認待ち",
  REVISING: "修正中",
  APPROVED: "承認済み",
  DELIVERED: "納品済み",
  POSTED: "投稿済み",
  ON_HOLD: "保留",
  ERROR: "エラー",
  TERMINATED: "契約終了"
};

// 企画分類（自店舗体験・1テーマ1体験1行動）
const THEME_CATEGORIES = [
  "ここでしかできない体験",
  "初めて訪れる人が楽しめること",
  "人気の商品・料理・客室・プラン",
  "スタッフのおすすめ",
  "意外な歴史・秘密",
  "制作・調理・準備の裏側",
  "季節限定の楽しみ",
  "特定の時間に楽しめること",
  "キャラクターと一緒に体験する内容",
  "パネルとの記念撮影",
  "現地チェックイン",
  "ご縁ポイント",
  "現地で入手できるもの",
  "次の設置場所への案内"
];

// 他施設紹介先マスター（掲載許諾管理済み・Google/SNS無断取得ゼロ）
const APPROVED_SPOTS_MASTER = [
  {
    spot_id: "SPOT_01",
    name: "手打ち蕎麦処 柏屋",
    region_id: "REG_NASUSHIOBARA",
    region_name: "那須塩原市",
    category: "飲食店（石臼挽き十割蕎麦）",
    distance_from_c001: "車で5分 (2.1km)",
    travel_time: "5分",
    experience: "毎朝石臼で挽く芳醇な香りの十割蕎麦と鴨せいろ体験",
    reason: "ホテル宿泊者のランチに一番選ばれている、地元民熱愛の名店",
    permission_status: "許可済み", // 許可依頼前 / 許可依頼中 / 条件付き許可 / 許可済み / 不許可 / 許可期限切れ
    permission_date: "2026-08-15",
    permission_expires: "2027-08-14",
    licensed_asset_ids: ["ASSET_KASHIWAYA_EXTERIOR_01", "ASSET_KASHIWAYA_SOBA_01"],
    character_id: "CHAR_MILK",
    next_destination: "那須塩原駅西口駅前広場（狩野みるくパネル）",
    past_featured_count: 3
  },
  {
    spot_id: "SPOT_02",
    name: "那須高原パン工房 ベルフルール",
    region_id: "REG_NASUMACHI",
    region_name: "那須町",
    category: "ベーカリー・お土産",
    distance_from_c001: "車で15分 (8.5km)",
    travel_time: "15分",
    experience: "契約農家の完熟とちおとめを練り込んだプレミアムブレッド",
    reason: "チェックアウト後のお土産購入スポットとして女性・ファミリーに絶賛",
    permission_status: "許可済み",
    permission_date: "2026-08-20",
    permission_expires: "2027-08-19",
    licensed_asset_ids: ["ASSET_BELLE_EXTERIOR_01", "ASSET_BELLE_BREAD_01"],
    character_id: "CHAR_TSUTSUJI",
    next_destination: "高野山真言宗 高福寺（つつじ等身大パネル）",
    past_featured_count: 2
  },
  {
    spot_id: "SPOT_03",
    name: "黒磯ブロートハイム",
    region_id: "REG_NASUSHIOBARA",
    region_name: "那須塩原市",
    category: "ドイツパン・デリ",
    distance_from_c001: "電車1駅＋徒歩4分 (4.2km)",
    travel_time: "10分",
    experience: "石窯で焼き上げる本格ブレッツェルと自家製ソーセージ",
    reason: "黒磯レトロカフェ街の街歩きのお供に最適",
    permission_status: "許可済み",
    permission_date: "2026-09-01",
    permission_expires: "2027-08-31",
    licensed_asset_ids: ["ASSET_BROTHEIM_EXTERIOR_01"],
    character_id: "CHAR_MILK",
    next_destination: "那須ミッドシティホテル ロビー",
    past_featured_count: 1
  },
  {
    spot_id: "SPOT_04",
    name: "大田原とうがらしの郷 吉岡食品",
    region_id: "REG_OTAWARA",
    region_name: "大田原市",
    category: "ご当地特産品・直売処",
    distance_from_c001: "車で22分 (13km)",
    travel_time: "22分",
    experience: "日本一の辛さを誇る「栃木三鷹とうがらし」の焙煎見学と特製一味調合",
    reason: "大田原市の守護ガール「大俵ちか」の聖地巡礼コラボ先",
    permission_status: "許可済み",
    permission_date: "2026-08-10",
    permission_expires: "2027-08-09",
    licensed_asset_ids: ["ASSET_YOSHIOKA_EXTERIOR_01", "ASSET_YOSHIOKA_SPICE_01"],
    character_id: "CHAR_CHIKA",
    next_destination: "光丸山法輪寺（大俵ちか天狗パネル）",
    past_featured_count: 4
  }
];

// 初期12本（3店舗 × 月4本）のプロジェクトデータ生成
function generateInitialMonthlyProjects() {
  const plans = [
    // === C001: 那須ミッドシティホテル (4本: パターンB = 自店2本 + 地域紹介2本) ===
    {
      project_id: "PROJ_202609_C001_01",
      store_id: "C001",
      store_name: "那須ミッドシティホテル",
      character_id: "CHAR_MILK",
      costume_id: "COST_C001_HOTEL",
      month: "2026-09",
      slot_no: 1,
      type: "self",
      theme_category: "ここでしかできない体験",
      title: "駅徒歩3分で那須リゾート気分！朝食ビュッフェの那須御養卵と焼きたてフレンチトースト🍳",
      concept: "ビジネス利用だけでなく観光の特等席。朝6:30から楽しめる地元食材づくしの朝食体験。",
      hook_3sec: "「泊まった人が朝を待ちきれなくなる秘密、教えちゃうね！」",
      script_summary: "狩野みるくがフロント衣装で登場。客室の清潔さと、地元那須の『那須御養卵』を使ったふわとろフレンチトーストを紹介。最後にロビーの等身大パネル撮影と次の聖地巡礼（柏屋）へ案内。",
      target_spot: null,
      status: VIDEO_STATUS.DELIVERED,
      // 添付いただいた納品デモ。動画確認・納品画面の実表示テストに使用する。
      video_url: "../assets/nasu-midcity-demo-01-web.mp4",
      is_demo_delivery: true,
      delivery_type: "FINAL_DEMO",
      delivery_date: "2026-09-10",
      caption: "JR那須塩原駅西口から徒歩3分の那須ミッドシティホテルです🏨✨\n朝食ビュッフェでは地元名産の『那須御養卵』をたっぷり使った焼きたてフレンチトーストが大人気！\nロビーでは守護ガール『狩野みるくちゃん』の等身大パネルがお出迎え中🌸\n\n【公式案内】https://goengirl.com/join/?ref=C001_01",
      hashtags: "#ご縁ガール #那須ミッドシティホテル #狩野みるく #那須観光 #那須ホテル #駅近ホテル #朝食ビュッフェ",
      sns_post_url: "https://www.instagram.com/reel/C001_post_01",
      sns_posted: true,
      metrics: { views: 4820, likes: 342, shares: 58, saves: 124, checkins: 38 }
    },
    {
      project_id: "PROJ_202609_C001_02",
      store_id: "C001",
      store_name: "那須ミッドシティホテル",
      character_id: "CHAR_MILK",
      costume_id: "COST_C001_HOTEL",
      month: "2026-09",
      slot_no: 2,
      type: "neighbor",
      theme_category: "次の設置場所への案内",
      title: "ホテルから車で5分！地元民が足繁く通う『手打ち蕎麦処 柏屋』の絶品鴨せいろ🥢",
      concept: "宿泊客にフロントでよく聞かれる「近くで美味しいランチは？」への最高のアンサー。",
      hook_3sec: "「地元の人がこっそり教えてくれた、最高のお昼ごはん！」",
      script_summary: "狩野みるくがホテルを出発。車で5分の手打ち蕎麦処 柏屋の暖簾をくぐり、石臼挽き十割蕎麦と香ばしい鴨肉を紹介。お会計時にご縁ガール御朱印を提示してオリジナルステッカーをGETする流れ。",
      target_spot: "手打ち蕎麦処 柏屋",
      status: VIDEO_STATUS.DELIVERED,
      video_url: "../assets/nasu-midcity-demo-02-web.mp4",
      is_demo_delivery: true,
      delivery_type: "FINAL_DEMO",
      delivery_date: "2026-09-12",
      caption: "那須ミッドシティホテルから車でたったの5分🚗💨\n地元那須産の厳選そば粉を使った『手打ち蕎麦処 柏屋』さんをご紹介！\n香ばしい鴨せいろは出汁の旨味が染み渡る絶品です✨\n\n【取材・掲載許可済】手打ち蕎麦処 柏屋 様\n【公式案内】https://goengirl.com/join/?ref=C001_02",
      hashtags: "#ご縁ガール #那須グルメ #手打ち蕎麦柏屋 #鴨せいろ #那須ミッドシティホテル #狩野みるく #地域周遊",
      sns_post_url: "https://www.instagram.com/reel/C001_post_02",
      sns_posted: true,
      metrics: { views: 6150, likes: 480, shares: 89, saves: 210, checkins: 52 }
    },
    {
      project_id: "PROJ_202609_C001_03",
      store_id: "C001",
      store_name: "那須ミッドシティホテル",
      character_id: "CHAR_MILK",
      costume_id: "COST_C001_HOTEL",
      month: "2026-09",
      slot_no: 3,
      type: "self",
      theme_category: "パネルとの記念撮影",
      title: "フロント限定！等身大みるくちゃんアクスタ＆秋の温泉巡礼宿泊プラン🍁",
      concept: "ファンが現地に来て初めて手に入る限定グッズと、秋の紅葉温泉めぐりの連動。",
      hook_3sec: "「ここでしか手に入らない、秋の特別な宝物があるよ！」",
      script_summary: "ロビーで秋限定コスチュームのみるくちゃんパネルと記念撮影。フロント限定販売のアクリルスタンドを提示し、チェックイン時に二次元コードを読み取ってご縁ポイント500ptを獲得するミッション。",
      target_spot: null,
      status: VIDEO_STATUS.WAIT_STORE_REVIEW,
      video_url: "../assets/nasu-midcity-demo-03-web.mp4",
      is_demo_delivery: true,
      delivery_type: "PREVIEW_DEMO",
      delivery_date: "2026-09-18",
      caption: "那須ミッドシティホテル宿泊者＆ご縁ガール巡礼者限定！🎁\nフロントにて特製アクリルスタンドが新登場✨\n秋の那須紅葉ドライブの拠点にぜひご縁を結びにいらしてくださいね🍁\n\n【公式案内】https://goengirl.com/join/?ref=C001_03",
      hashtags: "#ご縁ガール #那須ミッドシティホテル #限定アクスタ #聖地巡礼 #那須旅行 #秋の那須",
      sns_post_url: "",
      sns_posted: false,
      metrics: { views: 0, likes: 0, shares: 0, saves: 0, checkins: 0 }
    },
    {
      project_id: "PROJ_202609_C001_04",
      store_id: "C001",
      store_name: "那須ミッドシティホテル",
      character_id: "CHAR_MILK",
      costume_id: "COST_C001_HOTEL",
      month: "2026-09",
      slot_no: 4,
      type: "neighbor",
      theme_category: "旅のお土産に人気",
      title: "お土産に大人気🍓那須高原パン工房 ベルフルールの完熟とちおとめブレッド！",
      concept: "チェックアウト後の立ち寄りスポット。那須町・高福寺への回遊導線をつなぐ。",
      hook_3sec: "「袋を開けた瞬間、いちごの香りでいっぱいになるパン！」",
      script_summary: "ホテルから車で15分。那須町に向かう街道沿いのベルフルールさんを紹介。那須町の那須乃つつじちゃんへのバトンタッチメッセージで次なる目的地へと誘導。",
      target_spot: "那須高原パン工房 ベルフルール",
      status: VIDEO_STATUS.WAIT_STORE_REVIEW,
      video_url: "../assets/karino-milk-sample-web.mp4",
      delivery_date: "2026-09-22",
      caption: "那須ミッドシティホテルから車で那須高原方面へ約15分🥐\n一番人気は栃木県産完熟とちおとめを贅沢に練り込んだ『プレミアムブレッド』🍓\n那須町へ向かう途中のお土産に最高です！\n\n【取材・掲載許可済】那須高原パン工房 ベルフルール 様\n【公式案内】https://goengirl.com/join/?ref=C001_04",
      hashtags: "#ご縁ガール #ベルフルール #とちおとめブレッド #那須お土産 #那須パン屋 #那須ミッドシティホテル",
      sns_post_url: "",
      sns_posted: false,
      metrics: { views: 0, likes: 0, shares: 0, saves: 0, checkins: 0 }
    },

    // === C002: 高野山真言宗 高福寺 (4本: 自店2本 + 地域紹介2本) ===
    {
      project_id: "PROJ_202609_C002_01",
      store_id: "C002",
      store_name: "高野山真言宗 高福寺",
      character_id: "CHAR_TSUTSUJI",
      costume_id: "COST_C002_TEMPLE",
      month: "2026-09",
      slot_no: 1,
      type: "self",
      theme_category: "意外な歴史・秘密",
      title: "那須の山懐に抱かれた祈りの杜。1200年の歴史が息づく高福寺で心洗われる静寂体験🌿",
      concept: "喧騒を離れて深呼吸。弘法大師伝説と那須の自然が織りなす癒やしの時間。",
      hook_3sec: "「この先でしか出会えない、静けさとご縁がありますわ」",
      script_summary: "那須乃つつじが和装衣装で境内を案内。樹齢数百年の大木と本堂を巡り、日々の疲れを癒やす瞑想体験を紹介。社務所で授与されるオリジナル御朱印とご縁守りをご案内。",
      target_spot: null,
      status: VIDEO_STATUS.DELIVERED,
      video_url: "../assets/karino-milk-sample-web.mp4",
      delivery_date: "2026-09-10",
      caption: "那須町の名刹・高野山真言宗 高福寺でございます🙏🌸\n豊かな森に囲まれた境内は、鳥のさえずりと風の音だけが響く癒やしの空間。\n守護ガール『那須乃つつじ』の限定祈祷木札も社務所にて授与しております。\n\n【公式案内】https://goengirl.com/join/?ref=C002_01",
      hashtags: "#ご縁ガール #高福寺 #那須乃つつじ #那須町 #寺社仏閣 #御朱印巡り #那須観光 #パワースポット",
      sns_post_url: "https://www.instagram.com/reel/C002_post_01",
      sns_posted: true,
      metrics: { views: 3940, likes: 290, shares: 41, saves: 165, checkins: 29 }
    },
    {
      project_id: "PROJ_202609_C002_02",
      store_id: "C002",
      store_name: "高野山真言宗 高福寺",
      character_id: "CHAR_TSUTSUJI",
      costume_id: "COST_C002_TEMPLE",
      month: "2026-09",
      slot_no: 2,
      type: "neighbor",
      theme_category: "次の設置場所への案内",
      title: "お参りの帰りに立ち寄りたい！那須高原パン工房 ベルフルールの焼き立てパン🥐",
      concept: "参拝後のランチ・カフェタイムの回遊案内。",
      hook_3sec: "「心を満たした後は、香ばしいパンの香りに誘われてみませんか？」",
      script_summary: "高福寺の参拝を終えたつつじが、車で5分のベルフルールへ。森のテラス席でいただく焼き立てクロワッサンとコーヒーを紹介。",
      target_spot: "那須高原パン工房 ベルフルール",
      status: VIDEO_STATUS.WAIT_ADMIN_REVIEW,
      video_url: "../assets/karino-milk-sample-web.mp4",
      delivery_date: "2026-09-15",
      caption: "高福寺から車で約5分🚙\n緑に囲まれたテラスが心地よい『那須高原パン工房 ベルフルール』さんへ✨\n焼きたての香ばしい香りが漂う店内は笑顔でいっぱいです。\n\n【取材・掲載許可済】那須高原パン工房 ベルフルール 様\n【公式案内】https://goengirl.com/join/?ref=C002_02",
      hashtags: "#ご縁ガール #高福寺 #ベルフルール #那須カフェ #那須スイーツ #那須乃つつじ",
      sns_post_url: "",
      sns_posted: false,
      metrics: { views: 0, likes: 0, shares: 0, saves: 0, checkins: 0 }
    },
    {
      project_id: "PROJ_202609_C002_03",
      store_id: "C002",
      store_name: "高野山真言宗 高福寺",
      character_id: "CHAR_TSUTSUJI",
      costume_id: "COST_C002_TEMPLE",
      month: "2026-09",
      slot_no: 3,
      type: "self",
      theme_category: "現地で入手できるもの",
      title: "秋季彼岸限定！那須乃つつじ『良縁成就・秋桜水引お守り』の授与が始まります🌸",
      concept: "季節限定授与品。現地参拝者だけが入手できる特別なご縁の証。",
      hook_3sec: "「秋風に揺れる秋桜のように、可憐で温かなご縁をあなたに。」",
      script_summary: "境内を彩る秋の花々と、職人が一つひとつ手結びした水引お守りを紹介。つつじちゃんのアクリルスタンドと一緒に撮影する参拝記念の提案。",
      target_spot: null,
      status: VIDEO_STATUS.SCRIPTING,
      video_url: "",
      delivery_date: "2026-09-24",
      caption: "",
      hashtags: "",
      sns_post_url: "",
      sns_posted: false,
      metrics: { views: 0, likes: 0, shares: 0, saves: 0, checkins: 0 }
    },
    {
      project_id: "PROJ_202609_C002_04",
      store_id: "C002",
      store_name: "高野山真言宗 高福寺",
      character_id: "CHAR_TSUTSUJI",
      costume_id: "COST_C002_TEMPLE",
      month: "2026-09",
      slot_no: 4,
      type: "neighbor",
      theme_category: "次の目的地",
      title: "那須の山から大田原の平野へ！一矢必中の聖地『光丸山法輪寺』の大天狗伝説👺",
      concept: "那須町から大田原市への広域回遊ストーリー（大俵ちかへのバトンリレー）。",
      hook_3sec: "「お次は、日本一の大天狗様がいらっしゃる大田原へご縁をつなぎますわ！」",
      script_summary: "つつじが大田原市の守護ガール・大俵ちかちゃんを紹介。日本一の大天狗面が鎮座する光丸山法輪寺へ車で移動する回遊ルートを案内。",
      target_spot: "光丸山法輪寺",
      status: VIDEO_STATUS.PLANNING,
      video_url: "",
      delivery_date: "2026-09-28",
      caption: "",
      hashtags: "",
      sns_post_url: "",
      sns_posted: false,
      metrics: { views: 0, likes: 0, shares: 0, saves: 0, checkins: 0 }
    },

    // === C003: 光丸山法輪寺 (4本: 自店2本 + 地域紹介2本) ===
    {
      project_id: "PROJ_202609_C003_01",
      store_id: "C003",
      store_name: "光丸山法輪寺",
      character_id: "CHAR_CHIKA",
      costume_id: "COST_C003_TOURIS",
      month: "2026-09",
      slot_no: 1,
      type: "self",
      theme_category: "意外な歴史・秘密",
      title: "高さ2.1m・幅1.5m！日本一の木彫り『大天狗面』に圧倒される大田原・光丸山法輪寺👺",
      concept: "見上げた瞬間の大迫力。厄除け・開運・一矢必中のご利益スポット。",
      hook_3sec: "「見上げるだけで邪気退散！日本一の大天狗面をご存知ですか！？」",
      script_summary: "大俵ちかが法輪天狗羽織衣装で凛々しく登場。天狗堂に安置された日本一の木彫り大天狗面を紹介。西行桜の歴史や一矢必中の祈願所を解説。",
      target_spot: null,
      status: VIDEO_STATUS.DELIVERED,
      video_url: "../assets/karino-milk-sample-web.mp4",
      delivery_date: "2026-09-10",
      caption: "大田原市の古刹・光丸山法輪寺（こうまるさんほうりんじ）へようこそ！👺✨\n境内には日本一の大きさを誇る木彫りの大天狗面が奉納されています。\n守護ガール『大俵ちか』の等身大パネルも境内にて皆さまをお待ちしております！\n\n【公式案内】https://goengirl.com/join/?ref=C003_01",
      hashtags: "#ご縁ガール #光丸山法輪寺 #大俵ちか #大田原市 #大天狗 #開運厄除 #ご当地キャラ #栃木観光",
      sns_post_url: "https://www.instagram.com/reel/C003_post_01",
      sns_posted: true,
      metrics: { views: 5210, likes: 388, shares: 72, saves: 198, checkins: 45 }
    },
    {
      project_id: "PROJ_202609_C003_02",
      store_id: "C003",
      store_name: "光丸山法輪寺",
      character_id: "CHAR_CHIKA",
      costume_id: "COST_C003_TOURIS",
      month: "2026-09",
      slot_no: 2,
      type: "neighbor",
      theme_category: "ここでしかできない体験",
      title: "法輪寺から車で12分！日本一の辛さと旨味を誇る『吉岡食品』の栃木三鷹とうがらし🌶️",
      concept: "大田原名物「唐辛子」の食文化と直売所の魅力。",
      hook_3sec: "「辛いだけじゃない！旨味がジュワッと広がる日本一の唐辛子！」",
      script_summary: "参詣を終えたちかが吉岡食品へ。大田原が誇るブランド唐辛子「栃木三鷹」の乾燥室と特製調合一味をリポート。お土産に人気のとうがらしチョコを紹介。",
      target_spot: "大田原とうがらしの郷 吉岡食品",
      status: VIDEO_STATUS.APPROVED,
      video_url: "../assets/karino-milk-sample-web.mp4",
      delivery_date: "2026-09-16",
      caption: "光丸山法輪寺から車で約12分🌶️\n大田原名物『栃木三鷹とうがらし』の老舗・吉岡食品さんをご紹介！\n鮮烈な辛さと深いコクは、一度味わうと病みつきになります✨\n\n【取材・掲載許可済】吉岡食品 様\n【公式案内】https://goengirl.com/join/?ref=C003_02",
      hashtags: "#ご縁ガール #大田原とうがらし #吉岡食品 #大俵ちか #光丸山法輪寺 #ご当地グルメ",
      sns_post_url: "",
      sns_posted: false,
      metrics: { views: 0, likes: 0, shares: 0, saves: 0, checkins: 0 }
    },
    {
      project_id: "PROJ_202609_C003_03",
      store_id: "C003",
      store_name: "光丸山法輪寺",
      character_id: "CHAR_CHIKA",
      costume_id: "COST_C003_TOURIS",
      month: "2026-09",
      slot_no: 3,
      type: "self",
      theme_category: "キャラクターと一緒に体験する内容",
      title: "弓の名手・那須与一にあやかる！大俵ちかと挑む『一矢必中・扇的絵馬』祈願🎯",
      concept: "屋島の合戦で扇の的を射落とした那須与一ゆかりの地で、願いを一矢必中で射止める体験。",
      hook_3sec: "「あなたの願い、絶対に外させません！弓を構えて…一矢必中！」",
      script_summary: "ちかが弓を引くアクション。扇の的の形をした特製絵馬に願い事を書き、境内の西行桜前で奉納する巡礼ミッションを紹介。",
      target_spot: null,
      status: VIDEO_STATUS.WAIT_STORE_REVIEW,
      video_url: "../assets/karino-milk-sample-web.mp4",
      delivery_date: "2026-09-20",
      caption: "那須与一ゆかりの地・大田原で一矢必中のご祈願を！🎯\n扇の的をかたどった絵馬に心願を込めて奉納しませんか？\n大俵ちかちゃんがあなたの願いを全力で応援いたします！\n\n【公式案内】https://goengirl.com/join/?ref=C003_03",
      hashtags: "#ご縁ガール #光丸山法輪寺 #大俵ちか #一矢必中 #那須与一 #合格祈願 #必勝祈願",
      sns_post_url: "",
      sns_posted: false,
      metrics: { views: 0, likes: 0, shares: 0, saves: 0, checkins: 0 }
    },
    {
      project_id: "PROJ_202609_C003_04",
      store_id: "C003",
      store_name: "光丸山法輪寺",
      character_id: "CHAR_CHIKA",
      costume_id: "COST_C003_TOURIS",
      month: "2026-09",
      slot_no: 4,
      type: "neighbor",
      theme_category: "次の目的地",
      title: "那須塩原駅へ戻るならここ！石臼挽き十割蕎麦『柏屋』さんへご縁を返礼🥢",
      concept: "大田原から那須塩原市・ミッドシティホテルへの回遊還流ルート。",
      hook_3sec: "「大田原の参拝の帰り道、新幹線に乗る前に寄るべき場所があります！」",
      script_summary: "那須塩原駅周辺に戻る観光客向けに、柏屋の十割蕎麦と那須ミッドシティホテルの温泉宿泊へ案内。狩野みるくちゃんへバトンタッチ。",
      target_spot: "手打ち蕎麦処 柏屋",
      status: VIDEO_STATUS.AI_GENERATING,
      video_url: "../assets/karino-milk-sample-web.mp4",
      delivery_date: "2026-09-26",
      caption: "",
      hashtags: "",
      sns_post_url: "",
      sns_posted: false,
      metrics: { views: 0, likes: 0, shares: 0, saves: 0, checkins: 0 }
    }
  ];

  return plans;
}

const VIDEO_STORAGE_KEY = "goen_girl_video_production_db_v1";

class VideoProductionStore {
  constructor() {
    this.data = this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(VIDEO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.projects && parsed.projects.length >= 12) {
          this.migrateMidcityDemoVideos(parsed);
          return parsed;
        }
      }
    } catch (e) {
      console.warn("Failed to load video production DB:", e);
    }

    const initial = {
      projects: generateInitialMonthlyProjects(),
      spots: APPROVED_SPOTS_MASTER,
      costumes: COSTUME_MASTER,
      bindings: CHARACTER_BINDINGS,
      characters: CHARACTER_MASTER,
      metrics: {
        total_contract_stores: 3,
        target_monthly_videos: 12,
        completed_videos: 5,
        review_pending: 3,
        in_production: 4,
        api_cost_jpy: 18400,
        cost_per_video_jpy: 1533
      },
      audit_logs: [
        {
          id: "LOG_001",
          timestamp: "2026-09-10 10:00",
          user: "菊地 孝史 (TS DELY)",
          action: "character_binding承認",
          details: "C001, C002, C003 の専用衣装バインディングを本番承認"
        },
        {
          id: "LOG_002",
          timestamp: "2026-09-10 14:30",
          user: "システム自動実行",
          action: "月間12本枠自動作成",
          details: "2026年9月分 3店舗×各4本の動画制作プロジェクトを初期化"
        }
      ]
    };
    this.save(initial);
    return initial;
  }

  // 既にブラウザへ保存された旧デモデータにも、新しい納品サンプル動画を反映する。
  migrateMidcityDemoVideos(data) {
    const demoVideos = {
      PROJ_202609_C001_01: '../assets/nasu-midcity-demo-01-web.mp4',
      PROJ_202609_C001_02: '../assets/nasu-midcity-demo-02-web.mp4',
      PROJ_202609_C001_03: '../assets/nasu-midcity-demo-03-web.mp4'
    };
    const demoDeliveryTypes = {
      PROJ_202609_C001_01: 'FINAL_DEMO',
      PROJ_202609_C001_02: 'FINAL_DEMO',
      PROJ_202609_C001_03: 'PREVIEW_DEMO'
    };
    let changed = false;
    for (const project of data.projects || []) {
      if (!demoVideos[project.project_id]) continue;
      if (project.video_url !== demoVideos[project.project_id] || project.is_demo_delivery !== true) {
        project.video_url = demoVideos[project.project_id];
        project.is_demo_delivery = true;
        changed = true;
      }
      if (project.delivery_type !== demoDeliveryTypes[project.project_id]) {
        project.delivery_type = demoDeliveryTypes[project.project_id];
        changed = true;
      }
      if (project.project_id === 'PROJ_202609_C001_03' && project.status === VIDEO_STATUS.APPROVED) {
        project.status = VIDEO_STATUS.WAIT_STORE_REVIEW;
        changed = true;
      }
    }
    if (changed) this.save(data);
  }

  save(data) {
    try {
      this.data = data;
      localStorage.setItem(VIDEO_STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      console.error("Failed to save video production DB:", e);
    }
  }

  getProjects(filterStoreId = "ALL") {
    if (!this.data || !this.data.projects) return [];
    if (filterStoreId === "ALL") return this.data.projects;
    return this.data.projects.filter(p => p.store_id === filterStoreId);
  }

  getProjectById(projectId) {
    return (this.data.projects || []).find(p => p.project_id === projectId);
  }

  updateProject(projectId, updates) {
    const p = this.getProjectById(projectId);
    if (!p) return false;
    Object.assign(p, updates);
    p.updated_at = new Date().toISOString();
    this.save(this.data);
    return true;
  }

  addAuditLog(action, details, user = "運営責任者 (菊地)") {
    if (!this.data.audit_logs) this.data.audit_logs = [];
    this.data.audit_logs.unshift({
      id: "LOG_" + Date.now(),
      timestamp: new Date().toLocaleString("ja-JP"),
      user,
      action,
      details
    });
    this.save(this.data);
  }
}

if (typeof window !== "undefined") {
  window.VIDEO_STATUS = VIDEO_STATUS;
  window.THEME_CATEGORIES = THEME_CATEGORIES;
  window.APPROVED_SPOTS_MASTER = APPROVED_SPOTS_MASTER;
  window.VideoProductionStore = VideoProductionStore;
  window.videoStore = new VideoProductionStore();
}
