import { addIllustratedLandscape } from "./illustration.mjs";
import { loadFacilities, selectFacilities, facilityLabels, areaBounds, addFacilityLayers } from "./landmarks.mjs";
import { config, regions } from "./config.js";
import { loadStyle } from "./provider.mjs";
import { api, el, image, storeLink, pointsLabel } from "./client.mjs";
const $ = (s) => document.querySelector(s),
  status = $("#status");
export let map;
let facilities=[], areas=[], visibleFacilities=[], municipality="";
let facilityError="";
let stores = [],
  filtered = [],
  sourceReady = false,
  userMarker,
  following = false,
  watch = null,
  position = null;
const stateKey = "goen-map-view-v1";
let initial = { center: config.initialCenter, zoom: config.initialZoom };
try {
  const state = JSON.parse(sessionStorage.getItem(stateKey));
  if (
    state?.center?.length === 2 &&
    state.center.every(Number.isFinite) &&
    Number.isFinite(state.zoom)
  ) {
    initial = state;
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
  box.append(close,el("span","一般施設",{class:"badge landmark"}),el("h2",p.name),el("p",p.municipality+" ｜ "+facilityLabels[p.category]),el("p","一般施設の案内です。提携・チェックイン対象の表示ではありません。"),el("small","施設情報：OpenStreetMap。営業・開館状況は公式案内をご確認ください。"),el("a","OpenStreetMapで位置を確認",{href:`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=18/${lat}/${lon}`,target:"_blank",rel:"noopener",class:"button"}));box.hidden=false;
}
function cityButtons() {
  const box=$("#municipality-buttons");box.replaceChildren();
  for(const name of ["",...areas.map(f=>f.properties.name)]) {const button=el("button",name||"3市町全体",{type:"button","aria-pressed":String(name===municipality)});button.onclick=()=>{municipality=name;cityButtons();$("#store-preview").hidden=true;filter();const bounds=areaBounds(areas,name);if(bounds&&map)map.fitBounds(bounds,{padding:{top:innerWidth<600?260:60,bottom:110,left:innerWidth<600?30:410,right:40},duration:600});};box.append(button);}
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
  for(const f of visibleFacilities.slice(0,100)) {const p=f.properties,b=el("button",p.name);b.className="facility-result";b.append(el("small",p.municipality+" ｜ "+facilityLabels[p.category]+" ｜ 一般施設"));b.onclick=()=>{map?.flyTo({center:f.geometry.coordinates,zoom:15});facilityPreview(f);};$("#results").append(b);}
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
            icon: "store-" + s.storeId,
          },
        })),
      });
  remember();
}
$("#search-form").onsubmit = (e) => {
  e.preventDefault();
  filter();
};
for (const id of ["store-type", "region", "category"])
  $("#" + id).onchange = filter;
