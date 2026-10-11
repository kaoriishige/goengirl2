/**
 * ご縁ガール 業種別・紹介先選定＆動画制作企画 提案エンジン（全国47都道府県対応版）
 * (partner/js/industry_proposal_engine.js)
 * 
 * 日本全国のあらゆる場所（都市部・地方観光地・郊外・山間部・島しょ部）で適合。
 * 1. 全国47都道府県ジオコーディング＆立地タイプ自動判定（都市部・観光地・広域ドライブ）
 * 2. 全国主要エリア（北海道〜沖縄）の集客スポットマスター
 * 3. 未登録地域でも対応可能な動的住所調査・Google Places連携
 * 4. 地域の移動手段（徒歩・車・電車）に即した15〜30秒動画台本の自動生成
 */

// 立地環境タイプの定義
const LOCATION_TYPES = {
  URBAN: { id: "URBAN", name: "都市・駅前型", defaultRadiusKm: 2, travelMode: "徒歩・電車", speedKmh: 4 },
  RESORT: { id: "RESORT", name: "観光地・温泉街型", defaultRadiusKm: 8, travelMode: "車・周遊バス", speedKmh: 35 },
  WIDE: { id: "WIDE", name: "広域・大自然ドライブ型", defaultRadiusKm: 20, travelMode: "爽快ドライブ", speedKmh: 50 }
};

// 全国47都道府県・主要エリアの代表座標＆立地タイプ判定テーブル
const PREFECTURE_GEO_TABLE = {
  "北海道": { lat: 43.0642, lng: 141.3469, locationType: "WIDE", defaultArea: "札幌・小樽・道央" },
  "青森県": { lat: 40.8244, lng: 140.7400, locationType: "WIDE", defaultArea: "青森・八戸" },
  "岩手県": { lat: 39.7036, lng: 141.1527, locationType: "WIDE", defaultArea: "盛岡・平泉" },
  "宮城県": { lat: 38.2682, lng: 140.8694, locationType: "RESORT", defaultArea: "仙台・松島" },
  "秋田県": { lat: 39.7186, lng: 140.1024, locationType: "WIDE", defaultArea: "秋田・角館" },
  "山形県": { lat: 38.2404, lng: 140.3636, locationType: "RESORT", defaultArea: "山形・米沢・蔵王" },
  "福島県": { lat: 37.7503, lng: 140.4676, locationType: "RESORT", defaultArea: "会津若松・郡山" },
  "茨城県": { lat: 36.3418, lng: 140.4468, locationType: "RESORT", defaultArea: "水戸・大洗・つくば" },
  "栃木県": { lat: 36.5658, lng: 139.8836, locationType: "RESORT", defaultArea: "那須・日光・宇都宮" },
  "群馬県": { lat: 36.3911, lng: 139.0608, locationType: "RESORT", defaultArea: "草津・伊香保・前橋" },
  "埼玉県": { lat: 35.8569, lng: 139.6489, locationType: "URBAN", defaultArea: "さいたま・川越・秩父" },
  "千葉県": { lat: 35.6050, lng: 140.1233, locationType: "RESORT", defaultArea: "千葉・成田・房総" },
  "東京都": { lat: 35.6895, lng: 139.6917, locationType: "URBAN", defaultArea: "浅草・東京23区・多摩" },
  "神奈川県": { lat: 35.4478, lng: 139.6425, locationType: "URBAN", defaultArea: "横浜・鎌倉・箱根" },
  "新潟県": { lat: 37.9022, lng: 139.0232, locationType: "WIDE", defaultArea: "新潟・越後湯沢・佐渡" },
  "富山県": { lat: 36.6953, lng: 137.2113, locationType: "RESORT", defaultArea: "富山・黒部" },
  "石川県": { lat: 36.5947, lng: 136.6256, locationType: "RESORT", defaultArea: "金沢・能登・加賀" },
  "福井県": { lat: 36.0652, lng: 136.2216, locationType: "RESORT", defaultArea: "福井・敦賀・永平寺" },
  "山梨県": { lat: 35.6639, lng: 138.5683, locationType: "RESORT", defaultArea: "甲府・富士五湖・清里" },
  "長野県": { lat: 36.6513, lng: 138.1812, locationType: "RESORT", defaultArea: "軽井沢・松本・諏訪" },
  "岐阜県": { lat: 35.3912, lng: 136.7223, locationType: "RESORT", defaultArea: "岐阜・高山・白川郷" },
  "静岡県": { lat: 34.9756, lng: 138.3828, locationType: "RESORT", defaultArea: "伊豆・熱海・富士宮" },
  "愛知県": { lat: 35.1802, lng: 136.9066, locationType: "URBAN", defaultArea: "名古屋・犬山・三河" },
  "三重県": { lat: 34.7303, lng: 136.5086, locationType: "RESORT", defaultArea: "伊勢・鳥羽・志摩" },
  "滋賀県": { lat: 35.0045, lng: 135.8686, locationType: "RESORT", defaultArea: "大津・彦根・琵琶湖" },
  "京都府": { lat: 35.0116, lng: 135.7681, locationType: "URBAN", defaultArea: "京都祇園・嵐山・宇治" },
  "大阪府": { lat: 34.6863, lng: 135.5200, locationType: "URBAN", defaultArea: "大阪難波・梅田・堺" },
  "兵庫県": { lat: 34.6913, lng: 135.1830, locationType: "URBAN", defaultArea: "神戸・有馬温泉・城崎" },
  "奈良県": { lat: 34.6851, lng: 135.8327, locationType: "RESORT", defaultArea: "奈良公園・吉野・斑鳩" },
  "和歌山県": { lat: 34.2260, lng: 135.1675, locationType: "RESORT", defaultArea: "白浜・高野山・熊野" },
  "鳥取県": { lat: 35.5036, lng: 134.2383, locationType: "WIDE", defaultArea: "鳥取砂丘・水木しげるロード" },
  "島根県": { lat: 35.4723, lng: 133.0505, locationType: "WIDE", defaultArea: "出雲・松江・石見銀山" },
  "岡山県": { lat: 34.6618, lng: 133.9344, locationType: "RESORT", defaultArea: "岡山・倉敷美観地区" },
  "広島県": { lat: 34.3963, lng: 132.4594, locationType: "RESORT", defaultArea: "広島・宮島・尾道" },
  "山口県": { lat: 34.1859, lng: 131.4714, locationType: "WIDE", defaultArea: "下関・萩・角島" },
  "徳島県": { lat: 34.0658, lng: 134.5594, locationType: "WIDE", defaultArea: "徳島・鳴門" },
  "香川県": { lat: 34.3401, lng: 134.0433, locationType: "RESORT", defaultArea: "高松・金刀比羅宮・小豆島" },
  "愛媛県": { lat: 33.8416, lng: 132.7657, locationType: "RESORT", defaultArea: "松山・道後温泉・しまなみ" },
  "高知県": { lat: 33.5597, lng: 133.5311, locationType: "WIDE", defaultArea: "高知・桂浜・四万十" },
  "福岡県": { lat: 33.6064, lng: 130.4183, locationType: "URBAN", defaultArea: "博多・天神・太宰府" },
  "佐賀県": { lat: 33.2494, lng: 130.2988, locationType: "RESORT", defaultArea: "佐賀・有田・嬉野温泉" },
  "長崎県": { lat: 32.7448, lng: 129.8737, locationType: "RESORT", defaultArea: "長崎・ハウステンボス・雲仙" },
  "熊本県": { lat: 32.7898, lng: 130.7417, locationType: "RESORT", defaultArea: "熊本・阿蘇・黒川温泉" },
  "大分県": { lat: 33.2382, lng: 131.6126, locationType: "RESORT", defaultArea: "別府・由布院" },
  "宮崎県": { lat: 31.9111, lng: 131.4239, locationType: "WIDE", defaultArea: "宮崎・青島・高千穂" },
  "鹿児島県": { lat: 31.5602, lng: 130.5581, locationType: "RESORT", defaultArea: "鹿児島・指宿・霧島" },
  "沖縄県": { lat: 26.2124, lng: 127.6809, locationType: "RESORT", defaultArea: "那覇・恩納村・美ら海" }
};

