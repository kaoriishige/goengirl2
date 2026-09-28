// Portal Data Definition with Bilingual (JA / EN) Support
const PORTAL_DATA = {
  characters: [
    {
      id: "tsutsuji",
      name: "那須乃つつじ",
      nameEn: "Tsutsuji Nasuno",
      region: "栃木県 那須町",
      regionEn: "Nasu Town, Tochigi",
      color: "#e9588d",
      image: "../assets/nasuno-tsutsuji.png",
      lead: "九尾の狐伝説や殺生石の物語が語り継がれる歴史の町、那須町の守護少女。豊かな自然が育む絶品の那須和牛や濃厚なチーズ、フレッシュな高原牛乳など美味しいものには目がないグルメ少女。雄大な那須連山の自然と歴史の魅力を温かい笑顔で元気いっぱいお届けします。",
      leadEn: "The guardian girl of historic Nasu Town, famous for the Nine-Tailed Fox legend and Sessho-seki stone. A cheerful gourmet girl who loves Nasu wagyu beef, rich artisanal cheese, and fresh highland milk. She welcomes visitors to the breathtaking Nasu mountain range with a warm, beaming smile.",
      voiceText: "ご縁に感謝いたしますわ。那須の美しい自然と名湯で、心ゆくまで癒やされていってくださいね。",
      voiceTextEn: "Thank you for creating this fateful connection with Nasu! Please enjoy the serene hot springs and breathtaking highland nature.",
      birthday: "8月22日",
      birthdayEn: "Aug 22",
      hobby: "歴史探訪、カフェ巡り",
      hobbyEn: "Historic sights, visiting quaint cafes",
      specialty: "天気予報、乗馬",
      specialtyEn: "Weather forecasting, horseback riding",
      personality: "おっとりしていてマイペース。お嬢様っぽい上品さがあるが、猪突猛進なところがあり周囲を惹きつける愛されキャラ。",
      personalityEn: "Gentle, calm, and charmingly elegant with an adventurous foodie streak.",
      spotsCount: 2,
      goodsCount: 3
    },
    {
      id: "milk",
      name: "狩野みるく",
      nameEn: "Milk Karino",
      region: "栃木県 那須塩原市",
      regionEn: "Nasushiobara City, Tochigi",
      color: "#1199c4",
      image: "../assets/karino-milk.png",
      lead: "自然豊かで生乳生産量本州一を誇る那須塩原市の守護ガール。牧場のミルクシェイクやチーズケーキ、ヤシオマスのお寿司が好物でどこにでも一人で出掛けてしまうアウトドア派。地元で2年に一度開催される花火大会をはじめ毎年恒例の多くのイベントを楽しみに日々の活動をしています。那須塩原の食や自然の魅力を全力で発信していきます。",
      leadEn: "The energetic guardian of Nasushiobara, renowned for Honshu's top raw milk production and historic hot springs. An outdoor enthusiast who loves farm-fresh milkshakes, cheesecakes, and local river trout sushi. She shares the vibrant culinary and natural charms of Shiobara with boundless enthusiasm.",
      voiceText: "今日も元気いっぱい行こう！那須塩原の美味しいミルクと温泉で、エネルギーチャージだよっ！",
      voiceTextEn: "Let's make today energetic and joyful! Recharge your soul with Nasushiobara's delicious milk and rejuvenating onsen!",
      birthday: "9月17日",
      birthdayEn: "Sep 17",
      hobby: "イベント巡り、キャンプ、お花観賞",
      hobbyEn: "Local festivals, camping, flower viewing",
      specialty: "お菓子作り、地元案内",
      specialtyEn: "Baking sweets, guiding travelers",
      personality: "活発的なアウトドア派。思い立ったらどこにでも出掛けてしまう反面、計画が立てられない。明るいタイプですぐに打ち解けるので友達が多い。",
      personalityEn: "Spontaneous, outdoorsy, and quick to make friends with anyone she meets.",
      spotsCount: 2,
      goodsCount: 3
    },
    {
      id: "chika",
      name: "大俵ちか",
      nameEn: "Chika Otawara",
      region: "栃木県 大田原市",
      regionEn: "Otawara City, Tochigi",
      color: "#c84127",
      image: "../assets/otawara-chika.png",
      lead: "大田原市の歴史を宿す守護少女。明るく一本気な性格で、一矢必中の精神を持つ努力家。地元名産の「お米」と「鮎の塩焼き」が大好物！「とうがらしソフト」を食べてるときは我を忘れて夢中になる。大俵のように皆に福を届けるため大田原市の魅力を元気に発信中。",
      leadEn: "The spirited guardian girl carrying the historic warrior heritage of Otawara. A determined achiever who embraces the samurai motto 'one shot, one bullseye.' She loves regional Otawara rice, salt-grilled sweetfish, and sweet-and-spicy chili ice cream, bringing fortune and good luck to everyone.",
      voiceText: "一矢必中！あなたとの出会いも、きっと素晴らしいご縁の矢が引き寄せたものですね！",
      voiceTextEn: "One shot, one bullseye! Meeting you today is surely an arrow of fate guiding our wonderful connection!",
      birthday: "7月12日",
      birthdayEn: "Jul 12",
      hobby: "グルメ旅、コスプレ、鮎釣り",
      hobbyEn: "Culinary tours, cosplay, sweetfish fishing",
      specialty: "効きとうがらし、早起き",
      specialtyEn: "Chili spice tasting, early riser",
      personality: "明るく一本気な努力家。打ち込みやすい反面回りが見えなくなる。",
      personalityEn: "Passionate, sincere, and hardworking, with an unwavering focus on bringing joy to visitors.",
      spotsCount: 2,
      goodsCount: 2
    }
  ],
  panels: [
    {
      id: "p1",
      title: "巫女装束Ver. 等身大パネル",
      titleEn: "Shrine Maiden Ver. Life-Sized Standee",
      character: "那須乃つつじ",
      characterEn: "Tsutsuji Nasuno",
      spotName: "高野山真言宗 高福寺",
      spotNameEn: "Kofukuji Temple (Koyasan Shingon Sect)",
      address: "栃木県那須郡那須町大字高久甲578",
      addressEn: "578 Takaku-ko, Nasu Town, Nasu District, Tochigi",
      image: "../assets/nasuno-tsutsuji.png",
      category: "等身大パネル",
      categoryEn: "Life-Sized Standee",
      isNew: true,
      description: "高野山真言宗 高福寺の社務所前に設置された等身大パネル。神聖な巫女装束を纏ったつつじちゃんが出迎えてくれます。",
      descriptionEn: "Located in front of the temple reception office at Kofukuji Temple. Tsutsuji welcomes you in sacred traditional shrine maiden attire."
    },
    {
      id: "p2",
      title: "フォーマルスーツVer. 等身大パネル",
      titleEn: "Hotel Uniform Ver. Life-Sized Standee",
      character: "狩野みるく",
      characterEn: "Milk Karino",
      spotName: "那須ミッドシティホテル",
      spotNameEn: "Nasu Mid-City Hotel",
      address: "栃木県那須塩原市方京1-1-10",
      addressEn: "1-1-10 Hokyo, Nasushiobara City, Tochigi",
      image: "../assets/karino-milk.png",
      category: "等身大パネル",
      categoryEn: "Life-Sized Standee",
      isNew: true,
      description: "那須ミッドシティホテルのメインエントランスに設置。キリッとした制服スタイルのみるくちゃんと記念撮影が楽しめます。",
      descriptionEn: "Located at the main hotel lobby of Nasu Mid-City Hotel. Milk greets travelers in a smart hotel manager uniform."
    },
    {
      id: "p3",
      title: "那須与一弓道着Ver. 等身大パネル",
      titleEn: "Samurai Archer Kyudo Ver. Standee",
      character: "大俵ちか",
      characterEn: "Chika Otawara",
      spotName: "光丸山法輪寺",
      spotNameEn: "Mitsumaruyama Horinji Temple",
      address: "栃木県大田原市佐良土1401",
      addressEn: "1401 Sarado, Otawara City, Tochigi",
      image: "../assets/otawara-chika.png",
      category: "等身大パネル",
      categoryEn: "Life-Sized Standee",
      isNew: true,
      description: "扇の的を射抜いた那須与一の伝説にちなんだ、勇ましい弓道着姿の大俵ちか等身大パネルです。",
      descriptionEn: "Honoring the legendary samurai archer Nasu no Yoichi. Chika greets pilgrims in an elegant traditional archery uniform."
    },
    {
      id: "p4",
      title: "エプロンカフェVer. SDパネル",
      titleEn: "Cafe Apron Ver. Mini SD Standee",
      character: "那須乃つつじ",
      characterEn: "Tsutsuji Nasuno",
      spotName: "高野山真言宗 高福寺",
      spotNameEn: "Kofukuji Temple / Cafe Terrace",
      address: "栃木県那須郡那須町大字高久甲578",
      addressEn: "578 Takaku-ko, Nasu Town, Tochigi",
      image: "../assets/nasuno-tsutsuji.png",
      category: "SDパネル",
      categoryEn: "Mini SD Standee",
      isNew: false,
      description: "店内のテラス席近くにちょこんと設置されたミニSDパネル。カフェ巡りのお供にぴったりです。",
      descriptionEn: "A cute mini standee placed near the terrace seating. Perfect companion for enjoying sweets and tea."
    },
    {
      id: "p5",
      title: "温泉浴衣Ver. 等身大パネル",
      titleEn: "Hot Springs Yukata Ver. Standee",
      character: "狩野みるく",
      characterEn: "Milk Karino",
      spotName: "那須ミッドシティホテル",
      spotNameEn: "Nasu Mid-City Hotel / Spa",
      address: "栃木県那須塩原市方京1-1-10",
      addressEn: "1-1-10 Hokyo, Nasushiobara City, Tochigi",
      image: "../assets/karino-milk.png",
      category: "等身大パネル",
      categoryEn: "Life-Sized Standee",
      isNew: false,
      description: "渓谷の絶景を望む野天風呂ロビーに設置。湯上がりに爽やかなみるくちゃんがお出迎えします。",
      descriptionEn: "Placed in the hot spring lounge. Milk greets bathers in a charming onsen yukata."
    }
  ],
  goods: [
    // --- 1. 木製グッズ (4種) ---
    {
      id: "wood-key-small",
      name: "木製キーホルダー 小",
      nameEn: "Wooden Keychain (Small)",
      character: "狩野みるく",
      characterEn: "Milk Karino",
      spotName: "那須ミッドシティホテル / 各提携店舗",
      spotNameEn: "Nasu Mid-City Hotel / All Partner Spots",
      price: 700,
      wholesalePrice: 400,
      size: "3 × 60 × 50 mm",
      category: "木製グッズ",
      categoryEn: "Wooden Goods",
      categoryKey: "wood",
      image: "../assets/karino-milk.png",
      isNew: true,
      stockStatus: "好評販売中",
      stockStatusEn: "In Stock",
      description: "地元産天然木を使用した温もりあふれるキーホルダー（小サイズ）。バッグや鍵に付けやすいコンパクト仕様（3×60×50mm）。",
      descriptionEn: "Compact wooden keychain made from natural local wood with rich engraved warmth (3x60x50mm)."
    },
    {
      id: "wood-key-large",
      name: "木製キーホルダー 大",
      nameEn: "Wooden Keychain (Large)",
      character: "大俵ちか",
      characterEn: "Chika Otawara",
      spotName: "光丸山法輪寺 / 各提携店舗",
      spotNameEn: "Mitsumaruyama Horinji Temple / All Partner Spots",
      price: 800,
      wholesalePrice: 500,
      size: "3 × 80 × 50 mm",
      category: "木製グッズ",
      categoryEn: "Wooden Goods",
      categoryKey: "wood",
      image: "../assets/otawara-chika.png",
      isNew: true,
      stockStatus: "好評販売中",
      stockStatusEn: "In Stock",
      description: "木目が美しく彫刻の存在感が際立つ大判木製キーホルダー（3×80×50mm）。手になじむ上質な質感。",
      descriptionEn: "Large engraved wooden keychain with prominent character art and natural grain (3x80x50mm)."
    },
    {
      id: "wood-stand-small",
      name: "木製スタンド 小",
      nameEn: "Wooden Standee (Small)",
      character: "那須乃つつじ",
      characterEn: "Tsutsuji Nasuno",
      spotName: "高野山真言宗 高福寺 / 各提携店舗",
      spotNameEn: "Kofukuji Temple / All Partner Spots",
      price: 1000,
      wholesalePrice: 700,
      size: "3 × 70 × 50 mm",
      category: "木製グッズ",
      categoryEn: "Wooden Goods",
      categoryKey: "wood",
      image: "../assets/nasuno-tsutsuji.png",
      isNew: true,
      stockStatus: "好評販売中",
      stockStatusEn: "In Stock",
      description: "デスクやお部屋に飾りやすい、天然木の優しい風合いが魅力のミニキャラクタースタンド（3×70×50mm）。",
      descriptionEn: "Charming natural wood mini standee for desks, shelves, or travel displays (3x70x50mm)."
    },
    {
      id: "wood-stand-large",
      name: "木製スタンド 大",
      nameEn: "Wooden Standee (Large)",
      character: "狩野みるく",
      characterEn: "Milk Karino",
      spotName: "那須ミッドシティホテル / 各提携店舗",
      spotNameEn: "Nasu Mid-City Hotel / All Partner Spots",
      price: 1300,
      wholesalePrice: 1000,
      size: "3 × 120 × 70 mm",
      category: "木製グッズ",
      categoryEn: "Wooden Goods",
      categoryKey: "wood",
      image: "../assets/karino-milk.png",
      isNew: true,
      stockStatus: "好評販売中",
      stockStatusEn: "In Stock",
      description: "高さ120mmの堂々としたスケール。木の温かみと高級感を兼ね備えたプレミアムスタンド（3×120×70mm）。",
      descriptionEn: "Premium 120mm tall wooden standee combining natural craft texture with striking presence (3x120x70mm)."
    },

    // --- 2. 縁起物 (3種) ---
    {
      id: "wood-ema-badge",
      name: "木製絵馬バッジ",
      nameEn: "Wooden Ema Badge",
      character: "大俵ちか",
      characterEn: "Chika Otawara",
      spotName: "光丸山法輪寺 / 各提携店舗",
      spotNameEn: "Mitsumaruyama Horinji Temple / All Partner Spots",
      price: 600,
      wholesalePrice: 450,
      size: "3 × 60 × 45 mm",
      category: "縁起物",
      categoryEn: "Lucky Charms",
      categoryKey: "charm",
      image: "../assets/otawara-chika.png",
      isNew: true,
      stockStatus: "好評販売中",
      stockStatusEn: "In Stock",
      description: "ミニサイズの絵馬型木製バッジ。ご縁結びや開運の願いを込めてカバンや帽子に身につけられます（3×60×45mm）。",
      descriptionEn: "Mini wooden prayer plaque (Ema) badge bringing good fortune and protective blessings (3x60x45mm)."
    },
    {
      id: "acrylic-amulet",
      name: "アクリル御守り（寺社仏閣限定）",
      nameEn: "Acrylic Amulet (Temple & Shrine Exclusive)",
      character: "那須乃つつじ",
      characterEn: "Tsutsuji Nasuno",
      spotName: "高野山真言宗 高福寺 / 光丸山法輪寺",
      spotNameEn: "Kofukuji Temple / Mitsumaruyama Horinji Temple",
      price: 800,
      wholesalePrice: 500,
      size: "3 × 70 × 45 mm",
      category: "縁起物",
      categoryEn: "Lucky Charms",
      categoryKey: "charm",
      image: "../assets/nasuno-tsutsuji.png",
      isNew: true,
      stockStatus: "好評販売中",
      stockStatusEn: "In Stock",
      note: "祈祷料含 / 寺社仏閣限定",
      noteEn: "Includes prayer fee / Temple Exclusive",
      description: "提携寺社仏閣現地限定授与。ご縁祈願・良縁成就の祈祷が込められた透明感あふれる特製御守り（3×70×45mm・祈祷料含）。",
      descriptionEn: "Temple-exclusive blessed acrylic protective amulet infused with authentic prayer for sacred connections (3x70x45mm)."
    },
    {
      id: "wood-ema-large",
      name: "木製絵馬",
      nameEn: "Wooden Ema Plaque",
      character: "那須乃つつじ",
      characterEn: "Tsutsuji Nasuno",
      spotName: "高野山真言宗 高福寺 / 境内絵馬掛",
      spotNameEn: "Kofukuji Temple / Sacred Grounds",
      price: 1000,
      wholesalePrice: 850,
      size: "5 × 120 × 90 mm",
      category: "縁起物",
      categoryEn: "Lucky Charms",
      categoryKey: "charm",
      image: "../assets/nasuno-tsutsuji.png",
      isNew: true,
      stockStatus: "好評販売中",
      stockStatusEn: "In Stock",
      description: "厚さ5mmの本格木製絵馬。願い事を書き込んで境内の絵馬掛けへ奉納、または旅の思い出としてお持ち帰りいただけます（5×120×90mm）。",
      descriptionEn: "Authentic 5mm thick wooden prayer tablet. Dedicate your wish at temple grounds or bring home as a cherished souvenir (5x120x90mm)."
    },

    // --- 3. アクリル製 (4種) ---
    {
      id: "acrylic-key-small",
      name: "アクキー 小",
      nameEn: "Acrylic Keychain (Small)",
      character: "狩野みるく",
      characterEn: "Milk Karino",
      spotName: "那須ミッドシティホテル / 各提携店舗",
      spotNameEn: "Nasu Mid-City Hotel / All Partner Spots",
      price: 700,
      wholesalePrice: 400,
      size: "3 × 60 × 50 mm",
      category: "アクリル製",
      categoryEn: "Acrylic Goods",
      categoryKey: "acrylic",
      image: "../assets/karino-milk.png",
      isNew: true,
      stockStatus: "好評販売中",
      stockStatusEn: "In Stock",
      note: "寺社仏閣は800円(祈願料含)",
      noteEn: "Temples: ¥800 (with prayer fee)",
      description: "聖地巡礼の定番コレクション！高精細フルカラー印刷でどこへでも連れて行ける人気キーホルダー（3×60×50mm ※寺社仏閣は800円祈願料含）。",
      descriptionEn: "Classic pilgrimage keychain with crisp full-color character print (3x60x50mm, Temples ¥800 with prayer fee)."
    },
    {
      id: "acrylic-key-large",
      name: "アクキー 大",
      nameEn: "Acrylic Keychain (Large)",
      character: "大俵ちか",
      characterEn: "Chika Otawara",
      spotName: "光丸山法輪寺 / 各提携店舗",
      spotNameEn: "Mitsumaruyama Horinji Temple / All Partner Spots",
      price: 800,
      wholesalePrice: 500,
      size: "3 × 80 × 50 mm",
      category: "アクリル製",
      categoryEn: "Acrylic Goods",
      categoryKey: "acrylic",
      image: "../assets/otawara-chika.png",
      isNew: true,
      stockStatus: "好評販売中",
      stockStatusEn: "In Stock",
      description: "大迫力80mmサイズのアクリルキーホルダー。守護ガールの衣装や細部までしっかり楽しめる存在感（3×80×50mm）。",
      descriptionEn: "Prominent 80mm acrylic keychain highlighting character expressions and costume details (3x80x50mm)."
    },
    {
      id: "acrylic-stand-small",
      name: "アクスタ 小",
      nameEn: "Acrylic Stand (Small)",
      character: "狩野みるく",
      characterEn: "Milk Karino",
      spotName: "那須ミッドシティホテル / 各提携店舗",
      spotNameEn: "Nasu Mid-City Hotel / All Partner Spots",
      price: 1000,
      wholesalePrice: 700,
      size: "3 × 70 × 50 mm",
      category: "アクリル製",
      categoryEn: "Acrylic Goods",
      categoryKey: "acrylic",
      image: "../assets/karino-milk.png",
      isNew: true,
      stockStatus: "好評販売中",
      stockStatusEn: "In Stock",
      description: "旅先カフェでの記念撮影やご当地グルメと一緒に撮るのに最適なポータブルアクリルスタンド（3×70×50mm）。",
      descriptionEn: "Portable acrylic stand perfect for taking travel photos alongside local gourmet dishes (3x70x50mm)."
    },
    {
      id: "acrylic-stand-large",
      name: "アクスタ 大",
      nameEn: "Acrylic Stand (Large)",
      character: "那須乃つつじ",
      characterEn: "Tsutsuji Nasuno",
      spotName: "高野山真言宗 高福寺 / 各提携店舗",
      spotNameEn: "Kofukuji Temple / All Partner Spots",
      price: 1300,
      wholesalePrice: 1000,
      size: "3 × 120 × 70 mm",
      category: "アクリル製",
      categoryEn: "Acrylic Goods",
      categoryKey: "acrylic",
      image: "../assets/nasuno-tsutsuji.png",
      isNew: true,
      stockStatus: "好評販売中",
      stockStatusEn: "In Stock",
      description: "高さ120mmの大型プレミアムアクリルスタンド。店頭の等身大パネルをお部屋で楽しめるファンのマストアイテム（3×120×70mm）。",
      descriptionEn: "Premium 120mm large acrylic stand recreating the life-sized shrine standee in your room (3x120x70mm)."
    },

    // --- 4. ご縁印 (2種) ---
    {
      id: "goen-in-washi",
      name: "ご縁印 和紙",
      nameEn: "Goen Stamp Seal (Japanese Washi)",
      character: "3人集合 / 各守護ガール",
      characterEn: "All Characters",
      spotName: "各提携社寺・ホテル・観光施設",
      spotNameEn: "All Partner Shrines, Temples & Hotels",
      price: 500,
      wholesalePrice: 200,
      size: "和紙特製サイズ",
      category: "ご縁印",
      categoryEn: "Goen Seals",
      categoryKey: "seal",
      image: "../assets/nasuno-tsutsuji.png",
      isNew: true,
      stockStatus: "好評販売中",
      stockStatusEn: "In Stock",
      description: "伝統の和紙に金箔・ご縁印影をあしらった格式ある公式ご縁印。ご縁帳に大切に保管し、旅の思い出を刻みます。",
      descriptionEn: "Traditional Japanese Washi paper pilgrimage seal decorated with gold accents and sacred stamps."
    },
    {
      id: "skeleton",
      name: "ご縁印 スケルトン",
      nameEn: "Goen Stamp Seal (Clear Skeleton)",
      character: "3人集合 / 各守護ガール",
      characterEn: "All Characters",
      spotName: "各提携社寺・ホテル・観光施設",
      spotNameEn: "All Partner Shrines, Temples & Hotels",
      price: 600,
      wholesalePrice: 250,
      size: "クリア特製サイズ",
      category: "ご縁印",
      categoryEn: "Goen Seals",
      categoryKey: "seal",
      image: "../assets/karino-milk.png",
      isNew: true,
      stockStatus: "好評販売中",
      stockStatusEn: "In Stock",
      description: "透け感が美しい透明クリアスケルトン仕様のご縁印。現地の空や風景にかざしてSNS映えする記念写真が撮影できます。",
      descriptionEn: "Modern clear transparent seal. Hold it up against skies and scenery for creative pilgrimage photos."
    }
  ],
  collabs: [
    {
      id: "c1",
      title: "塩原温泉郷 ご縁めぐり宿泊プラン",
      titleEn: "Shiobara Onsen Sacred Goen Stay Plan",
      character: "狩野みるく",
      characterEn: "Milk Karino",
      spotName: "那須ミッドシティホテル",
      spotNameEn: "Nasu Mid-City Hotel",
      image: "../assets/karino-milk.png",
      isNew: true,
      description: "宿泊者限定の「狩野みるく 特製手ぬぐい＆限定ボイスカード」がもらえるスペシャル宿泊プランです。",
      descriptionEn: "Special accommodation package including exclusive Milk Karino Japanese hand towel and special voice message card."
    },
    {
      id: "c2",
      title: "九尾伝説カフェスイーツ コラボセット",
      titleEn: "Nine-Tailed Fox Sweets Cafe Set",
      character: "那須乃つつじ",
      characterEn: "Tsutsuji Nasuno",
      spotName: "高野山真言宗 高福寺",
      spotNameEn: "Kofukuji Temple",
      image: "../assets/nasuno-tsutsuji.png",
      isNew: true,
      description: "つつじちゃんの大好物チーズケーキとオリジナル木製コースターがセットになった限定カフェメニュー。",
      descriptionEn: "Limited cafe set featuring Tsutsuji's favorite Nasu cheesecake with a collectible wooden engraved coaster."
    },
    {
      id: "c3",
      title: "那須与一の郷 名物鮎塩焼き＆ご縁米キャンペーン",
      titleEn: "Samurai Heritage Sweetfish & Goen Rice Campaign",
      character: "大俵ちか",
      characterEn: "Chika Otawara",
      spotName: "光丸山法輪寺",
      spotNameEn: "Mitsumaruyama Horinji Temple",
      image: "../assets/otawara-chika.png",
      isNew: true,
      description: "レストランでお食事または特産品購入で、大俵ちか限定オリジナルステッカーをプレゼント！",
      descriptionEn: "Receive an exclusive Chika Otawara vinyl sticker when dining or purchasing local specialty rice and fish!"
    }
  ]
};

