"""
② AI音声合成 ＆ 差し替え対応モジュール (audio_generator.py)
VOICEVOX API / TTS によるナレーション音声自動生成、および声優音声ファイル差し替え対応
"""

import os
import sys
import wave
import struct
import math
import logging
from pathlib import Path
from typing import List, Dict, Any, Optional
import requests

from video_studio.config import (
    TEMP_AUDIO_DIR,
    VOICEVOX_API_URL,
    VOICEVOX_SPEAKER_ID,
    OPENAI_API_KEY
)

logger = logging.getLogger(__name__)


def generate_all_scene_audios(
    scenes: List[Dict[str, Any]],
    output_dir: Optional[Path] = None,
    speaker_id: int = VOICEVOX_SPEAKER_ID,
    force_regenerate: bool = False
) -> List[str]:
    """全シーンの音声を生成または差し替え取得"""
    results = []
    for sc in scenes:
        sc_num = sc.get("scene_number", sc.get("scene_id", 1))
        narr = sc.get("narration", "")
        audio_path = generate_scene_audio(
            scene_number=sc_num,
            narration_text=narr,
            output_dir=output_dir,
            speaker_id=speaker_id,
            force_regenerate=force_regenerate
        )
        results.append(audio_path)
    return results


def generate_scene_audio(
    scene_number: int,
    narration_text: str,
    output_dir: Optional[Path] = None,
    speaker_id: int = VOICEVOX_SPEAKER_ID,
    voicevox_url: str = VOICEVOX_API_URL,
    force_regenerate: bool = False
) -> str:
    """
    指定シーンのナレーション音声を生成する。
    
    【声優音声の差し替え仕様】
    - 出力先: outputs/temp/audio/scene_0X.wav
    - 同名で手動配置された WAV または MP3 が既に存在し、force_regenerate=False の場合、
      自動生成を行わず既存の声優音声をそのまま優先採用する。
    """
    out_dir = Path(output_dir) if output_dir else TEMP_AUDIO_DIR
    out_dir.mkdir(parents=True, exist_ok=True)

    wav_filename = f"scene_{scene_number:02d}.wav"
    mp3_filename = f"scene_{scene_number:02d}.mp3"
    target_wav_path = out_dir / wav_filename
    target_mp3_path = out_dir / mp3_filename

    # 1. 声優音声の手動差し替え検知
    if not force_regenerate:
        if target_wav_path.exists() and target_wav_path.stat().st_size > 1000:
            logger.info(f"[音声差し替え検知] 既存の音声ファイルを採用します: {target_wav_path.name}")
            return str(target_wav_path)
        if target_mp3_path.exists() and target_mp3_path.stat().st_size > 1000:
            logger.info(f"[音声差し替え検知] 既存のMP3ファイルを採用します: {target_mp3_path.name}")
            return str(target_mp3_path)

    logger.info(f"シーン {scene_number} の音声を生成中: 「{narration_text[:15]}...」")

    # 2. VOICEVOX Engine 経由での生成を試行
    success = try_voicevox_synthesis(narration_text, target_wav_path, speaker_id, voicevox_url)
    if success:
        return str(target_wav_path)

    # 3. OpenAI TTS または edge-tts での生成を試行
    success = try_openai_or_edge_tts(narration_text, target_wav_path)
    if success:
        return str(target_wav_path)

    # 4. 完全オフライン用フォールバック (無音/チャイム音WAV)
    logger.warning(f"外部TTSエンジン未接続。オフライン用フォールバック音声を生成します: {wav_filename}")
    create_fallback_beep_wav(str(target_wav_path), duration_sec=10.0)
    return str(target_wav_path)


def try_voicevox_synthesis(text: str, output_path: Path, speaker_id: int, base_url: str) -> bool:
    """VOICEVOX API (audio_query -> synthesis) を呼び出して WAV を保存"""
    try:
        # Step 1: クエリ作成
        query_url = f"{base_url.rstrip('/')}/audio_query"
        params = {"text": text, "speaker": speaker_id}
        res_query = requests.post(query_url, params=params, timeout=5)
        if res_query.status_code != 200:
            return False

        query_data = res_query.json()
        # テンポ・スピードを1.05倍にして聞き取りやすく調整
        query_data["speedScale"] = 1.05

        # Step 2: 音声合成
        synth_url = f"{base_url.rstrip('/')}/synthesis"
        res_synth = requests.post(synth_url, params={"speaker": speaker_id}, json=query_data, timeout=20)
        if res_synth.status_code == 200 and len(res_synth.content) > 1000:
            with open(output_path, "wb") as f:
                f.write(res_synth.content)
            logger.info(f"✅ VOICEVOX で音声生成完了: {output_path.name} (speaker={speaker_id})")
            return True
    except Exception as e:
        logger.debug(f"VOICEVOX 接続待機または未起動: {e}")
    return False


