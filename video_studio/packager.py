"""
⑤ クライアントへの「完全納品」パッケージ化モジュール
"""

import os
import json
import shutil
import zipfile
from datetime import datetime
from pathlib import Path
from typing import Dict, Any, List, Optional

from video_studio.config import DELIVERABLES_DIR
from video_studio.sns_generator import format_sns_post_text


def format_script_text(script_data: Dict[str, Any], shop_name: str) -> str:
    """納品用テキスト（04_台本テキスト.txt）に整形する"""
    hook_title = script_data.get("hook_title", "")
    hook_sub = script_data.get("hook_subtitle", "")
    scenes = script_data.get("scenes", [])

    lines = [
        "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
        f"【ご縁ガール AIショート動画 制作台本】",
        f"店舗名: {shop_name}",
        f"動画尺: 40秒（10秒×4シーン構成）",
        f"納品日時: {datetime.now().strftime('%Y年%m月%d日 %H:%M:%S')}",
        "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
        "",
        "■ 冒頭2秒フック（スクロール停止キャッチコピー）:",
        f"  ★ 『{hook_title}』",
        f"  サブタイトル: {hook_sub}",
        "",
        "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
        "■ シーン別構成・ナレーション・演出プロンプト",
        "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
    ]

    for s in scenes:
        lines.extend([
            f"\n【シーン {s.get('scene_id', '-')}】（{s.get('time_range', '10秒')}）: {s.get('tag', '')}",
            f"・テロップ大見出し: {s.get('telop_headline', '')}",
            f"・ナレーション（発話テキスト）: {s.get('narration', '')}",
            f"・動画生成AIプロンプト: {s.get('video_prompt', '')}"
        ])

    lines.extend([
        "",
        "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
        "※本台本はご縁ガールAIショート動画自動制作スタジオにて生成されました。",
        "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    ])

    return "\n".join(lines)


def create_delivery_package(
    shop_name: str,
    final_video_path: str,
    thumbnail_path: str,
    script_data: Dict[str, Any],
    sns_data: Dict[str, Any],
    character_id: str,
    extra_metadata: Optional[Dict[str, Any]] = None,
    output_parent_dir: Optional[Path] = None,
    create_zip: bool = True
) -> Dict[str, str]:
    """
    クライアントへそのまま提出できる完全納品パッケージ（フォルダおよびZIP）を生成する。

    納品フォルダ構成:
    - 01_完成動画.mp4
    - 02_SNS投稿文.txt
    - 03_サムネイル画像.jpg
    - 04_台本テキスト.txt
    - metadata.json
    - (納品パッケージ.zip)
    """
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    safe_shop_name = "".join(c for c in shop_name if c.isalnum() or c in ("_", "-", " ")).strip()
    folder_name = f"{safe_shop_name}_{timestamp}"

    base_dir = output_parent_dir or DELIVERABLES_DIR
    package_dir = base_dir / folder_name
    package_dir.mkdir(parents=True, exist_ok=True)

    # 1. 01_完成動画.mp4
    out_video = package_dir / "01_完成動画.mp4"
    shutil.copy2(final_video_path, out_video)

    # 2. 02_SNS投稿文.txt
    out_sns = package_dir / "02_SNS投稿文.txt"
    with open(out_sns, "w", encoding="utf-8") as f:
        f.write(format_sns_post_text(sns_data))

    # 3. 03_サムネイル画像.jpg
    out_thumb = package_dir / "03_サムネイル画像.jpg"
    shutil.copy2(thumbnail_path, out_thumb)

    # 4. 04_台本テキスト.txt
    out_script = package_dir / "04_台本テキスト.txt"
    with open(out_script, "w", encoding="utf-8") as f:
        f.write(format_script_text(script_data, shop_name))

    # 5. metadata.json (システム連携用)
    meta = {
        "shop_name": shop_name,
        "character_id": character_id,
        "created_at": datetime.now().isoformat(),
        "script": script_data,
        "sns": sns_data,
        "video_duration_seconds": 40.0,
        "aspect_ratio": "9:16",
        "resolution": "1080x1920",
        "extra": extra_metadata or {}
    }
    out_meta = package_dir / "metadata.json"
    with open(out_meta, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)

    # 6. ZIP アーカイブ作成
    zip_path = None
    if create_zip:
        zip_file_path = base_dir / f"{folder_name}.zip"
        with zipfile.ZipFile(zip_file_path, "w", zipfile.ZIP_DEFLATED) as zipf:
            for root, _, files in os.walk(package_dir):
                for file in files:
                    file_path = os.path.join(root, file)
                    arcname = os.path.relpath(file_path, package_dir)
                    zipf.write(file_path, arcname)
        zip_path = str(zip_file_path)

    return {
        "package_dir": str(package_dir),
        "video_path": str(out_video),
        "sns_path": str(out_sns),
        "thumbnail_path": str(out_thumb),
        "script_path": str(out_script),
        "metadata_path": str(out_meta),
        "zip_path": zip_path
    }
