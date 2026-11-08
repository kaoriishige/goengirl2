import {addColorfulBuildings} from "./colorful-buildings.mjs";
import { createWalker } from "./walker.mjs";
import { citiesFor, findAddress } from "./locations.mjs";
import { addIllustratedLandscape } from "./illustration.mjs";
import { loadFacilities, selectFacilities, facilityLabels, areaBounds, addFacilityLayers, facilityIcon } from "./landmarks.mjs";
import { config, regions } from "./config.js";
import { loadStyle } from "./provider.mjs";
import { api, el, image, storeLink, pointsLabel } from "./client.mjs";
const $ = (s) => document.querySelector(s),
  status = $("#status");
export let map;
let facilities=[], areas=[], visibleFacilities=[], municipality="";
let facilityError="";
let storeConnectionError="";
let cityRows=[],addressMarker,lookupVersion=0,addressController;
let is3D=true;
const storeMarkers = new Map();
let stores = [],
  filtered = [],
  sourceReady = false,
  userMarker,
  following = false,
  watch = null,
  position = null;
let gpsDeadline,gpsRequest=0;
const stateKey = "goen-map-walk-view-v2";
let initial = { center: config.initialCenter, zoom: config.initialZoom };
try {
  const state = JSON.parse(sessionStorage.getItem(stateKey));
  if (
    state?.center?.length === 2 &&
    state.center.every(Number.isFinite) &&
    Number.isFinite(state.zoom)
  ) {
    initial = state;
    is3D = state.is3D !== false;
    municipality = state.municipality || "";
    $("#search").value = state.q || "";
    $("#store-type").value = state.type || "";
  }
} catch {}
for (const r of regions) $("#region").append(el("option", r, { value: r }));
if (initial.region) $("#region").value = initial.region;
function remember() {
  if (!map) return;
  const c = map.getCenter();
  try {
    sessionStorage.setItem(
      stateKey,
      JSON.stringify({
        center: [c.lng, c.lat],
        zoom: map.getZoom(),
        q: $("#search").value,
        type: $("#store-type").value,
        region: $("#region").value,
        category: $("#category").value,
        municipality,
        is3D,
      }),
    );
  } catch {}
}
function preview(store) {
  const box = $("#store-preview");
  box.replaceChildren();
  const close = el("button", "閉じる");
  close.style.float = "right";
  close.onclick = () => (box.hidden = true);
  box.append(
    close,
    el("span", store.storeType === "panel" ? "ご縁ガール設置店" : "紹介店", {
      class: "badge " + store.storeType,
    }),
  );
  if (store.characterIconUrl)
    box.append(
      image(
        store.characterIconUrl,
        store.characterName || "店舗の公式キャラクター",
        "character-icon",
      ),
    );
  box.append(el("h2", store.name));
  if (store.mainImageUrl)
    box.append(image(store.mainImageUrl, store.name + "の写真"));
  box.append(
    el("p", store.description.slice(0, 110)),
    el("small", store.category + " ｜ " + store.address),
    el("p", pointsLabel(store)),
  );
  box.append(
    el("a", "店舗詳細を見る", {
      href: storeLink(store.storeId),
      class: "button",
    }),
  );
  const check = el("a", "チェックイン", {
    href: storeLink(store.storeId) + "#checkin",
    class: "button",
  });
  check.style.marginLeft = "8px";
  box.append(check);
  box.hidden = false;
}
function facilityPreview(f) {
  const p=f.properties,box=$("#store-preview"),[lon,lat]=f.geometry.coordinates;
  box.replaceChildren();const close=el("button","閉じる");close.style.float="right";close.onclick=()=>box.hidden=true;
  box.append(close,el("span","一般施設",{class:"badge landmark"}),el("h2",p.name),el("p",p.municipality+" ｜ "+facilityLabels[p.category]),el("p","一般施設の案内です。提携・チェックイン対象の表示ではありません。"),el("small","施設情報："+(p.source||"OpenStreetMap")+"。営業・開館状況は公式案内をご確認ください。"),el("a","OpenStreetMapで位置を確認",{href:`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=18/${lat}/${lon}`,target:"_blank",rel:"noopener",class:"button"}));if(p.address)box.append(el("p",p.address));if(p.sourceUrl&&p.sourceUrl.startsWith("https://"))box.append(el("a",p.category==="hotel"?"ホテルの公式案内を見る":"掲載元の案内を確認",{href:p.sourceUrl,target:"_blank",rel:"noopener",class:"button"}));box.hidden=false;
}
function cityButtons() {
  const box=$("#municipality-buttons");box.replaceChildren();
  for(const name of ["",...areas.map(f=>f.properties.name)]) {const button=el("button",name||"3市町全体",{type:"button","aria-pressed":String(name===municipality)});button.onclick=()=>{$("#region").value="栃木県";municipality=name;refreshMunicipalities();cityButtons();$("#store-preview").hidden=true;filter();const bounds=areaBounds(areas,name);if(bounds&&map)map.fitBounds(bounds,{padding:{top:40,bottom:50,left:40,right:40},duration:600});};box.append(button);}
}
function refreshMunicipalities() {
 const prefecture=$("#region").value,select=$("#municipality"),rows=citiesFor(cityRows,prefecture);
 select.replaceChildren(el("option",prefecture?"すべての市町村":"先に都県を選択",{value:""}));
 for(const row of rows)select.append(el("option",row.name,{value:row.name}));
 select.disabled=!prefecture;
 if(!rows.some(r=>r.name===municipality))municipality="";
 select.value=municipality;
}
function updateMode() {
 $("#view-mode").textContent=is3D?"立体表示 ON（平面に切替）":"平面表示（立体に切替）";
 $("#view-mode").setAttribute("aria-pressed",String(is3D));
}
$("#view-mode").onclick=()=>{is3D=!is3D;updateMode();map?.easeTo({pitch:is3D?48:0,duration:500});remember();};
function showAddressResult(f,zoom=16,preserveSelection=false) {
 if(!map){$("#address-status").textContent="地図が読み込まれてから再検索してください。";return;}
 following=false;
 if(!preserveSelection) {
  const title=f.properties.title,prefecture=regions.find(r=>title.startsWith(r))||"";
  $("#region").value=prefecture;
  municipality=citiesFor(cityRows,prefecture).filter(r=>title.includes(r.name.replace(/ /g,""))).sort((a,b)=>b.name.length-a.name.length)[0]?.name||"";
  refreshMunicipalities();cityButtons();filter();
 }
 addressMarker?.remove();addressMarker=new maplibregl.Marker({color:"#db8a25"}).setLngLat(f.geometry.coordinates).setPopup(new maplibregl.Popup({offset:25}).setText(f.properties.title)).addTo(map);
 map.flyTo({center:f.geometry.coordinates,zoom,pitch:is3D?48:0});
 $("#address-status").textContent=f.properties.title+"へ移動しました。住所の代表位置です。建物・入口の位置は現地で確認してください。";
}
async function addressSearch(q,{city=false}={}) {
 const version=++lookupVersion;addressController?.abort();addressController=new AbortController();
 $("#address-status").textContent="住所を検索しています…";$("#address-results").replaceChildren();
 $("#address-submit").disabled=true;
 try {
  const results=await findAddress(q,{signal:addressController.signal});if(version!==lookupVersion)return;
  if(!results.length){$("#address-status").textContent="見つかりませんでした。都県・市町村から入力してください。";return;}
  if(city||results.length===1){showAddressResult(results[0],city?12:16,city);return;}
  $("#address-status").textContent=results.length+"件の候補から選んでください。";
  for(const f of results){const b=el("button",f.properties.title,{type:"button"});b.onclick=()=>showAddressResult(f);$("#address-results").append(b);}
 } catch(e){if(version===lookupVersion)$("#address-status").textContent=e.message;}
 finally {if(version===lookupVersion)$("#address-submit").disabled=false;}
}
$("#address-form").onsubmit=e=>{e.preventDefault();addressSearch($("#address").value);};
$("#region").onchange=()=>{municipality="";refreshMunicipalities();cityButtons();filter();};
$("#municipality").onchange=()=>{
 municipality=$("#municipality").value;cityButtons();filter();$("#store-preview").hidden=true;
 const bounds=municipality?areaBounds(areas,municipality):null;
 if(bounds&&map)map.fitBounds(bounds,{padding:60,duration:600});
 else if(municipality){$(".address-search").open=true;addressSearch($("#region").value+municipality,{city:true});}
};
// Keep the list below the panel on both small phones and desktop displays.
new ResizeObserver(()=>{const box=$(".search-panel").getBoundingClientRect();$(".store-list").style.top=(box.bottom+10)+"px";}).observe($(".search-panel"));
function updateStoreMarkers() {
  if (!sourceReady) return;
  const useMarkers = map.getZoom() > 13 || filtered.length === 1;
  const bounds = map.getBounds();
  const visible = new Set();
  if (useMarkers) for (const store of filtered) {
    const coordinates = [store.longitude, store.latitude];
    if (filtered.length !== 1 && !bounds.contains(coordinates)) continue;
    visible.add(store.storeId);
    if (storeMarkers.has(store.storeId)) continue;
    const panel = store.storeType === "panel";
    const link = el("a", undefined, { href: storeLink(store.storeId), "aria-label": store.name });
    link.title = store.name;
    link.style.display = "block";
    link.style.zIndex = "2";
    const icon = document.createElement("canvas");
    icon.width = icon.height = 96;
    icon.style.display = "block";
    icon.style.width = icon.style.height = panel ? "60px" : "48px";
    icon.getContext("2d").putImageData(facilityIcon(panel ? "panel" : "shop"), 0, 0);
    link.append(icon);
    const marker = new maplibregl.Marker({ element: link, anchor: "bottom" }).setLngLat(coordinates).addTo(map);
    storeMarkers.set(store.storeId, marker);
  }
  for (const [id, marker] of storeMarkers) {
    if (visible.has(id)) continue;
    marker.remove();
    storeMarkers.delete(id);
  }
  map.setLayoutProperty("spots", "visibility", useMarkers ? "none" : "visible");
}
function filter() {
  const q = $("#search").value.trim(),
    type = $("#store-type").value,
    region = $("#region").value,
    category = $("#category").value;
  filtered = stores.filter(
    (s) =>
      (!municipality || (s.address || "").includes(municipality) || s.municipality===municipality) &&
      (!q || (s.name + s.address + s.category).includes(q)) &&
      (!type || s.storeType === type) &&
      (!region || s.region === region) &&
      (!category || s.category === category),
  );
  visibleFacilities=selectFacilities(facilities,{q,type,region,category,municipality});
  $("#result-count").textContent = "スポット一覧（" + (filtered.length+visibleFacilities.length) + "件）";
  $("#results").replaceChildren();
  for (const s of filtered.slice(0, 100)) {
    const button = el("button", s.name);
    button.append(
      el(
        "small",
        s.category +
          " ｜ " +
          (s.storeType === "panel" ? "● 設置店" : "◆ 紹介店"),
      ),
    );
    button.onclick = () => {
      map?.flyTo({ center: [s.longitude, s.latitude], zoom: 15 });
      preview(s);
    };
    $("#results").append(button);
  }
  for(const f of visibleFacilities.slice(0,100)) {const p=f.properties,b=el("button",p.name);b.className="facility-result";b.append(el("small",p.municipality+" ｜ "+facilityLabels[p.category]+" ｜ 一般施設"));b.onclick=()=>{map?.flyTo({center:f.geometry.coordinates,zoom:17});facilityPreview(f);};$("#results").append(b);}
  if(sourceReady)map.getSource("landmarks").setData({type:"FeatureCollection",features:visibleFacilities});
  if (filtered.length > 100 || visibleFacilities.length > 100)
    $("#results").append(
      el("p", "参加店舗・一般施設はそれぞれ100件まで表示。検索条件を絞るか、地図でご覧ください。"),
    );
  if (sourceReady)
    map
      .getSource("stores")
      .setData({
        type: "FeatureCollection",
        features: filtered.map((s) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [s.longitude, s.latitude] },
          properties: {
            id: s.storeId,
            name: s.name,
            type: s.storeType,
          },
        })),
      });
  updateStoreMarkers();
  remember();
}
$("#search-form").onsubmit = (e) => {
  e.preventDefault();
  filter();
  const query = $("#search").value.trim();
  const result = $("#results button");
  const list = $(".store-list");
  list.hidden = !query || !result;
  list.open = !list.hidden;
  $("#name-search-status").textContent = !query
    ? "店舗名または施設名を入力してください。"
    : result ? $("#result-count").textContent : "一致する店舗・施設がありません。";
  if (query && result && map) {
    stopWatch();
    result.click();
  }
};
for (const id of ["store-type", "category"])
  $("#" + id).onchange = filter;
