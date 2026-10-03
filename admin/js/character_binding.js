/**
 * ご縁ガール キャラクター・衣装バインディング（誤用防止）マネージャー
 * 要件：
 * 1. すべての動画に店舗専用衣装のキャラクターが必ず登場
 * 2. 地域ごとにキャラクター固定（那須塩原:狩野みるく、大田原:大俵ちか、那須町:那須乃つつじ）
 * 3. 店舗ごとに専用衣装をcharacter_bindingで完全固定
 * 4. 店舗担当者やAIがキャラクター・衣装を自由選択できない構造
 * 5. 不一致や未承認時は動画生成を即時停止
 */

const CHARACTER_MASTER = {
  "CHAR_MILK": {
    character_id: "CHAR_MILK",
    name: "狩野みるく",
    alias: "狩野みるく",
    region_id: "REG_NASUSHIOBARA",
    region_name: "那須塩原市",
    personality: "元気いっぱいで好奇心旺盛。地元の魅力を伝えるのが大好き。",
    first_person: "わたし",
    tone: "明るく親しみやすい語尾（〜だよ！〜してみてね！）",
    forbidden_terms: ["退屈", "なんにもない", "他県の方がいい"],
    base_image: "../assets/karino-milk.png",
    voice_id: "ja-JP-Neural2-B",
    active: true,
    version: 1
  },
  "CHAR_CHIKA": {
    character_id: "CHAR_CHIKA",
    name: "大俵ちか",
    region_id: "REG_OTAWARA",
    region_name: "大田原市",
    personality: "礼儀正しく誠実。歴史や武士道、ご当地の食文化に詳しい。",
    first_person: "わたくし",
    tone: "凛とした丁寧語（〜でございます、〜に挑戦いたしましょう！）",
    forbidden_terms: ["適当", "手抜き", "辛いのは苦手"],
    base_image: "../assets/otawara-chika.png",
    voice_id: "ja-JP-Neural2-C",
    active: true,
    version: 1
  },
  "CHAR_TSUTSUJI": {
    character_id: "CHAR_TSUTSUJI",
    name: "那須乃つつじ",
    region_id: "REG_NASUMACHI",
    region_name: "那須町",
    personality: "おっとり上品で癒やし系。温泉や豊かな自然、祈りの文化を愛する。",
    first_person: "わたくし",
    tone: "優しく柔らかな京都風お嬢様言葉（〜ですわ、〜にいらしてくださいね）",
    forbidden_terms: ["騒々しい", "せっかち", "無駄"],
    base_image: "../assets/nasuno-tsutsuji.png",
    voice_id: "ja-JP-Neural2-A",
    active: true,
    version: 1
  }
};

// 本番用衣装マスター（初期状態：店舗契約・衣装制作承認時に動的登録）
const COSTUME_MASTER = {};

// 本番用キャラクターバインディング台帳（初期状態：店舗申込・契約確定時に動的登録）
const CHARACTER_BINDINGS = {};

class CharacterBindingValidator {
  /**
   * store_id から承認済みの character_binding を厳格に取得
   */
  static getBinding(storeId) {
    const binding = CHARACTER_BINDINGS[storeId];
    if (!binding) {
      throw new Error(`🚨【セキュリティ警告】店舗 [${storeId}] に紐づく character_binding が存在しません。動画生成を停止します。`);
    }
    if (!binding.active) {
      throw new Error(`🚨【利用停止中】店舗 [${storeId}] の character_binding は無効化されています。`);
    }
    return binding;
  }

  /**
   * 生成リクエストパラメータが binding と完全に一致しているかを検査
   */
  static validateParams(params) {
    const { storeId, characterId, costumeId } = params;
    const binding = this.getBinding(storeId);

    if (binding.character_id !== characterId) {
      throw new Error(
        `🚨【キャラクター不一致】店舗 [${storeId}] の指定キャラクターは [${binding.character_id}] ですが、[${characterId}] が指定されました。動画生成を停止します。`
      );
    }

    if (binding.costume_id !== costumeId) {
      throw new Error(
        `🚨【専用衣装不一致】店舗 [${storeId}] の専用衣装は [${binding.costume_id}] ですが、[${costumeId}] が指定されました。動画生成を停止します。`
      );
    }

    const character = CHARACTER_MASTER[characterId];
    const costume = COSTUME_MASTER[costumeId];

    if (!character || !character.active) {
      throw new Error(`🚨 キャラクター [${characterId}] が無効または未登録です。`);
    }

    if (!costume || costume.approval_status !== "approved") {
      throw new Error(`🚨 衣装 [${costumeId}] が未承認です。承認済みの衣装のみ使用可能です。`);
    }

    return {
      valid: true,
      binding,
      character,
      costume
    };
  }
}

if (typeof window !== "undefined") {
  window.CHARACTER_MASTER = CHARACTER_MASTER;
  window.COSTUME_MASTER = COSTUME_MASTER;
  window.CHARACTER_BINDINGS = CHARACTER_BINDINGS;
  window.CharacterBindingValidator = CharacterBindingValidator;
}
