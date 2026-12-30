import {addColorfulBuildings} from "./colorful-buildings.mjs";
import {initStorybook3DMap} from "./storybook-3d-layer.mjs?v=20261229_6towns_v1";
import { createWalker } from "./walker.mjs";
import { citiesFor, findAddress } from "./locations.mjs";
import { addIllustratedLandscape } from "./illustration.mjs?v=20261122w";
import { loadFacilities, selectFacilities, facilityLabels, areaBounds, addFacilityLayers, facilityIcon, loadPinIcons, pinIconUrls } from "./landmarks.mjs?v=20261122z";
import { config, regions } from "./config.js";
import { loadStyle } from "./provider.mjs?v=20261122z";
import { api, el, image, storeLink, pointsLabel, isMobileStore, getTodayHolidayInfo } from "./client.mjs?v=20261230_holiday_v1";
const $ = (s) => document.querySelector(s),
  status = $("#status");
export let map;
let facilities=[], areas=[], visibleFacilities=[], municipality="";
let facilityError="";
let storeConnectionError="";
let cityRows=[],addressMarker,lookupVersion=0,addressController;
let is3D=true;
const IS_ANDROID = /Android/i.test(navigator.userAgent || "");
if (IS_ANDROID && document.body) {
  document.body.classList.add("is-android");
}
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
    initial = { center: state.center, zoom: state.zoom };
    is3D = state.is3D !== false;
  }
} catch {}
for (const [label, prefectures] of [["関東", regions.slice(0, 7)], ["東北", regions.slice(7)]]) {
  const group = el("optgroup", undefined, { label });
  for (const prefecture of prefectures) group.append(el("option", prefecture, { value: prefecture }));
  $("#region").append(group);
}
function remember() {
  if (!map) return;
  const c = map.getCenter();
  try {
    sessionStorage.setItem(
      stateKey,
      JSON.stringify({
        center: [c.lng, c.lat],
        zoom: map.getZoom(),
        is3D,
      }),
    );
  } catch {}
}
let routeRequest;
let positionTime = 0;
const emptyRoute = { type: "FeatureCollection", features: [] };

function stopRoute() {
  routeRequest?.abort();
  routeRequest = undefined;
  map?.getSource("store-route")?.setData(emptyRoute);
  $("#route-panel").hidden = true;
}
$("#route-stop").onclick = stopRoute;

async function startStoreRoute(store, mode) {
  stopRoute();
  const status = $("#route-status");
  $("#route-panel").hidden = false;
  const label = store.name + "まで（" + (mode === "walking" ? "徒歩" : "車") + "）";
  if (!position || Date.now() - positionTime > 60000 || position.accuracy > 150) {
    status.textContent = "現在地を取得できません。位置情報を再取得してからお試しください。";
    return;
  }
  const source = map?.getSource("store-route");
  if (!source) {
    status.textContent = "地図の読み込み後に再試行してください。";
    return;
  }
  const controller = new AbortController();
  routeRequest = controller;
  status.textContent = label + "のルートを検索しています…";
  try {
    const response = await fetch("/.netlify/functions/store-route", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        mode,
        origin: [position.longitude, position.latitude],
        destination: [store.longitude, store.latitude],
      }),
    });
    const route = await response.json();
    if (controller.signal.aborted) return;
    if (!response.ok) throw Error(route.error || "経路を取得できませんでした。");
    source.setData({ type: "Feature", properties: {}, geometry: route.geometry });
    const bounds = new maplibregl.LngLatBounds();
    for (const point of route.geometry.coordinates) bounds.extend(point);
    map.fitBounds(bounds, { padding: 45, maxZoom: 17, duration: 0 });
    following = true;
    setGpsState("追従中");
    $("#store-preview").hidden = true;
    const distance = route.distance < 1000
      ? Math.round(route.distance) + " m" : (route.distance / 1000).toFixed(1) + " km";
    status.textContent = label + " " + distance + "・約" +
      Math.max(1, Math.round(route.duration / 60)) + "分（検索時点）";
  } catch (error) {
    if (!controller.signal.aborted) status.textContent = error.message;
  }
}