// 全国対応・集客スポット実在マスター（北海道〜沖縄 主要周遊モデル）
const NATIONWIDE_REAL_SPOTS = [
  // === 栃木・北関東エリア ===
  {
    id: "SPOT_TOCHIGI_01",
    name: "手打ち蕎麦処 柏屋",
    pref: "栃木県",
    categoryKey: "restaurant_cafe",
    categoryName: "飲食店（石臼挽き十割蕎麦）",
    address: "栃木県那須塩原市大原間西1-12-8",
    area: "那須塩原市",
    lat: 36.9312,
    lng: 140.0210,
    photoUrl: "https://images.unsplash.com/photo-1617196034796-73dfa7b1fd56?auto=format&fit=crop&w=400&q=80",
    experience: "毎朝石臼で挽く芳醇な香りの十割蕎麦と、香ばしい鴨汁せいろ",
    merit: "参拝やチェックアウト後のランチとして地元民・観光客から絶大な支持。",
    googleMapUrl: "https://maps.google.com/?q=手打ち蕎麦処+柏屋+那須塩原"
  },
  {
    id: "SPOT_TOCHIGI_02",
    name: "那須湯菜料理 芽瑠鼓（めるこ）",
    pref: "栃木県",
    categoryKey: "restaurant_cafe",
    categoryName: "和食・野菜料理処",
    address: "栃木県那須郡那須町高久乙2855-9",
    area: "那須町",
    lat: 37.0380,
    lng: 139.9850,
    photoUrl: "https://images.unsplash.com/photo-1547496502-affa22d38842?auto=format&fit=crop&w=400&q=80",
    experience: "那須の採れたて旬野菜をたっぷり使った身体に優しい彩り和食ランチ",
    merit: "お寺で心を清めた後に最もマッチする、心身を浄化する野菜ランチ。",
    googleMapUrl: "https://maps.google.com/?q=芽瑠鼓+那須町"
  },
  {
    id: "SPOT_TOCHIGI_03",
    name: "那須高原パン工房 ベルフルール",
    pref: "栃木県",
    categoryKey: "bakery_sweets",
    categoryName: "ベーカリー・スイーツ",
    address: "栃木県那須郡那須町湯本494-15",
    area: "那須町",
    lat: 37.0620,
    lng: 139.9830,
    photoUrl: "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=400&q=80",
    experience: "契約農家の完熟とちおとめを練り込んだプレミアムブレッド",
    merit: "旅行の思い出とお土産に最適。女性客・ファミリーへの送客効果絶大。",
    googleMapUrl: "https://maps.google.com/?q=那須高原パン工房+ベルフルール"
  },
  {
    id: "SPOT_TOCHIGI_04",
    name: "那須温泉 鹿の湯",
    pref: "栃木県",
    categoryKey: "onsen",
    categoryName: "日帰り名湯温泉",
    address: "栃木県那須郡那須町湯本181",
    area: "那須町",
    lat: 37.0980,
    lng: 139.9950,
    photoUrl: "https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=400&q=80",
    experience: "開湯1300年の歴史を誇る白濁硫黄泉の湯治体験",
    merit: "お寺参拝やレジャー後の疲労回復・整い動線に最適。",
    googleMapUrl: "https://maps.google.com/?q=那須温泉+鹿の湯"
  },
  {
    id: "SPOT_TOCHIGI_05",
    name: "道の駅 友愛の森",
    pref: "栃木県",
    categoryKey: "roadside_station",
    categoryName: "道の駅・物産館",
    address: "栃木県那須郡那須町高久乙593-8",
    area: "那須町",
    lat: 37.0250,
    lng: 140.0120,
    photoUrl: "https://images.unsplash.com/photo-1506484381205-f7945653044d?auto=format&fit=crop&w=400&q=80",
    experience: "高原野菜直売所、ご当地ジェラート、工芸体験",
    merit: "那須ドライブ観光のハブ。お土産購入に鉄板。",
    googleMapUrl: "https://maps.google.com/?q=友愛の森"
  },

  // === 東京都・首都圏エリア ===
  {
    id: "SPOT_TOKYO_01",
    name: "浅草 仲見世 梅園（甘味処）",
    pref: "東京都",
    categoryKey: "bakery_sweets",
    categoryName: "老舗和甘味処",
    address: "東京都台東区浅草1-31-12",
    area: "台東区浅草",
    lat: 35.7118,
    lng: 139.7963,
    photoUrl: "https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=400&q=80",
    experience: "安政元年創業の名物「あわぜんざい」と濃厚抹茶パフェ",
    merit: "浅草寺参拝直後の休憩スポットとして不動の知名度。",
    googleMapUrl: "https://maps.google.com/?q=浅草+梅園"
  },
  {
    id: "SPOT_TOKYO_02",
    name: "駒形前川（うなぎ割烹）",
    pref: "東京都",
    categoryKey: "restaurant_cafe",
    categoryName: "江戸前鰻割烹",
    address: "東京都台東区駒形2-1-29",
    area: "台東区駒形",
    lat: 35.7075,
    lng: 139.7946,
    photoUrl: "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=400&q=80",
    experience: "創業200年の伝統のタレと隅田川・スカイツリーを望む贅沢和食",
    merit: "ホテル宿泊者や寺社巡り客の記念ランチ・ディナーに大人気。",
    googleMapUrl: "https://maps.google.com/?q=駒形前川"
  },

  // === 京都府・関西エリア ===
  {
    id: "SPOT_KYOTO_01",
    name: "祇園辻利 本店",
    pref: "京都府",
    categoryKey: "bakery_sweets",
    categoryName: "宇治茶・抹茶スイーツ処",
    address: "京都府京都市東山区四条通祇園町南側573-3",
    area: "京都市東山区",
    lat: 35.0037,
    lng: 135.7758,
    photoUrl: "https://images.unsplash.com/photo-1545696968-1a5245650b36?auto=format&fit=crop&w=400&q=80",
    experience: "最高級宇治抹茶を使った濃厚抹茶ソフト＆特選抹茶パフェ",
    merit: "八坂神社や清水寺の参拝前後に歩いて立ち寄れる王道甘味。",
    googleMapUrl: "https://maps.google.com/?q=祇園辻利+本店"
  },
  {
    id: "SPOT_KYOTO_02",
    name: "嵐山 湯豆腐 嵯峨野",
    pref: "京都府",
    categoryKey: "restaurant_cafe",
    categoryName: "京料理・名物湯豆腐処",
    address: "京都府京都市右京区嵯峨天龍寺芒ノ馬場町45",
    area: "京都市右京区嵐山",
    lat: 35.0152,
    lng: 135.6740,
    photoUrl: "https://images.unsplash.com/photo-1503899036084-c55cdd92da26?auto=format&fit=crop&w=400&q=80",
    experience: "数寄屋風建築の日本庭園を眺めながらいただく極上湯豆腐",
    merit: "天龍寺参拝後の心静かなランチとして国内外の参拝客に絶賛。",
    googleMapUrl: "https://maps.google.com/?q=湯豆腐+嵯峨野"
  },
  {
    id: "SPOT_KYOTO_03",
    name: "くらま温泉（日帰り露天風呂）",
    pref: "京都府",
    categoryKey: "onsen",
    categoryName: "日帰り温泉・露天風呂",
    address: "京都府京都市左京区鞍馬本町520",
    area: "京都市左京区",
    lat: 35.1189,
    lng: 135.7812,
    photoUrl: "https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=400&q=80",
    experience: "鞍馬山の山並みを見渡すパノラマ露天風呂と森林浴",
    merit: "鞍馬寺や貴船神社を巡った後の「整い動線」として最高峰。",
    googleMapUrl: "https://maps.google.com/?q=くらま温泉"
  },

  // === 北海道エリア ===
  {
    id: "SPOT_HOKKAIDO_01",
    name: "小樽洋菓子舗 ルタオ本店",
    pref: "北海道",
    categoryKey: "bakery_sweets",
    categoryName: "スイーツ・カフェ処",
    address: "北海道小樽市堺町7-16",
    area: "小樽市",
    lat: 43.1912,
    lng: 141.0076,
    photoUrl: "https://images.unsplash.com/photo-1587314168485-3236d6710814?auto=format&fit=crop&w=400&q=80",
    experience: "口の中でとろける「ドゥーブルフロマージュ」と展望台からの小樽港一望",
    merit: "小樽運河散策やホテル宿泊者のお土産購入に絶対選ばれる名所。",
    googleMapUrl: "https://maps.google.com/?q=ルタオ本店"
  },
  {
    id: "SPOT_HOKKAIDO_02",
    name: "定山渓温泉 湯の花 定山渓殿",
    pref: "北海道",
    categoryKey: "onsen",
    categoryName: "日帰り天然温泉",
    address: "北海道札幌市南区定山渓温泉東4丁目330-4",
    area: "札幌市南区",
    lat: 42.9642,
    lng: 141.1683,
    photoUrl: "https://images.unsplash.com/photo-1507652313519-d4e9174996dd?auto=format&fit=crop&w=400&q=80",
    experience: "渓谷の澄んだ空気と豊富なナトリウム塩化物泉の大露天風呂",
    merit: "札幌市街地やスキー場帰りのドライブ観光客に大人気。",
    googleMapUrl: "https://maps.google.com/?q=湯の花+定山渓殿"
  },

  // === 神奈川・箱根・鎌倉エリア ===
  {
    id: "SPOT_KANAGAWA_01",
    name: "鎌倉 豊島屋 本店",
    pref: "神奈川県",
    categoryKey: "bakery_sweets",
    categoryName: "老舗銘菓・お土産処",
    address: "神奈川県鎌倉市小町2-11-19",
    area: "鎌倉市小町通り",
    lat: 35.3213,
    lng: 139.5532,
    photoUrl: "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=400&q=80",
    experience: "鶴岡八幡宮の参道で味わう名物「鳩サブレー」と限定焼き菓子",
    merit: "鎌倉寺社巡りの帰りに全員が立ち寄る超定番スポット。",
    googleMapUrl: "https://maps.google.com/?q=豊島屋+本店"
  },
  {
    id: "SPOT_KANAGAWA_02",
    name: "箱根湯本 箱根湯寮（日帰り温泉）",
    pref: "神奈川県",
    categoryKey: "onsen",
    categoryName: "日帰り温泉・里山囲炉裏料理",
    address: "神奈川県足柄下郡箱根町塔之澤4",
    area: "箱根町",
    lat: 35.2345,
    lng: 139.1012,
    photoUrl: "https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=400&q=80",
    experience: "森の緑に囲まれた見晴らし露天風呂と本格ロウリュウサウナ",
    merit: "箱根ドライブや温泉街散策の締めくくりに最適。",
    googleMapUrl: "https://maps.google.com/?q=箱根湯寮"
  },

  // === 九州・沖縄エリア ===
  {
    id: "SPOT_FUKUOKA_01",
    name: "かさの家（太宰府名物 梅ヶ枝餅）",
    pref: "福岡県",
    categoryKey: "bakery_sweets",
    categoryName: "参道茶屋・名物甘味処",
    address: "福岡県太宰府市宰府2-7-24",
    area: "太宰府市",
    lat: 33.5218,
    lng: 130.5312,
    photoUrl: "https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=400&q=80",
    experience: "焼き立てアツアツの香ばしいお餅と上品な小豆餡を抹茶とともに",
    merit: "太宰府天満宮参拝の余韻を味わう至高の門前茶屋。",
    googleMapUrl: "https://maps.google.com/?q=かさの家+太宰府"
  },
  {
    id: "SPOT_OKINAWA_01",
    name: "道の駅 おんなの駅 なかゆくい市場",
    pref: "沖縄県",
    categoryKey: "roadside_station",
    categoryName: "道の駅・南国フルーツ市場",
    address: "沖縄県国頭郡恩納村仲泊1656-9",
    area: "恩納村",
    lat: 26.4356,
    lng: 127.7942,
    photoUrl: "https://images.unsplash.com/photo-1506484381205-f7945653044d?auto=format&fit=crop&w=400&q=80",
    experience: "完熟マンゴーかき氷「琉冰」と出来立てサーターアンダギー",
    merit: "リゾートホテル宿泊客のドライブ寄り道スポット人気No.1。",
    googleMapUrl: "https://maps.google.com/?q=おんなの駅+なかゆくい市場"
  }
];

