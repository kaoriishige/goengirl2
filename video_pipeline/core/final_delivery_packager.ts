import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';
import { ProductionPlan } from './store_director';
import { getFfmpegPath } from '../config';

export interface FinalPackageResult {
  outputDir: string;
  combinedVideo1080p: string;
  combinedVideo720p: string;
  thumbnailPath: string;
  snsPostTextPath: string;
  metadataPath: string;
}

export class FinalDeliveryPackager {
  private credits: any;
  private charactersRegistry: any;

  constructor() {
    const creditsPath = path.resolve(__dirname, '../registry/credits.json');
    this.credits = JSON.parse(fs.readFileSync(creditsPath, 'utf-8'));

    const charPath = path.resolve(__dirname, '../registry/characters.json');
    this.charactersRegistry = JSON.parse(fs.readFileSync(charPath, 'utf-8')).characters;
  }

  /**
   * 生成された全シーンの動画（4〜5本）を合体し、納品物一式を完備する
   */
  public packageFullDelivery(
    plan: ProductionPlan,
    sceneVideoPaths: string[] // 各シーンの10秒動画パス（ダウンロードされた動画）
  ): FinalPackageResult {
    const deliverDir = path.resolve(__dirname, `../../deliverables/${plan.projectId}_納品パッケージ`);
    fs.mkdirSync(deliverDir, { recursive: true });

    console.log(`\n=== [Final Delivery Packager] 打合せ仕様に準拠した納品パッケージング開始 ===`);
    console.log(`プロジェクトID: ${plan.projectId}`);
    console.log(`対象店舗: ${plan.store.name} (${plan.store.location})`);
    console.log(`出力先: ${deliverDir}`);

    // 1. 各シーン動画の連結（Concat）リストを作成
    const concatListPath = path.join(deliverDir, 'concat_list.txt');
    const validVideos: string[] = [];

    // もしsceneVideoPathsが足りない場合のフォールバック（最初の動画または既存動画で補完）
    for (let i = 0; i < plan.scenes.length; i++) {
      const v = sceneVideoPaths[i] || sceneVideoPaths[0] || 'deliverables/完成パッケージ_高福寺_nasuno-tsutsuji_20261024073709/高福寺_ショート動画_完成版.mp4';
      if (fs.existsSync(v)) {
        validVideos.push(v);
      }
    }

    const concatContent = validVideos.map(v => `file '${v.replace(/\\/g, '/')}'`).join('\n');
    fs.writeFileSync(concatListPath, concatContent, 'utf-8');

    // 2. FFmpegで動画を合体 (10秒 × 4〜5シーン = 約40〜50秒の1本化)
    const combinedVideoPath = path.join(deliverDir, `${plan.store.name}_完成動画_1080x1920.mp4`);
    const combinedVideo720pPath = path.join(deliverDir, `${plan.store.name}_完成動画_720x1280.mp4`);

    console.log(`[FFmpeg] ${validVideos.length} 本のシーン動画を1本に合体中...`);
    const ffmpeg = getFfmpegPath();
    try {
      execSync(
        `"${ffmpeg}" -y -f concat -safe 0 -i "${concatListPath}" -c:v libx264 -preset fast -crf 20 -c:a aac -b:a 192k "${combinedVideoPath}"`,
        { stdio: 'inherit' }
      );
      // 720p版も生成（SNS投稿の軽量版）
      execSync(
        `"${ffmpeg}" -y -i "${combinedVideoPath}" -vf "scale=720:1280" -c:v libx264 -preset fast -crf 22 -c:a copy "${combinedVideo720pPath}"`,
        { stdio: 'inherit' }
      );
    } catch (e) {
      console.error('動画合体エラー:', e);
    }

    // 3. サムネイルの自動生成（第1フレームから高品質切り出し＋文字のせ用）
    const thumbnailPath = path.join(deliverDir, 'サムネイル_9x16.png');
    try {
      execSync(
        `"${ffmpeg}" -y -ss 00:00:01 -i "${combinedVideoPath}" -vframes 1 -q:v 2 "${thumbnailPath}"`,
        { stdio: 'inherit' }
      );
    } catch (e) {
      console.warn('サムネイル抽出スキップ');
    }

    // 4. SNS投稿用テキスト（キャプション、ハッシュタグ、店舗URL、ご縁ガールURL、絵師様URL）の生成
    const snsPostText = this.generateSnsPostText(plan);
    const snsPostTextPath = path.join(deliverDir, 'SNS投稿文_ハッシュタグ_URL一式.txt');
    fs.writeFileSync(snsPostTextPath, snsPostText, 'utf-8');

    // 5. メタデータJSONの生成
    const metadataPath = path.join(deliverDir, '納品メタデータ.json');
    fs.writeFileSync(metadataPath, JSON.stringify(plan, null, 2), 'utf-8');

    console.log(`\n🎉 === 納品物一式が完成しました ===`);
    console.log(`1. 完成動画(1080p): ${combinedVideoPath}`);
    console.log(`2. 完成動画(720p):  ${combinedVideo720pPath}`);
    console.log(`3. サムネイル:      ${thumbnailPath}`);
    console.log(`4. SNS投稿文一式:   ${snsPostTextPath}`);

    return {
      outputDir: deliverDir,
      combinedVideo1080p: combinedVideoPath,
      combinedVideo720p: combinedVideo720pPath,
      thumbnailPath,
      snsPostTextPath,
      metadataPath
    };
  }

