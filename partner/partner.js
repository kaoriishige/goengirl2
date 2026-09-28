/**
 * ご縁ガール 企業・店舗パートナー管理ポータル スクリプト
 */

const PARTNER_STORAGE_KEY = "goen_girl_partner_db";
const ADMIN_STORAGE_KEY = "goen_girl_admin_db_permanent";
let selectedVideoRequestAssets = [];
const selectedVideoRequestAssetPreviewUrls = new Map();

// デフォルトデータ（店舗初期データ）
const DEFAULT_PARTNER_DB = {
  // C001: 那須ミッドシティホテル
  "C001": {
    info: {
      id: "C001",
      name: "那須ミッドシティホテル",
      industry: "ホテル・旅館",
      representative: "泉 道夫",
      phone: "0287671400",
      email: "izumi@nasu-midcity.com",
      address: "栃木県那須塩原市方京1-1-10",
      character: "狩野みるく",
      characterImg: "../assets/karino-milk.png",
      costume: "ホテル制服コラボ衣装 設置中",
      plan: "PR動画月4本プラン + 等身大パネル",
      status: "契約中"
    },
    deliveries: [
      {
        id: "DELIV_01",
        type: "self",
        title: "【那須塩原駅徒歩3分】那須観光・ビジネスの特等席！那須ミッドシティホテルへようこそ🌸",
        caption: "JR那須塩原駅西口から徒歩3分の好アクセス！✨\n清潔で心地よい客室と、地元の旬の味覚をふんだんに取り入れた朝食ビュッフェが大好評のホテルです🏨\n\nロビーでは那須塩原市の守護ガール「狩野みるくちゃん」の等身大パネルが皆さまをお出迎え中！\nホテル限定のコラボグッズもフロントにて好評販売中です🎁\n那須へのご旅行やワーケーションに、ぜひご縁を結びにいらしてくださいね！\n\n📍栃木県那須塩原市方京1-1-10\n☎ 0287-67-1400\nチェックイン 15:00〜 / チェックアウト 10:00",
        hashtags: "#ご縁ガール #那須ミッドシティホテル #狩野みるく #那須塩原 #那須観光 #那須ホテル #聖地巡礼 #ご当地キャラ #駅近ホテル #栃木旅行",
        videoSrc: "../assets/karino-milk-sample-web.mp4",
        deliveryDate: "2026-09-10",
        posted: true
      },
      {
        id: "DELIV_02",
        type: "neighbor",
        targetShop: "手打ち蕎麦処 柏屋",
        targetSns: "@kashiwaya_soba",
        title: "【ホテルから車で8分】地元民が通う名店！手打ち蕎麦処 柏屋さんの絶品鴨せいろ🥢",
        caption: "那須ミッドシティホテルに泊まったらぜひ立ち寄ってほしい、地元で愛され続ける「手打ち蕎麦処 柏屋」さんをご紹介！✨\n\n地元那須産の厳選そば粉を石臼で丁寧に挽いた十割蕎麦は、芳醇な香りとコシが抜群！\n香ばしく焼き上げた鴨肉と葱の旨味が染み出たつゆでいただく「鴨せいろ」はまさに絶品です😋\n\n当ホテルの守護ガール・狩野みるくちゃんも太鼓判！\nホテルご宿泊の際のランチにぜひ足を運んでみてくださいね🌸\n\n📍那須塩原市大原間\n※取材・掲載ご協力：手打ち蕎麦処 柏屋 様",
        hashtags: "#ご縁ガール #那須グルメ #手打ち蕎麦柏屋 #那須ランチ #鴨せいろ #那須塩原 #那須ミッドシティホテル #狩野みるく #地域周遊",
        videoSrc: "../assets/karino-milk-sample-web.mp4",
        deliveryDate: "2026-09-12",
        posted: true
      },
      {
        id: "DELIV_03",
        type: "neighbor",
        targetShop: "那須高原パン工房 ベルフルール",
        targetSns: "@belles_fleurs_nasu",
        title: "【旅のお土産に】契約農家の完熟とちおとめ使用🍓絶品プレミアムブレッド！",
        caption: "ホテルスタッフもプライベートで買いに通う、那須の人気ベーカリー「ベルフルール」さんをご紹介🥐\n\n一番人気は栃木県産完熟とちおとめを練り込んだ「プレミアムブレッド」！\n袋を開けた瞬間にふわっと広がる甘いイチゴの香りと、もっちりしっとりした食感がたまりません🍓\n\n那須ミッドシティホテルでのご宿泊の帰り道に、ご家族やご友人へのお土産にも大人気です！\nみるくちゃんのアクスタと一緒に写真を撮るのもおすすめですよ✨\n\n📍栃木県那須塩原市\n※取材・掲載ご協力：那須高原パン工房 ベルフルール 様",
        hashtags: "#ご縁ガール #那須パン屋 #ベルフルール #とちおとめブレッド #那須お土産 #那須ミッドシティホテル #狩野みるく #那須スイーツ",
        videoSrc: "../assets/karino-milk-sample-web.mp4",
        deliveryDate: "2026-09-15",
        posted: false
      },
      {
        id: "DELIV_04",
        type: "neighbor",
        targetShop: "黒磯ブロートハイム",
        targetSns: "@kuroiso_brotheim",
        title: "【レトロな黒磯の街歩き】香ばしいドイツパンと自家製ソーセージのサンドイッチ🥪",
        caption: "ホテルから電車で1駅、アートとレトロなカフェで人気の黒磯エリアへ！\n本格的なライ麦パンと手作りデリカテッセンが並ぶ「黒磯ブロートハイム」さんをご紹介します🥨\n\n噛むほどに小麦の旨みが広がるブレッツェルや、ハーブ香る自家製ソーセージサンドはランチやおやつに最高！\n歴史ある街並みを散策しながら、ぜひ立ち寄ってみてくださいね🌸\n\n📍栃木県那須塩原市本町\n※取材・掲載ご協力：黒磯ブロートハイム 様",
        hashtags: "#ご縁ガール #黒磯散策 #黒磯ブロートハイム #那須塩原カフェ #那須ミッドシティホテル #狩野みるく #ドイツパン",
        videoSrc: "../assets/karino-milk-sample-web.mp4",
        deliveryDate: "2026-09-18",
        posted: false
      }
    ],
    neighbors: [
      {
        id: "NB_01",
        name: "手打ち蕎麦処 柏屋",
        category: "飲食店（十割蕎麦・和食）",
        address: "栃木県那須塩原市大原間西1-12-8",
        hours: "11:00〜15:00 / 木曜定休",
        photoUrl: "https://images.unsplash.com/photo-1617196034796-73dfa7b1fd56?auto=format&fit=crop&w=400&q=80",
        googleMapUrl: "https://maps.google.com/?q=手打ち蕎麦処+柏屋",
        reason: "当ホテルから車で約5分！石臼挽き十割蕎麦が絶品でランチに最適です。",
        sns: "@kashiwaya_soba",
        permission: "承諾済み（外観紹介OK）",
        photosCount: 1,
        videoStatus: "外観特化動画 納品済",
        collabStatus: "Instagram共同投稿 完了"
      },
      {
        id: "NB_02",
        name: "那須高原パン工房 ベルフルール",
        category: "ベーカリー・カフェ",
        address: "栃木県那須郡那須町湯本494-15",
        hours: "9:00〜17:00 / 年中無休",
        photoUrl: "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=400&q=80",
        googleMapUrl: "https://maps.google.com/?q=那須高原パン工房+ベルフルール",
        reason: "那須旅行のお土産に大人気！とちおとめブレッドが名物です。",
        sns: "@belles_fleurs_nasu",
        permission: "承諾済み（外観紹介OK）",
        photosCount: 1,
        videoStatus: "外観特化動画 納品済",
        collabStatus: "タグ付けシェア 依頼中"
      },
      {
        id: "NB_03",
        name: "黒磯ブロートハイム",
        category: "ドイツパン・デリ",
        address: "栃木県那須塩原市本町5-2",
        hours: "10:00〜18:00 / 月火定休",
        photoUrl: "https://images.unsplash.com/photo-1586985289688-ca3cf47d3e6e?auto=format&fit=crop&w=400&q=80",
        googleMapUrl: "https://maps.google.com/?q=黒磯ブロートハイム",
        reason: "本格ライ麦パンとサンドイッチ。黒磯街歩きのお供におすすめ。",
        sns: "@kuroiso_brotheim",
        permission: "承諾済み（外観紹介OK）",
        photosCount: 1,
        videoStatus: "外観特化動画 納品済",
        collabStatus: "投稿予定"
      }
    ],
    inquiries: [
      {
        id: "INQ_01",
        date: "2026-09-14 11:30",
        category: "動画に関する相談",
        subject: "10月分の動画でハロウィン限定衣装の紹介を入れたいです",
        message: "お世話になっております。那須ミッドシティホテルの泉です。\n10月のショート動画の1本で、フロントのハロウィン装飾と、みるくちゃんの限定グッズを一緒に紹介したいのですが可能でしょうか？写真素材は来週撮影してアップロードできます。",
        status: "回答済",
        reply: "泉様、いつもありがとうございます！ご縁ガール運営事務局の菊地です。\nハロウィン企画、大変素晴らしいですね！ぜひ10月第1週の動画として制作させていただきたく存じます。「素材提供・企画リクエスト」タブより、写真3〜5枚をお送りいただけますと幸いです。よろしくお願いいたします！"
      }
    ],
    reservations: [
      {
        id: "RES-9801",
        customerName: "佐藤 健一 様 (みるく推し)",
        item: "那須ミッドシティホテル限定 狩野みるく アクリルスタンド",
        date: "2026-09-22",
        price: 1650,
        status: "予約中（未引渡）"
      },
      {
        id: "RES-9802",
        customerName: "高橋 さくら 様",
        item: "ご縁ガール 公式巡礼記念御朱印帳（那須塩原版）",
        date: "2026-09-25",
        price: 2200,
        status: "予約中（未引渡）"
      }
    ]
  },

  // C002: 高野山真言宗 高福寺
  "C002": {
    info: {
      id: "C002",
      name: "高野山真言宗 高福寺",
      industry: "寺社・仏閣",
      representative: "社務所（住職）",
      phone: "0287762301",
      email: "info@nasu-yuzen.jp",
      address: "栃木県那須郡那須町大字高久甲578",
      character: "那須乃つつじ",
      characterImg: "../assets/nasuno-tsutsuji.png",
      costume: "清楚な和装・巫女風コラボ衣装 設置中",
      plan: "PR動画月4本プラン + 等身大パネル",
      status: "契約中"
    },
    deliveries: [
      {
        id: "DELIV_01_C002",
        type: "self",
        title: "【那須の静寂と祈り】弘法大師ゆかりの古刹・高福寺で心洗われるひとときを🌸",
        caption: "緑豊かな自然に抱かれた高野山真言宗「高福寺」。\n境内には那須町の守護ガール・那須乃つつじちゃんの清楚な和装パネルが設置されています✨\n参拝記念の限定御朱印や心安らぐお守りも社務所にて授与中。\n日々の喧騒を離れ、清らかなご縁を結びにお参りくださいね🙏",
        hashtags: "#ご縁ガール #高福寺 #那須乃つつじ #那須町 #寺社巡り #限定御朱印 #パワースポット #和装キャラ",
        videoSrc: "../assets/nasuno-tsutsuji-sample-web.mp4",
        deliveryDate: "2026-09-10",
        posted: true
      },
      {
        id: "DELIV_02_C002",
        type: "neighbor",
        targetShop: "那須湯菜料理 芽瑠鼓",
        targetSns: "@nasu_meruco",
        title: "【参拝のあとに味わう】那須の旬野菜をたっぷり使った身体に優しい和食ランチ🍃",
        caption: "高福寺へのご参拝と合わせてぜひ訪れてほしい、地元野菜の美味しさを引き出す「芽瑠鼓（めるこ）」さんをご紹介！\n色鮮やかな季節の小鉢が並ぶランチは、参拝後の心と身体を優しく満たしてくれます。\n那須乃つつじちゃんもおすすめの癒やしスポットです🌸",
        hashtags: "#ご縁ガール #那須乃つつじ #高福寺 #那須グルメ #芽瑠鼓 #野菜ランチ #那須町観光 #地域周遊",
        videoSrc: "../assets/nasuno-tsutsuji-sample-web.mp4",
        deliveryDate: "2026-09-14",
        posted: false
      }
    ],
    neighbors: [
      {
        id: "NB_C002_01",
        name: "那須湯菜料理 芽瑠鼓",
        category: "飲食店（和食・野菜料理）",
        reason: "お寺から車で5分。参拝客にぴったりの身体に優しい和食コースを提供。",
        sns: "@nasu_meruco",
        permission: "承諾済み（写真使用OK）",
        photosCount: 4,
        videoStatus: "動画完成・納品済",
        collabStatus: "投稿予定"
      }
    ],
    inquiries: [],
    reservations: [
      {
        id: "RES-9803",
        customerName: "鈴木 美咲 様",
        item: "高福寺限定 那須乃つつじ 参拝記念絵馬",
        date: "2026-09-23",
        price: 1200,
        status: "予約中（未引渡）"
      }
    ]
  },

  // C003: 光丸山法輪寺
  "C003": {
    info: {
      id: "C003",
      name: "光丸山法輪寺",
      industry: "観光案内・寺社",
      representative: "案内窓口",
      phone: "0287238700",
      email: "info@ohtawara-tourism.jp",
      address: "栃木県大田原市佐良土1401",
      character: "大俵ちか",
      characterImg: "../assets/otawara-chika.png",
      costume: "天狗・西行桜ゆかりの特製衣装 設置中",
      plan: "PR動画月4本プラン + 等身大パネル",
      status: "契約中"
    },
    deliveries: [
      {
        id: "DELIV_01_C003",
        type: "self",
        title: "【大田原の守護ガール】大俵ちかちゃんがご案内！日本一の巨大天狗面と名刹・光丸山法輪寺👺",
        caption: "西行法師ゆかりの西行桜や、日本一の大天狗面で知られる光丸山法輪寺！\n元気いっぱいな大田原市のご縁ガール「大俵ちかちゃん」の等身大パネルが参拝者の皆様をお出迎え中🏹\n一矢必中！ご縁の矢を放って、最高の出会いとご利益をつかみ取りましょう！",
        hashtags: "#ご縁ガール #光丸山法輪寺 #大俵ちか #大田原市 #大天狗 #西行桜 #パワースポット #聖地巡礼",
        videoSrc: "../assets/otawara-chika-sample-web.mp4",
        deliveryDate: "2026-09-11",
        posted: true
      }
    ],
    neighbors: [
      {
        id: "NB_C003_01",
        name: "なかがわ水遊園",
        category: "観光・水族館",
        reason: "大田原の那珂川の自然を体感できる大人気スポット。ファミリーにもおすすめ。",
        sns: "@nakagawa_aquarium",
        permission: "承諾済み（写真使用OK）",
        photosCount: 5,
        videoStatus: "制作準備中",
        collabStatus: "承諾済み"
      }
    ],
    inquiries: [],
    reservations: []
  }
};

