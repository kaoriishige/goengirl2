// Decorative patterns are clipped to real wooded areas; road/POI geometry is unchanged.
export function addIllustratedLandscape(map) {
  const wood=map.getStyle().layers.find(l=>l.type==="fill"&&l.id==="landcover_wood");
  if(wood) {
    const canvas=document.createElement("canvas");canvas.width=128;canvas.height=128;const x=canvas.getContext("2d");
    function tree(cx,cy,r,color) {
      x.fillStyle="#3d785733";x.beginPath();x.ellipse(cx+3,cy+r+7,r*.8,r*.35,0,0,Math.PI*2);x.fill();
      x.fillStyle="#886742";x.fillRect(cx-2,cy,4,r+9);
      x.fillStyle=color;for(const [dx,dy,scale] of [[-5,1,.75],[5,-2,.8],[0,-8,.85]]) {x.beginPath();x.arc(cx+dx,cy+dy,r*scale,0,Math.PI*2);x.fill();}
      x.fillStyle="#acd46d";x.beginPath();x.arc(cx-5,cy-10,3,0,Math.PI*2);x.fill();
    }
    tree(25,31,13,"#338957");tree(91,92,16,"#3f9455");tree(95,25,10,"#70ad51");tree(30,100,10,"#78b253");
    map.addImage("goen-woodland",x.getImageData(0,0,128,128),{pixelRatio:2});
    const layers=map.getStyle().layers,next=layers[layers.findIndex(l=>l.id===wood.id)+1]?.id;
    map.addLayer({id:"goen-woodland-pattern",type:"fill",source:wood.source,"source-layer":wood["source-layer"],filter:wood.filter,minzoom:12,paint:{"fill-pattern":"goen-woodland","fill-opacity":["interpolate",["linear"],["zoom"],12,0,14,0.85]}},next);
  }
  const road=map.getStyle().layers.find(l=>l.id==="road_minor");
  if(road) {
    const before=map.getStyle().layers.find(l=>l.type==="symbol")?.id;
    // センターラインのある道路（幹線・主要道路：motorway / trunk / primary / secondary / tertiary）にのみ白い破線センターラインを引き、センターラインがない生活道路（minor / service）には引かないように明確に区別する！
    map.addLayer({id:"goen-road-center-lines",type:"line",source:road.source,"source-layer":road["source-layer"],minzoom:13.5,filter:["all",["match",["get","class"],["motorway","trunk","primary","secondary","tertiary"],true,false],["!=",["get","brunnel"],"tunnel"]],layout:{"line-cap":"butt","line-join":"round"},paint:{"line-color":"#fff4d5","line-width":["interpolate",["exponential",2],["zoom"],14,0.8,16,2.0,18,6.0,20,16],"line-dasharray":[3,5],"line-opacity":0.92}},before);
  }
}
