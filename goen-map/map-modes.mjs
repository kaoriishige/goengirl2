/**
 * GO!!縁マップ 3種類マップ表示切替モジュール
 * 1. real3d   : 🛰️ リアル3D（航空写真＋斜め3D立体ビュー）
 * 2. town3d   : 🏘️ 3Dタウン（絵本・アニメ風カラフル3D街並み）
 * 3. illust2d : 🎨 イラスト2D（ポップな絵本・おもちゃマット風平面マップ）
 */

const STORAGE_KEY = "goen_map_visual_mode_v1";
const SATELLITE_TILES = [
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
];
// 那須塩原エリア（那須ミッドシティホテル・那須塩原駅・のんのん屋・那須らいず周辺）
// 国土地理院 Z14 4x4タイルの正確な緯度経度バウンディングボックスに一致
const NASUSHIOBARA_STORYBOOK_IMAGE = "../assets/maps/nasushiobara-storybook-map.jpg";
const NASUSHIOBARA_STORYBOOK_COORDS = [
  [139.965820, 36.967449], // top-left (west, north)
  [140.053711, 36.967449], // top-right (east, north)
  [140.053711, 36.897194], // bottom-right (east, south)
  [139.965820, 36.897194], // bottom-left (west, south)
];

const TOY_PALETTE = {
  background: "#a4e574",
  grass: "#95dc64",
  green: "#67c94b",
  wood: "#4db847",
  residential: "#b7ec8a",
  water: "#57c4f7",
  road: "#64748b",
  roadEdge: "#475569",
  path: "#fef08a",
};

