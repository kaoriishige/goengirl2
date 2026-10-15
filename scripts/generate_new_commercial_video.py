"""
ご縁ガール AIショート動画自動生成パイプライン
(那須ミッドシティホテル様向け 完全オリジナル新作ショート動画)
OpenAI TTS による高品位音声生成 + MoviePy/OpenCV/Pillow による実写×キャラクター9:16縦型合成
"""

import os
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from moviepy import (
    AudioFileClip,
    CompositeAudioClip,
    CompositeVideoClip,
    ImageClip,
    concatenate_audioclips,
    concatenate_videoclips
)
from dotenv import load_dotenv
from openai import OpenAI

# 1. 環境初期化
load_dotenv(r"c:\Users\user\Desktop\ご縁ガール\.env")
openai_client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))

BASE_DIR = r"c:\Users\user\Desktop\ご縁ガール"
ASSETS_DIR = os.path.join(BASE_DIR, "assets")
SCRATCH_DIR = r"C:\Users\user\.gemini\antigravity-ide\brain\a38a75e6-4d11-4ca6-ac00-caee6325597d\scratch\new_video"
os.makedirs(SCRATCH_DIR, exist_ok=True)

OUT_VIDEO_PATH = os.path.join(BASE_DIR, "assets", "nasu_midcity_ai_production_new.mp4")
FONT_PATH = r"C:\Windows\Fonts\YuGothB.ttc"
if not os.path.exists(FONT_PATH):
    FONT_PATH = r"C:\Windows\Fonts\meiryo.ttc"

WIDTH, HEIGHT = 720, 1280
FPS = 24

# 2. シーン定義（那須ミッドシティホテル公式実データ）
SCENES = [
    {
        "id": 1,
        "bg": os.path.join(ASSETS_DIR, "nasu_midcity_exterior.jpg"),
        "hook": "那須塩原駅 西口徒歩3分！",
        "milk_script": "こんにちは！那須塩原駅西口から徒歩3分の那須ミッドシティホテルをご案内します！",
        "moo_script": "新幹線降りてすぐ着くモー！アクセス抜群だモー！"
    },
    {
        "id": 2,
        "bg": os.path.join(ASSETS_DIR, "nasu_midcity_room.jpg"),
        "hook": "広々清潔！全室Wi-Fi完備",
        "milk_script": "お部屋は清潔広々で、全室無料Wi-Fiと加湿空気清浄機を完備しています！",
        "moo_script": "ベッドもふかふかで出張にも旅行にも超快適だモー！"
    },
    {
        "id": 3,
        "bg": os.path.join(ASSETS_DIR, "nasu_midcity_breakfast.jpg"),
        "hook": "絶品！地元野菜の朝食バイキング",
        "milk_script": "レストラン『オールヴォワール』の朝食ビュッフェが大人気！",
        "moo_script": "地元那須の新鮮野菜がモ〜たまらん！朝から元気いっぱいだモー！"
    },
    {
        "id": 4,
        "bg": os.path.join(ASSETS_DIR, "nasu_midcity_real_lobby.jpg"),
        "hook": "普通車駐車場無料！観光の拠点に",
        "milk_script": "普通車の駐車場は完全無料！黒磯板室インターからも10分だよ！",
        "moo_script": "ロビーには等身大のみるくも待ってるんだモー！"
    },
    {
        "id": 5,
        "bg": os.path.join(ASSETS_DIR, "nasu_midcity_exterior.jpg"),
        "hook": "公式サイトからの予約がお得！",
        "milk_script": "那須の旅やお仕事の拠点なら那須ミッドシティホテル！",
        "moo_script": "公式サイトから今すぐ予約するんだモー！"
    }
]

print("=== 1. Generating Voices via OpenAI TTS ===")
scene_audio_clips = []
scene_durations = []

for sc in SCENES:
    sid = sc["id"]
    milk_audio_path = os.path.join(SCRATCH_DIR, f"scene_{sid}_milk.mp3")
    moo_audio_path = os.path.join(SCRATCH_DIR, f"scene_{sid}_moo.mp3")

    # みるくボイス (nova: 明るく可愛いアニメ女子声)
    res1 = openai_client.audio.speech.create(
        model="tts-1",
        voice="nova",
        speed=1.15,
        input=sc["milk_script"]
    )
    res1.stream_to_file(milk_audio_path)

    # モーちゃんボイス (fable: 元気でお茶目なマスコット声)
    res2 = openai_client.audio.speech.create(
        model="tts-1",
        voice="fable",
        speed=1.10,
        input=sc["moo_script"]
    )
    res2.stream_to_file(moo_audio_path)

    clip1 = AudioFileClip(milk_audio_path)
    clip2 = AudioFileClip(moo_audio_path)

    combined_audio = concatenate_audioclips([clip1, clip2])
    scene_audio_clips.append(combined_audio)
    dur = combined_audio.duration
    scene_durations.append(dur)
    print(f"  Scene {sid}: Milk {clip1.duration:.1f}s, Moo {clip2.duration:.1f}s -> Total: {dur:.1f}s")

total_duration = sum(scene_durations)
print(f"Total Video Duration: {total_duration:.1f}s")

# 3. キャラクター画像の読み込みと最適化
char_img_orig = Image.open(os.path.join(ASSETS_DIR, "karino-milk.png")).convert("RGBA")
# アスペクト比を保ってリサイズ（高さ約 620px）
char_w = int(char_img_orig.width * (620 / char_img_orig.height))
char_img = char_img_orig.resize((char_w, 620), Image.Resampling.LANCZOS)

