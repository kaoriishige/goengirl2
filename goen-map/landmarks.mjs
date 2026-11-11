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
export const pinIconUrls = {
  panel: new URL("../assets/touch/map-pin-panel.png", import.meta.url).href,
  shop: new URL("../assets/touch/map-pin-referral.png", import.meta.url).href,
  referral: new URL("../assets/touch/map-pin-referral.png", import.meta.url).href,
  public: new URL("../assets/touch/map-pin-public.png", import.meta.url).href,
};
const loadedPinImages = new Map();
export async function loadPinIcons() {
  if (typeof Image === "undefined" || typeof document === "undefined") return;
  await Promise.all(
    [
      ["panel", pinIconUrls.panel],
      ["shop", pinIconUrls.shop],
      ["referral", pinIconUrls.referral],
      ["public", pinIconUrls.public],
    ].map(
      ([key, src]) =>
        new Promise((resolve) => {
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => {
            const c = document.createElement("canvas");
            c.width = 96;
            c.height = 96;
            const x = c.getContext("2d");
            x.drawImage(img, 0, 0, 96, 96);
            loadedPinImages.set(key, x.getImageData(0, 0, 96, 96));
            resolve();
          };
          img.onerror = () => resolve();
          img.src = src;
        }),
    ),
  );
}
// Pin artwork uses the official 設 (設置店), 紹 (紹介店), and 公 (公共施設) markers.
export function facilityIcon(category) {
  const pinKey = category === "panel" ? "panel" : category === "shop" || category === "referral" ? "shop" : "public";
  if (loadedPinImages.has(pinKey)) return loadedPinImages.get(pinKey);
  const c = document.createElement("canvas");
  c.width = 96;
  c.height = 96;
  const x = c.getContext("2d");
  const cfg =
    pinKey === "panel"
      ? { body: "#dc1f18", ring: "#f464ad", inner: "#ff71be", label: "設", stroke: "#4a170c" }
      : pinKey === "shop"
        ? { body: "#0068ec", ring: "#1599f7", inner: "#8ce3ff", label: "紹", stroke: "#00235e" }
        : { body: "#1eb300", ring: "#32c618", inner: "#bcffab", label: "公", stroke: "#054708" };
  x.fillStyle = cfg.ring;
  x.beginPath();
  x.ellipse(48, 84, 30, 8, 0, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "#fff";
  x.beginPath();
  x.ellipse(48, 84, 21, 5, 0, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = cfg.body;
  x.beginPath();
  x.moveTo(48, 88);
  x.bezierCurveTo(22, 62, 12, 46, 12, 33);
  x.arc(48, 33, 36, Math.PI, 0, false);
  x.bezierCurveTo(84, 46, 74, 62, 48, 88);
  x.closePath();
  x.fill();
  x.lineWidth = 3;
  x.strokeStyle = "#fff";
  x.stroke();
  x.fillStyle = cfg.inner;
  x.beginPath();
  x.roundRect(23, 14, 50, 44, 10);
  x.fill();
  x.lineWidth = 2.5;
  x.strokeStyle = "#fff";
  x.stroke();
  x.font = "900 32px sans-serif";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.lineWidth = 5;
  x.strokeStyle = cfg.stroke;
  x.strokeText(cfg.label, 48, 37);
  x.fillStyle = "#fff";
  x.fillText(cfg.label, 48, 37);
  return x.getImageData(0, 0, 96, 96);
}
export function addFacilityLayers(map, places, areas, onSelect) {
  const publicIcon = facilityIcon("public");
  map.addImage("facility-public", publicIcon, { pixelRatio: 2 });
  for (const category of ["park", "zoo"]) map.addImage("facility-" + category, publicIcon, { pixelRatio: 2 });
  map.addSource("municipalities",{type:"geojson",data:{type:"FeatureCollection",features:areas}});
  map.addLayer({id:"municipality-boundaries",type:"line",source:"municipalities",paint:{"line-color":"#a58f68","line-width":1.5,"line-opacity":0.6,"line-dasharray":[3,3]}});
  map.addSource("landmarks",{type:"geojson",data:{type:"FeatureCollection",features:places},attribution:'施設情報 <a href="https://opendata-nasu.opendatastack.jp/" target="_blank" rel="noopener">3市町 / OpenData 那須 (CC BY)</a> · 一般施設 © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · 区域 <a href="https://geoshape.ex.nii.ac.jp/city/" target="_blank" rel="noopener">Geoshape/CODH</a>'});
  map.addLayer({id:"landmark-icons",type:"symbol",source:"landmarks",layout:{"icon-image":"facility-public","icon-size":["interpolate",["linear"],["zoom"],9,0.55,14,0.95],"icon-anchor":"bottom","symbol-sort-key":["get","rank"],"text-field":["case",["==",["get","official"],true],"",["get","name"]],"text-font":["Noto Sans Regular"],"text-size":12,"text-anchor":"top","text-offset":[0,0.2],"text-optional":true},paint:{"text-color":"#3e554b","text-halo-color":"#fffdf4","text-halo-width":2}});
  map.addLayer({id:"official-facility-names",type:"symbol",source:"landmarks",minzoom:16,filter:["==",["get","official"],true],layout:{"icon-image":"facility-public","icon-size":0.9,"icon-anchor":"bottom","icon-allow-overlap":true,"icon-ignore-placement":true,"text-field":["get","name"],"text-font":["Noto Sans Regular"],"text-size":12,"text-anchor":"top","text-offset":[0,0.2],"text-max-width":12,"text-allow-overlap":true,"text-ignore-placement":true,"symbol-sort-key":["get","rank"]},paint:{"text-color":"#164766","text-halo-color":"#fffdf4","text-halo-width":2}});
  map.on("click","landmark-icons",e=>{if(map.queryRenderedFeatures(e.point,{layers:["spots","clusters"].filter(id=>map.getLayer(id))}).length)return;const f=places.find(f=>f.properties.id===e.features[0].properties.id);if(f)onSelect(f);});
  map.on("click","official-facility-names",e=>{const f=places.find(f=>f.properties.id===e.features[0].properties.id);if(f)onSelect(f);});
  map.on("mouseenter","landmark-icons",()=>map.getCanvas().style.cursor="pointer");map.on("mouseleave","landmark-icons",()=>map.getCanvas().style.cursor="");
}