export function initMapVisualModes(map) {
  const switcher = document.getElementById("map-style-switcher");
  if (!map || !switcher) return;

  // 元のペイント値を保存して、モード切替時に100%正確に復元できるようにする
  const originalPaint = new Map();
  const styleLayers = map.getStyle()?.layers || [];

  for (const layer of styleLayers) {
    const saved = {};
    if (layer.type === "background") {
      saved["background-color"] = map.getPaintProperty(layer.id, "background-color");
    } else if (layer.type === "fill") {
      saved["fill-color"] = map.getPaintProperty(layer.id, "fill-color");
      saved["fill-opacity"] = map.getPaintProperty(layer.id, "fill-opacity");
    } else if (layer.type === "line") {
      saved["line-color"] = map.getPaintProperty(layer.id, "line-color");
      saved["line-opacity"] = map.getPaintProperty(layer.id, "line-opacity");
    }
    originalPaint.set(layer.id, saved);
  }

  // 衛星写真（リアル3D用）＆ 絵本イラスト地図（那須塩原エリアAI試作）レイヤーを追加
  if (!map.getSource("goen-satellite-src")) {
    map.addSource("goen-satellite-src", {
      type: "raster",
      tiles: SATELLITE_TILES,
      tileSize: 256,
      maxzoom: 19,
      attribution: "Imagery © Esri",
    });
  }

  if (!map.getSource("goen-storybook-nasushiobara-src")) {
    map.addSource("goen-storybook-nasushiobara-src", {
      type: "image",
      url: NASUSHIOBARA_STORYBOOK_IMAGE,
      coordinates: NASUSHIOBARA_STORYBOOK_COORDS,
    });
  }

  const beforeOverlayLayer = (map.getStyle()?.layers || []).find(
    (l) =>
      l.id === "goen-colorful-building-3d" ||
      l.id === "store-route-line" ||
      l.type === "fill-extrusion" ||
      l.type === "symbol"
  )?.id;

  if (!map.getLayer("goen-satellite-layer")) {
    map.addLayer(
      {
        id: "goen-satellite-layer",
        type: "raster",
        source: "goen-satellite-src",
        layout: { visibility: "none" },
        paint: {
          "raster-opacity": 1,
          "raster-saturation": 0.12,
          "raster-contrast": 0.08,
        },
      },
      beforeOverlayLayer
    );
  }

  if (!map.getLayer("goen-storybook-nasushiobara-layer")) {
    map.addLayer(
      {
        id: "goen-storybook-nasushiobara-layer",
        type: "raster",
        source: "goen-storybook-nasushiobara-src",
        layout: { visibility: "none" },
        paint: {
          "raster-opacity": 1,
          "raster-fade-duration": 200,
        },
      },
      beforeOverlayLayer
    );
  }

  const setVis = (id, visible) => {
    if (map.getLayer(id)) {
      map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
    }
  };

  const restoreOriginalPaints = () => {
    for (const [id, props] of originalPaint.entries()) {
      if (!map.getLayer(id)) continue;
      for (const [k, v] of Object.entries(props)) {
        if (v !== undefined) {
          try { map.setPaintProperty(id, k, v); } catch (_) {}
        }
      }
    }
  };

  const applyToyIllustrationPaints = () => {
    for (const layer of map.getStyle()?.layers || []) {
      const id = layer.id;
      if (id.startsWith("goen-") || id === "store-route-line" || id === "clusters" || id === "unclustered-point") continue;
      const srcLayer = String(layer["source-layer"] || id);
      try {
        if (layer.type === "background") {
          map.setPaintProperty(id, "background-color", TOY_PALETTE.background);
        } else if (layer.type === "fill") {
          if (/water/.test(srcLayer)) {
            map.setPaintProperty(id, "fill-color", TOY_PALETTE.water);
          } else if (/park/.test(srcLayer)) {
            map.setPaintProperty(id, "fill-color", TOY_PALETTE.green);
          } else if (/landcover/.test(srcLayer)) {
            map.setPaintProperty(id, "fill-color", /wood/.test(id) ? TOY_PALETTE.wood : TOY_PALETTE.grass);
          } else if (/landuse/.test(srcLayer)) {
            map.setPaintProperty(id, "fill-color", /residential/.test(id) ? TOY_PALETTE.residential : TOY_PALETTE.green);
          }
        } else if (layer.type === "line") {
          if (/waterway/.test(srcLayer)) {
            map.setPaintProperty(id, "line-color", TOY_PALETTE.water);
          } else if (/transportation|road/.test(srcLayer) && !/rail|hatching/.test(id)) {
            map.setPaintProperty(
              id,
              "line-color",
              /casing/.test(id) ? TOY_PALETTE.roadEdge : /path|track/.test(id) ? TOY_PALETTE.path : TOY_PALETTE.road
            );
          }
        }
      } catch (_) {}
    }
    if (map.getLayer("goen-road-center-lines")) {
      try {
        map.setPaintProperty("goen-road-center-lines", "line-color", "#ffffff");
        map.setPaintProperty("goen-road-center-lines", "line-opacity", 0.95);
      } catch (_) {}
    }
  };

  let currentMode = "storybook";
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "real3d" || saved === "storybook" || saved === "town3d" || saved === "illust2d") {
      currentMode = saved;
    }
  } catch (_) {}

  const applyMode = (mode, animate = true) => {
    currentMode = mode;
    try { localStorage.setItem(STORAGE_KEY, mode); } catch (_) {}

    switcher.querySelectorAll("[data-map-mode]").forEach((btn) => {
      const active = btn.dataset.mapMode === mode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    const extrusionLayers = (map.getStyle()?.layers || []).filter((l) => l.type === "fill-extrusion");

    if (mode === "storybook") {
      // 📖 AI絵本イラストマップ（那須塩原エリアGPS連動オーバーレイ）
      restoreOriginalPaints();
      setVis("goen-satellite-layer", false);
      setVis("goen-storybook-nasushiobara-layer", true);
      setVis("goen-woodland-pattern", false);
      setVis("goen-colorful-building-fill", false);
      setVis("goen-road-center-lines", false);
      for (const l of extrusionLayers) {
        setVis(l.id, false);
      }
      if (animate) {
        map.flyTo({ center: [140.008, 36.933], zoom: 13.6, pitch: 28, bearing: 0, duration: 700 });
      } else {
        map.easeTo({ pitch: 28, duration: 0 });
      }
    } else if (mode === "real3d") {
      restoreOriginalPaints();
      setVis("goen-storybook-nasushiobara-layer", false);
      setVis("goen-satellite-layer", true);
      setVis("goen-woodland-pattern", false);
      setVis("goen-colorful-building-fill", false);
      setVis("goen-road-center-lines", false);
      for (const l of extrusionLayers) {
        if (l.id === "goen-colorful-building-3d") {
          setVis(l.id, true);
          try { map.setPaintProperty(l.id, "fill-extrusion-opacity", 0.38); } catch (_) {}
        }
      }
      try {
        map.setLight({ anchor: "viewport", position: [1.3, 210, 45], color: "#ffffff", intensity: 0.35 });
      } catch (_) {}
      map.easeTo({ pitch: 58, duration: animate ? 500 : 0 });
    } else if (mode === "illust2d") {
      applyToyIllustrationPaints();
      setVis("goen-storybook-nasushiobara-layer", false);
      setVis("goen-satellite-layer", false);
      setVis("goen-woodland-pattern", true);
      setVis("goen-colorful-building-fill", true);
      setVis("goen-road-center-lines", true);
      for (const l of extrusionLayers) {
        setVis(l.id, false);
      }
      map.easeTo({ pitch: 0, bearing: 0, duration: animate ? 500 : 0 });
    } else {
      // town3d（通常3Dタウン）
      restoreOriginalPaints();
      setVis("goen-storybook-nasushiobara-layer", false);
      setVis("goen-satellite-layer", false);
      setVis("goen-woodland-pattern", true);
      setVis("goen-colorful-building-fill", true);
      setVis("goen-road-center-lines", true);
      for (const l of extrusionLayers) {
        if (l.id === "goen-colorful-building-3d") {
          setVis(l.id, true);
          try { map.setPaintProperty(l.id, "fill-extrusion-opacity", 1); } catch (_) {}
        }
      }
      try {
        map.setLight({ anchor: "viewport", position: [1.3, 210, 45], color: "#fff3d6", intensity: 0.42 });
      } catch (_) {}
      map.easeTo({ pitch: 50, duration: animate ? 500 : 0 });
    }

    const legacyBtn = document.getElementById("view-mode");
    if (legacyBtn) {
      const is3DNow = mode !== "illust2d";
      legacyBtn.textContent = is3DNow ? "立体表示 ON（平面に切替）" : "平面表示（立体に切替）";
      legacyBtn.setAttribute("aria-pressed", String(is3DNow));
    }
  };

  switcher.querySelectorAll("[data-map-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      applyMode(btn.dataset.mapMode, true);
    });
  });

  applyMode(currentMode, false);
}
