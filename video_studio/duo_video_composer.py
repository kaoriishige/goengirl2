import os
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import subprocess
from openai import OpenAI
from dotenv import load_dotenv
import soundfile as sf

load_dotenv('c:/Users/user/Desktop/ご縁ガール/.env')

FFMPEG_EXE = r"C:\Users\user\AppData\Local\Programs\Python\Python313\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v7.1.exe"
FONT_PATH = "C:/Windows/Fonts/meiryo.ttc"
LOGO_PATH = "c:/Users/user/Desktop/ご縁ガール/assets/goen-girl-logo.png"
CHAR_A_PATH = "c:/Users/user/Desktop/ご縁ガール/assets/karino-milk.png"
CHAR_B_PATH = "c:/Users/user/Desktop/ご縁ガール/assets/nasuno-tsutsuji.png"
BGM_PATH = "c:/Users/user/Desktop/ご縁ガール/scratch/short_bgm.mp3"
OUTPUT_DIR = "c:/Users/user/Desktop/ご縁ガール/scratch/duo_output"
os.makedirs(OUTPUT_DIR, exist_ok=True)

# Dialogue Script with Background Video and Images
SCRIPT = [
    {
        "speaker": "A",
        "name": "狩野みるく",
        "text": "こんにちは！ご縁ガール公式アンバサダーの狩野みるくです♪",
        "bg_type": "image",
        "bg_src": "c:/Users/user/Desktop/ご縁ガール/assets/nasu_midcity_exterior.jpg",
        "tag": "公式アンバサダー登場！"
    },
    {
        "speaker": "B",
        "name": "那須野つつじ",
        "text": "那須野つつじじゃ！今回は人気の那須ミッドシティホテルを紹介するぞよ！",
        "bg_type": "video",
        "bg_src": "c:/Users/user/Desktop/ご縁ガール/assets/kling-ai-hotel-video.mp4",
        "tag": "那須塩原駅徒歩3分"
    },
    {
        "speaker": "A",
        "name": "狩野みるく",
        "text": "見てください！客室は広々清潔でベッドもふかふか！旅の疲れが癒やされます！",
        "bg_type": "image",
        "bg_src": "c:/Users/user/Desktop/ご縁ガール/assets/nasu_midcity_room.jpg",
        "tag": "POINT 1: 広々快適な客室"
    },
    {
        "speaker": "B",
        "name": "那須野つつじ",
        "text": "朝食の和洋バイキングも絶品揃い！地元の新鮮な恵みたっぷりじゃ！",
        "bg_type": "image",
        "bg_src": "c:/Users/user/Desktop/ご縁ガール/assets/nasu_midcity_breakfast.jpg",
        "tag": "POINT 2: 絶品朝食バイキング"
    },
    {
        "speaker": "A",
        "name": "狩野みるく",
        "text": "駅近で観光にもビジネスにもアクセス抜群！週末旅行に絶対おすすめです！",
        "bg_type": "video",
        "bg_src": "c:/Users/user/Desktop/ご縁ガール/assets/kling-ai-hotel-video.mp4",
        "tag": "アクセス＆観光の拠点"
    },
    {
        "speaker": "B",
        "name": "那須野つつじ",
        "text": "詳しくはプロフィールのリンクから予約するのじゃ〜！待っておるぞ！",
        "bg_type": "image",
        "bg_src": "c:/Users/user/Desktop/ご縁ガール/assets/nasu_midcity_exterior.jpg",
        "tag": "限定プラン受付中！"
    }
]

def load_img(path):
    if not os.path.exists(path): return None
    data = np.fromfile(path, dtype=np.uint8)
    return cv2.imdecode(data, cv2.IMREAD_COLOR)

import json
import requests

def generate_voicevox_audio(text, speaker_id=20, output_path="voice.wav", host="http://127.0.0.1:50021"):
    try:
        # 1. audio_query
        q_res = requests.post(f"{host}/audio_query", params={"text": text, "speaker": speaker_id}, timeout=3)
        if q_res.status_code != 200:
            return False
        query_data = q_res.json()
        
        # 2. synthesis
        s_res = requests.post(f"{host}/synthesis", params={"speaker": speaker_id}, headers={"Content-Type": "application/json"}, data=json.dumps(query_data), timeout=10)
        if s_res.status_code == 200:
            with open(output_path, "wb") as f:
                f.write(s_res.content)
            return True
    except Exception:
        pass
    return False

