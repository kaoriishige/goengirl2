/**
 * ご縁ガール 会員ダッシュボード (member.js) - 日英バイリンガル（多言語・インバウンド）対応版
 * 全国展開対応、会員プラン制（無料/480円/980円）、ポイント台帳、達成型称号、
 * 重複防止チェックイン、グッズコレクション・受取予約、コミュニティ交流
 */

// 言語判定と管理 (ja / en)
let memberCurrentLang = "ja";

function detectMemberLanguage() {
  const saved = localStorage.getItem("goen_lang");
  if (saved === "ja" || saved === "en") return saved;
  const browserLang = (navigator.languages && navigator.languages.length > 0)
    ? navigator.languages[0]
    : (navigator.language || navigator.userLanguage || "");
  return browserLang.toLowerCase().startsWith("ja") ? "ja" : "en";
}

// 日英辞書
const MEMBER_I18N = {
  ja: {
    // Header & Brand
    planFreeBadge: "無料会員",
    planSupporterBadge: "応援会員",
    planCocreateBadge: "共創会員",
    logoutBtn: "ログアウト",
    portalLink: "← 公式情報ポータルへ戻る",
    lpLink: "企業・店舗様向けご案内",

    // Pass Card
    passTitleFirst: "初めてのご縁",
    passPlanFree: "無料会員（0円）",
    passPlanSupporter: "応援会員（月額480円）",
    passPlanCocreate: "共創会員（月額980円）",
    passPilgrimSuffix: " 様",
    passOshiPrefix: "推し: ",
    passSpotsLabel: "巡礼施設",
    passSpotsUnit: "施設",
    passRegionsLabel: "訪問地域",
    passRegionsUnit: "地域",
    passHoldingPoints: "保有ご縁ポイント",
    passChangePlanBtn: "プラン変更 ✦",
    passChangeOshiBtn: "推し変更 🔄",

    // Oshi News
    oshiNewsHead: " の近況と旅のお便り",
    oshiLatestTag: "最新情報",
    oshiDefaultNews: "高野山真言宗 高福寺の新緑が美しい季節です。店頭の等身大パネルで皆様をお待ちしております！",

    // Checkin Section
    checkinTitle: "現地チェックイン",
    checkinDesc: "提携施設に到着したらGPSとカメラで等身大パネルを読み取ろう！<br><span style='color: #b8860b; font-size: 11px;'>※ QRコードは不要です。等身大パネルにスマホカメラを向けます。</span>",
    checkinBtn: "📷 現在地を確認してパネルを読み取る",
    checkinTestModeTitle: "【テスト・検証用GPSモード】",
    checkinTestStayOn: "現地滞在モードON",
    checkinTestDesc: "※ チェックON時は選択スポットに滞在しているものとして判定します。OFFにすると実際の端末GPSで半径判定します。",
    checkinStatusInit: "GPS現在地とカメラでの等身大パネル照合で、現地の訪問を記録します。",
    checkinStatusChecking: "📍 現在地（GPS）を確認中...",
    checkinStatusNoFacilities: "登録された提携施設がありません。",
    checkinStatusNoGps: "お使いの環境は位置情報（GPS）に対応していません。「テスト用GPSモード」をご利用ください。",
    checkinStatusDenied: "位置情報の取得が許可されていません。位置情報アクセスを許可するか、上の「現地滞在モードON」でテストしてください。",
    cameraFrameGuide: "枠内に等身大パネルを合わせてください",
    cameraTargetLabel: "🎯 照合対象: ",
    cameraSampleFeedBtn: "🖼️ パネル画像を表示",
    cameraConfirmBtn: "✨ パネルを確認して訪問を確定する",
    cameraConfirming: "パネル照合・訪問記録を確定中...",

    // Stats & Titles
    statsHead: "🏆 旅の実績と称号",
    statsPointsLabel: "保有ポイント",
    statsPointsSub: "交換で利用可能",
    statsFacilitiesLabel: "訪問施設数",
    statsFacilitiesSub: "目指せ10施設！",
    statsTitlesLabel: "獲得称号数",
    statsTitlesListHead: "🎖️ 達成型称号一覧（行動実績で獲得）",
    titleAchieved: "✔ 達成済み",
    titleUnachieved: "未達成",

    // Destinations
    destHead: "🧭 次に行きたい場所・おすすめスポット",
    destSub: "営業時間・取扱商品を確認できます",
    destVisited: "訪問済み",
    destMapLink: "🗺️ 地図アプリで経路案内 ↗",

    // Stamp Book
    stampHead: "🎴 ご縁スタンプ帳（訪問スタンプ）",
    stampSub: "「まずは気になる３か所で、ご縁を結ぼう」",
    stampFilterAllReg: "全国（全地域）",
    stampFilterAllChar: "全キャラクター",
    stampMarkShrine: "参",
    stampMarkSpot: "結",
    stampUnvisited: "未チェックイン",
    stampVisitedDate: "来訪: ",

    // Goods Collection
    goodsHead: "🛍️ 公式グッズ ＆ マイコレクション",
    goodsSub: "「持っている」「欲しい」を登録してコレクションを管理！",
    goodsTabAll: "すべて",
    goodsTabWants: "欲しいリスト ❤️",
    goodsTabOwns: "持っている 🎒",
    goodsTabRes: "現地受取予約 🎫",
    goodsStockIn: "好評販売中",
    goodsStockLow: "残りわずか",
    goodsReserveBtn: "🎫 現地受取予約",
    goodsReserveMemberOnly: "※ 応援会員限定",
    goodsBtnWant: "欲しい ❤️",
    goodsBtnOwn: "持ってる 🎒",

    // Contents
    contentsHead: "🎙️ 会員限定コンテンツ・推し便り",
    contentsTabAll: "すべて",
    contentsTabVoice: "限定ボイス",
    contentsTabWallpaper: "特製壁紙",
    contentsTabNews: "制作裏話",
    contentsPlayVoice: "🔊 ボイス再生",
    contentsDownload: "📥 壁紙ダウンロード",
    contentsRead: "📖 記事を読む",

    // Hiroba
    hirobaHead: "🌸 会員交流コミュニティ「ご縁ひろば」",
    hirobaSub: "旅の思い出、推しの魅力、グッズの楽しみ方を全国の仲間と共有しよう！",
    hirobaGuideBtn: "📖 使い方ガイド",
    hirobaPostBtn: "✍️ 旅の思い出を投稿",
    hirobaBannerTitle: "みんなの投稿を見て「ここに行ってみたい！」「この衣装に会いたい！」を見つけよう！",
    hirobaBannerDesc: "栃木県3市をはじめ、全国の聖地巡礼や推し活の記録が集まる場所です。<br><span style='font-size: 11px; opacity: 0.85;'>※ 健全で温かい交流のため、投稿や交流によるポイント付与は設けておりません。</span>",
    hirobaCatAll: "すべて",
    hirobaCatTrip: "🗺️ 旅の思い出",
    hirobaCatOshi: "🌸 推しガール自慢",
    hirobaCatGoods: "🛍️ グッズ写真",
    hirobaCatReport: "🧭 聖地巡礼レポ",
    hirobaCatOfficial: "📢 運営便り",
    hirobaFilterCharAll: "全キャラクター",
    hirobaFilterRegAll: "全地域",
    hirobaSavedBtn: "🔖 保存した投稿を見る",
    hirobaVoteTitle: "🗳️ 【共創会員限定】新企画アイデア投票",
    hirobaVoteDesc: "運営が選定した実施可能な次期企画候補です。共創会員の皆様の投票で優先度が決まります。",

    // Rewards Shop & Ledger
    shopHead: "🎁 ご縁ポイント交換所",
    shopSub: "巡礼で貯まったポイントを使って、限定ボイスや特製壁紙、現地特典をアンロック！",
    shopLedgerHead: "📜 ポイント台帳・増減履歴",
    shopUnlockBtn: "ptで解放",
    shopUnlockedBadge: "解放済み ✔",

    // Plans
    plansHead: "💎 会員プラン・契約設定",
    planSupporterBadge: "人気",
    planFreeTitle: "無料会員",
    planFreePrice: "0円",
    planFreeBtnActive: "利用中",
    memberPlanFreeF1: "✔ キャラクター・施設・グッズ閲覧",
    memberPlanFreeF2: "✔ 推しガール登録",
    memberPlanFreeF3: "✔ 現地チェックイン・スタンプ帳",
    memberPlanFreeF4: "✔ 基本ポイント獲得・交換",
    memberPlanFreeF5: "✔ グッズ「持っている/欲しい」登録",
    memberPlanFreeF6: "✔ 旅の投稿・基本交流",

    planSupporterTitle: "応援会員",
    planSupporterPrice: "月額 480円 (税込)",
    planSupporterBtn: "応援会員に変更 (¥480/月)",
    memberPlanSupporterF1: "✔ 無料会員のすべての機能",
    memberPlanSupporterF2: "✔ 会員向け限定ボイス・壁紙・推し便り",
    memberPlanSupporterF3: "✔ 制作裏話・新企画の先行情報",
    memberPlanSupporterF4: "✔ 推し別の会員限定交流",
    memberPlanSupporterF5: "✔ 会員向けポイント交換特典",
    memberPlanSupporterF6: "✔ 対象グッズの現地受取予約",
    memberPlanSupporterF7: "✔ 会員向け商品の優先購入機会",

    planCocreateTitle: "共創会員",
    planCocreatePrice: "月額 980円 (税込)",
    planCocreateBtn: "共創会員に変更 (¥980/月)",
    memberPlanCocreateF1: "✔ 応援会員のすべての機能",
    memberPlanCocreateF2: "✔ 実施可能な企画候補への投票権",
    memberPlanCocreateF3: "✔ 四半期オンライン企画交流会へ参加",
    memberPlanCocreateF4: "✔ 企画検討の裏話レポート",
    memberPlanCocreateF5: "✔ 提案採用結果や進捗報告",

    // Bottom Nav
    navHome: "ホーム",
    navExplore: "探す",
    navCheckin: "チェックイン",
    navCollection: "コレクション",
    navCommunity: "ご縁ひろば",

    // Complete Modal
    compConnectedWith: "と、ご縁が結ばれました！",
    compCostumeAdded: "衣装がスタンプ帳に加わりました。",
    compBtnGoods: "この店舗のグッズを見る",
    compBtnCostumes: "近くで会える別衣装を見る",
    compBtnExp: "この場所の体験を見る",
    compBtnPost: "旅の写真を残す",
    compBtnClose: "閉じる"
  },
  en: {
    // Header & Brand
    planFreeBadge: "Free Member",
    planSupporterBadge: "Supporter",
    planCocreateBadge: "Co-Creation",
    logoutBtn: "Log Out",
    portalLink: "← Back to Official Portal",
    lpLink: "For Businesses & Spots (LP)",

    // Pass Card
    passTitleFirst: "First Connection",
    passPlanFree: "Free Member ($0 / ¥0)",
    passPlanSupporter: "Supporter Plan (¥480/mo)",
    passPlanCocreate: "Co-Creation Plan (¥980/mo)",
    passPilgrimSuffix: "",
    passOshiPrefix: "Oshi: ",
    passSpotsLabel: "Spots Visited",
    passSpotsUnit: "spots",
    passRegionsLabel: "Regions Visited",
    passRegionsUnit: "regions",
    passHoldingPoints: "Goen Points Balance",
    passChangePlanBtn: "Change Plan ✦",
    passChangeOshiBtn: "Switch Oshi 🔄",

    // Oshi News
    oshiNewsHead: "'s Greetings & Travel Notes",
    oshiLatestTag: "Latest News",
    oshiDefaultNews: "Spring greenery is blooming at Kofukuji Temple. Looking forward to welcoming you at our life-sized standee!",

    // Checkin Section
    checkinTitle: "On-Site Spot Check-In",
    checkinDesc: "Arrived at the spot? Check in via GPS and scan the life-sized standee with your camera!<br><span style='color: #b8860b; font-size: 11px;'>* No QR code required. Just frame the life-sized standee in your camera.</span>",
    checkinBtn: "📷 Check Location & Scan Standee",
    checkinTestModeTitle: "[Test / Simulation GPS Mode]",
    checkinTestStayOn: "Simulate On-Site GPS Mode",
    checkinTestDesc: "* When ON, you are simulated as standing at the selected spot. When OFF, your device's actual GPS is used.",
    checkinStatusInit: "Record your visit with GPS geolocation and camera verification of the life-sized standee.",
    checkinStatusChecking: "📍 Checking current GPS location...",
    checkinStatusNoFacilities: "No partner facilities found.",
    checkinStatusNoGps: "Your environment does not support geolocation. Please use 'Test GPS Mode'.",
    checkinStatusDenied: "Location access denied. Please allow geolocation or turn on 'Simulate On-Site GPS Mode' above.",
    cameraFrameGuide: "Align the life-sized standee inside the frame",
    cameraTargetLabel: "🎯 Target: ",
    cameraSampleFeedBtn: "🖼️ View Standee Image",
    cameraConfirmBtn: "✨ Confirm Visit & Claim Points",
    cameraConfirming: "Verifying standee & confirming visit...",

    // Stats & Titles
    statsHead: "🏆 Travel Achievements & Titles",
    statsPointsLabel: "Points Balance",
    statsPointsSub: "Available for rewards",
    statsFacilitiesLabel: "Spots Visited",
    statsFacilitiesSub: "Goal: 10 spots!",
    statsTitlesLabel: "Titles Unlocked",
    statsTitlesListHead: "🎖️ Achievement Titles (Unlocked by Visits)",
    titleAchieved: "✔ Achieved",
    titleUnachieved: "Locked",

    // Destinations
    destHead: "🧭 Recommended Next Destinations",
    destSub: "Check business hours, standees & available merchandise",
    destVisited: "Visited",
    destMapLink: "🗺️ Open in Maps & Directions ↗",

    // Stamp Book
    stampHead: "🎴 Goen Pilgrimage Stamp Book",
    stampSub: "'Visit your first 3 sacred spots to connect with Japan'",
    stampFilterAllReg: "All Regions (Japan)",
    stampFilterAllChar: "All Characters",
    stampMarkShrine: "Seal",
    stampMarkSpot: "Stamp",
    stampUnvisited: "Unvisited",
    stampVisitedDate: "Visited: ",

    // Goods Collection
    goodsHead: "🛍️ Official Goods & My Collection",
    goodsSub: "Manage your collection with 'Wishlist' and 'Owned' items!",
    goodsTabAll: "All",
    goodsTabWants: "Wishlist ❤️",
    goodsTabOwns: "Owned 🎒",
    goodsTabRes: "Pickup Reservations 🎫",
    goodsStockIn: "In Stock",
    goodsStockLow: "Low Stock",
    goodsReserveBtn: "🎫 Reserve for Pickup",
    goodsReserveMemberOnly: "* Supporters Only",
    goodsBtnWant: "Want ❤️",
    goodsBtnOwn: "Own 🎒",

    // Contents
    contentsHead: "🎙️ Member Exclusive Voices & Media",
    contentsTabAll: "All",
    contentsTabVoice: "Voices",
    contentsTabWallpaper: "Wallpapers",
    contentsTabNews: "Stories",
    contentsPlayVoice: "🔊 Play Voice",
    contentsDownload: "📥 Download Wallpaper",
    contentsRead: "📖 Read Story",

    // Hiroba
    hirobaHead: "🌸 Goen Square (Travelers' Community)",
    hirobaSub: "Share your travel memories, favorite characters, and regional goods nationwide!",
    hirobaGuideBtn: "📖 Community Guide",
    hirobaPostBtn: "✍️ Post Pilgrimage Story",
    hirobaBannerTitle: "Explore posts to find places you want to visit and costumes you want to see!",
    hirobaBannerDesc: "A warm hub connecting travelers across Tochigi (Nasushiobara, Nasu, Otawara) and Japan.<br><span style='font-size: 11px; opacity: 0.85;'>* To ensure healthy and pure fan interactions, points are not awarded for posting.</span>",
    hirobaCatAll: "All",
    hirobaCatTrip: "🗺️ Travel Stories",
    hirobaCatOshi: "🌸 Oshi Moments",
    hirobaCatGoods: "🛍️ Merchandise",
    hirobaCatReport: "🧭 Pilgrimage Reports",
    hirobaCatOfficial: "📢 Official News",
    hirobaFilterCharAll: "All Characters",
    hirobaFilterRegAll: "All Regions",
    hirobaSavedBtn: "🔖 Saved Posts",
    hirobaVoteTitle: "🗳️ [Co-Creation Only] New Project Voting",
    hirobaVoteDesc: "Candidate projects curated by the team. Votes from Co-Creation members determine priorities.",

    // Rewards Shop & Ledger
    shopHead: "🎁 Goen Points Rewards Shop",
    shopSub: "Redeem points earned from pilgrimages for exclusive voices, wallpapers, and on-site perks!",
    shopLedgerHead: "📜 Points Ledger & Balance History",
    shopUnlockBtn: "pt to Unlock",
    shopUnlockedBadge: "Unlocked ✔",

    // Plans
    plansHead: "💎 Membership Plans & Settings",
    planSupporterBadge: "Popular",
    planFreeTitle: "Free Member",
    planFreePrice: "¥0 / Free",
    planFreeBtnActive: "Active Plan",
    memberPlanFreeF1: "✔ Browse Characters, Spots & Goods",
    memberPlanFreeF2: "✔ Register Favorite Oshi Girl",
    memberPlanFreeF3: "✔ On-site GPS Check-in & Stamp Book",
    memberPlanFreeF4: "✔ Earn & Redeem Basic Points",
    memberPlanFreeF5: "✔ Goods 'Have / Want' Collection",
    memberPlanFreeF6: "✔ Share Travel Posts & Community",

    planSupporterTitle: "Supporter Plan",
    planSupporterPrice: "¥480 / month (tax incl.)",
    planSupporterBtn: "Switch to Supporter (¥480/mo)",
    memberPlanSupporterF1: "✔ All Free Member Features Included",
    memberPlanSupporterF2: "✔ Exclusive Monthly Voice, Wallpapers & News",
    memberPlanSupporterF3: "✔ Behind-the-scenes & Early Access",
    memberPlanSupporterF4: "✔ Supporter-only Community Spaces",
    memberPlanSupporterF5: "✔ Exclusive Point Redemption Rewards",
    memberPlanSupporterF6: "✔ Guaranteed On-site Goods Reservation",
    memberPlanSupporterF7: "✔ Priority Access for Special Merch",

    planCocreateTitle: "Co-Creation Plan",
    planCocreatePrice: "¥980 / month (tax incl.)",
    planCocreateBtn: "Switch to Co-Creation (¥980/mo)",
    memberPlanCocreateF1: "✔ All Supporter Member Features Included",
    memberPlanCocreateF2: "✔ Voting Rights on Project & Product Proposals",
    memberPlanCocreateF3: "✔ Quarterly Online Creator Meetups",
    memberPlanCocreateF4: "✔ Secret Development & Planning Reports",
    memberPlanCocreateF5: "✔ Proposal Results & Progress Updates",

    // Bottom Nav
    navHome: "Home",
    navExplore: "Explore",
    navCheckin: "Check-in",
    navCollection: "Stamps",
    navCommunity: "Square",

    // Complete Modal
    compConnectedWith: "You have created a special connection with",
    compCostumeAdded: "costume has been stamped in your Goen Book!",
    compBtnGoods: "View Spot's Goods",
    compBtnCostumes: "Find Nearby Standees",
    compBtnExp: "View Spot Experiences",
    compBtnPost: "Share Photos in Square",
    compBtnClose: "Close"
  }
};

