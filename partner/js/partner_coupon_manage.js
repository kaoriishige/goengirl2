(function () {
  "use strict";

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // =========================================================================
  // 業種別の言葉・表現の自動切替辞書（設置店・紹介店 共通）
  // 例：神社仏閣では「商品登録」ではなく「見どころ・授与品・ご利益」等へ自動切替
  // =========================================================================
  function resolveIndustryKey(rawIndustry, storeName) {
    const ind = String(rawIndustry || "").trim();
    const name = String(storeName || "").trim();

    if (/神社仏閣|寺院|神社|お寺|仏閣/.test(ind)) return "神社仏閣";
    if (/宿泊|ホテル|旅館|民宿|ペンション|宿/.test(ind)) return "宿泊施設";
    if (/飲食|レストラン|カフェ|食堂|居酒屋|グルメ/.test(ind)) return "飲食店";
    if (/観光|レジャー|体験|牧場|美術館|博物館|道の駅/.test(ind)) return "観光施設";
    if (/農産物直売所|直売所|直売|農園/.test(ind)) return "農産物直売所";
    if (/小売|ショップ|物販|お土産|販売/.test(ind)) return "小売店";

    // 未設定または「その他」の場合は名称から自然な業種を補完
    if (/寺|神社|院|大社|八幡|稲荷|神宮|大師|観音|不動/.test(name)) return "神社仏閣";
    if (/ホテル|旅館|宿|ペンション|ロッジ|グランピング|リゾート/.test(name)) return "宿泊施設";
    if (/直売|おやさい市場|野菜市場|農園|ファーム/.test(name)) return "農産物直売所";
    if (/カフェ|cafe|珈琲|コーヒー|ラーメン|そば|蕎麦|うどん|食堂|レストラン|焼肉|寿司|鮨|パン|ベーカリー|スイーツ|居酒屋|ダイニング/i.test(name)) return "飲食店";
    if (/牧場|美術館|博物館|公園|水族館|動物園|パーク|ミュージアム|温泉|体験/.test(name)) return "観光施設";

    return "その他";
  }

  const INDUSTRY_COPY_MAP = {
    "神社仏閣": {
      key: "神社仏閣",
      badgeIcon: "⛩️",
      entityLabel: "寺社",
      couponTabLabel: "🎫 参拝者特典・ご縁引換券管理",
      couponBadge: "🎫 参拝者特典・ご縁引換券管理（複数登録可・回数制限なし）",
      couponTitle: "参拝者特典・ご縁引換券の登録・管理",
      couponDesc: "縁musubiアプリ内の「ご縁クーポン・特典」に表示されます。御朱印・授与品・拝観特典などを登録でき、参拝者の回数制限はありません（ご利用時はアプリ上で使用済みにしてください）。",
      couponFormModeNew: "➕ 新しい参拝者特典・引換券を追加登録",
      storeBoxTitle: "⛩️ 寺社登録情報（自動登録）",
      storeIdLabel: "寺社ID",
      storeNameLabel: "寺社名",
      storeAddrLabel: "所在地",
      couponTargetLabel: "特典・授与品名（対象となる御朱印・拝観・授与品など）",
      couponTargetPlaceholder: "例：特別御朱印 / 拝観料 / お守り授与品",
      couponSubmitLabel: "💾 この参拝者特典を登録する",
      couponListTitle: "📱 登録中の参拝者特典・引換券一覧（縁musubiアプリ掲載中）",
      couponEmpty: "まだ登録されている参拝者特典はありません。上のフォームから追加してください。",
      realtimeTitle: "⚡ リアルタイム案内（法要・行事・境内の花だより：10秒更新）",
      realtimePlaceholder: "例：境内の桜が見頃を迎えました！今週末の特別御朱印のご案内です。",
      basicInfoTitle: "⛩️ 寺社の基本情報（共通・1回保存で両方へ反映）",
      heroPlaceholder: "例：静寂と祈りに包まれる、\n心安らぐご縁の古刹。",
      descLabel: "寺社紹介文（由緒・ご利益・境内の見どころ）",
      descPlaceholder: "歴史や由緒、ご利益、境内の見どころをご入力ください",
      hoursLabel: "拝観時間・受付時間",
      hoursPlaceholder: "例：9時〜17時",
      closedLabel: "閉門日・休務日",
      closedPlaceholder: "例：年中無休（行事日を除く）",
      highlightsTitle: "⛩️ 見どころ・授与品・ご利益（写真・案内の編集）",
      highlightsDesc: "境内の見どころ・御朱印・授与品ごとに写真を入れて保存すると、公式HP・アプリの両方へ即反映されます。",
      highlightsAddBtn: "➕ 見どころ・授与品を追加",
      highlightsEmpty: "見どころ・授与品がまだありません。「➕ 見どころ・授与品を追加」から登録できます。",
      highlightsCardPrefix: "見どころ・授与品",
      highlightsTitlePlaceholder: "見どころ・授与品名（例：限定切り絵御朱印 / 本堂の天井画）",
      highlightsBadgePlaceholder: "時期・行事（例：通年 / 春季限定）",
      highlightsSummaryPlaceholder: "由緒・ご利益・拝観や授与のご案内",
      highlightsSubPlaceholder: "備考（任意・例：受付9時〜16時 / 初穂料500円）",
      highlightsSaveBtnBoth: "💾 見どころ・授与品（写真含む）を保存して両方へ即反映",
      highlightsSaveBtnApp: "💾 見どころ・授与品（写真含む）を保存して縁musubiアプリへ即反映",
      highlightsSavedMsg: "✅ 見どころ・授与品を保存しました！右側のプレビューへ即反映しています。",
      videoWishLabel: "🎬 動画で紹介してほしい見どころ・行事・ご利益・御朱印など",
      videoWishPlaceholder: "例：季節の花が咲く境内の見どころや、限定御朱印・駐車場の案内を伝えてほしい 等"
    },
    "宿泊施設": {
      key: "宿泊施設",
      badgeIcon: "🏨",
      entityLabel: "施設",
      couponTabLabel: "🎟️ 宿泊・館内利用 割引クーポン管理",
      couponBadge: "🎟️ ご縁クーポン管理（複数入力可・ご利用回数制限なし）",
      couponTitle: "宿泊・館内利用の割引クーポン登録・管理",
      couponDesc: "縁musubiアプリ内の「ご縁クーポン」に表示されます。ご宿泊・レストラン・館内売店などの割引クーポンを登録できます。",
      couponFormModeNew: "➕ 新しい割引クーポンを追加登録",
      storeBoxTitle: "🏨 施設登録情報（自動登録）",
      storeIdLabel: "施設ID",
      storeNameLabel: "施設名",
      storeAddrLabel: "所在地",
      couponTargetLabel: "対象プラン・館内利用名（割引対象となる宿泊・お食事・売店など）",
      couponTargetPlaceholder: "例：ご宿泊料金 / 朝食バイキング / 館内お土産売店",
      couponSubmitLabel: "💾 この割引クーポンを登録する",
      couponListTitle: "📱 登録中の割引クーポン一覧（縁musubiアプリ掲載中）",
      couponEmpty: "まだ登録されている割引クーポンはありません。上のフォームから追加してください。",
      realtimeTitle: "⚡ リアルタイム情報（空室状況・本日のお料理・周辺の見頃：10秒更新）",
      realtimePlaceholder: "例：今週末まだ空室ございます！那須高原の紅葉も見頃です。",
      basicInfoTitle: "🏨 施設の基本情報（共通・1回保存で両方へ反映）",
      heroPlaceholder: "例：那須の旅の拠点に、\n心ほどけるくつろぎの宿。",
      descLabel: "施設紹介文（特徴・お部屋・お料理・温泉など）",
      descPlaceholder: "宿の特徴・客室・お料理・周辺観光へのアクセスなどをご入力ください",
      hoursLabel: "チェックイン・営業時間",
      hoursPlaceholder: "例：チェックイン15:00〜 / アウト10:00",
      closedLabel: "休館日",
      closedPlaceholder: "例：年中無休（メンテナンス休館あり）",
      highlightsTitle: "🏨 おすすめ客室・お料理・館内施設（写真・説明の編集）",
      highlightsDesc: "客室・お料理・温泉・館内施設ごとに写真を入れて保存すると、公式HP・アプリの両方へ即反映されます。",
      highlightsAddBtn: "➕ 客室・お料理を追加",
      highlightsEmpty: "おすすめ客室・お料理がまだありません。「➕ 客室・お料理を追加」から登録できます。",
      highlightsCardPrefix: "客室・お料理",
      highlightsTitlePlaceholder: "客室・お料理・施設名（例：露天風呂付き和洋室 / 地元食材の朝食）",
      highlightsBadgePlaceholder: "季節・対象（例：通年 / 秋冬限定）",
      highlightsSummaryPlaceholder: "客室やお料理の魅力・おすすめポイント",
      highlightsSubPlaceholder: "補足（任意・例：1泊2食付きプラン / 事前予約制）",
      highlightsSaveBtnBoth: "💾 客室・お料理（写真含む）を保存して両方へ即反映",
      highlightsSaveBtnApp: "💾 客室・お料理（写真含む）を保存して縁musubiアプリへ即反映",
      highlightsSavedMsg: "✅ おすすめ客室・お料理を保存しました！右側のプレビューへ即反映しています。",
      videoWishLabel: "🎬 動画で紹介してほしい客室・お料理・温泉・周辺案内など",
      videoWishPlaceholder: "例：自慢の朝食や駅近アクセス、周辺の穴場観光スポットを紹介してほしい 等"
    },
    "飲食店": {
      key: "飲食店",
      badgeIcon: "🍽️",
      entityLabel: "店舗",
      couponTabLabel: "🎟️ お食事・ドリンク 割引クーポン管理",
      couponBadge: "🎟️ ご縁クーポン管理（複数入力可・来店回数制限なし）",
      couponTitle: "お食事・ドリンクの割引クーポン登録・管理",
      couponDesc: "縁musubiアプリ内の「ご縁クーポン」に表示されます。ランチ・ディナー・ドリンクなどの割引クーポンを登録できます。",
      couponFormModeNew: "➕ 新しい割引クーポンを追加登録",
      storeBoxTitle: "🍽️ 店舗登録情報（自動登録）",
      storeIdLabel: "店舗ID",
      storeNameLabel: "店舗名",
      storeAddrLabel: "店舗住所",
      couponTargetLabel: "メニュー名（割引対象となるお料理・ドリンク・セット名）",
      couponTargetPlaceholder: "例：ランチセット / 看板メニュー / ドリンク1杯",
      couponSubmitLabel: "💾 この割引クーポンを登録する",
      couponListTitle: "📱 登録中の割引クーポン一覧（縁musubiアプリ掲載中）",
      couponEmpty: "まだ登録されている割引クーポンはありません。上のフォームから追加してください。",
      realtimeTitle: "⚡ リアルタイム情報（本日のおすすめ・限定メニュー・空席案内：10秒更新）",
      realtimePlaceholder: "例：本日の日替わりランチは那須和牛ハンバーグ！限定15食です。",
      basicInfoTitle: "🍽️ 店舗の基本情報（共通・1回保存で両方へ反映）",
      heroPlaceholder: "例：地元の恵みを丁寧に、\nまた来たくなる自慢の一皿。",
      descLabel: "店舗紹介文（こだわり・お料理・雰囲気）",
      descPlaceholder: "お店のこだわり・看板メニュー・席数や雰囲気をご入力ください",
      hoursLabel: "営業時間",
      hoursPlaceholder: "例：11:00〜15:00 / 17:30〜21:00",
      closedLabel: "定休日",
      closedPlaceholder: "例：毎週水曜日",
      highlightsTitle: "🍽️ おすすめメニュー・看板料理（写真・説明の編集）",
      highlightsDesc: "メニューごとに写真を入れて保存すると、公式HP・アプリの両方へ即反映されます。",
      highlightsAddBtn: "➕ メニューを追加",
      highlightsEmpty: "おすすめメニューがまだありません。「➕ メニューを追加」から登録できます。",
      highlightsCardPrefix: "メニュー",
      highlightsTitlePlaceholder: "メニュー名（例：那須和牛ステーキ定食 / 自家製プリン）",
      highlightsBadgePlaceholder: "提供時期（例：ランチ限定 / 季節限定）",
      highlightsSummaryPlaceholder: "味のこだわり・食材の特徴・おすすめポイント",
      highlightsSubPlaceholder: "価格・産地など補足（任意・例：1,480円 / 地元契約農家野菜使用）",
      highlightsSaveBtnBoth: "💾 おすすめメニュー（写真含む）を保存して両方へ即反映",
      highlightsSaveBtnApp: "💾 おすすめメニュー（写真含む）を保存して縁musubiアプリへ即反映",
      highlightsSavedMsg: "✅ おすすめメニューを保存しました！右側のプレビューへ即反映しています。",
      videoWishLabel: "🎬 動画で紹介してほしい看板メニュー・こだわり・お店の雰囲気",
      videoWishPlaceholder: "例：一番人気のランチメニューと、駐車場完備で入りやすい雰囲気を伝えたい 等"
    },
    "観光施設": {
      key: "観光施設",
      badgeIcon: "🎡",
      entityLabel: "施設",
      couponTabLabel: "🎟️ 入場・体験・売店 割引クーポン管理",
      couponBadge: "🎟️ ご縁クーポン管理（複数入力可・来場回数制限なし）",
      couponTitle: "入場・体験・売店の割引クーポン登録・管理",
      couponDesc: "縁musubiアプリ内の「ご縁クーポン」に表示されます。入園料・体験プログラム・売店などの割引クーポンを登録できます。",
      couponFormModeNew: "➕ 新しい割引クーポンを追加登録",
      storeBoxTitle: "🎡 施設登録情報（自動登録）",
      storeIdLabel: "施設ID",
      storeNameLabel: "施設名",
      storeAddrLabel: "所在地",
      couponTargetLabel: "対象チケット・体験・売店名",
      couponTargetPlaceholder: "例：入園チケット / 体験プログラム / 売店ソフトクリーム",
      couponSubmitLabel: "💾 この割引クーポンを登録する",
      couponListTitle: "📱 登録中の割引クーポン一覧（縁musubiアプリ掲載中）",
      couponEmpty: "まだ登録されている割引クーポンはありません。上のフォームから追加してください。",
      realtimeTitle: "⚡ リアルタイム情報（本日の見頃・イベント・混雑状況：10秒更新）",
      realtimePlaceholder: "例：本日は晴天！体験コーナーは待ち時間なくご案内できます。",
      basicInfoTitle: "🎡 施設の基本情報（共通・1回保存で両方へ反映）",
      heroPlaceholder: "例：家族みんなで笑顔になれる、\n那須の自然と体験スポット。",
      descLabel: "施設紹介文（見どころ・体験内容・楽しみ方）",
      descPlaceholder: "施設の見どころ・体験メニュー・お子様連れや雨天時の楽しみ方等をご入力ください",
      hoursLabel: "営業時間・開園時間",
      hoursPlaceholder: "例：9:00〜17:00",
      closedLabel: "休館日・休園日",
      closedPlaceholder: "例：毎週木曜日（祝日は営業）",
      highlightsTitle: "🎡 見どころ・体験スポット（写真・説明の編集）",
      highlightsDesc: "見どころ・体験メニューごとに写真を入れて保存すると、公式HP・アプリの両方へ即反映されます。",
      highlightsAddBtn: "➕ 見どころ・体験を追加",
      highlightsEmpty: "見どころ・体験がまだありません。「➕ 見どころ・体験を追加」から登録できます。",
      highlightsCardPrefix: "見どころ・体験",
      highlightsTitlePlaceholder: "見どころ・体験名（例：バター作り体験 / 絶景展望デッキ）",
      highlightsBadgePlaceholder: "見頃・開催時期（例：通年 / 春〜秋）",
      highlightsSummaryPlaceholder: "体験の内容・見どころ・おすすめポイント",
      highlightsSubPlaceholder: "所要時間・対象など（任意・例：約30分・お子様OK）",
      highlightsSaveBtnBoth: "💾 見どころ・体験（写真含む）を保存して両方へ即反映",
      highlightsSaveBtnApp: "💾 見どころ・体験（写真含む）を保存して縁musubiアプリへ即反映",
      highlightsSavedMsg: "✅ 見どころ・体験を保存しました！右側のプレビューへ即反映しています。",
      videoWishLabel: "🎬 動画で紹介してほしい見どころ・体験イベント・楽しみ方",
      videoWishPlaceholder: "例：家族連れに人気の体験メニューや、季節の見頃スポットを紹介してほしい 等"
    },
    "農産物直売所": {
      key: "農産物直売所",
      badgeIcon: "🧺",
      entityLabel: "店舗",
      couponTabLabel: "🎟️ お買い物 割引クーポン管理",
      couponBadge: "🎟️ ご縁クーポン管理（複数入力可・来店回数制限なし）",
      couponTitle: "自店の割引クーポン登録・管理",
      couponDesc: "縁musubiアプリ内の「ご縁クーポン」に表示されます。旬の農産物・直売商品の割引クーポンを登録できます。",
      couponFormModeNew: "➕ 新しい割引クーポンを追加登録",
      storeBoxTitle: "🧺 店舗登録情報（自動登録）",
      storeIdLabel: "店舗ID",
      storeNameLabel: "店舗名",
      storeAddrLabel: "店舗住所",
      couponTargetLabel: "商品名（割引対象となる農産物・商品）",
      couponTargetPlaceholder: "例：完熟とちあいか / 紅はるか焼き芋 / 店内お買い物",
      couponSubmitLabel: "💾 この割引クーポンを登録する",
      couponListTitle: "📱 登録中の割引クーポン一覧（縁musubiアプリ掲載中）",
      couponEmpty: "まだ登録されている割引クーポンはありません。上のフォームから追加してください。",
      realtimeTitle: "⚡ リアルタイム情報（本日の朝採れ入荷情報・売り場案内：10秒更新）",
      realtimePlaceholder: "例：本日も朝採れとちあいか＆焼き芋が入荷しました！",
      basicInfoTitle: "🧺 店舗の基本情報（共通・1回保存で両方へ反映）",
      heroPlaceholder: "例：那須塩原の旬を、\n農家さんの笑顔そのままに。",
      descLabel: "店舗紹介文",
      descPlaceholder: "お店の特徴・こだわり・おすすめポイントを入力",
      hoursLabel: "営業時間",
      hoursPlaceholder: "例：9時〜18時",
      closedLabel: "定休日",
      closedPlaceholder: "例：毎週水曜日、第一木曜日",
      highlightsTitle: "🧺 おすすめ旬の農産物・商品（写真・説明の編集）",
      highlightsDesc: "商品ごとに写真を入れて保存すると、公式HP・アプリの両方へ即反映されます。",
      highlightsAddBtn: "➕ 商品を追加",
      highlightsEmpty: "おすすめ商品がまだありません。「➕ 商品を追加」から登録できます。",
      highlightsCardPrefix: "商品",
      highlightsTitlePlaceholder: "商品名（例：紅はるかの焼き芋）",
      highlightsBadgePlaceholder: "旬の時期（例：12月〜3月）",
      highlightsSummaryPlaceholder: "商品の特徴・おすすめポイント",
      highlightsSubPlaceholder: "生産者名（任意・例：大田原市・村上勝恵さん）",
      highlightsSaveBtnBoth: "💾 おすすめ商品（写真含む）を保存して両方へ即反映",
      highlightsSaveBtnApp: "💾 おすすめ商品（写真含む）を保存して縁musubiアプリへ即反映",
      highlightsSavedMsg: "✅ おすすめ商品を保存しました！右側のプレビューへ即反映しています。",
      videoWishLabel: "🎬 動画で紹介してほしい旬の農産物・商品・こだわり",
      videoWishPlaceholder: "例：今の時期一番おすすめの完熟いちごや焼き芋を紹介してほしい 等"
    },
    "小売店": {
      key: "小売店",
      badgeIcon: "🛍️",
      entityLabel: "店舗",
      couponTabLabel: "🎟️ お買い物 割引クーポン管理",
      couponBadge: "🎟️ ご縁クーポン管理（複数入力可・来店回数制限なし）",
      couponTitle: "自店の割引クーポン登録・管理",
      couponDesc: "縁musubiアプリ内の「ご縁クーポン」に表示されます。設置店は複数の割引クーポンを登録でき、会員の来店回数制限はありません（利用された会員の割引クーポンを使用済みにしてください）。",
      couponFormModeNew: "➕ 新しい割引クーポンを追加登録",
      storeBoxTitle: "🏪 店舗登録情報（自動登録）",
      storeIdLabel: "店舗ID",
      storeNameLabel: "店舗名",
      storeAddrLabel: "店舗住所",
      couponTargetLabel: "商品名（割引対象となる商品・サービス）",
      couponTargetPlaceholder: "例：おすすめ商品 / お土産セット / 店内全品",
      couponSubmitLabel: "💾 この割引クーポンを登録する",
      couponListTitle: "📱 登録中の割引クーポン一覧（縁musubiアプリ掲載中）",
      couponEmpty: "まだ登録されている割引クーポンはありません。上のフォームから追加してください。",
      realtimeTitle: "⚡ リアルタイム情報（本日の入荷・限定品・おすすめ案内：10秒更新）",
      realtimePlaceholder: "例：本日も人気商品が入荷しました！週末限定セットもご用意しています。",
      basicInfoTitle: "🏪 店舗の基本情報（共通・1回保存で両方へ反映）",
      heroPlaceholder: "例：毎日がちょっと楽しくなる、\nこだわりのセレクトをお届け。",
      descLabel: "店舗紹介文",
      descPlaceholder: "お店の特徴・こだわり・おすすめポイントを入力",
      hoursLabel: "営業時間",
      hoursPlaceholder: "例：9時〜18時",
      closedLabel: "定休日",
      closedPlaceholder: "例：毎週水曜日",
      highlightsTitle: "🛍️ おすすめ商品・イチオシ（写真・説明の編集）",
      highlightsDesc: "商品ごとに写真を入れて保存すると、公式HP・アプリの両方へ即反映されます。",
      highlightsAddBtn: "➕ 商品を追加",
      highlightsEmpty: "おすすめ商品がまだありません。「➕ 商品を追加」から登録できます。",
      highlightsCardPrefix: "商品",
      highlightsTitlePlaceholder: "商品名（例：当店一番人気の○○）",
      highlightsBadgePlaceholder: "おすすめ時期（例：通年 / 期間限定）",
      highlightsSummaryPlaceholder: "商品の特徴・おすすめポイント",
      highlightsSubPlaceholder: "ブランド・作り手・生産者（任意）",
      highlightsSaveBtnBoth: "💾 おすすめ商品（写真含む）を保存して両方へ即反映",
      highlightsSaveBtnApp: "💾 おすすめ商品（写真含む）を保存して縁musubiアプリへ即反映",
      highlightsSavedMsg: "✅ おすすめ商品を保存しました！右側のプレビューへ即反映しています。",
      videoWishLabel: "🎬 動画で紹介してほしいおすすめ商品・こだわり",
      videoWishPlaceholder: "例：当店一番人気の○○をPRしてほしい、駐車場完備で入りやすいことを伝えたい 等"
    },
    "その他": {
      key: "その他",
      badgeIcon: "✨",
      entityLabel: "店舗・施設",
      couponTabLabel: "🎟️ 割引クーポン・特典管理",
      couponBadge: "🎟️ ご縁クーポン管理（複数入力可・ご利用回数制限なし）",
      couponTitle: "割引クーポン・特典の登録・管理",
      couponDesc: "縁musubiアプリ内の「ご縁クーポン」に表示されます。ご利用時に使える割引クーポンや特典を登録できます。",
      couponFormModeNew: "➕ 新しい割引クーポン・特典を追加登録",
      storeBoxTitle: "🏢 店舗・施設登録情報（自動登録）",
      storeIdLabel: "登録ID",
      storeNameLabel: "店舗・施設名",
      storeAddrLabel: "所在地",
      couponTargetLabel: "対象サービス・メニュー名",
      couponTargetPlaceholder: "例：ご利用料金 / 体験メニュー / おすすめサービス",
      couponSubmitLabel: "💾 この割引クーポンを登録する",
      couponListTitle: "📱 登録中の割引クーポン一覧（縁musubiアプリ掲載中）",
      couponEmpty: "まだ登録されている割引クーポンはありません。上のフォームから追加してください。",
      realtimeTitle: "⚡ リアルタイム情報（今日のお知らせ・最新案内：10秒更新）",
      realtimePlaceholder: "例：本日も元気に営業中です！最新のご案内をお届けします。",
      basicInfoTitle: "🏢 基本情報（共通・1回保存で両方へ反映）",
      heroPlaceholder: "例：地域の皆さまに愛される、\n安心と笑顔のサービスをお届け。",
      descLabel: "紹介文",
      descPlaceholder: "特徴・こだわり・おすすめポイントをご入力ください",
      hoursLabel: "営業時間・受付時間",
      hoursPlaceholder: "例：9時〜18時",
      closedLabel: "定休日・休業日",
      closedPlaceholder: "例：毎週水曜日",
      highlightsTitle: "✨ おすすめポイント・サービス（写真・説明の編集）",
      highlightsDesc: "項目ごとに写真を入れて保存すると、公式HP・アプリの両方へ即反映されます。",
      highlightsAddBtn: "➕ おすすめを追加",
      highlightsEmpty: "おすすめポイントがまだありません。「➕ おすすめを追加」から登録できます。",
      highlightsCardPrefix: "おすすめ",
      highlightsTitlePlaceholder: "タイトル・サービス名",
      highlightsBadgePlaceholder: "時期・対象（任意）",
      highlightsSummaryPlaceholder: "特徴・おすすめポイント",
      highlightsSubPlaceholder: "補足情報（任意）",
      highlightsSaveBtnBoth: "💾 おすすめ情報（写真含む）を保存して両方へ即反映",
      highlightsSaveBtnApp: "💾 おすすめ情報（写真含む）を保存して縁musubiアプリへ即反映",
      highlightsSavedMsg: "✅ おすすめ情報を保存しました！右側のプレビューへ即反映しています。",
      videoWishLabel: "🎬 動画で紹介してほしい内容・サービス・こだわり",
      videoWishPlaceholder: "例：当施設の一番の強みや、初めての方でも安心なポイントを伝えたい 等"
    }
  };

  function resolvePartnerIndustryCopy(rawIndustry, storeName) {
    const key = resolveIndustryKey(rawIndustry, storeName);
    return INDUSTRY_COPY_MAP[key] || INDUSTRY_COPY_MAP["その他"];
  }
  window.resolvePartnerIndustryCopy = resolvePartnerIndustryCopy;

  let currentIndustryCopy = INDUSTRY_COPY_MAP["その他"];

  function parseAddressArea(addr) {
    const s = String(addr || "").trim();
    const pm = s.match(/^(東京都|北海道|(?:京都|大阪)府|.{2,3}県)/);
    const prefecture = pm ? pm[1] : "";
    const rest = prefecture ? s.slice(prefecture.length) : s;
    const mm = rest.match(/^([^0-9０-９\-－\s]+?[市区町村郡](?:[^0-9０-９\-－\s]+?[町村])?)/);
    let municipality = mm ? mm[1] : "";
    if (municipality.includes("郡")) {
      const sub = municipality.split("郡")[1];
      if (sub) municipality = sub;
    }
    return { prefecture, municipality };
  }

  function getPartnerContext() {
    let storeId = "";
    let token = "";
    let storeName = "";
    let address = "";

    const qp = new URLSearchParams(location.search);
    const urlToken = qp.get("token");
    if (urlToken) token = String(urlToken).trim();

    // 1. 運営者プレビューの店舗切替プルダウン（最優先）
    const adminSelect = document.getElementById("select-active-partner-shop");
    if (adminSelect && adminSelect.value) {
      storeId = String(adminSelect.value).trim();
    }

    // 2. partner.js の partnerStore / PartnerDB
    if (!storeId && typeof partnerStore !== "undefined" && partnerStore?.currentShopId) {
      storeId = String(partnerStore.currentShopId).trim();
    }
    if (!storeId && window.PartnerDB?.currentShopId) {
      storeId = String(window.PartnerDB.currentShopId).trim();
    }

    // 3. 画面表示中の店舗ID（"ID: C001" 形式）
    if (!storeId) {
      const idEl = document.getElementById("display-partner-shop-id");
      const rawId = String(idEl?.textContent || "").replace(/^ID:\s*/i, "").trim();
      if (rawId && rawId !== "-" && rawId !== "未選択") {
        storeId = rawId;
      }
    }

    // 4. セッションストレージ
    try {
      const sessRaw = sessionStorage.getItem("goen_girl_partner_session");
      if (sessRaw) {
        const sess = JSON.parse(sessRaw);
        if (!storeId && sess?.shopId) storeId = String(sess.shopId).trim();
        if (!storeName && sess?.shopName) storeName = String(sess.shopName).trim();
        if (!token && sess?.token) token = String(sess.token).trim();
      }
    } catch (_) {}

    // 5. URLパラメータ（shopId / shop_id / id）
    if (!storeId) {
      const qid = qp.get("shopId") || qp.get("shop_id") || qp.get("id");
      if (qid) storeId = String(qid).trim();
    }

    // 6. 店舗詳細（店舗名・住所・トークン）を partnerStore / PartnerDB / localStorage から補完
    let shopInfo = null;
    if (typeof partnerStore !== "undefined" && partnerStore?.data) {
      const shop = (storeId && partnerStore.data[storeId]) ||
        (typeof partnerStore.getCurrentShop === "function" ? partnerStore.getCurrentShop() : null);
      if (shop?.info) shopInfo = shop.info;
    }
    if (!shopInfo && window.PartnerDB && typeof window.PartnerDB.getCurrentShop === "function") {
      const shop = window.PartnerDB.getCurrentShop();
      if (shop?.info) shopInfo = shop.info;
    }
    if (!shopInfo && storeId) {
      try {
        const dbRaw = localStorage.getItem("goen_girl_partner_db");
        if (dbRaw) {
          const db = JSON.parse(dbRaw);
          if (db?.[storeId]?.info) shopInfo = db[storeId].info;
        }
      } catch (_) {}
    }

    let industry = "";
    if (shopInfo) {
      if (!storeName && shopInfo.name) storeName = String(shopInfo.name).trim();
      if (!address && shopInfo.address) address = String(shopInfo.address).trim();
      if (!token && shopInfo.token) token = String(shopInfo.token).trim();
      industry = String(shopInfo.plan_industry || shopInfo.category || "").trim();
    }

    if (!storeName) {
      const nameEl = document.getElementById("display-partner-shop-name");
      const rawName = String(nameEl?.textContent || "").trim();
      if (rawName && rawName !== "提携店舗") storeName = rawName;
    }

    try {
      if (!token) {
        token = String(localStorage.getItem("goen_partner_auth_token_v1") || "").trim();
      }
    } catch (_) {}

    return { storeId, token, storeName, address, industry };
  }

  let editingCouponId = "";
  let defaultArea = { storeId: "", storeName: "", prefecture: "", municipality: "", address: "" };
  let activeSubMode = "coupon";
  let activePreviewTarget = "app"; // "hp" | "app"
  let hpBuilderState = {
    enabled: true,
    templateId: "standard",
    industry: "",
    heroCatch: "",
    heroSub: "",
    heroPhotoDataUrl: "",
    freeSectionTitle: "",
    freeSectionBody: "",
    customVideos: [],
    customDomain: "",
    ga4MeasurementId: ""
  };
  let activePageCtx = null;

  const HP_TEMPLATES = [
    {
      id: "standard",
      label: "定型A：王道スタンダード",
      desc: "親しみやすく見やすい定番レイアウト（全業種におすすめ）",
      badge: "一番人気",
      swatch: "linear-gradient(135deg,#15803d,#0284c7)"
    },
    {
      id: "modern",
      label: "定型B：上質モダン",
      desc: "落ち着いた高級感・明朝体（旅館・神社仏閣・専門店向け）",
      badge: "和・高級感",
      swatch: "linear-gradient(135deg,#1f2421,#8c5a2b)"
    },
    {
      id: "visual",
      label: "定型C：ビジュアル＆動画重視",
      desc: "写真・ショート動画が映える華やか設計（飲食・観光・直売所向け）",
      badge: "SNS映え",
      swatch: "linear-gradient(135deg,#e11d48,#f59e0b)"
    }
  ];

  function hasOfficialHp(storeId) {
    return !isFreeReferralTokenActive();
  }

  function getHpPageUrl(storeId, overrideTemplate) {
    const id = String(storeId || "").trim();
    if (id.toUpperCase() === "C007" && !overrideTemplate) {
      return "/shops/nonnonya/";
    }
    const tpl = overrideTemplate || hpBuilderState.templateId || "standard";
    return `/shops/site/?store=${encodeURIComponent(id || "C001")}&template=${encodeURIComponent(tpl)}`;
  }

  function renderHpBuilderPanel(tab, storeId) {
    const frame = tab.querySelector("#pcm-unified-preview-frame");
    if (!frame) return;
    let box = tab.querySelector("#pcm-hp-on-request-notice");
    if (!box) {
      box = document.createElement("div");
      box.id = "pcm-hp-on-request-notice";
      frame.parentNode.insertBefore(box, frame);
    }
    if (activePreviewTarget !== "hp" || isFreeReferralTokenActive()) {
      box.style.display = "none";
      return;
    }
    box.style.display = "block";
    const indLabel = hpBuilderState.industry || activePageCtx?.industry || currentIndustryCopy?.label || "提携店舗";
    const tplCards = HP_TEMPLATES.map((t) => {
      const sel = hpBuilderState.templateId === t.id;
      return `
        <button type="button" data-hp-tpl="${t.id}" style="text-align:left;padding:11px 12px;border-radius:11px;border:${sel ? "2.5px solid #15803d" : "1.5px solid #cbd5e1"};background:${sel ? "#f0fdf4" : "#fff"};cursor:pointer;display:flex;flex-direction:column;gap:5px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <span style="display:inline-block;width:28px;height:10px;border-radius:999px;background:${t.swatch};"></span>
            <span style="font-size:10.5px;font-weight:900;padding:2px 8px;border-radius:999px;background:${sel ? "#15803d" : "#f1f5f9"};color:${sel ? "#fff" : "#475569"};">${sel ? "✓ 選択中" : t.badge}</span>
          </div>
          <strong style="font-size:13px;color:#0f172a;">${escapeHtml(t.label)}</strong>
          <span style="font-size:11px;color:#64748b;line-height:1.45;">${escapeHtml(t.desc)}</span>
        </button>
      `;
    }).join("");

    const vids = Array.isArray(hpBuilderState.customVideos) ? hpBuilderState.customVideos : [];
    const vidsHtml = vids.map((v, i) => `
      <div style="display:grid;grid-template-columns:1fr 1.4fr auto;gap:6px;align-items:center;">
        <input class="form-input" data-hp-vid-title="${i}" value="${escapeHtml(v.title || "")}" placeholder="動画タイトル" style="padding:6px 8px;font-size:12px;">
        <input class="form-input" data-hp-vid-url="${i}" value="${escapeHtml(v.url || "")}" placeholder="YouTube URL または MP4動画URL" style="padding:6px 8px;font-size:12px;">
        <button type="button" data-hp-vid-del="${i}" class="btn btn-secondary btn-sm" style="background:#fee2e2;color:#b91c1c;border-color:#fecaca;padding:5px 8px;">🗑️</button>
      </div>
    `).join("");

    box.innerHTML = `
      <div style="background:linear-gradient(135deg,#f0fdf4,#eff6ff);border:2px solid #16a34a;border-radius:14px;padding:16px;margin:8px 0 12px;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <div>
            <span style="display:inline-block;background:#15803d;color:#fff;font-size:11px;font-weight:900;padding:3px 10px;border-radius:999px;">🌐 AI検索対応 公式ホームページ（${escapeHtml(indLabel)}向け・定型3種類）</span>
            <h3 style="margin:6px 0 0;font-size:16px;color:#0f172a;">定型デザインを選んで、文章・画像・動画を自由に入れられます</h3>
          </div>
          <span id="pcm-hp-builder-status" style="font-size:12px;font-weight:800;color:#15803d;"></span>
        </div>

        <div style="font-size:12px;font-weight:800;color:#1e293b;margin-bottom:6px;">① 業種に合わせた定型3種類から選ぶ（クリックで下のプレビューに即反映）</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px;margin-bottom:12px;">
          ${tplCards}
        </div>

        <details open style="background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:12px;margin-bottom:10px;">
          <summary style="font-size:12.5px;font-weight:900;color:#0f172a;cursor:pointer;">② 文章・トップ画像（16:9）・動画URLを自由に編集する</summary>
          <div style="display:grid;gap:8px;margin-top:10px;">
            <div>
              <label style="display:block;font-size:11.5px;font-weight:800;color:#334155;margin-bottom:3px;">トップ見出し（キャッチコピー）</label>
              <input id="pcm-hp-catch" class="form-input" value="${escapeHtml(hpBuilderState.heroCatch || "")}" placeholder="例：那須塩原駅から徒歩3分。心やすらぐ滞在をお届けします" maxlength="120" style="padding:7px 9px;font-size:12.5px;">
            </div>
            <div>
              <label style="display:block;font-size:11.5px;font-weight:800;color:#334155;margin-bottom:3px;">トップ紹介文（AI検索の説明文にも使われます）</label>
              <textarea id="pcm-hp-sub" class="form-input" rows="2" placeholder="お店の強み・特徴・アクセスなどを自由に入力" maxlength="600" style="padding:7px 9px;font-size:12.5px;">${escapeHtml(hpBuilderState.heroSub || "")}</textarea>
            </div>
            <div>
              <label style="display:block;font-size:11.5px;font-weight:800;color:#334155;margin-bottom:4px;">トップメイン画像（※ 横長 16:9 の画像をご登録ください）</label>
              <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
                <div style="width:128px;height:72px;border-radius:8px;border:1px solid #cbd5e1;background:#f8fafc;overflow:hidden;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                  ${hpBuilderState.heroPhotoDataUrl ? `<img src="${escapeHtml(hpBuilderState.heroPhotoDataUrl)}" style="width:100%;height:100%;object-fit:cover;">` : '<span style="font-size:10.5px;color:#94a3b8;">16:9 店舗写真</span>'}
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                  <label class="btn btn-secondary btn-sm" style="cursor:pointer;margin:0;">
                    📷 トップ画像を選ぶ（16:9）
                    <input type="file" id="pcm-hp-hero-photo" accept="image/jpeg,image/png,image/webp" style="display:none;">
                  </label>
                  ${hpBuilderState.heroPhotoDataUrl ? `<button type="button" id="pcm-hp-hero-photo-clear" class="btn btn-secondary btn-sm" style="background:#fff5f5;color:#dc2626;border-color:#fca5a5;">画像削除</button>` : ""}
                </div>
              </div>
            </div>
            <div style="display:grid;grid-template-columns:1fr;gap:6px;">
              <label style="display:block;font-size:11.5px;font-weight:800;color:#334155;">自由文章セクション（こだわり・由緒・特徴など）</label>
              <input id="pcm-hp-free-title" class="form-input" value="${escapeHtml(hpBuilderState.freeSectionTitle || "")}" placeholder="見出し（例：当店の3つのこだわり）" maxlength="80" style="padding:7px 9px;font-size:12.5px;">
              <textarea id="pcm-hp-free-body" class="form-input" rows="3" placeholder="伝えたい想い・こだわり・料金案内などを自由に書けます" maxlength="2000" style="padding:7px 9px;font-size:12.5px;">${escapeHtml(hpBuilderState.freeSectionBody || "")}</textarea>
            </div>
            <div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;">
                <label style="font-size:11.5px;font-weight:800;color:#334155;">🎬 動画を追加（YouTube / ショート動画 / MP4 URL・最大6本）</label>
                <button type="button" id="pcm-hp-vid-add" class="btn btn-secondary btn-sm" style="padding:3px 9px;font-size:11px;">＋ 動画を追加</button>
              </div>
              <div id="pcm-hp-vids-list" style="display:grid;gap:6px;">${vidsHtml || '<div style="font-size:11.5px;color:#64748b;">※ ご縁ガールで制作した動画は自動掲載されます。追加したいYouTube等があれば「＋ 動画を追加」で登録できます。</div>'}</div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;padding-top:6px;border-top:1px dashed #cbd5e1;">
              <div>
                <label style="display:block;font-size:11px;font-weight:800;color:#334155;margin-bottom:3px;">🌐 独自ドメイン（任意・例: example.com）</label>
                <input id="pcm-hp-domain" class="form-input" value="${escapeHtml(hpBuilderState.customDomain || "")}" placeholder="例: nasu-shop.com（決まったら入力）" maxlength="120" style="padding:6px 8px;font-size:12px;">
              </div>
              <div>
                <label style="display:block;font-size:11px;font-weight:800;color:#334155;margin-bottom:3px;">📊 Google Analytics 測定ID（任意・GA4）</label>
                <input id="pcm-hp-ga4" class="form-input" value="${escapeHtml(hpBuilderState.ga4MeasurementId || "")}" placeholder="例: G-XXXXXXXXXX（自動計測タグ埋込）" maxlength="24" style="padding:6px 8px;font-size:12px;">
              </div>
            </div>
          </div>
        </details>

        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <button type="button" id="pcm-hp-builder-save" class="btn btn-primary btn-sm" style="background:#15803d;border:none;font-weight:900;padding:9px 18px;">
            💾 この定型で公式ホームページを保存・公開する
          </button>
          <a href="${escapeHtml(getHpPageUrl(storeId, hpBuilderState.templateId))}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm" style="font-weight:800;text-decoration:none;">
            🔗 完成ページを別タブで開く ↗
          </a>
        </div>
      </div>
    `;

    // テンプレート選択
    box.querySelectorAll("[data-hp-tpl]").forEach((btn) => {
      btn.onclick = () => {
        hpBuilderState.templateId = btn.getAttribute("data-hp-tpl") || "standard";
        renderHpBuilderPanel(tab, storeId);
        const url = getHpPageUrl(storeId, hpBuilderState.templateId);
        frame.src = url + "&t=" + Date.now();
        const openLink = tab.querySelector("#pcm-unified-open-link");
        if (openLink) openLink.href = url;
      };
    });

    // テキスト入力同期
    const bindVal = (sel, key) => {
      const el = box.querySelector(sel);
      if (el) el.oninput = () => { hpBuilderState[key] = el.value; };
    };
    bindVal("#pcm-hp-catch", "heroCatch");
    bindVal("#pcm-hp-sub", "heroSub");
    bindVal("#pcm-hp-free-title", "freeSectionTitle");
    bindVal("#pcm-hp-free-body", "freeSectionBody");
    bindVal("#pcm-hp-domain", "customDomain");
    bindVal("#pcm-hp-ga4", "ga4MeasurementId");

    // トップ画像アップロード
    const photoInp = box.querySelector("#pcm-hp-hero-photo");
    if (photoInp) {
      photoInp.onchange = async () => {
        const f = photoInp.files?.[0];
        if (!f) return;
        try {
          hpBuilderState.heroPhotoDataUrl = await compressRealtimePhoto(f);
          renderHpBuilderPanel(tab, storeId);
        } catch (_) {}
      };
    }
    const photoClear = box.querySelector("#pcm-hp-hero-photo-clear");
    if (photoClear) {
      photoClear.onclick = () => {
        hpBuilderState.heroPhotoDataUrl = "";
        renderHpBuilderPanel(tab, storeId);
      };
    }

    // 動画追加・編集・削除
    const addVidBtn = box.querySelector("#pcm-hp-vid-add");
    if (addVidBtn) {
      addVidBtn.onclick = () => {
        if (!Array.isArray(hpBuilderState.customVideos)) hpBuilderState.customVideos = [];
        if (hpBuilderState.customVideos.length >= 6) {
          alert("追加動画は最大6本までです。");
          return;
        }
        hpBuilderState.customVideos.push({ title: "", url: "" });
        renderHpBuilderPanel(tab, storeId);
      };
    }
    box.querySelectorAll("[data-hp-vid-title]").forEach((el) => {
      el.oninput = () => {
        const i = Number(el.getAttribute("data-hp-vid-title"));
        if (hpBuilderState.customVideos[i]) hpBuilderState.customVideos[i].title = el.value;
      };
    });
    box.querySelectorAll("[data-hp-vid-url]").forEach((el) => {
      el.oninput = () => {
        const i = Number(el.getAttribute("data-hp-vid-url"));
        if (hpBuilderState.customVideos[i]) hpBuilderState.customVideos[i].url = el.value;
      };
    });
    box.querySelectorAll("[data-hp-vid-del]").forEach((btn) => {
      btn.onclick = () => {
        const i = Number(btn.getAttribute("data-hp-vid-del"));
        hpBuilderState.customVideos.splice(i, 1);
        renderHpBuilderPanel(tab, storeId);
      };
    });

    // 保存
    const saveBtn = box.querySelector("#pcm-hp-builder-save");
    const stEl = box.querySelector("#pcm-hp-builder-status");
    if (saveBtn) {
      saveBtn.onclick = async () => {
        if (!activePageCtx) return;
        saveBtn.disabled = true;
        if (stEl) { stEl.style.color = "#475569"; stEl.textContent = "保存中…"; }
        try {
          hpBuilderState.industry = hpBuilderState.industry || activePageCtx?.industry || currentIndustryCopy?.label || "その他";
          const res = await postStoreAppJson({
            action: "save_page_settings",
            section: "hp_builder",
            data: hpBuilderState
          }, activePageCtx);
          const out = await res.json().catch(() => ({}));
          if (!res.ok || !out.ok) throw new Error(out.error || "保存に失敗しました。");
          if (stEl) { stEl.style.color = "#15803d"; stEl.textContent = "✅ 公式ホームページを保存・公開しました！"; }
          const url = getHpPageUrl(storeId, hpBuilderState.templateId);
          frame.src = url + "&t=" + Date.now();
          const hpUrlDisplay = tab.querySelector("#pcm-hp-url-display");
          if (hpUrlDisplay) hpUrlDisplay.value = location.origin + url;
        } catch (err) {
          if (stEl) { stEl.style.color = "#b91c1c"; stEl.textContent = "⚠️ " + (err?.message || "保存に失敗しました。"); }
        } finally {
          saveBtn.disabled = false;
        }
      };
    }
  }

  function getAppPageUrl(storeId) {
    return `/goen-map/store.html?id=${encodeURIComponent(storeId || "C007")}&preview=partner`;
  }

  function switchSubMode(tab, mode) {
    activeSubMode = mode === "page" ? "page" : "coupon";
    const couponPanel = tab.querySelector("#pcm-panel-coupon");
    const pagePanel = tab.querySelector("#pcm-panel-unified-page");
    if (couponPanel) couponPanel.hidden = activeSubMode !== "coupon";
    if (pagePanel) pagePanel.hidden = activeSubMode !== "page";
    tab.querySelectorAll(".pcm-subtab-btn").forEach((btn) => {
      const isAct = btn.getAttribute("data-subtab") === activeSubMode;
      btn.style.background = isAct ? "linear-gradient(135deg,#0284c7,#0369a1)" : "#fff";
      btn.style.color = isAct ? "#fff" : "#334155";
      btn.style.borderColor = isAct ? "#0284c7" : "#cbd5e1";
    });
  }

  function loadUnifiedPreview(tab, storeId, targetMode) {
    if (!tab || !storeId) return;
    const isFreeRef = isFreeReferralTokenActive();
    const hasHp = !isFreeRef && hasOfficialHp(storeId);
    const desired = targetMode === "hp" ? "hp" : "app";
    activePreviewTarget = hasHp ? desired : "app";

    const frame = tab.querySelector("#pcm-unified-preview-frame");
    const openLink = tab.querySelector("#pcm-unified-open-link");
    const hpBtn = tab.querySelector("#pcm-preview-mode-hp");
    const appBtn = tab.querySelector("#pcm-preview-mode-app");

    if (hpBtn && appBtn) {
      const isHpActive = activePreviewTarget === "hp";
      hpBtn.style.background = isHpActive ? "#15803d" : "#fff";
      hpBtn.style.color = isHpActive ? "#fff" : "#334155";
      hpBtn.style.borderColor = isHpActive ? "#15803d" : "#cbd5e1";
      appBtn.style.background = !isHpActive ? "#0284c7" : "#fff";
      appBtn.style.color = !isHpActive ? "#fff" : "#334155";
      appBtn.style.borderColor = !isHpActive ? "#0284c7" : "#cbd5e1";
    }

    renderHpBuilderPanel(tab, storeId);

    const url = activePreviewTarget === "hp"
      ? getHpPageUrl(storeId, storeId.toUpperCase() === "C007" ? "" : hpBuilderState.templateId)
      : getAppPageUrl(storeId);
    if (openLink) {
      openLink.href = url;
      openLink.textContent = activePreviewTarget === "hp" ? "🔗 公式HPを別タブで開く" : "🔗 アプリ画面を別タブで開く";
    }
    if (frame) {
      frame.style.maxWidth = activePreviewTarget === "app" ? "430px" : "100%";
      frame.style.margin = activePreviewTarget === "app" ? "0 auto" : "0";
      frame.style.display = "block";
      frame.src = url + (url.includes("?") ? "&" : "?") + "t=" + Date.now();
      frame.dataset.loaded = "1";
    }
  }

  function ensureShell() {
    const tab = document.getElementById("tab-partner-coupon-manage");
    if (!tab) return null;
    if (!tab.dataset.initialized) {
      tab.dataset.initialized = "1";
      tab.innerHTML = `
        <div style="max-width:1240px;margin:0 auto 14px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <button type="button" class="pcm-subtab-btn" data-subtab="coupon" id="pcm-subtab-coupon-btn" style="padding:10px 16px;border-radius:10px;border:1.5px solid #0284c7;background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;font-size:13.5px;font-weight:800;cursor:pointer;">
            🎟️ 割引クーポン登録・管理
          </button>
          <button type="button" class="pcm-subtab-btn" data-subtab="page" id="pcm-subtab-page-btn" style="padding:10px 16px;border-radius:10px;border:1.5px solid #cbd5e1;background:#fff;color:#334155;font-size:13.5px;font-weight:800;cursor:pointer;">
            🌐 アプリ＆公式HP ページ情報管理（1回入力で両方同時反映）
          </button>
          <span id="pcm-industry-badge" style="display:inline-flex;align-items:center;gap:4px;padding:6px 11px;border-radius:999px;background:#f1f5f9;border:1px solid #cbd5e1;font-size:11.5px;font-weight:800;color:#334155;"></span>
        </div>

        <div id="pcm-panel-coupon">
        <div class="card" style="max-width:760px;margin:0 auto 18px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <div>
              <span id="pcm-coupon-badge" style="display:inline-block;background:#fef3c7;color:#92400e;font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;margin-bottom:6px;">
                🎟️ ご縁クーポン管理（複数入力可・来店回数制限なし）
              </span>
              <h2 id="pcm-coupon-title" style="margin:0;font-size:20px;color:#0f172a;">自店の割引クーポン登録・管理</h2>
            </div>
            <button type="button" id="pcm-reload-btn" class="btn btn-secondary btn-sm">🔄 再読み込み</button>
          </div>
          <p id="pcm-store-meta" style="margin:0 0 8px;font-size:13px;color:#475569;">店舗情報を確認中…</p>
          <p id="pcm-coupon-desc" style="margin:0 0 14px;font-size:13px;color:#64748b;line-height:1.6;">
            ご縁アプリ内の「ご縁クーポン」に表示されます。設置店は複数の割引クーポンを登録でき、会員の来店回数制限はありません（利用された会員の割引クーポンを使用済みにしてください）。
          </p>
          <div id="pcm-auth-status" style="font-size:13px;font-weight:700;margin-bottom:12px;"></div>

          <form id="pcm-form" hidden>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;padding:8px 12px;border-radius:8px;background:#f8fafc;border:1px solid #e2e8f0;">
              <strong id="pcm-form-mode" style="font-size:13px;color:#0f172a;">➕ 新しい割引クーポンを追加登録</strong>
              <button type="button" id="pcm-cancel-edit-btn" class="btn btn-secondary btn-sm" hidden>新規追加に戻る</button>
            </div>
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;margin-bottom:14px;">
              <div id="pcm-store-box-title" style="font-size:11.5px;font-weight:800;color:#475569;margin-bottom:8px;">🏪 店舗登録情報（自動登録）</div>
              <div style="display:grid;grid-template-columns:140px 1fr;gap:8px;margin-bottom:8px;">
                <div>
                  <label id="pcm-store-id-label" for="pcm-store-id" style="display:block;font-size:11.5px;font-weight:700;color:#64748b;margin-bottom:2px;">店舗ID</label>
                  <input id="pcm-store-id" class="form-input" readonly style="background:#eef2f6;color:#475569;font-family:monospace;font-size:12.5px;padding:7px 10px;">
                </div>
                <div>
                  <label id="pcm-store-name-label" for="pcm-store-name" style="display:block;font-size:11.5px;font-weight:700;color:#64748b;margin-bottom:2px;">店舗名</label>
                  <input id="pcm-store-name" class="form-input" required maxlength="200" readonly style="background:#eef2f6;color:#0f172a;font-weight:700;font-size:13px;padding:7px 10px;">
                </div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
                <div>
                  <label for="pcm-prefecture" style="display:block;font-size:11.5px;font-weight:700;color:#64748b;margin-bottom:2px;">都道府県</label>
                  <input id="pcm-prefecture" class="form-input" required maxlength="30" readonly style="background:#eef2f6;color:#0f172a;font-size:12.5px;padding:7px 10px;">
                </div>
                <div>
                  <label for="pcm-municipality" style="display:block;font-size:11.5px;font-weight:700;color:#64748b;margin-bottom:2px;">市町村</label>
                  <input id="pcm-municipality" class="form-input" required maxlength="60" readonly style="background:#eef2f6;color:#0f172a;font-size:12.5px;padding:7px 10px;">
                </div>
              </div>
              <div>
                <label id="pcm-store-addr-label" for="pcm-address" style="display:block;font-size:11.5px;font-weight:700;color:#64748b;margin-bottom:2px;">店舗住所</label>
                <input id="pcm-address" class="form-input" maxlength="300" readonly style="background:#eef2f6;color:#0f172a;font-size:12.5px;padding:7px 10px;">
              </div>
            </div>
            <div style="margin-bottom:12px;">
              <label id="pcm-product-label" for="pcm-product" style="display:block;font-size:13px;font-weight:700;margin-bottom:4px;">商品名（割引対象となる商品・メニュー名）</label>
              <input id="pcm-product" class="form-input" required maxlength="80" placeholder="例：ご宿泊料金 / ランチセット / カフェメニュー">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px;">
              <div>
                <label for="pcm-discount" style="display:block;font-size:13px;font-weight:700;margin-bottom:4px;">割引金額（円 / 1P=1円）</label>
                <input id="pcm-discount" class="form-input" type="number" min="1" max="100000" required placeholder="例：500">
              </div>
              <div>
                <label for="pcm-expires" style="display:block;font-size:13px;font-weight:700;margin-bottom:4px;">有効期限</label>
                <input id="pcm-expires" class="form-input" type="date" required>
              </div>
            </div>
            <button type="submit" id="pcm-submit-btn" class="btn btn-primary" style="width:100%;">💾 この割引クーポンを登録する</button>
            <p id="pcm-form-status" style="font-size:13px;font-weight:700;margin-top:10px;min-height:20px;"></p>
          </form>
        </div>

        <div class="card" id="pcm-list-card" style="max-width:760px;margin:0 auto;" hidden>
          <h3 id="pcm-coupon-list-title" style="margin:0 0 12px;font-size:16px;color:#0f172a;">📱 登録中の割引クーポン一覧（ご縁アプリ掲載中）</h3>
          <div id="pcm-coupon-list"></div>
        </div>
        </div>

        <!-- 🌐 アプリ＆公式HP 統合ページ情報管理（1回入力で両方へ同時反映＋右側プレビュー切替） -->
        <div id="pcm-panel-unified-page" hidden style="max-width:1280px;margin:0 auto;">
          <div style="display:grid;grid-template-columns:minmax(320px,490px) minmax(360px,1fr);gap:18px;align-items:start;">
            <div class="card" style="margin:0;">
              <div style="margin-bottom:8px;">
                <span style="display:inline-block;background:#dcfce7;color:#166534;font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;margin-bottom:6px;">
                  ⚡ 1回入力で「公式ホームページ」と「縁musubiアプリ」へ同時反映
                </span>
                <h2 style="margin:0;font-size:19px;color:#0f172a;">アプリ＆公式HP ページ情報管理</h2>
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:7px 10px;margin-bottom:12px;">
                <span style="font-size:11.5px;font-weight:800;color:#475569;">公開HP URL：</span>
                <input id="pcm-hp-url-display" readonly style="flex:1;min-width:180px;border:none;background:transparent;font-family:monospace;font-size:12px;color:#0f172a;outline:none;" onclick="this.select()">
                <button type="button" id="pcm-hp-url-copy" class="btn btn-secondary btn-sm" style="padding:3px 9px;font-size:11.5px;">📋 コピー</button>
              </div>

              <!-- ⚡ リアルタイム情報（今日のお知らせ） -->
              <div style="background:#f0fdf4;border:1.5px solid #86efac;border-radius:10px;padding:12px;margin-bottom:16px;">
                <div id="pcm-realtime-title" style="font-size:13px;font-weight:800;color:#166534;margin-bottom:4px;">⚡ 今日のお知らせ（10秒更新）</div>
                <p style="margin:0 0 8px;font-size:11.5px;color:#15803d;">ひとこと＋写真を入れて押すだけで、すぐ反映されます。（<strong>※写真は横長 16:9 の画像をご登録ください</strong>）</p>
                <textarea id="pcm-unified-post-text" class="form-input" rows="2" maxlength="400" placeholder="例：本日も完熟とちあいか＆焼き芋が入荷しました！"></textarea>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px;">
                  <input type="file" id="pcm-unified-post-photo" accept="image/jpeg,image/png,image/webp" style="font-size:12px;max-width:220px;">
                  <button type="button" id="pcm-unified-post-btn" class="btn btn-primary btn-sm" style="background:#15803d;border:none;">📢 両方へリアルタイム公開</button>
                  <span id="pcm-unified-post-status" style="font-size:12px;font-weight:700;color:#15803d;"></span>
                </div>
                <div id="pcm-unified-post-list" style="margin-top:8px;display:flex;flex-direction:column;gap:6px;"></div>
              </div>

              <!-- 🏪 店舗基本情報（1回保存で公式HP＆縁musubiアプリ両方へ同時反映） -->
              <form id="pcm-unified-page-form">
                <div id="pcm-basic-info-title" style="font-size:13.5px;font-weight:800;color:#0f172a;margin-bottom:8px;">🏪 店舗の基本情報（共通・1回保存で両方へ反映）</div>
                <div style="margin-bottom:10px;">
                  <label for="pcm-uni-kana" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">店舗名フリガナ</label>
                  <input id="pcm-uni-kana" class="form-input" maxlength="120" placeholder="例：ノンノンヤ">
                </div>
                <div style="margin-bottom:10px;">
                  <label for="pcm-uni-hero-title" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">トップ見出し・キャッチコピー（改行で2行に分かれます）</label>
                  <textarea id="pcm-uni-hero-title" class="form-input" rows="2" maxlength="140" placeholder="例：那須塩原の旬を、&#10;農家さんの笑顔そのままに。"></textarea>
                </div>
                <div style="margin-bottom:10px;">
                  <label id="pcm-uni-desc-label" for="pcm-uni-desc" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">店舗紹介文</label>
                  <textarea id="pcm-uni-desc" class="form-input" rows="4" maxlength="1000" placeholder="お店の特徴・こだわり・おすすめポイントを入力"></textarea>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
                  <div>
                    <label id="pcm-uni-hours-label" for="pcm-uni-hours" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">営業時間</label>
                    <input id="pcm-uni-hours" class="form-input" maxlength="200" placeholder="例：9時〜18時">
                  </div>
                  <div>
                    <label id="pcm-uni-closed-label" for="pcm-uni-closed" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">定休日</label>
                    <input id="pcm-uni-closed" class="form-input" maxlength="200" placeholder="例：毎週水曜日、第一木曜日">
                  </div>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
                  <div>
                    <label for="pcm-uni-phone" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">電話番号</label>
                    <input id="pcm-uni-phone" class="form-input" maxlength="60" placeholder="例：090-7068-0917">
                  </div>
                  <div>
                    <label for="pcm-uni-address" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">住所</label>
                    <input id="pcm-uni-address" class="form-input" maxlength="300" placeholder="例：栃木県那須塩原市島方534-3">
                  </div>
                </div>
                <div style="margin-bottom:10px;">
                  <label for="pcm-uni-access" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">アクセス</label>
                  <input id="pcm-uni-access" class="form-input" maxlength="300" placeholder="例：JR那須塩原駅から車で5分">
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
                  <div>
                    <label for="pcm-uni-parking" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">駐車場</label>
                    <input id="pcm-uni-parking" class="form-input" maxlength="160" placeholder="例：あり（無料10台）">
                  </div>
                  <div>
                    <label for="pcm-uni-smoking" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">禁煙・喫煙</label>
                    <input id="pcm-uni-smoking" class="form-input" maxlength="160" placeholder="例：全席禁煙">
                  </div>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
                  <div>
                    <label for="pcm-uni-credit" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">クレジットカード</label>
                    <input id="pcm-uni-credit" class="form-input" maxlength="160" placeholder="例：VISA / Master / JCB">
                  </div>
                  <div>
                    <label for="pcm-uni-emoney" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">電子マネー・その他</label>
                    <input id="pcm-uni-emoney" class="form-input" maxlength="160" placeholder="例：PayPay / 交通系IC">
                  </div>
                </div>
                <div style="margin-bottom:10px;">
                  <label for="pcm-uni-kodawari" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">こだわり</label>
                  <textarea id="pcm-uni-kodawari" class="form-input" rows="3" maxlength="300" placeholder="お店・施設のこだわりやサービス内容をご入力ください"></textarea>
                </div>
                <div style="margin-bottom:10px;">
                  <label for="pcm-uni-official-url" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">ホームページ URL</label>
                  <input id="pcm-uni-official-url" class="form-input" type="url" maxlength="600" placeholder="https://...">
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;">
                  <div>
                    <label for="pcm-uni-sns-url" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">Instagram / 公式SNS URL</label>
                    <input id="pcm-uni-sns-url" class="form-input" type="url" maxlength="600" placeholder="https://www.instagram.com/...">
                  </div>
                  <div>
                    <label for="pcm-uni-map-url" style="display:block;font-size:12.5px;font-weight:700;margin-bottom:3px;">Googleマップ URL</label>
                    <input id="pcm-uni-map-url" class="form-input" type="url" maxlength="600" placeholder="https://maps.app.goo.gl/...">
                  </div>
                </div>
                <button type="submit" id="pcm-unified-save-btn" class="btn btn-primary" style="width:100%;background:linear-gradient(135deg,#15803d,#16a34a);border:none;">💾 保存して公式HP＆縁musubiアプリの両方へ即反映</button>
                <p id="pcm-unified-status" style="font-size:13px;font-weight:700;margin-top:10px;min-height:20px;"></p>
              </form>

              <!-- 🧺 おすすめ商品（写真・説明の編集）※業種別に文言自動切替 -->
              <div style="margin-top:18px;padding-top:16px;border-top:2px dashed #cbd5e1;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
                  <div>
                    <div id="pcm-highlights-title" style="font-size:14px;font-weight:800;color:#0f172a;">🧺 おすすめ商品（写真・説明の編集）</div>
                    <div id="pcm-highlights-desc" style="font-size:11.5px;color:#64748b;">商品ごとに写真を入れて保存すると、公式HP・アプリの両方へ即反映されます。</div>
                  </div>
                  <button type="button" id="pcm-hp-prod-add-btn" class="btn btn-secondary btn-sm">➕ 商品を追加</button>
                </div>
                <div id="pcm-hp-products-editor" style="display:flex;flex-direction:column;gap:10px;margin-bottom:12px;"></div>
                <button type="button" id="pcm-hp-prod-save-btn" class="btn btn-primary" style="width:100%;background:linear-gradient(135deg,#ea580c,#f97316);border:none;">💾 おすすめ商品（写真含む）を保存して両方へ即反映</button>
                <p id="pcm-hp-prod-status" style="font-size:13px;font-weight:700;margin-top:8px;min-height:20px;"></p>
              </div>
            </div>

            <!-- 右側：ワンクリック切替ライブプレビュー（公式HP ⇄ 縁musubiアプリ） -->
            <div class="card" style="margin:0;padding:12px;position:sticky;top:16px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button type="button" id="pcm-preview-mode-hp" style="padding:6px 12px;border-radius:8px;border:1.5px solid #15803d;background:#15803d;color:#fff;font-size:12px;font-weight:800;cursor:pointer;">🌐 公式ホームページを見る</button>
                  <button type="button" id="pcm-preview-mode-app" style="padding:6px 12px;border-radius:8px;border:1.5px solid #cbd5e1;background:#fff;color:#334155;font-size:12px;font-weight:800;cursor:pointer;">📱 縁musubiアプリを見る</button>
                </div>
                <div style="display:flex;gap:6px;align-items:center;">
                  <a id="pcm-unified-open-link" href="#" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm" style="text-decoration:none;font-size:11.5px;">🔗 別タブで開く</a>
                  <button type="button" id="pcm-unified-preview-reload" class="btn btn-secondary btn-sm">🔄 更新</button>
                </div>
              </div>
              <iframe id="pcm-unified-preview-frame" title="実画面ライブプレビュー" style="width:100%;height:740px;border:2px solid #cbd5e1;border-radius:14px;background:#fff;"></iframe>
            </div>
          </div>
        </div>
      `;

      tab.querySelector("#pcm-reload-btn").onclick = () => loadPartnerCouponTab();
      tab.querySelector("#pcm-cancel-edit-btn").onclick = () => resetFormToNew(tab);
      tab.querySelectorAll(".pcm-subtab-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const mode = btn.getAttribute("data-subtab");
          switchSubMode(tab, mode);
          const ctx = getPartnerContext();
          if (mode === "page" && ctx.storeId) {
            const frame = tab.querySelector("#pcm-unified-preview-frame");
            if (frame && !frame.dataset.loaded) {
              const initTarget = (!isFreeReferralTokenActive(ctx) && hasOfficialHp(ctx.storeId)) ? "hp" : "app";
              loadUnifiedPreview(tab, ctx.storeId, initTarget);
            }
          }
        });
      });
      tab.querySelector("#pcm-preview-mode-hp").onclick = () => {
        const ctx = getPartnerContext();
        if (ctx.storeId) loadUnifiedPreview(tab, ctx.storeId, "hp");
      };
      tab.querySelector("#pcm-preview-mode-app").onclick = () => {
        const ctx = getPartnerContext();
        if (ctx.storeId) loadUnifiedPreview(tab, ctx.storeId, "app");
      };
      tab.querySelector("#pcm-unified-preview-reload").onclick = () => {
        const ctx = getPartnerContext();
        if (ctx.storeId) loadUnifiedPreview(tab, ctx.storeId, activePreviewTarget);
      };
    }
    return tab;
  }

  async function compressRealtimePhoto(file) {
    if (!file) return "";
    const bmp = await createImageBitmap(file);
    try {
      const maxEdge = 960;
      const sc = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(bmp.width * sc));
      c.height = Math.max(1, Math.round(bmp.height * sc));
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", 0.76);
    } finally {
      bmp.close();
    }
  }

  function refreshBothPreviews(tab, storeId) {
    const frame = tab.querySelector("#pcm-unified-preview-frame");
    if (frame && frame.dataset.loaded) {
      loadUnifiedPreview(tab, storeId, activePreviewTarget);
    }
  }

  function renderRealtimePosts(tab, ctx, posts) {
    const listEls = [tab.querySelector("#pcm-unified-post-list")].filter(Boolean);
    const items = Array.isArray(posts) ? posts.slice(0, 8) : [];
    const html = items.length
      ? items.map((p) => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:#fff;border:1px solid #dcfce7;border-radius:8px;padding:7px 9px;font-size:12px;">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              ${p.photoDataUrl ? `<img src="${escapeHtml(p.photoDataUrl)}" alt="" style="width:36px;height:36px;object-fit:cover;border-radius:5px;flex-shrink:0;">` : ""}
              <div style="min-width:0;">
                <div style="font-size:10.5px;color:#64748b;">${escapeHtml(p.date || "")}</div>
                <div style="color:#0f172a;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:240px;">${escapeHtml(p.text || "")}</div>
              </div>
            </div>
            <button type="button" data-del-post-id="${escapeHtml(p.id)}" class="btn btn-secondary btn-sm" style="background:#fee2e2;color:#b91c1c;border-color:#fecaca;padding:3px 8px;font-size:11px;flex-shrink:0;">🗑️ 削除</button>
          </div>
        `).join("")
      : '<div style="font-size:11.5px;color:#64748b;">まだリアルタイムお知らせの投稿はありません。</div>';

    listEls.forEach((el) => {
      el.innerHTML = html;
      el.querySelectorAll("[data-del-post-id]").forEach((btn) => {
        btn.onclick = async () => {
          const postId = btn.getAttribute("data-del-post-id");
          if (!postId || !confirm("このリアルタイムお知らせを削除しますか？")) return;
          btn.disabled = true;
          try {
            const res = await postStoreAppJson({ action: "delete_post", postId }, ctx);
            const out = await res.json().catch(() => ({}));
            if (!res.ok || !out.ok) throw new Error(out.error || "削除に失敗しました。");
            renderRealtimePosts(tab, ctx, out.posts || []);
            refreshBothPreviews(tab, ctx.storeId);
          } catch (err) {
            alert("⚠️ " + (err?.message || "削除に失敗しました。"));
          } finally {
            btn.disabled = false;
          }
        };
      });
    });
  }

  function resolveStoreAppToken(ctx) {
    const urlTok = new URLSearchParams(location.search).get("token") || "";
    const storeLocalTok = (typeof window !== "undefined" && window.partnerStore?.data?.[ctx?.storeId]?.info?.token) || "";
    const lsTok = localStorage.getItem("goen_partner_auth_token_v1") || "";
    return String(ctx?.token || urlTok || storeLocalTok || lsTok || "").trim();
  }

  async function postStoreAppJson(payload, ctx) {
    const headers = { "Content-Type": "application/json" };
    try {
      const authUser = window.GoenFirebase?.auth?.currentUser || window.firebase?.auth?.()?.currentUser;
      if (authUser && typeof authUser.getIdToken === "function") {
        const idToken = await authUser.getIdToken().catch(() => "");
        if (idToken) headers.Authorization = "Bearer " + idToken;
      }
    } catch (_) {}
    const partnerToken = resolveStoreAppToken(ctx);
    return fetch("/.netlify/functions/store-app", {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({ ...payload, storeId: ctx.storeId, partnerToken })
    });
  }

  function bindRealtimePostBox(tab, ctx, prefix) {
    const btn = tab.querySelector(`#pcm-${prefix}-post-btn`);
    const textEl = tab.querySelector(`#pcm-${prefix}-post-text`);
    const photoEl = tab.querySelector(`#pcm-${prefix}-post-photo`);
    const statusEl = tab.querySelector(`#pcm-${prefix}-post-status`);
    if (!btn || !textEl) return;
    btn.onclick = async () => {
      const text = textEl.value.trim();
      if (!text) {
        if (statusEl) { statusEl.style.color = "#b91c1c"; statusEl.textContent = "ひとことを入力してください。"; }
        return;
      }
      btn.disabled = true;
      if (statusEl) { statusEl.style.color = "#475569"; statusEl.textContent = "公開中…"; }
      try {
        const file = photoEl?.files?.[0] || null;
        const photoDataUrl = file ? await compressRealtimePhoto(file) : "";
        const res = await postStoreAppJson({ action: "create_post", text, photoDataUrl }, ctx);
        const out = await res.json().catch(() => ({}));
        if (!res.ok || !out.ok) throw new Error(out.error || "投稿に失敗しました。");
        textEl.value = "";
        if (photoEl) photoEl.value = "";
        if (statusEl) { statusEl.style.color = "#15803d"; statusEl.textContent = "✅ 公開しました！プレビューを更新中…"; }
        renderRealtimePosts(tab, ctx, out.posts || []);
        refreshBothPreviews(tab, ctx.storeId);
      } catch (err) {
        if (statusEl) { statusEl.style.color = "#b91c1c"; statusEl.textContent = "⚠️ " + (err?.message || "投稿に失敗しました。"); }
      } finally {
        btn.disabled = false;
      }
    };
  }

  let hpProductsDraft = [];

  function isFreeReferralTokenActive(ctx) {
    const t = String(ctx?.token || new URLSearchParams(location.search).get("token") || localStorage.getItem("goen_partner_auth_token_v1") || "").trim();
    return t.startsWith("tok_spot_");
  }

  function applyIndustryCopyToTab(tab, rawIndustry, storeName, ctx) {
    if (!tab) return;
    currentIndustryCopy = resolvePartnerIndustryCopy(rawIndustry, storeName);
    const cp = currentIndustryCopy;
    const isFreeRef = isFreeReferralTokenActive(ctx);
    const setText = (sel, txt) => { const el = tab.querySelector(sel); if (el) el.textContent = txt; };
    const setPh = (sel, txt) => { const el = tab.querySelector(sel); if (el) el.placeholder = txt; };

    setText("#pcm-industry-badge", `${cp.badgeIcon} 業種表示：${cp.key}`);
    setText("#pcm-subtab-coupon-btn", cp.couponTabLabel);
    setText("#pcm-coupon-badge", cp.couponBadge);
    setText("#pcm-coupon-title", cp.couponTitle);
    setText("#pcm-coupon-desc", cp.couponDesc);
    if (!editingCouponId) {
      setText("#pcm-form-mode", cp.couponFormModeNew);
      setText("#pcm-submit-btn", cp.couponSubmitLabel);
    }
    setText("#pcm-store-box-title", cp.storeBoxTitle);
    setText("#pcm-store-id-label", cp.storeIdLabel);
    setText("#pcm-store-name-label", cp.storeNameLabel);
    setText("#pcm-store-addr-label", cp.storeAddrLabel);
    setText("#pcm-product-label", cp.couponTargetLabel);
    setPh("#pcm-product", cp.couponTargetPlaceholder);
    setText("#pcm-coupon-list-title", cp.couponListTitle);

    setText("#pcm-realtime-title", cp.realtimeTitle);
    setPh("#pcm-unified-post-text", cp.realtimePlaceholder);
    setText("#pcm-basic-info-title", cp.basicInfoTitle);
    setPh("#pcm-uni-hero-title", cp.heroPlaceholder);
    setText("#pcm-uni-desc-label", cp.descLabel);
    setPh("#pcm-uni-desc", cp.descPlaceholder);
    setText("#pcm-uni-hours-label", cp.hoursLabel);
    setPh("#pcm-uni-hours", cp.hoursPlaceholder);
    setText("#pcm-uni-closed-label", cp.closedLabel);
    setPh("#pcm-uni-closed", cp.closedPlaceholder);

    setText("#pcm-highlights-title", cp.highlightsTitle);
    setText("#pcm-highlights-desc", cp.highlightsDesc);
    setText("#pcm-hp-prod-add-btn", cp.highlightsAddBtn);
    const hasHp = !isFreeRef && hasOfficialHp(ctx?.storeId);
    setText("#pcm-hp-prod-save-btn", hasHp ? cp.highlightsSaveBtnBoth : cp.highlightsSaveBtnApp);

    renderHpProductsEditor(tab);
  }

  function renderHpProductsEditor(tab) {
    const root = tab.querySelector("#pcm-hp-products-editor");
    if (!root) return;
    const cp = currentIndustryCopy || INDUSTRY_COPY_MAP["その他"];
    if (!Array.isArray(hpProductsDraft) || hpProductsDraft.length === 0) {
      root.innerHTML = `<div style="font-size:12px;color:#64748b;padding:8px;">${escapeHtml(cp.highlightsEmpty)}</div>`;
      return;
    }
    root.innerHTML = hpProductsDraft.map((item, idx) => `
      <div data-prod-idx="${idx}" style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong style="font-size:12.5px;color:#0f172a;">${escapeHtml(cp.highlightsCardPrefix)} #${idx + 1}</strong>
          <button type="button" data-prod-remove="${idx}" class="btn btn-secondary btn-sm" style="background:#fee2e2;color:#b91c1c;border-color:#fecaca;padding:2px 8px;font-size:11px;">🗑️ 削除</button>
        </div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:8px;">
          <div style="width:112px;height:63px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;overflow:hidden;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
            ${item.photoDataUrl ? `<img src="${escapeHtml(item.photoDataUrl)}" alt="" style="width:100%;height:100%;object-fit:cover;">` : '<span style="font-size:10.5px;color:#94a3b8;">16:9 写真なし</span>'}
          </div>
          <div style="display:flex;flex-direction:column;gap:4px;">
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <label class="btn btn-secondary btn-sm" style="cursor:pointer;margin:0;">
                📷 写真を選ぶ（横長 16:9）
                <input type="file" accept="image/jpeg,image/png,image/webp" data-prod-photo="${idx}" style="display:none;">
              </label>
              ${item.photoDataUrl ? `<button type="button" data-prod-photo-clear="${idx}" class="btn btn-secondary btn-sm" style="background:#fff5f5;color:#dc2626;border-color:#fca5a5;">写真削除</button>` : ""}
            </div>
            <span style="font-size:11px;color:#475569;font-weight:700;">※ 横長（16:9）の画像をご登録ください</span>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 120px;gap:6px;margin-bottom:6px;">
          <input class="form-input" data-prod-field="title" data-idx="${idx}" value="${escapeHtml(item.title || "")}" placeholder="${escapeHtml(cp.highlightsTitlePlaceholder)}" maxlength="100" style="padding:6px 8px;font-size:12.5px;">
          <input class="form-input" data-prod-field="badge" data-idx="${idx}" value="${escapeHtml(item.badge || "")}" placeholder="${escapeHtml(cp.highlightsBadgePlaceholder)}" maxlength="40" style="padding:6px 8px;font-size:12px;">
        </div>
        <textarea class="form-input" data-prod-field="summary" data-idx="${idx}" rows="2" placeholder="${escapeHtml(cp.highlightsSummaryPlaceholder)}" maxlength="400" style="padding:6px 8px;font-size:12px;margin-bottom:6px;">${escapeHtml(item.summary || "")}</textarea>
        <input class="form-input" data-prod-field="producer" data-idx="${idx}" value="${escapeHtml(item.producer || "")}" placeholder="${escapeHtml(cp.highlightsSubPlaceholder)}" maxlength="80" style="padding:6px 8px;font-size:12px;">
      </div>
    `).join("");

    root.querySelectorAll("[data-prod-field]").forEach((el) => {
      el.oninput = () => {
        const i = Number(el.getAttribute("data-idx"));
        const field = el.getAttribute("data-prod-field");
        if (hpProductsDraft[i]) hpProductsDraft[i][field] = el.value;
      };
    });
    root.querySelectorAll("[data-prod-photo]").forEach((inp) => {
      inp.onchange = async () => {
        const i = Number(inp.getAttribute("data-prod-photo"));
        const file = inp.files?.[0];
        if (!file || !hpProductsDraft[i]) return;
        try {
          hpProductsDraft[i].photoDataUrl = await compressRealtimePhoto(file);
          renderHpProductsEditor(tab);
        } catch (_) {}
      };
    });
    root.querySelectorAll("[data-prod-photo-clear]").forEach((btn) => {
      btn.onclick = () => {
        const i = Number(btn.getAttribute("data-prod-photo-clear"));
        if (hpProductsDraft[i]) {
          hpProductsDraft[i].photoDataUrl = "";
          renderHpProductsEditor(tab);
        }
      };
    });
    root.querySelectorAll("[data-prod-remove]").forEach((btn) => {
      btn.onclick = () => {
        const i = Number(btn.getAttribute("data-prod-remove"));
        hpProductsDraft.splice(i, 1);
        renderHpProductsEditor(tab);
      };
    });
  }

  function bindHpProductsActions(tab, ctx) {
    const addBtn = tab.querySelector("#pcm-hp-prod-add-btn");
    const saveBtn = tab.querySelector("#pcm-hp-prod-save-btn");
    const statusEl = tab.querySelector("#pcm-hp-prod-status");
    if (addBtn) {
      addBtn.onclick = () => {
        if (hpProductsDraft.length >= 8) {
          alert(`${(currentIndustryCopy || INDUSTRY_COPY_MAP["その他"]).highlightsCardPrefix}は最大8件まで登録できます。`);
          return;
        }
        hpProductsDraft.push({ id: "hp_prod_" + Date.now(), title: "", badge: "", summary: "", producer: "", photoDataUrl: "" });
        renderHpProductsEditor(tab);
      };
    }
    if (saveBtn) {
      saveBtn.onclick = async () => {
        saveBtn.disabled = true;
        if (statusEl) { statusEl.style.color = "#475569"; statusEl.textContent = "保存中…"; }
        try {
          const res = await postStoreAppJson({
            action: "save_page_settings",
            section: "hp_products",
            products: hpProductsDraft
          }, ctx);
          const out = await res.json().catch(() => ({}));
          if (!res.ok || !out.ok) throw new Error(out.error || "保存に失敗しました。");
          if (statusEl) { statusEl.style.color = "#15803d"; statusEl.textContent = (currentIndustryCopy || INDUSTRY_COPY_MAP["その他"]).highlightsSavedMsg; }
          refreshBothPreviews(tab, ctx.storeId);
        } catch (err) {
          if (statusEl) { statusEl.style.color = "#b91c1c"; statusEl.textContent = "⚠️ " + (err?.message || "保存に失敗しました。"); }
        } finally {
          saveBtn.disabled = false;
        }
      };
    }
  }

  async function loadPageManagers(tab, ctx) {
    if (!tab || !ctx?.storeId) return;
    activePageCtx = ctx;
    const isFreeRef = isFreeReferralTokenActive(ctx);
    const hasHp = !isFreeRef && hasOfficialHp(ctx.storeId);
    const hpUrl = getHpPageUrl(ctx.storeId);
    const openLinkInit = tab.querySelector("#pcm-unified-open-link");
    if (openLinkInit) {
      openLinkInit.href = hasHp ? hpUrl : getAppPageUrl(ctx.storeId);
      openLinkInit.textContent = hasHp ? "🔗 公式HPを別タブで開く" : "🔗 アプリ画面を別タブで開く";
    }
    const hpUrlDisplay = tab.querySelector("#pcm-hp-url-display");
    const hpUrlCopy = tab.querySelector("#pcm-hp-url-copy");
    if (hasHp) {
      if (hpUrlDisplay) hpUrlDisplay.value = location.origin + hpUrl;
      if (hpUrlCopy && hpUrlDisplay) {
        hpUrlCopy.onclick = () => {
          navigator.clipboard?.writeText(hpUrlDisplay.value).then(() => {
            hpUrlCopy.textContent = "✅ コピー済み";
            setTimeout(() => { hpUrlCopy.textContent = "📋 コピー"; }, 1800);
          }).catch(() => {});
        };
      }
    }

    const uniStatus = tab.querySelector("#pcm-unified-status");

    try {
      const res = await fetch(`/.netlify/functions/store-app?store=${encodeURIComponent(ctx.storeId)}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      const st = data?.store || {};
      const info = st.storeInfo || {};
      const links = st.links || {};
      const hp = st.hpPage || {};
      const hb = st.hpBuilder && typeof st.hpBuilder === "object" ? st.hpBuilder : {};
      hpBuilderState = {
        enabled: hb.enabled !== false,
        templateId: ["standard", "modern", "visual"].includes(hb.templateId) ? hb.templateId : "standard",
        industry: hb.industry || ctx.industry || st.category || "",
        heroCatch: hb.heroCatch || hp.heroTitle || st.tagline || "",
        heroSub: hb.heroSub || hp.heroLead || st.description || "",
        heroPhotoDataUrl: hb.heroPhotoDataUrl || "",
        freeSectionTitle: hb.freeSectionTitle || "",
        freeSectionBody: hb.freeSectionBody || "",
        customVideos: Array.isArray(hb.customVideos) ? hb.customVideos.map((v) => ({ title: v.title || "", url: v.url || "" })) : [],
        customDomain: hb.customDomain || "",
        ga4MeasurementId: hb.ga4MeasurementId || ""
      };
      renderHpBuilderPanel(tab, ctx.storeId);

      // store-app API から返されたカテゴリも含めて業種表現を最新化
      applyIndustryCopyToTab(tab, ctx.industry || st.category || "", ctx.storeName || st.name || "", ctx);

      const setVal = (sel, v) => { const el = tab.querySelector(sel); if (el) el.value = String(v || ""); };
      setVal("#pcm-uni-kana", hp.kana || info.kana || "");
      setVal("#pcm-uni-hero-title", hp.heroTitle || st.tagline || (ctx.storeId.toUpperCase() === "C007" ? "那須塩原の旬を、\n農家さんの笑顔そのままに。" : ""));
      setVal("#pcm-uni-desc", hp.heroLead || st.description || "");
      setVal("#pcm-uni-hours", hp.hours || info.hours || "");
      setVal("#pcm-uni-closed", hp.closedDays || info.closedDays || "");
      setVal("#pcm-uni-phone", hp.phone || info.phone || "");
      setVal("#pcm-uni-address", hp.address || info.address || ctx.address || "");
      setVal("#pcm-uni-access", hp.access || info.access || (ctx.storeId.toUpperCase() === "C007" ? "JR那須塩原駅から車で5分" : ""));
      setVal("#pcm-uni-parking", hp.parking || info.parking || (ctx.storeId.toUpperCase() === "C007" ? "あり" : ""));
      setVal("#pcm-uni-smoking", hp.smoking || info.smoking || "");
      setVal("#pcm-uni-credit", hp.creditCards || info.creditCards || "");
      setVal("#pcm-uni-emoney", hp.eMoney || info.eMoney || "");
      setVal("#pcm-uni-kodawari", hp.kodawari || info.kodawari || "");
      setVal("#pcm-uni-official-url", hp.officialUrl || links.officialUrl || "");
      setVal("#pcm-uni-sns-url", hp.snsUrl || links.snsUrl || "");
      setVal("#pcm-uni-map-url", hp.googleMapUrl || links.googleMapUrl || info.mapUrl || "");
      renderRealtimePosts(tab, ctx, st.posts || []);
      const loadedHighlights = Array.isArray(st.highlights) ? st.highlights : [];
      hpProductsDraft = loadedHighlights.map((h, i) => ({
        id: h.id || `hp_prod_${i + 1}`,
        title: h.title || "",
        badge: h.badge || "",
        summary: h.summary || "",
        producer: h.producer || "",
        photoDataUrl: h.photoDataUrl || h.imageUrl || ""
      }));
      renderHpProductsEditor(tab);
    } catch (_) {
      renderRealtimePosts(tab, ctx, []);
      hpProductsDraft = [];
      renderHpProductsEditor(tab);
    }
    bindRealtimePostBox(tab, ctx, "unified");
    bindHpProductsActions(tab, ctx);

    const uniForm = tab.querySelector("#pcm-unified-page-form");
    if (uniForm) {
      const draftKey = `goen_pcm_page_draft_${ctx.storeId}`;
      const fieldIds = [
        ["kana", "#pcm-uni-kana"],
        ["heroTitle", "#pcm-uni-hero-title"],
        ["description", "#pcm-uni-desc"],
        ["hours", "#pcm-uni-hours"],
        ["closedDays", "#pcm-uni-closed"],
        ["phone", "#pcm-uni-phone"],
        ["address", "#pcm-uni-address"],
        ["access", "#pcm-uni-access"],
        ["parking", "#pcm-uni-parking"],
        ["smoking", "#pcm-uni-smoking"],
        ["creditCards", "#pcm-uni-credit"],
        ["eMoney", "#pcm-uni-emoney"],
        ["kodawari", "#pcm-uni-kodawari"],
        ["officialUrl", "#pcm-uni-official-url"],
        ["snsUrl", "#pcm-uni-sns-url"],
        ["googleMapUrl", "#pcm-uni-map-url"]
      ];
      const collectFormData = () => {
        const obj = {};
        for (const [k, sel] of fieldIds) {
          obj[k] = tab.querySelector(sel)?.value || "";
        }
        return obj;
      };
      // 未保存の下書きがあれば復元
      try {
        const rawDraft = localStorage.getItem(draftKey);
        if (rawDraft) {
          const d = JSON.parse(rawDraft);
          if (d && typeof d === "object") {
            for (const [k, sel] of fieldIds) {
              if (typeof d[k] === "string" && d[k].trim()) {
                const el = tab.querySelector(sel);
                if (el) el.value = d[k];
              }
            }
          }
        }
      } catch (_) {}
      uniForm.addEventListener("input", () => {
        try { localStorage.setItem(draftKey, JSON.stringify(collectFormData())); } catch (_) {}
      });

      uniForm.onsubmit = async (e) => {
        e.preventDefault();
        if (uniStatus) { uniStatus.style.color = "#475569"; uniStatus.textContent = "保存中…"; }
        try {
          const saveRes = await postStoreAppJson({
            action: "save_page_settings",
            section: "unified",
            data: collectFormData()
          }, ctx);
          const out = await saveRes.json().catch(() => ({}));
          if (!saveRes.ok || !out.ok) throw new Error(out.error || "保存に失敗しました。");
          try { localStorage.removeItem(draftKey); } catch (_) {}
          if (uniStatus) { uniStatus.style.color = "#15803d"; uniStatus.textContent = "✅ 保存しました！公式HP＆縁musubiアプリの両方へ即反映しています。"; }
          loadUnifiedPreview(tab, ctx.storeId, activePreviewTarget);
        } catch (err) {
          if (uniStatus) { uniStatus.style.color = "#b91c1c"; uniStatus.textContent = "⚠️ " + (err?.message || "保存に失敗しました。"); }
        }
      };
    }
  }

  function resetFormToNew(tab) {
    editingCouponId = "";
    const cp = currentIndustryCopy || INDUSTRY_COPY_MAP["その他"];
    tab.querySelector("#pcm-form-mode").textContent = cp.couponFormModeNew;
    tab.querySelector("#pcm-cancel-edit-btn").hidden = true;
    tab.querySelector("#pcm-submit-btn").textContent = cp.couponSubmitLabel;
    tab.querySelector("#pcm-store-id").value = defaultArea.storeId;
    tab.querySelector("#pcm-store-name").value = defaultArea.storeName;
    tab.querySelector("#pcm-prefecture").value = defaultArea.prefecture;
    tab.querySelector("#pcm-municipality").value = defaultArea.municipality;
    tab.querySelector("#pcm-address").value = defaultArea.address;
    tab.querySelector("#pcm-product").value = "";
    tab.querySelector("#pcm-discount").value = "";
    tab.querySelector("#pcm-expires").value = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
  }

  function renderCouponList(tab, coupons, ctx) {
    const listCard = tab.querySelector("#pcm-list-card");
    const listEl = tab.querySelector("#pcm-coupon-list");
    const formStatus = tab.querySelector("#pcm-form-status");
    listCard.hidden = false;

    if (!Array.isArray(coupons) || !coupons.length) {
      const cp = currentIndustryCopy || INDUSTRY_COPY_MAP["その他"];
      listEl.innerHTML = `<p style="margin:0;font-size:13px;color:#64748b;">${escapeHtml(cp.couponEmpty)}</p>`;
      return;
    }

    listEl.innerHTML = "";
    coupons.forEach((c) => {
      const box = document.createElement("div");
      box.style.cssText = "background:linear-gradient(135deg,#fff7ed,#ffedd5);border:2px dashed #f97316;border-radius:12px;padding:14px 16px;margin-bottom:12px;";
      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
          <div>
            <div style="font-size:16px;font-weight:800;color:#0f172a;">${escapeHtml(c.storeName)}</div>
            <div style="font-size:12px;color:#9a3412;margin:2px 0 6px;">📍 ${escapeHtml(c.address || `${c.prefecture} ${c.municipality}`)}</div>
            <div style="font-size:14.5px;font-weight:700;color:#c2410c;">対象：${escapeHtml(c.productName)}</div>
            <div style="font-size:19px;font-weight:900;color:#ea580c;margin:3px 0;">${Number(c.discountYen || 0).toLocaleString()}円引き（${Number(c.discountYen || 0).toLocaleString()}P使用）</div>
            <div style="font-size:12px;color:#7c2d12;">有効期限：${escapeHtml(c.expiresAt)} まで ／ 来店回数制限なし</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" data-act="edit" class="btn btn-secondary btn-sm">✏️ 編集</button>
            <button type="button" data-act="delete" class="btn btn-secondary btn-sm" style="background:#fee2e2;color:#b91c1c;border-color:#fecaca;">🗑️ 削除</button>
          </div>
        </div>
      `;

      box.querySelector("[data-act='edit']").onclick = () => {
        editingCouponId = c.couponId || "";
        tab.querySelector("#pcm-form-mode").textContent = `✏️ 「${c.productName}」を編集中`;
        tab.querySelector("#pcm-cancel-edit-btn").hidden = false;
        tab.querySelector("#pcm-submit-btn").textContent = "💾 この変更を保存する";
        tab.querySelector("#pcm-store-name").value = c.storeName || defaultArea.storeName;
        tab.querySelector("#pcm-prefecture").value = c.prefecture || defaultArea.prefecture;
        tab.querySelector("#pcm-municipality").value = c.municipality || defaultArea.municipality;
        tab.querySelector("#pcm-address").value = c.address || defaultArea.address;
        tab.querySelector("#pcm-product").value = c.productName || "";
        tab.querySelector("#pcm-discount").value = c.discountYen || "";
        tab.querySelector("#pcm-expires").value = c.expiresAt || "";
        tab.querySelector("#pcm-form").scrollIntoView({ behavior: "smooth", block: "start" });
      };

      box.querySelector("[data-act='delete']").onclick = async () => {
        if (!window.confirm(`「${c.productName}（${Number(c.discountYen).toLocaleString()}円引き）」を削除しますか？`)) return;
        formStatus.style.color = "#475569";
        formStatus.textContent = "削除中…";
        try {
          const delRes = await fetch("/api/coupons", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "delete_coupon",
              storeId: ctx.storeId,
              token: ctx.token,
              couponId: c.couponId || "",
            }),
          });
          const delData = await delRes.json().catch(() => ({}));
          if (!delRes.ok || !delData.ok) throw new Error(delData.error || "削除に失敗しました。");
          formStatus.style.color = "#15803d";
          formStatus.textContent = "割引クーポンを削除しました。";
          if (editingCouponId && editingCouponId === c.couponId) resetFormToNew(tab);
          loadPartnerCouponTab();
        } catch (err) {
          formStatus.style.color = "#b91c1c";
          formStatus.textContent = "⚠️ " + (err?.message || "削除に失敗しました。");
        }
      };

      listEl.appendChild(box);
    });
  }

  async function loadPartnerCouponTab() {
    const tab = ensureShell();
    if (!tab) return;
    const ctx = getPartnerContext();
    const metaEl = tab.querySelector("#pcm-store-meta");
    const authStatus = tab.querySelector("#pcm-auth-status");
    const form = tab.querySelector("#pcm-form");
    const formStatus = tab.querySelector("#pcm-form-status");

    if (!ctx.storeId) {
      metaEl.textContent = "店舗情報が読み込まれていません。";
      authStatus.style.color = "#b91c1c";
      authStatus.textContent = "⚠️ 提携店舗としてログイン後にご利用ください。";
      form.hidden = true;
      return;
    }

    applyIndustryCopyToTab(tab, ctx.industry, ctx.storeName, ctx);
    metaEl.textContent = `${currentIndustryCopy.storeIdLabel}：${ctx.storeId}${ctx.storeName ? " ／ " + ctx.storeName : ""}`;
    authStatus.style.color = "#475569";
    authStatus.textContent = "クーポン情報を読み込み中…";
    loadPageManagers(tab, ctx);

    try {
      let url = `/api/coupons?action=manage-info&storeId=${encodeURIComponent(ctx.storeId)}${ctx.token ? "&token=" + encodeURIComponent(ctx.token) : ""}`;
      let res = await fetch(url, { cache: "no-store" });
      let data = await res.json().catch(() => ({}));
      if (res.status === 401 || !data.ok) {
        const tokRes = await fetch("/api/coupons", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "issue_manage_token",
            storeId: ctx.storeId,
            storeName: ctx.storeName || ctx.storeId,
            address: ctx.address || "",
            storeType: "panel",
          }),
        });
        const tokData = await tokRes.json().catch(() => ({}));
        if (tokRes.ok && tokData.ok && tokData.token) {
          ctx.token = tokData.token;
          url = `/api/coupons?action=manage-info&storeId=${encodeURIComponent(ctx.storeId)}&token=${encodeURIComponent(ctx.token)}`;
          res = await fetch(url, { cache: "no-store" });
          data = await res.json().catch(() => ({}));
        }
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "店舗認証が確認できませんでした。再ログインしてください。");
      }

      const st = data.store || {};
      let mapStore = null;
      if (!ctx.address || !ctx.storeName || ctx.storeName === ctx.storeId) {
        mapStore = await fetch(`/api/goen-map/stores/${encodeURIComponent(ctx.storeId)}`, { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
      }
      const cleanName = (val) => {
        const v = String(val || "").trim();
        return v && v !== ctx.storeId ? v : "";
      };
      const resolvedName = cleanName(mapStore?.name) || cleanName(ctx.storeName) || cleanName(st.storeName) || ctx.storeId;
      const resolvedAddr = String(mapStore?.address || ctx.address || st.address || "").trim();
      const area = parseAddressArea(resolvedAddr);
      defaultArea = {
        storeId: ctx.storeId,
        storeName: resolvedName,
        prefecture: st.prefecture || area.prefecture || "",
        municipality: st.municipality || area.municipality || "",
        address: resolvedAddr,
      };
      const applyFieldLock = (el, val) => {
        el.value = val;
        if (val) {
          el.readOnly = true;
          el.style.background = "#eef2f6";
        } else {
          el.readOnly = false;
          el.style.background = "#fff";
        }
      };
      applyFieldLock(tab.querySelector("#pcm-store-name"), defaultArea.storeName);
      applyFieldLock(tab.querySelector("#pcm-prefecture"), defaultArea.prefecture);
      applyFieldLock(tab.querySelector("#pcm-municipality"), defaultArea.municipality);
      applyFieldLock(tab.querySelector("#pcm-address"), defaultArea.address);

      const coupons = Array.isArray(data.coupons) ? data.coupons : (data.coupon ? [data.coupon] : []);
      authStatus.style.color = "#15803d";
      authStatus.textContent = `✅ 接続完了（現在 ${coupons.length} 件の割引クーポンが登録されています）`;
      form.hidden = false;
      if (!editingCouponId) {
        resetFormToNew(tab);
      }
      renderCouponList(tab, coupons, ctx);

      form.onsubmit = async (e) => {
        e.preventDefault();
        formStatus.style.color = "#475569";
        formStatus.textContent = "保存中…";
        try {
          const saveRes = await fetch("/api/coupons", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "save_coupon",
              storeId: ctx.storeId,
              token: ctx.token,
              couponId: editingCouponId || undefined,
              storeType: "panel",
              storeName: tab.querySelector("#pcm-store-name").value.trim(),
              prefecture: tab.querySelector("#pcm-prefecture").value.trim(),
              municipality: tab.querySelector("#pcm-municipality").value.trim(),
              address: tab.querySelector("#pcm-address").value.trim(),
              productName: tab.querySelector("#pcm-product").value.trim(),
              discountYen: Number(tab.querySelector("#pcm-discount").value),
              expiresAt: tab.querySelector("#pcm-expires").value,
            }),
          });
          const saveData = await saveRes.json().catch(() => ({}));
          if (!saveRes.ok || !saveData.ok) throw new Error(saveData.error || "保存に失敗しました。");
          formStatus.style.color = "#15803d";
          formStatus.textContent = editingCouponId ? "✅ 割引クーポンを更新しました！" : "✅ 新しい割引クーポンを追加登録しました！";
          resetFormToNew(tab);
          loadPartnerCouponTab();
        } catch (err) {
          formStatus.style.color = "#b91c1c";
          formStatus.textContent = "⚠️ " + (err?.message || "保存に失敗しました。");
        }
      };
    } catch (err) {
      authStatus.style.color = "#b91c1c";
      authStatus.textContent = "⚠️ " + (err?.message || "読み込みに失敗しました。");
      form.hidden = true;
    }
  }

  window.loadPartnerCouponTab = loadPartnerCouponTab;

  function activateCouponTabView() {
    const targetPane = document.getElementById("tab-partner-coupon-manage");
    if (targetPane && !targetPane.classList.contains("active")) {
      document.querySelectorAll(".nav-btn[data-tab]").forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-tab") === "partner-coupon-manage");
      });
      document.querySelectorAll(".tab-pane").forEach((pane) => {
        pane.classList.remove("active");
      });
      targetPane.classList.add("active");
    }
    const titleEl = document.getElementById("current-page-title");
    if (titleEl) {
      titleEl.innerHTML = "<span>④ 割引クーポン・アプリ＆公式HP管理</span>";
    }
    const backButton = document.getElementById("back-to-dashboard");
    if (backButton) backButton.hidden = false;
  }

  function init() {
    // switchTab 経由で開かれた場合も確実に描画＆タイトル更新
    if (typeof window.switchTab === "function" && !window.switchTab.__couponWrapped) {
      const origSwitchTab = window.switchTab;
      const wrappedSwitchTab = function (tabId) {
        const res = origSwitchTab.apply(this, arguments);
        if (tabId === "partner-coupon-manage") {
          activateCouponTabView();
          loadPartnerCouponTab();
        }
        return res;
      };
      wrappedSwitchTab.__couponWrapped = true;
      window.switchTab = wrappedSwitchTab;
    }

    // 運営者プレビューで店舗を切り替えた際、クーポン画面表示中なら再読込
    if (typeof window.handlePartnerShopSwitch === "function" && !window.handlePartnerShopSwitch.__couponWrapped) {
      const origShopSwitch = window.handlePartnerShopSwitch;
      const wrappedShopSwitch = function () {
        const res = origShopSwitch.apply(this, arguments);
        const tab = document.getElementById("tab-partner-coupon-manage");
        if (tab && tab.classList.contains("active")) {
          editingCouponId = "";
          loadPartnerCouponTab();
        }
        return res;
      };
      wrappedShopSwitch.__couponWrapped = true;
      window.handlePartnerShopSwitch = wrappedShopSwitch;
    }

    const navBtn = document.getElementById("nav-btn-partner-coupon-manage");
    if (navBtn) {
      navBtn.addEventListener("click", () => {
        activateCouponTabView();
        loadPartnerCouponTab();
      });
    }

    // 初期表示時（?tab=partner-coupon-manage 等）に既にアクティブなら即読み込み
    const tab = document.getElementById("tab-partner-coupon-manage");
    if (tab && tab.classList.contains("active")) {
      activateCouponTabView();
      loadPartnerCouponTab();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