function focusMapOnStore(store, zoom = 16.5) {
  if (!map || !store || !Number.isFinite(store.latitude) || !Number.isFinite(store.longitude)) return;
  map.resize();
  const previewOpen = !$("#store-preview")?.hidden;
  const bottomPad = previewOpen ? Math.min(360, Math.round(window.innerHeight * 0.45)) : 40;
  map.flyTo({
    center: [store.longitude, store.latitude],
    zoom,
    padding: { top: 64, bottom: bottomPad, left: 20, right: 20 },
    essential: true,
  });
}

function preview(store) {
  setMapFullscreen(true);
  const mobile = isMobileStore(store);
  const box = $("#store-preview");
  box.replaceChildren();
  const close = el("button", "🗺️ マップに戻る", { type: "button" });
  close.style.float = "right";
  close.onclick = () => {
    box.hidden = true;
    if (!mobile) focusMapOnStore(store, 16);
  };
  box.append(
    close,
    el("span", store.storeType === "panel" ? "ご縁ガール設置店" : "紹介店", {
      class: "badge " + store.storeType,
    }),
  );
  if (mobile) {
    box.append(el("span", "移動店舗", { class: "badge mobile-store" }));
  }
  const hInfo = getTodayHolidayInfo(store.closedDays, store.businessHours);
  if (hInfo.badgeText) {
    box.append(
      el("div", hInfo.badgeText, {
        style: hInfo.isClosedToday
          ? "margin:8px 0 4px;padding:6px 10px;border-radius:8px;background:#fef2f2;border:1.5px solid #f87171;color:#b91c1c;font-size:12px;font-weight:900;"
          : "margin:8px 0 4px;padding:5px 10px;border-radius:8px;background:#f0fdf4;border:1px solid #86efac;color:#166534;font-size:12px;font-weight:800;",
      })
    );
  }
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
    el("small", [store.category, mobile ? "移動店舗（場所非公開・イベント出店）" : "", mobile ? "" : store.address].filter(Boolean).join(" ｜ ")),
    el("p", pointsLabel(store)),
  );
  box.append(
    el("a", "店舗詳細を見る", {
      href: storeLink(store.storeId),
      class: "button",
    }),
  );
  if (!mobile && Number.isFinite(store.latitude) && Number.isFinite(store.longitude)) {
    for (const [mode, label] of [["walking", "徒歩ルート"], ["driving", "車ルート"]]) {
      const button = el("button", label, { type: "button" });
      button.onclick = () => {
        box.hidden = true;
        startStoreRoute(store, mode);
      };
      box.append(button);
    }
    box.append(el("small", "ルート検索時に現在地と目的地の座標をOpenRouteServiceへ送信します。"));
  }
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
  const mapFiltered = filtered.filter((s) => !isMobileStore(s));
  const useMarkers = map.getZoom() > 13 || mapFiltered.length === 1;
  const bounds = map.getBounds();
  const visible = new Set();
  if (useMarkers) for (const store of mapFiltered) {
    const coordinates = [store.longitude, store.latitude];
    if (mapFiltered.length !== 1 && !bounds.contains(coordinates)) continue;
    visible.add(store.storeId);
    if (storeMarkers.has(store.storeId)) {
      storeMarkers.get(store.storeId).setLngLat(coordinates);
      continue;
    }
    const panel = store.storeType === "panel";
    const link = el("a", undefined, { href: storeLink(store.storeId), "aria-label": store.name, class: "store-pin-marker " + (panel ? "is-panel" : "is-referral") });
    link.title = store.name;
    const icon = el("img", undefined, {
      src: panel ? pinIconUrls.panel : pinIconUrls.shop,
      alt: panel ? "設置店" : "紹介店",
    });
    const nameLabel = el("span", store.name, { class: "store-pin-label" });
    link.append(icon, nameLabel);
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
      (!region || s.region === region || (s.address || "").trim().startsWith(region)) &&
      (!category || s.category === category),
  );
  const panelStores = filtered.filter((s) => s.storeType === "panel");
  const referralStores = filtered.filter((s) => s.storeType !== "panel");
  const orderedFiltered = [...panelStores, ...referralStores];

  const municipalPanel = $("#municipal-stores");
  municipalPanel.hidden = !municipality;
  $("#municipal-store-count").textContent = municipality
    ? municipality + "の設置店（" + panelStores.length + "件）・紹介店（" + referralStores.length + "件）"
    : "";
  const municipalResults = $("#municipal-store-results");
  municipalResults.replaceChildren();
  if (municipality) {
    const appendMunicipalGroup = (title, groupStores, cls) => {
      if (!groupStores.length) return;
      municipalResults.append(el("div", title + "（" + groupStores.length + "件）", { class: "municipal-store-group-title " + cls }));
      for (const store of groupStores) {
        const mobile = isMobileStore(store);
        const hInfo = getTodayHolidayInfo(store.closedDays, store.businessHours);
        const closedTag = hInfo.isClosedToday ? " 【本日定休】" : "";
        const button = el("button", store.name + (mobile ? "（移動店舗）" : "") + closedTag, { type: "button", class: cls });
        button.append(el("small", (store.storeType === "panel" ? "設置店" : "紹介店") + (hInfo.isClosedToday ? " ｜ 🔴本日定休日" : "") + (mobile ? " ｜ 移動店舗（場所非公開）" : " ｜ " + store.address)));
        button.addEventListener("click", () => {
          following = false;
          setGpsState("タップして現在地へ");
          lookupVersion++;
          addressController?.abort();
          preview(store);
          if (!mobile) setTimeout(() => focusMapOnStore(store, 17), 90);
        });
        municipalResults.append(button);
      }
    };
    appendMunicipalGroup("ご縁ガール設置店", panelStores, "is-panel");
    appendMunicipalGroup("紹介店", referralStores, "is-referral");
  }
  visibleFacilities=selectFacilities(facilities,{q,type,region,category,municipality});
  $("#result-count").textContent = "スポット一覧（" + (orderedFiltered.length+visibleFacilities.length) + "件）";
  $("#results").replaceChildren();
  for (const s of orderedFiltered.slice(0, 100)) {
    const mobile = isMobileStore(s);
    const button = el("button", s.name + (mobile ? "（移動店舗）" : ""), { class: s.storeType === "panel" ? "is-panel" : "is-referral" });
    button.append(
      el(
        "small",
        s.category +
          " ｜ " +
          (s.storeType === "panel" ? "● 設置店" : "◆ 紹介店") +
          (mobile ? " ｜ 移動店舗" : ""),
      ),
    );
    button.onclick = () => {
      if (!mobile) map?.flyTo({ center: [s.longitude, s.latitude], zoom: 15 });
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
        features: filtered.filter((s) => !isMobileStore(s)).map((s) => ({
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
function setGpsState(text, retry = false) {
  $("#gps-retry").hidden = !retry;
  if (retry) $("#locate").textContent = text;
}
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
  gpsDeadline=setTimeout(()=>{if(requestId!==gpsRequest)return;setGpsState("位置情報を再取得", true);$("#gps-status").textContent="現在地を取得できていません。iPhoneのSafariでこのサイトの位置情報を許可してください。";},22000);
  const receive = (p) => {
      if(requestId!==gpsRequest)return;clearTimeout(gpsDeadline);
      position = p.coords;
      positionTime = p.timestamp;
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
        if (following) {
          const isDioramaMode = document.body.classList.contains("diorama-mode");
          map.easeTo({
            center: [p.coords.longitude, p.coords.latitude],
            zoom: isDioramaMode ? Math.min(Math.max(map.getZoom(), 15.85), 16.35) : Math.max(map.getZoom(), 16.55),
            duration: 700,
          });
        }
      }
    };
  const rejected = (e) => {
      if(requestId!==gpsRequest)return;clearTimeout(gpsDeadline);
      if(position&&e.code!==1){setGpsState("再測位中");$("#gps-status").textContent="GPSを再取得しています。分身は最後に取得できた位置です。";return;}
      $("#gps-status").textContent =
        e.code === 1
          ? "このサイトの位置情報が許可されていません。iPhoneの設定でSafariの位置情報と、このサイトの位置情報を許可してから「位置情報を再取得」を押してください。"
          : "現在地を一時的に取得できません。再測位を待っています。地図は閲覧できます。";
      userMarker?.pause(false);
      if (e.code === 1) stopWatch();
      setGpsState("位置情報を再取得", true);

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
    const [styleResult, result, overridesResult, settings, facilityResult, municipalityResult] = await Promise.all([
      loadStyle(config).then(
        (value) => ({ value }),
        (error) => ({ error }),
      ),
      api("/stores").catch(()=>{storeConnectionError="参加店舗は接続準備中です。一般施設の地図をご利用ください。";return {stores:[]};}),
      fetch("/.netlify/functions/store-wallpaper?type=store-overrides", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { overrides: {} })).catch(() => ({ overrides: {} })),
      api("/config").catch(()=>({demo:false,checkinsEnabled:false})),
      loadFacilities().catch(error=>{facilityError=error.message;return {places:[],areas:[]};}),
      fetch("/goen-map/data/cities.json").then(r=>{if(!r.ok)throw Error("市町村一覧を読み込めません");return r.json();}),
      loadPinIcons(),
    ]);
    // 登録住所・施設位置に基づく正確な緯度経度補正テーブル（大字代表点への丸めズレを解消）
    const EXACT_STORE_COORDS = {
      C001: { latitude: 36.933241, longitude: 140.017736 }, // 那須ミッドシティホテル（方京1-1-10）
      C003: { latitude: 36.989226, longitude: 140.067087 }, // 高野山真言宗 高福寺（高久甲578）
      C004: { latitude: 36.791778, longitude: 140.123500 }, // 光丸山法輪寺（佐良土1401）
      // 移動店舗（C005 那須らいず・C006 那須山千春運営事務局）は固定住所・座標を掲載しない
      C007: { latitude: 36.932818, longitude: 140.010882 }, // のんのん屋（島方534-3）
      "SPOT_0b8d6ec4-26e6-4609-8332-3affb1608576": { latitude: 36.337628, longitude: 139.454637 }, // ウチダメガネ 足利補聴器センター（家富町3-6）
      "SPOT_30ed6f9a-6f89-4687-a821-c653b432356b": { latitude: 36.810147, longitude: 139.929755 }, // Cafe Cat's-I（扇町2-2-1）
      "SPOT_47ea861b-90e3-4e39-bd18-fd0194922f2f": { latitude: 36.291109, longitude: 139.806205 }, // ミライモバイルマルエツ小山店（西城南6-5-1）
      "SPOT_89399fed-541a-4c83-9840-08c0d804e7c1": { latitude: 36.321116, longitude: 139.573778 }, // 朝日森天満宮（天神町807）
      "SPOT_9e5117d2-008f-42cc-8ee5-0f1e7ac4f6a9": { latitude: 36.550373, longitude: 139.860104 }, // とちぎ園芸（鶴田町3087）
      "SPOT_ad6a6e58-5c7c-4927-9e45-00a4c1e37b9e": { latitude: 36.789357, longitude: 140.128672 }, // 栃木県なかがわ水遊園（佐良土2686）
      "SPOT_d59b970d-bf98-462a-a840-76affa935885": { latitude: 36.777510, longitude: 139.451220 }, // 三本松茶屋（中宮祠2493）
      "SPOT_d7bb3634-da41-4c32-85c2-0ac605910942": { latitude: 36.315201, longitude: 139.578990 }, // 青竹手打ち麺 藤谷（若松町179）
      "SPOT_df28b556-2ef6-4268-8b37-85aac112f9c2": { latitude: 36.934136, longitude: 140.019548 }, // たい焼き専門店ルアン（沓掛2-3-15）
      "SPOT_ea515f71-5f8a-41c1-afb0-7e6cd93ee8d0": { latitude: 36.885906, longitude: 139.985700 }, // サンノハチ（永田町3-8）
      "SPOT_f775f620-b98c-4412-84d9-c36321169ab4": { latitude: 36.797737, longitude: 139.943959 }, // 華清（中376-1）
    };

    const overrides = overridesResult?.overrides || {};
    const mappedStores = (result.stores || [])
      .filter((s) => !overrides[s.storeId]?.deleted)
      .map((s) => {
        const ov = overrides[s.storeId];
        const fixed = ov ? { ...s, ...ov } : { ...s };
        // ID体系に基づき設置店(Cxxx)＝panel、紹介店(SPOT_xxx)＝referralを厳密に固定
        if (/^C\d+$/i.test(String(fixed.storeId || ""))) {
          fixed.storeType = "panel";
        } else if (/^SPOT_/i.test(String(fixed.storeId || ""))) {
          fixed.storeType = "referral";
        }
        if (fixed.storeId === "C003" && (fixed.name === "サクセス研究社" || String(fixed.description || "").includes("高福寺"))) {
          if (fixed.name === "サクセス研究社") fixed.name = "高野山真言宗 高福寺";
          if (!ov?.address && (!fixed.address || fixed.address.includes("上厚崎"))) {
            fixed.address = "栃木県那須郡那須町大字高久甲578";
          }
        }
        const exact = EXACT_STORE_COORDS[fixed.storeId];
        if (exact) {
          fixed.latitude = exact.latitude;
          fixed.longitude = exact.longitude;
        }
        return fixed;
      });
    // 設置店(Cxxx)として本登録済みの店舗と同名の重複紹介店(SPOT_xxx)をマップ表示から除外
    const panelNameSet = new Set(
      mappedStores
        .filter((s) => s.storeType === "panel")
        .map((s) => String(s.name || "").replace(/\s+/g, "").trim())
        .filter(Boolean),
    );
    stores = mappedStores.filter((s) => {
      if (s.storeType === "panel") return true;
      const norm = String(s.name || "").replace(/\s+/g, "").trim();
      return !panelNameSet.has(norm);
    });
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
    map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
    const attribution = map.getContainer().querySelector(".maplibregl-ctrl-attrib");
    if (attribution) {
      const collapseInitially = () => {
        if (!attribution.classList.contains("maplibregl-compact")) return;
        observer.disconnect();
        attribution.classList.remove("maplibregl-compact-show");
      };
      const observer = new MutationObserver(collapseInitially);
      observer.observe(attribution, { attributes: true, attributeFilter: ["class"] });
      map.once("remove", () => observer.disconnect());
      collapseInitially();
    }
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
      addFacilityLayers(map,facilities,areas,facilityPreview);
      const mapStores = stores.filter((s) => !isMobileStore(s));
      if (!position && mapStores.length === 1) {
        const store = mapStores[0];
        map.jumpTo({ center: [store.longitude, store.latitude], zoom: 15 });
      }
      initStorybook3DMap(map, mapStores, facilities, areas);
      map.addSource("store-route", { type: "geojson", data: emptyRoute });
      map.addLayer({
        id: "store-route-line", type: "line", source: "store-route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#145cff", "line-width": 6 },
      });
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
      const vwFactor = Math.min(2.1, Math.max(1, (window.innerWidth || 390) / 420));
      const panelSpotScale = Number((1.22 * vwFactor).toFixed(2));
      const referralSpotScale = Number((1.05 * vwFactor).toFixed(2));
      map.addLayer({
        id: "spots",
        type: "symbol",
        source: "stores",
        filter: ["!", ["has", "point_count"]],
        layout: {
          "icon-image": ["match", ["get", "type"], "panel", "panel-house", "referral-house"],
          "icon-size": ["match", ["get", "type"], "panel", panelSpotScale, referralSpotScale],
          "icon-anchor": "bottom",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 12,
          "text-anchor": "top",
          "text-offset": [0, 0.25],
          "text-max-width": 12,
          "text-allow-overlap": true,
          "text-ignore-placement": true,
        },
        paint: {
          "text-color": ["match", ["get", "type"], "panel", "#b91c1c", "#0369a1"],
          "text-halo-color": "#ffffff",
          "text-halo-width": 2.4,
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
      map.on("moveend", updateStoreMarkers);
      filter();
      status.textContent = facilityError || storeConnectionError || "位置情報を許可すると、あなたの位置と移動を表示します。";
    });
    filter();
  } catch (e) {
    status.textContent = e.message + "。再読み込みしてお試しください。";
    filter();
  }
}
start();

// Request the current location on entry, including Safari without Permissions API support.
if(!document.hidden)$("#locate").click();

const fullscreenButton = $("#map-fullscreen");
function setMapFullscreen(expanded) {
  document.body.classList.toggle("map-fullscreen", expanded);
  fullscreenButton.setAttribute("aria-pressed", String(expanded));
  fullscreenButton.textContent = expanded ? "← 戻る" : "⛶ 全画面";
  if (window.parent !== window)
    window.parent.postMessage({ type: "goen-map-fullscreen", expanded }, location.origin);
  requestAnimationFrame(() => {
    map?.resize();
    updateStoreMarkers();
  });
  setTimeout(() => {
    map?.resize();
    updateStoreMarkers();
  }, 160);
}
window.addEventListener("resize", () => {
  map?.resize();
  updateStoreMarkers();
});
fullscreenButton.addEventListener("click", () => {
  setMapFullscreen(fullscreenButton.getAttribute("aria-pressed") !== "true");
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && document.body.classList.contains("map-fullscreen")) {
    setMapFullscreen(false);
    fullscreenButton.focus();
  }
});