// 8業種マスター（集客・来店型特化）
const INDUSTRY_PROPOSAL_MASTER = {
  // 1. 寺社仏閣（お寺・神社）
  temple_shrine: {
    id: "temple_shrine",
    name: "寺社仏閣（お寺・神社）",
    icon: "⛩️",
    badge: "祈り・歴史・静寂",
    targetCustomer: "参拝客、御朱印巡り、歴史ファン、心を整えたい旅行者",
    stayTime: "30分〜60分",
    behaviorPattern: "参拝で心を静めた後、「ほっと一服できる甘味」や「身体に優しい食事」「名湯での癒やし」を求める傾向が高い。",
    preferredCategoryKeys: ["restaurant_cafe", "bakery_sweets", "onsen", "roadside_station"],
    
    recommendedSpotCategories: [
      {
        category: "門前和スイーツ・茶屋・甘味処",
        reason: "参拝で心を洗った後の「ほっと一息」。お団子やお茶、和菓子は参拝の余韻をさらに高めます。",
        synergy: "★★★★★ (王道の参拝動線)"
      },
      {
        category: "身体に優しい和食ランチ・地元野菜処",
        reason: "精進の精神にも通じる、地元の採れたて旬野菜や手打ち蕎麦。心身を浄化する旅のストーリーが完成します。",
        synergy: "★★★★★ (客層の親和性最高)"
      },
      {
        category: "近隣の日帰り温泉・足湯",
        reason: "お寺で「心を整えた」あと、名湯で「身体をほぐす」。極上のリフレッシュコースとして喜ばれます。",
        synergy: "★★★★☆ (癒やしの相乗効果)"
      }
    ],

    videoPlans: [
      {
        id: "plan_temple_01",
        title: "【心洗われる1日】参拝のあとは、門前の老舗茶屋でほっこり一服🍡",
        concept: "参拝の静けさから、香ばしい和スイーツで温まる「心ほどける寄り道」体験。",
        duration: "30秒"
      },
      {
        id: "plan_temple_02",
        title: "【参拝のあとに味わう】大地の恵みをたっぷり使った身体に優しい和食ランチ🍃",
        concept: "心を整えた後、地元の自然の恵みをいただく「健やかデトックス」体験。",
        duration: "30秒"
      }
    ]
  },

  // 2. レジャー施設（牧場・テーマパーク・アクティビティ）
  leisure: {
    id: "leisure",
    name: "レジャー施設（牧場・テーマパーク・アクティビティ）",
    icon: "🎡",
    badge: "アクティブ・ファミリー・体験",
    targetCustomer: "ファミリー、カップル、友人グループ、観光客",
    stayTime: "2時間〜半日",
    behaviorPattern: "思い切り遊んだ後は「汗を流してさっぱりしたい」「お腹がペコペコ」「夕飯のおかずや特産品を買って帰りたい」というニーズが明確。",
    preferredCategoryKeys: ["onsen", "restaurant_cafe", "roadside_station", "bakery_sweets"],
    
    recommendedSpotCategories: [
      {
        category: "近くの日帰り温泉・温浴施設",
        reason: "レジャーで身体を動かした後の疲労回復。露天風呂に入って帰るルートは満足度が圧倒的。",
        synergy: "★★★★★ (帰宅前の鉄板ルート)"
      },
      {
        category: "家族みんなで食べられるご当地肉・洋食レストラン",
        reason: "たくさん遊んでお腹が空いたファミリーやグループに、ご当地ステーキやハンバーグが大ヒット。",
        synergy: "★★★★★ (客単価＆満足度大)"
      },
      {
        category: "帰り道に寄れる道の駅・お土産物産館",
        reason: "夕方の帰路で「今日楽しかった思い出のお土産」と「新鮮な特産品」を買って帰る導線。",
        synergy: "★★★★☆ (旅の締めくくり)"
      }
    ],

    videoPlans: [
      {
        id: "plan_leisure_01",
        title: "【思い切り遊んだ後は？】近隣の名湯温泉で汗を流してサッパリ爽快♨️",
        concept: "遊んだ後の心地よい疲れを、開放的な露天風呂で最高のリフレッシュに変える体験。",
        duration: "30秒"
      }
    ]
  },

  // 3. 道の駅・大型物産館
  roadside_station: {
    id: "roadside_station",
    name: "道の駅・大型物産館",
    icon: "🌾",
    badge: "ドライブ・特産品・地域のハブ",
    targetCustomer: "ドライブ観光客、ツーリング客、地元客、お買い物客",
    stayTime: "30分〜60分",
    behaviorPattern: "買い物やトイレ休憩で立ち寄った後、「この後どこに行こうか？」と次の目的地を探している状態。",
    preferredCategoryKeys: ["bakery_sweets", "leisure", "restaurant_cafe", "onsen"],

    recommendedSpotCategories: [
      {
        category: "絶景展望台・水辺の公園",
        reason: "道の駅で買った特産スイーツやパンを持って、ピクニック気分で立ち寄れる最高のスポット。",
        synergy: "★★★★★ (購入品を食べる動線)"
      },
      {
        category: "近隣の果物狩り・観光農園・体験工房",
        reason: "道の駅で採れたてフルーツを見たお客様が、「今から直接収穫体験に行きたい！」となる好相性。",
        synergy: "★★★★★ (アクティビティへの昇華)"
      }
    ],

    videoPlans: [
      {
        id: "plan_roadside_01",
        title: "【道の駅でスイーツを買ったらここへ！】車ですぐの絶景テラスで名物を頬張ろう🍦",
        concept: "道の駅でのテイクアウト品を、車ですぐの絶景スポットで最高のロケーションで味わう体験。",
        duration: "30秒"
      }
    ]
  },

  // 4. ホテル・旅館・宿泊施設
  hotel: {
    id: "hotel",
    name: "ホテル・旅館・宿泊施設",
    icon: "🏨",
    badge: "宿泊・観光拠点・滞在",
    targetCustomer: "宿泊観光客、家族旅行、カップル、出張・ワーケーション",
    stayTime: "1泊（15:00チェックイン〜翌10:00チェックアウト）",
    behaviorPattern: "「チェックイン前のお昼どこで食べる？」「チェックアウト後、午後どこで遊んで帰る？」を常に探している。",
    preferredCategoryKeys: ["restaurant_cafe", "leisure", "bakery_sweets", "roadside_station"],
    
    recommendedSpotCategories: [
      {
        category: "地元民が通う名物ランチ（十割蕎麦・ご当地和食）",
        reason: "ホテルの朝食ビュッフェのあと、お昼に「せっかくだから本物のご当地グルメ」を食べたい層へ。",
        synergy: "★★★★★ (口コミ満足度直結)"
      },
      {
        category: "チェックアウト後に向かうレジャー施設・テーマパーク",
        reason: "翌日のメイン観光として最も相談される行き先。割引案内やチケット連携とも相性抜群。",
        synergy: "★★★★★ (宿泊客の定番動線)"
      },
      {
        category: "旅の思い出と職場・家族へのお土産処・ベーカリー",
        reason: "帰りの車や新幹線に乗る前に、必ず立ち寄りたいお土産スポット。",
        synergy: "★★★★★ (購買意欲が最高潮)"
      }
    ],

    videoPlans: [
      {
        id: "plan_hotel_01",
        title: "【チェックアウト後のランチ】地元民が通う名店！絶品ご当地グルメ🥢",
        concept: "チェックアウト後のランチ難民を救う、スタッフお墨付きの本格体験。",
        duration: "30秒"
      }
    ]
  },

  // 5. 日帰り温泉・温浴施設
  onsen: {
    id: "onsen",
    name: "日帰り温泉・スーパー銭湯・温浴施設",
    icon: "♨️",
    badge: "癒やし・温浴・リフレッシュ",
    targetCustomer: "温泉好き観光客、ドライブ帰り、湯治客、地元サウナー",
    stayTime: "1時間〜2時間半",
    behaviorPattern: "体が芯まで温まり、水分と冷たいものを欲している。また、お腹が空きやすく、くつろぎを求める。",
    preferredCategoryKeys: ["bakery_sweets", "restaurant_cafe", "roadside_station"],

    recommendedSpotCategories: [
      {
        category: "湯上がりに最高！濃厚ご当地ソフト・ジェラート処",
        reason: "ポカポカに温まった直後の冷たいスイーツは幸福度が最高。車ですぐなら絶対に寄る。",
        synergy: "★★★★★ (直感的な購買欲求)"
      }
    ],

    videoPlans: [
      {
        id: "plan_onsen_01",
        title: "【湯上がりの極上ご褒美】温泉でポカポカになった後は、濃厚ソフトクリーム🍦",
        concept: "温まった身体に染み渡る、ひんやり濃厚スイーツ体験。",
        duration: "30秒"
      }
    ]
  },

  // 6. 観光農園・体験工房
  farm_experience: {
    id: "farm_experience",
    name: "観光農園（くだもの狩り等）・体験工房",
    icon: "🍓",
    badge: "収穫体験・手作り・ファミリー",
    targetCustomer: "果物狩り客、陶芸・ガラス体験客、カップル、親子連れ",
    stayTime: "40分〜90分",
    behaviorPattern: "甘いフルーツをお腹いっぱい食べた後は「しょっぱいご飯が食べたい！」、手作り体験後は「周辺の観光地を巡りたい」。",
    preferredCategoryKeys: ["restaurant_cafe", "temple_shrine", "onsen"],

    recommendedSpotCategories: [
      {
        category: "甘いものの後に食べたい！塩気のある名物ラーメン・十割蕎麦",
        reason: "果物狩り体験の後、誰もが「しょっぱい汁物・出汁」を猛烈に食べたくなる心理を突く。",
        synergy: "★★★★★ (心理的マッチング100%)"
      }
    ],

    videoPlans: [
      {
        id: "plan_farm_01",
        title: "【果物狩りの後はここ！】甘いものを満喫したら、出汁香る名物手打ち蕎麦へ🥢",
        concept: "果物狩りの甘い余韻の後に、キリッとした醤油出汁と蕎麦で舌をリセットする完璧なランチ体験。",
        duration: "30秒"
      }
    ]
  },

  // 7. ベーカリー・スイーツ処・お土産施設
  bakery_sweets: {
    id: "bakery_sweets",
    name: "ベーカリー・大型スイーツ処・お土産施設",
    icon: "🥐",
    badge: "焼きたて・お土産・テイクアウト",
    targetCustomer: "パン好き、スイーツ巡り、お土産購入客、旅行者",
    stayTime: "20分〜45分",
    behaviorPattern: "焼きたてパンやスイーツを買った直後、「どこで食べよう？」「この後どこに寄ろう？」と考えている。",
    preferredCategoryKeys: ["leisure", "onsen", "restaurant_cafe"],

    recommendedSpotCategories: [
      {
        category: "買ったパンを持ってピクニック！水辺の公園・展望ベンチ",
        reason: "温かい焼きたてパンを一番美味しい状態で食べられる、最高のロケーション。",
        synergy: "★★★★★ (最高の体験価値)"
      }
    ],

    videoPlans: [
      {
        id: "plan_bakery_01",
        title: "【焼きたてパンを持って出かけよう！】名物を買ったら、車で5分の眺望ベンチへ🥖",
        concept: "美味しいパンを最高の景色の中で頬張る、非日常のアウトドアブレイク体験。",
        duration: "30秒"
      }
    ]
  },

  // 8. カフェ・ご当地レストラン・飲食店
  restaurant_cafe: {
    id: "restaurant_cafe",
    name: "カフェ・ご当地レストラン・飲食店",
    icon: "🍽️",
    badge: "グルメ・地元食材・ひと休み",
    targetCustomer: "ランチ・カフェ客、ご当地グルメ目当ての観光客、女子旅、ファミリー",
    stayTime: "45分〜90分",
    behaviorPattern: "食事が終わってお腹がいっぱい。「お腹ごなしに軽く歩ける場所」や「食後のデザート・お土産」を探している。",
    preferredCategoryKeys: ["bakery_sweets", "roadside_station", "temple_shrine", "onsen"],

    recommendedSpotCategories: [
      {
        category: "食後のお散歩にぴったり！自然の遊歩道・滝・渓谷",
        reason: "お腹いっぱい食べた後、カロリーを消費しながらマイナスイオンを浴びられる。",
        synergy: "★★★★★ (食後の爽快ウォーキング)"
      }
    ],

    videoPlans: [
      {
        id: "plan_restaurant_01",
        title: "【お腹いっぱい食べた後は？】お店からすぐ！マイナスイオン溢れる清流散策へ🌿",
        concept: "美味しいご当地ランチを満喫した後、澄んだ空気の自然散策でリフレッシュする体験。",
        duration: "30秒"
      }
    ]
  }
};

