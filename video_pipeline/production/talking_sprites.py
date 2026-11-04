"""Code-native 2D sprite animation, driven by each saved VOICEVOX WAV. No AI API calls."""
import array
import json
import math
import subprocess
import sys
import wave
from pathlib import Path
from PIL import Image, ImageOps, ImageDraw, ImageFilter

def envelope(file, fps):
    with wave.open(str(file), 'rb') as wav:
        if wav.getsampwidth() != 2 or wav.getnchannels() != 1:
            raise ValueError('Expected mono PCM16 narration')
        rate = wav.getframerate()
        samples = array.array('h', wav.readframes(wav.getnframes()))
    step = round(rate / fps)
    values = [math.sqrt(sum(x*x for x in samples[i:i+step]) / max(1,len(samples[i:i+step]))) for i in range(0,len(samples),step)]
    reference = max(1, sorted(values)[int((len(values)-1)*.85)])
    return [0 if v/reference < .065 else min(1,(v/reference)**.65) for v in values]

def skin_patch(sprite, box):
    x0,y0,x1,y1 = box
    patch = Image.new('RGBA',(x1-x0,y1-y0))
    for y in range(patch.height):
        left = sprite.getpixel((x0-3,y0+y)); right = sprite.getpixel((x1+3,y0+y))
        for x in range(patch.width):
            f=x/max(1,patch.width-1)
            patch.putpixel((x,y),tuple(round(left[c]*(1-f)+right[c]*f) for c in range(3))+(255,))
    mask=Image.new('L',patch.size);ImageDraw.Draw(mask).rounded_rectangle((2,2,patch.width-3,patch.height-3),radius=8,fill=255)
    sprite.paste(patch,(x0,y0),mask.filter(ImageFilter.GaussianBlur(2)))

def mouth_pose(source, actor_id, openness):
    sprite=source.copy()
    if actor_id=='karino-milk':
        if openness <= 0: return sprite
        skin_patch(sprite,(448,277,502,303))
        d=ImageDraw.Draw(sprite);w=30+10*openness;h=5+23*openness;cx,cy=475,285
        d.ellipse((cx-w/2,cy-2,cx+w/2,cy+h),fill=(106,42,55,255),outline=(117,58,53,255),width=2)
        if h>10:d.ellipse((cx-w*.28,cy+h*.55,cx+w*.28,cy+h-2),fill=(233,133,144,255))
    elif actor_id=='moo-chan':
        # Preserve the registered mascot's original mouth artwork, using it as a vertical jaw rig.
        original=source.crop((411,504,697,606))
        skin_patch(sprite,(405,500,703,615))
        h=10+round(openness*91)
        jaw=original.resize((286,h),Image.Resampling.LANCZOS)
        sprite.alpha_composite(jaw,(411,509))
    else: raise ValueError('No approved mouth rig for actor')
    return sprite

def render(config):
    width,height,fps=720,1280,24
    duration=float(config['duration']);directory=Path(config['directory']);directory.mkdir(parents=True,exist_ok=True)
    base=ImageOps.fit(ImageOps.exif_transpose(Image.open(config['background'])).convert('RGBA'),(width,height),method=Image.Resampling.LANCZOS)
    actors=[];placements=[]
    for actor in config['characters']:
        source=Image.open(actor['image']).convert('RGBA');bounds=source.getchannel('A').getbbox();cropped=source.crop(bounds)
        scale=min(height*actor['heightRatio']/cropped.height,width*.42/cropped.width)
        size=(round(cropped.width*scale),round(cropped.height*scale));x=round(width*actor['centerX']-size[0]/2);y=round(height*actor['bottomRatio']-size[1])
        if min(x,y)<8 or x+size[0]>width-8 or y+size[1]>height-8:raise ValueError('Actor outside frame')
        poses=[mouth_pose(source,actor['id'],i/12).crop(bounds).resize(size,Image.Resampling.LANCZOS) for i in range(13)]
        actors.append(dict(id=actor['id'],poses=poses,x=x,y=y,size=size))
        placements.append(dict(id=actor['id'],x=x,y=y,width=size[0],height=size[1]))
    lines=[dict(**line,envelope=envelope(line['file'],fps)) for line in config['lines']]
    command=[config['ffmpeg'],'-hide_banner','-loglevel','error','-y','-f','rawvideo','-pixel_format','rgb24','-video_size',f'{width}x{height}','-framerate',str(fps),'-i','pipe:0','-an','-c:v','libx264','-preset','fast','-crf','18','-pix_fmt','yuv420p','-movflags','+faststart',str(directory/'talking-raw.mp4')]
    process=subprocess.Popen(command,stdin=subprocess.PIPE,stderr=subprocess.PIPE)
    timeline=[]
    try:
        for frame_index in range(round(duration*fps)):
            t=frame_index/fps;canvas=base.copy();row={'frame':frame_index,'seconds':t,'mouths':{}}
            for actor in actors:
                level=0
                for line in lines:
                    if line['characterId']==actor['id'] and line['startSeconds']<=t<line['endSeconds']:
                        sample=int((t-line['startSeconds'])*fps)
                        if sample<len(line['envelope']):level=round(line['envelope'][sample]*12)
                row['mouths'][actor['id']]=level
                bob=round(math.sin(t*5)*1.2) if level else 0
                shadow=Image.new('RGBA',canvas.size);d=ImageDraw.Draw(shadow)
                d.ellipse((actor['x']+actor['size'][0]*.12,actor['y']+actor['size'][1]-6,actor['x']+actor['size'][0]*.88,actor['y']+actor['size'][1]+8),fill=(0,0,0,55))
                canvas.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(5)))
                canvas.alpha_composite(actor['poses'][level],(actor['x'],actor['y']+bob))
            if frame_index in [0,8,36,110]:canvas.convert('RGB').save(directory/f'frame-{frame_index}.png')
            timeline.append(row);process.stdin.write(canvas.convert('RGB').tobytes())
        process.stdin.close();error=process.stderr.read();code=process.wait()
        if code:raise RuntimeError(error.decode(errors='replace'))
    finally:
        if process.poll() is None:process.kill();process.wait()
    result={'method':'2D registered sprite jaw animation driven by individual VOICEVOX WAV RMS; not neural lip sync','duration':duration,'fps':fps,'placements':placements,'timeline':timeline,'paidApiCalls':0}
    (directory/'mouth-timeline.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
    return result

if __name__=='__main__':
    config=json.loads(Path(sys.argv[1]).read_text(encoding='utf-8-sig'));result=render(config)
    print(json.dumps({'frames':len(result['timeline']),'placements':result['placements'],'paidApiCalls':0}))