// Bilingual UI Text Dictionary for Portal
const PORTAL_I18N = {
  ja: {
    // Header & Nav
    announcementBadge: "新規入会特典",
    announcementText: "今なら無料会員登録で<strong>即時100pt ＆ 推しガールデジタル会員証</strong>をプレゼント中！",
    announcementLink: "10秒で無料登録する →",
    portalTitle: "ご縁ガール ポータル",
    portalTagline: "人とご縁で、日本を豊かに。公式巡礼ポータル",
    navBenefits: "会員特典",
    navRewards: "特典カタログ",
    navCharacters: "キャラクター",
    navPanels: "設置パネル",
    navGoods: "限定グッズ",
    navPlans: "料金プラン",
    navJoinBtn: "🎁 無料会員登録 (0円)",
    navMemberBtn: "会員マイページ ↗",
    breadcrumbHome: "ホーム（企業・店舗向けLP）",
    breadcrumbTop: "情報ポータル TOP",

    // Hero
    heroTag: "✿ 公式ファン支援・聖地巡礼サービス",
    heroHeading: "地域をめぐって、<br><span>推しとご縁</span>を結ぼう。",
    heroDesc: "栃木県の那須町・那須塩原市・大田原市をはじめ、全国の寺社や名所・老舗店舗に広がる「ご縁ガール」の世界。<br>現地に設置された等身大パネルで<strong>GPSチェックイン</strong>してポイント獲得！<br>集めたポイントで<strong>限定ボイスや特製壁紙</strong>を解放し、あなただけの巡礼スタンプ帳を完成させよう。",
    heroJoinBtn: "🎁 今すぐ無料で会員証を発行する (100pt進呈)",
    heroBenefitsBtn: "🔍 無料会員でできること",
    passPreviewTitle: "🎴 デジタル会員証プレビュー",
    passOwnerDefault: "ご縁巡礼者 様",
    passPtsLabel: "HOLDING POINTS",
    passOshiLabel: "推し: ",
    passBalloonTitle: "無料登録でこの会員証がすぐ届く！",
    passBalloonDesc: "推しガールを選ぶと会員証のテーマ色が変化します。",

    // Quick Search
    searchSpotTitle: "設置スポットから探す",
    searchSpotDesc: "那須町・那須塩原市・大田原市の設置店舗",
    searchCharTitle: "キャラクターから探す",
    searchCharDesc: "つつじ・みるく・ちかのプロフィールとボイス",
    searchGoodsTitle: "取扱グッズから探す",
    searchGoodsDesc: "御朱印カード・アクスタ・限定アイテム",

    // 5 Key Experiences
    expTitle: "ご縁ガール無料会員で広がる 5つの体験",
    expSubtitle: "スマホ1つでいつものお出かけ・観光がドラマチックな聖地巡礼に変わる",
    exp1Title: "推し色に染まる<br>デジタル会員証",
    exp1Desc: "登録するだけで専用のファンIDが即時発行。つつじ・みるく・ちかの中から推しガールを選ぶと、会員証が推しカラーに美しく染まります。",
    exp1Tag: "ずっと無料発行",
    exp2Title: "等身大パネルで<br>GPSチェックイン",
    exp2Desc: "提携スポットでマイページを開いてチェックイン！初回訪問で100pt、同一地域3施設制覇でボーナス+100ptが手に入ります。",
    exp2Tag: "初回訪問 100pt獲得",
    exp3Title: "限定ボイス＆特製壁紙を<br>即時アンロック",
    exp3Desc: "貯めたポイントはシークレット甘味ボイスや限定壁紙といつでも交換可能。入会特典の100ptを使えば、登録直後に最初の特典を楽しめます。",
    exp3Tag: "40pt〜で交換可能",
    exp4Title: "限定グッズの<br>現地お取り置き予約",
    exp4Desc: "「せっかく現地に行ったのに売り切れ…」を防ぐため、対象グッズをマイページから事前予約可能（応援会員機能）。確実に思い出をお持ち帰りいただけます。",
    exp4Tag: "引換コード即時発行",
    exp5Title: "旅の写真共有 ＆<br>新企画ファン投票",
    exp5Desc: "パネルと撮った思い出写真を全国のファンと共有！さらに新グッズやコラボ企画を決めるファン投票に参加して、地域を一緒に盛り上げましょう。",
    exp5Tag: "コミュニティ参加",
    expJoinCta: "🌸 10秒で無料会員登録して始める（0円）",

    // Rewards
    rewardsTitle: "貯まる！もらえる！限定特典カタログ",
    rewardsSubtitle: "現地チェックインや入会で手に入るポイントで交換できる豪華デジタル＆リアル特典",
    rewardsIntro: "✨ <strong>新規入会キャンペーン特典:</strong> 今なら無料登録するだけで <strong>100pt</strong> がすぐに付与されます！",
    rewardsIntroBadge: "登録直後にボイスや壁紙と交換OK！",
    rewardsCta: "🎁 無料登録して100ptを受け取る →",

    // Section Titles
    charSectionTitle: "地域の守護少女たち",
    charSectionSubtitle: "ボイスボタンでメッセージが再生されます（会員になると限定ボイスが解放されます）",
    panelSectionTitle: "新着パネル一覧（チェックイン対象スポット）",
    panelSectionSubtitle: "現地に行くとGPSチェックインで初回100ptを獲得できます！",
    goodsSectionTitle: "新着グッズ一覧（コレクション＆現地受取予約）",
    goodsSectionSubtitle: "現地限定アイテムをマイページで「欲しい／持っている」コレクション管理できます",
    collabSectionTitle: "新着コラボ・宿泊プラン一覧",
    collabSectionSubtitle: "地域店舗・宿泊施設との特別タイアップ",

    // Plans
    plansTitle: "選べる3つの会員プラン",
    plansSubtitle: "まずは完全無料のフリー会員でOK！あなたの推し活スタイルに合わせて選べます",
    planFreeTitle: "無料会員",
    planFreeBadge: "まずはここから！",
    planFreePrice: "¥0",
    planFreePriceUnit: "/ ずっと無料",
    planFreeDesc: "無料で好きになり、現地で思い出とコレクションが増える基本プラン",
    planFreeCta: "🎁 無料で今すぐ登録する",
    portalPlanFreeF1: "推し色デジタル会員証の発行",
    portalPlanFreeF2: "現地GPSパネルチェックイン (初回100pt)",
    portalPlanFreeF3: "ポイント台帳での履歴・残高管理",
    portalPlanFreeF4: "ポイント特典交換 (限定ボイス・壁紙)",
    portalPlanFreeF5: "ご縁巡礼デジタルスタンプ帳",
    portalPlanFreeF6: "旅の写真投稿コミュニティ",
    portalPlanFreeF7: "新規入会特典 100pt 付与",

    planSupporterTitle: "応援会員",
    planSupporterPrice: "¥480",
    planSupporterPriceUnit: "/ 月 (税込)",
    planSupporterDesc: "現地巡礼やコレクションをさらに深く楽しみたいファンのためのプラン",
    planSupporterCta: "マイページで詳細を見る",
    portalPlanSupporterF1: "無料会員のすべての機能",
    portalPlanSupporterF2: "対象グッズの現地お取り置き・受取予約",
    portalPlanSupporterF3: "毎月限定の推しガール撮り下ろしボイス",
    portalPlanSupporterF4: "会員限定特製高画質スマートフォン壁紙",
    portalPlanSupporterF5: "提携店舗での会員限定プチ特典",
    portalPlanSupporterF6: "月額480円（いつでも解約可能）",

    planCocreateTitle: "共創会員",
    planCocreatePrice: "¥980",
    planCocreatePriceUnit: "/ 月 (税込)",
    planCocreateDesc: "新企画や新グッズの開発に直接投票・参加できるプレミアムプラン",
    planCocreateCta: "マイページで詳細を見る",
    portalPlanCocreateF1: "応援会員のすべての特典",
    portalPlanCocreateF2: "新企画・公式グッズ化のファン投票権",
    portalPlanCocreateF3: "四半期ごとのオンライン企画交流会参加権",
    portalPlanCocreateF4: "開発裏話・キャラクター制作秘話レポート",
    portalPlanCocreateF5: "限定プレミアム称号の付与",
    portalPlanCocreateF6: "月額980円（いつでも解約可能）",

    // Bottom CTA
    bottomTag: "JOIN THE JOURNEY",
    bottomTitle: "スマホ片手に、<br>新しいご縁の巡礼旅へ出かけよう。",
    bottomDesc: "無料登録はわずか10秒。面倒な入力なしですぐにあなただけのデジタル会員証を発行！<br>今なら新規登録で<strong>100ptをプレゼント</strong>。登録直後に最初の限定ボイスをアンロックできます。",
    bottomJoinBtn: "🎁 10秒で無料会員証を発行する (100pt進呈)",
    bottomLoginBtn: "既に会員の方（ログイン / マイページへ）",

    // Footer
    footerLp: "企業・店舗向けトップページ",
    footerJoin: "ファン無料会員登録",
    footerMember: "会員ダッシュボード",
    footerPrivacy: "プライバシーポリシー",
    footerTokusho: "特定商取引法に基づく表記",
    footerAdmin: "運営管理コンソール",

    // Card Badges & Actions
    voiceSampleBtn: "🔊 公式ボイス試聴",
    issuePassBtn: "🎁 推し会員証を発行",
    checkinBadge: "📍 チェックイン +100pt",
    checkinBonusNote: "✨ 現地チェックインで初回100pt進呈！",
    reserveBadge: "🎫 受取予約対象",
    reserveNote: "🛍️ 応援会員なら現地お取り置き可能",
    collabBadge: "コラボ企画",
    dtBirthday: "誕生日",
    dtHobby: "趣味",
    dtSpecialty: "特技",
    dtPersonality: "性格",
    dtSpots: "設置スポット",
    dtGoods: "限定グッズ",
    spotsUnit: "か所",
    goodsUnit: "種",
    taxIncluded: "(税込)"
  },
  en: {
    // Header & Nav
    announcementBadge: "Welcome Bonus",
    announcementText: "Join free now and get <strong>Instant 100pt & Digital Oshi Pass</strong>!",
    announcementLink: "Free Join in 10s →",
    portalTitle: "GOEN GIRL Portal",
    portalTagline: "Connecting travelers to sacred Japan. Official Pilgrimage Portal",
    navBenefits: "Benefits",
    navRewards: "Rewards",
    navCharacters: "Characters",
    navPanels: "Spot Standees",
    navGoods: "Goods",
    navPlans: "Plans",
    navJoinBtn: "🎁 Free Join (¥0)",
    navMemberBtn: "Member Pass ↗",
    breadcrumbHome: "Home (Business LP)",
    breadcrumbTop: "Information Portal TOP",

    // Hero
    heroTag: "✿ Official Fan Pilgrimage & Tourism Portal",
    heroHeading: "Journey Across Japan,<br><span>Connect with Your Oshi.</span>",
    heroDesc: "Explore the captivating world of 'Goen Girl' across Tochigi's Nasu, Nasushiobara, Otawara, and heritage spots nationwide.<br>Check in via <strong>GPS at life-sized standees</strong> to earn Goen points!<br>Unlock <strong>exclusive voices and wallpapers</strong> to complete your own digital pilgrimage stamp book.",
    heroJoinBtn: "🎁 Get Your Free Digital Pass Now (+100pt Bonus)",
    heroBenefitsBtn: "🔍 What You Can Do For Free",
    passPreviewTitle: "🎴 Digital Pass Preview",
    passOwnerDefault: "Goen Pilgrim",
    passPtsLabel: "HOLDING POINTS",
    passOshiLabel: "Oshi: ",
    passBalloonTitle: "Instantly yours with free registration!",
    passBalloonDesc: "Select your favorite girl to change the card theme color.",

    // Quick Search
    searchSpotTitle: "Find by Spot Standees",
    searchSpotDesc: "Temples, hotels & shops in Nasu, Nasushiobara, Otawara",
    searchCharTitle: "Meet the Characters",
    searchCharDesc: "Profiles and voice samples of Tsutsuji, Milk & Chika",
    searchGoodsTitle: "Explore Regional Goods",
    searchGoodsDesc: "Stamp cards, acrylic stands & exclusive local items",

    // 5 Key Experiences
    expTitle: "5 Wonderful Experiences for Goen Free Members",
    expSubtitle: "Transform ordinary sightseeing into a memorable, interactive pilgrimage right from your smartphone",
    exp1Title: "Customized Color<br>Digital Member Pass",
    exp1Desc: "Instantly receive your official fan ID upon free sign-up. Select Tsutsuji, Milk, or Chika to style your digital pass with her signature colors.",
    exp1Tag: "Always Free",
    exp2Title: "Life-Sized Standee<br>GPS Check-In",
    exp2Desc: "Open your pass at partner locations to check in! Receive 100pt on your first visit, plus a +100pt bonus when completing 3 spots in the same region.",
    exp2Tag: "First Visit: +100pt",
    exp3Title: "Exclusive Voices &<br>Special Wallpapers",
    exp3Desc: "Redeem your earned points for secret sweet voice lines and high-res wallpapers. Use your initial 100pt bonus right away!",
    exp3Tag: "Available from 40pt",
    exp4Title: "On-Site Pickup<br>Reservation for Goods",
    exp4Desc: "Never worry about sold-out items. Reserve exclusive character goods in advance and pick them up directly at the spot (Supporter feature).",
    exp4Tag: "Instant Voucher Code",
    exp5Title: "Photo Sharing &<br>Fan Creation Votes",
    exp5Desc: "Share your pilgrimage photos with fellow fans nationwide! Participate in community votes to decide future merchandise and collaborations.",
    exp5Tag: "Community Access",
    expJoinCta: "🌸 Join Free in 10 Seconds (¥0)",

    // Rewards
    rewardsTitle: "Earn & Redeem! Exclusive Rewards Catalog",
    rewardsSubtitle: "Exciting digital voices and authentic regional gifts redeemable with check-in points",
    rewardsIntro: "✨ <strong>New Member Campaign:</strong> Register for free today and get <strong>100pt</strong> credited to your pass immediately!",
    rewardsIntroBadge: "Redeem voices & wallpapers immediately!",
    rewardsCta: "🎁 Register Free & Claim 100pt →",

    // Section Titles
    charSectionTitle: "Regional Guardian Girls",
    charSectionSubtitle: "Click the voice buttons to hear their greetings (Exclusive voices unlock for members)",
    panelSectionTitle: "Spot Standees (Check-In Locations)",
    panelSectionSubtitle: "Visit on-site to GPS check in and earn an instant 100pt bonus!",
    goodsSectionTitle: "Regional Goods (Collection & Pickup)",
    goodsSectionSubtitle: "Manage your 'Wanted' and 'Owned' collections directly in your member dashboard",
    collabSectionTitle: "Collaborations & Special Stay Plans",
    collabSectionSubtitle: "Special tie-ups with regional hotels, historic temples, and scenic spots",

    // Plans
    plansTitle: "Choose Your Membership Plan",
    plansSubtitle: "Start completely free! Upgrade anytime according to your travel and fan style",
    planFreeTitle: "Free Member",
    planFreeBadge: "Start Here!",
    planFreePrice: "¥0",
    planFreePriceUnit: "/ Always Free",
    planFreeDesc: "The essential plan to fall in love with regions, collect stamps, and grow your travel memories",
    planFreeCta: "🎁 Join Free Now",
    portalPlanFreeF1: "Digital Member Pass issuance with favorite colors",
    portalPlanFreeF2: "On-site GPS Check-in (100pt initial bonus)",
    portalPlanFreeF3: "Points ledger history & balance management",
    portalPlanFreeF4: "Points redemption (Exclusive voices & wallpapers)",
    portalPlanFreeF5: "Sacred pilgrimage digital stamp book",
    portalPlanFreeF6: "Photo-sharing travel community",
    portalPlanFreeF7: "Welcome bonus: 100pt included immediately",

    planSupporterTitle: "Supporter Plan",
    planSupporterPrice: "¥480",
    planSupporterPriceUnit: "/ Month (tax incl.)",
    planSupporterDesc: "For fans who want deeper pilgrimage experiences and guaranteed goods reservation",
    planSupporterCta: "View Details in Dashboard",
    portalPlanSupporterF1: "All Free Member features included",
    portalPlanSupporterF2: "On-site reservation & hold for exclusive merchandise",
    portalPlanSupporterF3: "Monthly newly recorded voice clips of your idol",
    portalPlanSupporterF4: "High-resolution exclusive smartphone wallpapers",
    portalPlanSupporterF5: "Special member perks at partner stores",
    portalPlanSupporterF6: "¥480 / month (Cancel anytime)",

    planCocreateTitle: "Co-Creation Plan",
    planCocreatePrice: "¥980",
    planCocreatePriceUnit: "/ Month (tax incl.)",
    planCocreateDesc: "Premium plan offering voting rights on new merchandise and quarterly creator meetings",
    planCocreateCta: "View Details in Dashboard",
    portalPlanCocreateF1: "All Supporter Plan perks included",
    portalPlanCocreateF2: "Voting rights on new goods & regional projects",
    portalPlanCocreateF3: "Quarterly online creator meetups",
    portalPlanCocreateF4: "Behind-the-scenes character development reports",
    portalPlanCocreateF5: "Exclusive premium title & badges",
    portalPlanCocreateF6: "¥980 / month (Cancel anytime)",

    // Bottom CTA
    bottomTag: "JOIN THE JOURNEY",
    bottomTitle: "Hold Your Smartphone,<br>Begin a Sacred Journey of Connections.",
    bottomDesc: "Sign up takes only 10 seconds. No complex registration needed—instantly receive your digital pass!<br>Receive <strong>100pt instantly</strong> to unlock your first exclusive character voice.",
    bottomJoinBtn: "🎁 Issue Free Digital Pass in 10s (+100pt)",
    bottomLoginBtn: "Already a Member? (Log In / Dashboard)",

    // Footer
    footerLp: "For Businesses & Partners (LP)",
    footerJoin: "Free Fan Sign-Up",
    footerMember: "Member Dashboard",
    footerPrivacy: "Privacy Policy",
    footerTokusho: "Commercial Disclosure",
    footerAdmin: "Management Console",

    // Card Badges & Actions
    voiceSampleBtn: "🔊 Listen to Voice",
    issuePassBtn: "🎁 Issue Oshi Pass",
    checkinBadge: "📍 Check-In +100pt",
    checkinBonusNote: "✨ 100pt Bonus on First Visit!",
    reserveBadge: "🎫 Pickup Available",
    reserveNote: "🛍️ Reserve & hold at spot (Supporters)",
    collabBadge: "Collab Feature",
    dtBirthday: "Birthday",
    dtHobby: "Hobbies",
    dtSpecialty: "Skills",
    dtPersonality: "Personality",
    dtSpots: "Locations",
    dtGoods: "Goods",
    spotsUnit: "spots",
    goodsUnit: "items",
    taxIncluded: "(tax incl.)"
  }
};

