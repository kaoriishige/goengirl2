"""
ご縁ガール AIショート動画自動制作パイプライン オーケストレーター
全国1,000店舗・月4,000本対応
"""

import os
import shutil
import logging
from typing import Dict, Any, List, Optional
from pathlib import Path

from video_studio.config import (
    SCRATCH_DIR, DELIVERABLES_DIR, DEFAULT_BACKGROUND_SAMPLES,
    CHARACTERS, TOTAL_DURATION
)
from video_studio.script_generator import generate_video_script
from video_studio.sns_generator import generate_sns_metadata
from video_studio.image_compositor import compose_scene_image
from video_studio.audio_generator import generate_speech_audio, generate_synthesized_bgm
from video_studio.video_renderer import render_single_scene_video, concatenate_scenes_and_mix_bgm
from video_studio.packager import create_delivery_package

logger = logging.getLogger(__name__)


class VideoProductionPipeline:
    """
    1店舗ごとの動画制作（10秒×4シーン = 40秒）を全自動で実行するパイプライン
    """

    def __init__(self, character_id: str = "karino-milk", model: str = "gpt-4o-mini", api_key: Optional[str] = None):
        self.character_id = character_id
        self.model = model
        self.api_key = api_key

    def run(
        self,
        shop_name: str,
        location: str = "栃木県那須塩原市",
        category: str = "ホテル・宿泊",
        features: str = "駅西口徒歩3分、広々快適客室、地元野菜の朝食バイキング、駐車場無料",
        background_sources: Optional[List[str]] = None,
        bgm_source: Optional[str] = None,
        prefer_openai_tts: bool = True,
        show_safe_zone_guide: bool = False,
        progress_callback: Optional[callable] = None
    ) -> Dict[str, Any]:
        """
        全パイプラインの一括実行
        """
        work_dir = SCRATCH_DIR / f"run_{os.getpid()}"
        work_dir.mkdir(parents=True, exist_ok=True)

        def report(step: int, total: int, msg: str):
            logger.info(f"[{step}/{total}] {msg}")
            if progress_callback:
                progress_callback(step, total, msg)

        # 背景画像リストの確定（4シーン分）
        bg_list = background_sources or DEFAULT_BACKGROUND_SAMPLES
        while len(bg_list) < 4:
            bg_list.extend(DEFAULT_BACKGROUND_SAMPLES)
        bg_list = bg_list[:4]

        # -------------------------------------------------------------
        # ステップ①: AI台本生成 ＆ 冒頭フックの最適化 (OpenAI API)
        # -------------------------------------------------------------
        report(1, 5, "① AI台本生成＆冒頭フックの最適化中 (OpenAI gpt-4o-mini)...")
        script_data = generate_video_script(
            shop_name=shop_name,
            location=location,
            category=category,
            features=features,
            character_id=self.character_id,
            model=self.model,
            api_key=self.api_key
        )

        # -------------------------------------------------------------
        # ステップ②: SNS最適化データの自動生成 (OpenAI API)
        # -------------------------------------------------------------
        report(2, 5, "② SNS最適化データ（キャプション・ハッシュタグ）生成中...")
        sns_data = generate_sns_metadata(
            shop_name=shop_name,
            location=location,
            category=category,
            features=features,
            character_id=self.character_id,
            model=self.model,
            api_key=self.api_key
        )

        # -------------------------------------------------------------
        # ステップ③: 9:16画像合成 ＆ セーフゾーンテロップ配置 (Pillow)
        # -------------------------------------------------------------
        report(3, 5, "③ 9:16画像合成＆セーフゾーンテロップ適正配置中 (4シーン)...")
        scene_images = []
        scenes = script_data.get("scenes", [])
        hook_title = script_data.get("hook_title", "")

        for i, s in enumerate(scenes):
            bg_src = bg_list[i]
            img = compose_scene_image(
                background_source=bg_src,
                character_id=self.character_id,
                hook_title=hook_title if i == 0 else "",
                scene_tag=s.get("tag", f"シーン{i+1}"),
                headline=s.get("telop_headline", ""),
                narration=s.get("narration", ""),
                show_safe_zone_guide=show_safe_zone_guide
            )
            out_img_path = str(work_dir / f"scene_{i+1}_composed.png")
            img.save(out_img_path, format="PNG")
            scene_images.append(out_img_path)

        # サムネイル画像の保存（シーン1画像または表紙）
        thumbnail_img_path = str(work_dir / "thumbnail.jpg")
        compose_scene_image(
            background_source=bg_list[0],
            character_id=self.character_id,
            hook_title=hook_title,
            scene_tag="🔥 必見スポット",
            headline=hook_title,
            narration=script_data.get("hook_subtitle", ""),
            show_safe_zone_guide=False
        ).save(thumbnail_img_path, format="JPEG", quality=95)

        # -------------------------------------------------------------
        # ステップ④: 音声合成 ＆ 10秒動画化 ＆ 4動画結合 (FFmpeg)
        # -------------------------------------------------------------
        report(4, 5, "④ 音声合成・10秒動画化・BGMミックス結合中 (計40秒)...")

        # 1. ナレーション音声の生成
        scene_audios = []
        for i, s in enumerate(scenes):
            audio_out = str(work_dir / f"scene_{i+1}_audio.mp3")
            generate_speech_audio(
                text=s.get("narration", ""),
                output_path=audio_out,
                character_id=self.character_id,
                prefer_openai=prefer_openai_tts,
                api_key=self.api_key
            )
            scene_audios.append(audio_out)

        # 2. 各シーン10秒の動画レンダリング (Ken Burns モーション)
        motions = ["zoom_in", "pan_right", "zoom_out", "subtle"]
        scene_videos = []
        for i in range(4):
            video_out = str(work_dir / f"scene_{i+1}_video.mp4")
            render_single_scene_video(
                image_path=scene_images[i],
                audio_path=scene_audios[i],
                output_video_path=video_out,
                duration=10.0,
                motion_type=motions[i]
            )
            scene_videos.append(video_out)

        # 3. BGMの準備
        bgm_file = bgm_source
        if not bgm_file or not os.path.exists(bgm_file):
            bgm_file = str(work_dir / "synthesized_bgm.mp3")
            generate_synthesized_bgm(bgm_file, duration=TOTAL_DURATION)

        # 4. 4つのシーン動画の結合 ＆ BGMミックス (40秒動画完成)
        final_video_path = str(work_dir / "final_40s_short.mp4")
        concatenate_scenes_and_mix_bgm(
            scene_video_paths=scene_videos,
            bgm_path=bgm_file,
            final_output_path=final_video_path,
            bgm_volume=0.18,
            speech_volume=1.0
        )

        # -------------------------------------------------------------
        # ステップ⑤: クライアントへの「完全納品」パッケージ化
        # -------------------------------------------------------------
        report(5, 5, "⑤ クライアント納品パッケージ (01〜04 ＆ ZIP) 作成中...")
        package_result = create_delivery_package(
            shop_name=shop_name,
            final_video_path=final_video_path,
            thumbnail_path=thumbnail_img_path,
            script_data=script_data,
            sns_data=sns_data,
            character_id=self.character_id,
            create_zip=True
        )

        package_result["script_data"] = script_data
        package_result["sns_data"] = sns_data
        package_result["scene_images"] = scene_images

        # 一時ディレクトリのクリーンアップ（必要に応じて）
        try:
            shutil.rmtree(work_dir, ignore_errors=True)
        except Exception:
            pass

        report(5, 5, "🎉 全パイプライン完了！納品パッケージが完成しました。")
        return package_result