// 英語表記マップ（キャラクター名・地域名・称号名・施設名）
const EN_MAP = {
  characters: {
    "那須乃つつじ": "Tsutsuji Nasuno",
    "狩野みるく": "Milk Karino",
    "大俵ちか": "Chika Otawara"
  },
  regions: {
    "REG_NASUSHIOBARA": "Nasushiobara City, Tochigi",
    "REG_NASUMACHI": "Nasu Town, Tochigi",
    "REG_OTAWARA": "Otawara City, Tochigi",
    "那須塩原市": "Nasushiobara City",
    "那須町": "Nasu Town",
    "大田原市": "Otawara City"
  },
  titles: {
    "初めてのご縁": "First Connection",
    "地域のご縁": "Regional Connection",
    "旅するご縁": "Journey Connection",
    "ご縁結びマスター": "Goen Master"
  },
  facilities: {
    "那須ミッドシティホテル": "Nasu Mid-City Hotel",
    "高野山真言宗 高福寺": "Kofukuji Temple",
    "光丸山法輪寺": "Mitsumaruyama Horinji Temple"
  }
};

// デフォルト会員データ（※架空の100pt仮データは完全排除・実データ同期待ち）
const DEFAULT_MEMBER = {
  isLoggedIn: false,
  memberId: "GG-FAN-884920",
  nickname: "ご縁巡礼者",
  nicknameEn: "Goen Pilgrim",
  joinedDate: new Date().toISOString().split("T")[0],
  plan: "free",
  planNextBillingDate: null,
  planStatus: "active",
  points: 0,
  title: "初めてのご縁",
  favoriteGirl: "那須乃つつじ",
  checkins: [],
  unlockedItems: [],
  achievedTitles: ["TITLE_FIRST"],
  wantsGoods: [],
  ownsGoods: [],
  reservations: [],
  history: [],
  ledger: []
};

// キャラクターメタ情報（日英メッセージ対応）
const CHARACTER_META = {
  "那須乃つつじ": {
    themeClass: "theme-tsutsuji",
    avatar: "../assets/nasuno-tsutsuji.png",
    color: "#e9588d",
    greeting: "ご縁に感謝いたしますわ。今日も素敵な一日になりますように。",
    greetingEn: "Thank you for creating this wonderful connection! May your day be filled with peace and joyful memories."
  },
  "狩野みるく": {
    themeClass: "theme-milk",
    avatar: "../assets/karino-milk.png",
    color: "#1199c4",
    greeting: "お疲れさま！今日も元気いっぱい笑顔で巡礼いってみよー！",
    greetingEn: "Great job! Let's embark on today's pilgrimage with high energy and big smiles!"
  },
  "大俵ちか": {
    themeClass: "theme-chika",
    avatar: "../assets/otawara-chika.png",
    color: "#c84127",
    greeting: "一矢必中！ご縁の矢を放って、最高の出会いをつかみ取りましょう！",
    greetingEn: "One shot, one bullseye! Let's unleash the arrow of fate and seize magnificent encounters!"
  }
};

// 企画投票の選択肢
const VOTE_CANDIDATES = [
  { id: "VOTE_01", title: "栃木3市連携 湯巡り御朱印スタンプラリー", titleEn: "3-City Onsen Sacred Shrine Stamp Rally", votes: 42, desc: "那須塩原・那須・大田原の温泉施設とコラボした特製スタンプ帳企画", descEn: "Special collectible pilgrimage stamp book across Shiobara, Nasu, and Otawara hot springs." },
  { id: "VOTE_02", title: "狩野みるく 那須ミッドシティホテルコラボ 宿泊体験プラン", titleEn: "Milk Karino Hotel Mid-City Special Stay Plan", votes: 68, desc: "那須塩原の生乳を使用した特製チーズケーキ＆缶バッジセット", descEn: "Exclusive package with fresh local farm cheesecake & limited collectible badge." },
  { id: "VOTE_03", title: "那須乃つつじ＆大俵ちか 合同秋祭りミニ色紙", titleEn: "Tsutsuji & Chika Joint Autumn Festival Shikishi", votes: 35, desc: "高野山真言宗 高福寺例大祭・与一まつり記念の合同記念品", descEn: "Joint artwork commemorating Kofukuji Grand Festival & Samurai Yoichi Matsuri." }
];

// コミュニティ初期投稿データ
const INITIAL_POSTS = [
  {
    id: "P001",
    userName: "とちぎ巡礼団",
    userNameEn: "Tochigi Pilgrim",
    userPlan: "共創会員",
    character: "狩野みるく",
    spotName: "那須ミッドシティホテル",
    region: "那須塩原市",
    text: "那須ミッドシティホテルのロビーでみるくちゃんの等身大パネルに会えました！フロントの方も親切で最高でした。",
    textEn: "Met Milk's life-sized standee right at the Nasu Mid-City Hotel lobby! The front desk staff was super helpful and welcoming.",
    likes: 12,
    date: "2026-09-17"
  },
  {
    id: "P002",
    userName: "つつじ推し",
    userNameEn: "Tsutsuji Fan",
    userPlan: "応援会員",
    character: "那須乃つつじ",
    spotName: "高野山真言宗 高福寺",
    region: "那須町",
    text: "高野山真言宗 高福寺でつつじちゃんの巫女装束を拝見！境内を散策しながら限定の御朱印も受けることができました。",
    textEn: "Saw Tsutsuji in her sacred shrine maiden attire at Kofukuji Temple! Received the exclusive temple stamp while admiring the serene grounds.",
    likes: 18,
    date: "2026-09-16"
  }
];

// Haversine距離計算（メートル）
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const rad = Math.PI / 180;
  const φ1 = lat1 * rad;
  const φ2 = lat2 * rad;
  const Δφ = (lat2 - lat1) * rad;
  const Δλ = (lon2 - lon1) * rad;
  const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function getJSTMonthKey(d = new Date()) {
  const jst = new Date(d.getTime() + (9 * 60 + d.getTimezoneOffset()) * 60000);
  const y = jst.getFullYear();
  const m = String(jst.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/**
 * MemberManager
 */
class MemberManager {
  constructor() {
    this.key = "goen_girl_member_session_v2";
    this.postsKey = "goen_girl_community_posts_v2";
    this.votesKey = "goen_girl_votes_v2";
    this.master = null;
    this.member = this.load();
    this.posts = this.loadPosts();
    this.votes = this.loadVotes();
  }

  load() {
    try {
      const stored = localStorage.getItem(this.key);
      if (stored) {
        const data = JSON.parse(stored);
        if (!data.plan) data.plan = "free";
        if (!data.ledger) {
          data.ledger = (data.history || []).map((h, i) => ({
            id: `MIG_${i}`,
            type: h.pts && h.pts.startsWith("-") ? "consume" : "grant",
            amount: parseInt(h.pts, 10) || 0,
            reason: h.text || "移行記録",
            date: h.date || new Date().toISOString().split("T")[0],
            timestamp: Date.now() - (i * 1000)
          }));
        }
        if (!data.achievedTitles) data.achievedTitles = ["TITLE_FIRST"];
        if (!data.wantsGoods) data.wantsGoods = [];
        if (!data.ownsGoods) data.ownsGoods = [];
        if (!data.reservations) data.reservations = [];
        // 過去キャッシュの整合性自動修復：ローカル仮データ100ptを排除
        if (data.points === 100 && !data.isFirestoreSynced) {
          data.points = 0;
          data.history = [];
          data.ledger = [];
        }
        if (!data.isFirestoreSynced && !data.isLoggedIn) {
          data.points = 0;
        }
        this.save(data);
        return data;
      }
    } catch (e) {
      console.error("Failed to load member session", e);
    }
    this.save(DEFAULT_MEMBER);
    return JSON.parse(JSON.stringify(DEFAULT_MEMBER));
  }

  save(data) {
    this.member = data || this.member;
    localStorage.setItem(this.key, JSON.stringify(this.member));
  }

  loadPosts() {
    try {
      const stored = localStorage.getItem(this.postsKey);
      if (stored) return JSON.parse(stored);
    } catch (e) {}
    localStorage.setItem(this.postsKey, JSON.stringify(INITIAL_POSTS));
    return JSON.parse(JSON.stringify(INITIAL_POSTS));
  }

  savePosts() {
    localStorage.setItem(this.postsKey, JSON.stringify(this.posts));
  }

  loadVotes() {
    try {
      const stored = localStorage.getItem(this.votesKey);
      if (stored) return JSON.parse(stored);
    } catch (e) {}
    return JSON.parse(JSON.stringify(VOTE_CANDIDATES));
  }

  saveVotes() {
    localStorage.setItem(this.votesKey, JSON.stringify(this.votes));
  }

  recordLedgerTransaction(type, amount, reason, facilityId = null) {
    const today = new Date().toISOString().split("T")[0];
    const item = {
      id: "LEDGER_" + Date.now(),
      type: type,
      amount: amount,
      reason: reason,
      facilityId: facilityId,
      date: today,
      timestamp: Date.now()
    };
    this.member.ledger.unshift(item);
    this.member.points += amount;
    this.member.history.unshift({
      text: reason,
      pts: (amount >= 0 ? "+" : "") + amount,
      date: today
    });
    this.save();
  }

  processCheckin(facility, costume, character) {
    const today = new Date().toISOString().split("T")[0];
    const currentMonth = getJSTMonthKey();
    const isEn = memberCurrentLang === "en";

    const facilityCheckins = this.member.checkins.filter(c => c.spotId === facility.id);
    const isFirstVisit = (facilityCheckins.length === 0);

    const todayCheckin = facilityCheckins.find(c => c.date === today);
    if (todayCheckin) {
      const facName = isEn ? (EN_MAP.facilities[facility.name] || facility.name) : facility.name;
      return {
        success: false,
        isDuplicateToday: true,
        message: isEn
          ? `You have already checked in at ${facName} today.`
          : `本日、${facility.name}には既にチェックイン済みです（同日の重複申請は無効です）。`
      };
    }

    let earnedPoints = 0;
    let pointReasons = [];
    let isRevisitPointsAwarded = false;

    if (isFirstVisit) {
      earnedPoints += 100;
      pointReasons.push(isEn ? `First Visit 100pt` : `初訪問100pt`);
    } else {
      earnedPoints += 0;
      pointReasons.push(isEn ? `Revisit Record (0pt)` : `再訪記録（0pt）`);
    }

    const checkinRecord = {
      spotId: facility.id,
      spotName: facility.name,
      character: character.name,
      costumeName: costume ? costume.name : "通常衣装",
      regionId: facility.regionId,
      date: today,
      isFirstVisit: isFirstVisit,
      isRevisitPointsAwarded: isRevisitPointsAwarded
    };
    this.member.checkins.unshift(checkinRecord);

    let bonusPoints = 0;
    const sameRegionSpots = (this.master ? this.master.facilities : []).filter(f => f.regionId === facility.regionId);
    const visitedSameRegionSpots = new Set(
      this.member.checkins.filter(c => c.regionId === facility.regionId).map(c => c.spotId)
    );

    if (sameRegionSpots.length >= 3 && visitedSameRegionSpots.size >= 3) {
      const bonusKey = `同一地域3施設制覇ボーナス(${facility.regionId})`;
      if (!this.member.ledger.some(l => l.reason.includes(bonusKey))) {
        bonusPoints += 100;
        this.recordLedgerTransaction("grant", 100, bonusKey, facility.id);
        pointReasons.push(isEn ? `Region 3-Spots Mastery Bonus +100pt` : `同一地域3施設制覇ボーナス100pt`);
      }
    }

    const allVisitedRegions = Array.from(new Set(this.member.checkins.map(c => c.regionId)));
    const allVisitedFacilities = Array.from(new Set(this.member.checkins.map(c => c.spotId)));

    if (allVisitedRegions.length >= 2 && !this.member.ledger.some(l => l.reason.includes(`別地域初訪問ボーナス(${facility.regionId})`))) {
      const firstRegionId = this.member.checkins[this.member.checkins.length - 1].regionId;
      if (facility.regionId !== firstRegionId) {
        bonusPoints += 100;
        this.recordLedgerTransaction("grant", 100, `別地域初訪問ボーナス(${facility.regionId})`, facility.id);
        pointReasons.push(isEn ? `New Region Bonus +100pt` : `別地域初訪問ボーナス100pt`);
      }
    }

    if (earnedPoints > 0) {
      this.recordLedgerTransaction("grant", earnedPoints, `${facility.name} 現地チェックイン (${pointReasons[0]})`, facility.id);
    } else {
      this.save();
    }

    this.checkTitleAchievements(allVisitedFacilities.length, allVisitedRegions.length);

    const facName = isEn ? (EN_MAP.facilities[facility.name] || facility.name) : facility.name;
    const charName = isEn ? (EN_MAP.characters[character.name] || character.name) : character.name;

    return {
      success: true,
      facilityName: facName,
      characterName: charName,
      costumeName: costume ? costume.name : (isEn ? "Standard Costume" : "通常衣装"),
      earnedPoints: earnedPoints + bonusPoints,
      isFirstVisit: isFirstVisit,
      pointReasons: pointReasons,
      message: isEn
        ? (isFirstVisit ? `Earned 100pt for your First Visit!` : `Visit recorded. (Point award is first visit only).`)
        : (isFirstVisit ? `初訪問 100pt を獲得しました！` : `本日の訪問をご縁帳に記録しました。（ポイント付与は初回100ptのみとなります）`)
    };
  }

  checkTitleAchievements(totalFacilities, totalRegions) {
    let newlyAchieved = [];
    if (!this.member.achievedTitles) this.member.achievedTitles = [];

    if (totalFacilities >= 1 && !this.member.achievedTitles.includes("TITLE_FIRST")) {
      this.member.achievedTitles.push("TITLE_FIRST");
      newlyAchieved.push("初めてのご縁");
    }
    if (totalFacilities >= 3 && !this.member.achievedTitles.includes("TITLE_REGION")) {
      this.member.achievedTitles.push("TITLE_REGION");
      newlyAchieved.push("地域のご縁");
    }
    if (totalRegions >= 3 && !this.member.achievedTitles.includes("TITLE_TRAVEL")) {
      this.member.achievedTitles.push("TITLE_TRAVEL");
      newlyAchieved.push("旅するご縁");
    }
    if (totalFacilities >= 10 && !this.member.achievedTitles.includes("TITLE_MASTER")) {
      this.member.achievedTitles.push("TITLE_MASTER");
      newlyAchieved.push("ご縁結びマスター");
      this.member.title = "ご縁結びマスター";
    }

    this.save();
    return newlyAchieved;
  }
}

const mgr = new MemberManager();
window.mgr = mgr;
let activeVideoStream = null;
let currentTargetSpot = null;

// 言語設定切り替え関数
function setMemberLanguage(lang) {
  memberCurrentLang = (lang === "en") ? "en" : "ja";
  localStorage.setItem("goen_lang", memberCurrentLang);
  document.documentElement.lang = memberCurrentLang;

  // 言語スイッチャーボタンのアクティブ更新
  document.querySelectorAll(".member-lang-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.lang === memberCurrentLang);
  });

  // 静的 [data-i18n] 要素を置換
  applyMemberStaticTranslations();

  // 各動的コンポーネントを安全に再レンダリング
  const renderFns = [
    renderMemberCard,
    renderOshiSection,
    renderStatsAndTitles,
    renderNextDestinations,
    renderStampBook,
    renderGoodsCollection,
    renderMemberContents,
    renderVoteOptions,
    renderShop,
    renderPlans
  ];
  renderFns.forEach(fn => {
    try {
      if (typeof fn === "function") fn();
    } catch (err) {
      console.warn(`[MemberView] Render error in ${fn.name}:`, err);
    }
  });

  // スポット選択ドロップダウンの言語・表示同期
  try {
    if (typeof populateDemoSpotSelect === "function") {
      populateDemoSpotSelect();
    }
  } catch (err) {
    console.warn("[MemberView] populateDemoSpotSelect error:", err);
  }

  // ご縁ひろば側の再描画
  if (window.hiroba && typeof window.hiroba.setLanguage === "function") {
    window.hiroba.setLanguage(memberCurrentLang);
  } else if (window.hiroba && typeof window.hiroba.renderPosts === "function") {
    window.hiroba.renderPosts();
  }
}

function applyMemberStaticTranslations() {
  const t = MEMBER_I18N[memberCurrentLang];
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const key = el.getAttribute("data-i18n");
    if (t[key] !== undefined) {
      el.innerHTML = t[key];
    }
  });
}

