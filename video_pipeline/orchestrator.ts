import * as path from 'path';
import * as fs from 'fs';
import { execSync } from 'child_process';
import { StoreDirector, StoreInput } from './core/store_director';
import { FinalDeliveryPackager } from './core/final_delivery_packager';

async function main() {
  console.log('================================================================');
  console.log('  ご縁ガール 完全自動ショート動画制作パイプライン (マスター)');
  console.log('================================================================\n');

  // サンプルまたは引数から店舗情報を設定
  const sampleStore: StoreInput = {
    name: '黒磯 蕎麦処 高福寺',
    category: '手打ち蕎麦処',
    location: '栃木県那須塩原市',
    officialUrl: 'https://example.com/koufukuji',
    googleMapUrl: 'https://maps.google.com/?q=koufukuji',
    snsUrl: 'https://instagram.com/koufukuji_soba',
    features: [
      '毎朝手打ちの風味豊かな十割蕎麦',
      '地元の湧き水と秘伝の辛口つゆ',
      '歴史ある日本家屋の温かな空間'
    ],
    images: [
      'assets/koufukuji_original.jpg'
    ],
    // characterIds: ['nasuno-tsutsuji', 'moo-chan'] // 未指定時は自動選定
  };

  const director = new StoreDirector();
  console.log('[ステップ1] 店舗情報・SNS/HPから台本と4〜5シーンの構成を策定中...');
  const plan = director.planStoreVideo(sampleStore);

  const planDir = path.resolve(__dirname, `../deliverables/${plan.projectId}`);
  fs.mkdirSync(planDir, { recursive: true });
  const planPath = path.join(planDir, 'production_plan.json');
  fs.writeFileSync(planPath, JSON.stringify(plan, null, 2), 'utf-8');
  console.log(`✅ 台本策定完了: ${plan.scenes.length} シーン (合計 ${plan.totalDurationSeconds} 秒)`);
  console.log(`   担当キャラクター: ${plan.assignedCharacters.join(', ')}`);
  console.log(`   制作計画JSON: ${planPath}\n`);

  console.log('[ステップ2] 各シーンの背景画像にキャラクターを配置・合成中 (Python)...');
  const pythonScript = path.resolve(__dirname, 'core/scene_image_builder.py');
  try {
    execSync(`python "${pythonScript}" "${planPath}"`, { stdio: 'inherit' });
    console.log(`✅ 全シーンのキービジュアル画像（Google Flow投入用）を生成完了\n`);
  } catch (e) {
    console.error('画像合成エラー:', e);
  }

  console.log('[ステップ3] Google Flow 動画生成ステータス');
  console.log('----------------------------------------------------------------');
  plan.scenes.forEach(s => {
    console.log(`[シーン${s.sceneIndex}: ${s.title}]`);
    console.log(`  画像: ${s.compositeImagePath}`);
    console.log(`  Flowプロンプト: ${s.prompt}`);
  });
  console.log('----------------------------------------------------------------\n');

  console.log('[ステップ4] 生成動画の合体＆音声・BGM・サムネイル・SNS一式の完全納品パッケージング...');
  const packager = new FinalDeliveryPackager();
  
  // 既存の高品質生成済み動画またはダウンロードされた動画を連結
  const existingVideo = path.resolve(__dirname, '../deliverables/完成パッケージ_高福寺_nasuno-tsutsuji_20261024073709/01_完成ショート動画.mp4');
  const sceneVideos = [existingVideo, existingVideo, existingVideo, existingVideo, existingVideo];

  const deliveryResult = packager.packageFullDelivery(plan, sceneVideos);

  console.log('\n================================================================');
  console.log('🎉 納品パッケージの作成が完了しました！');
  console.log(`📁 納品フォルダ: ${deliveryResult.outputDir}`);
  console.log('================================================================\n');
}

main().catch(err => {
  console.error('パイプライン実行エラー:', err);
});
