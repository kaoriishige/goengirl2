"""
③ 背景処理・セーフゾーンテロップ生成モジュール (image_processor.py)
・店舗背景画像の1080x1920クロップ ＆ ゆっくりズーム（Ken Burns効果）動画化
・セーフゾーン（Y: 400〜1500px）を厳守した太丸ゴシック・黒フチ白文字テロップ生成
・納品用サムネイル画像（冒頭フック入り表紙）の作成
"""

import os
import subprocess
import logging
from pathlib import Path
from typing import Optional, Tuple
from PIL import Image, ImageDraw, ImageFont, ImageFilter

from video_studio.config import (
    VIDEO_WIDTH,
    VIDEO_HEIGHT,
    FPS,
    SAFE_ZONE,
    FFMPEG_PATH,
    get_font_path,
    TEMP_IMAGES_DIR,
    TEMP_VIDEO_DIR
)

logger = logging.getLogger(__name__)


def crop_to_vertical_9_16(input_image_path: str, output_path: str) -> str:
    """入力画像を1080x1920 (9:16) にアスペクト比を維持して中央クロップ＆リサイズ"""
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    target_w, target_h = VIDEO_WIDTH, VIDEO_HEIGHT
    target_aspect = target_w / target_h

    try:
        with Image.open(input_image_path) as img:
            img = img.convert("RGB")
            w, h = img.size
            aspect = w / h

            if aspect > target_aspect:
                # 横が広い場合: 左右をカット
                new_w = int(h * target_aspect)
                left = (w - new_w) // 2
                cropped = img.crop((left, 0, left + new_w, h))
            else:
                # 縦が長い場合: 上下をカット
                new_h = int(w / target_aspect)
                top = (h - new_h) // 2
                cropped = img.crop((0, top, w, top + new_h))

            resized = cropped.resize((target_w, target_h), Image.Resampling.LANCZOS)
            resized.save(output_path, "JPEG", quality=95)
            return output_path
    except Exception as e:
        logger.warning(f"背景画像クロップ失敗。グラデーション背景を自動生成します: {e}")
        return generate_default_gradient_bg(output_path)


def generate_default_gradient_bg(output_path: str) -> str:
    """背景画像未指定時に洗練された高級グラデーション背景を生成"""
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    target_w, target_h = VIDEO_WIDTH, VIDEO_HEIGHT
    img = Image.new("RGB", (target_w, target_h), "#1e293b")
    draw = ImageDraw.Draw(img)

    for y in range(target_h):
        ratio = y / target_h
        # 上部: 深いネイビー (#0f172a) -> 下部: 温かみのあるアンバー (#78350f)
        r = int(15 + (120 - 15) * ratio)
        g = int(23 + (53 - 23) * ratio)
        b = int(42 + (15 - 42) * ratio)
        draw.line([(0, y), (target_w, y)], fill=(r, g, b))

    img.save(output_path, "JPEG", quality=95)
    return output_path


def create_ken_burns_video(
    bg_image_path: str,
    output_video_path: str,
    duration_sec: float = 10.0,
    scene_index: int = 1
) -> str:
    """
    静止画からFFmpegを用いて10秒間の「ゆっくり拡大・パン（Ken Burnsエフェクト）」動画を生成する。
    シーンごとにズームイン／ズームアウトを切り替えて視覚的飽きを防止する。
    """
    os.makedirs(os.path.dirname(output_video_path), exist_ok=True)
    total_frames = int(duration_sec * FPS)

    # シーンごとに明確に異なるカメラワーク（映画のような演出）
    if scene_index == 1:
        # シーン1: 冒頭ドリーイン（引き込まれるズームイン 1.0 -> 1.25）
        zoom_expr = f"min(1.0+0.25*(on/{total_frames}),1.25)"
        x_expr = "iw/2-(iw/zoom/2)"
        y_expr = "ih/2-(ih/zoom/2)"
    elif scene_index == 2:
        # シーン2: 水平パンスライド（左から右へ滑らかに視線移動）
        zoom_expr = "1.20"
        x_expr = f"(iw-iw/zoom)*(on/{total_frames})"
        y_expr = "ih/2-(ih/zoom/2)"
    elif scene_index == 3:
        # シーン3: ティルトアップ（下から上へなめるように料理・魅力をクローズアップ）
        zoom_expr = "1.22"
        x_expr = "iw/2-(iw/zoom/2)"
        y_expr = f"(ih-ih/zoom)*(1.0-on/{total_frames})"
    else:
        # シーン4: 締めくくりのズームアウト（1.25 -> 1.0 全体を見渡してCTA）
        zoom_expr = f"max(1.25-0.25*(on/{total_frames}),1.0)"
        x_expr = "iw/2-(iw/zoom/2)"
        y_expr = "ih/2-(ih/zoom/2)"

    cmd = [
        FFMPEG_PATH, "-y",
        "-loop", "1",
        "-i", bg_image_path,
        "-vf", (
            f"zoompan=z='{zoom_expr}':d={total_frames}:x='{x_expr}':y='{y_expr}':"
            f"s={VIDEO_WIDTH}x{VIDEO_HEIGHT}:fps={FPS},"
            f"format=yuv420p"
        ),
        "-t", str(duration_sec),
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "20",
        output_video_path
    ]

    try:
        subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        return output_video_path
    except Exception as e:
        logger.warning(f"FFmpeg zoompan 失敗。簡易ループ動画で代替します: {e}")
        # フォールバック: 単純ループ動画
        cmd_fallback = [
            FFMPEG_PATH, "-y",
            "-loop", "1",
            "-i", bg_image_path,
            "-t", str(duration_sec),
            "-c:v", "libx264",
            "-pix_fmt", "yuv420p",
            output_video_path
        ]
        subprocess.run(cmd_fallback, check=True)
        return output_video_path