function stopWatch() {
  if (watch !== null) navigator.geolocation?.clearWatch(watch);
  watch = null;
  following = false;
  $("#locate").textContent = "◎ 現在地・追従";
}
$("#locate").onclick = () => {
  if (watch !== null) {
    if (!following) {
      following = true;
      if (position)
        map?.easeTo({
          center: [position.longitude, position.latitude],
          zoom: 15,
        });
      $("#locate").textContent = "◎ 追従中（停止）";
      return;
    }
    stopWatch();
    return;
  }
  if (!navigator.geolocation) {
    $("#gps-status").textContent =
      "このブラウザーでは位置情報を取得できません。地図は閲覧できます。";
    return;
  }
  following = true;
  $("#locate").textContent = "◎ 追従中（停止）";
  watch = navigator.geolocation.watchPosition(
    (p) => {
      position = p.coords;
      $("#gps-status").textContent =
        "GPS精度 ±" +
        Math.round(p.coords.accuracy) +
        "m" +
        (p.coords.accuracy > 100
          ? "：精度が低い状態です。開けた場所でお試しください。"
          : "") +
        (Number.isFinite(p.coords.heading)
          ? " ／ 方位 " + Math.round(p.coords.heading) + "°"
          : "");
      if (map) {
        if (!userMarker) {
          const dot = el("div", undefined, {
            class: "gps-marker",
            "aria-label": "自分の現在地",
          });
          userMarker = new maplibregl.Marker({ element: dot })
            .setLngLat([p.coords.longitude, p.coords.latitude])
            .addTo(map);
        } else userMarker.setLngLat([p.coords.longitude, p.coords.latitude]);
        if (following)
          map.easeTo({
            center: [p.coords.longitude, p.coords.latitude],
            zoom: Math.max(map.getZoom(), 14),
            duration: 700,
          });
      }
    },
    (e) => {
      $("#gps-status").textContent =
        e.code === 1
          ? "位置情報が許可されていません。地図だけでも閲覧できます。"
          : "現在地を一時的に取得できません。再測位を待っています。地図は閲覧できます。";
      if (e.code === 1) stopWatch();
    },
    { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 },
  );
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
    const [styleResult, result, settings, facilityResult] = await Promise.all([
      loadStyle(config).then(
        (value) => ({ value }),
        (error) => ({ error }),
      ),
      api("/stores"),
      api("/config"),
      loadFacilities().catch(error=>{facilityError=error.message;return {places:[],areas:[]};}),
    ]);
    stores = result.stores;
    facilities=facilityResult.places;areas=facilityResult.areas;
    if(!areas.some(f=>f.properties.name===municipality))municipality="";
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
      attributionControl: true,
    });
    map.addControl(new maplibregl.NavigationControl(), "bottom-right");
    map.on("dragstart", () => {
      following = false;
      $("#locate").textContent = "◎ 現在地へ戻る";
    });
    map.on("moveend", remember);
    map.on("error", () => {
      status.textContent =
        "地図の一部を読み込めません。通信を確認してください。店舗一覧も利用できます。";
    });
    map.on("load", async () => {
      addIllustratedLandscape(map);
      addFacilityLayers(map,facilities,areas,facilityPreview);
      if(!initial.q && initial.zoom===config.initialZoom) {const bounds=areaBounds(areas,municipality);if(bounds)map.fitBounds(bounds,{padding:{top:innerWidth<600?260:60,bottom:110,left:innerWidth<600?30:410,right:40},duration:0});}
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
      map.addLayer({
        id: "spots",
        type: "circle",
        source: "stores",
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-color": [
            "match",
            ["get", "type"],
            "panel",
            "#ce357a",
            "#168773",
          ],
          "circle-radius": 17,
          "circle-stroke-width": 3,
          "circle-stroke-color": "#fff",
        },
      });
      map.addLayer({
        id: "spot-symbols",
        type: "symbol",
        source: "stores",
        filter: ["!", ["has", "point_count"]],
        layout: {
          "text-font": ["Noto Sans Regular"],
          "text-field": ["match", ["get", "type"], "panel", "●", "◆"],
          "text-size": 17,
        },
        paint: { "text-color": "#fff" },
      });
      const iconStores = stores.filter(
          (s) => s.storeType === "panel" && s.characterIconUrl,
        ),
        iconCache = new Map();
      await Promise.allSettled(
        iconStores.map(async (s) => {
          let pending = iconCache.get(s.characterIconUrl);
          if (!pending) {
            pending = map.loadImage(s.characterIconUrl).then((result) => {
              const canvas = document.createElement("canvas");
              canvas.width = 64;
              canvas.height = 64;
              const ctx = canvas.getContext("2d"),
                img = result.data,
                scale = Math.min(64 / img.width, 64 / img.height);
              ctx.drawImage(
                img,
                (64 - img.width * scale) / 2,
                (64 - img.height * scale) / 2,
                img.width * scale,
                img.height * scale,
              );
              return ctx.getImageData(0, 0, 64, 64);
            });
            iconCache.set(s.characterIconUrl, pending);
          }
          map.addImage("store-" + s.storeId, await pending);
        }),
      );
      map.addLayer({
        id: "character-icons",
        type: "symbol",
        source: "stores",
        filter: [
          "all",
          ["!", ["has", "point_count"]],
          ["==", ["get", "type"], "panel"],
        ],
        layout: {
          "icon-image": ["get", "icon"],
          "icon-size": 0.8,
          "icon-allow-overlap": false,
          "icon-offset": [0, -23],
        },
      });
      map.on("click", "clusters", async (e) => {
        const f = e.features[0],
          zoom = await map
            .getSource("stores")
            .getClusterExpansionZoom(f.properties.cluster_id);
        map.easeTo({ center: f.geometry.coordinates, zoom });
      });
      for (const layer of ["spots", "spot-symbols", "character-icons"]) {
        map.on("click", layer, (e) => {
          const s = stores.find(
            (x) => x.storeId === e.features[0].properties.id,
          );
          if (s) preview(s);
        });
        map.on(
          "mouseenter",
          layer,
          () => (map.getCanvas().style.cursor = "pointer"),
        );
        map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
      }
      sourceReady = true;
      filter();
      status.textContent = facilityError || "3市町の一般施設 "+facilities.length+"件。マーカーをタップしてみよう。";
    });
    filter();
  } catch (e) {
    status.textContent = e.message + "。再読み込みしてお試しください。";
    filter();
  }
}
start();
