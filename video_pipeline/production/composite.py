"""Deterministic compositing of registered transparent character assets, no generative redraw."""
import json
import sys
from pathlib import Path
from PIL import Image, ImageOps, ImageDraw, ImageFilter

def compose(config):
    width, height = 720, 1280
    background = Path(config['background'])
    if not background.is_file():
        raise ValueError('Specified background is missing; no substitute image is used')
    photo = ImageOps.exif_transpose(Image.open(background)).convert('RGBA')
    canvas = ImageOps.fit(photo, (width, height), method=Image.Resampling.LANCZOS)
    base = canvas.copy()
    actors = config['characters']
    if not 1 <= len(actors) <= 3:
        raise ValueError('Use one to three explicitly registered characters')
    placements = []
    for index, actor in enumerate(actors):
        source = Image.open(actor['image'])
        if source.mode != 'RGBA' or source.getchannel('A').getextrema()[0] != 0:
            raise ValueError('Registered character must be a transparent RGBA PNG')
        bounds = source.getchannel('A').getbbox()
        if not bounds:
            raise ValueError('Character asset is empty')
        sprite = source.crop(bounds)
        ratio = float(actor.get('heightRatio', 0.5 if index == 0 else 0.33))
        center = float(actor.get('centerX', 0.32 if index == 0 else 0.70))
        bottom = float(actor.get('bottomRatio', 0.94))
        if not 0.15 <= ratio <= 0.75 or not 0.1 <= center <= 0.9 or not 0.75 <= bottom <= 0.98:
            raise ValueError('Character placement is outside the supported safe range')
        target_height = int(height * ratio)
        scale = min(target_height / sprite.height, (width * 0.42) / sprite.width)
        size = (max(1, round(sprite.width * scale)), max(1, round(sprite.height * scale)))
        sprite = sprite.resize(size, Image.Resampling.LANCZOS)
        x, y = round(width * center - size[0] / 2), round(height * bottom - size[1])
        if x < 8 or y < 8 or x + size[0] > width - 8 or y + size[1] > height - 8:
            raise ValueError('Character would be cropped; revise placement')
        shadow = Image.new('RGBA', canvas.size)
        draw = ImageDraw.Draw(shadow)
        draw.ellipse((x + size[0] * 0.1, y + size[1] - 8, x + size[0] * 0.9, y + size[1] + 10), fill=(0, 0, 0, 65))
        canvas.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(6)))
        canvas.alpha_composite(sprite, (x, y))
        placements.append({'id': actor['id'], 'x': x, 'y': y, 'width': size[0], 'height': size[1]})
    output = Path(config['output'])
    output.parent.mkdir(parents=True, exist_ok=True)
    canvas.convert('RGB').save(output, 'PNG')
    # Upper hotel facade/sign region remains the original resized photograph outside actor boxes.
    metadata = {'width': width, 'height': height, 'placements': placements, 'backgroundRedrawn': False, 'method': 'registered-transparent-assets-alpha-composite'}
    Path(str(output) + '.json').write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding='utf-8')
    return metadata

if __name__ == '__main__':
    config = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8-sig'))
    print(json.dumps(compose(config), ensure_ascii=True))
