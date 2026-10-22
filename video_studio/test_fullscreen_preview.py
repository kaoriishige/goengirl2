import os
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

FONT_PATH = "C:/Windows/Fonts/meiryo.ttc"
LOGO_PATH = "c:/Users/user/Desktop/ご縁ガール/assets/goen-girl-logo.png"
HOTEL_ROOM_IMG = "c:/Users/user/Desktop/ご縁ガール/assets/nasu_midcity_room.jpg"
MILK_REMBG = "c:/Users/user/Desktop/ご縁ガール/scratch/milk_analysis/sample_13s_rembg.png"
MILK_OFFICIAL = "c:/Users/user/Desktop/ご縁ガール/assets/karino-milk.png"

def create_fullscreen_preview():
    # 1. Fullscreen hotel background (1080x1920)
    data = np.fromfile(HOTEL_ROOM_IMG, dtype=np.uint8)
    room_bgr = cv2.imdecode(data, cv2.IMREAD_COLOR)
    # Crop and resize to 1080x1920 with slight dark vignette for readability
    h, w, _ = room_bgr.shape
    # target aspect 9:16
    target_w = int(h * 9 / 16)
    start_x = (w - target_w) // 2
    crop = room_bgr[:, start_x:start_x+target_w]
    bg = cv2.resize(crop, (1080, 1920))
    
    # Dark gradient overlays at top (for title) and bottom (for telop & character grounding)
    overlay = bg.copy()
    for y in range(400): # top shadow
        alpha = (1.0 - y / 400.0) * 0.75
        overlay[y, :] = overlay[y, :] * (1 - alpha)
    for y in range(1200, 1920): # bottom shadow
        alpha = ((y - 1200) / 720.0) * 0.65
        overlay[y, :] = overlay[y, :] * (1 - alpha)
        
    pil_bg = Image.fromarray(cv2.cvtColor(overlay, cv2.COLOR_BGR2RGB))
    
    # 2. Paste Character on left/center
    # Let's use the official transparent art with Moo-chan (karino-milk.png) or the video frame rembg
    if os.path.exists(MILK_OFFICIAL):
        char_img = Image.open(MILK_OFFICIAL).convert("RGBA")
        # Resize to fit height ~ 1300px
        orig_w, orig_h = char_img.size
        new_h = 1350
        new_w = int(orig_w * (new_h / orig_h))
        char_img = char_img.resize((new_w, new_h), Image.Resampling.LANCZOS)
        # Paste at bottom-left (y: 600, x: -50)
        pil_bg.paste(char_img, (-40, 580), char_img)
        
    draw = ImageDraw.Draw(pil_bg)
    font_title = ImageFont.truetype(FONT_PATH, 54)
    font_sub = ImageFont.truetype(FONT_PATH, 30)
    font_tag = ImageFont.truetype(FONT_PATH, 38)
    font_telop = ImageFont.truetype(FONT_PATH, 48)
    
    # 3. Header
    draw.text((45, 65), "那須ミッドシティホテル", font=font_title, fill=(255, 255, 255), stroke_width=4, stroke_fill=(10, 20, 50))
    draw.text((45, 135), "JR那須塩原駅徒歩3分 ★ 特選リゾートステイ", font=font_sub, fill=(255, 225, 100))
    
    # 4. Feature Badge (Right-top)
    draw.rounded_rectangle([620, 260, 1030, 340], radius=16, fill=(230, 30, 80, 230), outline=(255, 255, 255), width=2)
    draw.text((650, 275), "POINT 1: 広々客室", font=font_tag, fill=(255, 255, 255))

    # 5. Bottom Telop
    telop_text = "見てください！この開放的で清潔な客室♪"
    bbox = font_telop.getbbox(telop_text)
    tw = bbox[2] - bbox[0]
    tx = (1080 - tw) // 2
    ty = 1750
    draw.rounded_rectangle([tx - 35, ty - 15, tx + tw + 35, ty + 72], radius=24, fill=(10, 15, 30, 230), outline=(255, 215, 0), width=3)
    draw.text((tx, ty), telop_text, font=font_telop, fill=(255, 240, 80), stroke_width=4, stroke_fill=(0, 0, 0))

    # 6. Logo
    if os.path.exists(LOGO_PATH):
        logo = Image.open(LOGO_PATH).convert("RGBA")
        logo = logo.resize((260, 95))
        pil_bg.paste(logo, (780, 55), logo)

    # Save
    out_bgr = cv2.cvtColor(np.array(pil_bg), cv2.COLOR_RGB2BGR)
    cv2.imencode('.jpg', out_bgr)[1].tofile("c:/Users/user/Desktop/ご縁ガール/scratch/fullscreen_preview.jpg")
    print("Saved fullscreen_preview.jpg")

if __name__ == '__main__':
    create_fullscreen_preview()