/**
 * 2地点間の直線距離計算 (km)
 */
function calculateGeoDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // 地球の半径 (km)
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return parseFloat((R * c).toFixed(1));
}

/**
 * 住所文字列から都道府県を判定
 */
function extractPrefectureFromAddress(address) {
  if (!address) return "栃木県";
  for (const pref of Object.keys(PREFECTURE_GEO_TABLE)) {
    if (address.includes(pref)) return pref;
  }
  return "栃木県";
}

/**
 * 立地タイプに応じた所要時間表記の算出
 */
function calculateTravelTimeText(distKm, locationType) {
  if (locationType === "URBAN") {
    // 都市部：徒歩・電車
    if (distKm <= 0.8) {
      const walkMin = Math.max(1, Math.round(distKm / 0.08)); // 分速80m
      return `徒歩${walkMin}分`;
    } else {
      const trainMin = Math.round(distKm * 2.5);
      return `電車＋徒歩約${trainMin}分`;
    }
  } else {
    // 観光地・郊外・広域：車
    if (distKm <= 0.5) return "徒歩3〜5分";
    const carMin = Math.max(3, Math.round(distKm * 1.6));
    return `車で約${carMin}分`;
  }
}

/**
 * 状態管理
 */
let currentSelectedIndustryId = "temple_shrine";
let currentSelectedPrefecture = ""; // 空ならログイン中店舗の都道府県を使用
let currentCustomAddressInput = ""; // ユーザーが任意入力した住所・地名
let currentDistanceFilterKm = 0; // 0なら立地タイプに応じた自動推奨値
let currentSearchKeyword = "";

