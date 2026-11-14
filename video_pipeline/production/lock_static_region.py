"""Lock a static region (fine text, badges, logos) from the reference image onto a generated video.

Usage:
  python lock_static_region.py --video raw.mp4 --image ref.jpg --output fixed.mp4 --box 0.34,0.28,0.32,0.20 [--feather 14] [--audio voice.mp3]
  --box accepts normalized ratios (0..1) x,y,w,h or pixel integers >1.
"""

import argparse
import os
import subprocess
import tempfile
from PIL import Image, ImageDraw, ImageFilter
import imageio_ffmpeg


def probe_video_size(ffmpeg_exe: str, video_path: str) -> tuple[int, int]:
    proc = subprocess.run(
        [ffmpeg_exe, "-i", video_path],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    import re
    for line in proc.stderr.splitlines():
        if "Video:" in line:
            m = re.search(r"(\d{2,5})x(\d{2,5})", line)
            if m:
                return int(m.group(1)), int(m.group(2))
    raise RuntimeError(f"Could not detect video dimensions for {video_path}")


def parse_box(box_str: str, width: int, height: int) -> tuple[int, int, int, int]:
    parts = [float(p.strip()) for p in box_str.split(",")]
    if len(parts) != 4:
        raise ValueError("--box must have 4 comma-separated values: x,y,w,h")
    x, y, w, h = parts
    if max(parts) <= 1.0:
        return int(round(x * width)), int(round(y * height)), int(round(w * width)), int(round(h * height))
    return int(round(x)), int(round(y)), int(round(w)), int(round(h))


def build_overlay_png(image_path: str, width: int, height: int, box: tuple[int, int, int, int], feather: int, out_png: str) -> None:
    ref = Image.open(image_path).convert("RGBA").resize((width, height), Image.Resampling.LANCZOS)
    mask = Image.new("L", (width, height), 0)
    draw = ImageDraw.Draw(mask)
    x, y, w, h = box
    draw.rectangle([x, y, x + w, y + h], fill=255)
    if feather > 0:
        mask = mask.filter(ImageFilter.GaussianBlur(radius=feather))
    ref.putalpha(mask)
    ref.save(out_png, "PNG")


def main() -> None:
    parser = argparse.ArgumentParser(description="Lock fine text/badges from reference image onto generated video.")
    parser.add_argument("--video", required=True, help="Input generated MP4 path")
    parser.add_argument("--image", required=True, help="Reference first-frame image path")
    parser.add_argument("--output", required=True, help="Output MP4 path")
    parser.add_argument("--box", required=True, help="Region x,y,w,h (normalized 0..1 or pixels)")
    parser.add_argument("--feather", type=int, default=12, help="Edge feather radius in pixels")
    parser.add_argument("--audio", default="", help="Optional exact VOICEVOX/ElevenLabs audio file to replace soundtrack")
    args = parser.parse_args()

    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    width, height = probe_video_size(ffmpeg_exe, args.video)
    box = parse_box(args.box, width, height)

    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    with tempfile.TemporaryDirectory() as tmpdir:
        overlay_png = os.path.join(tmpdir, "overlay.png")
        build_overlay_png(args.image, width, height, box, args.feather, overlay_png)

        cmd = [ffmpeg_exe, "-y", "-i", args.video, "-i", overlay_png]
        if args.audio:
            cmd.extend(["-i", args.audio])
            cmd.extend(["-filter_complex", "[0:v][1:v]overlay=0:0:format=auto[v]", "-map", "[v]", "-map", "2:a:0", "-shortest"])
        else:
            cmd.extend(["-filter_complex", "[0:v][1:v]overlay=0:0:format=auto[v]", "-map", "[v]", "-map", "0:a?"])

        cmd.extend(["-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-c:a", "aac", args.output])
        subprocess.run(cmd, check=True)

    print(f"Locked static region {box} -> {args.output}")


if __name__ == "__main__":
    main()

