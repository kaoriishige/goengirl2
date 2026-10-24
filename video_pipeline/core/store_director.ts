import * as fs from 'fs';
import * as path from 'path';

export interface StoreInput {
  name: string;
  category: string;
  location: string;
  officialUrl?: string;
  googleMapUrl?: string;
  snsUrl?: string;
  features: string[]; // 特徴・おすすめメニュー等
  images: string[];   // 店舗・料理・外観等の背景画像パス
  characterIds?: string[]; // 指定がない場合は自動選定
}

export interface ScenePlan {
  sceneIndex: number;
  title: string;
  durationSeconds: number; // 約10秒
  characterIds: string[];
  backgroundImage: string;
  compositeImagePath: string;
  prompt: string;         // Google Flowに入力するプロンプト
  narration: {
    speakerId: string;
    text: string;
  };
  telop: {
    heading: string;
    caption: string;
  };
}

export interface ProductionPlan {
  projectId: string;
  createdAt: string;
  store: StoreInput;
  assignedCharacters: string[];
  totalScenes: number;
  totalDurationSeconds: number;
  scenes: ScenePlan[];
}

export class StoreDirector {
  private charactersRegistry: any;

  constructor() {
    const registryPath = path.resolve(__dirname, '../registry/characters.json');
    this.charactersRegistry = JSON.parse(fs.readFileSync(registryPath, 'utf-8')).characters;
  }