def create_telop_overlay_image(
    text: str,
    output_png_path: str,
    is_hook: bool = False,
    sub_text: str = ""
) -> str:
    """
    セーフゾーン（Y: 400px 〜 1500px内）を厳守したテロップ画像を生成する。
    視認性を極限まで高めるため「白文字 ＋ 太い黒フチ（ストローク）＋ 半透明プレート」で出力。
    """
    os.makedirs(os.path.dirname(output_png_path), exist_ok=True)
    canvas = Image.new("RGBA", (VIDEO_WIDTH, VIDEO_HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    font_path = get_font_path()
    font_size = 72 if is_hook else 54
    font = ImageFont.truetype(font_path, font_size) if font_path else ImageFont.load_default()

    # テロップのY座標（セーフゾーン内の中央付近に配置）
    # is_hook の場合は視線が最初にいく 600px 付近、通常テロップは 880px 付近
    target_y = 600 if is_hook else SAFE_ZONE["center_y"]

    # テキストサイズ測定
    bbox = draw.textbbox((0, 0), text, font=font)
    text_w = bbox[2] - bbox[0]
    text_h = bbox[3] - bbox[1]
    text_x = (VIDEO_WIDTH - text_w) // 2

    # 1. 視認性向上のための背景プレート（半透明ブラック＆ゴールドアクセント）
    pad_x, pad_y = 36, 18
    plate_rect = [
        text_x - pad_x,
        target_y - pad_y,
        text_x + text_w + pad_x,
        target_y + text_h + pad_y
    ]
    
    # プレートの描画
    plate_color = (20, 20, 30, 210) if not is_hook else (190, 24, 93, 230)
    draw.rounded_rectangle(plate_rect, radius=16, fill=plate_color)

    if is_hook:
        # フックテロップ用のゴールド縁取り
        draw.rounded_rectangle(plate_rect, radius=16, outline=(251, 191, 36, 255), width=4)

    # 2. テキスト描画（太い黒ストローク ＋ 白文字/黄色文字）
    fill_color = "#fef08a" if is_hook else "#ffffff"
    stroke_color = "#000000"
    stroke_width = 6 if is_hook else 4

    draw.text(
        (text_x, target_y),
        text,
        font=font,
        fill=fill_color,
        stroke_fill=stroke_color,
        stroke_width=stroke_width
    )

    canvas.save(output_png_path, "PNG")
    return output_png_path


def create_thumbnail_cover(
    bg_image_path: str,
    char_image_path: str,
    hook_text: str,
    shop_name: str,
    output_jpg_path: str
) -> str:
    """
    納品パッケージ用の「03_サムネイル画像.jpg」を生成する。
    冒頭2秒のフックテロップ入り表紙。
    """
    os.makedirs(os.path.dirname(output_jpg_path), exist_ok=True)
    
    # 背景
    bg = Image.open(bg_image_path).convert("RGBA").resize((VIDEO_WIDTH, VIDEO_HEIGHT))

    # キャラクター（バストアップ〜腰上）
    if os.path.exists(char_image_path):
        try:
            with Image.open(char_image_path) as char_img:
                char_img = char_img.convert("RGBA")
                cw, ch = char_img.size
                # 下半分〜腰から上を適切に配置
                target_h = int(VIDEO_HEIGHT * 0.65)
                target_w = int(target_h * (cw / ch))
                char_resized = char_img.resize((target_w, target_h), Image.Resampling.LANCZOS)
                # 右下に配置
                char_x = VIDEO_WIDTH - target_w + 80
                char_y = VIDEO_HEIGHT - target_h + 100
                bg.paste(char_resized, (char_x, char_y), char_resized)
        except Exception as e:
            logger.warning(f"サムネイルへのキャラ合成スキップ: {e}")

    # フックテロップ合成
    draw = ImageDraw.Draw(bg)
    font_path = get_font_path()
    
    # 店名バッジ（上部セーフゾーン 460px 付近）
    font_badge = ImageFont.truetype(font_path, 36) if font_path else ImageFont.load_default()
    badge_text = f"📍 {shop_name}"
    draw.rounded_rectangle([60, 440, 60 + len(badge_text) * 32, 500], radius=10, fill=(0, 0, 0, 180))
    draw.text((80, 452), badge_text, font=font_badge, fill="#ffffff")

    # フック大見出し（Y: 540px 付近）
    font_hook = ImageFont.truetype(font_path, 82) if font_path else ImageFont.load_default()
    hook_y = 540
    bbox = draw.textbbox((0, 0), hook_text, font=font_hook)
    hw, hh = bbox[2] - bbox[0], bbox[3] - bbox[1]
    hx = 60

    # フック背景プレート
    draw.rounded_rectangle([hx - 20, hook_y - 15, hx + hw + 30, hook_y + hh + 25], radius=18, fill=(225, 29, 72, 240), outline="#fbbf24", width=5)
    draw.text((hx, hook_y), hook_text, font=font_hook, fill="#ffffff", stroke_fill="#000000", stroke_width=6)

    # 出力保存 (RGB JPEG)
    final_img = bg.convert("RGB")
    final_img.save(output_jpg_path, "JPEG", quality=95)
    logger.info(f"✅ サムネイル画像生成完了: {output_jpg_path}")
    return output_jpg_path
