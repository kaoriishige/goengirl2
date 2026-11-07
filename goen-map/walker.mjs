export function distanceMeters(a,b) {
 const rad=Math.PI/180,lat1=a.latitude*rad,lat2=b.latitude*rad;
 const h=Math.sin((lat2-lat1)/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin((b.longitude-a.longitude)*rad/2)**2;
 return 6371000*2*Math.asin(Math.min(1,Math.sqrt(h)));
}
export function isWalking(previous,current,elapsedSeconds) {
 if(!previous||elapsedSeconds<=0||elapsedSeconds>90||current.accuracy>60||previous.accuracy>60)return false;
 if(Number.isFinite(current.speed)&&current.speed>0.5)return true;
 return distanceMeters(previous,current)>Math.max(4,Math.min(previous.accuracy,current.accuracy)*0.7);
}
export function createWalker(map,lib=maplibregl) {
 const root=document.createElement("div");root.className="gps-marker gps-walker";root.setAttribute("aria-label","あなたの現在地・待機中");
 root.innerHTML='<div class="walker-halo"></div><div class="walker-person"><svg viewBox="0 0 48 56" aria-hidden="true"><circle cx="24" cy="12" r="7" fill="#fff"/><path d="M24 22 L24 36" stroke="#fff" stroke-width="8" stroke-linecap="round"/><path class="walker-arm left" d="M23 25 L13 34"/><path class="walker-arm right" d="M25 25 L35 34"/><path class="walker-leg left" d="M23 35 L15 48"/><path class="walker-leg right" d="M25 35 L33 48"/></svg></div><span class="walker-label">あなた</span>';
 const marker=new lib.Marker({element:root,anchor:"bottom"});let mounted=false,animation,timer,previous,previousTime,lastMotion=-Infinity;
 function idle(){clearTimeout(timer);root.classList.remove("walking");root.setAttribute("aria-label","あなたの現在地・待機中");}
 function update(coords,timestamp=Date.now()) {
  const now=Number.isFinite(timestamp)?timestamp:Date.now(),detected=isWalking(previous,coords,(now-previousTime)/1000);
  if(detected)lastMotion=performance.now();
  const moving=detected||(root.classList.contains("walking")&&performance.now()-lastMotion<1800);
  previous={latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy,speed:coords.speed};previousTime=now;
  root.classList.toggle("walking",moving);root.setAttribute("aria-label",moving?"あなたの現在地・移動中":"あなたの現在地・待機中");
  if(detected){clearTimeout(timer);timer=setTimeout(idle,6000);}else if(!moving)clearTimeout(timer);
  const target=[coords.longitude,coords.latitude];
  cancelAnimationFrame(animation);
  if(!mounted){marker.setLngLat(target).addTo(map);mounted=true;return;}
  const start=marker.getLngLat(),began=performance.now(),reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
  if(reduce){marker.setLngLat(target);return;}
  function step(time){const t=Math.min(1,(time-began)/850),e=t*t*(3-2*t);marker.setLngLat([start.lng+(target[0]-start.lng)*e,start.lat+(target[1]-start.lat)*e]);if(t<1)animation=requestAnimationFrame(step);}
  animation=requestAnimationFrame(step);
 }
 function pause(reset=true){idle();cancelAnimationFrame(animation);if(reset){previous=undefined;previousTime=undefined;}lastMotion=-Infinity;}
 return {update,pause,remove(){pause();marker.remove();}};
}
