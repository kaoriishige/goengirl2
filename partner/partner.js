/**
 * ご縁ガール 企業・店舗パートナー管理ポータル スクリプト
 */

const PARTNER_STORAGE_KEY = "goen_girl_partner_db";
const ADMIN_STORAGE_KEY = "goen_girl_admin_db_permanent";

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
      character: "狩野くるみ",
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
        caption: "JR那須塩原駅西口から徒歩3分の好アクセス！✨\n清潔で心地よい客室と、地元の旬の味覚をふんだんに取り入れた朝食ビュッフェが大好評のホテルです🏨\n\nロビーでは那須塩原市の守護ガール「狩野くるみちゃん」の等身大パネルが皆さまをお出迎え中！\nホテル限定のコラボグッズもフロントにて好評販売中です🎁\n那須へのご旅行やワーケーションに、ぜひご縁を結びにいらしてくださいね！\n\n📍栃木県那須塩原市方京1-1-10\n☎ 0287-67-1400\nチェックイン 15:00〜 / チェックアウト 10:00",
        hashtags: "#ご縁ガール #那須ミッドシティホテル #狩野くるみ #那須塩原 #那須観光 #那須ホテル #聖地巡礼 #ご当地キャラ #駅近ホテル #栃木旅行",
        videoSrc: "../assets/karino-milk-sample.mp4",
        deliveryDate: "2026-09-10",
        posted: true
      },
      {
        id: "DELIV_02",
        type: "neighbor",
        targetShop: "手打ち蕎麦処 柏屋",
        targetSns: "@kashiwaya_soba",
        title: "【ホテルから車で8分】地元民が通う名店！手打ち蕎麦処 柏屋さんの絶品鴨せいろ🥢",
        caption: "那須ミッドシティホテルに泊まったらぜひ立ち寄ってほしい、地元で愛され続ける「手打ち蕎麦処 柏屋」さんをご紹介！✨\n\n地元那須産の厳選そば粉を石臼で丁寧に挽いた十割蕎麦は、芳醇な香りとコシが抜群！\n香ばしく焼き上げた鴨肉と葱の旨味が染み出たつゆでいただく「鴨せいろ」はまさに絶品です😋\n\n当ホテルの守護ガール・狩野くるみちゃんも太鼓判！\nホテルご宿泊の際のランチにぜひ足を運んでみてくださいね🌸\n\n📍那須塩原市大原間\n※取材・掲載ご協力：手打ち蕎麦処 柏屋 様",
        hashtags: "#ご縁ガール #那須グルメ #手打ち蕎麦柏屋 #那須ランチ #鴨せいろ #那須塩原 #那須ミッドシティホテル #狩野くるみ #地域周遊",
        videoSrc: "../assets/karino-milk-sample.mp4",
        deliveryDate: "2026-09-12",
        posted: true
      },
      {
        id: "DELIV_03",
        type: "neighbor",
        targetShop: "那須高原パン工房 ベルフルール",
        targetSns: "@belles_fleurs_nasu",
        title: "【旅のお土産に】契約農家の完熟とちおとめ使用🍓絶品プレミアムブレッド！",
        caption: "ホテルスタッフもプライベートで買いに通う、那須の人気ベーカリー「ベルフルール」さんをご紹介🥐\n\n一番人気は栃木県産完熟とちおとめを練り込んだ「プレミアムブレッド」！\n袋を開けた瞬間にふわっと広がる甘いイチゴの香りと、もっちりしっとりした食感がたまりません🍓\n\n那須ミッドシティホテルでのご宿泊の帰り道に、ご家族やご友人へのお土産にも大人気です！\nくるみちゃんのアクスタと一緒に写真を撮るのもおすすめですよ✨\n\n📍栃木県那須塩原市\n※取材・掲載ご協力：那須高原パン工房 ベルフルール 様",
        hashtags: "#ご縁ガール #那須パン屋 #ベルフルール #とちおとめブレッド #那須お土産 #那須ミッドシティホテル #狩野くるみ #那須スイーツ",
        videoSrc: "../assets/karino-milk-sample.mp4",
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
        hashtags: "#ご縁ガール #黒磯散策 #黒磯ブロートハイム #那須塩原カフェ #那須ミッドシティホテル #狩野くるみ #ドイツパン",
        videoSrc: "../assets/karino-milk-sample.mp4",
        deliveryDate: "2026-09-18",
        posted: false
      }
    ],
    neighbors: [
      {
        id: "NB_01",
        name: "手打ち蕎麦処 柏屋",
        category: "飲食店（十割蕎麦・和食）",
        reason: "地元石臼挽き十割蕎麦が絶品。ホテルから車で8分でランチに最適。",
        sns: "@kashiwaya_soba",
        permission: "承諾済み（写真使用OK）",
        photosCount: 4,
        videoStatus: "動画完成・納品済",
        collabStatus: "Instagram共同投稿 完了"
      },
      {
        id: "NB_02",
        name: "那須高原パン工房 ベルフルール",
        category: "ベーカリー・お土産",
        reason: "とちおとめブレッドが大人気。チェックアウト後のお土産に最適。",
        sns: "@belles_fleurs_nasu",
        permission: "承諾済み（写真使用OK）",
        photosCount: 5,
        videoStatus: "動画完成・納品済",
        collabStatus: "タグ付けシェア 依頼中"
      },
      {
        id: "NB_03",
        name: "黒磯ブロートハイム",
        category: "ドイツパン・デリ",
        reason: "本格プレッツェルとサンドイッチ。黒磯街歩きのお供におすすめ。",
        sns: "@kuroiso_brotheim",
        permission: "承諾済み（写真使用OK）",
        photosCount: 4,
        videoStatus: "動画完成・納品済",
        collabStatus: "投稿予定"
      }
    ],
    inquiries: [
      {
        id: "INQ_01",
        date: "2026-09-14 11:30",
        category: "動画に関する相談",
        subject: "10月分の動画でハロウィン限定衣装の紹介を入れたいです",
        message: "お世話になっております。那須ミッドシティホテルの泉です。\n10月のショート動画の1本で、フロントのハロウィン装飾と、くるみちゃんの限定グッズを一緒に紹介したいのですが可能でしょうか？写真素材は来週撮影してアップロードできます。",
        status: "回答済",
        reply: "泉様、いつもありがとうございます！ご縁ガール運営事務局の菊地です。\nハロウィン企画、大変素晴らしいですね！ぜひ10月第1週の動画として制作させていただきたく存じます。「素材提供・企画リクエスト」タブより、写真3〜5枚をお送りいただけますと幸いです。よろしくお願いいたします！"
      }
    ],
    reservations: [
      {
        id: "RES-9801",
        customerName: "佐藤 健一 様 (くるみ推し)",
        item: "那須ミッドシティホテル限定 狩野くるみ アクリルスタンド",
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
        videoSrc: "../assets/nasuno-tsutsuji-sample.mp4",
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
        videoSrc: "../assets/nasuno-tsutsuji-sample.mp4",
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
        videoSrc: "../assets/otawara-chika-sample.mp4",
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

// ==========================================================================
// イベントリスナー初期化
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
  setupNavigation();
  setupShopSelect();
  setupForms();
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
    guide: "📖 設置店まるわかりスタートガイド",
    tieup: "🤝 地域のご縁をつなぐ動画（近隣紹介管理）",
    delivery: "🎬 納品動画・テキスト受取",
    "photo-tips": "📸 画像提供＆発信内容の重要注意点",
    request: "✉️ 素材提供・次月企画リクエスト",
    inquiry: "💬 運営事務局への問い合わせ",
    reservations: "🎫 グッズ現地受取予約管理",
    "pop-download": "🖨️ 店頭POP・販促ツールDL"
  };
  const titleEl = document.getElementById("current-page-title");
  if (titleEl) {
    titleEl.innerHTML = `<span>${titles[tabId] || "提携店舗管理ポータル"}</span>`;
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
    formRequest.addEventListener("submit", (e) => {
      e.preventDefault();
      const shop = partnerStore.getCurrentShop();
      const vType = document.getElementById("req-video-type").value;
      const targetShop = document.getElementById("req-target-shop").value;
      const themeTitle = document.getElementById("req-theme-title").value;
      const desc = document.getElementById("req-description").value;

      if (!shop.requests) shop.requests = [];
      shop.requests.push({
        id: "REQ_" + Date.now(),
        date: new Date().toLocaleString("ja-JP"),
        type: vType,
        targetShop: vType === "neighbor" ? targetShop : "",
        themeTitle,
        desc,
        status: "受付完了・制作スケジュール調整中"
      });

      partnerStore.save(partnerStore.data);
      alert("✅ 運営事務局へ企画・素材要望を送信しました！\n担当者（菊地）より内容を確認し、制作を進行いたします。");
      formRequest.reset();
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

  // 3. 近隣紹介先追加モーダルフォーム
  const formAddNeighbor = document.getElementById("form-add-neighbor");
  if (formAddNeighbor) {
    formAddNeighbor.addEventListener("submit", (e) => {
      e.preventDefault();
      const shop = partnerStore.getCurrentShop();
      const name = document.getElementById("neighbor-name").value;
      const category = document.getElementById("neighbor-category").value;
      const reason = document.getElementById("neighbor-reason").value;
      const sns = document.getElementById("neighbor-sns").value;
      const permission = document.getElementById("neighbor-permission").value;

      if (!shop.neighbors) shop.neighbors = [];
      shop.neighbors.push({
        id: "NB_" + Date.now(),
        name,
        category,
        reason,
        sns: sns || "未設定",
        permission,
        photosCount: 0,
        videoStatus: "企画受付済",
        collabStatus: "準備中"
      });

      partnerStore.save(partnerStore.data);
      closeAddNeighborModal();
      formAddNeighbor.reset();
      renderNeighbors();
      renderDashboard();
      showToast("近隣紹介先を追加・保存しました！");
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
}

// 1. ダッシュボード
function renderDashboard() {
  const shop = partnerStore.getCurrentShop();
  const info = shop.info;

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
  const videoCount = (shop.deliveries || []).length;
  document.getElementById("kpi-video-count").innerHTML = `${videoCount} <small style="font-size:14px; font-weight:normal;">/ 4本</small>`;
  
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
    if (n.permission.includes("確認待ち")) permClass = "progress";
    if (n.permission.includes("これから")) permClass = "wait";

    return `
      <tr>
        <td>
          <strong style="font-size: 13px; color: #1e293b;">${escapeHtml(n.name)}</strong>
          ${n.sns && n.sns !== "未設定" ? `<br><small style="color: var(--accent);">${escapeHtml(n.sns)}</small>` : ""}
        </td>
        <td>
          <div style="font-weight: 600;">${escapeHtml(n.category)}</div>
          <small style="color: var(--text-muted);">${escapeHtml(n.reason)}</small>
        </td>
        <td>
          <span class="table-status-pill ${permClass}">${escapeHtml(n.permission)}</span>
        </td>
        <td>
          <span style="font-weight: 700;">${n.photosCount || 0}</span> 枚提供済
        </td>
        <td>
          <span style="font-weight: 600; color: #334155;">${escapeHtml(n.videoStatus)}</span>
        </td>
        <td>
          <small style="color: var(--text-muted);">${escapeHtml(n.collabStatus)}</small>
        </td>
        <td>
          <button class="btn btn-secondary btn-sm" onclick="alert('紹介先情報「${escapeHtml(n.name)}」の編集画面（モック）')">編集</button>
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
// モーダル操作
// ==========================================================================
function openAddNeighborModal() {
  const modal = document.getElementById("modal-add-neighbor");
  if (modal) modal.classList.add("open");
}

function closeAddNeighborModal() {
  const modal = document.getElementById("modal-add-neighbor");
  if (modal) modal.classList.remove("open");
}

// ==========================================================================
// 写真アップロード選択ハンドラ（モックプレビュー）
// ==========================================================================
function handlePhotoSelect(input) {
  const listEl = document.getElementById("req-file-preview-list");
  if (!listEl || !input.files) return;

  listEl.innerHTML = "";
  const count = input.files.length;
  for (let i = 0; i < Math.min(count, 5); i++) {
    const file = input.files[i];
    const previewDiv = document.createElement("div");
    previewDiv.style.cssText = "background:#f1f5f9; padding:4px 8px; border-radius:4px; font-size:11px; display:flex; align-items:center; gap:4px;";
    previewDiv.textContent = `📷 ${file.name} (${Math.round(file.size/1024)}KB)`;
    listEl.appendChild(previewDiv);
  }
  showToast(`${count}枚の写真素材を選択しました！`);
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
