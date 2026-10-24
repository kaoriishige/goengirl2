"""
scene_image_builder.py
production_plan.json を読み込み、各シーンの背景画像にキャラクターを合成した
Google Flow 投入用のキービジュアル画像（scene_1_keyframe.png 〜 scene_5_keyframe.png）を一括生成する
"""

import os
import sys
import json
from pathlib import Path
from multi_character_composer import compose_multi_characters

def build_scene_images(plan_path: str):
    plan_file = Path(plan_path)
    if not plan_file.exists():
        print(f"Error: Plan file not found: {plan_path}", file=sys.stderr)
        sys.exit(1)

    with open(plan_file, "r", encoding="utf-8") as f:
        plan = json.load(f)

    # characters.json から画像パスを解決
    registry_path = Path(__file__).resolve().parent.parent / "registry" / "characters.json"
    with open(registry_path, "r", encoding="utf-8") as f:
        char_registry = json.load(f)["characters"]
    
    char_map = {c["id"]: c for c in char_registry}

    project_id = plan["projectId"]
    scenes = plan["scenes"]
    print(f"=== [Scene Image Builder] Project: {project_id} ({len(scenes)} scenes) ===")

    for scene in scenes:
        scene_idx = scene["sceneIndex"]
        char_ids = scene["characterIds"]
        bg_img = scene["backgroundImage"]
        out_path = scene["compositeImagePath"]

        # 画像パス解決
        char_paths = []
        for cid in char_ids:
            cdata = char_map.get(cid)
            if cdata and "images" in cdata:
                # default または standing
                img_rel = cdata["images"].get("default") or cdata["images"].get("standing")
                if img_rel and os.path.exists(img_rel):
                    char_paths.append(img_rel)
                    continue
            # フォールバック
            fallback = f"assets/{cid}.png"
            if os.path.exists(fallback):
                char_paths.append(fallback)
            else:
                char_paths.append("assets/karino_milk_clean_transparent.png")

        # 背景画像の存在確認
        if not os.path.exists(bg_img):
            bg_img = "assets/koufukuji_original.jpg"

        # 出力ディレクトリ作成
        os.makedirs(os.path.dirname(out_path), exist_ok=True)

        print(f"\n[Scene {scene_idx}] {scene['title']}")
        print(f"  - Characters: {char_ids} -> {char_paths}")
        print(f"  - Background: {bg_img}")
        print(f"  - Output: {out_path}")

        try:
            compose_multi_characters(
                bg_path=bg_img,
                char_paths=char_paths,
                output_path=out_path
            )
            print(f"  -> Generated: {out_path}")
        except Exception as e:
            print(f"  -> Error composing scene {scene_idx}: {e}", file=sys.stderr)

    print(f"\n=== [Scene Image Builder] All {len(scenes)} scenes generated successfully! ===")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python scene_image_builder.py <path_to_production_plan.json>")
        sys.exit(1)
    build_scene_images(sys.argv[1])
