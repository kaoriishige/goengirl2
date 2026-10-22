import os
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

FONT_PATH = "C:/Windows/Fonts/meiryo.ttc"
LOGO_PATH = "c:/Users/user/Desktop/ご縁ガール/assets/goen-girl-logo.png"
HOTEL_ROOM_IMG = "c:/Users/user/Desktop/ご縁ガール/assets/nasu_midcity_room.jpg"
ORIG_VIDEO = "c:/Users/user/Desktop/ご縁ガール/狩野みるく動画.mp4"

def read_img_safe(path):
    if not os.path.exists(path): return None
    data = np.fromfile(path, dtype=np.uint8)
    return cv2.imdecode(data, cv2.IMREAD_COLOR)

def create_preview_frame():
    # 1080x1920 base canvas
    canvas = np.zeros((1920, 1080, 3), dtype=np.uint8)
    
    # 1. Background gradient (deep luxury dark blue/purple)
    for y in range(1920):
        r = int(12 + (y / 1920) * 15)
        g = int(16 + (y / 1920) * 18)
        b = int(35 + (y / 1920) * 30)
        canvas[y, :] = [b, g, r] # BGR
        
    # 2. Main Store Feature Image (Y: 200 to 1160)
    room_bgr = read_img_safe(HOTEL_ROOM_IMG)
    if room_bgr is not None:
        room_bgr = cv2.resize(room_bgr, (1020, 960))
        canvas[200:1160, 30:1050] = room_bgr
        cv2.rectangle(canvas, (30, 200), (1050, 1160), (255, 215, 0), 4)
        
    # 3. Read Milk & Moo-chan frame from original video (frame 90 = 3s)
    cap = cv2.VideoCapture(ORIG_VIDEO)
    cap.set(cv2.CAP_PROP_POS_FRAMES, 90)
    ret, milk_frame = cap.read()
    cap.release()
    
    if ret:
        # milk_frame is 1080x1920
        # Character is located from y=250 to 1850, x=50 to 1000
        char_crop = milk_frame[250:1850, 50:1000]
        char_resized = cv2.resize(char_crop, (640, 1020))
        
        # Place at bottom center (y: 840 to 1860, x: 220 to 860)
        h, w, _ = char_resized.shape
        y_offset = 840
        x_offset = 220
        
        canvas[y_offset:y_offset+h, x_offset:x_offset+w] = char_resized
        cv2.rectangle(canvas, (x_offset, y_offset), (x_offset+w, y_offset+h), (255, 200, 50), 4)

    # Convert to PIL for rich Japanese typography
    pil_img = Image.fromarray(cv2.cvtColor(canvas, cv2.COLOR_BGR2RGB))
    draw = ImageDraw.Draw(pil_img)
    
    # Load fonts
    font_title = ImageFont.truetype(FONT_PATH, 52)
    font_sub = ImageFont.truetype(FONT_PATH, 28)
    font_tag = ImageFont.truetype(FONT_PATH, 36)
    font_telop = ImageFont.truetype(FONT_PATH, 44)
    
    # 4. Top Header
    draw.text((40, 60), "那須ミッドシティホテル", font=font_title, fill=(255, 255, 255), stroke_width=4, stroke_fill=(10, 20, 50))
    draw.text((40, 130), "JR那須塩原駅徒歩3分 ★ 特選リゾートステイ", font=font_sub, fill=(255, 220, 100))
    
    # 5. Scene Tag
    draw.rectangle([50, 220, 500, 285], fill=(220, 40, 70))
    draw.text((70, 230), "POINT 1: 広々とした客室", font=font_tag, fill=(255, 255, 255))
    
    # 6. Bottom Telop (Subtitle)
    telop_text = "見てください！この開放的で清潔な客室♪"
    bbox = font_telop.getbbox(telop_text)
    tw = bbox[2] - bbox[0]
    tx = (1080 - tw) // 2
    ty = 1760
    
    draw.rounded_rectangle([tx - 30, ty - 12, tx + tw + 30, ty + 68], radius=20, fill=(0, 0, 0, 230), outline=(255, 215, 0), width=3)
    draw.text((tx, ty), telop_text, font=font_telop, fill=(255, 240, 80), stroke_width=4, stroke_fill=(0, 0, 0))

    # 7. Add Logo if exists
    if os.path.exists(LOGO_PATH):
        logo = Image.open(LOGO_PATH).convert("RGBA")
        logo = logo.resize((260, 95))
        pil_img.paste(logo, (780, 55), logo)

    # Save preview
    out_bgr = cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)
    cv2.imencode('.jpg', out_bgr)[1].tofile("c:/Users/user/Desktop/ご縁ガール/scratch/hybrid_layout_preview.jpg")
    print("Preview saved successfully!")

if __name__ == '__main__':
    create_preview_frame()