// Language detection and state management
let currentLang = "ja";

function detectLanguage() {
  const saved = localStorage.getItem("goen_lang");
  if (saved === "ja" || saved === "en") return saved;
  const browserLang = (navigator.languages && navigator.languages.length > 0)
    ? navigator.languages[0]
    : (navigator.language || navigator.userLanguage || "");
  return browserLang.toLowerCase().startsWith("ja") ? "ja" : "en";
}

function setLanguage(lang) {
  currentLang = (lang === "en") ? "en" : "ja";
  localStorage.setItem("goen_lang", currentLang);
  document.documentElement.lang = currentLang;

  // Update switcher button active state
  document.querySelectorAll(".lang-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.lang === currentLang);
  });

  // Apply static translations
  applyStaticTranslations();

  // Re-render dynamic lists
  renderCharacters();
  renderPanels();
  renderGoods();
  renderCollabs();
  updateDigitalPassLabels();
}

function applyStaticTranslations() {
  const t = PORTAL_I18N[currentLang];
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const key = el.getAttribute("data-i18n");
    if (t[key] !== undefined) {
      el.innerHTML = t[key];
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  currentLang = detectLanguage();
  document.documentElement.lang = currentLang;

  // Initialize Language Switcher Buttons
  const switcherContainer = document.getElementById("lang-switcher");
  if (switcherContainer) {
    switcherContainer.addEventListener("click", (e) => {
      const btn = e.target.closest(".lang-btn");
      if (btn && btn.dataset.lang) {
        setLanguage(btn.dataset.lang);
      }
    });
  }

  // Initial Render with detected language
  setLanguage(currentLang);
  setupModal();
  initDigitalPassPreview();
});