def try_openai_or_edge_tts(text: str, output_path: Path) -> bool:
    """OpenAI TTS または edge-tts によるバックアップ音声合成"""
    # OpenAI TTS
    if OPENAI_API_KEY:
        try:
            from openai import OpenAI
            client = OpenAI(api_key=OPENAI_API_KEY)
            res = client.audio.speech.create(
                model="tts-1",
                voice="nova",
                input=text,
                response_format="wav"
            )
            res.stream_to_file(str(output_path))
            if output_path.exists() and output_path.stat().st_size > 1000:
                logger.info(f"✅ OpenAI TTS で音声生成完了: {output_path.name}")
                return True
        except Exception as e:
            logger.debug(f"OpenAI TTS 生成スキップ: {e}")

    # edge-tts
    try:
        import edge_tts
        import asyncio
        async def _run():
            communicate = edge_tts.Communicate(text, "ja-JP-NanamiNeural", rate="+5%")
            await communicate.save(str(output_path))
        asyncio.run(_run())
        if output_path.exists() and output_path.stat().st_size > 1000:
            logger.info(f"✅ edge-tts で音声生成完了: {output_path.name}")
            return True
    except Exception as e:
        logger.debug(f"edge-tts 生成スキップ: {e}")

    return False


def create_fallback_beep_wav(output_path: str, duration_sec: float = 10.0, sample_rate: int = 44100):
    """オフライン環境でもパイプラインを完走させるための軽量WAV生成"""
    num_samples = int(sample_rate * duration_sec)
    with wave.open(output_path, "w") as wav_file:
        wav_file.setnchannels(1)  # モノラル
        wav_file.setsampwidth(2)  # 16-bit
        wav_file.setframerate(sample_rate)
        # 穏やかな心地よい環境サイン波
        for i in range(num_samples):
            t = float(i) / sample_rate
            value = int(1500 * math.sin(2.0 * math.pi * 440.0 * t) * math.exp(-t * 0.5))
            data = struct.pack("<h", value)
            wav_file.writeframes(data)


def generate_all_scene_audios(
    scenes: List[Dict[str, Any]],
    output_dir: Optional[Path] = None,
    speaker_id: int = VOICEVOX_SPEAKER_ID,
    force_regenerate: bool = False
) -> List[str]:
    """全4シーンの音声を一括生成し、パスリストを返す"""
    audio_paths = []
    for sc in scenes:
        num = sc.get("scene_number", len(audio_paths) + 1)
        narration = sc.get("narration", "")
        path = generate_scene_audio(
            scene_number=num,
            narration_text=narration,
            output_dir=output_dir,
            speaker_id=speaker_id,
            force_regenerate=force_regenerate
        )
        audio_paths.append(path)
    return audio_paths


async def _generate_edge_tts_async(text: str, voice_name: str, output_path: str):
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
    ナレーションテキストから音声ファイル (MP3/WAV) を生成する。
    1. OpenAI TTS (tts-1)
    2. edge-tts
    3. フォールバック
    """
    from video_studio.config import CHARACTERS, FFMPEG_PATH
    import asyncio
    import subprocess
    from openai import OpenAI

    char_info = CHARACTERS.get(character_id, CHARACTERS["karino-milk"])
    key = api_key or OPENAI_API_KEY

    os.makedirs(os.path.dirname(output_path), exist_ok=True)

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
            logger.warning(f"OpenAI TTS失敗: {e}")

    try:
        voice = char_info.get("voice_name", "ja-JP-NanamiNeural")
        asyncio.run(_generate_edge_tts_async(text, voice, output_path))
        if os.path.exists(output_path) and os.path.getsize(output_path) > 1000:
            return output_path
    except Exception as e:
        logger.warning(f"edge-tts 生成エラー: {e}")

    # フォールバック
    cmd = [
        FFMPEG_PATH, "-y",
        "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo",
        "-t", "9.5",
        "-c:a", "libmp3lame", "-b:a", "128k",
        output_path
    ]
    try:
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    except Exception:
        create_fallback_beep_wav(output_path, 9.5)
    return output_path


def generate_synthesized_bgm(output_path: str, duration: float = 40.0) -> str:
    from video_studio.config import FFMPEG_PATH
    import subprocess
    os.makedirs(os.path.dirname(output_path), exist_ok=True)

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
    try:
        subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    except Exception:
        create_fallback_beep_wav(output_path, duration)
    return output_path