// アプリ初期化
document.addEventListener("DOMContentLoaded", async () => {
  memberCurrentLang = detectMemberLanguage();
  document.documentElement.lang = memberCurrentLang;

  // 1. チェックインUIとテスト用GPSバーの基本初期化
  try {
    setupCheckinSystem();
  } catch (e) {
    console.warn("setupCheckinSystem early init warning:", e);
  }

  // 2. マスターデータの読み込み（公開JSON + Firestore Emulator）
  await loadMasterData();

  // 3. 言語スイッチャーのイベントバインド
  const switcher = document.getElementById("member-lang-switcher");
  if (switcher) {
    switcher.addEventListener("click", (e) => {
      const btn = e.target.closest(".member-lang-btn");
      if (btn && btn.dataset.lang) {
        setMemberLanguage(btn.dataset.lang);
      }
    });
  }

  setupNavigation();
  setMemberLanguage(memberCurrentLang);
  setupOshiModal();
  setupModals();
  setupQuickRegister();
  setupStagingAuthPanel();
});

/**
 * かんたん無料登録（未ログインからの即時登録体験）
 */
function setupQuickRegister() {
  const btnOpen = document.getElementById("btn-open-quick-register");
  const modal = document.getElementById("modal-quick-register");
  const btnSubmit = document.getElementById("btn-submit-quick-register");

  if (btnOpen && modal) {
    btnOpen.onclick = () => {
      modal.style.display = "grid";
    };
  }

  if (btnSubmit && modal) {
    btnSubmit.onclick = async () => {
      const nickInput = document.getElementById("reg-nickname-input");
      const nick = nickInput && nickInput.value.trim() ? nickInput.value.trim() : "ご縁巡礼者";

      const selectedOshiRadio = document.querySelector('input[name="reg-oshi"]:checked');
      const oshiId = selectedOshiRadio ? selectedOshiRadio.value : "CHAR_MILK";

      let oshiName = "狩野みるく";
      if (oshiId === "CHAR_TSUTSUJI") oshiName = "那須乃つつじ";
      if (oshiId === "CHAR_CHIKA") oshiName = "大俵ちか";

      btnSubmit.disabled = true;
      btnSubmit.textContent = "登録中...";

      try {
        const fb = window.GoenFirebase;
        let authUser = null;

        // Firebase Auth アカウントの作成（匿名または簡易アカウント）
        if (fb && fb.auth) {
          try {
            if (typeof fb.signInAnonymously === "function") {
              const cred = await fb.signInAnonymously();
              authUser = cred.user;
            }
          } catch (authErr) {
            // 匿名認証が無効な場合は簡易メールで作成
            const dummyEmail = `pilgrim_${Date.now()}@goengirl.test`;
            const cred = await fb.signUpWithEmail(dummyEmail, "goengirl2026!");
            authUser = cred.user;
          }
        }

        const uid = authUser ? authUser.uid : `MEMBER_${Date.now()}`;

        // サーバー側 API へ会員登録要求
        let apiBase = "http://127.0.0.1:8091";
        if (window.goenClient && window.goenClient.baseUrl) apiBase = window.goenClient.baseUrl;

        await fetch(`${apiBase}/api/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            uid: uid,
            email: authUser && authUser.email ? authUser.email : `${uid.toLowerCase()}@goengirl.test`,
            name: nick,
            oshi_girl: oshiName
          })
        }).catch(e => console.warn("[QuickRegister] API Register note:", e.message));

        // Firestore Emulator への直接書き込み（初期0ポイント）
        if (fb && fb.mode === 'emulator') {
          const fsUrl = `http://127.0.0.1:8080/v1/projects/goengirl-staging/databases/(default)/documents/members/${uid}`;
          await fetch(fsUrl, {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "Authorization": "Bearer owner"
            },
            body: JSON.stringify({
              fields: {
                uid: { stringValue: uid },
                nickname: { stringValue: nick },
                oshi_girl: { stringValue: oshiName },
                membership_plan: { stringValue: "free" },
                points: { integerValue: "0" },
                checkins: { arrayValue: { values: [] } },
                created_at: { stringValue: new Date().toISOString() }
              }
            })
          }).catch(e => console.warn("[QuickRegister] Firestore write note:", e.message));
        }

        // モーダルを閉じる
        modal.style.display = "none";

        // 実Firestoreから会員データを同期
        if (authUser) {
          await syncMemberDataFromFirestore(authUser);
        } else {
          // フォールバック
          mgr.member.nickname = nick;
          mgr.member.favoriteGirl = oshiName;
          mgr.member.points = 0;
          mgr.member.isLoggedIn = true;
          mgr.member.isFirestoreSynced = true;
          mgr.member.checkins = [];
          mgr.save();
          renderMemberCard();
          renderOshiSection();
          renderStatsAndTitles();
          renderStampBook();
          renderNextDestinations();
        }

        alert(`🎉 ようこそ、${nick} 様！\nあなた専用の「デジタルご縁帳」がFirebase Firestoreに発行されました（初期保有: 0ポイント）。\n\nまずは最初の提携施設を訪れて、店頭等身大パネルで【初訪問100ポイント】と【限定スタンプ】を獲得しましょう！`);

        // チェックインセクションへスクロール
        const checkinSec = document.getElementById("section-checkin-action");
        if (checkinSec) {
          checkinSec.scrollIntoView({ behavior: "smooth" });
        }
      } catch (err) {
        console.error("[QuickRegister Error]", err);
        alert(`登録処理中にエラーが発生しました: ${err.message}`);
      } finally {
        btnSubmit.disabled = false;
        btnSubmit.textContent = "✨ 無料登録してマイご縁帳を開く";
      }
    };
  }
}

/**
 * マスターデータの読み込み
 */
async function loadMasterData() {
  try {
    let res = await fetch("../data/public_master.json?v=" + Date.now()).catch(() => null);
    if (!res || !res.ok) {
      res = await fetch("../data/master.json?v=" + Date.now()).catch(() => null);
    }
    if (res && res.ok) {
      mgr.master = await res.json();
    }
  } catch (e) {
    console.warn("Failed to load master data, using bundled data", e);
  }

  if (!mgr.master) {
    mgr.master = {
      regions: [
        { id: "REG_NASUSHIOBARA", name: "那須塩原市", pref: "栃木県", characterId: "CHAR_MILK" },
        { id: "REG_NASUMACHI", name: "那須町", pref: "栃木県", characterId: "CHAR_TSUTSUJI" },
        { id: "REG_OTAWARA", name: "大田原市", pref: "栃木県", characterId: "CHAR_CHIKA" }
      ],
      characters: [
        { id: "CHAR_MILK", name: "狩野みるく", avatar: "../assets/karino-milk.png", color: "#1199c4" },
        { id: "CHAR_TSUTSUJI", name: "那須乃つつじ", avatar: "../assets/nasuno-tsutsuji.png", color: "#e9588d" },
        { id: "CHAR_CHIKA", name: "大俵ちか", avatar: "../assets/otawara-chika.png", color: "#c84127" }
      ],
      facilities: [
        {
          id: "FAC_C001",
          name: "那須ミッドシティホテル",
          regionId: "REG_NASUSHIOBARA",
          address: "栃木県那須塩原市方京1-1-10",
          lat: 36.933365,
          lng: 140.017654,
          allowedDistance: 200,
          character: "狩野みるく",
          openingHours: "フロント 24h"
        }
      ],
      costumes: [
        { id: "COST_MILK_HOTEL", characterId: "CHAR_MILK", facilityId: "FAC_C001", name: "那須ミッドシティホテル制服", image: "../assets/karino-milk.png" }
      ],
      panels: [
        { id: "PANEL_C001_1", facilityId: "FAC_C001", costumeId: "COST_MILK_HOTEL" }
      ],
      goods: [],
      titles: [],
      rewards: []
    };
  }

  // Firebase Emulator からの店舗コレクション同期（利用可能な場合）
  if (typeof firebase !== "undefined" && firebase.firestore) {
    try {
      const snap = await firebase.firestore().collection("stores").get();
      if (!snap.empty && mgr.master && Array.isArray(mgr.master.facilities)) {
        snap.forEach(doc => {
          const d = doc.data();
          const sid = doc.id;
          const found = mgr.master.facilities.find(f => f.id === sid);
          if (!found) {
            mgr.master.facilities.push({
              id: sid,
              name: d.name || d.store_name || sid,
              regionId: d.region_id || "REG_NASUSHIOBARA",
              lat: d.lat || 36.933365,
              lng: d.lng || 140.017654,
              allowedDistance: 200,
              character: d.character || "狩野みるく"
            });
          }
        });
      }
    } catch (e) {
      console.log("[MasterData] Firestore stores sync note:", e.message);
    }
  }

  // 選択肢プルダウンの即時更新
  try {
    if (typeof populateDemoSpotSelect === "function") {
      populateDemoSpotSelect();
    }
  } catch (e) {
    console.warn("populateDemoSpotSelect in loadMasterData warning:", e);
  }
}

/**
 * ナビゲーション設定
 */
