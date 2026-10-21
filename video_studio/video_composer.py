"""
⑤ 動画合成 ＆ タイムライン結合モジュール (video_composer.py)
FFmpegを用いて「背景動画 ＋ アバター動体 ＋ セーフゾーンテロップ ＋ ナレーション ＋ BGM（15%自動アッテネート）」を合成し、
計4シーン（40秒）のシームレスな完成ショート動画（1080x1920）を出力する。
"""

import os
import subprocess
import logging
from pathlib import Path
from typing import List, Dict, Any, Optional

from video_studio.config import (
    VIDEO_WIDTH,
    VIDEO_HEIGHT,
    FPS,
    FFMPEG_PATH,
    TEMP_VIDEO_DIR,
    ASSETS_DIR
)

logger = logging.getLogger(__name__)


def compose_single_scene(
    bg_video_path: str,
    avatar_video_or_image_path: str,
    telop_png_path: str,
    narration_audio_path: str,
    output_scene_mp4: str,
    bgm_audio_path: Optional[str] = None,
    duration_sec: float = 10.0,
    hook_png_path: Optional[str] = None
) -> str:
    """
    1シーン（10秒）のマルチレイヤー合成を行う。
    レイヤー構成:
      1. 背景動画 (1080x1920)
      2. アバター動画/画像 (右下配置 x=460, y=980)
      3. セーフゾーンテロップ (全画面透明オーバーレイ)
      4. 冒頭フックテロップ (Scene 1のみ冒頭2秒間表示)
      5. ナレーション音声 + BGM (音量15%アッテネート)
    """
    os.makedirs(os.path.dirname(output_scene_mp4), exist_ok=True)

    inputs = ["-i", bg_video_path, "-i", avatar_video_or_image_path, "-i", telop_png_path, "-i", narration_audio_path]
    filter_chains = []

    # アバターの配置 (右下または中央寄り下部)
    # x=440, y=980 (セーフゾーン内に収まる配置)
    avatar_x = 440
    avatar_y = 1000

    if hook_png_path and os.path.exists(hook_png_path):
        # 冒頭2秒のフックテロップがある場合
        inputs.extend(["-i", hook_png_path])
        filter_chains.append(
            f"[0:v][1:v]overlay={avatar_x}:{avatar_y}:eof_action=repeat[bg_avatar];"
            f"[bg_avatar][2:v]overlay=0:0[with_telop];"
            # フックテロップは 0〜2.2秒 のみフェード表示
            f"[with_telop][4:v]overlay=0:0:enable='between(t,0,2.2)'[final_v]"
        )
    else:
        filter_chains.append(
            f"[0:v][1:v]overlay={avatar_x}:{avatar_y}:eof_action=repeat[bg_avatar];"
            f"[bg_avatar][2:v]overlay=0:0[final_v]"
        )

    # 音声合成（ナレーション + BGMアッテネート）
    if bgm_audio_path and os.path.exists(bgm_audio_path):
        inputs.extend(["-i", bgm_audio_path])
        bgm_index = 5 if (hook_png_path and os.path.exists(hook_png_path)) else 4
        filter_chains.append(
            f"[{bgm_index}:a]volume=0.15,aloop=loop=-1:size=2e+09[bgm_attenuated];"
            f"[3:a][bgm_attenuated]amix=inputs=2:duration=first:dropout_transition=2[final_a]"
        )
        audio_map = "[final_a]"
    else:
        # BGM未指定時はナレーション音声をそのまま使用
        audio_map = "3:a"

    cmd = [
        FFMPEG_PATH, "-y",
        *inputs,
        "-filter_complex", ";".join(filter_chains),
        "-map", "[final_v]",
        "-map", audio_map,
        "-t", str(duration_sec),
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-preset", "faster",
        "-c:a", "aac",
        "-b:a", "192k",
        "-r", str(FPS),
        output_scene_mp4
    ]

    try:
        subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        return output_scene_mp4
    except subprocess.CalledProcessError as e:
        logger.error(f"シーン合成失敗: {e.stderr.decode('utf-8', errors='ignore')}")
        # フォールバック簡易結合
        return fallback_compose_scene(bg_video_path, narration_audio_path, output_scene_mp4, duration_sec)


def fallback_compose_scene(bg_video: str, audio: str, output_path: str, duration: float) -> str:
    """エラー時の安全なフォールバック合成"""
    cmd = [
        FFMPEG_PATH, "-y",
        "-i", bg_video,
        "-i", audio,
        "-c:v", "copy",
        "-c:a", "aac",
        "-t", str(duration),
        output_path
    ]
    subprocess.run(cmd, check=True)
    return output_path


def concat_all_scenes(
    scene_mp4_paths: List[str],
    final_output_mp4: str
) -> str:
    """全シーン（4シーン / 計40秒）を結合して最終動画を出力"""
    os.makedirs(os.path.dirname(final_output_mp4), exist_ok=True)
    concat_txt_path = Path(TEMP_VIDEO_DIR) / "concat_list.txt"

    with open(concat_txt_path, "w", encoding="utf-8") as f:
        for p in scene_mp4_paths:
            # Windowsパスのエスケープ処理
            clean_path = str(Path(p).resolve()).replace("\\", "/")
            f.write(f"file '{clean_path}'\n")

    cmd = [
        FFMPEG_PATH, "-y",
        "-f", "concat",
        "-safe", "0",
        "-i", str(concat_txt_path),
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-b:a", "192k",
        "-r", str(FPS),
        final_output_mp4
    ]

    try:
        subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        logger.info(f"🎉 完成動画の出力が完了しました: {final_output_mp4}")
        return final_output_mp4
    except Exception as e:
        logger.error(f"動画結合失敗: {e}")
        raise e


def get_default_bgm_path() -> Optional[str]:
    """利用可能なプリセットBGMを検出"""
    bgm_candidates = [
        ASSETS_DIR / "bgm_acoustic.mp3",
        ASSETS_DIR / "bgm.mp3",
        ASSETS_DIR / "goengirl-pr-web.mp4" # 動画から音声を抽出利用可能
    ]
    for c in bgm_candidates:
        if c.exists():
            return str(c)
    return None
