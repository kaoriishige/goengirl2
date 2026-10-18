import argparse
import sys
import os
import json

# WindowsコンソールでのUTF-8出力対応
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

from video_studio.pipeline import VideoProductionPipeline
from video_studio.config import CHARACTERS


def main():
    parser = argparse.ArgumentParser(
        description="ご縁ガール AIショート動画自動制作スタジオ (全国1,000店舗対応)"
    )
    parser.add_argument("--shop", default="那須ミッドシティホテル", help="店舗・企業名")
    parser.add_argument("--location", default="栃木県那須塩原市", help="所在地・エリア")
    parser.add_argument("--category", default="ホテル・宿泊", help="業種・ジャンル")
    parser.add_argument("--features", default="駅西口徒歩3分、広々清潔客室、地元野菜の朝食バイキング、普通車駐車場無料", help="特徴・アピールポイント")
    parser.add_argument("--character", choices=list(CHARACTERS.keys()), default="karino-milk", help="キャラクターID")
    parser.add_argument("--model", default="gpt-4o-mini", help="OpenAIモデル (gpt-4o-mini / gpt-4o)")
    parser.add_argument("--guide", action="store_true", help="SNSセーフゾーンガイド線を表示する")
    parser.add_argument("--openai-tts", action="store_true", help="OpenAI TTS を優先使用する")

    args = parser.parse_args()

    print("=" * 70)
    print("🎬 ご縁ガール AIショート動画自動制作スタジオ - 手動パイプライン実行")
    print(f"■ 店舗名: {args.shop}")
    print(f"■ キャラクター: {CHARACTERS[args.character]['name']}")
    print(f"■ モデル: {args.model}")
    print("=" * 70)

    pipeline = VideoProductionPipeline(
        character_id=args.character,
        model=args.model
    )

    def progress(step, total, msg):
        print(f"[{step}/{total}] {msg}")

    try:
        result = pipeline.run(
            shop_name=args.shop,
            location=args.location,
            category=args.category,
            features=args.features,
            prefer_openai_tts=args.openai_tts,
            show_safe_zone_guide=args.guide,
            progress_callback=progress
        )

        print("\n" + "=" * 70)
        print("✨ 完全納品パッケージの生成に成功しました！")
        print("=" * 70)
        print(f"📁 納品フォルダ: {result['package_dir']}")
        print(f"🎬 01_完成動画: {result['video_path']}")
        print(f"📝 02_SNS投稿文: {result['sns_path']}")
        print(f"🖼️ 03_サムネイル: {result['thumbnail_path']}")
        print(f"📄 04_台本テキスト: {result['script_path']}")
        print(f"📦 ZIPファイル: {result.get('zip_path', 'なし')}")
        print("=" * 70)

        # 冒頭フックとナレーションの抜粋表示
        script = result.get("script_data", {})
        print(f"\n★ 冒頭2秒フック: 『{script.get('hook_title', '')}』")
        for s in script.get("scenes", []):
            print(f"  [シーン{s.get('scene_id')}] ({s.get('time_range')}): {s.get('narration')}")

    except Exception as e:
        print(f"\n❌ エラーが発生しました: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc()
        sys.exit(1)


if __name__ == "__main__":
    main()
