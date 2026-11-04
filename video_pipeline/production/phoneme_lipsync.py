"""Track registered anime/mascot faces and render audio-phoneme visemes on moving video."""
import json, math, sys, subprocess
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw
cv2.setNumThreads(1)

def mouth_patch(shape,width,height,cow=False):
    w=max(12,round(width*1.25));h=max(10,round(height*1.5));s=4
    im=Image.new('RGBA',(w*s,h*s));d=ImageDraw.Draw(im);cx=w*s/2;cy=h*s/2
    sizes={'sil':(.82,.04),'a':(.66,.70),'i':(.88,.18),'u':(.34,.30),'e':(.82,.38),'o':(.46,.67)}
    fx,fy=sizes.get(shape,sizes['sil']);mw=width*s*fx;mh=max(1,height*s*fy);box=(cx-mw/2,cy-mh/2,cx+mw/2,cy+mh/2)
    if shape=='sil':
        d.arc((box[0],cy-height*s*.18,box[2],cy+height*s*.06),0,180,fill=(112,58,55,255),width=max(2,round(s*width*.025)))
    else:
        d.ellipse(box,fill=(113,37,53,255),outline=(132,62,66,255),width=max(2,round(s*width*.025)))
        if shape in ['a','e','o']:
            d.ellipse((cx-mw*.32,cy+mh*.05,cx+mw*.32,cy+mh*.38),fill=(242,132,149,255))
        if shape in ['i','e']:
            d.rounded_rectangle((cx-mw*.32,cy-mh*.25,cx+mw*.32,cy-mh*.02),radius=s,fill=(255,244,236,255))
    return np.array(im.resize((w,h),Image.Resampling.LANCZOS))

def viseme_at(actor_id,t,lines):
    for line in lines:
        if line['characterId']==actor_id and line['start']<=t<line['end']:
            for part in line['segments']:
                if part['start']<=t<part['end']:return part['viseme'],True
            return 'sil',True
    return 'sil',False