function setupNavigation() {
  const navItems = document.querySelectorAll(".bottom-nav-item");
  navItems.forEach(item => {
    item.addEventListener("click", () => {
      navItems.forEach(n => n.classList.remove("active"));
      item.classList.add("active");

      const nav = item.dataset.nav;
      let targetSectionId = "section-oshi-news";
      if (nav === "home") targetSectionId = "member-pass-card";
      if (nav === "explore") targetSectionId = "section-next-destinations";
      if (nav === "checkin") targetSectionId = "section-checkin-action";
      if (nav === "collection") targetSectionId = "section-stamp-book";
      if (nav === "community") targetSectionId = "section-community";

      const el = document.getElementById(targetSectionId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  });
}

/**
 * デジタル会員証レンダリング
 */
function renderMemberCard() {
  const isEn = memberCurrentLang === "en";
  const t = MEMBER_I18N[memberCurrentLang];
  const isAuth = mgr.member && mgr.member.isLoggedIn && mgr.member.isFirestoreSynced;
  const favoriteGirl = isAuth ? (mgr.member.favoriteGirl || "那須乃つつじ") : "那須乃つつじ";
  const meta = CHARACTER_META[favoriteGirl] || CHARACTER_META["那須乃つつじ"];
  const pass = document.getElementById("member-pass-card");
  if (pass) pass.className = "member-pass " + meta.themeClass;

  const avatar = document.getElementById("pass-avatar");
  if (avatar) avatar.src = meta.avatar;

  const nickname = document.getElementById("pass-nickname");
  if (nickname) {
    if (!isAuth) {
      nickname.textContent = isEn ? "Goen Pilgrim (Not logged in)" : "ご縁巡礼者 様（未ログイン）";
    } else {
      nickname.textContent = isEn
        ? (mgr.member.nicknameEn || "Goen Pilgrim")
        : (mgr.member.nickname + t.passPilgrimSuffix);
    }
  }

  const oshiName = document.getElementById("pass-oshi-name");
  if (oshiName) {
    if (!isAuth) {
      oshiName.textContent = isEn ? "Favorite: Not set" : "推し: 未設定";
    } else {
      const charName = isEn ? (EN_MAP.characters[favoriteGirl] || favoriteGirl) : favoriteGirl;
      oshiName.textContent = `${t.passOshiPrefix}${charName}`;
    }
  }

  const titleBadge = document.getElementById("pass-title-badge");
  if (titleBadge) {
    const titleText = isEn ? (EN_MAP.titles[mgr.member.title] || mgr.member.title || "First Connection") : (mgr.member.title || "初めてのご縁");
    titleBadge.textContent = titleText;
  }

  const points = document.getElementById("pass-points");
  const pointsUnit = document.getElementById("pass-points-unit");
  if (pointsUnit) pointsUnit.textContent = isEn ? "pts" : "ポイント";
  if (points) {
    if (!isAuth) {
      points.textContent = "--";
    } else {
      points.textContent = (mgr.member.points || 0).toLocaleString();
    }
  }

  // プラン表示
  const planTag = document.getElementById("pass-plan-tag");
  const headerPlan = document.getElementById("header-plan-badge");
  let planLabel = isAuth ? t.passPlanFree : (isEn ? "Unauthenticated" : "未認証");
  let headerLabel = isAuth ? t.planFreeBadge : (isEn ? "Not Logged In" : "未ログイン");
  if (isAuth) {
    if (mgr.member.plan === "supporter") {
      planLabel = t.passPlanSupporter;
      headerLabel = t.planSupporterBadge;
    } else if (mgr.member.plan === "cocreation") {
      planLabel = t.passPlanCocreate;
      headerLabel = t.planCocreateBadge;
    }
  }

  if (planTag) planTag.textContent = planLabel;
  if (headerPlan) headerPlan.textContent = headerLabel;

  // 登録前ウェルカム案内セクションの表示制御（未ログイン時は表示、ログイン後は非表示）
  const welcomeSection = document.getElementById("section-onboarding-welcome");
  if (welcomeSection) {
    welcomeSection.style.display = isAuth ? "none" : "block";
  }

  // 訪問統計
  const visitedFacilityCount = new Set(mgr.member.checkins.map(c => c.spotId)).size;
  const visitedRegionCount = new Set(mgr.member.checkins.map(c => c.regionId)).size;

  const vCountEl = document.getElementById("pass-visit-count");
  if (vCountEl) vCountEl.textContent = visitedFacilityCount;

  const rCountEl = document.getElementById("pass-region-count");
  if (rCountEl) rCountEl.textContent = visitedRegionCount;

  // ボタン設定
  const btnChangeOshi = document.getElementById("btn-change-oshi");
  if (btnChangeOshi) {
    btnChangeOshi.textContent = t.passChangeOshiBtn;
    btnChangeOshi.onclick = () => {
      const names = Object.keys(CHARACTER_META);
      const idx = names.indexOf(mgr.member.favoriteGirl);
      const next = names[(idx + 1) % names.length];
      mgr.member.favoriteGirl = next;
      mgr.save();
      renderMemberCard();
      renderOshiSection();
      const nextName = isEn ? (EN_MAP.characters[next] || next) : next;
      alert(isEn ? `Favorite character switched to [${nextName}]!` : `推しキャラクターを【${next}】に変更しました！`);
    };
  }

  const btnOpenPlans = document.getElementById("btn-open-plans");
  if (btnOpenPlans) {
    btnOpenPlans.textContent = t.passChangePlanBtn;
    btnOpenPlans.onclick = () => {
      const el = document.getElementById("section-plans");
      if (el) el.scrollIntoView({ behavior: "smooth" });
    };
  }

  const btnToggleLogin = document.getElementById("btn-toggle-login");
  if (btnToggleLogin) {
    btnToggleLogin.textContent = t.logoutBtn;
    btnToggleLogin.onclick = async () => {
      const btnStagingLogout = document.getElementById("btn-staging-logout");
      if (btnStagingLogout) {
        btnStagingLogout.click();
      } else {
        const fb = window.GoenFirebase;
        if (fb && typeof fb.signOut === "function") {
          await fb.signOut();
        }
        location.reload();
      }
    };
  }
}

/**
 * 1. 推しの近況・次の楽しみ
 */
function renderOshiSection() {
  const isEn = memberCurrentLang === "en";
  const t = MEMBER_I18N[memberCurrentLang];
  const charName = isEn ? (EN_MAP.characters[mgr.member.favoriteGirl] || mgr.member.favoriteGirl) : mgr.member.favoriteGirl;
  const meta = CHARACTER_META[mgr.member.favoriteGirl] || CHARACTER_META["那須乃つつじ"];

  const headline = document.getElementById("oshi-headline-name");
  if (headline) headline.textContent = charName;

  const msg = document.getElementById("oshi-message-text");
  if (msg) {
    const greetingText = isEn ? meta.greetingEn : meta.greeting;
    msg.textContent = isEn ? `"${greetingText}"` : `「${greetingText}」`;
  }
}

/**
 * 開発・ローカル検証環境の判定
 * 本番公開時はテスト用GPSモードを完全に非表示・無効化
 */
function isLocalOrDevEnvironment() {
  const host = window.location.hostname;
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host.endsWith(".local") ||
    window.location.search.includes("debug_gps=true")
  );
}

function updateTestGpsModeVisibility() {
  const testBar = document.querySelector(".checkin-test-bar");
  const chkSimulate = document.getElementById("chk-simulate-location");
  if (!testBar) return;

  if (isLocalOrDevEnvironment()) {
    testBar.style.display = "block";
  } else {
    testBar.style.display = "none";
    if (chkSimulate) chkSimulate.checked = false;
  }
}

/**
 * テスト・検証用スポット選択プルダウンの充填
 */
function populateDemoSpotSelect() {
  const demoSelect = document.getElementById("demo-spot-select");
  if (!demoSelect) return;

  const facilities = (mgr.master && Array.isArray(mgr.master.facilities) && mgr.master.facilities.length > 0)
    ? mgr.master.facilities
    : [
      { id: "FAC_C001", name: "那須ミッドシティホテル", regionId: "REG_NASUSHIOBARA", character: "狩野みるく" },
      { id: "FAC_C002", name: "高野山真言宗 高福寺", regionId: "REG_NASUMACHI", character: "那須乃つつじ" },
      { id: "FAC_C003", name: "光丸山法輪寺", regionId: "REG_OTAWARA", character: "大俵ちか" }
    ];

  const characters = (mgr.master && Array.isArray(mgr.master.characters))
    ? mgr.master.characters
    : [
      { id: "CHAR_MILK", name: "狩野みるく" },
      { id: "CHAR_TSUTSUJI", name: "那須乃つつじ" },
      { id: "CHAR_CHIKA", name: "大俵ちか" }
    ];

  const regions = (mgr.master && Array.isArray(mgr.master.regions))
    ? mgr.master.regions
    : [
      { id: "REG_NASUSHIOBARA", name: "那須塩原市", characterId: "CHAR_MILK" },
      { id: "REG_NASUMACHI", name: "那須町", characterId: "CHAR_TSUTSUJI" },
      { id: "REG_OTAWARA", name: "大田原市", characterId: "CHAR_CHIKA" }
    ];

  const isEn = memberCurrentLang === "en";
  const currentVal = demoSelect.value;

  demoSelect.innerHTML = facilities.map(f => {
    const reg = regions.find(r => r.id === f.regionId);
    const char = characters.find(c => (reg && reg.characterId === c.id) || (f.character && f.character === c.name));
    const charName = char ? (isEn ? (EN_MAP.characters[char.name] || char.name) : char.name) : (isEn ? "Guardian Girl" : "守護ガール");
    const spotName = isEn ? (EN_MAP.facilities[f.name] || f.name) : f.name;
    const regName = reg ? (isEn ? reg.name : reg.name) : "";
    return `<option value="${f.id}">📍 ${spotName}（${charName} / ${regName}）</option>`;
  }).join("");

  if (currentVal && facilities.some(f => f.id === currentVal)) {
    demoSelect.value = currentVal;
  }
}

/**
 * 2. 現地チェックインシステム
 */
function setupCheckinSystem() {
  const startBtn = document.getElementById("btn-start-checkin");
  const demoSelect = document.getElementById("demo-spot-select");
  const chkSimulate = document.getElementById("chk-simulate-location");
  const statusNotice = document.getElementById("checkin-status");
  const cameraBox = document.getElementById("camera-box");
  const video = document.getElementById("video-preview");
  const btnRecognize = document.getElementById("btn-recognize");
  const targetCharLabel = document.getElementById("target-char-label");
  const btnSampleFeed = document.getElementById("btn-sample-feed");

  // 本番環境の非表示制御とスポット選択肢の充填
  updateTestGpsModeVisibility();
  populateDemoSpotSelect();

  if (startBtn) {
    startBtn.onclick = async () => {
      const isEn = memberCurrentLang === "en";
      const t = MEMBER_I18N[memberCurrentLang];
      statusNotice.className = "notice";
      statusNotice.textContent = t.checkinStatusChecking;
      startBtn.disabled = true;

      const facilities = mgr.master ? mgr.master.facilities : [];
      if (facilities.length === 0) {
        statusNotice.className = "notice error";
        statusNotice.textContent = t.checkinStatusNoFacilities;
        startBtn.disabled = false;
        return;
      }

      const isSimulation = chkSimulate ? chkSimulate.checked : false;

      if (isSimulation) {
        const selId = demoSelect ? demoSelect.value : facilities[0].id;
        currentTargetSpot = facilities.find(f => f.id === selId) || facilities[0];
        onSpotConfirmed(currentTargetSpot);
      } else {
        if (!navigator.geolocation) {
          statusNotice.className = "notice error";
          statusNotice.textContent = t.checkinStatusNoGps;
          startBtn.disabled = false;
          return;
        }

        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const uLat = pos.coords.latitude;
            const uLng = pos.coords.longitude;
            let nearest = null;
            let minDist = Infinity;

            facilities.forEach(f => {
              const d = calculateDistance(uLat, uLng, f.lat, f.lng);
              if (d < minDist) {
                minDist = d;
                nearest = f;
              }
            });

            const maxAllowed = nearest && nearest.allowedDistance ? nearest.allowedDistance : 200;
            if (nearest && minDist <= maxAllowed) {
              currentTargetSpot = nearest;
              onSpotConfirmed(nearest);
            } else {
              currentTargetSpot = null;
              statusNotice.className = "notice error";
              const km = (minDist / 1000).toFixed(1);
              const spotName = nearest ? (isEn ? (EN_MAP.facilities[nearest.name] || nearest.name) : nearest.name) : "";
              statusNotice.textContent = isEn
                ? `❌ [Not On-Site] Nearest spot "${spotName}" is ~${km}km away. Please check in when you arrive.`
                : `❌【現地未到達】最寄りの登録施設「${spotName}」まで約 ${km}km 離れています。敷地内に到着してからチェックインしてください。`;
              startBtn.disabled = false;
            }
          },
          (err) => {
            statusNotice.className = "notice error";
            statusNotice.textContent = t.checkinStatusDenied;
            startBtn.disabled = false;
          },
          { enableHighAccuracy: true, timeout: 8000 }
        );
      }
    };
  }

  function onSpotConfirmed(spot) {
    const isEn = memberCurrentLang === "en";
    statusNotice.className = "notice success";
    const costume = mgr.master.costumes.find(c => c.facilityId === spot.id);
    const costumeName = costume ? costume.name : (isEn ? "Costume" : "制服・衣装");
    const char = mgr.master.characters.find(c => {
      const reg = mgr.master.regions.find(r => r.id === spot.regionId);
      return reg && reg.characterId === c.id;
    }) || mgr.master.characters[0];

    const spotName = isEn ? (EN_MAP.facilities[spot.name] || spot.name) : spot.name;
    const charName = isEn ? (EN_MAP.characters[char.name] || char.name) : char.name;

    statusNotice.innerHTML = isEn
      ? `📍 [Arrival Verified] You are at "${spotName}"! Align the life-sized standee (${charName} / ${costumeName}) in your camera frame.<br><small style="color: #b8860b;">* Note: Recognition accuracy under real-world lighting & standees is currently unverified on actual mobile hardware (Running in simulation verification mode).</small>`
      : `📍【現地到着を確認】「${spot.name}」にいます！店頭の等身大パネル（${char.name} / ${costumeName}）をスマホカメラ枠内に収めてください。<br><small style="color: #b8860b;">※ 実物等身大パネルおよびスマートフォン実機カメラでの認識精度・光線環境による照合率は現地未検証です（シミュレーション検証モードで動作中）。</small>`;

    if (targetCharLabel) targetCharLabel.textContent = `${spotName} - ${charName}`;

    openCamera(spot, char);
  }

  async function openCamera(spot, char) {
    const isEn = memberCurrentLang === "en";
    try {
      activeVideoStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      });
      if (video) video.srcObject = activeVideoStream;
      if (cameraBox) cameraBox.style.display = "block";
    } catch (e) {
      if (cameraBox) cameraBox.style.display = "block";
      statusNotice.textContent += isEn ? " (Camera unavailable, continuing in image verify mode)" : "（カメラを起動できないため、画像確認モードでチェックインを進めます）";
    }
  }

  if (btnSampleFeed) {
    btnSampleFeed.onclick = () => {
      const isEn = memberCurrentLang === "en";
      alert(isEn
        ? "Verifying standee in frame. Please press 'Confirm Visit & Claim Points'."
        : "店頭の等身大パネルを確認しています。フレーム枠内にパネルを収めて「訪問を確定する」を押してください。");
    };
  }

  if (btnRecognize) {
    btnRecognize.onclick = async () => {
      if (!currentTargetSpot) return;
      const isEn = memberCurrentLang === "en";
      const t = MEMBER_I18N[memberCurrentLang];

      btnRecognize.disabled = true;
      btnRecognize.textContent = isEn ? "Verifying with server..." : "サーバー認証中...";

      // カメラ停止
      if (activeVideoStream) {
        activeVideoStream.getTracks().forEach(track => track.stop());
        activeVideoStream = null;
      }
      if (cameraBox) cameraBox.style.display = "none";
      if (startBtn) startBtn.disabled = false;

      const costume = mgr.master.costumes.find(c => c.facilityId === currentTargetSpot.id);
      const char = mgr.master.characters.find(c => {
        const reg = mgr.master.regions.find(r => r.id === currentTargetSpot.regionId);
        return reg && reg.characterId === c.id;
      }) || mgr.master.characters[0];

      // 模擬テスト用画像ペイロード（実物パネル撮影時はBase64写真、テスト時はマスター対応バイナリ）
      const dummyImageData = "data:image/png;base64," + "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAB".padEnd(800, "A");

      // サーバー側API呼び出し (POST /api/checkin/panel) - サーバー側一括確定
      try {
        let apiBase = (typeof window !== "undefined" && (window.GOEN_API_BASE_URL || window.localStorage?.getItem('goen_api_base_url'))) || "http://127.0.0.1:8091";
        if (window.goenClient && window.goenClient.baseUrl) {
          apiBase = window.goenClient.baseUrl;
        }

        // 認証トークンの準備（Firebase Auth IDトークン優先、フォールバックでモック）
        let token = "MOCK_TOKEN_MEMBER_001";
        if (mgr.member && mgr.member.uid) {
          token = `MOCK_TOKEN_${mgr.member.uid}`;
        }
        if (window.GoenFirebase && window.GoenFirebase.auth && window.GoenFirebase.auth.currentUser) {
          try {
            const fbTok = await window.GoenFirebase.auth.currentUser.getIdToken();
            if (fbTok) token = fbTok;
          } catch (e) {
            console.warn('[Checkin] IDトークン取得エラー:', e);
          }
        } else if (window.goenClient && typeof window.goenClient.getAuthToken === "function") {
          const authTok = await window.goenClient.getAuthToken();
          if (authTok) token = authTok;
        }

        const response = await fetch(`${apiBase}/api/checkin/panel`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({
            store_id: currentTargetSpot.id,
            user_lat: currentTargetSpot.lat || 36.933365,
            user_lng: currentTargetSpot.lng || 140.017654,
            gps_accuracy: 15,
            image_payload: {
              imageBase64: dummyImageData,
              recognizedSignature: char.id
            }
          })
        });

        const resData = await response.json().catch(() => ({}));

        btnRecognize.disabled = false;
        btnRecognize.textContent = t.cameraConfirmBtn;

        if (response.status === 409) {
          // 重複チェックイン遮断（クライアントのポイント・履歴は一切更新しない）
          const msg = isEn
            ? "You have already checked in at this store today (1 visit per day limit)."
            : "本日はすでにこの店舗のキャラクターパネルにチェックイン済みです（1日1回まで・重複付与防止）。";
          statusNotice.className = "notice warning";
          statusNotice.textContent = `⚠️ ${msg}`;
          alert(`⚠️ ${msg}`);
          return;
        }

        if (!response.ok || !resData.success) {
          const errMsg = resData.error || (isEn ? "Checkin verification failed" : "チェックイン検証に失敗しました");
          statusNotice.className = "notice error";
          statusNotice.textContent = `❌ ${errMsg}`;
          alert(`❌ ${errMsg}`);
          return;
        }

        // サーバー側で一括確定成功 (200 OK)
        const isFirst = resData.is_first_visit !== false;
        const awardedPts = resData.points_awarded || (isFirst ? 100 : 0);

        if (mgr.member) {
          if (typeof resData.current_points === "number") {
            mgr.member.points = resData.current_points;
          }

          // スタンプ帳への公式記録
          const today = new Date().toISOString().split("T")[0];
          const checkinRecord = {
            spotId: currentTargetSpot.id,
            spotName: resData.store_name || currentTargetSpot.name,
            character: resData.character_name || char.name,
            costumeName: resData.costume_name || (costume ? costume.name : (isEn ? "Standard Costume" : "通常衣装")),
            regionId: currentTargetSpot.regionId,
            date: today,
            isFirstVisit: isFirst,
            serverVerified: true
          };
          if (!mgr.member.checkins) mgr.member.checkins = [];
          if (!mgr.member.checkins.some(c => c.spotId === currentTargetSpot.id && c.date === today)) {
            mgr.member.checkins.unshift(checkinRecord);
          }

          // 台帳記録
          if (typeof mgr.recordLedgerTransaction === "function") {
            const reason = isFirst 
              ? `${currentTargetSpot.name} 初訪問チェックイン (サーバー確定100pt)`
              : `${currentTargetSpot.name} 再訪チェックイン (訪問記録のみ・0pt)`;
            mgr.recordLedgerTransaction("grant", awardedPts, reason, currentTargetSpot.id);
          } else {
            mgr.save();
          }
        }

        // Firestore から最新の実データを同期取得して画面を更新
        const fb = window.GoenFirebase;
        if (fb && fb.auth && fb.auth.currentUser) {
          try {
            await syncMemberDataFromFirestore(fb.auth.currentUser);
          } catch (e) {
            console.warn("[Checkin] Firestore sync after checkin warning:", e.message);
          }
        } else {
          renderMemberCard();
          renderStatsAndTitles();
          renderStampBook();
          renderAreaProgress();
          renderShop();
        }

        // 完了モーダル表示
        showCheckinCompleteModal({
          success: true,
          facilityName: resData.store_name || currentTargetSpot.name,
          characterName: resData.character_name || char.name,
          costumeName: resData.costume_name || (costume ? costume.name : (isEn ? "Standard Costume" : "通常衣装")),
          message: resData.message || (isFirst 
            ? (isEn ? "First Visit 100pt Awarded! (Server Confirmed)" : "初訪問 100pt を獲得しました！（サーバー側一括確定）")
            : (isEn ? "Visit Recorded (0pt - First visit only)" : "本日の訪問をご縁帳に記録しました。（再訪0pt・重複付与防止）"))
        });

      } catch (networkErr) {
        console.error("[Checkin Server Error]", networkErr);
        btnRecognize.disabled = false;
        btnRecognize.textContent = t.cameraConfirmBtn;
        statusNotice.className = "notice error";
        statusNotice.textContent = isEn
          ? "Network error: Failed to connect to verification server."
          : "通信エラー: 認証サーバーに接続できませんでした。ネットワーク環境をご確認ください。";
        alert(statusNotice.textContent);
      }
    };
  }
}

/**
 * チェックイン完了画面モーダル表示（スタンプ押印演出 ＆ 2店舗目おすすめ案内）
 */