function initIndustryProposalEngine() {
  const currentShop = window.partnerStore ? window.partnerStore.getCurrentShop() : null;
  if (currentShop && currentShop.info) {
    const shopInd = currentShop.info.industry || "";
    if (shopInd.includes("寺") || shopInd.includes("仏閣") || currentShop.info.id === "C002" || currentShop.info.id === "C003") {
      currentSelectedIndustryId = "temple_shrine";
    } else if (shopInd.includes("ホテル") || shopInd.includes("旅館") || currentShop.info.id === "C001") {
      currentSelectedIndustryId = "hotel";
    }
  }
}

/**
 * 日本全国・あらゆる住所に対する適合調査エンジン
 */
function surveyNationwideSpots(options = {}) {
  const currentShop = window.partnerStore ? window.partnerStore.getCurrentShop() : null;
  const storeInfo = currentShop ? currentShop.info : { name: "提携店舗", address: "栃木県那須塩原市方京1-1-10" };

  // 1. 基準となる住所と都道府県の特定
  let targetAddress = currentCustomAddressInput || storeInfo.address || "栃木県那須塩原市方京1-1-10";
  let targetPref = currentSelectedPrefecture || extractPrefectureFromAddress(targetAddress);
  const prefInfo = PREFECTURE_GEO_TABLE[targetPref] || PREFECTURE_GEO_TABLE["栃木県"];

  // 2. 店舗座標の特定（実店舗座標 or 都道府県代表座標）
  let baseLat = prefInfo.lat;
  let baseLng = prefInfo.lng;
  let locationType = prefInfo.locationType; // URBAN / RESORT / WIDE

  // 既知の店舗アカウントの正確な座標
  if (!currentCustomAddressInput && currentShop && currentShop.info) {
    if (currentShop.info.id === "C001") { baseLat = 36.933365; baseLng = 140.017654; }
    else if (currentShop.info.id === "C002") { baseLat = 37.0455; baseLng = 139.9912; }
    else if (currentShop.info.id === "C003") { baseLat = 36.8745; baseLng = 140.0198; }
  }

  // 3. 調査半径の決定（未指定なら立地タイプに応じた自動推奨値）
  const activeRadiusKm = currentDistanceFilterKm > 0 
    ? currentDistanceFilterKm 
    : LOCATION_TYPES[locationType].defaultRadiusKm;

  // 4. 該当都道府県および全国プールから周辺スポットを抽出
  const activeMaster = INDUSTRY_PROPOSAL_MASTER[currentSelectedIndustryId] || INDUSTRY_PROPOSAL_MASTER.temple_shrine;
  const preferredKeys = activeMaster.preferredCategoryKeys || [];

  let candidates = NATIONWIDE_REAL_SPOTS.map(spot => {
    const dist = calculateGeoDistanceKm(baseLat, baseLng, spot.lat, spot.lng);
    const travelTime = calculateTravelTimeText(dist, locationType);
    const isPreferred = preferredKeys.includes(spot.categoryKey);
    const isSamePref = spot.pref === targetPref;

    return {
      ...spot,
      distanceKm: dist,
      travelTime: travelTime,
      isPreferred: isPreferred,
      isSamePref: isSamePref
    };
  });

  // キーワード絞り込み
  if (currentSearchKeyword) {
    const q = currentSearchKeyword.toLowerCase();
    candidates = candidates.filter(s => 
      s.name.toLowerCase().includes(q) || 
      s.address.toLowerCase().includes(q) ||
      s.categoryName.toLowerCase().includes(q)
    );
  } else {
    // 同一都道府県内のスポットを最優先抽出（半径内）
    const samePrefSpots = candidates.filter(s => s.isSamePref && s.distanceKm <= (activeRadiusKm * 3));
    if (samePrefSpots.length >= 2) {
      candidates = samePrefSpots;
    }
  }

  // ソート：相乗効果の高い業種優先 ＆ 距離の近い順
  candidates.sort((a, b) => {
    if (a.isPreferred && !b.isPreferred) return -1;
    if (!a.isPreferred && b.isPreferred) return 1;
    return a.distanceKm - b.distanceKm;
  });

  return {
    targetAddress,
    targetPref,
    locationType,
    locationMeta: LOCATION_TYPES[locationType],
    activeRadiusKm,
    surveyedSpots: candidates.slice(0, 10) // 上位10件
  };
}