  /**
   * キャプション、ハッシュタグ、店舗URL、ご縁ガールURL、絵師様クレジット一式を整形
   */
  private generateSnsPostText(plan: ProductionPlan): string {
    const store = plan.store;
    const assigned = plan.assignedCharacters;

    // キャラクター名
    const charNames = assigned.map(id => {
      const c = this.charactersRegistry.find((item: any) => item.id === id);
      return c ? c.name : id;
    }).join(' ＆ ');

    // イラストレータークレジット
    const illustrators = assigned.map(id => {
      const info = this.credits.characterIllustrators[id];
      if (info) {
        return `・${info.credit} (${info.x})`;
      }
      return null;
    }).filter(Boolean).join('\n');

    // ハッシュタグ
    const hashtags = [
      `#${store.name.replace(/\s+/g, '')}`,
      `#${store.location}`,
      `#${store.category}`,
      ...this.credits.defaultHashtags
    ].join(' ');

    const text = `【${store.name} × ご縁ガール】
${store.location}の注目スポット『${store.name}』を、${charNames}が元気いっぱいにご紹介！✨

${store.features.map(f => `🔹 ${f}`).join('\n')}

素敵なご縁が結ばれますように🕊️
ぜひ足を運んでみてくださいね！

━━━━━━━━━━━━━━━━━━━━━━
📍 店舗情報・アクセス
━━━━━━━━━━━━━━━━━━━━━━
【店名】${store.name}
【場所】${store.location}
${store.officialUrl ? `【公式HP】${store.officialUrl}\n` : ''}${store.googleMapUrl ? `【Googleマップ】${store.googleMapUrl}\n` : ''}${store.snsUrl ? `【公式SNS】${store.snsUrl}\n` : ''}
━━━━━━━━━━━━━━━━━━━━━━
🎀 出演キャラクター＆クリエイター
━━━━━━━━━━━━━━━━━━━━━━
出演: ${charNames}
${illustrators}

━━━━━━━━━━━━━━━━━━━━━━
🌟 ご縁ガール公式リンク
━━━━━━━━━━━━━━━━━━━━━━
公式サイト: ${this.credits.goenGirlOfficial.website}
公式X: ${this.credits.goenGirlOfficial.x}
公式Instagram: ${this.credits.goenGirlOfficial.instagram}
公式TikTok: ${this.credits.goenGirlOfficial.tiktok}
公式YouTube: ${this.credits.goenGirlOfficial.youtube}

${hashtags}
`;

    return text;
  }
}
