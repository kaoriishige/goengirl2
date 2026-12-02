export const BUILDING_COLORS=["#df6256","#63a6d4","#efc65a","#6eae8c","#c18ecb","#f2dfbe","#e9915c","#7d92bb"];
export function buildingColorExpression(){return ["match",["%",["%",["to-number",["id"],0],997],BUILDING_COLORS.length],...BUILDING_COLORS.slice(0,-1).flatMap((color,index)=>[index,color]),BUILDING_COLORS.at(-1)];}
async function fetchWithTimeout(fetcher,url,ms) {
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),ms);
  try {return await fetcher(url,{signal:controller.signal});} finally {clearTimeout(timer);}
}
export function providerStyle(config) {
  if (config.provider === "openfreemap")
    return "https://tiles.openfreemap.org/styles/liberty";
  if (config.provider === "maptiler") {
    if (!config.maptilerKey)
      throw Error("MapTilerの公開キーを設定してください");
    return (
      "https://api.maptiler.com/maps/streets-v2/style.json?key=" +
      encodeURIComponent(config.maptilerKey)
    );
  }
  throw Error("地図配信元が不正です");
}
export async function loadStyle(config, fetcher = fetch) {
  const response = await fetchWithTimeout(fetcher,providerStyle(config),20000);
  if (!response.ok) throw Error("地図スタイルを読み込めません");
  const style = await response.json();
  const theme = await fetchWithTimeout(fetcher,config.style,10000).then((r) => {
    if (!r.ok) throw Error("地図テーマを読み込めません");
    return r.json();
  });
  for (const layer of style.layers || []) {
    const type = String(layer["source-layer"] || layer.id);
    layer.paint ||= {};
    if (layer.type === "background")
      layer.paint["background-color"] = theme.background;
    else if (layer.type === "fill") {
      const id=layer.id;
      if (/water/.test(type)) layer.paint["fill-color"] = theme.water;
      else if (/park/.test(type)) {layer.paint["fill-color"]=theme.green;layer.paint["fill-opacity"]=0.95;}
      else if (/landcover/.test(type)) {
        layer.paint["fill-color"]=/wood/.test(id)?theme.wood:/ice/.test(id)?"#eff6e4":/sand/.test(id)?"#ecd28a":theme.grass;
        layer.paint["fill-opacity"]=1;
      } else if (/landuse/.test(type)) {
        layer.paint["fill-color"]=/residential/.test(id)?theme.residential:/hospital/.test(id)?"#ecc3b4":/school/.test(id)?"#f1d285":theme.green;
        layer.paint["fill-opacity"]=0.85;
      } else if (/building/.test(type)) {
        layer.paint["fill-color"]=buildingColorExpression();
        layer.paint["fill-opacity"]=1;layer.paint["fill-outline-color"]="#f6e2bb";
      }
    } else if(layer.type === "fill-extrusion" && /building/.test(type)) {
      layer.minzoom=14;
      layer.paint["fill-extrusion-color"]=buildingColorExpression();
      layer.paint["fill-extrusion-height"]=["max",4,["to-number",["get","render_height"],6]];
      layer.paint["fill-extrusion-base"]=["min",["max",0,["to-number",["get","render_min_height"],0]],["max",4,["to-number",["get","render_height"],6]]];
      layer.paint["fill-extrusion-opacity"]=1;
      layer.paint["fill-extrusion-vertical-gradient"]=true;
    } else if(layer.type === "line" && /waterway/.test(type)) layer.paint["line-color"]=theme.water;
    else if (layer.type === "line" && /transportation|road/.test(type) && !/rail|hatching/.test(layer.id)) {
      layer.paint["line-color"]=/casing/.test(layer.id)?theme.roadEdge:/path|track/.test(layer.id)?theme.path:theme.road;
    }
    if (layer.type === "symbol" && layer.layout?.["text-field"]) {
      layer.layout["text-field"] = [
        "coalesce",
        ["get", "name:ja"],
        ["get", "name"],
        ["get", "name:en"],
      ];
      // 店舗・飲食店・病院・駅などのPOI名表記を標準ズーム（14.5〜16.5）でも豊富に見やすく表示する
      if (layer["source-layer"] === "poi" || /^poi_/.test(String(layer.id || ""))) {
        if (layer.id === "poi_r20") layer.minzoom = 14.5;
        else if (layer.id === "poi_r7") layer.minzoom = 14.2;
        else if (layer.id === "poi_r1") layer.minzoom = 13.5;
        else if (layer.minzoom && layer.minzoom > 14.5) layer.minzoom = 14.5;
        layer.layout["text-size"] = ["interpolate", ["linear"], ["zoom"], 14, 11, 16, 12.2, 18, 13.5];
        layer.layout["text-padding"] = 1;
        layer.layout["icon-padding"] = 1;
        layer.layout["icon-optional"] = true;
        layer.layout["text-optional"] = false;
        layer.layout["text-max-width"] = 10;
        layer.paint["text-halo-color"] = "#ffffff";
        layer.paint["text-halo-width"] = 2.2;
      }
    }
  }
  style.light={anchor:"viewport",position:[1.3,210,45],color:"#fff8e7",intensity:0.3};
  return style;
}