def generate_dialogue_audio():
    print("[1/3] Generating multi-speaker TTS dialogue (Mochiko-san & Sayo / AI)...")
    client = OpenAI(api_key=os.getenv('OPENAI_API_KEY'))
    audio_files = []
    durations = []
    
    # Check if local VOICEVOX is running
    voicevox_active = False
    try:
        ver_res = requests.get("http://127.0.0.1:50021/version", timeout=1)
        voicevox_active = (ver_res.status_code == 200)
    except Exception:
        voicevox_active = False
        
    print(f"      VOICEVOX engine status: {'ONLINE (Local 50021)' if voicevox_active else 'OFFLINE (Fallback to OpenAI TTS)'}")

    for i, line in enumerate(SCRIPT):
        # Character A: もち子さん (VOICEVOX ID 20) / Character B: 小夜/SAYO (VOICEVOX ID 46)
        vv_speaker_id = 20 if line["speaker"] == 'A' else 46
        vv_speaker_name = "もち子さん" if line["speaker"] == 'A' else "小夜/SAYO"
        fallback_voice = 'nova' if line["speaker"] == 'A' else 'shimmer'
        out_path = os.path.join(OUTPUT_DIR, f"line_{i}_{line['speaker']}.wav")
        
        generated = False
        if voicevox_active:
            generated = generate_voicevox_audio(line["text"], speaker_id=vv_speaker_id, output_path=out_path)
            if generated:
                print(f"  Line {i+1} ({line['name']}): VOICEVOX [{vv_speaker_name}] (ID: {vv_speaker_id})")
                
        if not generated:
            out_path = os.path.join(OUTPUT_DIR, f"line_{i}_{line['speaker']}.mp3")
            try:
                print(f"  Line {i+1} ({line['name']}): OpenAI TTS [{fallback_voice}]")
            except Exception:
                pass
            resp = client.audio.speech.create(model='tts-1', voice=fallback_voice, input=line["text"])
            resp.stream_to_file(out_path)
        
        # Check audio length
        data, sr = sf.read(out_path)
        dur = len(data) / sr
        audio_files.append(out_path)
        durations.append(dur)
        line["duration"] = dur
        
    # Concatenate all audio lines with FFmpeg
    concat_list = os.path.join(OUTPUT_DIR, "concat_audio.txt")
    with open(concat_list, "w", encoding="utf-8") as f:
        for a in audio_files:
            f.write(f"file '{a.replace('\\', '/')}'\n")
            
    dialogue_wav = os.path.join(OUTPUT_DIR, "full_dialogue.wav")
    cmd = [FFMPEG_EXE, "-y", "-f", "concat", "-safe", "0", "-i", concat_list, "-c", "copy", dialogue_wav]
    subprocess.run(cmd, check=True)
    
    total_dur = sum(durations)
    print(f"      Full dialogue audio generated: {total_dur:.2f}s")
    return total_dur, dialogue_wav

