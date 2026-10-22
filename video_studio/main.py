"""
企業・店舗紹介SNSショート動画 全自動生成パイプライン - メインエントリーポイント
video_studio/main.py

【実行フロー】
1. AI台本＆SNS投稿テキスト生成 (script_generator)
2. ナレーション音声生成 または 差し替え音声の検知 (audio_generator)
3. 背景画像クロップ ＆ Ken Burns動画化 (image_processor)
4. セーフゾーンテロップ画像 ＆ 冒頭フック画像生成 (image_processor)
5. キャラクターバストアップ切り抜き ＆ リップシンク動体化 (avatar_renderer)
6. 各シーンのマルチレイヤー結合 ＆ 全4シーン統合 (video_composer)
7. クライアント納品パッケージ一式の自動作成 (dist/YYYYMMDD_店舗名/)
"""

import os
import sys
import shutil
import argparse
import logging
from datetime import datetime
from pathlib import Path
from typing import Optional, List, Dict, Any

# WindowsコンソールでのUTF-8出力対応
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

# モジュール検索パスにプロジェクトルートを追加
ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from video_studio.config import (
    DIST_DIR,
    TEMP_DIR,
    TEMP_AUDIO_DIR,
    TEMP_VIDEO_DIR,
    TEMP_IMAGES_DIR,
    DEFAULT_CHARACTER,
    ASSETS_DIR,
    VOICEVOX_SPEAKER_ID
)
from video_studio.script_generator import generate_video_script
from video_studio.audio_generator import generate_all_scene_audios
from video_studio.image_processor import (
    crop_to_vertical_9_16,
    create_ken_burns_video,
    create_telop_overlay_image,
    create_thumbnail_cover
)
from video_studio.avatar_renderer import (
    crop_bustup_character,
    render_avatar_lipsync
)
from video_studio.video_composer import (
    compose_single_scene,
    concat_all_scenes,
    get_default_bgm_path
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("VideoPipeline")


def run_pipeline(
    shop_name: str,
    description: str = "",
    appeal_points: str = "",
    bg_image_path: Optional[str] = None,
    char_image_path: Optional[str] = None,
    bgm_path: Optional[str] = None,
    speaker_id: int = VOICEVOX_SPEAKER_ID,
    force_regenerate_audio: bool = False
) -> Path:
    """SNSショート動画全自動生成パイプラインの実行"""
    start_time = datetime.now()
    logger.info("=" * 65)
    logger.info(f"🚀 SNSショート動画 全自動生成パイプライン開始: 【{shop_name}】")
    logger.info("=" * 65)

    # 1. 納品用フォルダの作成 (dist/YYYYMMDD_店舗名/)
    date_str = datetime.now().strftime("%Y%m%d")
    safe_shop_name = shop_name.replace("/", "_").replace("\\", "_").replace(" ", "_")
    delivery_dir = DIST_DIR / f"{date_str}_{safe_shop_name}"
    delivery_dir.mkdir(parents=True, exist_ok=True)

    # 2. キャラクター画像の設定
    char_img = char_image_path or DEFAULT_CHARACTER["image_path"]
    if not os.path.exists(char_img):
        # assets内に存在するか探索
        candidate = ASSETS_DIR / "karino-milk.png"
        if candidate.exists():
            char_img = str(candidate)

    # 3. 4シーンそれぞれの背景画像を準備（シーンごとに異なる実写写真で展開）
    demo_bg_candidates = [
        ASSETS_DIR / "nasu_midcity_exterior.jpg",    # シーン1: 外観・アクセス
        ASSETS_DIR / "nasu_midcity_room.jpg",        # シーン2: 客室・空間
        ASSETS_DIR / "nasu_midcity_breakfast.jpg",   # シーン3: 絶品グルメ・朝食
        ASSETS_DIR / "nasu_midcity_real_lobby.jpg"   # シーン4: ロビー・施設
    ]
    scene_bg_images = []
    for i in range(4):
        scene_bg_path = str(TEMP_IMAGES_DIR / f"scene_{i+1:02d}_bg_9_16.jpg")
        # ユーザー指定画像がある場合はシーン1に適用
        if i == 0 and bg_image_path and os.path.exists(bg_image_path):
            crop_to_vertical_9_16(bg_image_path, scene_bg_path)
        elif demo_bg_candidates[i].exists():
            crop_to_vertical_9_16(str(demo_bg_candidates[i]), scene_bg_path)
        else:
            from video_studio.image_processor import generate_default_gradient_bg
            generate_default_gradient_bg(scene_bg_path)
        scene_bg_images.append(scene_bg_path)

    clean_bg_image = scene_bg_images[0]

    # 4. キャラクターのバストアップ切り抜き
    bustup_char_path = str(TEMP_IMAGES_DIR / "character_bustup.png")
    crop_bustup_character(char_img, bustup_char_path, crop_ratio=0.45)

    # ==========================================
    # Step 1: AI台本 ＆ SNSテキスト生成
    # ==========================================
    logger.info("\n【Step 1/5】AI台本 ＆ SNS投稿テキスト生成中 (gpt-4o-mini)...")
    script_data = generate_video_script(
        shop_name=shop_name,
        description=description,
        appeal_points=appeal_points,
        url_or_image_path=bg_image_path or ""
    )
    logger.info(f"  冒頭フック: 「{script_data['hook_text']}」")
    for sc in script_data["scenes"]:
        logger.info(f"  Scene {sc['scene_number']}: {sc['narration']}")

    # ==========================================
    # Step 2: 音声合成 ＆ 差し替え検知
    # ==========================================
    logger.info("\n【Step 2/5】ナレーション音声生成（VOICEVOX / 差し替え音声検知）...")
    audio_paths = generate_all_scene_audios(
        scenes=script_data["scenes"],
        output_dir=TEMP_AUDIO_DIR,
        speaker_id=speaker_id,
        force_regenerate=force_regenerate_audio
    )

    # ==========================================
    # Step 3: 各シーンの素材生成（Ken Burns背景 ＆ リップシンク ＆ テロップ）
    # ==========================================
    logger.info("\n【Step 3/5】映像素材生成（Ken Burns背景動画 ＆ アバターリップシンク ＆ セーフゾーンテロップ）...")
    scene_mp4_paths = []
    effective_bgm = bgm_path or get_default_bgm_path()

    for idx, sc in enumerate(script_data["scenes"]):
        sc_num = sc["scene_number"]
        logger.info(f"  ▶ シーン {sc_num}/4 レンダリング中...")

        # A. シーンごとの実写Ken Burns背景動画（外観→客室→料理→ロビーと変化）
        current_scene_bg = scene_bg_images[idx] if idx < len(scene_bg_images) else clean_bg_image
        scene_bg_mp4 = str(TEMP_VIDEO_DIR / f"scene_{sc_num:02d}_bg.mp4")
        create_ken_burns_video(current_scene_bg, scene_bg_mp4, duration_sec=10.0, scene_index=sc_num)

        # B. アバターリップシンク動画
        scene_avatar_mp4 = str(TEMP_VIDEO_DIR / f"scene_{sc_num:02d}_avatar.mov")
        render_avatar_lipsync(bustup_char_path, audio_paths[idx], scene_avatar_mp4, duration_sec=10.0)

        # C. セーフゾーンテロップ画像
        scene_telop_png = str(TEMP_IMAGES_DIR / f"scene_{sc_num:02d}_telop.png")
        create_telop_overlay_image(sc["telop_text"], scene_telop_png, is_hook=False)

        # D. 冒頭フック（Scene 1のみ冒頭2秒）
        hook_png = None
        if sc_num == 1:
            hook_png = str(TEMP_IMAGES_DIR / "hook_overlay.png")
            create_telop_overlay_image(script_data["hook_text"], hook_png, is_hook=True)

        # E. シーン合成
        scene_out_mp4 = str(TEMP_VIDEO_DIR / f"scene_{sc_num:02d}_composed.mp4")
        compose_single_scene(
            bg_video_path=scene_bg_mp4,
            avatar_video_or_image_path=scene_avatar_mp4,
            telop_png_path=scene_telop_png,
            narration_audio_path=audio_paths[idx],
            output_scene_mp4=scene_out_mp4,
            bgm_audio_path=effective_bgm,
            duration_sec=10.0,
            hook_png_path=hook_png
        )
        scene_mp4_paths.append(scene_out_mp4)

    # ==========================================
    # Step 4: 全4シーン結合 ＆ 完成動画出力
    # ==========================================
    logger.info("\n【Step 4/5】全4シーン結合（40秒動画レンダリング）...")
    final_video_path = delivery_dir / "01_完成動画.mp4"
    concat_all_scenes(scene_mp4_paths, str(final_video_path))

    # ==========================================
    # Step 5: クライアント納品パッケージ一式の出力
    # ==========================================
    logger.info("\n【Step 5/5】クライアント納品パッケージ出力中...")

    # 02_SNS投稿文.txt
    sns_text_path = delivery_dir / "02_SNS投稿文.txt"
    with open(sns_text_path, "w", encoding="utf-8") as f:
        f.write(f"【{shop_name}】SNS投稿用テキスト\n\n")
        f.write("■ キャプション文:\n")
        f.write(script_data.get("sns_caption", "") + "\n\n")
        f.write("■ ハッシュタグ:\n")
        f.write(" ".join(script_data.get("hashtags", [])) + "\n\n")
        f.write(f"■ 店舗タグ: {script_data.get('shop_tag', '')}\n")
    logger.info(f"  📄 02_SNS投稿文.txt 保存完了")

    # 03_サムネイル画像.jpg
    thumb_path = delivery_dir / "03_サムネイル画像.jpg"
    create_thumbnail_cover(clean_bg_image, char_img, script_data["hook_text"], shop_name, str(thumb_path))
    logger.info(f"  🖼️  03_サムネイル画像.jpg 保存完了")

    # 04_台本テキスト.txt
    script_text_path = delivery_dir / "04_台本テキスト.txt"
    with open(script_text_path, "w", encoding="utf-8") as f:
        f.write(f"【{shop_name}】ショート動画台本（全40秒・4シーン構成）\n\n")
        f.write(f"冒頭フックキャッチ: 「{script_data['hook_text']}」\n")
        f.write("-" * 50 + "\n")
        for sc in script_data["scenes"]:
            sc_num = sc.get('scene_number', sc.get('scene_id', 1))
            f.write(f"\n[Scene {sc_num} (10秒)]\n")
            f.write(f"・ナレーション: {sc.get('narration', '')}\n")
            f.write(f"・見出しテロップ: {sc.get('telop_text', sc.get('telop_headline', ''))}\n")
            bg_kw = sc.get('background_keyword', sc.get('tag', sc.get('video_prompt', '')))
            f.write(f"・背景演出指示: {bg_kw}\n")
        logger.info(f"  📝 04_台本テキスト.txt 保存完了")

    elapsed = (datetime.now() - start_time).total_seconds()
    logger.info("=" * 65)
    logger.info(f"✨ 全パイプライン正常完了! (所要時間: {elapsed:.1f}秒)")
    logger.info(f"📁 納品フォルダ: {delivery_dir.resolve()}")
    logger.info("  ├── 01_完成動画.mp4")
    logger.info("  ├── 02_SNS投稿文.txt")
    logger.info("  ├── 03_サムネイル画像.jpg")
    logger.info("  └── 04_台本テキスト.txt")
    logger.info("=" * 65)

    return delivery_dir


def main():
    parser = argparse.ArgumentParser(description="企業・店舗紹介SNSショート動画 全自動生成パイプライン")
    parser.add_argument("--shop-name", required=True, help="店舗・企業名（例: 那須ミッドシティホテル）")
    parser.add_argument("--description", default="", help="店舗の概要・業種")
    parser.add_argument("--appeal-points", default="", help="アピールポイント・こだわり")
    parser.add_argument("--image", default="", help="店舗背景画像パス")
    parser.add_argument("--character-image", default="", help="キャラクター画像パス (デフォルト: かりの みるく)")
    parser.add_argument("--bgm", default="", help="BGM音源パス")
    parser.add_argument("--speaker-id", type=int, default=VOICEVOX_SPEAKER_ID, help="VOICEVOX話者ID (デフォルト: 2)")
    parser.add_argument("--force-audio", action="store_true", help="既存音声の上書き強制再生成")

    args = parser.parse_args()

    run_pipeline(
        shop_name=args.shop_name,
        description=args.description,
        appeal_points=args.appeal_points,
        bg_image_path=args.image if args.image else None,
        char_image_path=args.character_image if args.character_image else None,
        bgm_path=args.bgm if args.bgm else None,
        speaker_id=args.speaker_id,
        force_regenerate_audio=args.force_audio
    )


if __name__ == "__main__":
    main()