def run(config):
    cap=cv2.VideoCapture(config['raw']);fps=cap.get(cv2.CAP_PROP_FPS);width=int(cap.get(cv2.CAP_PROP_FRAME_WIDTH));height=int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    if not cap.isOpened() or fps<=0:raise ValueError('Video decode failed')
    ok,first=cap.read()
    if not ok:raise ValueError('Empty video')
    placement=json.loads(Path(config['placement']).read_text(encoding='utf-8-sig'));speech=json.loads(Path(config['phonemes']).read_text(encoding='utf-8-sig'))
    placements={p['id']:p for p in placement['placements']};actors=[]
    for rig in speech['rigs']:
        p=placements[rig['id']];asset=Image.open(rig['image']);bbox=asset.getchannel('A').getbbox();sx=p['width']/(bbox[2]-bbox[0])*width/placement['width'];sy=p['height']/(bbox[3]-bbox[1])*height/placement['height']
        mx,my,mw,mh=rig['mouth'];center=np.array([(p['x']+(mx-bbox[0])*p['width']/(bbox[2]-bbox[0]))*width/placement['width'],(p['y']+(my-bbox[1])*p['height']/(bbox[3]-bbox[1]))*height/placement['height']],np.float32)
        fx,fy,fw,fh=rig['face'];face=[(p['x']+(fx-bbox[0])*p['width']/(bbox[2]-bbox[0]))*width/placement['width'],(p['y']+(fy-bbox[1])*p['height']/(bbox[3]-bbox[1]))*height/placement['height'],fw*sx,fh*sy]
        actors.append(dict(id=rig['id'],center=center,face=face,mw=mw*sx,mh=mh*sy,transform=np.eye(3,dtype=np.float32),bad=0,active=0,renderedActive=0))
    output=Path(config['output']);temp=output.with_name(output.stem+'.partial.mp4');report=Path(config['report'])
    command=[config['ffmpeg'],'-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{width}x{height}','-r',str(fps),'-i','pipe:0','-an','-c:v','libx264','-preset','fast','-crf','18','-pix_fmt','yuv420p','-movflags','+faststart',str(temp)]
    proc=subprocess.Popen(command,stdin=subprocess.PIPE,stderr=subprocess.PIPE);prev=cv2.cvtColor(first,cv2.COLOR_BGR2GRAY);frame=first;frame_id=0;timeline=[]
    try:
        while frame is not None and frame_id<round(config['duration']*fps):
            t=frame_id/fps;gray=cv2.cvtColor(frame,cv2.COLOR_BGR2GRAY);rendered=frame.copy();entry={'frame':frame_id,'seconds':t,'actors':[]}
            for actor in actors:
                tracked=True;motion=None
                if frame_id:
                    fx,fy,fw,fh=actor['face'];corners=np.array([[fx,fy],[fx+fw,fy+fh]],np.float32).reshape(-1,1,2);corners=cv2.transform(corners,actor['transform'][:2]).reshape(-1,2);x0,y0=np.maximum(np.min(corners,axis=0).astype(int),0);x1,y1=np.minimum(np.max(corners,axis=0).astype(int),[width-1,height-1]);mask=np.zeros_like(prev);mask[y0:y1,x0:x1]=255
                    previous_center=cv2.transform(actor['center'].reshape(1,1,2),actor['transform'][:2]).reshape(2)
                    cv2.ellipse(mask,tuple(previous_center.astype(int)),(round(actor['mw']*.75),round(actor['mh']*.9)),0,0,360,0,-1)
                    points=cv2.goodFeaturesToTrack(prev,maxCorners=100,qualityLevel=.005,minDistance=2,mask=mask)
                    if points is None or len(points)<6:tracked=False
                    else:
                        found,status,_=cv2.calcOpticalFlowPyrLK(prev,gray,points,None,winSize=(21,21),maxLevel=3);valid=status.reshape(-1)==1
                        if valid.sum()<6:tracked=False
                        else:
                            motion,inliers=cv2.estimateAffinePartial2D(points[valid],found[valid],method=cv2.RANSAC,ransacReprojThreshold=2.5)
                            if motion is None or int(inliers.sum())<5 or np.linalg.norm(motion[:,2])>max(fw,fh)*.4:tracked=False
                            else:
                                matrix=np.eye(3,dtype=np.float32);matrix[:2]=motion;actor['transform']=matrix@actor['transform']
                center=cv2.transform(actor['center'].reshape(1,1,2),actor['transform'][:2]).reshape(2);scale=float(np.linalg.norm(actor['transform'][0,:2]));angle=math.degrees(math.atan2(float(actor['transform'][1,0]),float(actor['transform'][0,0])));shape,active=viseme_at(actor['id'],t,speech['actors'])
                if active:actor['active']+=1
                if active and not tracked and actor['id']!='moo-chan':actor['bad']+=1
                mw=actor['mw']*scale;mh=actor['mh']*scale
                entry['actors'].append({'id':actor['id'],'viseme':shape,'withinVoice':active,'tracked':tracked,'mouthRendered':False,'center':[round(float(x),2) for x in center]})
                if (tracked or actor['id']=='moo-chan') and .65<scale<1.6 and abs(angle)<40 and 0<center[0]<width and 0<center[1]<height:
                    radius=(max(3,round(mw*.64)),max(3,round(mh*(.85 if actor['id']=='moo-chan' else .72))));x0=max(0,int(center[0]-mw));x1=min(width,int(center[0]+mw));y0=max(0,int(center[1]-mh*1.4));y1=min(height,int(center[1]+mh*1.4))
                    roi=rendered[y0:y1,x0:x1];mask=np.zeros(roi.shape[:2],np.uint8)
                    if actor['id']=='moo-chan':
                        # Locate the original dark pink/brown mouth, excluding small nostrils.
                        b,g,r=[roi[:,:,i].astype(np.float32) for i in range(3)]
                        candidate=(((r+g+b)/3<175)&(r<225)).astype(np.uint8)*255
                        candidate=cv2.morphologyEx(candidate,cv2.MORPH_CLOSE,np.ones((2,2),np.uint8))
                        count,labels,stats,centroids=cv2.connectedComponentsWithStats(candidate)
                        possible=[i for i in range(1,count) if mw*.3<stats[i,cv2.CC_STAT_WIDTH]<mw*1.4 and stats[i,cv2.CC_STAT_HEIGHT]<mh*2.3 and stats[i,cv2.CC_STAT_AREA]>mw*.3 and abs(x0+centroids[i][0]-center[0])<mw*.30]
                        if not possible:
                            previous=actor.get('mouthMask');age=actor.get('mouthMaskAge',0)+1
                            if previous is None or age>2:
                                if active:actor['bad']+=1
                                continue
                            transform=motion if tracked and motion is not None else np.eye(2,3,dtype=np.float32)
                            full=cv2.warpAffine(previous,transform,(width,height),flags=cv2.INTER_NEAREST)
                            mask=full[y0:y1,x0:x1];center=cv2.transform(actor['mouthCenter'].reshape(1,1,2),transform).reshape(2)
                            actor['mouthMaskAge']=age;actor['fallbackFrames']=actor.get('fallbackFrames',0)+1
                        else:
                            chosen=max(possible,key=lambda i:stats[i,cv2.CC_STAT_AREA]);ys,xs=np.where(labels==chosen)
                            hull=cv2.convexHull(np.column_stack([xs,ys]).astype(np.int32));cv2.fillConvexPoly(mask,hull,255)
                            mask=cv2.dilate(mask,np.ones((3,3),np.uint8))
                            box=stats[chosen];center=np.array([x0+box[0]+box[2]/2,y0+box[1]+box[3]/2],np.float32)
                            full=np.zeros_like(gray);full[y0:y1,x0:x1]=mask;actor['mouthMaskAge']=0
                        actor['mouthMask']=full;actor['mouthCenter']=center.copy()
                    else:cv2.ellipse(mask,(round(center[0]-x0),round(center[1]-y0)),radius,angle,0,360,255,-1)
                    roi[:]=cv2.inpaint(roi,mask,3,cv2.INPAINT_TELEA)
                    patch=mouth_patch(shape,mw,mh,actor['id']=='moo-chan');patch=Image.fromarray(patch).rotate(-angle,resample=Image.Resampling.BICUBIC,expand=True);rgba=np.array(patch);ph,pw=rgba.shape[:2];px=round(center[0]-pw/2);py=round(center[1]-ph/2)
                    if px>=0 and py>=0 and px+pw<=width and py+ph<=height:
                        alpha=rgba[:,:,3:4]/255;rgb=rgba[:,:,:3][:,:,::-1];target=rendered[py:py+ph,px:px+pw];target[:]=(rgb*alpha+target*(1-alpha)).astype(np.uint8)
                        entry['actors'][-1]['mouthRendered']=True
                        if active:actor['renderedActive']+=1
            if frame_id in [0,round(fps*.4),round(fps*1.3),round(fps*2.3),round(fps*4.2)]:cv2.imencode('.png',rendered)[1].tofile(str(output.parent/f'lipsync-check-{frame_id}.png'))
            timeline.append(entry);proc.stdin.write(rendered.tobytes());prev=gray;frame_id+=1;ok,next_frame=cap.read();frame=next_frame if ok else None
        proc.stdin.close();error=proc.stderr.read();code=proc.wait()
        if code:raise RuntimeError(error.decode(errors='replace'))
    finally:
        cap.release()
        if proc.poll() is None:proc.kill();proc.wait()
    failed=any(a['active']!=a['renderedActive'] for a in actors)
    result={'method':'VOICEVOX phoneme visemes + registered face motion tracking','status':'needs_attention' if failed else 'rendered_needs_review','fps':fps,'frames':frame_id,'maximumTimingQuantizationSeconds':1/fps,'actors':[{'id':a['id'],'activeFrames':a['active'],'untrackedActiveFrames':a['active']-a['renderedActive'],'trackingWarnings':a['bad'],'interpolatedMouthFrames':a.get('fallbackFrames',0)} for a in actors],'timeline':timeline}
    report.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
    if failed:raise ValueError('Face tracking failed during speech; review needed, no success claim')
    temp.replace(output);print(json.dumps({k:v for k,v in result.items() if k!='timeline'}))

if __name__=='__main__':run(json.loads(Path(sys.argv[1]).read_text(encoding='utf-8-sig')))