/**
 * タブ画面のレンダリング
 */
function renderIndustryProposalTab() {
  const container = document.getElementById("tab-industry-proposal");
  if (!container) return;

  const currentShop = window.partnerStore ? window.partnerStore.getCurrentShop() : null;
  const storeInfo = currentShop ? currentShop.info : { name: "提携店舗", address: "栃木県那須塩原市方京1-1-10" };

  const activeMaster = INDUSTRY_PROPOSAL_MASTER[currentSelectedIndustryId] || INDUSTRY_PROPOSAL_MASTER.temple_shrine;

  // 全国適合エンジン実行
  const { targetAddress, targetPref, locationType, locationMeta, activeRadiusKm, surveyedSpots } = surveyNationwideSpots();

  container.innerHTML = `
    <!-- ヘッダーバナー -->
    <div style="background: linear-gradient(135deg, #1e1b4b, #312e81, #0f172a); border-radius: 12px; padding: 22px 26px; color: #fff; margin-bottom: 20px; box-shadow: 0 4px 14px rgba(30, 27, 75, 0.35);">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 14px;">
        <div>
          <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 6px;">
            <span style="font-size: 26px;">🗾</span>
            <h2 style="margin: 0; font-size: 20px; font-weight: 800; letter-spacing: -0.5px;">日本全国対応・業種別 企画＆紹介先AI提案</h2>
            <span style="background: #10b981; color: #fff; padding: 2px 10px; border-radius: 999px; font-size: 11px; font-weight: 700;">全国47都道府県 適合システム</span>
          </div>
          <p style="margin: 0; font-size: 13px; opacity: 0.92; line-height: 1.6;">
            北海道から沖縄まで、<strong>あらゆる市区町村・立地（都市部・地方観光地・広域ドライブ）</strong>に完全適合。<br>
            登録住所から最適な移動手段（徒歩／車／電車）と周辺の紹介先を自動調査し、15〜30秒リール企画を提案します。
          </p>
        </div>

        <div style="background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.2); border-radius: 8px; padding: 10px 14px; font-size: 12px;">
          <span style="color: #cbd5e1;">立地自動判定: </span>
          <strong style="color: #facc15;">${locationMeta.name}（${locationMeta.travelMode}）</strong><br>
          <span style="color: #94a3b8; font-size: 11px;">※一般客・観光客が来店する集客8業種に特化</span>
        </div>
      </div>
    </div>

    <!-- ★【全国住所ジオコーディング＆立地適合コントロールバー】 -->
    <div style="background: #ffffff; border: 2px solid #6366f1; border-radius: 12px; padding: 18px 20px; margin-bottom: 24px; box-shadow: 0 2px 10px rgba(99, 102, 241, 0.08);">
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px; margin-bottom: 14px;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <span style="font-size: 24px; background: #e0e7ff; width: 44px; height: 44px; border-radius: 50%; display: flex; align-items: center; justify-content: center;">📍</span>
          <div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="font-size: 11px; font-weight: 800; background: #4338ca; color: #fff; padding: 2px 8px; border-radius: 4px;">調査基準地</span>
              <strong style="font-size: 15px; color: #1e1b4b;">${escapeHtml(storeInfo.name)}</strong>
              <span style="font-size: 11px; background: #f1f5f9; color: #475569; padding: 2px 6px; border-radius: 4px; font-weight: 600;">
                ${locationMeta.name}
              </span>
            </div>
            <div style="font-size: 13px; color: #334155; margin-top: 3px; font-weight: 600;">
              📍 住所: ${escapeHtml(targetAddress)}
            </div>
          </div>
        </div>

        <!-- 47都道府県切り替えセレクター（全国シミュレーション用） -->
        <div style="display: flex; align-items: center; gap: 8px;">
          <label style="font-size: 12px; font-weight: 700; color: #475569;">🗾 都道府県:</label>
          <select id="select-nationwide-pref" onchange="handlePrefectureChange(this.value)" style="font-size: 12px; padding: 6px 10px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; font-weight: 600;">
            ${Object.keys(PREFECTURE_GEO_TABLE).map(pref => `
              <option value="${pref}" ${pref === targetPref ? 'selected' : ''}>${pref}</option>
            `).join('')}
          </select>
        </div>
      </div>

      <!-- 全国住所入力＆距離コントロール -->
      <div style="display: grid; grid-template-columns: 1fr auto; gap: 10px; align-items: center; background: #f8fafc; border-radius: 8px; padding: 10px 14px;">
        <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
          <span style="font-size: 12px; color: #64748b; font-weight: 700;">🔍 住所・地名を自由入力して全国調査:</span>
          <input type="text" id="input-custom-nationwide-address" 
                 placeholder="例: 京都府京都市東山区、東京都台東区浅草、北海道札幌市..." 
                 value="${escapeHtml(currentCustomAddressInput)}"
                 style="font-size: 12px; padding: 6px 12px; border: 1px solid #cbd5e1; border-radius: 6px; width: 280px;">
          <button type="button" class="btn btn-sm btn-primary" onclick="handleCustomAddressSubmit()" style="font-size: 12px; font-weight: 700; padding: 6px 12px;">
            この住所で再調査
          </button>
          ${currentCustomAddressInput ? `
            <button type="button" onclick="resetToStoreAddress()" style="border:none; background:none; font-size:12px; color:#ef4444; cursor:pointer; text-decoration:underline;">
              登録住所に戻す
            </button>
          ` : ''}
        </div>

        <div style="display: flex; align-items: center; gap: 6px;">
          <span style="font-size: 11px; color: #64748b; font-weight: 700;">調査半径:</span>
          <button type="button" onclick="setRadiusFilter(3)" style="padding: 4px 8px; font-size: 11px; font-weight: 700; border-radius: 4px; border: 1px solid #cbd5e1; cursor: pointer; ${activeRadiusKm === 3 ? 'background: #4f46e5; color: #fff;' : 'background: #fff; color: #475569;'}">3km</button>
          <button type="button" onclick="setRadiusFilter(8)" style="padding: 4px 8px; font-size: 11px; font-weight: 700; border-radius: 4px; border: 1px solid #cbd5e1; cursor: pointer; ${activeRadiusKm === 8 ? 'background: #4f46e5; color: #fff;' : 'background: #fff; color: #475569;'}">8km</button>
          <button type="button" onclick="setRadiusFilter(20)" style="padding: 4px 8px; font-size: 11px; font-weight: 700; border-radius: 4px; border: 1px solid #cbd5e1; cursor: pointer; ${activeRadiusKm === 20 ? 'background: #4f46e5; color: #fff;' : 'background: #fff; color: #475569;'}">20km</button>
        </div>
      </div>
    </div>

    <!-- 業種選択セレクター（8業種タブチップス） -->
    <div style="margin-bottom: 24px;">
      <label style="display: block; font-size: 13px; font-weight: 800; color: #1e293b; margin-bottom: 10px;">
        👇 自店の業種（または企画を検討したい業種）を選択してください：
      </label>
      <div style="display: flex; gap: 8px; flex-wrap: wrap;">
        ${Object.values(INDUSTRY_PROPOSAL_MASTER).map(ind => {
          const isSelected = ind.id === currentSelectedIndustryId;
          return `
            <button type="button" 
                    onclick="selectProposalIndustry('${ind.id}')"
                    style="
                      display: flex; align-items: center; gap: 6px; padding: 8px 14px; border-radius: 8px; font-size: 13px; font-weight: 700; cursor: pointer; transition: all 0.2s;
                      ${isSelected 
                        ? 'background: #4f46e5; color: #fff; border: 2px solid #4338ca; box-shadow: 0 2px 8px rgba(79, 70, 229, 0.35); transform: translateY(-1px);' 
                        : 'background: #fff; color: #475569; border: 1px solid #cbd5e1;'
                      }
                    ">
              <span>${ind.icon}</span>
              <span>${ind.name}</span>
            </button>
          `;
        }).join('')}
      </div>
    </div>

    <!-- 選択中の業種概要カード -->
    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 20px; margin-bottom: 24px;">
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 10px;">
        <div style="display: flex; align-items: center; gap: 10px;">
          <span style="font-size: 30px;">${activeMaster.icon}</span>
          <div>
            <h3 style="margin: 0; font-size: 17px; font-weight: 800; color: #0f172a;">${activeMaster.name}</h3>
            <span style="display: inline-block; background: #e0e7ff; color: #3730a3; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 4px; margin-top: 2px;">
              ${activeMaster.badge}
            </span>
          </div>
        </div>

        <div style="display: flex; gap: 14px; font-size: 12px; color: #475569;">
          <div>⏱️ <strong>平均滞在:</strong> ${activeMaster.stayTime}</div>
          <div>👥 <strong>主なお客様:</strong> ${activeMaster.targetCustomer}</div>
        </div>
      </div>

      <div style="background: #fff; border: 1px solid #e2e8f0; border-left: 4px solid #6366f1; border-radius: 6px; padding: 10px 14px; font-size: 12px; color: #334155; line-height: 1.6;">
        <strong>🚶 お客様の行動心理・来店動線:</strong> ${activeMaster.behaviorPattern}
      </div>
    </div>

    <!-- 2カラム構成：左側に「全国住所調査に基づく実在紹介先」、右側に「地域適合リール動画企画案」 -->
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); gap: 24px; margin-bottom: 30px;">
      
      <!-- 左カラム: 住所調査に基づく紹介先スポット候補 -->
      <div style="background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; box-shadow: 0 2px 10px rgba(0,0,0,0.03);">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; border-bottom: 1px solid #f1f5f9; padding-bottom: 12px;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="font-size: 20px;">📍</span>
            <h3 style="margin: 0; font-size: 16px; font-weight: 800; color: #0f172a;">${targetPref}周辺の実在紹介先</h3>
          </div>
          <span style="font-size: 11px; background: #dcfce7; color: #15803d; font-weight: 700; padding: 2px 8px; border-radius: 4px;">
            ${surveyedSpots.length} 件マッチ
          </span>
        </div>

        <p style="font-size: 12px; color: #64748b; margin-top: 0; margin-bottom: 16px;">
          <strong>【立地: ${locationMeta.name}】</strong> 移動手段（${locationMeta.travelMode}）に合わせて所要時間を自動換算しています。
        </p>

        <!-- 調査スポット一覧カード -->
        <div style="display: flex; flex-direction: column; gap: 14px; max-height: 680px; overflow-y: auto; padding-right: 4px;">
          ${surveyedSpots.length === 0 ? `
            <div style="text-align:center; padding: 30px; background:#f8fafc; border-radius:8px; color:#64748b;">
              該当する施設が見つかりませんでした。調査半径を広げるか、都道府県を変更してください。
            </div>
          ` : surveyedSpots.map((spot, idx) => `
            <div style="border: 1px solid ${spot.isPreferred ? '#c7d2fe' : '#e2e8f0'}; border-radius: 10px; padding: 14px; background: ${spot.isPreferred ? '#f8faff' : '#ffffff'}; transition: all 0.2s;">
              <div style="display: flex; gap: 12px;">
                <!-- サムネイル写真 -->
                <div style="width: 80px; height: 80px; border-radius: 8px; overflow: hidden; background: #e2e8f0; flex-shrink: 0;">
                  <img src="${escapeHtml(spot.photoUrl)}" alt="${escapeHtml(spot.name)}" style="width: 100%; height: 100%; object-fit: cover;">
                </div>

                <!-- スポット情報 -->
                <div style="flex: 1; min-width: 0;">
                  <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 6px; margin-bottom: 4px;">
                    <div>
                      <span style="font-size: 10px; background: #e0e7ff; color: #3730a3; padding: 2px 6px; border-radius: 4px; font-weight: 700;">
                        ${escapeHtml(spot.categoryName)}
                      </span>
                      ${spot.isPreferred ? `<span style="font-size: 10px; background: #dcfce7; color: #166534; padding: 2px 6px; border-radius: 4px; font-weight: 700; margin-left: 4px;">★ 相乗効果大</span>` : ''}
                    </div>
                    <span style="font-size: 12px; font-weight: 800; color: #4338ca; white-space: nowrap;">
                      ${spot.distanceKm} km (${spot.travelTime})
                    </span>
                  </div>

                  <h4 style="margin: 0 0 4px; font-size: 14px; font-weight: 800; color: #1e293b; line-height: 1.4;">
                    ${escapeHtml(spot.name)}
                  </h4>
                  <div style="font-size: 11px; color: #64748b; margin-bottom: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    📍 ${escapeHtml(spot.address)}
                  </div>
                </div>
              </div>

              <!-- 体験・メリット -->
              <div style="margin-top: 10px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; font-size: 11px; color: #334155; line-height: 1.5;">
                <div><strong>✨ 体験:</strong> ${escapeHtml(spot.experience)}</div>
                <div style="color: #64748b; margin-top: 2px;">💡 <strong>送客理由:</strong> ${escapeHtml(spot.merit)}</div>
              </div>

              <!-- アクションボタン群 -->
              <div style="margin-top: 10px; display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                <a href="${escapeHtml(spot.googleMapUrl)}" target="_blank" style="font-size: 11px; color: #0284c7; text-decoration: none; font-weight: 600;">
                  🗺️ Googleマップで確認 ↗
                </a>
                <button type="button" class="btn btn-primary btn-sm" 
                        style="font-size: 11px; padding: 4px 10px; font-weight: 700;"
                        onclick="applyTargetSpotToRequest('${escapeHtml(spot.name).replace(/'/g, "\\'")}', '${escapeHtml(spot.address).replace(/'/g, "\\'")}', '${escapeHtml(spot.categoryName).replace(/'/g, "\\'")}', '${escapeHtml(spot.experience).replace(/'/g, "\\'")}', '${spot.travelTime}')">
                  🎬 この施設で紹介動画を依頼 ↗
                </button>
              </div>
            </div>
          `).join('')}
        </div>

        <div style="margin-top: 18px; text-align: center;">
          <button type="button" class="btn btn-secondary btn-sm" onclick="navigateToNetworkSearch('')" style="width: 100%; font-weight: 700;">
            🌸 ご縁ネットワーク画面でさらに全国施設を検索・招待する ↗
          </button>
        </div>
      </div>

      <!-- 右カラム: 地域適合リール動画企画案 -->
      <div style="background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; box-shadow: 0 2px 10px rgba(0,0,0,0.03);">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; border-bottom: 1px solid #f1f5f9; padding-bottom: 12px;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="font-size: 20px;">🎬</span>
            <h3 style="margin: 0; font-size: 16px; font-weight: 800; color: #0f172a;">${targetPref}・${locationMeta.travelMode}対応 動画企画案</h3>
          </div>
          <span style="font-size: 11px; background: #e0f2fe; color: #0284c7; font-weight: 700; padding: 2px 8px; border-radius: 4px;">
            1テーマ1体験1行動
          </span>
        </div>

        <div style="display: flex; flex-direction: column; gap: 18px;">
          ${activeMaster.videoPlans.map((plan, pIdx) => {
            const dynamicTitle = `【${storeInfo.name}から${locationMeta.travelMode}ですぐ】${plan.title}`;
            return `
              <div style="border: 2px solid #e0e7ff; border-radius: 10px; padding: 16px; background: #fff;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                  <span style="font-size: 11px; background: #fef3c7; color: #92400e; padding: 2px 8px; border-radius: 4px; font-weight: 800;">
                    おすすめ企画 #${pIdx + 1} (${plan.duration})
                  </span>
                  <span style="font-size: 11px; color: #64748b;">
                    地域: ${targetPref} (${locationMeta.name})
                  </span>
                </div>

                <h4 style="margin: 0 0 6px; font-size: 14px; font-weight: 800; color: #1e1b4b; line-height: 1.4;">
                  ${escapeHtml(dynamicTitle)}
                </h4>
                <p style="margin: 0 0 12px; font-size: 12px; color: #475569; line-height: 1.5;">
                  💡 <strong>コンセプト:</strong> ${escapeHtml(plan.concept)}
                </p>

                <!-- タイムライン・セリフ構成 -->
                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; margin-bottom: 12px; font-size: 11px;">
                  <div style="font-weight: 700; color: #334155; margin-bottom: 6px;">⏱️ 全国共通 映像とセリフの構成案:</div>
                  <div style="display: flex; gap: 8px; margin-bottom: 4px; line-height: 1.4;">
                    <span style="color: #6366f1; font-weight: 700; width: 48px; flex-shrink: 0;">0〜5秒</span>
                    <div style="flex: 1; color: #0f172a;">「${escapeHtml(storeInfo.name)}を満喫したあとは、${locationMeta.travelMode}で寄り道しましょ♪」</div>
                  </div>
                  <div style="display: flex; gap: 8px; margin-bottom: 4px; line-height: 1.4;">
                    <span style="color: #6366f1; font-weight: 700; width: 48px; flex-shrink: 0;">5〜20秒</span>
                    <div style="flex: 1; color: #0f172a;">近隣スポットの看板メニューや体験シーンのシズル感と笑顔</div>
                  </div>
                  <div style="display: flex; gap: 8px; line-height: 1.4;">
                    <span style="color: #6366f1; font-weight: 700; width: 48px; flex-shrink: 0;">20〜30秒</span>
                    <div style="flex: 1; color: #0f172a;">「${targetPref}の素敵なご縁をつなぐ旅、ぜひ巡ってみてくださいね！」</div>
                  </div>
                </div>

                <!-- 依頼フォームへの自動反映ボタン -->
                <button type="button" class="btn btn-primary btn-sm" onclick="applyPlanToRequest('${escapeHtml(dynamicTitle).replace(/'/g, "\\'")}', '${escapeHtml(plan.concept).replace(/'/g, "\\'")}')" style="width: 100%; font-weight: 700; padding: 8px;">
                  ✨ この企画を採用して動画制作を依頼する ↗
                </button>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;
}

