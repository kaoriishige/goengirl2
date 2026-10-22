import os
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import subprocess

FFMPEG_EXE = r"C:\Users\user\AppData\Local\Programs\Python\Python313\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v7.1.exe"
FONT_PATH = "C:/Windows/Fonts/meiryo.ttc"
LOGO_PATH = "c:/Users/user/Desktop/ご縁ガール/assets/goen-girl-logo.png"
CHAR_PATH = "c:/Users/user/Desktop/ご縁ガール/assets/karino-milk.png"
VOICE_PATH = "c:/Users/user/Desktop/ご縁ガール/scratch/test_voice.mp3"
BGM_PATH = "c:/Users/user/Desktop/ご縁ガール/scratch/short_bgm.mp3"
OUTPUT_MP4 = "c:/Users/user/Desktop/ご縁ガール/scratch/hybrid_short_sample.mp4"

SCENES = [
    {
        "start": 0.0, "end": 5.0,
        "bg": "c:/Users/user/Desktop/ご縁ガール/assets/nasu_midcity_exterior.jpg",
        "tag": "アンバサダー紹介",
        "telop": "ご縁ガール公式アンバサダー 狩野みるくです♪"
    },
    {
        "start": 5.0, "end": 11.0,
        "bg": "c:/Users/user/Desktop/ご縁ガール/assets/nasu_midcity_room.jpg",
        "tag": "POINT 1: 広々快適な客室",
        "telop": "見てください！この開放的で清潔な客室♪"
    },
    {
        "start": 11.0, "end": 17.0,
        "bg": "c:/Users/user/Desktop/ご縁ガール/assets/nasu_midcity_breakfast.jpg",
        "tag": "POINT 2: 絶品和洋バイキング",
        "telop": "地元食材たっぷり！自慢の贅沢朝食バイキング"
    },
    {
        "start": 17.0, "end": 22.0,
        "bg": "c:/Users/user/Desktop/ご縁ガール/assets/nasu_midcity_real_lobby.jpg",
        "tag": "POINT 3: 那須塩原駅徒歩3分",
        "telop": "ビジネス・観光の拠点にアクセス抜群♪"
    },
    {
        "start": 22.0, "end": 26.33,
        "bg": "c:/Users/user/Desktop/ご縁ガール/assets/nasu_midcity_exterior.jpg",
        "tag": "ご縁ガール限定プラン",
        "telop": "詳しくはプロフィールのリンクをチェック！"
    }
]

def load_img(path):
    if not os.path.exists(path): return None
    data = np.fromfile(path, dtype=np.uint8)
    return cv2.imdecode(data, cv2.IMREAD_COLOR)

