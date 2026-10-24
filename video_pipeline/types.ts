/**
 * ご縁ガール40秒動画 自動制作システム - 型定義
 */

export interface ShopInput {
  shopName: string;
  category: string;
  location: string;
  comment: string;
  story: string;
  features: string[];
  imageUrls: string[]; // 5〜10枚
  characterId: "karino-milk" | "nasuno-tsutsuji" | "otawara-chika";
}

export interface ScriptScene {
  sceneId: number;           // 1〜4
  title: string;             // テロップ見出し（例: "那須塩原駅 徒歩3分"）
  narration: string;         // ナレーション発話文（35〜45文字程度）
  targetImageIndex: number;  // 割り当てる店舗画像のインデックス
  characterPose: string;     // キャラクターのポーズ/表情指定 ("smile", "guide", "greeting" 等)
  characterPosition: "bottom-left" | "bottom-right" | "center";
}

export interface VideoScript {
  hookTitle: string;         // 冒頭2秒の強力なフック文字（12〜16文字）
  subHook?: string;          // サブフック文字
  scenes: ScriptScene[];     // 4シーン（合計40秒）
  caption: string;           // SNS投稿用キャプション
  hashtags: string[];        // ハッシュタグ一覧
}

export interface AudioSceneResult {
  sceneId: number;
  audioPath: string;
  durationSeconds: number;
}
