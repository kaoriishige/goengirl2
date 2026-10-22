"""
Kling AI (via fal.ai) による本物の生成AIショート動画生成モジュール
video_studio/kling_generator.py
"""

import os
import sys
import logging
import urllib.request
from pathlib import Path
from typing import Dict, Any, Optional

import fal_client
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

logger = logging.getLogger(__name__)

# fal.ai API キー設定
FAL_KEY = os.getenv("FAL_API_KEY", "")
if FAL_KEY:
    os.environ["FAL_KEY"] = FAL_KEY


def generate_kling_video_clip(
    prompt: str,
    output_mp4_path: str,
    aspect_ratio: str = "9:16",
    duration: str = "5"
) -> str:
    """
    fal.ai 経由で Kling AI (kling-video v1 standard) にプロンプトを送り、
    本物のAI動画（MP4）を生成してダウンロード保存する。
    """
    os.makedirs(os.path.dirname(output_mp4_path), exist_ok=True)
    logger.info(f"🎬 [Kling AI] 動画生成リクエスト送信中: 『{prompt[:30]}...』 (aspect={aspect_ratio}, duration={duration}s)")

    result = fal_client.subscribe(
        "fal-ai/kling-video/v1/standard/text-to-video",
        arguments={
            "prompt": prompt,
            "aspect_ratio": aspect_ratio,
            "duration": str(duration)
        },
        with_logs=True
    )

    logger.info(f"✅ [Kling AI] レンダリング完了: {result}")
    video_url = result.get("video", {}).get("url")
    if not video_url:
        raise ValueError(f"動画URLが取得できませんでした: {result}")

    # 動画のダウンロード
    logger.info(f"📥 [Kling AI] 生成動画をダウンロード中: {video_url}")
    urllib.request.urlretrieve(video_url, output_mp4_path)
    logger.info(f"🎉 [Kling AI] 動画保存完了: {output_mp4_path} ({os.path.getsize(output_mp4_path):,} bytes)")
    return output_mp4_path
