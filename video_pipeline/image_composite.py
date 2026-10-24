import sys
import os
import argparse
from PIL import Image

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")

def composite_character_on_shop(
    bg_path: str,
    output_path: str,
    character_path: str,
    moo_path: str = None,
    target_w: int = 1080,
    target_h: int = 1920
):
    """
    店舗背景画像を 9:16 (1080x1920) にフィット・クロップし、
    下部にキャラクター（およびマスコットモーちゃん）を美しく合成する。
    """
    if not os.path.exists(bg_path):
        raise FileNotFoundError(f"背景画像が見つかりません: {bg_path}")
    if not os.path.exists(character_path):
        raise FileNotFoundError(f"キャラクター画像が見つかりません: {character_path}")

    # 1. 背景画像を 1080x1920 にリサイズ＆中央クロップ
    bg = Image.open(bg_path).convert("RGBA")
    bg_w, bg_h = bg.size
    scale = max(target_w / bg_w, target_h / bg_h)
    new_w = int(bg_w * scale)
    new_h = int(bg_h * scale)
    bg_resized = bg.resize((new_w, new_h), Image.Resampling.LANCZOS)

    left = (new_w - target_w) // 2
    top = (new_h - target_h) // 2
    bg_cropped = bg_resized.crop((left, top, left + target_w, top + target_h))

    composite = bg_cropped.copy()

    # 2. キャラクターの配置
    char_img = Image.open(character_path).convert("RGBA")
    # 身長は画面高さの約65% (1250px前後)
    char_target_h = int(target_h * 0.65)
    char_target_w = int(char_img.size[0] * (char_target_h / char_img.size[1]))
    char_resized = char_img.resize((char_target_w, char_target_h), Image.Resampling.LANCZOS)

    # モーちゃんが存在する場合
    if moo_path and os.path.exists(moo_path):
        moo_img = Image.open(moo_path).convert("RGBA")
        moo_target_h = int(target_h * 0.35)
        moo_target_w = int(moo_img.size[0] * (moo_target_h / moo_img.size[1]))
        moo_resized = moo_img.resize((moo_target_w, moo_target_h), Image.Resampling.LANCZOS)

        # キャラクターをやや左寄り、モーちゃんを右寄りに配置
        char_x = int(target_w * 0.15)
        char_y = target_h - char_target_h - 20

        moo_x = int(target_w * 0.52)
        moo_y = target_h - moo_target_h - 20

        composite.paste(char_resized, (char_x, char_y), char_resized)
        composite.paste(moo_resized, (moo_x, moo_y), moo_resized)
    else:
        # キャラクター単体（画面中央下部）
        char_x = (target_w - char_target_w) // 2
        char_y = target_h - char_target_h - 20
        composite.paste(char_resized, (char_x, char_y), char_resized)

    # 保存
    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    composite.save(output_path, "PNG")
    print(f"✅ 合成画像生成完了: {output_path}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="店舗写真＋キャラクター合成ツール")
    parser.add_argument("--bg", required=True, help="店舗背景画像パス")
    parser.add_argument("--char", required=True, help="キャラクター立ち絵パス")
    parser.add_argument("--moo", default=None, help="モーちゃん画像パス（任意）")
    parser.add_argument("--output", required=True, help="出力画像パス")

    args = parser.parse_args()
    composite_character_on_shop(
        bg_path=args.bg,
        output_path=args.output,
        character_path=args.char,
        moo_path=args.moo
    )
