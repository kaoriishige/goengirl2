"""
企業・店舗紹介SNSショート動画 全自動生成パイプライン - 設定モジュール
video_studio/config.py
"""

import os
import sys
import shutil
from pathlib import Path
from dotenv import load_dotenv

# プロジェクトルートディレクトリの検出と .env ロード
BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

# ディレクトリパス設定
VIDEO_STUDIO_DIR = BASE_DIR / "video_studio"
OUTPUTS_DIR = BASE_DIR / "outputs"
TEMP_DIR = OUTPUTS_DIR / "temp"
TEMP_AUDIO_DIR = TEMP_DIR / "audio"
TEMP_VIDEO_DIR = TEMP_DIR / "video"
TEMP_IMAGES_DIR = TEMP_DIR / "images"
DIST_DIR = BASE_DIR / "dist"
ASSETS_DIR = BASE_DIR / "assets"

# 必要なディレクトリの自動生成
for d in [OUTPUTS_DIR, TEMP_DIR, TEMP_AUDIO_DIR, TEMP_VIDEO_DIR, TEMP_IMAGES_DIR, DIST_DIR]:
    d.mkdir(parents=True, exist_ok=True)

# APIキー設定
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
VOICEVOX_API_URL = os.getenv("VOICEVOX_API_URL", "http://127.0.0.1:50021")
VOICEVOX_SPEAKER_ID = int(os.getenv("VOICEVOX_SPEAKER_ID", "2"))  # 2: 四国めたん ノーマル等
LIVEPORTRAIT_API_KEY = os.getenv("LIVEPORTRAIT_API_KEY", "")
LIVEPORTRAIT_API_URL = os.getenv("LIVEPORTRAIT_API_URL", "")
HEDRA_API_KEY = os.getenv("HEDRA_API_KEY", "")

# FFmpeg パス自動検出 (imageio-ffmpeg または システムPATH)
FFMPEG_PATH = "ffmpeg"
try:
    import imageio_ffmpeg
    FFMPEG_PATH = imageio_ffmpeg.get_ffmpeg_exe()
except Exception:
    which_ffmpeg = shutil.which("ffmpeg")
    if which_ffmpeg:
        FFMPEG_PATH = which_ffmpeg

# 縦型ショート動画規格 (9:16)
VIDEO_WIDTH = 1080
VIDEO_HEIGHT = 1920
FPS = 30
SCENE_COUNT = 4
SCENE_DURATION = 10.0  # 1シーン10秒
TOTAL_DURATION = 40.0  # 計40秒

# SNS表示最適化セーフゾーン (Instagram Reels / TikTok / YouTube Shorts)
# 上下UIに被らない安全表示領域: Y座標 400px 〜 1500px 内
SAFE_ZONE = {
    "top_limit": 400,        # 上部UI回避限界 (px)
    "bottom_limit": 1500,    # 下部キャプション・UI回避限界 (px)
    "center_y": 950,         # テロップ中心推奨Y座標
    "side_margin": 80        # 左右マージン (px)
}

# 日本語フォント候補 (太丸ゴシック・視認性重視)
FONT_CANDIDATES = [
    r"C:\Windows\Fonts\meiryob.ttc",   # メイリオ Bold
    r"C:\Windows\Fonts\YuGothB.ttc",   # 游ゴシック Bold
    r"C:\Windows\Fonts\msgothic.ttc",  # MSゴシック
    r"C:\Windows\Fonts\meiryo.ttc",
    "/System/Library/Fonts/Hiragino Sans GB.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
]

def get_font_path() -> str:
    """利用可能な日本語太字フォントパスを取得"""
    for candidate in FONT_CANDIDATES:
        if os.path.exists(candidate):
            return candidate
    return ""

# デフォルトキャラクター設定（かりの みるく）
DEFAULT_CHARACTER = {
    "id": "karino-milk",
    "name": "かりの みるく",
    "image_path": str(ASSETS_DIR / "karino-milk.png"),
    "voicevox_speaker_id": 2,  # 四国めたん ノーマル
    "first_person": "私",
    "tone": "明るく元気で親しみやすい那須弁まじりのガイド口調"
}
