import sys,json,base64,subprocess
from pathlib import Path
import cv2
import numpy as np
root=Path(__file__).resolve().parents[1]
rng=np.random.default_rng(42)
ref=np.full((900,600),245,np.uint8)
for i in range(400):
 x,y=rng.integers(8,590),rng.integers(8,890);cv2.circle(ref,(int(x),int(y)),int(rng.integers(2,9)),int(rng.integers(10,210)),-1)
cv2.putText(ref,'HOTEL LOGO',(30,100),cv2.FONT_HERSHEY_SIMPLEX,1.2,0,3)
cv2.putText(ref,'GOEN GIRL',(200,820),cv2.FONT_HERSHEY_SIMPLEX,1.3,0,3)
regions=[[0.02,0.02,0.9,0.15],[0.1,0.8,0.85,0.15]]
def png(image):return base64.b64encode(cv2.imencode('.png',image)[1]).decode()
def match(image):
 p=subprocess.run([sys.executable,str(root/'map_service/panel_match.py')],input=json.dumps({'reference':png(ref),'capture':png(image),'logoRegions':regions}),text=True,capture_output=True,timeout=20)
 return json.loads(p.stdout)
M=cv2.getPerspectiveTransform(np.float32([[0,0],[600,0],[600,900],[0,900]]),np.float32([[60,40],[560,70],[590,860],[20,880]]))
cases=[('same',ref,True),('angle',cv2.warpPerspective(ref,M,(650,950),borderValue=210),True),('dim',cv2.convertScaleAbs(ref,alpha=.65,beta=10),True),('scaled',cv2.resize(ref,(400,600)),True),('blur',cv2.GaussianBlur(ref,(3,3),0),True),('different',rng.integers(0,255,(900,600),dtype=np.uint8),False),('blank',np.full_like(ref,255),False)]
hidden=ref.copy();hidden[:200]=255;cases.append(('missing_store_logo',hidden,False))
results=[]
for name,image,expected in cases:
 result=match(image);results.append({'case':name,'verified':result['verified'],'expected':expected,'pass':result['verified']==expected})
print(json.dumps({'synthetic_only':True,'results':results,'passed':sum(r['pass'] for r in results),'total':len(results)}))
if not all(r['pass'] for r in results):sys.exit(1)