class PartnerStore {
  constructor() {
    this.currentShopId = "C001";
    this.data = this.load();
    this.initCurrentShopFromSessionOrUrl();
  }

  initCurrentShopFromSessionOrUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlShopId = params.get("shopId");
      if (urlShopId && this.data[urlShopId]) {
        this.currentShopId = urlShopId;
        return;
      }
      const sess = sessionStorage.getItem("goen_girl_partner_session");
      if (sess) {
        const parsed = JSON.parse(sess);
        if (parsed.shopId && this.data[parsed.shopId]) {
          this.currentShopId = parsed.shopId;
        }
      }
    } catch (e) {}
  }

  load() {
    try {
      const stored = localStorage.getItem(PARTNER_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && parsed["C001"]) return parsed;
      }
    } catch (e) {
      console.warn("Error loading partner DB:", e);
    }
    // 初期保存
    this.save(DEFAULT_PARTNER_DB);
    return JSON.parse(JSON.stringify(DEFAULT_PARTNER_DB));
  }

  save(data) {
    this.data = data;
    try {
      localStorage.setItem(PARTNER_STORAGE_KEY, JSON.stringify(data));
      // 運営側DBとも一部同期
      this.syncToAdminStore();
    } catch (e) {
      console.error("Save error:", e);
    }
  }

  getCurrentShop() {
    return this.data[this.currentShopId] || this.data["C001"];
  }

  setCurrentShop(shopId) {
    if (this.data[shopId]) {
      this.currentShopId = shopId;
      renderAll();
    }
  }

  // 運営側（admin.js）との連携同期
  syncToAdminStore() {
    try {
      const adminRaw = localStorage.getItem(ADMIN_STORAGE_KEY);
      if (adminRaw) {
        const adminDb = JSON.parse(adminRaw);
        // adminDBにpartnerInquiriesやpartnerRequestsを保持
        adminDb.partnerData = this.data;
        localStorage.setItem(ADMIN_STORAGE_KEY, JSON.stringify(adminDb));
      }
    } catch (e) {}
  }
}

const partnerStore = new PartnerStore();

const SESSION_AUTH_KEY = "goen_girl_partner_session";

// ==========================================================================
// ログイン認証ガード（未ログイン時はログイン画面へ強制リダイレクト）
// ==========================================================================
function checkAuthGuard() {
  try {
    const params = new URLSearchParams(window.location.search);
    // デバッグ・開発用のバイパスオプション
    if (params.get("bypass_auth") === "true") return true;

    const sessionRaw = sessionStorage.getItem(SESSION_AUTH_KEY);
    if (!sessionRaw) {
      // 未ログイン状態：ログイン画面へリダイレクト
      const currentTarget = window.location.pathname + window.location.search;
      window.location.replace(`login.html?redirect=${encodeURIComponent(currentTarget)}`);
      return false;
    }
  } catch (e) {
    console.warn("Auth check error:", e);
  }
  return true;
}

// ==========================================================================
// イベントリスナー初期化
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
  if (!checkAuthGuard()) return;

  setupNavigation();
  setupShopSelect();
  setupForms();
  initPlacesAutocomplete();
  renderAll();
});