def render_duo_video(total_duration, dialogue_wav):
    print(f"[2/3] Rendering 2-character dialogue video with background videos & images ({total_duration:.2f}s)...")
    fps = 30
    total_frames = int(total_duration * fps)
    
    # Calculate scene timeline
    cur_t = 0.0
    for line in SCRIPT:
        line["start_t"] = cur_t
        line["end_t"] = cur_t + line["duration"]
        cur_t += line["duration"]

    # Preload Character A (Milk) and B (Tsutsuji)
    char_a_raw = Image.open(CHAR_A_PATH).convert("RGBA") if os.path.exists(CHAR_A_PATH) else None
    char_b_raw = Image.open(CHAR_B_PATH).convert("RGBA") if os.path.exists(CHAR_B_PATH) else None
    logo_img = Image.open(LOGO_PATH).convert("RGBA").resize((260, 95)) if os.path.exists(LOGO_PATH) else None
    
    # Resize Characters to fit 2-shot layout (height ~1150px)
    target_char_h = 1150
    if char_a_raw:
        w_a, h_a = char_a_raw.size
        new_w_a = int(w_a * (target_char_h / h_a))
        char_a_base = char_a_raw.resize((new_w_a, target_char_h), Image.Resampling.LANCZOS)
    else:
        char_a_base = None

    if char_b_raw:
        w_b, h_b = char_b_raw.size
        new_w_b = int(w_b * (target_char_h / h_b))
        char_b_base = char_b_raw.resize((new_w_b, target_char_h), Image.Resampling.LANCZOS)
    else:
        char_b_base = None

    # Pre-open video capture for background video clips
    video_caps = {}
    for line in SCRIPT:
        if line["bg_type"] == "video" and line["bg_src"] not in video_caps:
            if os.path.exists(line["bg_src"]):
                video_caps[line["bg_src"]] = cv2.VideoCapture(line["bg_src"])

    # Pre-load background images
    img_bgs = {}
    for line in SCRIPT:
        if line["bg_type"] == "image" and line["bg_src"] not in img_bgs:
            bgr = load_img(line["bg_src"])
            if bgr is not None:
                h, w, _ = bgr.shape
                tw = int(h * 9 / 16)
                sx = max(0, (w - tw) // 2)
                crop = bgr[:, sx:sx+tw]
                resized = cv2.resize(crop, (1080, 1920))
                img_bgs[line["bg_src"]] = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB)

    fonts = {
        "title": ImageFont.truetype(FONT_PATH, 52),
        "sub": ImageFont.truetype(FONT_PATH, 28),
        "tag": ImageFont.truetype(FONT_PATH, 38),
        "speaker": ImageFont.truetype(FONT_PATH, 34),
        "telop": ImageFont.truetype(FONT_PATH, 44)
    }

    temp_video = os.path.join(OUTPUT_DIR, "temp_duo_stream.mp4")
    fourcc = cv2.VideoWriter_fourcc(*'mp4v')
    out = cv2.VideoWriter(temp_video, fourcc, fps, (1080, 1920))

    for f in range(total_frames):
        t = f / fps
        # Find active line
        curr_line = SCRIPT[-1]
        for line in SCRIPT:
            if line["start_t"] <= t < line["end_t"]:
                curr_line = line
                break

        line_t = t - curr_line["start_t"]
        line_prog = min(1.0, max(0.0, line_t / curr_line["duration"]))

        # 1. Background Frame (Video or Image)
        if curr_line["bg_type"] == "video" and curr_line["bg_src"] in video_caps:
            cap = video_caps[curr_line["bg_src"]]
            ret, vframe = cap.read()
            if not ret:
                cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                ret, vframe = cap.read()
            if ret:
                # Crop to 9:16
                vh, vw, _ = vframe.shape
                v_target_w = int(vh * 9 / 16)
                vsx = max(0, (vw - v_target_w) // 2)
                vcrop = vframe[:, vsx:vsx+v_target_w]
                frame_bg = cv2.resize(cv2.cvtColor(vcrop, cv2.COLOR_BGR2RGB), (1080, 1920))
            else:
                frame_bg = np.zeros((1920, 1080, 3), dtype=np.uint8)
        else:
            base_img = img_bgs.get(curr_line["bg_src"])
            if base_img is not None:
                # Subtle Ken Burns zoom (1.0 to 1.05)
                zoom = 1.0 + 0.05 * line_prog
                zh = int(1920 / zoom)
                zw = int(1080 / zoom)
                zy = (1920 - zh) // 2
                zx = (1080 - zw) // 2
                frame_bg = cv2.resize(base_img[zy:zy+zh, zx:zx+zw], (1080, 1920))
            else:
                frame_bg = np.zeros((1920, 1080, 3), dtype=np.uint8)

        # Apply dark gradient top/bottom for text readability
        overlay = frame_bg.copy()
        for y in range(380):
            alpha = (1.0 - y / 380.0) * 0.72
            overlay[y, :] = (overlay[y, :] * (1 - alpha)).astype(np.uint8)
        for y in range(1200, 1920):
            alpha = ((y - 1200) / 720.0) * 0.70
            overlay[y, :] = (overlay[y, :] * (1 - alpha)).astype(np.uint8)

        pil_frame = Image.fromarray(overlay)

        # 2. Draw 2 Characters with Active Speaker Animation
        is_a_active = (curr_line["speaker"] == "A")
        is_b_active = (curr_line["speaker"] == "B")

        # Speaker A (Milk - Left): -120px to 450px
        if char_a_base:
            bounce_a = int(np.sin(t * 8.0) * 12) if is_a_active else int(np.sin(t * 2.5) * 4)
            scale_a = 1.04 if is_a_active else 0.94
            # render with scale
            w_a, h_a = char_a_base.size
            drawn_a = char_a_base.resize((int(w_a * scale_a), int(h_a * scale_a)), Image.Resampling.BILINEAR) if scale_a != 1.0 else char_a_base
            pos_x_a = -80 if is_a_active else -110
            pos_y_a = 780 + bounce_a if is_a_active else 820 + bounce_a
            # paste
            pil_frame.paste(drawn_a, (pos_x_a, pos_y_a), drawn_a)

        # Speaker B (Tsutsuji - Right): 500px to 1100px
        if char_b_base:
            bounce_b = int(np.sin(t * 8.0) * 12) if is_b_active else int(np.sin(t * 2.5) * 4)
            scale_b = 1.04 if is_b_active else 0.94
            w_b, h_b = char_b_base.size
            drawn_b = char_b_base.resize((int(w_b * scale_b), int(h_b * scale_b)), Image.Resampling.BILINEAR) if scale_b != 1.0 else char_b_base
            pos_x_b = 400 if is_b_active else 430
            pos_y_b = 780 + bounce_b if is_b_active else 820 + bounce_b
            pil_frame.paste(drawn_b, (pos_x_b, pos_y_b), drawn_b)

        draw = ImageDraw.Draw(pil_frame)

        # 3. Top Header
        draw.text((45, 65), "那須ミッドシティホテル", font=fonts["title"], fill=(255, 255, 255), stroke_width=4, stroke_fill=(10, 20, 50))
        draw.text((45, 135), "公式アンバサダー 狩野みるく＆那須野つつじが現地レポ！", font=fonts["sub"], fill=(255, 225, 100))

        # 4. Scene Tag (Top Right)
        tag_text = curr_line["tag"]
        draw.rounded_rectangle([580, 250, 1040, 330], radius=16, fill=(230, 30, 80, 230), outline=(255, 255, 255), width=2)
        draw.text((610, 265), tag_text, font=fonts["tag"], fill=(255, 255, 255))

        # 5. Dialogue Speaker Badge & Subtitle Telop
        spk_name = curr_line["name"]
        if is_a_active:
            badge_color = (240, 60, 120) # Pink
            badge_x = 80
            telop_color = (255, 245, 100) # Gold
        else:
            badge_color = (40, 140, 240) # Bright Blue
            badge_x = 750
            telop_color = (130, 255, 180) # Lime Cyan

        # Speaker name badge
        draw.rounded_rectangle([badge_x, 1680, badge_x + 250, 1740], radius=12, fill=badge_color, outline=(255, 255, 255), width=2)
        draw.text((badge_x + 25, 1690), spk_name, font=fonts["speaker"], fill=(255, 255, 255), stroke_width=2, stroke_fill=(0, 0, 0))

        # Telop
        telop_text = curr_line["text"]
        bbox = fonts["telop"].getbbox(telop_text)
        tw = bbox[2] - bbox[0]
        tx = max(40, (1080 - tw) // 2)
        ty = 1765
        draw.rounded_rectangle([tx - 25, ty - 12, tx + tw + 25, ty + 68], radius=20, fill=(10, 15, 30, 235), outline=(255, 215, 0), width=3)
        draw.text((tx, ty), telop_text, font=fonts["telop"], fill=telop_color, stroke_width=4, stroke_fill=(0, 0, 0))

        # Logo
        if logo_img:
            pil_frame.paste(logo_img, (780, 55), logo_img)

        # Write frame
        frame_bgr = cv2.cvtColor(np.array(pil_frame), cv2.COLOR_RGB2BGR)
        out.write(frame_bgr)

        if f % 150 == 0:
            print(f"  Frame {f}/{total_frames} ({f/total_frames*100:.1f}%) rendered")

    out.release()
    for cap in video_caps.values():
        cap.release()

    # 6. Mix with Audio + BGM
    final_mp4 = os.path.join(OUTPUT_DIR, "duo_dialogue_short_final.mp4")
    print("[3/3] Mixing dialogue audio & BGM...")
    cmd = [
        FFMPEG_EXE, "-y",
        "-i", temp_video,
        "-i", dialogue_wav,
        "-i", BGM_PATH,
        "-filter_complex", "[1:a]volume=1.15[v];[2:a]volume=0.18[b];[v][b]amix=inputs=2:duration=first[a]",
        "-map", "0:v",
        "-map", "[a]",
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-b:a", "192k",
        "-shortest",
        final_mp4
    ]
    subprocess.run(cmd, check=True)
    print(f"=== 2-CHARACTER DIALOGUE SHORT VIDEO COMPLETED: {final_mp4} ===")
    return final_mp4

if __name__ == '__main__':
    dur, wav = generate_dialogue_audio()
    final_file = render_duo_video(dur, wav)
    # Copy to project assets
    dest = "c:/Users/user/Desktop/ご縁ガール/assets/ai-production-sample.mp4"
    import shutil
    shutil.copyfile(final_file, dest)
    print(f"Copied final duo video to assets: {dest}")
