import os
import sys
from pathlib import Path

# WindowsコンソールでのUTF-8出力対応
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

# ルートパス設定
BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from video_studio.config import (
    VIDEO_WIDTH, VIDEO_HEIGHT, FFMPEG_PATH, CHARACTERS, DELIVERABLES_DIR
)
from video_studio.script_generator import generate_video_script
from video_studio.sns_generator import generate_sns_metadata
from video_studio.image_compositor import compose_scene_image
from video_studio.pipeline import VideoProductionPipeline


def test_all():
    print("=" * 70)
    print("🚀 ご縁ガール AIショート動画自動制作スタジオ パイプライン検証テスト")
    print("=" * 70)

    # 1. 環境・依存関係チェック
    print(f"✅ FFmpeg パス: {FFMPEG_PATH}")
    assert os.path.exists(FFMPEG_PATH), "FFmpeg バイナリが存在しません"
    print("✅ キャラクターアセット確認:")
    for cid, cinfo in CHARACTERS.items():
        exists = os.path.exists(cinfo["image_path"])
        print(f"   - {cinfo['name']} ({cid}): {'OK' if exists else 'NG'} ({cinfo['image_path']})")
        assert exists, f"キャラクターアセットが見つかりません: {cinfo['image_path']}"

    # 2. ① AI台本生成テスト
    print("\n[テスト1] ① AI台本生成 ＆ 冒頭フックの最適化")
    script = generate_video_script(
        shop_name="那須ミッドシティホテル",
        location="栃木県那須塩原市",
        category="ホテル・宿泊",
        features="駅西口徒歩3分、広々快適客室、地元野菜の朝食バイキング",
        character_id="karino-milk"
    )
    print(f"   ★ 冒頭2秒フック: 『{script.get('hook_title')}』")
    assert "hook_title" in script and len(script["hook_title"]) > 0
    assert len(script.get("scenes", [])) == 4, "シーン数が4つではありません"
    for sc in script["scenes"]:
        narr = sc["narration"]
        print(f"   - シーン{sc['scene_id']} ({len(narr)}文字): {narr}")
        assert 15 <= len(narr) <= 50, f"ナレーション文字数異常: {len(narr)}文字"

    # 3. ② SNS最適化データ生成テスト
    print("\n[テスト2] ② SNS最適化データ生成")
    sns = generate_sns_metadata(
        shop_name="那須ミッドシティホテル",
        location="栃木県那須塩原市",
        character_id="karino-milk"
    )
    print(f"   - タイトル: {sns.get('youtube_title')}")
    print(f"   - ハッシュタグ: {' '.join(sns.get('hashtags', [])[:5])}...")
    assert "caption" in sns and "hashtags" in sns

    # 4. ③ 9:16画像合成 ＆ セーフゾーンテロップ描画テスト
    print("\n[テスト3] ③ 9:16画像合成 ＆ セーフゾーンテロップ配置")
    test_img = compose_scene_image(
        background_source=str(BASE_DIR / "assets" / "nasu_midcity_exterior.jpg"),
        character_id="karino-milk",
        hook_title=script.get("hook_title", ""),
        scene_tag="🏨 立地抜群",
        headline="那須塩原駅 西口徒歩3分！",
        narration=script["scenes"][0]["narration"],
        show_safe_zone_guide=True
    )
    assert test_img.size == (VIDEO_WIDTH, VIDEO_HEIGHT), f"画像サイズ不正: {test_img.size}"
    test_img_path = BASE_DIR / "scratch" / "test_composed_scene1.png"
    test_img_path.parent.mkdir(parents=True, exist_ok=True)
    test_img.save(str(test_img_path))
    print(f"   ✅ 9:16合成画像保存完了: {test_img_path} ({test_img.size})")

    # 5. ④ & ⑤ パイプライン一括実行（動画レンダリング ＆ 完全納品パッケージ）
    print("\n[テスト4] ④ 10秒動画化・音声合成・4動画結合 ＆ ⑤ 完全納品パッケージ化")
    pipeline = VideoProductionPipeline(character_id="karino-milk")

    def p_cb(step, total, msg):
        print(f"   [{step}/{total}] {msg}")

    result = pipeline.run(
        shop_name="那須ミッドシティホテル",
        location="栃木県那須塩原市",
        category="ホテル・宿泊",
        features="駅西口徒歩3分、客室Wi-Fi完備、地元野菜の朝食バイキング、駐車場無料",
        show_safe_zone_guide=False,
        progress_callback=p_cb
    )

    print("\n" + "=" * 70)
    print("🎉 パイプライン全工程の実行に成功しました！")
    print(f"📁 納品フォルダ: {result['package_dir']}")
    print(f"🎬 01_完成動画: {result['video_path']} (サイズ: {os.path.getsize(result['video_path']):,} bytes)")
    print(f"📝 02_SNS投稿文: {result['sns_path']}")
    print(f"🖼️ 03_サムネイル: {result['thumbnail_path']}")
    print(f"📄 04_台本テキスト: {result['script_path']}")
    print(f"📦 ZIPファイル: {result.get('zip_path')}")
    print("=" * 70)

    # 成果物の存在確認
    assert os.path.exists(result["video_path"]), "01_完成動画.mp4 が存在しません"
    assert os.path.exists(result["sns_path"]), "02_SNS投稿文.txt が存在しません"
    assert os.path.exists(result["thumbnail_path"]), "03_サムネイル画像.jpg が存在しません"
    assert os.path.exists(result["script_path"]), "04_台本テキスト.txt が存在しません"
    assert os.path.getsize(result["video_path"]) > 500_000, "生成動画サイズが小さすぎます"

    print("\n✅ 全テスト項目をクリアしました！")


if __name__ == "__main__":
    test_all()
