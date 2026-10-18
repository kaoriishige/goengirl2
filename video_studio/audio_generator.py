"""
④ 音声合成 ＆ BGM生成・ミキシング準備モジュール (OpenAI TTS / edge-tts / FFmpeg)
"""

import os
import asyncio
import logging
import subprocess
from pathlib import Path
from typing import Optional, Dict, Any
from openai import OpenAI

from video_studio.config import OPENAI_API_KEY, CHARACTERS, FFMPEG_PATH, SCRATCH_DIR

logger = logging.getLogger(__name__)


async def _generate_edge_tts(text: str, voice_name: str, output_path: str):
    """edge-tts を用いて非同期で超高品質日本語音声を生成"""
    import edge_tts
    communicate = edge_tts.Communicate(text, voice_name, rate="+5%", pitch="+2Hz")
    await communicate.save(output_path)


def generate_speech_audio(
    text: str,
    output_path: str,
    character_id: str = "karino-milk",
    prefer_openai: bool = True,
    api_key: Optional[str] = None
) -> str:
    """
    ナレーションテキストから音声ファイル (MP3) を生成する。
    1. OpenAI APIキーがある場合は OpenAI TTS (tts-1) を第一優先で使用（安定・高品質）
    2. そうでなければ edge-tts またはフォールバック合成を使用
    """
    char_info = CHARACTERS.get(character_id, CHARACTERS["karino-milk"])
    key = api_key or OPENAI_API_KEY

    os.makedirs(os.path.dirname(output_path), exist_ok=True)

    # 1. OpenAI TTS (最優先)
    if key and prefer_openai:
        try:
            client = OpenAI(api_key=key)
            voice = char_info.get("openai_voice", "nova")
            response = client.audio.speech.create(
                model="tts-1",
                voice=voice,
                input=text,
                speed=1.05
            )
            response.stream_to_file(output_path)
            if os.path.exists(output_path) and os.path.getsize(output_path) > 1000:
                return output_path
        except Exception as e:
            logger.warning(f"OpenAI TTS失敗。edge-ttsにフォールバックします: {e}")

    # 2. edge-tts (無料フォールバック)
    try:
        voice = char_info.get("voice_name", "ja-JP-NanamiNeural")
        asyncio.run(_generate_edge_tts(text, voice, output_path))
        if os.path.exists(output_path) and os.path.getsize(output_path) > 1000:
            return output_path
    except Exception as e:
        logger.warning(f"edge-tts 生成エラー: {e}")

    # 3. 最終フォールバック（無音・トーン）
    _generate_silent_audio(output_path, duration=9.5)
    return output_path


def _generate_silent_audio(output_path: str, duration: float = 9.5):
    """フォールバック用: 無音mp3をFFmpegで生成"""
    cmd = [
        FFMPEG_PATH, "-y",
        "-f", "lavfi", "-i", f"anullsrc=r=44100:cl=stereo",
        "-t", str(duration),
        "-c:a", "libmp3lame", "-b:a", "128k",
        output_path
    ]
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)


def generate_synthesized_bgm(output_path: str, duration: float = 40.0) -> str:
    """
    外部BGMファイルがない場合、FFmpegのlavfi（シンセサイザー音源）により
    心地よい軽やかなアコースティックコードBGMを自動生成する。
    """
    os.makedirs(os.path.dirname(output_path), exist_ok=True)

    # C major / G major 調のやさしいアンビエント和音ループ
    # 261Hz(C), 329Hz(E), 392Hz(G), 523Hz(C高) をアコースティックベル風に調合
    lavfi_filter = (
        f"aevalsrc='0.08*sin(2*PI*261.63*t) + 0.06*sin(2*PI*329.63*t) + 0.05*sin(2*PI*392.00*t) "
        f"+ 0.03*sin(2*PI*523.25*t)':s=44100:d={duration},"
        f"afade=t=in:ss=0:d=1.5,afade=t=out:st={duration - 2.0}:d=2.0"
    )

    cmd = [
        FFMPEG_PATH, "-y",
        "-f", "lavfi", "-i", lavfi_filter,
        "-c:a", "libmp3lame", "-b:a", "192k",
        output_path
    ]
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    return output_path
