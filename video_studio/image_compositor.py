"""
③ 背景収集 ＆ 9:16画像合成 ＆ セーフゾーンテロップ配置モジュール (Python / Pillow)
"""

import os
import io
import math
import logging
from typing import Dict, Any, List, Optional, Tuple
import requests
from PIL import Image, ImageDraw, ImageFont, ImageFilter

from video_studio.config import (
    VIDEO_WIDTH, VIDEO_HEIGHT, SAFE_ZONE, CHARACTERS,
    get_japanese_font_path, DEFAULT_BACKGROUND_SAMPLES
)

logger = logging.getLogger(__name__)


def load_or_fetch_image(image_source: str) -> Image.Image:
    """
    ローカルファイルパスまたはURLから画像をPIL Imageとして読み込む。
    """
    if image_source.startswith("http://") or image_source.startswith("https://"):
        headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
        resp = requests.get(image_source, headers=headers, timeout=10)
        resp.raise_for_status()
        return Image.open(io.BytesIO(resp.content)).convert("RGB")
    elif os.path.exists(image_source):
        return Image.open(image_source).convert("RGB")
    else:
        # デフォルトサンプルへフォールバック
        for sample in DEFAULT_BACKGROUND_SAMPLES:
            if os.path.exists(sample):
                return Image.open(sample).convert("RGB")
        # 最終フォールバック（無地カラー背景）
        return Image.new("RGB", (VIDEO_WIDTH, VIDEO_HEIGHT), color=(24, 32, 48))


def fit_and_blur_to_9_16(img: Image.Image) -> Image.Image:
    """
    任意の画像（横長・正方形など）を縦型9:16 (1080x1920) に最適加工する。
    背景には画像を拡大・ぼかしたものを敷き、前面にアスペクト比を維持して中央配置する。
    """
    target_w, target_h = VIDEO_WIDTH, VIDEO_HEIGHT
    img_w, img_h = img.size

    # 1. 背景用ブラー画像を作成（画面いっぱいにカバーして強くぼかす）
    scale_bg = max(target_w / img_w, target_h / img_h) * 1.1
    bg_w, bg_h = int(img_w * scale_bg), int(img_h * scale_bg)
    bg_img = img.resize((bg_w, bg_h), Image.Resampling.LANCZOS)
    # 中央クロップ
    left = (bg_w - target_w) // 2
    top = (bg_h - target_h) // 2
    bg_crop = bg_img.crop((left, top, left + target_w, top + target_h))
    bg_blurred = bg_crop.filter(ImageFilter.GaussianBlur(radius=30))
    # 少し暗くして文字の視認性を高める
    dark_overlay = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 75))
    bg_blurred.paste(dark_overlay, (0, 0), dark_overlay)

    # 2. 前面メイン画像を配置（アスペクト比を維持しつつスマートフィット）
    # 横長画像の場合、画面横幅いっぱいにフィット
    scale_main = min(target_w / img_w, (target_h * 0.75) / img_h)
    main_w, main_h = int(img_w * scale_main), int(img_h * scale_main)
    main_resized = img.resize((main_w, main_h), Image.Resampling.LANCZOS)

    # 前面画像のドロップシャドウ
    shadow = Image.new("RGBA", (main_w + 40, main_h + 40), (0, 0, 0, 0))
    draw_s = ImageDraw.Draw(shadow)
    draw_s.rectangle([(20, 20), (main_w + 20, main_h + 20)], fill=(0, 0, 0, 160))
    shadow = shadow.filter(ImageFilter.GaussianBlur(15))

    pos_x = (target_w - main_w) // 2
    pos_y = (target_h - main_h) // 2 - 40  # やや上寄りに配置

    final_canvas = bg_blurred.convert("RGBA")
    final_canvas.paste(shadow, (pos_x - 20, pos_y - 20), shadow)
    final_canvas.paste(main_resized.convert("RGBA"), (pos_x, pos_y))

    return final_canvas.convert("RGB")