function setupNavigation() {
  const navBtns = document.querySelectorAll(".nav-btn[data-tab]");
  navBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      const tabId = btn.getAttribute("data-tab");
      switchTab(tabId);
    });
  });

  if (window.location.hash) {
    const hashTab = window.location.hash.replace("#", "");
    if (document.getElementById(`tab-${hashTab}`)) {
      switchTab(hashTab);
    }
  }

  // モバイルメニュー開閉
  const menuToggle = document.getElementById("btn-toggle-menu");
  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");

  if (menuToggle && sidebar && backdrop) {
    menuToggle.addEventListener("click", () => {
      sidebar.classList.toggle("mobile-open");
      backdrop.classList.toggle("show");
    });
    backdrop.addEventListener("click", () => {
      sidebar.classList.remove("mobile-open");
      backdrop.classList.remove("show");
    });
  }
}

function switchTab(tabId) {
  // ナビボタンのハイライト更新
  document.querySelectorAll(".nav-btn[data-tab]").forEach(b => {
    b.classList.toggle("active", b.getAttribute("data-tab") === tabId);
  });

  // タブペインの表示切り替え
  document.querySelectorAll(".tab-pane").forEach(pane => {
    pane.classList.remove("active");
  });
  const targetPane = document.getElementById(`tab-${tabId}`);
  if (targetPane) {
    targetPane.classList.add("active");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // タイトル更新
  const titles = {
    dashboard: "📊 ダッシュボード",
    "monthly-videos": "③ 動画の進捗・確認・納品",
    "partner-goen-network": "② 紹介先を招待・管理する",
    "self-network-listing": "🏪 自店を紹介先企業・店舗リストへ掲載",
    guide: "📖 設置店まるわかりスタートガイド",
    tieup: "🤝 地域のご縁をつなぐ動画（近隣紹介管理）",
    delivery: "🎬 納品動画・テキスト受取",
    "photo-tips": "📸 画像提供＆発信内容の重要注意点",
    request: "① 自店の動画を運営へ依頼する",
    inquiry: "💬 運営事務局への問い合わせ",
    reservations: "🎫 グッズ現地受取予約管理",
    "pop-download": "🖨️ 店頭POP・販促ツールDL"
  };
  const titleEl = document.getElementById("current-page-title");
  if (titleEl) {
    titleEl.innerHTML = `<span>${titles[tabId] || "提携店舗管理ポータル"}</span>`;
  }
  const backButton = document.getElementById("back-to-dashboard");
  if (backButton) {
    backButton.hidden = tabId === "dashboard";
  }
  if (tabId === "monthly-videos" && window.renderPartnerMonthlyVideoSection) {
    renderPartnerMonthlyVideoSection();
  }
  if (tabId === "partner-goen-network" && window.renderPartnerGoenNetworkTab) {
    renderPartnerGoenNetworkTab();
  }
  if (tabId === "self-network-listing" && window.renderPartnerSelfNetworkListing) {
    renderPartnerSelfNetworkListing();
  }

  // モバイルメニューを閉じる
  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");
  if (sidebar && backdrop) {
    sidebar.classList.remove("mobile-open");
    backdrop.classList.remove("show");
  }
}

function setupShopSelect() {
  const select = document.getElementById("select-partner-shop");
  if (select) {
    select.innerHTML = "";
    Object.keys(partnerStore.data).forEach(shopId => {
      const s = partnerStore.data[shopId];
      const opt = document.createElement("option");
      opt.value = shopId;
      opt.textContent = `${s.info?.name || shopId} (${shopId})`;
      if (shopId === partnerStore.currentShopId) {
        opt.selected = true;
      }
      select.appendChild(opt);
    });

    select.addEventListener("change", (e) => {
      partnerStore.setCurrentShop(e.target.value);
    });
  }
}

function setupForms() {
  // 1. 動画企画・素材リクエスト送信
  const reqTypeSelect = document.getElementById("req-video-type");
  const groupTargetShop = document.getElementById("group-req-target-shop");
  if (reqTypeSelect && groupTargetShop) {
    reqTypeSelect.addEventListener("change", (e) => {
      groupTargetShop.style.display = e.target.value === "neighbor" ? "block" : "none";
    });
  }

  const formRequest = document.getElementById("form-video-request");
  if (formRequest) {
    formRequest.addEventListener("submit", async (e) => {
      e.preventDefault();
      const shop = partnerStore.getCurrentShop();
      const vType = document.getElementById("req-video-type").value;
      const targetShop = document.getElementById("req-target-shop").value;
      const themeTitle = document.getElementById("req-theme-title").value;
      const desc = document.getElementById("req-description").value;
      const statusEl = document.getElementById("video-request-submit-status");

      if (selectedVideoRequestAssets.length < 3 || selectedVideoRequestAssets.length > 5) {
        alert("写真は3枚〜5枚選択してください。");
        return;
      }
      const captions = selectedVideoRequestAssets.map((_, index) => document.getElementById(`req-image-caption-${index}`)?.value.trim() || "");
      if (captions.some(caption => !caption)) {
        alert("すべての写真に「この画像で伝えたいこと」を入力してください。");
        return;
      }
      if (vType === "neighbor" && !targetShop) {
        alert("紹介先を選択してください。紹介先本人の登録・許諾・写真承認が完了した施設だけを選べます。");
        return;
      }
      if (!window.goenApi) {
        alert("動画制作依頼の接続を開始できませんでした。");
        return;
      }

      if (statusEl) { statusEl.style.display = "block"; statusEl.style.color = "var(--info)"; statusEl.textContent = "運営の制作キューへ登録しています…"; }
      const created = await window.goenApi.createVideoProductionRequest({
        request_type: vType === "neighbor" ? "NEIGHBOR" : "SELF",
        target_spot_id: vType === "neighbor" ? targetShop : null,
        theme_title: themeTitle,
        description: desc
      });
      if (!created.ok) {
        if (statusEl) { statusEl.style.color = "var(--primary)"; statusEl.textContent = `送信できませんでした：${created.error}`; }
        return;
      }
      for (let index = 0; index < selectedVideoRequestAssets.length; index += 1) {
        const uploaded = await window.goenApi.uploadVideoProductionRequestAsset(created.data.request_id, selectedVideoRequestAssets[index], captions[index]);
        if (!uploaded.ok) {
          if (statusEl) { statusEl.style.color = "var(--primary)"; statusEl.textContent = `画像の登録に失敗しました：${uploaded.error}`; }
          return;
        }
      }

      if (!shop.requests) shop.requests = [];
      shop.requests.push({
        id: created.data.request_id,
        date: new Date().toLocaleString("ja-JP"),
        type: vType,
        targetShop: vType === "neighbor" ? targetShop : "",
        themeTitle,
        desc,
        status: "運営制作キューへ提出済み"
      });

      partnerStore.save(partnerStore.data);
      alert("✅ 運営の動画制作キューへ登録しました！\n写真の内容と企画をもとに、運営が制作を進めます。");
      if (statusEl) { statusEl.style.color = "var(--success)"; statusEl.textContent = "制作依頼を送信しました。運用管理画面の制作キューに登録済みです。"; }
      formRequest.reset();
      selectedVideoRequestAssetPreviewUrls.forEach(url => URL.revokeObjectURL(url));
      selectedVideoRequestAssetPreviewUrls.clear();
      selectedVideoRequestAssets = [];
      document.getElementById("req-file-preview-list").innerHTML = "";
    });
  }

  // 2. 問い合わせ送信フォーム
  const formInquiry = document.getElementById("form-inquiry-send");
  if (formInquiry) {
    formInquiry.addEventListener("submit", (e) => {
      e.preventDefault();
      const shop = partnerStore.getCurrentShop();
      const category = document.getElementById("inquiry-category").value;
      const subject = document.getElementById("inquiry-subject").value;
      const message = document.getElementById("inquiry-message").value;

      const now = new Date();
      const dateStr = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')} ${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;

      if (!shop.inquiries) shop.inquiries = [];
      shop.inquiries.unshift({
        id: "INQ_" + Date.now(),
        date: dateStr,
        category,
        subject,
        message,
        status: "未対応（受付中）",
        reply: null
      });

      partnerStore.save(partnerStore.data);
      alert("✅ お問い合わせを送信しました！\n内容を確認次第、2営業日以内に本画面にてご回答申し上げます。");
      formInquiry.reset();
      renderInquiries();
      renderDashboard();
    });
  }

  // 3. 近隣紹介先追加モーダルフォーム（Googleプレイス検索連動）
  const formAddNeighbor = document.getElementById("form-add-neighbor");
  if (formAddNeighbor) {
    formAddNeighbor.addEventListener("submit", (e) => {
      e.preventDefault();
      const shop = partnerStore.getCurrentShop();
      const name = document.getElementById("neighbor-name").value;
      const category = document.getElementById("neighbor-category").value;
      const address = document.getElementById("neighbor-address").value || "";
      const photoUrl = document.getElementById("neighbor-photo-url").value || "";
      const photoType = document.getElementById("neighbor-photo-type").value || "exterior";
      const googleMapUrl = document.getElementById("neighbor-map-url").value || "";
      const hours = document.getElementById("neighbor-hours").value || "";
      const reason = document.getElementById("neighbor-reason").value;
      const sns = document.getElementById("neighbor-sns").value;
      const permission = document.getElementById("neighbor-permission").value;

      if (!name) {
        alert("店名を入力し、Googleマップ候補から店舗を選択してください。");
        return;
      }

      let videoStatus = "外観特化動画 自動生成待機";
      if (photoType === "streetview") videoStatus = "ストリートビュー動画 自動生成待機";
      else if (photoType === "map_art") videoStatus = "マップ演出型動画 自動生成待機";
      else if (photoType === "custom") videoStatus = "店舗提供写真動画 自動生成待機";

      if (!shop.neighbors) shop.neighbors = [];
      shop.neighbors.push({
        id: "NB_" + Date.now(),
        name,
        category,
        address,
        hours,
        photoUrl,
        photoType,
        googleMapUrl,
        reason,
        sns: sns || "未設定",
        permission,
        photosCount: 1,
        videoStatus,
        collabStatus: sns && sns !== "未設定" ? "共同投稿 連携準備中" : "単独PR配信"
      });

      partnerStore.save(partnerStore.data);
      closeAddNeighborModal();
      renderNeighbors();
      renderDashboard();
      showToast(`✅ 【${name}】の外観紹介動画の生成リクエストを登録しました！`);
    });
  }
}

// ==========================================================================
// 画面全体レンダリング
// ==========================================================================
function renderAll() {
  renderDashboard();
  renderDeliveries();
  renderNeighbors();
  renderInquiries();
  renderReservations();
  if (window.renderPartnerMonthlyVideoSection) {
    renderPartnerMonthlyVideoSection();
  }
}

// 1. ダッシュボード
function renderDashboard() {
  const shop = partnerStore.getCurrentShop();
  const info = shop.info;
  const videoProjects = window.videoStore ? window.videoStore.getProjects(info.id) : [];
  // 「今月」という曖昧な表示を避け、動画データに実在する対象月を必ず明記する。
  const targetMonth = videoProjects.map(project => project.month).filter(Boolean).sort().at(-1) || '2026-09';
  const [targetYear, targetMonthNumber] = targetMonth.split('-');
  const targetMonthLabel = `${targetYear}年${Number(targetMonthNumber)}月度`;

  // ヒーローカード
  document.getElementById("hero-shop-id").textContent = info.id;
  document.getElementById("hero-shop-name").textContent = info.name;
  document.getElementById("hero-shop-addr").textContent = `📍 ${info.address}`;
  document.getElementById("hero-shop-rep").textContent = `👤 ご担当: ${info.representative} 様`;
  document.getElementById("hero-shop-plan").textContent = `📋 プラン: ${info.plan}`;
  document.getElementById("hero-char-name").textContent = info.character;
  document.getElementById("hero-char-costume").textContent = info.costume;
  
  const avatarImg = document.getElementById("hero-char-avatar");
  if (avatarImg) avatarImg.src = info.characterImg;

  // KPI
  const videoCount = videoProjects.filter(project => project.month === targetMonth).length || (shop.deliveries || []).length;
  document.getElementById("kpi-video-count").innerHTML = `${videoCount} <small style="font-size:14px; font-weight:normal;">/ 4本</small>`;
  const videoLabel = document.getElementById('kpi-video-month-label');
  if (videoLabel) videoLabel.innerHTML = `${targetMonthLabel}の納品動画 <span>🎬</span>`;
  const videoStatus = document.getElementById('kpi-video-month-status');
  if (videoStatus) videoStatus.textContent = `✔ ${targetMonthLabel}分（検証データ）の状況`;
  const ruleTitle = document.getElementById('monthly-rule-title');
  if (ruleTitle) ruleTitle.textContent = `${targetMonthLabel}の動画運用ルール`;
  const ruleMonth = document.getElementById('monthly-rule-month');
  if (ruleMonth) ruleMonth.textContent = `${targetMonthLabel}（検証データ）`;
  
  const neighborCount = (shop.neighbors || []).length;
  document.getElementById("kpi-neighbor-count").innerHTML = `${neighborCount} <small style="font-size:14px; font-weight:normal;">箇所</small>`;

  const pendingResCount = (shop.reservations || []).filter(r => r.status.includes("予約中")).length;
  document.getElementById("kpi-reserve-count").innerHTML = `${pendingResCount} <small style="font-size:14px; font-weight:normal;">件</small>`;

  const lastInquiry = (shop.inquiries || [])[0];
  const inqStatus = lastInquiry ? lastInquiry.status : "なし";
  document.getElementById("kpi-inquiry-status").textContent = inqStatus;

  // バッジ類
  document.getElementById("badge-delivery-count").textContent = `${videoCount}本`;
  document.getElementById("badge-neighbor-count").textContent = `${neighborCount}件`;
  document.getElementById("badge-res-count").textContent = `${pendingResCount}件`;
  document.getElementById("badge-inquiry-count").textContent = `${(shop.inquiries || []).length}件`;

  // 🪧 パネルデザイン承認 ＆ 🛍️ 就労支援施設ステータス連動
  renderPartnerSupplyChainStatus(shop);
}

// サプライチェーン＆パネル承認のレンダリング
function renderPartnerSupplyChainStatus(shop) {
  const info = shop.info;
  const panelImg = document.getElementById("panel-preview-img");
  const panelName = document.getElementById("panel-preview-name");
  const panelBadge = document.getElementById("panel-approval-status-badge");
  const panelShipping = document.getElementById("panel-shipping-info");
  const panelActionArea = document.getElementById("panel-approval-action-area");

  const facilityName = document.getElementById("goods-assigned-facility");
  const goodsBadge = document.getElementById("goods-facility-status-badge");
  const goodsPkg = document.getElementById("goods-pkg-name");
  const goodsStage = document.getElementById("goods-facility-stage");
  const goodsDate = document.getElementById("goods-store-delivery-date");
  const goodsTracking = document.getElementById("goods-tracking-code");

  if (!panelImg) return;

  panelImg.src = info.characterImg;
  panelName.textContent = `${info.character}（${info.costume}）`;

  // 各店舗ごとのサプライチェーン進行度
  if (info.id === "C001") {
    panelBadge.className = "status-pill status-active";
    panelBadge.innerHTML = "✔ 承認済み（設置稼働中）";
    panelShipping.innerHTML = "配送: ヤマト便 [伝票: 3892-1029-4401]";
    panelActionArea.innerHTML = `
      <div style="font-size: 12px; color: #047857; background: #ecfdf5; padding: 8px 12px; border-radius: 4px; border: 1px solid #a7f3d0; display: flex; align-items: center; gap: 6px;">
        <span>✅</span> <span>店舗デザイン承認完了：店頭ロビーにて現在設置稼働中</span>
      </div>
    `;

    facilityName.textContent = "社会福祉法人那須共生会 あおぞらワークス（那須塩原市）";
    goodsBadge.style.background = "#fef3c7";
    goodsBadge.style.color = "#92400e";
    goodsBadge.innerHTML = "🤝 施設にて個別包装中";
    goodsPkg.textContent = "ベーシックパック (アクスタ50個 / 缶バッジ100個)";
    goodsStage.textContent = "施設受入済・1点ずつOPP袋へ丁寧な封入作業中";
    goodsDate.textContent = "2026年9月22日頃（店頭お届け予定）";
    goodsTracking.textContent = "9910-4420-1123 (佐川急便)";
  } else if (info.id === "C002") {
    panelBadge.className = "status-pill status-active";
    panelBadge.innerHTML = "✔ 承認済み（印刷中）";
    panelShipping.innerHTML = "配送: 佐川急便 [伝票: 2841-9902-1188]";
    panelActionArea.innerHTML = `
      <div style="font-size: 12px; color: #0369a1; background: #f0f9ff; padding: 8px 12px; border-radius: 4px; border: 1px solid #bae6fd; display: flex; align-items: center; gap: 6px;">
        <span>🏭</span> <span>デザイン承認済：印刷工場にて制作中（約2営業日後にお届け）</span>
      </div>
    `;

    facilityName.textContent = "社会福祉法人那ナス共生会 あおぞらワークス（那須塩原市）";
    goodsBadge.style.background = "#e0f2fe";
    goodsBadge.style.color = "#0369a1";
    goodsBadge.innerHTML = "🏭 工場製造中（施設納品手配中）";
    goodsPkg.textContent = "スターターパック (アクスタ30個 / 絵馬50枚)";
    goodsStage.textContent = "グッズ工場にて印刷中 ➔ 9/21 就労支援施設へ納品予定";
    goodsDate.textContent = "2026年9月24日頃（店頭お届け予定）";
    goodsTracking.textContent = "工場にて印字済み送り状同梱手配中";
  } else {
    // C003: 未承認
    const isApproved = shop.panelApproved === true;
    if (isApproved) {
      panelBadge.className = "status-pill status-active";
      panelBadge.innerHTML = "✔ 承認完了（印刷所発注済）";
      panelShipping.innerHTML = "配送: 佐川急便 [伝票: 印刷工場にて手配中]";
      panelActionArea.innerHTML = `
        <div style="font-size: 12px; color: #047857; background: #ecfdf5; padding: 8px 12px; border-radius: 4px; border: 1px solid #a7f3d0; display: flex; align-items: center; gap: 6px;">
          <span>✅</span> <span>店舗デザイン承認を受付ました！印刷所およびグッズ製造工場へ自動発注しました。</span>
        </div>
      `;

      goodsBadge.style.background = "#e0f2fe";
      goodsBadge.style.color = "#0369a1";
      goodsBadge.innerHTML = "🏭 工場へ自動発注完了";
      goodsStage.textContent = "自動発注完了 ➔ 工場より「ひかり作業所」へ直送手配中";
      goodsDate.textContent = "承認より約6営業日でお届け予定";
      goodsTracking.textContent = "工場にて印字済み伝票手配中";
    } else {
      panelBadge.className = "status-pill status-pending";
      panelBadge.innerHTML = "⏳ デザインご確認待ち";
      panelShipping.innerHTML = "承認完了後に印刷所へ自動発注されます";
      panelActionArea.innerHTML = `
        <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; padding: 10px; display: flex; justify-content: space-between; align-items: center; gap: 10px;">
          <div style="font-size: 11px; color: #92400e; line-height: 1.4;">
            ※ 表示中の立ち絵＆ロゴ配置で等身大パネルを印刷します。問題なければ承認ボタンを押してください。
          </div>
          <button class="btn btn-primary btn-sm" style="white-space: nowrap; padding: 6px 14px; font-weight: 700;" onclick="approveCurrentPanelDesign()">
            ✨ デザインを承認する
          </button>
        </div>
      `;

      goodsBadge.style.background = "#f1f5f9";
      goodsBadge.style.color = "#64748b";
      goodsBadge.innerHTML = "⏸ パネル承認後に自動発注";
      goodsStage.textContent = "店舗様によるパネルデザイン承認後にグッズ製造が開始されます";
      goodsDate.textContent = "未定（承認後約6営業日）";
      goodsTracking.textContent = "-";
    }

    facilityName.textContent = "NPO法人ひかり福祉会 ひかり作業所（大田原市）";
    goodsPkg.textContent = "プレミアムパック (アクスタ100個 / 缶バッジ200個)";
  }
}

// パネルデザイン承認アクション
function approveCurrentPanelDesign() {
  const shop = partnerStore.getCurrentShop();
  if (confirm(`【${shop.info.name}】のパネルデザインを承認しますか？\n\n承認すると印刷所およびグッズ製造工場へ自動で発注が送信され、大田原市の就労支援施設「ひかり作業所」へ包装指示データが連携されます。`)) {
    shop.panelApproved = true;
    partnerStore.save(partnerStore.data);
    renderDashboard();
    showToast("✅ パネルデザインを承認しました！印刷所・グッズ工場へ発注が自動送信されました。");
  }
}
window.approveCurrentPanelDesign = approveCurrentPanelDesign;


// 2. 納品動画リスト
function renderDeliveries() {
  const container = document.getElementById("video-delivery-container");
  if (!container) return;

  const shop = partnerStore.getCurrentShop();
  const list = shop.deliveries || [];

  if (list.length === 0) {
    container.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 48px; background: #fff; border-radius: 12px; border: 1px solid var(--border-color);">
        <div style="font-size: 40px; margin-bottom: 8px;">🎬</div>
        <h4 style="font-size: 16px; color: var(--text-main);">現在納品準備中です</h4>
        <p style="font-size: 12px; color: var(--text-muted); margin-top: 4px;">運営事務局にて動画制作を行っております。完成次第、本画面に公開されます。</p>
      </div>
    `;
    return;
  }

  container.innerHTML = list.map((item, idx) => {
    const isSelf = item.type === "self";
    const typeBadge = isSelf
      ? `<span class="delivery-type-badge self">🏢 自店体験動画 (第${idx+1}弾)</span>`
      : `<span class="delivery-type-badge neighbor">🤝 近隣紹介動画 (${escapeHtml(item.targetShop || "地域連携")})</span>`;

    const collabNotice = !isSelf && item.targetSns
      ? `<div class="delivery-collab-notice">
           <span>📱 共同投稿（Collabs）推奨タグ: <strong>${escapeHtml(item.targetSns)}</strong></span>
           <button class="btn-copy" onclick="copyText('${escapeHtml(item.targetSns)}', this)">コピー</button>
         </div>`
      : "";

    const postedClass = item.posted ? "btn-primary" : "btn-secondary";
    const postedText = item.posted ? "✔ 自社SNS投稿済み" : "○ 未投稿（投稿完了を報告）";

    return `
      <div class="delivery-card">
        <div class="delivery-header">
          ${typeBadge}
          <small style="color: var(--text-muted); font-size: 11px;">納品日: ${item.deliveryDate}</small>
        </div>

        <div class="delivery-body">
          <div class="delivery-video-col">
            <video class="delivery-video-player" controls preload="metadata" playsinline>
              <source src="${item.videoSrc}" type="video/mp4">
              動画再生に対応していません
            </video>
            <div class="delivery-video-actions">
              <a href="${item.videoSrc}" download class="btn btn-secondary btn-sm" style="width: 100%;">
                <span>⬇ 動画をDL</span>
              </a>
            </div>
          </div>

          <div class="delivery-info-col">
            <!-- タイトル -->
            <div class="delivery-field">
              <div class="delivery-field-header">
                <span class="delivery-field-label">📌 投稿タイトル</span>
                <button class="btn-copy" onclick="copyTextFromElement(this.parentElement.nextElementSibling, this)">📋 コピー</button>
              </div>
              <div class="delivery-field-text" style="font-weight: 700;">${escapeHtml(item.title)}</div>
            </div>

            <!-- キャプション・投稿文 -->
            <div class="delivery-field">
              <div class="delivery-field-header">
                <span class="delivery-field-label">📝 キャプション（投稿本文）</span>
                <button class="btn-copy" onclick="copyTextFromElement(this.parentElement.nextElementSibling, this)">📋 コピー</button>
              </div>
              <div class="delivery-field-text">${escapeHtml(item.caption)}</div>
            </div>

            <!-- ハッシュタグ -->
            <div class="delivery-field">
              <div class="delivery-field-header">
                <span class="delivery-field-label">🏷️ 推奨ハッシュタグ一括</span>
                <button class="btn-copy" onclick="copyTextFromElement(this.parentElement.nextElementSibling, this)">📋 コピー</button>
              </div>
              <div class="delivery-field-tags">${escapeHtml(item.hashtags)}</div>
            </div>

            ${collabNotice}
          </div>
        </div>

        <div class="delivery-footer">
          <span style="font-size: 11px; color: var(--text-muted);">
            ※ 動画を保存後、Instagramリール/YouTubeショート/TikTok/Xへ貼り付けて投稿してください。
          </span>
          <button class="btn ${postedClass} btn-sm" onclick="togglePosted('${item.id}')">
            ${postedText}
          </button>
        </div>
      </div>
    `;
  }).join("");
}

function togglePosted(delivId) {
  const shop = partnerStore.getCurrentShop();
  const deliv = (shop.deliveries || []).find(d => d.id === delivId);
  if (deliv) {
    deliv.posted = !deliv.posted;
    partnerStore.save(partnerStore.data);
    renderDeliveries();
    showToast(deliv.posted ? "投稿済みに更新しました！" : "未投稿に戻しました");
  }
}

// 3. 近隣紹介管理テーブル
function renderNeighbors() {
  const tbody = document.getElementById("table-neighbor-body");
  if (!tbody) return;

  const shop = partnerStore.getCurrentShop();
  const list = shop.neighbors || [];

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" style="text-align: center; padding: 32px; color: var(--text-muted);">
          紹介先がまだ登録されていません。「＋ 新しい紹介先を追加」から登録してください。
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = list.map(n => {
    let permClass = "done";
    if (n.permission && n.permission.includes("確認待ち")) permClass = "progress";
    if (n.permission && n.permission.includes("これから")) permClass = "wait";

    const thumbHtml = n.photoUrl
      ? `<img src="${escapeHtml(n.photoUrl)}" alt="${escapeHtml(n.name)}" class="table-shop-thumb">`
      : `<div class="table-shop-thumb" style="display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:20px;">🏢</div>`;

    const mapLinkHtml = n.googleMapUrl
      ? `<a href="${escapeHtml(n.googleMapUrl)}" target="_blank" style="color:#0284c7; font-size:11px; text-decoration:none; display:inline-flex; align-items:center; gap:2px; margin-top:2px;">📍 Googleマップ ↗</a>`
      : "";

    return `
      <tr>
        <td>
          <div class="table-thumb-cell">
            ${thumbHtml}
            <div>
              <strong style="font-size: 13px; color: #1e293b;">${escapeHtml(n.name)}</strong>
              ${mapLinkHtml}
              ${n.sns && n.sns !== "未設定" ? `<div style="color: var(--accent); font-size: 11px;">${escapeHtml(n.sns)}</div>` : ""}
            </div>
          </div>
        </td>
        <td>
          <div style="font-weight: 600; font-size: 12px;">${escapeHtml(n.category)}</div>
          <small style="color: var(--text-muted); display: block; max-width: 240px;">${escapeHtml(n.reason)}</small>
        </td>
        <td>
          <span class="table-status-pill ${permClass}">${escapeHtml(n.permission)}</span>
        </td>
        <td>
          ${n.photoType === "streetview"
            ? `<span style="font-size: 11px; background: #eff6ff; color: #1d4ed8; padding: 2px 6px; border-radius: 4px; font-weight: 700;">🗺️ ストリートビュー</span>`
            : n.photoType === "map_art"
            ? `<span style="font-size: 11px; background: #fdf4ff; color: #86198f; padding: 2px 6px; border-radius: 4px; font-weight: 700;">🎨 マップ演出</span>`
            : n.photoType === "custom"
            ? `<span style="font-size: 11px; background: #fefce8; color: #854d0e; padding: 2px 6px; border-radius: 4px; font-weight: 700;">📷 撮影写真</span>`
            : `<span style="font-size: 11px; background: #f0fdf4; color: #166534; padding: 2px 6px; border-radius: 4px; font-weight: 700;">📷 外観1枚</span>`
          }
        </td>
        <td>
          <span style="font-weight: 600; color: #0284c7; font-size: 12px;">${escapeHtml(n.videoStatus || "外観特化動画")}</span>
        </td>
        <td>
          <small style="color: var(--text-muted);">${escapeHtml(n.collabStatus)}</small>
        </td>
        <td>
          <button class="btn btn-secondary btn-sm" onclick="alert('紹介先情報「${escapeHtml(n.name)}」の確認画面（モック）')">詳細</button>
        </td>
      </tr>
    `;
  }).join("");
}

// 4. お問い合わせ履歴
function renderInquiries() {
  const container = document.getElementById("inquiry-history-container");
  if (!container) return;

  const shop = partnerStore.getCurrentShop();
  const list = shop.inquiries || [];

  if (list.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 40px; color: var(--text-muted); background: #f8fafc; border-radius: 8px;">
        <div style="font-size: 32px; margin-bottom: 6px;">💬</div>
        お問い合わせ履歴はありません。左のフォームからお気軽にご相談ください。
      </div>
    `;
    return;
  }

  container.innerHTML = list.map(inq => {
    const isDone = inq.status === "回答済";
    const statusPill = isDone
      ? `<span class="table-status-pill done">✔ 回答済み</span>`
      : `<span class="table-status-pill progress">⏳ 対応中・受付中</span>`;

    const replyBox = inq.reply ? `
      <div class="inquiry-reply">
        <div class="inquiry-reply-author">🌸 運営事務局（菊地）からの回答:</div>
        <div>${escapeHtml(inq.reply)}</div>
      </div>
    ` : `
      <div style="font-size: 11px; color: var(--text-muted); margin-top: 6px;">
        ※ 担当者が内容を確認しております。しばらくお待ちください。
      </div>
    `;

    return `
      <div class="inquiry-item">
        <div class="inquiry-header">
          <span class="inquiry-cat-badge">${escapeHtml(inq.category)}</span>
          <div style="display: flex; align-items: center; gap: 8px;">
            ${statusPill}
            <span class="inquiry-date">${inq.date}</span>
          </div>
        </div>
        <h4 class="inquiry-title">${escapeHtml(inq.subject)}</h4>
        <div class="inquiry-content">${escapeHtml(inq.message)}</div>
        ${replyBox}
      </div>
    `;
  }).join("");
}

// 5. グッズ現地受取予約管理
function renderReservations() {
  const tbody = document.getElementById("table-reservation-body");
  if (!tbody) return;

  const shop = partnerStore.getCurrentShop();
  const list = shop.reservations || [];

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" style="text-align: center; padding: 32px; color: var(--text-muted);">
          現在、現地受取予約の受付データはありません。
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = list.map(r => {
    const isDone = r.status.includes("引渡済");
    const statusHtml = isDone
      ? `<span class="table-status-pill done">✔ 引渡済（会計完了）</span>`
      : `<span class="table-status-pill wait">● 予約中（ご来店待ち）</span>`;

    const btnHtml = isDone
      ? `<button class="btn btn-secondary btn-sm" disabled style="opacity:0.6;">完了</button>`
      : `<button class="btn btn-primary btn-sm" onclick="completeReservation('${r.id}')">引渡完了にする</button>`;

    return `
      <tr>
        <td><strong>${r.id}</strong></td>
        <td><strong>${escapeHtml(r.customerName)}</strong></td>
        <td>${escapeHtml(r.item)}</td>
        <td>${r.date}</td>
        <td><strong>¥${(r.price || 0).toLocaleString()}</strong> <small style="color:var(--text-muted);">(税込)</small></td>
        <td>${statusHtml}</td>
        <td>${btnHtml}</td>
      </tr>
    `;
  }).join("");
}

function completeReservation(resId) {
  const shop = partnerStore.getCurrentShop();
  const r = (shop.reservations || []).find(item => item.id === resId);
  if (r) {
    if (confirm(`【現地引渡完了の確認】\n${r.customerName} 様に商品をお渡しし、¥${(r.price || 0).toLocaleString()} のお会計が完了しましたか？`)) {
      r.status = "引渡済（会計完了）";
      partnerStore.save(partnerStore.data);
      renderReservations();
      renderDashboard();
      showToast("グッズ引渡完了を記録しました！");
    }
  }
}

// ==========================================================================
// Googleプレイス検索連動＆外観特化紹介先追加ロジック
// ==========================================================================
// ==========================================================================
// Googleプレイス検索連動＆外観特化紹介先追加ロジック
// ==========================================================================
const DEFAULT_STREETVIEW_IMG = "https://images.unsplash.com/photo-1577495508048-b635879837f1?auto=format&fit=crop&w=400&q=80";
const DEFAULT_MAP_ART_IMG = "https://images.unsplash.com/photo-1524661135-423995f22d0b?auto=format&fit=crop&w=400&q=80";

const GOOGLE_PLACES_MOCK_DATABASE = [
  {
    name: "手打ち蕎麦処 柏屋",
    category: "飲食店（十割蕎麦・和食）",
    address: "栃木県那須塩原市大原間西1-12-8（那須塩原駅東口 車5分）",
    hours: "11:00〜15:00 / 木曜定休",
    photoUrl: "https://images.unsplash.com/photo-1617196034796-73dfa7b1fd56?auto=format&fit=crop&w=400&q=80",
    photoType: "exterior",
    googleMapUrl: "https://maps.google.com/?q=手打ち蕎麦処+柏屋+那須塩原",
    sns: "@kashiwaya_soba",
    defaultReason: "当ホテルから車で約5分！石臼挽きの絶品十割蕎麦が味わえる地元民憩いの名店です。"
  },
  {
    name: "那須高原パン工房 ベルフルール",
    category: "ベーカリー・カフェ",
    address: "栃木県那須郡那須町湯本494-15",
    hours: "9:00〜17:00 / 年中無休",
    photoUrl: "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=400&q=80",
    photoType: "exterior",
    googleMapUrl: "https://maps.google.com/?q=那須高原パン工房+ベルフルール",
    sns: "@belles_fleurs_nasu",
    defaultReason: "完熟とちおとめを使ったプレミアムブレッドが大人気！旅のお土産におすすめです。"
  },
  {
    name: "手打うどん 蔵人 (KURODO)",
    category: "飲食店（讃岐手打うどん・天ぷら）",
    address: "栃木県那須塩原市末広町64-1",
    hours: "11:30〜14:30 / 火水定休",
    photoUrl: DEFAULT_STREETVIEW_IMG,
    photoType: "streetview",
    googleMapUrl: "https://maps.google.com/?q=手打うどん+蔵人+那須塩原",
    sns: "",
    defaultReason: "【写真なし店舗】Googleストリートビューから公道外観を自動照合！コシの強い手打ちうどんが評判の隠れ家店です。"
  },
  {
    name: "隠れ家ギャラリー 那須の森",
    category: "美術工芸・カフェ",
    address: "栃木県那須郡那須町高久丙（林道奥）",
    hours: "10:00〜17:00 / 不定休",
    photoUrl: DEFAULT_MAP_ART_IMG,
    photoType: "map_art",
    googleMapUrl: "https://maps.google.com/?q=那須の森+ギャラリー",
    sns: "@nasu_forest_art",
    defaultReason: "【路地裏・外観写真なし】ご縁ガール公式マップアニメーション演出で紹介！静寂な森に佇む隠れ家スポットです。"
  },
  {
    name: "黒磯ブロートハイム",
    category: "ドイツパン・デリ",
    address: "栃木県那須塩原市本町5-2（黒磯駅徒歩4分）",
    hours: "10:00〜18:00 / 月火定休",
    photoUrl: "https://images.unsplash.com/photo-1586985289688-ca3cf47d3e6e?auto=format&fit=crop&w=400&q=80",
    photoType: "exterior",
    googleMapUrl: "https://maps.google.com/?q=黒磯ブロートハイム",
    sns: "@kuroiso_brotheim",
    defaultReason: "本格的なライ麦パンと自家製ソーセージサンド！黒磯の街歩きのお供にぴったり。"
  },
  {
    name: "那須のお米パン 穂香 (HONOKA)",
    category: "ベーカリー（グルテンフリー米粉パン）",
    address: "栃木県那須塩原市高林321",
    hours: "10:00〜16:00 / 水木定休",
    photoUrl: "https://images.unsplash.com/photo-1568252542512-9fe8fe9c87bb?auto=format&fit=crop&w=400&q=80",
    photoType: "exterior",
    googleMapUrl: "https://maps.google.com/?q=那須のお米パン+穂香",
    sns: "@nasu_honoka",
    defaultReason: "地元那須産コシヒカリ100%のもちもち米粉パン！朝食や軽食に喜ばれています。"
  },
  {
    name: "那須ラスクテラス (NASU RUSK TERRACE)",
    category: "スイーツ・カフェ・お土産",
    address: "栃木県那須郡那須町高久乙594-423",
    hours: "10:00〜18:00 / 年中無休",
    photoUrl: "https://images.unsplash.com/photo-1558961363-fa8fdf82db35?auto=format&fit=crop&w=400&q=80",
    photoType: "exterior",
    googleMapUrl: "https://maps.google.com/?q=NASU+RUSK+TERRACE",
    sns: "@nasu_rusk_terrace",
    defaultReason: "イタリアンソフトクリームと焼き立てラスクが食べ放題！観光のお立ち寄りスポットに大人気。"
  },
  {
    name: "大田原とうがらしの郷 吉岡食品",
    category: "ご当地特産品・直売処",
    address: "栃木県大田原市町島182",
    hours: "9:00〜17:00 / 土日祝休",
    photoUrl: "https://images.unsplash.com/photo-1596040033229-a9821ebd058d?auto=format&fit=crop&w=400&q=80",
    photoType: "exterior",
    googleMapUrl: "https://maps.google.com/?q=吉岡食品+大田原",
    sns: "@ohtawara_togarashi",
    defaultReason: "日本一の辛さと旨味を誇る大田原名物「栃木三鷹とうがらし」の老舗直売所です。"
  },
  {
    name: "茶臼岳 峠の茶屋",
    category: "絶景観光地・甘味処",
    address: "栃木県那須郡那須町湯本（茶臼岳登山口）",
    hours: "8:00〜16:00 / 冬期休業",
    photoUrl: "https://images.unsplash.com/photo-1503899036084-c55cdd92da26?auto=format&fit=crop&w=400&q=80",
    photoType: "exterior",
    googleMapUrl: "https://maps.google.com/?q=茶臼岳+峠の茶屋",
    sns: "",
    defaultReason: "那須連山を一望できる絶景の茶屋！名物のお団子と湧き水コーヒーが登山・ドライブ客に大人気。"
  }
];

function initPlacesAutocomplete() {
  const searchInput = document.getElementById("neighbor-search-input");
  const suggestList = document.getElementById("places-suggest-list");
  const spinner = document.getElementById("places-suggest-spinner");
  if (!searchInput || !suggestList) return;

  let debounceTimer = null;

  searchInput.addEventListener("input", (e) => {
    const query = e.target.value.trim().toLowerCase();
    clearTimeout(debounceTimer);

    if (!query) {
      suggestList.style.display = "none";
      suggestList.innerHTML = "";
      return;
    }

    if (spinner) spinner.style.display = "block";

    debounceTimer = setTimeout(() => {
      if (spinner) spinner.style.display = "none";
      renderPlaceSuggestions(query);
    }, 200);
  });

  // 枠外クリックで閉じる
  document.addEventListener("click", (e) => {
    if (!searchInput.contains(e.target) && !suggestList.contains(e.target)) {
      suggestList.style.display = "none";
    }
  });
}

function renderPlaceSuggestions(query) {
  const suggestList = document.getElementById("places-suggest-list");
  if (!suggestList) return;

  // マスターから検索（店名・カテゴリ・住所）
  const matches = GOOGLE_PLACES_MOCK_DATABASE.filter(item => {
    return item.name.toLowerCase().includes(query) ||
           item.category.toLowerCase().includes(query) ||
           item.address.toLowerCase().includes(query);
  });

  let html = "";

  if (matches.length > 0) {
    html = matches.map((item, idx) => {
      let typeLabel = "📷 外観写真";
      if (item.photoType === "streetview") typeLabel = "🗺️ ストリートビュー照合";
      if (item.photoType === "map_art") typeLabel = "🎨 公式マップ演出";

      return `
        <div class="places-suggest-item" onclick="selectPlaceItemFromDb(${idx})">
          <img src="${escapeHtml(item.photoUrl)}" alt="${escapeHtml(item.name)}" class="places-suggest-thumb">
          <div class="places-suggest-info">
            <div class="places-suggest-name">${escapeHtml(item.name)}</div>
            <div class="places-suggest-meta">
              <span style="color:#0284c7; font-weight:700;">${typeLabel}</span>
              <span>・</span>
              <span>📍 ${escapeHtml(item.address)}</span>
            </div>
          </div>
        </div>
      `;
    }).join("");
  } else {
    // 候補にない自由入力でもGoogleプレイス互換として選択可能にする（写真なし時はストリートビュー自動適用）
    const fallbackObj = {
      name: document.getElementById("neighbor-search-input").value.trim(),
      category: "地域店舗・スポット",
      address: "周辺エリア（Googleマップ照合中）",
      hours: "Googleマップ公開情報に準拠",
      photoUrl: DEFAULT_STREETVIEW_IMG,
      photoType: "streetview",
      googleMapUrl: `https://maps.google.com/?q=${encodeURIComponent(document.getElementById("neighbor-search-input").value.trim())}`,
      sns: "",
      defaultReason: `当ホテルからアクセス良好！おすすめの地域人気スポット「${escapeHtml(document.getElementById("neighbor-search-input").value.trim())}」です。`
    };
    window._tempCustomPlace = fallbackObj;

    html = `
      <div class="places-suggest-item" onclick="selectPlaceCustom()">
        <div class="places-suggest-thumb" style="display:flex;align-items:center;justify-content:center;background:#e0f2fe;color:#0284c7;font-size:18px;">🗺️</div>
        <div class="places-suggest-info">
          <div class="places-suggest-name">「${escapeHtml(fallbackObj.name)}」をGoogleマップから検索・登録</div>
          <div class="places-suggest-meta">
            <span>✔ 写真未登録時はストリートビューまたは公式マップ背景を自動適用</span>
          </div>
        </div>
      </div>
    `;
  }

  suggestList.innerHTML = html;
  suggestList.style.display = "block";
}

function selectPlaceItemFromDb(index) {
  const item = GOOGLE_PLACES_MOCK_DATABASE[index];
  if (item) applySelectedPlace(item);
}

function selectPlaceCustom() {
  if (window._tempCustomPlace) {
    applySelectedPlace(window._tempCustomPlace);
  }
}

function applySelectedPlace(place) {
  // プレビューカードに反映
  document.getElementById("preview-place-name").textContent = place.name;
  document.getElementById("preview-place-category").textContent = place.category;
  document.getElementById("preview-place-address").textContent = "📍 " + place.address;
  document.getElementById("preview-place-hours").textContent = "⏰ " + place.hours;
  const placePhoto = document.getElementById("preview-place-photo");
  placePhoto.src = place.photoUrl;
  placePhoto.dataset.originalSrc = place.photoUrl;
  placePhoto.dataset.originalPhotoType = place.photoType || 'exterior';
  document.getElementById('btn-clear-custom-photo').style.display = 'none';
  const mapLink = document.getElementById("preview-place-maplink");
  if (mapLink) mapLink.href = place.googleMapUrl;

  // 写真バッジ・説明文の切り替え
  const badgeEl = document.getElementById("preview-photo-badge");
  const descEl = document.getElementById("preview-photo-desc");
  const sourceBadgeEl = document.getElementById("preview-source-badge");
  const pType = place.photoType || "exterior";

  if (pType === "streetview") {
    if (badgeEl) {
      badgeEl.textContent = "🗺️ ストリートビュー";
      badgeEl.style.background = "rgba(29, 78, 216, 0.85)";
    }
    if (descEl) descEl.textContent = "※ 外観写真未登録のため、Googleストリートビュー（公道写真）で動画生成します";
    if (sourceBadgeEl) {
      sourceBadgeEl.textContent = "✔ ストリートビュー自動照合";
      sourceBadgeEl.style.color = "#1d4ed8";
    }
  } else if (pType === "map_art") {
    if (badgeEl) {
      badgeEl.textContent = "🎨 公式マップ演出";
      badgeEl.style.background = "rgba(134, 25, 143, 0.85)";
    }
    if (descEl) descEl.textContent = "※ 路地裏・写真不要モデルのため、可愛いご当地マップアニメーション演出で動画生成します";
    if (sourceBadgeEl) {
      sourceBadgeEl.textContent = "✔ 公式マップ演出（写真不要）";
      sourceBadgeEl.style.color = "#86198f";
    }
  } else {
    if (badgeEl) {
      badgeEl.textContent = "📷 外観写真";
      badgeEl.style.background = "rgba(0, 0, 0, 0.72)";
    }
    if (descEl) descEl.textContent = "※ Googleマップ公式の外観写真をAI動画の背景として使用します";
    if (sourceBadgeEl) {
      sourceBadgeEl.textContent = "✔ Googleマップ公式データ";
      sourceBadgeEl.style.color = "#059669";
    }
  }

  // 隠しフィールドにセット
  document.getElementById("neighbor-name").value = place.name;
  document.getElementById("neighbor-category").value = place.category;
  document.getElementById("neighbor-address").value = place.address;
  document.getElementById("neighbor-photo-url").value = place.photoUrl;
  document.getElementById("neighbor-photo-type").value = pType;
  document.getElementById("neighbor-map-url").value = place.googleMapUrl;
  document.getElementById("neighbor-hours").value = place.hours;

  // SNSが設定されている場合は反映
  const snsInput = document.getElementById("neighbor-sns");
  if (snsInput && place.sns) snsInput.value = place.sns;

  // おすすめ理由が空の場合はデフォルトをセット
  const reasonInput = document.getElementById("neighbor-reason");
  if (reasonInput && (!reasonInput.value || reasonInput.value.length < 5)) {
    reasonInput.value = place.defaultReason || `当ホテルからアクセス便利なおすすめ店です。`;
  }

  // 検索入力欄を更新＆サジェスト非表示
  document.getElementById("neighbor-search-input").value = place.name;
  const suggestList = document.getElementById("places-suggest-list");
  if (suggestList) suggestList.style.display = "none";

  // プレビューカードを表示＆登録ボタン有効化
  document.getElementById("place-selected-card").style.display = "block";
  document.getElementById("btn-submit-neighbor").disabled = false;
}

// ユーザーが手元の写真ファイルをアップロードして上書きする処理
function handleCustomPhotoUpload(input) {
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];
  const reader = new FileReader();

  reader.onload = (e) => {
    const dataUrl = e.target.result;
    document.getElementById("preview-place-photo").src = dataUrl;
    document.getElementById("neighbor-photo-url").value = dataUrl;
    document.getElementById("neighbor-photo-type").value = "custom";

    const badgeEl = document.getElementById("preview-photo-badge");
    if (badgeEl) {
      badgeEl.textContent = "📷 撮影写真（アップロード済）";
      badgeEl.style.background = "rgba(161, 98, 7, 0.85)";
    }
    const sourceBadgeEl = document.getElementById("preview-source-badge");
    if (sourceBadgeEl) {
      sourceBadgeEl.textContent = "✔ 店舗撮影写真";
      sourceBadgeEl.style.color = "#a16207";
    }
    const descEl = document.getElementById("preview-photo-desc");
    if (descEl) descEl.textContent = "※ アップロードされた外観写真をAI動画テンプレートの背景に使用します";
    const clearButton = document.getElementById('btn-clear-custom-photo');
    if (clearButton) clearButton.style.display = 'inline-flex';

    showToast("📷 店舗の外観写真を差し替えました！");
  };

  reader.readAsDataURL(file);
}