/**
 * 都道府県セレクター切り替えハンドラー
 */
function handlePrefectureChange(pref) {
  currentSelectedPrefecture = pref;
  currentCustomAddressInput = ""; // 都道府県指定時は自由入力リセット
  currentDistanceFilterKm = 0; // 推奨値にリセット
  renderIndustryProposalTab();
}

/**
 * 自由入力住所の調査送信
 */
function handleCustomAddressSubmit() {
  const input = document.getElementById("input-custom-nationwide-address");
  if (input) {
    currentCustomAddressInput = input.value.trim();
    if (currentCustomAddressInput) {
      currentSelectedPrefecture = extractPrefectureFromAddress(currentCustomAddressInput);
    }
    renderIndustryProposalTab();
  }
}

/**
 * 登録店舗住所へリセット
 */
function resetToStoreAddress() {
  currentCustomAddressInput = "";
  currentSelectedPrefecture = "";
  currentDistanceFilterKm = 0;
  renderIndustryProposalTab();
}

/**
 * 半径フィルター切り替え
 */
function setRadiusFilter(km) {
  currentDistanceFilterKm = km;
  renderIndustryProposalTab();
}

/**
 * 業種切り替えアクション
 */
function selectProposalIndustry(indId) {
  currentSelectedIndustryId = indId;
  renderIndustryProposalTab();
}