function setGpsState(text){const button=$("#locate");button.replaceChildren(el("span","◎ 現在地を表示"),el("small",text.replace(/^◎\s*/,"")));}
function stopWatch() {
  if (watch !== null) navigator.geolocation?.clearWatch(watch);
  watch = null;
  userMarker?.pause();
  following = false;
  setGpsState("タップしてGPSを開始");
}
$("#locate").onclick = () => {
  const requestId=++gpsRequest;clearTimeout(gpsDeadline);
  if(watch!==null){navigator.geolocation.clearWatch(watch);watch=null;}
  if (!navigator.geolocation) {
    $("#gps-status").textContent =
      "このブラウザーでは位置情報を取得できません。地図は閲覧できます。";
    return;
  }
  following = true;
  setGpsState("GPS取得中…");
  $("#gps-status").textContent = "現在地を取得しています。位置情報の確認が出たら許可してください。";
  gpsDeadline=setTimeout(()=>{if(requestId!==gpsRequest)return;setGpsState("未取得・タップで再試行");$("#gps-status").textContent="現在地を取得できていません。iPhoneのSafariでこのサイトの位置情報を許可してください。埋め込み画面で取得できない場合は、会員画面の「大きく開く」で直接マップを開いてください。";},22000);
  let firstFix=true;
  const receive = (p) => {
      if(requestId!==gpsRequest)return;clearTimeout(gpsDeadline);
      if(firstFix){following=true;firstFix=false;}
      position = p.coords;
      setGpsState(following ? "追従中" : "タップして現在地へ");
      $("#gps-status").textContent =
        "あなたの現在地 ／ GPS精度 ±" +
        Math.round(p.coords.accuracy) +
        "m" +
        (p.coords.accuracy > 100
          ? "：精度が低い状態です。開けた場所でお試しください。"
          : "") +
        (Number.isFinite(p.coords.heading)
          ? " ／ 方位 " + Math.round(p.coords.heading) + "°"
          : "");
      if (map) {
        if (!userMarker) userMarker=createWalker(map);
        userMarker.update(p.coords,p.timestamp);
        if (following)
          map.easeTo({
            center: [p.coords.longitude, p.coords.latitude],
            zoom: Math.max(map.getZoom(), 17),
            duration: 700,
          });
      }
    };
  const rejected = (e) => {
      if(requestId!==gpsRequest)return;clearTimeout(gpsDeadline);
      if(position&&e.code!==1){setGpsState("再測位中");$("#gps-status").textContent="GPSを再取得しています。分身は最後に取得できた位置です。";return;}
      $("#gps-status").textContent =
        e.code === 1
          ? "このサイトの位置情報が許可されていません。iPhoneの設定でSafariの位置情報と、このサイトの位置情報を許可してから「現在地を表示」を押してください。"
          : "現在地を一時的に取得できません。再測位を待っています。地図は閲覧できます。";
      userMarker?.pause(false);
      if (e.code === 1) stopWatch();
      setGpsState(e.code===1?"◎ 位置情報を許可して再試行":"◎ 現在地を再取得");

    };
  // Request a fresh fix on every tap, even if a previous watch has stalled.
  navigator.geolocation.getCurrentPosition(receive,rejected,{enableHighAccuracy:false,maximumAge:0,timeout:20000});
  watch=navigator.geolocation.watchPosition(receive,rejected,{enableHighAccuracy:true,maximumAge:0,timeout:20000});
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    stopWatch();
    $("#gps-status").textContent =
      "現在地追跡は停止しました。再開するには現在地ボタンを押してください。";
  }
});
window.addEventListener("pagehide", stopWatch);
async function start() {
  try {
    const [styleResult, result, settings, facilityResult, municipalityResult] = await Promise.all([
      loadStyle(config).then(
        (value) => ({ value }),
        (error) => ({ error }),
      ),
      api("/stores").catch(()=>{storeConnectionError="参加店舗は接続準備中です。一般施設の地図をご利用ください。";return {stores:[]};}),
      api("/config").catch(()=>({demo:false,checkinsEnabled:false})),
      loadFacilities().catch(error=>{facilityError=error.message;return {places:[],areas:[]};}),
      fetch("/goen-map/data/cities.json").then(r=>{if(!r.ok)throw Error("市町村一覧を読み込めません");return r.json();}),
    ]);
    stores = result.stores;
    facilities=facilityResult.places;areas=facilityResult.areas;
    cityRows=municipalityResult.municipalities;
    refreshMunicipalities();updateMode();
    cityButtons();
    $("#demo-label").textContent = settings.demo
      ? "一般施設は実データ／参加店舗は架空テスト"
      : "";
    const categories = [
      ...new Set([...stores.map((s) => s.category), ...Object.values(facilityLabels)].filter(Boolean)),
    ];
    for (const c of categories)
      $("#category").append(el("option", c, { value: c }));
    if (initial.category) $("#category").value = initial.category;
    if (styleResult.error) throw styleResult.error;
    const style = styleResult.value;
    map = new maplibregl.Map({
      container: "map",
      style,
      center: initial.center,
      zoom: initial.zoom,
      pitch: is3D?48:0,
      maxPitch:60,
      attributionControl: false,
    });
    map.addControl(new maplibregl.AttributionControl({compact:true}),"bottom-right");
    map.addControl(new maplibregl.NavigationControl(), "bottom-right");
    map.on("dragstart", () => {
      if(!position)return;
      following = false;
      setGpsState("タップして現在地へ");
    });
    map.on("moveend", remember);
    map.on("error", () => {
      status.textContent =
        "地図の一部を読み込めません。通信を確認してください。店舗一覧も利用できます。";
    });
    map.on("load", async () => {
      if(position&&following){if(!userMarker)userMarker=createWalker(map);userMarker.update(position,Date.now());map.jumpTo({center:[position.longitude,position.latitude],zoom:17});}
      addIllustratedLandscape(map);
      addColorfulBuildings(map);
      addFacilityLayers(map,facilities,areas,facilityPreview);
      if (!position && !initial.q && stores.length === 1 && !initial.type && !municipality) {
        const store = stores[0];
        map.jumpTo({ center: [store.longitude, store.latitude], zoom: 15 });
      } else if (!position && !initial.q && initial.zoom === config.initialZoom) {
        const bounds = areaBounds(areas, municipality);
        if (bounds) map.fitBounds(bounds, { padding: { top: 40, bottom: 50, left: 40, right: 40 }, duration: 0 });
      }
      map.addSource("stores", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
        generateId: true,
        cluster: true,
        clusterRadius: 50,
        clusterMaxZoom: 13,
      });
      map.addLayer({
        id: "clusters",
        type: "circle",
        source: "stores",
        filter: ["has", "point_count"],
        paint: {
          "circle-color": "#ed9aba",
          "circle-radius": [
            "step",
            ["get", "point_count"],
            20,
            20,
            26,
            100,
            33,
          ],
          "circle-stroke-width": 3,
          "circle-stroke-color": "#fff",
        },
      });
      map.addLayer({
        id: "cluster-count",
        type: "symbol",
        source: "stores",
        filter: ["has", "point_count"],
        layout: {
          "text-font": ["Noto Sans Regular"],
          "text-field": ["get", "point_count_abbreviated"],
          "text-size": 14,
        },
      });
      map.addImage("panel-house", facilityIcon("panel"), { pixelRatio: 2 });
      map.addImage("referral-house", facilityIcon("shop"), { pixelRatio: 2 });
      map.addLayer({
        id: "spots",
        type: "symbol",
        source: "stores",
        filter: ["!", ["has", "point_count"]],
        layout: {
          "icon-image": ["match", ["get", "type"], "panel", "panel-house", "referral-house"],
          "icon-size": ["match", ["get", "type"], "panel", 1.3, 1],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      });
      map.on("click", "clusters", async (e) => {
        const f = e.features[0],
          zoom = await map
            .getSource("stores")
            .getClusterExpansionZoom(f.properties.cluster_id);
        map.easeTo({ center: f.geometry.coordinates, zoom });
      });
      map.on("click", "spots", (e) => {
        const store = stores.find(item => item.storeId === e.features?.[0]?.properties.id);
        if (store) location.assign(storeLink(store.storeId));
      });
      map.on("mouseenter", "spots", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "spots", () => (map.getCanvas().style.cursor = ""));
      sourceReady = true;
      const shortcut = $("#single-store-location");
      if (stores.length === 1) {
        const store = stores[0];
        shortcut.textContent = "🏠 " + store.name + "を地図で表示";
        shortcut.hidden = false;
        shortcut.onclick = () => {
          stopWatch();
          $("#search").value = "";
          $("#store-type").value = "";
          $("#region").value = "";
          $("#category").value = "";
          municipality = "";
          refreshMunicipalities();
          cityButtons();
          filter();
          map.resize();
          map.jumpTo({ center: [store.longitude, store.latitude], zoom: 16 });
          $("#map").scrollIntoView({ block: "nearest" });
        };
      }
      map.on("moveend", updateStoreMarkers);
      filter();
      status.textContent = facilityError || storeConnectionError || "「現在地を表示」を押すと、あなたの位置と移動を表示します。";
    });
    filter();
  } catch (e) {
    status.textContent = e.message + "。再読み込みしてお試しください。";
    filter();
  }
}
start();

const searchToggle=document.querySelector("#search-toggle");searchToggle.addEventListener("click",()=>{const controls=document.querySelector("#search-controls"),expanded=searchToggle.getAttribute("aria-expanded")==="true";controls.hidden=expanded;if(expanded){$(".store-list").hidden=true;$(".store-list").open=false;}searchToggle.setAttribute("aria-expanded",String(!expanded));document.querySelector(".search-panel").classList.toggle("search-collapsed",expanded);searchToggle.textContent=expanded?"検索を表示する ▼":"検索を閉じる ▲";});

// Request the current location on entry, including Safari without Permissions API support.
if(!document.hidden)$("#locate").click();
