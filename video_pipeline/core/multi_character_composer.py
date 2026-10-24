import sys
import os
import argparse
from PIL import Image

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")

def compose_multi_characters(
    bg_path: str,
    char_paths: list[str],
    output_path: str,
    target_w: int = 1080,
    target_h: int = 1920
):
    """
    任意の店舗背景画像(bg_path)に、1体〜複数体のキャラクター(char_paths)を
    バランスよく自動配置し、1080x1920の合成画像を生成する。
    """
    if not os.path.exists(bg_path):
        raise FileNotFoundError(f"店舗画像が見つかりません: {bg_path}")
    if not char_paths:
        raise ValueError("キャラクター画像が1枚も指定されていません。")

    # 1. 背景画像を 1080x1920 にリサイズ＆中央クロップ
    bg = Image.open(bg_path).convert("RGBA")
    bg_w, bg_h = bg.size
    scale = max(target_w / bg_w, target_h / bg_h)
    new_w = int(bg_w * scale)
    new_h = int(bg_h * scale)
    bg_resized = bg.resize((new_w, new_h), Image.Resampling.LANCZOS)

    left = (new_w - target_w) // 2
    top = (new_h - target_h) // 2
    composite = bg_resized.crop((left, top, left + target_w, top + target_h))

    count = len(char_paths)
    bottom_margin = 20

    if count == 1:
        # 1体出演: 中央に大きく配置 (高さ約65%)
        char_img = Image.open(char_paths[0]).convert("RGBA")
        ch = int(target_h * 0.65)
        cw = int(char_img.size[0] * (ch / char_img.size[1]))
        char_resized = char_img.resize((cw, ch), Image.Resampling.LANCZOS)
        cx = (target_w - cw) // 2
        cy = target_h - ch - bottom_margin
        composite.paste(char_resized, (cx, cy), char_resized)

    elif count == 2:
        # 2体出演: 左と右に配置
        # 第1キャラ（メイン・やや左）
        img1 = Image.open(char_paths[0]).convert("RGBA")
        ch1 = int(target_h * 0.65)
        cw1 = int(img1.size[0] * (ch1 / img1.size[1]))
        res1 = img1.resize((cw1, ch1), Image.Resampling.LANCZOS)

        # 第2キャラ（サブ・やや右、マスコットなら少し小さめ、同等キャラなら同じ高さ）
        img2 = Image.open(char_paths[1]).convert("RGBA")
        # 横幅や縦横比からマスコット的（正方形に近い）か判定
        aspect2 = img2.size[1] / img2.size[0]
        ch2 = int(target_h * (0.40 if aspect2 < 1.3 else 0.62))
        cw2 = int(img2.size[0] * (ch2 / img2.size[1]))
        res2 = img2.resize((cw2, ch2), Image.Resampling.LANCZOS)

        cx1 = int(target_w * 0.12)
        cy1 = target_h - ch1 - bottom_margin

        cx2 = int(target_w * 0.52)
        cy2 = target_h - ch2 - bottom_margin

        composite.paste(res1, (cx1, cy1), res1)
        composite.paste(res2, (cx2, cy2), res2)

    else:
        # 3体以上出演: 横並び・均等配置（少し縮小して約55%の高さ）
        ch = int(target_h * 0.55)
        spacing = target_w / (count + 1)
        for idx, cp in enumerate(char_paths):
            c_img = Image.open(cp).convert("RGBA")
            cw = int(c_img.size[0] * (ch / c_img.size[1]))
            res_c = c_img.resize((cw, ch), Image.Resampling.LANCZOS)
            cx = int(spacing * (idx + 1) - (cw / 2))
            cy = target_h - ch - bottom_margin
            composite.paste(res_c, (cx, cy), res_c)

    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    composite.save(output_path, "PNG")
    print(f"✅ 汎用マルチキャラクター合成完了: {output_path} (出演数: {count}体)")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="複数キャラクター汎用店舗画像合成")
    parser.add_argument("--bg", required=True, help="店舗背景画像パス")
    parser.add_argument("--chars", nargs="+", required=True, help="キャラクター画像パスリスト (1枚以上)")
    parser.add_argument("--output", required=True, help="出力PNGパス")

    args = parser.parse_args()
    compose_multi_characters(
        bg_path=args.bg,
        char_paths=args.chars,
        output_path=args.output
    )