// Digital Pass Preview Interactive Switcher
function initDigitalPassPreview() {
  const tabsContainer = document.getElementById("pass-char-tabs");
  const card = document.getElementById("mini-pass-card");
  const avatar = document.getElementById("mini-pass-avatar");
  const favGirlLabel = document.getElementById("mini-pass-fav-girl");
  const titleBadge = document.getElementById("mini-pass-title-badge");

  if (!tabsContainer || !card) return;

  const charThemes = {
    tsutsuji: {
      themeClass: "theme-tsutsuji",
      name: currentLang === "en" ? "Tsutsuji Nasuno" : "那須乃つつじ",
      image: "../assets/nasuno-tsutsuji.png",
      title: currentLang === "en" ? "🏅 First Connection" : "🏅 初めてのご縁"
    },
    milk: {
      themeClass: "theme-milk",
      name: currentLang === "en" ? "Milk Karino" : "狩野みるく",
      image: "../assets/karino-milk.png",
      title: currentLang === "en" ? "🏅 Regional Connection" : "🏅 地域のご縁"
    },
    chika: {
      themeClass: "theme-chika",
      name: currentLang === "en" ? "Chika Otawara" : "大俵ちか",
      image: "../assets/otawara-chika.png",
      title: currentLang === "en" ? "🏅 Journey Connection" : "🏅 旅するご縁"
    }
  };

  tabsContainer.addEventListener("click", (e) => {
    const btn = e.target.closest(".char-tab-btn");
    if (!btn) return;

    const charKey = btn.dataset.char;
    const config = charThemes[charKey];
    if (!config) return;

    tabsContainer.querySelectorAll(".char-tab-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");

    card.classList.remove("theme-tsutsuji", "theme-milk", "theme-chika");
    card.classList.add(config.themeClass);

    if (avatar) avatar.src = config.image;
    if (favGirlLabel) favGirlLabel.textContent = config.name;
    if (titleBadge) titleBadge.textContent = config.title;
  });
}

