"""
ご縁ガール AIショート動画自動制作スタジオ 起動ランチャー
使い方: python run_studio.py
"""

import sys
import subprocess
from pathlib import Path

def main():
    app_path = Path(__file__).resolve().parent / "video_studio" / "app.py"
    port = "8501"

    print("=" * 70)
    print("🎬 ご縁ガール AIショート動画自動制作スタジオ を起動しています...")
    print(f"■ URL: http://localhost:{port}")
    print("■ 停止方法: Ctrl + C")
    print("=" * 70)

    cmd = [
        sys.executable, "-m", "streamlit", "run",
        str(app_path),
        "--server.port", port,
        "--server.headless", "false"
    ]
    subprocess.run(cmd)

if __name__ == "__main__":
    main()