def build_video():
    fps = 30
    total_duration = 26.33
    total_frames = int(total_duration * fps)
    
    # Preload assets
    logo_img = Image.open(LOGO_PATH).convert("RGBA").resize((260, 95)) if os.path.exists(LOGO_PATH) else None
    char_raw = Image.open(CHAR_PATH).convert("RGBA") if os.path.exists(CHAR_PATH) else None
    
    # Pre-scale char
    if char_raw:
        orig_w, orig_h = char_raw.size
        new_h = 1350
        new_w = int(orig_w * (new_h / orig_h))
        char_base = char_raw.resize((new_w, new_h), Image.Resampling.LANCZOS)
    else:
        char_base = None

    font_title = ImageFont.truetype(FONT_PATH, 54)
    font_sub = ImageFont.truetype(FONT_PATH, 30)
    font_tag = ImageFont.truetype(FONT_PATH, 38)
    font_telop = ImageFont.truetype(FONT_PATH, 48)

    # Pre-load backgrounds
    bg_dict = {}
    for sc in SCENES:
        p = sc["bg"]
        if p not in bg_dict:
            bgr = load_img(p)
            if bgr is not None:
                # crop to 9:16
                h, w, _ = bgr.shape
                tw = int(h * 9 / 16)
                sx = max(0, (w - tw) // 2)
                crop = bgr[:, sx:sx+tw]
                resized = cv2.resize(crop, (1080, 1920))
                bg_dict[p] = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB)

    temp_video = "c:/Users/user/Desktop/ご縁ガール/scratch/temp_video_stream.mp4"
    fourcc = cv2.VideoWriter_fourcc(*'mp4v')
    out = cv2.VideoWriter(temp_video, fourcc, fps, (1080, 1920))

    print(f"Rendering {total_frames} frames ({total_duration:.2f}s)...")

    for f in range(total_frames):
        t = f / fps
        # Find current scene
        curr_scene = SCENES[-1]
        for sc in SCENES:
            if sc["start"] <= t < sc["end"]:
                curr_scene = sc
                break
                
        # Scene progress 0.0 to 1.0 for subtle Ken Burns zoom
        sc_dur = curr_scene["end"] - curr_scene["start"]
        sc_prog = min(1.0, max(0.0, (t - curr_scene["start"]) / sc_dur))
        
        # Subtle zoom factor: 1.0 to 1.05
        zoom = 1.0 + 0.05 * sc_prog
        base_rgb = bg_dict.get(curr_scene["bg"])
        if base_rgb is not None:
            zh = int(1920 / zoom)
            zw = int(1080 / zoom)
            zy = (1920 - zh) // 2
            zx = (1080 - zw) // 2
            cropped_bg = base_rgb[zy:zy+zh, zx:zx+zw]
            frame_bg = cv2.resize(cropped_bg, (1080, 1920))
        else:
            frame_bg = np.zeros((1920, 1080, 3), dtype=np.uint8)

        # Apply dark gradient overlay for text readability
        overlay = frame_bg.copy()
        for y in range(380):
            alpha = (1.0 - y / 380.0) * 0.72
            overlay[y, :] = (overlay[y, :] * (1 - alpha)).astype(np.uint8)
        for y in range(1250, 1920):
            alpha = ((y - 1250) / 670.0) * 0.65
            overlay[y, :] = (overlay[y, :] * (1 - alpha)).astype(np.uint8)

        pil_frame = Image.fromarray(overlay)

        # Draw Animated Character (alive breathing & gentle bounce)
        if char_base:
            # 2 Hz gentle breathing bobbing
            bounce_y = int(np.sin(t * 3.5) * 8)
            # slight scale breathe
            char_x = -40
            char_y = 580 + bounce_y
            pil_frame.paste(char_base, (char_x, char_y), char_base)

        draw = ImageDraw.Draw(pil_frame)

        # Top Header (Store Name & Goengirl sub)
        draw.text((45, 65), "那須ミッドシティホテル", font=font_title, fill=(255, 255, 255), stroke_width=4, stroke_fill=(10, 20, 50))
        draw.text((45, 135), "JR那須塩原駅徒歩3分 ★ 特選リゾートステイ", font=font_sub, fill=(255, 225, 100))

        # Scene Tag
        tag_text = curr_scene["tag"]
        draw.rounded_rectangle([600, 260, 1040, 340], radius=16, fill=(230, 30, 80, 230), outline=(255, 255, 255), width=2)
        draw.text((630, 275), tag_text, font=font_tag, fill=(255, 255, 255))

        # Bottom Subtitle Telop
        telop_text = curr_scene["telop"]
        bbox = font_telop.getbbox(telop_text)
        tw = bbox[2] - bbox[0]
        tx = (1080 - tw) // 2
        ty = 1750
        draw.rounded_rectangle([tx - 35, ty - 15, tx + tw + 35, ty + 72], radius=24, fill=(10, 15, 30, 235), outline=(255, 215, 0), width=3)
        draw.text((tx, ty), telop_text, font=font_telop, fill=(255, 240, 80), stroke_width=4, stroke_fill=(0, 0, 0))

        # Paste Logo
        if logo_img:
            pil_frame.paste(logo_img, (780, 55), logo_img)

        # Write frame to video
        frame_bgr = cv2.cvtColor(np.array(pil_frame), cv2.COLOR_RGB2BGR)
        out.write(frame_bgr)

        if f % 150 == 0:
            print(f"  Frame {f}/{total_frames} ({f/total_frames*100:.1f}%) rendered")

    out.release()
    print("Video stream rendering complete. Mixing audio with FFmpeg...")

    # Mix Voice + BGM into final MP4 using FFmpeg
    # Audio filter: voice (volume 1.0) + bgm (volume 0.18, looped or trimmed)
    cmd = [
        FFMPEG_EXE, "-y",
        "-i", temp_video,
        "-i", VOICE_PATH,
        "-i", BGM_PATH,
        "-filter_complex", "[1:a]volume=1.1[v];[2:a]volume=0.20[b];[v][b]amix=inputs=2:duration=first[a]",
        "-map", "0:v",
        "-map", "[a]",
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-b:a", "192k",
        "-shortest",
        OUTPUT_MP4
    ]
    subprocess.run(cmd, check=True)
    print(f"=== SHORT VIDEO SUCCESSFULLY GENERATED: {OUTPUT_MP4} ===")

if __name__ == '__main__':
    build_video()