function updateDigitalPassLabels() {
  const activeTab = document.querySelector(".char-tab-btn.active");
  const charKey = activeTab ? activeTab.dataset.char : "tsutsuji";
  const favGirlLabel = document.getElementById("mini-pass-fav-girl");
  const titleBadge = document.getElementById("mini-pass-title-badge");
  const ownerLabel = document.getElementById("mini-pass-owner-name");

  if (ownerLabel) {
    ownerLabel.textContent = currentLang === "en" ? "Goen Pilgrim" : "ご縁巡礼者 様";
  }

  const nameMap = {
    tsutsuji: currentLang === "en" ? "Tsutsuji Nasuno" : "那須乃つつじ",
    milk: currentLang === "en" ? "Milk Karino" : "狩野みるく",
    chika: currentLang === "en" ? "Chika Otawara" : "大俵ちか"
  };
  const titleMap = {
    tsutsuji: currentLang === "en" ? "🏅 First Connection" : "🏅 初めてのご縁",
    milk: currentLang === "en" ? "🏅 Regional Connection" : "🏅 地域のご縁",
    chika: currentLang === "en" ? "🏅 Journey Connection" : "🏅 旅するご縁"
  };

  if (favGirlLabel) favGirlLabel.textContent = nameMap[charKey] || nameMap.tsutsuji;
  if (titleBadge) titleBadge.textContent = titleMap[charKey] || titleMap.tsutsuji;
}

