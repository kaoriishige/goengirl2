#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
4画面一連フロー（登録前・登録後・チェックイン後・次の施設案内）の比較画像を生成するスクリプト
"""

import os
import sys
from PIL import Image, ImageDraw, ImageFont

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

def create_comparison():
    img_dir = r"C:\Users\user\.gemini\antigravity-ide\brain\f989331c-ceb5-4894-99db-ddb9dc0636c3"
    
    img_files = [
        ("01_pre_registration_1790073867101.png", "① 登録前画面", "はじめてのご縁巡礼ガイド", "3キャラ紹介・無料登録の価値訴求"),
        ("02_post_registration_stampbook_1790074258054.png", "② 登録後画面", "マイご縁帳・進捗バー", "エリア進捗(0%)・未訪問スロット一覧"),
        ("03_checkin_complete_100pt_1790074538368.png", "③ チェックイン後", "100pt演出・サーバー確定", "落款風朱印アニメ・二重防止適用済"),
        ("04_next_spot_recommendation_1790074626966.png", "④ 次の施設案内", "2店舗目おすすめレコメンド", "高福寺(那須町エリア)・詳細モーダル導線")
    ]
    
    images = []
    for fname, title, subtitle, desc in img_files:
        path = os.path.join(img_dir, fname)
        if not os.path.exists(path):
            raise FileNotFoundError(f"画像が見つかりません: {path}")
        im = Image.open(path)
        images.append((im, title, subtitle, desc))
    
    # レイアウト設定
    card_w = 400
    card_h = 700
    margin = 24
    header_h = 100
    label_h = 70
    footer_h = 50
    
    total_w = (card_w * 4) + (margin * 5)
    total_h = header_h + label_h + card_h + footer_h + margin
    
    # ベースキャンバス
    canvas = Image.new("RGB", (total_w, total_h), "#f4f7fb")
    draw = ImageDraw.Draw(canvas)
    
    # フォント設定（Windows日本語フォント）
    font_candidates = [
        r"C:\Windows\Fonts\meiryo.ttc",
        r"C:\Windows\Fonts\msgothic.ttc",
        r"C:\Windows\Fonts\yu-gothic-ui.ttf",
        r"C:\Windows\Fonts\arial.ttf"
    ]
    font_path = None
    for fc in font_candidates:
        if os.path.exists(fc):
            font_path = fc
            break
            
    def get_font(size):
        if font_path:
            try:
                return ImageFont.truetype(font_path, size)
            except Exception:
                pass
        return ImageFont.load_default()
        
    title_font = get_font(24)
    sub_font = get_font(13)
    step_num_font = get_font(17)
    step_sub_font = get_font(12)
    desc_font = get_font(11)
    footer_font = get_font(12)
    
    # ヘッダー描画
    draw.rectangle([(0, 0), (total_w, header_h)], fill="#173c61")
    draw.text((margin + 10, 20), "ご縁ガール スマートフォン会員体験 4画面一連フロー比較", fill="#ffffff", font=title_font)
    draw.text((margin + 10, 58), "登録前（魅力訴求） ➜ 登録後（マイご縁帳・進捗） ➜ チェックイン後（初回100pt演出） ➜ 次の施設案内（2店舗目レコメンド）", fill="#b8d8f8", font=sub_font)
    
    # 4画面の配置
    for i, (im, step_title, step_sub, desc) in enumerate(images):
        x = margin + i * (card_w + margin)
        y = header_h + margin
        
        # ステップバッジ・見出し
        draw.rounded_rectangle([(x, y), (x + card_w, y + label_h - 10)], radius=8, fill="#ffffff", outline="#d0e2ec", width=1)
        draw.text((x + 12, y + 8), step_title, fill="#173c61", font=step_num_font)
        draw.text((x + 12, y + 34), f"{step_sub} | {desc}", fill="#6b8292", font=desc_font)
        
        # 画像枠と画像描画
        img_y = y + label_h
        
        # 影
        draw.rounded_rectangle([(x + 3, img_y + 3), (x + card_w + 3, img_y + card_h + 3)], radius=12, fill="#e2e8f0")
        
        # 画像をクロップ＆リサイズ
        src_w, src_h = im.size
        # 目標のアスペクト比に合わせてクロップ
        target_ratio = card_w / card_h
        current_ratio = src_w / src_h
        
        if current_ratio > target_ratio:
            # 横長
            new_w = int(src_h * target_ratio)
            left = (src_w - new_w) // 2
            cropped = im.crop((left, 0, left + new_w, src_h))
        else:
            # 縦長
            new_h = int(src_w / target_ratio)
            cropped = im.crop((0, 0, src_w, min(src_h, new_h)))
            
        resized = cropped.resize((card_w, card_h), Image.Resampling.LANCZOS)
        canvas.paste(resized, (x, img_y))
        
        # 枠線
        draw.rounded_rectangle([(x, img_y), (x + card_w, img_y + card_h)], radius=12, outline="#b8d0e0", width=2)
        
    # フッター注記
    footer_y = total_h - footer_h + 10
    draw.text((margin + 10, footer_y), "※ 店頭実物等身大パネルでの実機カメラ認識、および実Firestoreへの直接書き込みは安全制約に基づき未検証（ローカルAPI/Emulatorサーバー環境にて動作確認済）。", fill="#708595", font=footer_font)
    
    # 出力
    out_paths = [
        r"c:\Users\user\Desktop\ご縁ガール\member_journey_comparison.png",
        os.path.join(img_dir, "member_journey_comparison.png")
    ]
    
    for op in out_paths:
        canvas.save(op, "PNG", quality=95)
        print(f"[SUCCESS] Saved comparison image: {op}")

if __name__ == "__main__":
    create_comparison()
