import {mergeFacilities,searchableFacility} from "./facility-data.mjs";
// General facilities are read-only map content, never store/check-in records.
export const facilityLabels = {civic:"役所・公共施設",library:"図書館",museum:"博物館・美術館",hospital:"病院",safety:"警察・消防",station:"駅",park:"公園",attraction:"観光施設",zoo:"動物園",temple:"寺社",school:"学校",shopping:"商業施設",hotel:"ホテル・宿泊施設",sports:"スポーツ施設",childcare:"子育て施設",welfare:"福祉施設",parking:"公共駐車場・駐輪場",infrastructure:"生活・環境施設"};
export function selectFacilities(features, {q="",type="",region="",category="",municipality=""}={}) {
  if ((type && type!=="landmark") || (region && region!=="栃木県")) return [];
  return features.filter(f => {const p=f.properties;return (!municipality||p.municipality===municipality)&&(!category||facilityLabels[p.category]===category)&&(!q||(searchableFacility(f)+facilityLabels[p.category]).includes(q.normalize("NFKC").toLocaleLowerCase()));});
}
export function areaBounds(areas, name="") {
  const rows=areas.filter(f=>!name||f.properties.name===name).map(f=>f.properties.bounds);
  return rows.length ? [[Math.min(...rows.map(b=>b[0])),Math.min(...rows.map(b=>b[1]))],[Math.max(...rows.map(b=>b[2])),Math.max(...rows.map(b=>b[3]))]] : null;
}
export async function loadFacilities() {
  const [places,areas,official,notable]=await Promise.all(["landmarks","municipalities","public-facilities","notable-facilities"].map(async name=>{const r=await fetch(new URL("./data/"+name+".geojson",import.meta.url));if(!r.ok)throw Error("一般施設データを読み込めません");return r.json();}));
  const removed=official.metadata?.excludedNames||[];const base=places.features.filter(f=>!removed.some(r=>r.name===f.properties.name&&r.municipality===f.properties.municipality));return {places:mergeFacilities(base,[...official.features,...notable.features]),areas:areas.features};
}
// Canvas artwork uses category symbols; it does not depict a facility's actual architecture.
export function facilityIcon(category) {
  const c=document.createElement("canvas");c.width=96;c.height=96;const x=c.getContext("2d");
  const colors={civic:"#e4a849",library:"#d77265",museum:"#8b81b4",hospital:"#83bbce",safety:"#7ca6be",station:"#679cb4",park:"#78b070",attraction:"#d97552",zoo:"#d9b264",temple:"#bc765d",school:"#e6ac75",shopping:"#b99ec6"};
  x.fillStyle="#f9edcbbb";x.beginPath();x.ellipse(48,77,39,10,0,0,Math.PI*2);x.fill();
  x.fillStyle="#a9cf64";x.beginPath();x.ellipse(48,75,32,9,0,0,Math.PI*2);x.fill();
  if(category==="park"||category==="zoo") {for(const [a,b] of [[33,39],[59,30]]) {x.fillStyle="#957252";x.fillRect(a-3,b+17,6,25);x.fillStyle=colors[category]||colors.civic;x.beginPath();x.arc(a,b,17,0,Math.PI*2);x.fill();}if(category==="zoo"){x.fillStyle="#fff0bd";x.beginPath();x.arc(60,60,15,0,Math.PI*2);x.fill();x.fillStyle="#50483f";x.fillRect(54,56,3,4);x.fillRect(65,56,3,4);}}
  else {
  x.fillStyle="#dec49d";x.beginPath();x.moveTo(65,40);x.lineTo(79,31);x.lineTo(79,64);x.lineTo(65,74);x.closePath();x.fill();
  x.fillStyle="#fff0d1";x.fillRect(25,39,40,34);
  x.fillStyle="#945747";x.beginPath();x.moveTo(46,18);x.lineTo(60,10);x.lineTo(85,32);x.lineTo(71,41);x.closePath();x.fill();
  x.fillStyle=colors[category]||colors.civic;x.beginPath();x.moveTo(18,40);x.lineTo(46,18);x.lineTo(72,40);x.closePath();x.fill();x.fillStyle="#70a9bb";x.fillRect(32,47,9,10);x.fillRect(56,47,9,10);x.fillStyle="#987151";x.fillRect(44,58,10,15);
  if (category === "panel") {
    x.fillStyle = "#792d70"; x.fillRect(18, 40, 7, 31); x.fillRect(66, 41, 8, 31);
    x.fillStyle = "#efc55b"; x.fillRect(18, 69, 56, 5); x.fillRect(28, 60, 4, 9); x.fillRect(61, 60, 4, 9);
    x.fillStyle = "#a03d75";
    x.beginPath(); x.moveTo(15, 42); x.lineTo(46, 15); x.lineTo(75, 42); x.closePath(); x.fill();
    x.strokeStyle = "#efc55b"; x.lineWidth = 3; x.stroke();
    x.fillStyle = "#fff1aa"; x.beginPath(); x.arc(46, 31, 5, 0, Math.PI * 2); x.fill();
    x.fillStyle = "#efc55b"; x.fillRect(43, 57, 12, 3);
  }
  if(category==="hospital"){x.fillStyle="#c85c65";x.fillRect(44,29,9,4);x.fillRect(47,26,3,10);}
  if(category==="temple"){x.fillStyle="#b85c48";x.fillRect(17,38,62,5);x.fillRect(22,31,52,4);}
  if(category==="station"){x.fillStyle="#fff";x.beginPath();x.arc(48,31,7,0,Math.PI*2);x.fill();x.strokeStyle="#486a75";x.beginPath();x.moveTo(48,26);x.lineTo(48,31);x.lineTo(52,34);x.stroke();}}
  return x.getImageData(0,0,96,96);
}
export function addFacilityLayers(map, places, areas, onSelect) {
  for(const category of ["park", "zoo"]) map.addImage("facility-"+category,facilityIcon(category),{pixelRatio:2});
  map.addSource("municipalities",{type:"geojson",data:{type:"FeatureCollection",features:areas}});
  map.addLayer({id:"municipality-boundaries",type:"line",source:"municipalities",paint:{"line-color":"#a58f68","line-width":1.5,"line-opacity":0.6,"line-dasharray":[3,3]}});
  map.addSource("landmarks",{type:"geojson",data:{type:"FeatureCollection",features:places},attribution:'施設情報 <a href="https://opendata-nasu.opendatastack.jp/" target="_blank" rel="noopener">3市町 / OpenData 那須 (CC BY)</a> · 一般施設 © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · 区域 <a href="https://geoshape.ex.nii.ac.jp/city/" target="_blank" rel="noopener">Geoshape/CODH</a>'});
  map.addLayer({id:"landmark-icons",type:"symbol",source:"landmarks",layout:{"icon-image":["match",["get","category"],"park","facility-park","zoo","facility-zoo",""],"icon-size":["interpolate",["linear"],["zoom"],9,0.75,14,1.3],"symbol-sort-key":["get","rank"],"text-field":["case",["==",["get","official"],true],"",["get","name"]],"text-font":["Noto Sans Regular"],"text-size":12,"text-anchor":"top","text-offset":["match",["get","category"],["park","zoo"],["literal",[0,2.5]],["literal",[0,0]]],"text-optional":true},paint:{"text-color":"#3e554b","text-halo-color":"#fffdf4","text-halo-width":2}});
  map.addLayer({id:"official-facility-names",type:"symbol",source:"landmarks",minzoom:16,filter:["==",["get","official"],true],layout:{"text-field":["get","name"],"text-font":["Noto Sans Regular"],"text-size":12,"text-anchor":"top","text-offset":[0,0],"text-max-width":12,"text-allow-overlap":true,"text-ignore-placement":true,"symbol-sort-key":["get","rank"]},paint:{"text-color":"#164766","text-halo-color":"#fffdf4","text-halo-width":2}});
  map.on("click","landmark-icons",e=>{if(map.queryRenderedFeatures(e.point,{layers:["spots","clusters"].filter(id=>map.getLayer(id))}).length)return;const f=places.find(f=>f.properties.id===e.features[0].properties.id);if(f)onSelect(f);});
  map.on("click","official-facility-names",e=>{const f=places.find(f=>f.properties.id===e.features[0].properties.id);if(f)onSelect(f);});
  map.on("mouseenter","landmark-icons",()=>map.getCanvas().style.cursor="pointer");map.on("mouseleave","landmark-icons",()=>map.getCanvas().style.cursor="");
}
