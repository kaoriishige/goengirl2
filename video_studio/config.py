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
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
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
    "top_margin": 260,       # 上部セーフマージン (px)
    "bottom_margin": 460,    # 下部セーフマージン (px)
    "horizontal_margin": 90, # 左右セーフマージン (px)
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

def get_japanese_font_path(bold: bool = True) -> str:
    """利用可能な日本語フォントパスを返す"""
    if bold:
        candidates = [
            r"C:\Windows\Fonts\meiryob.ttc",
            r"C:\Windows\Fonts\YuGothB.ttc",
            r"C:\Windows\Fonts\meiryo.ttc",
        ] + FONT_CANDIDATES
    else:
        candidates = FONT_CANDIDATES

    for path in candidates:
        if os.path.exists(path):
            return path
    return "Arial"


# 出力先ディレクトリ
DELIVERABLES_DIR = BASE_DIR / "deliverables"
SCRATCH_DIR = BASE_DIR / "scratch" / "video_studio"

DELIVERABLES_DIR.mkdir(parents=True, exist_ok=True)
SCRATCH_DIR.mkdir(parents=True, exist_ok=True)

# 公式キャラクターアセット定義
CHARACTERS = {
    "karino-milk": {
        "id": "karino-milk",
        "name": "狩野みるく",
        "tagline": "那須塩原の魅力を届ける元気な看板娘",
        "first_person": "みるく",
        "image_path": str(ASSETS_DIR / "karino-milk.png"),
        "theme_color": "#ff3388",
        "bg_badge": "#ffe6f0",
        "voice_name": "ja-JP-NanamiNeural",
        "openai_voice": "nova",
        "sample_topics": ["那須塩原", "温泉", "カフェ", "ホテル", "グルメ", "スイーツ"]
    },
    "nasuno-tsutsuji": {
        "id": "nasuno-tsutsuji",
        "name": "那須乃つつじ",
        "tagline": "由緒ある高福寺の静寂に佇む清楚な宮中礼服の乙女",
        "first_person": "私（つつじ）",
        "image_path": str(ASSETS_DIR / "nasuno-tsutsuji-hd.png"),
        "theme_color": "#7c3aed",
        "bg_badge": "#ede9fe",
        "voice_name": "ja-JP-NanamiNeural",
        "openai_voice": "shimmer",
        "sample_topics": ["歴史", "寺社仏閣", "和菓子", "文化", "伝統", "体験"]
    },
    "otawara-chika": {
        "id": "otawara-chika",
        "name": "大俵ちか",
        "tagline": "光丸山法輪寺で勇ましい弓道着姿でご縁を放つ勝気な看板娘",
        "first_person": "ちか",
        "image_path": str(ASSETS_DIR / "otawara-chika.png"),
        "theme_color": "#d97706",
        "bg_badge": "#fef3c7",
        "voice_name": "ja-JP-KeitaNeural",
        "openai_voice": "alloy",
        "sample_topics": ["大田原", "名物", "パワースポット", "自然", "アクティビティ"]
    }
}

# デフォルト背景画像サンプル (実写ストック)
DEFAULT_BACKGROUND_SAMPLES = [
    str(ASSETS_DIR / "nasu_midcity_exterior.jpg"),
    str(ASSETS_DIR / "nasu_midcity_real_lobby.jpg"),
    str(ASSETS_DIR / "nasu_midcity_room.jpg"),
    str(ASSETS_DIR / "nasu_midcity_breakfast.jpg"),
]

# デフォルトキャラクター設定（かりの みるく）
DEFAULT_CHARACTER = {
    "id": "karino-milk",
    "name": "かりの みるく",
    "image_path": str(ASSETS_DIR / "karino-milk.png"),
    "voicevox_speaker_id": 2,  # 四国めたん ノーマル
    "first_person": "私",
    "tone": "明るく元気で親しみやすい那須弁まじりのガイド口調"
}

