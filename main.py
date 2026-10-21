"""
企業・店舗紹介SNSショート動画 全自動生成パイプライン - ルートエントリーポイント
main.py
"""

import sys
from pathlib import Path

# ルートディレクトリ設定
ROOT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT_DIR))

from video_studio.main import main

if __name__ == "__main__":
    main()
