"""In-memory ORB/RANSAC panel matching. No captures or reference files are written."""
import sys,json,base64,os
os.environ["OPENCV_IO_MAX_IMAGE_PIXELS"]="32000000"
import cv2
import numpy as np

def match(data):
 def image(value):
  raw=base64.b64decode(value,validate=True)
  if len(raw)>8_000_000: raise ValueError('image too large')
  img=cv2.imdecode(np.frombuffer(raw,np.uint8),cv2.IMREAD_GRAYSCALE)
  if img is None or max(img.shape)>8000:raise ValueError('invalid image')
  if max(img.shape)>1600:img=cv2.resize(img,None,fx=1600/max(img.shape),fy=1600/max(img.shape))
  return img
 ref=image(data['reference']);capture=image(data['capture']);orb=cv2.ORB_create(nfeatures=5000)
 a,da=orb.detectAndCompute(ref,None);b,db=orb.detectAndCompute(capture,None)
 if da is None or db is None:return {'verified':False}
 pairs=cv2.BFMatcher(cv2.NORM_HAMMING).knnMatch(da,db,k=2)
 good=[p[0] for p in pairs if len(p)==2 and p[0].distance<0.7*p[1].distance]
 if len(good)<30:return {'verified':False,'matches':len(good)}
 src=np.float32([a[m.queryIdx].pt for m in good]).reshape(-1,1,2);dst=np.float32([b[m.trainIdx].pt for m in good]).reshape(-1,1,2)
 matrix,mask=cv2.findHomography(src,dst,cv2.RANSAC,4.0)
 if matrix is None:return {'verified':False}
 inliers=mask.ravel().astype(bool);ratio=float(inliers.mean());count=int(inliers.sum())
 height,width=ref.shape;corners=np.float32([[0,0],[width,0],[width,height],[0,height]]).reshape(-1,1,2);projected=cv2.perspectiveTransform(corners,matrix)
 area=abs(cv2.contourArea(projected));valid=cv2.isContourConvex(projected.astype(np.float32)) and 0.03*capture.size<area<1.5*capture.size
 logos=[]
 for x,y,w,h in data.get('logoRegions') or []:
  hits=sum(1 for pt,ok in zip(src.reshape(-1,2),inliers) if ok and x*width<=pt[0]<=(x+w)*width and y*height<=pt[1]<=(y+h)*height)
  logos.append(hits>=4)
 points=src.reshape(-1,2)[inliers]
 cells={(min(2,int(x*3/width)),min(2,int(y*3/height))) for x,y in points}
 coverage=abs(cv2.contourArea(cv2.convexHull(points)))/(width*height) if count>=3 else 0
 whole_panel=count>=35 and len(cells)>=6 and coverage>=0.25
 details_ok=(len(logos)>=2 and all(logos)) if logos else whole_panel
 return {'verified':bool(valid and count>=25 and ratio>=0.5 and details_ok),'inliers':count,'inlierRatio':ratio,'logos':logos}
try:print(json.dumps(match(json.load(sys.stdin))))
except Exception:print(json.dumps({'verified':False,'error':'invalid_capture'}))