function clearCustomPhotoUpload() {
  const image = document.getElementById('preview-place-photo');
  if (!image?.dataset.originalSrc) return;
  image.src = image.dataset.originalSrc;
  document.getElementById('neighbor-photo-url').value = image.dataset.originalSrc;
  document.getElementById('neighbor-photo-type').value = image.dataset.originalPhotoType || 'exterior';
  const input = document.getElementById('input-custom-photo');
  if (input) input.value = '';
  const badge = document.getElementById('preview-photo-badge');
  if (badge) { badge.textContent = '📷 外観写真'; badge.style.background = 'rgba(0, 0, 0, 0.72)'; }
  const source = document.getElementById('preview-source-badge');
  if (source) { source.textContent = '✔ Googleマップ公式データ'; source.style.color = '#059669'; }
  const description = document.getElementById('preview-photo-desc');
  if (description) description.textContent = '※ Googleマップ公式の外観写真をAI動画の背景として使用します';
  const clearButton = document.getElementById('btn-clear-custom-photo');
  if (clearButton) clearButton.style.display = 'none';
}

function applyReasonPreset(presetText) {
  const textarea = document.getElementById("neighbor-reason");
  if (textarea) {
    textarea.value = presetText;
    textarea.focus();
  }
}

// モーダル操作
function openAddNeighborModal() {
  // フォームリセット
  const form = document.getElementById("form-add-neighbor");
  if (form) form.reset();

  const previewCard = document.getElementById("place-selected-card");
  if (previewCard) previewCard.style.display = "none";

  const suggestList = document.getElementById("places-suggest-list");
  if (suggestList) suggestList.style.display = "none";

  const submitBtn = document.getElementById("btn-submit-neighbor");
  if (submitBtn) submitBtn.disabled = true;

  const modal = document.getElementById("modal-add-neighbor");
  if (modal) modal.classList.add("open");

  // 検索窓にフォーカス
  setTimeout(() => {
    const searchInput = document.getElementById("neighbor-search-input");
    if (searchInput) searchInput.focus();
  }, 100);
}

