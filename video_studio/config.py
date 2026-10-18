import os
import sys
from pathlib import Path
from dotenv import load_dotenv

# プロジェクトルートディレクトリの検出と .env ロード
BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

# APIキー設定
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY") or os.getenv("OPEN_AI_API", "")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
KLING_API_KEY = os.getenv("KLING_API_KEY", "")

# FFmpeg パス自動検出 (imageio-ffmpeg または システムPATH)
FFMPEG_PATH = None
try:
    import imageio_ffmpeg
    FFMPEG_PATH = imageio_ffmpeg.get_ffmpeg_exe()
except Exception:
    import shutil
    FFMPEG_PATH = shutil.which("ffmpeg") or "ffmpeg"

# 縦型ショート動画の標準規格 (9:16)
VIDEO_WIDTH = 1080
VIDEO_HEIGHT = 1920
FPS = 30
SCENE_COUNT = 4
SCENE_DURATION = 10.0  # 1シーンあたり10秒
TOTAL_DURATION = 40.0  # 計40秒

# SNS表示最適化セーフゾーン (Instagram Reels / TikTok / YouTube Shorts)
# 上部: ヘッダー/検索バー/音楽情報等による被り回避
# 下部: アカウント名/キャプション/いいねボタン等による被り回避
# 左右: 各種アクションアイコンによる被り回避
SAFE_ZONE = {
    "top_margin": 260,       # 上部セーフマージン (px)
    "bottom_margin": 460,    # 下部セーフマージン (px)
    "horizontal_margin": 90, # 左右セーフマージン (px)
    # 有効コンテンツエリア: y = 260 〜 (1920 - 460 = 1460)
}

# 日本語フォント探索候補
FONT_CANDIDATES = [
    r"C:\Windows\Fonts\meiryo.ttc",
    r"C:\Windows\Fonts\meiryob.ttc",
    r"C:\Windows\Fonts\msgothic.ttc",
    r"C:\Windows\Fonts\yumin.ttf",
    r"C:\Windows\Fonts\YuGothB.ttc",
    "/System/Library/Fonts/Hiragino Sans GB.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
]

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
    return "Arial"  # フォールバック

# 公式キャラクターアセット定義
CHARACTERS = {
    "karino-milk": {
        "id": "karino-milk",
        "name": "狩野みるく",
        "tagline": "那須塩原の魅力を届ける元気な看板娘",
        "first_person": "みるく",
        "image_path": str(BASE_DIR / "assets" / "karino-milk.png"),
        "theme_color": "#ff3388",
        "bg_badge": "#ffe6f0",
        "voice_name": "ja-JP-NanamiNeural",  # edge-tts voice
        "openai_voice": "nova",
        "sample_topics": ["那須塩原", "温泉", "カフェ", "ホテル", "グルメ", "スイーツ"]
    },
    "nasuno-tsutsuji": {
        "id": "nasuno-tsutsuji",
        "name": "那須乃つつじ",
        "tagline": "由緒ある高福寺の静寂に佇む清楚な宮中礼服の乙女",
        "first_person": "私（つつじ）",
        "image_path": str(BASE_DIR / "assets" / "nasuno-tsutsuji-hd.png"),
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
        "image_path": str(BASE_DIR / "assets" / "otawara-chika.png"),
        "theme_color": "#d97706",
        "bg_badge": "#fef3c7",
        "voice_name": "ja-JP-KeitaNeural",
        "openai_voice": "alloy",
        "sample_topics": ["大田原", "名物", "パワースポット", "自然", "アクティビティ"]
    }
}

# デフォルト背景画像サンプル (実写ストック)
DEFAULT_BACKGROUND_SAMPLES = [
    str(BASE_DIR / "assets" / "nasu_midcity_exterior.jpg"),
    str(BASE_DIR / "assets" / "nasu_midcity_real_lobby.jpg"),
    str(BASE_DIR / "assets" / "nasu_midcity_room.jpg"),
    str(BASE_DIR / "assets" / "nasu_midcity_breakfast.jpg"),
]

# 出力先ディレクトリ
DELIVERABLES_DIR = BASE_DIR / "deliverables"
SCRATCH_DIR = BASE_DIR / "scratch" / "video_studio"

DELIVERABLES_DIR.mkdir(parents=True, exist_ok=True)
SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