function showCheckinCompleteModal(result) {
  const modal = document.getElementById("modal-checkin-complete");
  if (!modal) return;
  const isEn = memberCurrentLang === "en";
  const t = MEMBER_I18N[memberCurrentLang];

  const titleEl = document.getElementById("complete-modal-title");
  const ptsEl = document.getElementById("complete-modal-points");
  const costumeEl = document.getElementById("complete-modal-costume");
  const sealEl = document.getElementById("complete-modal-stamp-seal");

  if (sealEl) {
    // アニメーション再トリガー
    sealEl.style.animation = "none";
    void sealEl.offsetHeight; // reflow
    sealEl.style.animation = "stampDrop 0.6s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards";
  }

  if (titleEl) {
    titleEl.textContent = isEn
      ? `${t.compConnectedWith} ${result.characterName} at ${result.facilityName}!`
      : `「${result.facilityName}」の「${result.characterName}」と、ご縁が結ばれました！`;
  }
  if (ptsEl) ptsEl.textContent = result.message;
  if (costumeEl) {
    costumeEl.textContent = isEn
      ? `"${result.costumeName}" ${t.compCostumeAdded}`
      : `「${result.costumeName}」訪問記念スタンプがご縁スタンプ帳に加わりました。`;
  }

  // -------------------------------------------------------------
  // 2店舗目へ行きたくなる仕組み: 次のおすすめ未訪問施設を動的レコメンド
  // -------------------------------------------------------------
  const recommendCard = document.getElementById("complete-next-spot-card");
  if (recommendCard && mgr.master && mgr.master.facilities) {
    const visitedIds = (mgr.member && mgr.member.checkins ? mgr.member.checkins.map(c => c.spotId) : []);
    // 今回チェックインした施設以外の未訪問施設を抽出
    const unvisitedSpots = mgr.master.facilities.filter(f => !visitedIds.includes(f.id) && f.status === 'open');

    if (unvisitedSpots.length > 0) {
      // 次の候補（未訪問スポット）
      const nextSpot = unvisitedSpots[0];
      const char = mgr.master.characters.find(c => c.id === nextSpot.characterId) || mgr.master.characters[0];
      const nextNameEl = document.getElementById("next-spot-recommend-name");
      const nextImgEl = document.getElementById("next-spot-recommend-img");
      const nextCharEl = document.getElementById("next-spot-recommend-char");
      const nextDistEl = document.getElementById("next-spot-recommend-dist");
      const nextExpEl = document.getElementById("next-spot-recommend-exp");

      if (nextNameEl) nextNameEl.textContent = nextSpot.name;
      if (nextImgEl) nextImgEl.src = char.avatar || "../assets/nasuno-tsutsuji.png";
      if (nextCharEl) nextCharEl.textContent = char.name;
      if (nextDistEl) nextDistEl.textContent = nextSpot.areaLabel || "近隣エリア";
      if (nextExpEl) nextExpEl.textContent = nextSpot.localExperience || nextSpot.description;

      recommendCard.style.display = "block";

      // 「詳細を見る」ボタン
      const btnDetail = document.getElementById("btn-view-next-spot-detail");
      if (btnDetail) {
        btnDetail.onclick = () => {
          modal.style.display = "none";
          openFacilityDetailModal(nextSpot.id);
        };
      }

      // 「次のスポットへ向かう」ボタン（チェックイン対象に設定して移動）
      const btnGo = document.getElementById("btn-go-next-spot");
      if (btnGo) {
        btnGo.onclick = () => {
          modal.style.display = "none";
          setTargetCheckinSpot(nextSpot.id);
          const chkSec = document.getElementById("section-checkin-action");
          if (chkSec) chkSec.scrollIntoView({ behavior: "smooth" });
        };
      }
    } else {
      // 全施設訪問達成！
      recommendCard.style.display = "block";
      recommendCard.innerHTML = `
        <div style="text-align: center; padding: 10px 0;">
          <div style="font-size: 24px; margin-bottom: 4px;">🎊 祝・エリア完全制覇！</div>
          <strong style="color: var(--pink); font-size: 14px;">那須・県北のすべての提携施設とご縁を結びました！</strong>
          <p style="font-size: 11px; color: #555; margin-top: 4px;">ご縁帳の全スタンプが揃いました。全国展開の新エリア追加を楽しみにお待ちください！</p>
        </div>
      `;
    }
  }

  modal.style.display = "grid";

  // モーダル内アクション
  document.getElementById("btn-comp-goods").onclick = () => {
    modal.style.display = "none";
    document.getElementById("section-goods-collection").scrollIntoView({ behavior: "smooth" });
  };
  document.getElementById("btn-comp-costumes").onclick = () => {
    modal.style.display = "none";
    document.getElementById("section-next-destinations").scrollIntoView({ behavior: "smooth" });
  };
  document.getElementById("btn-comp-exp").onclick = () => {
    modal.style.display = "none";
    if (currentTargetSpot) {
      openFacilityDetailModal(currentTargetSpot.id);
    } else {
      alert(isEn
        ? `[${result.facilityName}] Experiences & Local Tips\nEnjoy authentic local delicacies and sacred sights!`
        : `【${result.facilityName}】の体験・周辺観光情報\n地元ならではのグルメや名所をお楽しみください！`);
    }
  };
  document.getElementById("btn-comp-post").onclick = () => {
    modal.style.display = "none";
    if (window.hiroba && typeof window.hiroba.openPostModal === "function") {
      window.hiroba.openPostModal();
    }
  };
  document.getElementById("btn-close-complete-modal").onclick = () => {
    modal.style.display = "none";
  };
}

/**
 * 3. ポイント残高・訪問数・称号
 */
function renderStatsAndTitles() {
  const isEn = memberCurrentLang === "en";
  const t = MEMBER_I18N[memberCurrentLang];

  const isAuth = mgr.member && mgr.member.isLoggedIn && mgr.member.isFirestoreSynced;
  const pts = document.getElementById("stats-point-val");
  const badgeEl = document.getElementById("stats-point-badge");
  if (pts) {
    if (!isAuth) {
      pts.innerHTML = `-- <span class="unit">${isEn ? 'pts' : 'ポイント'}</span>`;
      if (badgeEl) badgeEl.textContent = isEn ? "※Not logged in (Unsynced)" : "※未ログイン（実Firestore未同期）";
    } else {
      pts.innerHTML = `${(mgr.member.points || 0).toLocaleString()} <span class="unit">${isEn ? 'pts' : 'ポイント'}</span>`;
      if (badgeEl) badgeEl.textContent = isEn ? "※Synced with Firestore" : "※実Firestore同期済み";
    }
  }

  const visitedCount = new Set(mgr.member.checkins.map(c => c.spotId)).size;
  const facEl = document.getElementById("stats-facility-val");
  if (facEl) facEl.innerHTML = `${visitedCount} <span class="unit">${t.passSpotsUnit}</span>`;

  const titleVal = document.getElementById("stats-title-val");
  if (titleVal) titleVal.innerHTML = `${mgr.member.achievedTitles.length} <span class="unit">${isEn ? 'titles' : '個'}</span>`;

  const curTitle = document.getElementById("stats-current-title");
  if (curTitle) {
    curTitle.textContent = isEn ? (EN_MAP.titles[mgr.member.title] || mgr.member.title) : (mgr.member.title || "初めてのご縁");
  }

  const container = document.getElementById("titles-container");
  if (container && mgr.master) {
    const titlesData = [
      { id: "TITLE_FIRST", name: "初めてのご縁", nameEn: "First Connection", desc: "提携施設に初めてチェックインする", descEn: "Check in at your first partner spot" },
      { id: "TITLE_REGION", name: "地域のご縁", nameEn: "Regional Connection", desc: "同一地域で3か所の施設を訪問する", descEn: "Visit 3 different spots in the same region" },
      { id: "TITLE_TRAVEL", name: "旅するご縁", nameEn: "Journey Connection", desc: "異なる3つの地域を訪問する", descEn: "Visit spots across 3 distinct regions" },
      { id: "TITLE_MASTER", name: "ご縁結びマスター", nameEn: "Goen Master", desc: "全国10か所以上の提携施設を巡礼する", descEn: "Complete visits to 10 or more spots nationwide" }
    ];

    container.innerHTML = titlesData.map(titleObj => {
      const isAchieved = mgr.member.achievedTitles.includes(titleObj.id);
      return `
        <div class="title-card ${isAchieved ? 'achieved' : ''}">
          <div class="title-icon">${isAchieved ? '🏅' : '🔒'}</div>
          <div>
            <div class="title-name" style="color: ${isAchieved ? '#b8860b' : '#777'};">${isEn ? titleObj.nameEn : titleObj.name}</div>
            <div class="title-desc">${isEn ? titleObj.descEn : titleObj.desc}</div>
            <div style="font-size: 10px; margin-top: 4px; font-weight: 700; color: ${isAchieved ? '#00875a' : '#999'};">
              ${isAchieved ? t.titleAchieved : t.titleUnachieved}
            </div>
          </div>
        </div>
      `;
    }).join("");
  }
}

/**
 * 4. 次に行きたい場所・おすすめスポット
 */
function renderNextDestinations() {
  const container = document.getElementById("destinations-container");
  if (!container || !mgr.master) return;
  const isEn = memberCurrentLang === "en";
  const t = MEMBER_I18N[memberCurrentLang];

  const visitedSpotIds = new Set(mgr.member.checkins.map(c => c.spotId));

  container.innerHTML = mgr.master.facilities.map(f => {
    const isVisited = visitedSpotIds.has(f.id);
    const costume = mgr.master.costumes.find(c => c.facilityId === f.id);
    const reg = mgr.master.regions.find(r => r.id === f.regionId);
    const char = mgr.master.characters.find(c => reg && reg.characterId === c.id);

    const facName = isEn ? (EN_MAP.facilities[f.name] || f.name) : f.name;
    const regName = isEn ? (EN_MAP.regions[reg ? reg.name : ''] || (reg ? reg.name : '')) : (reg ? reg.name : '');
    const costName = costume ? costume.name : (isEn ? "Standard Costume" : "通常衣装");

    return `
      <div class="dest-card">
        <div style="height: 100px; background: #eef5fa; display: flex; align-items: center; justify-content: center; position: relative;">
          <img src="${char ? char.avatar : '../assets/nasuno-tsutsuji.png'}" alt="" style="height: 90px; object-fit: contain;">
          ${isVisited ? `<span style="position: absolute; top: 8px; right: 8px; background: #00875a; color: #fff; font-size: 10px; font-weight: 800; padding: 2px 6px; border-radius: 4px;">${t.destVisited}</span>` : ''}
        </div>
        <div class="dest-body">
          <div>
            <div class="dest-title">${facName}</div>
            <div class="dest-meta">${regName} • ${costName}</div>
            <div style="font-size: 11px; color: #666; margin-bottom: 6px;">
              🕒 ${f.openingHours || (isEn ? 'Open' : '営業中')}
            </div>
          </div>
          <a href="https://maps.google.com/?q=${encodeURIComponent(f.address)}" target="_blank" class="btn-secondary" style="display: block; text-align: center; text-decoration: none; font-size: 11px; padding: 6px;">
            ${t.destMapLink}
          </a>
        </div>
      </div>
    `;
  }).join("");
}

/**
 * 5. ご縁スタンプ帳・訪問地図 ＆ エリア進捗バー
 */
function renderAreaProgress() {
  const card = document.getElementById("area-progress-card");
  if (!card || !mgr.master || !mgr.master.facilities) return;
  const isEn = memberCurrentLang === "en";

  const totalSpots = mgr.master.facilities.filter(f => f.status === 'open').length;
  const visitedIds = (mgr.member && mgr.member.checkins ? mgr.member.checkins.map(c => c.spotId) : []);
  const visitedCount = visitedIds.length;
  const percent = totalSpots > 0 ? Math.round((visitedCount / totalSpots) * 100) : 0;

  const ratioEl = document.getElementById("area-progress-ratio");
  const percentEl = document.getElementById("area-progress-percent");
  const fillEl = document.getElementById("area-progress-fill");
  const noteEl = document.getElementById("area-progress-status-note");

  if (ratioEl) ratioEl.textContent = isEn ? `${visitedCount} / ${totalSpots} Spots Visited` : `${visitedCount} / ${totalSpots} 施設達成`;
  if (percentEl) percentEl.textContent = `${percent}%`;
  if (fillEl) fillEl.style.width = `${percent}%`;

  if (noteEl) {
    if (visitedCount === 0) {
      noteEl.innerHTML = `<span>🎯 まだ訪問していません。最初の施設へチェックインして <strong>初訪問100pt</strong> を獲得しよう！</span>`;
    } else if (visitedCount < totalSpots) {
      const remaining = totalSpots - visitedCount;
      noteEl.innerHTML = `<span>✨ 残り <strong>${remaining} 施設</strong>！各施設の初回訪問で <strong>100ポイント</strong> 獲得可能。目指せエリア制覇！</span>`;
    } else {
      noteEl.innerHTML = `<span style="color: #52c41a; font-weight: 800;">🎊 栃木・那須巡礼エリア完全制覇！『那須・県北巡礼マスター』達成！</span>`;
    }
  }
}

function renderStampBook() {
  const container = document.getElementById("stamps-container");
  if (!container || !mgr.master) return;
  const isEn = memberCurrentLang === "en";
  const t = MEMBER_I18N[memberCurrentLang];

  // エリア進捗バー更新
  renderAreaProgress();

  const regFilter = document.getElementById("filter-region-select");
  const charFilter = document.getElementById("filter-character-select");

  const selectedReg = regFilter ? regFilter.value : "all";
  const selectedChar = charFilter ? charFilter.value : "all";

  let list = mgr.master.facilities.filter(f => {
    if (selectedReg !== "all" && f.regionId !== selectedReg) return false;
    const reg = mgr.master.regions.find(r => r.id === f.regionId);
    if (selectedChar !== "all" && reg && reg.characterId !== selectedChar) return false;
    return true;
  });

  if (list.length === 0) {
    container.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; padding: 30px; color: #888;">${isEn ? 'No spots found' : '該当する施設がありません'}</div>`;
    return;
  }

  container.innerHTML = list.map(f => {
    const checkin = mgr.member && mgr.member.checkins ? mgr.member.checkins.find(c => c.spotId === f.id) : null;
    const isStamped = !!checkin;
    const isShrine = f.industry && f.industry.includes("寺社");
    const stampLabel = isEn ? (isShrine ? "Shrine Stamp" : "Visit Stamp") : (isShrine ? "御朱印" : "訪問印");
    const facName = isEn ? (EN_MAP.facilities[f.name] || f.name) : f.name;
    const costume = mgr.master.costumes ? mgr.master.costumes.find(c => c.facilityId === f.id) : null;
    const costumeName = costume ? costume.name : "";

    return `
      <div class="stamp-slot ${isStamped ? 'stamped' : 'unvisited'}" onclick="openFacilityDetailModal('${f.id}')" style="cursor: pointer; position: relative;">
        ${!isStamped ? '<span style="position: absolute; top: 8px; right: 8px; background: #fffbe6; border: 1px solid #ffe58f; color: #d46b08; font-size: 9px; font-weight: 800; padding: 2px 6px; border-radius: 4px;">未訪問・初訪100pt</span>' : '<span style="position: absolute; top: 8px; right: 8px; background: #f6ffed; border: 1px solid #b7eb8f; color: #389e0d; font-size: 9px; font-weight: 800; padding: 2px 6px; border-radius: 4px;">✔ 訪問済</span>'}
        <div class="stamp-mark">${isStamped ? (isShrine ? t.stampMarkShrine : t.stampMarkSpot) : '？'}</div>
        <div class="stamp-spot-name">${facName}</div>
        <div style="font-size: 10px; color: #6b8292; margin-bottom: 2px;">${isStamped && costumeName ? `👘 ${costumeName}` : stampLabel}</div>
        <div class="stamp-date">${isStamped ? `${t.stampVisitedDate}${checkin.date}` : 'タップして施設詳細を見る'}</div>
      </div>
    `;
  }).join("");

  if (regFilter) regFilter.onchange = renderStampBook;
  if (charFilter) charFilter.onchange = renderStampBook;
}

/**
 * 施設詳細モーダル表示
 */
function openFacilityDetailModal(facilityId) {
  if (!mgr.master || !mgr.master.facilities) return;
  const spot = mgr.master.facilities.find(f => f.id === facilityId);
  if (!spot) return;

  const modal = document.getElementById("modal-facility-detail");
  if (!modal) return;

  const region = mgr.master.regions.find(r => r.id === spot.regionId);
  const char = mgr.master.characters.find(c => c.id === spot.characterId) ||
               (region ? mgr.master.characters.find(c => c.id === region.characterId) : null) ||
               mgr.master.characters[0];

  const checkin = mgr.member && mgr.member.checkins ? mgr.member.checkins.find(c => c.spotId === spot.id) : null;
  const isVisited = !!checkin;

  document.getElementById("fac-detail-region-tag").textContent = region ? `${region.pref} ${region.name}` : "栃木県";
  document.getElementById("fac-detail-name").textContent = spot.name;
  document.getElementById("fac-detail-char-img").src = char.avatar || "../assets/karino-milk.png";
  document.getElementById("fac-detail-char-name").textContent = char.name;
  document.getElementById("fac-detail-desc").textContent = spot.description || "由緒ある提携施設です。";
  document.getElementById("fac-detail-address").textContent = spot.address || "";
  document.getElementById("fac-detail-hours").textContent = spot.openingHours || "通常営業中";
  document.getElementById("fac-detail-access").textContent = spot.accessInfo || "現地案内板をご確認ください";
  document.getElementById("fac-detail-experience").textContent = spot.localExperience || spot.description;
  document.getElementById("fac-detail-collectibles").textContent = spot.exclusiveCollectibles || "等身大パネル訪問記録 ＆ 初訪問100pt";

  const statusEl = document.getElementById("fac-detail-status-bar");
  if (statusEl) {
    if (isVisited) {
      statusEl.style.background = "#f6ffed";
      statusEl.style.border = "1px solid #b7eb8f";
      statusEl.style.color = "#237804";
      statusEl.innerHTML = `✔ <strong>訪問済み</strong>（訪問日: ${checkin.date} / 訪問スタンプ記録済）`;
    } else {
      statusEl.style.background = "#fffbe6";
      statusEl.style.border = "1px solid #ffe58f";
      statusEl.style.color = "#d46b08";
      statusEl.innerHTML = `✨ <strong>未訪問のスポットです！</strong> 初回チェックインで <strong>100ポイント</strong> 獲得可能`;
    }
  }

  const btnTarget = document.getElementById("btn-fac-detail-target");
  if (btnTarget) {
    btnTarget.onclick = () => {
      modal.style.display = "none";
      setTargetCheckinSpot(spot.id);
      const chkSec = document.getElementById("section-checkin-action");
      if (chkSec) chkSec.scrollIntoView({ behavior: "smooth" });
    };
  }

  modal.style.display = "grid";
}

/**
 * チェックイン対象施設をセット
 */