function closeAddNeighborModal() {
  const modal = document.getElementById("modal-add-neighbor");
  if (modal) modal.classList.remove("open");
}

window.applyReasonPreset = applyReasonPreset;
window.selectPlaceItemFromDb = selectPlaceItemFromDb;
window.selectPlaceCustom = selectPlaceCustom;
window.handleCustomPhotoUpload = handleCustomPhotoUpload;
window.clearCustomPhotoUpload = clearCustomPhotoUpload;

// ==========================================================================
// 写真アップロード選択ハンドラ（モックプレビュー）
// ==========================================================================
function handlePhotoSelect(input) {
  if (!input.files) return;
  selectedVideoRequestAssetPreviewUrls.forEach(url => URL.revokeObjectURL(url));
  selectedVideoRequestAssetPreviewUrls.clear();
  const files = Array.from(input.files).slice(0, 5);
  if (input.files.length > 5) alert("写真は最大5枚です。最初の5枚を選択しました。");
  selectedVideoRequestAssets = files;
  renderVideoRequestAssetPreviews();
  showToast(`${files.length}枚の写真を選択しました。画像ごとの説明を入力してください。`);
}

function renderVideoRequestAssetPreviews(captions = []) {
  const listEl = document.getElementById("req-file-preview-list");
  if (!listEl) return;
  const currentCaptions = selectedVideoRequestAssets.map((_, index) => captions[index] ?? document.getElementById(`req-image-caption-${index}`)?.value ?? "");
  listEl.innerHTML = "";
  if (!selectedVideoRequestAssets.length) {
    listEl.innerHTML = '<small style="color:#64748b;">選択中の写真はありません。</small>';
    return;
  }
  selectedVideoRequestAssets.forEach((file, index) => {
    const previewDiv = document.createElement("div");
    previewDiv.style.cssText = "background:#f8fafc; border:1px solid #e2e8f0; padding:10px 12px; border-radius:8px; font-size:12px;";
    let previewUrl = selectedVideoRequestAssetPreviewUrls.get(file);
    if (!previewUrl) {
      previewUrl = URL.createObjectURL(file);
      selectedVideoRequestAssetPreviewUrls.set(file, previewUrl);
    }
    previewDiv.innerHTML = `<div style="display:flex;gap:10px;"><img src="${previewUrl}" alt="${escapeHtml(file.name)}" style="width:88px;height:66px;object-fit:cover;border-radius:5px;border:1px solid #dfe1e6;"><div style="flex:1;"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;"><strong>📷 写真${index + 1}: ${escapeHtml(file.name)}</strong><button type="button" class="btn btn-secondary" style="padding:4px 8px;font-size:11px;white-space:nowrap;">この写真を削除</button></div><small>(${(file.size / 1024 / 1024).toFixed(2)}MB)</small><label style="display:block; margin-top:7px; font-weight:700;">この画像で伝えたいこと <span style="color:#c84127;">*</span></label><input id="req-image-caption-${index}" class="form-input" maxlength="300" value="${escapeHtml(currentCaptions[index])}" placeholder="例：ロビーの全景。駅から徒歩3分の便利さを伝えてください" style="margin-top:4px;"></div></div>`;
    previewDiv.querySelector('button').addEventListener('click', () => removeVideoRequestAsset(index));
    listEl.appendChild(previewDiv);
  });
}