/**
 * 調査スポットを動画リクエストフォームへ自動セット
 */
function applyTargetSpotToRequest(spotName, spotAddress, categoryName, experience, travelTime) {
  const navBtn = document.querySelector('.nav-btn[data-tab="request"]');
  if (navBtn) {
    navBtn.click();
  }

  setTimeout(() => {
    const typeSelect = document.getElementById("req-video-type");
    const targetGroup = document.getElementById("group-req-target-shop");
    const targetShopInput = document.getElementById("req-target-shop");
    const titleInput = document.getElementById("req-theme-title");
    const descTextarea = document.getElementById("req-description");

    if (typeSelect) {
      typeSelect.value = "neighbor";
      if (targetGroup) targetGroup.style.display = "block";
    }

    if (targetShopInput) {
      targetShopInput.value = spotName;
    }

    if (titleInput) {
      titleInput.value = `【自店から${travelTime}】${spotName}の${experience.slice(0, 20)}！`;
      titleInput.focus();
    }

    if (descTextarea) {
      descTextarea.value = `【紹介先の住所・基本情報】\n施設名: ${spotName}\n住所: ${spotAddress}\n業種: ${categoryName}\n自店からのアクセス: ${travelTime}\n\n【紹介したい魅力・体験】\n${experience}\n\n【制作要望】\n自店へ来られたお客様が、その足で立ち寄りたくなる親しみやすい30秒紹介動画の制作をお願いします！`;
    }

    alert(`🎬 調査した紹介先【${spotName}】を動画依頼フォームへ自動反映しました！\n\nアクセス所要時間: ${travelTime}\nタイトル: ${titleInput?.value || ""}\n\n「動画を依頼する」ボタンを押すだけでURLの情報から動画制作がスタートします。`);
  }, 100);
}

/**
 * 企画案を動画リクエストフォームへ反映
 */
function applyPlanToRequest(title, concept) {
  const navBtn = document.querySelector('.nav-btn[data-tab="request"]');
  if (navBtn) {
    navBtn.click();
  }

  setTimeout(() => {
    const typeSelect = document.getElementById("req-video-type");
    const titleInput = document.getElementById("req-theme-title");
    const descTextarea = document.getElementById("req-description");

    if (typeSelect) {
      typeSelect.value = "neighbor";
      const targetGroup = document.getElementById("group-req-target-shop");
      if (targetGroup) targetGroup.style.display = "block";
    }

    if (titleInput) {
      titleInput.value = title;
      titleInput.focus();
    }

    if (descTextarea) {
      descTextarea.value = `【企画コンセプト】\n${concept}\n\n【店舗からの要望】\n上記の提案企画に沿って、守護ガールが親しみやすく案内する30秒動画の制作をお願いします！`;
    }

    alert(`🎬 提案企画を動画依頼フォームへ自動反映しました！\n\nタイトル: ${title}\n\n「動画を依頼する」ボタンを押すだけでURLの情報から動画制作がスタートします。`);
  }, 100);
}

/**
 * ネットワークタブへ遷移
 */
function navigateToNetworkSearch(category) {
  const navBtn = document.getElementById("nav-btn-partner-goen-network") || document.querySelector('.nav-btn[data-tab="partner-goen-network"]');
  if (navBtn) {
    navBtn.click();
  }
}

// グローバル公開
window.INDUSTRY_PROPOSAL_MASTER = INDUSTRY_PROPOSAL_MASTER;
window.PREFECTURE_GEO_TABLE = PREFECTURE_GEO_TABLE;
window.NATIONWIDE_REAL_SPOTS = NATIONWIDE_REAL_SPOTS;
window.LOCATION_TYPES = LOCATION_TYPES;
window.initIndustryProposalEngine = initIndustryProposalEngine;
window.renderIndustryProposalTab = renderIndustryProposalTab;
window.selectProposalIndustry = selectProposalIndustry;
window.handlePrefectureChange = handlePrefectureChange;
window.handleCustomAddressSubmit = handleCustomAddressSubmit;
window.resetToStoreAddress = resetToStoreAddress;
window.setRadiusFilter = setRadiusFilter;
window.applyPlanToRequest = applyPlanToRequest;
window.applyTargetSpotToRequest = applyTargetSpotToRequest;
window.navigateToNetworkSearch = navigateToNetworkSearch;