def composite_character(
    base_img: Image.Image,
    character_id: str = "karino-milk",
    scale_ratio: float = 0.58,
    position: str = "bottom_right"
) -> Image.Image:
    """
    透過PNGキャラクター画像を自然な位置（セーフゾーン内）に合成する。
    """
    char_info = CHARACTERS.get(character_id, CHARACTERS["karino-milk"])
    char_path = char_info["image_path"]

    if not os.path.exists(char_path):
        logger.warning(f"キャラクター画像が見つかりません: {char_path}")
        return base_img

    char_img = Image.open(char_path).convert("RGBA")
    c_w, c_h = char_img.size

    # リサイズ (画面縦幅の約58%程度に設定)
    target_c_h = int(VIDEO_HEIGHT * scale_ratio)
    target_c_w = int(c_w * (target_c_h / c_h))
    char_resized = char_img.resize((target_c_w, target_c_h), Image.Resampling.LANCZOS)

    # キャラクターのドロップシャドウ作成
    shadow_mask = char_resized.split()[3]  # アルファチャンネル
    shadow = Image.new("RGBA", char_resized.size, (0, 0, 0, 120))
    shadow.putalpha(shadow_mask)
    shadow = shadow.filter(ImageFilter.GaussianBlur(12))

    # 配置位置（下部セーフゾーン境界付近）
    canvas = base_img.convert("RGBA")
    if position == "bottom_right":
        # 右下（右UIアイコンと被らないようマージン調整）
        x = VIDEO_WIDTH - target_c_w + 40
        y = VIDEO_HEIGHT - target_c_h + 10
    else:
        # 左下
        x = SAFE_ZONE["horizontal_margin"] - 30
        y = VIDEO_HEIGHT - target_c_h + 10

    canvas.paste(shadow, (x + 8, y + 8), shadow)
    canvas.paste(char_resized, (x, y), char_resized)
    return canvas.convert("RGB")