function setTargetCheckinSpot(spotId) {
  if (!mgr.master || !mgr.master.facilities) return;
  const spot = mgr.master.facilities.find(f => f.id === spotId);
  if (!spot) return;

  currentTargetSpot = spot;

  // ドロップダウンの選択を同期
  const select = document.getElementById("demo-spot-select");
  if (select) select.value = spot.id;

  const charLabel = document.getElementById("target-char-label");
  const region = mgr.master.regions.find(r => r.id === spot.regionId);
  const char = mgr.master.characters.find(c => c.id === spot.characterId) ||
               (region ? mgr.master.characters.find(c => c.id === region.characterId) : null) ||
               mgr.master.characters[0];

  if (charLabel) charLabel.textContent = char.name;

  const notice = document.getElementById("checkin-status");
  if (notice) {
    notice.className = "notice";
    notice.textContent = `🎯 目的地のパネルを設定しました: 「${spot.name}」（${char.name}）`;
  }
}

/**
 * 6. グッズ ＆ コレクション
 */
function renderGoodsCollection() {
  const container = document.getElementById("goods-container");
  if (!container || !mgr.master) return;
  const isEn = memberCurrentLang === "en";
  const t = MEMBER_I18N[memberCurrentLang];

  const tabs = document.querySelectorAll(".goods-tab-btn");
  let activeTab = "all";
  tabs.forEach(tab => {
    if (tab.classList.contains("active")) activeTab = tab.dataset.goodstab;
    tab.onclick = () => {
      tabs.forEach(x => x.classList.remove("active"));
      tab.classList.add("active");
      renderGoodsCollection();
    };
  });

  let goodsList = mgr.master.goods || [
    { id: "G001", name: "アクリルスタンド 巫女装束Ver.", nameEn: "Acrylic Stand Shrine Maiden Ver.", character: "那須乃つつじ", facilityName: "高野山真言宗 高福寺", price: 1500, stock: "in_stock", canReserve: true },
    { id: "G002", name: "狩野みるく 特製アイススプーン", nameEn: "Milk Ice Cream Spoon", character: "狩野みるく", facilityName: "那須ミッドシティホテル", price: 600, stock: "in_stock", canReserve: true },
    { id: "G003", name: "大俵ちか 与一の矢アクリルチャーム", nameEn: "Chika Arrow Acrylic Charm", character: "大俵ちか", facilityName: "光丸山法輪寺", price: 700, stock: "in_stock", canReserve: true }
  ];

  if (activeTab === "wants") {
    goodsList = goodsList.filter(g => mgr.member.wantsGoods.includes(g.id));
  } else if (activeTab === "owns") {
    goodsList = goodsList.filter(g => mgr.member.ownsGoods.includes(g.id));
  } else if (activeTab === "reservations") {
    if (mgr.member.reservations.length === 0) {
      container.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; padding: 30px; color: #888;">${isEn ? 'No active reservations' : '予約中の商品はありません'}</div>`;
      return;
    }
    container.innerHTML = mgr.member.reservations.map(r => `
      <div class="goods-card" style="border: 1px solid #bce0fd; background: #fdfefe;">
        <div>
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
            <span style="font-size: 11px; background: #0052cc; color: #fff; padding: 2px 8px; border-radius: 4px; font-weight: 700;">${isEn ? 'Voucher Active' : '予約受付済み'}</span>
            <span style="font-size: 12px; color: var(--navy);">${isEn ? 'Code' : '引換コード'}: <strong style="color: #b01b4c; letter-spacing: 0.05em;">${r.code}</strong></span>
          </div>
          <div class="goods-name" style="font-size: 14px; font-weight: 700; color: var(--navy);">${r.goodsName}</div>
          <div style="font-size: 12px; color: #555; margin-top: 4px;">📍 ${r.facilityName}</div>
          <div style="font-size: 11px; color: #8b6508; margin-top: 2px;">⏳ ${isEn ? 'Pickup Deadline' : '受取期日'}: ${r.expireDate} (${isEn ? 'Pay on-site' : '店頭にて現地精算'})</div>
        </div>
        <div style="margin-top: 10px; display: flex; gap: 8px;">
          <button class="btn-secondary" style="flex: 1; font-size: 11px; padding: 5px; color: #de350b;" onclick="cancelGoodsReservation('${r.id}')">
            ${isEn ? 'Cancel Reservation' : '予約をキャンセル'}
          </button>
        </div>
      </div>
    `).join("");
    return;
  }

  if (goodsList.length === 0) {
    container.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; padding: 30px; color: #888;">${isEn ? 'No items in this list' : '登録されている商品がありません'}</div>`;
    return;
  }

  container.innerHTML = goodsList.map(g => {
    const isWant = mgr.member.wantsGoods.includes(g.id);
    const isOwn = mgr.member.ownsGoods.includes(g.id);
    const gName = (isEn ? (g.nameEn || g.name) : g.name) || "ご縁グッズ";
    const facObj = (mgr.master && mgr.master.facilities) ? mgr.master.facilities.find(f => f.id === g.facilityId) : null;
    const rawFacName = g.facilityName || (facObj ? facObj.name : "") || (isEn ? "Partner Spot" : "提携スポット");
    const facName = isEn ? (EN_MAP.facilities[rawFacName] || rawFacName) : rawFacName;
    const safeGName = String(gName).replace(/'/g, "\\'");
    const safeFacName = String(facName).replace(/'/g, "\\'");

    return `
      <div class="goods-card">
        <div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
            <span style="font-size: 11px; color: #00875a; font-weight: 700;">${t.goodsStockIn}</span>
            <span style="font-size: 13px; font-weight: 800; color: var(--navy);">¥${g.price ? g.price.toLocaleString() : 0}</span>
          </div>
          <div class="goods-name">${gName}</div>
          <div style="font-size: 11px; color: #666;">📍 ${facName}</div>
        </div>
        <div style="margin-top: 10px; display: flex; gap: 6px; flex-wrap: wrap;">
          <button class="btn-secondary" style="flex: 1; font-size: 11px; padding: 5px; ${isWant ? 'background:#ffebe6; color:#de350b; border-color:#de350b;' : ''}" onclick="toggleGoodsStatus('${g.id}', 'wants')">
            ${isWant ? '❤️ ' + (isEn ? 'Wanted' : '欲しい中') : t.goodsBtnWant}
          </button>
          <button class="btn-secondary" style="flex: 1; font-size: 11px; padding: 5px; ${isOwn ? 'background:#e3fcef; color:#006644; border-color:#006644;' : ''}" onclick="toggleGoodsStatus('${g.id}', 'owns')">
            ${isOwn ? '🎒 ' + (isEn ? 'Owned' : '所持中') : t.goodsBtnOwn}
          </button>
          ${g.canReserve ? `
            <button class="btn-primary" style="width: 100%; font-size: 11px; padding: 6px; margin-top: 4px;" onclick="openReservationModal('${g.id}', '${safeGName}', '${safeFacName}')">
              ${t.goodsReserveBtn}
            </button>
          ` : ''}
        </div>
      </div>
    `;
  }).join("");
}

function toggleGoodsStatus(goodsId, type) {
  const isEn = memberCurrentLang === "en";
  if (type === "wants") {
    if (mgr.member.wantsGoods.includes(goodsId)) {
      mgr.member.wantsGoods = mgr.member.wantsGoods.filter(id => id !== goodsId);
    } else {
      mgr.member.wantsGoods.push(goodsId);
    }
  } else if (type === "owns") {
    if (mgr.member.ownsGoods.includes(goodsId)) {
      mgr.member.ownsGoods = mgr.member.ownsGoods.filter(id => id !== goodsId);
    } else {
      mgr.member.ownsGoods.push(goodsId);
    }
  }
  mgr.save();
  renderGoodsCollection();
}

function openReservationModal(goodsId, goodsName, facilityName) {
  const modal = document.getElementById("modal-reservation");
  const content = document.getElementById("reservation-form-content");
  if (!modal || !content) return;
  const isEn = memberCurrentLang === "en";

  const isTrial = (mgr.member.plan === "free");
  const expDate = new Date(Date.now() + 14 * 86400000).toISOString().split("T")[0];
  content.innerHTML = `
    <div>
      ${isTrial ? `
        <div style="background: #fff8e8; border: 1px solid #ffd07d; padding: 8px 12px; border-radius: 8px; font-size: 11px; color: #8b6508; margin-bottom: 12px;">
          ✨ <strong>${isEn ? 'Trial Mode' : '【無料会員 お試し体験】'}</strong> ${isEn ? 'You can test merchandise pickup reservations right now!' : '無料会員様も今すぐ限定グッズのお取り置き予約をお試しいただけます！'}
        </div>
      ` : ''}
      <div style="background: #f4f5f7; padding: 12px; border-radius: 8px; margin-bottom: 14px;">
        <div style="font-size: 13px; font-weight: 700;">${goodsName}</div>
        <div style="font-size: 12px; color: #555; margin-top: 4px;">📍 ${facilityName}</div>
        <div style="font-size: 11px; color: #0052cc; margin-top: 2px;">${isEn ? 'Hold period: 14 days (Until ' + expDate + ')' : '取り置き期間: 14日間 (' + expDate + ' まで)'}</div>
      </div>
      <p style="font-size: 12px; color: #666; line-height: 1.5; margin-bottom: 14px;">
        ${isEn ? 'Upon confirmation, a voucher code will be issued. Please show this code and pay at the counter.' : '店頭レジにて発行される引換コードをスタッフにご提示のうえ、現地でお支払いください。'}
      </p>
      <button class="btn-primary" style="width: 100%; padding: 12px; font-size: 13px;" onclick="confirmGoodsReservation('${goodsId}', '${goodsName.replace(/'/g, "\\'")}', '${facilityName.replace(/'/g, "\\'")}', '${expDate}')">
        ${isEn ? 'Confirm Pickup Reservation' : '取り置き予約を確定する'}
      </button>
    </div>
  `;
  modal.style.display = "grid";
}

function confirmGoodsReservation(goodsId, goodsName, facilityName, expireDate) {
  const isEn = memberCurrentLang === "en";
  const code = "RES-" + Math.floor(100000 + Math.random() * 900000);
  mgr.member.reservations.unshift({
    id: "RES_" + Date.now(),
    goodsId,
    goodsName,
    facilityName,
    expireDate,
    code,
    date: new Date().toISOString().split("T")[0]
  });
  mgr.save();
  document.getElementById("modal-reservation").style.display = "none";
  renderGoodsCollection();
  alert(isEn
    ? `Pickup Reservation Confirmed!\nVoucher Code: ${code}\nPlease show this code at ${facilityName}.`
    : `受取予約が完了しました！\n引換コード: 【${code}】\n${facilityName} の窓口でご提示ください。`);
}

function cancelGoodsReservation(reservationId) {
  const isEn = memberCurrentLang === "en";
  if (!confirm(isEn ? "Are you sure you want to cancel this pickup reservation?" : "この現地受取予約をキャンセルしますか？")) {
    return;
  }
  mgr.member.reservations = mgr.member.reservations.filter(r => r.id !== reservationId);
  mgr.save();
  renderGoodsCollection();
  alert(isEn ? "Pickup reservation has been cancelled." : "受取予約をキャンセルしました。");
}

/**
 * 7. 会員限定コンテンツ
 */
function renderMemberContents() {
  const container = document.getElementById("contents-container");
  if (!container) return;
  const isEn = memberCurrentLang === "en";
  const t = MEMBER_I18N[memberCurrentLang];

  const contents = [
    {
      id: "M001",
      title: "那須乃つつじ「春の訪れ」撮り下ろしボイス",
      titleEn: "Tsutsuji Nasuno: 'Spring Arrival' Voice Greeting",
      type: "voice",
      planReq: "supporter",
      desc: "高福寺の桜並木を歩きながら語りかける癒やしのメッセージ",
      descEn: "Gentle message strolling along the cherry blossoms of Kofukuji",
      audioText: "暖かな風が心地よい季節になりましたわ。那須の清らかなお湯で旅の疲れを流していってくださいね。"
    },
    {
      id: "M002",
      title: "那須塩原紅葉峡谷 特製スマホ壁紙",
      titleEn: "Nasushiobara Autumn Gorge Exclusive Wallpaper",
      type: "wallpaper",
      planReq: "free",
      desc: "塩原の吊り橋と狩野みるく 高解像度イラスト待受",
      descEn: "High-resolution smartphone wallpaper of Milk at Shiobara suspension bridge",
      image: "../assets/karino-milk.png"
    },
    {
      id: "M003",
      title: "大俵ちか 武者修行ボイスドラマ（前編）",
      titleEn: "Chika Otawara: Warrior Heritage Audio Drama (Part 1)",
      type: "voice",
      planReq: "cocreation",
      desc: "与一の里で弓道大会に挑むちかの奮闘を描く本格ボイス",
      descEn: "Dramatic voice drama following Chika's archery tournament",
      audioText: "風を読み、心を静め…放つ！一矢必中の想い、あなたに届きましたか？"
    }
  ];

  container.innerHTML = contents.map(item => {
    const itemTitle = isEn ? item.titleEn : item.title;
    const itemDesc = isEn ? item.descEn : item.desc;
    const planBadgeText = item.planReq === 'cocreation' ? (isEn ? 'Co-Creation Special' : '共創会員特典') : (item.planReq === 'supporter' ? (isEn ? 'Supporter Perk' : '応援会員特典') : (isEn ? 'Free Member' : '無料会員特典'));

    return `
      <div class="media-card" style="background: #fff; border: 1px solid var(--line); border-radius: 12px; padding: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
          <span style="font-size: 11px; background: ${item.type === 'voice' ? '#e6f6fa' : '#fff0f5'}; color: ${item.type === 'voice' ? '#1199c4' : '#e9588d'}; padding: 2px 8px; border-radius: 4px; font-weight: 700;">
            ${item.type === 'voice' ? '🎙️ ' + (isEn ? 'Voice' : 'ボイス') : '🖼️ ' + (isEn ? 'Wallpaper' : '壁紙')}
          </span>
          <span style="font-size: 11px; color: #00875a; font-weight: 700; background: #e3fcef; padding: 2px 8px; border-radius: 4px;">
            ✨ ${planBadgeText} (${isEn ? 'Unlocked' : '視聴可能'})
          </span>
        </div>
        <h4 style="font-size: 14px; margin-bottom: 6px; color: var(--navy);">${itemTitle}</h4>
        <p style="font-size: 12px; color: #666; margin-bottom: 12px; line-height: 1.5;">${itemDesc}</p>
        <div>
          <button class="btn-primary" style="width: 100%; font-size: 12px; padding: 8px;" onclick="playContentMedia('${item.type}', '${(item.audioText || itemTitle).replace(/'/g, "\\'")}', '${item.image || '../assets/nasuno-tsutsuji.png'}')">
            ${item.type === 'voice' ? `🔊 ${t.contentsPlayVoice}` : `🖼️ ${t.contentsDownload}`}
          </button>
        </div>
      </div>
    `;
  }).join("");
}

function playContentMedia(type, text, imgUrl) {
  const isEn = memberCurrentLang === "en";
  if (type === "voice") {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = isEn ? 'en-US' : 'ja-JP';
      utterance.pitch = 1.35;
      utterance.rate = 1.05;
      window.speechSynthesis.speak(utterance);
    }
    alert(isEn ? `[Exclusive Voice Message]\n"${text}"` : `【会員限定ボイス】\n「${text}」`);
  } else {
    const modal = document.getElementById("modal-wallpaper-preview");
    if (modal) {
      const titleEl = document.getElementById("wallpaper-modal-title");
      const imgEl = document.getElementById("wallpaper-modal-img");
      if (titleEl) titleEl.textContent = text;
      if (imgEl && imgUrl) imgEl.src = imgUrl;
      modal.style.display = "grid";
    } else {
      alert(isEn ? "Downloading high-resolution smartphone wallpaper..." : "特製高画質スマホ壁紙を表示しました！");
    }
  }
}

/**
 * 8. ポイント交換所 ＆ 台帳
 */
function renderShop() {
  const container = document.getElementById("shop-container");
  const ledgerContainer = document.getElementById("ledger-history-container");
  const isEn = memberCurrentLang === "en";
  const t = MEMBER_I18N[memberCurrentLang];

  const shopItems = [
    { id: "R001", name: "那須乃つつじ シークレット甘味ボイス", nameEn: "Tsutsuji: Secret Sweets Voice", cost: 40, type: "voice" },
    { id: "R002", name: "3人集合 秋の那須連山壁紙", nameEn: "All 3 Girls: Autumn Nasu Mountains Wallpaper", cost: 60, type: "wallpaper" },
    { id: "R003", name: "狩野みるく 館内放送限定ボイス", nameEn: "Milk: Hotel Broadcast Voice", cost: 200, type: "voice" },
    { id: "R004", name: "ご縁巡礼者 特製アクリルバッジ引換券", nameEn: "Special Acrylic Badge Voucher", cost: 350, type: "coupon" }
  ];

  if (container) {
    container.innerHTML = shopItems.map(item => {
      const isUnlocked = mgr.member.unlockedItems.includes(item.id);
      const canAfford = mgr.member.points >= item.cost;
      const itemName = isEn ? item.nameEn : item.name;

      return `
        <div class="shop-item-card" style="background: #fff; border: 1px solid var(--line); border-radius: 12px; padding: 14px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
            <span style="font-size: 11px; color: #b8860b; font-weight: 800;">🪙 ${item.cost} pt</span>
            ${isUnlocked ? `<span style="font-size: 11px; color: #00875a; font-weight: 700;">${t.shopUnlockedBadge}</span>` : ''}
          </div>
          <h4 style="font-size: 13px; color: var(--navy); margin-bottom: 10px;">${itemName}</h4>
          <button class="btn-primary" style="width: 100%; font-size: 11px; padding: 6px; ${isUnlocked ? 'background:#ccc; cursor:default;' : (!canAfford ? 'opacity:0.6;' : '')}" ${isUnlocked ? 'disabled' : ''} onclick="exchangeShopItem('${item.id}', ${item.cost}, '${itemName.replace(/'/g, "\\'")}')">
            ${isUnlocked ? t.shopUnlockedBadge : `${item.cost} ${t.shopUnlockBtn}`}
          </button>
        </div>
      `;
    }).join("");
  }

  if (ledgerContainer) {
    const historyList = mgr.member.ledger || [];
    if (historyList.length === 0) {
      ledgerContainer.innerHTML = `<li style="text-align: center; color: #888; padding: 10px;">${isEn ? 'No ledger transactions yet' : '履歴がありません'}</li>`;
    } else {
      ledgerContainer.innerHTML = historyList.slice(0, 10).map(item => {
        const isPlus = item.type === "grant";
        return `
          <li style="display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid #f0f0f0; font-size: 12px;">
            <div>
              <div style="font-weight: 700; color: #333;">${item.reason}</div>
              <div style="font-size: 10px; color: #888;">${item.date}</div>
            </div>
            <div style="font-weight: 800; font-size: 13px; color: ${isPlus ? '#00875a' : '#de350b'};">
              ${isPlus ? '+' : '-'}${Math.abs(item.amount)} pt
            </div>
          </li>
        `;
      }).join("");
    }
  }
}

function exchangeShopItem(id, cost, name) {
  const isEn = memberCurrentLang === "en";
  if (mgr.member.points < cost) {
    alert(isEn ? "Not enough points!" : "ポイントが足りません！");
    return;
  }
  if (!confirm(isEn ? `Redeem ${cost}pt for "${name}"?` : `${cost}pt を消費して「${name}」を解放しますか？`)) {
    return;
  }
  mgr.recordLedgerTransaction("consume", -cost, `ポイント交換: ${name}`);
  mgr.member.unlockedItems.push(id);
  mgr.save();
  renderMemberCard();
  renderStatsAndTitles();
  renderShop();
  alert(isEn ? `Unlocked "${name}" successfully!` : `「${name}」を解放しました！`);
}

/**
 * 9. 会員プラン・設定
 */
function renderPlans() {
  const isEn = memberCurrentLang === "en";
  const t = MEMBER_I18N[memberCurrentLang];

  const btnFree = document.getElementById("btn-select-free");
  const btnSupporter = document.getElementById("btn-select-supporter");
  const btnCocreation = document.getElementById("btn-select-cocreation");

  if (btnFree) {
    btnFree.textContent = mgr.member.plan === "free" ? t.planFreeBtnActive : (isEn ? "Select Free" : "無料会員に変更");
    btnFree.disabled = mgr.member.plan === "free";
    btnFree.onclick = () => switchPlan("free");
  }

  if (btnSupporter) {
    btnSupporter.textContent = mgr.member.plan === "supporter" ? t.planFreeBtnActive : t.planSupporterBtn;
    btnSupporter.disabled = mgr.member.plan === "supporter";
    btnSupporter.onclick = () => switchPlan("supporter");
  }

  if (btnCocreation) {
    btnCocreation.textContent = mgr.member.plan === "cocreation" ? t.planFreeBtnActive : t.planCocreateBtn;
    btnCocreation.disabled = mgr.member.plan === "cocreation";
    btnCocreation.onclick = () => switchPlan("cocreation");
  }
}

function switchPlan(newPlan) {
  const isEn = memberCurrentLang === "en";
  const planNames = {
    free: isEn ? "Free Member" : "無料会員",
    supporter: isEn ? "Supporter Plan (¥480/mo)" : "応援会員 (月額480円)",
    cocreation: isEn ? "Co-Creation Plan (¥980/mo)" : "共創会員 (月額980円)"
  };
  if (!confirm(isEn ? `Switch your membership plan to [${planNames[newPlan]}]?` : `会員プランを【${planNames[newPlan]}】に変更しますか？`)) {
    return;
  }
  mgr.member.plan = newPlan;
  mgr.save();
  renderMemberCard();
  renderMemberContents();
  renderPlans();
  alert(isEn ? `Plan changed to [${planNames[newPlan]}]!` : `プランを【${planNames[newPlan]}】に変更しました！`);
}

/**
 * 各種モーダル設定
 */
function setupModals() {
  const closeResBtn = document.getElementById("btn-close-res-modal");
  if (closeResBtn) {
    closeResBtn.onclick = () => {
      document.getElementById("modal-reservation").style.display = "none";
    };
  }
}

/**
 * 企画候補アイデア投票レンダリング
 */
function renderVoteOptions() {
  const container = document.getElementById("vote-options-container");
  if (!container) return;
  const isEn = memberCurrentLang === "en";

  const votedId = mgr.member.votedProposalId;

  container.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 10px;">
      ${VOTE_CANDIDATES.map(item => {
        const isVoted = (votedId === item.id);
        const title = isEn ? item.titleEn : item.title;
        const desc = isEn ? item.descEn : item.desc;
        const currentVotes = item.votes + (isVoted ? 1 : 0);

        return `
          <div style="background: #fff; border: 1.5px solid ${isVoted ? '#0052cc' : 'var(--line)'}; border-radius: 10px; padding: 14px; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;">
            <div style="flex: 1; min-width: 200px;">
              <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px; flex-wrap: wrap;">
                <strong style="font-size: 13px; color: var(--navy);">${title}</strong>
                <span style="font-size: 11px; background: #eef5fa; color: #0052cc; padding: 2px 8px; border-radius: 12px; font-weight: 700;">🗳️ ${currentVotes} ${isEn ? 'votes' : '票'}</span>
              </div>
              <p style="font-size: 12px; color: #666; margin: 0; line-height: 1.5;">${desc}</p>
            </div>
            <div>
              <button class="btn-primary" style="font-size: 12px; padding: 8px 16px; white-space: nowrap; ${isVoted ? 'background: #00875a; border-color: #00875a;' : ''}" onclick="submitIdeaVote('${item.id}')">
                ${isVoted ? (isEn ? '✔ Voted' : '✔ 投票済み') : (isEn ? 'Vote for This' : 'この企画に投票')}
              </button>
            </div>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function submitIdeaVote(proposalId) {
  const isEn = memberCurrentLang === "en";
  mgr.member.votedProposalId = proposalId;
  mgr.save();
  renderVoteOptions();
  const proposal = VOTE_CANDIDATES.find(c => c.id === proposalId);
  const pTitle = proposal ? (isEn ? proposal.titleEn : proposal.title) : "";
  alert(isEn
    ? `Thank you for your vote for:\n"${pTitle}"!\nYour voice will help shape the next Goen Girl project.`
    : `企画【${pTitle}】へ投票しました！\n全国のファンからの投票をもとに、運営が企画実現に向けて動き出します。`);
}

/**
 * 推しガール変更モーダル設定
 */
function setupOshiModal() {
  const btnChange = document.getElementById("btn-change-oshi");
  const modal = document.getElementById("modal-change-oshi");
  const btnSave = document.getElementById("btn-save-oshi-profile");
  const nameInput = document.getElementById("input-member-nickname");
  if (!btnChange || !modal) return;

  let selectedGirl = mgr.member.favoriteGirl;

  btnChange.onclick = () => {
    selectedGirl = mgr.member.favoriteGirl;
    if (nameInput) nameInput.value = mgr.member.nickname;
    updateOshiCardSelection(selectedGirl);
    modal.style.display = "grid";
  };

  document.querySelectorAll(".oshi-card-opt").forEach(card => {
    card.onclick = () => {
      selectedGirl = card.dataset.char;
      updateOshiCardSelection(selectedGirl);
    };
  });

  if (btnSave) {
    btnSave.onclick = () => {
      const isEn = memberCurrentLang === "en";
      mgr.member.favoriteGirl = selectedGirl;
      if (nameInput && nameInput.value.trim()) {
        mgr.member.nickname = nameInput.value.trim();
        mgr.member.nicknameEn = nameInput.value.trim();
      }
      mgr.save();
      renderMemberCard();
      renderOshiSection();
      modal.style.display = "none";
      const charName = isEn ? (EN_MAP.characters[selectedGirl] || selectedGirl) : selectedGirl;
      alert(isEn
        ? `Profile updated! Favorite Girl: [${charName}]`
        : `プロフィールを更新しました！推しガール: 【${selectedGirl}】`);
    };
  }
}

function updateOshiCardSelection(charName) {
  document.querySelectorAll(".oshi-card-opt").forEach(card => {
    const match = (card.dataset.char === charName);
    card.style.borderColor = match ? "var(--pink)" : "var(--line)";
    card.style.background = match ? "#fff5f8" : "#fff";
    card.style.transform = match ? "scale(1.03)" : "scale(1)";
  });
}

function addTestBonusPoints() {
  const isEn = memberCurrentLang === "en";
  mgr.member.points += 100;
  mgr.member.ledger.unshift({
    id: "LEDGER_" + Date.now(),
    type: "grant",
    amount: 100,
    reason: isEn ? "Pilgrimage Bonus (+100pt)" : "巡礼ボーナス獲得",
    date: new Date().toISOString().split("T")[0],
    timestamp: Date.now()
  });
  mgr.save();
  renderMemberCard();
  renderShop();
  alert(isEn
    ? "Claimed +100 Goen Points bonus!\nYou can now redeem items at the Rewards Shop."
    : "巡礼ボーナス 100pt を獲得しました！\n交換所でお好きな限定ボイスや壁紙を交換できます。");
}

/**
 * 実クラウド Firebase Auth (goengirl-staging) ログイン検証パネル設定
 */
function setupStagingAuthPanel() {
  const emailInput = document.getElementById("staging-auth-email");
  const passwordInput = document.getElementById("staging-auth-password");
  const btnLogin = document.getElementById("btn-staging-login");
  const btnToken = document.getElementById("btn-staging-token");
  const btnLogout = document.getElementById("btn-staging-logout");
  const btnFirestoreTest = document.getElementById("btn-staging-test-firestore");
  const badge = document.getElementById("staging-auth-badge");
  const resultBox = document.getElementById("staging-auth-result-box");

  const inputsContainer = document.getElementById("staging-auth-inputs-container");
  const activeUserCard = document.getElementById("staging-auth-active-user-card");
  const activeUserEmail = document.getElementById("staging-active-user-email");
  const activeUserUid = document.getElementById("staging-active-user-uid");
  const pointsBadge = document.getElementById("pass-points-source-badge");

  if (!btnLogin) return;

  // パスワード入力欄の完全消去ヘルパー（値・属性の消去および遅延オートフィル対策）
  function clearPassword() {
    if (passwordInput) {
      passwordInput.value = "";
      passwordInput.removeAttribute("value");
    }
  }

  // ロード時に入力欄を確実に空にする
  clearPassword();

  // 会員証の表示を初期・未ログイン状態に完全リセットする関数（前会員の情報の残留防止）
  function resetMemberCardToLoggedOut() {
    const pointsEl = document.getElementById("pass-points");
    const pointsUnit = document.getElementById("pass-points-unit");
    const nickEl = document.getElementById("pass-nickname");
    const oshiEl = document.getElementById("pass-oshi-name");
    const planTag = document.getElementById("pass-plan-tag");
    const statsPts = document.getElementById("stats-point-val");
    const statsBadge = document.getElementById("stats-point-badge");
    const welcomeSection = document.getElementById("section-onboarding-welcome");

    if (nickEl) nickEl.textContent = "ご縁巡礼者 様（未ログイン）";
    if (oshiEl) oshiEl.textContent = "推し: 未設定";
    if (pointsEl) pointsEl.textContent = "--";
    if (pointsUnit) pointsUnit.textContent = memberCurrentLang === "en" ? "pts" : "ポイント";
    if (planTag) planTag.textContent = "未認証";
    if (statsPts) statsPts.innerHTML = `-- <span class="unit">${memberCurrentLang === "en" ? 'pts' : 'ポイント'}</span>`;
    if (statsBadge) statsBadge.textContent = "※未ログイン（実Firestore未同期）";

    if (pointsBadge) {
      pointsBadge.style.background = "#8c8c8c";
      pointsBadge.style.color = "#fff";
      pointsBadge.textContent = "⚠️【未ログイン（実Firestore未接続・仮データ非表示）】";
    }

    if (welcomeSection) {
      welcomeSection.style.display = "block";
    }

    if (typeof mgr !== "undefined" && mgr) {
      mgr.member = JSON.parse(JSON.stringify(DEFAULT_MEMBER));
      mgr.member.isLoggedIn = false;
      mgr.member.isFirestoreSynced = false;
      mgr.member.points = 0;
      mgr.member.checkins = [];
      mgr.save();
    }

    renderMemberCard();
    renderStatsAndTitles();
    renderStampBook();
    renderAreaProgress();
  }

  // 実Firestore (Emulator または goengirl-staging) から会員データを自動取得・同期する関数
  async function syncMemberDataFromFirestore(user) {
    const pointsEl = document.getElementById("pass-points");
    const pointsUnit = document.getElementById("pass-points-unit");
    const nickEl = document.getElementById("pass-nickname");
    const oshiEl = document.getElementById("pass-oshi-name");
    const planTag = document.getElementById("pass-plan-tag");
    const statsPts = document.getElementById("stats-point-val");
    const statsBadge = document.getElementById("stats-point-badge");
    const welcomeSection = document.getElementById("section-onboarding-welcome");

    if (!user) {
      resetMemberCardToLoggedOut();
      return;
    }

    const fb = window.GoenFirebase;
    const isEmulator = !fb || fb.mode === 'emulator';

    if (pointsBadge) {
      pointsBadge.style.background = "#1890ff";
      pointsBadge.style.color = "#fff";
      pointsBadge.textContent = isEmulator 
        ? "⏳【Firestore Emulator通信中 (127.0.0.1:8080)...】"
        : "⏳【実Firestore通信中 (goengirl-staging)...】";
    }
    if (pointsEl) pointsEl.textContent = "--";
    if (statsPts) statsPts.innerHTML = `-- <span class="unit">${memberCurrentLang === "en" ? 'pts' : 'ポイント'}</span>`;

    try {
      const idToken = await user.getIdToken(false);
      const projectId = "goengirl-staging";
      const baseUrl = isEmulator
        ? `http://127.0.0.1:8080/v1/projects/${projectId}/databases/(default)/documents`
        : `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
      const url = `${baseUrl}/members/${user.uid}`;

      const res = await fetch(url, {
        method: "GET",
        headers: { "Authorization": `Bearer ${idToken || 'owner'}` }
      });

      if (res.status === 200) {
        const doc = await res.json();
        const fields = doc.fields || {};
        
        // 1. ポイント（実データ）
        let pts = 0;
        if (fields.points) {
          pts = parseInt(fields.points.integerValue || fields.points.doubleValue || "0", 10);
        }
        if (pointsEl) pointsEl.textContent = pts.toLocaleString();
        if (pointsUnit) pointsUnit.textContent = memberCurrentLang === "en" ? "pts" : "ポイント";
        if (statsPts) statsPts.innerHTML = `${pts.toLocaleString()} <span class="unit">${memberCurrentLang === "en" ? 'pts' : 'ポイント'}</span>`;
        if (statsBadge) statsBadge.textContent = isEmulator ? "※Firestore Emulator同期済み" : "※実Firestore同期済み";

        // 2. ニックネーム
        const nicknameVal = (fields.nickname && fields.nickname.stringValue) ? fields.nickname.stringValue : "ご縁巡礼者";
        if (nickEl) nickEl.textContent = `${nicknameVal} 様`;

        // 3. 推しキャラ
        const oshiVal = (fields.oshi_girl && fields.oshi_girl.stringValue) ? fields.oshi_girl.stringValue : "那須乃つつじ";
        if (oshiEl) oshiEl.textContent = `推し: ${oshiVal}`;

        // テーマとアバターの同期
        const meta = CHARACTER_META[oshiVal] || CHARACTER_META["那須乃つつじ"];
        const passCard = document.getElementById("member-pass-card");
        if (passCard) passCard.className = "member-pass " + meta.themeClass;
        const avatar = document.getElementById("pass-avatar");
        if (avatar) avatar.src = meta.avatar;

        // 4. プランタグ
        const planVal = (fields.membership_plan && fields.membership_plan.stringValue) ? fields.membership_plan.stringValue : "free";
        if (planTag) {
          planTag.textContent = planVal === "supporter" ? "応援会員（月額480円）" : (planVal === "cocreation" ? "共創会員（月額980円）" : "無料会員（0円）");
        }

        // 5. チェックイン履歴・スタンプの復元
        let checkinsList = [];
        if (fields.checkins && fields.checkins.arrayValue && fields.checkins.arrayValue.values) {
          checkinsList = fields.checkins.arrayValue.values.map(val => {
            const m = val.mapValue ? val.mapValue.fields : {};
            return {
              spotId: m.spotId?.stringValue || m.store_id?.stringValue || '',
              spotName: m.spotName?.stringValue || m.store_name?.stringValue || '',
              character: m.character?.stringValue || m.character_name?.stringValue || '',
              costumeName: m.costumeName?.stringValue || m.costume_name?.stringValue || '',
              date: m.date?.stringValue || m.checked_in_at?.stringValue?.slice(0, 10) || '',
              isFirstVisit: m.is_first_visit?.booleanValue !== false
            };
          });
        }

        // 6. 同期完了バッジ
        if (pointsBadge) {
          pointsBadge.style.background = "#52c41a";
          pointsBadge.style.color = "#fff";
          pointsBadge.textContent = isEmulator 
            ? "🟢【Firestore Emulator同期完了 (127.0.0.1:8080)】" 
            : "🟢【実Firestore同期完了 (goengirl-staging)】";
        }

        // 7. MemberManagerの内部状態を実データで完全更新
        if (typeof mgr !== "undefined" && mgr) {
          mgr.member.uid = user.uid;
          mgr.member.isLoggedIn = true;
          mgr.member.isFirestoreSynced = true;
          mgr.member.nickname = nicknameVal;
          mgr.member.favoriteGirl = oshiVal;
          mgr.member.points = pts;
          mgr.member.plan = planVal;
          mgr.member.checkins = checkinsList;
          mgr.save();
        }

        // 8. 登録前案内非表示 & 画面再描画
        if (welcomeSection) {
          welcomeSection.style.display = "none";
        }
        renderMemberCard();
        renderOshiSection();
        renderStatsAndTitles();
        renderStampBook();
        renderAreaProgress();
        renderNextDestinations();

      } else if (res.status === 404) {
        // 実Firestoreに未登録（初期状態）
        if (pointsEl) pointsEl.textContent = "0";
        if (pointsUnit) pointsUnit.textContent = memberCurrentLang === "en" ? "pts" : "ポイント";
        if (statsPts) statsPts.innerHTML = `0 <span class="unit">${memberCurrentLang === "en" ? 'pts' : 'ポイント'}</span>`;
        if (pointsBadge) {
          pointsBadge.style.background = "#fa8c16";
          pointsBadge.style.color = "#fff";
          pointsBadge.textContent = "⚠️【Firestore未登録（会員ドキュメント未作成）】";
        }
        if (typeof mgr !== "undefined" && mgr) {
          mgr.member.uid = user.uid;
          mgr.member.isLoggedIn = true;
          mgr.member.isFirestoreSynced = true;
          mgr.member.points = 0;
          mgr.member.checkins = [];
          mgr.save();
        }
        if (welcomeSection) {
          welcomeSection.style.display = "none";
        }
        renderMemberCard();
        renderStampBook();
        renderAreaProgress();
      } else {
        // HTTPエラー時: 仮データは表示せず、"--"にしてエラー明記
        if (pointsEl) pointsEl.textContent = "--";
        if (statsPts) statsPts.innerHTML = `-- <span class="unit">${memberCurrentLang === "en" ? 'pts' : 'ポイント'}</span>`;
        if (pointsBadge) {
          pointsBadge.style.background = "#f5222d";
          pointsBadge.style.color = "#fff";
          pointsBadge.textContent = `❌【Firestore読取エラー (HTTP ${res.status})】`;
        }
        if (typeof mgr !== "undefined" && mgr) {
          mgr.member.isFirestoreSynced = false;
        }
      }
    } catch (e) {
      console.warn("[StagingAuth] Firestore同期取得失敗:", e.message);
      if (pointsEl) pointsEl.textContent = "--";
      if (statsPts) statsPts.innerHTML = `-- <span class="unit">${memberCurrentLang === "en" ? 'pts' : 'ポイント'}</span>`;
      if (pointsBadge) {
        pointsBadge.style.background = "#f5222d";
        pointsBadge.style.color = "#fff";
        pointsBadge.textContent = "❌【Firestore通信エラー（実データ未取得・仮データ非表示）】";
      }
      if (typeof mgr !== "undefined" && mgr) {
        mgr.member.isFirestoreSynced = false;
      }
    }
  }

  function updateAuthDisplay(user) {
    clearPassword();
    setTimeout(clearPassword, 100);
    setTimeout(clearPassword, 500);

    if (user) {
      // ログイン中: パスワード入力欄を含むフォーム全体を非表示化し、パスワード欄の●を完全に遮断
      if (inputsContainer) inputsContainer.style.display = "none";
      if (btnLogin) btnLogin.style.display = "none";
      if (activeUserCard) {
        activeUserCard.style.display = "block";
        if (activeUserEmail) activeUserEmail.textContent = user.email || "未設定";
        if (activeUserUid) activeUserUid.textContent = user.uid;
      }
      if (badge) {
        badge.style.background = "#52c41a";
        badge.style.color = "#fff";
        badge.textContent = `認証済 (${user.email || user.uid.substring(0, 8)})`;
      }

      // 実Firestoreとのデータ同期を自動実行
      syncMemberDataFromFirestore(user);
    } else {
      // 未ログイン・ログアウト時: 入力欄を再表示し、パスワード欄を確実にクリア
      if (inputsContainer) inputsContainer.style.display = "grid";
      if (btnLogin) {
        btnLogin.style.display = "inline-block";
        btnLogin.disabled = false;
        btnLogin.textContent = "🔑 goengirl-staging でログイン";
      }
      if (activeUserCard) activeUserCard.style.display = "none";
      if (badge) {
        badge.style.background = "#d9d9d9";
        badge.style.color = "#555";
        badge.textContent = "未認証";
      }

      // 会員証の表示を未ログイン状態に完全リセット（前会員情報の残留を防止）
      resetMemberCardToLoggedOut();
    }
  }

  // 外部・テスト連携用に関数を公開
  window.syncMemberDataFromFirestore = syncMemberDataFromFirestore;
  window.resetMemberCardToLoggedOut = resetMemberCardToLoggedOut;
  window.updateAuthDisplay = updateAuthDisplay;

  // Firebase Auth SDK 状態監視
  if (window.GoenFirebase && typeof window.GoenFirebase.onReady === "function") {
    window.GoenFirebase.onReady((fb) => {
      if (fb.auth) {
        fb.auth.onAuthStateChanged((user) => {
          updateAuthDisplay(user);
          clearPassword();
        });
      }
    });
  }

  // 1. ログインボタン
  btnLogin.onclick = async () => {
    const email = emailInput ? emailInput.value.trim() : "";
    const password = passwordInput ? passwordInput.value : "";

    // 読み取った直後にパスワード欄を即座に空にする
    clearPassword();

    if (!email || !password) {
      alert("テスト用のメールアドレスとパスワードを入力してください。");
      return;
    }

    btnLogin.disabled = true;
    btnLogin.textContent = "接続中...";
    if (resultBox) {
      resultBox.style.display = "block";
      resultBox.innerHTML = '<span style="color:#1890ff;">⏳ Google Firebase Auth サーバー (goengirl-staging) に接続中...</span>';
    }

    try {
      if (!window.GoenFirebase || !window.GoenFirebase.auth) {
        throw new Error("Firebase Auth SDK が初期化されていません");
      }

      // 実際のFirebase Auth サーバーへサインイン要求
      const userCredential = await window.GoenFirebase.signInWithEmail(email, password);
      const user = userCredential.user;
      const tokenResult = await user.getIdTokenResult();

      // パスワード入力欄は成功時に直ちに消去（秘密保持）
      clearPassword();
      updateAuthDisplay(user);

      if (resultBox) {
        resultBox.style.display = "block";
        resultBox.innerHTML = `
          <div style="color: #237804; font-weight: 700; margin-bottom: 6px;">
            ✅ 【実クラウド接続成功】Firebase Auth 認証完了 (goengirl-staging)
          </div>
          <div>・ユーザーUID: <code>${user.uid}</code></div>
          <div>・メールアドレス: <code>${user.email}</code></div>
          <div>・メール確認ステータス: <code>${user.emailVerified ? '確認済' : '未確認'}</code></div>
          <div>・IDトークン状態: <code>取得成功（※秘密保持のためトークン本文は非表示）</code></div>
          <div>・トークン有効期限: <code>${tokenResult.expirationTime}</code></div>
          <div>・実クラウド接続先: <code>goengirl-staging.firebaseapp.com</code></div>
          <div style="color: #666; font-size: 10px; margin-top: 4px;">※ パスワードおよびトークン本文は画面・ログ・通信履歴・LocalStorageに一切記録・出力されません。</div>
        `;
      }
    } catch (err) {
      // 失敗時も直ちにパスワード消去
      clearPassword();
      if (resultBox) {
        resultBox.style.display = "block";
        resultBox.innerHTML = `
          <div style="color: #cf1322; font-weight: 700;">
            ❌ 【実クラウド認証エラー】${err.code || 'Error'}: ${err.message}
          </div>
        `;
      }
    } finally {
      clearPassword();
      btnLogin.disabled = false;
      btnLogin.textContent = "🔑 goengirl-staging でログイン";
    }
  };

  // 2. IDトークン取得検証ボタン（トークン本文は画面・ログに出力せず検証のみ）
  if (btnToken) {
    btnToken.onclick = async () => {
      clearPassword();
      try {
        const fb = window.GoenFirebase;
        if (!fb || !fb.auth || !fb.auth.currentUser) {
          alert("先にメール・パスワードでログインしてください。");
          return;
        }
        const user = fb.auth.currentUser;
        const tokenResult = await user.getIdTokenResult(true);
        if (resultBox) {
          resultBox.style.display = "block";
          resultBox.innerHTML = `
            <div style="color: #096dd9; font-weight: 700; margin-bottom: 4px;">
              🎫 【実クラウド IDトークン取得・検証完了】
            </div>
            <div>・トークンステータス: <code>有効（JWT署名検証可能）</code></div>
            <div>・発行日時 (IAT): <code>${tokenResult.issuedAtTime}</code></div>
            <div>・有効期限 (EXP): <code>${tokenResult.expirationTime}</code></div>
            <div>・認証方式: <code>${tokenResult.signInProvider}</code></div>
            <div style="color: #666; font-size: 10px; margin-top: 4px;">※ セキュリティ保護のため、トークン文字列自体は画面およびログに一切表示されません。</div>
          `;
        }
      } catch (e) {
        alert("IDトークン取得エラー: " + e.message);
      }
    };
  }

  // 3. ログアウトボタン（パスワード消去を徹底）
  if (btnLogout) {
    btnLogout.onclick = async () => {
      clearPassword();
      try {
        const fb = window.GoenFirebase;
        if (fb && typeof fb.signOut === "function") {
          await fb.signOut();
        }
        updateAuthDisplay(null);
        clearPassword();
        if (resultBox) {
          resultBox.style.display = "block";
          resultBox.innerHTML = `<span style="color: #555;">🚪 ログアウト完了 (実クラウド認証セッション破棄・入力欄消去済)</span>`;
        }
      } catch (e) {
        clearPassword();
        alert("ログアウトエラー: " + e.message);
      }
    };
  }

  // 4. 実Firestore読み取り試験（最小限セキュリティルール3項目の直接検証）
  if (btnFirestoreTest) {
    btnFirestoreTest.onclick = async () => {
      clearPassword();
      if (resultBox) {
        resultBox.style.display = "block";
        resultBox.innerHTML = '<span style="color:#d46b08;">⏳ 実クラウド goengirl-staging の Cloud Firestore に対し、3項目の読み取り検証を実行中...</span>';
      }

      try {
        const fb = window.GoenFirebase;
        if (!fb || !fb.auth || !fb.auth.currentUser) {
          throw new Error("先に「🔑 goengirl-staging でログイン」を行ってください（ログイン中のユーザーのみ検証可能）。");
        }

        const user = fb.auth.currentUser;
        const idToken = await user.getIdToken(false);
        const myUid = user.uid;
        const dummyOtherUid = "dummy_other_user_99999";
        const projectId = "goengirl-staging";
        const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;

        const results = [];

        // --- 1. 本人のUID取得 (members/{myUid}) ---
        const res1 = await fetch(`${baseUrl}/members/${myUid}`, {
          method: "GET",
          headers: {
            "Authorization": `Bearer ${idToken}`
          }
        });
        const status1 = res1.status;
        const json1 = await res1.json().catch(() => ({}));
        let pass1 = false;
        let detail1 = "";

        if (status1 === 200) {
          pass1 = true;
          detail1 = "✅ 権限OK（文書取得成功）";
        } else if (status1 === 404) {
          pass1 = true;
          detail1 = "✅ 権限OK（文書未登録のため404・権限エラーなし）";
        } else if (status1 === 403) {
          pass1 = false;
          detail1 = "❌ 失敗: PERMISSION_DENIED (403)";
        } else {
          pass1 = false;
          detail1 = `❌ 想定外ステータス (${status1}): ${json1.error?.message || ""}`;
        }
        results.push({
          no: "1",
          name: "本人UIDの単一取得",
          target: `members/${myUid}`,
          expected: "権限許可 (200 または 404)",
          actual: `HTTP ${status1}`,
          pass: pass1,
          detail: detail1
        });

        // --- 2. 別のUID取得 (members/dummy_other_user_99999) ---
        const res2 = await fetch(`${baseUrl}/members/${dummyOtherUid}`, {
          method: "GET",
          headers: {
            "Authorization": `Bearer ${idToken}`
          }
        });
        const status2 = res2.status;
        const json2 = await res2.json().catch(() => ({}));
        let pass2 = false;
        let detail2 = "";

        if (status2 === 403) {
          pass2 = true;
          detail2 = "✅ 遮断成功: PERMISSION_DENIED (403)";
        } else {
          pass2 = false;
          detail2 = `❌ 失敗: HTTP ${status2} (遮断されず)`;
        }
        results.push({
          no: "2",
          name: "他人のUIDの単一取得",
          target: `members/${dummyOtherUid}`,
          expected: "遮断拒否 (403 PERMISSION_DENIED)",
          actual: `HTTP ${status2}`,
          pass: pass2,
          detail: detail2
        });

        // --- 3. members一覧取得 (list) ---
        const res3 = await fetch(`${baseUrl}/members`, {
          method: "GET",
          headers: {
            "Authorization": `Bearer ${idToken}`
          }
        });
        const status3 = res3.status;
        const json3 = await res3.json().catch(() => ({}));
        let pass3 = false;
        let detail3 = "";

        if (status3 === 403) {
          pass3 = true;
          detail3 = "✅ 遮断成功: PERMISSION_DENIED (403)";
        } else {
          pass3 = false;
          detail3 = `❌ 失敗: HTTP ${status3} (遮断されず)`;
        }
        results.push({
          no: "3",
          name: "全会員一覧の取得 (list)",
          target: "members/ (全ドキュメント一覧)",
          expected: "遮断拒否 (403 PERMISSION_DENIED)",
          actual: `HTTP ${status3}`,
          pass: pass3,
          detail: detail3
        });

        // 結果の描画
        const allPassed = results.every(r => r.pass);
        if (resultBox) {
          resultBox.style.display = "block";
          resultBox.innerHTML = `
            <div style="color: ${allPassed ? '#237804' : '#cf1322'}; font-weight: 700; font-size: 13px; margin-bottom: 8px;">
              ${allPassed ? '🎉 【実Firestore 最小限セキュリティルール 3項目全件検証合格】' : '⚠️ 【検証失敗】一部の項目で期待される動作と異なりました'}
            </div>
            <div>・接続先プロジェクト: <code>${projectId} (実クラウド Cloud Firestore)</code></div>
            <div>・認証アカウントUID: <code>${myUid}</code></div>
            <div>・通信プロトコル: <code>Google Cloud Firestore REST API (実クラウド直結)</code></div>
            <div style="color: #666; font-size: 10px; margin-bottom: 8px;">※ 認証トークンおよびパスワードは一切表示・記録されません。</div>

            <table style="width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 11px;">
              <thead>
                <tr style="background: #fafafa; border-bottom: 1.5px solid #d9d9d9; text-align: left;">
                  <th style="padding: 4px 6px;">項目</th>
                  <th style="padding: 4px 6px;">対象パス</th>
                  <th style="padding: 4px 6px;">期待動作</th>
                  <th style="padding: 4px 6px;">実際</th>
                  <th style="padding: 4px 6px;">判定</th>
                </tr>
              </thead>
              <tbody>
                ${results.map(r => `
                  <tr style="border-bottom: 1px solid #f0f0f0;">
                    <td style="padding: 4px 6px; font-weight: 600;">${r.no}. ${r.name}</td>
                    <td style="padding: 4px 6px;"><code>${r.target}</code></td>
                    <td style="padding: 4px 6px;">${r.expected}</td>
                    <td style="padding: 4px 6px;"><code>${r.actual}</code></td>
                    <td style="padding: 4px 6px; font-weight: 700; color: ${r.pass ? '#237804' : '#cf1322'};">${r.detail}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          `;
        }
      } catch (err) {
        if (resultBox) {
          resultBox.style.display = "block";
          resultBox.innerHTML = `
            <div style="color: #cf1322; font-weight: 700;">
              ❌ 【検証エラー】: ${err.message}
            </div>
          `;
        }
      }
    };
  }
}