function removeVideoRequestAsset(index) {
  const captions = selectedVideoRequestAssets.map((_, itemIndex) => document.getElementById(`req-image-caption-${itemIndex}`)?.value || '');
  const [removedFile] = selectedVideoRequestAssets.splice(index, 1);
  const previewUrl = selectedVideoRequestAssetPreviewUrls.get(removedFile);
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  selectedVideoRequestAssetPreviewUrls.delete(removedFile);
  captions.splice(index, 1);
  const input = document.getElementById('req-file-input');
  if (input) input.value = '';
  renderVideoRequestAssetPreviews(captions);
}

// ==========================================================================
// クリップボードコピー
// ==========================================================================
function copyText(text, btnElement) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => {
      handleCopySuccess(btnElement);
    }).catch(() => {
      fallbackCopy(text, btnElement);
    });
  } else {
    fallbackCopy(text, btnElement);
  }
}

function copyTextFromElement(el, btnElement) {
  if (!el) return;
  const text = el.innerText || el.textContent;
  copyText(text.trim(), btnElement);
}

function fallbackCopy(text, btnElement) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  document.body.removeChild(textarea);
  handleCopySuccess(btnElement);
}

function handleCopySuccess(btnElement) {
  if (btnElement) {
    const originalText = btnElement.innerHTML;
    btnElement.classList.add("copied");
    btnElement.innerHTML = "✔ コピー完了";
    setTimeout(() => {
      btnElement.classList.remove("copied");
      btnElement.innerHTML = originalText;
    }, 2000);
  }
  showToast("クリップボードにコピーしました！");
}

function showToast(msg) {
  const toast = document.getElementById("toast-notice");
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    toast.classList.remove("show");
  }, 2500);
}

// ユーティリティ
function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