function renderCharacters() {
  const container = document.getElementById("char-container");
  if (!container) return;
  const isEn = currentLang === "en";
  const t = PORTAL_I18N[currentLang];

  container.innerHTML = PORTAL_DATA.characters.map(c => `
    <article class="char-card">
      <div class="char-card-header">
        <img src="${c.image}" alt="${isEn ? c.nameEn : c.name}" class="char-avatar">
        <div>
          <span class="char-region">${isEn ? c.regionEn : c.region}</span>
          <h3 class="char-name">${isEn ? c.nameEn : c.name}</h3>
        </div>
      </div>
      <div class="char-card-body">
        <p class="char-bio">${isEn ? c.leadEn : c.lead}</p>
        <dl class="char-profile-list">
          <dt>${t.dtBirthday}</dt><dd>${isEn ? c.birthdayEn : c.birthday}</dd>
          <dt>${t.dtHobby}</dt><dd>${isEn ? c.hobbyEn : c.hobby}</dd>
          <dt>${t.dtSpecialty}</dt><dd>${isEn ? c.specialtyEn : c.specialty}</dd>
          <dt>${t.dtPersonality}</dt><dd>${isEn ? c.personalityEn : c.personality}</dd>
          <dt>${t.dtSpots}</dt><dd><strong>${c.spotsCount} ${t.spotsUnit}</strong></dd>
          <dt>${t.dtGoods}</dt><dd><strong>${c.goodsCount} ${t.goodsUnit}</strong></dd>
        </dl>
        <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px;">
          <button class="voice-sample-btn" style="flex: 1; min-width: 140px;" onclick="playVoiceSample('${isEn ? c.nameEn : c.name}', '${(isEn ? c.voiceTextEn : c.voiceText).replace(/'/g, "\\'")}', '${isEn ? 'en-US' : 'ja-JP'}')">
            <span>🔊</span> ${t.voiceSampleBtn}
          </button>
          <a href="../join/" class="voice-sample-btn" style="flex: 1; min-width: 140px; background: #fff0f5; border-color: #f28baf; color: #c72c5b; text-decoration: none; display: flex; align-items: center; justify-content: center;">
            <span>🎁</span> ${t.issuePassBtn}
          </a>
        </div>
      </div>
    </article>
  `).join("");
}