def render_optimized_telop(
    base_img: Image.Image,
    hook_title: str,
    scene_tag: str,
    headline: str,
    narration: str,
    show_safe_zone_guide: bool = False
) -> Image.Image:
    """
    SNS最適化テロップをセーフゾーンを厳守して描画する。
    - 上部: シーン見出しタグ ＋ 2秒フック/大見出し（黄色またはピンクのインパクト帯）
    - 下部: ナレーション字幕（半透明角丸プレート＋白太文字・縁取り）
    """
    canvas = base_img.convert("RGBA")
    draw = ImageDraw.Draw(canvas)

    font_path_bold = get_japanese_font_path(bold=True)
    font_path_regular = get_japanese_font_path(bold=False)

    # フォントサイズ設定
    f_tag = ImageFont.truetype(font_path_bold, 36)
    f_hook = ImageFont.truetype(font_path_bold, 54)
    f_narration = ImageFont.truetype(font_path_bold, 40)

    # 絵文字・外字をWindows日本語フォントで安全な記号に置換
    def sanitize(text: str) -> str:
        # 一般的な絵文字を全角記号等へ変換
        replacements = {
            "🏨": "【施設】", "🍴": "【グルメ】", "✨": "★", "🔥": "★",
            "🌸": "★", "🚗": "【交通】", "💡": "★", "🎬": "★",
            "📍": "★", "🏷️": "★", "👤": "★", "📞": "★", "✉️": "★"
        }
        for k, v in replacements.items():
            text = text.replace(k, v)
        return text

    # 1. 上部セーフゾーン直下 (y = 280) にシーン見出しタグ
    tag_y = SAFE_ZONE["top_margin"] + 20
    tag_text = f" {sanitize(scene_tag)} "
    # タグの背景ピル（丸角長方形）
    bbox_tag = draw.textbbox((0, 0), tag_text, font=f_tag)
    tag_w = bbox_tag[2] - bbox_tag[0] + 30
    tag_h = bbox_tag[3] - bbox_tag[1] + 16
    tag_x = SAFE_ZONE["horizontal_margin"]

    draw.rounded_rectangle(
        [(tag_x, tag_y), (tag_x + tag_w, tag_y + tag_h)],
        radius=14,
        fill=(255, 46, 126, 230), # 鮮やかなピンク
        outline=(255, 255, 255, 240),
        width=3
    )
    draw.text((tag_x + 15, tag_y + 8), tag_text, font=f_tag, fill=(255, 255, 255))

    # 2. 上部メインフックタイトル（黄色帯＋極太黒文字・ドロップシャドウ）
    hook_y = tag_y + tag_h + 16
    hook_display_text = sanitize(headline or hook_title)
    # 横幅測定と自動改行（1行あたり14文字以内）
    hook_lines = []
    if len(hook_display_text) > 13:
        hook_lines = [hook_display_text[:13], hook_display_text[13:26]]
    else:
        hook_lines = [hook_display_text]

    current_hook_y = hook_y
    for line in hook_lines:
        b = draw.textbbox((0, 0), line, font=f_hook)
        lw = b[2] - b[0] + 40
        lh = b[3] - b[1] + 20
        lx = (VIDEO_WIDTH - lw) // 2

        # 黄色インパクト帯
        draw.rounded_rectangle(
            [(lx, current_hook_y), (lx + lw, current_hook_y + lh)],
            radius=12,
            fill=(255, 215, 0, 245), # 黄金イエロー
            outline=(20, 20, 20, 220),
            width=4
        )
        # 文字
        draw.text((lx + 20, current_hook_y + 8), line, font=f_hook, fill=(15, 15, 15))
        current_hook_y += lh + 10

    # 3. 下部ナレーション字幕（テキストが存在する場合のみ描画）
    narration_clean = sanitize(narration).strip()
    if narration_clean:
        narr_y = VIDEO_HEIGHT - SAFE_ZONE["bottom_margin"] - 140
        # ナレーションを20文字前後で分割
        narr_lines = []
        if len(narration_clean) > 19:
            narr_lines = [narration_clean[:19], narration_clean[19:38]]
        else:
            narr_lines = [narration_clean]

        narr_box_h = len(narr_lines) * 60 + 36
        narr_box_y = narr_y - (len(narr_lines) - 1) * 30
        narr_box_x = SAFE_ZONE["horizontal_margin"]
        narr_box_w = VIDEO_WIDTH - (SAFE_ZONE["horizontal_margin"] * 2)

        # 半透明ダークプレート
        draw.rounded_rectangle(
            [(narr_box_x, narr_box_y), (narr_box_x + narr_box_w, narr_box_y + narr_box_h)],
            radius=18,
            fill=(10, 15, 28, 225),
            outline=(255, 255, 255, 180),
            width=3
        )

        # ナレーション文字描画（白文字＋黒縁取り）
        text_y_offset = narr_box_y + 18
        for line in narr_lines:
            b = draw.textbbox((0, 0), line, font=f_narration)
            tw = b[2] - b[0]
            tx = (VIDEO_WIDTH - tw) // 2

            # 黒縁取り
            for ox in [-2, 0, 2]:
                for oy in [-2, 0, 2]:
                    if ox != 0 or oy != 0:
                        draw.text((tx + ox, text_y_offset + oy), line, font=f_narration, fill=(0, 0, 0, 255))
            # 白文字
            draw.text((tx, text_y_offset), line, font=f_narration, fill=(255, 255, 255))
            text_y_offset += 56

    # 4. セーフゾーンガイド線の任意表示（デバッグ・確認用）
    if show_safe_zone_guide:
        # 上部セーフライン
        draw.line([(0, SAFE_ZONE["top_margin"]), (VIDEO_WIDTH, SAFE_ZONE["top_margin"])], fill=(255, 0, 0, 180), width=3)
        # 下部セーフライン
        draw.line([(0, VIDEO_HEIGHT - SAFE_ZONE["bottom_margin"]), (VIDEO_WIDTH, VIDEO_HEIGHT - SAFE_ZONE["bottom_margin"])], fill=(255, 0, 0, 180), width=3)
        # 左右ライン
        draw.line([(SAFE_ZONE["horizontal_margin"], 0), (SAFE_ZONE["horizontal_margin"], VIDEO_HEIGHT)], fill=(0, 200, 255, 120), width=2)
        draw.line([(VIDEO_WIDTH - SAFE_ZONE["horizontal_margin"], 0), (VIDEO_WIDTH - SAFE_ZONE["horizontal_margin"], VIDEO_HEIGHT)], fill=(0, 200, 255, 120), width=2)
        draw.text((30, SAFE_ZONE["top_margin"] - 35), "▲ Instagram/TikTok 上部UI被りエリア", font=f_tag, fill=(255, 80, 80))
        draw.text((30, VIDEO_HEIGHT - SAFE_ZONE["bottom_margin"] + 15), "▼ アカウント名/キャプション被りエリア", font=f_tag, fill=(255, 80, 80))

    return canvas.convert("RGB")


def compose_scene_image(
    background_source: str,
    character_id: str,
    hook_title: str,
    scene_tag: str,
    headline: str,
    narration: str,
    show_safe_zone_guide: bool = False
) -> Image.Image:
    """
    1シーンの画像を全自動合成する統合関数。
    ① 背景取得＆9:16最適化 ➔ ② キャラクター自然合成 ➔ ③ セーフゾーンテロップ描画
    """
    raw_bg = load_or_fetch_image(background_source)
    bg_916 = fit_and_blur_to_9_16(raw_bg)
    with_char = composite_character(bg_916, character_id=character_id)
    final_img = render_optimized_telop(
        with_char,
        hook_title=hook_title,
        scene_tag=scene_tag,
        headline=headline,
        narration=narration,
        show_safe_zone_guide=show_safe_zone_guide
    )
    return final_img