print("=== 2. Rendering Frames and Video Clips ===")
font_hook = ImageFont.truetype(FONT_PATH, 32)
font_telop = ImageFont.truetype(FONT_PATH, 24)
font_badge = ImageFont.truetype(FONT_PATH, 16)
font_logo = ImageFont.truetype(FONT_PATH, 16)

video_clips = []

for idx, sc in enumerate(SCENES):
    dur = scene_durations[idx]
    bg_orig = Image.open(sc["bg"]).convert("RGB")
    
    # 背景画像を 9:16 (720x1280) にクロップ＆フィット
    scale = max(WIDTH / bg_orig.width, HEIGHT / bg_orig.height) * 1.05
    new_w, new_h = int(bg_orig.width * scale), int(bg_orig.height * scale)
    bg_scaled = bg_orig.resize((new_w, new_h), Image.Resampling.LANCZOS)

    # 1フレーム生成関数
    def make_frame(t, bg_base=bg_scaled, sc_data=sc, scene_dur=dur):
        # 1. 背景の Ken Burns ズーム
        progress = t / max(0.1, scene_dur)
        zoom = 1.0 + progress * 0.08
        cur_w, cur_h = int(WIDTH * zoom), int(HEIGHT * zoom)
        
        # クロップ中心
        cx = (bg_base.width - cur_w) // 2
        cy = (bg_base.height - cur_h) // 2
        frame_pil = bg_base.crop((cx, cy, cx + cur_w, cy + cur_h)).resize((WIDTH, HEIGHT), Image.Resampling.BILINEAR)

        # 2. キャラクター描画（呼吸＋跳ねアニメーション）
        bounce = math.sin(t * 8) * 6
        char_x = WIDTH - char_img.width + 10
        char_y = int(HEIGHT - char_img.height - 30 + bounce)
        
        # 透過オーバーレイ
        frame_pil.paste(char_img, (char_x, char_y), char_img)

        # 3. 画面上部：フックタイトル帯
        draw = ImageDraw.Draw(frame_pil, "RGBA")
        
        # フックタイトル座布団
        tx, ty, tw, th = 30, 60, WIDTH - 60, 70
        draw.rounded_rectangle([tx, ty, tx + tw, ty + th], radius=16, fill=(15, 23, 42, 225), outline=(251, 191, 36), width=3)
        
        # テキスト中央揃え
        bbox = draw.textbbox((0, 0), sc_data["hook"], font=font_hook)
        text_w = bbox[2] - bbox[0]
        text_h = bbox[3] - bbox[1]
        draw.text((tx + (tw - text_w) // 2, ty + (th - text_h) // 2 - 2), sc_data["hook"], fill=(251, 191, 36), font=font_hook)

        # 4. 画面下部：字幕テロップ座布団（話者に合わせてカラーとセリフ切り替え）
        # 前半はみるく、後半はモーちゃん
        is_milk = t < (scene_dur * 0.52)
        speaker_name = "🌸 狩野みるく" if is_milk else "🐮 牛のモーちゃん"
        speaker_color = (255, 46, 126) if is_milk else (2, 132, 199)
        current_subtitle = sc_data["milk_script"] if is_milk else sc_data["moo_script"]

        bx, by, bw, bh = 25, HEIGHT - 220, WIDTH - 50, 140
        draw.rounded_rectangle([bx, by, bx + bw, by + bh], radius=18, fill=(15, 23, 42, 235), outline=speaker_color, width=4)

        # 話者バッジ
        draw.rounded_rectangle([bx + 16, by - 16, bx + 180, by + 18], radius=8, fill=speaker_color)
        draw.text((bx + 26, by - 12), speaker_name, fill=(255, 255, 255), font=font_badge)

        # 字幕本文（自動折り返し）
        line1 = current_subtitle[:22]
        line2 = current_subtitle[22:] if len(current_subtitle) > 22 else ""
        draw.text((bx + 24, by + 34), line1, fill=(255, 255, 255), font=font_telop)
        if line2:
            draw.text((bx + 24, by + 74), line2, fill=(255, 255, 255), font=font_telop)

        # 5. 右上：公式ロゴ透かし
        draw.text((WIDTH - 290, 32), "🌸 那須ミッドシティホテル × ご縁ガール", fill=(255, 255, 255, 220), font=font_logo)

        return np.array(frame_pil)

    # MoviePy ImageClip から動画クリップ作成
    from moviepy import VideoClip
    clip = VideoClip(make_frame, duration=dur)
    clip = clip.with_audio(scene_audio_clips[idx])
    video_clips.append(clip)
    print(f"  Processed Video Clip {idx+1}/{len(SCENES)}")

# 全シーンを結合
print("=== 3. Concatenating and Exporting Final MP4 ===")
final_video = concatenate_videoclips(video_clips, method="compose")
final_video.write_videofile(
    OUT_VIDEO_PATH,
    fps=FPS,
    codec="libx264",
    audio_codec="aac",
    temp_audiofile=os.path.join(SCRATCH_DIR, "temp-audio.m4a"),
    remove_temp=True
)

print(f"🎉 SUCCESS! Generated new commercial video: {OUT_VIDEO_PATH}")
print(f"File Size: {os.path.getsize(OUT_VIDEO_PATH):,} bytes")