function renderPanels() {
  const container = document.getElementById("panel-container");
  if (!container) return;
  const isEn = currentLang === "en";
  const t = PORTAL_I18N[currentLang];

  container.innerHTML = PORTAL_DATA.panels.map(p => `
    <div class="poka-card" onclick="openDetailModal('panel', '${p.id}')">
      <div class="poka-card-img-wrap">
        <img src="${p.image}" alt="${isEn ? p.titleEn : p.title}" class="poka-card-img">
        <span class="poka-badge-points">${t.checkinBadge}</span>
        ${p.isNew ? '<span class="poka-badge-new">NEW</span>' : ''}
        <span class="poka-badge-category">${isEn ? p.categoryEn : p.category}</span>
      </div>
      <div class="poka-card-body">
        <p class="poka-card-character">${isEn ? p.characterEn : p.character}</p>
        <h3 class="poka-card-title">${isEn ? p.titleEn : p.title}</h3>
        <p class="poka-card-spot">📍 ${isEn ? p.spotNameEn : p.spotName}</p>
        <div style="margin-top: 8px; font-size: 11px; color: #059669; font-weight: 700;">
          ${t.checkinBonusNote}
        </div>
      </div>
    </div>
  `).join("");
}

let currentGoodsCategory = "all";

function filterGoodsByCategory(catKey) {
  currentGoodsCategory = catKey;
  // ボタンのアクティブ状態更新
  const buttons = document.querySelectorAll(".goods-cat-btn");
  buttons.forEach(btn => {
    if (btn.dataset.category === catKey) {
      btn.classList.add("active");
    } else {
      btn.classList.remove("active");
    }
  });
  renderGoods();
}

function renderGoods() {
  const container = document.getElementById("goods-container");
  if (!container) return;
  const isEn = currentLang === "en";
  const t = PORTAL_I18N[currentLang];

  const filteredGoods = currentGoodsCategory === "all" 
    ? PORTAL_DATA.goods 
    : PORTAL_DATA.goods.filter(g => g.categoryKey === currentGoodsCategory);

  container.innerHTML = filteredGoods.map(g => `
    <div class="poka-card" onclick="openDetailModal('goods', '${g.id}')">
      <div class="poka-card-img-wrap">
        <img src="${g.image}" alt="${isEn ? g.nameEn : g.name}" class="poka-card-img">
        <span class="poka-badge-reserve">${t.reserveBadge}</span>
        ${g.isNew ? '<span class="poka-badge-new">NEW</span>' : ''}
        <span class="poka-badge-category">${isEn ? g.categoryEn : g.category}</span>
      </div>
      <div class="poka-card-body">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
          <p class="poka-card-character" style="margin: 0;">${isEn ? g.characterEn : g.character}</p>
          <span style="font-size: 10px; background: #f1f5f9; color: #475569; padding: 2px 6px; border-radius: 4px; font-weight: 600;">📏 ${g.size}</span>
        </div>
        <h3 class="poka-card-title">${isEn ? g.nameEn : g.name}</h3>
        <p class="poka-card-spot">🏬 ${isEn ? g.spotNameEn : g.spotName}</p>
        <div style="display: flex; align-items: baseline; gap: 6px; margin-top: 4px;">
          <p class="poka-card-price" style="margin: 0;">¥${g.price.toLocaleString()} <small>${t.taxIncluded}</small></p>
          ${g.note ? `<span style="font-size: 10px; color: #b45309; font-weight: 700;">(${isEn ? (g.noteEn || g.note) : g.note})</span>` : ''}
        </div>
        <div style="margin-top: 6px; font-size: 11px; color: #2563eb; font-weight: 700;">
          ${t.reserveNote}
        </div>
      </div>
    </div>
  `).join("");
}