  /**
   * 店舗情報とキャラクターから4〜5シーンの完全制作計画を策定
   */
  public planStoreVideo(input: StoreInput): ProductionPlan {
    const timestamp = new Date().toISOString().replace(/[-:T.]/g, '').slice(0, 14);
    const projectId = `proj_${input.name.replace(/[\s/\\:]/g, '_')}_${timestamp}`;

    // 担当キャラクターの決定（指定がなければ自動選定）
    let assigned = input.characterIds && input.characterIds.length > 0
      ? input.characterIds
      : this.autoSelectCharacters(input);

    const charDataList = assigned.map(id => this.charactersRegistry.find((c: any) => c.id === id) || this.charactersRegistry[0]);

    // 背景画像のフォールバック
    const bgList = input.images.length > 0 ? input.images : [
      'assets/koufukuji_original.jpg'
    ];

    // 4〜5シーンの設計（各10秒）
    const scenes: ScenePlan[] = [
      // シーン1: フック・店前
      {
        sceneIndex: 1,
        title: 'フック・店先でのご案内',
        durationSeconds: 10,
        characterIds: assigned,
        backgroundImage: bgList[0 % bgList.length],
        compositeImagePath: `deliverables/${projectId}/scenes/scene_1_keyframe.png`,
        prompt: `${charDataList[0].name}が、お店の入り口前で笑顔で手を振りながら歩いて前進してくる。背景には店構えが見える。全身が自然に歩行し、服と髪が揺れる。9:16縦型、高品質実写風アニメーション、滑らかな動き。`,
        narration: {
          speakerId: assigned[0],
          text: `みんな見て見て！今回は${input.location}にある素敵な${input.category}『${input.name}』にやってきたよ！`
        },
        telop: {
          heading: `大注目！${input.name}`,
          caption: `${input.location}の人気${input.category}をご紹介！`
        }
      },
      // シーン2: 店内の雰囲気
      {
        sceneIndex: 2,
        title: '店内の居心地とこだわり',
        durationSeconds: 10,
        characterIds: assigned.length > 1 ? [assigned[1 % assigned.length]] : [assigned[0]],
        backgroundImage: bgList[1 % bgList.length],
        compositeImagePath: `deliverables/${projectId}/scenes/scene_2_keyframe.png`,
        prompt: `${charDataList[assigned.length > 1 ? 1 : 0].name}が店内の暖かな空間で、周囲を見渡しながら嬉しそうに歩く。店内の雰囲気に溶け込み、柔らかい光と影が美しい。9:16縦型、自然な歩行と身振り手振り。`,
        narration: {
          speakerId: assigned.length > 1 ? assigned[1] : assigned[0],
          text: `店内はとっても居心地が良くて、ゆったりとした特別な時間が流れているよ！`
        },
        telop: {
          heading: '心地よい特別な空間',
          caption: '落ち着いた雰囲気でリラックスできる店内'
        }
      },
      // シーン3: 看板メニュー・名物
      {
        sceneIndex: 3,
        title: 'おすすめ名物・特徴の紹介',
        durationSeconds: 10,
        characterIds: [assigned[0]],
        backgroundImage: bgList[2 % bgList.length],
        compositeImagePath: `deliverables/${projectId}/scenes/scene_3_keyframe.png`,
        prompt: `${charDataList[0].name}がメニューや看板商品を指差しながら、感動した表情で弾むようにステップを踏む。9:16縦型、キャラクターと背景が完璧に調和、生き生きとした表情。`,
        narration: {
          speakerId: assigned[0],
          text: `ここに来たら絶対見逃せないのが${input.features[0] || '自慢の逸品'}！こだわりの魅力がたっぷり詰まっているんだよ！`
        },
        telop: {
          heading: `名物！${input.features[0] || '自慢の逸品'}`,
          caption: 'ここでしか味わえない最高のこだわり'
        }
      },
      // シーン4: 実食・体験リアクション
      {
        sceneIndex: 4,
        title: '感動のリアクション',
        durationSeconds: 10,
        characterIds: assigned,
        backgroundImage: bgList[3 % bgList.length],
        compositeImagePath: `deliverables/${projectId}/scenes/scene_4_keyframe.png`,
        prompt: `${charDataList.map(c => c.name).join('と')}が、大満足の笑顔で手を叩いたり大きく手を振ったりして大喜びしている。9:16縦型、ダイナミックなアクション、全身モーション。`,
        narration: {
          speakerId: assigned.length > 1 ? assigned[1] : assigned[0],
          text: assigned.includes('moo-chan')
            ? `一口食べたらもう感動でたまらないモ〜！最高だモ〜！`
            : `思わず笑顔になっちゃう美味しさと温かさ！感動しちゃうね！`
        },
        telop: {
          heading: '感動の大満足体験！',
          caption: '一度体験したら忘れられない魅力'
        }
      },
      // シーン5: 店舗情報・CTA
      {
        sceneIndex: 5,
        title: 'アクセス・案内・結び',
        durationSeconds: 10,
        characterIds: assigned,
        backgroundImage: bgList[0 % bgList.length],
        compositeImagePath: `deliverables/${projectId}/scenes/scene_5_keyframe.png`,
        prompt: `${charDataList[0].name}が正面を向いて元気に手を振り、お辞儀をして案内する。9:16縦型、背景の光が輝くエンディングモーション。`,
        narration: {
          speakerId: assigned[0],
          text: `『${input.name}』にぜひ足を運んでみてね！店舗の詳細やアクセスは概要欄のリンクからチェックしてね！`
        },
        telop: {
          heading: '詳細は概要欄リンクへ！',
          caption: `ご来店お待ちしています！ / ${input.name}`
        }
      }
    ];

    const plan: ProductionPlan = {
      projectId,
      createdAt: new Date().toISOString(),
      store: input,
      assignedCharacters: assigned,
      totalScenes: scenes.length,
      totalDurationSeconds: scenes.length * 10,
      scenes
    };

    return plan;
  }

  private autoSelectCharacters(input: StoreInput): string[] {
    // カテゴリや名前に合わせたキャラクター選定
    const nameLower = input.name.toLowerCase();
    const catLower = input.category.toLowerCase();

    if (catLower.includes('寺') || catLower.includes('和') || catLower.includes('温泉') || catLower.includes('神社')) {
      return ['nasuno-tsutsuji', 'moo-chan']; // 和風令嬢＋マスコット
    }
    if (catLower.includes('カフェ') || catLower.includes('スイーツ') || catLower.includes('洋食')) {
      return ['karino-milk', 'moo-chan']; // 看板娘＋マスコット
    }
    if (catLower.includes('スポーツ') || catLower.includes('肉') || catLower.includes('ラーメン') || catLower.includes('居酒屋')) {
      return ['otawara-chika', 'moo-chan']; // 活発系＋マスコット
    }
    return ['karino-milk']; // デフォルト1体
  }
}