function renderCollabs() {
  const container = document.getElementById("collab-container");
  if (!container) return;
  const isEn = currentLang === "en";
  const t = PORTAL_I18N[currentLang];

  container.innerHTML = PORTAL_DATA.collabs.map(c => `
    <div class="poka-card" onclick="openDetailModal('collab', '${c.id}')">
      <div class="poka-card-img-wrap">
        <img src="${c.image}" alt="${isEn ? c.titleEn : c.title}" class="poka-card-img">
        ${c.isNew ? '<span class="poka-badge-new">NEW</span>' : ''}
        <span class="poka-badge-category">${t.collabBadge}</span>
      </div>
      <div class="poka-card-body">
        <p class="poka-card-character">${isEn ? c.characterEn : c.character}</p>
        <h3 class="poka-card-title">${isEn ? c.titleEn : c.title}</h3>
        <p class="poka-card-spot">🏨 ${isEn ? c.spotNameEn : c.spotName}</p>
      </div>
    </div>
  `).join("");
}

// Voice synthesis with bilingual speech
function playVoiceSample(name, text, langCode = 'ja-JP') {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = langCode;
    utterance.pitch = 1.35;
    utterance.rate = 1.05;

    const voices = window.speechSynthesis.getVoices();
    if (langCode.startsWith('ja')) {
      const jaVoice = voices.find(v => v.lang.includes("ja") && (v.name.includes("Kyoko") || v.name.includes("Nanami") || v.name.includes("Female") || v.name.includes("Microsoft Ichiro") || v.name.includes("Microsoft Haruka")));
      if (jaVoice) utterance.voice = jaVoice;
    } else {
      const enVoice = voices.find(v => v.lang.includes("en") && (v.name.includes("Samantha") || v.name.includes("Victoria") || v.name.includes("Female") || v.name.includes("Google US English") || v.name.includes("Microsoft Zira")));
      if (enVoice) utterance.voice = enVoice;
    }

    window.speechSynthesis.speak(utterance);
  }
  const title = currentLang === 'en' ? `[${name}'s Official Voice Message]` : `【${name}の公式ボイスメッセージ】`;
  alert(`${title}\n"${text}"`);
}

// Modal handling
function setupModal() {
  const modal = document.getElementById("detail-modal");
  const closeBtn = document.getElementById("detail-modal-close");
  if (closeBtn && modal) {
    closeBtn.onclick = () => modal.classList.remove("open");
    modal.onclick = (e) => {
      if (e.target === modal) modal.classList.remove("open");
    };
  }
}

function openDetailModal(type, id) {
  const modal = document.getElementById("detail-modal");
  const content = document.getElementById("detail-modal-content");
  if (!modal || !content) return;
  const isEn = currentLang === "en";

  let item;
  if (type === "panel") item = PORTAL_DATA.panels.find(p => p.id === id);
  else if (type === "goods") item = PORTAL_DATA.goods.find(g => g.id === id);
  else if (type === "collab") item = PORTAL_DATA.collabs.find(c => c.id === id);

  if (!item) return;

  const title = isEn ? (item.titleEn || item.nameEn) : (item.title || item.name);
  const character = isEn ? (item.characterEn || item.character) : item.character;
  const spot = isEn ? (item.spotNameEn || item.spotName) : item.spotName;
  const desc = isEn ? (item.descriptionEn || item.description || "") : (item.description || "");
  const addr = isEn ? (item.addressEn || item.address || "") : (item.address || "");

  if (type === "goods") {
    content.innerHTML = `
      <div style="display: flex; gap: 20px; flex-wrap: wrap;">
        <img src="${item.image}" alt="${title}" style="max-width: 140px; border-radius: 12px; background: #fdfbf7; border: 1px solid #e6e1eb; object-fit: contain;">
        <div style="flex: 1; min-width: 220px;">
          <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 6px;">
            <span style="font-size: 11px; color: #564a7e; font-weight: 700; background: #f0ecf8; padding: 2px 8px; border-radius: 999px;">
              ${character}
            </span>
            <span style="font-size: 11px; color: #0284c7; font-weight: 700; background: #e0f2fe; padding: 2px 8px; border-radius: 999px;">
              ${isEn ? item.categoryEn : item.category}
            </span>
          </div>
          <h3 style="font-size: 18px; margin-bottom: 8px; color: #2c2836;">${title}</h3>
          <p style="font-size: 13px; color: #564a7e; font-weight: 700; margin-bottom: 4px;">📍 ${spot}</p>
          
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; margin: 10px 0; font-size: 12px; display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
            <div>
              <span style="color: #64748b; font-size: 11px;">希望小売価格:</span><br>
              <strong style="font-size: 15px; color: #b01b4c;">¥${item.price.toLocaleString()}</strong> <small style="font-size: 10px; color: #64748b;">(税込)</small>
            </div>
            <div>
              <span style="color: #64748b; font-size: 11px;">サイズ:</span><br>
              <strong style="color: #1e293b;">${item.size}</strong>
            </div>
            ${item.note ? `
              <div style="grid-column: 1 / -1; color: #b45309; font-weight: 600; font-size: 11px;">
                ※ ${isEn ? (item.noteEn || item.note) : item.note}
              </div>
            ` : ''}
          </div>

          ${desc ? `<p style="font-size: 13px; line-height: 1.7; color: #4b4458; margin-bottom: 14px;">${desc}</p>` : ''}
          
          <div style="margin-top: 14px; display: flex; gap: 10px; flex-wrap: wrap;">
            <a href="../member/#goods" class="btn-hero-primary" style="font-size: 13px; padding: 8px 18px; text-decoration: none;">
              ${isEn ? "🎫 Reserve Pickup on MyPage" : "🎫 マイページで受取予約・コレクション"}
            </a>
            <a href="../join/" class="btn-hero-secondary" style="font-size: 13px; padding: 8px 14px; text-decoration: none;">
              ${isEn ? "Free Join" : "無料会員登録"}
            </a>
          </div>
        </div>
      </div>
    `;
  } else {
    content.innerHTML = `
      <div style="display: flex; gap: 20px; flex-wrap: wrap;">
        <img src="${item.image}" alt="${title}" style="max-width: 140px; border-radius: 12px; background: #fdfbf7; border: 1px solid #e6e1eb; object-fit: contain;">
        <div style="flex: 1; min-width: 200px;">
          <span style="display: inline-block; font-size: 11px; color: #564a7e; font-weight: 700; background: #f0ecf8; padding: 2px 8px; border-radius: 999px; margin-bottom: 6px;">
            ${character}
          </span>
          <h3 style="font-size: 18px; margin-bottom: 10px; color: #2c2836;">${title}</h3>
          <p style="font-size: 13px; color: #564a7e; font-weight: 700; margin-bottom: 6px;">📍 ${spot}</p>
          ${addr ? `<p style="font-size: 12px; color: #6f687d; margin-bottom: 12px;">${addr}</p>` : ''}
          ${desc ? `<p style="font-size: 13px; line-height: 1.7; color: #4b4458;">${desc}</p>` : ''}
          <div style="margin-top: 18px; display: flex; gap: 10px;">
            <a href="../join/" class="btn-hero-primary" style="font-size: 13px; padding: 8px 18px; text-decoration: none;">
              ${isEn ? "🎁 Free Join & Start Pilgrimage" : "🎁 無料登録して聖地巡礼を始める"}
            </a>
          </div>
        </div>
      </div>
    `;
  }

  modal.classList.add("open");
}

if (typeof window !== "undefined") {
  window.filterGoodsByCategory = filterGoodsByCategory;
}

